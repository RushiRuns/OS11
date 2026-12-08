import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import path from 'node:path';

const read = (file: string): string =>
  readFileSync(path.resolve(process.cwd(), 'src/renderer/features/pomodoro', file), 'utf8');

describe('The Pomodoro screen', () => {
  const view = read('PomodoroView.tsx');
  const picker = read('TaskPicker.tsx');
  const css = read('PomodoroView.module.css');

  it('says how much focus today had, under a short title', () => {
    expect(view).toContain('>Pomodoro</h1>');
    expect(view).toContain('of focus today');
    expect(view).not.toContain('statsGrid');
  });

  it('uses no emoji, inline style or colour of its own', () => {
    for (const source of [view, picker, read('Tomato.tsx')]) {
      expect(source).not.toMatch(/\p{Extended_Pictographic}/u);
      expect(source).not.toContain('style={');
    }
    expect(css).not.toMatch(/#[0-9a-f]{3,8}\b|rgba?\(|!important/i);
  });

  it('keeps a task chosen before the timer starts', () => {
    expect(view).toContain('setChosenTaskId(id);');
    expect(view).toContain("startSession(taskId, 'work')");
  });

  it('lists My Day first and searches every unfinished task', () => {
    expect(picker).toContain('t.my_day_date === today');
    expect(picker).toContain('!t.completed_at && !t.is_trashed');
    expect(picker).toContain('Search tasks');
    expect(picker).toContain('No task');
  });

  it('keeps every choice of the timer settings', () => {
    expect(view).toContain('[15, 20, 25, 30, 45, 50, 60]');
    expect(view).toContain('[3, 5, 10]');
    expect(view).toContain('[10, 15, 20, 30]');
    expect(view).toContain('[2, 3, 4, 5]');
    for (const sound of ['chime', 'bell', 'digital', 'calm', 'none']) {
      expect(view).toContain(`value: '${sound}'`);
    }
    expect(view).toContain('Start breaks and focus automatically');
  });

  it('still takes a dropped task', () => {
    expect(view).toContain("useDroppable({ id: 'pomodoro-card-drop' })");
    expect(view).toContain("getData('text/plain')");
  });
});
