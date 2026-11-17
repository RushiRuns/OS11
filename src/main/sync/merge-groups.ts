/**
 * Merge groups (SYNC.md section 5), identical to the Android `MergeGroups.kt`.
 *
 * Dependent fields merge together as one group under one clock: when any field of a group is written, the change
 * carries every field of the group with the same clock, and the group with the highest clock wins whole. A field that
 * is in no group is a group of its own, named after the field.
 *
 * Goals are device-local, so they have no groups here. Changing this table (or the synced fields) needs a
 * `sync_schema_version` bump on both apps.
 */
const GROUPS: Readonly<Record<string, Readonly<Record<string, readonly string[]>>>> = {
  tasks: {
    when: ['bucket', 'due_date', 'due_time', 'all_day', 'recurrence_rule', 'recurrence_basis'],
    waiting: ['waiting_on', 'waiting_since', 'follow_up_date'],
    completion: ['is_completed', 'completed_at'],
    trash: ['is_trashed', 'trashed_at'],
    placement: ['area_id', 'project_id', 'section_id', 'parent_task_id'],
    myday: ['my_day_date', 'scheduled_start_min', 'scheduled_duration_min'],
  },
  projects: {
    status: ['status', 'due_date'],
  },
};

/** The group a field belongs to. A field in no group is its own group. */
export function getGroupName(entity: string, field: string): string {
  const groups = GROUPS[entity];
  if (!groups) return field;
  for (const [name, fields] of Object.entries(groups)) {
    if (fields.includes(field)) return name;
  }
  return field;
}

/** Every field that merges together with this one (the field itself if it is alone). */
export function getGroupFields(entity: string, field: string): readonly string[] {
  const groups = GROUPS[entity];
  if (!groups) return [field];
  for (const fields of Object.values(groups)) {
    if (fields.includes(field)) return fields;
  }
  return [field];
}

export function isGroupField(entity: string, field: string): boolean {
  const groups = GROUPS[entity];
  if (!groups) return false;
  return Object.values(groups).some((fields) => fields.includes(field));
}

/** The table, for tests that check it against the shared definition. */
export function allGroups(): Readonly<Record<string, Readonly<Record<string, readonly string[]>>>> {
  return GROUPS;
}
