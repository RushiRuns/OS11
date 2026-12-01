// Turns the exported design boards into pictures (foundation step F8).
// It opens static files in hidden windows: no app, no user data, no network.
//
//   npx electron scripts/rebuild/render-designs.cjs [word ...]
//
// With words, only boards whose name contains one of them are rendered.
// The boards and their sizes are listed in docs/rebuild/designs/boards/boards.json.
const { app, BrowserWindow, session } = require('electron');
const fs = require('fs');
const path = require('path');

const root = path.resolve(__dirname, '..', '..');
const designs = path.join(root, 'docs', 'rebuild', 'designs');
const boardsDir = path.join(designs, 'boards');
const fontFile = path.join(root, 'src', 'renderer', 'assets', 'fonts', 'inter-variable.woff2');
const words = process.argv.slice(2).filter((arg) => !arg.startsWith('-') && !arg.endsWith('.cjs'));
const AT_ONCE = 4;
const SETTLE_MS = 1000;
const STILL_MS = 300;
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

app.commandLine.appendSwitch('force-device-scale-factor', '1');
app.on('window-all-closed', () => {});

// Some boards fade in: wait until two pictures in a row are the same.
async function stillPicture(win) {
  let last = await win.webContents.capturePage();
  for (let tries = 0; tries < 20; tries += 1) {
    await sleep(STILL_MS);
    const next = await win.webContents.capturePage();
    if (next.toBitmap().equals(last.toBitmap())) return next;
    last = next;
  }
  return last;
}

async function picture(board, fontCss) {
  const win = new BrowserWindow({
    width: board.width,
    height: board.height,
    useContentSize: true,
    frame: false,
    show: false,
    enableLargerThanScreen: true,
    webPreferences: { offscreen: true, javascript: false, sandbox: true },
  });
  try {
    // A new window is no taller than the screen; asking again allows taller boards.
    win.setContentSize(board.width, board.height);
    await win.loadFile(path.join(boardsDir, `${board.name}.dc.html`));
    await win.webContents.insertCSS(fontCss);
    await sleep(SETTLE_MS);
    const image = await stillPicture(win);
    const size = image.getSize();
    if (size.width !== board.width || size.height !== board.height) {
      throw new Error(`came out ${size.width}x${size.height}, not ${board.width}x${board.height}`);
    }
    return image;
  } finally {
    win.destroy();
  }
}

async function render(board, fontCss) {
  const image = await picture(board, fontCss);
  const file = path.join(designs, 'screens', board.folder, `${board.name}.png`);
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, image.toPNG());
}

app.whenReady().then(async () => {
  session.defaultSession.webRequest.onBeforeRequest(
    { urls: ['http://*/*', 'https://*/*', 'ws://*/*', 'wss://*/*'] },
    (details, callback) => callback({ cancel: true }),
  );
  const font = fs.readFileSync(fontFile).toString('base64');
  const fontCss = `@font-face { font-family: "Inter"; font-weight: 100 900; src: url(data:font/woff2;base64,${font}) format("woff2"); } html::-webkit-scrollbar { display: none; }`;
  const all = JSON.parse(fs.readFileSync(path.join(boardsDir, 'boards.json'), 'utf8'));
  const queue = all.filter((b) => !words.length || words.some((word) => b.name.includes(word)));
  const total = queue.length;
  const failed = [];
  // The first window of a run can be caught before the font is in place: take one and drop it.
  if (queue.length) await picture(queue[0], fontCss).catch(() => {});
  const worker = async () => {
    for (let board = queue.shift(); board; board = queue.shift()) {
      try {
        await render(board, fontCss);
      } catch (error) {
        failed.push(`${board.name}: ${error.message}`);
      }
    }
  };
  await Promise.all(Array.from({ length: AT_ONCE }, worker));
  console.log(`Rendered ${total - failed.length} of ${total} boards.`);
  for (const line of failed) console.log(`FAILED ${line}`);
  app.exit(failed.length ? 1 : 0);
});
