import { describe, it, expect } from 'vitest';
import fs from 'fs';
import path from 'path';
import { nextTaskOf } from '../../src/renderer/features/areas/AreaView.js';
import { schedulerCollisionDetection } from '../../src/renderer/features/lists/scheduler/schedulerCollision.js';
import type { Task } from '@shared/types/index.js';

const read = (file: string) =>
  fs.readFileSync(path.resolve(__dirname, '../..', file), 'utf-8').replace(/\r\n/g, '\n');

const task = (title: string, sort_order: number, due_date: string | null = null) =>
  ({ title, sort_order, due_date, due_time: null }) as Task;

describe('Project tiles on an area (plan 53)', () => {
  it('takes the task due soonest as the next one', () => {
    const tasks = [task('first', 1), task('later', 2, '2026-12-20'), task('soon', 3, '2026-12-09')];
    expect(nextTaskOf(tasks)?.title).toBe('soon');
  });

  it('takes the first in the list when none has a date', () => {
    expect(nextTaskOf([task('second', 5), task('first', 2)])?.title).toBe('first');
    expect(nextTaskOf([])).toBeUndefined();
  });

  it('takes colours and sizes from tokens that exist', () => {
    const tokens = read('src/renderer/styles/tokens.css');
    const css = read('src/renderer/features/areas/AreaView.module.css');
    const used = css.match(/var\(--area-[a-z-]+\)/g) ?? [];
    expect(used.length).toBeGreaterThan(0);
    for (const name of used) {
      expect(tokens).toContain(`${name.slice(4, -1)}:`);
    }
  });
});

describe('Dropping a task near the tiles (plan 53)', () => {
  const rect = (left: number, top: number, width: number, height: number) => ({
    left,
    top,
    width,
    height,
    right: left + width,
    bottom: top + height,
  });
  const box = (id: string, type: string) => ({
    id,
    data: { current: { type } },
    node: { current: null },
  });
  const drop = (x: number, y: number) =>
    schedulerCollisionDetection({
      active: { id: 'dragged', data: { current: { type: 'task-row' } } },
      // A wide row: its middle is far to the right of the pointer
      collisionRect: rect(x - 20, y - 20, 1000, 40),
      pointerCoordinates: { x, y },
      droppableContainers: [
        box('tile:project:a', 'project-tile'),
        box('tile:project:b', 'project-tile'),
        box('row', 'task-row'),
      ],
      droppableRects: new Map([
        ['tile:project:a', rect(280, 150, 186, 104)],
        ['tile:project:b', rect(476, 150, 186, 104)],
        ['row', rect(280, 280, 1000, 50)],
      ]),
    } as never).map((c) => c.id);

  it('takes the tile under the pointer', () => {
    expect(drop(300, 200)).toEqual(['tile:project:a']);
    expect(drop(600, 200)).toEqual(['tile:project:b']);
  });

  it('takes no tile when the pointer is off them', () => {
    expect(drop(600, 262)).toEqual(['row']);
  });
});
