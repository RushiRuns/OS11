import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { MemorySecretStore } from '../../src/main/sync/secret-store.js';
import { SyncService } from '../../src/main/sync/sync-service.js';
import { deviceSuffix } from '../../src/main/sync/hlc.js';
import { TestDevice } from './helpers/devices.js';
import { PhoneConnection, pairPhone as pairWithService, until } from './helpers/phone.js';

/**
 * The whole path, as it runs on the owner's computer: a `SyncService` listening on a real port with a real certificate
 * (the desktop), and a second complete database behind a real secure WebSocket client that pairs, signs in and syncs
 * (the phone). Only the QR scan is skipped: the test reads the code from the service.
 */

const wifi = (): ReturnType<typeof os.networkInterfaces> => ({
  'Wi-Fi': [{ address: '192.168.1.20', family: 'IPv4', internal: false, netmask: '255.255.255.0', mac: '00:00:00:00:00:00', cidr: null }],
});

describe('Sync end to end: a real server, a real secure connection, and two complete databases', () => {
  let desktop: TestDevice;
  let phone: TestDevice;
  let dir: string;
  let service: SyncService;
  let connections: PhoneConnection[];
  let secret = '';

  async function pairPhone(): Promise<{ port: number; fingerprint: string }> {
    secret = await pairWithService(service, phone, desktop);
    return { port: service.status().port!, fingerprint: service.status().fingerprint! };
  }

  async function connect(): Promise<PhoneConnection> {
    const { port, fingerprint } = { port: service.status().port!, fingerprint: service.status().fingerprint! };
    const connection = new PhoneConnection(phone, desktop.id, port, fingerprint, secret);
    connections.push(connection);
    await connection.open();
    return connection;
  }

  const same = () => JSON.stringify(desktop.state()) === JSON.stringify(phone.state());

  beforeEach(async () => {
    desktop = new TestDevice('Desktop');
    phone = new TestDevice('Pixel 8');
    dir = fs.mkdtempSync(path.join(os.tmpdir(), 'os11-sync-e2e-'));
    connections = [];
    service = new SyncService({ db: desktop.raw, secrets: new MemorySecretStore(), directory: dir, host: '127.0.0.1', port: 0, deviceName: 'Desktop', interfaces: wifi, pushDelayMs: 40 });
    await service.start();
    await pairPhone();
  });

  afterEach(async () => {
    vi.useRealTimers();
    for (const c of connections) c.close();
    await service.stop();
    desktop.close();
    phone.close();
    fs.rmSync(dir, { recursive: true, force: true });
  });

  it('the first sync brings both sides to the same data, and sends nothing back that was just received', async () => {
    const project = desktop.projects.create({ name: 'Launch' });
    const onDesktop = desktop.tasks.create({ title: 'Written on the desktop', project_id: project.id, priority: 2 });
    const onPhone = phone.tasks.create({ title: 'Written on the phone', notes: '<p>from the couch</p>' });
    await connect();
    await until('both sides hold both tasks', () => same() && Object.keys(phone.state().tasks).includes(onDesktop.id) && Object.keys(desktop.state().tasks).includes(onPhone.id));

    expect(desktop.state().tasks[onPhone.id]).toMatchObject({ title: 'Written on the phone', notes: '<p>from the couch</p>' });
    expect(phone.state().tasks[onDesktop.id]).toMatchObject({ title: 'Written on the desktop', project_id: project.id });
    // the phone's task arrived as the phone's own: it is not in the desktop's outbox, so it never bounces back
    expect(desktop.outbox().some((o) => o.entity === 'tasks' && o.entity_id === onPhone.id)).toBe(false);
    expect(desktop.dirty()).toBe(0);
    expect(desktop.raw.pragma('foreign_key_check')).toEqual([]);
    expect(service.status().peers[0]).toMatchObject({ id: phone.id, name: 'Pixel 8' });
    await until('the sync is written down', () => service.status().peers[0]!.lastSyncedAt !== null);
    expect(service.status().peers[0]!.connected).toBe(true);
    connections[0]!.close();
    await until('the phone shows as not connected after it leaves', () => !service.status().peers[0]!.connected);
  });

  it('a session with nothing new to exchange still counts as a sync: "last synced" moves', async () => {
    expect(service.status().peers[0]!.lastSyncedAt).toBeNull();
    await connect();
    await until('the session got as far as syncing', () => service.status().peers[0]!.lastSyncedAt !== null);
    expect(Date.now() - Date.parse(service.status().peers[0]!.lastSyncedAt!)).toBeLessThan(5000);
  });

  it('applies changes the owner\'s phone stamped with its placeholder device name "localdev"', async () => {
    const t = phone.tasks.create({ title: 'Stamped by the buggy clock', my_day_date: '2026-11-17' } as never);
    // the phone's own device part replaced by the placeholder, the way its log showed them
    const suffix = deviceSuffix(phone.id);
    phone.raw.prepare('UPDATE sync_queue SET payload = replace(payload, ?, ?)').run(`-${suffix}"`, '-localdev"');
    expect(JSON.stringify(phone.outbox().map((o) => o.payload))).toContain('-localdev');
    await connect();
    await until('the desktop has the task', () => desktop.state().tasks[t.id] !== undefined);
    expect(desktop.state().tasks[t.id]).toMatchObject({ title: 'Stamped by the buggy clock' });
  });

  it('changes made while connected travel both ways by themselves', async () => {
    const applied: number[] = [];
    service.onApplied((_peer, summary) => applied.push(summary.applied));
    await connect();
    await until('the first exchange is done', () => service.status().connectedPeers === 1 && same());

    const fromDesktop = desktop.tasks.create({ title: 'Made while connected' });
    await until('the phone has it', () => phone.state().tasks[fromDesktop.id] !== undefined);

    const fromPhone = phone.tasks.create({ title: 'Made on the phone while connected' });
    await until('the desktop has it', () => desktop.state().tasks[fromPhone.id] !== undefined);
    expect(applied.reduce((a, b) => a + b, 0)).toBeGreaterThan(0);

    desktop.tasks.update(fromPhone.id, { title: 'Renamed on the desktop' });
    await until('the phone has the new name', () => (phone.state().tasks[fromPhone.id]?.title as string) === 'Renamed on the desktop');
    expect(same()).toBe(true);
  });

  it('a resync_request over the real connection makes the desktop send everything it has again', async () => {
    const a = desktop.tasks.create({ title: 'First' });
    const b = desktop.tasks.create({ title: 'Second' });
    const connection = await connect();
    await until('the first exchange is done', () => same() && phone.state().tasks[b.id] !== undefined);
    const batches = () => connection.received.filter((f) => f.t === 'changes').length;
    const before = batches();

    connection.sendFrame({ t: 'resync_request', reason: 'user_asked' });

    await until('a snapshot batch arrives', () => batches() > before);
    const everything = connection.received
      .filter((f) => f.t === 'changes')
      .slice(before)
      .flatMap((f) => (f.items as Array<{ change: { entityId: string } }>).map((i) => i.change.entityId));
    expect(everything).toContain(a.id);
    expect(everything).toContain(b.id);
    expect(connection.refusedWith).toBeUndefined();
    expect(same()).toBe(true);
  });

  it('the later of two edits to the same field wins on both sides', async () => {
    const t = desktop.tasks.create({ title: 'Original' });
    await connect();
    await until('the phone has the task', () => phone.state().tasks[t.id] !== undefined);
    connections[0]!.close();
    await until('the connection is gone', () => service.status().connectedPeers === 0);

    desktop.tasks.update(t.id, { title: 'Desktop was first' });
    await new Promise((r) => setTimeout(r, 15));
    phone.tasks.update(t.id, { title: 'Phone came last' });
    await connect();
    await until('both hold the same title', () => same());
    expect(desktop.state().tasks[t.id]?.title).toBe('Phone came last');
  });

  it('after a reconnect only what is new travels: the cursors survive', async () => {
    const first = desktop.tasks.create({ title: 'First' });
    await connect();
    await until('the phone has it', () => phone.state().tasks[first.id] !== undefined);
    connections[0]!.close();
    await until('the connection is gone', () => service.status().connectedPeers === 0);
    const phoneOutboxBefore = phone.outbox().length;

    const second = desktop.tasks.create({ title: 'Second' });
    const third = phone.tasks.create({ title: 'Third' });
    const next = await connect();
    await until('both hold all three', () => same() && Object.keys(desktop.state().tasks).length === 3);

    expect(desktop.store.cursorFrom(phone.id)).toBe(phone.store.highestOutboxSeq());
    expect(phone.store.cursorFrom(desktop.id)).toBe(desktop.store.highestOutboxSeq());
    expect(desktop.state().tasks[third.id]).toBeDefined();
    expect(phone.state().tasks[second.id]).toBeDefined();
    expect(phone.outbox().length).toBe(phoneOutboxBefore + 1); // its own new task; nothing of the desktop's came back into it
    next.close();
  });

  it('a setting on the allowlist travels both ways over the real connection, and one that is not stays where it is', async () => {
    await connect();
    await until('connected', () => service.status().connectedPeers === 1);
    const settingOn = (d: TestDevice, key: string) => (d.raw.prepare('SELECT value FROM settings WHERE key = ?').get(key) as { value: string } | undefined)?.value;

    phone.db.prepare("INSERT OR REPLACE INTO settings (key, value) VALUES ('pomodoro_work_minutes', '45')").run();
    phone.db.prepare("INSERT OR REPLACE INTO settings (key, value) VALUES ('sidebar_show_all_tasks', 'true')").run();
    await until('the desktop has the phone\'s setting', () => settingOn(desktop, 'pomodoro_work_minutes') === '45');
    expect(settingOn(desktop, 'sidebar_show_all_tasks')).not.toBe('true'); // not on the allowlist: stays on the phone

    await new Promise((r) => setTimeout(r, 20));
    desktop.db.prepare("INSERT OR REPLACE INTO settings (key, value) VALUES ('day_starts_at', '\"06:15\"')").run();
    await until('the phone has the desktop\'s setting', () => settingOn(phone, 'day_starts_at') === '"06:15"');
  });

  it('a deleted task is deleted on the other side too', async () => {
    const t = desktop.tasks.create({ title: 'Short-lived' });
    await connect();
    await until('the phone has it', () => phone.state().tasks[t.id] !== undefined);
    desktop.tasks.permanentDelete(t.id);
    await until('the phone no longer has it', () => phone.state().tasks[t.id] === undefined);
    expect(same()).toBe(true);
  });

  describe('a phone whose clock is more than a day ahead', () => {
    it('is refused with a reason, shown on the page; "Apply anyway" lets it through, and only until it disconnects', async () => {
      vi.useFakeTimers({ toFake: ['Date'] });
      vi.setSystemTime(Date.now() + 2 * 24 * 60 * 60 * 1000);
      const wrong = phone.tasks.create({ title: 'Made with the clock two days ahead' });
      vi.useRealTimers();

      const refused = await connect();
      await until('the phone is told why', () => refused.refusedWith !== undefined);
      expect(refused.refusedWith).toBe('clock_skew');
      await until('the connection is closed', () => refused.closeCode !== null);
      expect(desktop.state().tasks[wrong.id]).toBeUndefined();
      expect(service.status().peers[0]!.clockWarning).toContain('more than a day ahead');

      service.applyAnyway(phone.id);
      expect(service.status().peers[0]!.applyingAnyway).toBe(true);
      await connect();
      await until('the desktop took the task', () => desktop.state().tasks[wrong.id] !== undefined);
      await until('everything is the same', () => same());
      expect(service.status().peers[0]!.clockWarning).toBeNull();

      connections[connections.length - 1]!.close();
      await until('the permission ends with the connection', () => !service.status().peers[0]!.applyingAnyway);
    });
  });

  it('keeps working for a phone that was unpaired and paired again', async () => {
    await connect();
    await until('connected', () => service.status().connectedPeers === 1);
    await service.unpair(phone.id);
    await until('disconnected', () => service.status().connectedPeers === 0);
    expect(service.status().peers).toEqual([]);

    const again = await pairPhone();
    expect(again.port).toBe(service.status().port);
    const t = desktop.tasks.create({ title: 'After pairing again' });
    await connect();
    await until('the phone has it', () => phone.state().tasks[t.id] !== undefined);
  });
});
