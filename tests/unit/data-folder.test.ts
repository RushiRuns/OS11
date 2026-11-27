import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { applyDataFolder, DEV_DATA_FOLDER } from '../../src/main/data-folder';

const h = vi.hoisted(() => ({ app: null as unknown }));

vi.mock('electron', () => ({
  get app() {
    return h.app;
  },
}));

let appData: string;

beforeEach(() => {
  appData = fs.mkdtempSync(path.join(os.tmpdir(), 'os11-data-folder-'));
  vi.spyOn(console, 'log').mockImplementation(() => undefined);
});

afterEach(() => {
  vi.restoreAllMocks();
  fs.rmSync(appData, { recursive: true, force: true });
});

/**
 * Electron's `app`, as far as the folder choice uses it. `userDataDir` is what `--user-data-dir` was given;
 * `ignored` is for a folder Electron could not make, where it stays in the default one without saying so.
 */
function fakeApp(options: { isPackaged: boolean; userDataDir?: string; ignored?: boolean }) {
  const paths: Record<string, string> = {
    appData,
    userData: (!options.ignored && options.userDataDir) || path.join(appData, 'os11'),
  };
  return {
    isPackaged: options.isPackaged,
    getName: () => 'os11',
    commandLine: {
      getSwitchValue: (name: string) => (name === 'user-data-dir' ? (options.userDataDir ?? '') : ''),
    },
    getPath: vi.fn((name: string) => paths[name]),
    setPath: vi.fn((name: string, value: string) => {
      // As Electron does: the folder has to exist already.
      if (!fs.existsSync(value)) throw new Error(`No such folder: ${value}`);
      paths[name] = value;
    }),
  };
}

type FakeApp = ReturnType<typeof fakeApp>;
const apply = (app: FakeApp) => applyDataFolder(app as never);

describe('Data folder', () => {
  it('gives a run from source its own folder beside the installed one, and makes it', () => {
    const app = fakeApp({ isPackaged: false });

    apply(app);

    expect(DEV_DATA_FOLDER).toBe('os11-dev');
    expect(app.getPath('userData')).toBe(path.join(appData, 'os11-dev'));
    expect(fs.existsSync(path.join(appData, 'os11-dev'))).toBe(true);
    expect(fs.existsSync(path.join(appData, 'os11'))).toBe(false);
  });

  it('keeps what is already in the development folder', () => {
    const database = path.join(appData, DEV_DATA_FOLDER, 'os11.db');
    fs.mkdirSync(path.dirname(database));
    fs.writeFileSync(database, 'tasks of an earlier run');

    apply(fakeApp({ isPackaged: false }));

    expect(fs.readFileSync(database, 'utf8')).toBe('tasks of an earlier run');
  });

  it('leaves the installed app where it is', () => {
    const app = fakeApp({ isPackaged: true });

    apply(app);

    expect(app.setPath).not.toHaveBeenCalled();
    expect(app.getPath('userData')).toBe(path.join(appData, 'os11'));
    expect(fs.readdirSync(appData)).toEqual([]);
  });

  it('lets --user-data-dir win in a run from source', () => {
    const chosen = path.join(appData, 'throwaway');
    const app = fakeApp({ isPackaged: false, userDataDir: chosen });

    apply(app);

    expect(app.setPath).not.toHaveBeenCalled();
    expect(app.getPath('userData')).toBe(chosen);
    expect(fs.readdirSync(appData)).toEqual([]);
  });

  it('does not count --user-data-dir without a value as a choice', () => {
    const app = fakeApp({ isPackaged: false, userDataDir: '' });

    apply(app);

    expect(app.getPath('userData')).toBe(path.join(appData, DEV_DATA_FOLDER));
  });

  it('does not stay in the installed folder when Electron could not use the named one', () => {
    const app = fakeApp({ isPackaged: false, userDataDir: path.join(appData, 'unusable'), ignored: true });

    apply(app);

    expect(app.getPath('userData')).toBe(path.join(appData, DEV_DATA_FOLDER));
  });

  it('opens the installed folder only when the run names it', () => {
    const installed = path.join(appData, 'os11');
    const app = fakeApp({ isPackaged: false, userDataDir: installed + path.sep });

    apply(app);

    expect(app.setPath).not.toHaveBeenCalled();
  });

  it('does not carry on with the installed folder when its own cannot be made', () => {
    fs.writeFileSync(path.join(appData, DEV_DATA_FOLDER), 'a file where the folder should go');

    expect(() => apply(fakeApp({ isPackaged: false }))).toThrow();
  });

  it('is applied by loading the start module', async () => {
    const app = fakeApp({ isPackaged: false });
    h.app = app;

    await import('../../src/main/data-folder-at-start');

    expect(app.getPath('userData')).toBe(path.join(appData, DEV_DATA_FOLDER));
  });

  it('is loaded before everything else in the main process', () => {
    const entry = fs.readFileSync(path.resolve(__dirname, '../../src/main/index.ts'), 'utf8');
    const imports = [...entry.matchAll(/^import\s+(?:[^'"]*from\s+)?['"]([^'"]+)['"]/gm)].map((m) => m[1]);

    expect(imports[0]).toBe('./data-folder-at-start.js');
  });
});
