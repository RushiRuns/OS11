import type { App } from 'electron';

/** The same as `appId` in package.json, which the installer gives the Start menu shortcut */
export const APP_USER_MODEL_ID = 'com.os11.desktop';

/** The name Windows filed "start at login" under while the app did not name itself */
const OLD_LOGIN_ITEM = 'electron.app.OS11';

type LoginApp = Pick<App, 'getLoginItemSettings' | 'setLoginItemSettings'>;

/**
 * "Start at login" is filed under the app's identity. Without moving the old entry, turning the setting off would
 * leave it in place, and turning it on would add a second one.
 */
export function moveLoginItem(app: LoginApp): void {
  try {
    const old = app.getLoginItemSettings().launchItems?.find((item) => item.name === OLD_LOGIN_ITEM);
    if (!old) return;
    app.setLoginItemSettings({ openAtLogin: false, name: OLD_LOGIN_ITEM });
    // `enabled` keeps a switch-off made in Task Manager
    app.setLoginItemSettings({ openAtLogin: true, enabled: old.enabled });
  } catch (err) {
    console.error('[OS11 Main] Could not move the login item:', err);
  }
}
