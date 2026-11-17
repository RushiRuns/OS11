import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import Database from 'better-sqlite3';
import path from 'node:path';
import { runMigrations } from '../../src/main/migrations/runner.js';
import { PeerRegistry, isAcceptableDeviceId, cleanDeviceName } from '../../src/main/sync/peers.js';
import { MemorySecretStore } from '../../src/main/sync/secret-store.js';

describe('Paired phones', () => {
  let db: Database.Database;
  let store: MemorySecretStore;
  let registry: PeerRegistry;
  const time = { now: new Date('2026-11-17T10:00:00.000Z') };

  beforeEach(() => {
    db = new Database(':memory:');
    db.pragma('foreign_keys = ON');
    runMigrations(db, path.resolve(__dirname, '../../src/main/migrations'));
    store = new MemorySecretStore();
    registry = new PeerRegistry(db, store, () => time.now);
  });
  afterEach(() => db.close());

  const everythingInTheDatabase = () => {
    const tables = (db.prepare("SELECT name FROM sqlite_master WHERE type = 'table'").all() as Array<{ name: string }>).map((t) => t.name);
    return tables.map((t) => JSON.stringify(db.prepare(`SELECT * FROM "${t}"`).all())).join('\n');
  };

  it('pairs a phone: a row, empty cursors, and a 64-character secret that is only in the credential store', async () => {
    const secret = await registry.pair('phone-1', 'Pixel 8');

    expect(secret).toMatch(/^[0-9a-f]{64}$/);
    expect(registry.secretFor('phone-1')).toBe(secret);
    expect(registry.isPaired('phone-1')).toBe(true);
    expect(await store.get('peer.phone-1')).toBe(secret);
    expect(registry.list()).toEqual([{ id: 'phone-1', name: 'Pixel 8', lastConnected: null, pairedAt: '2026-11-17T10:00:00.000Z' }]);
    expect(registry.cursors('phone-1')).toEqual({ lastSentSeq: 0, lastReceivedSeq: 0, lastSyncedAt: null });
    expect(db.prepare('SELECT device_type, is_trusted FROM devices').get()).toEqual({ device_type: 'android', is_trusted: 1 });
  });

  it('never puts the secret in the database', async () => {
    const secret = await registry.pair('phone-1', 'Pixel 8');
    expect(everythingInTheDatabase()).not.toContain(secret);
  });

  it('gives every pairing its own secret, and a re-paired phone a new one, keeping how far each side had got', async () => {
    const first = await registry.pair('phone-1', 'Pixel 8');
    db.prepare('UPDATE sync_peer_state SET last_sent_seq = 40, last_received_seq = 17, last_synced_at = ? WHERE peer_device_id = ?').run('2026-11-17T09:00:00.000Z', 'phone-1');

    const second = await registry.pair('phone-1', 'Pixel 8 (renamed)');

    expect(second).not.toBe(first);
    expect(registry.secretFor('phone-1')).toBe(second);
    expect(await store.get('peer.phone-1')).toBe(second);
    expect(registry.list()).toHaveLength(1);
    expect(registry.list()[0].name).toBe('Pixel 8 (renamed)');
    expect(registry.list()[0].pairedAt).toBe('2026-11-17T10:00:00.000Z'); // the first pairing's date stays
    expect(registry.cursors('phone-1')).toEqual({ lastSentSeq: 40, lastReceivedSeq: 17, lastSyncedAt: '2026-11-17T09:00:00.000Z' });
  });

  it('keeps several phones apart', async () => {
    const a = await registry.pair('phone-a', 'A');
    const b = await registry.pair('phone-b', 'B');
    expect(a).not.toBe(b);
    expect(registry.secretFor('phone-a')).toBe(a);
    expect(registry.secretFor('phone-b')).toBe(b);
    expect(registry.secretFor('phone-c')).toBeNull();
    expect(registry.list().map((p) => p.id)).toEqual(['phone-a', 'phone-b']);
  });

  it('remembers when a phone last connected', async () => {
    await registry.pair('phone-1', 'P');
    time.now = new Date('2026-11-18T08:30:00.000Z');
    registry.touch('phone-1');
    expect(registry.list()[0].lastConnected).toBe('2026-11-18T08:30:00.000Z');
    time.now = new Date('2026-11-17T10:00:00.000Z');
  });

  it('forgets everything about a phone it unpairs: secret, row and cursors', async () => {
    const secret = await registry.pair('phone-1', 'P');
    await registry.pair('phone-2', 'Q');

    await registry.unpair('phone-1');

    expect(registry.secretFor('phone-1')).toBeNull();
    expect(registry.isPaired('phone-1')).toBe(false);
    expect(await store.get('peer.phone-1')).toBeNull();
    expect(registry.list().map((p) => p.id)).toEqual(['phone-2']);
    expect(db.prepare("SELECT COUNT(*) AS n FROM sync_peer_state WHERE peer_device_id = 'phone-1'").get()).toEqual({ n: 0 });
    expect(everythingInTheDatabase()).not.toContain(secret);
    expect(registry.secretFor('phone-2')).not.toBeNull(); // the other phone is untouched
  });

  it('reads the secrets back from the credential store after a restart', async () => {
    const secret = await registry.pair('phone-1', 'P');
    const restarted = new PeerRegistry(db, store, () => time.now);
    expect(restarted.secretFor('phone-1')).toBeNull(); // not loaded yet
    await restarted.load();
    expect(restarted.secretFor('phone-1')).toBe(secret);
  });

  it('cannot let a phone in whose secret has gone missing: it must pair again', async () => {
    await registry.pair('phone-1', 'P');
    await store.delete('peer.phone-1');
    const restarted = new PeerRegistry(db, store, () => time.now);
    await restarted.load();
    expect(restarted.isPaired('phone-1')).toBe(false);
    expect(restarted.list()).toHaveLength(1); // still listed, so the user can remove it
  });

  it('changes nothing when the credential store fails while pairing', async () => {
    const failing = {
      get: async () => null,
      set: async () => {
        throw new Error('credential store is locked');
      },
      delete: async () => undefined,
    };
    const broken = new PeerRegistry(db, failing, () => time.now);
    await expect(broken.pair('phone-1', 'P')).rejects.toThrow('locked');
    expect(broken.list()).toEqual([]);
    expect(broken.isPaired('phone-1')).toBe(false);
  });

  it('removes the secret again when the database refuses the new row', async () => {
    db.exec('DROP TABLE sync_peer_state'); // makes the second half of the pairing fail
    await expect(registry.pair('phone-1', 'P')).rejects.toThrow();
    expect(await store.get('peer.phone-1')).toBeNull();
    expect(registry.isPaired('phone-1')).toBe(false);
    expect(db.prepare('SELECT COUNT(*) AS n FROM devices').get()).toEqual({ n: 0 }); // the whole pairing rolled back
  });

  describe('untrusted text from a phone', () => {
    it('accepts an ordinary id and refuses one that is empty, too long, has control characters or the | of a composite key', () => {
      expect(isAcceptableDeviceId('3f2b8c1e-9d4a-4b6e-8a17-0c5d2e9f1a64')).toBe(true);
      expect(isAcceptableDeviceId('tëlefön-ü')).toBe(true);
      for (const bad of ['', 'x'.repeat(129), 'a\nb', 'a\u0000b', 'a|b', null, undefined, 5, {}]) {
        expect(isAcceptableDeviceId(bad), String(bad)).toBe(false);
      }
    });

    it('cleans a name: control characters become spaces, it is trimmed and cut, and an empty one is "Phone"', () => {
      expect(cleanDeviceName('  Pixel 8  ')).toBe('Pixel 8');
      expect(cleanDeviceName('a\nb\tc')).toBe('a b c');
      expect(cleanDeviceName('x'.repeat(200))).toHaveLength(80);
      expect(cleanDeviceName('')).toBe('Phone');
      expect(cleanDeviceName(undefined)).toBe('Phone');
      expect(cleanDeviceName(42)).toBe('Phone');
    });

    it('refuses to pair a phone with an unusable id', async () => {
      await expect(registry.pair('', 'P')).rejects.toThrow('usable device id');
      await expect(registry.pair('a|b', 'P')).rejects.toThrow('usable device id');
      expect(registry.list()).toEqual([]);
    });
  });
});
