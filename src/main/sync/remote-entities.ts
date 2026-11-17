import type Database from 'better-sqlite3';
import { fromWire, getEntityDef, readSyncedRow, splitEntityId, type EntityDef } from './synced-fields.js';

/**
 * Reading and writing the desktop's rows from what the phone sends (the desktop side of Android `RemoteEntities.kt`
 * and `SyncedFieldWriters.kt`). The desktop's columns and the wire's fields are the ones of `synced-fields.ts`, so this
 * is driven by those definitions: a field that is not listed is ignored (a newer phone that syncs a column this build
 * does not know cannot break an older one), and a column that is not listed is never touched.
 */

export interface WriteContext {
  nowIso: string;
  /** The phone's device id, recorded as the creator of rows it creates here. */
  peerId: string;
}

export interface MissingParent {
  entity: string;
  id: string;
  /** The field of the row that points at it (null for a link, which is made of the two ids). */
  field: string | null;
  /** What the database does to this row when that parent is deleted: empty the field, or delete the row too. */
  onDelete: 'null' | 'cascade';
}

interface ColumnInfo {
  name: string;
  type: string;
  notnull: number;
  dflt_value: unknown;
  pk: number;
}

const columnCache = new WeakMap<Database.Database, Map<string, ColumnInfo[]>>();

function columnsOf(db: Database.Database, table: string): ColumnInfo[] {
  let perDb = columnCache.get(db);
  if (!perDb) {
    perDb = new Map();
    columnCache.set(db, perDb);
  }
  let cols = perDb.get(table);
  if (!cols) {
    cols = db.pragma(`table_info(${table})`) as ColumnInfo[];
    perDb.set(table, cols);
  }
  return cols;
}

function whereOf(def: EntityDef): string {
  return def.idColumns.map((c) => `${c} = ?`).join(' AND ');
}

/** True if the row is stored here (a row hidden by a tombstone is not stored). */
export function rowExists(db: Database.Database, entity: string, id: string): boolean {
  if (entity === 'workspaces') return Boolean(db.prepare('SELECT 1 FROM workspaces WHERE id = ?').get(id));
  const def = getEntityDef(entity);
  if (!def) return false;
  const parts = splitEntityId(def, id);
  if (parts.length !== def.idColumns.length) return false;
  return Boolean(db.prepare(`SELECT 1 FROM ${def.table} WHERE ${whereOf(def)}`).get(...parts));
}

export function loadRow(db: Database.Database, entity: string, id: string): Record<string, unknown> | null {
  const def = getEntityDef(entity);
  return def ? readSyncedRow(db, def, id) : null;
}

/** The first row that `fields` point at and that is not here, or null. A change waits for it (SYNC.md section 7). */
/**
 * The synced fields a new row cannot exist without (a task's title, a project's name: columns that cannot be empty and have no
 * default) that the fields at hand do not give. A change that carries only some fields of a row this device has never seen
 * (the phone changing "My Day" on a task whose creation was never sent here) must not make a row out of them: the row would
 * be empty, and it would stay in the owner's lists.
 */
export function missingRequiredFields(db: Database.Database, entity: string, fields: Record<string, unknown>): string[] {
  const def = getEntityDef(entity);
  if (!def || def.link) return [];
  const cols = columnsOf(db, def.table);
  const missing: string[] = [];
  for (const field of def.fields) {
    if (field.constant !== undefined && !field.columns) continue;
    const column = cols.find((c) => c.name === field.name);
    if (!column || column.pk || !column.notnull || column.dflt_value !== null) continue;
    if (fields[field.name] === undefined || fields[field.name] === null) missing.push(field.name);
  }
  return missing;
}

export function findMissingParent(db: Database.Database, entity: string, id: string, fields: Record<string, unknown>): MissingParent | null {
  const text = (name: string): string | null => {
    const v = fields[name];
    return typeof v === 'string' && v.length > 0 ? v : null;
  };
  // [the parent's entity, its id, the field that points at it, what a delete of the parent does to this row]
  const refs: Array<[string, string | null, string | null, 'null' | 'cascade']> = [];
  switch (entity) {
    case 'tasks':
      refs.push(['areas', text('area_id'), 'area_id', 'null'], ['projects', text('project_id'), 'project_id', 'null'], ['sections', text('section_id'), 'section_id', 'null'], ['tasks', text('parent_task_id'), 'parent_task_id', 'cascade']);
      break;
    case 'areas':
      refs.push(['workspaces', text('workspace_id'), 'workspace_id', 'null']);
      break;
    case 'projects':
      refs.push(['areas', text('area_id'), 'area_id', 'null']);
      break;
    case 'sections':
    case 'milestones':
      refs.push(['projects', text('project_id'), 'project_id', 'cascade']);
      break;
    case 'tags':
      refs.push(['tags', text('parent_tag_id'), 'parent_tag_id', 'null']);
      break;
    case 'reminders':
    case 'attachments':
      refs.push(['tasks', text('task_id'), 'task_id', 'cascade']);
      break;
    case 'task_tags': {
      const [taskId, tagId] = id.split('|');
      refs.push(['tasks', taskId, null, 'cascade'], ['tags', tagId, null, 'cascade']);
      break;
    }
    case 'task_dependencies': {
      const [taskId, dependsOnId] = id.split('|');
      refs.push(['tasks', taskId, null, 'cascade'], ['tasks', dependsOnId, null, 'cascade']);
      break;
    }
    default:
      break;
  }
  for (const [parentEntity, parentId, field, onDelete] of refs) {
    if (parentId !== null && parentId !== id && !rowExists(db, parentEntity, parentId)) return { entity: parentEntity, id: parentId, field, onDelete };
  }
  return null;
}

/** Creates the row, or lays the fields over the stored row. `fields` are wire values. */
export function saveRow(db: Database.Database, entity: string, id: string, fields: Record<string, unknown>, ctx: WriteContext): void {
  const def = getEntityDef(entity);
  if (!def) return;
  const idParts = splitEntityId(def, id);
  const cols = columnsOf(db, def.table);
  const columnNamed = (name: string) => cols.find((c) => c.name === name);
  const existing = db.prepare(`SELECT * FROM ${def.table} WHERE ${whereOf(def)}`).get(...idParts) as Record<string, unknown> | undefined;

  if (def.link) {
    if (!existing) db.prepare(`INSERT OR IGNORE INTO ${def.table} (${def.idColumns.join(', ')}) VALUES (${def.idColumns.map(() => '?').join(', ')})`).run(...idParts);
    return;
  }

  const values: Record<string, unknown> = {};
  for (const field of def.fields) {
    if (!(field.name in fields)) continue;
    if (field.constant !== undefined && !field.columns) continue; // not a column here (the one workspace)
    if (field.name === 'link_url') continue; // below
    const column = columnNamed(field.name);
    if (!column) continue;
    const value = fromWire(field, fields[field.name]);
    // A phone that says "nothing" for a column that cannot be empty leaves it as it is (or its default for a new row).
    if (value === null && column.notnull) continue;
    values[field.name] = value;
  }

  if (def.entity === 'attachments') {
    const isLink = 'is_link' in values ? values.is_link === 1 : existing?.is_link === 1;
    if (isLink) {
      if (typeof fields.link_url === 'string') values.local_path = fields.link_url;
      else if (!existing) values.local_path = '';
    } else if (!existing || existing.is_link === 1) {
      // A file from the phone has no copy here yet (attachment files travel separately, SYNC.md section 7).
      values.local_path = '';
    }
  }

  // Whether a reminder has gone off is kept per device (it is not synced), and the phone is where it goes off. A reminder
  // that is already due when it arrives here is marked as done, or the first sync would fire a notification for every
  // old reminder on the phone. One moved to a later time starts again.
  if (def.entity === 'reminders' && 'remind_at' in values) {
    const due = Date.parse(String(values.remind_at)) <= Date.parse(ctx.nowIso);
    if (!existing) values.is_triggered = due ? 1 : 0;
    else if (!due) values.is_triggered = 0;
  }

  if (existing) {
    const names = Object.keys(values);
    if (columnNamed('updated_at')) names.push('updated_at');
    if (names.length === 0) return;
    const params = names.map((n) => (n === 'updated_at' ? ctx.nowIso : values[n]));
    db.prepare(`UPDATE ${def.table} SET ${names.map((n) => `${n} = ?`).join(', ')} WHERE ${whereOf(def)}`).run(...params, ...idParts);
    return;
  }

  const insert: Record<string, unknown> = { ...values };
  // A task in a project but with no area: the database has a trigger (migration 0009) that then fills in the area by
  // updating the new row. SQLite fires the newest trigger first, which here is that one, before the search index has
  // the row, and the index answers "database disk image is malformed". The app's own code never gets there because it
  // always sets the area. So the row is made without its project and given the project in a second step, which is safe.
  let attachToProjectAfter: unknown = null;
  if (def.entity === 'tasks' && typeof insert.project_id === 'string' && (insert.area_id === undefined || insert.area_id === null)) {
    attachToProjectAfter = insert.project_id;
    delete insert.project_id;
  }
  def.idColumns.forEach((c, i) => (insert[c] = idParts[i]));
  if (columnNamed('created_at')) insert.created_at = ctx.nowIso;
  if (columnNamed('updated_at')) insert.updated_at = ctx.nowIso;
  if (columnNamed('created_by_device')) insert.created_by_device = ctx.peerId;
  // A column that cannot be empty and has no default, when the phone did not say: an empty value rather than an error.
  for (const column of cols) {
    if (column.name in insert || column.pk || !column.notnull || column.dflt_value !== null) continue;
    insert[column.name] = /INT|REAL|NUM/i.test(column.type) ? 0 : '';
  }
  const names = Object.keys(insert);
  db.prepare(`INSERT INTO ${def.table} (${names.join(', ')}) VALUES (${names.map(() => '?').join(', ')})`).run(...names.map((n) => insert[n]));
  if (attachToProjectAfter !== null) db.prepare('UPDATE tasks SET project_id = ? WHERE id = ?').run(attachToProjectAfter, id);
}

export function removeRow(db: Database.Database, entity: string, id: string): void {
  const def = getEntityDef(entity);
  if (!def) return;
  db.prepare(`DELETE FROM ${def.table} WHERE ${whereOf(def)}`).run(...splitEntityId(def, id));
}
