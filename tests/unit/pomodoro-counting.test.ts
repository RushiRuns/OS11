import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import Database from 'better-sqlite3';
import fs from 'fs';
import path from 'path';

const bridge = vi.hoisted(() => {
  const calls: { channel: string; payload: unknown }[] = [];
  const saved: Record<string, unknown> = {};
  const listeners: Record<string, (event: unknown, ...args: unknown[]) => void> = {};
  let made = 0;
  (globalThis as Record<string, unknown>).window = {
    electron: {
      invoke: async (channel: string, payload?: unknown) => {
        calls.push({ channel, payload });
        if (channel === 'pomodoro:start') return { ok: true, data: { id: `record-${++made}` } };
        if (channel === 'settings:get-all') return { ok: true, data: { ...saved } };
        return { ok: true, data: true };
      },
      on: (channel: string, listener: (event: unknown, ...args: unknown[]) => void) => {
        listeners[channel] = listener;
        return () => {};
      },
    },
  };
  return { calls, saved, listeners };
});

vi.mock('../../src/renderer/utils/audio.js', () => ({ playPomodoroSound: vi.fn() }));
vi.mock('../../src/renderer/stores/taskStore.js', () => ({
  useTaskStore: { getState: () => ({ tasksById: {}, loadTasks: async () => {} }) },
}));
vi.mock('../../src/renderer/stores/app-store.js', () => ({
  useAppStore: { getState: () => ({ setActiveListId: () => {} }) },
}));

import { usePomodoroStore } from '../../src/renderer/stores/pomodoroStore.js';
import { IPC } from '../../src/shared/ipc-channels.js';
import { PomodoroRepository } from '../../src/main/repositories/PomodoroRepository.js';
import { toISODateOnly } from '../../src/shared/utils/date.js';

const sent = (channel: string) => bridge.calls.filter((c) => c.channel === channel);
const state = () => usePomodoroStore.getState();

describe('Pomodoro counting (plan 43)', () => {
  beforeEach(async () => {
    vi.useFakeTimers();
    state().resetTimer();
    state().updateSettings({
      workMinutes: 25,
      breakMinutes: 5,
      longBreakMinutes: 15,
      sessionsBeforeLongBreak: 4,
      autoStart: false,
    });
    usePomodoroStore.setState({ sessionCount: 0 });
    bridge.calls.length = 0;
  });

  afterEach(() => {
    state().resetTimer();
    vi.useRealTimers();
  });

  it('records a finished focus interval once, and leaves the tomato to the main process', async () => {
    await state().startSession('task-1');
    await vi.advanceTimersByTimeAsync(25 * 60 * 1000);

    expect(sent(IPC.POMODORO.STOP)).toHaveLength(1);
    expect(sent(IPC.TASKS.INCREMENT_POMODORO)).toHaveLength(0);
  });

  it('records nothing for a skipped or reset interval', async () => {
    await state().startSession('task-1');
    await state().skipSession();
    state().resetTimer();

    expect(sent(IPC.POMODORO.STOP)).toHaveLength(0);
    expect(sent(IPC.TASKS.INCREMENT_POMODORO)).toHaveLength(0);
  });

  it('records an interval that waited for you to start it', async () => {
    await state().startSession();
    await vi.advanceTimersByTimeAsync(25 * 60 * 1000);
    expect(state().activeSession).toMatchObject({ type: 'short_break', isPaused: true });
    expect(sent(IPC.POMODORO.START)).toHaveLength(1);

    state().resumeSession();
    await vi.advanceTimersByTimeAsync(5 * 60 * 1000);

    expect(sent(IPC.POMODORO.START)).toHaveLength(2);
    expect(sent(IPC.POMODORO.STOP)).toHaveLength(2);
    expect(sent(IPC.POMODORO.STOP)[1].payload).toMatchObject({ id: expect.stringMatching(/^record-/) });
  });

  it('saves a changed setting and reads it back', async () => {
    state().updateSettings({ workMinutes: 45, soundAlert: 'bell' });
    expect(sent(IPC.SETTINGS.SET).map((c) => c.payload)).toEqual([
      { key: 'pomodoro_work_minutes', value: 45 },
      { key: 'pomodoro_sound', value: 'bell' },
    ]);

    Object.assign(bridge.saved, {
      pomodoro_work_minutes: 50,
      pomodoro_break_minutes: 'rubbish',
      pomodoro_auto_start: true,
      pomodoro_sound: 'calm',
    });
    await state().loadSettings();

    expect(state().settings).toMatchObject({
      workMinutes: 50,
      breakMinutes: 5,
      autoStart: true,
      soundAlert: 'calm',
    });
  });

  it('starts the minutes the quick bar asks for', async () => {
    bridge.listeners['pomodoro:remote-action']({}, { action: 'start', minutes: 50 });
    await vi.advanceTimersByTimeAsync(0);

    expect(state().activeSession).toMatchObject({ type: 'work', durationSeconds: 3000, isPaused: false });
    expect(sent(IPC.POMODORO.START)[0].payload).toMatchObject({ type: 'work', duration_seconds: 3000 });
  });

  it('counts focus only in the totals for today', () => {
    const db = new Database(':memory:');
    db.exec(fs.readFileSync(path.resolve(__dirname, '../../src/main/migrations/0001_initial_schema.sql'), 'utf8'));
    const repo = new PomodoroRepository(db);
    repo.complete(repo.create({ type: 'work', duration_seconds: 1500 }).id);
    repo.complete(repo.create({ type: 'short_break', duration_seconds: 300 }).id);
    repo.complete(repo.create({ type: 'long_break', duration_seconds: 900 }).id);

    const today = toISODateOnly();
    expect(repo.getStats(today, today)).toMatchObject({ totalSessions: 1, totalMinutes: 25 });
    db.close();
  });
});
