# Plan 09: the search field once it is open

Follow `AGENTS.md` at the project root. This is the third plan for the My Day screen.

## Goal

Make the open search field look like the design: a grey box with no outline, a smaller grey magnifier, and a smaller grey count and close mark.

On task lists (My Day, Inbox, Important, All Tasks and Completed) the field is also wider, stands a little further from the button after it, and in a narrow window the buttons drop under the title instead of leaving the screen.

The field is shared: every screen with search gets the new look. Only task lists get the new width, space and narrow layout.

## Design

All in `docs/rebuild/designs/09-open-search/`.

| Picture | What it shows |
|---|---|
| `header-search-light.png` and `header-search-dark.png` | The open field on My Day, with its place beside the buttons |

Match the field's **shape, size and place**, and the **magnifier, text, count and close mark** inside it.

Where the app must differ from the pictures:

- While nothing is typed, the app shows a small "Esc" key beside the close mark. **Keep it.**
- Screens other than task lists keep the field's present width.

Not part of this plan: the marks on matching words and the "No tasks match" screen (both already match), the closed search button, the side panels, and the headers of other screens.

## Files you may edit

1. `src/renderer/styles/tokens.css`
2. `src/renderer/features/search/ViewSearch.tsx`
3. `src/renderer/features/search/ViewSearch.module.css`
4. `src/renderer/features/tasks/TaskListHeader.module.css`
5. `tests/unit/view-search-field.test.tsx` (new)

Nothing else.

## Steps

In steps 3 to 6:

- **Replace** and **With**: the first block is code that is in the file now. Put the second block in its place.
- Keep the spaces at the start of each line exactly as shown.
- Change nothing between or around the blocks. If a block is not in the file exactly as written, stop and tell the owner.

### Step 1: take the "before" pictures

```powershell
npm run build
```

```powershell
node scripts/rebuild/shot-screens.cjs p09-before search my-day inbox
```

Expected: seven lines starting `saved `, then `14 pictures in docs\rebuild\shots\screens\p09-before`.

A see-through copy of the app runs for a few minutes and closes by itself. Only its tray icon shows. Do not click it. If a line starts `FAILED`, run the command once more and report both results. If it is still running after eight minutes, stop and tell the owner.

### Step 2: create the test

Create `tests/unit/view-search-field.test.tsx` with exactly this content. It describes what the open field must draw. Do not change it later.

```tsx
import { describe, it, expect, vi } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import { ViewSearch } from '../../src/renderer/features/search/ViewSearch.js';
import type { ViewSearchState } from '../../src/renderer/features/search/ViewSearchContext.js';

const render = (state: Partial<ViewSearchState>): string =>
  renderToStaticMarkup(
    <ViewSearch
      searchState={
        {
          enabled: true,
          viewName: 'Inbox',
          query: 'the',
          matchCount: 2,
          inputRef: { current: null },
          open: vi.fn(),
          close: vi.fn(),
          ...state,
        } as unknown as ViewSearchState
      }
    />
  );

describe('The search field once it is open', () => {
  it('draws the smaller magnifier', () => {
    const html = render({ isOpen: true });

    expect(html).toContain('width="15"');
    expect(html).toContain('stroke-width="1.9"');
    expect(html).toContain('m20.5 20.5-4.4-4.4');
    expect(html).not.toContain('r="8"');
  });

  it('keeps the field, the count and the close button', () => {
    const html = render({ isOpen: true });

    expect(html).toContain('role="searchbox"');
    expect(html).toContain('>2 matches<');
    expect(html).toContain('aria-label="Close search"');
  });

  it('shows the Esc key while nothing is typed', () => {
    expect(render({ isOpen: true, query: '' })).toContain('>Esc</kbd>');
  });

  it('leaves the closed button as it was', () => {
    const html = render({ isOpen: false });

    expect(html).toContain('width="19"');
    expect(html).not.toContain('role="searchbox"');
  });
});
```

### Step 3: the tokens

All of this step is in `src/renderer/styles/tokens.css`.

#### 3a: the sizes of the open field

Replace:

```css
  --search-field-width: 264px;
  --search-field-min-width: 180px; /* The open field narrows to this when a header runs out of room */
```

With:

```css
  --search-field-width: 264px;
  --search-field-min-width: 180px; /* The open field narrows to this when a header runs out of room */
  --search-field-list-width: 280px; /* On a task list, whose header can make room for it */
  --search-field-radius: 9px;
  --search-field-padding-start: 12px;
  --search-field-padding-end: var(--space-1);
  --search-field-space: 0px; /* Between the open field and a button after it; a task list adds some */
  --search-field-icon: 15px;
  --search-field-text: calc(var(--text-base) - 0.5px);
  --search-count-text: calc(var(--text-base) - 2px);
  --search-close-text: calc(var(--text-base) - 3px);
```

### Step 4: the open magnifier

All of this step is in `src/renderer/features/search/ViewSearch.tsx`.

#### 4a: its drawing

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
              <circle cx="11" cy="11" r="8" />
              <line x1="21" y1="21" x2="16.65" y2="16.65" />
            </svg>
```

With:

```tsx
            <svg
              width="15"
              height="15"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="1.9"
              strokeLinecap="round"
              strokeLinejoin="round"
            >
              <circle cx="11" cy="11" r="7" />
              <path d="m20.5 20.5-4.4-4.4" />
            </svg>
```

### Step 5: the field

All of this step is in `src/renderer/features/search/ViewSearch.module.css`.

#### 5a: a grey box without a border

Replace:

```css
.containerOpen {
  width: var(--search-field-width, 264px);
  min-width: var(--search-field-min-width);
  background: var(--surface-raised);
  border-color: var(--border-default);
}

.containerOpen:focus-within {
  border-color: var(--accent-border);
  background: var(--surface-overlay);
}
```

With:

```css
.containerOpen {
  width: var(--search-field-width, 264px);
  min-width: var(--search-field-min-width);
  border-radius: var(--search-field-radius);
  background: var(--surface-raised);
}

/* A button that follows the open field stands a little further off. */
.containerOpen:not(:last-child) {
  margin-right: var(--search-field-space);
}
```

#### 5b: the space inside it

Replace:

```css
  padding: 0 4px 0 8px;
  gap: 6px;
```

With:

```css
  padding: 0 var(--search-field-padding-end) 0 var(--search-field-padding-start);
  gap: var(--space-2);
```

#### 5c: a grey magnifier

Replace:

```css
.searchIconOpen {
  color: var(--accent);
  flex-shrink: 0;
  width: 16px;
  height: 16px;
```

With:

```css
.searchIconOpen {
  color: var(--text-tertiary);
  flex-shrink: 0;
  width: var(--search-field-icon);
  height: var(--search-field-icon);
```

#### 5d: the typed text

Replace:

```css
  color: var(--text-primary);
  font-size: var(--text-base);
  line-height: 1.4;
```

With:

```css
  color: var(--text-primary);
  font-size: var(--search-field-text);
  line-height: 1.4;
```

#### 5e: the count sits next to the close button

Replace:

```css
.endArea {
  display: flex;
  align-items: center;
  gap: 6px;
  flex-shrink: 0;
}
```

With:

```css
.endArea {
  display: flex;
  align-items: center;
  flex-shrink: 0;
}
```

#### 5f: the count

Replace:

```css
.matchCount {
  font-size: var(--text-xs);
  color: var(--text-secondary);
```

With:

```css
.matchCount {
  font-size: var(--search-count-text);
  color: var(--text-tertiary);
```

#### 5g: the close button

Replace:

```css
  color: var(--text-secondary);
  font-size: 12px;
  cursor: pointer;
```

With:

```css
  color: var(--text-tertiary);
  font-size: var(--search-close-text);
  cursor: pointer;
```

### Step 6: task lists

All of this step is in `src/renderer/features/tasks/TaskListHeader.module.css`.

#### 6a: the wider field, and a header that measures its own width

Replace:

```css
.headerContainer {
  display: flex;
```

With:

```css
.headerContainer {
  --search-field-width: var(--search-field-list-width);
  --search-field-space: var(--space-2);
  container-type: inline-size;
  display: flex;
```

#### 6b: let the buttons drop under the title

Find the one line that reads `/* Expanded Filter Bar */`.

Add these lines directly above it, followed by one empty line. Change no other line.

```css
/* In a narrow list the buttons may drop under the title, so that none leaves the screen. */
@container (max-width: 520px) {
  .topRow {
    flex-wrap: wrap;
    row-gap: var(--space-2);
  }

  .headerControls {
    margin-left: auto;
  }
}
```

### Step 7: take the "after" pictures

```powershell
npm run build
```

```powershell
node scripts/rebuild/shot-screens.cjs p09-after search my-day inbox
```

Expected: the same lines as step 1, ending `14 pictures in docs\rebuild\shots\screens\p09-after`.

## Common mistakes to avoid

- Putting a border or a blue outline back on the open field.
- Changing the closed search button (`triggerBtn`) or its magnifier.
- Writing 280px into `--search-field-width`. It stays 264px; the task list header sets its own width from `--search-field-list-width`.
- Changing the `@media (max-width: 600px)` rule at the end of `ViewSearch.module.css`.
- Restyling the headers of Planned, Anytime, Someday, Waiting For, areas, tags, projects or Goals.
- Editing an existing test, or changing the new one to fit the code.
- Running `npm run dev` to look at the result. It opens the owner's real tasks. Use only the screenshot script.

## Done when

| Check | Expected |
|---|---|
| `git status --short -uall -- src tests` | Exactly five lines: four files marked `M` and the new test marked `??` |
| `git diff --numstat -- src` | `14  15` ViewSearch.module.css, `5  5` ViewSearch.tsx, `15  0` TaskListHeader.module.css, `9  0` tokens.css. Other numbers mean a step was not copied exactly |
| `git grep -n -e "containerOpen:focus-within" -- src/renderer/features/search` | Prints nothing |
| `npm run build` | Finishes without errors |
| `npm test -- --exclude ".claude/**" --exclude "**/node_modules/**"` | All pass: 201 files and 1749 tests. If any test fails, run the command a second time and report the failing test's name and both results. Do not change a test |
| `npm run lint` | The command **ends with an error, and that is expected**: 9 errors and 59 warnings existed before this plan. The numbers must not be higher. Fix none of them |
| Compare `search-light.png` in `p09-after` with `p09-before` and with `header-search-light.png` | A grey box with no outline, a little wider and a little further from the dots. Inside it a small grey magnifier, "the", "5 matches" and a small grey close mark |
| Open `search-dark.png` in `p09-after` | The field, its text and the count can be read |
| Compare `my-day-light.png`, `inbox-light.png`, `my-day-scheduler-light.png` and `my-day-suggestions-light.png` in `p09-after` with `p09-before` | No difference in the lists or their headers: the closed search button is unchanged. The text inside the scheduler panel can be drawn slightly differently from one run to the next |
