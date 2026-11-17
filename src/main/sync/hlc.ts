import type Database from 'better-sqlite3';

/**
 * Hybrid logical clock (SYNC.md section 4), identical to the Android one (`Hlc.kt`, `DefaultHlcClock`).
 *
 * Format, comparable as plain strings: `<wall ms, 13 digits>-<counter, 4 hex>-<device, 8 hex>`, for example
 * `1760086800000-0003-9f3c21ab`. Plain string comparison gives chronological order, with the device part as the last
 * tiebreaker. Never compare HLCs any other way.
 */

/** The clock of rows created by first-launch seeding: anything a user does later beats it. */
export const SEED_HLC = '0000000000000-0000-00000000';

/** A remote clock more than this far ahead of this device's wall clock is refused (SYNC.md section 4). */
export const MAX_SKEW_MS = 24 * 60 * 60 * 1000;

/**
 * SYNC.md section 4: the device part is 8 hex characters. One exception, seen on the owner's phone on 2026-11-17: the
 * Android app built its clock with the placeholder id "local-device" (DatabaseModule.kt), which its own lax parser turned
 * into "localdev", so every change it stamped before that is fixed carries that suffix. Exactly that value is accepted so
 * those changes are not lost. It sorts after every hex suffix, so it only matters as the last tiebreaker between devices.
 * Nothing else that is not hex is accepted, and this desktop never writes it.
 */
export const LEGACY_PHONE_DEVICE_PART = 'localdev';
const HLC_PATTERN = /^(\d{13})-([0-9a-f]{4})-([0-9a-f]{8}|localdev)$/;
const MAX_COUNTER = 0xffff;

export interface ParsedHlc {
  wallMs: number;
  counter: number;
  device: string;
}

export class ClockSkewError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'ClockSkewError';
  }
}

export function isValidHlc(raw: unknown): raw is string {
  return typeof raw === 'string' && HLC_PATTERN.test(raw);
}

export function parseHlc(raw: string): ParsedHlc {
  const m = HLC_PATTERN.exec(raw);
  if (!m) {
    throw new Error(`Invalid HLC format: '${raw}'. Expected '<13 digits>-<4 hex>-<8 hex>'.`);
  }
  return { wallMs: Number(m[1]), counter: parseInt(m[2], 16), device: m[3] };
}

/** The 8-hex device part for a device id: dashes removed, lower case, first 8 characters (padded with zeros). */
export function deviceSuffix(deviceId: string): string {
  return deviceId.replace(/-/g, '').toLowerCase().slice(0, 8).padStart(8, '0');
}

export function formatHlc(wallMs: number, counter: number, deviceId: string): string {
  return `${String(wallMs).padStart(13, '0')}-${(counter & MAX_COUNTER).toString(16).padStart(4, '0')}-${deviceSuffix(deviceId)}`;
}

/** Negative, zero or positive, as the plain string comparison orders them. */
export function compareHlc(a: string, b: string): number {
  return a < b ? -1 : a > b ? 1 : 0;
}

export function isSkewed(remote: string, nowMs: number): boolean {
  return parseHlc(remote).wallMs > nowMs + MAX_SKEW_MS;
}

export interface HlcClockOptions {
  /** This device's id (`local_identity.id`); its first 8 hex characters end every clock value it issues. */
  deviceId: string;
  /** The last value issued, from storage. Defaults to the seed clock. */
  initial?: string;
  /** Wall clock in ms. Replaceable for tests. */
  now?: () => number;
  /** Called with every new value, so it can be stored in the same transaction as the write that uses it. */
  persist?: (hlc: string) => void;
  /**
   * Reads the latest stored value. Asked before every new value, so that a second clock on the same database (another
   * handle, another connection) can never issue a value the first one already did.
   */
  load?: () => string | undefined;
}

export class HlcClock {
  private last: ParsedHlc;
  private readonly deviceId: string;
  private readonly now: () => number;
  private readonly persist?: (hlc: string) => void;
  private readonly load?: () => string | undefined;

  constructor(options: HlcClockOptions) {
    this.deviceId = options.deviceId;
    this.now = options.now ?? Date.now;
    this.persist = options.persist;
    this.load = options.load;
    this.last = parseHlc(options.initial ?? SEED_HLC);
  }

  /** A local event: a value newer than every value this device has issued or seen. */
  tick(): string {
    this.refresh();
    const now = this.now();
    if (now > this.last.wallMs) {
      return this.advance(now, 0);
    }
    return this.advance(this.last.wallMs, this.last.counter + 1);
  }

  /** Folds in a value from another device and returns a value newer than both. Refuses a clock far in the future. */
  receive(remote: string): string {
    this.refresh();
    const now = this.now();
    const r = parseHlc(remote);
    if (r.wallMs > now + MAX_SKEW_MS) {
      throw new ClockSkewError(`Remote HLC clock skew exceeds 24h threshold: remote wall=${r.wallMs}, now=${now}`);
    }
    const wall = Math.max(this.last.wallMs, r.wallMs, now);
    let counter: number;
    if (wall === this.last.wallMs && wall === r.wallMs) counter = Math.max(this.last.counter, r.counter) + 1;
    else if (wall === this.last.wallMs) counter = this.last.counter + 1;
    else if (wall === r.wallMs) counter = r.counter + 1;
    else counter = 0;
    return this.advance(wall, counter);
  }

  /** The latest value issued (the seed clock if none yet). */
  current(): string {
    return formatHlc(this.last.wallMs, this.last.counter, this.last.device);
  }

  /** Takes over a newer value that someone else stored. */
  private refresh(): void {
    const stored = this.load?.();
    if (stored && isValidHlc(stored) && compareHlc(stored, formatHlc(this.last.wallMs, this.last.counter, this.last.device)) > 0) {
      this.last = parseHlc(stored);
    }
  }

  private advance(wallMs: number, counter: number): string {
    // The counter has 4 hex digits. If a burst ever filled it within one millisecond, move the wall time on by 1 ms
    // instead of wrapping around, which would make the value go backwards. (Android masks the counter; this only
    // differs in a case that needs 65,536 events in one millisecond.)
    if (counter > MAX_COUNTER) {
      wallMs += 1;
      counter = 0;
    }
    const raw = formatHlc(wallMs, counter, this.deviceId);
    this.last = parseHlc(raw);
    this.persist?.(raw);
    return raw;
  }
}

/**
 * The clock of this database: starts from `sync_local_state.last_hlc` and writes every new value back there, inside
 * whatever transaction is open, so a crash cannot reuse a value (SYNC.md section 4, "Persistence").
 */
export function createStoredClock(db: Database.Database, deviceId: string, now?: () => number): HlcClock {
  const row = db.prepare('SELECT last_hlc FROM sync_local_state WHERE id = 1').get() as { last_hlc: string } | undefined;
  const save = db.prepare('INSERT INTO sync_local_state (id, last_hlc) VALUES (1, ?) ON CONFLICT(id) DO UPDATE SET last_hlc = excluded.last_hlc');
  const read = db.prepare('SELECT last_hlc FROM sync_local_state WHERE id = 1');
  return new HlcClock({
    deviceId,
    initial: row?.last_hlc,
    now,
    persist: (hlc) => {
      save.run(hlc);
    },
    load: () => (read.get() as { last_hlc: string } | undefined)?.last_hlc,
  });
}
