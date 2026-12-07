# Plan 25: the top of a tag screen

Follow `AGENTS.md` at the project root.

## Goal

Make the top of a tag screen match the other lists: the large title with the tag's "#" in its colour instead of a shape, the number of tasks under it, a thin line under that, the search button level with the line, and the tasks starting where the title starts. A tag with no tasks says "No tasks yet" in the middle of the screen, without an emoji.

## Design

All in `docs/rebuild/designs/25-tag-header/`.

| Picture | What it shows |
|---|---|
| `tag-light.png` and `tag-dark.png` | A tag |
| `tag-empty-light.png` and `tag-empty-dark.png` | A tag with no tasks |

Match the **title**, the **thin line**, where the **tasks start**, and the **empty screen**.

Where the app must differ from the pictures:

- The pictures have an "Open / Completed" switch under the title. **Do not add it.** It is new behaviour. Show the number of tasks there ("4 tasks").
- The pictures list the tasks in columns (Task, Area, List, Due date). **Keep our task rows.**
- The pictures have dots beside the search button and a "New task" bar. **Add neither.**
- Because there is no switch, the thin line is a little higher than in the pictures. It is level with the one on My Day.

Not part of this plan: the task rows, the "Completed" section, the empty search result, and the other screens' headers.

## Files you may edit

1. `src/renderer/features/tags/TagView.tsx`
2. `src/renderer/features/tags/TagView.module.css`
3. `tests/unit/tag-header-look.test.ts` (new)

Nothing else. All the tokens used here are already in `tokens.css`.

## Steps

In steps 3 and 4:

- **Replace** and **With**: the first block is code that is in the file now. Put the second block in its place.
- Keep the spaces at the start of each line exactly as shown.
- Change nothing between or around the blocks. If a block is not in the file exactly as written, stop and tell the owner.

### Step 1: take the "before" pictures

```powershell
npm run build
```

```powershell
node scripts/rebuild/shot-screens.cjs p25-before tag
```

Expected: the lines `saved tag` and `saved sidebar-focus-tag`, then `4 pictures in docs\rebuild\shots\screens\p25-before`.

A see-through copy of the app runs for a few minutes and closes by itself. Only its tray icon shows. Do not click it. If a line starts `FAILED`, run the command once more and report both results. If it is still running after eight minutes, stop and tell the owner.

### Step 2: create the test

Create `tests/unit/tag-header-look.test.ts` with exactly this content. It describes what the screen must draw. Do not change it later.

```ts
import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import path from 'node:path';

const read = (file: string): string =>
  readFileSync(path.resolve(process.cwd(), 'src/renderer/features/tags', file), 'utf8');

const css = read('TagView.module.css');
const tsx = read('TagView.tsx');

const rule = (selector: string): string => {
  const start = css.indexOf(`${selector} {`);
  return start === -1 ? '' : css.slice(start, css.indexOf('}', start));
};

describe('The top of a tag', () => {
  it('draws the tag\'s "#" in its colour, not a shape', () => {
    expect(tsx).toContain('className={styles.hash}');
    expect(tsx).not.toContain('getTagShapeClass');
  });

  it('shows the number of tasks under the title', () => {
    expect(tsx).toContain('className={styles.subtitle}');
    expect(tsx).toContain("{`${activeTasks.length} ${activeTasks.length === 1 ? 'task' : 'tasks'}`}");
  });

  it('has the list header\'s title size and the line under it', () => {
    expect(rule('.title')).toContain('var(--view-title-size)');
    expect(rule('.header')).toContain('border-bottom: 1px solid var(--border-subtle)');
    expect(rule('.header')).toContain('flex-wrap: wrap');
    expect(rule('.scrollArea')).toContain('var(--view-padding-x)');
  });

  it('says "No tasks yet" without an emoji', () => {
    expect(tsx).toContain('title="No tasks yet"');
    expect(tsx).not.toContain('🏷');
  });
});
```

### Step 3: what the screen shows

All of this step is in `src/renderer/features/tags/TagView.tsx`.

#### 3a: the imports

Replace:

```tsx
import { getTagShapeClass } from '@shared/utils/tag-shape.js';
```

With:

```tsx
import { EmptyState } from '../../components/EmptyState/EmptyState.js';
```

#### 3b: the header

Replace:

```tsx
        <header className={styles.header}>
          <div className={styles.tagBadgeRow}>
            <div className={styles.tagTitleGroup}>
              <span
                className={`${styles.colorDot} ${getTagShapeClass(currentTag?.id || currentTag?.name || '')}`}
                style={{ background: currentTag?.color ?? 'var(--tag-gray)' }}
                aria-hidden="true"
              />
              <h1 className={styles.tagName}>
                #{currentTag?.name ?? 'Tag'}
              </h1>
              <span className={styles.taskCount}>
                {activeTasks.length} {activeTasks.length === 1 ? 'task' : 'tasks'}
              </span>
            </div>

            <ViewSearch searchState={search} onOpenDetail={handleOpenTaskDetail} />
          </div>
        </header>
```

With:

```tsx
        <header className={styles.header}>
          <div className={styles.titleArea}>
            <h1 className={styles.title}>
              {/* The colour is the tag's own, saved with it */}
              <span className={styles.hash} style={{ color: currentTag?.color ?? 'var(--tag-gray)' }}>
                #
              </span>
              {currentTag?.name ?? 'Tag'}
            </h1>
            <span className={styles.subtitle}>
              {`${activeTasks.length} ${activeTasks.length === 1 ? 'task' : 'tasks'}`}
            </span>
          </div>
          <div className={styles.headerControls}>
            <ViewSearch searchState={search} onOpenDetail={handleOpenTaskDetail} />
          </div>
        </header>
```

#### 3c: the empty screen

Replace:

```tsx
            <div className={styles.emptyState}>
              <span className={styles.emptyIcon}>🏷️</span>
              <span className={styles.emptyText}>
                No tasks tagged with #{currentTag?.name ?? 'this tag'}
              </span>
            </div>
```

With:

```tsx
            <div className={styles.emptyState}>
              <EmptyState
                icon="#"
                title="No tasks yet"
                description={`No tasks tagged with #${currentTag?.name ?? 'this tag'}`}
              />
            </div>
```

### Step 4: the styles

All of this step is in `src/renderer/features/tags/TagView.module.css`.

#### 4a: the header

Replace:

```css
.header {
  padding: var(--space-8) var(--space-8) var(--space-4);
  display: flex;
  flex-direction: column;
  gap: var(--space-2);
}

.tagBadgeRow {
  display: flex;
  align-items: center;
  justify-content: space-between;
}

.tagTitleGroup {
  display: flex;
  align-items: center;
  gap: var(--space-3);
  min-width: 0;
}

.colorDot {
  width: 14px;
  height: 14px;
  border-radius: 50%;
  flex-shrink: 0;
  box-shadow: 0 0 8px rgba(0, 0, 0, 0.2);
}

.tagName {
  font-size: var(--text-2xl, 24px);
  font-weight: var(--weight-bold, 700);
  letter-spacing: var(--tracking-tight, -0.02em);
  color: var(--text-primary, #f8fafc);
  margin: 0;
}

.taskCount {
  font-size: var(--text-sm, 14px);
  color: var(--text-secondary, #94a3b8);
  font-weight: var(--weight-normal, 400);
}
```

With:

```css
.header {
  display: flex;
  flex-wrap: wrap;
  align-items: flex-end;
  justify-content: space-between;
  gap: var(--space-2) var(--space-4);
  margin: var(--view-header-padding-top) var(--view-padding-x) var(--view-header-padding-bottom);
  padding-bottom: var(--view-rule-space);
  border-bottom: 1px solid var(--border-subtle);
  flex-shrink: 0;
}

.headerControls {
  display: flex;
  align-items: center;
  min-width: 0;
  max-width: 100%;
  margin: 0 calc(-1 * var(--space-2)) calc(-1 * var(--view-tools-drop)) auto;
}

.titleArea {
  display: flex;
  flex-direction: column;
  gap: var(--view-title-gap);
  min-width: 0;
}

.title {
  margin: 0;
  font-size: var(--view-title-size);
  line-height: var(--view-title-leading);
  font-weight: var(--weight-bold);
  letter-spacing: var(--tracking-tight);
  color: var(--text-primary);
  overflow-wrap: anywhere;
}

.hash {
  margin-right: var(--space-px);
}

.subtitle {
  font-size: var(--view-sub-size);
  line-height: var(--view-sub-leading);
  color: var(--text-tertiary);
}
```

#### 4b: where the tasks start

Replace:

```css
  padding: 0 var(--space-8) var(--space-8);
```

With:

```css
  padding: 0 var(--view-padding-x) var(--space-8);
```

#### 4c: the empty screen

Replace:

```css
.emptyState {
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  padding: var(--space-12) 0;
  color: var(--text-tertiary, #64748b);
  gap: var(--space-2);
}

.emptyIcon {
  font-size: 32px;
  opacity: 0.6;
}

.emptyText {
  font-size: var(--text-sm, 14px);
}
```

With:

```css
.emptyState {
  flex: 1;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  color: var(--text-tertiary);
}

.emptyText {
  font-size: var(--text-sm);
}
```

### Step 5: take the "after" pictures

```powershell
npm run build
```

```powershell
node scripts/rebuild/shot-screens.cjs p25-after tag
```

Expected: the same lines as step 1, ending `4 pictures in docs\rebuild\shots\screens\p25-after`.

## Common mistakes to avoid

- Adding the "Open / Completed" switch, the columns or the dots from the pictures.
- Changing the shapes helper in `src/shared/`. This screen only stops using it.
- Changing the empty search result or the "Completed" section.
- Editing an existing test, or changing the new one to fit the code.
- Running `npm run dev` to look at the result. It opens the owner's real tasks. Use only the screenshot script.

## Done when

| Check | Expected |
|---|---|
| `git status --short -uall -- src tests` | Exactly three lines: two files marked `M` and the new test marked `??` |
| `git diff --numstat -- src` | `33  34` TagView.module.css, `18  19` TagView.tsx. Other numbers mean a step was not copied exactly |
| `npm run build` | Finishes without errors |
| `npm test -- --exclude ".claude/**" --exclude "**/node_modules/**"` | All pass: 219 files and 1827 tests. If any test fails, run the command a second time and report the failing test's name and both results. Do not change a test |
| `npm run lint` | The command **ends with an error, and that is expected**: 9 errors and 59 warnings existed before this plan. The numbers must not be higher. Fix none of them |
| The line of that test run that starts `[Bundle Size Test] Initial CSS bundle size` | Copy it into the report |
| Compare `tag-light.png` in `p25-after` with `p25-before` and the design picture | A larger title with a coloured "#" and no shape before it, "tasks" counted under it, a thin line under that, the search button level with the line, and the tasks starting where the title starts |
| Open `tag-dark.png` in `p25-after` | The same on dark grey; the title, count, thin line and button can be seen |
