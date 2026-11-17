import os from 'node:os';
import type Database from 'better-sqlite3';
import type { SessionFactory } from './auth-gate.js';
import { unwrapDatabase } from './db-handle.js';
import { announcedAddresses, type AdvertiseResult, type Advertiser, type DiscoveryFactory } from './discovery.js';
import { listLanAddresses, pickAdvertisedHost, type LanAddress } from './lan-address.js';
import { buildPairingPayload, encodePairingPayload, type PairingPayload } from './pairing-payload.js';
import { PairingToken } from './pairing-token.js';
import { PeerRegistry, type PairedPeer } from './peers.js';
import { FileBlobStore } from './blob-store.js';
import { DesktopPeerStore } from './peer-store.js';
import { prunedThrough, pruneOutbox } from './outbox.js';
import { DEFAULT_PORT, type SyncLogger } from './protocol.js';
import { RemoteWriter, type BatchSummary } from './remote-writer.js';
import type { SecretStore } from './secret-store.js';
import { createSyncSessionFactory } from './session-adapter.js';
import { SyncServer } from './sync-server.js';
import type { SessionOptions } from './sync-session.js';
import { getDeviceId, onOutboxGrew } from './tracker.js';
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
  peers: SyncPeerStatus[];
  /** Phones connected right now and past the challenge. */
  connectedPeers: number;
  /** Changes from a phone that wait for a row that has not arrived yet (they are applied when it does). */
  waitingChanges: number;
  /** Changes from a phone that this desktop's tables refused; they are set aside in the conflict log, not lost silently. */
  rejectedChanges: number;
  /** Why the server is not running, in words for the user; null when it is, or has not been asked to. */
  error: string | null;
  /** When a new certificate had to be made although one existed, why: phones paired before must pair again. */
  certificateReplacedBecause: string | null;
  /**
   * Whether the phone can find this computer by itself (mDNS). `off`: not asked for. `failed`: it could not be started
   * or broke (`error` says why in words); sync still works through the address saved at pairing, or typed in.
   */
  discovery: { state: 'off' | 'announcing' | 'failed'; name: string | null; error: string | null };
}

/** A paired phone as the Settings page shows it. */
export interface SyncPeerStatus extends PairedPeer {
  /** ISO time of the last batch exchanged with this phone (either way); null if none yet. */
  lastSyncedAt: string | null;
  /**
   * Set when the phone's clock is more than a day ahead of this computer's, so its changes were refused. In words for
   * the user. "Apply anyway" (`applyAnyway`) accepts them; fixing the date on either device makes it go away.
   */
  clockWarning: string | null;
  /** True after "Apply anyway", until that phone's connection ends. */
  applyingAnyway: boolean;
  /** Connected right now and past the challenge. */
  connected: boolean;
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
  /** Replaces the sync session (for tests of the server alone). By default the real one: batches in both directions. */
  sessionFactory?: SessionFactory;
  /** Limits of the real session (batch size, resend time). For tests. */
  session?: SessionOptions;
  /** How long after a local change the phones are told about it, so a burst of edits goes out as one batch. Default 300 ms. */
  pushDelayMs?: number;
  /**
   * What announces this computer on the Wi-Fi (`advertiseWithBonjour` in the app). Not set: nothing is announced, which
   * is what tests of the server want (announcing opens a network port and may bring up the firewall question).
   */
  discovery?: DiscoveryFactory;
  /** How often to look for a change of network (another Wi-Fi, a cable) and announce again. Default 30 s. */
  discoveryRefreshMs?: number;
  now?: () => number;
  /** For tests: which network adapters to look at. */
  interfaces?: () => ReturnType<typeof os.networkInterfaces>;
  /** For tests. */
  limits?: ConstructorParameters<typeof SyncServer>[0]['limits'];
  /**
   * The folder attachment files are kept in (`<user data>/attachments`). Not set: attachment files are not transferred,
   * only their rows (what tests of the rest of sync want).
   */
  attachmentsDir?: string;
  /** Files larger than this many MB are not transferred (`sync_attachment_max_mb`, default 25). */
  attachmentMaxMb?: number;
}

export class SyncService {
  private server: SyncServer | null = null;
  private registry: PeerRegistry;
  private token: PairingToken;
  private fingerprint: string | null = null;
  private error: string | null = null;
  private replacedBecause: string | null = null;
  private readonly listeners = new Set<() => void>();
  private readonly appliedListeners = new Set<(peerId: string, summary: BatchSummary) => void>();
  private readonly blobListeners = new Set<(peerId: string, attachmentId: string) => void>();
  private readonly blobStore: FileBlobStore | null;
  private starting: Promise<SyncStatus> | null = null;
  private readonly db: Database.Database;
  private readonly writer: RemoteWriter;
  private readonly store: DesktopPeerStore;
  /** Phones for which the user chose "Apply anyway": their clock is accepted until their connection ends. */
  private readonly skewAllowed = new Set<string>();
  private stopWatchingOutbox: (() => void) | null = null;
  private pushTimer: ReturnType<typeof setTimeout> | null = null;
  private advertiser: Advertiser | null = null;
  private discoveryError: string | null = null;
  private discoveryTimer: ReturnType<typeof setInterval> | null = null;
  /** The addresses that were announced, to notice when they change. */
  private announced = '';
  private refreshing = false;

  constructor(private readonly options: SyncServiceOptions) {
    this.db = unwrapDatabase(options.db);
    this.registry = new PeerRegistry(options.db, options.secrets);
    this.token = new PairingToken({ now: options.now, onRotate: () => this.emit() });
    this.blobStore = options.attachmentsDir ? new FileBlobStore(this.db, options.attachmentsDir, { maxMb: options.attachmentMaxMb }) : null;
    this.writer = new RemoteWriter(this.db, options.now);
    this.store = new DesktopPeerStore(this.db, this.writer, {
      now: options.now,
      allowSkew: (peerId) => this.skewAllowed.has(peerId),
      onApplied: (peerId, summary) => this.batchApplied(peerId, summary),
      deleteFiles: (paths) => paths.forEach((p) => this.blobStore?.removeFile(p)),
    });
  }

  /** Called whenever something the page shows may have changed. Returns a function that stops the calls. */
  onChange(listener: () => void): () => void {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }

  /** Called after a batch from a phone was applied and committed, so the screens can read the data again. */
  onApplied(listener: (peerId: string, summary: BatchSummary) => void): () => void {
    this.appliedListeners.add(listener);
    return () => this.appliedListeners.delete(listener);
  }

  /** Called after an attachment file from a phone arrived, was checked and is in place, so the screens can show it. */
  onBlobReceived(listener: (peerId: string, attachmentId: string) => void): () => void {
    this.blobListeners.add(listener);
    return () => this.blobListeners.delete(listener);
  }

  private blobReceived(peerId: string, attachmentId: string): void {
    this.options.log?.({ event: 'note', deviceId: peerId, message: `Attachment ${attachmentId} received` });
    for (const listener of this.blobListeners) {
      try {
        listener(peerId, attachmentId);
      } catch {
        // a listener that fails must not stop the others, or the sync
      }
    }
  }

  private batchApplied(peerId: string, summary: BatchSummary): void {
    this.clearClockWarning(peerId);
    this.options.log?.({ event: 'applied', deviceId: peerId, ...summary });
    for (const listener of this.appliedListeners) {
      try {
        listener(peerId, summary);
      } catch {
        // a listener that fails must not stop the others, or the sync
      }
    }
    this.emit();
  }

  // --- the phone's clock ------------------------------------------------------------------------------------------

  private clockWarningOf(peerId: string): string | null {
    const row = this.db.prepare('SELECT value FROM sync_meta WHERE key = ?').get(`clock_skew:${peerId}`) as { value: string } | undefined;
    return row?.value ?? null;
  }

  private recordClockWarning(peerId: string, message: string): void {
    this.db.prepare('INSERT INTO sync_meta (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value').run(`clock_skew:${peerId}`, message);
  }

  private clearClockWarning(peerId: string): void {
    this.db.prepare('DELETE FROM sync_meta WHERE key = ?').run(`clock_skew:${peerId}`);
  }

  /**
   * "Apply anyway": accept this phone's changes although its clock is more than a day ahead. It holds until the
   * phone's connection ends, so one tap covers the whole sync. The phone tries again on its own.
   */
  applyAnyway(peerId: string): void {
    this.skewAllowed.add(peerId);
    this.emit();
  }

  // --- sending what changed here ----------------------------------------------------------------------------------

  /** A local change was tracked: after a short pause (never inside the write itself) the connected phones are offered it. */
  private schedulePush(): void {
    if (this.pushTimer) return;
    this.pushTimer = setTimeout(() => {
      this.pushTimer = null;
      try {
        this.server?.pollSessions();
      } catch {
        // the next change, or the resend timer, tries again
      }
    }, this.options.pushDelayMs ?? 300);
    this.pushTimer.unref?.();
  }

  private buildSessionFactory(): SessionFactory {
    if (this.options.sessionFactory) return this.options.sessionFactory;
    const inner = createSyncSessionFactory({
      store: this.store,
      registry: this.registry,
      log: this.options.log,
      options: this.options.session,
      blobStore: this.blobStore ?? undefined,
      onBlobReceived: (peerId, attachmentId) => this.blobReceived(peerId, attachmentId),
      onClockSkew: (peerId) => {
        this.recordClockWarning(peerId, "This phone's clock is more than a day ahead of this computer's, so its changes were not applied. Check the date and time on both, or choose Apply anyway.");
        this.emit();
      },
    });
    return (peer) => {
      try {
        this.writer.purgeStalePending(); // changes that waited more than 14 days for a row that never came
      } catch {
        // housekeeping only
      }
      this.pruneOutboxSafely();
      return inner(peer);
    };
  }

  /** Deletes outbox rows every phone has confirmed (SYNC.md section 8). Housekeeping: a failure is only logged. */
  private pruneOutboxSafely(): void {
    try {
      const deleted = pruneOutbox(this.db, { now: this.options.now });
      if (deleted > 0) this.options.log?.({ event: 'outbox_pruned', deleted, prunedThrough: prunedThrough(this.db) });
    } catch (err) {
      this.options.log?.({ event: 'error', message: `The outbox could not be cleaned up: ${err instanceof Error ? err.message : String(err)}` });
    }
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
      this.pruneOutboxSafely();
      const server = new SyncServer({
        identity,
        registry: this.registry,
        pairingToken: this.token,
        desktop: { deviceId: getDeviceId(this.options.db), name: this.deviceName() },
        sessionFactory: this.buildSessionFactory(),
        host: this.options.host,
        port: this.options.port ?? DEFAULT_PORT,
        limits: this.options.limits,
        log: (event) => {
          userLog(event);
          if (event.event === 'session_end' && event.deviceId) this.skewAllowed.delete(event.deviceId);
          if (event.event === 'paired' || event.event === 'authenticated' || event.event === 'session_end') this.emit();
        },
      });
      await server.start();
      this.server = server;
      this.stopWatchingOutbox?.();
      this.stopWatchingOutbox = onOutboxGrew(() => this.schedulePush());
    } catch (err) {
      this.server = null;
      this.error = err instanceof Error ? err.message : String(err);
    }
    // After the server: what is announced is its port. A failure to announce never stops the server.
    if (this.server) {
      await this.startDiscovery();
      this.watchNetwork();
    }
    this.emit();
    return this.status();
  }

  async stop(): Promise<void> {
    const server = this.server;
    this.server = null;
    this.stopWatchingOutbox?.();
    this.stopWatchingOutbox = null;
    if (this.pushTimer) clearTimeout(this.pushTimer);
    this.pushTimer = null;
    this.skewAllowed.clear();
    if (this.discoveryTimer) clearInterval(this.discoveryTimer);
    this.discoveryTimer = null;
    await this.stopDiscovery();
    await server?.stop();
    this.emit();
  }

  // --- being found on the Wi-Fi -----------------------------------------------------------------------------------

  private deviceName(): string {
    return this.options.deviceName ?? os.hostname();
  }

  /** Announces the server's port. Replaces an earlier announcement. Never throws. */
  private async startDiscovery(): Promise<void> {
    const factory = this.options.discovery;
    const server = this.server;
    await this.stopDiscovery();
    if (!factory || !server?.listening || server.port === null) return;
    this.announced = announcedAddresses(this.options.interfaces?.());
    let result: AdvertiseResult;
    try {
      result = await factory({
        deviceId: getDeviceId(this.db),
        deviceName: this.deviceName(),
        port: server.port,
        log: this.options.log,
        onProblem: (reason) => {
          if (this.server !== server) return;
          this.discoveryError = reason;
          this.emit();
        },
      });
    } catch (err) {
      result = { ok: false, reason: err instanceof Error ? err.message : String(err) };
    }
    if (!result.ok) {
      this.discoveryError = result.reason;
      return;
    }
    if (this.server !== server) {
      // stopped while it was starting
      await result.advertiser.stop();
      return;
    }
    this.advertiser = result.advertiser;
  }

  private async stopDiscovery(): Promise<void> {
    const advertiser = this.advertiser;
    this.advertiser = null;
    this.discoveryError = null;
    try {
      await advertiser?.stop();
    } catch {
      // it is being shut down anyway
    }
  }

  /** A laptop that moves to another Wi-Fi has other addresses: what was announced is then wrong, so it is announced again. */
  private watchNetwork(): void {
    if (!this.options.discovery || this.discoveryTimer) return;
    this.discoveryTimer = setInterval(() => {
      if (this.refreshing || !this.server) return;
      if (announcedAddresses(this.options.interfaces?.()) === this.announced) return;
      this.refreshing = true;
      this.startDiscovery()
        .then(() => this.emit())
        .finally(() => {
          this.refreshing = false;
        });
    }, this.options.discoveryRefreshMs ?? 30_000);
    this.discoveryTimer.unref?.();
  }

  status(): SyncStatus {
    const interfaces = this.options.interfaces?.();
    const connectedIds = new Set(this.server?.authenticatedDeviceIds ?? []);
    return {
      running: this.server?.listening ?? false,
      port: this.server?.port ?? null,
      fingerprint: this.fingerprint,
      advertisedHost: pickAdvertisedHost(interfaces),
      addresses: listLanAddresses(interfaces),
      peers: this.registry.list().map((peer) => ({
        ...peer,
        lastSyncedAt: this.lastSyncedAt(peer.id),
        clockWarning: this.clockWarningOf(peer.id),
        applyingAnyway: this.skewAllowed.has(peer.id),
        connected: connectedIds.has(peer.id),
      })),
      connectedPeers: this.server?.authenticatedCount ?? 0,
      waitingChanges: this.writer.pendingCount(),
      rejectedChanges: (this.db.prepare("SELECT COUNT(*) AS n FROM sync_conflict_log WHERE field = '__rejected__'").get() as { n: number }).n,
      error: this.error,
      certificateReplacedBecause: this.replacedBecause,
      discovery: {
        state: this.discoveryError ? 'failed' : this.advertiser ? 'announcing' : 'off',
        name: this.advertiser?.name ?? null,
        error: this.discoveryError,
      },
    };
  }

  private lastSyncedAt(peerId: string): string | null {
    // The last batch exchanged, or the last session that got as far as syncing (a session with nothing new to say
    // exchanges no batch, but it did sync): whichever is later.
    const row = this.db
      .prepare('SELECT s.last_synced_at AS at, d.last_connected AS contact FROM devices d LEFT JOIN sync_peer_state s ON s.peer_device_id = d.id WHERE d.id = ?')
      .get(peerId) as { at: string | null; contact: string | null } | undefined;
    const times = [row?.at, row?.contact].filter((t): t is string => typeof t === 'string' && Number.isFinite(Date.parse(t)));
    return times.length === 0 ? null : times.reduce((a, b) => (Date.parse(a) >= Date.parse(b) ? a : b));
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
      name: this.deviceName(),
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
    this.skewAllowed.delete(deviceId);
    this.clearClockWarning(deviceId);
    this.server?.kick(deviceId);
    this.emit();
  }
}
