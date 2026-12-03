# Plan 13: the top of Planned

Follow `AGENTS.md` at the project root.

## Goal

Make the top of Planned match the other lists: the large title with the number in brackets beside it, a thin line under it, the search button level with the line, and the list starting where the title starts.

This changes how the top of this screen looks only. It adds nothing new.

## Design

Both in `docs/rebuild/designs/13-planned-header/`.

| Picture | What it shows |
|---|---|
| `planned-light.png` and `planned-dark.png` | The top of Planned with the calendar showing |

Match the **title** (size and place), the **line under it**, and the **left edge** where the list starts.

Where the app must differ from the pictures:

- The pictures have a second line under the title ("Everything with a date"). **Do not add it.** The app keeps the number in brackets, as on Inbox.
- Because there is no second line, the line under the title is higher than in the pictures. It is level with the one on Inbox.
- The pictures have a calendar button and dots beside the search button. **Add neither.** The calendar stays always showing.
- The pictures put large day numbers down the left side of the list. **Keep our day headings** ("Today", "Tomorrow" and the rest). Their new look is a later plan.
- The calendar on the right stays exactly as it is. Its new look is a later plan.

Not part of this plan: the day headings, the calendar, the task rows, the "New task" bar, and the other screens' headers.

## Files you may edit

1. `src/renderer/features/lists/PlannedView.tsx`
2. `src/renderer/features/lists/PlannedView.module.css`
3. `src/renderer/features/lists/PlannedTimeline.module.css`
4. `tests/unit/planned-view-header.test.ts` (new)

Nothing else. All the tokens used here are already in `tokens.css`.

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
node scripts/rebuild/shot-screens.cjs p13-before planned
```

Expected: three lines starting `saved `, then `6 pictures in docs\rebuild\shots\screens\p13-before`.

A see-through copy of the app runs for a few minutes and closes by itself. Only its tray icon shows. Do not click it. If a line starts `FAILED`, run the command once more and report both results. If it is still running after eight minutes, stop and tell the owner.

### Step 2: create the test

Create `tests/unit/planned-view-header.test.ts` with exactly this content. It describes what the top of Planned must draw. Do not change it later.

```tsx
import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import path from 'node:path';

const read = (file: string): string =>
  readFileSync(path.resolve(process.cwd(), 'src/renderer/features/lists', file), 'utf8');

const rule = (css: string, selector: string): string => {
  const start = css.indexOf(`${selector} {`);
  return start === -1 ? '' : css.slice(start, css.indexOf('}', start));
};

describe('The top of Planned', () => {
  const view = read('PlannedView.module.css');
  const timeline = read('PlannedTimeline.module.css');
  const tsx = read('PlannedView.tsx');

  it('has the list header\'s title size and the line under it', () => {
    expect(rule(view, '.title')).toContain('var(--view-title-size)');
    expect(rule(view, '.headerRow')).toContain('border-bottom: 1px solid var(--border-subtle)');
    expect(rule(view, '.headerRow')).toContain('var(--view-padding-x)');
  });

  it('shows the count in brackets, not in a pill', () => {
    expect(tsx).toContain('{`(${totalPlannedCount})`}');
    expect(rule(view, '.countBadge')).not.toContain('border-radius');
  });

  it('starts the list and the new task field where the title starts', () => {
    expect(rule(timeline, '.timelinePanel')).toContain('padding: 0 var(--view-padding-x)');
    expect(rule(view, '.leftCol')).toContain('--task-creator-inset: var(--view-padding-x)');
  });
});
```

### Step 3: the count and the search button

All of this step is in `src/renderer/features/lists/PlannedView.tsx`.

Replace:

```tsx
              {totalPlannedCount}
            </span>
          </div>
          <ViewSearch searchState={search} onOpenDetail={handleOpenTaskDetail} />
        </header>
```

With:

```tsx
              {`(${totalPlannedCount})`}
            </span>
          </div>
          <div className={styles.headerControls}>
            <ViewSearch searchState={search} onOpenDetail={handleOpenTaskDetail} />
          </div>
        </header>
```

### Step 4: the styles of the top

All of this step is in `src/renderer/features/lists/PlannedView.module.css`.

#### 4a: the title, count and button

Replace:

```css
.headerRow {
  display: flex;
  align-items: center;
  justify-content: space-between;
  height: var(--toolbar-height);
  padding: 0 var(--space-4);
  border-bottom: 1px solid var(--border-subtle);
  flex-shrink: 0;
}

.titleArea {
  display: flex;
  align-items: center;
  gap: var(--space-2);
}

.title {
  font-size: var(--text-lg);
  font-weight: var(--weight-bold, 700);
  color: var(--text-primary);
  margin: 0;
  letter-spacing: -0.01em;
}

.countBadge {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  height: 20px;
  padding: 0 var(--space-2);
  border-radius: var(--radius-full);
  font-size: var(--text-xs);
  font-weight: var(--weight-semibold, 600);
  background-color: var(--surface-hover);
  color: var(--text-secondary);
}
```

With:

```css
.headerRow {
  margin: var(--view-header-padding-top) var(--view-padding-x) var(--view-header-padding-bottom);
  padding-bottom: var(--view-rule-space);
  border-bottom: 1px solid var(--border-subtle);
  display: flex;
  flex-wrap: wrap;
  align-items: flex-end;
  justify-content: space-between;
  gap: var(--space-2) var(--space-4);
  flex-shrink: 0;
}

.titleArea {
  display: flex;
  align-items: baseline;
  gap: var(--space-2);
}

.title {
  margin: 0;
  font-family: var(--font-heading, var(--font-body));
  font-size: var(--view-title-size);
  line-height: var(--view-title-leading);
  font-weight: var(--weight-bold);
  letter-spacing: var(--tracking-tight);
  color: var(--text-primary);
}

.countBadge {
  line-height: var(--view-title-leading); /* As on a task list, so the lines under the titles are level */
  font-size: var(--text-sm);
  font-weight: var(--weight-regular);
  color: var(--text-tertiary);
}

.headerControls {
  display: flex;
  align-items: center;
  margin: 0 calc(-1 * var(--space-2)) calc(-1 * var(--view-tools-drop)) auto;
}
```

#### 4b: where a new task is typed

Replace:

```css
  --task-creator-inset: var(--space-4);
```

With:

```css
  --task-creator-inset: var(--view-padding-x);
```

### Step 5: the list's edges

All of this step is in `src/renderer/features/lists/PlannedTimeline.module.css`.

Replace:

```css
  /* Checkboxes line up with the screen's title; the rows' own edges reach into this space */
  padding: 0 var(--space-4);
```

With:

```css
  /* Checkboxes line up with the screen's title; the rows' own edges reach into this space */
  padding: 0 var(--view-padding-x);
```

### Step 6: take the "after" pictures

```powershell
npm run build
```

```powershell
node scripts/rebuild/shot-screens.cjs p13-after planned
```

Expected: the same lines as step 1, ending `6 pictures in docs\rebuild\shots\screens\p13-after`.

## Common mistakes to avoid

- Adding the second line under the title, the calendar button or the dots from the pictures. They are new behaviour.
- Changing the calendar on the right or the day headings. They are later plans.
- Leaving out `line-height` in `.countBadge`. Without it the line under the title is not level with Inbox's.
- Writing the count as `({totalPlannedCount})`. It must be one text, as in the plan.
- Removing the `aria-label` on the count, or changing the `h2` to another tag.
- Editing an existing test, or changing the new one to fit the code.
- Running `npm run dev` to look at the result. It opens the owner's real tasks. Use only the screenshot script.

## Done when

| Check | Expected |
|---|---|
| `git status --short -uall -- src tests` | Exactly four lines: three files marked `M` and the new test marked `??` |
| `git diff --numstat -- src` | `1  1` PlannedTimeline.module.css, `23  19` PlannedView.module.css, `4  2` PlannedView.tsx. Other numbers mean a step was not copied exactly |
| `npm run build` | Finishes without errors |
| `npm test -- --exclude ".claude/**" --exclude "**/node_modules/**"` | All pass: 205 files and 1772 tests. If any test fails, run the command a second time and report the failing test's name and both results. Do not change a test |
| `npm run lint` | The command **ends with an error, and that is expected**: 9 errors and 59 warnings existed before this plan. The numbers must not be higher. Fix none of them |
| Compare `planned-light.png` in `p13-after` with `p13-before` and the design picture | A larger title that starts a little further right and lower, a plain number in brackets instead of a grey pill, a thin line under the title, the search button level with the line, and the day headings and checkboxes starting where the title starts. The calendar looks the same and begins lower |
| Open `planned-dark.png` in `p13-after` | The same on dark grey; the title, number, line and button can be seen |
| Open `empty-planned-light.png` in `p13-after` | The same top, with the "No planned tasks" message under it |
| Open `sidebar-collapsed-planned-light.png` in `p13-after` | The button that brings the sidebar back does not touch the title |
