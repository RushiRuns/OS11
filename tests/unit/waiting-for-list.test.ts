import { describe, it, expect } from 'vitest';
import fs from 'fs';
import path from 'path';
import { followUpText } from '../../src/renderer/features/gtd/WaitingForView.js';

const read = (file: string) =>
  fs.readFileSync(path.resolve(__dirname, '../..', file), 'utf-8').replace(/\r\n/g, '\n');
const folder = 'src/renderer/features/gtd';

describe('Waiting For as one list (plan 50)', () => {
  const view = read(`${folder}/WaitingForView.tsx`);

  it('says when to follow up', () => {
    const today = '2026-11-18';
    expect(followUpText('2026-11-17', today)).toBe('Follow up yesterday');
    expect(followUpText('2026-11-18', today)).toBe('Follow up today');
    expect(followUpText('2026-11-19', today)).toBe('Follow up tomorrow');
    expect(followUpText('2026-11-20', today)).toBe('Follow up in 2 days');
    expect(followUpText('2026-11-24', today)).toBe('Follow up 24 Nov');
    expect(followUpText('2026-11-02', today)).toBe('Follow up 2 Nov');
    expect(followUpText('2027-01-05', today)).toBe('Follow up 5 Jan 2027');
  });

  it('orders by follow-up date and has no sections', () => {
    expect(view).toContain("(a.follow_up_date ?? '9999').localeCompare(b.follow_up_date ?? '9999')");
    expect(view).not.toContain('groupSection');
    expect(view).not.toContain('Upcoming Follow-ups');
  });

  it('takes colours and sizes from tokens that exist', () => {
    const tokens = read('src/renderer/styles/tokens.css');
    for (const file of ['WaitingForView.module.css', 'WaitingPopover.module.css']) {
      for (const [, name] of read(`${folder}/${file}`).matchAll(/var\((--[a-z0-9-]+)\)/g)) {
        expect(tokens, `${file} ${name}`).toContain(`${name}:`);
      }
    }
  });
});
