import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import path from 'node:path';

const read = (file: string): string =>
  readFileSync(path.resolve(process.cwd(), 'src/renderer', file), 'utf8');

const rule = (css: string, selector: string): string => {
  const start = css.indexOf(`${selector} {`);
  return start === -1 ? '' : css.slice(start, css.indexOf('}', start));
};

describe('The notes and subtasks in the task details', () => {
  const css = read('features/tasks/DetailPanel.module.css');
  const tsx = read('features/tasks/DetailPanel.tsx');

  it('put the notes above the subtasks, without headings', () => {
    const notes = tsx.indexOf('{/* Block 3: Notes (TipTap Editor) */}');
    expect(notes).toBeGreaterThan(-1);
    expect(notes).toBeLessThan(tsx.indexOf('{/* Block 4: Subtasks */}'));
    expect(tsx).not.toContain('>SUBTASKS<');
    expect(tsx).not.toContain('>NOTES<');
    expect(tsx).not.toContain('Markdown enabled');
  });

  it('keep a name for each, for screen readers', () => {
    expect(tsx).toContain("editorProps: { attributes: { role: 'textbox', 'aria-multiline': 'true', 'aria-label': 'Notes' } },");
    expect(tsx).toContain('role="group" aria-label="Subtasks"');
  });

  it('say what the empty notes are for', () => {
    expect(tsx).toContain('editor?.isEmpty ? styles.notesEmpty');
    expect(rule(css, '.notesEmpty :global(.tiptap p:first-child::before)')).toContain("content: 'Add notes…'");
  });

  it('have the design\'s sizes, from tokens that exist', () => {
    expect(rule(css, '.subtaskRow')).toContain('min-height: var(--detail-sub-height)');
    expect(rule(css, '.subtaskTitle')).toContain('font-size: var(--detail-sub-size)');
    expect(rule(css, '.notesEditorWrapper :global(.tiptap)')).toContain('font-size: var(--detail-note-size)');
    expect(rule(css, '.notesEditorWrapper :global(.tiptap ol)')).toContain('padding-left');
    const tokens = read('styles/tokens.css');
    const used = css.match(/var\(--detail-(note|sub|subtasks)-[a-z-]+\)/g) ?? [];
    expect(used.length).toBeGreaterThan(0);
    for (const name of used) {
      expect(tokens).toContain(`${name.slice(4, -1)}:`);
    }
  });
});
