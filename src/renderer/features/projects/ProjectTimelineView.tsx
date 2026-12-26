import React, { useState, useRef, useMemo, useCallback, useEffect, useLayoutEffect } from 'react';
import { differenceInCalendarDays, parseISO } from 'date-fns';
import type { Project, Milestone, Task } from '@shared/types/index.js';
import { capitalizeFirstLetter } from '@shared/utils/index.js';
import { addDaysISO, toISODateOnly } from '@shared/utils/date.js';
import { useTaskStore } from '../../stores/taskStore.js';
import { useProjectStore } from '../../stores/projectStore.js';
import { pickOnClick, useSelectionStore } from '../../stores/selectionStore.js';
import { useToday } from '../../hooks/useToday.js';
import { milestoneWhen } from './MilestonesBox.js';
import { openRepeatTaskMenu } from '../tasks/RepeatTaskMenu.js';
import styles from './ProjectTimelineView.module.css';

type ZoomLevel = 'day' | 'week' | 'month' | 'quarter';

// Keep these equal to --timeline-row-height and --timeline-names-width in tokens.css
const ROW_HEIGHT = 38;
const NAMES_WIDTH = 262;

// How far the pointer moves sideways before a press counts as carrying the bar, not a click
const CARRY_AFTER_PX = 4;

export function isBarCarried(shift: number): boolean {
  return Math.abs(shift) >= CARRY_AFTER_PX;
}

interface ProjectTimelineViewProps {
  project: Project;
  tasks: Task[];
  milestones: Milestone[];
  onSelectTask: (task: Task) => void;
  selectedTaskId?: string;
}

export function ProjectTimelineView({
  tasks,
  milestones,
  onSelectTask,
  selectedTaskId,
}: ProjectTimelineViewProps): React.ReactElement {
  const { updateTask } = useTaskStore();
  const { toggleMilestone, dependenciesByTaskId } = useProjectStore();

  const [zoom, setZoom] = useState<ZoomLevel>('week');
  const pickedIds = useSelectionStore((state) => state.selectedIds);
  const [draggingTaskId, setDraggingTaskId] = useState<string | null>(null);
  const dragStartXRef = useRef<number>(0);
  const dragOrigDateRef = useRef<string | null>(null);
  const dragShiftRef = useRef<number>(0);
  const previewRef = useRef<HTMLDivElement | null>(null);
  const endDragRef = useRef<(() => void) | null>(null);

  useEffect(() => () => endDragRef.current?.(), []);

  // Determine timeline date bounds
  const today = useToday();

  const { startDate, totalDays, dayWidth } = useMemo(() => {
    let minTime = new Date().getTime() - 7 * 86400000;
    let maxTime = new Date().getTime() + 60 * 86400000;

    for (const t of tasks) {
      if (t.due_date) {
        const time = new Date(t.due_date).getTime();
        if (time < minTime) minTime = time - 3 * 86400000;
        if (time > maxTime) maxTime = time + 14 * 86400000;
      }
    }
    for (const m of milestones) {
      const time = new Date(m.due_date).getTime();
      if (time < minTime) minTime = time - 3 * 86400000;
      if (time > maxTime) maxTime = time + 14 * 86400000;
    }

    const start = new Date(minTime);
    start.setHours(0, 0, 0, 0);

    const end = new Date(maxTime);
    end.setHours(0, 0, 0, 0);

    const diffDays = Math.max(14, Math.ceil((end.getTime() - start.getTime()) / 86400000));

    let width = 36;
    if (zoom === 'day') width = 48;
    else if (zoom === 'week') width = 32;
    else if (zoom === 'month') width = 16;
    else if (zoom === 'quarter') width = 8;

    return {
      startDate: start,
      totalDays: diffDays,
      dayWidth: width,
    };
  }, [tasks, milestones, zoom]);

  // Generate date tick columns
  const dateTicks = useMemo(() => {
    const ticks: { dateStr: string; month: string; label: string; isToday: boolean; left: number }[] = [];
    const curr = new Date(startDate);

    for (let i = 0; i < totalDays; i++) {
      const dateStr = toISODateOnly(curr);
      const isToday = dateStr === today;
      let label = `${curr.getDate()}`;
      let month = '';
      if ((zoom === 'day' || zoom === 'week') && (i === 0 || curr.getDate() === 1)) {
        month = curr.toLocaleDateString('default', { month: 'short' });
      }

      if (zoom === 'month') {
        if (curr.getDate() === 1) {
          label = curr.toLocaleDateString('default', { month: 'short' });
        } else {
          label = '';
        }
      } else if (zoom === 'quarter') {
        if (curr.getDate() === 1 && curr.getMonth() % 3 === 0) {
          label = `Q${Math.floor(curr.getMonth() / 3) + 1} ${curr.getFullYear()}`;
        } else {
          label = '';
        }
      }

      ticks.push({
        dateStr,
        month,
        label,
        isToday,
        left: i * dayWidth,
      });

      curr.setDate(curr.getDate() + 1);
    }
    return ticks;
  }, [startDate, totalDays, dayWidth, today, zoom]);

  const getDayOffset = useCallback(
    (dateStr: string): number =>
      differenceInCalendarDays(parseISO(toISODateOnly(dateStr)), startDate),
    [startDate]
  );

  // Today marker position
  const todayOffset = getDayOffset(today);
  const todayLeft = todayOffset >= 0 ? todayOffset * dayWidth + dayWidth / 2 : null;

  // Task bar calculations
  const taskLayouts = useMemo(() => {
    return tasks.map((task, idx) => {
      const taskDate = task.due_date || today;
      const offsetDays = getDayOffset(taskDate);
      const spanDays = Math.max(1, Math.ceil((task.estimated_minutes || 60) / 480)); // 8h workday
      const left = Math.max(0, offsetDays * dayWidth);
      const width = Math.max(12, spanDays * dayWidth);
      const top = idx * ROW_HEIGHT;

      return {
        task,
        left,
        width,
        top,
        idx,
      };
    });
  }, [tasks, today, dayWidth, getDayOffset]);

  // What of the chart is on screen, for the notes about bars beyond its edges
  const canvasRef = useRef<HTMLDivElement>(null);
  const namesRef = useRef<HTMLDivElement>(null);
  const [onScreen, setOnScreen] = useState({ left: 0, width: 0 });

  const measure = useCallback(() => {
    const canvas = canvasRef.current;
    const names = namesRef.current;
    if (!canvas || !names) return;
    const left = canvas.scrollLeft;
    const width = canvas.clientWidth - names.offsetWidth;
    setOnScreen((was) => (was.left === left && was.width === width ? was : { left, width }));
  }, []);

  useLayoutEffect(() => {
    measure();
    const canvas = canvasRef.current;
    if (!canvas) return undefined;
    const watcher = new ResizeObserver(measure);
    watcher.observe(canvas);
    return () => watcher.disconnect();
  }, [measure, dayWidth, tasks]);

  const slideTo = (barLeft: number) =>
    canvasRef.current?.scrollTo({ left: Math.max(0, barLeft - onScreen.width / 3), behavior: 'smooth' });

  const edgeNote = (task: Task, left: number, width: number) => {
    if (!task.due_date || onScreen.width <= 0) return null;
    const before = left + width <= onScreen.left;
    if (!before && left < onScreen.left + onScreen.width) return null;
    const { date } = milestoneWhen(task.due_date, today);
    return (
      <button
        type="button"
        className={styles.edgeNote}
        style={before ? { left: onScreen.left } : { right: `calc(100% - ${onScreen.left + onScreen.width}px)` }}
        onClick={() => slideTo(left)}
        aria-label={`Show ${capitalizeFirstLetter(task.title)}, due ${date}`}
      >
        {before ? `← ${date}` : `${date} →`}
      </button>
    );
  };

  // Dependency curves
  const dependencyLines = useMemo(() => {
    const lines: { x1: number; y1: number; x2: number; y2: number }[] = [];
    const layoutMap = new Map(taskLayouts.map((l) => [l.task.id, l]));

    for (const [targetTaskId, depTaskIds] of Object.entries(dependenciesByTaskId)) {
      const target = layoutMap.get(targetTaskId);
      if (!target) continue;

      for (const depId of depTaskIds) {
        const source = layoutMap.get(depId);
        if (!source) continue;

        // Curve from end of source task to start of target task
        lines.push({
          x1: source.left + source.width,
          y1: source.top + ROW_HEIGHT / 2,
          x2: target.left,
          y2: target.top + ROW_HEIGHT / 2,
        });
      }
    }
    return lines;
  }, [taskLayouts, dependenciesByTaskId]);

  // Drag to reschedule handlers
  const handleBarMouseDown = (e: React.MouseEvent, task: Task) => {
    // The right button opens the menu; it does not carry the bar
    if (e.button === 2) return;
    e.stopPropagation();
    dragStartXRef.current = e.clientX;
    dragOrigDateRef.current = task.due_date || today;
    dragShiftRef.current = 0;
    let carried = false;

    function end() {
      window.removeEventListener('mousemove', handleMouseMove);
      window.removeEventListener('mouseup', handleMouseUp);
      window.removeEventListener('blur', end);
      endDragRef.current = null;
      setDraggingTaskId(null);
    }

    function handleMouseMove(moveEvent: MouseEvent) {
      // A button let go over the title bar never reaches the page
      if (moveEvent.buttons === 0) {
        end();
        return;
      }
      dragShiftRef.current = moveEvent.clientX - dragStartXRef.current;
      previewRef.current?.style.setProperty('--bar-shift', `${dragShiftRef.current}px`);
      if (!carried && isBarCarried(dragShiftRef.current)) {
        carried = true;
        setDraggingTaskId(task.id);
      }
    }

    async function handleMouseUp(upEvent: MouseEvent) {
      end();

      const deltaX = upEvent.clientX - dragStartXRef.current;
      const daysShift = Math.round(deltaX / dayWidth);

      if (daysShift !== 0 && dragOrigDateRef.current) {
        const newDueDate = addDaysISO(dragOrigDateRef.current, daysShift);
        await updateTask({ id: task.id, due_date: newDueDate });
      }
    }

    endDragRef.current = end;
    window.addEventListener('mousemove', handleMouseMove);
    window.addEventListener('mouseup', handleMouseUp);
    window.addEventListener('blur', end);
  };

  const canvasWidth = totalDays * dayWidth;

  return (
    <div className={styles.timelineContainer}>
      {/* Zoom controls toolbar */}
      <div className={styles.toolbar}>
        <span>Drag a bar to change its due date</span>

        <div className={styles.zoomButtons} role="group" aria-label="Zoom">
          {(['day', 'week', 'month', 'quarter'] as ZoomLevel[]).map((level) => (
            <button
              key={level}
              type="button"
              className={`${styles.zoomBtn} ${zoom === level ? styles.zoomBtnActive : ''}`}
              onClick={() => setZoom(level)}
              aria-pressed={zoom === level}
            >
              {level.charAt(0).toUpperCase() + level.slice(1)}
            </button>
          ))}
        </div>
      </div>

      {/* Main Scrollable Canvas */}
      <div ref={canvasRef} className={styles.scrollCanvas} onScroll={measure}>
        {/* Header with Date Ticks */}
        <div className={styles.headerRow} style={{ width: canvasWidth + NAMES_WIDTH }}>
          <div className={styles.leftGutterHeader}>Task</div>
          <div className={styles.dateTicksHeader} style={{ width: canvasWidth }}>
            {dateTicks.map((tick, i) => (
              <div
                key={tick.dateStr + i}
                className={`${styles.dateTick} ${tick.isToday ? styles.dateTickToday : ''}`}
                style={{ width: dayWidth, left: tick.left }}
              >
                {tick.month && <span className={styles.tickMonth}>{tick.month}</span>}
                {tick.label}
              </div>
            ))}
          </div>
        </div>

        {/* Milestones Row */}
        {milestones.length > 0 && (
          <div className={styles.milestoneRow} style={{ width: canvasWidth + NAMES_WIDTH }}>
            <div className={styles.milestoneLabel}>Milestones</div>
            <div style={{ position: 'relative', width: canvasWidth, height: '100%' }}>
              {milestones.map((m) => {
                const offset = getDayOffset(m.due_date);
                if (offset < 0 || offset >= totalDays) return null;
                const markerLeft = offset * dayWidth + dayWidth / 2;
                const isCompleted = m.is_completed === 1;

                return (
                  <span
                    key={m.id}
                    className={`${styles.milestoneMarker} ${
                      isCompleted ? styles.milestoneMarkerCompleted : ''
                    }`}
                    style={{ left: markerLeft }}
                    onClick={() => toggleMilestone(m.id)}
                    title={`Milestone: ${m.title} (${m.due_date}) — Click to toggle`}
                  >
                    ◆
                  </span>
                );
              })}
            </div>
          </div>
        )}

        {/* Task Rows & Timeline Body */}
        <div className={styles.chartBody} style={{ width: canvasWidth + NAMES_WIDTH }}>
          {/* Left Gutter: Task Names */}
          <div ref={namesRef} className={styles.leftGutterColumn}>
            {tasks.map((task) => (
              <div
                key={task.id}
                className={`${styles.taskLabelCell} ${task.is_completed === 1 ? styles.taskLabelDone : ''} ${
                  selectedTaskId === task.id ? styles.taskLabelSelected : ''
                } ${pickedIds.has(task.id) ? styles.taskLabelPicked : ''
                }`}
                onClick={(e) => {
                  if (!pickOnClick(e, task.id, tasks.map((t) => t.id))) onSelectTask(task);
                }}
                onContextMenu={(e) => openRepeatTaskMenu(e, task)}
                title={capitalizeFirstLetter(task.title)}
              >
                {capitalizeFirstLetter(task.title)}
              </div>
            ))}
          </div>

          {/* Grid Area with Bars & Dependency Overlay */}
          <div className={styles.gridArea} style={{ width: canvasWidth }}>
            {/* Vertical Today Line */}
            {todayLeft !== null && <div className={styles.todayLine} style={{ left: todayLeft }} />}

            {/* SVG Dependency Overlay */}
            <svg className={styles.dependencySvgOverlay} style={{ width: canvasWidth, height: tasks.length * ROW_HEIGHT }}>
              {dependencyLines.map((line, i) => (
                <path
                  key={i}
                  d={`M ${line.x1} ${line.y1} C ${line.x1 + 20} ${line.y1}, ${line.x2 - 20} ${line.y2}, ${line.x2} ${line.y2}`}
                  className={styles.dependencyArrow}
                />
              ))}
            </svg>

            {/* Task Bar Rows */}
            {taskLayouts.map(({ task, left, width }) => {
              const isDone = task.is_completed === 1;
              const isOverdue = !isDone && task.due_date && task.due_date < today;
              const isHeld = draggingTaskId === task.id;
              const barState = `${isDone ? styles.taskBarCompleted : ''} ${
                isOverdue ? styles.taskBarOverdue : ''
              } ${task.due_date ? '' : styles.taskBarUndated}`;

              return (
                <div key={task.id} className={styles.taskRow}>
                  <div
                    className={`${styles.taskBar} ${barState} ${isHeld ? styles.taskBarHeld : ''}`}
                    style={{ left, width }}
                    onMouseDown={(e) => {
                      // Picking a bar must not also start to drag it
                      if (!e.ctrlKey && !e.metaKey && !e.shiftKey) handleBarMouseDown(e, task);
                    }}
                    onClick={(e) => {
                      if (!pickOnClick(e, task.id, tasks.map((t) => t.id))) onSelectTask(task);
                    }}
                    onContextMenu={(e) => openRepeatTaskMenu(e, task)}
                    title={`${capitalizeFirstLetter(task.title)} (Due: ${task.due_date || 'None'})`}
                  />
                  {isHeld && (
                    <div
                      ref={(el) => {
                        previewRef.current = el;
                        el?.style.setProperty('--bar-shift', `${dragShiftRef.current}px`);
                      }}
                      className={`${styles.taskBar} ${barState} ${styles.taskBarPreview}`}
                      style={{ left, width }}
                      aria-hidden="true"
                    />
                  )}
                  {edgeNote(task, left, width)}
                </div>
              );
            })}
          </div>
        </div>
      </div>
    </div>
  );
}

export default ProjectTimelineView;
