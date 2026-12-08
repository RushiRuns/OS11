import { parseISO, format } from 'date-fns';
import { toISODateOnly, addDaysISO, getEndOfWeek, formatForDisplay } from '@shared/utils/date.js';
import type { PlannedGroup } from '../../hooks/usePlannedGroups.js';

/**
 * Adds today, tomorrow and the rest of this week where they have no tasks, so that free days show.
 * With nothing planned at all there is nothing to add them to.
 */
export function withEmptyDays(groups: PlannedGroup[], today: string): PlannedGroup[] {
  if (groups.length === 0) return groups;

  const todayStr = toISODateOnly(today);
  const tomorrowStr = addDaysISO(todayStr, 1);
  const weekEndStr = format(getEndOfWeek(parseISO(todayStr)), 'yyyy-MM-dd');
  const days = [todayStr, tomorrowStr];
  for (let day = addDaysISO(tomorrowStr, 1); day <= weekEndStr; day = addDaysISO(day, 1)) {
    days.push(day);
  }

  const dayGroups = days.map((dateStr): PlannedGroup => {
    const existing = groups.find((g) => g.kind !== 'overdue' && g.dateISO === dateStr);
    if (existing) return existing;
    const empty = { dateISO: dateStr, taskIds: [], targetDropDateISO: dateStr };
    if (dateStr === todayStr) return { ...empty, key: 'today', kind: 'today', label: 'Today' };
    if (dateStr === tomorrowStr) {
      return { ...empty, key: 'tomorrow', kind: 'tomorrow', label: 'Tomorrow' };
    }
    return {
      ...empty,
      key: `this-week:${dateStr}`,
      kind: 'this-week',
      label: formatForDisplay(dateStr),
    };
  });

  return [
    ...groups.filter((g) => g.kind === 'overdue'),
    ...dayGroups,
    ...groups.filter((g) => g.kind === 'next-week' || g.kind === 'later'),
  ];
}
