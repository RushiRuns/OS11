# Plan 29: the project calendar

Follow `AGENTS.md` at the project root.

## Goal

Make a project's Calendar view match the design: no box around the month; the month's name with "previous", "Today" and "next" on one quiet line; today marked by a circle on its number; tasks as plain lines with a dot. What the calendar does stays the same: dragging a task to another day changes its due date, a click opens the task, and the arrows and "Today" change the month.

## Design

Both in `docs/rebuild/designs/29-calendar/`.

| Picture | What it shows |
|---|---|
| `project-calendar-light.png` and `project-calendar-dark.png` | A project's Calendar view |

Match the **line with the month's name**, the **weekday names**, the **days** and the **tasks in them**.

Where the app differs from the pictures, on purpose:

- A day with **more than two** tasks shows their number in its top right corner, so you know there is more to scroll to.
- The pictures have other tasks, another month and another day as today. Ignore that.

Not part of this plan: the other project views, the project header, and the search box.

## Files you may edit

1. `src/renderer/styles/tokens.css`
2. `src/renderer/features/projects/ProjectCalendarView.tsx`
3. `src/renderer/features/projects/ProjectCalendarView.module.css`
4. `tests/unit/calendar-look.test.ts` (new)

Nothing else.

## Steps

In steps 3 to 5, there are two kinds of change:

- **Replace** and **With**: the first block is code that is in the file now. Put the second block in its place. Keep the spaces at the start of each line exactly as shown, and change nothing between or around the blocks. If a block is not in the file exactly as written, stop and tell the owner.
- **Replace the whole file**: delete everything in the file and put in exactly the block shown. Add nothing and leave nothing out.

### Step 1: take the "before" pictures

```powershell
npm run build
```

```powershell
node scripts/rebuild/shot-screens.cjs p29-before project-calendar
```

Expected: the line `saved project-calendar`, then `2 pictures in docs\rebuild\shots\screens\p29-before`.

A see-through copy of the app runs for a few minutes and closes by itself. Only its tray icon shows. Do not click it. If a line starts `FAILED`, run the command once more and report both results. If it is still running after eight minutes, stop and tell the owner.

### Step 2: create the test

Create `tests/unit/calendar-look.test.ts` with exactly this content. It describes what the calendar must draw. Do not change it later.

```ts
import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import path from 'node:path';

const read = (file: string): string =>
  readFileSync(path.resolve(process.cwd(), 'src/renderer/features/projects', file), 'utf8');

const tsx = read('ProjectCalendarView.tsx');
const css = read('ProjectCalendarView.module.css');

const rule = (selector: string): string => {
  const start = css.indexOf(`${selector} {`);
  return start === -1 ? '' : css.slice(start, css.indexOf('}', start));
};

describe('The project calendar', () => {
  it('is not boxed in', () => {
    expect(rule('.calendarContainer')).not.toContain('border');
    expect(rule('.calendarContainer')).not.toContain('box-shadow');
  });

  it('draws its arrows, with names for them', () => {
    expect(tsx).not.toMatch(/◀|▶/);
    expect(tsx).toContain('aria-label="Previous month"');
    expect(tsx).toContain('aria-label="Next month"');
  });

  it('marks today with a circle on its number, not a tinted day', () => {
    expect(tsx).not.toContain('styles.dayCellToday');
    expect(rule('.dayNumber.dayNumberToday')).toContain('background-color: var(--accent)');
  });

  it('lists tasks as plain lines, up to two lines each', () => {
    expect(rule('.taskPill')).not.toContain('border:');
    expect(rule('.taskPillTitle')).toContain('-webkit-line-clamp: 2');
  });
});
```

### Step 3: what the calendar shows

All of this step is in `src/renderer/features/projects/ProjectCalendarView.tsx`. Do the parts in order.

#### 3a: a grey dot when there is no priority

Replace:

```tsx
  const priorityDots = [
    'transparent',
```

With:

```tsx
  const priorityDots = [
    'var(--text-tertiary)',
```

#### 3b: previous, "Today", next

Replace:

```tsx
          <button type="button" className={styles.navBtn} onClick={handleToday}>
            Today
          </button>
          <button type="button" className={styles.navBtn} onClick={handlePrevMonth} title="Previous month">
            ◀
          </button>
          <button type="button" className={styles.navBtn} onClick={handleNextMonth} title="Next month">
            ▶
          </button>
```

With:

```tsx
          <button
            type="button"
            className={styles.navBtn}
            onClick={handlePrevMonth}
            title="Previous month"
            aria-label="Previous month"
          >
            <svg
              width="15"
              height="15"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="1.7"
              strokeLinecap="round"
              strokeLinejoin="round"
              aria-hidden="true"
            >
              <polyline points="15 18 9 12 15 6" />
            </svg>
          </button>
          <button type="button" className={styles.navBtn} onClick={handleToday}>
            Today
          </button>
          <button
            type="button"
            className={styles.navBtn}
            onClick={handleNextMonth}
            title="Next month"
            aria-label="Next month"
          >
            <svg
              width="15"
              height="15"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="1.7"
              strokeLinecap="round"
              strokeLinejoin="round"
              aria-hidden="true"
            >
              <polyline points="9 18 15 12 9 6" />
            </svg>
          </button>
```

#### 3c: today is marked on its number, not the whole day

Replace:

```tsx
              className={`${styles.dayCell} ${!cell.isCurrentMonth ? styles.dayCellOtherMonth : ''} ${
                cell.isToday ? styles.dayCellToday : ''
              } ${isDragOver ? styles.dayCellDragOver : ''}`}
```

With:

```tsx
              className={`${styles.dayCell} ${!cell.isCurrentMonth ? styles.dayCellOtherMonth : ''} ${
                isDragOver ? styles.dayCellDragOver : ''
              }`}
```

#### 3d: count a day only when it is full

Replace:

```tsx
                {dayTasks.length > 0 && (
                  <span style={{ fontSize: '10px', color: 'var(--text-tertiary)' }}>
                    {dayTasks.length}
                  </span>
                )}
```

With:

```tsx
                {dayTasks.length > 2 && <span className={styles.dayCount}>{dayTasks.length}</span>}
```

#### 3e: a task as a plain line

Replace:

```tsx
                      className={`${styles.taskPill} ${isDone ? styles.taskPillCompleted : ''}`}
                      style={{
                        borderColor: isSelected ? 'var(--accent)' : undefined,
                        backgroundColor: isSelected ? 'var(--surface-selected)' : undefined,
                      }}
```

With:

```tsx
                      className={`${styles.taskPill} ${isDone ? styles.taskPillCompleted : ''} ${
                        isSelected ? styles.taskPillSelected : ''
                      }`}
```

#### 3f: the name can take two lines

Replace:

```tsx
                      <span>{capitalizeFirstLetter(task.title)}</span>
```

With:

```tsx
                      <span className={styles.taskPillTitle}>{capitalizeFirstLetter(task.title)}</span>
```

### Step 4: the styles

**Replace the whole file** `src/renderer/features/projects/ProjectCalendarView.module.css` with:

```css
.calendarContainer {
  display: flex;
  flex-direction: column;
  height: calc(100vh - var(--calendar-outside-height));
  min-height: 520px;
  margin-top: calc(-1 * var(--space-2));
}

/* The month's name, then previous, "Today" and next */
.calendarNav {
  flex-shrink: 0;
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: var(--space-3);
  height: var(--space-10);
}

.monthTitle {
  min-width: 0;
  margin: 0;
  font-size: var(--text-base);
  font-weight: var(--weight-semibold);
  color: var(--text-primary);
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}

.navControls {
  flex-shrink: 0;
  display: flex;
  align-items: center;
  gap: var(--space-0-5);
  margin-right: calc(-1 * var(--space-2));
}

.navBtn {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  min-width: var(--space-7);
  height: var(--space-7);
  padding: 0 var(--space-2);
  background: transparent;
  border: none;
  border-radius: var(--radius-sm);
  font-size: var(--text-sm);
  color: var(--text-secondary);
  cursor: pointer;
  transition: background-color var(--transition-fast), color var(--transition-fast);
}

.navBtn:hover {
  background-color: var(--surface-hover);
  color: var(--text-primary);
}

.weekdayHeader {
  flex-shrink: 0;
  display: grid;
  grid-template-columns: repeat(7, minmax(0, 1fr));
  align-items: center;
  height: var(--space-7);
  border-bottom: 1px solid var(--border-default);
  font-size: var(--text-sm);
  color: var(--text-tertiary);
  user-select: none;
}

.weekdayCell {
  padding-left: var(--space-2);
}

.calendarGrid {
  flex: 1;
  min-height: 0;
  display: grid;
  grid-template-columns: repeat(7, minmax(0, 1fr));
  grid-auto-rows: 1fr;
  overflow-y: auto;
}

.dayCell {
  box-sizing: border-box;
  min-width: 0;
  min-height: 90px;
  display: flex;
  flex-direction: column;
  gap: var(--space-0-5);
  padding: var(--space-1);
  border-right: 1px solid var(--border-subtle);
  border-bottom: 1px solid var(--border-subtle);
  transition: background-color var(--transition-fast);
}

.dayCell:nth-child(7n) {
  border-right: none;
}

.dayCellDragOver {
  background-color: var(--surface-selected);
  outline: 2px dashed var(--accent);
  outline-offset: -2px;
}

.dayHeader {
  display: flex;
  align-items: center;
  justify-content: space-between;
}

.dayNumber {
  box-sizing: border-box;
  display: grid;
  place-items: center;
  min-width: var(--space-6);
  height: var(--space-6);
  padding: 0 var(--space-1);
  border-radius: var(--radius-full);
  font-size: var(--text-sm);
  color: var(--text-primary);
  font-variant-numeric: tabular-nums;
}

.dayCellOtherMonth .dayNumber {
  color: var(--text-tertiary);
}

.dayNumber.dayNumberToday {
  background-color: var(--accent);
  color: var(--text-on-accent);
  font-weight: var(--weight-semibold);
}

.dayCount {
  padding-right: var(--space-1);
  font-size: var(--text-xs);
  color: var(--text-tertiary);
}

.tasksList {
  flex: 1 1 0;
  min-height: 0;
  display: flex;
  flex-direction: column;
  gap: var(--space-0-5);
  overflow-y: auto;
}

.taskPill {
  flex-shrink: 0;
  display: flex;
  align-items: flex-start;
  gap: var(--space-1);
  padding: var(--space-px) var(--space-1);
  border-radius: var(--radius-sm);
  font-size: var(--text-sm);
  line-height: var(--view-sub-leading);
  color: var(--text-primary);
  cursor: grab;
  user-select: none;
}

.taskPill:hover {
  background-color: var(--surface-hover);
}

.taskPill.taskPillSelected {
  background-color: var(--surface-selected);
}

.taskPillTitle {
  min-width: 0;
  display: -webkit-box;
  -webkit-line-clamp: 2;
  -webkit-box-orient: vertical;
  overflow: hidden;
  word-break: break-word;
}

.taskPillCompleted .taskPillTitle {
  color: var(--text-tertiary);
  text-decoration: line-through;
}

.priorityDot {
  flex-shrink: 0;
  width: 6px;
  height: 6px;
  margin-top: 5px;
  border-radius: var(--radius-full);
}
```

### Step 5: one new size

All of this step is in `src/renderer/styles/tokens.css`.

Replace:

```css
  --timeline-names-width: 262px;
```

With:

```css
  --timeline-names-width: 262px;
  --calendar-outside-height: 164px; /* What is above and below a project's month */
```

### Step 6: take the "after" pictures

```powershell
npm run build
```

```powershell
node scripts/rebuild/shot-screens.cjs p29-after project-calendar
```

Expected: the same lines as step 1, ending `2 pictures in docs\rebuild\shots\screens\p29-after`.

## Common mistakes to avoid

- Changing the dragging code or how the days of a month are worked out.
- Tinting the whole of today's cell. Only its number gets a circle.
- Changing an old test, or changing the new test to fit the code.
- Running `npm run dev` to look at the result. It opens the owner's real tasks. Use only the screenshot script.

## Done when

| Check | Expected |
|---|---|
| `git status --short -uall -- src tests` | Exactly four lines: three files marked `M` and the new test marked `??` |
| `git diff --numstat -- src tests` | `93  69` ProjectCalendarView.module.css, `49  19` ProjectCalendarView.tsx, `1  0` tokens.css. Other numbers mean a step was not copied exactly |
| `npm run build` | Finishes without errors |
| `npm test -- --exclude ".claude/**" --exclude "**/node_modules/**"` | All pass: 223 files and 1844 tests. One speed check in `matchTaskSearch.test.ts` sometimes fails on a busy computer. If any test fails, run the command a second time and report the failing test's name and both results. Do not change a test |
| `npm run lint` | The command **ends with an error, and that is expected**: 9 errors and 59 warnings existed before this plan. The numbers must not be higher. Fix none of them |
| The line of that test run that starts `[Bundle Size Test] Initial CSS bundle size` | Copy it into the report |
| Compare `project-calendar-light.png` in `p29-after` with `p29-before` and the design picture | No box or shadow around the month; the month's name on the left, then a left arrow, "Today" and a right arrow on the right; weekday names left-aligned above one line; thin lines between days; today's number in a blue circle and the rest of that day plain; each task a dot and its name with no box, long names on two lines; no "1" in the corner of a day |
| Open `project-calendar-dark.png` in `p29-after` | The same on dark grey; the lines, dots and today's circle can be seen |
