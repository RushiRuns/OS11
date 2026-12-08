import { describe, it, expect } from 'vitest';
import fs from 'fs';
import path from 'path';

const read = (file: string) =>
  fs.readFileSync(path.resolve(__dirname, '../..', file), 'utf-8').replace(/\r\n/g, '\n');
const features = 'src/renderer/features';

describe('A flat Anytime, lines under titles and "Due date" (plan 51)', () => {
  const anytime = read(`${features}/gtd/AnytimeView.tsx`);

  it('is flat until another grouping is picked, and keeps the picker in the dots menu', () => {
    expect(anytime).toContain(": 'none'; // A flat list");
    expect(anytime).toContain("label: 'Group by', heading: true");
    expect(anytime).not.toContain('groupTriggerBtn');
  });

  it('has a line under Inbox, Important and Anytime', () => {
    const list = read(`${features}/tasks/TaskList.tsx`);
    expect(list).toContain("list_inbox: 'Capture now, sort later'");
    expect(list).toContain("smart_important: 'Your starred tasks'");
    expect(anytime).toContain('No date, ready whenever you are');
  });

  it('calls the date "Due date" in the task details', () => {
    const details = read(`${features}/tasks/DetailPanel.tsx`);
    expect(details).toContain('aria-label="Due date"');
    expect(details).not.toMatch(/>\s*When\s*<\/span>/);
  });

  it('takes colours and sizes from tokens that exist', () => {
    const tokens = read('src/renderer/styles/tokens.css');
    const css = read(`${features}/gtd/AnytimeView.module.css`);
    for (const name of ['--anytime-menu-width', '--view-tool-width', '--view-tool-height']) {
      expect(css).toContain(`var(${name})`);
      expect(tokens).toContain(`${name}:`);
    }
  });
});
