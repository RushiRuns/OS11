import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { MemorySecretStore } from '../../src/main/sync/secret-store.js';
import { SyncService } from '../../src/main/sync/sync-service.js';
import type { SyncLogEvent } from '../../src/main/sync/protocol.js';
import { SyncSession } from '../../src/main/sync/sync-session.js';
import { PROTOCOL_VERSION, SYNC_SCHEMA_VERSION, type Frame } from '../../src/main/sync/protocol.js';
import {
  OUTBOX_KEEP_DAYS,
  PEER_INACTIVE_DAYS,
  ensureOutboxCovers,
  forgetSnapshotMark,
  highestOutboxSeq,
  pruneOutbox,
  prunedThrough,
  queueSnapshot,
  reserveOutboxNumbers,
} from '../../src/main/sync/outbox.js';
import { TestDevice, syncUntilQuiet } from './helpers/devices.js';

const NOW = Date.parse('2026-11-18T12:00:00.000Z');
const DAY = 24 * 60 * 60 * 1000;
const iso = (daysAgo: number) => new Date(NOW - daysAgo * DAY).toISOString();

describe('The outbox is cleaned up once every phone has confirmed it', () => {
  let desktop: TestDevice;
  let phone: TestDevice;

  /** Ten outbox rows: tasks written on the desktop. Returns the numbers. */
  function writeTasks(device: TestDevice, count: number): number[] {
    for (let i = 0; i < count; i++) device.tasks.create({ title: `Task ${i}` });
    device.flush();
    return device.outbox().map((o) => o.seq);
  }
  const ageAll = (device: TestDevice, daysAgo: number) => device.raw.prepare('UPDATE sync_queue SET created_at = ?').run(iso(daysAgo));
  const confirm = (device: TestDevice, peer: TestDevice, seq: number) =>
    device.raw.prepare('INSERT INTO sync_peer_state (peer_device_id, last_sent_seq) VALUES (?, ?) ON CONFLICT(peer_device_id) DO UPDATE SET last_sent_seq = excluded.last_sent_seq').run(peer.id, seq);
  const seqs = (device: TestDevice) => device.outbox().map((o) => o.seq);

  beforeEach(() => {
    desktop = new TestDevice('Desktop');
    phone = new TestDevice('Phone');
    desktop.pairWith(phone);
  });
  afterEach(() => {
    desktop.close();
    phone.close();
  });

  it('keeps everything while no phone is paired: the outbox is what a first pairing sends', () => {
    const lonely = new TestDevice('Lonely');
    writeTasks(lonely, 4);
    ageAll(lonely, 60);
    expect(pruneOutbox(lonely.raw, { now: () => NOW })).toBe(0);
    lonely.close();
  });

  it('deletes what the phone confirmed once it is older than 14 days, and says how much is gone', () => {
    const all = writeTasks(desktop, 6);
    ageAll(desktop, OUTBOX_KEEP_DAYS + 1);
    confirm(desktop, phone, all[3]);

    expect(pruneOutbox(desktop.raw, { now: () => NOW })).toBe(4);
    expect(seqs(desktop)).toEqual(all.slice(4));
    expect(prunedThrough(desktop.raw)).toBe(all[3]);
  });

  it('keeps what the phone has not confirmed, however old', () => {
    writeTasks(desktop, 5);
    ageAll(desktop, 200);
    confirm(desktop, phone, 0);
    expect(pruneOutbox(desktop.raw, { now: () => NOW })).toBe(0);
    expect(prunedThrough(desktop.raw)).toBe(0);
  });

  it('keeps what is younger than 14 days even when it is confirmed', () => {
    const all = writeTasks(desktop, 5);
    ageAll(desktop, OUTBOX_KEEP_DAYS - 1);
    confirm(desktop, phone, all[all.length - 1]);
    expect(pruneOutbox(desktop.raw, { now: () => NOW })).toBe(0);
  });

  it('never deletes the newest row, so the highest number cannot go backwards', () => {
    const all = writeTasks(desktop, 5);
    ageAll(desktop, 90);
    confirm(desktop, phone, all[all.length - 1] + 1000);
    expect(pruneOutbox(desktop.raw, { now: () => NOW })).toBe(all.length - 1);
    expect(seqs(desktop)).toEqual([all[all.length - 1]]);
    expect(highestOutboxSeq(desktop.raw)).toBe(all[all.length - 1]);
  });

  it('leaves no gap: a young row in the middle stops the cleaning at it', () => {
    const all = writeTasks(desktop, 8);
    ageAll(desktop, 40);
    desktop.raw.prepare('UPDATE sync_queue SET created_at = ? WHERE seq = ?').run(iso(1), all[4]); // a clock that was set back
    confirm(desktop, phone, all[all.length - 1]);

    expect(pruneOutbox(desktop.raw, { now: () => NOW })).toBe(4);
    expect(seqs(desktop)).toEqual(all.slice(4));
    expect(prunedThrough(desktop.raw)).toBe(all[3]);
  });

  it('waits for the slowest phone', () => {
    const second = new TestDevice('Tablet');
    desktop.pairWith(second);
    const all = writeTasks(desktop, 6);
    ageAll(desktop, 30);
    confirm(desktop, phone, all[4]);
    confirm(desktop, second, all[1]);

    expect(pruneOutbox(desktop.raw, { now: () => NOW })).toBe(2);
    expect(prunedThrough(desktop.raw)).toBe(all[1]);
    second.close();
  });

  it('does not wait for a phone that has not been seen for 90 days', () => {
    const away = new TestDevice('Away');
    desktop.pairWith(away);
    desktop.raw.prepare('UPDATE devices SET created_at = ?, last_connected = ? WHERE id = ?').run(iso(PEER_INACTIVE_DAYS + 30), iso(PEER_INACTIVE_DAYS + 10), away.id);
    const all = writeTasks(desktop, 6);
    ageAll(desktop, 30);
    confirm(desktop, phone, all[3]);
    // `away` has confirmed nothing, but it has been gone for months

    expect(pruneOutbox(desktop.raw, { now: () => NOW })).toBe(4);
    away.close();
  });

  it('a phone paired a moment ago that has confirmed nothing holds everything back', () => {
    writeTasks(desktop, 4);
    ageAll(desktop, 60);
    expect(pruneOutbox(desktop.raw, { now: () => NOW })).toBe(0);
  });
});

describe('A snapshot, and the cursor check after the handshake', () => {
  let desktop: TestDevice;
  let phone: TestDevice;

  beforeEach(() => {
    desktop = new TestDevice('Desktop');
    phone = new TestDevice('Phone');
    desktop.pairWith(phone);
  });
  afterEach(() => {
    desktop.close();
    phone.close();
  });

  it('queues every row with the clocks it already has, and every tombstone, as ordinary changes', () => {
    const keep = desktop.tasks.create({ title: 'Keep me' });
    const gone = desktop.tasks.create({ title: 'Delete me' });
    desktop.flush();
    desktop.tasks.update(keep.id, { title: 'Keep me, renamed' });
    desktop.flush();
    desktop.tasks.permanentDelete(gone.id);
    desktop.flush();
    const clockOfTitle = (desktop.raw.prepare("SELECT hlc FROM sync_field_clock WHERE entity = 'tasks' AND entity_id = ? AND field = 'title'").get(keep.id) as { hlc: string }).hlc;
    const before = highestOutboxSeq(desktop.raw);

    const result = queueSnapshot(desktop.raw, phone.id, { now: () => NOW });

    const added = desktop.outbox().filter((o) => o.seq > before);
    expect(result).toEqual({ queued: added.length, alreadyOnItsWay: false });
    const row = added.find((o) => o.entity === 'tasks' && o.entity_id === keep.id)!;
    expect(row.operation).toBe('upsert');
    expect(row.payload.title).toEqual({ value: 'Keep me, renamed', hlc: clockOfTitle }); // the stored clock, not a new one
    const tomb = added.find((o) => o.entity === 'tasks' && o.entity_id === gone.id);
    expect(tomb?.operation).toBe('delete');
    expect(tomb?.payload.delete_hlc).toMatch(/^\d{13}-[0-9a-f]{4}-[0-9a-f]{8}$/);
    // parents before the rows that point at them: the default area is queued before the task that sits in it
    const order = added.map((o) => `${o.entity}:${o.entity_id}`);
    expect(order.indexOf('areas:area_default')).toBeLessThan(order.indexOf(`tasks:${keep.id}`));
  });

  it('is not queued again while the first has not been fully confirmed, and is after it has', () => {
    desktop.tasks.create({ title: 'One' });
    const first = queueSnapshot(desktop.raw, phone.id, { now: () => NOW });
    expect(first.queued).toBeGreaterThan(0);
    const highest = highestOutboxSeq(desktop.raw);

    expect(queueSnapshot(desktop.raw, phone.id, { now: () => NOW })).toEqual({ queued: 0, alreadyOnItsWay: true });
    expect(highestOutboxSeq(desktop.raw)).toBe(highest);

    desktop.raw.prepare('UPDATE sync_peer_state SET last_sent_seq = ? WHERE peer_device_id = ?').run(highest, phone.id);
    expect(queueSnapshot(desktop.raw, phone.id, { now: () => NOW }).queued).toBeGreaterThan(0);
  });

  it('forgets the mark when the phone is unpaired, so the next phone gets its own', () => {
    desktop.tasks.create({ title: 'One' });
    queueSnapshot(desktop.raw, phone.id, { now: () => NOW });
    forgetSnapshotMark(desktop.raw, phone.id);
    expect(queueSnapshot(desktop.raw, phone.id, { now: () => NOW }).alreadyOnItsWay).toBe(false);
  });

  it('does nothing when the outbox covers the phone', () => {
    desktop.tasks.create({ title: 'One' });
    desktop.flush();
    const highest = highestOutboxSeq(desktop.raw);
    expect(ensureOutboxCovers(desktop.raw, phone.id, 0)).toBeNull(); // nothing was ever cleaned up: from 0 is complete
    expect(ensureOutboxCovers(desktop.raw, phone.id, highest)).toBeNull();
    expect(highestOutboxSeq(desktop.raw)).toBe(highest);
  });

  it('queues a snapshot for a phone that is behind the part that was cleaned up', () => {
    for (let i = 0; i < 5; i++) desktop.tasks.create({ title: `Task ${i}` });
    desktop.flush();
    desktop.raw.prepare('UPDATE sync_queue SET created_at = ?').run(iso(30));
    const highest = highestOutboxSeq(desktop.raw);
    desktop.raw.prepare('UPDATE sync_peer_state SET last_sent_seq = ? WHERE peer_device_id = ?').run(highest, phone.id);
    pruneOutbox(desktop.raw, { now: () => NOW });
    const gone = prunedThrough(desktop.raw);
    expect(gone).toBeGreaterThan(0);

    const said = ensureOutboxCovers(desktop.raw, 'new-phone', 0, { now: () => NOW });
    expect(said).toMatch(/snapshot queued/);
    expect(highestOutboxSeq(desktop.raw)).toBeGreaterThan(highest);
    // a phone that is up to date is left alone
    expect(ensureOutboxCovers(desktop.raw, phone.id, gone)).toBeNull();
  });

  it('reserves numbers when the phone is ahead of ours (this data came back from an older copy), then snapshots', () => {
    desktop.tasks.create({ title: 'Old data' });
    desktop.flush();
    const highest = highestOutboxSeq(desktop.raw);

    const said = ensureOutboxCovers(desktop.raw, phone.id, highest + 500, { now: () => NOW });

    expect(said).toMatch(/numbers reserved up to/);
    const next = desktop.outbox().filter((o) => o.seq > highest);
    expect(next.length).toBeGreaterThan(0);
    // every new row is above what the phone believes it has applied, so the phone will not ignore it
    expect(Math.min(...next.map((o) => o.seq))).toBe(highest + 501);
    // and the next ordinary change continues from there
    desktop.tasks.create({ title: 'After' });
    desktop.flush();
    expect(highestOutboxSeq(desktop.raw)).toBeGreaterThan(highest + 500 + next.length - 1);
  });

  it('reserving numbers never moves the counter backwards', () => {
    desktop.tasks.create({ title: 'One' });
    desktop.flush();
    const highest = highestOutboxSeq(desktop.raw);
    reserveOutboxNumbers(desktop.raw, 1);
    desktop.tasks.create({ title: 'Two' });
    desktop.flush();
    expect(highestOutboxSeq(desktop.raw)).toBeGreaterThan(highest);
  });
});

describe('A full resync reaches a phone that the cleaned-up outbox alone could not bring up to date', () => {
  let desktop: TestDevice;
  let phone: TestDevice;
  let newPhone: TestDevice;

  beforeEach(() => {
    desktop = new TestDevice('Desktop');
    phone = new TestDevice('Phone');
    newPhone = new TestDevice('Phone, reinstalled');
  });
  afterEach(() => {
    desktop.close();
    phone.close();
    newPhone.close();
  });

  it('a phone paired after the outbox was cleaned up still gets everything', () => {
    const project = desktop.projects.create({ name: 'Launch' });
    const kept = desktop.tasks.create({ title: 'Plan the launch', project_id: project.id, priority: 2 });
    const dropped = desktop.tasks.create({ title: 'Will be deleted' });
    desktop.flush();
    syncUntilQuiet(phone, desktop);
    desktop.tasks.update(kept.id, { title: 'Plan the launch (v2)' });
    desktop.tasks.permanentDelete(dropped.id);
    desktop.flush();
    syncUntilQuiet(phone, desktop);

    // time passes, the one phone has confirmed everything, and the outbox is cleaned up
    desktop.raw.prepare('UPDATE sync_queue SET created_at = ?').run(iso(40));
    const removed = pruneOutbox(desktop.raw, { now: () => NOW });
    expect(removed).toBeGreaterThan(2);
    expect(prunedThrough(desktop.raw)).toBeGreaterThan(0);

    // a second phone pairs now: from number 0 the outbox no longer has the first changes
    syncUntilQuiet(newPhone, desktop);

    expect(newPhone.state().tasks[kept.id]).toMatchObject({ title: 'Plan the launch (v2)', project_id: project.id });
    expect(newPhone.state().tasks[dropped.id]).toBeUndefined();
    expect(JSON.stringify(newPhone.state())).toBe(JSON.stringify(desktop.state()));
    expect(newPhone.raw.pragma('foreign_key_check')).toEqual([]);
  });

  it('a phone that asks for everything gets a snapshot, and it brings back what the phone lost', () => {
    const t = desktop.tasks.create({ title: 'Important' });
    desktop.flush();
    syncUntilQuiet(phone, desktop);
    expect(phone.state().tasks[t.id]).toBeDefined();

    // the phone's data is lost without the phone knowing (a restore of its files): its cursor still says it has everything
    phone.raw.prepare('DELETE FROM sync_dirty').run();
    phone.raw.pragma('foreign_keys = OFF');
    phone.raw.prepare('DELETE FROM tasks WHERE id = ?').run(t.id);
    phone.raw.prepare('DELETE FROM sync_dirty').run();
    phone.raw.pragma('foreign_keys = ON');
    syncUntilQuiet(phone, desktop);
    expect(phone.state().tasks[t.id]).toBeUndefined(); // an ordinary session does not know it is missing

    // the user asks the computer to send everything
    const session = new SyncSession(desktop.store, phone.id);
    const hello: Frame = { t: 'hello', deviceId: phone.id, protocolVersion: PROTOCOL_VERSION, syncSchemaVersion: SYNC_SCHEMA_VERSION, cursor: desktop.store.highestOutboxSeq() };
    const opening = session.receive(hello);
    expect(opening.some((f) => f.t === 'changes')).toBe(false); // nothing new: the phone says it is up to date
    const answer = session.receive({ t: 'resync_request', reason: 'user_asked' });
    const batch = answer.find((f) => f.t === 'changes');
    expect(batch).toBeDefined();
    const ids = (batch!.items as Array<{ change: { entityId: string } }>).map((i) => i.change.entityId);
    expect(ids).toContain(t.id);
  });

  it('answers resync_unsupported when the store cannot make a snapshot, and accepts a request with no reason', () => {
    const bare = {
      deviceId: desktop.id,
      outboxAfter: () => [],
      cursorFrom: () => 0,
      applyFromPeer: () => undefined,
      recordAcked: () => undefined,
      highestOutboxSeq: () => 0,
    };
    const session = new SyncSession(bare, phone.id);
    session.receive({ t: 'hello', deviceId: phone.id, protocolVersion: PROTOCOL_VERSION, syncSchemaVersion: SYNC_SCHEMA_VERSION, cursor: 0 });
    expect(session.receive({ t: 'resync_request' })[0]).toMatchObject({ t: 'error', code: 'resync_unsupported' });

    const real = new SyncSession(desktop.store, phone.id);
    real.receive({ t: 'hello', deviceId: phone.id, protocolVersion: PROTOCOL_VERSION, syncSchemaVersion: SYNC_SCHEMA_VERSION, cursor: 0 });
    expect(real.receive({ t: 'resync_request' }).every((f) => f.t !== 'error')).toBe(true);
  });

  it('a phone whose cursor is ahead of ours receives the new changes instead of ignoring them', () => {
    const t = desktop.tasks.create({ title: 'Before the restore' });
    desktop.flush();
    const highest = desktop.store.highestOutboxSeq();

    // this desktop's data came back from an older copy: the phone has applied far more than the outbox now holds
    const session = new SyncSession(desktop.store, phone.id);
    const frames = session.receive({ t: 'hello', deviceId: phone.id, protocolVersion: PROTOCOL_VERSION, syncSchemaVersion: SYNC_SCHEMA_VERSION, cursor: highest + 200 });

    const batch = frames.find((f) => f.t === 'changes');
    expect(batch).toBeDefined();
    const items = batch!.items as Array<{ seq: number; change: { entityId: string } }>;
    expect(items.every((i) => i.seq > highest + 200)).toBe(true);
    expect(items.map((i) => i.change.entityId)).toContain(t.id);
  });
});

describe('The sync service cleans up the outbox by itself', () => {
  it('when it starts, and says so in its log', async () => {
    const desktop = new TestDevice('Desktop');
    const phone = new TestDevice('Phone');
    desktop.pairWith(phone);
    for (let i = 0; i < 5; i++) desktop.tasks.create({ title: `Task ${i}` });
    desktop.flush();
    const highest = highestOutboxSeq(desktop.raw);
    desktop.raw.prepare('UPDATE sync_queue SET created_at = ?').run(iso(30));
    desktop.raw.prepare('UPDATE sync_peer_state SET last_sent_seq = ? WHERE peer_device_id = ?').run(highest, phone.id);
    const events: SyncLogEvent[] = [];
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'os11-outbox-'));
    // the service reads the real clock: age the rows relative to now instead
    desktop.raw.prepare('UPDATE sync_queue SET created_at = ?').run(new Date(Date.now() - 30 * DAY).toISOString());
    const service = new SyncService({ db: desktop.raw, secrets: new MemorySecretStore(), directory: dir, host: '127.0.0.1', port: 0, deviceName: 'Desktop', log: (e) => events.push(e) });
    try {
      await service.start();
      const pruned = events.find((e) => e.event === 'outbox_pruned');
      expect(pruned).toMatchObject({ event: 'outbox_pruned', deleted: highest - 1, prunedThrough: highest - 1 });
      expect(desktop.outbox().map((o) => o.seq)).toEqual([highest]);
    } finally {
      await service.stop();
      desktop.close();
      phone.close();
      fs.rmSync(dir, { recursive: true, force: true });
    }
  });
});
