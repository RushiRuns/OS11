import { describe, it, expect } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import { TimeBlock } from '../../src/renderer/features/lists/scheduler/TimeBlock.js';
import { NowLine } from '../../src/renderer/features/lists/scheduler/NowLine.js';
import type { Task } from '../../src/shared/types/task.js';

const block = (priority: number): string =>
  renderToStaticMarkup(
    <TimeBlock
      task={
        {
          id: 'task-1',
          title: 'Design the sync pairing screen',
          priority,
          is_completed: 0,
          scheduled_start_min: 570,
          scheduled_duration_min: 60,
        } as Task
      }
    />
  );

describe('A block in the scheduler', () => {
  it.each([1, 2, 3, 4])('shows a flag for priority %i', (priority) => {
    const html = block(priority);

    expect(html).toContain(`data-priority="${priority}"`);
    expect(html).toContain('M5 3v18');
  });

  it('shows no flag without a priority', () => {
    expect(block(0)).not.toContain('M5 3v18');
  });

  it('still has its remove button', () => {
    expect(block(3)).toContain('aria-label="Remove time block: Design the sync pairing screen"');
  });
});

describe('The line for the time now', () => {
  it('names the time, without AM or PM', () => {
    const html = renderToStaticMarkup(<NowLine />);

    expect(html).toMatch(/>(1[0-2]|[1-9]):[0-5]\d</);
    expect(html).not.toMatch(/[AP]M/);
  });
});
