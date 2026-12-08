import React from 'react';
import type { Objective } from '@shared/types/index.js';
import { ProgressMark } from '../../components/ProgressMark/ProgressMark.js';
import { ProjectMenuIcon } from '../projects/ProjectMenuIcons.js';
import { DropdownMenu, type DropdownMenuItemConfig } from '../../components/primitives/DropdownMenu/DropdownMenu.js';
import { useOkrStore } from '../../stores/okrStore.js';
import { useOkrMetrics } from '../../hooks/useOkrMetrics.js';
import { useToday } from '../../hooks/useToday.js';
import { formatDueLabel } from '../tasks/due-label.js';
import { currentQuarter } from '@shared/utils/okr.js';
import styles from './GoalRow.module.css';

export interface GoalRowProps {
  objective: Objective;
  onClick: () => void;
  onCheckInClick: () => void;
}

export const GoalRow: React.FC<GoalRowProps> = ({
  objective,
  onClick,
  onCheckInClick,
}) => {
  const todayStr = useToday();
  const metrics = useOkrMetrics(todayStr);

  const updateObjective = useOkrStore((s) => s.updateObjective);
  const deleteObjective = useOkrStore((s) => s.deleteObjective);
  const keyResultsById = useOkrStore((s) => s.keyResultsById);

  const keyResults = Object.values(keyResultsById).filter(
    (kr) => kr.objective_id === objective.id
  );

  const progress = metrics.objectiveProgressMap.get(objective.id) ?? 0;
  const state = metrics.objectiveStateMap.get(objective.id);
  const due = metrics.objectiveDueMap.get(objective.id);

  const isCompleted = objective.status === 'completed';
  const isPast = isCompleted || objective.status === 'archived';
  const isDueOrOverdue = due?.isDue || due?.isOverdue;

  const handleStatusChange = async (newStatus: Objective['status']) => {
    await updateObjective(objective.id, { status: newStatus });
  };

  const handleDelete = async () => {
    if (window.confirm(`Delete goal "${objective.title}"?`)) {
      await deleteObjective(objective.id);
    }
  };

  const menuItems: (DropdownMenuItemConfig | 'separator')[] = [
    {
      id: 'toggle-complete',
      label: isCompleted ? 'Reopen goal' : 'Mark completed',
      icon: <ProjectMenuIcon name="done" />,
      onClick: () => handleStatusChange(isCompleted ? 'active' : 'completed'),
    },
    {
      id: 'toggle-pause',
      label: objective.status === 'paused' ? 'Resume goal' : 'Pause goal',
      icon: <ProjectMenuIcon name={objective.status === 'paused' ? 'play' : 'pause'} />,
      onClick: () =>
        handleStatusChange(objective.status === 'paused' ? 'active' : 'paused'),
    },
    {
      id: 'toggle-archive',
      label: objective.status === 'archived' ? 'Unarchive goal' : 'Archive goal',
      icon: <ProjectMenuIcon name="archive" />,
      onClick: () =>
        handleStatusChange(objective.status === 'archived' ? 'active' : 'archived'),
    },
    'separator',
    {
      id: 'delete-goal',
      label: 'Delete goal',
      icon: <ProjectMenuIcon name="trash" />,
      danger: true,
      onClick: handleDelete,
    },
  ];

  const renderState = () => {
    // A finished or archived goal has nothing left to warn about
    if (!state || isPast) return <span />;
    let className = styles.state;
    let label = '';

    switch (state) {
      case 'overdue':
        className += ` ${styles.stateDanger}`;
        label = `Overdue by ${due?.daysOverdue || 1}d`;
        break;
      case 'due':
        label = 'Check-in due';
        break;
      case 'off_track':
        className += ` ${styles.stateDanger}`;
        label = 'Off track';
        break;
      case 'at_risk':
        label = 'At risk';
        break;
      case 'behind_pace':
        label = 'Behind pace';
        break;
      case 'paused':
        className += ` ${styles.stateQuiet}`;
        label = 'Paused';
        break;
      case 'ended':
        className += ` ${styles.stateQuiet}`;
        label = 'Period ended';
        break;
    }

    return <span className={className}>{label}</span>;
  };

  const period =
    objective.period_kind === 'quarter'
      ? currentQuarter(objective.period_start).label
      : `${formatDueLabel(objective.period_start)?.label ?? objective.period_start} to ${formatDueLabel(objective.period_end)?.label ?? objective.period_end}`;

  const cadence =
    objective.cadence === 'daily'
      ? 'Check in daily'
      : objective.cadence === 'weekly'
        ? 'Check in weekly'
        : objective.cadence === 'biweekly'
          ? 'Check in every 2 weeks'
          : 'Check in monthly';

  const details = [
    `${keyResults.length} ${keyResults.length === 1 ? 'key result' : 'key results'}`,
    period,
    // Only a running goal asks for check-ins
    ...(objective.status === 'active' ? [cadence] : []),
  ].join(' · ');

  return (
    <div className={`${styles.goalRow} ${isPast ? styles.past : ''}`} onClick={onClick}>
      <ProgressMark progress={progress} className={styles.mark} />

      <div className={styles.info}>
        <span className={styles.title}>{objective.title}</span>
        <span className={styles.details}>{details}</span>
      </div>

      {renderState()}

      <span className={styles.checkInSlot}>
        {objective.status === 'active' && keyResults.length > 0 && (
          <button
            type="button"
            className={`${styles.checkInBtn} ${isDueOrOverdue ? styles.checkInDue : ''}`}
            onClick={(e) => {
              e.stopPropagation();
              onCheckInClick();
            }}
          >
            Check in
          </button>
        )}
      </span>

      <span className={styles.percent}>{progress}%</span>

      <span className={styles.menuSlot} onClick={(e) => e.stopPropagation()}>
        <DropdownMenu
          className={styles.menu}
          trigger={
            <button type="button" className={styles.menuTriggerBtn} aria-label="Goal options">
              <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
                <circle cx="12" cy="12" r="1" />
                <circle cx="19" cy="12" r="1" />
                <circle cx="5" cy="12" r="1" />
              </svg>
            </button>
          }
          items={menuItems}
        />
      </span>
    </div>
  );
};

export default GoalRow;
