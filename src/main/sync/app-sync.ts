import type Database from 'better-sqlite3';
import type { SyncPairingView, SyncPeerView, SyncUiState } from '@shared/types/index.js';
import type { DiscoveryFactory } from './discovery.js';
import type { SyncLogger } from './protocol.js';
import { qrSvg } from './qr-svg.js';
import type { BatchSummary } from './remote-writer.js';
import type { SecretStore } from './secret-store.js';
import { SyncService, type SyncServiceOptions, type SyncStatus } from './sync-service.js';

/**
 * The app's side of syncing with the phone, without Electron in it (so it can be tested): the owner's on/off choice
 * (kept as the setting `sync_enabled`, off until they turn it on), the state the Settings page shows, the pairing QR
 * code, and what the rest of the app must do when the phone's changes have arrived (screens read again, reminders are
 * scheduled). `app-sync-main.ts` plugs in the Electron parts.
 */

export const SYNC_ENABLED_SETTING = 'sync_enabled';

export interface SettingsLike {
  get<T>(key: string, defaultValue: T): T;
  set<T>(key: string, value: T): void;
}

export interface AppSyncDeps {
  /** The app's database. */
  db: Database.Database;
  secrets: SecretStore;
  /** Where the certificate file goes: the app's user data folder. */
  directory: string;
  settings: SettingsLike;
  /** `advertiseWithBonjour` in the app: lets the phone find this computer by itself. */
  discovery?: DiscoveryFactory;
  log?: SyncLogger;
  /** The page's state changed (a phone paired, connected, synced...). */
  notifyState: (state: SyncUiState) => void;
  /** The phone's changes arrived: the screens must read their data again. */
  notifyDataChanged: (summary: { entities: string[] }) => void;
  /** After the screens were told: what else the app does with new data (schedule reminders, the tray badge). */
  afterApplied?: (summary: { entities: string[] }) => void;
  /** How long after the last batch the screens are told, so a first sync of many batches reads once. Default 250 ms. */
  dataChangedDelayMs?: number;
  /** For tests: more options for the service (host, port, interfaces, push delay...). */
  service?: Partial<SyncServiceOptions>;
}

export class AppSync {
  /** The service underneath. The app goes through the methods of this class; tests also use it to play the phone. */
  readonly service: SyncService;
  private busy = false;
  private pendingEntities = new Set<string>();
  private dataTimer: ReturnType<typeof setTimeout> | null = null;
  private stateTimer: ReturnType<typeof setTimeout> | null = null;

  constructor(private readonly deps: AppSyncDeps) {
    this.service = new SyncService({
      db: deps.db,
      secrets: deps.secrets,
      directory: deps.directory,
      discovery: deps.discovery,
      log: deps.log,
      ...deps.service,
    });
    this.service.onChange(() => this.scheduleStateNotice());
    this.service.onApplied((_peerId, summary) => this.batchApplied(summary));
    // an attachment file arrived: the strip of that task can show it now
    this.service.onBlobReceived(() => this.batchApplied({ applied: 1, ignored: 0, parked: 0, rejected: 0, entities: ['attachments'] }));
  }

  /** At app start: turns sync on if the owner had left it on. Never throws; a failure is in the state. */
  async init(): Promise<void> {
    if (this.enabled) await this.start();
  }

  private get enabled(): boolean {
    return this.deps.settings.get<boolean>(SYNC_ENABLED_SETTING, false) === true;
  }

  private async start(): Promise<void> {
    this.busy = true;
    this.notifyState();
    try {
      await this.service.start();
    } finally {
      this.busy = false;
      this.notifyState();
    }
  }

  /** Switches sync on or off, and remembers the choice. */
  async setEnabled(enabled: boolean): Promise<SyncUiState> {
    this.deps.settings.set(SYNC_ENABLED_SETTING, enabled);
    if (enabled) {
      await this.start();
    } else {
      this.busy = true;
      this.notifyState();
      try {
        await this.service.stop();
      } finally {
        this.busy = false;
        this.notifyState();
      }
    }
    return this.getState();
  }

  getState(): SyncUiState {
    return toUiState(this.service.status(), this.enabled, this.busy);
  }

  /** The QR code to show now. */
  getPairing(): SyncPairingView {
    return this.pairingView(this.service.pairingCode());
  }

  /** A new QR code now; the old one stops working. */
  newPairing(): SyncPairingView {
    return this.pairingView(this.service.newPairingCode());
  }

  private pairingView(code: ReturnType<SyncService['pairingCode']>): SyncPairingView {
    if (!code.ok) return { ok: false, reason: code.reason };
    return { ok: true, svg: qrSvg(code.text), expiresAt: code.expiresAt, address: `${code.payload.host}:${code.payload.port}` };
  }

  async unpair(deviceId: string): Promise<SyncUiState> {
    await this.service.unpair(deviceId);
    return this.getState();
  }

  applyAnyway(deviceId: string): SyncUiState {
    this.service.applyAnyway(deviceId);
    return this.getState();
  }

  /** At quit: stops listening and withdraws the announcement. The owner's choice stays as it was. */
  async shutdown(): Promise<void> {
    if (this.dataTimer) clearTimeout(this.dataTimer);
    if (this.stateTimer) clearTimeout(this.stateTimer);
    this.dataTimer = this.stateTimer = null;
    await this.service.stop();
  }

  // --- telling the rest of the app ---------------------------------------------------------------------------------

  private notifyState(): void {
    try {
      this.deps.notifyState(this.getState());
    } catch {
      // the page may be closed
    }
  }

  /** Several changes in a row (a phone connecting, a batch, a disconnect) are one notice. */
  private scheduleStateNotice(): void {
    if (this.stateTimer) return;
    this.stateTimer = setTimeout(() => {
      this.stateTimer = null;
      this.notifyState();
    }, 50);
    this.stateTimer.unref?.();
  }

  private batchApplied(summary: BatchSummary): void {
    if (summary.applied === 0) return;
    for (const entity of summary.entities) this.pendingEntities.add(entity);
    if (this.dataTimer) clearTimeout(this.dataTimer);
    this.dataTimer = setTimeout(() => {
      this.dataTimer = null;
      const entities = [...this.pendingEntities].sort();
      this.pendingEntities = new Set();
      try {
        this.deps.notifyDataChanged({ entities });
      } catch {
        // no window to tell
      }
      try {
        this.deps.afterApplied?.({ entities });
      } catch (err) {
        this.deps.log?.({ event: 'error', message: `After the phone's changes: ${err instanceof Error ? err.message : String(err)}` });
      }
    }, this.deps.dataChangedDelayMs ?? 250);
    this.dataTimer.unref?.();
  }
}

export function toUiState(status: SyncStatus, enabled: boolean, busy: boolean): SyncUiState {
  const peers: SyncPeerView[] = status.peers.map((p) => ({
    id: p.id,
    name: p.name,
    pairedAt: p.pairedAt,
    lastSyncedAt: p.lastSyncedAt,
    connected: p.connected,
    clockWarning: p.clockWarning,
    applyingAnyway: p.applyingAnyway,
  }));
  return {
    enabled,
    running: status.running,
    busy,
    address: status.advertisedHost && status.port !== null ? `${status.advertisedHost.address}:${status.port}` : null,
    noNetwork: status.advertisedHost === null,
    error: status.error,
    fingerprintShort: status.fingerprint ? status.fingerprint.slice(0, 16) : null,
    certificateReplacedBecause: status.certificateReplacedBecause,
    discovery: status.discovery,
    peers,
    waitingChanges: status.waitingChanges,
    rejectedChanges: status.rejectedChanges,
  };
}
