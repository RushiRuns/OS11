import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import Database from 'better-sqlite3';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { runMigrations } from '../../src/main/migrations/runner.js';

/**
 * The Electron half of sync, with Electron, the credential store and the network announcement replaced: what is checked
 * is the wiring (what the main window is told, what happens at quit, what the handlers accept), never a real port.
 */

const h = vi.hoisted(() => ({
  handlers: new Map<string, (event: unknown, payload?: unknown) => Promise<unknown>>(),
  send: vi.fn(),
  userData: { path: '' },
  db: { current: null as unknown },
  secretServices: [] as string[],
}));

vi.mock('electron', () => ({
  app: { getPath: () => h.userData.path },
  ipcMain: { handle: (channel: string, fn: (event: unknown, payload?: unknown) => Promise<unknown>) => h.handlers.set(channel, fn) },
}));
vi.mock('../../src/main/repositories/db.js', () => ({ getDb: () => h.db.current }));
vi.mock('../../src/main/window/main-window.js', () => ({ getMainWindow: () => ({ isDestroyed: () => false, webContents: { send: h.send } }) }));
vi.mock('../../src/main/sync/secret-store.js', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../../src/main/sync/secret-store.js')>();
  class NamedMemoryStore extends actual.MemorySecretStore {
    constructor(service: string) {
      super();
      h.secretServices.push(service);
    }
  }
  return { ...actual, KeytarSecretStore: NamedMemoryStore }; // never the real credential store of this computer
});
vi.mock('../../src/main/sync/discovery.js', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../../src/main/sync/discovery.js')>();
  return { ...actual, advertiseWithBonjour: vi.fn(async () => ({ ok: false as const, reason: 'not in tests' })) }; // never the real network
});

import { IPC } from '../../src/shared/ipc-channels.js';

describe('Sync in the app: the Electron wiring', () => {
  let db: Database.Database;

  beforeEach(() => {
    vi.resetModules();
    h.handlers.clear();
    h.send.mockClear();
    h.userData.path = fs.mkdtempSync(path.join(os.tmpdir(), 'os11-app-sync-main-'));
    db = new Database(':memory:');
    db.pragma('foreign_keys = ON');
    runMigrations(db, path.resolve(__dirname, '../../src/main/migrations'));
    h.db.current = db;
  });
  afterEach(() => {
    db.close();
    fs.rmSync(h.userData.path, { recursive: true, force: true });
  });

  async function setUp(hooks = {}) {
    const main = await import('../../src/main/sync/app-sync-main.js');
    const handlers = await import('../../src/main/ipc/sync-handlers.js');
    const sync = main.startAppSync(hooks);
    handlers.registerSyncHandlers();
    return { main, sync };
  }
  const call = (channel: string, payload?: unknown) => h.handlers.get(channel)!({}, payload) as Promise<{ ok: boolean; data?: unknown; error?: string }>;

  it('keeps the secrets of a run from source apart from the installed app', async () => {
    h.secretServices.length = 0;
    await setUp();
    expect(h.secretServices).toEqual(['OS11 Sync (dev)']);
  });

  it('does not start the server when the owner has not turned sync on', async () => {
    await setUp();
    await new Promise((r) => setTimeout(r, 30));
    const state = await call(IPC.SYNC.GET_STATE);
    expect(state).toMatchObject({ ok: true, data: { enabled: false, running: false, peers: [] } });
  });

  it('registers every channel the page uses', async () => {
    await setUp();
    for (const channel of [IPC.SYNC.GET_STATE, IPC.SYNC.SET_ENABLED, IPC.SYNC.GET_PAIRING_CODE, IPC.SYNC.NEW_PAIRING_CODE, IPC.SYNC.UNPAIR, IPC.SYNC.APPLY_ANYWAY]) {
      expect(h.handlers.has(channel), channel).toBe(true);
    }
  });

  it('answers "no code" while it is off, and tells the main window when the state changes', async () => {
    await setUp();
    expect(await call(IPC.SYNC.GET_PAIRING_CODE)).toEqual({ ok: true, data: { ok: false, reason: 'not_running' } });
    const result = await call(IPC.SYNC.SET_ENABLED, false);
    expect(result.ok).toBe(true);
    expect(h.send).toHaveBeenCalledWith(IPC.SYNC.STATE_CHANGED, expect.objectContaining({ enabled: false }));
  });

  it('accepts only what makes sense from the page', async () => {
    await setUp();
    expect(await call(IPC.SYNC.SET_ENABLED, 'yes')).toEqual({ ok: false, error: 'Sync can only be turned on or off.' });
    expect(await call(IPC.SYNC.SET_ENABLED, undefined)).toMatchObject({ ok: false });
    expect(await call(IPC.SYNC.UNPAIR, { id: 'x' })).toEqual({ ok: false, error: 'Which phone?' });
    expect(await call(IPC.SYNC.UNPAIR, '../../etc')).toEqual({ ok: false, error: 'Which phone?' });
    expect(await call(IPC.SYNC.APPLY_ANYWAY, '')).toEqual({ ok: false, error: 'Which phone?' });
    expect(await call(IPC.SYNC.APPLY_ANYWAY, 'x'.repeat(200))).toEqual({ ok: false, error: 'Which phone?' });
  });

  it('answers with an error, not a crash, when sync was never set up', async () => {
    const handlers = await import('../../src/main/ipc/sync-handlers.js');
    handlers.registerSyncHandlers();
    expect(await call(IPC.SYNC.GET_STATE)).toEqual({ ok: false, error: 'Sync has not been set up yet.' });
  });

  describe('quitting the app', () => {
    it('lets sync close first, then quits again; the second time it does not hold the quit', async () => {
      const { main } = await setUp();
      const order: string[] = [];
      const event = { preventDefault: () => order.push('held') };
      expect(main.stopAppSyncBeforeQuit(event, () => order.push('quit'))).toBe(true);
      expect(order).toEqual(['held']); // nothing quits until it has closed
      await vi.waitFor(() => expect(order).toEqual(['held', 'quit']));

      const again: string[] = [];
      expect(main.stopAppSyncBeforeQuit({ preventDefault: () => again.push('held') }, () => again.push('quit'))).toBe(false);
      expect(again).toEqual([]);
    });

    it('quits anyway when sync is slow to close, once and only after the wait', async () => {
      const { main, sync } = await setUp();
      vi.spyOn(sync, 'shutdown').mockImplementation(() => new Promise<void>(() => undefined)); // never answers
      vi.useFakeTimers();
      try {
        const calls: string[] = [];
        expect(main.stopAppSyncBeforeQuit({ preventDefault: () => calls.push('held') }, () => calls.push('quit'))).toBe(true);
        vi.advanceTimersByTime(main.SHUTDOWN_WAIT_MS - 1);
        expect(calls).toEqual(['held']); // still waiting
        vi.advanceTimersByTime(1);
        expect(calls).toEqual(['held', 'quit']);
        vi.advanceTimersByTime(60_000);
        expect(calls).toEqual(['held', 'quit']); // only once
      } finally {
        vi.useRealTimers();
      }
    });

    it('does not quit twice when sync closes in time', async () => {
      const { main } = await setUp();
      vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
      try {
        const calls: string[] = [];
        main.stopAppSyncBeforeQuit({ preventDefault: () => calls.push('held') }, () => calls.push('quit'));
        await vi.waitFor(() => expect(calls).toEqual(['held', 'quit']));
        vi.advanceTimersByTime(main.SHUTDOWN_WAIT_MS * 2); // the wait was cancelled
        expect(calls).toEqual(['held', 'quit']);
      } finally {
        vi.useRealTimers();
      }
    });

    it('does not hold the quit when sync was never set up', async () => {
      const main = await import('../../src/main/sync/app-sync-main.js');
      const held: string[] = [];
      expect(main.stopAppSyncBeforeQuit({ preventDefault: () => held.push('held') }, () => held.push('quit'))).toBe(false);
      expect(held).toEqual([]);
    });
  });

  it('keeps the owner\'s choice in the settings table, so it survives a restart of the app', async () => {
    const { sync } = await setUp();
    await sync.setEnabled(false);
    expect(db.prepare("SELECT value FROM settings WHERE key = 'sync_enabled'").get()).toEqual({ value: 'false' });
  });
});
