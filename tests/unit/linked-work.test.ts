import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import {
  linkedCountText,
  linkedTaskText,
  projectText,
} from '../../src/renderer/features/goals/LinkedWork.js';

const read = (file: string): string =>
  readFileSync(path.resolve(process.cwd(), 'src/renderer', file), 'utf8');

describe('Linked work', () => {
  it('counts what is linked', () => {
    expect(linkedCountText(1, 2)).toBe('1 project and 2 tasks');
    expect(linkedCountText(0, 1)).toBe('1 task');
    expect(linkedCountText(2, 0)).toBe('2 projects');
    expect(linkedCountText(0, 0)).toBe('');
  });

  it('says how far a project is', () => {
    expect(projectText(3, 14)).toBe('Project · 3 of 14 done');
    expect(projectText(0, 0)).toBe('Project');
  });

  it('says when a task is due, or was done', () => {
    const open = { is_completed: 0 as const, completed_at: null, due_date: '2026-11-20' };
    expect(linkedTaskText(open, '2026-11-17')).toBe('20 Nov');
    expect(linkedTaskText({ ...open, due_date: null }, '2026-11-17')).toBe('');
    const done = { is_completed: 1 as const, completed_at: '2026-11-17T12:00:00.000Z', due_date: null };
    expect(linkedTaskText(done, '2026-11-17')).toBe('Done today');
    expect(linkedTaskText(done, '2026-11-20')).toBe('Done 17 Nov');
  });

  it('only uses names that tokens.css defines', () => {
    const tokens = read('styles/tokens.css');
    const used = [...read('features/goals/LinkedWork.module.css').matchAll(/var\((--[a-z0-9-]+)/g)];
    expect(used.map((m) => m[1]).filter((name) => !tokens.includes(`${name}:`))).toEqual([]);
  });
});
