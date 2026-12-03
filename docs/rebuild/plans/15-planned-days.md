# Plan 15: the days on Planned

Follow `AGENTS.md` at the project root.

## Goal

Replace the day headings on Planned with the design's layout: a large day number down the left side, a small word under it, the day's tasks beside it, and a thin line between one day and the next.

This changes how the days look only. The same tasks stay in the same groups.

## Design

Both in `docs/rebuild/designs/15-planned-days/`.

| Picture | What it shows |
|---|---|
| `planned-light.png` and `planned-dark.png` | Planned with the days down the left |

Match the **days**: where the number and the word under it sit, their sizes and colours (red for overdue, blue for today), where the tasks start beside them, and the line between days.

Where the app must differ from the pictures:

- The pictures show a day with nothing on it ("Nothing planned"). **Do not add it.** It is new behaviour. Only days with tasks are shown.
- The pictures have a calendar button, dots and a second line at the top. **Add none of them.**
- The app has one group for each overdue day, so two or three red numbers can follow each other.
- The pictures show no number of tasks beside a day. The old number in a circle goes away.
- Tomorrow shows its weekday under the number (for example "Fri"), as in the pictures.
- The task rows themselves look as they do now.
- In a smaller window (about 1100px and less) the date column is narrower, so that task names keep their room.

Not part of this plan: the top of the screen, the calendar, the task rows and what is written under a task's name.

## Files you may edit

1. `src/renderer/styles/tokens.css`
2. `src/renderer/features/lists/PlannedDateGroup.tsx`
3. `src/renderer/features/lists/PlannedDateGroup.module.css`
4. `src/renderer/features/lists/PlannedTimeline.tsx`
5. `src/renderer/features/lists/PlannedTimeline.module.css`
6. `tests/unit/planned-day-headings.test.tsx` (new)

Nothing else.

## Steps

In steps 3, 6 and 7:

- **Replace** and **With**: the first block is code that is in the file now. Put the second block in its place.
- Keep the spaces at the start of each line exactly as shown.
- Change nothing between or around the blocks. If a block is not in the file exactly as written, stop and tell the owner.

### Step 1: take the "before" pictures

```powershell
npm run build
```

```powershell
node scripts/rebuild/shot-screens.cjs p15-before planned
```

Expected: three lines starting `saved `, then `6 pictures in docs\rebuild\shots\screens\p15-before`.

A see-through copy of the app runs for a few minutes and closes by itself. Only its tray icon shows. Do not click it. If a line starts `FAILED`, run the command once more and report both results. If it is still running after eight minutes, stop and tell the owner.

### Step 2: create the test

Create `tests/unit/planned-day-headings.test.tsx` with exactly this content. It describes what the days must show. Do not change it later.

```tsx
import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { renderToStaticMarkup } from 'react-dom/server';
import { PlannedDateGroup, plannedDayLabel } from '../../src/renderer/features/lists/PlannedDateGroup.js';
import type { PlannedGroup } from '../../src/renderer/hooks/usePlannedGroups.js';

const read = (file: string): string =>
  readFileSync(path.resolve(process.cwd(), 'src/renderer', file), 'utf8');

const rule = (css: string, selector: string): string => {
  const start = css.indexOf(`${selector} {`);
  return start === -1 ? '' : css.slice(start, css.indexOf('}', start));
};

const group = (part: Partial<PlannedGroup>): PlannedGroup => ({
  key: 'today',
  kind: 'today',
  label: 'Today',
  taskIds: ['a', 'b'],
  ...part,
});

describe('The days on Planned', () => {
  it('shows a single day as its number and one word', () => {
    expect(plannedDayLabel(group({ kind: 'overdue', dateISO: '2026-12-01' }))).toEqual({
      large: '1',
      small: 'Overdue',
    });
    expect(plannedDayLabel(group({ kind: 'today', dateISO: '2026-12-03' }))).toEqual({
      large: '3',
      small: 'Today',
    });
    expect(plannedDayLabel(group({ kind: 'tomorrow', dateISO: '2026-12-04' }))).toEqual({
      large: '4',
      small: 'Fri',
    });
    expect(plannedDayLabel(group({ kind: 'this-week', dateISO: '2026-12-05' }))).toEqual({
      large: '5',
      small: 'Sat',
    });
  });

  it('shows next week as its first and last day, also across two months', () => {
    expect(plannedDayLabel(group({ kind: 'next-week', targetDropDateISO: '2026-12-07' }))).toEqual({
      large: '7–13',
      small: 'Next week',
    });
    expect(plannedDayLabel(group({ kind: 'next-week', targetDropDateISO: '2026-11-30' }))).toEqual({
      large: '30–6',
      small: 'Next week',
    });
  });

  it('shows a later month by its name, with the year only when it is not this year', () => {
    const year = new Date().getFullYear();
    expect(plannedDayLabel(group({ kind: 'later', key: `later:${year}-12` }))).toEqual({
      large: 'Dec',
      small: 'Later',
    });
    expect(plannedDayLabel(group({ kind: 'later', key: 'later:2000-01' }))).toEqual({
      large: 'Jan',
      small: '2000',
    });
  });

  it('keeps the full name and the number of tasks for screen readers only', () => {
    const html = renderToStaticMarkup(
      <PlannedDateGroup group={group({ dateISO: '2026-12-03' })} taskCount={2} />
    );
    expect(html).toContain('aria-label="Today, 2 tasks"');
    expect(html).toContain('>3<');
    expect(html).not.toContain('>2<');
  });

  it('starts the tasks beside the date, and closer to it when there is little room', () => {
    const css = read('features/lists/PlannedTimeline.module.css');
    expect(rule(css, '.taskRowDroppable')).toContain('margin-left: var(--planned-gutter-width)');
    expect(rule(css, '.timelinePanel')).toContain('scrollbar-gutter: stable');
    expect(read('features/lists/PlannedDateGroup.module.css')).toContain('right: calc(-1 * var(--task-row-bleed))');
    expect(css).toMatch(/@container planned \(max-width: 860px\) \{\s*\.taskRowDroppable \{\s*margin-left: var\(--planned-gutter-width-narrow\);/);
  });

  it('takes its sizes from tokens that exist', () => {
    const css = read('features/lists/PlannedDateGroup.module.css');
    const tokens = read('styles/tokens.css');
    const used = css.match(/var\(--planned-[a-z-]+\)/g) ?? [];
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
  --calendar-dot-bottom: 6px;
```

With:

```css
  --calendar-dot-bottom: 6px;
  --planned-date-width: 96px; /* The date beside a group of tasks on Planned */
  --planned-date-width-narrow: 64px;
  --planned-gutter-width: 110px; /* From where the date starts to where the tasks start */
  --planned-gutter-width-narrow: 74px;
  --planned-group-space: 13px; /* Between two groups, with the line across the middle */
  --planned-date-drop: 7px; /* From the top of the first task to the date */
  --planned-day-size: calc(var(--text-base) + 10px);
  --planned-day-leading: 28px;
  --planned-range-size: calc(var(--text-base) + 4px);
  --planned-word-size: calc(var(--text-base) - 2px);
  --planned-word-leading: 16px;
```

### Step 4: the date beside a group

Overwrite `src/renderer/features/lists/PlannedDateGroup.tsx` with exactly this content. Remove everything that was in the file before.

```tsx
import React from 'react';
import { useDroppable } from '@dnd-kit/core';
import { format, parseISO } from 'date-fns';
import { addDaysISO } from '@shared/utils/date.js';
import type { PlannedGroup } from '../../hooks/usePlannedGroups.js';
import styles from './PlannedDateGroup.module.css';

export interface PlannedDateGroupProps {
  group: PlannedGroup;
  taskCount: number;
  isFirst?: boolean;
}

/** The two lines beside a group: a large day, span of days or month, and a small word under it. */
export function plannedDayLabel(group: PlannedGroup): { large: string; small: string } {
  if (group.kind === 'next-week') {
    const start = group.targetDropDateISO!;
    const end = addDaysISO(start, 6);
    return { large: `${format(parseISO(start), 'd')}–${format(parseISO(end), 'd')}`, small: 'Next week' };
  }
  if (group.kind === 'later') {
    const month = parseISO(`${group.key.slice('later:'.length)}-01`);
    const isThisYear = month.getFullYear() === new Date().getFullYear();
    return { large: format(month, 'MMM'), small: isThisYear ? 'Later' : format(month, 'yyyy') };
  }
  const day = parseISO(group.dateISO!);
  let small = format(day, 'EEE');
  if (group.kind === 'overdue') small = 'Overdue';
  if (group.kind === 'today') small = 'Today';
  return { large: format(day, 'd'), small };
}

export const PlannedDateGroup = React.memo(function PlannedDateGroup({
  group,
  taskCount,
  isFirst,
}: PlannedDateGroupProps): React.ReactElement {
  const isOverdue = group.kind === 'overdue';
  const isSpan = group.kind === 'next-week' || group.kind === 'later';
  const { large, small } = plannedDayLabel(group);

  const { setNodeRef, isOver } = useDroppable({
    id: `droppable-header-${group.kind}-${group.dateISO ?? group.label}`,
    data: {
      type: 'planned-group',
      targetDropDateISO: group.targetDropDateISO,
      kind: group.kind,
      groupKey: group.key,
    },
  });

  const isInvalidHover = isOver && isOverdue;
  const isValidHover = isOver && !isOverdue;

  return (
    <div
      className={`${styles.groupHeader} ${isFirst ? styles.firstHeader : ''}`}
      role="region"
      aria-label={`${group.label}, ${taskCount} task${taskCount === 1 ? '' : 's'}`}
    >
      <div
        ref={setNodeRef}
        className={`${styles.date} ${isSpan ? styles.span : ''} ${
          group.kind === 'today' ? styles.today : ''
        } ${isOverdue ? styles.overdue : ''} ${isValidHover ? styles.dropActive : ''} ${
          isInvalidHover ? styles.invalidDropActive : ''
        }`}
      >
        <span className={styles.large}>{large}</span>
        <span className={styles.small}>{small}</span>
      </div>
    </div>
  );
});

export default PlannedDateGroup;
```

### Step 5: the date's styles

Overwrite `src/renderer/features/lists/PlannedDateGroup.module.css` with exactly this content. Remove everything that was in the file before.

```css
/* The space between two groups, with a line across it. The date hangs below, beside the tasks. */
.groupHeader {
  position: relative;
  height: var(--planned-group-space);
  user-select: none;
}

.groupHeader::before {
  content: '';
  position: absolute;
  top: 50%;
  left: 0;
  right: calc(-1 * var(--task-row-bleed)); /* As far as a task row reaches */
  border-top: 1px solid var(--border-subtle);
}

/* The first group has the screen's own line above it */
.firstHeader {
  height: var(--space-3);
}

.firstHeader::before {
  display: none;
}

.date {
  position: absolute;
  top: calc(100% + var(--planned-date-drop));
  left: 0;
  display: flex;
  flex-direction: column;
  box-sizing: border-box;
  width: var(--planned-date-width);
  border: 1px solid transparent;
  border-radius: var(--radius-sm);
  transition:
    background-color var(--transition-fast),
    border-color var(--transition-fast);
}

.large {
  font-size: var(--planned-day-size);
  line-height: var(--planned-day-leading);
  font-weight: var(--weight-bold);
  letter-spacing: var(--tracking-tight);
  font-variant-numeric: tabular-nums;
  color: var(--text-primary);
}

.small {
  font-size: var(--planned-word-size);
  line-height: var(--planned-word-leading);
  color: var(--text-tertiary);
}

/* A span of days or a month takes more room, so it is set smaller */
.span .large {
  font-size: var(--planned-range-size);
}

.today .large,
.today .small {
  color: var(--accent-active);
}

.overdue .large,
.overdue .small {
  color: var(--color-danger);
}

/* Valid drop target hover */
.dropActive {
  background-color: var(--accent-muted);
  border-color: var(--accent-border);
}

/* Invalid drop target (Overdue) hover */
.invalidDropActive {
  background-color: var(--color-danger-muted);
  border-color: var(--border-danger);
  cursor: not-allowed;
}

@container planned (max-width: 860px) {
  .date {
    width: var(--planned-date-width-narrow);
  }
}
```

### Step 6: the list's code

All of this step is in `src/renderer/features/lists/PlannedTimeline.tsx`.

#### 6a: the height the list expects

Replace:

```tsx
      if (item.type === 'header') return 32;
```

With:

```tsx
      if (item.type === 'header') return 13;
```

#### 6b: the first group

Replace:

```tsx
                <PlannedDateGroup group={item.group} taskCount={item.count} />
```

With:

```tsx
                <PlannedDateGroup
                  group={item.group}
                  taskCount={item.count}
                  isFirst={virtualItem.index === 0}
                />
```

### Step 7: the tasks beside the date

All of this step is in `src/renderer/features/lists/PlannedTimeline.module.css`.

#### 7a: the scrollbar's room

Replace:

```css
  /* Checkboxes line up with the screen's title; the rows' own edges reach into this space */
  padding: 0 var(--view-padding-x);
```

With:

```css
  /* The dates start where the screen's title starts */
  padding: 0 var(--view-padding-x);
  scrollbar-gutter: stable; /* The scrollbar's room is always kept, so the lines never move */
```

#### 7b: where a task starts

Replace:

```css
  width: 100%;
  border-radius: var(--radius-md);
```

With:

```css
  margin-left: var(--planned-gutter-width); /* The group's date stands to the left */
  border-radius: var(--radius-md);
```

#### 7c: little room

Replace:

```css
.emptySearchSubtitle {
  font-size: var(--text-sm);
  color: var(--text-secondary);
}
```

With:

```css
.emptySearchSubtitle {
  font-size: var(--text-sm);
  color: var(--text-secondary);
}

@container planned (max-width: 860px) {
  .taskRowDroppable {
    margin-left: var(--planned-gutter-width-narrow);
  }
}
```

### Step 8: take the "after" pictures

```powershell
npm run build
```

```powershell
node scripts/rebuild/shot-screens.cjs p15-after planned
```

Expected: the same lines as step 1, ending `6 pictures in docs\rebuild\shots\screens\p15-after`.

## Common mistakes to avoid

- Adding "Nothing planned" days, the calendar button or the dots from the pictures. They are new behaviour.
- Keeping parts of the old `PlannedDateGroup` files. Steps 4 and 5 replace all of both.
- Moving `ref={setNodeRef}` back to the outer box. The date is what a task is dropped on.
- Building a date with `toISOString()`.
- Changing `usePlannedGroups.ts`. The groups stay as they are.
- Removing `--planned-header-height` from `tokens.css`. The loading placeholder still uses it.
- Editing an existing test, or changing the new one to fit the code.
- Running `npm run dev` to look at the result. It opens the owner's real tasks. Use only the screenshot script.

## Done when

| Check | Expected |
|---|---|
| `git status --short -uall -- src tests` | Exactly six lines: five files marked `M` and the new test marked `??` |
| `git diff --numstat -- src` | `58  35` PlannedDateGroup.module.css, `36  12` PlannedDateGroup.tsx, `9  2` PlannedTimeline.module.css, `6  2` PlannedTimeline.tsx, `11  0` tokens.css. Other numbers mean a step was not copied exactly |
| `npm run build` | Finishes without errors |
| `npm test -- --exclude ".claude/**" --exclude "**/node_modules/**"` | All pass: 207 files and 1783 tests. If any test fails, run the command a second time and report the failing test's name and both results. Do not change a test |
| `npm run lint` | The command **ends with an error, and that is expected**: 9 errors and 59 warnings existed before this plan. The numbers must not be higher. Fix none of them |
| Compare `planned-light.png` in `p15-after` with `p15-before` and the design picture | The old headings and their circled numbers are gone. Each group has a large number or span on the left with a small word under it, red for overdue and blue for today; the tasks start further right, beside it; a thin line separates the groups and ends a little before the calendar; there is no line above the first group other than the one under the title. The calendar and the top of the screen are unchanged |
| Open `planned-dark.png` in `p15-after` | The same on dark grey; the numbers, words and lines can be seen |
| Open `empty-planned-light.png` in `p15-after` | The same as in `p15-before`, except that the "No planned tasks" message sits a few pixels further left, because room for a scrollbar is now always kept |
| Open `sidebar-collapsed-planned-light.png` in `p15-after` | The days down the left of the wider list |
