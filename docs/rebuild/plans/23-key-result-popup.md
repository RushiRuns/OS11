# Plan 23: the "Key Result" pop-up

Follow `AGENTS.md` at the project root.

## Goal

Give the "Key Result" pop-up the design's look. It opens from the task details and from the New project dialog, and gets the new look in both.

It also fixes two faults:

- In the New project dialog the pop-up opens **behind** the dialog, so no key result can be chosen.
- In the task details, choosing "Key Result" under "Add property" adds the button but does not open the pop-up, and the next `Esc` does nothing.

## Design

All in `docs/rebuild/designs/23-key-result-popup/`.

| Picture | What it shows |
|---|---|
| `details-light.png` and `details-dark.png` | The pop-up under "Key Result" in the task details |
| `details-none-found-light.png` and `details-none-found-dark.png` | The same when the search finds nothing |
| `new-project-light.png` | The pop-up in the New project dialog |

Match only the **pop-up**: the search line, "None", then each goal's name over its key results, with a tick before the chosen line and the kind on the right.

Where the app must differ from the pictures:

- The button in the task details keeps showing the **goal's name and the key result**.
- The New project dialog keeps its look. Only its pop-up changes.

Not part of this plan: the "Repeat" window, the New project dialog and the Goals screens.

## Files you may edit

1. `src/renderer/styles/tokens.css`
2. `src/renderer/features/goals/KeyResultPickerPopover.module.css`
3. `src/renderer/features/goals/KeyResultPickerPopover.tsx`
4. `src/renderer/components/Popover/Popover.tsx`
5. `src/renderer/features/tasks/DetailPanel.tsx`
6. `tests/unit/key-result-picker-look.test.tsx` (new)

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
node scripts/rebuild/shot-screens.cjs p23-before task-detail
```

Expected: a line `saved task-detail`, then `2 pictures in docs\rebuild\shots\screens\p23-before`.

A see-through copy of the app runs for a few minutes and closes by itself. Only its tray icon shows. Do not click it. If a line starts `FAILED`, run the command once more and report both results. If it is still running after eight minutes, stop and tell the owner.

### Step 2: create the test

Create `tests/unit/key-result-picker-look.test.tsx` with exactly this content. It describes what the pop-up must do. Do not change it later.

```tsx
import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import path from 'node:path';

const read = (file: string): string =>
  readFileSync(path.resolve(process.cwd(), 'src/renderer', file), 'utf8');

const code = read('features/goals/KeyResultPickerPopover.tsx');
const css = read('features/goals/KeyResultPickerPopover.module.css');

describe('The "Key Result" pop-up', () => {
  it('uses the design\'s words', () => {
    expect(code).toContain('placeholder="Search key results"');
    expect(code).toContain('<span className={styles.krTitle}>None</span>');
    expect(code).toContain("return 'Number';");
    expect(code).toContain('`${keyResult.target_value} a week`');
    expect(code).not.toContain('Clear key result');
  });

  it('marks the chosen line with a tick', () => {
    expect(code.match(/aria-pressed=/g)).toHaveLength(2);
    expect(code).toContain('{chosen && <polyline points="20 6 9 17 4 12" />}');
  });

  it('shows above the New project dialog and keeps off the window edge', () => {
    expect(css).toContain('z-index: calc(var(--z-modal) + 2);');
    expect(code).toContain('collisionPadding={8}');
    expect(read('components/Popover/Popover.tsx')).toContain('collisionPadding={collisionPadding}');
  });

  it('opens by itself after "Add property"', () => {
    const panel = read('features/tasks/DetailPanel.tsx');
    expect(panel).toContain('open={isKeyResultPopoverOpen}');
    expect(panel).toContain('onOpenChange={setIsKeyResultPopoverOpen}');
  });

  it('is a plain box drawn with tokens that exist', () => {
    expect(css).toContain('width: var(--kr-picker-width);');
    expect(css).toContain('background: var(--surface-overlay);');
    expect(css).not.toContain('!important');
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
  --date-picker-day-width: 30px;
```

With:

```css
  --date-picker-day-width: 30px;
  --kr-picker-width: 320px;         /* the list of key results */
  --kr-picker-height: 380px;
```

### Step 4: the pop-up's styles

Overwrite `src/renderer/features/goals/KeyResultPickerPopover.module.css` with exactly this content. Remove everything that was in the file before.

```css
/* The list of key results, in the task details and in the New project dialog */
.popoverContent {
  display: flex;
  flex-direction: column;
  box-sizing: border-box;
  width: var(--kr-picker-width);
  max-height: min(var(--kr-picker-height), 46vh);
  padding: var(--detail-menu-padding);
  overflow: hidden;
  background: var(--surface-overlay);
  border: var(--space-px) solid var(--border-default);
  border-radius: var(--detail-menu-radius);
  box-shadow: var(--shadow-popover-glass);
  color: var(--text-primary);
  /* Above the New project dialog, which it opens inside */
  z-index: calc(var(--z-modal) + 2);
}

.searchWrapper {
  display: flex;
  flex-shrink: 0;
  align-items: center;
  gap: var(--space-2);
  height: var(--detail-menu-field);
  margin-bottom: var(--space-1);
  padding: 0 var(--detail-menu-item-padding);
  border-radius: var(--detail-chip-radius);
  background: var(--surface-hover);
  color: var(--text-tertiary);
}

.searchIcon {
  width: var(--size-icon);
  height: var(--size-icon);
  flex-shrink: 0;
}

.searchInput {
  flex: 1;
  min-width: 0;
  background: transparent;
  border: none;
  outline: none;
  font-family: inherit;
  font-size: var(--detail-chip-size);
  color: var(--text-primary);
}

.searchInput::placeholder {
  color: var(--text-tertiary);
}

.listArea {
  display: flex;
  flex-direction: column;
  min-height: 0;
  overflow-y: auto;
}

.group {
  display: flex;
  flex-direction: column;
  flex-shrink: 0;
}

/* The goal a key result belongs to */
.groupHeader {
  padding: var(--space-2) var(--detail-menu-item-padding) var(--space-0-5);
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  font-size: var(--text-xs);
  font-weight: var(--weight-semibold);
  color: var(--text-tertiary);
}

.option {
  display: flex;
  flex-shrink: 0;
  align-items: center;
  gap: var(--detail-menu-gap);
  width: 100%;
  height: var(--detail-menu-item);
  padding: 0 var(--detail-menu-item-padding);
  background: transparent;
  border: none;
  border-radius: var(--detail-chip-radius);
  font-family: inherit;
  font-size: var(--detail-sub-size);
  color: var(--text-primary);
  text-align: left;
  cursor: pointer;
}

.option:hover {
  background: var(--surface-hover);
}

/* The tick, or the room it would take */
.mark {
  width: var(--size-icon);
  height: var(--size-icon);
  flex-shrink: 0;
  color: var(--text-secondary);
}

.krTitle {
  flex: 1;
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.kind {
  flex-shrink: 0;
  font-size: var(--text-sm);
  color: var(--text-tertiary);
}

.emptyState {
  padding: var(--space-4);
  text-align: center;
  font-size: var(--text-sm);
  color: var(--text-tertiary);
}
```

### Step 5: the pop-up's code

Overwrite `src/renderer/features/goals/KeyResultPickerPopover.tsx` with exactly this content. Remove everything that was in the file before.

```tsx
import React, { useState, useEffect, useMemo } from 'react';
import { Popover } from '../../components/Popover/Popover.js';
import { useOkrStore } from '../../stores/okrStore.js';
import type { KeyResult, Objective } from '@shared/types/index.js';
import styles from './KeyResultPickerPopover.module.css';

export interface KeyResultPickerPopoverProps {
  value?: string | null;
  onChange: (keyResultId: string | null) => void;
  trigger: React.ReactNode;
  align?: 'start' | 'center' | 'end';
  side?: 'top' | 'right' | 'bottom' | 'left';
  /** Give both to open and close it from outside */
  open?: boolean;
  onOpenChange?: (open: boolean) => void;
}

const kindLabel = (keyResult: KeyResult): string => {
  if (keyResult.kind === 'metric') return 'Number';
  if (keyResult.kind === 'habit') return `${keyResult.target_value} a week`;
  return 'Work';
};

const Mark: React.FC<{ chosen: boolean }> = ({ chosen }) => (
  <svg
    className={styles.mark}
    viewBox="0 0 24 24"
    fill="none"
    stroke="currentColor"
    strokeWidth="2"
    strokeLinecap="round"
    strokeLinejoin="round"
    aria-hidden="true"
  >
    {chosen && <polyline points="20 6 9 17 4 12" />}
  </svg>
);

export const KeyResultPickerPopover: React.FC<KeyResultPickerPopoverProps> = ({
  value,
  onChange,
  trigger,
  align = 'start',
  side = 'bottom',
  open: openFromOutside,
  onOpenChange,
}) => {
  const [ownOpen, setOwnOpen] = useState(false);
  const open = openFromOutside ?? ownOpen;
  const setOpen = onOpenChange ?? setOwnOpen;
  const [query, setQuery] = useState('');

  const loadAll = useOkrStore((s) => s.loadAll);
  const objectivesById = useOkrStore((s) => s.objectivesById);
  const keyResultsById = useOkrStore((s) => s.keyResultsById);

  useEffect(() => {
    if (open) {
      loadAll().catch(() => {});
    }
  }, [open, loadAll]);

  const activeObjectives = useMemo(() => {
    return Object.values(objectivesById).filter((obj) => obj.status === 'active');
  }, [objectivesById]);

  const grouped = useMemo(() => {
    const q = query.trim().toLowerCase();
    const result: Array<{ objective: Objective; keyResults: KeyResult[] }> = [];

    for (const obj of activeObjectives) {
      const allKrs = Object.values(keyResultsById).filter(
        (kr) => kr.objective_id === obj.id
      );

      const matchingKrs = allKrs.filter((kr) => {
        if (!q) return true;
        return (
          kr.title.toLowerCase().includes(q) ||
          obj.title.toLowerCase().includes(q)
        );
      });

      if (matchingKrs.length > 0) {
        result.push({ objective: obj, keyResults: matchingKrs });
      }
    }

    return result;
  }, [activeObjectives, keyResultsById, query]);

  const handleSelect = (krId: string | null) => {
    onChange(krId);
    setOpen(false);
  };

  return (
    <Popover
      trigger={trigger}
      open={open}
      onOpenChange={setOpen}
      align={align}
      side={side}
      variant="glass"
      collisionPadding={8}
      className={styles.popoverContent}
    >
      <div className={styles.searchWrapper}>
        <svg
          className={styles.searchIcon}
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="2"
          strokeLinecap="round"
          strokeLinejoin="round"
          aria-hidden="true"
        >
          <circle cx="11" cy="11" r="7" />
          <line x1="20" y1="20" x2="16.5" y2="16.5" />
        </svg>
        <input
          type="text"
          className={styles.searchInput}
          placeholder="Search key results"
          aria-label="Search key results"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          autoFocus
        />
      </div>

      <div className={styles.listArea}>
        <button
          type="button"
          className={styles.option}
          aria-pressed={!value}
          onClick={() => handleSelect(null)}
        >
          <Mark chosen={!value} />
          <span className={styles.krTitle}>None</span>
        </button>

        {grouped.length === 0 ? (
          <div className={styles.emptyState}>No key results found</div>
        ) : (
          grouped.map(({ objective, keyResults }) => (
            <div key={objective.id} className={styles.group}>
              <div className={styles.groupHeader}>{objective.title}</div>
              {keyResults.map((kr) => (
                <button
                  key={kr.id}
                  type="button"
                  className={styles.option}
                  aria-pressed={value === kr.id}
                  onClick={() => handleSelect(kr.id)}
                >
                  <Mark chosen={value === kr.id} />
                  <span className={styles.krTitle}>{kr.title}</span>
                  <span className={styles.kind}>{kindLabel(kr)}</span>
                </button>
              ))}
            </div>
          ))
        )}
      </div>
    </Popover>
  );
};

export default KeyResultPickerPopover;
```

### Step 6: let a pop-up keep off the window edge

All of this step is in `src/renderer/components/Popover/Popover.tsx`.

#### 6a: the new choice

Replace:

```tsx
  sideOffset?: number;
```

With:

```tsx
  sideOffset?: number;
  collisionPadding?: number;
```

#### 6b: take it in

Replace:

```tsx
  sideOffset = 6,
```

With:

```tsx
  sideOffset = 6,
  collisionPadding,
```

#### 6c: pass it on

Replace:

```tsx
          sideOffset={sideOffset}
```

With:

```tsx
          sideOffset={sideOffset}
          collisionPadding={collisionPadding}
```

### Step 7: open it after "Add property"

All of this step is in `src/renderer/features/tasks/DetailPanel.tsx`.

Replace:

```tsx
                  await updateTask({ id: currentTask.id, key_result_id: krId });
                }}
```

With:

```tsx
                  await updateTask({ id: currentTask.id, key_result_id: krId });
                }}
                open={isKeyResultPopoverOpen}
                onOpenChange={setIsKeyResultPopoverOpen}
```

### Step 8: take the "after" pictures

```powershell
npm run build
```

```powershell
node scripts/rebuild/shot-screens.cjs p23-after task-detail
```

Expected: the same lines as step 1, ending `2 pictures in docs\rebuild\shots\screens\p23-after`.

The pictures show no pop-up, so they cannot show this plan's change. They only show that nothing else moved. The pop-up is checked at review.

## Common mistakes to avoid

- Changing which goals and key results are listed, or how the search finds them.
- Keeping parts of the old pop-up files. Steps 4 and 5 replace all of each.
- Adding the two new lines of step 7 anywhere else in `DetailPanel.tsx`.
- Editing an existing test, or changing the new one to fit the code.
- Running `npm run dev` to look at the result. It opens the owner's real tasks. Use only the screenshot script.

## Done when

| Check | Expected |
|---|---|
| `git status --short -uall -- src tests` | Exactly six lines: five files marked `M` and the new test marked `??` |
| `git diff --numstat -- src` | `3  0` Popover.tsx, `60  85` KeyResultPickerPopover.module.css, `54  55` KeyResultPickerPopover.tsx, `2  0` DetailPanel.tsx, `2  0` tokens.css. Other numbers mean a step was not copied exactly |
| `npm run build` | Finishes without errors |
| `npm test -- --exclude ".claude/**" --exclude "**/node_modules/**"` | All pass: 217 files and 1819 tests. If any test fails, run the command a second time and report the failing test's name and both results. Do not change a test |
| `npm run lint` | The command **ends with an error, and that is expected**: 9 errors and 59 warnings existed before this plan. The numbers must not be higher. Fix none of them |
| The line of that test run that starts `[Bundle Size Test] Initial CSS bundle size` | Copy it into the report |
| Compare `task-detail-light.png` and `task-detail-dark.png` in `p23-after` with `p23-before` | The same. The small shapes of tags elsewhere are picked at random on every run |
