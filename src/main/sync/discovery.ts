import os from 'node:os';
import { PROTOCOL_VERSION, type SyncLogger } from './protocol.js';

/**
 * Lets the phone find this computer on the Wi-Fi without typing an address (SYNC.md section 9, "Discovery"): the wss
 * server is announced as the service `_os11-sync._tcp` with two TXT records, `dev` (this desktop's device id, the same
 * value as in the pairing QR code) and `v` (the protocol version as text).
 *
 * This is a convenience and never a trust decision: the phone checks the certificate fingerprint from the QR code and then
 * the challenge-response, whoever answers at the address. If announcing is not possible (the network blocks it, the
 * firewall refuses, the package cannot be loaded) sync still works through the address saved at pairing, so nothing here
 * throws: a problem is returned, and the Settings page can say so.
 *
 * Uses `bonjour-service` 1.4.4 (exact), loaded only when advertising starts. Two things about it that this module guards:
 * its default error handling THROWS inside the main process, and a socket error (another program holding the mDNS port, a
 * firewall) is emitted as an `error` event that nobody listens to unless we do.
 */

export const SERVICE_TYPE = 'os11-sync';
export const SERVICE_PROTOCOL = 'tcp';
/** A DNS label holds at most 63 bytes; "OS11 " takes five. Names with other characters are cut by characters, not bytes, then checked. */
const MAX_NAME_BYTES = 58;

/** What of the library this module uses, so tests can stand in for it. */
export interface PublishedService {
  readonly name: string;
  on?(event: string, listener: (...args: unknown[]) => void): unknown;
}
export interface BonjourLike {
  publish(config: ServiceConfig): PublishedService;
  unpublishAll(callback?: () => void): void;
  destroy(callback?: () => void): void;
  /** Where the library keeps its socket (private in its typings); an `error` event there must be listened to. */
  server?: { mdns?: { on(event: string, listener: (err: Error) => void): unknown } };
}
export interface ServiceConfig {
  name: string;
  type: string;
  protocol: 'tcp';
  port: number;
  txt: Record<string, string>;
  /** The phone looks for IPv4 only (SYNC.md section 9), and a link-local IPv6 address only costs it time. */
  disableIPv6: true;
}
export type BonjourLoader = (onError: (err: Error) => void) => Promise<BonjourLike>;

export interface Advertiser {
  /** The service name as announced (the library may add a number if another computer already uses the name). */
  readonly name: string;
  stop(): Promise<void>;
}

export type AdvertiseResult = { ok: true; advertiser: Advertiser } | { ok: false; reason: string };

export interface AdvertiseOptions {
  deviceId: string;
  deviceName: string;
  port: number;
  log?: SyncLogger;
  /** Called when the announcement fails after it started (the socket could not be bound, the network went away). */
  onProblem?: (reason: string) => void;
  /** For tests: replaces loading the real package. */
  load?: BonjourLoader;
}

/** What starts advertising. The production one is `advertiseWithBonjour`; tests and the server alone use none. */
export type DiscoveryFactory = (options: AdvertiseOptions) => Promise<AdvertiseResult>;

/** "OS11 <computer name>", cut to fit a DNS label. */
export function serviceName(deviceName: string): string {
  // A dot would split the name, and control characters have no place in one; both become spaces (and `\s` takes the rest).
  const clean = Array.from(deviceName, (c) => (c === '.' || c.charCodeAt(0) < 32 ? ' ' : c)).join('').replace(/\s+/g, ' ').trim() || 'computer';
  const letters = Array.from(clean); // whole characters, so a cut never splits one
  while (letters.length > 1 && Buffer.byteLength(letters.join(''), 'utf8') > MAX_NAME_BYTES) letters.pop();
  return `OS11 ${letters.join('').trim()}`;
}

export function buildServiceConfig(options: { deviceId: string; deviceName: string; port: number }): ServiceConfig {
  return {
    name: serviceName(options.deviceName),
    type: SERVICE_TYPE,
    protocol: SERVICE_PROTOCOL,
    port: options.port,
    txt: { dev: options.deviceId, v: String(PROTOCOL_VERSION) },
    disableIPv6: true,
  };
}

type BonjourConstructor = new (options: object, errorCallback: (err: Error) => void) => BonjourLike;

/** The package is CommonJS; depending on who loads it the class is `mod.Bonjour`, `mod.default.Bonjour` or `mod.default`. */
export function pickBonjourConstructor(mod: unknown): BonjourConstructor {
  const m = mod as { Bonjour?: unknown; default?: { Bonjour?: unknown } & object };
  const candidates = [m?.Bonjour, m?.default?.Bonjour, m?.default];
  const found = candidates.find((c) => typeof c === 'function');
  if (!found) throw new Error('the bonjour-service package has an unexpected shape');
  return found as BonjourConstructor;
}

const loadRealBonjour: BonjourLoader = async (onError) => {
  const Ctor = pickBonjourConstructor(await import('bonjour-service'));
  // The second argument replaces the library's own handler, which throws.
  return new Ctor({}, onError);
};

const STOP_TIMEOUT_MS = 1500;

export async function advertiseWithBonjour(options: AdvertiseOptions): Promise<AdvertiseResult> {
  const log = options.log ?? (() => undefined);
  let bonjour: BonjourLike | null = null;
  let stopped = false;
  const problem = (err: unknown): void => {
    const message = err instanceof Error ? err.message : String(err);
    log({ event: 'advertise_failed', message });
    if (!stopped) options.onProblem?.(message);
  };
  try {
    bonjour = await (options.load ?? loadRealBonjour)(problem);
    // A socket that cannot be bound is an `error` event on the library's socket; without a listener it would be thrown.
    bonjour.server?.mdns?.on('error', problem);
    const config = buildServiceConfig(options);
    const service = bonjour.publish(config);
    service.on?.('error', problem);
    log({ event: 'advertising', name: service.name ?? config.name, port: options.port });
    const handle = bonjour;
    return {
      ok: true,
      advertiser: {
        get name() {
          return service.name ?? config.name;
        },
        stop: () =>
          new Promise<void>((resolve) => {
            if (stopped) return resolve();
            stopped = true;
            const done = () => {
              clearTimeout(timer);
              resolve();
            };
            // The library calls back when its socket is closed; a program that never answers must not hang the app's quit.
            const timer = setTimeout(done, STOP_TIMEOUT_MS);
            timer.unref?.();
            try {
              handle.unpublishAll(() => {
                try {
                  handle.destroy(done);
                } catch {
                  done();
                }
              });
            } catch {
              done();
            }
          }),
      },
    };
  } catch (err) {
    stopped = true;
    try {
      bonjour?.destroy();
    } catch {
      // nothing more to clean up
    }
    const reason = err instanceof Error ? err.message : String(err);
    log({ event: 'advertise_failed', message: reason });
    return { ok: false, reason };
  }
}

/** The addresses the library would announce, as one string, to notice when the computer moves to another network. */
export function announcedAddresses(interfaces: ReturnType<typeof os.networkInterfaces> = os.networkInterfaces()): string {
  const out: string[] = [];
  for (const addrs of Object.values(interfaces)) {
    for (const a of addrs ?? []) if (!a.internal && a.mac !== '00:00:00:00:00:00' && a.family === 'IPv4') out.push(a.address);
  }
  return out.sort().join(',');
}
