# Plan 12: the top of Anytime, Someday and Waiting For

Follow `AGENTS.md` at the project root.

## Goal

Make the top of Anytime, Someday / Maybe and Waiting For match the other lists: the large title with the number in brackets beside it, a thin line under it, the buttons level with the line, and the list starting where the title starts. In a narrow window the buttons drop under the title instead of leaving the screen.

This changes how the top of these screens looks only. It adds nothing new.

## Design

All in `docs/rebuild/designs/12-gtd-headers/`.

| Picture | What it shows |
|---|---|
| `anytime-light.png` and `anytime-dark.png` | The top of Anytime |
| `someday-light.png` and `someday-dark.png` | The top of Someday |
| `waiting-light.png` and `waiting-dark.png` | The top of Waiting For |

Match the **title** (size and place), the **line under it**, and where the **list starts**.

Where the app must differ from the pictures:

- The pictures have a second line under each title ("No date, ready whenever you are"). **Do not add it.** It is new behaviour. The app keeps the number in brackets, as on Inbox.
- Because there is no second line, the line under the title is higher than in the pictures. It is level with the one on Inbox.
- The pictures have no "Group by" on Anytime, and dots beside the search button. **Keep "Group by" and add no dots.**
- The Someday picture puts the "Tasks / Projects" switch under the title, with a plainer look. **Keep ours beside the search button, looking as it does now.** Moving it is a later plan.
- On Waiting For, an overdue count reads `1 overdue` in red beside the number, without a pill.
- Waiting For keeps its cards, chips and "Followed Up" buttons. Their new look is a later plan.

Not part of this plan: the group headings on Anytime, the cards on Waiting For, the "New task" bar, and the other screens' headers.

## Files you may edit

1. `src/renderer/features/gtd/AnytimeView.tsx`
2. `src/renderer/features/gtd/AnytimeView.module.css`
3. `src/renderer/features/gtd/SomedayView.tsx`
4. `src/renderer/features/gtd/SomedayView.module.css`
5. `src/renderer/features/gtd/WaitingForView.tsx`
6. `src/renderer/features/gtd/WaitingForView.module.css`
7. `tests/unit/gtd-view-headers.test.ts` (new)

Nothing else. All the tokens used here are already in `tokens.css`.

## Steps

In steps 3 to 8:

- **Replace** and **With**: the first block is code that is in the file now. Put the second block in its place.
- Keep the spaces at the start of each line exactly as shown.
- Change nothing between or around the blocks. If a block is not in the file exactly as written, stop and tell the owner.

### Step 1: take the "before" pictures

```powershell
npm run build
```

```powershell
node scripts/rebuild/shot-screens.cjs p12-before anytime someday waiting
```

Expected: three lines starting `saved `, then `6 pictures in docs\rebuild\shots\screens\p12-before`.

A see-through copy of the app runs for a few minutes and closes by itself. Only its tray icon shows. Do not click it. If a line starts `FAILED`, run the command once more and report both results. If it is still running after eight minutes, stop and tell the owner.

### Step 2: create the test

Create `tests/unit/gtd-view-headers.test.ts` with exactly this content. It describes what the three headers must draw. Do not change it later.

```tsx
import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import path from 'node:path';

const read = (file: string): string =>
  readFileSync(path.resolve(process.cwd(), 'src/renderer/features/gtd', file), 'utf8');

const rule = (css: string, selector: string): string => {
  const start = css.indexOf(`${selector} {`);
  return start === -1 ? '' : css.slice(start, css.indexOf('}', start));
};

describe.each(['AnytimeView', 'SomedayView', 'WaitingForView'])('The top of %s', (name) => {
  const css = read(`${name}.module.css`);
  const tsx = read(`${name}.tsx`);

  it('has the list header\'s title size and the line under it', () => {
    expect(rule(css, '.title')).toContain('var(--view-title-size)');
    expect(rule(css, '.header')).toContain('border-bottom: 1px solid var(--border-subtle)');
    expect(rule(css, '.header')).toContain('var(--view-padding-x)');
  });

  it('shows the count in brackets, not in a pill', () => {
    expect(tsx).toMatch(/className=\{styles\.badge\}>\{`\(\$\{[^}]+\}\)`\}</);
    expect(rule(css, '.badge')).not.toContain('border-radius');
  });

  it('starts the list where the title starts', () => {
    expect(rule(css, '.scrollArea')).toContain('var(--view-padding-x)');
  });
});
```

### Step 3: the count on Anytime

All of this step is in `src/renderer/features/gtd/AnytimeView.tsx`.

#### 3a: the count

Replace:

```tsx
            <span className={styles.badge}>{tasks.length}</span>
```

With:

```tsx
            <span className={styles.badge}>{`(${tasks.length})`}</span>
```

### Step 4: the top of Anytime

All of this step is in `src/renderer/features/gtd/AnytimeView.module.css`.

#### 4a: the title and count

Replace:

```css
.header {
  padding: var(--space-6) var(--space-6) var(--space-3) var(--space-6);
  display: flex;
  align-items: center;
  justify-content: space-between;
  flex-shrink: 0;
}

.titleArea {
  display: flex;
  align-items: baseline;
  gap: var(--space-3);
}

.title {
  margin: 0;
  font-family: var(--font-heading, var(--font-body));
  font-size: var(--text-2xl);
  font-weight: var(--weight-bold);
  color: var(--text-primary);
  display: flex;
  align-items: center;
  gap: var(--space-2);
}

.badge {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  padding: 2px var(--space-2);
  border-radius: var(--radius-full);
  background-color: var(--surface-raised);
  color: var(--text-secondary);
  font-size: var(--text-xs);
  font-weight: var(--weight-medium);
}
```

With:

```css
.header {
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

.badge {
  line-height: var(--view-title-leading); /* As on a task list, so the lines under the titles are level */
  font-size: var(--text-sm);
  font-weight: var(--weight-regular);
  color: var(--text-tertiary);
}
```

#### 4b: the buttons

Replace:

```css
.controls {
  display: flex;
  align-items: center;
  gap: var(--space-2);
}
```

With:

```css
.controls {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: flex-end;
  gap: var(--space-2);
  max-width: 100%;
  margin: 0 calc(-1 * var(--space-2)) calc(-1 * var(--view-tools-drop)) auto;
}

.controls label {
  white-space: nowrap;
}
```

#### 4c: the list's edges

Replace:

```css
  padding: var(--space-4) var(--space-6) var(--space-6) var(--space-6);
```

With:

```css
  padding: var(--space-4) var(--view-padding-x) var(--space-6);
```

### Step 5: the count on Someday

All of this step is in `src/renderer/features/gtd/SomedayView.tsx`.

#### 5a: the count

Replace:

```tsx
            <span className={styles.badge}>{totalCount}</span>
```

With:

```tsx
            <span className={styles.badge}>{`(${totalCount})`}</span>
```

### Step 6: the top of Someday

All of this step is in `src/renderer/features/gtd/SomedayView.module.css`.

#### 6a: the title and count

Replace:

```css
.header {
  padding: var(--space-6) var(--space-6) var(--space-3) var(--space-6);
  display: flex;
  align-items: center;
  justify-content: space-between;
  flex-shrink: 0;
}

.titleArea {
  display: flex;
  align-items: baseline;
  gap: var(--space-3);
}

.title {
  margin: 0;
  font-family: var(--font-heading, var(--font-body));
  font-size: var(--text-2xl);
  font-weight: var(--weight-bold);
  color: var(--text-primary);
  display: flex;
  align-items: center;
  gap: var(--space-2);
}

.badge {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  padding: 2px var(--space-2);
  border-radius: var(--radius-full);
  background-color: var(--surface-raised);
  color: var(--text-secondary);
  font-size: var(--text-xs);
  font-weight: var(--weight-medium);
}
```

With:

```css
.header {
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

.badge {
  line-height: var(--view-title-leading); /* As on a task list, so the lines under the titles are level */
  font-size: var(--text-sm);
  font-weight: var(--weight-regular);
  color: var(--text-tertiary);
}
```

#### 6b: the buttons

Replace:

```css
.headerControls {
  display: flex;
  align-items: center;
  gap: var(--space-2);
}
```

With:

```css
.headerControls {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: flex-end;
  gap: var(--space-2);
  max-width: 100%;
  margin: 0 calc(-1 * var(--space-2)) calc(-1 * var(--view-tools-drop)) auto;
}
```

#### 6c: the list's edges

Replace:

```css
  padding: 0 var(--space-6) var(--space-6) var(--space-6);
```

With:

```css
  padding: 0 var(--view-padding-x) var(--space-6);
```

### Step 7: the top of Waiting For

All of this step is in `src/renderer/features/gtd/WaitingForView.tsx`.

#### 7a: the count

Replace:

```tsx
            <span className={styles.badge}>{tasks.length}</span>
```

With:

```tsx
            <span className={styles.badge}>{`(${tasks.length})`}</span>
```

#### 7b: the overdue count

Replace:

```tsx
                {overdueTasks.length} Overdue
```

With:

```tsx
                {`${overdueTasks.length} overdue`}
```

#### 7c: the search button

Replace:

```tsx
          <ViewSearch searchState={search} onOpenDetail={handleOpenTaskDetail} />
        </header>
```

With:

```tsx
          <div className={styles.headerControls}>
            <ViewSearch searchState={search} onOpenDetail={handleOpenTaskDetail} />
          </div>
        </header>
```

### Step 8: the styles of Waiting For

All of this step is in `src/renderer/features/gtd/WaitingForView.module.css`.

#### 8a: the title, counts and buttons

Replace:

```css
.header {
  padding: var(--space-6) var(--space-6) var(--space-3) var(--space-6);
  display: flex;
  align-items: center;
  justify-content: space-between;
  flex-shrink: 0;
}

.titleArea {
  display: flex;
  align-items: baseline;
  gap: var(--space-3);
}

.title {
  margin: 0;
  font-family: var(--font-heading, var(--font-body));
  font-size: var(--text-2xl);
  font-weight: var(--weight-bold);
  color: var(--text-primary);
  display: flex;
  align-items: center;
  gap: var(--space-2);
}

.badge {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  padding: 2px var(--space-2);
  border-radius: var(--radius-full);
  background-color: var(--surface-raised);
  color: var(--text-secondary);
  font-size: var(--text-xs);
  font-weight: var(--weight-medium);
}

.badgeOverdue {
  background-color: var(--color-danger-muted, rgba(239, 68, 68, 0.15));
  color: var(--color-danger, #ef4444);
}
```

With:

```css
.header {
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

.badge {
  line-height: var(--view-title-leading); /* As on a task list, so the lines under the titles are level */
  font-size: var(--text-sm);
  font-weight: var(--weight-regular);
  color: var(--text-tertiary);
}

.badgeOverdue {
  color: var(--color-danger);
}

.headerControls {
  display: flex;
  align-items: center;
  margin: 0 calc(-1 * var(--space-2)) calc(-1 * var(--view-tools-drop)) auto;
}
```

#### 8b: the list's edges

Replace:

```css
  padding: 0 var(--space-6) var(--space-6) var(--space-6);
```

With:

```css
  padding: 0 var(--view-padding-x) var(--space-6);
```

### Step 9: take the "after" pictures

```powershell
npm run build
```

```powershell
node scripts/rebuild/shot-screens.cjs p12-after anytime someday waiting
```

Expected: the same lines as step 1, ending `6 pictures in docs\rebuild\shots\screens\p12-after`.

## Common mistakes to avoid

- Adding the second line under a title from the pictures. It is new behaviour.
- Removing "Group by" or the "Tasks / Projects" switch.
- Leaving out `line-height` in `.badge`. Without it the line under the title sits 5px higher than on Inbox.
- Writing the count as `({tasks.length})`. It must be one text, as in the plan.
- Restyling the headers of Planned, areas, tags, projects or Goals, or the cards on Waiting For.
- Editing an existing test, or changing the new one to fit the code.
- Running `npm run dev` to look at the result. It opens the owner's real tasks. Use only the screenshot script.

## Done when

| Check | Expected |
|---|---|
| `git status --short -uall -- src tests` | Exactly seven lines: six files marked `M` and the new test marked `??` |
| `git diff --numstat -- src` | `23  17` AnytimeView.module.css, `1  1` AnytimeView.tsx, `19  17` SomedayView.module.css, `1  1` SomedayView.tsx, `22  19` WaitingForView.module.css, `5  3` WaitingForView.tsx. Other numbers mean a step was not copied exactly |
| `git grep -n -e "text-2xl" -- src/renderer/features/gtd` | Prints nothing |
| `npm run build` | Finishes without errors |
| `npm test -- --exclude ".claude/**" --exclude "**/node_modules/**"` | All pass: 204 files and 1769 tests. If any test fails, run the command a second time and report the failing test's name and both results. Do not change a test |
| `npm run lint` | The command **ends with an error, and that is expected**: 9 errors and 59 warnings existed before this plan. The numbers must not be higher. Fix none of them |
| Compare `anytime-light.png`, `someday-light.png` and `waiting-for-light.png` in `p12-after` with `p12-before` and the design pictures | A larger title that starts a little further right and lower, a plain number in brackets instead of a grey pill, a thin line under the title, the buttons level with the line, and the list starting where the title starts |
| Open `anytime-dark.png`, `someday-dark.png` and `waiting-for-dark.png` in `p12-after` | The same on dark grey; the title, number, line and buttons can be seen |
