# Plan 18: the properties in the task details

Follow `AGENTS.md` at the project root.

## Goal

Show the task's properties side by side under the title, as in the design, in place of the rows with their names down the left.

This changes how the properties look only. Clicking each one does what it did before.

## Design

All in `docs/rebuild/designs/18-details-properties/`.

| Picture | What it shows |
|---|---|
| `properties-light.png` and `properties-dark.png` | A task with a date, a priority, a reminder and a tag |
| `empty-light.png` | A task with none of them |
| `tags-light.png` | A task with several tags, with the pointer on one |

Match only the **properties** between the title's line and the next line: their icons, their text, the grey names of the empty ones, the "#" before each tag, "Add property" on its own line, and the line under them.

Where the app must differ from the pictures:

- The pictures say "Due date" where nothing is set. **Keep the word "When".**
- The priority reads "Low", "Medium", "High" or "Critical", as in the pictures. Its pop-up keeps the full names, such as "Critical (P4)".
- When there is a reminder or a tag, a small "+" after them adds another. The pictures do not show it.
- The tags stand a little further apart than in the pictures, so that the remove mark has its own room.
- The other properties ("Repeat", "Key Result", "Waiting For" and so on) stand side by side in the same way.

Not part of this plan: the subtasks, the notes, the attachments, every pop-up, and the title and bottom bar.

## Files you may edit

1. `src/renderer/styles/tokens.css`
2. `src/renderer/features/tasks/DetailPanel.module.css`
3. `src/renderer/features/tasks/DetailPanel.tsx`
4. `tests/unit/details-panel-properties.test.ts` (new)

Nothing else.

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
node scripts/rebuild/shot-screens.cjs p18-before task-detail
```

Expected: a line `saved task-detail`, then `2 pictures in docs\rebuild\shots\screens\p18-before`.

A see-through copy of the app runs for a few minutes and closes by itself. Only its tray icon shows. Do not click it. If a line starts `FAILED`, run the command once more and report both results. If it is still running after eight minutes, stop and tell the owner.

### Step 2: create the test

Create `tests/unit/details-panel-properties.test.ts` with exactly this content. It describes what the properties must draw. Do not change it later.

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

describe('The properties in the task details', () => {
  const css = read('features/tasks/DetailPanel.module.css');
  const tsx = read('features/tasks/DetailPanel.tsx');

  it('stand side by side over a line, with "When" first', () => {
    expect(rule(css, '.propertiesBlock')).toContain('flex-wrap: wrap');
    expect(rule(css, '.propertiesBlock::after')).toContain('border-bottom');
    const when = tsx.indexOf('{/* When Row (Always) */}');
    expect(when).toBeGreaterThan(-1);
    expect(when).toBeLessThan(tsx.indexOf('{/* Priority Row (Always) */}'));
    expect(tsx.indexOf('{/* Priority Row (Always) */}')).toBeLessThan(
      tsx.indexOf('{/* Reminders Row (Always) */}')
    );
  });

  it('show a value alone, and a grey name when there is none', () => {
    expect(rule(css, '.propertyLabel > span')).toContain('clip-path: inset(50%)');
    expect(rule(css, '.namedRow .propertyLabel > span')).toContain('position: static');
    expect(tsx).toContain("short: 'Priority'");
    expect(tsx).toContain('{currentPriorityConfig.short}');
    expect(tsx).toContain("{reminders.length === 0 ? 'Reminder' : '+'}");
    expect(tsx).toContain('taskTags.length === 0');
    expect(tsx).not.toContain('Set date');
    expect(rule(css, '.propertyRow.unsetRow .addChipBtn')).toContain('transform: none');
  });

  it('show each tag with a "#" in its colour, each in a place of its own', () => {
    expect(rule(css, '.tagsRow')).toContain('display: contents');
    expect(tsx).toContain('<HashIconSvg color={tag.color} />');
    expect(tsx).not.toContain('getTagShapeClass');
  });

  it('takes its sizes from tokens that exist', () => {
    const tokens = read('styles/tokens.css');
    const used = css.match(/var\(--detail-(chip|hash)-[a-z-]+\)/g) ?? [];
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
  --detail-foot-button: 30px;
```

With:

```css
  --detail-foot-button: 30px;
  --detail-chip-height: 28px;       /* one property in the row under the title */
  --detail-chip-padding: 7px;
  --detail-chip-radius: 6px;
  --detail-chip-gap: 6px;
  --detail-chip-size: calc(var(--text-base) - 1px);
  --detail-hash-size: 12px;
```

### Step 4: the properties' styles

All of this step is in `src/renderer/features/tasks/DetailPanel.module.css`.

#### 4a: the row of properties

Replace:

```css
/* Properties Block */
.propertiesBlock {
  display: flex;
  flex-direction: column;
  gap: var(--space-1);
}

.propertyRow {
  display: grid;
  grid-template-columns: var(--detail-label-width) 1fr;
  min-height: var(--detail-row-height);
  align-items: center;
  box-sizing: border-box;
  border-radius: var(--radius-md);
  padding-inline: var(--space-2);
  margin-inline: calc(-1 * var(--space-2));
  transition:
    background-color var(--transition-fast),
    transform var(--transition-fast);
}

.propertyRowTrigger {
  cursor: pointer;
}

.propertyRowTrigger:hover {
  background: var(--surface-hover);
}

.propertyRowTrigger:hover .labelIcon {
  color: var(--text-secondary);
}

.propertyRowTrigger:active {
  transform: scale(0.98);
}

.propertyLabel {
  display: flex;
  align-items: center;
  gap: var(--space-2);
  font-size: var(--text-sm);
  color: var(--text-secondary);
  white-space: nowrap;
  user-select: none;
}

.labelIcon {
  width: var(--size-icon);
  height: var(--size-icon);
  color: var(--text-tertiary);
  flex-shrink: 0;
  transition: color var(--transition-fast);
}

.propertyValue {
  display: flex;
  align-items: center;
  min-width: 0;
  width: 100%;
  font-size: var(--text-base);
  color: var(--text-primary);
}

.valueEmpty {
  color: var(--text-secondary);
}

.valueOverdue {
  color: var(--card-overdue);
}
```

With:

```css
/* Properties: side by side under the title, over a line */
.propertiesBlock {
  position: relative;
  display: flex;
  flex-wrap: wrap;
  flex-shrink: 0;
  align-items: center;
  gap: var(--space-0-5);
  margin: 0 calc(-1 * var(--detail-chip-padding));
  padding: 0 0 var(--space-2);
}

/* The line starts and ends with the text, not with the room around each property */
.propertiesBlock::after {
  content: '';
  position: absolute;
  bottom: 0;
  left: var(--detail-chip-padding);
  right: var(--detail-chip-padding);
  border-bottom: var(--space-px) solid var(--border-subtle);
}

.propertyRow {
  position: relative;
  display: inline-flex;
  align-items: center;
  gap: var(--detail-chip-gap);
  box-sizing: border-box;
  max-width: 100%;
  min-height: var(--detail-chip-height);
  padding: 0 var(--detail-chip-padding);
  border-radius: var(--detail-chip-radius);
  transition:
    background-color var(--transition-fast),
    transform var(--transition-fast);
}

.propertyRowTrigger {
  cursor: pointer;
}

.propertyRowTrigger:hover,
.unsetRow:hover {
  background: var(--surface-hover);
}

.propertyRowTrigger:active {
  transform: scale(0.98);
}

.propertyLabel {
  display: flex;
  flex-shrink: 0;
  align-items: center;
  gap: var(--detail-chip-gap);
  font-size: var(--detail-chip-size);
  color: var(--text-secondary);
  white-space: nowrap;
  user-select: none;
}

/* The value says enough, so a property's name is left for screen readers only */
.propertyLabel > span {
  position: absolute;
  width: 1px;
  height: 1px;
  overflow: hidden;
  clip-path: inset(50%);
}

/* A group of the person's own keeps its name, as its value alone would not say what it is */
.namedRow .propertyLabel > span {
  position: static;
  width: auto;
  height: auto;
  clip-path: none;
}

.labelIcon {
  width: var(--size-icon);
  height: var(--size-icon);
  color: var(--text-secondary);
  flex-shrink: 0;
}

.unsetRow .labelIcon {
  color: var(--text-tertiary);
}

/* A set priority fills its flag with its colour */
.priorityRow1 .labelIcon {
  color: var(--priority-low);
  fill: currentColor;
}

.priorityRow2 .labelIcon {
  color: var(--priority-medium);
  fill: currentColor;
}

.priorityRow3 .labelIcon {
  color: var(--priority-high);
  fill: currentColor;
}

.priorityRow4 .labelIcon {
  color: var(--priority-critical);
  fill: currentColor;
}

.propertyValue {
  display: flex;
  align-items: center;
  min-width: 0;
  font-size: var(--detail-chip-size);
  color: var(--text-primary);
  white-space: nowrap;
}

.propertyValue > span {
  overflow: hidden;
  text-overflow: ellipsis;
}

.valueEmpty {
  color: var(--text-tertiary);
}

.valueOverdue {
  color: var(--card-overdue);
}

/* Each tag is a property of its own in the row */
.tagsRow {
  display: contents;
}

/* Reminders, tags and prerequisites read as plain text, with room kept for the remove mark */
.propertiesBlock .chip {
  position: relative;
  min-height: var(--detail-chip-height);
  padding: 0 var(--space-4) 0 var(--detail-chip-padding);
  border-radius: var(--detail-chip-radius);
  background: transparent;
  font-size: var(--detail-chip-size);
}

.propertyRow .chip {
  padding-left: 0;
}

.propertiesBlock .chip:hover {
  background: var(--surface-hover);
}

.propertiesBlock .chipRemoveBtn {
  position: absolute;
  right: var(--space-1);
  margin: 0;
  opacity: 0;
}

.propertiesBlock .chip:hover .chipRemoveBtn,
.propertiesBlock .chip:focus-within .chipRemoveBtn {
  opacity: 1;
}

/* Adding is a quiet button; with nothing there yet it carries the property's name */
.propertiesBlock .addChipBtn {
  gap: var(--detail-chip-gap);
  min-height: var(--detail-chip-height);
  padding: 0 var(--detail-chip-padding);
  border: none;
  border-radius: var(--detail-chip-radius);
  font-size: var(--detail-chip-size);
  color: var(--text-tertiary);
}

.propertyRow .addChipBtn {
  padding: 0 var(--space-1);
}

.propertyRow.unsetRow .addChipBtn {
  padding: 0;
  background: transparent;
  transform: none; /* Shrinking as it is pressed would also shrink the area below to its own word */
}

/* With no reminder yet, the whole property is the button */
.unsetRow .addChipBtn::after {
  content: '';
  position: absolute;
  inset: 0;
}

.propertiesBlock .habitToggleBtn {
  padding: 0;
  background: transparent;
  font-size: var(--detail-chip-size);
}
```

#### 4b: "Add property" on its own line

Replace:

```css
/* Add Property Row */
.addPropertyRow {
  display: flex;
  align-items: center;
  gap: var(--space-2);
  height: var(--detail-row-height);
  border-radius: var(--radius-md);
  padding-inline: var(--space-2);
  margin-inline: calc(-1 * var(--space-2));
  font-size: var(--text-sm);
  color: var(--text-secondary);
  cursor: pointer;
  user-select: none;
  background: transparent;
  border: none;
  width: 100%;
  text-align: left;
```

With:

```css
/* Add Property Row */
.addPropertyRow {
  display: flex;
  align-items: center;
  flex-basis: 100%;
  gap: var(--detail-chip-gap);
  height: var(--detail-chip-height);
  border-radius: var(--detail-chip-radius);
  padding: 0 var(--detail-chip-padding);
  font-size: var(--detail-chip-size);
  color: var(--text-tertiary);
  cursor: pointer;
  user-select: none;
  background: transparent;
  border: none;
  text-align: left;
```

#### 4c: the "#" before a tag

Replace:

```css
.tagShapeDot {
  width: var(--space-2);
  height: var(--space-2);
  border-radius: var(--radius-full);
  display: inline-block;
  background-color: var(--text-tertiary);
}
```

With:

```css
.hashIcon {
  width: var(--detail-hash-size);
  height: var(--detail-hash-size);
  margin-right: var(--space-px);
  vertical-align: -1px;
}
```

### Step 5: the properties' code

All of this step is in `src/renderer/features/tasks/DetailPanel.tsx`.

#### 5a: an import that is no longer used

Replace:

```tsx
import { getTagShapeClass } from '@shared/utils/tag-shape.js';
import { capitalizeFirstLetter } from '@shared/utils/index.js';
```

With:

```tsx
import { capitalizeFirstLetter } from '@shared/utils/index.js';
```

#### 5b: short names for the priorities

Replace:

```tsx
const PRIORITY_CONFIG = [
  { value: 0, label: 'None (P0)', color: 'var(--text-tertiary)' },
  { value: 1, label: 'Low (P1)', color: 'var(--priority-low)' },
  { value: 2, label: 'Medium (P2)', color: 'var(--priority-medium)' },
  { value: 3, label: 'High (P3)', color: 'var(--priority-high)' },
  { value: 4, label: 'Critical (P4)', color: 'var(--priority-critical)' },
] as const;
```

With:

```tsx
const PRIORITY_CONFIG = [
  { value: 0, label: 'None (P0)', short: 'Priority', color: 'var(--text-tertiary)' },
  { value: 1, label: 'Low (P1)', short: 'Low', color: 'var(--priority-low)' },
  { value: 2, label: 'Medium (P2)', short: 'Medium', color: 'var(--priority-medium)' },
  { value: 3, label: 'High (P3)', short: 'High', color: 'var(--priority-high)' },
  { value: 4, label: 'Critical (P4)', short: 'Critical', color: 'var(--priority-critical)' },
] as const;
```

#### 5c: the "#" in place of the tag icon

Replace:

```tsx
function TagIconSvg() {
  return (
    <svg className={styles.labelIcon} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M20.59 13.41l-7.17 7.17a2 2 0 0 1-2.83 0L2 12V2h10l8.59 8.59a2 2 0 0 1 0 2.82z" />
      <line x1="7" y1="7" x2="7.01" y2="7" />
    </svg>
  );
}
```

With:

```tsx
/** The "#" before a tag's name, in the tag's own colour. */
function HashIconSvg({ color }: { color?: string | null }) {
  return (
    <svg className={styles.hashIcon} viewBox="0 0 24 24" fill="none" stroke="currentColor" color={color ?? undefined} strokeWidth="3" strokeLinecap="round" aria-hidden="true">
      <line x1="5" y1="9" x2="20" y2="9" />
      <line x1="4" y1="15" x2="19" y2="15" />
      <line x1="10" y1="4" x2="8" y2="20" />
      <line x1="16" y1="4" x2="14" y2="20" />
    </svg>
  );
}
```

#### 5d: take "When" out of its old place

Replace:

```tsx
          {/* When Row (Always) */}
          <div
            className={`${styles.propertyRow} ${styles.propertyRowTrigger}`}
            onClick={(e) => {
              const rect = e.currentTarget.getBoundingClientRect();
              setDatePickerPos({ x: Math.max(10, rect.left), y: rect.bottom + 6 });
              setIsDatePickerOpen(true);
            }}
            role="button"
            tabIndex={0}
            aria-label="When"
          >
            <div className={styles.propertyLabel}>
              <CalendarIconSvg />
              <span>When</span>
            </div>
            <div className={styles.propertyValue}>
              {currentTask.bucket ? (
                <span className={styles.propertyValue}>
                  {currentTask.bucket === 'anytime' ? 'Anytime' : 'Someday'}
                </span>
              ) : dueDateInfo ? (
                <span
                  className={`${styles.propertyValue} ${
                    dueDateInfo.isOverdue ? styles.valueOverdue : ''
                  }`}
                >
                  {dueDateInfo.label}
                </span>
              ) : (
                <span className={`${styles.propertyValue} ${styles.valueEmpty}`}>
                  Set date
                </span>
              )}
            </div>
          </div>

          {/* Reminders Row (Always) */}
          <div className={styles.propertyRow}>
```

With:

```tsx
          {/* Reminders Row (Always) */}
          <div
            className={`${styles.propertyRow} ${reminders.length === 0 ? styles.unsetRow : ''}`}
          >
```

#### 5e: put "When" first

Replace:

```tsx
          {/* Priority Row (Always) */}
```

With:

```tsx
          {/* When Row (Always) */}
          <div
            className={`${styles.propertyRow} ${styles.propertyRowTrigger} ${
              !currentTask.bucket && !dueDateInfo ? styles.unsetRow : ''
            }`}
            onClick={(e) => {
              const rect = e.currentTarget.getBoundingClientRect();
              setDatePickerPos({ x: Math.max(10, rect.left), y: rect.bottom + 6 });
              setIsDatePickerOpen(true);
            }}
            role="button"
            tabIndex={0}
            aria-label="When"
          >
            <div className={styles.propertyLabel}>
              <CalendarIconSvg />
              <span>When</span>
            </div>
            <div className={styles.propertyValue}>
              {currentTask.bucket ? (
                <span className={styles.propertyValue}>
                  {currentTask.bucket === 'anytime' ? 'Anytime' : 'Someday'}
                </span>
              ) : dueDateInfo ? (
                <span
                  className={`${styles.propertyValue} ${
                    dueDateInfo.isOverdue ? styles.valueOverdue : ''
                  }`}
                >
                  {dueDateInfo.label}
                </span>
              ) : (
                <span className={`${styles.propertyValue} ${styles.valueEmpty}`}>
                  When
                </span>
              )}
            </div>
          </div>

          {/* Priority Row (Always) */}
```

#### 5f: the priority

Replace:

```tsx
              <div
                className={`${styles.propertyRow} ${styles.propertyRowTrigger}`}
                role="button"
                tabIndex={0}
                aria-label="Priority"
              >
                <div className={styles.propertyLabel}>
                  <FlagIconSvg />
                  <span>Priority</span>
                </div>
                <div className={styles.propertyValue}>
                  <span
                    className={`${styles.priorityDot} ${styles['priorityDot' + currentTask.priority]} ${
                      currentTask.priority === 4 ? styles.priorityCriticalPulse : ''
                    }`}
                  />
                  <span>{currentPriorityConfig.label}</span>
                </div>
              </div>
```

With:

```tsx
              <div
                className={`${styles.propertyRow} ${styles.propertyRowTrigger} ${
                  currentTask.priority === 0 ? styles.unsetRow : styles['priorityRow' + currentTask.priority]
                }`}
                role="button"
                tabIndex={0}
                aria-label="Priority"
              >
                <div className={styles.propertyLabel}>
                  <FlagIconSvg />
                  <span>Priority</span>
                </div>
                <div className={styles.propertyValue}>
                  <span className={currentTask.priority === 0 ? styles.valueEmpty : undefined}>
                    {currentPriorityConfig.short}
                  </span>
                </div>
              </div>
```

#### 5g: the reminder button

Replace:

```tsx
                    <button type="button" className={styles.addChipBtn} aria-label="Add reminder">
                      + Add
                    </button>
```

With:

```tsx
                    <button type="button" className={styles.addChipBtn} aria-label="Add reminder">
                      {reminders.length === 0 ? 'Reminder' : '+'}
                    </button>
```

#### 5h: the tags

Replace:

```tsx
          {/* Tags Row (Always) */}
          <div className={styles.propertyRow}>
            <div className={styles.propertyLabel}>
              <TagIconSvg />
              <span>Tags</span>
            </div>
            <div className={styles.propertyValue}>
              <div className={styles.chipsContainer}>
                {taskTags.map((tag) => (
                  <span key={tag.id} className={`${styles.chip} ${styles.chipEnter}`}>
                    <span
                      className={`${getTagShapeClass(tag.id || tag.name)} ${styles.tagShapeDot}`}
                      aria-hidden="true"
                    />
                    <span className={styles.chipText}>#{tag.name}</span>
                    <button
                      type="button"
                      className={styles.chipRemoveBtn}
                      onClick={() => removeTagFromTask(currentTask.id, tag.id)}
                      aria-label={`Remove tag ${tag.name}`}
                    >
                      ×
                    </button>
                  </span>
                ))}
                <button
                  type="button"
                  className={styles.addChipBtn}
                  onClick={() => setIsTagPickerOpen(true)}
                  aria-label="Add tag"
                >
                  + Tag
                </button>
              </div>
            </div>
          </div>
```

With:

```tsx
          {/* Tags Row (Always): each tag takes its own place among the properties */}
          <div className={styles.tagsRow}>
            {taskTags.map((tag) => (
              <span key={tag.id} className={`${styles.chip} ${styles.chipEnter}`}>
                <span className={styles.chipText}>
                  <HashIconSvg color={tag.color} />
                  {tag.name}
                </span>
                <button
                  type="button"
                  className={styles.chipRemoveBtn}
                  onClick={() => removeTagFromTask(currentTask.id, tag.id)}
                  aria-label={`Remove tag ${tag.name}`}
                >
                  ×
                </button>
              </span>
            ))}
            <button
              type="button"
              className={styles.addChipBtn}
              onClick={() => setIsTagPickerOpen(true)}
              aria-label="Add tag"
            >
              {taskTags.length === 0 ? (
                <>
                  <HashIconSvg />
                  Tag
                </>
              ) : (
                '+'
              )}
            </button>
          </div>
```

#### 5i: a group of the person's own keeps its name

Replace:

```tsx
                <div
                  className={`${styles.propertyRow} ${styles.propertyRowTrigger}`}
                  role="button"
                  tabIndex={0}
                  aria-label={activeCustomGroup.name}
                >
```

With:

```tsx
                <div
                  className={`${styles.propertyRow} ${styles.propertyRowTrigger} ${styles.namedRow}`}
                  role="button"
                  tabIndex={0}
                  aria-label={activeCustomGroup.name}
                >
```

### Step 6: take the "after" pictures

```powershell
npm run build
```

```powershell
node scripts/rebuild/shot-screens.cjs p18-after task-detail
```

Expected: the same lines as step 1, ending `2 pictures in docs\rebuild\shots\screens\p18-after`.

## Common mistakes to avoid

- Writing "Due date" in place of "When".
- Leaving the old "When" block where it was, so that it shows twice. Step 5d takes it out and step 5e puts it back first.
- Giving the "#" its colour with `style`. It uses the `color` of the SVG, as in step 5c.
- Changing the pop-ups, the subtasks or the notes. They are later plans.
- Editing an existing test, or changing the new one to fit the code.
- Running `npm run dev` to look at the result. It opens the owner's real tasks. Use only the screenshot script.

## Done when

| Check | Expected |
|---|---|
| `git status --short -uall -- src tests` | Exactly four lines: three files marked `M` and the new test marked `??` |
| `git diff --numstat -- src` | `162  35` DetailPanel.module.css, `90  87` DetailPanel.tsx, `6  0` tokens.css. Other numbers mean a step was not copied exactly |
| `npm run build` | Finishes without errors |
| `npm test -- --exclude ".claude/**" --exclude "**/node_modules/**"` | All pass: 211 files and 1796 tests. If any test fails, run the command a second time and report the failing test's name and both results. Do not change a test |
| `npm run lint` | The command **ends with an error, and that is expected**: 9 errors and 59 warnings existed before this plan. The numbers must not be higher. Fix none of them |
| Compare `task-detail-light.png` in `p18-after` with `p18-before` and `properties-light.png` | Under the title's line the properties stand side by side: a calendar with "Today", a red filled flag with "Critical", a bell with a grey "Reminder", and "#work" and "#deep-work" with coloured "#" marks, then a grey "+"; no property names down the left and no shapes before the tags. "Add property" is on its own line, with a thin line under it. The subtasks and notes below look as before, only higher up |
| Open `task-detail-dark.png` in `p18-after` | The same on dark grey; every property can be read |
