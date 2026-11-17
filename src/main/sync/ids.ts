import { v5 as uuidv5 } from 'uuid';

/**
 * Ids that must be byte-identical on the desktop and on the Android app (Android SCHEMA.md, "Deterministic IDs";
 * ADR-0011 item 7). If they differ, the first sync creates duplicates. The Android side is
 * `domain/.../id/IdGenerator.kt` (`DeterministicIds`).
 *
 * Changing any of these needs a `sync_schema_version` bump on both apps.
 */

/** UUID v5 namespace for ids derived from other ids (this is the RFC 4122 DNS namespace, as on Android). */
export const OS11_NAMESPACE = '6ba7b810-9dad-11d1-80b4-00c04fd430c8';

/** The one default workspace. A literal, not a UUID: nothing may assume that every id is a UUID. */
export const DEFAULT_WORKSPACE_ID = 'ws_default';

/** The default area ("Personal"). Can be renamed, never deleted. */
export const DEFAULT_AREA_ID = 'area_default';

const DATE_ONLY = /^\d{4}-\d{2}-\d{2}$/;

/**
 * The id of the next occurrence of a recurring task: `uuidv5(OS11_NAMESPACE, "occurrence:" + sourceTaskId + ":" +
 * occurrenceDate)`. If the phone and the desktop both complete the same recurring task before they sync, both create
 * the next occurrence with this same id, so the two creates merge into one row instead of two.
 *
 * @param sourceTaskId the task that was completed
 * @param occurrenceDate the due date of the new occurrence, `YYYY-MM-DD` (what the new task's `due_date` is)
 */
export function recurringOccurrenceId(sourceTaskId: string, occurrenceDate: string): string {
  if (!sourceTaskId) {
    throw new Error('recurringOccurrenceId needs the id of the completed task');
  }
  if (!DATE_ONLY.test(occurrenceDate)) {
    throw new Error(`recurringOccurrenceId needs a YYYY-MM-DD date, got "${occurrenceDate}"`);
  }
  return uuidv5(`occurrence:${sourceTaskId}:${occurrenceDate}`, OS11_NAMESPACE);
}
