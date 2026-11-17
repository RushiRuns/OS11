import os from 'node:os';
import type Database from 'better-sqlite3';
import type { SessionFactory } from './auth-gate.js';
import { listLanAddresses, pickAdvertisedHost, type LanAddress } from './lan-address.js';
import { buildPairingPayload, encodePairingPayload, type PairingPayload } from './pairing-payload.js';
import { PairingToken } from './pairing-token.js';
import { PeerRegistry, type PairedPeer } from './peers.js';
import { DEFAULT_PORT, type SyncLogger } from './protocol.js';
import type { SecretStore } from './secret-store.js';
import { SyncServer } from './sync-server.js';
import { getDeviceId } from './tracker.js';
import { loadOrCreateTlsIdentity } from './tls-identity.js';

/**
 * Everything the Settings page needs from sync, in one place: start and stop the server, the pairing code for the QR
 * code, the paired phones, unpairing. It owns the pieces (certificate, credential store secrets, paired phones, token,
 * server) and never throws for an expected problem: the reason is in `status().error`.
 */

export interface SyncStatus {
  running: boolean;
  port: number | null;
  /** The certificate's fingerprint: what a phone pins. */
  fingerprint: string | null;
  /** The address that goes into the QR code; null when this computer is not on a network. */
  advertisedHost: LanAddress | null;
  addresses: LanAddress[];
  peers: PairedPeer[];
  /** Phones connected right now and past the challenge. */
  connectedPeers: number;
  /** Why the server is not running, in words for the user; null when it is, or has not been asked to. */
  error: string | null;
  /** When a new certificate had to be made although one existed, why: phones paired before must pair again. */
  certificateReplacedBecause: string | null;
}

export type PairingCode =
  | { ok: true; payload: PairingPayload; text: string; expiresAt: number }
  | { ok: false; reason: 'not_running' | 'no_network' };

export interface SyncServiceOptions {
  db: Database.Database;
  secrets: SecretStore;
  /** The folder for the certificate file: the app's user data folder. */
  directory: string;
  /** The name shown on the phone. Defaults to this computer's name. */
  deviceName?: string;
  host?: string;
  port?: number;
  log?: SyncLogger;
  /** The session that takes over after authentication. */
  sessionFactory?: SessionFactory;
  now?: () => number;
  /** For tests: which network adapters to look at. */
  interfaces?: () => ReturnType<typeof os.networkInterfaces>;
  /** For tests. */
  limits?: ConstructorParameters<typeof SyncServer>[0]['limits'];
}

export class SyncService {
  private server: SyncServer | null = null;
  private registry: PeerRegistry;
  private token: PairingToken;
  private fingerprint: string | null = null;
  private error: string | null = null;
  private replacedBecause: string | null = null;
  private readonly listeners = new Set<() => void>();
  private starting: Promise<SyncStatus> | null = null;

  constructor(private readonly options: SyncServiceOptions) {
    this.registry = new PeerRegistry(options.db, options.secrets);
    this.token = new PairingToken({ now: options.now, onRotate: () => this.emit() });
  }

  /** Called whenever something the page shows may have changed. Returns a function that stops the calls. */
  onChange(listener: () => void): () => void {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }

  private emit(): void {
    for (const listener of this.listeners) {
      try {
        listener();
      } catch {
        // a listener that fails must not stop the others
      }
    }
  }

  async start(): Promise<SyncStatus> {
    if (this.server?.listening) return this.status();
    this.starting ??= this.doStart().finally(() => {
      this.starting = null;
    });
    return this.starting;
  }

  private async doStart(): Promise<SyncStatus> {
    const userLog = this.options.log ?? (() => undefined);
    try {
      this.error = null;
      const identity = await loadOrCreateTlsIdentity({ directory: this.options.directory, secrets: this.options.secrets, now: this.options.now ? () => new Date(this.options.now!()) : undefined });
      this.fingerprint = identity.fingerprint;
      this.replacedBecause = identity.replacedBecause;
      await this.registry.load();
      const server = new SyncServer({
        identity,
        registry: this.registry,
        pairingToken: this.token,
        desktop: { deviceId: getDeviceId(this.options.db), name: this.options.deviceName ?? os.hostname() },
        sessionFactory: this.options.sessionFactory,
        host: this.options.host,
        port: this.options.port ?? DEFAULT_PORT,
        limits: this.options.limits,
        log: (event) => {
          userLog(event);
          if (event.event === 'paired' || event.event === 'authenticated' || event.event === 'session_end') this.emit();
        },
      });
      await server.start();
      this.server = server;
    } catch (err) {
      this.server = null;
      this.error = err instanceof Error ? err.message : String(err);
    }
    this.emit();
    return this.status();
  }

  async stop(): Promise<void> {
    const server = this.server;
    this.server = null;
    await server?.stop();
    this.emit();
  }

  status(): SyncStatus {
    const interfaces = this.options.interfaces?.();
    return {
      running: this.server?.listening ?? false,
      port: this.server?.port ?? null,
      fingerprint: this.fingerprint,
      advertisedHost: pickAdvertisedHost(interfaces),
      addresses: listLanAddresses(interfaces),
      peers: this.registry.list(),
      connectedPeers: this.server?.authenticatedCount ?? 0,
      error: this.error,
      certificateReplacedBecause: this.replacedBecause,
    };
  }

  /** The code to show as a QR code now. It stops working when used, after five minutes, or when a new one is asked for. */
  pairingCode(): PairingCode {
    if (!this.server?.listening || this.server.port === null || this.fingerprint === null) return { ok: false, reason: 'not_running' };
    const host = pickAdvertisedHost(this.options.interfaces?.());
    if (!host) return { ok: false, reason: 'no_network' };
    const payload = buildPairingPayload({
      host: host.address,
      port: this.server.port,
      fingerprint: this.fingerprint,
      otp: this.token.value,
      deviceId: getDeviceId(this.options.db),
      name: this.options.deviceName ?? os.hostname(),
    });
    return { ok: true, payload, text: encodePairingPayload(payload), expiresAt: this.token.expiresAt };
  }

  /** A new code now; the old one stops working. */
  newPairingCode(): PairingCode {
    this.token.rotate();
    return this.pairingCode();
  }

  /** Forgets a phone: it has to scan a new code to sync again. */
  async unpair(deviceId: string): Promise<void> {
    await this.registry.unpair(deviceId);
    this.server?.kick(deviceId);
    this.emit();
  }
}
