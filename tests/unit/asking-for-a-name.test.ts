import { describe, it, expect } from 'vitest';
import { readFileSync, readdirSync } from 'node:fs';
import path from 'node:path';

const root = path.resolve(process.cwd(), 'src/renderer');

const sources = (dir: string): string[] =>
  readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) return sources(full);
    return /\.tsx?$/.test(entry.name) ? [full] : [];
  });

// The app runs inside Electron, which has no prompt of its own: a call to it throws and nothing is asked.
const browserPrompt = /(^|[^\w.])(window\.)?prompt\s*\(/m;

describe('Asking for a name', () => {
  it("never uses the browser's prompt", () => {
    const offenders = sources(root)
      .filter((file) => browserPrompt.test(readFileSync(file, 'utf8')))
      .map((file) => path.relative(root, file).split(path.sep).join('/'));
    expect(offenders).toEqual([]);
  });

  it("asks who a task is waiting on with the app's dialog, from both places in the task details", () => {
    const panel = readFileSync(path.join(root, 'features/tasks/DetailPanel.tsx'), 'utf8');
    expect(panel).toContain("import { showPrompt } from '../../components/PromptDialog/PromptDialog.js';");
    expect(panel.match(/askWaitingOn\(\)/g)).toHaveLength(2);
  });
});
