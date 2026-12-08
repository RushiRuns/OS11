import { currentQuarter, quarterRange } from '@shared/utils/okr.js';
import type { ObjectivePeriodKind } from '@shared/types/index.js';

export type PeriodChoice = 'this_quarter' | 'next_quarter' | 'custom';

/** This quarter and the one after it */
export function quarterChoices(today: string) {
  const current = currentQuarter(today);
  const quarter = ((current.quarter % 4) + 1) as 1 | 2 | 3 | 4;
  const year = current.quarter === 4 ? current.year + 1 : current.year;
  return {
    current,
    next: { label: `Q${quarter} ${year}`, ...quarterRange(year, quarter) },
  };
}

/** Which row of the period list these dates belong to */
export function periodChoice(
  today: string,
  start: string,
  end: string,
  kind: ObjectivePeriodKind
): PeriodChoice {
  if (kind !== 'quarter') return 'custom';
  const { current, next } = quarterChoices(today);
  if (start === current.start && end === current.end) return 'this_quarter';
  if (start === next.start && end === next.end) return 'next_quarter';
  return 'custom';
}
