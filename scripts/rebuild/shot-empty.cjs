// Screenshots the two Goals empty states in the real app, in light and dark.
// Uses a throwaway data folder, so your own tasks are never opened.
//
//   npm run build
//   node scripts/rebuild/shot-empty.cjs before
//   node scripts/rebuild/shot-empty.cjs after
const { _electron } = require('playwright');
const fs = require('fs');
const os = require('os');
const path = require('path');

const stage = process.argv[2];
if (!['before', 'after'].includes(stage)) {
  console.error('Usage: node scripts/rebuild/shot-empty.cjs before|after');
  process.exit(1);
}
const root = path.resolve(__dirname, '../..');
const out = path.join(root, 'docs/rebuild/shots', stage);
const data = fs.mkdtempSync(path.join(os.tmpdir(), 'os11-shot-'));

async function mainWindow(app) {
  for (let i = 0; i < 60; i++) {
    for (const win of app.windows()) {
      const ready = await win
        .locator('[aria-label="User profile and menu"]')
        .count()
        .catch(() => 0);
      if (ready) return win;
    }
    await new Promise((r) => setTimeout(r, 500));
  }
  throw new Error('The main window did not appear. Did "npm run build" succeed?');
}

async function run() {
  fs.mkdirSync(out, { recursive: true });
  const env = { ...process.env };
  delete env.OS11_DB_PATH;
  delete env.ELECTRON_RUN_AS_NODE;
  const app = await _electron.launch({ args: ['.', `--user-data-dir=${data}`], cwd: root, env });
  try {
    const used = await app.evaluate(({ app: a }) => a.getPath('userData'));
    if (path.resolve(used).toLowerCase() !== path.resolve(data).toLowerCase()) {
      throw new Error(`Stopped: the app is using ${used}, not the throwaway folder.`);
    }
    let win = await mainWindow(app);
    await win.evaluate(() =>
      window.electron.invoke('settings:set', { key: 'onboarding_completed', value: true })
    );
    await win.reload();
    win = await mainWindow(app);
    await win.setViewportSize({ width: 1340, height: 910 });

    await win.locator('[aria-label="User profile and menu"]').click();
    await win.getByText('Goals', { exact: true }).last().click();
    await win.getByText('No goals yet').waitFor();

    async function both(name) {
      for (const theme of ['light', 'dark']) {
        await win.evaluate((t) => document.documentElement.setAttribute('data-theme', t), theme);
        await win.waitForTimeout(500);
        await win.screenshot({ path: path.join(out, `${name}-${theme}.png`) });
        console.log(`saved docs/rebuild/shots/${stage}/${name}-${theme}.png`);
      }
    }

    await both('goals-empty');
    await win.getByRole('button', { name: 'Search Goals' }).click();
    await win.getByRole('searchbox', { name: 'Search Goals' }).fill('garden');
    await win.getByText('No matching goals').waitFor();
    await both('goals-search-empty');
  } finally {
    await stop(app);
  }
}

// The app ignores a first request to quit, so app.close() would wait for ever.
// It is ended outright instead, which is safe because its data is throwaway.
async function stop(app) {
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

run().then(
  () => process.exit(0),
  (error) => {
    console.error(error.message);
    process.exit(1);
  }
);
