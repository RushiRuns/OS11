// Starts the built app on a throwaway data folder for the rebuild screenshots, and ends it again.
const { _electron } = require('playwright');
const fs = require('fs');
const os = require('os');
const path = require('path');

const root = path.resolve(__dirname, '../..');
const PROFILE_BUTTON = '[aria-label="User profile and menu"]';

async function mainWindow(app) {
  for (let i = 0; i < 60; i++) {
    for (const win of app.windows()) {
      const ready = await win
        .locator(PROFILE_BUTTON)
        .count()
        .catch(() => 0);
      if (ready) return win;
    }
    await new Promise((r) => setTimeout(r, 500));
  }
  throw new Error('The main window did not appear. Did "npm run build" succeed?');
}

async function start() {
  const data = fs.mkdtempSync(path.join(os.tmpdir(), 'os11-shot-'));
  const env = { ...process.env };
  delete env.OS11_DB_PATH;
  delete env.ELECTRON_RUN_AS_NODE;
  delete env.VITE_DEV_SERVER_URL;
  const quiet = path.join(__dirname, 'quiet.cjs');
  const app = await _electron.launch({
    args: ['-r', quiet, '.', `--user-data-dir=${data}`],
    cwd: root,
    env,
  });
  if (!(await app.evaluate(() => global.os11Quiet === true))) {
    await stop(app, data);
    throw new Error('Stopped: the windows of the test copy could not be kept off your screen.');
  }
  const used = await app.evaluate(({ app: a }) => a.getPath('userData'));
  if (path.resolve(used).toLowerCase() !== path.resolve(data).toLowerCase()) {
    await stop(app, data);
    throw new Error(`Stopped: the app is using ${used}, not the throwaway folder.`);
  }
  // The made-up data must not put notifications on your desktop. This changes the running test copy only;
  // the app still lists them in its notification centre.
  const muted = await app.evaluate(({ Notification }) => {
    Notification.isSupported = () => false;
    Notification.prototype.show = () => {};
    return Notification.isSupported() === false;
  });
  if (!muted) {
    await stop(app, data);
    throw new Error('Stopped: the notifications of the test copy could not be turned off.');
  }
  return { app, data };
}

// The app ignores a first request to quit, so app.close() would wait for ever.
// It is ended outright instead, which is safe because its data is throwaway.
async function stop(app, data) {
  const child = app.process();
  const gone = new Promise((resolve) => child.once('exit', resolve));
  await app.evaluate(({ app: a }) => a.exit(0)).catch(() => {});
  await Promise.race([gone, new Promise((r) => setTimeout(r, 10000))]);
  try {
    fs.rmSync(data, { recursive: true, force: true, maxRetries: 10, retryDelay: 300 });
  } catch {
    console.warn(`Could not delete the throwaway folder ${data}`);
  }
}

/** Sends one message to the app, as its own screens do, and returns the answer. */
async function call(win, channel, payload) {
  const result = await win.evaluate(
    ([c, p]) => window.electron.invoke(c, p),
    [channel, payload]
  );
  if (!result || !result.ok) {
    throw new Error(`${channel} failed: ${result ? result.error : 'no answer'}`);
  }
  return result.data;
}

module.exports = { root, start, stop, mainWindow, call, PROFILE_BUTTON };
