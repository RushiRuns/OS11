import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import Database from 'better-sqlite3';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { runMigrations } from '../../src/main/migrations/runner.js';
import type { AdvertiseOptions, AdvertiseResult, Advertiser, DiscoveryFactory } from '../../src/main/sync/discovery.js';
import { MemorySecretStore } from '../../src/main/sync/secret-store.js';
import { SyncService } from '../../src/main/sync/sync-service.js';

type Interfaces = ReturnType<typeof os.networkInterfaces>;
const adapter = (address: string): Interfaces => ({ 'Wi-Fi': [{ address, family: 'IPv4', internal: false, netmask: '255.255.255.0', mac: '00:11:22:33:44:55', cidr: null }] });

const until = async (what: string, check: () => boolean, ms = 3000): Promise<void> => {
  const start = Date.now();
  while (!check()) {
    if (Date.now() - start > ms) throw new Error(`Gave up waiting for: ${what}`);
    await new Promise((r) => setTimeout(r, 10));
  }
};

/** A discovery that records what the service asks of it, without opening a network port. */
function fakeDiscovery() {
  const started: AdvertiseOptions[] = [];
  const stopped: string[] = [];
  let next: () => Promise<AdvertiseResult> = async () => ({ ok: true, advertiser: makeAdvertiser(`OS11 Desk #${started.length}`) });
  const makeAdvertiser = (name: string): Advertiser => ({
    name,
    stop: async () => {
      stopped.push(name);
    },
  });
  const factory: DiscoveryFactory = async (options) => {
    started.push(options);
    return next();
  };
  return { factory, started, stopped, willReturn: (fn: () => Promise<AdvertiseResult>) => (next = fn), makeAdvertiser };
}

describe('SyncService: being found on the Wi-Fi', () => {
  let db: Database.Database;
  let dir: string;
  let interfaces: Interfaces;
  let service: SyncService;

  const make = (discovery?: DiscoveryFactory, extra: Partial<ConstructorParameters<typeof SyncService>[0]> = {}) =>
    new SyncService({ db, secrets: new MemorySecretStore(), directory: dir, host: '127.0.0.1', port: 0, deviceName: 'Rushi-Desktop', interfaces: () => interfaces, discovery, discoveryRefreshMs: 15, ...extra });

  beforeEach(() => {
    db = new Database(':memory:');
    db.pragma('foreign_keys = ON');
    runMigrations(db, path.resolve(__dirname, '../../src/main/migrations'));
    dir = fs.mkdtempSync(path.join(os.tmpdir(), 'os11-sync-discovery-'));
    interfaces = adapter('192.168.1.20');
  });
  afterEach(async () => {
    await service?.stop();
    db.close();
    fs.rmSync(dir, { recursive: true, force: true });
  });

  it('announces nothing unless it is given a way to, and says so', async () => {
    service = make();
    const status = await service.start();
    expect(status.running).toBe(true);
    expect(status.discovery).toEqual({ state: 'off', name: null, error: null });
  });

  it('announces the server with this desktop id, its name and the port it listens on, after it listens', async () => {
    const fake = fakeDiscovery();
    service = make(fake.factory);
    const status = await service.start();
    const code = service.pairingCode();
    if (!code.ok) throw new Error('no code');

    expect(fake.started).toHaveLength(1);
    expect(fake.started[0]).toMatchObject({ deviceId: code.payload.dev, deviceName: 'Rushi-Desktop', port: status.port });
    expect(status.port).toBeGreaterThan(0);
    expect(status.discovery).toEqual({ state: 'announcing', name: 'OS11 Desk #1', error: null });
  });

  it('withdraws the announcement when it stops, and announces again when it is started again', async () => {
    const fake = fakeDiscovery();
    service = make(fake.factory);
    await service.start();
    await service.stop();
    expect(fake.stopped).toEqual(['OS11 Desk #1']);
    expect(service.status().discovery.state).toBe('off');

    await service.start();
    expect(fake.started).toHaveLength(2);
    expect(service.status().discovery.state).toBe('announcing');
  });

  describe('when it cannot announce', () => {
    it('keeps the server running and says why', async () => {
      const fake = fakeDiscovery();
      fake.willReturn(async () => ({ ok: false, reason: 'bind EACCES 0.0.0.0:5353' }));
      service = make(fake.factory);
      const status = await service.start();

      expect(status.running).toBe(true);
      expect(status.error).toBeNull();
      expect(status.discovery).toEqual({ state: 'failed', name: null, error: 'bind EACCES 0.0.0.0:5353' });
      expect(service.pairingCode().ok).toBe(true); // pairing by QR code does not depend on it
    });

    it('treats a factory that throws the same way', async () => {
      const fake = fakeDiscovery();
      fake.willReturn(async () => {
        throw new Error('boom');
      });
      service = make(fake.factory);
      const status = await service.start();
      expect(status.running).toBe(true);
      expect(status.discovery).toMatchObject({ state: 'failed', error: 'boom' });
    });

    it('tells the page when the announcement breaks after it started', async () => {
      const fake = fakeDiscovery();
      service = make(fake.factory);
      let changes = 0;
      service.onChange(() => (changes += 1));
      await service.start();
      const before = changes;

      fake.started[0]!.onProblem?.('bind EADDRINUSE 0.0.0.0:5353');
      expect(changes).toBeGreaterThan(before);
      expect(service.status().discovery).toMatchObject({ state: 'failed', error: 'bind EADDRINUSE 0.0.0.0:5353' });
    });

    it('does not announce when the server stopped while the announcement was starting, and does not leave it running', async () => {
      const fake = fakeDiscovery();
      let finish!: () => void;
      const late = fake.makeAdvertiser('OS11 Late');
      fake.willReturn(
        () =>
          new Promise<AdvertiseResult>((resolve) => {
            finish = () => resolve({ ok: true, advertiser: late });
          })
      );
      service = make(fake.factory);
      const starting = service.start();
      await until('the announcement was asked for', () => fake.started.length === 1);
      const stopping = service.stop(); // the owner switches sync off in that moment
      finish();
      await Promise.all([starting, stopping]);
      await until('the late announcement was withdrawn', () => fake.stopped.includes('OS11 Late'));
      expect(service.status().discovery.state).toBe('off');
    });
  });

  describe('moving to another network', () => {
    it('announces again, from the new addresses, when the computer changes network', async () => {
      const fake = fakeDiscovery();
      service = make(fake.factory);
      await service.start();
      expect(fake.started).toHaveLength(1);

      interfaces = adapter('10.0.0.7'); // another Wi-Fi
      await until('announced again', () => fake.started.length === 2);
      expect(fake.stopped).toEqual(['OS11 Desk #1']);
      await until('the new announcement is the current one', () => service.status().discovery.name === 'OS11 Desk #2');
    });

    it('does not announce again while the network stays the same', async () => {
      const fake = fakeDiscovery();
      service = make(fake.factory);
      await service.start();
      await new Promise((r) => setTimeout(r, 120)); // several checks
      expect(fake.started).toHaveLength(1);
      expect(fake.stopped).toEqual([]);
    });

    it('tries again on the new network after a failure on the old one', async () => {
      const fake = fakeDiscovery();
      fake.willReturn(async () => ({ ok: false, reason: 'no network' }));
      service = make(fake.factory);
      await service.start();
      expect(service.status().discovery.state).toBe('failed');

      fake.willReturn(async () => ({ ok: true, advertiser: fake.makeAdvertiser('OS11 Back') }));
      interfaces = adapter('10.0.0.7');
      await until('announcing', () => service.status().discovery.state === 'announcing');
      expect(service.status().discovery.error).toBeNull();
    });
  });
});
