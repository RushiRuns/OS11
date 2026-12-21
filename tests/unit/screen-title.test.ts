import { describe, it, expect } from 'vitest';
import { screenTitle } from '../../src/renderer/components/Titlebar/screen-title.js';

const sources = {
  lists: { l1: { name: 'Groceries' } },
  projects: { p1: { name: 'Website' } },
  areas: { a1: { name: 'Work' } },
  tags: { t1: { name: 'client' } },
};

describe('the screen name in the titlebar', () => {
  it('names smart lists and views', () => {
    expect(screenTitle('smart_my_day', sources)).toBe('My Day');
    expect(screenTitle('view_pomodoro', sources)).toBe('Pomodoro');
  });

  it('names lists, projects, areas and tags', () => {
    expect(screenTitle('l1', sources)).toBe('Groceries');
    expect(screenTitle('project:p1', sources)).toBe('Website');
    expect(screenTitle('area:a1', sources)).toBe('Work');
    expect(screenTitle('tag:t1', sources)).toBe('# client');
  });

  it('falls back when the name is not there', () => {
    expect(screenTitle('project:gone', sources)).toBe('Project');
    expect(screenTitle('something', sources)).toBe('Tasks');
  });
});
