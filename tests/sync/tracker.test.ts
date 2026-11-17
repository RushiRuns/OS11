import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import Database from 'better-sqlite3';
import path from 'path';
import { runMigrations } from '../../src/main/migrations/runner.js';
import { trackDatabase } from '../../src/main/sync/tracked-db.js';
import { flushDirty, getDeviceId, hasTracking } from '../../src/main/sync/tracker.js';
import { compareHlc, deviceSuffix } from '../../src/main/sync/hlc.js';
import { SYNCED_ENTITIES } from '../../src/main/sync/synced-fields.js';
import { TaskRepository } from '../../src/main/repositories/TaskRepository.js';
import { ProjectRepository } from '../../src/main/repositories/ProjectRepository.js';
import { AreaRepository } from '../../src/main/repositories/AreaRepository.js';
import { SectionRepository } from '../../src/main/repositories/SectionRepository.js';
import { ReminderRepository } from '../../src/main/repositories/ReminderRepository.js';
import { AttachmentRepository } from '../../src/main/repositories/AttachmentRepository.js';
import { TagRepository } from '../../src/main/repositories/TagRepository.js';
import { DependencyRepository } from '../../src/main/repositories/DependencyRepository.js';
import { MilestoneRepository } from '../../src/main/repositories/MilestoneRepository.js';

const migrationsDir = path.resolve(__dirname, '../../src/main/migrations');

interface QueueRow {
  seq: number;
  id: string;
  operation: 'upsert' | 'delete';
  entity: string;
  entity_id: string;
  payload: Record<string, { value: unknown; hlc: string }> & { delete_hlc?: string };
  created_at: string;
}

describe('Tracked writes: every local write reaches the outbox (SYNC.md section 5)', () => {
  let raw: Database.Database;
  let db: Database.Database;
  let tasks: TaskRepository;
  let projects: ProjectRepository;
  let areas: AreaRepository;
  let sections: SectionRepository;
  let reminders: ReminderRepository;
  let attachments: AttachmentRepository;
  let tags: TagRepository;
  let dependencies: DependencyRepository;
  let milestones: MilestoneRepository;

  const queue = (): QueueRow[] =>
    (raw.prepare('SELECT * FROM sync_queue ORDER BY seq').all() as Array<Record<string, unknown>>).map((r) => ({
      ...(r as unknown as QueueRow),
      payload: JSON.parse(r.payload as string),
    }));
  const queueOf = (entity: string, id?: string) => queue().filter((q) => q.entity === entity && (id === undefined || q.entity_id === id));
  const clockOf = (entity: string, id: string) =>
    Object.fromEntries((raw.prepare('SELECT field, hlc FROM sync_field_clock WHERE entity = ? AND entity_id = ?').all(entity, id) as Array<{ field: string; hlc: string }>).map((r) => [r.field, r.hlc]));
  const tombstoneOf = (entity: string, id: string) =>
    raw.prepare('SELECT hlc, snapshot FROM sync_tombstone WHERE entity = ? AND entity_id = ?').get(entity, id) as { hlc: string; snapshot: string | null } | undefined;
  const dirtyCount = () => (raw.prepare('SELECT COUNT(*) AS n FROM sync_dirty').get() as { n: number }).n;

  beforeEach(() => {
    raw = new Database(':memory:');
    raw.pragma('foreign_keys = ON');
    runMigrations(raw, migrationsDir);
    // The baseline of an empty database: nothing in the outbox to start with.
    raw.prepare('DELETE FROM sync_queue').run();
    db = trackDatabase(raw);
    tasks = new TaskRepository(db);
    projects = new ProjectRepository(db);
    areas = new AreaRepository(db);
    sections = new SectionRepository(db);
    reminders = new ReminderRepository(db);
    attachments = new AttachmentRepository(db);
    tags = new TagRepository(db);
    dependencies = new DependencyRepository(db);
    milestones = new MilestoneRepository(db);
  });

  afterEach(() => {
    vi.restoreAllMocks();
    raw.close();
  });

  describe('a new row', () => {
    it('is queued once with every synced field, all under one clock, and nothing is left marked', () => {
      const task = tasks.create({ title: 'Write the plan', notes: '<p>n</p>', is_starred: true, priority: 3, due_date: '2026-11-20', all_day: true });

      const entries = queueOf('tasks', task.id);
      expect(entries).toHaveLength(1);
      expect(entries[0].operation).toBe('upsert');
      const names = SYNCED_ENTITIES.find((e) => e.entity === 'tasks')!.fields.map((f) => f.name);
      expect(Object.keys(entries[0].payload)).toEqual(names);

      const hlcs = new Set(Object.values(entries[0].payload as Record<string, { hlc: string }>).map((f) => f.hlc));
      expect(hlcs.size).toBe(1);
      expect([...hlcs][0]).toMatch(/^\d{13}-[0-9a-f]{4}-[0-9a-f]{8}$/);
      expect([...hlcs][0].endsWith(`-${deviceSuffix(getDeviceId(raw))}`)).toBe(true);

      const p = entries[0].payload;
      expect(p.title.value).toBe('Write the plan');
      expect(p.workspace_id.value).toBe('ws_default');
      expect(p.is_starred.value).toBe(true); // flags travel as true/false, never 1/0
      expect(p.is_completed.value).toBe(false);
      expect(p.all_day.value).toBe(true);
      expect(p.priority.value).toBe(3);
      expect(p.due_date.value).toBe('2026-11-20');
      expect(p.notes.value).toBe('<p>n</p>');
      expect(p.parent_task_id.value).toBeNull();

      expect(dirtyCount()).toBe(0);
      expect(raw.prepare("SELECT COUNT(*) AS n FROM sync_shadow WHERE entity = 'tasks'").get()).toEqual({ n: 1 });
    });

    it('gets a clock for every merge group and for every one-field group', () => {
      const task = tasks.create({ title: 'Clocks' });
      expect(Object.keys(clockOf('tasks', task.id)).sort()).toEqual(
        ['title', 'notes', 'workspace_id', 'placement', 'when', 'priority', 'is_starred', 'completion', 'estimated_minutes', 'sort_order', 'myday', 'waiting', 'reviewed_at', 'trash'].sort()
      );
    });

    it('numbers outbox entries in order, with unique ids and ISO times', () => {
      tasks.create({ title: 'one' });
      tasks.create({ title: 'two' });
      const rows = queue();
      expect(rows.map((r) => r.seq)).toEqual([...rows.map((r) => r.seq)].sort((a, b) => a - b));
      expect(new Set(rows.map((r) => r.id)).size).toBe(rows.length);
      for (const r of rows) expect(new Date(r.created_at).toISOString()).toBe(r.created_at);
    });

    it('is not queued at all when it is created and removed inside one transaction', () => {
      db.transaction(() => {
        const t = tasks.create({ title: 'gone before anyone knew' });
        tasks.permanentDelete(t.id);
      })();
      expect(queue()).toHaveLength(0);
      expect(raw.prepare('SELECT COUNT(*) AS n FROM sync_tombstone').get()).toEqual({ n: 0 });
    });
  });

  describe('a change', () => {
    it('sends only the changed field, with a newer clock, and leaves the other clocks alone', () => {
      const task = tasks.create({ title: 'Before', notes: 'keep' });
      const before = clockOf('tasks', task.id);

      tasks.update(task.id, { title: 'After' });

      const entries = queueOf('tasks', task.id);
      expect(entries).toHaveLength(2);
      expect(Object.keys(entries[1].payload)).toEqual(['title']);
      expect(entries[1].payload.title.value).toBe('After');
      const after = clockOf('tasks', task.id);
      expect(compareHlc(after.title, before.title)).toBeGreaterThan(0);
      expect(after.notes).toBe(before.notes);
      expect(after.when).toBe(before.when);
    });

    it('sends the whole merge group when one field of it changes', () => {
      const task = tasks.create({ title: 'Group' });
      tasks.update(task.id, { due_date: '2026-12-01' });

      const entry = queueOf('tasks', task.id)[1];
      expect(Object.keys(entry.payload).sort()).toEqual(['all_day', 'bucket', 'due_date', 'due_time', 'recurrence_basis', 'recurrence_rule']);
      expect(new Set(Object.values(entry.payload as Record<string, { hlc: string }>).map((f) => f.hlc)).size).toBe(1);
      expect(entry.payload.due_date.value).toBe('2026-12-01');
      expect(entry.payload.bucket.value).toBeNull();
    });

    it('sends completion as one group: is_completed and completed_at together', () => {
      const task = tasks.create({ title: 'Done soon' });
      tasks.update(task.id, { is_completed: 1, completed_at: '2026-11-17T10:00:00.000Z' });
      const entry = queueOf('tasks', task.id)[1];
      expect(Object.keys(entry.payload).sort()).toEqual(['completed_at', 'is_completed']);
      expect(entry.payload.is_completed.value).toBe(true);
      expect(typeof entry.payload.completed_at.value).toBe('string');
      expect(entry.payload.completed_at.hlc).toBe(entry.payload.is_completed.hlc);
    });

    it('sends moving to the trash and restoring as ordinary changes of the trash group, not as deletes', () => {
      const task = tasks.create({ title: 'Bin me' });
      tasks.trash(task.id);
      const trashed = queueOf('tasks', task.id).at(-1)!;
      expect(trashed.operation).toBe('upsert');
      expect(Object.keys(trashed.payload).sort()).toEqual(['is_trashed', 'trashed_at']);
      expect(trashed.payload.is_trashed.value).toBe(true);

      tasks.restore(task.id);
      const restored = queueOf('tasks', task.id).at(-1)!;
      expect(restored.payload.is_trashed.value).toBe(false);
      expect(restored.payload.trashed_at.value).toBeNull();
      expect(compareHlc(restored.payload.is_trashed.hlc, trashed.payload.is_trashed.hlc)).toBeGreaterThan(0);
      expect(raw.prepare('SELECT COUNT(*) AS n FROM sync_tombstone').get()).toEqual({ n: 0 });
    });

    it('queues nothing when the value does not change, and nothing for a per-device column', () => {
      const task = tasks.create({ title: 'Quiet' });
      const queued = queue().length;

      raw.prepare('UPDATE tasks SET title = ? WHERE id = ?').run('Quiet', task.id); // same value
      db.prepare('UPDATE tasks SET pomodoro_count = 5, follow_up_notified_on = ?, is_habit = 1 WHERE id = ?').run('2026-11-17', task.id);

      expect(queue()).toHaveLength(queued);
      expect(dirtyCount()).toBe(0); // the triggers do not even mark a per-device column
    });

    it('turns two edits of one field in one transaction into one entry', () => {
      const task = tasks.create({ title: 'v1' });
      const queued = queue().length;
      db.transaction(() => {
        tasks.update(task.id, { title: 'v2' });
        tasks.update(task.id, { title: 'v3' });
      })();
      const added = queue().slice(queued);
      expect(added).toHaveLength(1);
      expect(added[0].payload.title.value).toBe('v3');
    });

    it('keeps the clock increasing across writes and stores the latest one', () => {
      const a = tasks.create({ title: 'a' });
      tasks.update(a.id, { title: 'b' });
      tasks.update(a.id, { title: 'c' });
      const hlcs = queueOf('tasks', a.id).map((q) => Object.values(q.payload as Record<string, { hlc: string }>)[0].hlc);
      expect([...hlcs].sort(compareHlc)).toEqual(hlcs);
      expect(new Set(hlcs).size).toBe(hlcs.length);
      expect(raw.prepare('SELECT last_hlc FROM sync_local_state').get()).toEqual({ last_hlc: hlcs[hlcs.length - 1] });
    });
  });

  describe('every entity that syncs', () => {
    it('tracks areas, projects, sections, milestones, tags, reminders, attachments and both kinds of link', () => {
      const area = areas.create({ name: 'Work', icon: 'W' });
      const project = projects.create({ name: 'Launch', area_id: area.id });
      const section = sections.create({ project_id: project.id, name: 'Now' });
      const milestone = milestones.create({ project_id: project.id, title: 'Beta', due_date: '2026-12-01' });
      const t1 = tasks.create({ title: 't1', project_id: project.id, section_id: section.id });
      const t2 = tasks.create({ title: 't2' });
      const tag = tags.create({ name: 'work' });
      tags.addTagToTask(t1.id, tag.id);
      dependencies.add(t1.id, t2.id);
      const reminder = reminders.create({ task_id: t1.id, remind_at: '2026-11-20T09:00:00.000Z' });
      const file = attachments.create({ task_id: t1.id, filename: 'a.pdf', original_name: 'a.pdf', mime_type: 'application/pdf', size_bytes: 10, local_path: 'C:\\Users\\me\\files\\a.pdf', is_link: 0 });

      const seen = new Set(queue().map((q) => q.entity));
      for (const e of ['areas', 'projects', 'sections', 'milestones', 'tasks', 'tags', 'task_tags', 'task_dependencies', 'reminders', 'attachments']) {
        expect(seen.has(e), e).toBe(true);
      }
      expect(queueOf('areas', area.id)[0].payload.name.value).toBe('Work');
      expect(queueOf('areas', area.id)[0].payload.workspace_id.value).toBe('ws_default');
      expect(queueOf('projects', project.id)[0].payload.area_id.value).toBe(area.id);
      expect(queueOf('projects', project.id)[0].payload.workspace_id.value).toBe('ws_default');
      expect(queueOf('sections', section.id)[0].payload.project_id.value).toBe(project.id);
      expect(queueOf('milestones', milestone.id)[0].payload.is_completed.value).toBe(false);
      expect(queueOf('task_tags', `${t1.id}|${tag.id}`)[0].payload).toEqual({ present: { value: true, hlc: expect.any(String) } });
      expect(queueOf('task_dependencies', `${t1.id}|${t2.id}`)).toHaveLength(1);
      expect(queueOf('reminders', reminder.id)[0].payload.remind_at.value).toBe('2026-11-20T09:00:00.000Z');
      expect(queueOf('attachments', file.id)[0].payload.is_link.value).toBe(false);
    });

    it('never sends a per-device column, and never a path on this computer', () => {
      const t = tasks.create({ title: 'Devices' });
      reminders.create({ task_id: t.id, remind_at: '2026-11-20T09:00:00.000Z' });
      attachments.create({ task_id: t.id, filename: 'secret.pdf', original_name: 'secret.pdf', mime_type: 'application/pdf', size_bytes: 1, local_path: 'C:\\Users\\Someone\\Documents\\secret.pdf', thumbnail_path: 'C:\\Users\\Someone\\thumb.png' });
      const project = projects.create({ name: 'P' });
      sections.create({ project_id: project.id, name: 'S' });
      db.prepare('UPDATE tasks SET pomodoro_count = 3, follow_up_notified_on = ? WHERE id = ?').run('2026-11-17', t.id);

      const everything = JSON.stringify(queue().map((q) => q.payload));
      for (const forbidden of ['is_triggered', 'snoozed_until', 'pomodoro_count', 'follow_up_notified_on', 'key_result_id', 'is_collapsed', 'local_path', 'thumbnail_path', 'pairing_token', 'is_habit', 'list_id', 'Someone', 'secret.pdf\\\\']) {
        expect(everything, forbidden).not.toContain(forbidden);
      }
    });

    it('sends the address of a link attachment as link_url, and null for a file', () => {
      const t = tasks.create({ title: 'Links' });
      const link = attachments.create({ task_id: t.id, filename: 'site', original_name: 'site', mime_type: 'text/uri-list', size_bytes: 0, local_path: 'https://example.com/page', is_link: 1 });
      const file = attachments.create({ task_id: t.id, filename: 'f.txt', original_name: 'f.txt', mime_type: 'text/plain', size_bytes: 1, local_path: 'C:\\x\\f.txt', is_link: 0 });
      expect(queueOf('attachments', link.id)[0].payload.link_url.value).toBe('https://example.com/page');
      expect(queueOf('attachments', file.id)[0].payload.link_url.value).toBeNull();
    });
  });

  describe('a permanent delete', () => {
    it('writes a tombstone that keeps the row, queues a delete with its clock, and keeps the field clocks', () => {
      const task = tasks.create({ title: 'To delete', notes: 'precious notes', priority: 2 });
      const clocksBefore = clockOf('tasks', task.id);

      tasks.permanentDelete(task.id);

      const delEntry = queueOf('tasks', task.id).at(-1)!;
      expect(delEntry.operation).toBe('delete');
      const tomb = tombstoneOf('tasks', task.id)!;
      expect(delEntry.payload).toEqual({ delete_hlc: tomb.hlc });
      expect(compareHlc(tomb.hlc, Object.values(clocksBefore).sort(compareHlc).at(-1)!)).toBeGreaterThan(0);
      const snapshot = JSON.parse(tomb.snapshot!);
      expect(snapshot.title).toBe('To delete');
      expect(snapshot.notes).toBe('precious notes');
      expect(snapshot.priority).toBe(2);
      expect(clockOf('tasks', task.id)).toEqual(clocksBefore); // clocks stay (ADR-0011 item 16)
      expect(raw.prepare("SELECT COUNT(*) AS n FROM sync_shadow WHERE entity = 'tasks' AND entity_id = ?").get(task.id)).toEqual({ n: 0 });
    });

    it('tombstones every row that goes with it: subtasks, reminders, attachments, tag links and dependency links', () => {
      const parent = tasks.create({ title: 'Parent' });
      const child = tasks.create({ title: 'Child', parent_task_id: parent.id });
      const grandchild = tasks.create({ title: 'Grandchild', parent_task_id: child.id });
      const other = tasks.create({ title: 'Other' });
      const tag = tags.create({ name: 'x' });
      tags.addTagToTask(parent.id, tag.id);
      dependencies.add(other.id, parent.id);
      const reminder = reminders.create({ task_id: parent.id, remind_at: '2026-11-20T09:00:00.000Z' });
      const file = attachments.create({ task_id: child.id, filename: 'a', original_name: 'a', mime_type: 'x/y', size_bytes: 1, local_path: '/tmp/a' });

      tasks.permanentDelete(parent.id);

      for (const [entity, id] of [
        ['tasks', parent.id],
        ['tasks', child.id],
        ['tasks', grandchild.id],
        ['reminders', reminder.id],
        ['attachments', file.id],
        ['task_tags', `${parent.id}|${tag.id}`],
        ['task_dependencies', `${other.id}|${parent.id}`],
      ] as const) {
        expect(tombstoneOf(entity, id), `${entity} ${id}`).toBeDefined();
        expect(queueOf(entity, id).at(-1)!.operation, `${entity} ${id}`).toBe('delete');
      }
      expect(JSON.parse(tombstoneOf('attachments', file.id)!.snapshot!).filename).toBe('a');
      expect(tombstoneOf('task_tags', `${parent.id}|${tag.id}`)!.snapshot).toBe('{}');
      // The unrelated task is untouched.
      expect(tombstoneOf('tasks', other.id)).toBeUndefined();
      expect(queueOf('tasks', other.id)).toHaveLength(1);
    });

    it('tombstones the sections and milestones of a deleted project and un-places its tasks', () => {
      const project = projects.create({ name: 'Doomed' });
      const section = sections.create({ project_id: project.id, name: 'S' });
      const milestone = milestones.create({ project_id: project.id, title: 'M', due_date: '2026-12-01' });
      const task = tasks.create({ title: 'Survivor', project_id: project.id, section_id: section.id });
      expect(raw.prepare('SELECT project_id, section_id FROM tasks WHERE id = ?').get(task.id)).toEqual({ project_id: project.id, section_id: section.id });

      projects.delete(project.id);

      for (const [entity, id] of [['projects', project.id], ['sections', section.id], ['milestones', milestone.id]] as const) {
        expect(tombstoneOf(entity, id), entity).toBeDefined();
      }
      // The task is not deleted: it lost its project and section, which is a change of its placement group.
      expect(tombstoneOf('tasks', task.id)).toBeUndefined();
      const last = queueOf('tasks', task.id).at(-1)!;
      expect(last.operation).toBe('upsert');
      expect(Object.keys(last.payload).sort()).toEqual(['area_id', 'parent_task_id', 'project_id', 'section_id']);
      expect(last.payload.project_id.value).toBeNull();
      expect(last.payload.section_id.value).toBeNull();
    });

    it('can bring a deleted id back: the new write is newer than the tombstone', () => {
      const task = tasks.create({ id: 'fixed-id', title: 'First life' } as never);
      tasks.permanentDelete(task.id);
      tasks.create({ id: 'fixed-id', title: 'Second life' } as never);

      const tomb = tombstoneOf('tasks', 'fixed-id')!;
      const last = queueOf('tasks', 'fixed-id').at(-1)!;
      expect(last.operation).toBe('upsert');
      expect(compareHlc(last.payload.title.hlc, tomb.hlc)).toBeGreaterThan(0);
      expect(last.payload.title.value).toBe('Second life');
    });
  });

  describe('changes made by the database itself', () => {
    it('tracks the tasks whose area follows a project that moved (a trigger of migration 0009)', () => {
      const a1 = areas.create({ name: 'A1' });
      const a2 = areas.create({ name: 'A2' });
      const project = projects.create({ name: 'Mover', area_id: a1.id });
      const task = tasks.create({ title: 'Passenger', project_id: project.id });
      expect(raw.prepare('SELECT area_id FROM tasks WHERE id = ?').get(task.id)).toEqual({ area_id: a1.id });

      projects.update(project.id, { area_id: a2.id });

      const last = queueOf('tasks', task.id).at(-1)!;
      expect(last.payload.area_id.value).toBe(a2.id);
      expect(queueOf('projects', project.id).at(-1)!.payload.area_id.value).toBe(a2.id);
    });

    it('tracks the projects and tasks that lose their area when an area is deleted', () => {
      const area = areas.create({ name: 'Going' });
      const project = projects.create({ name: 'P', area_id: area.id });
      const loose = tasks.create({ title: 'Loose', area_id: area.id });

      areas.delete(area.id);

      expect(tombstoneOf('areas', area.id)).toBeDefined();
      expect(queueOf('projects', project.id).at(-1)!.payload.area_id.value).toBeNull();
      expect(queueOf('tasks', loose.id).at(-1)!.payload.area_id.value).toBeNull();
    });
  });

  describe('safety', () => {
    it('rolls the tracking back together with the write when the transaction fails', () => {
      const attempt = db.transaction(() => {
        tasks.create({ title: 'will not survive' });
        throw new Error('boom');
      });
      expect(() => attempt()).toThrow('boom');
      expect(queue()).toHaveLength(0);
      expect(dirtyCount()).toBe(0);
      expect(raw.prepare('SELECT COUNT(*) AS n FROM tasks').get()).toEqual({ n: 0 });
      expect(raw.prepare('SELECT COUNT(*) AS n FROM sync_field_clock').get()).toEqual({ n: 0 });
    });

    it('picks up a write made through a raw handle the next time anything flushes', () => {
      raw.prepare("INSERT INTO tasks (id, title, created_at, updated_at) VALUES ('raw-1', 'Raw write', 'x', 'x')").run();
      expect(queueOf('tasks', 'raw-1')).toHaveLength(0);
      expect(dirtyCount()).toBe(1); // marked by the trigger even though nobody tracked it

      expect(flushDirty(raw)).toEqual({ examined: 1, queued: 1 });
      expect(queueOf('tasks', 'raw-1')[0].payload.title.value).toBe('Raw write');
      expect(dirtyCount()).toBe(0);
    });

    it('does not lose the edit when tracking itself fails: the write commits and the mark stays for a retry', () => {
      const error = vi.spyOn(console, 'error').mockImplementation(() => undefined);
      raw.exec("CREATE TRIGGER block_queue BEFORE INSERT ON sync_queue BEGIN SELECT RAISE(ABORT, 'queue is full'); END;");

      const task = tasks.create({ title: 'Edit that must not be lost' });

      expect(raw.prepare('SELECT title FROM tasks WHERE id = ?').get(task.id)).toEqual({ title: 'Edit that must not be lost' });
      expect(error).toHaveBeenCalled();
      expect(dirtyCount()).toBe(1);
      expect(queue()).toHaveLength(0);

      raw.exec('DROP TRIGGER block_queue');
      expect(flushDirty(raw).queued).toBe(1);
      expect(queueOf('tasks', task.id)).toHaveLength(1);
    });

    it('leaves a schema without sync tables alone', () => {
      const old = new Database(':memory:');
      try {
        old.exec('CREATE TABLE tasks (id TEXT PRIMARY KEY, title TEXT)');
        const tracked = trackDatabase(old);
        expect(hasTracking(old)).toBe(false);
        expect(() => tracked.prepare("INSERT INTO tasks VALUES ('a', 'b')").run()).not.toThrow();
        expect(flushDirty(old)).toEqual({ examined: 0, queued: 0 });
      } finally {
        old.close();
      }
    });

    it('wraps a handle once and behaves like the real one', () => {
      expect(trackDatabase(raw)).toBe(db);
      expect(trackDatabase(db)).toBe(db);
      expect(db.name).toBe(raw.name);
      expect(db.open).toBe(true);
      expect(db.pragma('user_version', { simple: true })).toBe(raw.pragma('user_version', { simple: true }));
    });
  });
});
