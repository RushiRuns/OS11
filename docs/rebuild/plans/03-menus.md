# Plan 03: menus

Follow `AGENTS.md` at the project root. This is a styling change, plus three one-line code changes that the new row size needs.

## Goal

Make the app's three kinds of menu (right-click menus, the task menu and drop-down menus) match the new design.

## Design

| Picture | What it shows |
|---|---|
| `docs/rebuild/designs/03-menus/task-menu-light.png` and `-dark.png` | The menu on a task |
| `docs/rebuild/designs/03-menus/area-menu-light.png` and `-dark.png` | The menu on an area |

Match the **panel** (background, border, corners, inner space), the **rows** (height, space, text size, colours), the **dividers**, the **red delete row** and the **priority flag buttons**. The menus have no shadow.

**Ignore everything else in the pictures.** The "Due date" row, the width of the menus, the wording, which icons are used and whether a flag is filled all belong to later plans. The app keeps its own icons, including the emoji in some menus. After this change they will still look different from the pictures. That is correct.

## Files you may edit

1. `src/renderer/styles/tokens.css`
2. `src/renderer/features/lists/ListContextMenu.module.css`
3. `src/renderer/features/tasks/TaskContextMenu.module.css`
4. `src/renderer/components/primitives/DropdownMenu/DropdownMenu.module.css`
5. `src/renderer/features/tasks/TaskContextMenu.tsx` (one line, in step 6)
6. `src/renderer/features/projects/ProjectContextMenu.tsx` (one line, in step 7)
7. `src/renderer/features/projects/ProjectHeader.tsx` (one line, in step 7)

Nothing else.

## Steps

In steps 3 to 7, each **Replace** block is code that is in the file now. Put the **With** block in its place. Change nothing between or around the blocks. If a **Replace** block is not in the file exactly as written, stop and tell the owner.

### Step 1: take the "before" pictures

```powershell
npm run build
```

```powershell
node scripts/rebuild/shot-screens.cjs p03-before menu
```

Expected: `saved task-menu`, `saved project-menu`, `saved profile-menu`, then `6 pictures in docs\rebuild\shots\screens\p03-before`.

The app's window and tray icon appear for a minute or two and close by themselves. Do not click them. If the command is still running after five minutes, stop and tell the owner.

### Step 2: add the menu tokens

In `src/renderer/styles/tokens.css`, find the one line that starts with:

```css
  --size-progress-mark-height: 14px;
```

Add these lines directly under it. Change no other line.

```css

  /* Menus */
  --menu-padding: 6px;
  --menu-radius: 10px;
  --menu-item-height: 30px;
  --menu-item-padding: 9px;
  --menu-item-gap: 10px;
  --menu-item-radius: 6px;
  --menu-icon-size: 15px;
  --menu-separator-gap: 5px;
  --menu-separator-inset: 3px;
  --menu-priority-width: 34px;
  --menu-nested-indent: 34px;
```

### Step 3: right-click menus

All of this step is in `src/renderer/features/lists/ListContextMenu.module.css`.

#### 3a: the panel

Replace:

```css
.menu {
  position: fixed;
  z-index: 1000;
  min-width: 180px;
  background-color: var(--surface-raised);
  border: 1px solid var(--border-subtle);
  border-radius: var(--radius-md);
  box-shadow: var(--shadow-floating);
  padding: var(--space-1);
  display: flex;
  flex-direction: column;
  gap: var(--space-0-5);
  animation: fadeIn 100ms var(--ease-out);
}
```

With:

```css
.menu {
  position: fixed;
  z-index: 1000;
  min-width: 180px;
  background-color: var(--surface-overlay);
  border: 1px solid var(--border-default);
  border-radius: var(--menu-radius);
  padding: var(--menu-padding);
  display: flex;
  flex-direction: column;
  animation: fadeIn 100ms var(--ease-out);
}
```

#### 3b: the rows

Replace:

```css
  gap: var(--space-2);
  width: 100%;
  height: 28px;
  padding: 0 var(--space-2);
  background: transparent;
  border: none;
  border-radius: var(--radius-sm);
```

With:

```css
  gap: var(--menu-item-gap);
  width: 100%;
  height: var(--menu-item-height);
  padding: 0 var(--menu-item-padding);
  background: transparent;
  border: none;
  border-radius: var(--menu-item-radius);
```

#### 3c: the delete row and the icons

Replace:

```css
.menuItemDanger {
  color: var(--color-danger);
}

.menuItemDanger:hover:not(:disabled) {
  background-color: rgba(235, 87, 87, 0.12) !important;
}
```

With:

```css
.menuItemDanger,
.deleteItem {
  color: var(--color-danger);
}

.itemIcon {
  display: inline-flex;
  flex: none;
  justify-content: center;
  width: var(--menu-icon-size);
  color: var(--text-secondary);
}

.menuItemDanger .itemIcon,
.deleteItem .itemIcon {
  color: inherit;
}
```

#### 3d: the divider

Replace:

```css
  margin: var(--space-0-5) 0;
}
```

With:

```css
  margin: var(--menu-separator-gap) var(--menu-separator-inset);
}
```

### Step 4: the task menu

All of this step is in `src/renderer/features/tasks/TaskContextMenu.module.css`.

#### 4a: the panel

Replace:

```css
  background-color: var(--surface-raised);
  border: 1px solid var(--border-subtle);
  border-radius: var(--radius-lg, 12px);
  box-shadow: var(--shadow-high);
  padding: var(--space-1) 0;
  display: flex;
  flex-direction: column;
  z-index: calc(var(--z-dropdown, 100) + 1);
```

With:

```css
  background-color: var(--surface-overlay);
  border: 1px solid var(--border-default);
  border-radius: var(--menu-radius);
  padding: var(--menu-padding);
  display: flex;
  flex-direction: column;
  z-index: calc(var(--z-dropdown, 100) + 1);
```

#### 4b: the rows

Replace:

```css
.item {
  display: flex;
  align-items: center;
  gap: var(--space-2);
  padding: 6px var(--space-3);
  font-family: var(--font-body);
  font-size: var(--text-xs);
```

With:

```css
.item {
  display: flex;
  flex-shrink: 0;
  align-items: center;
  gap: var(--menu-item-gap);
  height: var(--menu-item-height);
  padding: 0 var(--menu-item-padding);
  border-radius: var(--menu-item-radius);
  font-family: var(--font-body);
  font-size: var(--text-base);
```

#### 4c: the delete row

Replace:

```css
.itemDanger {
  color: var(--color-error);
}

.itemDanger:hover {
  background-color: rgba(239, 68, 68, 0.12);
}
```

With:

```css
.itemDanger,
.itemDanger .itemIcon {
  color: var(--color-danger);
}
```

#### 4d: the icons

Replace:

```css
.itemIcon {
  width: 16px;
  height: 16px;
```

With:

```css
.itemIcon {
  width: var(--menu-icon-size);
  height: var(--menu-icon-size);
```

Then replace:

```css
.itemIconSvg {
  width: 15px;
  height: 15px;
}
```

With:

```css
.itemIconSvg {
  width: var(--menu-icon-size);
  height: var(--menu-icon-size);
}
```

#### 4e: the divider and the priority flags

Replace everything from the line `.divider {` down to the closing brace of `.priorityFlagBtnActive`. That is this block:

```css
.divider {
  height: 1px;
  background-color: var(--border-subtle);
  margin: 4px 0;
}

/* Priority flag icon row */
.priorityRow {
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: 4px var(--space-3);
  gap: 6px;
}

.priorityFlagBtn {
  flex: 1;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  height: 28px;
  border-radius: var(--radius-sm, 6px);
  border: 1px solid var(--border-subtle);
  background: var(--surface-base);
  cursor: pointer;
  transition: all var(--transition-fast);
  padding: 0;
}

.priorityFlagBtn:hover {
  background: var(--surface-hover);
  border-color: var(--border-strong, var(--border-subtle));
  transform: translateY(-1px);
}

.priorityFlagBtnActive {
  background: var(--surface-active, rgba(255, 255, 255, 0.08));
  border-color: currentColor;
  box-shadow: 0 0 0 1px currentColor;
}
```

With:

```css
.divider {
  flex-shrink: 0;
  height: 1px;
  background-color: var(--border-subtle);
  margin: var(--menu-separator-gap) var(--menu-separator-inset);
}

/* Priority flag icon row */
.priorityRow {
  display: flex;
  flex-shrink: 0;
  align-items: center;
  justify-content: space-between;
  padding: 0 var(--space-1);
}

.priorityFlagBtn {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: var(--menu-priority-width);
  height: var(--menu-item-height);
  border-radius: var(--menu-item-radius);
  border: none;
  background: transparent;
  cursor: pointer;
  transition: background-color var(--transition-fast);
  padding: 0;
}

.priorityFlagBtn:hover,
.priorityFlagBtnActive {
  background: var(--surface-hover);
}
```

#### 4f: the sub-menu

Replace:

```css
  background-color: var(--surface-raised);
  border: 1px solid var(--border-subtle);
  border-radius: var(--radius-lg, 12px);
  box-shadow: var(--shadow-high);
  padding: var(--space-1) 0;
  display: flex;
  flex-direction: column;
  z-index: calc(var(--z-dropdown, 100) + 2);
```

With:

```css
  background-color: var(--surface-overlay);
  border: 1px solid var(--border-default);
  border-radius: var(--menu-radius);
  padding: var(--menu-padding);
  display: flex;
  flex-direction: column;
  z-index: calc(var(--z-dropdown, 100) + 2);
```

Then replace:

```css
.subNestedItem {
  padding-left: 28px;
}
```

With:

```css
.subNestedItem {
  padding-left: var(--menu-nested-indent);
  color: var(--text-secondary);
}
```

### Step 5: drop-down menus

All of this step is in `src/renderer/components/primitives/DropdownMenu/DropdownMenu.module.css`.

#### 5a: the panel

Replace:

```css
  border-radius: var(--radius-md);
  padding: var(--space-1);
  box-shadow: var(--shadow-md);
  border: 1px solid var(--border-subtle);
```

With:

```css
  border-radius: var(--menu-radius);
  padding: var(--menu-padding);
  border: 1px solid var(--border-default);
```

#### 5b: the rows

Replace:

```css
  font-size: var(--text-sm);
  color: var(--text-primary);
  border-radius: var(--radius-sm);
  display: flex;
  align-items: center;
  gap: var(--space-2);
  padding: var(--space-2) var(--space-3);
```

With:

```css
  font-size: var(--text-base);
  color: var(--text-primary);
  border-radius: var(--menu-item-radius);
  display: flex;
  align-items: center;
  gap: var(--menu-item-gap);
  height: var(--menu-item-height);
  padding: 0 var(--menu-item-padding);
```

#### 5c: the small variant keeps its size

Replace:

```css
.itemCompact {
  font-size: var(--text-xs);
```

With:

```css
.itemCompact {
  height: auto;
  font-size: var(--text-xs);
```

#### 5d: the delete row and the icons

Replace:

```css
.itemDanger {
  color: var(--color-danger);
}

.itemDanger[data-highlighted] {
  background-color: var(--color-danger-muted);
  color: var(--color-danger);
}
```

With:

```css
.item svg {
  color: var(--text-secondary);
}

.itemDanger,
.itemDanger svg {
  color: var(--color-danger);
}

.itemDanger[data-highlighted] {
  background-color: var(--surface-hover);
  color: var(--color-danger);
}
```

#### 5e: the divider

Replace:

```css
  margin: var(--space-1);
}
```

With:

```css
  margin: var(--menu-separator-gap) var(--menu-separator-inset);
}
```

### Step 6: keep the task menu on the screen

The taller rows make the task menu taller than the height the code assumes. In `src/renderer/features/tasks/TaskContextMenu.tsx`, replace this one line:

```tsx
    const estimatedHeight = 270;
```

With:

```tsx
    const estimatedHeight = menuRef.current?.offsetHeight ?? 270;
```

### Step 7: line up the rows that open a sub-menu

Two rows set their own space between icon and text, so they would sit 2px out of line with the others.

In `src/renderer/features/projects/ProjectContextMenu.tsx`, replace this one line (keep its indentation):

```tsx
<span style={{ display: 'flex', alignItems: 'center', gap: 'var(--space-2)' }}>
```

With:

```tsx
<span style={{ display: 'flex', alignItems: 'center', gap: 'var(--menu-item-gap)' }}>
```

Make the same replacement in `src/renderer/features/projects/ProjectHeader.tsx`. Each file has the line once.

### Step 8: take the "after" pictures

```powershell
npm run build
```

```powershell
node scripts/rebuild/shot-screens.cjs p03-after menu
```

Expected: the same lines as step 1, ending `6 pictures in docs\rebuild\shots\screens\p03-after`.

## Common mistakes to avoid

- Changing the width of a menu, or adding the "Due date" row from the design.
- Replacing the emoji icons or renaming menu rows.
- Adding a shadow back.
- Changing any other line of the three `.tsx` files, or editing another `.tsx` file.
- Changing colour tokens, or writing a hex or `rgba()` value.
- Changing the profile menu in the sidebar. It belongs to the sidebar plan.
- Running `npm run dev` to look at the result. It opens the owner's real tasks. Use only the screenshot script.

## Done when

| Check | Expected |
|---|---|
| `git status --short -- src` | Exactly seven lines, one for each file above |
| `git diff --numstat -- src` | `17  11` DropdownMenu.module.css, `22  14` ListContextMenu.module.css, `1  1` ProjectContextMenu.tsx, `1  1` ProjectHeader.tsx, `35  42` TaskContextMenu.module.css, `1  1` TaskContextMenu.tsx, `13  0` tokens.css. Other numbers mean a step was not copied exactly |
| `git grep -n -e rgba -e "!important" -e color-error -e shadow-high -e shadow-floating -- src/renderer/features/lists/ListContextMenu.module.css src/renderer/features/tasks/TaskContextMenu.module.css src/renderer/components/primitives/DropdownMenu/DropdownMenu.module.css` | Prints nothing |
| `npm run build` | Finishes without errors |
| `npm test -- --exclude ".claude/**" --exclude "**/node_modules/**"` | All pass: 192 files and 1691 tests. If any test fails, run the command a second time and report the failing test's name and both results. Do not change a test |
| `npm run lint` | The command **ends with an error, and that is expected**: 10 errors and 59 warnings existed before this plan. The numbers must not be higher. Fix none of them |
| Compare `task-menu-light.png` in `p03-after` with `p03-before` | The menu is white, its rows are taller with larger text, "Delete Task" is red, and only the chosen priority flag has a grey box |
| Compare `project-menu-light.png` | The menu is white and "Delete Project" is red |
| Open both `-dark.png` menu pictures in `p03-after` | All text is readable and nothing overlaps |
