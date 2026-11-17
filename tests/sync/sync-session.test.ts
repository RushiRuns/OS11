import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { TestDevice, syncSession, syncUntilQuiet } from './helpers/devices.js';
import { SyncSession } from '../../src/main/sync/sync-session.js';
import { MAX_BATCH_BYTES, MAX_BATCH_ITEMS, type Frame } from '../../src/main/sync/protocol.js';

describe('A sync session (SYNC.md section 8; Android SyncSession)', () => {
  let a: TestDevice; // the phone's role: it connects and says hello
  let b: TestDevice; // the desktop's role

  beforeEach(() => {
    a = new TestDevice('A');
    b = new TestDevice('B');
    a.pairWith(b);
    b.pairWith(a);
  });
  afterEach(() => {
    a.close();
    b.close();
  });

  const makeTasks = (device: TestDevice, count: number, prefix = 'task') => {
    device.db.transaction(() => {
      for (let i = 0; i < count; i++) device.tasks.create({ title: `${prefix} ${i}` });
    })();
  };
  const titles = (device: TestDevice) => Object.values(device.state().tasks).map((t) => t.title as string).sort();
  const batches = (frames: Frame[]) => frames.filter((f) => f.t === 'changes');

  describe('local changes that were not tracked when they were made', () => {
    it('are tracked and sent anyway: written in a raw transaction, or through a raw handle', () => {
      b.raw.transaction(() => {
        for (let i = 0; i < 3; i++) b.tasks.create({ title: `raw transaction ${i}` });
      })();
      b.raw.prepare("INSERT INTO tasks (id, title, created_at, updated_at) VALUES ('raw-1', 'raw handle', 'x', 'x')").run();
      expect(b.outbox()).toHaveLength(0); // nothing tracked yet
      const server = new SyncSession(b.store, a.id);
      const [, batch] = server.receive({ t: 'hello', deviceId: a.id, protocolVersion: 1, syncSchemaVersion: 1, cursor: 0 });
      expect((batch.items as unknown[]).length).toBe(4);
    });
  });

  describe('the handshake', () => {
    it('hello carries the id, the versions and how far the phone has applied this desktop\'s changes', () => {
      a.raw.prepare('UPDATE sync_peer_state SET last_received_seq = 12 WHERE peer_device_id = ?').run(b.id);
      const session = new SyncSession(a.store, b.id);
      expect(session.start()).toEqual([{ t: 'hello', deviceId: a.id, protocolVersion: 1, syncSchemaVersion: 1, cursor: 12 }]);
      expect(session.state).toBe('handshaking');
    });

    it('is answered with hello_ack (the desktop\'s id, versions and its own cursor) and, at once, the first batch', () => {
      makeTasks(b, 2);
      b.raw.prepare('UPDATE sync_peer_state SET last_received_seq = 7 WHERE peer_device_id = ?').run(a.id);
      const server = new SyncSession(b.store, a.id);
      const [ack, batch] = server.receive({ t: 'hello', deviceId: a.id, protocolVersion: 1, syncSchemaVersion: 1, cursor: 0 });
      expect(ack).toEqual({ t: 'hello_ack', deviceId: b.id, protocolVersion: 1, syncSchemaVersion: 1, cursor: 7 });
      expect(batch.t).toBe('changes');
      expect(server.state).toBe('syncing');
    });

    it('sends only what the phone has not applied: from its cursor on', () => {
      makeTasks(b, 5);
      const seqs = b.store.outboxAfter(0, 10).map((i) => i.seq);
      const server = new SyncSession(b.store, a.id);
      const [, batch] = server.receive({ t: 'hello', deviceId: a.id, protocolVersion: 1, syncSchemaVersion: 1, cursor: seqs[2] });
      expect((batch.items as Array<{ seq: number }>).map((i) => i.seq)).toEqual([seqs[3], seqs[4]]);
    });

    it('refuses another protocol or synced-data version with version_mismatch, and another phone with unknown_peer', () => {
      for (const [hello, code] of [
        [{ protocolVersion: 2 }, 'version_mismatch'],
        [{ syncSchemaVersion: 2 }, 'version_mismatch'],
        [{ deviceId: 'someone-else' }, 'unknown_peer'],
      ] as const) {
        const server = new SyncSession(b.store, a.id);
        const out = server.receive({ ...{ t: 'hello', deviceId: a.id, protocolVersion: 1, syncSchemaVersion: 1, cursor: 0 }, ...hello });
        expect(out).toHaveLength(1);
        expect(out[0]).toMatchObject({ t: 'error', code });
        expect(server.state).toBe('refused');
        expect(server.finished).toBe(true);
      }
    });

    it('treats a missing or nonsense cursor as 0 rather than failing', () => {
      makeTasks(b, 1);
      for (const cursor of [undefined, -4, 1.5, 'x', null]) {
        const server = new SyncSession(b.store, a.id);
        const out = server.receive({ t: 'hello', deviceId: a.id, protocolVersion: 1, syncSchemaVersion: 1, cursor });
        expect(out[0].t).toBe('hello_ack');
        expect(batches(out)).toHaveLength(1);
      }
    });

    it('answers a repeated hello again without sending the position back, and resends the batch still in flight', () => {
      makeTasks(b, 3);
      const server = new SyncSession(b.store, a.id);
      const hello = { t: 'hello', deviceId: a.id, protocolVersion: 1, syncSchemaVersion: 1, cursor: 0 };
      const first = server.receive(hello);
      const again = server.receive(hello);
      expect(again[0].t).toBe('hello_ack');
      expect(again[1]).toEqual(first[1]); // the same batch, not a new one
      // after the phone confirmed it, a late repeated hello with the old cursor must not make the desktop start over
      server.receive({ t: 'ack', batchId: first[1].batchId, upToSeq: first[1].toSeq });
      const late = server.receive(hello);
      expect(batches(late)).toEqual([]);
    });

    it('says (to the log, not to the phone) when the phone claims to have more than this desktop ever sent', () => {
      makeTasks(b, 1);
      const notes: string[] = [];
      const server = new SyncSession(b.store, a.id, { note: (m) => notes.push(m) });
      server.receive({ t: 'hello', deviceId: a.id, protocolVersion: 1, syncSchemaVersion: 1, cursor: 9999 });
      expect(notes.join(' ')).toContain('9999');
    });
  });

  describe('batches', () => {
    it('are at most 200 items, one in flight at a time, each numbered by its first and last item', () => {
      expect(MAX_BATCH_ITEMS).toBe(200);
      expect(MAX_BATCH_BYTES).toBe(256 * 1024);
      makeTasks(b, 450);
      // (A real task is about 2 KB with all its clocks, so the byte limit below usually cuts a batch sooner; it is lifted here.)
      const server = new SyncSession(b.store, a.id, { maxBatchBytes: 100_000_000 });
      const out = server.receive({ t: 'hello', deviceId: a.id, protocolVersion: 1, syncSchemaVersion: 1, cursor: 0 });
      const first = out[1];
      expect((first.items as unknown[]).length).toBe(200);
      expect(first.batchId).toBe(`${b.id}-${first.fromSeq}-${first.toSeq}`);
      // nothing more goes out until it is confirmed
      expect(server.poll()).toEqual([]);
      expect(server.retry()).toEqual([first]);

      const second = server.receive({ t: 'ack', batchId: first.batchId, upToSeq: first.toSeq });
      expect((second[0].items as unknown[]).length).toBe(200);
      expect(second[0].fromSeq).toBeGreaterThan(first.toSeq as number);
      const third = server.receive({ t: 'ack', batchId: second[0].batchId, upToSeq: second[0].toSeq });
      expect((third[0].items as unknown[]).length).toBe(50);
      expect(server.receive({ t: 'ack', batchId: third[0].batchId, upToSeq: third[0].toSeq })).toEqual([]);
      expect(server.isIdle()).toBe(true);
    });

    it('are cut at 256 KB long before 200 items when tasks are ordinary (about 130 of them)', () => {
      makeTasks(b, 450);
      const server = new SyncSession(b.store, a.id);
      const [, batch] = server.receive({ t: 'hello', deviceId: a.id, protocolVersion: 1, syncSchemaVersion: 1, cursor: 0 });
      const count = (batch.items as unknown[]).length;
      expect(count).toBeGreaterThan(80);
      expect(count).toBeLessThan(200);
      expect(JSON.stringify(batch.items).length).toBeLessThanOrEqual(MAX_BATCH_BYTES + 3000);
    });

    it('are also cut at 256 KB, but always carry at least one item', () => {
      b.db.transaction(() => {
        for (let i = 0; i < 8; i++) b.tasks.create({ title: `big ${i}`, notes: 'x'.repeat(40_000) });
      })();
      const server = new SyncSession(b.store, a.id);
      const [, batch] = server.receive({ t: 'hello', deviceId: a.id, protocolVersion: 1, syncSchemaVersion: 1, cursor: 0 });
      const size = JSON.stringify(batch.items).length;
      expect(size).toBeLessThanOrEqual(MAX_BATCH_BYTES + 45_000); // at most one item over, as on the phone
      expect((batch.items as unknown[]).length).toBeLessThan(8);
      expect((batch.items as unknown[]).length).toBeGreaterThanOrEqual(1);

      const tiny = new SyncSession(b.store, a.id, { maxBatchBytes: 10 });
      const [, one] = tiny.receive({ t: 'hello', deviceId: a.id, protocolVersion: 1, syncSchemaVersion: 1, cursor: 0 });
      expect((one.items as unknown[]).length).toBe(1);
    });

    it('move on only when the right batch is confirmed: an old or unknown confirmation changes nothing', () => {
      makeTasks(b, 5);
      const server = new SyncSession(b.store, a.id, { maxBatchItems: 2 });
      const [, first] = server.receive({ t: 'hello', deviceId: a.id, protocolVersion: 1, syncSchemaVersion: 1, cursor: 0 });
      expect(server.receive({ t: 'ack', batchId: 'some-other-batch', upToSeq: 999 })).toEqual([]);
      expect(server.retry()).toEqual([first]);
      expect(b.raw.prepare('SELECT last_sent_seq AS n FROM sync_peer_state WHERE peer_device_id = ?').get(a.id)).toEqual({ n: 0 });
      server.receive({ t: 'ack', batchId: first.batchId, upToSeq: first.toSeq });
      expect(b.raw.prepare('SELECT last_sent_seq AS n FROM sync_peer_state WHERE peer_device_id = ?').get(a.id)).toEqual({ n: first.toSeq });
    });

    it('send what is written later when polled, and nothing when there is nothing', () => {
      const server = new SyncSession(b.store, a.id);
      server.receive({ t: 'hello', deviceId: a.id, protocolVersion: 1, syncSchemaVersion: 1, cursor: 0 });
      expect(server.poll()).toEqual([]);
      makeTasks(b, 1);
      const out = server.poll();
      expect(out).toHaveLength(1);
      expect(out[0].t).toBe('changes');
      expect(server.poll()).toEqual([]); // still unconfirmed
    });
  });

  describe('receiving a batch', () => {
    const phoneBatch = (seq: number, id: string, title: string): Frame => ({
      t: 'changes',
      batchId: `phone-${seq}-${seq}`,
      fromSeq: seq,
      toSeq: seq,
      items: [{ seq, change: { id: `c${seq}`, operation: 'upsert', entity: 'tasks', entityId: id, fields: { title: { value: title, hlc: `${String(1000 + seq).padStart(13, '0')}-0000-aaaa0001` } } } }],
    });
    const open = () => {
      const server = new SyncSession(b.store, a.id);
      server.receive({ t: 'hello', deviceId: a.id, protocolVersion: 1, syncSchemaVersion: 1, cursor: 0 });
      return server;
    };

    describe('an item that cannot be read', () => {
      const badItem = (seq: number): unknown => ({ seq, change: { id: `bad${seq}`, operation: 'upsert', entity: 'tasks', entityId: `t${seq}`, fields: { my_day_date: { value: '2026-11-17', hlc: '1794909350665-0000-someother' } } } });
      const batchOf = (items: unknown[], toSeq: number): Frame => ({ t: 'changes', batchId: `phone-${toSeq}`, fromSeq: 1, toSeq, items });
      const log = () => b.raw.prepare("SELECT entity, entity_id, losing_device_id, winning_value FROM sync_conflict_log WHERE field = '__rejected__' ORDER BY rowid").all() as Array<Record<string, string>>;
      const cursor = () => b.store.cursorFrom(a.id);

      it('is set aside where the page counts it, and does not hold the cursor back: a batch of only such items moves on', () => {
        const server = open();
        const answer = server.receive(batchOf([badItem(5), badItem(6)], 6));
        expect(answer).toEqual([{ t: 'ack', batchId: 'phone-6', upToSeq: 6 }]);
        expect(cursor()).toBe(6); // before this, it stayed at 0 and the same batch came in every session
        expect(log()).toHaveLength(2);
        expect(log()[0]).toMatchObject({ entity: 'tasks', entity_id: 't5', losing_device_id: a.id });
        expect(JSON.parse(log()[0]!.winning_value).note).toContain('no valid clock');
        expect(JSON.parse(log()[0]!.winning_value).note).toContain('change number 5');
        expect(b.raw.prepare('SELECT COUNT(*) AS n FROM tasks').get()).toEqual({ n: 0 }); // and no row was made from it
      });

      it('does not stop the good items next to it', () => {
        const server = open();
        const good = (phoneBatch(7, 'good', 'Fine') as unknown as { items: unknown[] }).items[0];
        server.receive(batchOf([badItem(6), good], 7));
        expect(b.state().tasks.good.title).toBe('Fine');
        expect(cursor()).toBe(7);
        expect(log()).toHaveLength(1);
      });

      it('is set aside once: the same batch again (an acknowledgement was lost) changes nothing', () => {
        const server = open();
        server.receive(batchOf([badItem(5)], 5));
        const again = server.receive(batchOf([badItem(5)], 5));
        expect(again).toEqual([{ t: 'ack', batchId: 'phone-5', upToSeq: 5 }]);
        expect(log()).toHaveLength(1);
        expect(cursor()).toBe(5);
      });
    });

    it('applies it and acknowledges it by its id, up to its last number', () => {
      const server = open();
      expect(server.receive(phoneBatch(1, 't1', 'one'))).toEqual([{ t: 'ack', batchId: 'phone-1-1', upToSeq: 1 }]);
      expect(b.state().tasks.t1.title).toBe('one');
      expect(b.store.cursorFrom(a.id)).toBe(1);
    });

    it('acknowledges a repeated batch again and applies it never', () => {
      const server = open();
      server.receive(phoneBatch(1, 't1', 'one'));
      b.raw.prepare("UPDATE tasks SET title = 'changed here since' WHERE id = 't1'").run();
      b.flush();
      expect(server.receive(phoneBatch(1, 't1', 'one'))).toEqual([{ t: 'ack', batchId: 'phone-1-1', upToSeq: 1 }]);
      expect(b.state().tasks.t1.title).toBe('changed here since'); // not overwritten by the replay
    });

    it('applies the new items of a batch that overlaps what it already has', () => {
      const server = open();
      server.receive(phoneBatch(1, 't1', 'one'));
      const overlapping: Frame = { t: 'changes', batchId: 'x', fromSeq: 1, toSeq: 2, items: [(phoneBatch(1, 't1', 'one').items as unknown[])[0], (phoneBatch(2, 't2', 'two').items as unknown[])[0]] };
      server.receive(overlapping);
      expect(Object.keys(b.state().tasks).sort()).toEqual(['t1', 't2']);
      expect(b.store.cursorFrom(a.id)).toBe(2);
    });

    it('applies items in number order even if they arrive shuffled', () => {
      const server = open();
      const items = [3, 1, 2].map((n) => (phoneBatch(n, 't1', `v${n}`).items as unknown[])[0]);
      server.receive({ t: 'changes', batchId: 'shuffled', fromSeq: 1, toSeq: 3, items });
      expect(b.state().tasks.t1.title).toBe('v3');
    });

    it('leaves out an item that is malformed, applies the rest, and still moves on', () => {
      const notes: string[] = [];
      const server = new SyncSession(b.store, a.id, { note: (m) => notes.push(m) });
      server.receive({ t: 'hello', deviceId: a.id, protocolVersion: 1, syncSchemaVersion: 1, cursor: 0 });
      const good = (phoneBatch(2, 't2', 'good').items as unknown[])[0];
      const out = server.receive({ t: 'changes', batchId: 'mixed', fromSeq: 1, toSeq: 2, items: [{ seq: 1, change: { nonsense: true } }, good, 'not even an object'] });
      expect(out).toEqual([{ t: 'ack', batchId: 'mixed', upToSeq: 2 }]);
      expect(b.state().tasks.t2.title).toBe('good');
      expect(b.store.cursorFrom(a.id)).toBe(2);
      expect(notes.length).toBeGreaterThanOrEqual(2);
    });

    it('refuses a batch that has no id or no items list (bad_frame), and ignores batches before the handshake', () => {
      const server = open();
      expect(server.receive({ t: 'changes', items: [] })[0]).toMatchObject({ t: 'error', code: 'bad_frame' });
      expect(server.state).toBe('refused');

      const early = new SyncSession(b.store, a.id);
      expect(early.receive(phoneBatch(1, 't1', 'one'))).toEqual([]);
      expect(b.state().tasks.t1).toBeUndefined();
    });
  });

  describe('everything else a connection can say', () => {
    it('answers ping with pong, ignores pong, answers a resync request with a snapshot, and ends on bye or error', () => {
      const server = new SyncSession(b.store, a.id);
      server.receive({ t: 'hello', deviceId: a.id, protocolVersion: 1, syncSchemaVersion: 1, cursor: 0 });
      expect(server.receive({ t: 'ping' })).toEqual([{ t: 'pong' }]);
      expect(server.receive({ t: 'pong' })).toEqual([]);
      expect(server.receive({ t: 'whatever-next-version' })).toEqual([]);
      // a full resync is built: the phone asked, so everything is queued and sent as ordinary batches (the refusal for a side
      // that cannot do it is covered in outbox.test.ts)
      expect(server.receive({ t: 'resync_request', reason: 'cursor' })[0]).toMatchObject({ t: 'changes' });
      expect(server.state).toBe('syncing');
      expect(server.receive({ t: 'bye' })).toEqual([]);
      expect(server.state).toBe('closed');

      const other = new SyncSession(b.store, a.id);
      other.receive({ t: 'hello', deviceId: a.id, protocolVersion: 1, syncSchemaVersion: 1, cursor: 0 });
      other.receive({ t: 'error', code: 'x', message: 'y' });
      expect(other.state).toBe('refused');
    });
  });

  describe('two devices, start to finish', () => {
    it('each ends up with the other\'s changes, and nothing is sent back', () => {
      makeTasks(a, 3, 'from A');
      makeTasks(b, 2, 'from B');
      const aOutbox = a.outbox().length;
      const bOutbox = b.outbox().length;
      const result = syncSession(a, b);
      expect(result.idle).toBe(true);
      expect(titles(a)).toEqual(titles(b));
      expect(titles(a)).toHaveLength(5);
      expect(a.outbox()).toHaveLength(aOutbox); // what came from the other side is not queued
      expect(b.outbox()).toHaveLength(bOutbox);
      expect(a.dirty() + b.dirty()).toBe(0);
    });

    it('a second session with nothing new sends nothing at all', () => {
      makeTasks(a, 3);
      syncUntilQuiet(a, b);
      const second = syncSession(a, b);
      expect(second.idle).toBe(true);
      expect(batches(second.sentByA)).toEqual([]);
      expect(batches(second.sentByB)).toEqual([]);
    });

    it('carries on from the cursors after a cut: the part already confirmed is not sent again', () => {
      makeTasks(a, 450, 'many');
      const cut = syncSession(a, b, { cutAfter: 4 });
      expect(cut.idle).toBe(false);
      const sentBefore = batches(cut.sentByA).length;
      expect(sentBefore).toBeGreaterThanOrEqual(1);
      const confirmed = (a.raw.prepare('SELECT last_sent_seq AS n FROM sync_peer_state WHERE peer_device_id = ?').get(b.id) as { n: number }).n;

      const rest = syncSession(a, b);
      expect(rest.idle).toBe(true);
      expect(titles(b)).toHaveLength(450);
      const firstSeqSent = (batches(rest.sentByA)[0].fromSeq as number);
      expect(firstSeqSent).toBeGreaterThan(confirmed); // nothing already confirmed went out again
    });

    it('survives lost, repeated and reordered frames, however often', () => {
      makeTasks(a, 120, 'a');
      makeTasks(b, 80, 'b');
      let seed = 7;
      const random = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
      syncUntilQuiet(a, b, { drop: 0.2, duplicate: 0.2, reorder: 0.2, random, session: { maxBatchItems: 25 } });
      expect(a.state()).toEqual(b.state());
      expect(titles(a)).toHaveLength(200);
    });
  });
});
