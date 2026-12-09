import React from 'react';
import type { Milestone } from '@shared/types/index.js';
import { useToday } from '../../hooks/useToday.js';
import styles from './MilestonesBox.module.css';

/** The box shows this many, then how many more there are */
const MOST = 3;
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

const dayOf = (date: string): Date => {
  const [year, month, day] = date.slice(0, 10).split('-').map(Number);
  return new Date(year, month - 1, day);
};

/** "30 Nov" and "in 12 days", for a milestone seen on `today` */
export function milestoneWhen(due: string, today: string): { date: string; away: string; past: boolean } {
  const target = dayOf(due);
  const days = Math.round((target.getTime() - dayOf(today).getTime()) / 86400000);
  const year = target.getFullYear() === dayOf(today).getFullYear() ? '' : ` ${target.getFullYear()}`;
  const near: Record<number, string> = { [-1]: 'yesterday', 0: 'today', 1: 'tomorrow' };
  return {
    date: `${target.getDate()} ${MONTHS[target.getMonth()]}${year}`,
    away: near[days] ?? (days > 0 ? `in ${days} days` : `${-days} days ago`),
    past: days < 0,
  };
}

interface MilestonesBoxProps {
  milestones: Milestone[];
  onOpen: () => void;
}

/** A project's milestones that are still to be reached, soonest first. Nothing when there are none. */
export function MilestonesBox({ milestones, onOpen }: MilestonesBoxProps): React.ReactElement | null {
  const today = useToday();
  const open = milestones
    .filter((m) => m.is_completed === 0)
    .sort((a, b) => a.due_date.localeCompare(b.due_date));
  if (open.length === 0) return null;

  return (
    <ul className={styles.box} aria-label="Milestones">
      {open.slice(0, MOST).map((milestone) => {
        const when = milestoneWhen(milestone.due_date, today);
        return (
          <li key={milestone.id}>
            <button type="button" className={styles.line} onClick={onOpen} title={milestone.title}>
              <span className={when.past ? styles.datePast : styles.date}>{when.date}</span>
              <span className={styles.title}>{milestone.title}</span>
              <span className={styles.away}>{when.away}</span>
            </button>
          </li>
        );
      })}
      {open.length > MOST && (
        <li>
          <button type="button" className={styles.line} onClick={onOpen}>
            <span className={styles.more}>{open.length - MOST} more</span>
          </button>
        </li>
      )}
    </ul>
  );
}
