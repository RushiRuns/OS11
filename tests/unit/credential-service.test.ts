import { describe, it, expect, vi, beforeEach, afterAll } from 'vitest';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { credentialService } from '../../src/main/data-folder';
import { AppLockService } from '../../src/main/services/security/AppLockService';
import type { SettingsRepository } from '../../src/main/repositories/SettingsRepository';
import * as keytar from '../helpers/memory-keytar';

const h = vi.hoisted(() => ({ app: undefined as unknown }));

vi.mock('electron', () => ({
  get app() {
    return h.app;
  },
}));
vi.mock('keytar', () => import('../helpers/memory-keytar')); // never the real credential store of this computer

// A real folder: removing a PIN also looks for the fallback file in the data folder.
const appData = fs.mkdtempSync(path.join(os.tmpdir(), 'os11-credential-service-'));
afterAll(() => fs.rmSync(appData, { recursive: true, force: true }));

/** Electron's `app` for a run that keeps its data in `userData`. */
function fakeApp(isPackaged: boolean, userData: string) {
  const paths: Record<string, string> = { appData, userData };
  return { isPackaged, getPath: (name: string) => paths[name] };
}

const installedApp = fakeApp(true, path.join(appData, 'os11'));
const runFromSource = fakeApp(false, path.join(appData, 'os11-dev'));
const nameFor = (app: unknown) => credentialService(app as never, 'OS11');

describe('Credential store names', () => {
  it('keeps the installed app under its own name', () => {
    expect(nameFor(installedApp)).toBe('OS11');
    expect(credentialService(installedApp as never, 'OS11 Sync')).toBe('OS11 Sync');
  });

  it('keeps the installed app under its own name wherever its data is', () => {
    expect(nameFor(fakeApp(true, path.join(appData, 'moved')))).toBe('OS11');
  });

  it('gives a run from source another name', () => {
    expect(nameFor(runFromSource)).toBe('OS11 (dev)');
    expect(credentialService(runFromSource as never, 'OS11 Sync')).toBe('OS11 Sync (dev)');
  });

  it('gives a run with a folder of its own the other name too', () => {
    expect(nameFor(fakeApp(false, path.join(appData, 'throwaway')))).toBe('OS11 (dev)');
  });

  it('follows the data when a run from source is pointed at the installed folder', () => {
    expect(nameFor(fakeApp(false, path.join(appData, 'os11') + path.sep))).toBe('OS11');
  });

  it('uses the other name when there is no Electron app to ask', () => {
    expect(nameFor(undefined)).toBe('OS11 (dev)');
    expect(nameFor({})).toBe('OS11 (dev)');
  });
});

describe('The app lock PIN', () => {
  const settings = new Map<string, unknown>();
  const repository = {
    get: (key: string, fallback: unknown) => settings.get(key) ?? fallback,
    set: (key: string, value: unknown) => void settings.set(key, value),
  } as unknown as SettingsRepository;

  beforeEach(() => {
    settings.clear();
    keytar.entries.clear();
    keytar.entries.set('OS11/app_pin', '9876'); // what the installed app stored
  });

  it('is set, checked and removed by a run from source without touching the installed one', async () => {
    h.app = runFromSource;
    const lock = new AppLockService(repository);

    await lock.setPin('1234');
    expect(keytar.entries.get('OS11 (dev)/app_pin')).toBe('1234');
    expect(await lock.verifyPin('9876')).toBe(false);
    expect(await lock.verifyPin('1234')).toBe(true);

    await lock.setEnabled(false, '1234');
    expect([...keytar.entries]).toEqual([['OS11/app_pin', '9876']]);
  });

  it('stays where it was for the installed app', async () => {
    h.app = installedApp;
    const lock = new AppLockService(repository);

    expect(await lock.verifyPin('9876')).toBe(true);
    await lock.setPin('4321');
    expect([...keytar.entries]).toEqual([['OS11/app_pin', '4321']]);
  });
});
