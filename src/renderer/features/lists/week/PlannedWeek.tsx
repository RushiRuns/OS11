import React, { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { format, parseISO } from 'date-fns';
import type { Task } from '@shared/types/task.js';
import { formatForDisplay } from '@shared/utils/date.js';
import { useAreaStore } from '../../../stores/areaStore.js';
import { useProjectStore } from '../../../stores/projectStore.js';
import { useTaskStore } from '../../../stores/taskStore.js';
import { useUndoRedo } from '../../../hooks/useUndoRedo.js';
import { addTaskAtSlot } from './addTaskAtSlot.js';
import { useWeekDrag } from './useWeekDrag.js';
import { DraftName, WeekBlock, WeekChip, blockStyle, percentOfDay } from './WeekItem.js';
import {
  DAY_MINUTES,
  DEFAULT_MINUTES,
  clockLabel,
  dayOf,
  groupByDay,
  lengthOf,
  overdueOutside,
  placeBlocks,
  slotAt,
  startOf,
  timeOf,
  timeRange,
  weekDays,
  type Slot,
} from './weekLayout.js';
import styles from './PlannedWeek.module.css';

/** How many date-only tasks a day shows before "+N more" */
const ALL_DAY_SHOWN = 3;
/** Where the hours open, as a share of the day: about 7:15 */
const FIRST_SCROLL = 7.25 / 24;
const HOURS = Array.from({ length: 23 }, (_, i) => i + 1);

const minutesNow = (): number => {
  const now = new Date();
  return now.getHours() * 60 + now.getMinutes();
};

const cx = (...names: (string | false | undefined)[]): string => names.filter(Boolean).join(' ');

export interface PlannedWeekProps {
  /** The dated tasks to show, completed ones too */
  tasks: Task[];
  today: string;
  /** The Monday of the week shown */
  weekStart: string;
  /** Tasks to ring: the one whose details are open, the one search points at */
  markedIds: (string | null | undefined)[];
  /** Where the hours were scrolled to, kept while the list is showing */
  scrollMemory: React.MutableRefObject<number | null>;
  onOpenTask: (taskId: string) => void;
}

export function PlannedWeek({
  tasks,
  today,
  weekStart,
  markedIds,
  scrollMemory,
  onOpenTask,
}: PlannedWeekProps): React.ReactElement {
  const projects = useProjectStore((state) => state.projectsById);
  const areas = useAreaStore((state) => state.areasById);
  const setDate = useTaskStore((state) => state.setDate);
  const updateTask = useTaskStore((state) => state.updateTask);
  const toggleComplete = useTaskStore((state) => state.toggleComplete);
  // Also listens for Ctrl+Z, which each view does for itself
  const { pushAction } = useUndoRedo();

  const [now, setNow] = useState(minutesNow);
  const [draft, setDraft] = useState<Slot | null>(null);
  const [expanded, setExpanded] = useState<Record<string, boolean>>({});
  /** A press made while a name was being typed only puts that box away */
  const pressedWithDraft = useRef(false);

  useEffect(() => {
    const timer = setInterval(() => setNow(minutesNow()), 30_000);
    return () => clearInterval(timer);
  }, []);

  const moveTask = useCallback(
    async (task: Task, target: Slot) => {
      if (dayOf(task) === target.date && startOf(task) === target.start) return;
      const put = async (date: string | null, time: string | null, allDay: boolean) => {
        // A new date drops the repeat unless it is handed over again
        await setDate({
          taskId: task.id,
          dueDate: date,
          dueTime: time,
          allDay,
          recurrenceRule: task.recurrence_rule,
        });
      };
      const move = () =>
        put(
          target.date,
          target.start === null ? null : timeOf(target.start),
          target.start === null
        );
      try {
        await move();
        pushAction({
          description: `Moved to ${formatForDisplay(target.date)}`,
          showToast: false,
          undoFn: () => put(task.due_date ?? null, task.due_time ?? null, task.all_day === 1),
          redoFn: move,
        });
      } catch (err) {
        console.error('[PlannedWeek] Failed to move task:', err);
      }
    },
    [setDate, pushAction]
  );

  const resizeTask = useCallback(
    async (task: Task, length: number) => {
      if (length === lengthOf(task)) return;
      const put = async (minutes: number | null) => {
        await updateTask({ id: task.id, estimated_minutes: minutes });
      };
      try {
        await put(length);
        pushAction({
          description: 'Length changed',
          showToast: false,
          undoFn: () => put(task.estimated_minutes ?? null),
          redoFn: () => put(length),
        });
      } catch (err) {
        console.error('[PlannedWeek] Failed to resize task:', err);
      }
    },
    [updateTask, pushAction]
  );

  const { drag, begin, rootRef, scrollRef, draggedRef } = useWeekDrag({
    onMove: moveTask,
    onResize: resizeTask,
  });

  useLayoutEffect(() => {
    const scroller = scrollRef.current;
    if (scroller) {
      scroller.scrollTop = scrollMemory.current ?? scroller.scrollHeight * FIRST_SCROLL;
    }
  }, [scrollRef, scrollMemory]);

  // Grouped once for each change of the tasks, not on every movement of a drag
  const tasksByDay = useMemo(() => groupByDay(tasks), [tasks]);
  const days = useMemo(() => weekDays(weekStart), [weekStart]);
  const overdue = useMemo(() => overdueOutside(tasks, today, days), [tasks, today, days]);

  const byDay = days.map((day) => {
    const dated = tasksByDay.get(day) ?? [];
    const dayOnly = dated
      .filter((task) => startOf(task) === null)
      .sort((a, b) => a.is_completed - b.is_completed || a.sort_order - b.sort_order);
    const timed: { item: Task | null; start: number; length: number }[] = dated
      .filter((task) => startOf(task) !== null)
      .map((task) => ({ item: task, start: startOf(task) as number, length: lengthOf(task) }));
    // The task being typed takes its own room beside the others
    if (draft?.date === day && draft.start !== null) {
      timed.push({ item: null, start: draft.start, length: DEFAULT_MINUTES });
    }
    return { day, dayOnly, blocks: placeBlocks(timed) };
  });

  const hasAllDay = byDay.some((d) => d.dayOnly.length > 0) || draft?.start === null;
  const showsToday = days.includes(today);
  const landing = drag?.kind === 'move' ? drag.target : null;

  const addAt = (slot: Slot): void => {
    if (pressedWithDraft.current) {
      pressedWithDraft.current = false;
      return;
    }
    if (!draggedRef.current) setDraft(slot);
  };

  const saveDraft = (title: string): void => {
    const slot = draft;
    if (!slot) return;
    void addTaskAtSlot(slot, title, today, () =>
      setDraft((current) => (current === slot ? null : current))
    );
  };

  const draftName = <DraftName onSave={saveDraft} onCancel={() => setDraft(null)} />;

  const itemProps = (task: Task, describe: string) => {
    const project = task.project_id ? projects[task.project_id] : undefined;
    const areaId = task.area_id ?? project?.area_id;
    return {
      task,
      describe,
      colour: project?.color || (areaId ? areas[areaId]?.color : null) || undefined,
      selected: markedIds.includes(task.id),
      dragging: drag?.kind === 'move' && drag.id === task.id,
      onOpen: (opened: Task) => {
        if (!draggedRef.current) onOpenTask(opened.id);
      },
      onToggle: (toggled: Task) => {
        toggleComplete(toggled.id).catch((err) =>
          console.error('[PlannedWeek] Failed to complete task:', err)
        );
      },
      onPointerDown: begin,
    };
  };

  const longDay = (day: string): string => format(parseISO(day), 'EEEE d MMMM');

  return (
    <div
      ref={rootRef}
      className={styles.week}
      onPointerDownCapture={() => {
        pressedWithDraft.current = draft !== null;
      }}
    >
      {overdue.length > 0 && (
        <div className={styles.overdue}>
          <div className={styles.overdueSide}>Overdue</div>
          <div className={styles.overdueList}>
            {overdue.map((task) => {
              const due = dayOf(task) as string;
              return (
                <WeekChip
                  key={task.id}
                  {...itemProps(task, `overdue since ${longDay(due)}`)}
                  when={format(parseISO(due), 'd MMM')}
                />
              );
            })}
          </div>
        </div>
      )}

      <div className={styles.fixed}>
        <div className={cx(styles.row, styles.head, hasAllDay && styles.headWithAllDay)}>
          <div />
          {days.map((day) => (
            <button
              key={day}
              type="button"
              className={cx(
                styles.dayHead,
                day === today && styles.todayHead,
                landing?.start === null && landing.date === day && styles.target
              )}
              data-day-top={day}
              aria-label={`Add a task on ${longDay(day)}`}
              onClick={() => addAt({ date: day, start: null })}
            >
              <span className={styles.num}>{format(parseISO(day), 'd')}</span>
              <span className={styles.dow}>
                {day === today ? 'Today' : format(parseISO(day), 'EEE')}
              </span>
            </button>
          ))}
        </div>

        {hasAllDay && (
          <div className={cx(styles.row, styles.allDay)}>
            <div className={styles.side}>All day</div>
            {byDay.map(({ day, dayOnly }) => (
              <div
                key={day}
                className={cx(
                  styles.allCell,
                  landing?.start === null && landing.date === day && styles.target
                )}
                data-day-top={day}
                onClick={(event) => {
                  if (event.target === event.currentTarget) addAt({ date: day, start: null });
                }}
              >
                {(expanded[day] ? dayOnly : dayOnly.slice(0, ALL_DAY_SHOWN)).map((task) => (
                  <WeekChip key={task.id} {...itemProps(task, `${longDay(day)}, all day`)} />
                ))}
                {draft?.start === null && draft.date === day && (
                  <div className={cx(styles.chip, styles.draft)}>{draftName}</div>
                )}
                {dayOnly.length > ALL_DAY_SHOWN && (
                  <button
                    type="button"
                    className={styles.more}
                    onClick={() => setExpanded((open) => ({ ...open, [day]: !open[day] }))}
                  >
                    {expanded[day] ? 'Show less' : `+${dayOnly.length - ALL_DAY_SHOWN} more`}
                  </button>
                )}
              </div>
            ))}
          </div>
        )}
      </div>

      <div
        ref={scrollRef}
        className={styles.scroll}
        onScroll={(event) => {
          const el = event.currentTarget;
          // A window tall enough for the whole day has nothing to remember
          if (el.scrollHeight > el.clientHeight) scrollMemory.current = el.scrollTop;
        }}
      >
        <div className={cx(styles.row, styles.grid)}>
          <div className={styles.hours}>
            {HOURS.filter((hour) => !showsToday || Math.abs(hour * 60 - now) >= 12).map((hour) => (
              <span key={hour} className={styles.hour} style={{ top: percentOfDay(hour * 60) }}>
                {hour % 12 || 12} {hour < 12 ? 'AM' : 'PM'}
              </span>
            ))}
            {showsToday && (
              <span
                className={cx(styles.hour, styles.nowLabel)}
                style={{ top: percentOfDay(now) }}
              >
                {clockLabel(now).slice(0, -3)}
              </span>
            )}
          </div>

          {byDay.map(({ day, blocks }) => (
            <div
              key={day}
              className={styles.column}
              data-day-column={day}
              onClick={(event) => {
                if (event.target !== event.currentTarget) return;
                const box = event.currentTarget.getBoundingClientRect();
                const minute = ((event.clientY - box.top) / box.height) * DAY_MINUTES;
                addAt({ date: day, start: slotAt(minute) });
              }}
            >
              {HOURS.map((hour) => (
                <span key={hour} className={styles.line} style={{ top: percentOfDay(hour * 60) }} />
              ))}
              {blocks.map((placed) => {
                const task = placed.item;
                if (!task) {
                  return (
                    <div
                      key="draft"
                      className={cx(styles.block, styles.draft)}
                      style={blockStyle(placed)}
                    >
                      {draftName}
                    </div>
                  );
                }
                const length =
                  drag?.kind === 'resize' && drag.id === task.id ? drag.length : placed.length;
                return (
                  <WeekBlock
                    key={task.id}
                    {...itemProps(
                      task,
                      `${longDay(day)}, ${timeRange(placed.start, placed.start + length)}`
                    )}
                    place={{ ...placed, length }}
                  />
                );
              })}
              {landing && landing.start !== null && landing.date === day && drag && (
                <div
                  className={styles.ghost}
                  style={{
                    top: percentOfDay(landing.start),
                    height: `calc(${percentOfDay(drag.length)} - 2px)`,
                  }}
                >
                  {clockLabel(landing.start)}
                </div>
              )}
              {day === today && <div className={styles.now} style={{ top: percentOfDay(now) }} />}
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}

export default PlannedWeek;
