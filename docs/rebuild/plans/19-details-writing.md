# Plan 19: the notes and subtasks in the task details

Follow `AGENTS.md` at the project root.

## Goal

Put the notes above the subtasks, drop both headings, and give them the design's text sizes and spacing.

This changes how these two parts look and the order they stand in. Writing notes and working with subtasks do what they did before.

## Design

All in `docs/rebuild/designs/19-details-writing/`.

| Picture | What it shows |
|---|---|
| `writing-light.png` and `writing-dark.png` | A task with notes and two subtasks |
| `empty-light.png` | A task with neither |

Match only what is **under the second line**: the notes first, then the subtasks and "Add subtask", their sizes and the room between them, and the grey "Add notes…" when there are none.

Where the app must differ from the pictures:

- The design folds finished subtasks into "Completed (1)" in another picture. **Do not add it.** Finished subtasks stay in the list, struck through.
- A bulleted or numbered list in the notes is indented, so that its marks stay inside the text's left edge. The pictures show no list.
- The old headings "SUBTASKS" and "NOTES", the "1 of 3" count and the words "Markdown enabled" go away. The task list still shows the count.
- "Attachments", when a task has some, keeps its heading and stays under the subtasks.

Not part of this plan: the title, the properties, the attachments, the bottom bar and every pop-up.

## Files you may edit

1. `src/renderer/styles/tokens.css`
2. `src/renderer/features/tasks/DetailPanel.module.css`
3. `src/renderer/features/tasks/DetailPanel.tsx`
4. `tests/unit/details-panel-writing.test.ts` (new)

Nothing else. Do not add or install anything.

## Steps

In steps 3 to 5:

- **Replace** and **With**: the first block is code that is in the file now. Put the second block in its place.
- Keep the spaces at the start of each line exactly as shown.
- Change nothing between or around the blocks. If a block is not in the file exactly as written, stop and tell the owner.

### Step 1: take the "before" pictures

```powershell
npm run build
```

```powershell
node scripts/rebuild/shot-screens.cjs p19-before task-detail
```

Expected: a line `saved task-detail`, then `2 pictures in docs\rebuild\shots\screens\p19-before`.

A see-through copy of the app runs for a few minutes and closes by itself. Only its tray icon shows. Do not click it. If a line starts `FAILED`, run the command once more and report both results. If it is still running after eight minutes, stop and tell the owner.

### Step 2: create the test

Create `tests/unit/details-panel-writing.test.ts` with exactly this content. It describes what the notes and subtasks must draw. Do not change it later.

```tsx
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
```

### Step 3: the new sizes

All of this step is in `src/renderer/styles/tokens.css`.

Replace:

```css
  --detail-hash-size: 12px;
```

With:

```css
  --detail-hash-size: 12px;
  --detail-note-size: calc(var(--text-base) + 1px);
  --detail-note-leading: 25px;
  --detail-sub-size: calc(var(--text-base) - 0.5px);
  --detail-sub-height: 32px;
  --detail-sub-gap: 10px;
  --detail-sub-check: 15px;
  --detail-subtasks-lift: -10px;    /* takes back part of the room between the panel's blocks */
```

### Step 4: the styles

All of this step is in `src/renderer/features/tasks/DetailPanel.module.css`.

#### 4a: the subtasks and the notes

Replace:

```css
.subtasksCounter {
  font-size: var(--text-xs);
  color: var(--text-secondary);
}

.subtasksList {
  display: flex;
  flex-direction: column;
  gap: var(--space-1);
}

.subtaskRow {
  min-height: 32px;
  display: flex;
  align-items: center;
  gap: var(--space-3);
  padding: 6px var(--space-2);
  margin-inline: calc(-1 * var(--space-2));
  border-radius: var(--radius-md);
  box-sizing: border-box;
  transition: background-color var(--transition-fast);
}

.subtaskRow:hover,
.subtaskRow:focus-within {
  background: var(--surface-hover);
}

.subtaskCheckbox {
  width: 16px;
  height: 16px;
  display: flex;
  align-items: center;
  justify-content: center;
  flex-shrink: 0;
}

.subtaskTitle {
  font-size: var(--text-sm);
  color: var(--text-primary);
  line-height: 18px;
  flex: 1;
  min-width: 0;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
  transition:
    color var(--transition-default),
    text-decoration var(--transition-default),
    opacity var(--transition-default);
}

.subtaskTitleDone {
  color: var(--text-tertiary);
  text-decoration: line-through;
  opacity: 0.65;
}

.subtaskDeleteBtn {
  opacity: 0;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 24px;
  height: 24px;
  background: transparent;
  border: none;
  border-radius: var(--radius-sm);
  padding: 0;
  color: var(--text-tertiary);
  cursor: pointer;
  flex-shrink: 0;
  transition:
    opacity var(--transition-fast),
    color var(--transition-fast),
    background-color var(--transition-fast);
}

.subtaskRow:hover .subtaskDeleteBtn,
.subtaskRow:focus-within .subtaskDeleteBtn {
  opacity: 1;
}

.subtaskDeleteBtn:hover {
  color: var(--color-danger);
  background-color: var(--surface-raised);
}

.subtaskDeleteIcon {
  width: 14px;
  height: 14px;
}

.subtaskAddRow {
  min-height: 32px;
  display: flex;
  align-items: center;
  gap: var(--space-3);
  padding: 6px var(--space-2);
  margin-inline: calc(-1 * var(--space-2));
  border-radius: var(--radius-md);
  transition: background-color var(--transition-fast);
}

.subtaskAddRow:focus-within {
  background: var(--surface-hover);
}

.subtaskAddIcon {
  width: 16px;
  height: 16px;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  color: var(--text-tertiary);
  flex-shrink: 0;
}

.subtaskAddInput {
  border: none;
  background: transparent;
  font-family: inherit;
  font-size: var(--text-sm);
  color: var(--text-primary);
  flex: 1;
  min-width: 0;
  outline: none;
}

.subtaskAddInput::placeholder {
  color: var(--text-placeholder);
}

/* Notes Section */
.notesBlock {
  display: flex;
  flex-direction: column;
}

.markdownHint {
  font-size: var(--text-xs);
  color: var(--text-tertiary);
  opacity: 0;
  transition: opacity var(--transition-fast);
}

.notesBlock:focus-within .markdownHint {
  opacity: 1;
}

.notesEditorWrapper {
  min-height: var(--space-16);
  border-radius: var(--radius-md);
  padding: var(--space-2);
  margin-inline: calc(-1 * var(--space-2));
  background: transparent;
  transition: background-color var(--transition-fast);
  outline: none;
}

.notesEditorWrapper:focus-within {
  background: var(--surface-hover);
}

.notesEditorWrapper :global(.tiptap) {
  outline: none;
  min-height: var(--space-16);
  font-size: var(--text-base);
  line-height: var(--leading-normal);
  color: var(--text-primary);
}

.notesEditorWrapper :global(.tiptap p.is-editor-empty:first-child::before) {
  color: var(--text-secondary);
  content: attr(data-placeholder);
  float: left;
  height: 0;
  pointer-events: none;
}
```

With:

```css
.subtasksBlock {
  margin-top: var(--detail-subtasks-lift); /* The subtasks follow close under the notes */
}

.subtasksList {
  display: flex;
  flex-direction: column;
}

.subtaskRow {
  min-height: var(--detail-sub-height);
  display: flex;
  align-items: center;
  gap: var(--detail-sub-gap);
  padding: 0 var(--space-2);
  margin-inline: calc(-1 * var(--space-2));
  border-radius: var(--radius-md);
  box-sizing: border-box;
  transition: background-color var(--transition-fast);
}

.subtaskRow:hover,
.subtaskRow:focus-within {
  background: var(--surface-hover);
}

.subtaskCheckbox {
  width: var(--detail-sub-check);
  height: var(--detail-sub-check);
  display: flex;
  align-items: center;
  justify-content: center;
  flex-shrink: 0;
}

.subtaskTitle {
  font-size: var(--detail-sub-size);
  color: var(--text-primary);
  line-height: 18px;
  flex: 1;
  min-width: 0;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
  transition:
    color var(--transition-default),
    text-decoration var(--transition-default),
    opacity var(--transition-default);
}

.subtaskTitleDone {
  color: var(--text-tertiary);
  text-decoration: line-through;
}

.subtaskDeleteBtn {
  opacity: 0;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 24px;
  height: 24px;
  background: transparent;
  border: none;
  border-radius: var(--radius-sm);
  padding: 0;
  color: var(--text-tertiary);
  cursor: pointer;
  flex-shrink: 0;
  transition:
    opacity var(--transition-fast),
    color var(--transition-fast),
    background-color var(--transition-fast);
}

.subtaskRow:hover .subtaskDeleteBtn,
.subtaskRow:focus-within .subtaskDeleteBtn {
  opacity: 1;
}

.subtaskDeleteBtn:hover {
  color: var(--color-danger);
  background-color: var(--surface-raised);
}

.subtaskDeleteIcon {
  width: 14px;
  height: 14px;
}

.subtaskAddRow {
  min-height: var(--detail-sub-height);
  display: flex;
  align-items: center;
  gap: var(--detail-sub-gap);
  padding: 0 var(--space-2);
  margin-inline: calc(-1 * var(--space-2));
  border-radius: var(--radius-md);
  transition: background-color var(--transition-fast);
}

.subtaskAddRow:focus-within {
  background: var(--surface-hover);
}

.subtaskAddIcon {
  width: var(--detail-sub-check);
  height: var(--detail-sub-check);
  display: inline-flex;
  align-items: center;
  justify-content: center;
  color: var(--text-tertiary);
  flex-shrink: 0;
}

.subtaskAddInput {
  border: none;
  background: transparent;
  font-family: inherit;
  font-size: var(--detail-sub-size);
  color: var(--text-primary);
  flex: 1;
  min-width: 0;
  outline: none;
}

.subtaskAddInput::placeholder {
  color: var(--text-tertiary);
}

/* Notes Section */
.notesBlock {
  display: flex;
  flex-direction: column;
  margin-top: calc(-1 * var(--space-4)); /* The notes start close under the properties' line */
}

.notesEditorWrapper {
  border-radius: var(--radius-md);
  padding: var(--space-2);
  margin-inline: calc(-1 * var(--space-2));
  background: transparent;
  transition: background-color var(--transition-fast);
  outline: none;
}

.notesEditorWrapper:focus-within {
  background: var(--surface-hover);
}

.notesEditorWrapper :global(.tiptap) {
  outline: none;
  min-height: var(--detail-note-leading);
  font-size: var(--detail-note-size);
  line-height: var(--detail-note-leading);
  color: var(--text-primary);
}

/* A list keeps its marks inside the text's left edge */
.notesEditorWrapper :global(.tiptap ul),
.notesEditorWrapper :global(.tiptap ol) {
  padding-left: var(--space-5);
}

/* With no notes yet, the empty line says what it is for */
.notesEmpty :global(.tiptap p:first-child::before) {
  color: var(--text-tertiary);
  content: 'Add notes…';
  float: left;
  height: 0;
  pointer-events: none;
}
```

### Step 5: the code

All of this step is in `src/renderer/features/tasks/DetailPanel.tsx`.

#### 5a: a name for the notes, now that the heading goes

Replace:

```tsx
  const editor = useEditor({
    extensions: [StarterKit],
    content: currentTask?.notes ?? '',
```

With:

```tsx
  const editor = useEditor({
    extensions: [StarterKit],
    content: currentTask?.notes ?? '',
    editorProps: { attributes: { role: 'textbox', 'aria-multiline': 'true', 'aria-label': 'Notes' } },
```

#### 5b: the notes above the subtasks, both without headings

Replace:

```tsx
        {/* Block 3: Subtasks */}
        <div className={styles.block} style={{ '--i': 2 } as React.CSSProperties}>
          <div className={styles.sectionHeader}>
            <span className={styles.sectionLabel}>SUBTASKS</span>
            {subtasks.length > 0 && (
              <span className={styles.subtasksCounter}>
                {subtasks.filter((s) => s.is_completed === 1).length} of {subtasks.length}
              </span>
            )}
          </div>

          <div className={styles.subtasksList}>
            {subtasks.map((sub) => (
              <div key={sub.id} className={styles.subtaskRow}>
                <div className={styles.subtaskCheckbox}>
                  <Checkbox
                    checked={sub.is_completed === 1}
                    onChange={() => toggleComplete(sub.id)}
                    ariaLabel="Toggle subtask completion"
                    shape="circle"
                    size={16}
                  />
                </div>
                <span
                  className={`${styles.subtaskTitle} ${
                    sub.is_completed === 1 ? styles.subtaskTitleDone : ''
                  }`}
                >
                  {capitalizeFirstLetter(sub.title)}
                </span>
                <button
                  type="button"
                  className={styles.subtaskDeleteBtn}
                  onClick={() => deleteTask(sub.id)}
                  aria-label="Delete subtask"
                >
                  <TrashIconSvg className={styles.subtaskDeleteIcon} />
                </button>
              </div>
            ))}

            <div className={styles.subtaskAddRow}>
              <span className={styles.subtaskAddIcon}>
                <PlusIconSvg className={styles.subtaskAddIcon} />
              </span>
              <input
                type="text"
                className={styles.subtaskAddInput}
                placeholder="Add subtask"
                value={newSubtaskTitle}
                onChange={(e) => setNewSubtaskTitle(e.target.value)}
                onKeyDown={handleAddSubtask}
              />
            </div>
          </div>
        </div>

        {/* Block 4: Notes (TipTap Editor) */}
        <div className={`${styles.notesBlock} ${styles.block}`} style={{ '--i': 3 } as React.CSSProperties}>
          <div className={styles.sectionHeader}>
            <span className={styles.sectionLabel}>NOTES</span>
            <span className={styles.markdownHint}>Markdown enabled</span>
          </div>
          <div className={styles.notesEditorWrapper}>
            <EditorContent editor={editor} />
          </div>
        </div>
```

With:

```tsx
        {/* Block 3: Notes (TipTap Editor) */}
        <div className={`${styles.notesBlock} ${styles.block}`} style={{ '--i': 2 } as React.CSSProperties}>
          <div className={`${styles.notesEditorWrapper} ${editor?.isEmpty ? styles.notesEmpty : ''}`}>
            <EditorContent editor={editor} />
          </div>
        </div>

        {/* Block 4: Subtasks */}
        <div className={`${styles.subtasksBlock} ${styles.block}`} style={{ '--i': 3 } as React.CSSProperties}>
          <div className={styles.subtasksList} role="group" aria-label="Subtasks">
            {subtasks.map((sub) => (
              <div key={sub.id} className={styles.subtaskRow}>
                <div className={styles.subtaskCheckbox}>
                  <Checkbox
                    checked={sub.is_completed === 1}
                    onChange={() => toggleComplete(sub.id)}
                    ariaLabel="Toggle subtask completion"
                    shape="circle"
                    size={15}
                  />
                </div>
                <span
                  className={`${styles.subtaskTitle} ${
                    sub.is_completed === 1 ? styles.subtaskTitleDone : ''
                  }`}
                >
                  {capitalizeFirstLetter(sub.title)}
                </span>
                <button
                  type="button"
                  className={styles.subtaskDeleteBtn}
                  onClick={() => deleteTask(sub.id)}
                  aria-label="Delete subtask"
                >
                  <TrashIconSvg className={styles.subtaskDeleteIcon} />
                </button>
              </div>
            ))}

            <div className={styles.subtaskAddRow}>
              <span className={styles.subtaskAddIcon}>
                <PlusIconSvg className={styles.subtaskAddIcon} />
              </span>
              <input
                type="text"
                className={styles.subtaskAddInput}
                placeholder="Add subtask"
                value={newSubtaskTitle}
                onChange={(e) => setNewSubtaskTitle(e.target.value)}
                onKeyDown={handleAddSubtask}
              />
            </div>
          </div>
        </div>
```

### Step 6: take the "after" pictures

```powershell
npm run build
```

```powershell
node scripts/rebuild/shot-screens.cjs p19-after task-detail
```

Expected: the same lines as step 1, ending `2 pictures in docs\rebuild\shots\screens\p19-after`.

## Common mistakes to avoid

- Adding the "Completed (1)" fold from the design. It is new behaviour.
- Installing a placeholder add-on for the notes. The words "Add notes…" come from the styles in step 4a.
- Leaving the old subtasks or notes code in place as well. Step 5b replaces both at once.
- Removing the "Attachments" part or its heading.
- Editing an existing test, or changing the new one to fit the code.
- Running `npm run dev` to look at the result. It opens the owner's real tasks. Use only the screenshot script.

## Done when

| Check | Expected |
|---|---|
| `git status --short -uall -- src tests` | Exactly four lines: three files marked `M` and the new test marked `??` |
| `git diff --numstat -- src` | `29  36` DetailPanel.module.css, `10  22` DetailPanel.tsx, `7  0` tokens.css. Other numbers mean a step was not copied exactly |
| `npm run build` | Finishes without errors |
| `npm test -- --exclude ".claude/**" --exclude "**/node_modules/**"` | All pass: 212 files and 1800 tests. If any test fails, run the command a second time and report the failing test's name and both results. Do not change a test |
| `npm run lint` | The command **ends with an error, and that is expected**: 9 errors and 59 warnings existed before this plan. The numbers must not be higher. Fix none of them |
| Compare `task-detail-light.png` in `p19-after` with `p19-before` and `writing-light.png` | Under the properties' line come the notes, then the three subtasks and "Add subtask", closer together than before. No "SUBTASKS", "NOTES" or "1 of 3". The finished subtask is grey and struck through. Everything above the line and the bottom bar is unchanged; the small shapes and colours of the list on the left are as before |
| Open `task-detail-dark.png` in `p19-after` | The same on dark grey; the notes and subtasks can be read |
