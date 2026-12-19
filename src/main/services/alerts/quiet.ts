import { execFile } from 'node:child_process';

/**
 * Whether now is a time to keep alerts back: the quiet hours in Settings, or Windows saying so. OS11 draws its own
 * cards, so Windows does not hold them back by itself the way it does its own notifications.
 */

const minutesOf = (time: string): number | null => {
  const match = /^(\d{1,2}):(\d{2})/.exec(time);
  return match ? Number(match[1]) * 60 + Number(match[2]) : null;
};

/** `start` and `end` are "HH:MM". Hours that end earlier than they start run over midnight. */
export function isInQuietHours(now: Date, start: string, end: string): boolean {
  const from = minutesOf(start);
  const to = minutesOf(end);
  if (from === null || to === null || from === to) return false;
  const minute = now.getHours() * 60 + now.getMinutes();
  return from < to ? minute >= from && minute < to : minute >= from || minute < to;
}

// Three questions, because each one misses something:
//  dnd    Do not disturb (and its automatic rules): 0 off, 1 priority only, 2 alarms only
//  mode   the same, as the notification system names it
//  state  a full-screen app, a game or a presentation (2, 3, 4), or the quiet first hour of a new install (6)
const SCRIPT = `
$ErrorActionPreference = 'Stop'
$ProgressPreference = 'SilentlyContinue'
$dnd = -1
$mode = ''
$state = -1
try {
  $null = [Windows.UI.Notifications.ToastNotificationManager,Windows.UI.Notifications,ContentType=WindowsRuntime]
  $mode = [string][Windows.UI.Notifications.ToastNotificationManager]::GetDefault().NotificationMode
} catch {}
try {
  Add-Type -TypeDefinition @'
using System; using System.Runtime.InteropServices;
public static class Os11Quiet {
  [StructLayout(LayoutKind.Sequential)] public struct Name { public uint A; public uint B; }
  [DllImport("ntdll.dll")] public static extern int NtQueryWnfStateData(ref Name name, IntPtr type, IntPtr scope, out uint stamp, byte[] data, ref uint size);
  [DllImport("shell32.dll")] public static extern int SHQueryUserNotificationState(out int state);
}
'@
  $name = New-Object Os11Quiet+Name
  $name.A = [uint32]'0xA3BF1C75'
  $name.B = [uint32]'0x0D83063E'
  $data = New-Object byte[] 4
  $size = [uint32]4
  $stamp = [uint32]0
  if ([Os11Quiet]::NtQueryWnfStateData([ref]$name, [IntPtr]::Zero, [IntPtr]::Zero, [ref]$stamp, $data, [ref]$size) -eq 0) {
    $dnd = [BitConverter]::ToInt32($data, 0)
  }
  $asked = 0
  if ([Os11Quiet]::SHQueryUserNotificationState([ref]$asked) -eq 0) { $state = $asked }
} catch {}
Write-Output "dnd=$dnd mode=$mode state=$state"
`;

const BUSY_STATES = [2, 3, 4, 6];

/** Reads the script's one line. Null when it told nothing at all. */
export function readQuietAnswer(answer: string): boolean | null {
  const match = /dnd=(-?\d+) mode=(\w*) state=(-?\d+)/.exec(answer);
  if (!match) return null;
  const dnd = Number(match[1]);
  const mode = match[2];
  const state = Number(match[3]);
  if (dnd < 0 && !mode && state < 0) return null;
  return dnd > 0 || (mode !== '' && mode !== 'Unrestricted') || BUSY_STATES.includes(state);
}

function askWindows(): Promise<string> {
  return new Promise((resolve, reject) => {
    execFile(
      'powershell.exe',
      ['-NoProfile', '-NonInteractive', '-EncodedCommand', Buffer.from(SCRIPT, 'utf16le').toString('base64')],
      { windowsHide: true, timeout: 10000 },
      (error, stdout) => (error ? reject(error) : resolve(stdout))
    );
  });
}

let warned = false;

/**
 * Whether Windows wants quiet. When it cannot be asked, the answer is no: a reminder shown at a bad moment is a
 * smaller loss than one that never appears.
 */
export async function isWindowsQuiet(
  ask: () => Promise<string> = askWindows,
  platform: string = process.platform
): Promise<boolean> {
  if (platform !== 'win32') return false;
  try {
    const quiet = readQuietAnswer(await ask());
    if (quiet !== null) return quiet;
    throw new Error('no answer');
  } catch (err) {
    if (!warned) {
      console.warn('[OS11 Alerts] Could not read Do not disturb, so alerts are shown:', err);
      warned = true;
    }
    return false;
  }
}
