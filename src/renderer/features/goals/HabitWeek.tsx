import React from 'react';
import type { KeyResult, Objective } from '@shared/types/index.js';
import { ProjectMenuIcon } from '../projects/ProjectMenuIcons.js';
import { useOkrStore } from '../../stores/okrStore.js';
import { addDays } from '@shared/utils/okr.js';
import styles from './HabitWeek.module.css';

const SHORT = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
const LONG = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'];

export interface WeekDay {
  date: string;
  short: string;
  long: string;
  dayOfMonth: number;
}

/** The week that holds `today`, Monday first, which is how the habit counts weeks */
export function habitWeek(today: string): WeekDay[] {
  const [year, month, day] = today.split('-').map(Number);
  const sinceMonday = (new Date(year, month - 1, day).getDay() + 6) % 7;
  const monday = addDays(today, -sinceMonday);
  return SHORT.map((short, i) => {
    const date = addDays(monday, i);
    return { date, short, long: LONG[i], dayOfMonth: Number(date.slice(8)) };
  });
}

/** "1 week streak · 8 days this quarter" */
export function habitSummary(
  streak: number,
  days: number,
  objective: Pick<Objective, 'period_kind' | 'period_start' | 'period_end'> | undefined,
  today: string
): string {
  const thisQuarter =
    objective?.period_kind === 'quarter' &&
    today >= objective.period_start &&
    today <= objective.period_end;
  const count = `${days} ${days === 1 ? 'day' : 'days'} ${thisQuarter ? 'this quarter' : 'in this period'}`;
  return streak > 0 ? `${streak} week streak · ${count}` : count;
}

export interface HabitWeekProps {
  keyResult: KeyResult;
  today: string;
  weekCount: number;
  weekStreak: number;
  periodCount: number;
}

export const HabitWeek: React.FC<HabitWeekProps> = ({
  keyResult,
  today,
  weekCount,
  weekStreak,
  periodCount,
}) => {
  const objective = useOkrStore((s) => s.objectivesById[keyResult.objective_id]);
  const logs = useOkrStore((s) => s.habitLogsByKeyResultId[keyResult.id]);
  const toggleHabitLog = useOkrStore((s) => s.toggleHabitLog);

  const done = new Set((logs ?? []).map((l) => l.log_date));
  // A coming day, a day outside the period, and a goal that is not running take no ticks
  const canTick = (date: string) =>
    objective?.status === 'active' &&
    date <= today &&
    date >= objective.period_start &&
    date <= objective.period_end;

  return (
    <section className={styles.week} aria-label="This week">
      <div className={styles.top}>
        <p className={styles.count}>
          <strong>{weekCount}</strong> of {keyResult.target_value} days this week
        </p>
        <button
          type="button"
          className={styles.todayBtn}
          aria-pressed={done.has(today)}
          disabled={!canTick(today)}
          onClick={() => toggleHabitLog(keyResult.id, today)}
        >
          {done.has(today) && <ProjectMenuIcon name="check" />}
          Done today
        </button>
      </div>

      <div className={styles.days}>
        {habitWeek(today).map((d) => (
          <div key={d.date} className={styles.day}>
            <span className={d.date === today ? styles.todayName : styles.dayName} aria-hidden="true">
              {d.date === today ? 'Today' : d.short}
            </span>
            <button
              type="button"
              className={`${styles.box} ${d.date === today ? styles.boxToday : ''}`}
              aria-label={`${d.long} ${d.dayOfMonth}`}
              aria-pressed={done.has(d.date)}
              disabled={!canTick(d.date)}
              onClick={() => toggleHabitLog(keyResult.id, d.date)}
            >
              {done.has(d.date) ? <ProjectMenuIcon name="check" /> : d.dayOfMonth}
            </button>
          </div>
        ))}
      </div>

      <p className={styles.summary}>
        {habitSummary(weekStreak, periodCount, objective, today)}
      </p>
    </section>
  );
};
