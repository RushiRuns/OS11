import type Database from 'better-sqlite3';
import { newSecret } from './device-auth.js';
import { forgetSnapshotMark } from './outbox.js';
import type { SecretStore } from './secret-store.js';

/**
 * The phones this desktop is paired with. A phone is a row of `devices` (name, when it last connected) and a row of
 * `sync_peer_state` (how far each side has got); its device secret is in the credential store under `peer.<id>`, never in
 * the database. The secrets are read into memory when the server starts, so checking an answer to a challenge needs no
 * asynchronous call in the middle of a connection.
 */

const SECRET_PREFIX = 'peer.';
const MAX_ID_LENGTH = 128;
const MAX_NAME_LENGTH = 80;

export interface PairedPeer {
  id: string;
  name: string;
  /** ISO time of the last session, or null if it never got as far as one. */
  lastConnected: string | null;
  /** ISO time of the first pairing. */
  pairedAt: string;
}

export interface PeerCursors {
  /** The highest outbox number of ours that the phone confirmed. */
  lastSentSeq: number;
  /** The highest outbox number of the phone's that we applied. */
  lastReceivedSeq: number;
  lastSyncedAt: string | null;
}

/** A device id the phone sends is untrusted text: keep it to something harmless to store and to show. */
export function isAcceptableDeviceId(id: unknown): id is string {
  // eslint-disable-next-line no-control-regex
  return typeof id === 'string' && id.length > 0 && id.length <= MAX_ID_LENGTH && !/[\u0000-\u001f\u007f|]/.test(id);
}

export function cleanDeviceName(name: unknown): string {
  // eslint-disable-next-line no-control-regex
  const text = typeof name === 'string' ? name.replace(/[\u0000-\u001f\u007f]/g, ' ').trim() : '';
  return (text || 'Phone').slice(0, MAX_NAME_LENGTH);
}

export class PeerRegistry {
  private readonly secrets = new Map<string, string>();

  constructor(
    private readonly db: Database.Database,
    private readonly store: SecretStore,
    private readonly now: () => Date = () => new Date()
  ) {}

  /** Reads the secret of every paired phone from the credential store. Call once before the server starts. */
  async load(): Promise<void> {
    this.secrets.clear();
    for (const { id } of this.db.prepare('SELECT id FROM devices').all() as Array<{ id: string }>) {
      const secret = await this.store.get(SECRET_PREFIX + id);
      if (secret) this.secrets.set(id, secret);
    }
  }

  /** The secret of a paired phone, or null if it is not paired (or its secret is missing and it must pair again). */
  secretFor(deviceId: string): string | null {
    return this.secrets.get(deviceId) ?? null;
  }

  isPaired(deviceId: string): boolean {
    return this.secrets.has(deviceId);
  }

  list(): PairedPeer[] {
    return (
      this.db.prepare('SELECT id, device_name, last_connected, created_at FROM devices ORDER BY created_at, id').all() as Array<{
        id: string;
        device_name: string;
        last_connected: string | null;
        created_at: string;
      }>
    ).map((r) => ({ id: r.id, name: r.device_name, lastConnected: r.last_connected, pairedAt: r.created_at }));
  }

  cursors(deviceId: string): PeerCursors {
    const row = this.db
      .prepare('SELECT last_sent_seq, last_received_seq, last_synced_at FROM sync_peer_state WHERE peer_device_id = ?')
      .get(deviceId) as { last_sent_seq: number; last_received_seq: number; last_synced_at: string | null } | undefined;
    return { lastSentSeq: row?.last_sent_seq ?? 0, lastReceivedSeq: row?.last_received_seq ?? 0, lastSyncedAt: row?.last_synced_at ?? null };
  }

  /**
   * Pairs a phone: makes it a new device secret, stores it, and records the phone. Pairing a phone that is already
   * known gives it a new secret and keeps how far each side had got. Returns the secret to hand to the phone, once.
   */
  async pair(deviceId: string, deviceName: string): Promise<string> {
    if (!isAcceptableDeviceId(deviceId)) throw new Error('Not a usable device id');
    const secret = newSecret();
    // The credential store first: if it fails nothing else has changed.
    await this.store.set(SECRET_PREFIX + deviceId, secret);
    try {
      const nowIso = this.now().toISOString();
      this.db.transaction(() => {
        this.db
          .prepare(
            `INSERT INTO devices (id, device_name, device_type, last_connected, is_trusted, created_at)
             VALUES (?, ?, 'android', NULL, 1, ?)
             ON CONFLICT(id) DO UPDATE SET device_name = excluded.device_name, is_trusted = 1`
          )
          .run(deviceId, cleanDeviceName(deviceName), nowIso);
        this.db.prepare('INSERT OR IGNORE INTO sync_peer_state (peer_device_id) VALUES (?)').run(deviceId);
      })();
    } catch (err) {
      await this.store.delete(SECRET_PREFIX + deviceId).catch(() => undefined);
      throw err;
    }
    this.secrets.set(deviceId, secret);
    return secret;
  }

  /** Records that a phone completed a session's handshake. */
  touch(deviceId: string): void {
    this.db.prepare('UPDATE devices SET last_connected = ? WHERE id = ?').run(this.now().toISOString(), deviceId);
  }

  /** Forgets a phone: its secret, its row and its cursors. It has to pair again to sync. */
  async unpair(deviceId: string): Promise<void> {
    this.secrets.delete(deviceId);
    await this.store.delete(SECRET_PREFIX + deviceId);
    this.db.prepare('DELETE FROM devices WHERE id = ?').run(deviceId); // sync_peer_state goes with it
    forgetSnapshotMark(this.db, deviceId); // a snapshot that was on its way to this phone is not on its way to the next one
  }
}
