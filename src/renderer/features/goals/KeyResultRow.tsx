import React, { useState } from 'react';
import type { KeyResult, KRCheckIn } from '@shared/types/KeyResult.js';
import { ProgressMark } from '../../components/ProgressMark/ProgressMark.js';
import { ProjectMenuIcon } from '../projects/ProjectMenuIcons.js';
import { WorkPickerPopover } from './WorkPickerPopover.js';
import { KeyResultModal } from './KeyResultModal.js';
import { HabitWeek } from './HabitWeek.js';
import { ConfirmDialog } from '../../components/ConfirmDialog/ConfirmDialog.js';
import { DropdownMenu, type DropdownMenuItemConfig } from '../../components/primitives/DropdownMenu/DropdownMenu.js';
import { formatDueLabel } from '../tasks/due-label.js';
import { useOkrStore } from '../../stores/okrStore.js';
import { useTaskStore } from '../../stores/taskStore.js';
import { useProjectStore } from '../../stores/projectStore.js';
import { useOkrMetrics } from '../../hooks/useOkrMetrics.js';
import { useToday } from '../../hooks/useToday.js';
import styles from './KeyResultRow.module.css';

const STATUS_TEXT = { on_track: 'On track', at_risk: 'At risk', off_track: 'Off track' };

function Sparkline({ entries }: { entries: KRCheckIn[] }) {
  if (entries.length < 2) return null;
  // Chronological order: oldest to newest
  const sorted = [...entries].sort((a, b) => a.checked_in_on.localeCompare(b.checked_in_on));
  const values = sorted
    .map((e) => e.value)
    .filter((v): v is number => v !== null && typeof v === 'number' && !isNaN(v));
  if (values.length < 2) return null;
  const min = Math.min(...values);
  const max = Math.max(...values);
  const range = max - min || 1;
  const width = 120;
  const height = 24;
  const pad = 3;
  const points = values
    .map((v, i) => {
      const x = pad + (i / (values.length - 1)) * (width - pad * 2);
      const y = height - pad - ((v - min) / range) * (height - pad * 2);
      return `${x.toFixed(1)},${y.toFixed(1)}`;
    })
    .join(' ');

  return (
    <svg width={width} height={height} viewBox={`0 0 ${width} ${height}`} className={styles.sparkline}>
      <polyline
        fill="none"
        stroke="var(--accent)"
        strokeWidth="1.5"
        strokeLinecap="round"
        strokeLinejoin="round"
        points={points}
      />
    </svg>
  );
}

export interface KeyResultRowProps {
  keyResult: KeyResult;
}

export const KeyResultRow: React.FC<KeyResultRowProps> = ({ keyResult }) => {
  const [expanded, setExpanded] = useState(false);
  const [isEditing, setIsEditing] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [quickValue, setQuickValue] = useState('');

  const todayStr = useToday();
  const metrics = useOkrMetrics(todayStr);

  const updateKeyResult = useOkrStore((s) => s.updateKeyResult);
  const deleteKeyResult = useOkrStore((s) => s.deleteKeyResult);
  const recordCheckIns = useOkrStore((s) => s.recordCheckIns);
  const toggleHabitLog = useOkrStore((s) => s.toggleHabitLog);
  const checkInsByKeyResultId = useOkrStore((s) => s.checkInsByKeyResultId);
  const habitLogsByKeyResultId = useOkrStore((s) => s.habitLogsByKeyResultId);

  const updateTask = useTaskStore((s) => s.updateTask);
  const updateProject = useProjectStore((s) => s.updateProject);

  const progress = metrics.krProgressMap.get(keyResult.id) ?? 0;
  const workRollup = metrics.workRollups.get(keyResult.id);
  const habitStat = metrics.habitStatsMap.get(keyResult.id);

  const checkIns = checkInsByKeyResultId[keyResult.id] || [];
  const habitLogs = habitLogsByKeyResultId[keyResult.id] || [];
  const isGoalActive = useOkrStore(
    (s) => s.objectivesById[keyResult.objective_id]?.status === 'active'
  );
  const isHabitDoneToday = habitLogs.some((l) => l.log_date === todayStr);
  const unit = keyResult.unit ? ` ${keyResult.unit}` : '';
  const linkedTasks = workRollup?.tasks ?? [];
  const linkedProjects = workRollup?.projects ?? [];

  const handleToggleHabitToday = async (e: React.MouseEvent) => {
    e.stopPropagation();
    await toggleHabitLog(keyResult.id, todayStr);
  };

  const handleUnlinkTask = async (taskId: string) => {
    await updateTask({ id: taskId, key_result_id: null });
  };

  const handleUnlinkProject = async (projectId: string) => {
    await updateProject(projectId, { key_result_id: null });
  };


  const handleNumberKey = async (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'Escape' && quickValue !== '') {
      e.preventDefault();
      e.stopPropagation();
      setQuickValue('');
      return;
    }
    if (e.key !== 'Enter') return;
    e.preventDefault();
    const num = Number(quickValue);
    if (!isNaN(num) && quickValue.trim() !== '') {
      await recordCheckIns(
        [
          {
            keyResultId: keyResult.id,
            value: num,
            status: keyResult.status || 'on_track',
            note: null,
          },
        ],
        todayStr
      );
      setQuickValue('');
    }
  };

  const valueText = () => {
    if (keyResult.kind === 'metric') {
      return `${keyResult.current_value}${unit} now · from ${keyResult.start_value} to ${keyResult.target_value}`;
    }
    if (keyResult.kind === 'work') {
      const done = workRollup?.done ?? 0;
      const total = workRollup?.total ?? 0;
      return `${done} of ${total} ${total === 1 ? 'task' : 'tasks'} done`;
    }
    const streak = habitStat?.weekStreak ?? 0;
    const weekText = `${habitStat?.weekCount ?? 0} of ${keyResult.target_value} this week`;
    return streak > 0 ? `${weekText} · ${streak} week streak` : weekText;
  };

  const statusClass =
    keyResult.status === 'at_risk'
      ? styles.atRisk
      : keyResult.status === 'off_track'
        ? styles.offTrack
        : '';

  const menuItems: (DropdownMenuItemConfig | 'separator')[] = [
    {
      id: 'edit-kr',
      label: 'Edit',
      icon: <ProjectMenuIcon name="edit" />,
      onClick: () => setIsEditing(true),
    },
    {
      id: 'delete-kr',
      label: 'Delete',
      icon: <ProjectMenuIcon name="trash" />,
      danger: true,
      onClick: () => setConfirmDelete(true),
    },
  ];

  return (
    <div className={styles.krContainer}>
      <div
        className={`${styles.krHeader} ${expanded ? styles.open : ''}`}
        onClick={() => setExpanded(!expanded)}
      >
        <span className={styles.mark}>
          {keyResult.kind === 'habit' ? (
            <button
              type="button"
              className={`${styles.habitCheckBtn} ${isHabitDoneToday ? styles.habitChecked : ''}`}
              onClick={handleToggleHabitToday}
              disabled={!isGoalActive}
              title={isHabitDoneToday ? 'Completed today' : 'Mark completed today'}
              aria-label={`Done today: ${keyResult.title}`}
              aria-pressed={isHabitDoneToday}
            >
              {isHabitDoneToday && <ProjectMenuIcon name="check" />}
            </button>
          ) : (
            <ProgressMark progress={progress} />
          )}
        </span>

        <div className={styles.krInfo}>
          <span className={styles.title}>{keyResult.title}</span>
          <span className={styles.subtitle}>{valueText()}</span>
        </div>

        {/* A click in the menu must not also open the row */}
        <span className={styles.menu} onClick={(e) => e.stopPropagation()}>
          <DropdownMenu
            trigger={
              <button type="button" className={styles.menuTriggerBtn} aria-label="Key result options">
                <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                  <circle cx="12" cy="12" r="1" />
                  <circle cx="19" cy="12" r="1" />
                  <circle cx="5" cy="12" r="1" />
                </svg>
              </button>
            }
            items={menuItems}
          />
        </span>

        <span className={`${styles.status} ${statusClass}`}>
          {keyResult.status ? STATUS_TEXT[keyResult.status] : 'No check-in yet'}
        </span>
        <span className={styles.percent}>{progress}%</span>

        {/* Its click reaches the row, which opens and closes */}
        <button
          type="button"
          className={styles.chevron}
          aria-expanded={expanded}
          aria-label={`Details of ${keyResult.title}`}
        >
          <ProjectMenuIcon name={expanded ? 'down' : 'chevron'} />
        </button>
      </div>

      <div className={styles.expandedWrapper} data-collapsed={!expanded} aria-hidden={!expanded}>
        <div className={styles.expandedInner}>
          <div className={styles.expandedContent}>
            {keyResult.kind === 'habit' && (
              <HabitWeek
                keyResult={keyResult}
                today={todayStr}
                weekCount={habitStat?.weekCount ?? 0}
                weekStreak={habitStat?.weekStreak ?? 0}
                periodCount={habitStat?.periodCount ?? 0}
              />
            )}

            {keyResult.kind === 'metric' && (
              <section className={styles.numberSection}>
                <h3 className={styles.heading}>Update number</h3>
                <label className={styles.numberBox}>
                  <input
                    type="number"
                    className={styles.numberInput}
                    aria-label="Update number"
                    placeholder={String(keyResult.current_value)}
                    value={quickValue}
                    onChange={(e) => setQuickValue(e.target.value)}
                    onKeyDown={handleNumberKey}
                  />
                  {keyResult.unit && <span>{keyResult.unit}</span>}
                </label>
                {quickValue !== '' && (
                  <p className={styles.numberHint}>
                    Enter saves a check-in and keeps {STATUS_TEXT[keyResult.status || 'on_track']}
                    <span>Esc cancels</span>
                  </p>
                )}
              </section>
            )}

            <section className={styles.section}>
              <div className={styles.headingRow}>
                <h3 className={styles.heading}>Check-ins</h3>
                {checkIns.length >= 2 && <Sparkline entries={checkIns} />}
              </div>
              {checkIns.slice(0, 3).map((ci) => (
                <p key={ci.id} className={styles.checkIn}>
                  {[
                    formatDueLabel(ci.checked_in_on)?.label ?? ci.checked_in_on,
                    ci.value === null ? '' : `${ci.value}${unit}`,
                    STATUS_TEXT[ci.status],
                  ]
                    .filter(Boolean)
                    .join(' · ')}
                  {ci.note && <span className={styles.note}>{ci.note}</span>}
                </p>
              ))}
              {checkIns.length === 0 && <p className={styles.quiet}>No check-ins yet.</p>}
            </section>

            <section className={styles.section}>
              <h3 className={styles.heading}>
                {keyResult.kind === 'work' ? 'Linked work' : 'Supporting work'}
              </h3>

              {linkedProjects.map((p) => (
                <div key={p.id} className={styles.linkedRow}>
                  <span className={styles.linkedIcon}>
                    <ProjectMenuIcon name="folder" />
                  </span>
                  <span className={styles.linkedName}>{p.name}</span>
                  <span className={styles.linkedMeta}>Project</span>
                  <button
                    type="button"
                    className={styles.unlinkBtn}
                    onClick={() => handleUnlinkProject(p.id)}
                    title="Unlink project"
                    aria-label={`Unlink project ${p.name}`}
                  >
                    <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                      <line x1="18" y1="6" x2="6" y2="18" />
                      <line x1="6" y1="6" x2="18" y2="18" />
                    </svg>
                  </button>
                </div>
              ))}

              {linkedTasks.map((t) => {
                const isDone = Boolean(t.is_completed);
                return (
                  <div
                    key={t.id}
                    className={`${styles.linkedRow} ${isDone ? styles.linkedRowDone : ''}`}
                  >
                    <span className={styles.linkedIcon}>
                      <span className={`${styles.taskDot} ${isDone ? styles.taskDone : ''}`}>
                        {isDone && <ProjectMenuIcon name="check" />}
                      </span>
                    </span>
                    <span className={styles.linkedName}>{t.title}</span>
                    <button
                      type="button"
                      className={styles.unlinkBtn}
                      onClick={() => handleUnlinkTask(t.id)}
                      title="Unlink task"
                      aria-label={`Unlink task ${t.title}`}
                    >
                      <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                        <line x1="18" y1="6" x2="6" y2="18" />
                        <line x1="6" y1="6" x2="18" y2="18" />
                      </svg>
                    </button>
                  </div>
                );
              })}

              {linkedTasks.length === 0 && linkedProjects.length === 0 && (
                <p className={styles.quiet}>No linked tasks or projects yet.</p>
              )}

              <WorkPickerPopover
                keyResultId={keyResult.id}
                trigger={
                  <button type="button" className={styles.linkWorkBtn}>
                    Link work
                  </button>
                }
              />
            </section>
          </div>
        </div>
      </div>

      <ConfirmDialog
        open={confirmDelete}
        onOpenChange={setConfirmDelete}
        title="Delete this key result?"
        confirmLabel="Delete"
        onConfirm={() => void deleteKeyResult(keyResult.id)}
      >
        <p>
          <strong>{keyResult.title}</strong> and its{' '}
          {keyResult.kind === 'habit' ? 'ticked days' : 'check-ins'} will be deleted. Linked tasks and
          projects are kept.
        </p>
        <p>You can&apos;t undo this.</p>
      </ConfirmDialog>

      {/* Edit key result modal */}
      <KeyResultModal
        open={isEditing}
        onOpenChange={setIsEditing}
        objectiveId={keyResult.objective_id}
        initialKeyResult={keyResult}
        progress={progress}
        onSave={async (fields) => {
          await updateKeyResult(keyResult.id, fields);
          setIsEditing(false);
        }}
      />
    </div>
  );
};

export default KeyResultRow;
