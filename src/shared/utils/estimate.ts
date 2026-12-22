/** The longest estimate the app accepts: 24 hours */
export const MAX_ESTIMATE_MINUTES = 24 * 60;

/** The quick choices, in minutes */
export const ESTIMATE_PRESETS: readonly number[] = [15, 30, 45, 60, 90, 120];

/** 45 -> "45m", 60 -> "1h", 90 -> "1h 30m". Nothing for no estimate. */
export function formatEstimate(minutes: number | null | undefined): string {
  if (!minutes || minutes <= 0) return '';
  const total = Math.round(minutes);
  const hours = Math.floor(total / 60);
  const rest = total % 60;
  if (hours === 0) return `${rest}m`;
  return rest === 0 ? `${hours}h` : `${hours}h ${rest}m`;
}

/**
 * Reads what a person typed as a number of minutes: "45", "45m", "1h", "1.5h", "1h 30m", "1:30", "90 min".
 * A bare number is minutes. Returns null for an empty or unreadable text, so the caller can tell "no estimate"
 * (empty) from "not understood" with `text.trim() === ''`.
 */
export function parseEstimate(text: string): number | null {
  const source = text.trim().toLowerCase();
  if (!source) return null;

  let minutes: number | null = null;

  const clock = source.match(/^(\d{1,2}):(\d{2})$/);
  if (clock) {
    minutes = Number(clock[1]) * 60 + Number(clock[2]);
  } else {
    const bare = source.match(/^(\d+(?:[.,]\d+)?)$/);
    if (bare) {
      minutes = Number(bare[1].replace(',', '.'));
    } else {
      const parts = source.match(/^(?:(\d+(?:[.,]\d+)?)\s*(?:h|hr|hrs|hour|hours))?\s*(?:(\d+(?:[.,]\d+)?)\s*(?:m|min|mins|minute|minutes))?$/);
      if (parts && (parts[1] || parts[2])) {
        const hours = parts[1] ? Number(parts[1].replace(',', '.')) : 0;
        const mins = parts[2] ? Number(parts[2].replace(',', '.')) : 0;
        minutes = hours * 60 + mins;
      }
    }
  }

  if (minutes === null || !Number.isFinite(minutes)) return null;
  const whole = Math.round(minutes);
  if (whole < 1 || whole > MAX_ESTIMATE_MINUTES) return null;
  return whole;
}

/** The estimates of these tasks added up; a task without one counts for nothing */
export function sumEstimates(tasks: ReadonlyArray<{ estimated_minutes?: number | null }>): number {
  let total = 0;
  for (const task of tasks) total += task.estimated_minutes && task.estimated_minutes > 0 ? task.estimated_minutes : 0;
  return total;
}
