import React, { useMemo, useState } from 'react';
import { Popover } from '../../components/Popover/Popover.js';
import { useTaskStore } from '../../stores/taskStore.js';
import { useToday } from '../../hooks/useToday.js';
import { ProjectMenuIcon } from '../projects/ProjectMenuIcons.js';
import { Tomato } from './Tomato.js';
import styles from './PomodoroView.module.css';
import { shownTasks } from '@shared/utils/repeat-time.js';
import { isInMyDay } from '../lists/my-day.js';

const MOST_RESULTS = 50;

export interface TaskPickerProps {
  taskId: string | null;
  title: string | null;
  onChoose: (taskId: string | null) => void;
}

export function TaskPicker({ taskId, title, onChoose }: TaskPickerProps): React.ReactElement {
  const tasksById = useTaskStore((state) => state.tasksById);
  const loadTasks = useTaskStore((state) => state.loadTasks);
  const showDueToday = useTaskStore((state) => state.showDueTodayInMyDay);
  const today = useToday();
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');
  const [active, setActive] = useState(0);

  const sought = query.trim().toLowerCase();

  // My Day until something is typed, then every unfinished task
  const tasks = useMemo(() => {
    const unfinished = shownTasks(tasksById)
      .filter((t) => !t.completed_at && !t.is_trashed)
      .sort((a, b) => a.sort_order - b.sort_order);
    return sought
      ? unfinished.filter((t) => t.title.toLowerCase().includes(sought)).slice(0, MOST_RESULTS)
      : unfinished.filter((t) => t.my_day_date === today || isInMyDay(t, today, showDueToday));
  }, [tasksById, sought, today, showDueToday]);

  // The row after the last task is "No task"
  const choices: (string | null)[] = [...tasks.map((t) => t.id), null];
  const highlighted = Math.min(active, choices.length - 1);
  const count = taskId ? (tasksById[taskId]?.pomodoro_count ?? 0) : 0;

  const handleOpenChange = (next: boolean) => {
    if (next) {
      setQuery('');
      setActive(Math.max(0, tasks.findIndex((t) => t.id === taskId)));
      void loadTasks();
    }
    setOpen(next);
  };

  const choose = (id: string | null) => {
    onChoose(id);
    setOpen(false);
  };

  const handleKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      e.preventDefault();
      const step = e.key === 'ArrowDown' ? 1 : -1;
      setActive((highlighted + step + choices.length) % choices.length);
    } else if (e.key === 'Enter') {
      e.preventDefault();
      choose(choices[highlighted] ?? null);
    }
  };

  const option = (id: string | null, index: number, name: string, minutes?: number | null) => (
    <button
      key={id ?? 'none'}
      type="button"
      role="option"
      aria-selected={id !== null && id === taskId}
      className={`${styles.option} ${index === highlighted ? styles.optionActive : ''}`}
      onMouseEnter={() => setActive(index)}
      onClick={() => choose(id)}
    >
      <span className={styles.optionTick}>
        {id !== null && id === taskId && <ProjectMenuIcon name="check" />}
      </span>
      <span className={styles.optionName}>{name}</span>
      {minutes ? <span className={styles.optionNote}>{minutes} min</span> : null}
    </button>
  );

  return (
    <Popover
      open={open}
      onOpenChange={handleOpenChange}
      showArrow={false}
      className={styles.pickerPanel}
      trigger={
        <button type="button" className={styles.field} aria-label="Choose a task">
          <ProjectMenuIcon name="target" />
          <span className={title ? styles.fieldName : styles.fieldEmpty}>
            {title ?? 'Choose a task'}
          </span>
          {count > 0 && (
            <span className={styles.fieldCount} title="Focus intervals on this task">
              <Tomato share={1} className={styles.tomatoTiny} />
              {count}
            </span>
          )}
          <ProjectMenuIcon name="down" />
        </button>
      }
    >
      <div className={styles.search}>
        <svg
          width="13"
          height="13"
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="1.8"
          strokeLinecap="round"
          aria-hidden="true"
        >
          <path d="M11 4a7 7 0 1 0 0 14 7 7 0 0 0 0-14zM20 20l-4-4" />
        </svg>
        <input
          type="text"
          className={styles.searchInput}
          placeholder="Search tasks"
          aria-label="Search tasks"
          value={query}
          onChange={(e) => {
            setQuery(e.target.value);
            setActive(0);
          }}
          onKeyDown={handleKeyDown}
        />
      </div>
      <p className={styles.optionHeading}>{sought ? 'All tasks' : 'My Day'}</p>
      <div role="listbox" aria-label="Tasks">
        <div className={styles.optionList}>
          {tasks.map((t, index) => option(t.id, index, t.title, t.estimated_minutes))}
          {tasks.length === 0 && (
            <p className={styles.optionEmpty}>
              {sought ? 'Nothing found' : 'Nothing in My Day. Search to find a task.'}
            </p>
          )}
        </div>
        <div className={styles.optionRule} />
        {option(null, choices.length - 1, 'No task')}
      </div>
    </Popover>
  );
}

export default TaskPicker;
