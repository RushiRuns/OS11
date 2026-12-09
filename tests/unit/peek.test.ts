import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';

let subtasks: { id: string; title: string; is_completed: number; is_trashed: number }[] = [];
vi.mock('../../src/renderer/services/ipc.js', () => ({
  ipc: { invoke: vi.fn(async () => subtasks), on: vi.fn(() => () => {}) },
  invoke: vi.fn(),
}));

import {
  usePeek,
  closePeek,
  restOnTitle,
  leavePeek,
  pressFinishKey,
  releaseFinishKey,
  PEEK_REST_MS,
  PEEK_HOLD_MS,
} from '../../src/renderer/features/tasks/peek.js';

const element = {
  isConnected: true,
  getBoundingClientRect: () => ({ top: 10, bottom: 50, left: 20 }),
  querySelector: () => null,
} as unknown as HTMLElement;
const row = (notes = '') => ({ task: { id: 't1', title: 'Call the bank' } as never, notes, element });
const wait = (ms: number) => vi.advanceTimersByTimeAsync(ms);

beforeEach(() => {
  vi.useFakeTimers();
  vi.stubGlobal('window', { addEventListener: () => {}, removeEventListener: () => {} });
  subtasks = [];
});
afterEach(() => {
  closePeek();
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe('Peeking with the pointer', () => {
  it('shows the card after a second on the title, not before', async () => {
    restOnTitle(row('Have the statement open'));
    await wait(PEEK_REST_MS - 1);
    expect(usePeek.getState().peek).toBeNull();
    await wait(1);
    expect(usePeek.getState().peek?.notes).toBe('Have the statement open');
  });

  it('shows nothing when the pointer leaves first, or the task has nothing to show', async () => {
    restOnTitle(row('Notes'));
    await wait(300);
    leavePeek();
    await wait(PEEK_REST_MS);
    expect(usePeek.getState().peek).toBeNull();

    restOnTitle(row());
    await wait(PEEK_REST_MS);
    expect(usePeek.getState().peek).toBeNull();
  });
});

describe('Peeking with the finish key', () => {
  it('finishes on a short press', async () => {
    pressFinishKey('Space', row('Notes'));
    await wait(100);
    expect(releaseFinishKey('Space', 't1')).toBe(true);
    await wait(PEEK_HOLD_MS);
    expect(usePeek.getState().peek).toBeNull();
  });

  it('peeks and finishes nothing when held', async () => {
    subtasks = [{ id: 's1', title: 'Find the statement', is_completed: 1, is_trashed: 0 }];
    pressFinishKey('Space', row());
    await wait(PEEK_HOLD_MS);
    expect(usePeek.getState().peek?.subtasks).toHaveLength(1);
    expect(releaseFinishKey('Space', 't1')).toBe(false);
    // Letting go of the key leaves the card, and the pointer does not close it
    leavePeek();
    await wait(500);
    expect(usePeek.getState().peek).not.toBeNull();
  });

  it('still finishes a held task that has nothing to show', async () => {
    pressFinishKey('Space', row());
    await wait(PEEK_HOLD_MS * 3);
    expect(releaseFinishKey('Space', 't1')).toBe(true);
  });

  it('takes no release without a press', () => {
    expect(releaseFinishKey('Space', 't1')).toBe(false);
  });
});
