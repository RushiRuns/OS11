/** "15:30" or "15:30:00" as "3:30 PM". */
export function formatTime(time: string): string {
  const [h, m] = time.split(':').map(Number);
  return `${h % 12 || 12}:${String(m).padStart(2, '0')} ${h < 12 ? 'AM' : 'PM'}`;
}

/** What someone types for a time ("9", "930", "9:15pm", "17:30") as "HH:MM", or null. */
export function parseTime(text: string): string | null {
  const match = /^(\d{1,2})(?::?(\d{2}))?(a|p|am|pm)?$/.exec(text.toLowerCase().replace(/[\s.]/g, ''));
  if (!match) return null;
  let hours = Number(match[1]);
  const minutes = Number(match[2] ?? 0);
  const half = match[3]?.[0];
  if (minutes > 59 || hours > 23 || (half && (hours < 1 || hours > 12))) return null;
  if (half) hours = (hours % 12) + (half === 'p' ? 12 : 0);
  return `${String(hours).padStart(2, '0')}:${String(minutes).padStart(2, '0')}`;
}

export const HALF_HOURS = Array.from(
  { length: 48 },
  (_, i) => `${String(Math.floor(i / 2)).padStart(2, '0')}:${i % 2 ? '30' : '00'}`
);
