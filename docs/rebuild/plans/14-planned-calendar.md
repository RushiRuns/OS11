# Plan 14: Planned's calendar

Follow `AGENTS.md` at the project root.

## Goal

Give the calendar on Planned the design's look, and let it step aside in a narrow window so that the task list stays readable.

## Design

Both in `docs/rebuild/designs/14-planned-calendar/`.

| Picture | What it shows |
|---|---|
| `calendar-light.png` and `calendar-dark.png` | The top of Planned with the calendar showing |

Match the **calendar** on the right only: no grey panel, a thin line on its left that does not reach the bottom of the window, the month name and arrows, the small weekday names, the round-cornered days, **today filled with blue**, and grey dots under the days that have tasks.

Where the app must differ from the pictures:

- The pictures have a calendar button, dots and a second line at the top. **Add none of them.** The calendar stays showing without a button.
- A day you have clicked (other than today) keeps a light blue fill with a blue edge. The pictures do not show one.
- In a narrow window the calendar is not shown at all. The pictures show only the wide window.
- The calendar's numbers, month and dots are those of today, not the ones in the pictures.

Not part of this plan: the day headings, the task rows, the top of the screen, and the calendars on other screens.

## Files you may edit

1. `src/renderer/styles/tokens.css`
2. `src/renderer/features/lists/PlannedMiniCalendar.module.css`
3. `src/renderer/features/lists/PlannedView.module.css`
4. `tests/unit/planned-calendar-look.test.ts` (new)

Nothing else. Do not edit `PlannedMiniCalendar.tsx`.

## Steps

In steps 3 and 5:

- **Replace** and **With**: the first block is code that is in the file now. Put the second block in its place.
- Keep the spaces at the start of each line exactly as shown.
- Change nothing between or around the blocks. If a block is not in the file exactly as written, stop and tell the owner.

### Step 1: take the "before" pictures

```powershell
npm run build
```

```powershell
node scripts/rebuild/shot-screens.cjs p14-before planned
```

Expected: three lines starting `saved `, then `6 pictures in docs\rebuild\shots\screens\p14-before`.

A see-through copy of the app runs for a few minutes and closes by itself. Only its tray icon shows. Do not click it. If a line starts `FAILED`, run the command once more and report both results. If it is still running after eight minutes, stop and tell the owner.

### Step 2: create the test

Create `tests/unit/planned-calendar-look.test.ts` with exactly this content. It describes what the calendar must draw. Do not change it later.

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

describe('The calendar on Planned', () => {
  const css = read('features/lists/PlannedMiniCalendar.module.css');
  const view = read('features/lists/PlannedView.module.css');
  const tokens = read('styles/tokens.css');

  it('has the design\'s width and sits on the screen\'s own background', () => {
    expect(rule(css, '.calendarPanel')).toContain('width: var(--calendar-width)');
    expect(rule(css, '.calendarPanel')).toContain('var(--view-padding-x)');
    expect(rule(css, '.calendarPanel')).not.toContain('background');
  });

  it('fills today with the accent, also under the pointer', () => {
    expect(rule(css, '.todayCell:hover')).toContain('background-color: var(--accent)');
    expect(rule(css, '.todayCell:hover')).toContain('color: var(--text-on-accent)');
    expect(rule(css, '.todayCell .dot')).toContain('var(--text-on-accent)');
  });

  it('draws the ring on a day only while the keyboard is in the grid', () => {
    expect(css).toContain('.grid:focus-visible .focusedCell');
    expect(css).not.toMatch(/^\.focusedCell\b/m);
  });

  it('steps aside when the list gets narrow', () => {
    expect(rule(view, '.contentSplit')).toContain('container: planned / inline-size');
    expect(css).toMatch(/@container planned \(max-width: 720px\) \{\s*\.calendarPanel \{\s*display: none;/);
  });

  it('takes its sizes from tokens that exist', () => {
    const used = css.match(/var\(--calendar-[a-z-]+\)/g) ?? [];
    expect(used.length).toBeGreaterThan(0);
    for (const name of used) {
      expect(tokens).toContain(`${name.slice(4, -1)}:`);
    }
  });
});
```

### Step 3: the calendar's sizes

All of this step is in `src/renderer/styles/tokens.css`.

Replace:

```css
  --planned-header-height: 32px;
  --planned-cell-size: 28px;
```

With:

```css
  --planned-header-height: 32px;
  --calendar-width: 292px; /* Planned's calendar, with its line and the space beside it */
  --calendar-head-height: 30px;
  --calendar-title-size: calc(var(--text-base) - 1px);
  --calendar-button-size: 28px;
  --calendar-button-radius: 6px;
  --calendar-week-height: 26px;
  --calendar-row-gap: 3px;
  --calendar-day-width: 34px;
  --calendar-day-height: 36px;
  --calendar-day-padding-bottom: 6px; /* Leaves the dots their place under the number */
  --calendar-number-leading: 15px;
  --calendar-dot-size: 4px;
  --calendar-dot-bottom: 6px;
```

### Step 4: the calendar's styles

Overwrite `src/renderer/features/lists/PlannedMiniCalendar.module.css` with exactly this content. Remove everything that was in the file before.

```css
/* Planned's calendar, beside the list */
.calendarPanel {
  flex: none;
  align-self: flex-start;
  box-sizing: border-box;
  width: var(--calendar-width);
  margin: var(--space-3) var(--view-padding-x) 0 0;
  padding-left: var(--space-5);
  border-left: 1px solid var(--border-subtle);
  user-select: none;
  opacity: 1;
  transition: opacity var(--transition-fast);
}

.calendarFadeOut {
  opacity: 0;
  pointer-events: none;
}

.header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  height: var(--calendar-head-height);
}

.monthTitle {
  margin: 0;
  font-size: var(--calendar-title-size);
  font-weight: var(--weight-semibold);
  color: var(--text-primary);
}

.navControls {
  display: flex;
  align-items: center;
  gap: 2px;
}

/* Named with the header, to win over the shared button's own sizes and edge. */
.header .iconBtn,
.header .todayBtn {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  height: var(--calendar-button-size);
  border-radius: var(--calendar-button-radius);
  color: var(--text-secondary);
}

.header .iconBtn {
  width: var(--calendar-button-size);
  padding: 0;
}

.header .todayBtn {
  padding: 0 var(--space-2);
  font-size: var(--text-sm);
  font-weight: var(--weight-regular);
}

.header .iconBtn:hover:not(:disabled),
.header .todayBtn:hover:not(:disabled) {
  border-color: transparent;
  color: var(--text-primary);
}

.weekdaysRow,
.grid {
  display: grid;
  grid-template-columns: repeat(7, 1fr);
  justify-items: center;
}

.weekdaysRow {
  align-items: center;
  height: var(--calendar-week-height);
}

.weekdayLabel {
  font-size: var(--text-xs);
  color: var(--text-tertiary);
}

.grid {
  grid-auto-rows: var(--calendar-day-height);
  row-gap: var(--calendar-row-gap);
  outline: none;
}

.dayCell {
  position: relative;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  box-sizing: border-box;
  width: var(--calendar-day-width);
  height: var(--calendar-day-height);
  padding-bottom: var(--calendar-day-padding-bottom);
  border: 1px solid transparent;
  border-radius: var(--radius-md);
  background-color: transparent;
  color: var(--text-primary);
  cursor: pointer;
  outline: none;
  transition:
    background-color var(--transition-fast),
    border-color var(--transition-fast);
}

.dayCell:hover {
  background-color: var(--surface-hover);
}

.dayNumber {
  font-size: var(--text-sm);
  font-variant-numeric: tabular-nums;
  line-height: var(--calendar-number-leading);
}

.otherMonth {
  color: var(--text-tertiary);
}

.selectedCell {
  border-color: var(--accent);
  background-color: var(--surface-selected);
}

/* Today is filled with the accent, also under the pointer or when picked */
.todayCell,
.todayCell:hover {
  background-color: var(--accent);
  color: var(--text-on-accent);
}

.todayCell .dayNumber {
  font-weight: var(--weight-semibold);
}

/* The ring follows the arrow keys, so it shows only while the keyboard is in the grid */
.grid:focus-visible .focusedCell,
.grid:has(.dayCell:focus-visible) .focusedCell {
  outline: 2px solid var(--accent);
  outline-offset: 1px;
}

.dotsRow {
  position: absolute;
  bottom: var(--calendar-dot-bottom);
  left: 0;
  right: 0;
  display: flex;
  justify-content: center;
  gap: 2px;
  height: var(--calendar-dot-size);
  pointer-events: none;
}

.dot {
  width: var(--calendar-dot-size);
  height: var(--calendar-dot-size);
  border-radius: 50%;
  background-color: var(--text-tertiary);
}

.todayCell .dot {
  background-color: var(--text-on-accent);
}

/* In a narrow window the list needs the room, so the calendar steps aside */
@container planned (max-width: 720px) {
  .calendarPanel {
    display: none;
  }
}
```

### Step 5: let the calendar know the room it has

All of this step is in `src/renderer/features/lists/PlannedView.module.css`.

Replace:

```css
  padding-bottom: var(--new-task-bar-height);
```

With:

```css
  padding-bottom: var(--new-task-bar-height);
  container: planned / inline-size; /* The calendar steps aside when this gets narrow */
```

### Step 6: take the "after" pictures

```powershell
npm run build
```

```powershell
node scripts/rebuild/shot-screens.cjs p14-after planned
```

Expected: the same lines as step 1, ending `6 pictures in docs\rebuild\shots\screens\p14-after`.

## Common mistakes to avoid

- Adding the calendar button, the dots menu or the second line from the pictures. They are new behaviour.
- Changing the day headings. They are a later plan.
- Keeping parts of the old calendar file. Step 4 replaces all of it.
- Removing `--planned-calendar-width` from `tokens.css`. The scheduler still uses it.
- Writing `@container (max-width: 720px)` without the word `planned`.
- Editing an existing test, or changing the new one to fit the code.
- Running `npm run dev` to look at the result. It opens the owner's real tasks. Use only the screenshot script.

## Done when

| Check | Expected |
|---|---|
| `git status --short -uall -- src tests` | Exactly four lines: three files marked `M` and the new test marked `??` |
| `git diff --numstat -- src` | `84  55` PlannedMiniCalendar.module.css, `1  0` PlannedView.module.css, `13  1` tokens.css. Other numbers mean a step was not copied exactly |
| `git grep -n -e "planned-cell-size" -- src` | Prints nothing |
| `npm run build` | Finishes without errors |
| `npm test -- --exclude ".claude/**" --exclude "**/node_modules/**"` | All pass: 206 files and 1777 tests. If any test fails, run the command a second time and report the failing test's name and both results. Do not change a test |
| `npm run lint` | The command **ends with an error, and that is expected**: 9 errors and 59 warnings existed before this plan. The numbers must not be higher. Fix none of them |
| Compare `planned-light.png` in `p14-after` with `p14-before` and `calendar-light.png` | The calendar is wider, with its right edge level with the end of the line under the title. Its left line stops under the last week. Weekday names are small. Today is filled with blue, with a white number, and has no separate ring. Dots under days with tasks are grey. The list beside it is narrower; the title and line are unchanged |
| Open `planned-dark.png` in `p14-after` | The same on dark grey; today's number can be read on the blue, and the dots can be seen |
| Open `empty-planned-light.png` in `p14-after` | The new calendar, with no dots, beside the "No planned tasks" message |
| Open `sidebar-collapsed-planned-light.png` in `p14-after` | The new calendar beside a wider list |
