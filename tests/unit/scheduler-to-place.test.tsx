import { describe, it, expect } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import { formatPlannedTime } from '../../src/renderer/features/lists/scheduler/SchedulerHeader.js';
import { TimeBlock } from '../../src/renderer/features/lists/scheduler/TimeBlock.js';
import { schedulerCollisionDetection } from '../../src/renderer/features/lists/scheduler/schedulerCollision.js';
import type { Task } from '../../src/shared/types/task.js';

const block = (is_completed: number): string =>
  renderToStaticMarkup(
    <TimeBlock
      task={
        {
          id: 'task-1',
          title: 'Reply to reviewer comments',
          priority: 0,
          is_completed,
          scheduled_start_min: 660,
          scheduled_duration_min: 90,
        } as Task
      }
    />
  );

const rect = (left: number, top: number, width: number, height: number) => ({
  left,
  top,
  width,
  height,
  right: left + width,
  bottom: top + height,
});

/** The grid is a day long; its scroll box shows y 120 to 858. */
const drop = (type: string, x: number, y: number) =>
  schedulerCollisionDetection({
    active: { id: 'place:t', data: { current: { type } } },
    collisionRect: rect(x, y, 300, 34),
    pointerCoordinates: { x, y },
    droppableContainers: [
      {
        id: 'scheduler-grid',
        data: { current: { type: 'scheduler-grid' } },
        node: {
          current: {
            getBoundingClientRect: () => rect(980, -200, 360, 1920),
            closest: () => ({ getBoundingClientRect: () => rect(980, 120, 360, 738) }),
          },
        },
      },
      { id: 'row', data: { current: { type: 'task-row' } }, node: { current: null } },
    ],
    droppableRects: new Map([['row', rect(280, 300, 660, 50)]]),
  } as never).map((c) => c.id);

describe('Scheduler panel (plan 55)', () => {
  it('says how much is planned as the design does', () => {
    expect(formatPlannedTime(180)).toBe('3 h planned');
    expect(formatPlannedTime(150)).toBe('2 h 30 min planned');
    expect(formatPlannedTime(45)).toBe('45 min planned');
  });

  it('has a circle on each block to tick the task off', () => {
    expect(block(0)).toContain('aria-label="Mark &quot;Reply to reviewer comments&quot; as complete"');
    expect(block(1)).toContain('aria-checked="true"');
  });

  it('takes a task from "To place" only on the part of the day that shows', () => {
    expect(drop('to-place', 1100, 400)).toEqual(['scheduler-grid']);
    expect(drop('to-place', 1100, 880)).toEqual([]);
    expect(drop('to-place', 500, 320)).toEqual([]);
  });

  it('leaves a task row free to move in the list', () => {
    expect(drop('task-row', 500, 320)).toEqual(['row']);
  });
});
