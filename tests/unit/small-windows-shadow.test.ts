import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import path from 'node:path';

const read = (file: string): string =>
  readFileSync(path.resolve(process.cwd(), 'src', file), 'utf8').replace(/\r\n/g, '\n');

const tokens = read('renderer/styles/tokens.css');

describe('The shadow round a small window', () => {
  it('has the same clear edge in the mini timer window and in its page', () => {
    const rim = /const RIM = (\d+);/.exec(read('main/window/timer-window.ts'))?.[1];
    expect(tokens).toContain(`--mini-rim: ${rim}px;`);
    expect(read('renderer/features/pomodoro/MiniTimerView.module.css')).toContain(
      'box-shadow: var(--mini-shadow);'
    );
  });

  it('sizes the quick bar window from the card and its edge', () => {
    expect(read('renderer/features/omnibar/OmnibarView.tsx')).toMatch(
      /ref=\{frameRef\}\s+className=\{styles\.omnibarOverlay\}/
    );
    expect(read('renderer/features/omnibar/OmnibarView.module.css')).toContain(
      'padding: var(--quickbar-rim);'
    );
  });
});

describe('An idle mini timer', () => {
  const view = read('renderer/features/pomodoro/MiniTimerView.tsx');

  it('starts a focus from Play, with your usual length', () => {
    expect(view).toContain("{ action: 'start' }");
    expect(read('renderer/stores/pomodoroStore.ts')).toContain('get().loadSettings().then(start)');
  });

  it('only fades when paused', () => {
    expect(view).toContain('faded={isPaused}');
  });

  it('shows Skip and the tick only while a focus runs', () => {
    expect(view.indexOf('{session && (')).toBeLessThan(view.indexOf('title="Skip"'));
  });
});
