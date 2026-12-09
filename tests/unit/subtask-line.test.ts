import { describe, it, expect } from 'vitest';
import { lastRowOfBlock } from '../../src/renderer/features/tasks/SubtaskLine.js';

const task = (id: string, parent_task_id: string | null = null) => [id, { id, parent_task_id }] as const;
const tasks = Object.fromEntries([task('a'), task('a1', 'a'), task('a2', 'a'), task('a2x', 'a2'), task('b')]) as never;
const shown = ['a', 'a1', 'a2', 'a2x', 'b'];

describe('Where the new subtask line sits', () => {
  it('is under the last row of the task and everything below it', () => {
    expect(lastRowOfBlock(tasks, shown, 'a')).toBe('a2x');
    expect(lastRowOfBlock(tasks, shown, 'a2')).toBe('a2x');
    expect(lastRowOfBlock(tasks, shown, 'a1')).toBe('a1');
  });

  it('is under the task itself when its subtasks are folded away, and nowhere when it is not shown', () => {
    expect(lastRowOfBlock(tasks, ['a', 'b'], 'a')).toBe('a');
    expect(lastRowOfBlock(tasks, ['b'], 'a')).toBeNull();
  });
});
