import React, { useState, useMemo } from 'react';
import { useDraggable, useDroppable } from '@dnd-kit/core';
import type { Project, Task } from '@shared/types/index.js';
import { capitalizeFirstLetter } from '@shared/utils/index.js';
import { toISODateOnly } from '@shared/utils/date.js';
import { useTaskStore } from '../../stores/taskStore.js';
import { pickOnClick, useSelectionStore } from '../../stores/selectionStore.js';
import { useAreaZone, useDragUiStore, type DragUiState } from '../../stores/dragUiStore.js';
import { useToday } from '../../hooks/useToday.js';
import { areaLook, type AreaLook } from '../tasks/dragRules.js';
import { openRepeatTaskMenu } from '../tasks/RepeatTaskMenu.js';
import { CALENDAR_DAY_TYPE, calendarDayId } from '../lists/scheduler/schedulerCollision.js';
import styles from './ProjectCalendarView.module.css';

interface ProjectCalendarViewProps {
  project: Project;
  tasks: Task[];
  onSelectTask: (task: Task) => void;
  selectedTaskId?: string;
}

const WEEKDAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

type SubtaskCount = { completed: number; total: number };

/** The drag of one task chip: the bare task id, and the same data as a task row's */
export function calendarChipDrag(task: Task, subtaskCount?: SubtaskCount) {
  return {
    id: task.id,
    data: { type: 'task-row' as const, taskId: task.id, task, subtaskCount },
  };
}

/** The drop area of one day: its id, and the day as the key App and the look read */
export function calendarDayDrop(date: string) {
  return {
    id: calendarDayId(date),
    data: { type: CALENDAR_DAY_TYPE, date, groupKey: date },
  };
}

/** The look of one day while a task is carried: the day under the pointer is clear, the others are dim */
export function calendarDayLook(
  state: Pick<DragUiState, 'kind' | 'zone' | 'overGroupKey'>,
  date: string
): AreaLook {
  return areaLook(state.kind === 'block' ? 'none' : state.zone, state.overGroupKey, date);
}

interface CalendarChipProps {
  task: Task;
  subtaskCount?: SubtaskCount;
  className: string;
  title: string;
  onClick: (e: React.MouseEvent<HTMLDivElement>) => void;
  children: React.ReactNode;
}

/** A task on its day. It is carried with the shared drag, and stays in place, dim, while it is carried. */
export function CalendarChip({
  task,
  subtaskCount,
  className,
  title,
  onClick,
  children,
}: CalendarChipProps): React.ReactElement {
  const { listeners, setNodeRef, isDragging } = useDraggable(calendarChipDrag(task, subtaskCount));

  return (
    <div
      ref={setNodeRef}
      {...listeners}
      className={className}
      title={title}
      data-dragging={isDragging ? 'true' : 'false'}
      onClick={onClick}
      onContextMenu={(event) => openRepeatTaskMenu(event, task)}
    >
      {children}
    </div>
  );
}

interface CalendarDayProps {
  date: string;
  className: string;
  onDrop: (e: React.DragEvent<HTMLDivElement>) => void;
  children: React.ReactNode;
}

/** One day of the grid: a drop area, dim while a task is carried unless the pointer is on it */
export function CalendarDay({
  date,
  className,
  onDrop,
  children,
}: CalendarDayProps): React.ReactElement {
  const { setNodeRef } = useDroppable(calendarDayDrop(date));
  const look = useDragUiStore((state) => calendarDayLook(state, date));

  return (
    <div ref={setNodeRef} className={className} data-drag-area={look} onDrop={onDrop}>
      {children}
    </div>
  );
}

/** A part of the calendar that is dim whenever a task is carried over the main view, and never clear */
export function CalendarDim({
  className,
  children,
}: {
  className: string;
  children: React.ReactNode;
}): React.ReactElement {
  const look = areaLook(useAreaZone(), null, null);

  return (
    <div className={className} data-drag-area={look}>
      {children}
    </div>
  );
}

export function ProjectCalendarView({
  tasks,
  onSelectTask,
  selectedTaskId,
}: ProjectCalendarViewProps): React.ReactElement {
  const { updateTask } = useTaskStore();
  const [currentDate, setCurrentDate] = useState(new Date());
  const pickedIds = useSelectionStore((state) => state.selectedIds);

  const todayStr = useToday();

  // Compute month cells
  const { year, month, daysInMonth, startWeekday, prevMonthDays } = useMemo(() => {
    const y = currentDate.getFullYear();
    const m = currentDate.getMonth();
    const firstDay = new Date(y, m, 1);
    const lastDay = new Date(y, m + 1, 0);

    const prevLastDay = new Date(y, m, 0);

    return {
      year: y,
      month: m,
      daysInMonth: lastDay.getDate(),
      startWeekday: firstDay.getDay(),
      prevMonthDays: prevLastDay.getDate(),
    };
  }, [currentDate]);

  // Build grid calendar cells (42 cells: 6 weeks)
  const calendarCells = useMemo(() => {
    const cells: {
      dateStr: string;
      dayNumber: number;
      isCurrentMonth: boolean;
      isToday: boolean;
    }[] = [];

    // Previous month padding
    for (let i = startWeekday - 1; i >= 0; i--) {
      const dayNum = prevMonthDays - i;
      const d = new Date(year, month - 1, dayNum);
      const dateStr = toISODateOnly(d);
      cells.push({
        dateStr,
        dayNumber: dayNum,
        isCurrentMonth: false,
        isToday: dateStr === todayStr,
      });
    }

    // Current month days
    for (let dayNum = 1; dayNum <= daysInMonth; dayNum++) {
      const d = new Date(year, month, dayNum);
      const dateStr = toISODateOnly(d);
      cells.push({
        dateStr,
        dayNumber: dayNum,
        isCurrentMonth: true,
        isToday: dateStr === todayStr,
      });
    }

    // Next month padding to fill 35 or 42 cells
    const remaining = 35 - cells.length >= 0 ? 35 - cells.length : 42 - cells.length;
    for (let dayNum = 1; dayNum <= remaining; dayNum++) {
      const d = new Date(year, month + 1, dayNum);
      const dateStr = toISODateOnly(d);
      cells.push({
        dateStr,
        dayNumber: dayNum,
        isCurrentMonth: false,
        isToday: dateStr === todayStr,
      });
    }

    return cells;
  }, [year, month, daysInMonth, startWeekday, prevMonthDays, todayStr]);

  // Group tasks by date
  const tasksByDate = useMemo(() => {
    const map = new Map<string, Task[]>();
    for (const t of tasks) {
      if (t.due_date) {
        const list = map.get(t.due_date) ?? [];
        list.push(t);
        map.set(t.due_date, list);
      }
    }
    return map;
  }, [tasks]);

  // How many subtasks each task has, for the card that is carried
  const subtaskCounts = useMemo(() => {
    const counts = new Map<string, SubtaskCount>();
    for (const t of tasks) {
      if (t.is_trashed === 0 && t.parent_task_id) {
        const count = counts.get(t.parent_task_id) ?? { completed: 0, total: 0 };
        count.total += 1;
        if (t.is_completed === 1) count.completed += 1;
        counts.set(t.parent_task_id, count);
      }
    }
    return counts;
  }, [tasks]);

  const handlePrevMonth = () => {
    setCurrentDate(new Date(year, month - 1, 1));
  };

  const handleNextMonth = () => {
    setCurrentDate(new Date(year, month + 1, 1));
  };

  const handleToday = () => {
    setCurrentDate(new Date());
  };

  // Drag-and-drop to reschedule
  const handleDrop = async (e: React.DragEvent, targetDate: string) => {
    e.preventDefault();
    const taskId = e.dataTransfer.getData('text/plain');
    if (!taskId) return;

    await updateTask({
      id: taskId,
      due_date: targetDate,
    });
  };

  const priorityDots = [
    'var(--text-tertiary)',
    'var(--priority-low)',
    'var(--priority-medium)',
    'var(--priority-high)',
    'var(--priority-critical)',
  ];

  const monthName = currentDate.toLocaleDateString('default', { month: 'long', year: 'numeric' });

  return (
    <div className={styles.calendarContainer} data-drag-areas="">
      {/* Navigation Header */}
      <CalendarDim className={styles.calendarNav}>
        <h2 className={styles.monthTitle}>{monthName}</h2>

        <div className={styles.navControls}>
          <button
            type="button"
            className={styles.navBtn}
            onClick={handlePrevMonth}
            title="Previous month"
            aria-label="Previous month"
          >
            <svg
              width="15"
              height="15"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="1.7"
              strokeLinecap="round"
              strokeLinejoin="round"
              aria-hidden="true"
            >
              <polyline points="15 18 9 12 15 6" />
            </svg>
          </button>
          <button type="button" className={styles.navBtn} onClick={handleToday}>
            Today
          </button>
          <button
            type="button"
            className={styles.navBtn}
            onClick={handleNextMonth}
            title="Next month"
            aria-label="Next month"
          >
            <svg
              width="15"
              height="15"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="1.7"
              strokeLinecap="round"
              strokeLinejoin="round"
              aria-hidden="true"
            >
              <polyline points="9 18 15 12 9 6" />
            </svg>
          </button>
        </div>
      </CalendarDim>

      {/* Weekday Labels Header */}
      <CalendarDim className={styles.weekdayHeader}>
        {WEEKDAYS.map((day) => (
          <div key={day} className={styles.weekdayCell}>
            {day}
          </div>
        ))}
      </CalendarDim>

      {/* Calendar 7x6 Grid */}
      <div className={styles.calendarGrid}>
        {calendarCells.map((cell) => {
          const dayTasks = tasksByDate.get(cell.dateStr) ?? [];

          return (
            <CalendarDay
              key={cell.dateStr}
              date={cell.dateStr}
              className={`${styles.dayCell} ${!cell.isCurrentMonth ? styles.dayCellOtherMonth : ''}`}
              onDrop={(e) => handleDrop(e, cell.dateStr)}
            >
              <div className={styles.dayHeader}>
                <span
                  className={`${styles.dayNumber} ${cell.isToday ? styles.dayNumberToday : ''}`}
                >
                  {cell.dayNumber}
                </span>
                {dayTasks.length > 2 && <span className={styles.dayCount}>{dayTasks.length}</span>}
              </div>

              {/* Tasks plotted on this date */}
              <div className={styles.tasksList}>
                {dayTasks.map((task) => {
                  const isDone = task.is_completed === 1;
                  const isSelected = selectedTaskId === task.id;

                  return (
                    <CalendarChip
                      key={task.id}
                      task={task}
                      subtaskCount={subtaskCounts.get(task.id)}
                      onClick={(e) => {
                        if (!pickOnClick(e, task.id)) onSelectTask(task);
                      }}
                      className={`${styles.taskPill} ${isDone ? styles.taskPillCompleted : ''} ${
                        isSelected || pickedIds.has(task.id) ? styles.taskPillSelected : ''
                      }`}
                      title={`${capitalizeFirstLetter(task.title)} (Drag to change date)`}
                    >
                      <span
                        className={styles.priorityDot}
                        style={{ backgroundColor: priorityDots[task.priority] ?? 'transparent' }}
                      />
                      <span className={styles.taskPillTitle}>{capitalizeFirstLetter(task.title)}</span>
                    </CalendarChip>
                  );
                })}
              </div>
            </CalendarDay>
          );
        })}
      </div>
    </div>
  );
}

export default ProjectCalendarView;
