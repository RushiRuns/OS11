# Plan 20: the pop-ups in the task details

Follow `AGENTS.md` at the project root.

## Goal

Give the priority pop-up, the "Add property" menu and the reminder pop-up the design's look.

This changes how they look only. Choosing in them does what it did before.

## Design

All in `docs/rebuild/designs/20-details-menus/`.

| Picture | What it shows |
|---|---|
| `priority-light.png` and `priority-dark.png` | The priority pop-up |
| `property-light.png` | The "Add property" menu |
| `reminder-light.png` | The reminder pop-up |

Match the **pop-up itself**: its white (or dark grey) box with a thin edge and round corners, the height of its lines, their icons, the grey behind the chosen or pointed-at line, the thin line inside the reminder pop-up, and its stacked date, time and blue button.

Where the app must differ from the pictures:

- The "Add property" menu keeps **our list and names** ("Repeat", "Key Result", "Waiting For", "Habit", "Depends On", "Attachments"). The picture's "Tag" line and its other spellings are not added.
- The priorities read "None", "Low", "Medium", "High" and "Critical", as in the picture.
- The date and time in the reminder pop-up stay the browser's own fields, so what is inside them looks as before.
- "1 hour before" and "1 day before" keep their words and do what they did.
- The reminder pop-up stays a little clear of the window's edge.

Not part of this plan: the date pop-up, the tag pop-up, "Repeat", "Key Result", and menus outside the task details.

## Files you may edit

1. `src/renderer/styles/tokens.css`
2. `src/renderer/features/tasks/DetailPanel.module.css`
3. `src/renderer/features/tasks/DetailPanel.tsx`
4. `tests/unit/details-panel-menus.test.ts` (new)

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
node scripts/rebuild/shot-screens.cjs p20-before task-detail
```

Expected: a line `saved task-detail`, then `2 pictures in docs\rebuild\shots\screens\p20-before`.

A see-through copy of the app runs for a few minutes and closes by itself. Only its tray icon shows. Do not click it. If a line starts `FAILED`, run the command once more and report both results. If it is still running after eight minutes, stop and tell the owner.

### Step 2: create the test

Create `tests/unit/details-panel-menus.test.ts` with exactly this content. It describes what the pop-ups must draw. Do not change it later.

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

describe('The pop-ups in the task details', () => {
  const css = read('features/tasks/DetailPanel.module.css');
  const tsx = read('features/tasks/DetailPanel.tsx');

  it('are a plain box with a thin edge, with one height of line', () => {
    expect(rule(css, '.glassContent')).toContain('background: var(--surface-overlay)');
    expect(rule(css, '.glassContent')).toContain('border: var(--space-px) solid var(--border-default)');
    expect(rule(css, '.glassContent')).not.toContain('backdrop-filter');
    expect(rule(css, '.glassContent:has(.glassItem)')).toContain('min-width: var(--detail-menu-width)');
    expect(rule(css, '.glassItem')).toContain('height: var(--detail-menu-item)');
    expect(css).toContain(".glassItem[aria-selected='true'] {");
  });

  it('show each priority as a flag and a short name', () => {
    expect(tsx).toContain("{opt.value === 0 ? 'None' : opt.short}");
    expect(tsx).not.toContain('styles.priorityDot');
  });

  it('set out the reminder pop-up as the design does', () => {
    expect(tsx.match(/<ClockIconSvg \/>/g)).toHaveLength(2);
    expect(tsx).toContain('<div className={styles.menuRule} role="separator" />');
    expect(tsx).toMatch(/>\s*Add reminder\s*<\/button>/);
    expect(rule(css, '.reminderInputsRow')).toContain('flex-direction: column');
    expect(tsx).toContain('collisionPadding={8}');
  });

  it('take their sizes from tokens that exist', () => {
    const tokens = read('styles/tokens.css');
    const used = css.match(/var\(--detail-menu-[a-z-]+\)/g) ?? [];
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
  --detail-subtasks-lift: -10px;    /* takes back part of the room between the panel's blocks */
```

With:

```css
  --detail-subtasks-lift: -10px;    /* takes back part of the room between the panel's blocks */
  --detail-menu-width: 196px;       /* the panel's lists of choices */
  --detail-menu-wide: 218px;        /* inside the reminder pop-up */
  --detail-menu-radius: 10px;
  --detail-menu-padding: 6px;
  --detail-menu-item: 34px;
  --detail-menu-item-padding: 9px;
  --detail-menu-gap: 10px;
  --detail-menu-field: 32px;
  --detail-menu-inset: 3px;
```

### Step 4: the styles

All of this step is in `src/renderer/features/tasks/DetailPanel.module.css`.

#### 4a: the reminder pop-up

Replace:

```css
/* Reminder Popover & Add Button */
.reminderPopoverBody {
  display: flex;
  flex-direction: column;
  gap: var(--space-2);
  padding: var(--space-2);
  width: var(--width-profile-menu);
}

.reminderInputsRow {
  display: flex;
  gap: var(--space-1-5);
}

.reminderInput {
  flex: 1;
  min-width: 0;
  height: var(--space-8);
  border-radius: var(--radius-md);
  border: var(--space-px) solid var(--border-subtle);
  background: var(--surface-base);
  color: var(--text-primary);
  font-size: var(--text-sm);
  padding-inline: var(--space-2);
  outline: none;
}

.reminderAddBtn {
  background: var(--accent);
  color: var(--text-on-accent);
  border-radius: var(--radius-md);
  height: var(--space-8);
  padding-inline: var(--space-3);
  font-size: var(--text-sm);
  font-weight: var(--weight-medium);
  border: none;
  cursor: pointer;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  transition:
    opacity var(--transition-fast),
    transform var(--transition-fast);
}

.reminderAddBtn:hover {
  opacity: 0.92;
}

.reminderAddBtn:active {
  transform: scale(0.98);
}
```

With:

```css
/* Reminder Popover & Add Button */
.reminderPopoverBody {
  display: flex;
  flex-direction: column;
  width: var(--detail-menu-wide);
}

.menuRule {
  height: var(--space-px);
  margin: var(--space-1-5) var(--detail-menu-inset);
  background: var(--border-default);
}

.reminderInputsRow {
  display: flex;
  flex-direction: column;
  gap: var(--detail-menu-padding);
  padding: 0 var(--detail-menu-inset) var(--detail-menu-padding);
}

.reminderInput {
  box-sizing: border-box;
  width: 100%;
  height: var(--detail-menu-field);
  border-radius: var(--detail-chip-radius);
  border: var(--space-px) solid var(--border-subtle);
  background: transparent;
  color: var(--text-primary);
  font-family: inherit;
  font-size: var(--detail-chip-size);
  padding-inline: var(--detail-menu-item-padding);
}

.reminderInput:focus-visible {
  border-color: var(--accent);
}

.reminderAddBtn {
  height: var(--detail-menu-field);
  margin: 0 var(--detail-menu-inset) var(--detail-menu-inset);
  border: none;
  border-radius: var(--detail-chip-radius);
  background: var(--accent);
  color: var(--text-on-accent);
  font-family: inherit;
  font-size: var(--detail-chip-size);
  font-weight: var(--weight-semibold);
  cursor: pointer;
  transition:
    opacity var(--transition-fast),
    transform var(--transition-fast);
}

.reminderAddBtn:hover {
  opacity: 0.92;
}

.reminderAddBtn:active {
  transform: scale(0.98);
}
```

#### 4b: the pop-ups and their lines

Replace:

```css
/* Radix Glass Popover and Menu styling */
.glassContent {
  background: var(--surface-glass);
  border: var(--space-px) solid var(--border-glass);
  backdrop-filter: blur(var(--blur-glass));
  -webkit-backdrop-filter: blur(var(--blur-glass));
  box-shadow: var(--shadow-popover-glass);
  border-radius: var(--radius-md);
  padding: var(--space-1);
  z-index: 100;
  outline: none;
  box-sizing: border-box;
}

.glassItem {
  height: var(--height-profile-menu-item);
  border-radius: var(--radius-profile-menu-item);
  display: flex;
  align-items: center;
  gap: var(--space-2);
  padding-inline: var(--space-2);
  font-size: var(--text-sm);
  color: var(--text-primary);
  cursor: pointer;
  outline: none;
  user-select: none;
  transition: background-color var(--motion-menu-hover);
}

.glassItem:hover,
.glassItem[data-highlighted] {
  background: var(--surface-profile-menu-hover);
}

.glassItemCheck {
  margin-left: auto;
  color: var(--accent);
  animation: springPop var(--motion-default) var(--ease-spring);
}
```

With:

```css
/* The panel's pop-ups and menus */
.glassContent {
  background: var(--surface-overlay);
  border: var(--space-px) solid var(--border-default);
  box-shadow: var(--shadow-popover-glass);
  border-radius: var(--detail-menu-radius);
  padding: var(--detail-menu-padding);
  z-index: 100;
  outline: none;
  box-sizing: border-box;
}

/* A list of choices has one width; the small note on the close button does not */
.glassContent:has(.glassItem) {
  min-width: var(--detail-menu-width);
}

.glassItem {
  height: var(--detail-menu-item);
  border-radius: var(--detail-chip-radius);
  display: flex;
  align-items: center;
  gap: var(--detail-menu-gap);
  padding-inline: var(--detail-menu-item-padding);
  font-size: var(--detail-sub-size);
  color: var(--text-primary);
  white-space: nowrap;
  cursor: pointer;
  outline: none;
  user-select: none;
  transition: background-color var(--motion-menu-hover);
}

.glassItem:hover,
.glassItem[data-highlighted],
.glassItem[aria-selected='true'] {
  background: var(--surface-hover);
}

.glassItem > span:first-child {
  display: inline-flex;
}

.glassItemCheck {
  margin-left: auto;
  color: var(--text-secondary);
  animation: springPop var(--motion-default) var(--ease-spring);
}

.menuIcon {
  color: var(--text-secondary);
}
```

### Step 5: the code

All of this step is in `src/renderer/features/tasks/DetailPanel.tsx`.

#### 5a: a clock icon

Replace:

```tsx
function BellIconSvg() {
```

With:

```tsx
function ClockIconSvg() {
  return (
    <svg className={styles.labelIcon} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <circle cx="12" cy="12" r="9" />
      <polyline points="12 7 12 12 15 14" />
    </svg>
  );
}

function BellIconSvg() {
```

#### 5b: flags and short names for the priorities

Replace:

```tsx
                    <span
                      className={`${styles.priorityDot} ${styles['priorityDot' + opt.value]}`}
                    />
                    <span>{opt.label}</span>
```

With:

```tsx
                    <span className={opt.value === 0 ? styles.menuIcon : styles['priorityRow' + opt.value]}>
                      <FlagIconSvg />
                    </span>
                    <span>{opt.value === 0 ? 'None' : opt.short}</span>
```

#### 5c: a clock before "1 hour before"

Replace:

```tsx
                          <span>1 hour before</span>
```

With:

```tsx
                          <ClockIconSvg />
                          <span>1 hour before</span>
```

#### 5d: a clock before "1 day before"

Replace:

```tsx
                          <span>1 day before</span>
```

With:

```tsx
                          <ClockIconSvg />
                          <span>1 day before</span>
```

#### 5e: a line before the date and time

Replace:

```tsx
                        <div className={styles.reminderInputsRow}>
```

With:

```tsx
                        <div className={styles.menuRule} role="separator" />

                        <div className={styles.reminderInputsRow}>
```

#### 5f: what the reminder button says

Replace:

```tsx
                          Add
                        </button>
```

With:

```tsx
                          Add reminder
                        </button>
```

#### 5g: the reminder pop-up keeps clear of the window's edge

Replace:

```tsx
                    <RadixPopover.Content
                      className={styles.glassContent}
                      align="start"
                      side="bottom"
                      sideOffset={4}
                    >
                      <div className={styles.reminderPopoverBody}>
```

With:

```tsx
                    <RadixPopover.Content
                      className={styles.glassContent}
                      align="start"
                      side="bottom"
                      sideOffset={4}
                      collisionPadding={8}
                    >
                      <div className={styles.reminderPopoverBody}>
```

### Step 6: take the "after" pictures

```powershell
npm run build
```

```powershell
node scripts/rebuild/shot-screens.cjs p20-after task-detail
```

Expected: the same lines as step 1, ending `2 pictures in docs\rebuild\shots\screens\p20-after`.

The pictures show the panel with no pop-up open, so they cannot show this plan's change. They only show that nothing else moved. The pop-ups are checked at review.

## Common mistakes to avoid

- Adding a "Tag" line to "Add property", or renaming its lines.
- Changing the date pop-up, the tag pop-up or the menus of other screens.
- Replacing the browser's date and time fields with other fields.
- Changing what "1 hour before" or "1 day before" does.
- Editing an existing test, or changing the new one to fit the code.
- Running `npm run dev` to look at the result. It opens the owner's real tasks. Use only the screenshot script.

## Done when

| Check | Expected |
|---|---|
| `git status --short -uall -- src tests` | Exactly four lines: three files marked `M` and the new test marked `??` |
| `git diff --numstat -- src` | `57  36` DetailPanel.module.css, `19  5` DetailPanel.tsx, `9  0` tokens.css. Other numbers mean a step was not copied exactly |
| `npm run build` | Finishes without errors |
| `npm test -- --exclude ".claude/**" --exclude "**/node_modules/**"` | All pass: 213 files and 1804 tests. If any test fails, run the command a second time and report the failing test's name and both results. Do not change a test |
| `npm run lint` | The command **ends with an error, and that is expected**: 9 errors and 59 warnings existed before this plan. The numbers must not be higher. Fix none of them |
| Compare `task-detail-light.png` and `task-detail-dark.png` in `p20-after` with `p20-before` | The same. The small shapes of tags elsewhere are picked at random on every run |
