import { describe, it, expect } from 'vitest';
import fs from 'fs';
import path from 'path';
import {
  buildSections,
  focusAsked,
  placeFor,
  splitQuotedNames,
  type QuickBarData,
} from '../../src/renderer/features/omnibar/quickBar.js';
import { parseQuickAdd } from '../../src/main/domain/nlp.js';
import type { Area, Project, Task } from '../../src/shared/types/index.js';

const task = (fields: Partial<Task>) =>
  ({
    id: 't1',
    title: 'Design the sync screen',
    is_completed: 0,
    is_trashed: 0,
    is_starred: 0,
    area_id: null,
    project_id: null,
    parent_task_id: null,
    my_day_date: null,
    due_date: null,
    bucket: null,
    waiting_on: null,
    waiting_since: null,
    ...fields,
  }) as Task;

const data: QuickBarData = {
  tasks: [task({ project_id: 'p1', area_id: 'a1' })],
  areas: [{ id: 'a1', name: 'Work' } as Area],
  projects: [{ id: 'p1', name: 'City planner', area_id: 'a1' } as Project],
  tags: [],
  isEnabled: () => true,
  focusMinutes: 25,
};

const hit = { id: 't1', title: '', snippet: '' };
const titles = (input: string, found = [hit]) =>
  buildSections(input, data, input ? parseQuickAdd(input) : null, input ? found : []).map((s) => [
    s.title,
    s.rows.map((r) => r.title),
  ]);

describe('Quick bar (plan 44)', () => {
  it('offers a focus and three lists before anything is typed', () => {
    expect(titles('')).toEqual([
      ['Actions', ['Start a 25 minute focus']],
      ['Jump to', ['My Day', 'Inbox', 'Planned']],
    ]);
  });

  it('lists what is found first, and creating last', () => {
    expect(titles('sync')).toEqual([
      ['Tasks', ['Design the sync screen']],
      ['Actions', ['Start a 25 minute focus', 'Create task “sync”']],
    ]);
    expect(titles('plan', []).map(([name]) => name)).toEqual(['Lists', 'Actions']);
  });

  it('puts creating first when a date or tag was typed', () => {
    const sections = buildSections(
      'Call the dentist tomorrow #health !high',
      data,
      parseQuickAdd('Call the dentist tomorrow #health !high'),
      []
    );
    expect(sections[0].rows[0]).toMatchObject({
      title: 'Create “Call the dentist”',
      sub: 'Tomorrow · Inbox',
      after: 'High priority',
      action: { kind: 'create' },
    });
    expect(sections[0].rows[1].action).toMatchObject({ kind: 'focus', createFirst: true });
  });

  it('offers focus lengths, the typed one first', () => {
    expect(titles('focus', [])[0]).toEqual(['Start a focus', ['25 minutes', '50 minutes', '15 minutes']]);
    expect(titles('focus 40', [])[0][1][0]).toBe('40 minutes');
    expect(focusAsked('buy 40 eggs')).toBeNull();
  });

  it('files a task under its project or area, with names of several words in quotes', () => {
    const quoted = splitQuotedNames('Draw the map /"City planner"');
    expect(quoted).toEqual({ text: 'Draw the map', areaName: null, projectName: 'City planner' });
    expect(placeFor({ ...parseQuickAdd(quoted.text), projectName: quoted.projectName }, data)).toMatchObject({
      area_id: 'a1',
      project_id: 'p1',
    });
    expect(placeFor(parseQuickAdd('Ring the bank @work'), data)).toMatchObject({ area_id: 'a1' });
    expect(placeFor(parseQuickAdd('Ring the bank'), data)).toMatchObject({ list_id: 'list_inbox' });
  });

  it('takes every colour from a token that exists, and uses no emoji', () => {
    const read = (file: string) => fs.readFileSync(path.resolve(__dirname, '../..', file), 'utf-8');
    const folder = 'src/renderer/features/omnibar';
    const css = read(`${folder}/OmnibarView.module.css`);
    const tokens = read('src/renderer/styles/tokens.css');
    expect(css).not.toMatch(/#[0-9a-fA-F]{3,8}\b|rgba?\(/);
    for (const [, name] of css.matchAll(/var\((--[a-z0-9-]+)/g)) {
      expect(tokens, name).toContain(`${name}:`);
    }
    for (const file of ['OmnibarView.tsx', 'quickBar.ts']) {
      expect(read(`${folder}/${file}`)).not.toMatch(/\p{Extended_Pictographic}/u);
    }
  });
});
