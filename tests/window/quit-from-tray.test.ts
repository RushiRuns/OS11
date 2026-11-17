import { describe, it, expect, vi, beforeEach } from 'vitest';

/**
 * "Quit OS11" in the tray did nothing: app.quit() asks every window to close, and the hidden quick-add window answered
 * every close with preventDefault() (it hides instead). Electron cancels the whole quit when any window refuses, so the
 * app stayed alive in the tray. Windows that hide on close must let the close through once the app is quitting.
 */

type CloseHandler = (event: { preventDefault: () => void }) => void;

const created = vi.hoisted(() => ({ windows: [] as Array<{ closeHandler: CloseHandler | null; hide: ReturnType<typeof vi.fn> }> }));

vi.mock('electron', () => {
  return {
    BrowserWindow: vi.fn().mockImplementation(() => {
      const win = {
        closeHandler: null as CloseHandler | null,
        hide: vi.fn(),
        isDestroyed: () => false,
        isVisible: () => true,
        webContents: { send: vi.fn() },
        on: (event: string, handler: CloseHandler) => {
          if (event === 'close') win.closeHandler = handler;
        },
        loadFile: vi.fn(),
        loadURL: vi.fn(),
      };
      created.windows.push(win);
      return win;
    }),
    app: { isPackaged: false, getAppPath: () => '' },
  };
});

import { createMainWindow } from '../../src/main/window/main-window.js';
import { createQuickAddModalWindow } from '../../src/main/window/quickadd-modal-window.js';
import { setAppIsQuitting, isAppQuitting } from '../../src/main/window/quit-state.js';

/** Fires the window's close handler the way Electron does and says whether the close was vetoed. */
function tryToClose(win: { closeHandler: CloseHandler | null }): boolean {
  let vetoed = false;
  win.closeHandler!({ preventDefault: () => (vetoed = true) });
  return vetoed;
}

describe('Windows that hide on close, and quitting from the tray', () => {
  beforeEach(() => {
    created.windows.length = 0;
    setAppIsQuitting(false);
  });

  it('the quick-add window hides when it is closed normally, and lets the close through when the app is quitting', () => {
    createQuickAddModalWindow();
    const win = created.windows.at(-1)!;

    expect(tryToClose(win)).toBe(true); // closed on its own: hide, stay alive
    expect(win.hide).toHaveBeenCalledTimes(1);

    setAppIsQuitting(true);
    win.hide.mockClear();
    expect(tryToClose(win)).toBe(false); // quitting: it must not cancel the quit
    expect(win.hide).not.toHaveBeenCalled();
  });

  it('the main window does the same, through the same flag', () => {
    createMainWindow();
    const win = created.windows.at(-1)!;

    expect(tryToClose(win)).toBe(true);
    expect(win.hide).toHaveBeenCalledTimes(1);

    setAppIsQuitting(true);
    expect(tryToClose(win)).toBe(false);
  });

  it('the flag set through the main window module (as main.ts does) is the one the other windows read', async () => {
    const mainWindowModule = await import('../../src/main/window/main-window.js');
    mainWindowModule.setAppIsQuitting(true);
    expect(isAppQuitting()).toBe(true);
    mainWindowModule.setAppIsQuitting(false);
    expect(isAppQuitting()).toBe(false);
  });
});
