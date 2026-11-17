/**
 * Whether the app is on its way out (set by `before-quit`).
 *
 * Some windows hide instead of closing, so the app can stay alive in the tray and open again quickly. But when the app
 * quits, Electron asks every window to close, and if any one of them calls `preventDefault()` on that `close` event the
 * whole quit is cancelled, silently. So a window that hides on close must let the close through while this is true.
 */
let quitting = false;

export function setAppIsQuitting(value: boolean): void {
  quitting = value;
}

export function isAppQuitting(): boolean {
  return quitting;
}
