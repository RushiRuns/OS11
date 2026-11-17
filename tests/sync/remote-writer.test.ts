import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { TestDevice } from './helpers/devices.js';
import { formatHlc, ClockSkewError } from '../../src/main/sync/hlc.js';
import type { Change } from '../../src/main/sync/remote-apply.js';
import type { ApplyContext } from '../../src/main/sync/remote-writer.js';

/** An HLC of the phone: wall time n, so a bigger n is later. */
const H = (n: number, counter = 0) => formatHlc(n, counter, 'aaaa0001');
const PHONE = 'phone-aaaa0001';

function upsert(entity: string, id: string, fields: Record<string, [unknown, string]>, changeId = `c-${entity}-${id}-${Math.random()}`): Change {
  return {
    id: changeId,
    operation: 'upsert',
    entity,
    entityId: id,
    fields: Object.fromEntries(Object.entries(fields).map(([k, [value, hlc]]) => [k, { value, hlc }])),
    deleteHlc: null,
  };
}
const remove = (entity: string, id: string, hlc: string): Change => ({ id: `d-${entity}-${id}-${hlc}`, operation: 'delete', entity, entityId: id, fields: {}, deleteHlc: hlc });

describe("Applying the phone's changes (SYNC.md sections 5 to 7, Android ADR-A18)", () => {
  let d: TestDevice;
  const ctx: ApplyContext = { peerId: PHONE, lastSyncedMs: 0 };

  /** Applies changes the way a batch does: inside one transaction. */
  const apply = (...changes: Change[]) => d.raw.transaction(() => changes.map((c) => d.writer.applyChange(c, ctx)))();
  const task = (id: string) => d.raw.prepare('SELECT * FROM tasks WHERE id = ?').get(id) as Record<string, unknown> | undefined;
  const clocks = (entity: string, id: string) =>
    Object.fromEntries((d.raw.prepare('SELECT field, hlc FROM sync_field_clock WHERE entity = ? AND entity_id = ?').all(entity, id) as Array<{ field: string; hlc: string }>).map((r) => [r.field, r.hlc]));
  const tombstone = (entity: string, id: string) =>
    d.raw.prepare('SELECT hlc, snapshot FROM sync_tombstone WHERE entity = ? AND entity_id = ?').get(entity, id) as { hlc: string; snapshot: string | null } | undefined;
  const conflicts = () =>
    d.raw.prepare('SELECT entity, entity_id, field, losing_value, winning_value, losing_device_id FROM sync_conflict_log ORDER BY occurred_at, rowid').all() as Array<Record<string, string>>;

  beforeEach(() => {
    d = new TestDevice('desktop');
  });
  afterEach(() => d.close());

  describe('a row the desktop has never seen', () => {
    it("is created whole from the fields that arrive, with the phone's values, flags as 0/1 and its clocks", () => {
      expect(
        apply(upsert('tasks', 't1', { title: ['Write the plan', H(10)], notes: ['<p>n</p>', H(10)], is_starred: [true, H(10)], priority: [3, H(10)], all_day: [false, H(10)], due_date: ['2026-12-01', H(10)], sort_order: [1536.5, H(10)] }))
      ).toEqual(['applied']);

      expect(task('t1')).toMatchObject({ title: 'Write the plan', notes: '<p>n</p>', is_starred: 1, priority: 3, all_day: 0, due_date: '2026-12-01', sort_order: 1536.5, created_by_device: PHONE });
      expect(task('t1')?.created_at).toBeTruthy();
      expect(task('t1')?.updated_at).toBeTruthy();
      expect(clocks('tasks', 't1')).toMatchObject({ title: H(10), notes: H(10), is_starred: H(10), priority: H(10), when: H(10), sort_order: H(10) });
    });

    it("is never sent back to the phone: nothing in the outbox, nothing marked, and it is known as tracked", () => {
      apply(upsert('tasks', 't1', { title: ['x', H(10)] }));
      expect(d.outbox()).toEqual([]);
      expect(d.dirty()).toBe(0);
      expect((d.raw.prepare("SELECT COUNT(*) AS n FROM sync_shadow WHERE entity = 'tasks' AND entity_id = 't1'").get() as { n: number }).n).toBe(1);
      // A later local edit is a normal edit: only the changed field, a newer clock than the phone's.
      d.db.prepare("UPDATE tasks SET title = 'edited here' WHERE id = 't1'").run();
      const entries = d.outbox();
      expect(entries).toHaveLength(1);
      expect(Object.keys(entries[0].payload)).toEqual(['title']);
    });

    it("ignores the phone's workspace_id (the desktop has one workspace) and fields it does not know", () => {
      apply(upsert('tasks', 't1', { title: ['x', H(10)], workspace_id: ['ws_other', H(10)], brand_new_field: ['?', H(10)] }));
      expect(task('t1')?.title).toBe('x');
      expect(task('t1')).not.toHaveProperty('workspace_id');
      expect(clocks('tasks', 't1').workspace_id).toBe(H(10)); // the clock is kept so a later change compares correctly
    });

    it('does not create a row for an entity this build does not know', () => {
      expect(apply(upsert('comments', 'c1', { body: ['hi', H(10)] }))).toEqual(['ignored']);
      expect(d.raw.prepare("SELECT COUNT(*) AS n FROM sync_field_clock WHERE entity = 'comments'").get()).toEqual({ n: 0 });
    });

    it('leaves a column that cannot be empty alone when the phone sends null for it', () => {
      apply(upsert('tasks', 't1', { title: ['Keep me', H(10)], all_day: [false, H(10)] }));
      apply(upsert('tasks', 't1', { title: [null, H(20)] }));
      expect(task('t1')?.title).toBe('Keep me');
    });
  });

  describe('which side wins (last write wins per field, SYNC.md section 6)', () => {
    beforeEach(() => {
      apply(upsert('tasks', 't1', { title: ['first', H(10)], notes: ['n1', H(10)], priority: [1, H(10)] }));
    });

    it('takes a newer value, keeps an older or equal one, and does the same thing a second time', () => {
      apply(upsert('tasks', 't1', { title: ['newer', H(20)] }));
      expect(task('t1')?.title).toBe('newer');
      apply(upsert('tasks', 't1', { title: ['older', H(15)] }));
      expect(task('t1')?.title).toBe('newer');
      apply(upsert('tasks', 't1', { title: ['equal-clock-other-value', H(20)] }));
      expect(task('t1')?.title).toBe('newer');

      const before = JSON.stringify([task('t1'), clocks('tasks', 't1')]);
      apply(upsert('tasks', 't1', { title: ['newer', H(20)] }));
      expect(JSON.stringify([task('t1'), clocks('tasks', 't1')])).toBe(before);
    });

    it('decides each field on its own clock', () => {
      apply(upsert('tasks', 't1', { title: ['T', H(30)], notes: ['N', H(5)], priority: [4, H(30)] }));
      expect(task('t1')).toMatchObject({ title: 'T', notes: 'n1', priority: 4 });
    });

    it('takes a merge group whole or not at all', () => {
      apply(upsert('tasks', 't1', { bucket: ['someday', H(20)], due_date: [null, H(20)], due_time: [null, H(20)], all_day: [true, H(20)] }));
      expect(task('t1')).toMatchObject({ bucket: 'someday', due_date: null });
      // an older group from the phone changes none of its fields
      apply(upsert('tasks', 't1', { bucket: [null, H(15)], due_date: ['2026-12-01', H(15)], due_time: [null, H(15)], all_day: [true, H(15)] }));
      expect(task('t1')).toMatchObject({ bucket: 'someday', due_date: null });
    });

    it('lets a newer local edit stand against a phone change that was made earlier', () => {
      d.db.prepare("UPDATE tasks SET title = 'typed on the desktop' WHERE id = 't1'").run();
      apply(upsert('tasks', 't1', { title: ['phone, but older', H(11)] }));
      expect(task('t1')?.title).toBe('typed on the desktop');
    });
  });

  describe("a delete (ADR-A18: the row's data stays next to the tombstone)", () => {
    beforeEach(() => {
      apply(upsert('tasks', 't1', { title: ['Doomed', H(10)], notes: ['precious', H(10)] }));
    });

    it('removes the row, raises the tombstone and keeps the data in the snapshot, without telling the phone', () => {
      apply(remove('tasks', 't1', H(20)));
      expect(task('t1')).toBeUndefined();
      expect(tombstone('tasks', 't1')?.hlc).toBe(H(20));
      expect(JSON.parse(tombstone('tasks', 't1')!.snapshot!)).toMatchObject({ title: 'Doomed', notes: 'precious' });
      expect(clocks('tasks', 't1').title).toBe(H(10)); // clocks stay
      expect(d.outbox()).toEqual([]);
      expect(d.dirty()).toBe(0);
    });

    it('ignores an older or equal tombstone and raises a newer one', () => {
      apply(remove('tasks', 't1', H(20)));
      apply(remove('tasks', 't1', H(15)));
      apply(remove('tasks', 't1', H(20)));
      expect(tombstone('tasks', 't1')?.hlc).toBe(H(20));
      apply(remove('tasks', 't1', H(25)));
      expect(tombstone('tasks', 't1')?.hlc).toBe(H(25));
    });

    it('brings the whole row back, with the fields the delete did not touch, when a newer edit arrives', () => {
      apply(remove('tasks', 't1', H(20)));
      apply(upsert('tasks', 't1', { title: ['Edited after the delete', H(30)] }));
      expect(task('t1')).toMatchObject({ title: 'Edited after the delete', notes: 'precious' });
      expect(tombstone('tasks', 't1')?.snapshot).toBeNull(); // the data is in the live row again
      expect(d.outbox()).toEqual([]);
    });

    it('keeps the row hidden for a write older than the delete, but remembers it in the snapshot', () => {
      apply(remove('tasks', 't1', H(20)));
      apply(upsert('tasks', 't1', { notes: ['from before the delete', H(15)] }));
      expect(task('t1')).toBeUndefined();
      expect(JSON.parse(tombstone('tasks', 't1')!.snapshot!).notes).toBe('from before the delete');
      apply(upsert('tasks', 't1', { title: ['now', H(30)] }));
      expect(task('t1')).toMatchObject({ title: 'now', notes: 'from before the delete' });
    });

    it('leaves a row alone that was edited here after the delete happened (the delete is older)', () => {
      d.db.prepare("UPDATE tasks SET title = 'edited here' WHERE id = 't1'").run();
      apply(remove('tasks', 't1', H(12)));
      expect(task('t1')?.title).toBe('edited here');
      expect(tombstone('tasks', 't1')?.hlc).toBe(H(12));
    });

    it('accepts a delete for a row it never had, and then hides a later write that is older', () => {
      apply(remove('tasks', 'ghost', H(20)));
      expect(tombstone('tasks', 'ghost')?.hlc).toBe(H(20));
      expect(tombstone('tasks', 'ghost')?.snapshot).toBeNull();
      apply(upsert('tasks', 'ghost', { title: ['too old', H(10)] }));
      expect(task('ghost')).toBeUndefined();
    });

    it('tombstones what the database removes with a task: subtasks, reminders, attachments, links', () => {
      apply(upsert('tasks', 'sub', { title: ['Sub', H(10)], parent_task_id: ['t1', H(10)] }));
      apply(upsert('reminders', 'r1', { task_id: ['t1', H(10)], remind_at: ['2026-12-01T09:00:00.000Z', H(10)] }));
      apply(upsert('tags', 'g1', { name: ['work', H(10)] }));
      apply(upsert('task_tags', 't1|g1', { present: [true, H(10)] }));
      apply(upsert('attachments', 'a1', { task_id: ['t1', H(10)], filename: ['f', H(10)], original_name: ['f', H(10)], mime_type: ['x/y', H(10)], size_bytes: [3, H(10)], is_link: [false, H(10)] }));

      apply(remove('tasks', 't1', H(20)));

      for (const [entity, id] of [['tasks', 'sub'], ['reminders', 'r1'], ['task_tags', 't1|g1'], ['attachments', 'a1']] as const) {
        expect(tombstone(entity, id)?.hlc, `${entity} ${id}`).toBe(H(20));
      }
      expect(JSON.parse(tombstone('tasks', 'sub')!.snapshot!).title).toBe('Sub');
      expect(d.outbox()).toEqual([]);
      expect(d.dirty()).toBe(0);
    });

    it("and a later link re-added by the phone beats the link's tombstone", () => {
      apply(upsert('tags', 'g1', { name: ['work', H(10)] }));
      apply(upsert('task_tags', 't1|g1', { present: [true, H(10)] }));
      apply(remove('task_tags', 't1|g1', H(20)));
      expect(d.raw.prepare('SELECT COUNT(*) AS n FROM task_tags').get()).toEqual({ n: 0 });
      apply(upsert('task_tags', 't1|g1', { present: [true, H(30)] }));
      expect(d.raw.prepare('SELECT COUNT(*) AS n FROM task_tags').get()).toEqual({ n: 1 });
    });
  });

  describe('a change whose parent has not arrived (SYNC.md section 7)', () => {
    it('waits in sync_pending, changes nothing, and is applied when the parent arrives', () => {
      expect(apply(upsert('tasks', 't1', { title: ['Child task', H(10)], project_id: ['p1', H(10)] }, 'c-task'))).toEqual(['parked']);
      expect(task('t1')).toBeUndefined();
      expect(d.writer.pendingCount()).toBe(1);
      expect(clocks('tasks', 't1')).toEqual({});

      expect(apply(upsert('projects', 'p1', { name: ['Launch', H(11)] }))).toEqual(['applied']);
      expect(task('t1')).toMatchObject({ title: 'Child task', project_id: 'p1' });
      expect(d.writer.pendingCount()).toBe(0);
      expect(d.outbox()).toEqual([]);
    });

    it('works through a chain: task waits for project, project waits for area', () => {
      apply(upsert('tasks', 't1', { title: ['T', H(10)], project_id: ['p1', H(10)] }));
      apply(upsert('projects', 'p1', { name: ['P', H(10)], area_id: ['a1', H(10)] }));
      expect(task('t1')).toBeUndefined();
      expect(d.writer.pendingCount()).toBe(2);
      apply(upsert('areas', 'a1', { name: ['A', H(10)], workspace_id: ['ws_default', H(10)] }));
      expect(task('t1')?.project_id).toBe('p1');
      expect(d.writer.pendingCount()).toBe(0);
    });

    it('parks a link until both of its rows exist', () => {
      apply(upsert('task_tags', 't1|g1', { present: [true, H(10)] }));
      apply(upsert('tasks', 't1', { title: ['T', H(10)] }));
      expect(d.raw.prepare('SELECT COUNT(*) AS n FROM task_tags').get()).toEqual({ n: 0 });
      apply(upsert('tags', 'g1', { name: ['work', H(10)] }));
      expect(d.raw.prepare('SELECT COUNT(*) AS n FROM task_tags').get()).toEqual({ n: 1 });
    });

    it('does not apply a repeated parked change twice, and drops one that waited more than 14 days', () => {
      const parked = upsert('tasks', 't1', { title: ['T', H(10)], project_id: ['p1', H(10)] }, 'same-id');
      apply(parked);
      apply(parked);
      expect(d.writer.pendingCount()).toBe(1);

      const old = new Date(Date.now() - 15 * 24 * 3600 * 1000).toISOString();
      d.raw.prepare('UPDATE sync_pending SET received_at = ?').run(old);
      expect(d.writer.purgeStalePending()).toBe(1);
      expect(d.writer.pendingCount()).toBe(0);
    });

    it('does not keep a change waiting for a parent that was deleted: the reference is emptied, as the database would', () => {
      apply(upsert('projects', 'p1', { name: ['P', H(10)] }));
      apply(remove('projects', 'p1', H(20)));
      expect(apply(upsert('tasks', 't1', { title: ['T', H(30)], project_id: ['p1', H(30)], area_id: [null, H(30)] }))).toEqual(['applied']);
      expect(task('t1')).toMatchObject({ title: 'T', project_id: null });
      expect(d.writer.pendingCount()).toBe(0);
    });

    it('makes a row that cannot exist without its deleted parent (a reminder, a subtask, a link) wait, and applies it if the parent is brought back', () => {
      apply(upsert('tasks', 'parent', { title: ['P', H(1)], notes: ['kept', H(1)] }));
      apply(remove('tasks', 'parent', H(20)));
      expect(apply(upsert('reminders', 'r1', { task_id: ['parent', H(30)], remind_at: ['2026-12-01T09:00:00.000Z', H(30)] }))).toEqual(['parked']);
      expect(apply(upsert('tasks', 'child', { title: ['C', H(30)], parent_task_id: ['parent', H(30)] }))).toEqual(['parked']);
      expect(d.raw.prepare('SELECT COUNT(*) AS n FROM reminders').get()).toEqual({ n: 0 });
      expect(task('child')).toBeUndefined();
      expect(d.writer.pendingCount()).toBe(2);

      // someone edits the parent after it was deleted: it comes back, and so do they
      apply(upsert('tasks', 'parent', { title: ['P again', H(40)] }));
      expect(task('parent')).toMatchObject({ title: 'P again', notes: 'kept' });
      expect(d.raw.prepare('SELECT id FROM reminders').all()).toEqual([{ id: 'r1' }]);
      expect(task('child')?.parent_task_id).toBe('parent');
      expect(d.writer.pendingCount()).toBe(0);
      expect(d.outbox()).toEqual([]);
    });

    it('and what was already waiting is cleared when its parent turns out to be deleted', () => {
      apply(upsert('tasks', 't1', { title: ['T', H(10)], project_id: ['p1', H(10)], area_id: [null, H(10)] }));
      expect(d.writer.pendingCount()).toBe(1);
      apply(remove('projects', 'p1', H(20)));
      expect(d.writer.pendingCount()).toBe(0);
      expect(task('t1')).toMatchObject({ title: 'T', project_id: null });
    });
  });

  describe('a change that carries only some fields of a row this device has never seen', () => {
    it('does not make an empty row out of it: it waits for the creation, which may still come', () => {
      // what the phone sent on 2026-11-17: "My Day" for a task whose creation was never sent to this computer
      expect(apply(upsert('tasks', 'ghost', { my_day_date: ['2026-11-17', H(10)] }))).toEqual(['parked']);
      expect(task('ghost')).toBeUndefined();
      expect(d.raw.prepare("SELECT COUNT(*) AS n FROM tasks WHERE title = ''").get()).toEqual({ n: 0 });
      expect(d.writer.pendingCount()).toBe(1);
      expect(d.outbox()).toEqual([]);
    });

    it('applies it after the creation arrives, the later clock winning as usual', () => {
      apply(upsert('tasks', 'ghost', { my_day_date: ['2026-11-17', H(30)] }));
      apply(upsert('tasks', 'ghost', { title: ['The real task', H(10)], my_day_date: [null, H(10)], notes: ['kept', H(10)] }));
      expect(task('ghost')).toMatchObject({ title: 'The real task', notes: 'kept', my_day_date: '2026-11-17' });
      expect(d.writer.pendingCount()).toBe(0);
    });

    it('also holds back later edits of that row, and applies them in order once the creation is here', () => {
      apply(upsert('tasks', 'ghost', { my_day_date: ['2026-11-17', H(30)] }), upsert('tasks', 'ghost', { notes: ['later note', H(40)] }));
      expect(task('ghost')).toBeUndefined();
      expect(d.writer.pendingCount()).toBe(2);
      apply(upsert('tasks', 'ghost', { title: ['T', H(10)] }));
      expect(task('ghost')).toMatchObject({ title: 'T', notes: 'later note', my_day_date: '2026-11-17' });
    });

    it('applies to every kind of row the same way: a section with no name, a project with no name', () => {
      expect(apply(upsert('projects', 'p-ghost', { status: ['active', H(10)] }))).toEqual(['parked']);
      expect(d.raw.prepare("SELECT COUNT(*) AS n FROM projects WHERE id = 'p-ghost'").get()).toEqual({ n: 0 });
    });

    it('still applies a change to a row that is here, whatever fields it carries', () => {
      apply(upsert('tasks', 't1', { title: ['T', H(1)] }));
      expect(apply(upsert('tasks', 't1', { my_day_date: ['2026-11-17', H(10)] }))).toEqual(['applied']);
      expect(task('t1')).toMatchObject({ title: 'T', my_day_date: '2026-11-17' });
    });
  });

  describe('settings from the phone (SCHEMA.md: only the allowlist travels)', () => {
    const setting = (key: string) => (d.raw.prepare('SELECT value FROM settings WHERE key = ?').get(key) as { value: string } | undefined)?.value;

    it('applies a setting on the allowlist, as the JSON text the settings table keeps, and never sends it back', () => {
      expect(apply(upsert('settings', 'day_starts_at', { value: ['"07:30"', H(10)] }))).toEqual(['applied']);
      expect(setting('day_starts_at')).toBe('"07:30"');
      expect(apply(upsert('settings', 'pomodoro_work_minutes', { value: ['50', H(11)] }))).toEqual(['applied']);
      expect(setting('pomodoro_work_minutes')).toBe('50');
      expect(d.outbox().filter((o) => o.entity === 'settings')).toEqual([]);
      expect(d.dirty()).toBe(0);
    });

    it('keeps the later of two values by their clocks, like any other field', () => {
      apply(upsert('settings', 'waiting_stale_days', { value: ['14', H(20)] }));
      expect(apply(upsert('settings', 'waiting_stale_days', { value: ['3', H(10)] }))).toEqual(['ignored']);
      expect(setting('waiting_stale_days')).toBe('14');
    });

    it('never accepts a key that is not on the allowlist, whatever the phone says', () => {
      for (const key of ['app_lock_enabled', 'theme', 'backup_folder', 'sync_enabled', 'sidebar_show_all_tasks', '../../etc']) {
        const before = setting(key);
        expect(apply(upsert('settings', key, { value: ['true', H(10)] })), key).toEqual(['ignored']);
        expect(setting(key), key).toBe(before);
      }
    });

    it('sets aside a value that is not JSON text, and a setting is never deleted', () => {
      expect(apply(upsert('settings', 'day_starts_at', { value: ['not json', H(10)] }))).toEqual(['rejected']);
      expect(setting('day_starts_at')).not.toBe('not json');
      expect(d.raw.prepare("SELECT COUNT(*) AS n FROM sync_conflict_log WHERE field = '__rejected__'").get()).toEqual({ n: 1 });
      apply(upsert('settings', 'day_starts_at', { value: ['"06:00"', H(20)] }));
      expect(apply(remove('settings', 'day_starts_at', H(30)))).toEqual(['ignored']);
      expect(setting('day_starts_at')).toBe('"06:00"');
    });

    it('is named in the summary of a batch, so the app can tell what depends on it', () => {
      const summary = d.raw.transaction(() => d.writer.applyBatch([{ seq: 1, change: upsert('settings', 'day_starts_at', { value: ['"05:00"', H(10)] }) }], ctx))();
      expect(summary.entities).toEqual(['settings']);
    });

    it('is tracked when it is changed here (an allowlisted key), and sent with its text; others stay on this computer', () => {
      d.db.prepare("INSERT OR REPLACE INTO settings (key, value) VALUES ('day_starts_at', '\"09:15\"')").run();
      d.db.prepare("INSERT OR REPLACE INTO settings (key, value) VALUES ('sidebar_show_all_tasks', 'true')").run();
      d.flush();
      const queued = d.outbox().filter((o) => o.entity === 'settings');
      expect(queued).toHaveLength(1);
      expect(queued[0]).toMatchObject({ entity_id: 'day_starts_at', operation: 'upsert' });
      expect(queued[0]!.payload.value.value).toBe('"09:15"');
      expect(queued[0]!.payload.value.hlc).toMatch(/^\d{13}-[0-9a-f]{4}-[0-9a-f]{8}$/);
    });
  });

  describe('reminders that come from the phone', () => {
    const reminder = (id: string) => d.raw.prepare('SELECT remind_at, is_triggered FROM reminders WHERE id = ?').get(id) as { remind_at: string; is_triggered: number } | undefined;
    const inDays = (n: number) => new Date(Date.now() + n * 86_400_000).toISOString();

    beforeEach(() => {
      apply(upsert('tasks', 't1', { title: ['T', H(1)] }));
    });

    it('are marked as having gone off when they were already due on arrival: the phone is where they fire, and the first sync must not notify for every old one', () => {
      apply(upsert('reminders', 'old', { task_id: ['t1', H(10)], remind_at: [inDays(-3), H(10)] }));
      expect(reminder('old')).toMatchObject({ is_triggered: 1 });
    });

    it('wait for their time when it is still ahead', () => {
      apply(upsert('reminders', 'soon', { task_id: ['t1', H(10)], remind_at: [inDays(2), H(10)] }));
      expect(reminder('soon')).toMatchObject({ is_triggered: 0 });
    });

    it('go off again when the phone moves them to a later time, and stay quiet when it moves one into the past', () => {
      apply(upsert('reminders', 'r1', { task_id: ['t1', H(10)], remind_at: [inDays(-1), H(10)] }));
      expect(reminder('r1')?.is_triggered).toBe(1);
      apply(upsert('reminders', 'r1', { remind_at: [inDays(5), H(20)] }));
      expect(reminder('r1')).toMatchObject({ is_triggered: 0 });
      apply(upsert('reminders', 'r1', { remind_at: [inDays(-2), H(30)] }));
      expect(reminder('r1')?.remind_at).toBeTruthy();
      expect(d.raw.prepare("SELECT COUNT(*) AS n FROM sync_queue WHERE entity = 'reminders'").get()).toEqual({ n: 0 }); // is_triggered stays on this computer
    });

    it('are named in the summary of a batch, so the app knows to schedule them', () => {
      const summary = d.raw.transaction(() =>
        d.writer.applyBatch(
          [
            { seq: 1, change: upsert('reminders', 'r1', { task_id: ['t1', H(10)], remind_at: [inDays(1), H(10)] }) },
            { seq: 2, change: upsert('tasks', 't2', { title: ['Two', H(10)] }) },
          ],
          ctx
        )
      )();
      expect(summary).toEqual({ applied: 2, ignored: 0, parked: 0, rejected: 0, entities: ['reminders', 'tasks'] });
    });
  });

  describe('races found by the two-device simulator', () => {
    it('an edit to a row whose creation is still waiting waits too, and nothing is made out of that one field', () => {
      // the subtask is created under a parent that has not arrived; a later edit of its notes comes before the parent
      apply(upsert('tasks', 'child', { title: ['Child', H(10)], parent_task_id: ['parent', H(10)], area_id: [null, H(10)], project_id: [null, H(10)], section_id: [null, H(10)] }));
      expect(apply(upsert('tasks', 'child', { notes: ['<p>edited</p>', H(20)] }))).toEqual(['parked']);
      expect(task('child')).toBeUndefined(); // no ghost row with an empty title
      expect(d.writer.pendingCount()).toBe(2);

      apply(upsert('tasks', 'parent', { title: ['Parent', H(5)] }));
      expect(task('child')).toMatchObject({ title: 'Child', notes: '<p>edited</p>', parent_task_id: 'parent' }); // creation first, then the edit
      expect(d.writer.pendingCount()).toBe(0);
    });

    it('a subtask that is here goes with its parent when the other device deleted the parent first', () => {
      apply(upsert('tasks', 'parent', { title: ['P', H(1)] }), upsert('tasks', 'child', { title: ['C', H(1)], notes: ['kept in the snapshot', H(1)] }));
      apply(remove('tasks', 'parent', H(20)));
      // the phone nests the child under the deleted parent, at about the same time as it was deleted
      const place = upsert('tasks', 'child', { parent_task_id: ['parent', H(15)], area_id: [null, H(15)], project_id: [null, H(15)], section_id: [null, H(15)] });
      expect(apply(place)).toEqual(['applied']);
      expect(task('child')).toBeUndefined();
      expect(tombstone('tasks', 'child')?.hlc).toBe(H(20));
      expect(JSON.parse(tombstone('tasks', 'child')!.snapshot!)).toMatchObject({ title: 'C', notes: 'kept in the snapshot', parent_task_id: 'parent' });
      expect(d.writer.pendingCount()).toBe(0);
    });

    it('a reference emptied because its target was deleted is given back when the target is brought back', () => {
      apply(upsert('projects', 'p1', { name: ['P', H(1)] }));
      apply(remove('projects', 'p1', H(20)));
      // a task created in that project while it was being deleted: it has no project here, for now
      apply(upsert('tasks', 't1', { title: ['T', H(10)], project_id: ['p1', H(10)], area_id: [null, H(10)], parent_task_id: [null, H(10)], section_id: [null, H(10)] }));
      expect(task('t1')?.project_id).toBeNull();

      apply(upsert('projects', 'p1', { name: ['P, renamed', H(30)] })); // the project is brought back by an edit
      expect(d.raw.prepare("SELECT name FROM projects WHERE id = 'p1'").get()).toEqual({ name: 'P, renamed' });
      expect(task('t1')?.project_id).toBe('p1');
      expect(d.outbox()).toEqual([]);
      expect(d.dirty()).toBe(0);
    });

    it('but not when somebody moved the task somewhere else in the meantime', () => {
      apply(upsert('projects', 'p1', { name: ['P', H(1)] }), upsert('projects', 'p2', { name: ['Other', H(1)] }));
      apply(remove('projects', 'p1', H(20)));
      apply(upsert('tasks', 't1', { title: ['T', H(10)], project_id: ['p1', H(10)], area_id: [null, H(10)], parent_task_id: [null, H(10)], section_id: [null, H(10)] }));
      apply(upsert('tasks', 't1', { project_id: ['p2', H(25)], area_id: [null, H(25)], parent_task_id: [null, H(25)], section_id: [null, H(25)] }));
      apply(upsert('projects', 'p1', { name: ['P again', H(30)] }));
      expect(task('t1')?.project_id).toBe('p2');
    });

    it('and the references a delete empties on this device are remembered the same way', () => {
      apply(upsert('projects', 'p1', { name: ['P', H(1)] }));
      apply(upsert('tasks', 't1', { title: ['T', H(2)], project_id: ['p1', H(2)], area_id: [null, H(2)], parent_task_id: [null, H(2)], section_id: [null, H(2)] }));
      apply(remove('projects', 'p1', H(20)));
      expect(task('t1')?.project_id).toBeNull(); // the database emptied it
      apply(upsert('projects', 'p1', { name: ['back', H(30)] }));
      expect(task('t1')?.project_id).toBe('p1');
    });
  });

  describe('the same tag name on both devices (SYNC.md section 7)', () => {
    it("when the phone's tag has the lower id: the local tag goes, its links move, the phone is told about both", () => {
      const phoneTagId = '00000000-aaaa-4000-8000-000000000001';
      const local = d.tags.create({ name: 'work', id: 'ffffffff-0000-4000-8000-000000000001' } as never);
      const t = d.tasks.create({ title: 'Tagged here' });
      d.tags.addTagToTask(t.id, local.id);
      d.raw.prepare('DELETE FROM sync_queue').run();
      expect(phoneTagId < local.id).toBe(true);

      apply(upsert('tags', phoneTagId, { name: ['work', H(10)], sort_order: [1, H(10)] }));

      expect(d.raw.prepare('SELECT id FROM tags').all()).toEqual([{ id: phoneTagId }]);
      expect(d.raw.prepare('SELECT task_id, tag_id FROM task_tags').all()).toEqual([{ task_id: t.id, tag_id: phoneTagId }]);
      const out = d.outbox().map((o) => `${o.operation} ${o.entity} ${o.entity_id}`);
      expect(out).toContain(`delete tags ${local.id}`);
      expect(out).toContain(`delete task_tags ${t.id}|${local.id}`);
      expect(out).toContain(`upsert task_tags ${t.id}|${phoneTagId}`);
      expect(out.some((o) => o.includes(`upsert tags ${phoneTagId}`))).toBe(false); // the phone's own tag is not echoed
      expect(d.dirty()).toBe(0);
    });

    it("when the local tag has the lower id: the phone's tag is not created, and its links are redirected to the winner", () => {
      d.raw.prepare("INSERT INTO tags (id, name, created_at) VALUES ('00000000-0000-4000-8000-000000000000', 'work', 'x')").run();
      d.raw.prepare('DELETE FROM sync_queue').run();
      const phoneTagId = 'ffffffff-aaaa-4000-8000-000000000001';
      apply(upsert('tags', phoneTagId, { name: ['work', H(10)] }));
      expect(d.raw.prepare('SELECT id FROM tags').all()).toEqual([{ id: '00000000-0000-4000-8000-000000000000' }]);
      expect(tombstone('tags', phoneTagId)).toBeDefined();

      apply(upsert('tasks', 't1', { title: ['T', H(11)] }));
      apply(upsert('task_tags', `t1|${phoneTagId}`, { present: [true, H(12)] }));
      expect(d.raw.prepare('SELECT task_id, tag_id FROM task_tags').all()).toEqual([{ task_id: 't1', tag_id: '00000000-0000-4000-8000-000000000000' }]);
      // removing a link to the merged-away tag changes nothing
      apply(remove('task_tags', `t1|${phoneTagId}`, H(13)));
      expect(d.raw.prepare('SELECT COUNT(*) AS n FROM task_tags').get()).toEqual({ n: 1 });
      expect(d.outbox()).toEqual([]);
      expect(conflicts().some((c) => c.field === 'name')).toBe(true);
    });

    it('a tag keeps its own id and name when nothing else has the name', () => {
      apply(upsert('tags', 'g1', { name: ['home', H(10)] }));
      apply(upsert('tags', 'g1', { name: ['home', H(11)], color: ['#fff', H(11)] }));
      expect(d.raw.prepare('SELECT id, name, color FROM tags').all()).toEqual([{ id: 'g1', name: 'home', color: '#fff' }]);
    });
  });

  describe('cycles (SYNC.md section 7)', () => {
    const place = (id: string, parent: string, n: number) => upsert('tasks', id, { parent_task_id: [parent, H(n)], area_id: [null, H(n)], project_id: [null, H(n)], section_id: [null, H(n)] });

    it('puts the task whose parent was set last back at the top level, and logs it', () => {
      apply(upsert('tasks', 'A', { title: ['A', H(1)] }), upsert('tasks', 'B', { title: ['B', H(1)] }));
      apply(place('A', 'B', 10));
      apply(place('B', 'A', 20)); // the phone nested B under A, later
      expect(task('A')?.parent_task_id).toBe('B');
      expect(task('B')?.parent_task_id).toBeNull();
      expect(conflicts().find((c) => c.field === 'parent_task_id')).toMatchObject({ entity: 'tasks', entity_id: 'B', losing_value: '"A"' });
      expect(d.outbox()).toEqual([]);
    });

    it('reaches the same result whichever order the two placements arrive in', () => {
      const run = (order: 'ab' | 'ba') => {
        const e = new TestDevice('e');
        try {
          const applyTo = (...changes: Change[]) => e.raw.transaction(() => changes.map((c) => e.writer.applyChange(c, ctx)))();
          applyTo(upsert('tasks', 'A', { title: ['A', H(1)] }), upsert('tasks', 'B', { title: ['B', H(1)] }));
          if (order === 'ab') applyTo(place('A', 'B', 10), place('B', 'A', 20));
          else applyTo(place('B', 'A', 20), place('A', 'B', 10));
          return e.raw.prepare('SELECT id, parent_task_id FROM tasks ORDER BY id').all();
        } finally {
          e.close();
        }
      };
      expect(run('ab')).toEqual(run('ba'));
      expect(run('ab')).toEqual([{ id: 'A', parent_task_id: 'B' }, { id: 'B', parent_task_id: null }]);
    });

    it('refuses a task that is its own parent', () => {
      apply(upsert('tasks', 'A', { title: ['A', H(1)], parent_task_id: ['A', H(2)] }));
      expect(task('A')?.parent_task_id).toBeNull();
    });

    it('removes the link that was added last when two "waits for" links make a cycle', () => {
      apply(upsert('tasks', 'A', { title: ['A', H(1)] }), upsert('tasks', 'B', { title: ['B', H(1)] }));
      apply(upsert('task_dependencies', 'A|B', { present: [true, H(10)] }));
      apply(upsert('task_dependencies', 'B|A', { present: [true, H(20)] }));
      expect(d.raw.prepare('SELECT task_id, depends_on_id FROM task_dependencies').all()).toEqual([{ task_id: 'A', depends_on_id: 'B' }]);
      expect(tombstone('task_dependencies', 'B|A')?.hlc).toBe(H(20));
      expect(conflicts().some((c) => c.entity === 'task_dependencies')).toBe(true);
    });

    it('removes the existing link when it is the newer one of the two', () => {
      apply(upsert('tasks', 'A', { title: ['A', H(1)] }), upsert('tasks', 'B', { title: ['B', H(1)] }));
      apply(upsert('task_dependencies', 'A|B', { present: [true, H(30)] }));
      apply(upsert('task_dependencies', 'B|A', { present: [true, H(20)] }));
      expect(d.raw.prepare('SELECT task_id, depends_on_id FROM task_dependencies').all()).toEqual([{ task_id: 'B', depends_on_id: 'A' }]);
    });
  });

  describe('what was changed on both sides (SYNC.md section 6, "conflict log")', () => {
    const since = Date.parse('2026-11-01T00:00:00Z');
    const hours = (n: number, device = 'aaaa0001') => formatHlc(since + n * 3600_000, 0, device);
    const concurrent: ApplyContext = { peerId: PHONE, lastSyncedMs: since };
    const applyConcurrent = (c: Change) => d.raw.transaction(() => d.writer.applyChange(c, concurrent))();

    function seed() {
      applyConcurrent(upsert('tasks', 't1', { title: ['original', hours(-5)], notes: ['n', hours(-5)] }));
    }
    /** A local edit made at hour `n`, with its clock, exactly as the tracker would have written it. */
    function localEdit(column: string, value: string, group: string, n: number) {
      d.raw.prepare(`UPDATE tasks SET ${column} = ? WHERE id = 't1'`).run(value);
      d.raw.prepare('DELETE FROM sync_dirty').run();
      d.raw.prepare('UPDATE sync_field_clock SET hlc = ? WHERE entity = ? AND entity_id = ? AND field = ?').run(hours(n, 'bbbb0002'), 'tasks', 't1', group);
    }

    it("logs the value that lost when the phone's newer value wins over an edit made here since the last sync", () => {
      seed();
      localEdit('title', 'typed here', 'title', 2);
      applyConcurrent(upsert('tasks', 't1', { title: ['typed on the phone', hours(3)] }));
      expect(task('t1')?.title).toBe('typed on the phone');
      expect(conflicts()).toEqual([expect.objectContaining({ entity: 'tasks', field: 'title', losing_value: '"typed here"', winning_value: '"typed on the phone"' })]);
    });

    it("logs the phone's value when the local edit is newer and wins", () => {
      seed();
      localEdit('title', 'typed here', 'title', 5);
      applyConcurrent(upsert('tasks', 't1', { title: ['phone, earlier', hours(3)] }));
      expect(task('t1')?.title).toBe('typed here');
      expect(conflicts()).toEqual([expect.objectContaining({ field: 'title', losing_value: '"phone, earlier"', winning_value: '"typed here"', losing_device_id: PHONE })]);
    });

    it('logs nothing when the values are the same, or when the older side was changed before the last sync', () => {
      seed();
      applyConcurrent(upsert('tasks', 't1', { title: ['original', hours(3)] })); // same value
      applyConcurrent(upsert('tasks', 't1', { notes: ['other', hours(-2)] })); // made before the last sync
      expect(conflicts()).toEqual([]);
    });
  });

  describe('a change the desktop cannot take', () => {
    it('is set aside in the log and the changes after it still arrive', () => {
      const results = apply(
        upsert('tasks', 't1', { title: ['good before', H(10)] }),
        upsert('tasks', 't2', { title: ['bad', H(10)], bucket: ['not-a-bucket', H(10)] }),
        upsert('tasks', 't3', { title: ['good after', H(10)] })
      );
      expect(results).toEqual(['applied', 'rejected', 'applied']);
      expect(task('t2')).toBeUndefined();
      expect(clocks('tasks', 't2')).toEqual({});
      expect(task('t3')?.title).toBe('good after');
      const rejected = conflicts().find((c) => c.field === '__rejected__')!;
      expect(rejected).toMatchObject({ entity: 'tasks', entity_id: 't2', losing_device_id: PHONE });
      expect(JSON.parse(rejected.losing_value).fields.bucket.value).toBe('not-a-bucket');
    });

    it('refuses a date column that holds something other than a real day (a phone once sent "someday" as the due date)', () => {
      const bad: Array<[string, unknown]> = [
        ['word', 'someday'],
        ['compact', '20261117'],
        ['impossible day', '2026-02-30'],
        ['empty text', ''],
        ['number', 20261117],
        ['flag', true],
      ];
      bad.forEach(([why, value], i) => {
        const id = `t-bad-${i}`;
        expect(apply(upsert('tasks', id, { title: [`bad ${why}`, H(10)], due_date: [value, H(10)] })), why).toEqual(['rejected']);
        expect(task(id), why).toBeUndefined();
        expect(clocks('tasks', id), why).toEqual({});
      });
      const rejected = conflicts().filter((c) => c.field === '__rejected__');
      expect(rejected).toHaveLength(bad.length);
      expect(JSON.parse(rejected[0].winning_value).note).toContain('tasks.due_date is not a calendar day');
      expect(JSON.parse(rejected[0].losing_value).fields.due_date.value).toBe('someday'); // the phone's change is kept in the log, whole
    });

    it('also guards the day of a project or milestone and the "My Day" day, and keeps an existing date when an update is refused', () => {
      apply(upsert('projects', 'p1', { name: ['P', H(1)] }));
      expect(apply(upsert('projects', 'p1', { due_date: ['someday', H(5)] }))).toEqual(['rejected']);
      expect(apply(upsert('milestones', 'm1', { project_id: ['p1', H(5)], title: ['M', H(5)], due_date: ['soon', H(5)] }))).toEqual(['rejected']);

      apply(upsert('tasks', 't1', { title: ['T', H(10)], due_date: ['2026-12-01', H(10)] }));
      expect(apply(upsert('tasks', 't1', { due_date: ['someday', H(20)] }))).toEqual(['rejected']);
      expect(apply(upsert('tasks', 't1', { my_day_date: ['today', H(20)] }))).toEqual(['rejected']);
      expect(task('t1')).toMatchObject({ due_date: '2026-12-01', my_day_date: null });
      expect(clocks('tasks', 't1').when).toBe(H(10)); // the refused change did not move the date's clock either
    });

    it('still takes real days (plain, or an ISO date-time) and no date at all', () => {
      expect(apply(upsert('tasks', 't1', { title: ['T', H(10)], due_date: ['2026-12-01', H(10)], my_day_date: ['2026-11-30', H(10)] }))).toEqual(['applied']);
      expect(apply(upsert('tasks', 't2', { title: ['T2', H(10)], due_date: ['2026-12-01T09:30:00.000Z', H(10)] }))).toEqual(['applied']);
      expect(apply(upsert('tasks', 't3', { title: ['T3', H(10)], due_date: [null, H(10)] }))).toEqual(['applied']);
      expect(apply(upsert('tasks', 't1', { due_date: [null, H(20)] }))).toEqual(['applied']); // clearing a date is not a bad date
      expect(task('t1')?.due_date).toBeNull();
      expect(conflicts().filter((c) => c.field === '__rejected__')).toEqual([]);
    });

    it('leaves nothing half-written when it fails in the middle', () => {
      apply(upsert('projects', 'p1', { name: ['P', H(1)] }));
      apply(upsert('tasks', 't1', { title: ['T', H(10)], project_id: ['p1', H(10)], bucket: ['nope', H(10)] }));
      expect(task('t1')).toBeUndefined();
      expect(clocks('tasks', 't1')).toEqual({});
      expect((d.raw.prepare("SELECT COUNT(*) AS n FROM sync_shadow WHERE entity = 'tasks'").get() as { n: number }).n).toBe(0);
      expect(d.dirty()).toBe(0);
    });
  });

  describe('the clock', () => {
    it("moves this desktop's clock past a value it received, so the next local edit is newer", () => {
      const remote = formatHlc(Date.now() + 3600_000, 5, 'aaaa0001'); // an hour ahead: allowed
      apply(upsert('tasks', 't1', { title: ['x', remote] }));
      d.db.prepare("UPDATE tasks SET title = 'local' WHERE id = 't1'").run();
      const hlc = (Object.values(d.outbox().at(-1)!.payload)[0] as { hlc: string }).hlc;
      expect(hlc > remote).toBe(true);
    });

    it('refuses a batch from a clock more than a day ahead, and applies none of it', () => {
      const wild = formatHlc(Date.now() + 25 * 3600_000, 0, 'aaaa0001');
      expect(() => apply(upsert('tasks', 'ok', { title: ['fine', H(10)] }), upsert('tasks', 'wild', { title: ['future', wild] }))).toThrow(ClockSkewError);
      expect(task('ok')).toBeUndefined(); // the whole batch rolled back
      expect(task('wild')).toBeUndefined();
    });

    it('applies it anyway when told to ("Apply anyway"), without dragging the local clock into the future', () => {
      const wild = formatHlc(Date.now() + 25 * 3600_000, 0, 'aaaa0001');
      d.raw.transaction(() => d.writer.applyChange(upsert('tasks', 'wild', { title: ['future', wild] }), { peerId: PHONE, allowSkew: true }))();
      expect(task('wild')?.title).toBe('future');
      const stored = (d.raw.prepare('SELECT last_hlc FROM sync_local_state').get() as { last_hlc: string }).last_hlc;
      expect(Number(stored.slice(0, 13))).toBeLessThan(Date.now() + 3600_000);
    });
  });

  describe('attachments', () => {
    it("keeps a link's address, and gives a file from the phone an empty path (the file itself comes later)", () => {
      apply(upsert('tasks', 't1', { title: ['T', H(1)] }));
      apply(upsert('attachments', 'link1', { task_id: ['t1', H(10)], filename: ['site', H(10)], original_name: ['site', H(10)], mime_type: ['text/uri-list', H(10)], size_bytes: [0, H(10)], is_link: [true, H(10)], link_url: ['https://example.com/x', H(10)] }));
      apply(upsert('attachments', 'file1', { task_id: ['t1', H(10)], filename: ['f.pdf', H(10)], original_name: ['f.pdf', H(10)], mime_type: ['application/pdf', H(10)], size_bytes: [99, H(10)], is_link: [false, H(10)], link_url: [null, H(10)] }));
      expect(d.raw.prepare('SELECT id, is_link, local_path FROM attachments ORDER BY id').all()).toEqual([
        { id: 'file1', is_link: 0, local_path: '' },
        { id: 'link1', is_link: 1, local_path: 'https://example.com/x' },
      ]);
      expect(d.outbox()).toEqual([]);
    });

    it('never overwrites the path of a file stored on this computer', () => {
      apply(upsert('tasks', 't1', { title: ['T', H(1)] }));
      d.raw.prepare("INSERT INTO attachments (id, task_id, filename, original_name, mime_type, size_bytes, local_path, is_link, created_at) VALUES ('f1', 't1', 'f', 'f', 'x/y', 3, 'C:\\files\\f', 0, 'x')").run();
      d.flush();
      apply(upsert('attachments', 'f1', { original_name: ['renamed on the phone', formatHlc(Date.now() + 1000, 0, 'aaaa0001')] }));
      expect(d.raw.prepare('SELECT original_name, local_path FROM attachments').get()).toEqual({ original_name: 'renamed on the phone', local_path: 'C:\\files\\f' });
    });
  });

  describe('areas', () => {
    it("keeps the phone's default area as the same row, and waits for an unknown workspace", () => {
      apply(upsert('areas', 'area_default', { name: ['Home', H(10)], is_default: [true, H(10)], workspace_id: ['ws_default', H(10)], sort_order: [0, H(10)] }));
      expect(d.raw.prepare("SELECT id, name, is_default FROM areas WHERE id = 'area_default'").get()).toEqual({ id: 'area_default', name: 'Home', is_default: 1 });
      expect(apply(upsert('areas', 'a2', { name: ['X', H(10)], workspace_id: ['ws_elsewhere', H(10)] }))).toEqual(['parked']);
    });
  });
});
