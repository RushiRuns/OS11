import { describe, it, expect } from 'vitest';
import { TestDevice } from './helpers/devices.js';
import { itemSize, itemToWire, isSafeId, isValidEntityId, outboxRowToItem, parseIncomingItem } from '../../src/main/sync/change-codec.js';
import { formatHlc } from '../../src/main/sync/hlc.js';

const H = (n: number) => formatHlc(n, 0, 'aaaa0001');

const goodUpsert = (over: Record<string, unknown> = {}) => ({
  seq: 7,
  change: { id: 'c1', operation: 'upsert', entity: 'tasks', entityId: 't1', fields: { title: { value: 'Hi', hlc: H(10) } }, ...over },
});

describe('Items on the wire (Android SyncItem / Change)', () => {
  describe('what the phone sends is checked before anything uses it', () => {
    it('accepts an upsert and a delete, as the phone writes them (no fields on a delete, no deleteHlc on an upsert)', () => {
      expect(parseIncomingItem(goodUpsert())).toEqual({
        ok: true,
        item: { seq: 7, change: { id: 'c1', operation: 'upsert', entity: 'tasks', entityId: 't1', fields: { title: { value: 'Hi', hlc: H(10) } }, deleteHlc: null } },
      });
      expect(parseIncomingItem({ seq: 8, change: { id: 'c2', operation: 'delete', entity: 'tasks', entityId: 't1', deleteHlc: H(11) } })).toEqual({
        ok: true,
        item: { seq: 8, change: { id: 'c2', operation: 'delete', entity: 'tasks', entityId: 't1', fields: {}, deleteHlc: H(11) } },
      });
    });

    it('accepts every kind of plain value, including null and a missing value as null', () => {
      const parsed = parseIncomingItem(goodUpsert({ fields: { a: { value: 'x', hlc: H(1) }, b: { value: 3.5, hlc: H(1) }, c: { value: true, hlc: H(1) }, d: { value: null, hlc: H(1) }, e: { hlc: H(1) } } }));
      expect(parsed.ok && parsed.item.change.fields).toEqual({
        a: { value: 'x', hlc: H(1) },
        b: { value: 3.5, hlc: H(1) },
        c: { value: true, hlc: H(1) },
        d: { value: null, hlc: H(1) },
        e: { value: null, hlc: H(1) },
      });
    });

    it('accepts the clocks the owner phone wrote with its placeholder device name ("localdev"), exactly as the log showed them', () => {
      const parsed = parseIncomingItem(
        goodUpsert({ entityId: 'e8e018cf-570c-46aa-9b84-94afd63b8dd4', fields: { my_day_date: { value: '2026-11-17', hlc: '1794909350665-0000-localdev' } } })
      );
      expect(parsed.ok && parsed.item.change.fields.my_day_date).toEqual({ value: '2026-11-17', hlc: '1794909350665-0000-localdev' });
      // anything else that is not hex is still refused, and the reason names what was sent
      const other = parseIncomingItem(goodUpsert({ fields: { my_day_date: { value: null, hlc: '1794909350665-0000-someother' } } }));
      expect(other.ok).toBe(false);
      expect(!other.ok && other.reason).toContain('"1794909350665-0000-someother"');
    });

    it('accepts a change for an entity it does not know (it is skipped later, as the phone skips what it does not know)', () => {
      expect(parseIncomingItem(goodUpsert({ entity: 'comments', entityId: 'whatever id 1' })).ok).toBe(true);
    });

    it('refuses what is not an item: wrong types, no sequence number, no change, an operation that does not exist', () => {
      const bad: unknown[] = [null, 'x', 5, [], {}, { seq: 'x', change: {} }, { seq: -1, change: {} }, { seq: 1.5, change: {} }, { seq: 1 }, { seq: 1, change: 'x' }, goodUpsert({ operation: 'insert' }), goodUpsert({ id: '' }), goodUpsert({ id: 'x'.repeat(200) }), goodUpsert({ entity: '' })];
      for (const raw of bad) expect(parseIncomingItem(raw).ok, JSON.stringify(raw)).toBe(false);
    });

    it('refuses ids that are unsafe to store or to put in an SQL name, and a link that is not a pair', () => {
      for (const entityId of ['', 'a b', 'a/b', 'a;b', "a'b", 'x'.repeat(200), 'a|b', 5, null]) {
        expect(parseIncomingItem(goodUpsert({ entityId })).ok, String(entityId)).toBe(false);
      }
      expect(parseIncomingItem(goodUpsert({ entity: 'task_tags', entityId: 't1' })).ok).toBe(false);
      expect(parseIncomingItem(goodUpsert({ entity: 'task_tags', entityId: 't1|g1|x' })).ok).toBe(false);
      expect(parseIncomingItem(goodUpsert({ entity: 'task_tags', entityId: 't1|g1', fields: { present: { value: true, hlc: H(1) } } })).ok).toBe(true);
    });

    it('refuses a clock that is not a clock, a value that is not plain, too many fields, and a delete without its clock', () => {
      expect(parseIncomingItem(goodUpsert({ fields: { title: { value: 'x', hlc: 'yesterday' } } })).ok).toBe(false);
      expect(parseIncomingItem(goodUpsert({ fields: { title: { value: 'x' } } })).ok).toBe(false);
      expect(parseIncomingItem(goodUpsert({ fields: { title: { value: { nested: 1 }, hlc: H(1) } } })).ok).toBe(false);
      expect(parseIncomingItem(goodUpsert({ fields: { title: { value: [1], hlc: H(1) } } })).ok).toBe(false);
      expect(parseIncomingItem(goodUpsert({ fields: 'x' })).ok).toBe(false);
      expect(parseIncomingItem(goodUpsert({ fields: { '': { value: 1, hlc: H(1) } } })).ok).toBe(false);
      const many = Object.fromEntries(Array.from({ length: 65 }, (_, i) => [`f${i}`, { value: i, hlc: H(1) }]));
      expect(parseIncomingItem(goodUpsert({ fields: many })).ok).toBe(false);
      expect(parseIncomingItem({ seq: 1, change: { id: 'c', operation: 'delete', entity: 'tasks', entityId: 't1' } }).ok).toBe(false);
      expect(parseIncomingItem({ seq: 1, change: { id: 'c', operation: 'delete', entity: 'tasks', entityId: 't1', deleteHlc: 'x' } }).ok).toBe(false);
    });

    it('says why, and which sequence number it was, when it can', () => {
      const result = parseIncomingItem(goodUpsert({ fields: { title: { value: 'x', hlc: 'bad' } } }));
      expect(result).toMatchObject({ ok: false, seq: 7 });
      expect(result.ok === false && result.reason).toContain('title');
    });

    it('knows an id when it sees one', () => {
      expect(isSafeId('3f2b8c1e-9d4a-4b6e-8a17-0c5d2e9f1a64')).toBe(true);
      expect(isSafeId('ws_default')).toBe(true);
      expect(isSafeId('a b')).toBe(false);
      expect(isValidEntityId('task_tags', 'a|b')).toBe(true);
      expect(isValidEntityId('tasks', 'a|b')).toBe(false);
      expect(isValidEntityId('nothing', 'a')).toBe(false);
    });
  });

  describe('what this desktop sends', () => {
    it('writes an upsert with its fields and a delete with its clock, and nothing the phone does not read', () => {
      const upsert = { seq: 3, change: { id: 'c1', operation: 'upsert' as const, entity: 'tasks', entityId: 't1', fields: { title: { value: 'Hi', hlc: H(1) } }, deleteHlc: null } };
      expect(itemToWire(upsert)).toEqual({ seq: 3, change: { id: 'c1', operation: 'upsert', entity: 'tasks', entityId: 't1', fields: { title: { value: 'Hi', hlc: H(1) } } } });
      const del = { seq: 4, change: { id: 'c2', operation: 'delete' as const, entity: 'tasks', entityId: 't1', fields: {}, deleteHlc: H(2) } };
      expect(itemToWire(del)).toEqual({ seq: 4, change: { id: 'c2', operation: 'delete', entity: 'tasks', entityId: 't1', deleteHlc: H(2) } });
      expect(itemSize(upsert)).toBe(JSON.stringify(itemToWire(upsert)).length);
    });

    it('turns outbox rows into changes, finding the clock of an old delete in the tombstone, and skipping one it cannot find', () => {
      const d = new TestDevice('d');
      try {
        const t = d.tasks.create({ title: 'Go' });
        d.tasks.permanentDelete(t.id);
        const rows = d.outbox();
        const upsertRow = rows.find((r) => r.operation === 'upsert')!;
        const deleteRow = rows.find((r) => r.operation === 'delete')!;
        const row = (r: (typeof rows)[number], payload: string) => ({ seq: r.seq, id: r.id, operation: r.operation, entity: r.entity, entity_id: r.entity_id, payload });

        expect(outboxRowToItem(d.raw, row(upsertRow, JSON.stringify(upsertRow.payload)))?.change.fields.title.value).toBe('Go');
        expect(outboxRowToItem(d.raw, row(deleteRow, JSON.stringify(deleteRow.payload)))?.change.deleteHlc).toBe(deleteRow.payload.delete_hlc);
        // an old delete without the clock in its payload: the tombstone has it
        const fromTombstone = outboxRowToItem(d.raw, row(deleteRow, '{}'));
        expect(fromTombstone?.change.deleteHlc).toBe(deleteRow.payload.delete_hlc);
        // no tombstone either: skipped
        d.raw.prepare('DELETE FROM sync_tombstone').run();
        expect(outboxRowToItem(d.raw, row(deleteRow, '{}'))).toBeNull();
        expect(outboxRowToItem(d.raw, row(upsertRow, 'not json'))).toBeNull();
      } finally {
        d.close();
      }
    });
  });
});
