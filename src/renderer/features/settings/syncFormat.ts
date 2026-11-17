import type { SyncUiState } from '@shared/types/index.js';

/** "Just now", "5 minutes ago", "3 hours ago", or the date. For "last synced". */
export function describeLastSync(iso: string | null, now: number): string {
  if (!iso) return 'Not synced yet';
  const then = Date.parse(iso);
  if (!Number.isFinite(then)) return 'Not synced yet';
  const seconds = Math.max(0, Math.round((now - then) / 1000));
  if (seconds < 45) return 'Just now';
  const minutes = Math.round(seconds / 60);
  if (minutes < 60) return minutes === 1 ? '1 minute ago' : `${minutes} minutes ago`;
  const hours = Math.round(minutes / 60);
  if (hours < 24) return hours === 1 ? '1 hour ago' : `${hours} hours ago`;
  return new Date(then).toLocaleString(undefined, { day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' });
}

/** "4:32" until the code stops working, or "expired". */
export function formatCountdown(expiresAt: number, now: number): string {
  const left = Math.ceil((expiresAt - now) / 1000);
  if (left <= 0) return 'expired';
  const m = Math.floor(left / 60);
  const s = left % 60;
  return `${m}:${String(s).padStart(2, '0')}`;
}

/** One plain sentence about whether the phone can find this computer by itself. */
export function describeDiscovery(discovery: SyncUiState['discovery']): string {
  switch (discovery.state) {
    case 'announcing':
      return `Your phone can find this computer on its own${discovery.name ? ` (as “${discovery.name}”)` : ''}.`;
    case 'failed':
      return `Your phone cannot find this computer by itself right now${discovery.error ? ` (${discovery.error})` : ''}. Scanning the code still works. If Windows asked whether OS11 may use the network, allow it on private networks.`;
    default:
      return 'Not announced on the network. Scanning the code still works.';
  }
}

/** The sentence under the on/off switch. */
export function describeSwitch(state: SyncUiState): string {
  if (state.busy) return state.enabled ? 'Starting…' : 'Stopping…';
  if (!state.enabled) return 'Off. Turn it on to let your phone connect to this computer.';
  if (state.running) return state.address ? `On. This computer is waiting for your phone at ${state.address}.` : 'On, but this computer is not connected to a network.';
  return 'On, but it could not start.';
}

/**
 * The size to show the QR code at, in pixels: a whole number of pixels per module, so every square is the same size and the
 * edges stay sharp (a scanner copes with uneven squares, but not as well). About 240 px, never less than 3 px per module.
 */
export function qrDisplaySize(svg: string): number {
  const modules = Number(/viewBox="0 0 (\d+) \d+"/.exec(svg)?.[1]);
  if (!Number.isFinite(modules) || modules <= 0) return 220;
  return modules * Math.max(3, Math.floor(240 / modules));
}
