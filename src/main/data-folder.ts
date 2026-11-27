import fs from 'node:fs';
import path from 'node:path';
import type { App } from 'electron';

/**
 * Where a run keeps its data. A run from the source folder (`npm run dev`, `npm run preview`, a script that starts
 * `electron .`) has the same app name as the installed app, so Electron gives both the same `userData` folder, and the
 * run from source would open, and migrate, the owner's real tasks. It gets a folder of its own instead, and its own
 * entries in the credential store, which is not a folder and is otherwise shared by name.
 */

/** The installed app's folder in Electron's `appData` folder. */
const INSTALLED_DATA_FOLDER = 'os11';

/** The folder of a run from source, beside it. */
export const DEV_DATA_FOLDER = 'os11-dev';

type DataFolderApp = Pick<App, 'isPackaged' | 'getName' | 'getPath' | 'setPath' | 'commandLine'>;

const samePath = (a: string, b: string): boolean => path.relative(a, b) === '';

/**
 * True when the run named a folder with `--user-data-dir` and Electron is using it. Electron ignores the argument
 * without saying so when it has no value or the folder cannot be made, and then stays in the installed app's folder.
 */
function usesNamedFolder(app: DataFolderApp): boolean {
  const named = app.commandLine.getSwitchValue('user-data-dir');
  if (!named) return false;
  const installed = path.join(app.getPath('appData'), app.getName());
  // Naming the installed app's folder is a choice too.
  return !samePath(app.getPath('userData'), installed) || samePath(named, installed);
}

/**
 * Moves `userData` to the development folder, unless this is the installed (packaged) app or the run named a folder with
 * `--user-data-dir`. Must be called before anything reads the path. `OS11_DB_PATH` is not affected: the database code
 * reads it before it asks for this folder.
 */
export function applyDataFolder(app: DataFolderApp): void {
  if (app.isPackaged || usesNamedFolder(app)) return;

  const folder = path.join(app.getPath('appData'), DEV_DATA_FOLDER);
  // setPath refuses a folder that does not exist. If it cannot be made, the error stops the start.
  fs.mkdirSync(folder, { recursive: true });
  app.setPath('userData', folder);
  console.log(`[OS11 Main] Run from source: data folder is ${folder}`);
}

/**
 * The service name to keep secrets under in the credential store (app lock PIN, sync secrets). The secrets follow the
 * data: `name` itself is for the installed app, and for a run from source that was pointed at the installed app's
 * folder, whose certificate file has to match the stored key. Everything else, tests included, gets `name (dev)`, so it
 * cannot read, replace or delete what the installed app stored.
 */
export function credentialService(app: Pick<App, 'isPackaged' | 'getPath'> | undefined, name: string): string {
  if (app?.isPackaged) return name;
  // `getPath` is missing outside Electron (the tests).
  if (app?.getPath && samePath(app.getPath('userData'), path.join(app.getPath('appData'), INSTALLED_DATA_FOLDER))) {
    return name;
  }
  return `${name} (dev)`;
}
