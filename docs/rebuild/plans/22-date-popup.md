# Plan 22: the date pop-up

Follow `AGENTS.md` at the project root.

## Goal

Give the date pop-up the design's look. It opens from the task details, from a task's right-click menu and from the new task line, and gets the new look in all of them.

This changes how it looks and the order of its parts. Choosing a day, a time, "Anytime", "Someday" or no date does what it did before.

## Design

Both in `docs/rebuild/designs/22-date-popup/`.

| Picture | What it shows |
|---|---|
| `date-light.png` and `date-dark.png` | The date pop-up under "Due date" in the task details |

Match only the **pop-up**: from top to bottom the typing line, three quick buttons, the month with two arrows, the days, the time, then "Anytime", "Someday" and "No date" as lines with icons.

Where the app must differ from the pictures:

- The time keeps **our tick box and list of times**, with "All day" in grey while the box is empty. The picture's line with an arrow is not added.
- The old "Clear" button goes away: choosing "Anytime" or "Someday" a second time takes the task out of it, as before.
- The month and days are those of today, not the ones in the pictures.

Not part of this plan: the other pop-ups, and the calendars on Planned and in projects.

## Files you may edit

1. `src/renderer/styles/tokens.css`
2. `src/renderer/components/DatePicker/DatePicker.module.css`
3. `src/renderer/components/DatePicker/DatePicker.tsx`
4. `src/renderer/features/tasks/BucketChips.tsx`
5. `src/renderer/features/tasks/BucketChips.module.css`
6. `tests/unit/date-picker-look.test.tsx` (new)

Nothing else.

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
node scripts/rebuild/shot-screens.cjs p22-before task-detail
```

Expected: a line `saved task-detail`, then `2 pictures in docs\rebuild\shots\screens\p22-before`.

A see-through copy of the app runs for a few minutes and closes by itself. Only its tray icon shows. Do not click it. If a line starts `FAILED`, run the command once more and report both results. If it is still running after eight minutes, stop and tell the owner.

### Step 2: create the test

Create `tests/unit/date-picker-look.test.tsx` with exactly this content. It describes what the pop-up must draw. Do not change it later.

```tsx
import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { renderToStaticMarkup } from 'react-dom/server';
import { DatePicker } from '../../src/renderer/components/DatePicker/DatePicker.js';

const read = (file: string): string =>
  readFileSync(path.resolve(process.cwd(), 'src/renderer', file), 'utf8');

const html = renderToStaticMarkup(
  <DatePicker initialDate="2026-11-18" onSelect={() => {}} onClose={() => {}} />
);

describe('The date pop-up', () => {
  it('has three quick buttons, and "No date" as a line at the bottom', () => {
    for (const text of ['>Today<', '>Tomorrow<', '>Next week<', '>No date<']) {
      expect(html).toContain(text);
    }
    expect(html.indexOf('>No date<')).toBeGreaterThan(html.indexOf('>Time<'));
  });

  it('uses drawn icons, not emoji or text arrows', () => {
    expect(html).not.toMatch(/[📅◀▶⚡💡✕]/u);
    expect(read('features/tasks/BucketChips.tsx')).not.toMatch(/[⚡💡✕]/u);
    expect(html).toContain('aria-label="Previous month"');
  });

  it('marks the chosen day', () => {
    expect(html.match(/aria-pressed="true"/g)).toHaveLength(1);
  });

  it('is a plain box that stays inside the window', () => {
    const css = read('components/DatePicker/DatePicker.module.css');
    expect(css).toContain('width: var(--date-picker-width);');
    expect(css).toContain('background: var(--surface-overlay);');
    expect(css).toContain('max-height: calc(100vh - var(--space-4));');
    expect(css).not.toContain('!important');
    expect(css).toContain('z-index: var(--z-sticky);');
    const tokens = read('styles/tokens.css');
    for (const name of css.match(/var\(--[a-z0-9-]+/g) ?? []) {
      expect(tokens).toContain(`${name.slice(4)}:`);
    }
  });
});
```

### Step 3: the new sizes

All of this step is in `src/renderer/styles/tokens.css`.

Replace:

```css
  --detail-menu-tag: 210px;         /* inside the tag pop-up */
```

With:

```css
  --detail-menu-tag: 210px;         /* inside the tag pop-up */
  --date-picker-width: 262px;
  --date-picker-row: 28px;          /* a quick button, an arrow and a day */
  --date-picker-day-width: 30px;
```

### Step 4: the date pop-up's styles

Overwrite `src/renderer/components/DatePicker/DatePicker.module.css` with exactly this content. Remove everything that was in the file before.

```css
.popoverBackdrop {
  position: fixed;
  top: 0;
  left: 0;
  width: 100vw;
  height: 100vh;
  /* Above a task's right-click menu and the "New task" bar */
  z-index: var(--z-sticky);
  background: transparent;
}

.datePickerCard {
  position: absolute;
  box-sizing: border-box;
  width: var(--date-picker-width);
  max-height: calc(100vh - var(--space-4));
  overflow-y: auto;
  padding: var(--detail-menu-padding);
  background: var(--surface-overlay);
  border: var(--space-px) solid var(--border-default);
  border-radius: var(--detail-menu-radius);
  box-shadow: var(--shadow-popover-glass);
  color: var(--text-primary);
  display: flex;
  flex-direction: column;
  z-index: calc(var(--z-sticky) + 1);
  animation: popoverEnter var(--transition-fast) cubic-bezier(0.16, 1, 0.3, 1);
}

@keyframes popoverEnter {
  from {
    opacity: 0;
    transform: scale(0.96) translateY(-4px);
  }
  to {
    opacity: 1;
    transform: scale(1) translateY(0);
  }
}

/* The line where a date can be typed */
.nlpInputRow {
  display: flex;
  flex-shrink: 0;
  align-items: center;
  height: var(--detail-menu-field);
  margin-bottom: var(--detail-menu-padding);
  padding: 0 var(--space-2);
  border-radius: var(--detail-chip-radius);
  background: var(--surface-hover);
}

.nlpInput {
  flex: 1;
  min-width: 0;
  background: transparent;
  border: none;
  outline: none;
  font-family: var(--font-body);
  font-size: var(--detail-chip-size);
  color: var(--text-primary);
}

.nlpInput::placeholder {
  color: var(--text-tertiary);
}

.quickOptions {
  display: flex;
  gap: var(--space-1);
  margin-bottom: var(--space-1);
}

.quickBtn {
  flex: 1;
  height: var(--date-picker-row);
  padding: 0;
  background: transparent;
  border: var(--space-px) solid var(--border-subtle);
  border-radius: var(--detail-chip-radius);
  font-family: var(--font-body);
  font-size: var(--text-sm);
  color: var(--text-primary);
  white-space: nowrap;
  cursor: pointer;
}

.quickBtn:hover {
  background: var(--surface-hover);
}

.calendarNav {
  display: flex;
  align-items: center;
  justify-content: space-between;
  min-height: var(--detail-menu-field);
  padding-left: var(--space-2);
}

.monthLabel {
  font-size: var(--detail-chip-size);
  font-weight: var(--weight-semibold);
}

.arrows {
  display: inline-flex;
  gap: var(--space-0-5);
}

.navArrow {
  display: grid;
  place-items: center;
  width: var(--date-picker-row);
  height: var(--date-picker-row);
  padding: 0;
  background: transparent;
  border: none;
  border-radius: var(--detail-chip-radius);
  color: var(--text-secondary);
  cursor: pointer;
}

.navArrow:hover {
  background: var(--surface-hover);
  color: var(--text-primary);
}

.arrowIcon {
  width: var(--size-icon);
  height: var(--size-icon);
}

.weekdayGrid,
.daysGrid {
  display: grid;
  grid-template-columns: repeat(7, 1fr);
  justify-items: center;
}

.weekdayGrid {
  padding: var(--space-1) 0;
  font-size: var(--text-xs);
  color: var(--text-tertiary);
}

.daysGrid {
  row-gap: var(--space-0-5);
}

.dayCell {
  display: grid;
  place-items: center;
  box-sizing: border-box;
  width: var(--date-picker-day-width);
  height: var(--date-picker-row);
  padding: 0;
  background: transparent;
  border: var(--space-px) solid transparent;
  border-radius: var(--radius-md);
  font-family: var(--font-body);
  font-size: var(--text-sm);
  font-variant-numeric: tabular-nums;
  color: var(--text-primary);
  cursor: pointer;
}

.dayCell:hover {
  background: var(--surface-hover);
}

.dayCellOtherMonth {
  color: var(--text-tertiary);
}

.dayCellToday {
  border-color: var(--border-default);
  font-weight: var(--weight-semibold);
}

/* After "today", so that a chosen today is filled */
.dayCellSelected,
.dayCellSelected:hover {
  background: var(--accent);
  border-color: var(--accent);
  color: var(--text-on-accent);
  font-weight: var(--weight-semibold);
}

.timeSection {
  display: flex;
  align-items: center;
  justify-content: space-between;
  min-height: var(--detail-menu-item);
  margin-top: var(--detail-menu-padding);
  padding: 0 var(--detail-menu-item-padding);
  border-top: var(--space-px) solid var(--border-default);
  font-size: var(--detail-sub-size);
}

.timeToggleLabel {
  display: flex;
  align-items: center;
  gap: var(--detail-menu-gap);
  cursor: pointer;
}

.allDay {
  font-size: var(--text-sm);
  color: var(--text-tertiary);
}

.timeSelect {
  background: transparent;
  border: var(--space-px) solid var(--border-subtle);
  border-radius: var(--detail-chip-radius);
  color: var(--text-primary);
  font-size: var(--text-sm);
  padding: var(--space-0-5) var(--space-1);
}

.lines {
  display: flex;
  flex-direction: column;
  padding-top: var(--detail-menu-padding);
  border-top: var(--space-px) solid var(--border-default);
}

.line {
  display: flex;
  align-items: center;
  gap: var(--detail-menu-gap);
  height: var(--detail-menu-item);
  padding: 0 var(--detail-menu-item-padding);
  background: transparent;
  border: none;
  border-radius: var(--detail-chip-radius);
  font-family: var(--font-body);
  font-size: var(--detail-sub-size);
  color: var(--text-primary);
  text-align: left;
  cursor: pointer;
}

.line:hover {
  background: var(--surface-hover);
}

.lineIcon {
  width: var(--size-icon);
  height: var(--size-icon);
  color: var(--text-secondary);
}
```

### Step 5: the date pop-up's code

All of this step is in `src/renderer/components/DatePicker/DatePicker.tsx`.

#### 5a: where it stands

Replace:

```tsx
  const cardStyle: React.CSSProperties = position
    ? {
        top: Math.min(position.y, window.innerHeight - 380),
        left: Math.min(position.x, window.innerWidth - 300),
      }
    : {
        top: '20%',
        left: 'calc(50% - 140px)',
      };
```

With:

```tsx
  // The pop-up is moved up or left as far as it needs to stay inside the window
  const cardHeight = onSelectBucket ? 450 : 385;
  const cardStyle: React.CSSProperties = position
    ? {
        top: Math.max(8, Math.min(position.y, window.innerHeight - cardHeight)),
        left: Math.min(position.x, window.innerWidth - 272),
      }
    : {
        top: '15%',
        left: 'calc(50% - 132px)',
      };
```

#### 5b: the typing line, the quick buttons and the month

Replace:

```tsx
        {/* NLP Input Bar */}
        <div className={styles.nlpInputRow}>
          <span className={styles.nlpIcon}>📅</span>
          <input
            type="text"
            className={styles.nlpInput}
            placeholder="Type 'tomorrow', 'next Friday'..."
            value={nlpInput}
            onChange={handleNlpChange}
            onKeyDown={handleNlpKeyDown}
            autoFocus
          />
        </div>

        {/* Bucket Chips */}
        {onSelectBucket && (
          <div style={{ marginBottom: 'var(--space-2, 8px)' }}>
            <BucketChips currentBucket={initialBucket} onSelectBucket={handleBucketSelect} />
          </div>
        )}

        {/* Quick Options */}
        <div className={styles.quickOptions}>
          <button type="button" className={styles.quickBtn} onClick={handleToday}>
            Today
          </button>
          <button type="button" className={styles.quickBtn} onClick={handleTomorrow}>
            Tomorrow
          </button>
          <button type="button" className={styles.quickBtn} onClick={handleNextWeek}>
            Next Week
          </button>
          <button type="button" className={styles.quickBtn} onClick={handleNoDate}>
            No Date
          </button>
        </div>

        {/* Month Navigation */}
        <div className={styles.calendarNav}>
          <button type="button" className={styles.navArrow} onClick={prevMonth} aria-label="Previous month">
            ◀
          </button>
          <span className={styles.monthLabel}>
            {monthNames[viewMonth]} {viewYear}
          </span>
          <button type="button" className={styles.navArrow} onClick={nextMonth} aria-label="Next month">
            ▶
          </button>
        </div>
```

With:

```tsx
        {/* NLP Input Bar */}
        <div className={styles.nlpInputRow}>
          <input
            type="text"
            className={styles.nlpInput}
            placeholder="Type a date, like “next Friday”"
            aria-label="Type a date"
            value={nlpInput}
            onChange={handleNlpChange}
            onKeyDown={handleNlpKeyDown}
            autoFocus
          />
        </div>

        {/* Quick Options */}
        <div className={styles.quickOptions}>
          <button type="button" className={styles.quickBtn} onClick={handleToday}>
            Today
          </button>
          <button type="button" className={styles.quickBtn} onClick={handleTomorrow}>
            Tomorrow
          </button>
          <button type="button" className={styles.quickBtn} onClick={handleNextWeek}>
            Next week
          </button>
        </div>

        {/* Month Navigation */}
        <div className={styles.calendarNav}>
          <span className={styles.monthLabel}>
            {monthNames[viewMonth]} {viewYear}
          </span>
          <span className={styles.arrows}>
            <button type="button" className={styles.navArrow} onClick={prevMonth} aria-label="Previous month">
              <svg className={styles.arrowIcon} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                <polyline points="15 18 9 12 15 6" />
              </svg>
            </button>
            <button type="button" className={styles.navArrow} onClick={nextMonth} aria-label="Next month">
              <svg className={styles.arrowIcon} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                <polyline points="9 18 15 12 9 6" />
              </svg>
            </button>
          </span>
        </div>
```

#### 5c: say which day is chosen

Replace:

```tsx
                onClick={() => handleSelectDate(cell.dateStr)}
```

With:

```tsx
                aria-pressed={isSelected}
                onClick={() => handleSelectDate(cell.dateStr)}
```

#### 5d: the time, then the lines without a day

Replace:

```tsx
        {/* Time Selector */}
        <div className={styles.timeSection}>
          <label className={styles.timeToggleLabel}>
            <input
              type="checkbox"
              checked={!allDay}
              onChange={(e) => setAllDay(!e.target.checked)}
            />
            <span>Time</span>
          </label>

          {!allDay && (
            <select
              className={styles.timeSelect}
              value={timeValue}
              onChange={(e) => setTimeValue(e.target.value)}
            >
              <option value="09:00:00">9:00 AM</option>
              <option value="10:00:00">10:00 AM</option>
              <option value="12:00:00">12:00 PM</option>
              <option value="14:00:00">2:00 PM</option>
              <option value="17:00:00">5:00 PM</option>
              <option value="20:00:00">8:00 PM</option>
            </select>
          )}
        </div>
```

With:

```tsx
        {/* Time Selector */}
        <div className={styles.timeSection}>
          <label className={styles.timeToggleLabel}>
            <input
              type="checkbox"
              checked={!allDay}
              onChange={(e) => setAllDay(!e.target.checked)}
            />
            <span>Time</span>
          </label>

          {allDay && <span className={styles.allDay}>All day</span>}

          {!allDay && (
            <select
              className={styles.timeSelect}
              value={timeValue}
              onChange={(e) => setTimeValue(e.target.value)}
            >
              <option value="09:00:00">9:00 AM</option>
              <option value="10:00:00">10:00 AM</option>
              <option value="12:00:00">12:00 PM</option>
              <option value="14:00:00">2:00 PM</option>
              <option value="17:00:00">5:00 PM</option>
              <option value="20:00:00">8:00 PM</option>
            </select>
          )}
        </div>

        {/* Without a day: the two buckets, then no date at all */}
        <div className={styles.lines}>
          {onSelectBucket && (
            <BucketChips currentBucket={initialBucket} onSelectBucket={handleBucketSelect} />
          )}
          <button type="button" className={styles.line} onClick={handleNoDate}>
            <svg className={styles.lineIcon} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
              <rect x="3" y="4" width="18" height="18" rx="2" />
              <path d="M16 2v4M8 2v4M3 10h18M10 14l4 4M14 14l-4 4" />
            </svg>
            <span>No date</span>
          </button>
        </div>
```

### Step 6: "Anytime" and "Someday" as lines

Overwrite `src/renderer/features/tasks/BucketChips.tsx` with exactly this content. Remove everything that was in the file before.

```tsx
import React from 'react';
import { useModuleStore } from '../../stores/moduleStore.js';
import styles from './BucketChips.module.css';

interface BucketChipsProps {
  currentBucket?: 'anytime' | 'someday' | null;
  onSelectBucket: (bucket: 'anytime' | 'someday' | null) => void;
  className?: string;
}

const ICONS = {
  anytime: <path d="M12 3l9 5-9 5-9-5 9-5zM3 13l9 5 9-5M3 18l9 5 9-5" />,
  someday: <path d="M3 4h18v5H3zM5 9v11h14V9M10 13h4" />,
};

const NAMES = { anytime: 'Anytime', someday: 'Someday' };

/** "Anytime" and "Someday" as lines of a menu. Choosing the one a task is in takes it out again. */
export function BucketChips({
  currentBucket,
  onSelectBucket,
  className,
}: BucketChipsProps): React.ReactElement | null {
  const isEnabled = useModuleStore((s) => s.isEnabled);
  const buckets = (['anytime', 'someday'] as const).filter((bucket) => isEnabled(bucket));

  if (buckets.length === 0) {
    return null;
  }

  return (
    <div
      className={`${styles.container} ${className || ''}`}
      role="group"
      aria-label="Bucket selection"
    >
      {buckets.map((bucket) => (
        <button
          key={bucket}
          type="button"
          className={styles.chip}
          onClick={(e) => {
            e.stopPropagation();
            onSelectBucket(currentBucket === bucket ? null : bucket);
          }}
          aria-pressed={currentBucket === bucket}
        >
          <svg className={styles.icon} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
            {ICONS[bucket]}
          </svg>
          <span>{NAMES[bucket]}</span>
          {currentBucket === bucket && <span className={styles.check}>✓</span>}
        </button>
      ))}
    </div>
  );
}

export default BucketChips;
```

### Step 7: their styles

Overwrite `src/renderer/features/tasks/BucketChips.module.css` with exactly this content. Remove everything that was in the file before.

```css
.container {
  display: flex;
  flex-direction: column;
}

.chip {
  display: flex;
  align-items: center;
  gap: var(--detail-menu-gap);
  height: var(--detail-menu-item);
  padding: 0 var(--detail-menu-item-padding);
  background: transparent;
  border: none;
  border-radius: var(--detail-chip-radius);
  font-family: var(--font-body);
  font-size: var(--detail-sub-size);
  color: var(--text-primary);
  text-align: left;
  cursor: pointer;
}

.chip:hover,
.chip[aria-pressed='true'] {
  background: var(--surface-hover);
}

.icon {
  width: var(--size-icon);
  height: var(--size-icon);
  color: var(--text-secondary);
}

.check {
  margin-left: auto;
  color: var(--text-secondary);
}
```

### Step 8: take the "after" pictures

```powershell
npm run build
```

```powershell
node scripts/rebuild/shot-screens.cjs p22-after task-detail
```

Expected: the same lines as step 1, ending `2 pictures in docs\rebuild\shots\screens\p22-after`.

The pictures show no pop-up, so they cannot show this plan's change. They only show that nothing else moved. The pop-up is checked at review.

## Common mistakes to avoid

- Changing how a date is worked out. `formatDateStr` stays as it is; never use `toISOString()`.
- Replacing the tick box and list of times.
- Keeping parts of the old `BucketChips` or stylesheet files. Steps 4, 6 and 7 replace all of each.
- Editing an existing test, or changing the new one to fit the code.
- Running `npm run dev` to look at the result. It opens the owner's real tasks. Use only the screenshot script.

## Done when

| Check | Expected |
|---|---|
| `git status --short -uall -- src tests` | Exactly six lines: five files marked `M` and the new test marked `??` |
| `git diff --numstat -- src` | `133  73` DatePicker.module.css, `38  23` DatePicker.tsx, `22  35` BucketChips.module.css, `21  44` BucketChips.tsx, `3  0` tokens.css. Other numbers mean a step was not copied exactly |
| `npm run build` | Finishes without errors |
| `npm test -- --exclude ".claude/**" --exclude "**/node_modules/**"` | All pass: 216 files and 1814 tests. If any test fails, run the command a second time and report the failing test's name and both results. Do not change a test |
| `npm run lint` | The command **ends with an error, and that is expected**: 9 errors and 59 warnings existed before this plan. The numbers must not be higher. Fix none of them |
| The line of that test run that starts `[Bundle Size Test] Initial CSS bundle size` | Copy it into the report |
| Compare `task-detail-light.png` and `task-detail-dark.png` in `p22-after` with `p22-before` | The same. The small shapes of tags elsewhere are picked at random on every run |
