import os from 'node:os';

/** Windows 11 22H2 is the first where a window can be made to show what is behind it, blurred. */
export function supportsGlass(): boolean {
  return process.platform === 'win32' && Number(os.release().split('.')[2]) >= 22621;
}
