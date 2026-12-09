import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { computeOkrMetrics } from '../../src/shared/utils/okr';
import type { Objective } from '../../src/shared/types/Objective';

const read = (file: string): string =>
  readFileSync(path.resolve(process.cwd(), 'src', file), 'utf8').replace(/\r\n/g, '\n');

const goal = (id: string): Objective =>
  ({
    id,
    title: id,
    status: 'active',
    period_start: '2026-10-01',
    period_end: '2026-12-31',
  }) as Objective;

describe('Goals with no key results', () => {
  it('are not marked as behind pace', () => {
    const bundle = computeOkrMetrics({
      objectives: [goal('empty')],
      keyResults: [],
      checkIns: [],
      habitLogs: [],
      tasks: [],
      projects: [],
      todayStr: '2026-12-09',
    });
    expect(bundle.objectiveStateMap.get('empty')).not.toBe('behind_pace');
  });
});

describe('The tokens', () => {
  const tokens = read('renderer/styles/tokens.css');

  it('define every gap the stylesheets use', () => {
    expect(tokens).toContain('--space-1-5: 6px;');
  });

  it('give the small windows their own dark colour', () => {
    expect(tokens.match(/--surface-window: #262626;/g)).toHaveLength(2);
    for (const file of [
      'renderer/features/omnibar/OmnibarView.module.css',
      'renderer/features/quickadd/FloatingQuickAddModal.module.css',
      'renderer/features/pomodoro/MiniTimerView.module.css',
    ]) {
      expect(read(file)).toContain('background: var(--surface-window);');
    }
  });
});

describe('Custom groups', () => {
  it('close the picker once a new group is saved', () => {
    for (const file of ['renderer/features/projects/ProjectHeader.tsx', 'renderer/features/tasks/TaskList.tsx']) {
      const source = read(file);
      const saved = source.indexOf('onSaved={(savedGroup)');
      expect(source.indexOf('setIsCustomPickerOpen(false);', saved)).toBeGreaterThan(saved);
    }
  });
});

describe('The task details', () => {
  const panel = read('renderer/features/tasks/DetailPanel.tsx');

  it('count the reminder presets back from the due date', () => {
    expect(panel).toContain('onClick={() => setReminderBefore(60 * 60 * 1000)}');
    expect(panel).toContain('onClick={() => setReminderBefore(24 * 60 * 60 * 1000)}');
    expect(panel).toContain("currentTask.due_time || '09:00'");
  });

  it('open a property row with Enter and Space', () => {
    expect(panel).toContain("target.getAttribute('role') === 'button'");
    expect(panel).toContain('target.click();');
  });
});

describe('Keys', () => {
  it('let Esc close the tag pop-up alone', () => {
    const source = read('renderer/features/tags/TagPicker.tsx');
    expect(source).toContain("window.addEventListener('keydown', closeOnEscape, true);");
  });

  it('leave Enter and Space on a focused button to that button', () => {
    const source = read('renderer/hooks/useKeyboardShortcuts.ts');
    expect(source.indexOf('[role="button"]')).toBeGreaterThan(source.indexOf('if (isInput || isChoiceOpen()) return;'));
  });
});
