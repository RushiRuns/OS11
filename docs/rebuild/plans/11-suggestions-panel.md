# Plan 11: the suggestions panel

Follow `AGENTS.md` at the project root. This is the fifth plan for the My Day screen.

## Goal

Make the suggestions panel (the sparkle button on My Day) look like the design: a white panel, the same header as the scheduler panel with a line saying how many tasks there are, small group titles with a count, plain rows, and a plain blue plus at the right of each row instead of the "Add" button.

This changes how the panel looks only. Which tasks are suggested, the groups, and what the plus does stay exactly as they are.

## Design

All in `docs/rebuild/designs/11-suggestions-panel/`.

| Picture | What it shows |
|---|---|
| `suggestions-light.png` and `suggestions-dark.png` | The whole panel: header, groups, rows with a plus |

Match the panel's **colour, header, group titles, rows and plus**.

Where the app must differ from the pictures:

- The pictures group tasks as Due, Anytime and Someday and let a group be folded away with a small arrow. The app keeps its own groups (Due, Follow up today, Priority, Anytime) and has no arrow. **Do not add an arrow, fold or Someday group.** They are new behaviour.
- The pictures show a second line under each task (the list it is in, how late it is) and a red flag. **Do not add them.** The app shows the title only.
- The picture's "Added" row (green tick and word on a grey row) is the app's short moment after a plus is pressed. **Keep the app's behaviour;** only its colours change.
- The header line reads `N tasks you could add today`, with N the number of suggestions. With none, the line is empty and the empty state shows as before.

Not part of this plan: the scheduler panel, the task details panel, and which tasks are suggested.

## Files you may edit

1. `src/renderer/styles/tokens.css`
2. `src/renderer/features/lists/SuggestionsSidebar.tsx`
3. `src/renderer/features/lists/SuggestionsSidebar.module.css`
4. `tests/unit/suggestions-panel-look.test.tsx` (new)

Nothing else.

## Steps

In steps 3 to 5:

- **Replace** and **With**: the first block is code that is in the file now. Put the second block in its place.
- **Find the one line**: add the lines directly above that line.
- Keep the spaces at the start of each line exactly as shown.
- Change nothing between or around the blocks. If a block is not in the file exactly as written, stop and tell the owner.

### Step 1: take the "before" pictures

```powershell
npm run build
```

```powershell
node scripts/rebuild/shot-screens.cjs p11-before my-day-suggestions
```

Expected: one line `saved my-day-suggestions`, then `2 pictures in docs\rebuild\shots\screens\p11-before`.

A see-through copy of the app runs for a few minutes and closes by itself. Only its tray icon shows. Do not click it. If a line starts `FAILED`, run the command once more and report both results. If it is still running after eight minutes, stop and tell the owner.

### Step 2: create the test

Create `tests/unit/suggestions-panel-look.test.tsx` with exactly this content. It describes what the suggestions panel must draw. Do not change it later.

```tsx
import { describe, it, expect, vi } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import type { Task } from '../../src/shared/types/task.js';

const task = (id: string, title: string, fields: Partial<Task>): Task =>
  ({
    id,
    title,
    is_completed: 0,
    is_trashed: 0,
    my_day_date: null,
    due_date: null,
    priority: 0,
    bucket: null,
    waiting_since: null,
    follow_up_date: null,
    created_at: '2026-12-01T10:00:00.000Z',
    ...fields,
  }) as Task;

const tasksById: Record<string, Task> = {
  a: task('a', 'Send the invoice', { due_date: '2026-12-01' }),
  b: task('b', 'Refund the flight', { due_date: '2026-12-02' }),
  c: task('c', 'Back up the laptop', { bucket: 'anytime' }),
};

vi.mock('../../src/renderer/stores/taskStore.js', () => ({
  useTaskStore: () => ({ tasksById, updateTask: vi.fn() }),
}));
vi.mock('../../src/renderer/hooks/useToday.js', () => ({ useToday: () => '2026-12-02' }));

import { SuggestionsSidebar } from '../../src/renderer/features/lists/SuggestionsSidebar.js';

const html = renderToStaticMarkup(<SuggestionsSidebar onClose={vi.fn()} />);

describe('The suggestions panel', () => {
  it('has a title in words, not capital letters, and a line saying how many tasks', () => {
    expect(html).toContain('>Suggestions</h2>');
    expect(html).not.toContain('SUGGESTIONS');
    expect(html).toContain('>3 tasks you could add today<');
  });

  it('shows how many tasks each group has', () => {
    expect(html).toContain('>Due (2)<');
    expect(html).toContain('>Anytime (1)<');
  });

  it('adds a task with a plain plus, named for screen readers', () => {
    expect(html).toContain('aria-label="Add to My Day: Send the invoice"');
    expect(html).not.toContain('>Add</span>');
  });

  it('keeps the close button', () => {
    expect(html).toContain('aria-label="Close suggestions"');
  });
});
```

### Step 3: the tokens

All of this step is in `src/renderer/styles/tokens.css`.

#### 3a: suggestion panel sizes

Find the one line that reads `/* Task row */`.

Add these lines directly above it, followed by one empty line. Change no other line.

```css
  /* Suggestions panel */
  --panel-section-size: calc(var(--text-base) - 1.5px);
  --panel-section-height: 30px;
  --panel-row-height: 48px; /* With the 2px between rows, the design's 50px */
  --panel-row-inset: 14px; /* Left and right of the rows */
  --panel-row-gap: 10px;
  --panel-add-size: 30px;
```

### Step 4: the panel's markup

All of this step is in `src/renderer/features/lists/SuggestionsSidebar.tsx`.

#### 4a: the line saying how many tasks

Replace:

```tsx
  return (
    <aside className={styles.panelContainer} aria-label="Suggestions Sidebar">
```

With:

```tsx
  const subtitle =
    suggestions.length === 0
      ? ''
      : `${suggestions.length} ${suggestions.length === 1 ? 'task' : 'tasks'} you could add today`;

  return (
    <aside className={styles.panelContainer} aria-label="Suggestions Sidebar">
```

#### 4b: the title

Replace:

```tsx
      <div className={styles.header}>
        <span className={styles.headerTitle}>SUGGESTIONS</span>
        <button
          ref={closeButtonRef}
          type="button"
          className={styles.closeButton}
          onClick={onClose}
          aria-label="Close suggestions"
          title="Close suggestions"
        >
          <svg
            className={styles.closeIcon}
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="2"
            strokeLinecap="round"
            strokeLinejoin="round"
            aria-hidden="true"
          >
            <line x1="18" y1="6" x2="6" y2="18" />
            <line x1="6" y1="6" x2="18" y2="18" />
          </svg>
        </button>
      </div>
```

With:

```tsx
      <div className={styles.header}>
        <div className={styles.headerTitleRow}>
          <div className={styles.headerLeft}>
            <h2 className={styles.title}>Suggestions</h2>
            <div className={styles.metaRow}>{subtitle}</div>
          </div>
          <button
            ref={closeButtonRef}
            type="button"
            className={styles.closeButton}
            onClick={onClose}
            aria-label="Close suggestions"
            title="Close suggestions"
          >
            <svg
              className={styles.closeIcon}
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="2"
              strokeLinecap="round"
              strokeLinejoin="round"
              aria-hidden="true"
            >
              <line x1="18" y1="6" x2="6" y2="18" />
              <line x1="6" y1="6" x2="18" y2="18" />
            </svg>
          </button>
        </div>
      </div>
```

#### 4c: the count in a group's title

Replace:

```tsx
                <div className={styles.sectionHeader}>{section.title}</div>
```

With:

```tsx
                <div className={styles.sectionHeader}>{`${section.title} (${section.items.length})`}</div>
```

#### 4d: no word beside the plus

Replace:

```tsx
                                </svg>
                                <span>Add</span>
```

With:

```tsx
                                </svg>
```

### Step 5: the panel's styles

All of this step is in `src/renderer/features/lists/SuggestionsSidebar.module.css`.

#### 5a: the colour and the line at the left

Replace:

```css
  background: var(--surface-raised);
  border-left: var(--space-px) solid var(--border-subtle);
  display: flex;
```

With:

```css
  background: var(--surface-base);
  display: flex;
```

#### 5b: the header

Replace:

```css
/* Header */
.header {
  height: var(--toolbar-height);
  padding: 0 var(--space-4);
  border-bottom: 1px solid var(--border-subtle);
  display: flex;
  align-items: center;
  justify-content: space-between;
  box-sizing: border-box;
  flex-shrink: 0;
}

.headerTitle {
  font-size: var(--text-xs);
  font-weight: var(--weight-semibold);
  letter-spacing: var(--tracking-widest);
  color: var(--text-secondary);
  text-transform: uppercase;
}

.closeButton {
  width: var(--space-7);
  height: var(--space-7);
  border-radius: var(--radius-sm);
  background: transparent;
  border: none;
  color: var(--text-secondary);
  cursor: pointer;
  padding: 0;
  display: flex;
  align-items: center;
  justify-content: center;
  transition: color var(--transition-fast), background var(--transition-fast);
}

.closeButton:hover {
  color: var(--text-primary);
  background: var(--surface-hover);
}

.closeIcon {
  width: var(--size-icon);
  height: var(--size-icon);
  stroke: currentColor;
}
```

With:

```css
/* Header */
.header {
  padding: var(--view-header-padding-top) var(--space-6) 0;
  flex-shrink: 0;
}

.headerTitleRow {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: var(--space-3);
  padding-bottom: var(--view-rule-space);
  border-bottom: 1px solid var(--border-subtle);
}

.headerLeft {
  display: flex;
  flex-direction: column;
  gap: var(--view-title-gap);
}

.title {
  font-family: var(--font-body);
  font-size: var(--panel-title-size);
  font-weight: var(--weight-bold);
  line-height: var(--view-title-leading);
  letter-spacing: var(--tracking-tight);
  color: var(--text-primary);
  margin: 0;
}

.metaRow {
  min-height: var(--view-sub-leading);
  font-family: var(--font-body);
  font-size: var(--view-sub-size);
  line-height: var(--view-sub-leading);
  color: var(--text-tertiary);
  font-variant-numeric: tabular-nums;
}

.closeButton {
  width: var(--view-tool-height);
  height: var(--view-tool-height);
  margin: var(--space-0-5) calc(-1 * var(--space-2)) 0 0;
  border-radius: var(--view-tool-radius);
  background: transparent;
  border: none;
  color: var(--text-secondary);
  cursor: pointer;
  padding: 0;
  display: flex;
  align-items: center;
  justify-content: center;
  transition: color var(--transition-fast), background var(--transition-fast);
}

.closeButton:hover {
  color: var(--text-primary);
  background: var(--surface-hover);
}

.closeIcon {
  width: var(--size-icon);
  height: var(--size-icon);
  stroke: currentColor;
}
```

#### 5c: the space above the groups

Replace:

```css
  padding: var(--space-2) var(--space-3) var(--space-4);
```

With:

```css
  padding: calc(var(--space-1) + var(--space-0-5)) 0 var(--space-4);
```

#### 5d: the groups

Replace:

```css
.section:not(:first-child) {
  margin-top: var(--space-4);
}

.sectionHeader {
  padding: var(--space-2) var(--space-3) var(--space-1);
  font-size: var(--text-xs);
  font-weight: var(--weight-semibold);
  letter-spacing: var(--tracking-wide);
  color: var(--text-secondary);
  user-select: none;
}
```

With:

```css
.section:not(:first-child) {
  margin-top: var(--space-3);
}

.sectionHeader {
  display: flex;
  align-items: center;
  height: var(--panel-section-height);
  padding: 0 var(--space-6);
  font-size: var(--panel-section-size);
  font-weight: var(--weight-semibold);
  color: var(--text-secondary);
  user-select: none;
}
```

#### 5e: the space beside the rows

Replace:

```css
.sectionRows {
  display: flex;
  flex-direction: column;
}
```

With:

```css
.sectionRows {
  display: flex;
  flex-direction: column;
  padding: 0 var(--panel-row-inset);
}
```

#### 5f: the row

Replace:

```css
  column-gap: var(--space-3);
  padding: var(--space-2) var(--space-3);
  border-radius: var(--radius-md);
  min-height: var(--task-height);
```

With:

```css
  column-gap: var(--panel-row-gap);
  padding: var(--space-1) var(--panel-row-gap);
  border-radius: var(--radius-md);
  min-height: var(--panel-row-height);
```

#### 5g: the title's weight

Replace:

```css
  font-size: var(--text-md);
  font-weight: var(--weight-regular);
```

With:

```css
  font-size: var(--text-md);
  font-weight: var(--task-title-weight);
```

#### 5h: the add button

Replace:

```css
/* Add Button */
.addButton {
  height: var(--space-7);
  padding: 0 var(--space-3);
  min-width: var(--space-16);
  border-radius: var(--radius-full);
  font-size: var(--text-sm);
  font-weight: var(--weight-medium);
  border: 1px solid var(--border-default);
  background: transparent;
  color: var(--text-secondary);
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: var(--space-1);
  cursor: pointer;
  user-select: none;
  box-sizing: border-box;
  transition: color var(--transition-fast), border-color var(--transition-fast), background var(--transition-fast), transform var(--transition-spring);
}

/* Cue that row action is the Add button */
.suggestionRow:hover .addButton,
.suggestionRow:focus-within .addButton {
  color: var(--accent);
  border-color: var(--accent-border);
}

.addButton:hover {
  background: var(--accent-muted);
  border-color: var(--accent);
}

.addButton:active {
  transform: scale(var(--press-scale));
  background: var(--surface-active);
}

.addButton:focus-visible {
  outline: none;
  box-shadow: var(--shadow-focus);
}

.addButton[data-added="true"] {
  background: var(--accent);
  border-color: var(--accent);
  color: var(--text-on-accent);
  pointer-events: none;
  transform: none;
}
```

With:

```css
/* Add Button: a plain plus, as in the design */
.addButton {
  width: var(--panel-add-size);
  height: var(--panel-add-size);
  margin-right: calc(-1 * var(--space-2) + var(--space-px));
  padding: 0;
  border: none;
  border-radius: var(--radius-md);
  background: transparent;
  color: var(--accent-active);
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: var(--space-1);
  cursor: pointer;
  user-select: none;
  box-sizing: border-box;
  transition: background var(--transition-fast), transform var(--transition-spring);
}

.addButton:hover {
  background: var(--accent-muted);
}

.addButton:active {
  transform: scale(var(--press-scale));
  background: var(--surface-active);
}

.addButton:focus-visible {
  outline: none;
  box-shadow: var(--shadow-focus);
}

/* Once added: a green tick and the word, no button */
.addButton[data-added="true"] {
  width: auto;
  margin-right: 0;
  font-size: var(--panel-section-size);
  font-weight: var(--weight-medium);
  background: transparent;
  color: var(--color-success);
  pointer-events: none;
  transform: none;
}
```

### Step 6: take the "after" pictures

```powershell
npm run build
```

```powershell
node scripts/rebuild/shot-screens.cjs p11-after my-day-suggestions
```

Expected: the same lines as step 1, ending `2 pictures in docs\rebuild\shots\screens\p11-after`.

## Common mistakes to avoid

- Adding the fold arrow, the Someday group or the second line under each task from the pictures. They are new behaviour.
- Putting the word "Add" back beside the plus. The button keeps its `aria-label`; the word is not drawn.
- Writing the count with separate pieces of text, such as `{section.title} ({section.items.length})`. It must be one text, as in the plan, or the count is split in two.
- Changing which tasks are suggested, the order of the groups, or the leaving animation.
- Editing an existing test, or changing the new one to fit the code.
- Running `npm run dev` to look at the result. It opens the owner's real tasks. Use only the screenshot script.

## Done when

| Check | Expected |
|---|---|
| `git status --short -uall -- src tests` | Exactly four lines: three files marked `M` and the new test marked `??` |
| `git diff --numstat -- src` | `65  47` SuggestionsSidebar.module.css, `33  24` SuggestionsSidebar.tsx, `8  0` tokens.css. Other numbers mean a step was not copied exactly |
| `git grep -n -e "SUGGESTIONS" -e "<span>Add</span>" -- src/renderer/features/lists` | Prints nothing |
| `npm run build` | Finishes without errors |
| `npm test -- --exclude ".claude/**" --exclude "**/node_modules/**"` | All pass: 203 files and 1760 tests. If any test fails, run the command a second time and report the failing test's name and both results. Do not change a test |
| `npm run lint` | The command **ends with an error, and that is expected**: 9 errors and 59 warnings existed before this plan. The numbers must not be higher. Fix none of them |
| Compare `my-day-suggestions-light.png` in `p11-after` with `p11-before` and with `suggestions-light.png` | A white panel with a bold "Suggestions" and a grey line "10 tasks you could add today" above a thin line. Small group titles with a count ("Due (1)", "Priority (4)", "Anytime (5)"). Plain rows with a blue plus at the right and no "Add" button. The first row's title now fits on one line |
| Open `my-day-suggestions-dark.png` in `p11-after` | The same on dark grey; all text and the plus can be read |
