import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { TestDevice } from './helpers/devices.js';
import { DesktopPeerStore } from '../../src/main/sync/peer-store.js';
import { RemoteWriter } from '../../src/main/sync/remote-writer.js';
import { formatHlc, ClockSkewError } from '../../src/main/sync/hlc.js';
import type { SyncItem } from '../../src/main/sync/change-codec.js';
import type { BatchSummary } from '../../src/main/sync/remote-writer.js';

const H = (n: number) => formatHlc(n, 0, 'aaaa0001');
const PHONE = 'phone-aaaa0001';
const item = (seq: number, id: string, title: string, n: number): SyncItem => ({
  seq,
  change: { id: `c${seq}`, operation: 'upsert', entity: 'tasks', entityId: id, fields: { title: { value: title, hlc: H(n) } }, deleteHlc: null },
});

describe('The desktop side of a session: what is applied, what is sent, where each side has got to', () => {
  let d: TestDevice;

  beforeEach(() => {
    d = new TestDevice('desktop');
    d.raw.prepare("INSERT INTO devices (id, device_name, device_type, created_at) VALUES (?, 'Phone', 'android', 'x')").run(PHONE);
    d.raw.prepare('INSERT INTO sync_peer_state (peer_device_id) VALUES (?)').run(PHONE);
  });
  afterEach(() => d.close());

  const state = () => d.raw.prepare('SELECT * FROM sync_peer_state WHERE peer_device_id = ?').get(PHONE) as Record<string, unknown>;

  describe('the outbox', () => {
    it('gives own entries above a sequence number, in order, at most the limit, as changes', () => {
      d.tasks.create({ title: 'one' });
      d.tasks.create({ title: 'two' });
      d.tasks.create({ title: 'three' });
      const all = d.store.outboxAfter(0, 100);
      expect(all.map((i) => i.change.fields.title.value)).toEqual(['one', 'two', 'three']);
      expect(all.map((i) => i.seq)).toEqual([...all.map((i) => i.seq)].sort((a, b) => a - b));
      expect(d.store.outboxAfter(all[0].seq, 100).map((i) => i.seq)).toEqual([all[1].seq, all[2].seq]);
      expect(d.store.outboxAfter(0, 2)).toHaveLength(2);
      expect(d.store.outboxAfter(all[2].seq, 100)).toEqual([]);
      expect(d.store.highestOutboxSeq()).toBe(all[2].seq);
    });

    it('says 0 for an empty outbox', () => {
      expect(d.store.highestOutboxSeq()).toBe(0);
      expect(d.store.outboxAfter(0, 10)).toEqual([]);
    });

    it('sends a permanent delete as a delete with its clock', () => {
      const t = d.tasks.create({ title: 'doomed' });
      d.tasks.permanentDelete(t.id);
      const last = d.store.outboxAfter(0, 10).at(-1)!;
      expect(last.change.operation).toBe('delete');
      expect(last.change.deleteHlc).toMatch(/^\d{13}-[0-9a-f]{4}-[0-9a-f]{8}$/);
    });
  });

  describe('applying a batch from the phone', () => {
    it('applies the items and moves the cursor to the batch end in one step', () => {
      const applied: Array<[string, BatchSummary]> = [];
      const store = new DesktopPeerStore(d.raw, d.writer, { onApplied: (p, s) => applied.push([p, s]) });
      store.applyFromPeer(PHONE, [item(5, 't1', 'one', 10), item(6, 't2', 'two', 11)], 9);

      expect(d.state().tasks.t1.title).toBe('one');
      expect(d.state().tasks.t2.title).toBe('two');
      expect(store.cursorFrom(PHONE)).toBe(9);
      expect(state()).toMatchObject({ last_received_seq: 9, last_received_hlc: H(11) });
      expect(state().last_synced_at).toBeTruthy();
      expect(applied).toEqual([[PHONE, { applied: 2, ignored: 0, parked: 0, rejected: 0, entities: ["tasks"] }]]);
    });

    it('never moves the cursor backwards, and applying the same items again changes nothing', () => {
      d.store.applyFromPeer(PHONE, [item(5, 't1', 'one', 10)], 5);
      const before = JSON.stringify([d.state(), d.outbox().length]);
      d.store.applyFromPeer(PHONE, [item(5, 't1', 'one', 10)], 5);
      d.store.applyFromPeer(PHONE, [item(3, 't1', 'one', 10)], 3);
      expect(d.store.cursorFrom(PHONE)).toBe(5);
      expect(JSON.stringify([d.state(), d.outbox().length])).toBe(before);
    });

    it('applies nothing and leaves the cursor where it was when the phone\'s clock is a day ahead', () => {
      d.store.applyFromPeer(PHONE, [item(1, 't1', 'fine', 10)], 1);
      const wild = formatHlc(Date.now() + 25 * 3600_000, 0, 'aaaa0001');
      expect(() => d.store.applyFromPeer(PHONE, [item(2, 't2', 'fine too', 11), item(3, 't3', 'from the future', 12)].map((i, n) => (n === 1 ? { ...i, change: { ...i.change, fields: { title: { value: 'x', hlc: wild } } } } : i)), 3)).toThrow(ClockSkewError);
      expect(d.state().tasks.t2).toBeUndefined();
      expect(d.state().tasks.t3).toBeUndefined();
      expect(d.store.cursorFrom(PHONE)).toBe(1);
    });

    it('applies it anyway when allowed to, and the cursor moves', () => {
      const allowing = new DesktopPeerStore(d.raw, new RemoteWriter(d.raw), { allowSkew: () => true });
      const wild = formatHlc(Date.now() + 25 * 3600_000, 0, 'aaaa0001');
      allowing.applyFromPeer(PHONE, [{ seq: 1, change: { id: 'c1', operation: 'upsert', entity: 'tasks', entityId: 't1', fields: { title: { value: 'future', hlc: wild } }, deleteHlc: null } }], 1);
      expect(d.state().tasks.t1.title).toBe('future');
      expect(allowing.cursorFrom(PHONE)).toBe(1);
    });

    it('tracks what was changed here first, so the phone\'s changes are never mistaken for it, nor it for theirs', () => {
      // A change made here that has not been tracked yet (written through a raw handle).
      d.raw.prepare("INSERT INTO tasks (id, title, created_at, updated_at) VALUES ('mine', 'typed here', 'x', 'x')").run();
      expect(d.dirty()).toBe(1);
      d.store.applyFromPeer(PHONE, [item(1, 'theirs', 'from the phone', 10)], 1);

      const out = d.outbox().map((o) => `${o.operation} ${o.entity} ${o.entity_id}`);
      expect(out).toEqual(['upsert tasks mine']); // the local one is queued, the phone's is not echoed
      expect(d.dirty()).toBe(0);
    });

    it('works for a phone that has no cursor row yet', () => {
      d.raw.prepare('DELETE FROM sync_peer_state').run();
      d.store.applyFromPeer(PHONE, [item(1, 't1', 'x', 10)], 1);
      expect(d.store.cursorFrom(PHONE)).toBe(1);
    });
  });

  describe('what the phone confirmed', () => {
    it('keeps the highest confirmed number and when it happened', () => {
      d.store.recordAcked(PHONE, 10);
      d.store.recordAcked(PHONE, 4);
      expect(state()).toMatchObject({ last_sent_seq: 10 });
      d.store.recordAcked(PHONE, 12);
      expect(state()).toMatchObject({ last_sent_seq: 12 });
      expect(state().last_synced_at).toBeTruthy();
    });
  });
});
