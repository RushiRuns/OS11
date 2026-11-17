import type Database from 'better-sqlite3';
import { isCalendarDate } from '@shared/utils/date.js';
import { DEFAULT_WORKSPACE_ID } from './ids.js';

/**
 * What each entity syncs (the desktop side of the Android `SyncedFields.kt`): which fields travel, in which order, and
 * how a desktop column becomes a wire value. Anything not listed here never leaves this device, which is how the
 * per-device columns of SYNC.md section 12 item 6 are kept out: `reminders.is_triggered`, `reminders.snoozed_until`,
 * `tasks.pomodoro_count`, `tasks.follow_up_notified_on`, `tasks.key_result_id`, `projects.key_result_id`,
 * `sections.is_collapsed`, `attachments.local_path` (for a file) and `attachments.thumbnail_path`.
 *
 * Only the entities the phone applies are tracked (tasks, areas, projects, sections, tags, milestones, reminders,
 * attachments, task_tags, task_dependencies); the phone drops any other entity.
 *
 * Adding or removing a field, or an entity, changes the contract and needs a `sync_schema_version` bump on both apps.
 */

export type FieldKind = 'text' | 'int' | 'real' | 'bool';

export interface FieldDef {
  /** The name on the wire (the Android column name). */
  name: string;
  kind: FieldKind;
  /**
   * How the value is read from the desktop row, as an SQL expression. Defaults to the column of the same name.
   * Used where the desktop stores it differently (a link attachment's URL is in `local_path`).
   */
  expr?: string;
  /** A value that is the same on every row and is not a column on the desktop (the one workspace). */
  constant?: string;
  /** The columns whose change must mark the row as changed. Defaults to the column of the same name. */
  columns?: readonly string[];
  /**
   * A text field that holds a calendar day (`YYYY-MM-DD`, or an ISO date-time whose day counts). A value from the phone that
   * is anything else ("someday", "20261117", "2026-02-30") is refused, see `firstBadDate`; null is fine (no date).
   */
  isDate?: boolean;
}

export interface EntityDef {
  /** The entity name on the wire; the table name. */
  entity: string;
  table: string;
  /** The primary key column(s). A composite key travels as `a|b`. */
  idColumns: readonly string[];
  fields: readonly FieldDef[];
  /** A link between two rows: its only field is that it is there (`present`). */
  link?: boolean;
  /** The column that says when the row was last changed (or created), used to date rows that existed before tracking. */
  timestampColumn?: string;
  /** Only rows with these keys sync (the settings allowlist); the others never leave this device and are never accepted. */
  onlyKeys?: readonly string[];
}

/** SCHEMA.md, "settings (local, with an allowlist)"; the same list as Android's `SYNCED_SETTINGS_ALLOWLIST` and migration 0022. */
export const SYNCED_SETTING_KEYS: readonly string[] = [
  'day_starts_at',
  'pomodoro_work_minutes',
  'pomodoro_break_minutes',
  'pomodoro_long_break_minutes',
  'pomodoro_sessions_before_long_break',
  'waiting_stale_days',
  'follow_up_notify_time',
];

const text = (name: string, extra: Partial<FieldDef> = {}): FieldDef => ({ name, kind: 'text', ...extra });
const int = (name: string): FieldDef => ({ name, kind: 'int' });
const real = (name: string): FieldDef => ({ name, kind: 'real' });
const bool = (name: string): FieldDef => ({ name, kind: 'bool' });
const date = (name: string): FieldDef => text(name, { isDate: true });
const workspace = (): FieldDef => text('workspace_id', { constant: DEFAULT_WORKSPACE_ID });

export const SYNCED_ENTITIES: readonly EntityDef[] = [
  {
    entity: 'areas',
    table: 'areas',
    idColumns: ['id'],
    timestampColumn: 'updated_at',
    fields: [text('workspace_id'), text('name'), text('icon'), text('color'), real('sort_order'), bool('is_default')],
  },
  {
    entity: 'projects',
    table: 'projects',
    idColumns: ['id'],
    timestampColumn: 'updated_at',
    fields: [
      workspace(),
      text('area_id'),
      text('name'),
      text('description'),
      text('color'),
      text('icon'),
      text('status'),
      date('due_date'),
      text('default_view'),
      bool('is_someday'),
      text('reviewed_at'),
      real('sort_order'),
    ],
  },
  {
    entity: 'sections',
    table: 'sections',
    idColumns: ['id'],
    timestampColumn: 'created_at',
    fields: [text('project_id'), text('name'), real('sort_order')],
  },
  {
    entity: 'tags',
    table: 'tags',
    idColumns: ['id'],
    timestampColumn: 'created_at',
    fields: [text('name'), text('color'), text('parent_tag_id'), real('sort_order')],
  },
  {
    entity: 'milestones',
    table: 'milestones',
    idColumns: ['id'],
    timestampColumn: 'created_at',
    fields: [text('project_id'), text('title'), date('due_date'), bool('is_completed'), real('sort_order')],
  },
  {
    entity: 'tasks',
    table: 'tasks',
    idColumns: ['id'],
    timestampColumn: 'updated_at',
    // The order of Android's TASK_FIELDS.
    fields: [
      text('title'),
      text('notes'),
      workspace(),
      text('area_id'),
      text('project_id'),
      text('section_id'),
      text('parent_task_id'),
      date('due_date'),
      text('due_time'),
      bool('all_day'),
      text('recurrence_rule'),
      text('recurrence_basis'),
      int('priority'),
      bool('is_starred'),
      bool('is_completed'),
      text('completed_at'),
      int('estimated_minutes'),
      real('sort_order'),
      date('my_day_date'),
      int('scheduled_start_min'),
      int('scheduled_duration_min'),
      text('bucket'),
      text('waiting_on'),
      text('waiting_since'),
      text('follow_up_date'),
      text('reviewed_at'),
      bool('is_trashed'),
      text('trashed_at'),
    ],
  },
  {
    entity: 'reminders',
    table: 'reminders',
    idColumns: ['id'],
    timestampColumn: 'created_at',
    fields: [text('task_id'), text('remind_at')],
  },
  {
    entity: 'attachments',
    table: 'attachments',
    idColumns: ['id'],
    timestampColumn: 'created_at',
    fields: [
      text('task_id'),
      text('filename'),
      text('original_name'),
      text('mime_type'),
      int('size_bytes'),
      bool('is_link'),
      // For a link the URL is kept in local_path; for a file local_path is a path on this computer and never leaves it.
      text('link_url', { expr: 'CASE WHEN is_link = 1 THEN local_path ELSE NULL END', columns: ['is_link', 'local_path'] }),
    ],
  },
  // The settings on the allowlist: one field, the JSON text as stored. No timestamp column: existing rows get the seed clock.
  { entity: 'settings', table: 'settings', idColumns: ['key'], fields: [text('value')], onlyKeys: SYNCED_SETTING_KEYS },
  { entity: 'task_tags', table: 'task_tags', idColumns: ['task_id', 'tag_id'], fields: [], link: true },
  { entity: 'task_dependencies', table: 'task_dependencies', idColumns: ['task_id', 'depends_on_id'], fields: [], link: true },
];

const BY_NAME = new Map(SYNCED_ENTITIES.map((e) => [e.entity, e]));

export function getEntityDef(entity: string): EntityDef | undefined {
  return BY_NAME.get(entity);
}

/** True if a row with this id may sync at all (always, unless the entity has an allowlist). */
export function isSyncedKey(def: EntityDef, entityId: string): boolean {
  return def.onlyKeys === undefined || def.onlyKeys.includes(entityId);
}

/** An SQL condition that keeps only the rows that may sync (for scans of the whole table), or `1 = 1`. */
export function syncedRowsFilter(def: EntityDef): string {
  return def.onlyKeys ? `${def.idColumns[0]} IN (${def.onlyKeys.map((k) => `'${k}'`).join(', ')})` : '1 = 1';
}

/** The fields as they travel; a link has the single field `present`. */
export function wireFieldNames(def: EntityDef): string[] {
  return def.link ? ['present'] : def.fields.map((f) => f.name);
}

/** Every real column whose change marks a row of this entity as changed (the columns of the update trigger). */
export function triggerColumns(def: EntityDef): string[] {
  const columns = new Set<string>(def.idColumns);
  for (const field of def.fields) {
    if (field.constant !== undefined && !field.columns) continue; // not a column on the desktop
    for (const column of field.columns ?? [field.name]) columns.add(column);
  }
  return [...columns];
}

/** A desktop value as the wire carries it: a number stays a number, a 0/1 flag becomes true/false. */
export function toWire(field: FieldDef, raw: unknown): unknown {
  if (raw === null || raw === undefined) return null;
  if (field.kind === 'bool') return raw === 1 || raw === true || raw === '1';
  return raw;
}

/** A wire value as the desktop stores it (the reverse of `toWire`). The phone sends true/false; 0/1 and "true" also pass. */
export function fromWire(field: FieldDef, value: unknown): unknown {
  if (value === null || value === undefined) return null;
  if (field.kind === 'bool') return value === true || value === 1 || value === 'true' || value === '1' ? 1 : 0;
  if (field.kind === 'int') {
    const n = typeof value === 'number' ? value : Number(value);
    return Number.isFinite(n) ? Math.trunc(n) : null;
  }
  if (field.kind === 'real') {
    const n = typeof value === 'number' ? value : Number(value);
    return Number.isFinite(n) ? n : null;
  }
  return typeof value === 'string' ? value : String(value);
}

/**
 * The first date field of an incoming change whose value is not a real day, or null when they are all fine. Dates are
 * compared and grouped as text all over the app, so one word like "someday" in a date column sorts after every real date
 * and breaks the screens that group by month. A change with such a value is refused, not repaired: which day the phone
 * meant is not for the desktop to guess.
 */
export function firstBadDate(def: EntityDef, fields: Record<string, { value: unknown }>): { field: string; value: unknown } | null {
  for (const field of def.fields) {
    if (!field.isDate) continue;
    const sent = fields[field.name];
    if (sent === undefined || sent.value === null || sent.value === undefined) continue;
    if (typeof sent.value !== 'string' || !isCalendarDate(sent.value)) return { field: field.name, value: sent.value };
  }
  return null;
}

/** `a|b` for a composite key. */
export function entityIdOf(def: EntityDef, row: Record<string, unknown>): string {
  return def.idColumns.map((c) => String(row[c])).join('|');
}

export function splitEntityId(def: EntityDef, entityId: string): string[] {
  const parts = entityId.split('|');
  return def.idColumns.length === 1 ? [entityId] : parts;
}

/**
 * The synced fields of a stored row as the wire carries them, or null if there is no such row. A link row is
 * `{ present: true }`.
 */
export function readSyncedRow(db: Database.Database, def: EntityDef, entityId: string): Record<string, unknown> | null {
  const idParts = splitEntityId(def, entityId);
  if (idParts.length !== def.idColumns.length) return null;
  const where = def.idColumns.map((c) => `${c} = ?`).join(' AND ');
  if (def.link) {
    const exists = db.prepare(`SELECT 1 AS one FROM ${def.table} WHERE ${where}`).get(...idParts);
    return exists ? { present: true } : null;
  }
  const selected = def.fields.filter((f) => f.constant === undefined || f.columns).map((f) => `${f.expr ?? f.name} AS "${f.name}"`);
  // A constant field that is not a column is added below; one that is also a real column (areas.workspace_id) is read.
  const row = db.prepare(`SELECT ${selected.join(', ')} FROM ${def.table} WHERE ${where}`).get(...idParts) as Record<string, unknown> | undefined;
  if (!row) return null;
  const wire: Record<string, unknown> = {};
  for (const field of def.fields) {
    wire[field.name] = field.constant !== undefined && !(field.name in row) ? field.constant : toWire(field, row[field.name]);
  }
  return wire;
}
