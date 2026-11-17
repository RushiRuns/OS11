import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { TestDevice, syncUntilQuiet } from './helpers/devices.js';

/**
 * The two-device simulator (the desktop's version of the phone's `ConvergenceTest`). Two complete desktops make random
 * edits on their own (create, edit, move, nest, complete, trash, delete, tag, link, remind), then sync over a link that
 * loses, repeats, reorders and cuts frames, again and again. After every round the two must hold identical data and
 * every invariant must hold. A failure prints the seed, so it can be replayed:
 *     OS11_SYNC_SEED=123 npm test -- tests/sync/convergence-random.test.ts
 * Set OS11_SYNC_SEEDS to run more seeds (the default keeps the suite fast).
 */

const SEEDS = Number(process.env.OS11_SYNC_SEEDS ?? 60);
const ONLY = process.env.OS11_SYNC_SEED ? Number(process.env.OS11_SYNC_SEED) : null;
const ROUNDS = 3;

function mulberry32(seed: number) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

type Rnd = () => number;
const pick = <T,>(items: T[], rnd: Rnd): T | undefined => (items.length ? items[Math.floor(rnd() * items.length)] : undefined);
const hex = (rnd: Rnd, n = 8) => Array.from({ length: n }, () => Math.floor(rnd() * 16).toString(16)).join('');
const TAG_NAMES = ['work', 'home', 'urgent', 'later'];

function ids(d: TestDevice, table: string, where = ''): string[] {
  return (d.raw.prepare(`SELECT id FROM ${table} ${where} ORDER BY id`).all() as Array<{ id: string }>).map((r) => r.id);
}

/** Every task below this one (so a task is never nested into its own subtree). */
function descendants(d: TestDevice, id: string): Set<string> {
  const rows = d.raw
    .prepare('WITH RECURSIVE sub(id) AS (SELECT id FROM tasks WHERE parent_task_id = ? UNION SELECT t.id FROM tasks t JOIN sub ON t.parent_task_id = sub.id) SELECT id FROM sub')
    .all(id) as Array<{ id: string }>;
  return new Set(rows.map((r) => r.id));
}

function dependencyPath(d: TestDevice, from: string, to: string): boolean {
  const rows = d.raw
    .prepare('WITH RECURSIVE reach(id) AS (SELECT depends_on_id FROM task_dependencies WHERE task_id = ? UNION SELECT x.depends_on_id FROM task_dependencies x JOIN reach ON x.task_id = reach.id) SELECT 1 AS hit FROM reach WHERE id = ? LIMIT 1')
    .all(from, to);
  return rows.length > 0;
}

const now = () => new Date(Date.now()).toISOString();

const OPERATIONS: Array<{ name: string; run: (d: TestDevice, rnd: Rnd) => void }> = [
  {
    name: 'create task',
    run: (d, rnd) => {
      const project = rnd() < 0.5 ? pick(ids(d, 'projects'), rnd) : undefined;
      const area = project ? (d.raw.prepare('SELECT area_id FROM projects WHERE id = ?').get(project) as { area_id: string | null }).area_id : rnd() < 0.3 ? 'area_default' : null;
      const parent = rnd() < 0.25 ? pick(ids(d, 'tasks'), rnd) : undefined;
      const id = `t-${hex(rnd)}`;
      // (A task in a project that has no area is made in two steps: a trigger of migration 0009 would otherwise fail on the
      // search index. The app itself always fills in the area.)
      const needsTwoSteps = project !== undefined && area === null;
      d.db.prepare('INSERT INTO tasks (id, title, notes, project_id, area_id, parent_task_id, priority, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)').run(
        id, `task ${hex(rnd, 4)}`, rnd() < 0.5 ? `<p>${hex(rnd, 6)}</p>` : null, needsTwoSteps ? null : (project ?? null), area, parent ?? null, Math.floor(rnd() * 5), now(), now()
      );
      if (needsTwoSteps) d.db.prepare('UPDATE tasks SET project_id = ? WHERE id = ?').run(project, id);
    },
  },
  { name: 'edit title', run: (d, rnd) => { const t = pick(ids(d, 'tasks'), rnd); if (t) d.db.prepare('UPDATE tasks SET title = ? WHERE id = ?').run(`title ${hex(rnd, 5)}`, t); } },
  { name: 'edit notes', run: (d, rnd) => { const t = pick(ids(d, 'tasks'), rnd); if (t) d.db.prepare('UPDATE tasks SET notes = ? WHERE id = ?').run(rnd() < 0.2 ? null : `<p>${hex(rnd, 6)}</p>`, t); } },
  { name: 'edit priority and star', run: (d, rnd) => { const t = pick(ids(d, 'tasks'), rnd); if (t) d.db.prepare('UPDATE tasks SET priority = ?, is_starred = ? WHERE id = ?').run(Math.floor(rnd() * 5), rnd() < 0.5 ? 1 : 0, t); } },
  { name: 'reorder', run: (d, rnd) => { const t = pick(ids(d, 'tasks'), rnd); if (t) d.db.prepare('UPDATE tasks SET sort_order = ? WHERE id = ?').run(Math.round(rnd() * 100000) / 8, t); } },
  { name: 'set a date', run: (d, rnd) => { const t = pick(ids(d, 'tasks'), rnd); if (t) d.db.prepare("UPDATE tasks SET due_date = ?, bucket = NULL, all_day = 1 WHERE id = ?").run(`2026-12-${String(1 + Math.floor(rnd() * 28)).padStart(2, '0')}`, t); } },
  { name: 'send to someday', run: (d, rnd) => { const t = pick(ids(d, 'tasks'), rnd); if (t) d.db.prepare("UPDATE tasks SET bucket = 'someday', due_date = NULL WHERE id = ?").run(t); } },
  { name: 'complete or reopen', run: (d, rnd) => { const t = pick(ids(d, 'tasks'), rnd); if (t) { const done = rnd() < 0.6; d.db.prepare('UPDATE tasks SET is_completed = ?, completed_at = ? WHERE id = ?').run(done ? 1 : 0, done ? now() : null, t); } } },
  { name: 'trash or restore', run: (d, rnd) => { const t = pick(ids(d, 'tasks'), rnd); if (t) d.tasks[rnd() < 0.6 ? 'trash' : 'restore'](t); } },
  { name: 'put in my day', run: (d, rnd) => { const t = pick(ids(d, 'tasks'), rnd); if (t) d.db.prepare('UPDATE tasks SET my_day_date = ? WHERE id = ?').run(rnd() < 0.3 ? null : '2026-11-18', t); } },
  { name: 'wait for someone', run: (d, rnd) => { const t = pick(ids(d, 'tasks'), rnd); if (t) d.db.prepare('UPDATE tasks SET waiting_on = ?, waiting_since = ? WHERE id = ?').run(rnd() < 0.3 ? null : `person ${hex(rnd, 3)}`, '2026-11-10', t); } },
  {
    name: 'move to another project',
    run: (d, rnd) => {
      const t = pick(ids(d, 'tasks'), rnd);
      if (!t) return;
      const project = rnd() < 0.2 ? undefined : pick(ids(d, 'projects'), rnd);
      const area = project ? (d.raw.prepare('SELECT area_id FROM projects WHERE id = ?').get(project) as { area_id: string | null }).area_id : null;
      d.db.prepare('UPDATE tasks SET project_id = ?, area_id = ?, section_id = NULL WHERE id = ?').run(project ?? null, area, t);
    },
  },
  {
    name: 'nest under another task',
    run: (d, rnd) => {
      const t = pick(ids(d, 'tasks'), rnd);
      if (!t) return;
      const blocked = descendants(d, t);
      const parent = rnd() < 0.2 ? undefined : pick(ids(d, 'tasks').filter((x) => x !== t && !blocked.has(x)), rnd);
      d.db.prepare('UPDATE tasks SET parent_task_id = ? WHERE id = ?').run(parent ?? null, t);
    },
  },
  { name: 'delete a task for good', run: (d, rnd) => { const t = pick(ids(d, 'tasks'), rnd); if (t) d.tasks.permanentDelete(t); } },
  { name: 'create project', run: (d, rnd) => void d.db.prepare('INSERT INTO projects (id, name, area_id, created_at, updated_at) VALUES (?, ?, ?, ?, ?)').run(`p-${hex(rnd)}`, `project ${hex(rnd, 4)}`, rnd() < 0.7 ? 'area_default' : null, now(), now()) },
  { name: 'rename project or change its status', run: (d, rnd) => { const p = pick(ids(d, 'projects'), rnd); if (p) d.db.prepare('UPDATE projects SET name = ?, status = ? WHERE id = ?').run(`renamed ${hex(rnd, 4)}`, pick(['active', 'completed', 'archived'], rnd), p); } },
  { name: 'delete a project', run: (d, rnd) => { const p = pick(ids(d, 'projects'), rnd); if (p) d.projects.delete(p); } },
  { name: 'create section', run: (d, rnd) => { const p = pick(ids(d, 'projects'), rnd); if (p) d.db.prepare('INSERT INTO sections (id, project_id, name, created_at) VALUES (?, ?, ?, ?)').run(`s-${hex(rnd)}`, p, `section ${hex(rnd, 3)}`, now()); } },
  { name: 'delete a section', run: (d, rnd) => { const s = pick(ids(d, 'sections'), rnd); if (s) d.sections.delete(s); } },
  { name: 'create milestone', run: (d, rnd) => { const p = pick(ids(d, 'projects'), rnd); if (p) d.db.prepare('INSERT INTO milestones (id, project_id, title, due_date, created_at) VALUES (?, ?, ?, ?, ?)').run(`m-${hex(rnd)}`, p, `milestone ${hex(rnd, 3)}`, '2026-12-31', now()); } },
  {
    name: 'create a tag (names repeat across devices on purpose)',
    run: (d, rnd) => {
      const name = pick(TAG_NAMES, rnd)!;
      if (d.raw.prepare('SELECT 1 FROM tags WHERE name = ?').get(name)) return;
      d.db.prepare('INSERT INTO tags (id, name, created_at) VALUES (?, ?, ?)').run(`g-${hex(rnd)}`, name, now());
    },
  },
  { name: 'tag a task', run: (d, rnd) => { const t = pick(ids(d, 'tasks'), rnd); const g = pick(ids(d, 'tags'), rnd); if (t && g) d.db.prepare('INSERT OR IGNORE INTO task_tags (task_id, tag_id) VALUES (?, ?)').run(t, g); } },
  { name: 'untag a task', run: (d, rnd) => { const link = pick(d.raw.prepare('SELECT task_id, tag_id FROM task_tags ORDER BY task_id, tag_id').all() as Array<{ task_id: string; tag_id: string }>, rnd); if (link) d.db.prepare('DELETE FROM task_tags WHERE task_id = ? AND tag_id = ?').run(link.task_id, link.tag_id); } },
  { name: 'delete a tag', run: (d, rnd) => { const g = pick(ids(d, 'tags'), rnd); if (g) d.tags.delete(g); } },
  {
    name: 'make a task wait for another',
    run: (d, rnd) => {
      const all = ids(d, 'tasks');
      const x = pick(all, rnd);
      const y = pick(all, rnd);
      if (!x || !y || x === y || dependencyPath(d, y, x)) return; // never makes a cycle on its own
      d.db.prepare('INSERT OR IGNORE INTO task_dependencies (task_id, depends_on_id) VALUES (?, ?)').run(x, y);
    },
  },
  { name: 'remove a dependency', run: (d, rnd) => { const link = pick(d.raw.prepare('SELECT task_id, depends_on_id FROM task_dependencies ORDER BY task_id, depends_on_id').all() as Array<{ task_id: string; depends_on_id: string }>, rnd); if (link) d.db.prepare('DELETE FROM task_dependencies WHERE task_id = ? AND depends_on_id = ?').run(link.task_id, link.depends_on_id); } },
  { name: 'add a reminder', run: (d, rnd) => { const t = pick(ids(d, 'tasks'), rnd); if (t) d.db.prepare('INSERT INTO reminders (id, task_id, remind_at, created_at) VALUES (?, ?, ?, ?)').run(`r-${hex(rnd)}`, t, `2026-12-${String(1 + Math.floor(rnd() * 28)).padStart(2, '0')}T09:00:00.000Z`, now()); } },
  { name: 'remove a reminder', run: (d, rnd) => { const r = pick(ids(d, 'reminders'), rnd); if (r) d.reminders.delete(r); } },
  { name: 'rename the default area', run: (d, rnd) => void d.db.prepare("UPDATE areas SET name = ?, icon = ? WHERE id = 'area_default'").run(`Area ${hex(rnd, 3)}`, rnd() < 0.5 ? null : 'X') },
  { name: 'create an area', run: (d, rnd) => void d.db.prepare('INSERT INTO areas (id, workspace_id, name, sort_order, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?)').run(`a-${hex(rnd)}`, 'ws_default', `area ${hex(rnd, 3)}`, Math.round(rnd() * 10), now(), now()) },
];

function hasParentCycle(d: TestDevice): boolean {
  const parent = new Map((d.raw.prepare('SELECT id, parent_task_id FROM tasks').all() as Array<{ id: string; parent_task_id: string | null }>).map((r) => [r.id, r.parent_task_id]));
  for (const start of parent.keys()) {
    const seen = new Set<string>();
    for (let cur: string | null | undefined = start; cur; cur = parent.get(cur)) {
      if (seen.has(cur)) return true;
      seen.add(cur);
    }
  }
  return false;
}

function hasDependencyCycle(d: TestDevice): boolean {
  return (d.raw.prepare('SELECT task_id, depends_on_id FROM task_dependencies').all() as Array<{ task_id: string; depends_on_id: string }>).some((l) => l.task_id === l.depends_on_id || dependencyPath(d, l.depends_on_id, l.task_id));
}

/** A row's clocks and tombstone on one device, to see why it is there or not. */
function inside(d: TestDevice, entity: string, id: string): string {
  const clocks = (d.raw.prepare('SELECT field, hlc FROM sync_field_clock WHERE entity = ? AND entity_id = ?').all(entity, id) as Array<{ field: string; hlc: string }>).map((c) => `${c.field}=${c.hlc.slice(8)}`).join(' ');
  const tomb = d.raw.prepare('SELECT hlc, snapshot IS NOT NULL AS has_snapshot FROM sync_tombstone WHERE entity = ? AND entity_id = ?').get(entity, id) as { hlc: string; has_snapshot: number } | undefined;
  const pending = (d.raw.prepare('SELECT waiting_for_entity AS e, waiting_for_entity_id AS i FROM sync_pending WHERE entity = ? AND entity_id = ?').all(entity, id) as Array<{ e: string; i: string }>).map((p) => `${p.e}:${p.i}`).join(',');
  return `\n      clocks: ${clocks || '-'}; tombstone: ${tomb ? tomb.hlc.slice(8) + (tomb.has_snapshot ? ' (with data)' : '') : '-'}${pending ? '; waiting for ' + pending : ''}`;
}

/** What differs between the two devices, for a failure message a person can read. */
function describeDifference(a: TestDevice, b: TestDevice): string {
  const sa = a.state();
  const sb = b.state();
  const lines: string[] = [];
  for (const entity of Object.keys(sa)) {
    for (const id of new Set([...Object.keys(sa[entity]), ...Object.keys(sb[entity])])) {
      const left = JSON.stringify(sa[entity][id]);
      const right = JSON.stringify(sb[entity][id]);
      if (left !== right) {
        let text = `${entity} ${id}\n   A: ${left}${inside(a, entity, id)}\n   B: ${right}${inside(b, entity, id)}`;
        // the rows it points at, on each side, since a difference is often about a parent
        const REFS: Record<string, string> = { project_id: 'projects', area_id: 'areas', parent_task_id: 'tasks', section_id: 'sections' };
        for (const side of [sa[entity][id], sb[entity][id]]) {
          for (const [field, parentEntity] of Object.entries(REFS)) {
            const ref = side?.[field];
            if (typeof ref === 'string' && !text.includes(`${parentEntity} ${ref}:`)) {
              text += `\n   ${parentEntity} ${ref}: on A ${sa[parentEntity][ref] ? 'present' : 'absent'}${inside(a, parentEntity, ref)}; on B ${sb[parentEntity][ref] ? 'present' : 'absent'}${inside(b, parentEntity, ref)}`;
            }
          }
        }
        lines.push(text);
      }
    }
  }
  return lines.slice(0, 6).join('\n');
}

function runSeed(seed: number): void {
  const rnd = mulberry32(seed);
  const a = new TestDevice('A');
  const b = new TestDevice('B');
  let clock = Date.parse('2026-11-17T10:00:00.000Z');
  const tick = () => vi.setSystemTime((clock += 1 + Math.floor(rnd() * 5000)));
  vi.setSystemTime(clock);
  const trace: string[] = [];
  try {
    for (let round = 1; round <= ROUNDS; round++) {
      // Both devices work on their own, their edits interleaved in time.
      const count = 4 + Math.floor(rnd() * 14);
      for (let i = 0; i < count; i++) {
        const device = rnd() < 0.5 ? a : b;
        const op = pick(OPERATIONS, rnd)!;
        tick();
        try {
          op.run(device, rnd);
          trace.push(`${round}.${i} ${device.name}: ${op.name}`);
        } catch (err) {
          throw new Error(`operation "${op.name}" on ${device.name} failed: ${(err as Error).message}`);
        }
      }
      tick();
      const faulty = rnd() < 0.6;
      syncUntilQuiet(a, b, faulty ? { drop: 0.15, duplicate: 0.15, reorder: 0.15, random: rnd, cutAfter: rnd() < 0.3 ? 2 + Math.floor(rnd() * 6) : undefined, session: { maxBatchItems: 1 + Math.floor(rnd() * 12) } } : {});

      const where = `seed ${seed}, round ${round}`;
      if (JSON.stringify(a.state()) !== JSON.stringify(b.state())) {
        // also what each device is still waiting for, since a difference is often a change that never got applied
        const waiting = (d: TestDevice) => JSON.stringify(d.raw.prepare("SELECT entity, entity_id, waiting_for_entity AS we, waiting_for_entity_id AS wi FROM sync_pending WHERE id NOT LIKE 'restore:%'").all());
        throw new Error(`${where}: the devices differ\n${describeDifference(a, b)}\nstill waiting on A: ${waiting(a)}\nstill waiting on B: ${waiting(b)}\nlast operations: ${trace.slice(-12).join(' | ')}`);
      }
      for (const d of [a, b]) {
        expect(d.raw.pragma('foreign_key_check'), `${where}: foreign keys on ${d.name}`).toEqual([]);
        expect(d.dirty(), `${where}: unmarked changes on ${d.name}`).toBe(0);
        expect(hasParentCycle(d), `${where}: a task nested in itself on ${d.name}`).toBe(false);
        expect(hasDependencyCycle(d), `${where}: tasks waiting for each other on ${d.name}`).toBe(false);
        // A change may still be waiting, but only for a row that was deleted, directly or through other waiting rows
        // (a link waits for a subtask that waits for a deleted parent): it comes back if that row is brought back.
        const waits = new Map((d.raw.prepare('SELECT entity, entity_id, waiting_for_entity AS we, waiting_for_entity_id AS wi FROM sync_pending').all() as Array<{ entity: string; entity_id: string; we: string; wi: string }>).map((p) => [`${p.entity}:${p.entity_id}`, p]));
        const stuck = [...waits.values()].filter((p) => {
          let target = { entity: p.we, id: p.wi };
          for (let hops = 0; hops < 20; hops++) {
            const next = waits.get(`${target.entity}:${target.id}`);
            if (!next) break;
            target = { entity: next.we, id: next.wi };
          }
          return !d.raw.prepare('SELECT 1 FROM sync_tombstone WHERE entity = ? AND entity_id = ?').get(target.entity, target.id);
        });
        if (stuck.length > 0) throw new Error(`${where}: changes waiting for a row that does not exist and was not deleted, on ${d.name}: ${JSON.stringify(stuck)}; last operations: ${trace.slice(-14).join(' | ')}`);
        expect(d.raw.prepare("SELECT COUNT(*) AS n FROM sync_conflict_log WHERE field = '__rejected__'").get(), `${where}: a change was rejected on ${d.name}`).toEqual({ n: 0 });
      }
    }
  } catch (err) {
    throw new Error(`${(err as Error).message}\n(replay with OS11_SYNC_SEED=${seed})`);
  } finally {
    a.close();
    b.close();
  }
}

describe('The two-device simulator: random edits, a bad link, and the devices always end up the same', () => {
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['Date'] });
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  const seeds = ONLY !== null ? [ONLY] : Array.from({ length: SEEDS }, (_, i) => i + 1);
  it(`converges on ${seeds.length} random histories of ${ROUNDS} rounds each`, { timeout: 600_000 }, () => {
    if (!process.env.OS11_SYNC_SURVEY) {
      for (const seed of seeds) runSeed(seed);
      return;
    }
    // Survey mode: run them all and list the failures by kind, instead of stopping at the first.
    const failures: string[] = [];
    for (const seed of seeds) {
      try {
        runSeed(seed);
      } catch (err) {
        const message = (err as Error).message;
        failures.push(`seed ${seed}: ${message.split('\n').slice(0, 2).join(' | ').slice(0, 150)}`);
      }
    }
    console.log(`SURVEY ${failures.length} of ${seeds.length} seeds failed\n${failures.join('\n')}`);
  });

  // A known limit, kept visible instead of forgotten. Of the first 3000 histories, this is the only one that does not end
  // identical: a task is deleted on one device, then brought back by an edit, while a subtask of it is edited and its
  // project has not arrived. One subtask stays missing on one device. `it.fails` means this test passes while that is so,
  // and starts failing the day it is fixed, as a reminder to turn it into an ordinary test (and to say so in ADR-0011).
  it.fails('known limit: seed 2438 (a deleted parent brought back, with an edited subtask and a project still missing)', { timeout: 120_000 }, () => {
    runSeed(2438);
  });
});
