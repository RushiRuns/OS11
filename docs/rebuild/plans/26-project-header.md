# Plan 26: the top of a project

Follow `AGENTS.md` at the project root.

## Goal

Make the top of a project screen match the other lists, in all five views: the large title with the project's icon, the description under it, a thin line under that, the buttons level with the line, and the content starting where the title starts. In a narrow window the buttons drop under the title instead of leaving the screen.

This changes how the top of the screen looks only. It adds nothing new.

## Design

All in `docs/rebuild/designs/26-project-header/`.

| Picture | What it shows |
|---|---|
| `list-light.png` and `list-dark.png` | A project's list |
| `board-light.png` | A project's board |

Match the **title**, the **description under it**, the **thin line**, the **three buttons** (search, view, dots) and where the **content starts**.

Where the app must differ from the pictures:

- The list picture has a grey box of milestones above the tasks. **Do not add it.** It is new behaviour.
- Everything below the thin line keeps its look. The views themselves are later plans.
- "Group by", when shown, stays beside the buttons.

Not part of this plan: the five views, the dots menu, the views menu, and the other screens' headers.

## Files you may edit

1. `src/renderer/styles/tokens.css`
2. `src/renderer/features/projects/ProjectHeader.tsx`
3. `src/renderer/features/projects/ProjectHeader.module.css`
4. `src/renderer/features/projects/ViewSwitcher.module.css`
5. `src/renderer/features/projects/Projects.module.css`
6. `tests/unit/project-header-look.test.ts` (new)

Nothing else.

## Steps

In steps 3 to 7:

- **Replace** and **With**: the first block is code that is in the file now. Put the second block in its place.
- Keep the spaces at the start of each line exactly as shown.
- Change nothing between or around the blocks. If a block is not in the file exactly as written, stop and tell the owner.

### Step 1: take the "before" pictures

```powershell
npm run build
```

```powershell
node scripts/rebuild/shot-screens.cjs p26-before project-
```

Expected: six lines starting `saved project-`, then `12 pictures in docs\rebuild\shots\screens\p26-before`.

A see-through copy of the app runs for a few minutes and closes by itself. Only its tray icon shows. Do not click it. If a line starts `FAILED`, run the command once more and report both results. If it is still running after eight minutes, stop and tell the owner.

### Step 2: create the test

Create `tests/unit/project-header-look.test.ts` with exactly this content. It describes what the header must draw. Do not change it later.

```ts
import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import path from 'node:path';

const read = (file: string): string =>
  readFileSync(path.resolve(process.cwd(), 'src/renderer/features/projects', file), 'utf8');

const css = read('ProjectHeader.module.css');
const tsx = read('ProjectHeader.tsx');

const rule = (source: string, selector: string): string => {
  const start = source.indexOf(`${selector} {`);
  return start === -1 ? '' : source.slice(start, source.indexOf('}', start));
};

describe('The top of a project', () => {
  it('has the list header\'s title size and the line under it', () => {
    expect(rule(css, '.titleHeading')).toContain('var(--view-title-size)');
    expect(rule(css, '.topRow')).toContain('border-bottom: 1px solid var(--border-subtle)');
    expect(rule(read('Projects.module.css'), '.container')).toContain('var(--view-padding-x)');
  });

  it('draws its buttons the size of a list\'s', () => {
    expect(rule(css, '.moreBtn')).toContain('var(--view-tool-width)');
    expect(rule(read('ViewSwitcher.module.css'), '.cycleBtn')).toContain('var(--view-tool-width)');
  });

  it('lets the buttons drop under the title', () => {
    expect(rule(css, '.topRow')).toContain('flex-wrap: wrap');
    expect(rule(css, '.titleArea')).toContain('var(--view-title-min-width)');
  });

  it('has no emoji in the title row', () => {
    expect(tsx).not.toContain('📦 Someday / Maybe');
    expect(tsx).not.toContain('⚠️');
  });
});
```

### Step 3: the new size

All of this step is in `src/renderer/styles/tokens.css`.

Replace:

```css
  --view-tools-drop: 7px; /* How far the header buttons hang below the date */
```

With:

```css
  --view-tools-drop: 7px; /* How far the header buttons hang below the date */
  --view-title-min-width: 220px; /* A long description wraps down to this before the buttons drop */
```

### Step 4: what the title row shows

All of this step is in `src/renderer/features/projects/ProjectHeader.tsx`.

#### 4a: the icon inside the title

Replace:

```tsx
            <span className={styles.projectIcon}>{project.icon || '📁'}</span>
            <h1 className={styles.titleHeading}>{project.name}</h1>
```

With:

```tsx
            <h1 className={styles.titleHeading}>
              <span className={styles.projectIcon}>{project.icon || '📁'}</span>
              {project.name}
            </h1>
```

#### 4b: the Someday label

Replace:

```tsx
                📦 Someday / Maybe
```

With:

```tsx
                Someday / Maybe
```

#### 4c: the Stalled label

Replace:

```tsx
                 ⚠️ Stalled: no next action
```

With:

```tsx
                Stalled: no next action
```

### Step 5: the header's styles

All of this step is in `src/renderer/features/projects/ProjectHeader.module.css`.

#### 5a: the title

Replace:

```css
.headerContainer {
  display: flex;
  flex-direction: column;
  gap: var(--space-4);
  margin-bottom: var(--space-8);
}

.topRow {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: var(--space-4);
}

.titleArea {
  display: flex;
  flex-direction: column;
  gap: var(--space-1);
}

.titleRow {
  display: flex;
  align-items: center;
  gap: var(--space-2);
}

.projectIcon {
  font-size: var(--text-2xl);
  line-height: 1;
}

.titleHeading {
  font-size: var(--text-2xl);
  font-weight: var(--weight-bold);
  color: var(--text-primary);
  margin: 0;
  display: flex;
  align-items: center;
  gap: var(--space-2);
}
```

With:

```css
.headerContainer {
  flex-shrink: 0;
  margin: var(--view-header-padding-top) 0 var(--view-header-padding-bottom);
}

.topRow {
  display: flex;
  flex-wrap: wrap;
  align-items: flex-end;
  justify-content: space-between;
  gap: var(--space-2) var(--space-4);
  padding-bottom: var(--view-rule-space);
  border-bottom: 1px solid var(--border-subtle);
}

.titleArea {
  display: flex;
  flex: 1 1 var(--view-title-min-width);
  flex-direction: column;
  gap: var(--view-title-gap);
  min-width: 0;
  /* A project without a description keeps its line level with the others */
  min-height: calc(var(--view-title-leading) + var(--view-title-gap) + var(--view-sub-leading));
}

.titleRow {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: var(--space-2);
}

.projectIcon {
  flex-shrink: 0;
  font-size: var(--text-2xl);
  font-weight: var(--weight-regular);
}

.titleHeading {
  display: flex;
  align-items: flex-start;
  gap: var(--space-3);
  min-width: 0;
  margin: 0;
  font-size: var(--view-title-size);
  line-height: var(--view-title-leading);
  font-weight: var(--weight-bold);
  letter-spacing: var(--tracking-tight);
  color: var(--text-primary);
  overflow-wrap: anywhere;
}
```

#### 5b: the buttons

Replace:

```css
.headerControls {
  display: flex;
  align-items: center;
  gap: var(--space-2);
}

.moreBtn {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 28px;
  height: 28px;
  background: transparent;
  border: none;
  border-radius: var(--radius-sm);
  color: var(--text-tertiary);
  cursor: pointer;
```

With:

```css
.headerControls {
  display: flex;
  align-items: center;
  gap: var(--space-1);
  min-width: 0;
  max-width: 100%;
  margin: 0 calc(-1 * var(--space-2)) calc(-1 * var(--view-tools-drop)) auto;
}

.headerControls:has(.groupByControl) {
  flex-wrap: wrap;
  justify-content: flex-end;
}

/* In the narrowest windows the open search field gives way, so the dots stay beside it */
@media (max-width: 720px) {
  .headerControls:has(.groupByControl) {
    --search-field-width: var(--search-field-min-width);
  }
}

.moreBtn {
  display: inline-flex;
  flex-shrink: 0;
  align-items: center;
  justify-content: center;
  width: var(--view-tool-width);
  height: var(--view-tool-height);
  background: transparent;
  border: none;
  border-radius: var(--view-tool-radius);
  color: var(--text-secondary);
  cursor: pointer;
```

#### 5c: the description

Replace:

```css
.description {
  font-size: var(--text-sm);
  color: var(--text-secondary);
  margin: 0;
}
```

With:

```css
.description {
  margin: 0;
  font-size: var(--view-sub-size);
  line-height: var(--view-sub-leading);
  color: var(--text-tertiary);
  overflow-wrap: anywhere;
}
```

### Step 6: the view button

All of this step is in `src/renderer/features/projects/ViewSwitcher.module.css`.

#### 6a: keep its width

Replace:

```css
.switcherWrapper {
  position: relative;
  display: inline-flex;
  align-items: center;
}
```

With:

```css
.switcherWrapper {
  position: relative;
  display: inline-flex;
  flex-shrink: 0;
  align-items: center;
}
```

#### 6b: its size

Replace:

```css
  width: 28px;
  height: 28px;
  padding: 0;
  background: transparent;
  border: none;
  border-radius: var(--radius-sm);
```

With:

```css
  width: var(--view-tool-width);
  height: var(--view-tool-height);
  padding: 0;
  background: transparent;
  border: none;
  border-radius: var(--view-tool-radius);
```

### Step 7: where everything starts

All of this step is in `src/renderer/features/projects/Projects.module.css`.

#### 7a: the edges

Replace:

```css
  padding: var(--space-6) var(--space-8);
```

With:

```css
  padding: 0 var(--view-padding-x) var(--space-6);
```

#### 7b: room above the other views

Replace:

```css
/* The list view ends above the "New task" bar. The screen's own bottom space counts towards it. */
```

With:

```css
/* The board, timeline, calendar and table stand a little below the header's line */
.viewWrapper:not(.viewWrapperAboveBar) {
  padding-top: var(--space-4);
}

/* The list view ends above the "New task" bar. The screen's own bottom space counts towards it. */
```

### Step 8: take the "after" pictures

```powershell
npm run build
```

```powershell
node scripts/rebuild/shot-screens.cjs p26-after project-
```

Expected: the same lines as step 1, ending `12 pictures in docs\rebuild\shots\screens\p26-after`.

## Common mistakes to avoid

- Adding the milestones box from the list picture.
- Changing anything inside the five views, or the emoji in the dots menu.
- Editing an existing test, or changing the new one to fit the code.
- Running `npm run dev` to look at the result. It opens the owner's real tasks. Use only the screenshot script.

## Done when

| Check | Expected |
|---|---|
| `git status --short -uall -- src tests` | Exactly six lines: five files marked `M` and the new test marked `??` |
| `git diff --numstat -- src` | `49  20` ProjectHeader.module.css, `6  4` ProjectHeader.tsx, `6  1` Projects.module.css, `4  3` ViewSwitcher.module.css, `1  0` tokens.css. Other numbers mean a step was not copied exactly |
| `npm run build` | Finishes without errors |
| `npm test -- --exclude ".claude/**" --exclude "**/node_modules/**"` | All pass: 220 files and 1831 tests. If any test fails, run the command a second time and report the failing test's name and both results. Do not change a test |
| `npm run lint` | The command **ends with an error, and that is expected**: 9 errors and 59 warnings existed before this plan. The numbers must not be higher. Fix none of them |
| The line of that test run that starts `[Bundle Size Test] Initial CSS bundle size` | Copy it into the report |
| Compare `project-list-light.png` and `project-board-light.png` in `p26-after` with `p26-before` and the design pictures | A larger title that starts lower, a smaller grey description, a thin line under it, three buttons level with the line, and the content starting where the title starts |
| Open `project-timeline-light.png`, `project-calendar-light.png`, `project-table-light.png` and `project-list-dark.png` in `p26-after` | The same header on each; nothing below it is cut off or overlapping |
| Compare `project-menu-light.png` in `p26-after` with `p26-before` | The same: it shows a menu in the sidebar over My Day, which this plan does not touch |
