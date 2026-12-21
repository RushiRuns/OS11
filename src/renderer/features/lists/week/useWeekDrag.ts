import React, { useCallback, useEffect, useRef, useState } from 'react';
import type { Task } from '@shared/types/task.js';
import { DAY_MINUTES, dropStart, lengthOf, resizedLength, startOf, type Slot } from './weekLayout.js';

export interface WeekDrag {
  id: string;
  kind: 'move' | 'resize';
  /** Where a moved task would land */
  target: Slot | null;
  /** How long the task is, or would be once resized */
  length: number;
}

interface UseWeekDragOptions {
  onMove: (task: Task, target: Slot) => void;
  onResize: (task: Task, length: number) => void;
}

/** How far the pointer goes before a press becomes a drag */
const SLOP = 4;
/**
 * The hours scroll while the pointer rests this close to their top or bottom. It has to stay a
 * moment first, so that dragging down from the all-day row does not scroll them on the way past.
 */
const EDGE = 30;
const EDGE_STEP = 8;
const EDGE_TICK_MS = 30;
const EDGE_WAIT_TICKS = 8;

const inside = (box: DOMRect, x: number, y: number): boolean =>
  x >= box.left && x < box.right && y >= box.top && y < box.bottom;

/**
 * Drag a task to another day or time, or its lower edge to change how long it takes.
 * Days that take a task without a time carry `data-day-top`, hour columns `data-day-column`.
 */
export function useWeekDrag({ onMove, onResize }: UseWeekDragOptions) {
  const rootRef = useRef<HTMLDivElement>(null);
  const scrollRef = useRef<HTMLDivElement>(null);
  const stopRef = useRef<(() => void) | null>(null);
  /** True just after a drag, so that the click which follows does not open the task */
  const draggedRef = useRef(false);
  const [drag, setDrag] = useState<WeekDrag | null>(null);

  useEffect(() => () => stopRef.current?.(), []);

  const begin = useCallback(
    (event: React.PointerEvent<HTMLElement>, task: Task) => {
      if (event.button !== 0) return;
      stopRef.current?.();
      draggedRef.current = false;

      const element = event.currentTarget;
      const box = element.getBoundingClientRect();
      const length = lengthOf(task);
      const start = startOf(task);
      const pressed = event.target as HTMLElement;
      const column = element.closest<HTMLElement>('[data-day-column]');
      const kind = pressed.closest('[data-grip]') ? 'resize' : 'move';
      // A block is held where it was pressed; a chip hangs from the pointer by its top
      const grab = element.hasAttribute('data-block')
        ? ((event.clientY - box.top) / box.height) * length
        : 0;
      const from = { x: event.clientX, y: event.clientY };
      let latest: WeekDrag | null = null;

      const targetAt = (x: number, y: number): Slot | null => {
        const root = rootRef.current;
        const view = scrollRef.current?.getBoundingClientRect();
        if (!root || !view) return null;
        for (const day of root.querySelectorAll<HTMLElement>('[data-day-top]')) {
          if (inside(day.getBoundingClientRect(), x, y)) {
            return { date: day.dataset.dayTop as string, start: null };
          }
        }
        if (y < view.top || y >= view.bottom) return null;
        for (const hours of root.querySelectorAll<HTMLElement>('[data-day-column]')) {
          const rect = hours.getBoundingClientRect();
          if (x >= rect.left && x < rect.right) {
            const minute = ((y - rect.top) / rect.height) * DAY_MINUTES - grab;
            return { date: hours.dataset.dayColumn as string, start: dropStart(minute, length) };
          }
        }
        return null;
      };

      let pointer = from;
      let ticksAtEdge = 0;
      let timer: ReturnType<typeof setInterval> | null = null;

      /** Works out what letting go now would do, and shows it */
      const preview = (): void => {
        if (kind === 'resize') {
          if (!column || start === null) return;
          const rect = column.getBoundingClientRect();
          const minute = ((pointer.y - rect.top) / rect.height) * DAY_MINUTES;
          latest = { id: task.id, kind, target: null, length: resizedLength(start, minute) };
        } else {
          latest = { id: task.id, kind, target: targetAt(pointer.x, pointer.y), length };
        }
        setDrag(latest);
      };

      const scrollAtEdges = (): void => {
        const scroller = scrollRef.current;
        if (!scroller) return;
        const view = scroller.getBoundingClientRect();
        const up = pointer.y >= view.top && pointer.y < view.top + EDGE;
        const down = pointer.y > view.bottom - EDGE;
        ticksAtEdge = up || down ? ticksAtEdge + 1 : 0;
        if (ticksAtEdge < EDGE_WAIT_TICKS) return;
        const before = scroller.scrollTop;
        scroller.scrollTop += down ? EDGE_STEP : -EDGE_STEP;
        if (scroller.scrollTop !== before) preview();
      };

      const move = (e: PointerEvent): void => {
        if (!latest && Math.hypot(e.clientX - from.x, e.clientY - from.y) < SLOP) return;
        draggedRef.current = true;
        pointer = { x: e.clientX, y: e.clientY };
        timer ??= setInterval(scrollAtEdges, EDGE_TICK_MS);
        preview();
      };

      const stop = (): void => {
        if (timer) clearInterval(timer);
        window.removeEventListener('pointermove', move);
        window.removeEventListener('pointerup', up);
        window.removeEventListener('pointercancel', cancel);
        window.removeEventListener('keydown', key, true);
        stopRef.current = null;
        setDrag(null);
      };

      // The click comes straight after the pointer is let go, so the flag outlives it
      const release = (): void => {
        setTimeout(() => {
          draggedRef.current = false;
        }, 0);
      };

      const up = (): void => {
        const result = latest;
        stop();
        release();
        if (!result) return;
        if (result.kind === 'resize') onResize(task, result.length);
        else if (result.target) onMove(task, result.target);
      };

      const cancel = (): void => {
        stop();
        release();
      };

      const key = (e: KeyboardEvent): void => {
        if (e.key !== 'Escape' || !latest) return;
        e.preventDefault();
        e.stopPropagation();
        stop();
        // The pointer is still down: letting it go must not open the task
        window.addEventListener('pointerup', release, { once: true });
      };

      window.addEventListener('pointermove', move);
      window.addEventListener('pointerup', up);
      window.addEventListener('pointercancel', cancel);
      window.addEventListener('keydown', key, true);
      stopRef.current = stop;
    },
    [onMove, onResize]
  );

  return { drag, begin, rootRef, scrollRef, draggedRef };
}
