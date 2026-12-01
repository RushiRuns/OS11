# Plan 08: the "New task" bar

Follow `AGENTS.md` at the project root. This is the second plan for the My Day screen.

## Goal

Replace the small "New task" text at the bottom right with a bar across the bottom of the list: a plus, "New task", and the shortcut key at the right.

The same line is used on Inbox, Important, All Tasks, Completed, Planned, Anytime, Someday, areas and project lists, so they all change. No list may be left with tasks hidden behind the bar.

The plan also removes a fault on Planned, which the bar would otherwise make worse: it shows a second undo message of its own, and its `Ctrl+Z` does nothing.

## Design

All in `docs/rebuild/designs/08-new-task-bar/`.

| Picture | What it shows |
|---|---|
| `bar-light.png` and `bar-dark.png` | The bar and the line above it |
| `picking-light.png` | While tasks are picked there is no bar, only the selection bar |

Match the **bar** (height, line, space at the sides), the **plus**, the **words** and the **key**.

Where there is no picture:

- A project grouped into its own sections has a "New task" line under each section. It looks like the bar without the line above it and without a key.
- The undo message moves up, so that it sits above the bar.

Not part of this plan: the row for typing a new task once it is open, the search field, the side panels, and adding the bar to screens that have none (tags, Waiting For, and the board, timeline, calendar and table views of a project).

## Files you may edit

1. `src/renderer/styles/tokens.css`
2. `src/renderer/features/tasks/InlineTaskCreator.tsx`
3. `src/renderer/features/tasks/InlineTaskCreator.module.css`
4. `src/renderer/features/tasks/TaskList.tsx`
5. `src/renderer/features/tasks/TaskList.module.css`
6. `src/renderer/features/lists/PlannedView.module.css`
7. `src/renderer/features/lists/PlannedView.tsx`
8. `src/renderer/features/gtd/AnytimeView.module.css`
9. `src/renderer/features/gtd/SomedayView.module.css`
10. `src/renderer/features/areas/AreaView.module.css`
11. `src/renderer/features/projects/ProjectListView.module.css`
12. `src/renderer/App.tsx`
13. `tests/unit/new-task-bar.test.tsx` (new)

Nothing else.

## Steps

In steps 3 to 14:

- **Replace** and **With**: the first block is code that is in the file now. Put the second block in its place.
- Keep the spaces at the start of each line exactly as shown.
- Change nothing between or around the blocks. If a block is not in the file exactly as written, stop and tell the owner.

### Step 1: take the "before" pictures

```powershell
npm run build
```

```powershell
node scripts/rebuild/shot-screens.cjs p08-before my-day inbox important completed task-detail planned anytime someday area-personal project-list row-state-picked
```

Expected: eighteen lines starting `saved `, then `36 pictures in docs\rebuild\shots\screens\p08-before`.

A see-through copy of the app runs for a few minutes and closes by itself. Only its tray icon shows. Do not click it. If a line starts `FAILED`, run the command once more and report both results. If it is still running after ten minutes, stop and tell the owner.

### Step 2: create the test

Create `tests/unit/new-task-bar.test.tsx` with exactly this content. It describes what the bar must draw. Do not change it later.

```tsx
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import { InlineTaskCreator } from '../../src/renderer/features/tasks/InlineTaskCreator.js';
import type { InlineTaskCreatorProps } from '../../src/renderer/features/tasks/InlineTaskCreator.js';

const keys = vi.hoisted(() => ({ shortcuts: {} as Record<string, string[]> }));

vi.mock('../../src/renderer/stores/shortcutStore.js', () => ({
  useShortcutStore: Object.assign((selector: (state: unknown) => unknown) => selector(keys), {
    getState: () => keys,
  }),
}));

const render = (props: InlineTaskCreatorProps = {}): string =>
  renderToStaticMarkup(<InlineTaskCreator listId="list_inbox" {...props} />);

const shownKey = (html: string): string | undefined => html.match(/<kbd[^>]*>([^<]*)<\/kbd>/)?.[1];

describe('The "New task" bar', () => {
  beforeEach(() => {
    keys.shortcuts = {};
  });

  it('shows a plus before the words', () => {
    const html = render();

    expect(html).toContain('M12 5v14M5 12h14');
    expect(html.indexOf('M12 5v14M5 12h14')).toBeLessThan(html.indexOf('>New task</span>'));
  });

  it('shows C as its key when the user has not chosen another', () => {
    expect(shownKey(render())).toBe('C');
  });

  it('shows the key the user chose', () => {
    keys.shortcuts = { new_task_in_view: ['Ctrl', 'J'] };

    expect(shownKey(render())).toBe('Ctrl+J');
  });

  it('shows no key when the shortcut is empty', () => {
    keys.shortcuts = { new_task_in_view: [] };

    expect(shownKey(render())).toBeUndefined();
  });

  it('shows no key under a section, which the shortcut does not open', () => {
    const html = render({ customValue: { groupId: 'group', sectionId: 'section' } });

    expect(html).toContain('>New task</span>');
    expect(shownKey(html)).toBeUndefined();
  });

  it('is left out while something else takes its place', () => {
    expect(render({ hideTrigger: true })).not.toContain('New task trigger');
  });
});
```

### Step 3: add the tokens

All of this step is in `src/renderer/styles/tokens.css`.

#### 3a: new tokens

Find the one line that reads `/* Task row */`.

Add these lines directly above it, followed by one empty line. Change no other line.

```css
  /* "New task" bar */
  --new-task-bar-height: 52px;
  --new-task-section-height: 30px;
  --new-task-leading: 20px;
  --new-task-icon-width: 18px;
  --new-task-key-width: 22px;
  --new-task-key-padding: 6px;
  --new-task-key-radius: 5px;
  --new-task-key-size: calc(var(--text-base) - 2.5px);
  --new-task-key-leading: 18px;
  --toast-bottom: calc(var(--new-task-bar-height) + var(--space-4)); /* A toast clears the bar */
```

### Step 4: the bar

All of this step is in `src/renderer/features/tasks/InlineTaskCreator.tsx`.

#### 4a: a way to leave the bar out

Replace:

```tsx
  initialOpen?: boolean;
  onTaskCreated?: (task: Task) => void;
}
```

With:

```tsx
  initialOpen?: boolean;
  /** Set while something else takes the bar's place, such as the bar for picked tasks. */
  hideTrigger?: boolean;
  onTaskCreated?: (task: Task) => void;
}
```

#### 4b: its default

Replace:

```tsx
  initialOpen = false,
  onTaskCreated,
}: InlineTaskCreatorProps): React.ReactElement {
```

With:

```tsx
  initialOpen = false,
  hideTrigger = false,
  onTaskCreated,
}: InlineTaskCreatorProps): React.ReactElement {
```

#### 4c: the key to show

Replace:

```tsx
  const createTask = useTaskStore((state) => state.createTask);
```

With:

```tsx
  const createTask = useTaskStore((state) => state.createTask);

  // The key named on the bar. A section's own creator does not answer to it, so it names none.
  const barShortcut = useShortcutStore((state) => state.shortcuts['new_task_in_view']);
  const shortcutHint = customValue ? '' : (barShortcut || ['C']).join('+');
```

#### 4d: what the bar draws

Replace:

```tsx
      {/* Resting State: Transparent ~30px block touching bottom */}
      {!isOpen && (
        <button
          type="button"
          className={styles.restingTrigger}
          onClick={() => setIsOpen(true)}
          role="button"
          aria-label="New task trigger"
        >
          <span className={styles.triggerLabel}>New task</span>
        </button>
      )}
```

With:

```tsx
      {/* Resting state: a bar across the bottom of the list, or a quiet line under a section */}
      {!isOpen && !hideTrigger && (
        <button
          type="button"
          className={`${styles.restingTrigger} ${customValue ? styles.sectionTrigger : ''}`}
          onClick={() => setIsOpen(true)}
          role="button"
          aria-label="New task trigger"
        >
          <span className={styles.triggerPlus}>
            <svg
              width="18"
              height="18"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="1.8"
              strokeLinecap="round"
              strokeLinejoin="round"
              aria-hidden="true"
            >
              <path d="M12 5v14M5 12h14" />
            </svg>
          </span>
          <span>New task</span>
          {shortcutHint && (
            <kbd className={styles.triggerKey} aria-hidden="true">
              {shortcutHint}
            </kbd>
          )}
        </button>
      )}
```

### Step 5: the bar styles

All of this step is in `src/renderer/features/tasks/InlineTaskCreator.module.css`.

#### 5a: replace the old trigger styles

Replace:

```css
/* The ~30px transparent resting block touching the bottom */
.restingTrigger {
  position: absolute;
  bottom: 0;
  left: 0;
  right: 0;
  height: 30px;
  background: transparent;
  border: none;
  display: flex;
  align-items: center;
  justify-content: flex-end;
  padding: 0 var(--space-6);
  cursor: pointer;
  z-index: var(--z-raised, 10);
  outline: none !important;
  box-shadow: none !important;
  user-select: none;
}

.restingTrigger:hover .triggerLabel {
  color: var(--text-secondary);
}

.triggerLabel {
  font-family: var(--font-body);
  font-size: var(--text-sm);
  color: var(--text-tertiary);
  font-weight: var(--weight-medium);
  transition: color var(--transition-fast);
}
```

With:

```css
/* The "New task" bar across the bottom of a list */
.restingTrigger {
  position: absolute;
  bottom: 0;
  left: 0;
  right: 0;
  height: var(--new-task-bar-height);
  display: flex;
  align-items: center;
  gap: var(--space-3);
  padding: 0 var(--view-padding-x);
  background: var(--background-main);
  border: none;
  border-top: 1px solid var(--border-subtle);
  color: var(--text-secondary);
  font-family: var(--font-body);
  font-size: var(--text-base);
  line-height: var(--new-task-leading);
  cursor: pointer;
  z-index: var(--z-raised, 10);
  user-select: none;
  transition: color var(--transition-fast);
}

.restingTrigger:hover {
  color: var(--text-primary);
}

/* The class is named twice to win over the app-wide focus ring, which would be cut off here. */
.restingTrigger.restingTrigger:focus-visible {
  box-shadow: inset 0 0 0 2px var(--accent);
}

/* A section's own creator sits in the list, under its tasks. */
.sectionTrigger {
  position: static;
  height: var(--new-task-section-height);
  padding: 0;
  border-top: none;
}

.triggerPlus {
  display: inline-flex;
  flex: none;
  justify-content: center;
  width: var(--new-task-icon-width);
  color: var(--accent-active);
}

.triggerKey {
  margin-left: auto;
  min-width: var(--new-task-key-width);
  padding: 0 var(--new-task-key-padding);
  border: 1px solid var(--border-default);
  border-radius: var(--new-task-key-radius);
  color: var(--text-tertiary);
  font-family: var(--font-body);
  font-size: var(--new-task-key-size);
  font-weight: var(--weight-medium);
  line-height: var(--new-task-key-leading);
  text-align: center;
}
```

### Step 6: no bar while tasks are picked

All of this step is in `src/renderer/features/tasks/TaskList.tsx`.

#### 6a: know whether tasks are picked

Replace:

```tsx
  const { selectAll } = useSelectionStore();
```

With:

```tsx
  const { selectAll } = useSelectionStore();
  const isPickingTasks = useSelectionStore((state) => state.isMultiSelectActive);
```

#### 6b: tell the creator

Replace:

```tsx
        <InlineTaskCreator listId={activeListId} />
```

With:

```tsx
        <InlineTaskCreator listId={activeListId} hideTrigger={isPickingTasks} />
```

### Step 7: room under My Day and the other lists

All of this step is in `src/renderer/features/tasks/TaskList.module.css`.

#### 7a: the list ends above the bar

Replace:

```css
  overflow-x: hidden;
  padding: 0 var(--view-padding-x);
```

With:

```css
  overflow-x: hidden;
  margin-bottom: var(--new-task-bar-height);
  padding: 0 var(--view-padding-x);
```

### Step 8: room under Planned

All of this step is in `src/renderer/features/lists/PlannedView.module.css`.

#### 8a: both columns end above the bar

Replace:

```css
.contentSplit {
  display: flex;
  flex: 1;
  min-height: 0;
  width: 100%;
  overflow: hidden;
  position: relative;
}
```

With:

```css
.contentSplit {
  display: flex;
  flex: 1;
  min-height: 0;
  width: 100%;
  overflow: hidden;
  position: relative;
  padding-bottom: var(--new-task-bar-height);
}
```

### Step 9: one undo message on Planned

All of this step is in `src/renderer/features/lists/PlannedView.tsx`.

#### 9a: two imports that are no longer used

Replace:

```tsx
import { useCalendarDots } from '../../hooks/useCalendarDots.js';
import { useUndoRedo } from '../../hooks/useUndoRedo.js';
import { Toast } from '../../components/Toast/Toast.js';
```

With:

```tsx
import { useCalendarDots } from '../../hooks/useCalendarDots.js';
```

#### 9b: the second undo listener, which cancelled Ctrl+Z

Replace:

```tsx
  // Undo/Redo toast support
  const { lastToastAction, undo, clearToast } = useUndoRedo();

  // Derived state: DetailPanel is open when a task is selected
```

With:

```tsx
  // Derived state: DetailPanel is open when a task is selected
```

#### 9c: the second message

Replace:

```tsx
      </div>

      {/* Undo Toast */}
      {lastToastAction && (
        <Toast
          id="planned-undo-toast"
          message={lastToastAction.description}
          variant="undo"
          actionLabel="Undo"
          onAction={async () => {
            await undo();
          }}
          onDismiss={clearToast}
        />
      )}
    </div>
```

With:

```tsx
      </div>
    </div>
```

### Step 10: room under Anytime

All of this step is in `src/renderer/features/gtd/AnytimeView.module.css`.

#### 10a: the list ends above the bar

Replace:

```css
.scrollArea {
  flex: 1;
  overflow-y: auto;
```

With:

```css
.scrollArea {
  flex: 1;
  overflow-y: auto;
  margin-bottom: var(--new-task-bar-height);
```

### Step 11: room under Someday

All of this step is in `src/renderer/features/gtd/SomedayView.module.css`.

#### 11a: the list ends above the bar

Replace:

```css
.scrollArea {
  flex: 1;
  overflow-y: auto;
```

With:

```css
.scrollArea {
  flex: 1;
  overflow-y: auto;
  margin-bottom: var(--new-task-bar-height);
```

### Step 12: room under an area

All of this step is in `src/renderer/features/areas/AreaView.module.css`.

#### 12a: the last task can scroll above the bar

Replace:

```css
  overflow-y: auto;
  padding: var(--space-6) var(--space-8);
```

With:

```css
  overflow-y: auto;
  padding: var(--space-6) var(--space-8) calc(var(--space-6) + var(--new-task-bar-height));
```

### Step 13: room under a project list

All of this step is in `src/renderer/features/projects/ProjectListView.module.css`.

#### 13a: the last task can scroll above the bar

Replace:

```css
.listContainer {
  --task-creator-inset: 0;
```

With:

```css
.listContainer {
  --task-creator-inset: 0;
  padding-bottom: var(--new-task-bar-height);
```

### Step 14: the undo message stays above the bar

All of this step is in `src/renderer/App.tsx`.

#### 14a: its distance from the bottom

Replace:

```tsx
            bottom: 'var(--space-6, 24px)',
            right: 'var(--space-6, 24px)',
```

With:

```tsx
            bottom: 'var(--toast-bottom)',
            right: 'var(--space-6, 24px)',
```

### Step 15: take the "after" pictures

```powershell
npm run build
```

```powershell
node scripts/rebuild/shot-screens.cjs p08-after my-day inbox important completed task-detail planned anytime someday area-personal project-list row-state-picked
```

Expected: the same lines as step 1, ending `36 pictures in docs\rebuild\shots\screens\p08-after`.

## Common mistakes to avoid

- Changing the row for typing a new task (`creatorCard` and the styles below it). Only the resting button changes.
- Changing or removing `aria-label="New task trigger"`. The list's shortcuts and two tests look for it.
- On Planned, putting the new padding on `.container`. It goes on `.contentSplit`, or the bar sits too high.
- Keeping a call to `useUndoRedo` in `PlannedView.tsx`. The timeline inside it already has one, and two cancel each other.
- Removing `useUndoRedo` from `PlannedTimeline.tsx` or any other file.
- Moving the selection bar. While tasks are picked, the "New task" bar is simply left out.
- Editing an existing test, or changing the new one to fit the code.
- Running `npm run dev` to look at the result. It opens the owner's real tasks. Use only the screenshot script.

## Done when

| Check | Expected |
|---|---|
| `git status --short -uall -- src tests` | Exactly thirteen lines: twelve files marked `M` and the new test marked `??` |
| `git diff --numstat -- src` | `1  1` App.tsx, `1  1` AreaView.module.css, `1  0` AnytimeView.module.css, `1  0` SomedayView.module.css, `1  0` PlannedView.module.css, `0  19` PlannedView.tsx, `1  0` ProjectListView.module.css, `45  14` InlineTaskCreator.module.css, `31  4` InlineTaskCreator.tsx, `1  0` TaskList.module.css, `2  1` TaskList.tsx, `12  0` tokens.css. Other numbers mean a step was not copied exactly |
| `git grep -n -e planned-undo-toast -e triggerLabel -- src` | Prints nothing |
| `npm run build` | Finishes without errors |
| `npm test -- --exclude ".claude/**" --exclude "**/node_modules/**"` | All pass: 200 files and 1743 tests. If any test fails, run the command a second time and report the failing test's name and both results. Do not change a test |
| `npm run lint` | The command **ends with an error, and that is expected**: 9 errors and 59 warnings existed before this plan. The numbers must not be higher. Fix none of them |
| Compare `my-day-light.png` in `p08-after` with `p08-before` and with `bar-light.png` | A bar across the bottom of the list with a line above it, a blue plus, "New task", and a "C" in a small box at the right. The old text at the bottom right is gone |
| Open `planned-light.png` in `p08-after` | The bar runs under both the list and the calendar, at the very bottom |
| Open `anytime-light.png`, `someday-light.png`, `area-personal-light.png` and `project-list-light.png` in `p08-after` | The same bar in the same place |
| Open `row-state-picked-light.png` in `p08-after` | No "New task" bar. The selection bar is near the bottom |
| Open `task-detail-light.png` and `my-day-scheduler-light.png` in `p08-after` | The bar stops where the panel on the right begins |
| Open `my-day-dark.png` and `inbox-dark.png` in `p08-after` | The bar, its line and the key can be seen |

The small shapes before tag names change from run to run. That is not from this plan.
