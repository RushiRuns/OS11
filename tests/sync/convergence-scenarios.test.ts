import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { TestDevice, syncUntilQuiet } from './helpers/devices.js';
import { TaskService } from '../../src/main/services/task/TaskService.js';
import { IdentityRepository } from '../../src/main/repositories/IdentityRepository.js';
import { ReminderRepository } from '../../src/main/repositories/ReminderRepository.js';
import { recurringOccurrenceId } from '../../src/main/sync/ids.js';

/**
 * Two desktops, each with its own database, edit while apart and then sync (SYNC.md sections 1, 5 to 7). Time is
 * controlled, so "later" is exact. Each scenario ends with the two holding identical data.
 */
const T0 = Date.parse('2026-11-17T10:00:00.000Z');
const minute = (n: number) => T0 + n * 60_000;

describe('Two devices converge', () => {
  let a: TestDevice;
  let b: TestDevice;

  const at = (ms: number) => vi.setSystemTime(ms);
  const sync = () => syncUntilQuiet(a, b);
  const same = () => {
    expect(b.state()).toEqual(a.state());
    expect(a.dirty() + b.dirty()).toBe(0);
    expect(a.raw.pragma('foreign_key_check')).toEqual([]);
    expect(b.raw.pragma('foreign_key_check')).toEqual([]);
  };
  const row = (d: TestDevice, id: string) => d.raw.prepare('SELECT * FROM tasks WHERE id = ?').get(id) as Record<string, unknown> | undefined;
  const conflicts = (d: TestDevice) => d.raw.prepare("SELECT entity_id, field, losing_value FROM sync_conflict_log WHERE field <> '__rejected__'").all() as Array<{ entity_id: string; field: string; losing_value: string }>;

  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['Date'] });
    at(T0);
    a = new TestDevice('A');
    b = new TestDevice('B');
  });
  afterEach(() => {
    a.close();
    b.close();
    vi.useRealTimers();
  });

  /** One task on A that both devices know, synced at T0. */
  function sharedTask(extra: Record<string, unknown> = {}) {
    const t = a.tasks.create({ title: 'Original', notes: '<p>notes</p>', priority: 1, ...extra });
    at(minute(1));
    sync();
    return t.id;
  }

  describe('edits made while apart', () => {
    it('keeps both edits when they are to different fields', () => {
      const id = sharedTask();
      at(minute(10));
      a.tasks.update(id, { title: 'Title from A' });
      at(minute(11));
      b.tasks.update(id, { priority: 4 });
      at(minute(20));
      sync();
      expect(row(a, id)).toMatchObject({ title: 'Title from A', priority: 4 });
      same();
    });

    it('lets the later edit win when both change the same field, and keeps the loser in the log on both sides', () => {
      const id = sharedTask();
      at(minute(10));
      a.tasks.update(id, { title: 'A was first' });
      at(minute(12));
      b.tasks.update(id, { title: 'B came later' });
      at(minute(20));
      sync();
      expect(row(a, id)?.title).toBe('B came later');
      expect(row(b, id)?.title).toBe('B came later');
      expect(conflicts(a)).toEqual([expect.objectContaining({ entity_id: id, field: 'title', losing_value: '"A was first"' })]);
      expect(conflicts(b)).toEqual([expect.objectContaining({ entity_id: id, field: 'title', losing_value: '"A was first"' })]);
      same();
    });

    it('takes a whole merge group from one side: a date on one device and "someday" on the other do not mix', () => {
      const id = sharedTask();
      at(minute(10));
      a.tasks.update(id, { due_date: '2026-12-24' });
      at(minute(12));
      b.raw.prepare("UPDATE tasks SET bucket = 'someday', due_date = NULL WHERE id = ?").run(id);
      at(minute(20));
      sync();
      expect(row(a, id)).toMatchObject({ bucket: 'someday', due_date: null });
      same();
    });

    it('moves a task and edits its title independently', () => {
      const id = sharedTask();
      const project = a.projects.create({ name: 'Launch' });
      at(minute(5));
      sync();
      at(minute(10));
      a.tasks.update(id, { project_id: project.id });
      at(minute(11));
      b.tasks.update(id, { title: 'Renamed on B' });
      at(minute(20));
      sync();
      expect(row(a, id)).toMatchObject({ project_id: project.id, title: 'Renamed on B' });
      same();
    });
  });

  describe('deleting while the other side edits (Android ADR-A18)', () => {
    it('brings the task back with all its data when it was edited after the delete', () => {
      const id = sharedTask();
      at(minute(10));
      a.tasks.permanentDelete(id);
      at(minute(12));
      b.tasks.update(id, { title: 'Edited after A deleted it' });
      at(minute(20));
      sync();
      expect(row(a, id)).toMatchObject({ title: 'Edited after A deleted it', notes: '<p>notes</p>', priority: 1 });
      expect(row(b, id)).toMatchObject({ title: 'Edited after A deleted it', notes: '<p>notes</p>', priority: 1 });
      same();
    });

    it('stays deleted when the edit was made before the delete', () => {
      const id = sharedTask();
      at(minute(10));
      b.tasks.update(id, { title: 'Edited before' });
      at(minute(12));
      a.tasks.permanentDelete(id);
      at(minute(20));
      sync();
      expect(row(a, id)).toBeUndefined();
      expect(row(b, id)).toBeUndefined();
      same();
    });

    it('deletes on both sides at once without trouble', () => {
      const id = sharedTask();
      at(minute(10));
      a.tasks.permanentDelete(id);
      at(minute(11));
      b.tasks.permanentDelete(id);
      at(minute(20));
      sync();
      expect(row(a, id)).toBeUndefined();
      same();
    });

    it('treats moving to the trash and back as ordinary edits that merge with other edits', () => {
      const id = sharedTask();
      at(minute(10));
      a.tasks.trash(id);
      at(minute(12));
      b.tasks.update(id, { title: 'Edited while trashed on A' });
      at(minute(20));
      sync();
      expect(row(a, id)).toMatchObject({ is_trashed: 1, title: 'Edited while trashed on A' });
      same();
      at(minute(30));
      b.tasks.restore(id);
      at(minute(40));
      sync();
      expect(row(a, id)?.is_trashed).toBe(0);
      same();
    });

    it('a subtask follows its parent when the parent is deleted on the other side', () => {
      const parent = sharedTask();
      const child = a.tasks.create({ title: 'Child', parent_task_id: parent });
      at(minute(5));
      sync();
      at(minute(10));
      b.tasks.permanentDelete(parent);
      at(minute(20));
      sync();
      expect(row(a, parent)).toBeUndefined();
      expect(row(a, child.id)).toBeUndefined();
      same();
    });
  });

  describe('structure changed while apart', () => {
    it('lets a task be added to a project that the other side deleted: it just has no project', () => {
      const project = a.projects.create({ name: 'Doomed' });
      at(minute(1));
      sync();
      at(minute(10));
      a.projects.delete(project.id);
      at(minute(11));
      const t = b.tasks.create({ title: 'Added to the doomed project', project_id: project.id });
      at(minute(20));
      sync();
      expect(row(a, t.id)).toMatchObject({ title: 'Added to the doomed project', project_id: null });
      expect(row(b, t.id)?.project_id).toBeNull();
      expect(a.writer.pendingCount() + b.writer.pendingCount()).toBe(0);
      same();
    });

    it('moves the tasks out of a project that is deleted on the other side', () => {
      const project = a.projects.create({ name: 'Going' });
      const t = a.tasks.create({ title: 'In it', project_id: project.id });
      at(minute(1));
      sync();
      at(minute(10));
      b.projects.delete(project.id);
      at(minute(20));
      sync();
      expect(row(a, t.id)?.project_id).toBeNull();
      expect(a.state().projects[project.id]).toBeUndefined();
      same();
    });

    it('turns a task into a subtask on one side and edits it on the other', () => {
      const parent = sharedTask();
      const other = a.tasks.create({ title: 'Other' });
      at(minute(5));
      sync();
      at(minute(10));
      a.tasks.update(other.id, { parent_task_id: parent });
      at(minute(11));
      b.tasks.update(other.id, { notes: '<p>edited</p>' });
      at(minute(20));
      sync();
      expect(row(b, other.id)).toMatchObject({ parent_task_id: parent, notes: '<p>edited</p>' });
      same();
    });

    it('never ends with two tasks nested in each other: the later nesting is undone on both', () => {
      const x = sharedTask();
      const y = a.tasks.create({ title: 'Y' });
      at(minute(5));
      sync();
      at(minute(10));
      a.tasks.update(x, { parent_task_id: y.id });
      at(minute(12));
      b.tasks.update(y.id, { parent_task_id: x });
      at(minute(20));
      sync();
      const px = row(a, x)?.parent_task_id;
      const py = row(a, y.id)?.parent_task_id;
      expect([px, py].filter((p) => p !== null)).toHaveLength(1); // exactly one nesting is left
      same();
    });

    it('never ends with two "waits for" links that wait for each other', () => {
      const x = sharedTask();
      const y = a.tasks.create({ title: 'Y' });
      at(minute(5));
      sync();
      at(minute(10));
      a.dependencies.add(x, y.id);
      at(minute(12));
      b.dependencies.add(y.id, x);
      at(minute(20));
      sync();
      expect(a.raw.prepare('SELECT COUNT(*) AS n FROM task_dependencies').get()).toEqual({ n: 1 });
      same();
    });

    it('keeps one tag when both devices made a tag with the same name, with every task still tagged', () => {
      const t1 = a.tasks.create({ title: 'On A' });
      const t2 = a.tasks.create({ title: 'On B too' });
      at(minute(1));
      sync();
      at(minute(10));
      const tagA = a.tags.create({ name: 'work' });
      a.tags.addTagToTask(t1.id, tagA.id);
      at(minute(11));
      const tagB = b.tags.create({ name: 'work' });
      b.tags.addTagToTask(t2.id, tagB.id);
      at(minute(20));
      sync();
      const tags = a.raw.prepare('SELECT id, name FROM tags').all() as Array<{ id: string; name: string }>;
      expect(tags).toHaveLength(1);
      expect(tags[0].name).toBe('work');
      expect(tags[0].id).toBe(tagA.id < tagB.id ? tagA.id : tagB.id);
      expect(a.raw.prepare('SELECT task_id FROM task_tags ORDER BY task_id').all()).toEqual(
        [t1.id, t2.id].sort().map((task_id) => ({ task_id }))
      );
      same();
    });

    it('both complete the same repeating task: there is one next occurrence, not two', () => {
      const identity = (d: TestDevice) => new IdentityRepository(d.db);
      const serviceOf = (d: TestDevice) => new TaskService(d.tasks, identity(d), new ReminderRepository(d.db));
      const source = a.tasks.create({ title: 'Weekly', due_date: '2026-11-20', recurrence_rule: 'RRULE:FREQ=WEEKLY', recurrence_basis: 'fixed' });
      at(minute(1));
      sync();
      at(minute(10));
      serviceOf(a).complete(source.id);
      at(minute(12));
      serviceOf(b).complete(source.id);
      at(minute(20));
      sync();
      const next = recurringOccurrenceId(source.id, '2026-11-27');
      const copies = Object.values(a.state().tasks).filter((t) => t.title === 'Weekly' && t.is_completed === false);
      expect(copies).toHaveLength(1);
      expect(row(a, next)?.due_date).toBe('2026-11-27');
      same();
    });

    it('keeps a reminder added on one side and removed on the other, by the later of the two', () => {
      const id = sharedTask();
      const reminder = a.reminders.create({ task_id: id, remind_at: '2026-12-01T09:00:00.000Z' });
      at(minute(5));
      sync();
      at(minute(10));
      b.reminders.delete(reminder.id);
      at(minute(20));
      sync();
      expect(a.raw.prepare('SELECT COUNT(*) AS n FROM reminders').get()).toEqual({ n: 0 });
      same();
    });
  });

  describe('the first sync of two devices that both have data', () => {
    it('combines them, and the fixed default area and workspace are the same rows on both', () => {
      a.tasks.create({ title: 'Only on A' });
      b.tasks.create({ title: 'Only on B' });
      a.areas.update('area_default', { name: 'Home' });
      at(minute(10));
      sync();
      expect(Object.values(a.state().tasks).map((t) => t.title).sort()).toEqual(['Only on A', 'Only on B']);
      expect(a.state().areas.area_default).toBeDefined();
      expect(a.state().areas.area_default.name).toBe('Home');
      same();
    });
  });

  describe('quiet afterwards', () => {
    it('another session with nothing new moves nothing, and the devices stay equal', () => {
      sharedTask();
      at(minute(30));
      const before = [a.outbox().length, b.outbox().length];
      sync();
      sync();
      expect([a.outbox().length, b.outbox().length]).toEqual(before);
      same();
    });
  });
});
