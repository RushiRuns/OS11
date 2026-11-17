import { describe, it, expect } from 'vitest';
import Database from 'better-sqlite3';
import path from 'path';
import {
  HlcClock,
  ClockSkewError,
  SEED_HLC,
  MAX_SKEW_MS,
  parseHlc,
  formatHlc,
  deviceSuffix,
  compareHlc,
  isSkewed,
  isValidHlc,
  createStoredClock,
} from '../../src/main/sync/hlc.js';
import { runMigrations } from '../../src/main/migrations/runner.js';

const DEVICE = '9f3c21ab-1111-4222-8333-444455556666';

/** A clock with a hand-driven wall clock. */
function clockAt(start: number, initial?: string) {
  const time = { now: start };
  const clock = new HlcClock({ deviceId: DEVICE, now: () => time.now, initial });
  return { clock, time };
}

describe('HLC format (SYNC.md section 4)', () => {
  it('formats the documented example', () => {
    expect(formatHlc(1760086800000, 3, DEVICE)).toBe('1760086800000-0003-9f3c21ab');
  });

  it('takes the device part from the device id: no dashes, lower case, 8 characters, zero padded', () => {
    expect(deviceSuffix('9F3C21AB-1111-4222-8333-444455556666')).toBe('9f3c21ab');
    expect(deviceSuffix('ab')).toBe('000000ab');
    expect(deviceSuffix('3f2b8c1e-9d4a')).toBe('3f2b8c1e');
  });

  it('pads the wall time to 13 digits and writes the counter as 4 lower-case hex digits', () => {
    expect(formatHlc(10, 255, 'aaaa0001')).toBe('0000000000010-00ff-aaaa0001');
    expect(formatHlc(10, 0xffff, 'aaaa0001')).toBe('0000000000010-ffff-aaaa0001');
  });

  it('parses what it formats, and refuses anything else', () => {
    expect(parseHlc('1760086800000-0003-9f3c21ab')).toEqual({ wallMs: 1760086800000, counter: 3, device: '9f3c21ab' });
    expect(parseHlc(SEED_HLC)).toEqual({ wallMs: 0, counter: 0, device: '00000000' });
    for (const bad of ['', 'x', '1760086800000-0003', '1760086800000-0003-9F3C21AB', '176008680000-0003-9f3c21ab', '1760086800000_0003_9f3c21ab', '1760086800000-0003-9f3c21abc']) {
      expect(isValidHlc(bad), bad).toBe(false);
      expect(() => parseHlc(bad), bad).toThrow(/Invalid HLC/);
    }
  });

  it('accepts the one non-hex device part the owner\'s phone wrote ("localdev", from its placeholder "local-device"), and nothing like it', () => {
    expect(isValidHlc('1794909350665-0000-localdev')).toBe(true);
    expect(parseHlc('1794909350665-0000-localdev')).toEqual({ wallMs: 1794909350665, counter: 0, device: 'localdev' });
    for (const bad of ['1794909350665-0000-localdevx', '1794909350665-0000-localde', '1794909350665-0000-LOCALDEV', '1794909350665-0000-localdev ', '1794909350665-0000-otherdev', '1794909350665-0000-local-de', '1794909350665-0000-']) {
      expect(isValidHlc(bad), bad).toBe(false);
    }
    // it sorts after every hex suffix: it can only lose a tie on wall time and counter, as any suffix may
    expect(compareHlc('1794909350665-0000-localdev', '1794909350665-0000-ffffffff')).toBeGreaterThan(0);
    expect(compareHlc('1794909350665-0000-localdev', '1794909350666-0000-00000000')).toBeLessThan(0);
  });

  it('orders as plain strings do: by wall time, then counter, then device', () => {
    const ordered = [
      '0000000000009-0000-aaaa0001',
      '0000000000010-0000-aaaa0001',
      '0000000000010-0000-bbbb0002',
      '0000000000010-0001-aaaa0001',
      '0000000000011-0000-aaaa0001',
      '1760086800000-0000-aaaa0001',
    ];
    expect([...ordered].reverse().sort(compareHlc)).toEqual([
      '0000000000009-0000-aaaa0001',
      '0000000000010-0000-aaaa0001',
      '0000000000010-0000-bbbb0002',
      '0000000000010-0001-aaaa0001',
      '0000000000011-0000-aaaa0001',
      '1760086800000-0000-aaaa0001',
    ]);
    expect(compareHlc(ordered[0], ordered[1])).toBeLessThan(0);
    expect(compareHlc(ordered[1], ordered[1])).toBe(0);
    expect(compareHlc(ordered[2], ordered[1])).toBeGreaterThan(0);
  });
});

describe('HLC local events (tick)', () => {
  it('uses the wall time and counter 0 when the wall clock moved on', () => {
    const { clock } = clockAt(1000);
    expect(clock.tick()).toBe('0000000001000-0000-9f3c21ab');
  });

  it('counts up while the wall clock stands still', () => {
    const { clock } = clockAt(1000);
    expect(clock.tick()).toBe('0000000001000-0000-9f3c21ab');
    expect(clock.tick()).toBe('0000000001000-0001-9f3c21ab');
    expect(clock.tick()).toBe('0000000001000-0002-9f3c21ab');
  });

  it('never goes backwards when the wall clock does', () => {
    const { clock, time } = clockAt(5000);
    const a = clock.tick();
    time.now = 1000;
    const b = clock.tick();
    expect(compareHlc(b, a)).toBeGreaterThan(0);
    expect(b).toBe('0000000005000-0001-9f3c21ab');
  });

  it('goes back to counter 0 when the wall clock catches up', () => {
    const { clock, time } = clockAt(5000);
    clock.tick();
    clock.tick();
    time.now = 5001;
    expect(clock.tick()).toBe('0000000005001-0000-9f3c21ab');
  });

  it('starts after a stored value', () => {
    const { clock } = clockAt(1000, '0000000009000-0007-9f3c21ab');
    expect(clock.tick()).toBe('0000000009000-0008-9f3c21ab');
  });

  it('moves on by one millisecond instead of wrapping when the counter is full', () => {
    const { clock } = clockAt(1000, '0000000009000-ffff-9f3c21ab');
    const next = clock.tick();
    expect(next).toBe('0000000009001-0000-9f3c21ab');
    expect(compareHlc(next, '0000000009000-ffff-9f3c21ab')).toBeGreaterThan(0);
  });

  it('starts from the seed clock, which every real value beats', () => {
    const { clock } = clockAt(1);
    expect(clock.current()).toBe(SEED_HLC);
    expect(compareHlc(clock.tick(), SEED_HLC)).toBeGreaterThan(0);
  });
});

describe('HLC receiving a remote value (SYNC.md section 4)', () => {
  it('local wall time ahead of both: counter resets to 0', () => {
    const { clock } = clockAt(9000, '0000000005000-0004-9f3c21ab');
    expect(clock.receive('0000000006000-0009-aaaa0001')).toBe('0000000009000-0000-9f3c21ab');
  });

  it('remote wall time is the newest: its counter plus one', () => {
    const { clock } = clockAt(1000, '0000000002000-0004-9f3c21ab');
    expect(clock.receive('0000000008000-0009-aaaa0001')).toBe('0000000008000-000a-9f3c21ab');
  });

  it('local last is the newest: its counter plus one', () => {
    const { clock } = clockAt(1000, '0000000008000-0004-9f3c21ab');
    expect(clock.receive('0000000002000-0009-aaaa0001')).toBe('0000000008000-0005-9f3c21ab');
  });

  it('local last and remote tie on the wall time: the larger counter plus one', () => {
    const { clock } = clockAt(1000, '0000000008000-0004-9f3c21ab');
    expect(clock.receive('0000000008000-0009-aaaa0001')).toBe('0000000008000-000a-9f3c21ab');
    expect(clock.receive('0000000008000-0002-aaaa0001')).toBe('0000000008000-000b-9f3c21ab');
  });

  it('gives a value newer than both inputs, whatever they are', () => {
    const { clock } = clockAt(3000, '0000000003000-0002-9f3c21ab');
    const before = clock.current();
    const remote = '0000000003000-0005-aaaa0001';
    const merged = clock.receive(remote);
    expect(compareHlc(merged, before)).toBeGreaterThan(0);
    expect(compareHlc(merged, remote)).toBeGreaterThan(0);
  });

  it('refuses a remote clock more than 24 hours ahead, and accepts one just inside', () => {
    const now = 1_760_000_000_000;
    const { clock } = clockAt(now);
    const tooFar = formatHlc(now + MAX_SKEW_MS + 1, 0, 'aaaa0001');
    const fine = formatHlc(now + MAX_SKEW_MS, 0, 'aaaa0001');
    expect(isSkewed(tooFar, now)).toBe(true);
    expect(isSkewed(fine, now)).toBe(false);
    expect(() => clock.receive(tooFar)).toThrow(ClockSkewError);
    expect(() => clock.receive(fine)).not.toThrow();
  });

  it('leaves the clock untouched when it refuses a value', () => {
    const now = 1_760_000_000_000;
    const { clock } = clockAt(now, formatHlc(now - 10, 3, DEVICE));
    const before = clock.current();
    expect(() => clock.receive(formatHlc(now + MAX_SKEW_MS + 5, 0, 'aaaa0001'))).toThrow(ClockSkewError);
    expect(clock.current()).toBe(before);
  });
});

describe('HLC kept in the database (sync_local_state)', () => {
  function database() {
    const db = new Database(':memory:');
    db.pragma('foreign_keys = ON');
    runMigrations(db, path.resolve(__dirname, '../../src/main/migrations'));
    return db;
  }

  it('writes every new value to sync_local_state, so a restart continues after it', () => {
    const db = database();
    try {
      const time = { now: 1000 };
      const first = createStoredClock(db, DEVICE, () => time.now);
      const a = first.tick();
      const b = first.tick();
      expect(db.prepare('SELECT last_hlc FROM sync_local_state').get()).toEqual({ last_hlc: b });

      // "Restart": a new clock reads the stored value and cannot reuse a or b, even with the wall clock stuck.
      const second = createStoredClock(db, DEVICE, () => time.now);
      const c = second.tick();
      expect([a, b]).not.toContain(c);
      expect(compareHlc(c, b)).toBeGreaterThan(0);
    } finally {
      db.close();
    }
  });

  it('stores the value inside the open transaction, so a rolled back write does not keep it', () => {
    const db = database();
    try {
      const clock = createStoredClock(db, DEVICE, () => 5000);
      const seed = (db.prepare('SELECT last_hlc FROM sync_local_state').get() as { last_hlc: string }).last_hlc;
      const attempt = db.transaction(() => {
        clock.tick();
        throw new Error('write failed');
      });
      expect(() => attempt()).toThrow('write failed');
      expect(db.prepare('SELECT last_hlc FROM sync_local_state').get()).toEqual({ last_hlc: seed });
    } finally {
      db.close();
    }
  });
});
