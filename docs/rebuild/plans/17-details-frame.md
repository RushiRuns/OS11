# Plan 17: the frame of the task details

Follow `AGENTS.md` at the project root.

## Goal

Give the top and the bottom of the task details panel the design's look: a white panel, a round checkbox and a bold title with the close button beside it, a thin line under the title, and a bar across the bottom with a red delete icon.

This changes how these parts look only. Everything does what it did before.

## Design

Both in `docs/rebuild/designs/17-details-frame/`.

| Picture | What it shows |
|---|---|
| `details-light.png` and `details-dark.png` | The task details panel |

Match only these: the **panel's colour** (the same as the page), the **round checkbox**, the **title** and the **close button** on the same line, the **line under the title**, and the **bar across the bottom**.

Where the app must differ from the pictures:

- The pictures show the properties side by side ("Today", "Medium"). **Keep our rows** ("Priority", "When" and the rest). Their new look is a later plan.
- The pictures show the notes above the subtasks, without headings. **Keep our subtasks and notes as they are.** That is a later plan.
- The pictures have a paperclip in the bottom bar. **Do not add it.** The bar keeps "History" on the left, which shows only when a task has history.
- The delete icon still asks "Delete this task?" before deleting.

Not part of this plan: the property rows, the subtasks, the notes, the attachments, the history list and every pop-up.

## Files you may edit

1. `src/renderer/styles/tokens.css`
2. `src/renderer/styles/layout.module.css`
3. `src/renderer/features/tasks/DetailPanel.module.css`
4. `src/renderer/features/tasks/DetailPanel.tsx`
5. `tests/unit/details-panel-frame.test.ts` (new)

Nothing else.

## Steps

In steps 3 to 6:

- **Replace** and **With**: the first block is code that is in the file now. Put the second block in its place.
- Keep the spaces at the start of each line exactly as shown.
- Change nothing between or around the blocks. If a block is not in the file exactly as written, stop and tell the owner.

### Step 1: take the "before" pictures

```powershell
npm run build
```

```powershell
node scripts/rebuild/shot-screens.cjs p17-before task-detail
```

Expected: a line `saved task-detail`, then `2 pictures in docs\rebuild\shots\screens\p17-before`.

A see-through copy of the app runs for a few minutes and closes by itself. Only its tray icon shows. Do not click it. If a line starts `FAILED`, run the command once more and report both results. If it is still running after eight minutes, stop and tell the owner.

### Step 2: create the test

Create `tests/unit/details-panel-frame.test.ts` with exactly this content. It describes what the frame must draw. Do not change it later.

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

describe('The frame of the task details', () => {
  const css = read('features/tasks/DetailPanel.module.css');
  const tsx = read('features/tasks/DetailPanel.tsx');

  it('sits on the page\'s own colour', () => {
    expect(rule(css, '.panelContainer')).toContain('background: var(--surface-base)');
    expect(read('styles/layout.module.css')).toContain(".detailCol[data-slot='detail'],");
  });

  it('puts a round checkbox, the title and the close button on one line over a rule', () => {
    expect(tsx).toMatch(/<Checkbox\s*shape="circle"\s*checked=\{currentTask\.is_completed === 1\}/);
    expect(rule(css, '.headerRow')).toContain('position: absolute');
    expect(rule(css, '.titleBlock')).toContain('min-height: var(--detail-head-height)');
    expect(rule(css, '.titleBlock')).toContain('border-bottom: var(--space-px) solid var(--border-subtle)');
    expect(rule(css, '.titleTextarea')).toContain('font-size: var(--detail-title-size)');
  });

  it('ends with a bar level with the "New task" bar, with a red delete icon', () => {
    expect(rule(css, '.footer')).toContain('height: var(--new-task-bar-height)');
    expect(rule(css, '.footer')).toContain('position: sticky');
    expect(rule(css, '.deleteBtn')).toContain('color: var(--color-danger)');
    expect(tsx).toContain('aria-label="Delete task"');
    expect(tsx).toContain('<TrashIconSvg className={styles.deleteIcon} />');
  });

  it('takes its sizes from tokens that exist', () => {
    const tokens = read('styles/tokens.css');
    const used = css.match(/var\(--detail-[a-z-]+\)/g) ?? [];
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
  --detail-stagger-step: 24ms;      /* entrance stagger between blocks */
```

With:

```css
  --detail-stagger-step: 24ms;      /* entrance stagger between blocks */
  --detail-padding-x: 24px;
  --detail-head-height: 121px;      /* the title's line is level with the line under My Day's date */
  --detail-title-top: 51px;         /* from the top of the panel to the title */
  --detail-title-size: calc(var(--text-base) + 4px);
  --detail-title-leading: 26px;
  --detail-close-top: 54px;
  --detail-close-end: 16px;
  --detail-foot-end: 18px;
  --detail-foot-button: 30px;
```

### Step 4: the column's colour

All of this step is in `src/renderer/styles/layout.module.css`.

Replace:

```css
/* The scheduler and the suggestions sit on the page's own colour; the task details stay grey. */
.detailCol[data-slot='scheduler'],
```

With:

```css
/* Every panel in the right column sits on the page's own colour. */
.detailCol[data-slot='detail'],
.detailCol[data-slot='scheduler'],
```

### Step 5: the panel's styles

All of this step is in `src/renderer/features/tasks/DetailPanel.module.css`.

#### 5a: the colour

Replace:

```css
  background: var(--surface-raised);
  border-left: var(--space-px) solid var(--border-subtle);
  display: flex;
  flex-direction: column;
  overflow: hidden;
```

With:

```css
  background: var(--surface-base);
  display: flex;
  flex-direction: column;
  overflow: hidden;
```

#### 5b: the edges

Replace:

```css
  min-height: 100%;
  padding-inline: var(--space-5);
  gap: var(--space-6);
```

With:

```css
  min-height: 100%;
  position: relative; /* Holds the close button */
  padding-inline: var(--detail-padding-x);
  gap: var(--space-6);
```

#### 5c: the close button's place

Replace:

```css
/* Header & Close Icon */
.headerRow {
  display: flex;
  justify-content: flex-end;
  align-items: center;
  height: calc(var(--space-10) + var(--space-4));
  padding-top: var(--space-4);
  box-sizing: border-box;
  flex-shrink: 0;
}
```

With:

```css
/* The close button sits on the title's own line, in the top corner */
.headerRow {
  position: absolute;
  top: var(--detail-close-top);
  right: var(--detail-close-end);
  z-index: 1;
}
```

#### 5d: the title's line

Replace:

```css
/* Title Block */
.titleBlock {
  display: flex;
  align-items: flex-start;
  gap: var(--space-3);
}

.checkboxWrapper {
  margin-top: var(--space-0-5);
  flex-shrink: 0;
}
```

With:

```css
/* Title Block */
.titleBlock {
  display: flex;
  align-items: flex-start;
  flex-shrink: 0;
  gap: var(--space-3);
  box-sizing: border-box;
  min-height: var(--detail-head-height);
  padding: var(--detail-title-top) var(--space-8) var(--view-rule-space) 0;
  margin-bottom: calc(-1 * var(--space-4)); /* The properties start close under the line */
  border-bottom: var(--space-px) solid var(--border-subtle);
}

.checkboxWrapper {
  margin-top: var(--space-1);
  flex-shrink: 0;
}
```

#### 5e: the title

Replace:

```css
  font-size: var(--text-xl);
  font-weight: var(--weight-semibold);
  letter-spacing: var(--tracking-tight);
  line-height: var(--leading-snug);
  color: var(--text-primary);
  outline: none;
  box-sizing: border-box;
  padding-inline: var(--space-2);
  margin-inline: calc(-1 * var(--space-2));
```

With:

```css
  font-size: var(--detail-title-size);
  font-weight: var(--weight-bold);
  letter-spacing: var(--tracking-tight);
  line-height: var(--detail-title-leading);
  color: var(--text-primary);
  outline: none;
  box-sizing: border-box;
  margin: 0 calc(-1 * var(--space-2));
  padding: 0 var(--space-2);
```

#### 5f: the bar across the bottom

Replace:

```css
.footer {
  border-top: var(--space-px) solid var(--border-subtle);
  padding-top: var(--space-3);
  padding-bottom: var(--space-4);
  margin-top: auto;
  display: flex;
```

With:

```css
/* The bar across the bottom, level with the "New task" bar */
.footer {
  position: sticky;
  bottom: 0;
  z-index: 1;
  box-sizing: border-box;
  height: var(--new-task-bar-height);
  margin: auto calc(-1 * var(--detail-padding-x)) 0;
  padding: 0 var(--detail-foot-end) 0 var(--detail-padding-x);
  border-top: var(--space-px) solid var(--border-subtle);
  background: var(--surface-base);
  display: flex;
```

#### 5g: the delete icon

Replace:

```css
.deleteBtn {
  background: transparent;
  border: none;
  font-size: var(--text-sm);
  color: var(--text-secondary);
  cursor: pointer;
  border-radius: var(--radius-sm);
  padding: var(--space-1) var(--space-2);
  transition:
    color var(--transition-fast),
    background-color var(--transition-fast),
    transform var(--transition-fast);
}

.deleteBtn:hover {
  color: var(--color-danger);
  background: var(--color-danger-muted);
}
```

With:

```css
.deleteBtn {
  display: grid;
  place-items: center;
  width: var(--detail-foot-button);
  height: var(--detail-foot-button);
  padding: 0;
  background: transparent;
  border: none;
  border-radius: var(--radius-md);
  color: var(--color-danger);
  cursor: pointer;
  transition:
    background-color var(--transition-fast),
    transform var(--transition-fast);
}

.deleteBtn:hover {
  background: var(--color-danger-muted);
}

.deleteIcon {
  width: var(--size-icon);
  height: var(--size-icon);
}
```

### Step 6: the checkbox and the delete button

All of this step is in `src/renderer/features/tasks/DetailPanel.tsx`.

#### 6a: a round checkbox

Replace:

```tsx
            <Checkbox
              checked={currentTask.is_completed === 1}
              onChange={() => toggleComplete(currentTask.id)}
              ariaLabel="Complete task"
            />
```

With:

```tsx
            <Checkbox
              shape="circle"
              checked={currentTask.is_completed === 1}
              onChange={() => toggleComplete(currentTask.id)}
              ariaLabel="Complete task"
            />
```

#### 6b: the delete icon

Replace:

```tsx
          <button
            type="button"
            className={styles.deleteBtn}
            onClick={async () => {
              if (confirm('Delete this task?')) {
                await deleteTask(currentTask.id);
                onClose();
              }
            }}
          >
            Delete
          </button>
```

With:

```tsx
          <button
            type="button"
            className={styles.deleteBtn}
            aria-label="Delete task"
            title="Delete task"
            onClick={async () => {
              if (confirm('Delete this task?')) {
                await deleteTask(currentTask.id);
                onClose();
              }
            }}
          >
            <TrashIconSvg className={styles.deleteIcon} />
          </button>
```

### Step 7: take the "after" pictures

```powershell
npm run build
```

```powershell
node scripts/rebuild/shot-screens.cjs p17-after task-detail
```

Expected: the same lines as step 1, ending `2 pictures in docs\rebuild\shots\screens\p17-after`.

## Common mistakes to avoid

- Changing the property rows, the subtasks or the notes to look like the pictures. They are later plans.
- Adding the paperclip from the pictures.
- Removing the question "Delete this task?".
- Removing "History" from the bottom bar.
- Drawing a new trash icon. `TrashIconSvg` is already in `DetailPanel.tsx`.
- Editing an existing test, or changing the new one to fit the code.
- Running `npm run dev` to look at the result. It opens the owner's real tasks. Use only the screenshot script.

## Done when

| Check | Expected |
|---|---|
| `git status --short -uall -- src tests` | Exactly five lines: four files marked `M` and the new test marked `??` |
| `git diff --numstat -- src` | `41  26` DetailPanel.module.css, `4  1` DetailPanel.tsx, `2  1` layout.module.css, `9  0` tokens.css. Other numbers mean a step was not copied exactly |
| `npm run build` | Finishes without errors |
| `npm test -- --exclude ".claude/**" --exclude "**/node_modules/**"` | All pass: 209 files and 1790 tests. If any test fails, run the command a second time and report the failing test's name and both results. Do not change a test |
| `npm run lint` | The command **ends with an error, and that is expected**: 9 errors and 59 warnings existed before this plan. The numbers must not be higher. Fix none of them |
| Compare `task-detail-light.png` in `p17-after` with `p17-before` and `details-light.png` | The panel on the right is white. A round checkbox and a bold title stand on one line with the close button, over a thin line level with the one under "Friday" or today's day on My Day. The property rows start a little under that line. At the bottom, a bar level with the "New task" bar holds a red trash icon on the right and no word "Delete". The list on the left is unchanged. The small shapes before tag names are picked at random on every run |
| Open `task-detail-dark.png` in `p17-after` | The same on dark grey; the title, close button and red icon can be seen |
