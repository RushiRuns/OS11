# Plan 31: a project's menus

Follow `AGENTS.md` at the project root.

## Goal

Make the three menus of a project match the design: the three-dot menu in the project header, the menu you get by right-clicking a project in the sidebar, and the "Project views" menu (right-click the view button in the header).

- Drawn line icons instead of emoji.
- Rows written like a sentence: "Delete project", not "Delete Project".
- The number of milestones at the right end of its row.
- In "Project views", a plain tick for each view that is on, instead of a filled box. No shadow.

What every row does stays the same.

## Design

All in `docs/rebuild/designs/31-project-menus/`.

| Picture | What it shows |
|---|---|
| `project-actions-light.png` and `-dark.png` | The three-dot menu |
| `project-context-light.png` and `-dark.png` | The sidebar right-click menu |
| `project-views-manage-light.png` and `-dark.png` | The "Project views" menu |

Match the **menus only**.

Where the app differs from the pictures, on purpose:

- "Group by" has no ">" at its right end. It opens no second menu: it shows the "Group by" choice in the header, as today.
- With custom grouping on, there is one more row, "Hide empty sections", with a tick on the left when it is on.
- The pictures have another project open behind the menu, and a box of milestones. Ignore that.

Not part of this plan: the "New project" window and any other menu.

## Files you may edit

1. `src/renderer/features/projects/ProjectMenuIcons.tsx` (new)
2. `src/renderer/features/lists/ListContextMenu.module.css`
3. `src/renderer/features/projects/ProjectHeader.tsx`
4. `src/renderer/features/projects/ProjectHeader.module.css`
5. `src/renderer/features/projects/ProjectContextMenu.tsx`
6. `src/renderer/features/projects/ViewSwitcher.tsx`
7. `src/renderer/features/projects/ViewSwitcher.module.css`
8. `tests/unit/project-menus-look.test.ts` (new)

Nothing else.

## Steps

**Replace** and **With** mean: the first block is code that is in the file now. Put the second block in its place. Keep the spaces at the start of each line exactly as shown, and change nothing between or around the blocks.

If a block is not in the file exactly as written, stop and tell the owner.

### Step 1: take the "before" pictures

```powershell
npm run build
```

```powershell
node scripts/rebuild/shot-screens.cjs p31-before project-menu project-actions project-views
```

Expected: the lines `saved project-menu`, `saved project-actions`, `saved project-views`, then `6 pictures in docs\rebuild\shots\screens\p31-before`.

A see-through copy of the app runs for a few minutes and closes by itself. Only its tray icon shows. Do not click it. If a line starts `FAILED`, run the command once more and report both results. If it is still running after eight minutes, stop and tell the owner.

### Step 2: create the test

Create `tests/unit/project-menus-look.test.ts` with exactly this content. It describes what the menus must draw. Do not change it later.

```ts
import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import path from 'node:path';

const read = (file: string): string =>
  readFileSync(path.resolve(process.cwd(), 'src/renderer/features/projects', file), 'utf8');

const header = read('ProjectHeader.tsx');
const context = read('ProjectContextMenu.tsx');
const switcher = read('ViewSwitcher.tsx');
const switcherCss = read('ViewSwitcher.module.css');

const rule = (selector: string): string => {
  const start = switcherCss.indexOf(`${selector} {`);
  return start === -1 ? '' : switcherCss.slice(start, switcherCss.indexOf('}', start));
};

describe("A project's menus", () => {
  it('draw their icons instead of using emoji', () => {
    for (const source of [header, context]) {
      expect(source).toContain('<ProjectMenuIcon name="trash" />');
      expect(source).not.toMatch(/☑|☐|🗂|📑|📥|📊|📝|🖨|📌|✏|🛠|🚀|🗑|◆|▸/);
    }
  });

  it('write their rows like a sentence', () => {
    for (const source of [header, context]) {
      expect(source).toContain('Delete project');
      expect(source).toContain('Archive project');
      expect(source).not.toMatch(/Delete Project|Archive Project|Edit Project/);
    }
    expect(switcher).toContain('Project views');
  });

  it('tick the views that are on, without a box or a shadow', () => {
    expect(switcher).not.toContain('popoverCheckbox');
    expect(switcher).toContain('popoverTick');
    expect(rule('.popoverMenu')).not.toContain('box-shadow');
  });
});
```

### Step 3: the icons

Create `src/renderer/features/projects/ProjectMenuIcons.tsx` with exactly this content.

```tsx
import React from 'react';

/** Line icons for a project's menus */
const PATHS = {
  group: <path d="M8 6h13M8 12h13M8 18h13M3 6h.01M3 12h.01M3 18h.01" />,
  milestone: <path d="M12 3l9 9-9 9-9-9z" />,
  template: (
    <>
      <rect x="9" y="9" width="12" height="12" rx="2" />
      <path d="M5 15V5a2 2 0 0 1 2-2h8" />
    </>
  ),
  export: <path d="M12 3v12M7 11l5 5 5-5M5 21h14" />,
  archive: (
    <>
      <rect x="3" y="4" width="18" height="5" rx="1" />
      <path d="M5 9v10a1 1 0 0 0 1 1h12a1 1 0 0 0 1-1V9M10 13h4" />
    </>
  ),
  someday: (
    <>
      <circle cx="12" cy="12" r="9" />
      <path d="M12 7v5l3 2" />
    </>
  ),
  trash: <path d="M4 7h16M10 7V4h4v3M6 7l1 13h10l1-13M10 11v5M14 11v5" />,
  pin: <path d="M12 16v6M8 3h8M9 3v7l-3 6h12l-3-6V3" />,
  edit: <path d="M4 20h4L19 9l-4-4L4 16zM13.5 6.5l4 4" />,
  folder: <path d="M3 6a1 1 0 0 1 1-1h5l2 2h8a1 1 0 0 1 1 1v10a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1z" />,
  tools: <path d="M14.5 6a4.5 4.5 0 0 0-5 6L3 18.5l2.5 2.5 6.5-6.5a4.5 4.5 0 0 0 6-5l-3 3-3.5-3.5z" />,
  chevron: <path d="m9 6 6 6-6 6" />,
  check: <path d="m5 12 5 5 9-10" />,
};

export function ProjectMenuIcon({ name }: { name: keyof typeof PATHS }): React.ReactElement {
  return (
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
      {PATHS[name]}
    </svg>
  );
}
```

### Step 4: the shared menu styles

All of this step is in `src/renderer/features/lists/ListContextMenu.module.css`.

Replace:

```css
.submenuArrow {
  margin-left: auto;
  font-size: 10px;
  color: var(--text-tertiary);
}
```

With:

```css
.submenuArrow {
  display: inline-flex;
  margin-left: auto;
  font-size: 10px;
  color: var(--text-tertiary);
}

/* A number at the right end of a row */
.itemNote {
  display: inline-flex;
  margin-left: auto;
  font-size: var(--text-sm);
  color: var(--text-tertiary);
  font-variant-numeric: tabular-nums;
}
```

### Step 5: the three-dot menu

All of this step is in `src/renderer/features/projects/ProjectHeader.tsx`. Do the parts in order.

#### 5a: the icons

Replace:

```tsx
import menuStyles from '../lists/ListContextMenu.module.css';
```

With:

```tsx
import menuStyles from '../lists/ListContextMenu.module.css';
import { ProjectMenuIcon } from './ProjectMenuIcons.js';
```

#### 5b: the menu's new width and height

Replace:

```tsx
  const menuWidth = 190;
  const menuHeight = 220;
```

With:

```tsx
  const menuWidth = 206;
  const menuHeight = 320;
```

#### 5c: "Export" opens beside its own row

Replace:

```tsx
  const exportSubmenuPosY = Math.max(8, Math.min(posY + 70, window.innerHeight - 150));
```

With:

```tsx
  // How far down the menu the "Export" row is: "Group by" rows come before it in the list view
  const exportRowTop = currentView === 'list' ? (groupBy === 'custom' ? 131 : 101) : 60;
  const exportSubmenuPosY = Math.max(8, Math.min(posY + exportRowTop, window.innerHeight - 150));
```

#### 5d: the three dots stay lit while the menu is open

Replace:

```tsx
            aria-label="Project actions"
            title="Project actions"
```

With:

```tsx
            aria-label="Project actions"
            aria-expanded={isMenuOpen}
            title="Project actions"
```

#### 5e: "Group by"

Replace:

```tsx
                    <span>🗂️</span>
```

With:

```tsx
                    <span className={menuStyles.itemIcon}>
                      <ProjectMenuIcon name="group" />
                    </span>
```

#### 5f: "Hide empty sections" with a drawn tick

Replace:

```tsx
                      <span>{isHideEmpty ? '☑' : '☐'}</span>
```

With:

```tsx
                      <span className={menuStyles.itemIcon}>
                        {isHideEmpty && <ProjectMenuIcon name="check" />}
                      </span>
```

#### 5g: "Milestones" with the number on the right

Replace:

```tsx
                <span>◆</span>
                <span>Milestones ({milestones.length})</span>
```

With:

```tsx
                <span className={menuStyles.itemIcon}>
                  <ProjectMenuIcon name="milestone" />
                </span>
                <span>Milestones</span>
                {milestones.length > 0 && (
                  <span className={menuStyles.itemNote}>{milestones.length}</span>
                )}
```

#### 5h: "Template"

Replace:

```tsx
                <span>📑</span>
```

With:

```tsx
                <span className={menuStyles.itemIcon}>
                  <ProjectMenuIcon name="template" />
                </span>
```

#### 5i: "Export", then a line

Replace:

```tsx
                <span style={{ display: 'flex', alignItems: 'center', gap: 'var(--menu-item-gap)' }}>
                  <span>📥</span>
                  <span>Export</span>
                </span>
                <span className={menuStyles.submenuArrow}>▸</span>
              </button>
```

With:

```tsx
                <span className={menuStyles.itemIcon}>
                  <ProjectMenuIcon name="export" />
                </span>
                <span>Export</span>
                <span className={menuStyles.submenuArrow}>
                  <ProjectMenuIcon name="chevron" />
                </span>
              </button>

              <div className={menuStyles.separator} />
```

#### 5j: "Archive project"

Replace:

```tsx
                <span>📦</span>
                <span>{project.status === 'archived' ? 'Unarchive Project' : 'Archive Project'}</span>
```

With:

```tsx
                <span className={menuStyles.itemIcon}>
                  <ProjectMenuIcon name="archive" />
                </span>
                <span>{project.status === 'archived' ? 'Unarchive project' : 'Archive project'}</span>
```

#### 5k: "Park in Someday"

Replace:

```tsx
                  <span>{project.is_someday === 1 ? '🚀' : '📦'}</span>
                  <span>{project.is_someday === 1 ? 'Unpark Project' : 'Park in Someday'}</span>
```

With:

```tsx
                  <span className={menuStyles.itemIcon}>
                    <ProjectMenuIcon name="someday" />
                  </span>
                  <span>{project.is_someday === 1 ? 'Unpark project' : 'Park in Someday'}</span>
```

#### 5l: "Delete project"

Replace:

```tsx
                <span>🗑️</span>
                <span>Delete Project</span>
```

With:

```tsx
                <span className={menuStyles.itemIcon}>
                  <ProjectMenuIcon name="trash" />
                </span>
                <span>Delete project</span>
```

#### 5m: the three export choices, in words only

Replace:

```tsx
                  <span>📊</span>
                  <span>CSV Spreadsheet</span>
```

With:

```tsx
                  <span>CSV spreadsheet</span>
```

#### 5n: the second export choice

Replace:

```tsx
                  <span>📝</span>
                  <span>Markdown Outline</span>
```

With:

```tsx
                  <span>Markdown outline</span>
```

#### 5o: the third export choice

Replace:

```tsx
                  <span>🖨️</span>
                  <span>Print to PDF</span>
```

With:

```tsx
                  <span>Print to PDF</span>
```

### Step 6: the three dots' style

All of this step is in `src/renderer/features/projects/ProjectHeader.module.css`.

Replace:

```css
.moreBtn:hover {
  background-color: var(--surface-hover);
  color: var(--text-primary);
}
```

With:

```css
.moreBtn:hover {
  background-color: var(--surface-hover);
  color: var(--text-primary);
}

.moreBtn[aria-expanded='true'] {
  background-color: var(--surface-hover);
  color: var(--accent);
}
```

### Step 7: the sidebar right-click menu

All of this step is in `src/renderer/features/projects/ProjectContextMenu.tsx`. Do the parts in order.

#### 7a: the icons

Replace:

```tsx
import styles from '../lists/ListContextMenu.module.css';
```

With:

```tsx
import styles from '../lists/ListContextMenu.module.css';
import { ProjectMenuIcon } from './ProjectMenuIcons.js';
```

#### 7b: the menu's new width and height

Replace:

```tsx
  const menuWidth = 190;
  const menuHeight = 240;
```

With:

```tsx
  const menuWidth = 200;
  const menuHeight = 270;
```

#### 7c: "Move to area" opens level with its own row

Replace:

```tsx
  const submenuPosY = Math.min(Math.max(8, posY + 65), window.innerHeight - submenuHeight - 8);
```

With:

```tsx
  const submenuPosY = Math.min(Math.max(8, posY + 60), window.innerHeight - submenuHeight - 8);
```

#### 7d: give the menu that width

Replace:

```tsx
        style={{ left: posX, top: posY }}
```

With:

```tsx
        style={{ left: posX, top: posY, minWidth: menuWidth }}
```

#### 7e: "Pin to top"

Replace:

```tsx
            <span>📌</span>
            <span>{(project.is_pinned ?? 0) === 1 ? 'Unpin from Top' : 'Pin to Top'}</span>
```

With:

```tsx
            <span className={styles.itemIcon}>
              <ProjectMenuIcon name="pin" />
            </span>
            <span>{(project.is_pinned ?? 0) === 1 ? 'Unpin from top' : 'Pin to top'}</span>
```

#### 7f: "Edit project"

Replace:

```tsx
          <span>✏️</span>
          <span>Edit Project</span>
```

With:

```tsx
          <span className={styles.itemIcon}>
            <ProjectMenuIcon name="edit" />
          </span>
          <span>Edit project</span>
```

#### 7g: "Move to area", then a line

Replace:

```tsx
          <span style={{ display: 'flex', alignItems: 'center', gap: 'var(--menu-item-gap)' }}>
            <span>📁</span>
            <span>Move to Area</span>
          </span>
          <span className={styles.submenuArrow}>▸</span>
        </button>
```

With:

```tsx
          <span className={styles.itemIcon}>
            <ProjectMenuIcon name="folder" />
          </span>
          <span>Move to area</span>
          <span className={styles.submenuArrow}>
            <ProjectMenuIcon name="chevron" />
          </span>
        </button>

        <div className={styles.separator} />
```

#### 7h: "Archive project"

Replace:

```tsx
          <span>📦</span>
          <span>{project.status === 'archived' ? 'Unarchive Project' : 'Archive Project'}</span>
```

With:

```tsx
          <span className={styles.itemIcon}>
            <ProjectMenuIcon name="archive" />
          </span>
          <span>{project.status === 'archived' ? 'Unarchive project' : 'Archive project'}</span>
```

#### 7i: "Park in Someday"

Replace:

```tsx
            <span>{project.is_someday === 1 ? '🚀' : '📦'}</span>
            <span>{project.is_someday === 1 ? 'Unpark Project' : 'Park in Someday'}</span>
```

With:

```tsx
            <span className={styles.itemIcon}>
              <ProjectMenuIcon name="someday" />
            </span>
            <span>{project.is_someday === 1 ? 'Unpark project' : 'Park in Someday'}</span>
```

#### 7j: "Developer tools"

Replace:

```tsx
          <span>🛠️</span>
          <span>Developer Tools</span>
```

With:

```tsx
          <span className={styles.itemIcon}>
            <ProjectMenuIcon name="tools" />
          </span>
          <span>Developer tools</span>
```

#### 7k: "Delete project"

Replace:

```tsx
          <span>🗑️</span>
          <span>Delete Project</span>
```

With:

```tsx
          <span className={styles.itemIcon}>
            <ProjectMenuIcon name="trash" />
          </span>
          <span>Delete project</span>
```

### Step 8: the "Project views" menu

All of this step is in `src/renderer/features/projects/ViewSwitcher.tsx`.

#### 8a: the heading

Replace:

```tsx
          <div className={styles.popoverHeader}>Project Views</div>
```

With:

```tsx
          <div className={styles.popoverHeader}>Project views</div>
```

#### 8b: a slightly larger icon

Replace:

```tsx
                  <span className={styles.cycleIcon}>{renderViewIcon(opt.id, 14)}</span>
```

With:

```tsx
                  <span className={styles.popoverIcon}>{renderViewIcon(opt.id, 15)}</span>
```

#### 8c: a plain tick instead of a box

Replace:

```tsx
                <span
                  className={`${styles.popoverCheckbox} ${
                    isEnabled ? styles.popoverCheckboxChecked : ''
                  }`}
                >
                  {isEnabled && <CheckIcon size={10} />}
                </span>
```

With:

```tsx
                <span className={styles.popoverTick}>{isEnabled && <CheckIcon size={13} />}</span>
```

### Step 9: the "Project views" style

All of this step is in `src/renderer/features/projects/ViewSwitcher.module.css`.

Replace everything from the line `.popoverMenu {` to the end of the file with:

```css
.popoverMenu {
  position: absolute;
  top: calc(100% + 6px);
  right: 0;
  z-index: 1000;
  display: flex;
  flex-direction: column;
  min-width: 196px;
  padding: var(--menu-padding);
  background-color: var(--surface-overlay);
  border: 1px solid var(--border-default);
  border-radius: var(--menu-radius);
}

.popoverHeader {
  padding: var(--space-1) var(--menu-item-padding);
  font-size: var(--text-sm);
  font-weight: var(--weight-semibold);
  color: var(--text-tertiary);
}

.popoverItem {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: var(--menu-item-gap);
  width: 100%;
  height: var(--menu-item-height);
  padding: 0 var(--menu-item-padding);
  background: transparent;
  border: none;
  border-radius: var(--menu-item-radius);
  color: var(--text-primary);
  font-size: var(--text-base);
  text-align: left;
  cursor: pointer;
  transition: background-color var(--transition-fast);
}

.popoverItem:hover:not(:disabled) {
  background-color: var(--surface-hover);
}

.popoverItem:disabled {
  opacity: 0.45;
  cursor: not-allowed;
}

.popoverItemLeft {
  display: flex;
  align-items: center;
  gap: var(--menu-item-gap);
}

.popoverIcon {
  display: inline-flex;
  color: var(--text-secondary);
}

.popoverTick {
  display: inline-flex;
  width: var(--menu-icon-size);
  color: var(--text-secondary);
}
```

### Step 10: take the "after" pictures

```powershell
npm run build
```

```powershell
node scripts/rebuild/shot-screens.cjs p31-after project-menu project-actions project-views
```

Expected: the same lines as step 1, ending `6 pictures in docs\rebuild\shots\screens\p31-after`.

## Common mistakes to avoid

- Changing what a row does, or the order of the rows.
- Leaving an emoji in either menu. The areas' own icons in "Move to area" are the owner's choice and stay.
- Changing the other menus that use `ListContextMenu.module.css`.
- Changing an old test, or changing the new test to fit the code.
- Running `npm run dev` to look at the result. It opens the owner's real tasks. Use only the screenshot script.

## Done when

| Check | Expected |
|---|---|
| `git status --short -uall -- src tests` | Exactly eight lines: six files marked `M` and two new files marked `??` |
| `git diff --numstat -- src tests` | `10  0` ListContextMenu.module.css, `37  20` ProjectContextMenu.tsx, `5  0` ProjectHeader.module.css, `45  23` ProjectHeader.tsx, `21  29` ViewSwitcher.module.css, `3  9` ViewSwitcher.tsx. Other numbers mean a step was not copied exactly |
| `npm run build` | Finishes without errors |
| `npm test -- --exclude ".claude/**" --exclude "**/node_modules/**"` | All pass: 225 files and 1852 tests. One speed check in `matchTaskSearch.test.ts` sometimes fails on a busy computer. If any test fails, run the command a second time and report the failing test's name and both results. Do not change a test |
| `npm run lint` | The command **ends with an error, and that is expected**: 9 errors and 59 warnings existed before this plan. The numbers must not be higher. Fix none of them |
| The line of that test run that starts `[Bundle Size Test] Initial CSS bundle size` | Copy it into the report |
| Compare `project-actions-light.png` in `p31-after` with `p31-before` and the design picture | The three dots are lit; the menu reads "Group by", a line, "Milestones" with a number at the right, "Template", "Export" with ">", a line, "Archive project", "Park in Someday", a line, "Delete project" in red; line icons, no emoji |
| Compare `project-menu-light.png` in `p31-after` with `p31-before` and `project-context-light.png` | "Pin to top", "Edit project", "Move to area" with ">", a line, "Archive project", "Park in Someday", a line, "Developer tools", a line, "Delete project" in red; line icons, no emoji. The page behind is My Day |
| Compare `project-views-light.png` in `p31-after` with `p31-before` and `project-views-manage-light.png` | "Project views" in small grey words; List, Board, Timeline, Calendar, Table, each with a tick on the right; no boxes |
| Open the three `-dark.png` pictures in `p31-after` | The same on dark grey; icons, lines and ticks can be seen |
