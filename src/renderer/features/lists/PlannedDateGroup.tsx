import React from 'react';
import { useDroppable } from '@dnd-kit/core';
import { format, parseISO } from 'date-fns';
import { addDaysISO } from '@shared/utils/date.js';
import type { PlannedGroup } from '../../hooks/usePlannedGroups.js';
import styles from './PlannedDateGroup.module.css';

export interface PlannedDateGroupProps {
  group: PlannedGroup;
  taskCount: number;
  isFirst?: boolean;
}

/** The two lines beside a group: a large day, span of days or month, and a small word under it. */
export function plannedDayLabel(group: PlannedGroup): { large: string; small: string } {
  if (group.kind === 'next-week') {
    const start = group.targetDropDateISO!;
    const end = addDaysISO(start, 6);
    return { large: `${format(parseISO(start), 'd')}–${format(parseISO(end), 'd')}`, small: 'Next week' };
  }
  if (group.kind === 'later') {
    const month = parseISO(`${group.key.slice('later:'.length)}-01`);
    const isThisYear = month.getFullYear() === new Date().getFullYear();
    return { large: format(month, 'MMM'), small: isThisYear ? 'Later' : format(month, 'yyyy') };
  }
  const day = parseISO(group.dateISO!);
  let small = format(day, 'EEE');
  if (group.kind === 'overdue') small = 'Overdue';
  if (group.kind === 'today') small = 'Today';
  return { large: format(day, 'd'), small };
}

export const PlannedDateGroup = React.memo(function PlannedDateGroup({
  group,
  taskCount,
  isFirst,
}: PlannedDateGroupProps): React.ReactElement {
  const isOverdue = group.kind === 'overdue';
  const isSpan = group.kind === 'next-week' || group.kind === 'later';
  const { large, small } = plannedDayLabel(group);

  const { setNodeRef, isOver } = useDroppable({
    id: `droppable-header-${group.kind}-${group.dateISO ?? group.label}`,
    data: {
      type: 'planned-group',
      targetDropDateISO: group.targetDropDateISO,
      kind: group.kind,
      groupKey: group.key,
    },
  });

  const isInvalidHover = isOver && isOverdue;
  const isValidHover = isOver && !isOverdue;

  return (
    <div
      className={`${styles.groupHeader} ${isFirst ? styles.firstHeader : ''}`}
      role="region"
      aria-label={`${group.label}, ${taskCount} task${taskCount === 1 ? '' : 's'}`}
    >
      <div
        ref={setNodeRef}
        className={`${styles.date} ${isSpan ? styles.span : ''} ${
          group.kind === 'today' ? styles.today : ''
        } ${isOverdue ? styles.overdue : ''} ${isValidHover ? styles.dropActive : ''} ${
          isInvalidHover ? styles.invalidDropActive : ''
        }`}
      >
        <span className={styles.large}>{large}</span>
        <span className={styles.small}>{small}</span>
      </div>
    </div>
  );
});

export default PlannedDateGroup;
