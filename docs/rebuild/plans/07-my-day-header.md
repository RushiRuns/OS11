# Plan 07: the top of a task list

Follow `AGENTS.md` at the project root. This is the first plan for the My Day screen.

## Goal

Make the top of My Day look like the design: a larger title, the date under it, a thin line under both, and new buttons level with the date. The list starts under the title.

The same header serves Inbox, Important, All Tasks and Completed, so they change in the same way.

## Design

All in `docs/rebuild/designs/07-my-day-header/`.

| Picture | What it shows |
|---|---|
| `header-light.png` and `header-dark.png` | The title, the date, the line and the buttons |
| `panel-open-light.png` and `panel-open-dark.png` | The button of an open panel: grey behind, icon in the accent colour |
| `search-button-light.png` | The search button and the dots |

Match the **title** (size and place), the **date**, the **line**, and the buttons' **size, spacing and icons**.

Where the app must differ from the pictures:

- The header pictures have no search button on My Day. **Keep ours**, to the left of the other three.
- `search-button-light.png` has no panel buttons. It is only for the magnifier.
- Lists other than My Day keep the number beside their title.

Not part of this plan: the schedule box, the "New task" bar at the bottom, the search field once it is open, the side panels, and the space between task rows.

## Files you may edit

1. `src/renderer/styles/tokens.css`
2. `src/renderer/features/tasks/TaskListHeader.module.css`
3. `src/renderer/features/tasks/TaskListHeader.tsx`
4. `src/renderer/features/search/ViewSearch.tsx`
5. `src/renderer/features/search/ViewSearch.module.css`
6. `src/renderer/features/tasks/TaskList.module.css`
7. `src/renderer/features/tasks/TaskList.tsx`
8. `tests/unit/task-list-header-design.test.tsx` (new)

Nothing else.

## Steps

In steps 3 to 9:

- **Replace** and **With**: the first block is code that is in the file now. Put the second block in its place.
- Keep the spaces at the start of each line exactly as shown.
- Change nothing between or around the blocks. If a block is not in the file exactly as written, stop and tell the owner.

### Step 1: take the "before" pictures

```powershell
npm run build
```

```powershell
node scripts/rebuild/shot-screens.cjs p07-before my-day inbox important completed tag task-detail
```

Expected: twelve lines starting `saved `, then `24 pictures in docs\rebuild\shots\screens\p07-before`.

A see-through copy of the app runs for a few minutes and closes by itself. Only its tray icon shows. Do not click it. If a line starts `FAILED`, run the command once more and report both results. If it is still running after eight minutes, stop and tell the owner.

### Step 2: create the test

Create `tests/unit/task-list-header-design.test.tsx` with exactly this content. It describes what the header must draw. Do not change it later.

```tsx
import { describe, it, expect, vi } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import { TaskListHeader } from '../../src/renderer/features/tasks/TaskListHeader.js';
import type { TaskListHeaderProps } from '../../src/renderer/features/tasks/TaskListHeader.js';
import { ViewSearch } from '../../src/renderer/features/search/ViewSearch.js';
import type { ViewSearchState } from '../../src/renderer/features/search/ViewSearchContext.js';

const render = (props: Partial<TaskListHeaderProps>): string =>
  renderToStaticMarkup(
    <TaskListHeader
      title="My Day"
      count={3}
      isMyDayList
      filterConfig={{
        sortBy: 'manual',
        sortDirection: 'asc',
        priorityFilter: null,
        incompleteOnly: false,
        starredOnly: false,
        searchQuery: '',
      }}
      onFilterChange={() => {}}
      {...props}
    />
  );

/** The markup of one button, found by its accessible name. */
const button = (html: string, name: string): string => {
  const match = html.match(new RegExp(`<button[^>]*aria-label="${name}"[\\s\\S]*?</button>`));
  return match ? match[0] : '';
};

describe('The header of a task list', () => {
  it('draws the scheduler button as a calendar with a clock', () => {
    const scheduler = button(render({}), 'Toggle scheduler panel');

    expect(scheduler).toContain('width="19"');
    expect(scheduler).toContain('<circle cx="16" cy="16" r="6">');
  });

  it('draws the suggestions button as sparkles, not a light bulb', () => {
    const suggestions = button(render({}), 'Toggle suggestions');

    expect(suggestions).toContain('M20 3v4M22 5h-4');
    expect(suggestions).not.toContain('M9 18h6');
  });

  it('draws the list options as three hollow dots', () => {
    const options = button(render({}), 'List options');

    expect(options).toContain('fill="none"');
    expect(options.match(/<circle [^>]*r="1"/g)).toHaveLength(3);
  });

  it('marks an open panel with a class, not with a filled button', () => {
    const closed = button(render({}), 'Toggle scheduler panel');
    const open = button(render({ isSchedulerOpen: true }), 'Toggle scheduler panel');
    const classes = (html: string): string => html.match(/class="([^"]*)"/)?.[1] ?? '';

    expect(classes(open)).not.toBe(classes(closed));
    expect(classes(open)).toContain(classes(closed).trim());
  });

  it('draws the larger magnifier on the search button', () => {
    const state = { enabled: true, isOpen: false, viewName: 'Inbox', open: vi.fn() };
    const html = renderToStaticMarkup(
      <ViewSearch searchState={state as unknown as ViewSearchState} />
    );

    expect(html).toContain('width="19"');
    expect(html).toContain('m20.5 20.5-4.4-4.4');
  });
});
```

### Step 3: add the tokens

All of this step is in `src/renderer/styles/tokens.css`.

#### 3a: new tokens

Find the one line that reads `/* Task row */`.

Add these lines directly above it, followed by one empty line. Change no other line.

```css
  /* List header */
  --view-padding-x: 34px; /* Where a list's title and checkboxes start */
  --view-header-padding-top: 52px;
  --view-header-padding-bottom: 8px;
  --view-title-size: calc(var(--text-base) * 2);
  --view-title-leading: 36px;
  --view-title-gap: 6px;
  --view-sub-size: calc(var(--text-base) - 1px);
  --view-sub-leading: 16px;
  --view-rule-space: 10px; /* Between the date and the line under it */
  --view-tool-width: 38px;
  --view-tool-height: 34px;
  --view-tool-radius: 8px;
  --view-tools-drop: 7px; /* How far the header buttons hang below the date */
```

#### 3b: the search button is as wide as the other header buttons

Replace:

```css
  --search-trigger-size: var(--space-8);
```

With:

```css
  --search-trigger-size: var(--view-tool-width);
```

### Step 4: the header styles

All of this step is in `src/renderer/features/tasks/TaskListHeader.module.css`.

#### 4a: the space around the header

Replace:

```css
  padding: var(--space-8) var(--space-6) var(--space-6) var(--space-6);
```

With:

```css
  padding: var(--view-header-padding-top) var(--view-padding-x) var(--view-header-padding-bottom);
```

#### 4b: the line under the title and date

Replace:

```css
.topRow {
  display: flex;
  align-items: center;
  justify-content: space-between;
}

.titleColumn {
  display: flex;
  flex-direction: column;
  gap: var(--space-1);
}
```

With:

```css
.topRow {
  display: flex;
  align-items: flex-end;
  justify-content: space-between;
  gap: var(--space-4);
  padding-bottom: var(--view-rule-space);
  border-bottom: 1px solid var(--border-subtle);
}

.titleColumn {
  display: flex;
  flex-direction: column;
  gap: var(--view-title-gap);
}
```

#### 4c: the title

Replace:

```css
  font-size: var(--text-2xl);
  font-weight: 700;
  letter-spacing: -0.5px;
```

With:

```css
  font-size: var(--view-title-size);
  line-height: var(--view-title-leading);
  font-weight: var(--weight-bold);
  letter-spacing: var(--tracking-tight);
```

#### 4d: the date

Replace:

```css
.dateSub {
  font-size: var(--text-sm);
  color: var(--text-secondary);
```

With:

```css
.dateSub {
  font-size: var(--view-sub-size);
  line-height: var(--view-sub-leading);
  color: var(--text-tertiary);
```

#### 4e: the buttons

Replace:

```css
.headerControls {
  display: flex;
  align-items: center;
  gap: var(--space-2);
}

.iconBtn {
  display: flex;
  align-items: center;
  justify-content: center;
  width: 32px;
  height: 32px;
  padding: 0;
  color: var(--text-secondary);
}

.iconBtn:hover {
  color: var(--text-primary);
}

/* A panel button whose panel is open sits on the accent. */
.iconBtnOn,
.iconBtnOn:hover {
  color: var(--text-on-accent);
}
```

With:

```css
.headerControls {
  display: flex;
  align-items: center;
  gap: var(--space-1);
  margin: 0 calc(-1 * var(--space-2)) calc(-1 * var(--view-tools-drop)) 0;
}

.headerControls .iconBtn {
  display: flex;
  align-items: center;
  justify-content: center;
  width: var(--view-tool-width);
  height: var(--view-tool-height);
  padding: 0;
  border-radius: var(--view-tool-radius);
  color: var(--text-secondary);
}

.headerControls .iconBtn:hover:not(:disabled) {
  border-color: transparent;
  color: var(--text-primary);
}

/* A panel button whose panel is open stays grey, with its icon in the accent. */
.headerControls .iconBtnOn,
.headerControls .iconBtnOn:hover:not(:disabled) {
  background: var(--surface-hover);
  color: var(--accent-active);
}
```

#### 4f: room between "Group by" and the buttons

Replace:

```css
.groupByControl {
  display: flex;
  align-items: center;
  gap: var(--space-2);
}
```

With:

```css
.groupByControl {
  display: flex;
  align-items: center;
  gap: var(--space-2);
  margin-right: var(--space-2);
}
```

### Step 5: the three buttons

All of this step is in `src/renderer/features/tasks/TaskListHeader.tsx`.

#### 5a: the scheduler button is never filled

Replace:

```tsx
                  variant={isSchedulerOpen ? 'primary' : 'ghost'}
```

With:

```tsx
                  variant="ghost"
```

#### 5b: the scheduler icon: a calendar with a clock

Replace:

```tsx
                  <svg
                    width="16"
                    height="16"
                    viewBox="0 0 24 24"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="2"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                  >
                    <rect width="18" height="18" x="3" y="4" rx="2" ry="2" />
                    <line x1="16" x2="16" y1="2" y2="6" />
                    <line x1="8" x2="8" y1="2" y2="6" />
                    <line x1="3" x2="21" y1="10" y2="10" />
                    <circle cx="12" cy="16" r="2" />
                    <path d="M12 15v1l1 .5" />
                  </svg>
```

With:

```tsx
                  <svg
                    width="19"
                    height="19"
                    viewBox="0 0 24 24"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="1.6"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                  >
                    <path d="M21 7.5V6a2 2 0 0 0-2-2H5a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h3.5" />
                    <path d="M16 2v4M8 2v4M3 10h5" />
                    <path d="M17.5 17.5 16 16.3V14" />
                    <circle cx="16" cy="16" r="6" />
                  </svg>
```

#### 5c: the suggestions button is never filled

Replace:

```tsx
                  variant={isSuggestionsOpen ? 'primary' : 'ghost'}
```

With:

```tsx
                  variant="ghost"
```

#### 5d: the suggestions icon: sparkles

Replace:

```tsx
                  <svg
                    width="16"
                    height="16"
                    viewBox="0 0 24 24"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="2"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                  >
                    <path d="M15 14c.2-1 .7-1.7 1.5-2.5 1-.9 1.5-2.2 1.5-3.5A6 6 0 0 0 6 8c0 1 .2 2.2 1.5 3.5.7.7 1.3 1.5 1.5 2.5" />
                    <path d="M9 18h6" />
                    <path d="M10 22h4" />
                  </svg>
```

With:

```tsx
                  <svg
                    width="19"
                    height="19"
                    viewBox="0 0 24 24"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="1.6"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                  >
                    <path d="M9.937 15.5A2 2 0 0 0 8.5 14.063l-6.135-1.582a.5.5 0 0 1 0-.962L8.5 9.936A2 2 0 0 0 9.937 8.5l1.582-6.135a.5.5 0 0 1 .963 0L14.063 8.5A2 2 0 0 0 15.5 9.937l6.135 1.581a.5.5 0 0 1 0 .964L15.5 14.063a2 2 0 0 0-1.437 1.437l-1.582 6.135a.5.5 0 0 1-.963 0z" />
                    <path d="M20 3v4M22 5h-4M4 17v2M5 18H3" />
                  </svg>
```

#### 5e: the dots icon

Replace:

```tsx
                <svg
                  width="16"
                  height="16"
                  viewBox="0 0 24 24"
                  fill="currentColor"
                >
                  <circle cx="12" cy="12" r="1.75" />
                  <circle cx="19" cy="12" r="1.75" />
                  <circle cx="5" cy="12" r="1.75" />
                </svg>
```

With:

```tsx
                <svg
                  width="19"
                  height="19"
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="2"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                >
                  <circle cx="12" cy="12" r="1" />
                  <circle cx="19" cy="12" r="1" />
                  <circle cx="5" cy="12" r="1" />
                </svg>
```

### Step 6: the search button

All of this step is in `src/renderer/features/search/ViewSearch.tsx`.

#### 6a: its icon

Replace:

```tsx
            <svg
              width="16"
              height="16"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="2"
              strokeLinecap="round"
              strokeLinejoin="round"
              aria-hidden="true"
            >
              <circle cx="11" cy="11" r="8" />
              <line x1="21" y1="21" x2="16.65" y2="16.65" />
            </svg>
          </button>
```

With:

```tsx
            <svg
              width="19"
              height="19"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="1.7"
              strokeLinecap="round"
              strokeLinejoin="round"
              aria-hidden="true"
            >
              <circle cx="11" cy="11" r="7" />
              <path d="m20.5 20.5-4.4-4.4" />
            </svg>
          </button>
```

### Step 7: the size of the search button

All of this step is in `src/renderer/features/search/ViewSearch.module.css`.

#### 7a: the box around it

Replace:

```css
  height: 32px;
  width: var(--search-trigger-size, 32px);
  min-width: var(--search-trigger-size, 32px);
  max-width: var(--search-field-width, 264px);
  border-radius: var(--radius-md);
```

With:

```css
  height: var(--view-tool-height);
  width: var(--search-trigger-size, 32px);
  min-width: var(--search-trigger-size, 32px);
  max-width: var(--search-field-width, 264px);
  border-radius: var(--view-tool-radius);
```

#### 7b: the button

Replace:

```css
  width: var(--search-trigger-size, 32px);
  height: 32px;
  min-width: 32px;
  background: transparent;
  border: none;
  border-radius: var(--radius-md);
```

With:

```css
  width: var(--search-trigger-size, 32px);
  height: var(--view-tool-height);
  min-width: 32px;
  background: transparent;
  border: none;
  border-radius: var(--view-tool-radius);
```

### Step 8: the list starts under the title

All of this step is in `src/renderer/features/tasks/TaskList.module.css`.

#### 8a: the New Task input follows the checkboxes

Replace:

```css
.taskListContainer {
  display: flex;
```

With:

```css
.taskListContainer {
  --task-creator-inset: var(--view-padding-x);
  display: flex;
```

#### 8b: the side space of the list

Replace:

```css
  overflow-x: hidden;
  padding: 0 var(--space-6);
```

With:

```css
  overflow-x: hidden;
  padding: 0 var(--view-padding-x);
```

### Step 9: the drag line follows the checkboxes

All of this step is in `src/renderer/features/tasks/TaskList.tsx`.

#### 9a: in `handleDragMove`

Replace:

```tsx
    const containerRect = parentRef.current?.getBoundingClientRect();
    // No line when the drop would change nothing: nothing flashes at the start of a drag.
    if (!plan || plan.isNoop || !containerRect) {
      setDropIndicator(null);
      return;
    }

    const left = containerRect.left + INDENT_LINE_BASE_PADDING + plan.depth * INDENT_PX;
    const nextIndicator = {
      top: plan.lineTop,
      left,
      width: Math.max(40, containerRect.right - left - 16),
```

With:

```tsx
    const container = parentRef.current;
    const containerRect = container?.getBoundingClientRect();
    // No line when the drop would change nothing: nothing flashes at the start of a drag.
    if (!plan || plan.isNoop || !container || !containerRect) {
      setDropIndicator(null);
      return;
    }

    // The line runs between the list's two side spaces, so it starts where the checkboxes do.
    const sidePadding = parseFloat(getComputedStyle(container).paddingLeft);
    const left = containerRect.left + sidePadding + plan.depth * INDENT_PX;
    const nextIndicator = {
      top: plan.lineTop,
      left,
      width: Math.max(40, containerRect.right - left - sidePadding),
```

### Step 10: take the "after" pictures

```powershell
npm run build
```

```powershell
node scripts/rebuild/shot-screens.cjs p07-after my-day inbox important completed tag task-detail
```

Expected: the same lines as step 1, ending `24 pictures in docs\rebuild\shots\screens\p07-after`.

## Common mistakes to avoid

- Removing the search button, or the number beside a title, to look like a picture.
- Leaving `variant={isSchedulerOpen ? 'primary' : 'ghost'}`, or the same for suggestions. Both panel buttons are always `ghost`; the class `iconBtnOn` colours an open one.
- Changing or removing `INDENT_LINE_BASE_PADDING`. The project screen still uses it.
- Changing the "New task" text at the bottom, or `InlineTaskCreator`. A later plan does that.
- Restyling the headers of Planned, Anytime, Someday, Waiting For, areas, tags or projects. Only their search button changes.
- Editing an existing test, or changing the new one to fit the code.
- Running `npm run dev` to look at the result. It opens the owner's real tasks. Use only the screenshot script.

## Done when

| Check | Expected |
|---|---|
| `git status --short -uall -- src tests` | Exactly eight lines: seven files marked `M` and the new test marked `??` |
| `git diff --numstat -- src` | `4  4` ViewSearch.module.css, `5  5` ViewSearch.tsx, `2  1` TaskList.module.css, `7  4` TaskList.tsx, `27  17` TaskListHeader.module.css, `24  23` TaskListHeader.tsx, `16  1` tokens.css. Other numbers mean a step was not copied exactly |
| `git grep -n -e "variant={is" -e "M9 18h6" -- src/renderer/features/tasks/TaskListHeader.tsx` | Prints nothing |
| `npm run build` | Finishes without errors |
| `npm test -- --exclude ".claude/**" --exclude "**/node_modules/**"` | All pass: 199 files and 1737 tests. If any test fails, run the command a second time and report the failing test's name and both results. Do not change a test |
| `npm run lint` | The command **ends with an error, and that is expected**: 9 errors and 59 warnings existed before this plan. The numbers must not be higher. Fix none of them |
| Compare `my-day-light.png` in `p07-after` with `p07-before` and with `header-light.png` | A larger title, the date under it, a thin line across, and four buttons level with the date: magnifier, calendar with a clock, sparkles, dots. The checkboxes start under the title |
| Open `my-day-scheduler-light.png` and `my-day-suggestions-light.png` in `p07-after` | The button of the open panel is grey behind, with its icon in blue. The other buttons are plain |
| Open `inbox-light.png` and `important-light.png` in `p07-after` | The same title size, line and checkbox position, with the number still beside the title and no panel buttons |
| Compare `tag-light.png` in `p07-after` with `p07-before` | The magnifier at the top right is different. The small shape before `#work` may differ too: the app picks it at random for new data. Nothing else changes |
| Open `my-day-dark.png` and `task-detail-dark.png` in `p07-after` | The line and the buttons can be seen, and nothing overlaps |
