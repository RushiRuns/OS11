import { describe, it, expect } from 'vitest';
import Database from 'better-sqlite3';
import path from 'node:path';
import { runMigrations } from '../../src/main/migrations/runner.js';
import { trackDatabase } from '../../src/main/sync/tracked-db.js';
import { flushDirty, getClock, getDeviceId } from '../../src/main/sync/tracker.js';
import { createStoredClock, compareHlc } from '../../src/main/sync/hlc.js';

/**
 * One database must have one clock, however it is reached. The app reaches its database through the raw handle (the
 * write hooks) and through the tracking wrapper (the sweeper, the repositories); before this was fixed each had its own
 * clock and two writes in the same millisecond got the same value.
 */
function migrated() {
  const raw = new Database(':memory:');
  raw.pragma('foreign_keys = ON');
  runMigrations(raw, path.resolve(__dirname, '../../src/main/migrations'));
  raw.prepare('DELETE FROM sync_queue').run();
  return raw;
}

const hlcOf = (payload: string) => Object.values(JSON.parse(payload) as Record<string, { hlc: string }>)[0].hlc;

describe('One database, one clock', () => {
  it('never issues the same value twice when writes alternate between the raw handle and the wrapper, in one millisecond', () => {
    const raw = migrated();
    try {
      const wrapper = trackDatabase(raw);
      const sameMillisecond = () => 1_800_000_000_000;
      for (let i = 0; i < 12; i++) {
        const handle = i % 2 === 0 ? raw : wrapper;
        handle.prepare("INSERT INTO tasks (id, title, created_at, updated_at) VALUES (?, 't', 'x', 'x')").run(`t${i}`);
        flushDirty(handle, { now: sameMillisecond });
      }
      const hlcs = (raw.prepare('SELECT payload FROM sync_queue ORDER BY seq').all() as Array<{ payload: string }>).map((r) => hlcOf(r.payload));
      expect(hlcs).toHaveLength(12);
      expect(new Set(hlcs).size).toBe(12);
      expect([...hlcs].sort(compareHlc)).toEqual(hlcs); // and always going up
    } finally {
      raw.close();
    }
  });

  it('is the same clock whether it is asked for through the wrapper or the raw handle', () => {
    const raw = migrated();
    try {
      const wrapper = trackDatabase(raw);
      expect(getClock(wrapper)).toBe(getClock(raw));
      expect(getDeviceId(wrapper)).toBe(getDeviceId(raw));
    } finally {
      raw.close();
    }
  });

  it('lets a second clock object on the same database carry on after the first, in the same millisecond', () => {
    const raw = migrated();
    try {
      const device = getDeviceId(raw);
      const first = createStoredClock(raw, device, () => 5_000);
      const second = createStoredClock(raw, device, () => 5_000);
      const issued = [first.tick(), second.tick(), first.tick(), second.tick(), first.tick()];
      expect(new Set(issued).size).toBe(5);
      expect([...issued].sort(compareHlc)).toEqual(issued);
      expect(raw.prepare('SELECT last_hlc FROM sync_local_state').get()).toEqual({ last_hlc: issued[4] });
    } finally {
      raw.close();
    }
  });

  it('also folds in a remote value on top of what another clock stored', () => {
    const raw = migrated();
    try {
      const device = getDeviceId(raw);
      const a = createStoredClock(raw, device, () => 5_000);
      const b = createStoredClock(raw, device, () => 5_000);
      const fromA = a.tick();
      const merged = b.receive('0000000004000-0009-aaaa0001');
      expect(compareHlc(merged, fromA)).toBeGreaterThan(0);
    } finally {
      raw.close();
    }
  });
});
