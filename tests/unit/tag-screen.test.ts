import { describe, it, expect } from 'vitest';
import fs from 'fs';
import path from 'path';

const read = (file: string) =>
  fs.readFileSync(path.resolve(__dirname, '../..', file), 'utf-8').replace(/\r\n/g, '\n');
const tagView = read('src/renderer/features/tags/TagView.tsx');

describe('The tag screen (plan 49)', () => {
  it('switches between open and completed in place of the closed section', () => {
    expect(tagView).toContain('role="tablist"');
    expect(tagView).not.toContain('completedSection');
  });

  it('searches open and completed tasks alike', () => {
    expect(tagView).toContain('const shownTasks = search.isFiltering\n    ? searchTasks');
  });

  it('shows the four columns', () => {
    for (const name of ['Task', 'Area', 'List', 'Due date']) {
      expect(tagView).toContain(`>${name}</span>`);
    }
    expect(read('src/renderer/features/tasks/TaskCard.tsx')).toContain('columns.list ??');
  });

  it('adds a new task with the tag', () => {
    expect(tagView).toContain('<InlineTaskCreator defaultTagId={tagId}');
    expect(read('src/renderer/features/tasks/InlineTaskCreator.tsx')).toContain(
      'addTagToTask(created.id, defaultTagId)'
    );
  });

  it('takes colours and sizes from tokens that exist', () => {
    const tokens = read('src/renderer/styles/tokens.css');
    const css = read('src/renderer/features/tags/TagView.module.css');
    expect(css).not.toMatch(/#[0-9a-fA-F]{3,8}\b|rgba?\(/);
    for (const [, name] of css.matchAll(/var\((--[a-z0-9-]+)\)/g)) {
      expect(tokens, name).toContain(`${name}:`);
    }
  });
});
