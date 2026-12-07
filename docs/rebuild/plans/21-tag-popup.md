# Plan 21: the tag pop-up

Follow `AGENTS.md` at the project root.

## Goal

Give the tag pop-up the design's look, and in the task details open it under its button as a small pop-up, as in the design, in place of a box in the middle of the window.

This changes how it looks and where it opens in the details. Choosing, searching and creating tags do what they did before.

## Design

Both in `docs/rebuild/designs/21-tag-popup/`.

| Picture | What it shows |
|---|---|
| `tags-light.png` and `tags-dark.png` | The tag pop-up under "Add property" in the task details |

Match only the **pop-up**: its box, the search line with a magnifier, the lines of tags with a "#" in each tag's own colour, and the check on the tags the task already has.

Where the app must differ from the pictures:

- In the task details the pop-up opens under the button that adds a tag ("Tag", or the small "+"), not under "Add property".
- The pop-up also opens from a task row. There it still stands in the middle of the window on a dim backdrop, with the same look.
- It has no close button, as in the picture. `Esc` and a click outside close it.
- Typing a name that does not exist still shows the "Create tag" part under the list, with its colours and button, looking like the rest.

Not part of this plan: the other pop-ups, the tag chips in the task details, and the tags in the sidebar.

## Files you may edit

1. `src/renderer/styles/tokens.css`
2. `src/renderer/features/tags/TagPicker.module.css`
3. `src/renderer/features/tags/TagPicker.tsx`
4. `src/renderer/features/tasks/DetailPanel.tsx`
5. `tests/unit/tag-picker-look.test.tsx` (new)

Nothing else.

## Steps

In steps 3, 5 and 6:

- **Replace** and **With**: the first block is code that is in the file now. Put the second block in its place.
- Keep the spaces at the start of each line exactly as shown.
- Change nothing between or around the blocks. If a block is not in the file exactly as written, stop and tell the owner.

### Step 1: take the "before" pictures

```powershell
npm run build
```

```powershell
node scripts/rebuild/shot-screens.cjs p21-before task-detail
```

Expected: a line `saved task-detail`, then `2 pictures in docs\rebuild\shots\screens\p21-before`.

A see-through copy of the app runs for a few minutes and closes by itself. Only its tray icon shows. Do not click it. If a line starts `FAILED`, run the command once more and report both results. If it is still running after eight minutes, stop and tell the owner.

### Step 2: create the test

Create `tests/unit/tag-picker-look.test.tsx` with exactly this content. It describes what the pop-up must draw. Do not change it later.

```tsx
import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { renderToStaticMarkup } from 'react-dom/server';
import { TagPicker } from '../../src/renderer/features/tags/TagPicker.js';

const read = (file: string): string =>
  readFileSync(path.resolve(process.cwd(), 'src/renderer', file), 'utf8');

describe('The tag pop-up', () => {
  const css = read('features/tags/TagPicker.module.css');

  it('has a magnifier, no emoji and no close button', () => {
    const html = renderToStaticMarkup(<TagPicker onClose={() => {}} />);
    expect(html).toContain('aria-label="Tag Picker"');
    expect(html).toContain('placeholder="Search or create tag..."');
    expect(html).not.toContain('🏷');
    expect(html).not.toContain('Close Tag Picker');
    expect(html).toContain('<circle cx="11" cy="11" r="7"');
  });

  it('has a backdrop on its own, and none inside another pop-up', () => {
    const alone = renderToStaticMarkup(<TagPicker onClose={() => {}} />);
    const inline = renderToStaticMarkup(<TagPicker inline onClose={() => {}} />);
    expect(alone).not.toContain('overlayInline');
    expect(alone).not.toContain('containerInline');
    expect(inline).toContain('overlayInline');
    expect(inline).toContain('containerInline');
  });

  it('is drawn from tokens only', () => {
    expect(css).not.toMatch(/#[0-9a-fA-F]{3,8}\b/);
    expect(css).not.toMatch(/rgba?\(/);
    expect(css).toContain('height: var(--detail-menu-item)');
    const tokens = read('styles/tokens.css');
    const used = css.match(/var\(--detail-menu-[a-z-]+\)/g) ?? [];
    expect(used.length).toBeGreaterThan(0);
    for (const name of used) {
      expect(tokens).toContain(`${name.slice(4, -1)}:`);
    }
  });

  it('opens under its button in the task details', () => {
    const panel = read('features/tasks/DetailPanel.tsx');
    expect(panel).toMatch(/<TagPicker\s+inline\s+taskId=\{currentTask\.id\}/);
    expect(panel).not.toContain('Tag Picker Modal');
  });
});
```

### Step 3: the new size

All of this step is in `src/renderer/styles/tokens.css`.

Replace:

```css
  --detail-menu-inset: 3px;
```

With:

```css
  --detail-menu-inset: 3px;
  --detail-menu-tag: 210px;         /* inside the tag pop-up */
```

### Step 4: the tag pop-up's styles

Overwrite `src/renderer/features/tags/TagPicker.module.css` with exactly this content. Remove everything that was in the file before.

```css
/* The tag pop-up. On its own (opened from a task row) it stands in the middle of the window on a backdrop. */
.overlay {
  position: fixed;
  inset: 0;
  z-index: var(--z-modal);
  background: var(--dialog-scrim);
  display: flex;
  align-items: center;
  justify-content: center;
}

/* Inside a pop-up that has its own place, there is no backdrop */
.overlayInline {
  position: static;
  z-index: auto;
  background: none;
  display: block;
}

.popoverContainer {
  position: relative;
  box-sizing: border-box;
  width: calc(var(--detail-menu-tag) + 2 * var(--detail-menu-padding) + 2 * var(--space-px));
  max-width: 90vw;
  padding: var(--detail-menu-padding);
  background: var(--surface-overlay);
  border: var(--space-px) solid var(--border-default);
  border-radius: var(--detail-menu-radius);
  box-shadow: var(--shadow-xl);
  display: flex;
  flex-direction: column;
  color: var(--text-primary);
  animation: fadeInScale 0.15s cubic-bezier(0.16, 1, 0.3, 1);
}

/* Inside a pop-up, the pop-up's own box is the one that shows */
.containerInline {
  width: var(--detail-menu-tag);
  padding: 0;
  background: none;
  border: none;
  border-radius: 0;
  box-shadow: none;
  animation: none;
}

@keyframes fadeInScale {
  from {
    opacity: 0;
    transform: scale(0.96) translateY(-4px);
  }
  to {
    opacity: 1;
    transform: scale(1) translateY(0);
  }
}

.header {
  display: flex;
  align-items: center;
  gap: var(--detail-menu-gap);
  height: var(--detail-menu-field);
  margin-bottom: var(--space-1);
  padding: 0 var(--detail-menu-item-padding);
  border-radius: var(--detail-chip-radius);
  background: var(--surface-hover);
}

.searchIcon {
  width: var(--size-icon);
  height: var(--size-icon);
  flex-shrink: 0;
  color: var(--text-tertiary);
}

.searchInput {
  flex: 1;
  min-width: 0;
  background: transparent;
  border: none;
  color: var(--text-primary);
  font-size: var(--detail-chip-size);
  outline: none;
  font-family: inherit;
}

.searchInput::placeholder {
  color: var(--text-tertiary);
}

.tagList {
  max-height: 260px;
  overflow-y: auto;
  display: flex;
  flex-direction: column;
}

.tagItem {
  display: flex;
  align-items: center;
  flex-shrink: 0;
  gap: var(--detail-menu-gap);
  width: 100%;
  height: var(--detail-menu-item);
  padding: 0 var(--detail-menu-item-padding);
  border: none;
  border-radius: var(--detail-chip-radius);
  background: transparent;
  color: var(--text-primary);
  font-family: inherit;
  font-size: var(--detail-sub-size);
  text-align: left;
  cursor: pointer;
  transition: background-color var(--transition-fast);
}

.tagItem:hover,
.tagItemActive {
  background: var(--surface-hover);
}

.tagItemSelected {
  font-weight: var(--weight-regular);
}

.hashMark {
  width: var(--size-icon);
  height: var(--size-icon);
  flex-shrink: 0;
}

.tagName {
  flex: 1;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.checkMark {
  font-size: var(--detail-sub-size);
  color: var(--text-secondary);
}

.createSection {
  margin-top: var(--space-1);
  padding: var(--space-2) var(--detail-menu-inset) var(--detail-menu-inset);
  border-top: var(--space-px) solid var(--border-default);
  display: flex;
  flex-direction: column;
  gap: var(--space-2);
}

.createLabel {
  font-size: var(--text-xs);
  color: var(--text-secondary);
  font-weight: var(--weight-medium);
}

.colorPalette {
  display: flex;
  align-items: center;
  gap: var(--space-1-5);
  flex-wrap: wrap;
  padding: var(--space-1) 0;
}

.colorSwatch {
  width: 18px;
  height: 18px;
  padding: 0;
  border-radius: 50%;
  border: 2px solid transparent;
  cursor: pointer;
  transition:
    transform var(--transition-fast),
    border-color var(--transition-fast);
}

.colorSwatch:hover {
  transform: scale(1.2);
}

.colorSwatchSelected {
  border-color: var(--text-primary);
  transform: scale(1.2);
}

.createButtonRow {
  display: flex;
  justify-content: flex-end;
  gap: var(--space-2);
}

.confirmBtn {
  height: var(--detail-menu-field);
  padding: 0 var(--space-3);
  border: none;
  border-radius: var(--detail-chip-radius);
  background: var(--accent);
  color: var(--text-on-accent);
  font-family: inherit;
  font-size: var(--detail-chip-size);
  font-weight: var(--weight-semibold);
  cursor: pointer;
  transition: opacity var(--transition-fast);
}

.confirmBtn:hover {
  opacity: 0.92;
}

.emptyNotice {
  padding: var(--space-4);
  text-align: center;
  font-size: var(--text-xs);
  color: var(--text-tertiary);
}

.treeItem {
  display: flex;
  flex-direction: column;
}

.treeIndent {
  display: inline-block;
  width: 14px;
}
```

### Step 5: the tag pop-up's code

All of this step is in `src/renderer/features/tags/TagPicker.tsx`.

#### 5a: the two marks and the setting

Replace:

```tsx
export interface TagPickerProps {
  taskId?: string;
  selectedTagIds?: string[];
  onSelectTag?: (tag: Tag) => void;
  onClose: () => void;
}

export function TagPicker({
  taskId,
  selectedTagIds = [],
  onSelectTag,
  onClose,
}: TagPickerProps): React.ReactElement {
```

With:

```tsx
/** The magnifier in the search line. */
function SearchIcon() {
  return (
    <svg className={styles.searchIcon} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <circle cx="11" cy="11" r="7" />
      <line x1="20" y1="20" x2="16.5" y2="16.5" />
    </svg>
  );
}

/** The "#" before a tag's name, in the tag's own colour. */
function HashMark({ color }: { color?: string | null }) {
  return (
    <svg className={styles.hashMark} viewBox="0 0 24 24" fill="none" stroke="currentColor" color={color ?? 'var(--tag-gray)'} strokeWidth="3" strokeLinecap="round" aria-hidden="true">
      <line x1="5" y1="9" x2="20" y2="9" />
      <line x1="4" y1="15" x2="19" y2="15" />
      <line x1="10" y1="4" x2="8" y2="20" />
      <line x1="16" y1="4" x2="14" y2="20" />
    </svg>
  );
}

export interface TagPickerProps {
  taskId?: string;
  selectedTagIds?: string[];
  onSelectTag?: (tag: Tag) => void;
  onClose: () => void;
  /** Set when the picker sits inside a pop-up that has its own place: then it has no backdrop. */
  inline?: boolean;
}

export function TagPicker({
  taskId,
  selectedTagIds = [],
  onSelectTag,
  onClose,
  inline = false,
}: TagPickerProps): React.ReactElement {
```

#### 5b: a "#" in the tag's colour, in the tree

Replace:

```tsx
            <span
              className={styles.tagColorDot}
              style={{ background: node.tag?.color ?? 'var(--tag-gray)' }}
            />
```

With:

```tsx
            <HashMark color={node.tag?.color} />
```

#### 5c: a "#" in the tag's colour, in the search results

Replace:

```tsx
                    <span
                      className={styles.tagColorDot}
                      style={{ background: tag.color ?? 'var(--tag-gray)' }}
                    />
```

With:

```tsx
                    <HashMark color={tag.color} />
```

#### 5d: no backdrop when it sits in a pop-up

Replace:

```tsx
      className={styles.overlay}

```

With:

```tsx
      className={`${styles.overlay} ${inline ? styles.overlayInline : ''}`}

```

#### 5e: no box of its own when it sits in a pop-up

Replace:

```tsx
        className={styles.popoverContainer}

```

With:

```tsx
        className={`${styles.popoverContainer} ${inline ? styles.containerInline : ''}`}

```

#### 5f: a magnifier in place of the emoji

Replace:

```tsx
          <span className={styles.searchIcon}>🏷️</span>
```

With:

```tsx
          <SearchIcon />
```

#### 5g: no close button

Replace:

```tsx
          <button
            type="button"
            className={styles.closeButton}
            onClick={onClose}
            aria-label="Close Tag Picker"
          >
            ✕
          </button>
        </div>

        <div className={styles.tagList}>
```

With:

```tsx
        </div>

        <div className={styles.tagList}>
```

### Step 6: the tag pop-up in the task details

All of this step is in `src/renderer/features/tasks/DetailPanel.tsx`.

#### 6a: open it under the button

Replace:

```tsx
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
```

With:

```tsx
            <RadixPopover.Root open={isTagPickerOpen} onOpenChange={setIsTagPickerOpen}>
              <RadixPopover.Trigger asChild>
                <button type="button" className={styles.addChipBtn} aria-label="Add tag">
                  {taskTags.length === 0 ? (
                    <>
                      <HashIconSvg />
                      Tag
                    </>
                  ) : (
                    '+'
                  )}
                </button>
              </RadixPopover.Trigger>
              <RadixPopover.Portal container={portalContainer}>
                <RadixPopover.Content
                  className={styles.glassContent}
                  align="start"
                  side="bottom"
                  sideOffset={4}
                  collisionPadding={8}
                >
                  <TagPicker
                    inline
                    taskId={currentTask.id}
                    selectedTagIds={taskTags.map((t) => t.id)}
                    onClose={() => setIsTagPickerOpen(false)}
                  />
                </RadixPopover.Content>
              </RadixPopover.Portal>
            </RadixPopover.Root>
```

#### 6b: take out the old place for it

Replace:

```tsx
      {/* Tag Picker Modal */}
      {isTagPickerOpen && (
        <TagPicker
          taskId={currentTask.id}
          selectedTagIds={taskTags.map((t) => t.id)}
          onClose={() => setIsTagPickerOpen(false)}
        />
      )}

      {/* Recurrence Picker Modal */}
```

With:

```tsx
      {/* Recurrence Picker Modal */}
```

### Step 7: take the "after" pictures

```powershell
npm run build
```

```powershell
node scripts/rebuild/shot-screens.cjs p21-after task-detail
```

Expected: the same lines as step 1, ending `2 pictures in docs\rebuild\shots\screens\p21-after`.

The pictures show the panel with no pop-up open, so they cannot show this plan's change. They only show that nothing else moved. The pop-up is checked at review.

## Common mistakes to avoid

- Giving a tag's "#" its colour with `style`. It uses the `color` of the SVG, as in step 5a.
- Leaving the old tag picker at the bottom of `DetailPanel.tsx` as well. Step 6b takes it out.
- Removing the picker's use from the task row (`TaskCard.tsx`). It stays as it is.
- Adding a library or another icon file.
- Editing an existing test, or changing the new one to fit the code.
- Running `npm run dev` to look at the result. It opens the owner's real tasks. Use only the screenshot script.

## Done when

| Check | Expected |
|---|---|
| `git status --short -uall -- src tests` | Exactly five lines: four files marked `M` and the new test marked `??` |
| `git diff --numstat -- src` | `81  74` TagPicker.module.css, `30  19` TagPicker.tsx, `30  24` DetailPanel.tsx, `1  0` tokens.css. Other numbers mean a step was not copied exactly |
| `npm run build` | Finishes without errors |
| `npm test -- --exclude ".claude/**" --exclude "**/node_modules/**"` | All pass: 215 files and 1810 tests. If any test fails, run the command a second time and report the failing test's name and both results. Do not change a test |
| `npm run lint` | The command **ends with an error, and that is expected**: 9 errors and 59 warnings existed before this plan. The numbers must not be higher. Fix none of them |
| The line of that test run that starts `[Bundle Size Test] Initial CSS bundle size` | Copy it into the report |
| Compare `task-detail-light.png` and `task-detail-dark.png` in `p21-after` with `p21-before` | The same. The small shapes of tags elsewhere are picked at random on every run |
