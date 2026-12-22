const MONTHS = [
  'Jan',
  'Feb',
  'Mar',
  'Apr',
  'May',
  'Jun',
  'Jul',
  'Aug',
  'Sep',
  'Oct',
  'Nov',
  'Dec',
];

const WEEKDAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

export interface DueLabelResult {
  label: string;
  isOverdue: boolean;
}

/**
 * How many whole days a task is late: 0 when it is due today or later, 1 when it was due yesterday, and so on.
 * Counted on local calendar days, so it changes at the owner's midnight. A time of day does not matter here.
 */
export function daysLate(dueDate: string | null | undefined, now: Date = new Date()): number {
  if (!dueDate) return 0;
  const parts = dueDate.split('T')[0].split('-');
  if (parts.length !== 3) return 0;
  const year = parseInt(parts[0], 10);
  const month = parseInt(parts[1], 10) - 1;
  const day = parseInt(parts[2], 10);
  if (isNaN(year) || isNaN(month) || isNaN(day)) return 0;
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
  const due = new Date(year, month, day).getTime();
  const late = Math.round((today - due) / (1000 * 60 * 60 * 24));
  return late > 0 ? late : 0;
}

/** How strongly a late label is drawn: 1 day is quiet, 2 to 4 days amber, 5 days or more red. 0 = not late. */
export function lateLevel(days: number): 0 | 1 | 2 | 3 {
  if (days <= 0) return 0;
  if (days === 1) return 1;
  return days < 5 ? 2 : 3;
}

export function formatDueLabel(
  dueDate?: string | null,
  dueTime?: string | null,
  allDay?: number,
  now: Date = new Date(),
  /** Task rows name the days of the coming week: "Fri" */
  dayNames = false
): DueLabelResult | null {
  if (!dueDate) return null;

  let datePart = dueDate;
  let timeStr: string | null = null;

  if (dueDate.includes('T')) {
    const [d, t] = dueDate.split('T');
    datePart = d;
    if (!dueTime && t && allDay !== 1) {
      timeStr = t.slice(0, 5);
    }
  }

  if (dueTime && allDay !== 1) {
    timeStr = dueTime.slice(0, 5);
  }

  const parts = datePart.split('-');
  if (parts.length !== 3) return null;

  const targetYear = parseInt(parts[0], 10);
  const monthIndex = parseInt(parts[1], 10) - 1;
  const day = parseInt(parts[2], 10);

  if (isNaN(targetYear) || isNaN(monthIndex) || isNaN(day)) return null;

  const nowYear = now.getFullYear();
  const nowMonth = now.getMonth();
  const nowDate = now.getDate();

  const todayMidnight = new Date(nowYear, nowMonth, nowDate, 0, 0, 0, 0);
  const targetDateMidnight = new Date(targetYear, monthIndex, day, 0, 0, 0, 0);

  const diffMs = targetDateMidnight.getTime() - todayMidnight.getTime();
  const diffDays = Math.round(diffMs / (1000 * 60 * 60 * 24));

  let baseDateLabel: string;
  if (diffDays === 0) {
    baseDateLabel = 'Today';
  } else if (diffDays === 1) {
    baseDateLabel = 'Tomorrow';
  } else if (diffDays === -1) {
    baseDateLabel = 'Yesterday';
  } else if (dayNames && diffDays > 1 && diffDays < 7) {
    baseDateLabel = WEEKDAYS[targetDateMidnight.getDay()];
  } else if (targetYear === nowYear) {
    baseDateLabel = `${day} ${MONTHS[monthIndex]}`;
  } else {
    baseDateLabel = `${day} ${MONTHS[monthIndex]} ${targetYear}`;
  }

  let formattedTime: string | null = null;
  let isOverdue = false;

  if (timeStr && allDay !== 1) {
    const timeMatch = timeStr.match(/^(\d{1,2}):(\d{2})/);
    if (timeMatch) {
      const hours = parseInt(timeMatch[1], 10);
      const minutes = timeMatch[2];
      const ampm = hours >= 12 ? 'PM' : 'AM';
      const hours12 = hours % 12 || 12;
      formattedTime = `${hours12}:${minutes} ${ampm}`;

      const targetDateTime = new Date(targetYear, monthIndex, day, hours, parseInt(minutes, 10), 0, 0);
      isOverdue = targetDateTime.getTime() < now.getTime();
    }
  } else {
    isOverdue = targetDateMidnight.getTime() < todayMidnight.getTime();
  }

  const finalLabel = formattedTime ? `${baseDateLabel}, ${formattedTime}` : baseDateLabel;

  return {
    label: finalLabel,
    isOverdue,
  };
}
