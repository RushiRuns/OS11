import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { renderToStaticMarkup } from 'react-dom/server';
import { formatDueLabel } from '../../src/renderer/features/tasks/due-label.js';
import { resolveSmartBadges } from '../../src/renderer/features/tasks/task-badges.js';
import { RollingCount } from '../../src/renderer/features/tasks/RollingCount.js';
import type { Task } from '../../src/shared/types/task.js';

const read = (path: string) => readFileSync(resolve(__dirname, '../../src/renderer', path), 'utf-8');

// A Wednesday
const now = new Date(2026, 10, 18, 9, 0);
const row = (date: string) => formatDueLabel(date, null, 1, now, true)?.label;

describe('The date on a task row', () => {
  it.each([
    ['2026-11-17', 'Yesterday'],
    ['2026-11-18', 'Today'],
    ['2026-11-19', 'Tomorrow'],
    ['2026-11-20', 'Fri'],
    ['2026-11-24', 'Tue'],
    ['2026-11-25', '25 Nov'],
    ['2026-11-16', '16 Nov'],
  ])('reads %s as "%s"', (date, label) => {
    expect(row(date)).toBe(label);
  });

  it('keeps the time after a day name, and other places keep the date', () => {
    expect(formatDueLabel('2026-11-20', '17:00', 0, now, true)?.label).toBe('Fri, 5:00 PM');
    expect(formatDueLabel('2026-11-20', null, 1, now)?.label).toBe('20 Nov');
  });
});

describe('A task row', () => {
  it('shows who it waits on as "@Landlord", still named "Waiting: Landlord"', () => {
    const task = { waiting_on: 'Landlord', follow_up_date: null, bucket: null, my_day_date: null } as Task;
    const [badge] = resolveSmartBadges({ task, activeListId: 'list_inbox', today: '2026-11-18' });

    expect(badge.shortLabel).toBe('@Landlord');
    expect(badge.label).toBe('Waiting: Landlord');
  });

  it('goes through every priority and back to none on the flag', () => {
    expect(read('features/tasks/TaskCard.tsx')).toContain('priority: (task.priority + 1) % 5');
  });

  it('counts finished tasks with a number that can roll', () => {
    expect(renderToStaticMarkup(<RollingCount value={3} />)).toBe('<span>3</span>');
    for (const file of ['tasks/TaskList.tsx', 'areas/AreaView.tsx', 'projects/ProjectListView.tsx', 'gtd/AnytimeView.tsx', 'gtd/SomedayView.tsx']) {
      expect(read(`features/${file}`), file).toContain('Completed (<RollingCount ');
    }
  });
});
