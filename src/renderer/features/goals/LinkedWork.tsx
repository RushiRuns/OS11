import React from 'react';
import type { Project, Task } from '@shared/types/index.js';
import { localDayOfTimestamp } from '@shared/utils/date.js';
import { EmptyState } from '../../components/EmptyState/EmptyState.js';
import { ProgressMark } from '../../components/ProgressMark/ProgressMark.js';
import { ProjectMenuIcon } from '../projects/ProjectMenuIcons.js';
import { formatDueLabel } from '../tasks/due-label.js';
import { useTaskStore } from '../../stores/taskStore.js';
import { useProjectStore } from '../../stores/projectStore.js';
import { dayText } from './GoalRow.js';
import { WorkPickerPopover } from './WorkPickerPopover.js';
import styles from './LinkedWork.module.css';

const many = (n: number, word: string) => `${n} ${word}${n === 1 ? '' : 's'}`;

/** "1 project and 2 tasks" */
export function linkedCountText(projects: number, tasks: number): string {
  return [projects > 0 ? many(projects, 'project') : '', tasks > 0 ? many(tasks, 'task') : '']
    .filter(Boolean)
    .join(' and ');
}

/** "Project · 3 of 14 done" */
export function projectText(done: number, total: number): string {
  return total === 0 ? 'Project' : `Project · ${done} of ${total} done`;
}

/** What a linked task says on its right: when it is due, or when it was done */
export function linkedTaskText(
  task: Pick<Task, 'is_completed' | 'completed_at' | 'due_date'>,
  today: string
): string {
  if (task.is_completed) {
    return task.completed_at
      ? `Done ${dayText(localDayOfTimestamp(task.completed_at), today)}`
      : 'Done';
  }
  const [year, month, day] = today.split('-').map(Number);
  const due = formatDueLabel(task.due_date, null, 1, new Date(year, month - 1, day));
  return due?.label ?? '';
}

export interface LinkedWorkProps {
  keyResultId: string;
  title: string;
  /** A work key result is measured by this list, so it gets the whole width */
  wide: boolean;
  /** Linked tasks, and the tasks of linked projects */
  tasks: Task[];
  projects: Project[];
  today: string;
}

const Cross = () => (
  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
    <path d="M6 6l12 12M18 6 6 18" />
  </svg>
);

export const LinkedWork: React.FC<LinkedWorkProps> = ({
  keyResultId,
  title,
  wide,
  tasks,
  projects,
  today,
}) => {
  const updateTask = useTaskStore((s) => s.updateTask);
  const updateProject = useProjectStore((s) => s.updateProject);

  // A linked project speaks for its own tasks, so only tasks linked by themselves are listed
  const ownTasks = tasks.filter((t) => t.key_result_id === keyResultId);
  const isEmpty = projects.length === 0 && ownTasks.length === 0;

  const picker = (className: string) => (
    <WorkPickerPopover
      keyResultId={keyResultId}
      align={wide && !isEmpty ? 'end' : 'center'}
      trigger={
        <button type="button" className={className}>
          Link work
        </button>
      }
    />
  );

  if (wide && isEmpty) {
    return (
      <section className={styles.wide} aria-label={title}>
        <EmptyState
          className={styles.empty}
          icon={
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
              <path d="M10 13a5 5 0 0 0 7.5.5l3-3a5 5 0 0 0-7-7l-1.7 1.7M14 11a5 5 0 0 0-7.5-.5l-3 3a5 5 0 0 0 7 7l1.7-1.7" />
            </svg>
          }
          title="No work linked yet"
          description="Link a project or some tasks. Finishing them moves this key result."
          action={picker(styles.emptyButton)}
        />
      </section>
    );
  }

  return (
    <section className={wide ? styles.wide : styles.column} aria-label={title}>
      <div className={styles.headingRow}>
        <h3 className={styles.heading}>{title}</h3>
        <span className={styles.count}>{linkedCountText(projects.length, ownTasks.length)}</span>
        {picker(styles.linkButton)}
      </div>

      {projects.map((p) => {
        const own = tasks.filter((t) => t.project_id === p.id);
        const done = own.filter((t) => t.is_completed).length;
        const percent = own.length ? Math.round((done / own.length) * 100) : 0;
        return (
          <div key={p.id} className={styles.row}>
            <span className={styles.icon}>
              <ProgressMark progress={p.status === 'completed' ? 100 : percent} />
            </span>
            <span className={styles.name}>{p.name}</span>
            <span className={styles.meta}>{projectText(done, own.length)}</span>
            <button
              type="button"
              className={styles.unlink}
              onClick={() => updateProject(p.id, { key_result_id: null })}
              title="Unlink project"
              aria-label={`Unlink project ${p.name}`}
            >
              <Cross />
            </button>
          </div>
        );
      })}

      {ownTasks.map((t) => {
        const isDone = Boolean(t.is_completed);
        return (
          <div key={t.id} className={`${styles.row} ${isDone ? styles.done : ''}`}>
            <span className={styles.icon}>
              <span className={styles.dot}>{isDone && <ProjectMenuIcon name="check" />}</span>
            </span>
            <span className={styles.name}>{t.title}</span>
            <span className={styles.meta}>{linkedTaskText(t, today)}</span>
            <button
              type="button"
              className={styles.unlink}
              onClick={() => updateTask({ id: t.id, key_result_id: null })}
              title="Unlink task"
              aria-label={`Unlink task ${t.title}`}
            >
              <Cross />
            </button>
          </div>
        );
      })}

      {isEmpty && <p className={styles.quiet}>No linked tasks or projects yet.</p>}
    </section>
  );
};

export default LinkedWork;
