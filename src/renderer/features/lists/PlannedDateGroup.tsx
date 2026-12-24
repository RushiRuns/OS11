import React from 'react';
import { useDroppable } from '@dnd-kit/core';
import { format, parseISO } from 'date-fns';
import { addDaysISO } from '@shared/utils/date.js';
import type { PlannedGroup } from '../../hooks/usePlannedGroups.js';
import { areaLook, type AreaLook, type DragZone } from '../tasks/dragRules.js';
import { useDragUiStore, type DragUiState } from '../../stores/dragUiStore.js';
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

/**
 * The look of one day while a task is carried: the day under the pointer is clear, the others are dim.
 * Overdue takes no task, so it is dim whenever the main view is, and is never the clear day.
 */
export function plannedGroupLook(
  zone: DragZone,
  hoveredKey: string | null,
  group: Pick<PlannedGroup, 'kind' | 'key'>
): AreaLook {
  return areaLook(zone, hoveredKey, group.kind === 'overdue' ? null : group.key);
}

/** The look of a day's heading and rows for what the drag store holds. A time block carried has no dark layer. */
export function plannedGroupLookIn(
  state: Pick<DragUiState, 'kind' | 'zone' | 'overGroupKey'>,
  group: Pick<PlannedGroup, 'kind' | 'key'>
): AreaLook {
  return plannedGroupLook(state.kind === 'block' ? 'none' : state.zone, state.overGroupKey, group);
}

/** The look of a day's heading and rows now. A word, so only a day whose look changes draws again. */
export function usePlannedGroupLook(group: Pick<PlannedGroup, 'kind' | 'key'>): AreaLook {
  return useDragUiStore((state) => plannedGroupLookIn(state, group));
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

  // A day with nothing on it is one short line. Its words take a dropped task, in a box shaped like a
  // task row: the drag picks the nearest centre, and a box from edge to edge would win over the rows.
  const isEmpty = group.taskIds.length === 0;

  return (
    <div
      className={`${styles.groupHeader} ${isFirst ? styles.firstHeader : ''} ${
        isEmpty ? styles.emptyDay : ''
      }`}
      role="region"
      aria-label={`${group.label}, ${taskCount} task${taskCount === 1 ? '' : 's'}`}
    >
      <div
        ref={isEmpty ? undefined : setNodeRef}
        className={`${styles.date} ${isSpan ? styles.span : ''} ${
          group.kind === 'today' ? styles.today : ''
        } ${isOverdue ? styles.overdue : ''} ${isValidHover && !isEmpty ? styles.dropActive : ''} ${
          isInvalidHover ? styles.invalidDropActive : ''
        }`}
      >
        <span className={styles.large}>{large}</span>
        <span className={styles.small}>{small}</span>
      </div>
      {isEmpty && (
        <div ref={setNodeRef} className={`${styles.nothing} ${isValidHover ? styles.dropActive : ''}`}>
          Nothing planned
        </div>
      )}
    </div>
  );
});

export default PlannedDateGroup;
