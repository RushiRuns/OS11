import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { goalDeleteText } from '../../src/renderer/features/goals/DeleteGoalDialog.js';

const read = (file: string): string =>
  readFileSync(path.resolve(process.cwd(), 'src/renderer', file), 'utf8');

const page = read('features/goals/GoalDetail.tsx');

describe('A goal that is not running', () => {
  it('says so and offers the way back', () => {
    for (const word of ['Paused', 'Archived', 'Resume', 'Reopen', 'Unarchive']) {
      expect(page).toContain(`'${word}'`);
    }
  });

  it('shows an archived goal with no menu arrows', () => {
    expect(read('features/goals/GoalDetail.module.css')).toContain(
      '.metaPill:disabled .metaChipChevron'
    );
  });
});

describe('Deleting', () => {
  it('asks in the app, never with the system box', () => {
    for (const file of ['GoalDetail', 'GoalRow', 'KeyResultRow']) {
      expect(read(`features/goals/${file}.tsx`)).not.toContain('window.confirm');
    }
  });

  it('names what goes with a goal', () => {
    expect(goalDeleteText(0)).toBe(' will be deleted.');
    expect(goalDeleteText(1)).toContain('its key result and its check-ins');
    expect(goalDeleteText(3)).toContain('its 3 key results and their check-ins');
    expect(goalDeleteText(3)).toContain('Linked tasks and projects are kept.');
  });

  it('puts "Cancel" before the red button and draws no close button', () => {
    const box = read('components/ConfirmDialog/ConfirmDialog.tsx');
    expect(box.indexOf('Cancel\n')).toBeLessThan(box.indexOf('{confirmLabel}'));
    expect(box).toContain('hideClose');
  });
});

describe('Period and name', () => {
  it('shows "Save" only for your own dates', () => {
    const period = read('features/goals/PeriodPopover.tsx');
    expect(period).toContain('{isCustom && (');
    expect(period).toContain("if (newKind === 'quarter')");
  });

  it('keeps the old name on Esc', () => {
    expect(page).toContain('cancelRename.current = true');
    expect(page).toContain('> saves');
  });
});
