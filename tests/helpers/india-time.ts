/**
 * Puts a test in India (UTC+5:30) at a chosen moment, where a calendar day taken from
 * `toISOString()` is wrong: local midnight is still the previous day in UTC.
 */
import { vi } from 'vitest';

/** 10:00 on Wednesday 25 November 2026 in India. The UTC date is also the 25th. */
export const MID_MORNING = '2026-11-25T04:30:00.000Z';
/** 02:00 on 25 November in India, which is still 24 November in UTC. */
export const JUST_AFTER_MIDNIGHT = '2026-11-24T20:30:00.000Z';
export const TODAY = '2026-11-25';

const originalTimeZone = process.env.TZ;

export function useIndiaTime(at: string, options: { timers?: boolean } = {}): void {
  process.env.TZ = 'Asia/Kolkata';
  vi.useFakeTimers({
    toFake: options.timers ? ['Date', 'setTimeout', 'clearTimeout'] : ['Date'],
  });
  vi.setSystemTime(new Date(at));
}

export function restoreTime(): void {
  vi.useRealTimers();
  if (originalTimeZone === undefined) delete process.env.TZ;
  else process.env.TZ = originalTimeZone;
}
