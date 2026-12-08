# Plan 32: the New project window

Follow `AGENTS.md` at the project root.

## Goal

Make the New project window match the design. The "Edit project" window is the same window and changes with it.

- A large icon button, a large name and a description at the top, with no boxes and no heading.
- One quiet row for each property: "Area" and "Views".
- "Folder", "Key result", "Colour" and "Park in Someday" move behind **"Add property"**. A property that is already set has its row straight away.
- Along the bottom: "Enter to create", "Cancel" and "Create project".

Every field is still there, and the project is saved exactly as before.

## Design

All in `docs/rebuild/designs/32-new-project/`.

| Picture | What it shows |
|---|---|
| `new-project-light.png` and `-dark.png` | The window |
| `add-property-light.png` and `-dark.png` | The "Add property" menu |

Match the **window** and the **menu**. The page behind them is another screen with other tasks. Ignore that.

There is no picture of what these rows look like once chosen, or of the "Views" menu. Build them exactly as the code below says:

- "Views" opens a menu with a tick for each view that is on. The default view says "Default". Pointing at another ticked view shows "Make default".
- "Folder" has a "New folder" button beside it, "Colour" shows the seven dots, "Someday" is a tick box.

Not part of this plan: the other windows (New area and so on) and the key result list itself.

## Files you may edit

1. `src/renderer/features/projects/CreateProjectModal.tsx`
2. `src/renderer/features/projects/CreateProjectModal.module.css`
3. `src/renderer/features/projects/ProjectMenuIcons.tsx`
4. `src/renderer/components/primitives/Dialog/Dialog.tsx`
5. `src/renderer/components/primitives/Dialog/Dialog.module.css`
6. `src/renderer/components/primitives/DropdownMenu/DropdownMenu.tsx`
7. `src/renderer/components/primitives/DropdownMenu/DropdownMenu.module.css`
8. `src/renderer/styles/tokens.css`
9. `tests/unit/new-project-look.test.ts` (new)

Nothing else.

## Steps

There are two kinds of change:

- **Replace** and **With**: the first block is code that is in the file now. Put the second block in its place. Keep the spaces at the start of each line exactly as shown, and change nothing between or around the blocks.
- **Replace the whole file**: delete everything in the file and put in exactly the block shown. Add nothing and leave nothing out.

If a block is not in the file exactly as written, stop and tell the owner.

### Step 1: take the "before" pictures

```powershell
npm run build
```

```powershell
node scripts/rebuild/shot-screens.cjs p32-before new-project project-edit
```

Expected: the lines `saved new-project`, `saved project-edit`, then `4 pictures in docs\rebuild\shots\screens\p32-before`.

A see-through copy of the app runs for a few minutes and closes by itself. Only its tray icon shows. Do not click it. If a line starts `FAILED`, run the command once more and report both results. If it is still running after eight minutes, stop and tell the owner.

### Step 2: create the test

Create `tests/unit/new-project-look.test.ts` with exactly this content. It describes what the window must draw. Do not change it later.

```ts
import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import path from 'node:path';

const read = (file: string): string =>
  readFileSync(path.resolve(process.cwd(), 'src/renderer', file), 'utf8');

const modal = read('features/projects/CreateProjectModal.tsx');
const css = read('features/projects/CreateProjectModal.module.css');

const rule = (selector: string): string => {
  const start = css.indexOf(`\n${selector} {`);
  return start === -1 ? '' : css.slice(start, css.indexOf('}', start + 1));
};

describe('The New project window', () => {
  it('is a bare window that draws its own header', () => {
    expect(modal).toContain('bare');
    expect(modal).toContain('placeholder="Project name"');
    expect(modal).toContain('placeholder="Add a description"');
    expect(modal).toContain('Enter to create');
    expect(read('components/primitives/Dialog/Dialog.tsx')).toContain('styles.hiddenTitle');
  });

  it('keeps the less used properties behind "Add property"', () => {
    expect(modal).toContain('Add property');
    for (const property of ['folder', 'keyResult', 'color', 'someday']) {
      expect(modal).toContain(`extras.includes('${property}')`);
    }
  });

  it('chooses views from a menu, with one of them the default', () => {
    expect(modal).toContain('Make default');
    expect(modal).not.toContain('viewChip');
  });

  it('opens its menus above the window', () => {
    expect(rule('.menu')).toContain('calc(var(--z-modal) + 2)');
    expect(rule('.viewsMenu')).toContain('calc(var(--z-modal) + 2)');
  });
});
```

### Step 3: five more icons

All of this step is in `src/renderer/features/projects/ProjectMenuIcons.tsx`.

Replace:

```tsx
  check: <path d="m5 12 5 5 9-10" />,
};
```

With:

```tsx
  check: <path d="m5 12 5 5 9-10" />,
  area: <path d="m12 3 9 5-9 5-9-5zM3 12l9 5 9-5M3 16l9 5 9-5" />,
  target: (
    <>
      <circle cx="12" cy="12" r="9" />
      <circle cx="12" cy="12" r="4" />
    </>
  ),
  colour: (
    <>
      <circle cx="12" cy="12" r="9" />
      <path d="M12 3v9h9" />
    </>
  ),
  plus: <path d="M12 5v14M5 12h14" />,
  down: <path d="m6 9 6 6 6-6" />,
};
```

### Step 4: menu rows with a note at the right

All of this step is in `src/renderer/components/primitives/DropdownMenu/DropdownMenu.tsx`. Do the parts in order.

#### 4a: a note at the right of a row

Replace:

```tsx
  icon?: React.ReactNode;
  danger?: boolean;
```

With:

```tsx
  icon?: React.ReactNode;
  /** Shown at the right end of the row */
  note?: React.ReactNode;
  danger?: boolean;
```

#### 4b: a class for the whole menu

Replace:

```tsx
  compact?: boolean;
}
```

With:

```tsx
  compact?: boolean;
  className?: string;
}
```

#### 4c: take it in

Replace:

```tsx
  compact = false,
}: DropdownMenuProps): React.ReactElement {
```

With:

```tsx
  compact = false,
  className,
}: DropdownMenuProps): React.ReactElement {
```

#### 4d: use the class

Replace:

```tsx
          className={styles.content}
```

With:

```tsx
          className={className ? `${styles.content} ${className}` : styles.content}
```

#### 4e: draw the note

Replace:

```tsx
                <span>{item.label}</span>
```

With:

```tsx
                <span>{item.label}</span>
                {item.note && <span className={styles.note}>{item.note}</span>}
```

### Step 5: the note's style

All of this step is in `src/renderer/components/primitives/DropdownMenu/DropdownMenu.module.css`.

Replace:

```css
.item svg {
  color: var(--text-secondary);
}
```

With:

```css
.item svg {
  color: var(--text-secondary);
}

.note {
  display: inline-flex;
  margin-left: auto;
  padding-left: var(--space-4);
  color: var(--text-tertiary);
  font-size: var(--text-sm);
}
```

### Step 6: a window that draws its own header

All of this step is in `src/renderer/components/primitives/Dialog/Dialog.tsx`. Do the parts in order. Other windows do not use the new setting and must look as before.

#### 6a: a new "bare" setting

Replace:

```tsx
  open?: boolean;
  onOpenChange?: (open: boolean) => void;
}
```

With:

```tsx
  open?: boolean;
  onOpenChange?: (open: boolean) => void;
  /** The window draws its own header and footer: no padding, and the title is only read out */
  bare?: boolean;
}
```

#### 6b: take it in

Replace:

```tsx
  open,
  onOpenChange,
}: DialogProps): React.ReactElement {
```

With:

```tsx
  open,
  onOpenChange,
  bare = false,
}: DialogProps): React.ReactElement {
```

#### 6c: use it

Replace:

```tsx
        <RadixDialog.Content className={styles.content}>
          <RadixDialog.Title className={styles.title}>{title}</RadixDialog.Title>
```

With:

```tsx
        <RadixDialog.Content
          className={bare ? `${styles.content} ${styles.bare}` : styles.content}
          {...(bare ? { 'aria-describedby': undefined } : {})}
        >
          <RadixDialog.Title className={bare ? styles.hiddenTitle : styles.title}>
            {title}
          </RadixDialog.Title>
```

### Step 7: its style

All of this step is in `src/renderer/components/primitives/Dialog/Dialog.module.css`.

Replace:

```css
.title {
  font-size: var(--dialog-title-size);
```

With:

```css
/* A window that draws its own header and footer */
.bare {
  display: flex;
  flex-direction: column;
  max-width: var(--dialog-wide);
  padding: 0;
}

.hiddenTitle {
  position: absolute;
  width: 1px;
  height: 1px;
  overflow: hidden;
  clip-path: inset(50%);
  white-space: nowrap;
}

.title {
  font-size: var(--dialog-title-size);
```

### Step 8: new sizes

All of this step is in `src/renderer/styles/tokens.css`.

Replace:

```css
  --dialog-shadow: 0 24px 64px -20px rgba(0, 0, 0, 0.32), 0 4px 14px rgba(0, 0, 0, 0.08);

  /* List header */
```

With:

```css
  --dialog-shadow: 0 24px 64px -20px rgba(0, 0, 0, 0.32), 0 4px 14px rgba(0, 0, 0, 0.08);
  --dialog-wide: 540px;             /* the New project window */

  /* New project window */
  --project-tile-size: 52px;        /* the button that holds the project's icon */
  --project-tile-icon: 26px;
  --project-name-size: 22px;
  --project-label-width: 132px;     /* where the values start */
  --project-menu-width: 250px;

  /* List header */
```

### Step 9: the window's styles

**Replace the whole file** `src/renderer/features/projects/CreateProjectModal.module.css` with:

```css
/* The New project and Edit project window */

.form {
  display: flex;
  flex-direction: column;
  min-height: 0;
}

.head {
  display: flex;
  align-items: flex-start;
  gap: var(--space-4);
  padding: var(--dialog-padding) var(--space-16) var(--space-6) var(--dialog-padding);
  border-bottom: 1px solid var(--border-subtle);
}

.iconWrap {
  position: relative;
  flex-shrink: 0;
}

.iconButton {
  display: flex;
  align-items: center;
  justify-content: center;
  width: var(--project-tile-size);
  height: var(--project-tile-size);
  background: transparent;
  border: 1px solid var(--border-subtle);
  border-radius: var(--menu-radius);
  font-size: var(--project-tile-icon);
  cursor: pointer;
}

.iconButton:hover {
  background-color: var(--surface-hover);
}

.headText {
  display: flex;
  flex: 1;
  flex-direction: column;
  gap: var(--space-1);
  min-width: 0;
}

.nameInput,
.descriptionInput {
  width: 100%;
  padding: 0;
  background: transparent;
  border: none;
  outline: none;
  font-family: var(--font-body);
}

.nameInput {
  height: var(--space-8);
  color: var(--text-primary);
  font-size: var(--project-name-size);
  font-weight: var(--weight-bold);
}

.descriptionInput {
  height: var(--space-6);
  color: var(--text-secondary);
  font-size: var(--text-md);
}

.nameInput::placeholder,
.descriptionInput::placeholder {
  color: var(--text-placeholder);
}

.properties {
  display: flex;
  flex-direction: column;
  min-height: 0;
  overflow-y: auto;
  padding: var(--space-2) var(--dialog-padding);
}

.row {
  display: flex;
  flex-shrink: 0;
  align-items: center;
  min-height: var(--space-10);
}

.rowLabel {
  display: flex;
  flex-shrink: 0;
  align-items: center;
  gap: var(--space-3);
  width: var(--project-label-width);
  color: var(--text-secondary);
  font-size: var(--text-base);
}

.rowValue {
  display: flex;
  flex: 1;
  flex-wrap: wrap;
  align-items: center;
  gap: var(--space-2);
  min-width: 0;
}

.value {
  display: inline-flex;
  align-items: center;
  gap: var(--space-2);
  max-width: 100%;
  height: var(--menu-item-height);
  padding: 0 var(--space-2);
  background: transparent;
  border: none;
  border-radius: var(--menu-item-radius);
  color: var(--text-primary);
  font-size: var(--text-base);
  cursor: pointer;
}

.value:hover,
.value[data-state='open'] {
  background-color: var(--surface-hover);
}

.valueText {
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.chevron {
  display: inline-flex;
  flex-shrink: 0;
  color: var(--text-tertiary);
}

.addButton {
  display: inline-flex;
  flex-shrink: 0;
  align-self: flex-start;
  align-items: center;
  gap: var(--space-3);
  height: var(--space-10);
  padding: 0;
  background: transparent;
  border: none;
  color: var(--text-secondary);
  font-size: var(--text-base);
  cursor: pointer;
}

.addButton:hover {
  color: var(--text-primary);
}

/* Menus open outside the window, so they have to sit above it */
.menu {
  z-index: calc(var(--z-modal) + 2);
  min-width: var(--project-menu-width);
  box-shadow: var(--shadow-popover-glass);
}

.menu svg {
  display: block;
}

.viewsMenu {
  z-index: calc(var(--z-modal) + 2);
  width: var(--project-menu-width);
  padding: var(--menu-padding);
  background: var(--surface-overlay);
  border: 1px solid var(--border-default);
  border-radius: var(--menu-radius);
  box-shadow: var(--shadow-popover-glass);
}

/* The ring belongs to the row you are on, not to the whole menu. Twice, to beat the app's rule */
.menu.menu:focus-visible,
.viewsMenu.viewsMenu:focus-visible {
  box-shadow: var(--shadow-popover-glass);
}

.viewRow {
  display: flex;
  align-items: center;
  border-radius: var(--menu-item-radius);
}

.viewRow:hover {
  background-color: var(--surface-hover);
}

.viewToggle {
  display: flex;
  flex: 1;
  align-items: center;
  gap: var(--menu-item-gap);
  height: var(--menu-item-height);
  padding: 0 var(--menu-item-padding);
  background: transparent;
  border: none;
  color: var(--text-primary);
  font-size: var(--text-base);
  text-align: left;
  cursor: pointer;
}

.viewToggle:disabled {
  cursor: default;
}

.viewTick,
.viewIcon {
  display: inline-flex;
  width: var(--menu-icon-size);
  color: var(--text-secondary);
}

.viewDefault,
.makeDefault {
  padding: 0 var(--menu-item-padding);
  font-size: var(--text-sm);
}

.viewDefault {
  color: var(--text-tertiary);
}

.makeDefault {
  height: var(--menu-item-height);
  background: transparent;
  border: none;
  color: var(--accent);
  cursor: pointer;
  opacity: 0;
}

.viewRow:hover .makeDefault,
.makeDefault:focus-visible {
  opacity: 1;
}

.folderInput {
  flex: 1;
  min-width: 0;
  height: var(--menu-item-height);
  padding: 0 var(--space-2);
  background-color: var(--surface-raised);
  border: 1px solid var(--border-subtle);
  border-radius: var(--menu-item-radius);
  color: var(--text-primary);
  font-family: var(--font-body);
  font-size: var(--text-base);
  outline: none;
}

.folderInput:focus {
  border-color: var(--border-strong);
}

.textButton {
  height: var(--menu-item-height);
  padding: 0 var(--space-2);
  background: transparent;
  border: none;
  border-radius: var(--menu-item-radius);
  color: var(--accent);
  font-size: var(--text-sm);
  font-weight: var(--weight-medium);
  cursor: pointer;
}

.textButton:hover:not(:disabled) {
  background-color: var(--surface-hover);
}

.textButton:disabled {
  opacity: 0.5;
  cursor: not-allowed;
}

.swatches {
  display: flex;
  flex-wrap: wrap;
  gap: var(--space-2);
  padding: 0 var(--space-2);
}

.swatch {
  width: var(--space-5);
  height: var(--space-5);
  border: 2px solid transparent;
  border-radius: var(--radius-full);
  cursor: pointer;
}

.swatchActive {
  border-color: var(--text-primary);
}

.checkRow {
  display: flex;
  align-items: center;
  gap: var(--space-2);
  padding: 0 var(--space-2);
  color: var(--text-primary);
  font-size: var(--text-base);
  cursor: pointer;
}

.checkRow input {
  width: var(--space-4);
  height: var(--space-4);
  accent-color: var(--accent);
}

.footer {
  display: flex;
  align-items: center;
  gap: var(--space-2);
  padding: var(--dialog-footer-padding-y) var(--dialog-footer-padding-x);
  border-top: 1px solid var(--border-subtle);
}

.hint {
  margin-right: auto;
  color: var(--text-tertiary);
  font-size: var(--text-sm);
}

.cancelBtn,
.submitBtn {
  height: var(--dialog-button-height);
  padding: 0 var(--dialog-button-padding);
  border: none;
  border-radius: var(--dialog-button-radius);
  font-size: var(--text-base);
  font-weight: var(--weight-semibold);
  cursor: pointer;
}

.cancelBtn {
  background: transparent;
  color: var(--text-primary);
  font-weight: var(--weight-medium);
}

.cancelBtn:hover:not(:disabled) {
  background-color: var(--surface-hover);
}

.submitBtn {
  background-color: var(--accent-active);
  color: var(--text-on-accent);
}

.submitBtn:hover:not(:disabled) {
  opacity: 0.9;
}

.submitBtn:disabled {
  opacity: 0.5;
  cursor: not-allowed;
}
```

### Step 10: the window

**Replace the whole file** `src/renderer/features/projects/CreateProjectModal.tsx` with:

```tsx
import React, { useState, useEffect } from 'react';
import { Dialog } from '../../components/primitives/Dialog/Dialog.js';
import { DropdownMenu } from '../../components/primitives/DropdownMenu/DropdownMenu.js';
import type { DropdownMenuItemConfig } from '../../components/primitives/DropdownMenu/DropdownMenu.js';
import { Popover } from '../../components/Popover/Popover.js';
import { useProjectStore } from '../../stores/projectStore.js';
import { useListStore } from '../../stores/listStore.js';
import { useAreaStore } from '../../stores/areaStore.js';
import { useModuleStore } from '../../stores/moduleStore.js';
import { useOkrStore } from '../../stores/okrStore.js';
import { KeyResultPickerPopover } from '../goals/KeyResultPickerPopover.js';
import type { Project, ProjectViewMode } from '@shared/types/index.js';
import { EmojiPicker } from '../../components/EmojiPicker/EmojiPicker.js';
import { renderViewIcon, CheckIcon } from './ProjectViewIcons.js';
import { ProjectMenuIcon } from './ProjectMenuIcons.js';
import styles from './CreateProjectModal.module.css';

interface CreateProjectModalProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onCreated?: (project: Project) => void;
  projectToEdit?: Project | null;
  onSaved?: (project: Project) => void;
  initialGroupId?: string | null;
  initialAreaId?: string | null;
}

const PRESET_COLORS = [
  '#1B88FF', // Blue
  '#27AE60', // Green
  '#E67E22', // Orange
  '#E74C3C', // Red
  '#9B59B6', // Purple
  '#E91E63', // Pink
  '#34495E', // Slate
];

const ALL_VIEWS: Array<{ id: ProjectViewMode; label: string }> = [
  { id: 'list', label: 'List' },
  { id: 'board', label: 'Board' },
  { id: 'timeline', label: 'Timeline' },
  { id: 'calendar', label: 'Calendar' },
  { id: 'table', label: 'Table' },
];

/** A property that has a row only once it is set, or added with "Add property" */
type ExtraProperty = 'folder' | 'keyResult' | 'color' | 'someday';

function PropertyRow({
  icon,
  label,
  children,
}: {
  icon: React.ComponentProps<typeof ProjectMenuIcon>['name'];
  label: string;
  children: React.ReactNode;
}): React.ReactElement {
  return (
    <div className={styles.row}>
      <span className={styles.rowLabel}>
        <ProjectMenuIcon name={icon} />
        {label}
      </span>
      <div className={styles.rowValue}>{children}</div>
    </div>
  );
}

/** The quiet button that shows a value and opens its choices */
const ValueButton = React.forwardRef<HTMLButtonElement, React.ButtonHTMLAttributes<HTMLButtonElement>>(
  ({ children, ...props }, ref) => (
    <button ref={ref} type="button" className={styles.value} {...props}>
      <span className={styles.valueText}>{children}</span>
      <span className={styles.chevron}>
        <ProjectMenuIcon name="down" />
      </span>
    </button>
  )
);
ValueButton.displayName = 'ValueButton';

const tick = (on: boolean): React.ReactNode => (on ? <ProjectMenuIcon name="check" /> : null);

export function CreateProjectModal({
  open,
  onOpenChange,
  onCreated,
  projectToEdit,
  onSaved,
  initialGroupId,
  initialAreaId,
}: CreateProjectModalProps): React.ReactElement {
  const { createProject, updateProject, setSelectedProjectId, addProjectFolder } = useProjectStore();
  const { listGroupsById, orderedGroupIds, createGroup } = useListStore();
  const { areasById, orderedAreaIds } = useAreaStore();
  const isSomedayEnabled = useModuleStore((state) => state.isEnabled('someday'));

  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [icon, setIcon] = useState('📁');
  const [color, setColor] = useState(PRESET_COLORS[0]);
  const [selectedViews, setSelectedViews] = useState<ProjectViewMode[]>(['list']);
  const [defaultView, setDefaultView] = useState<ProjectViewMode>('list');
  const [groupId, setGroupId] = useState<string>('');
  const [areaId, setAreaId] = useState<string>('');
  const [keyResultId, setKeyResultId] = useState<string | null>(projectToEdit?.key_result_id ?? null);
  const [isSomeday, setIsSomeday] = useState(false);
  const [showEmojiPicker, setShowEmojiPicker] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [isCreatingFolder, setIsCreatingFolder] = useState(false);
  const [newFolderName, setNewFolderName] = useState('');
  const [extras, setExtras] = useState<ExtraProperty[]>([]);

  const keyResultsById = useOkrStore((s) => s.keyResultsById);
  const objectivesById = useOkrStore((s) => s.objectivesById);

  useEffect(() => {
    if (projectToEdit) {
      setName(projectToEdit.name);
      setDescription(projectToEdit.description ?? '');
      setIcon(projectToEdit.icon ?? '📁');
      setColor(projectToEdit.color ?? PRESET_COLORS[0]);
      const editViews =
        projectToEdit.views && projectToEdit.views.length > 0
          ? projectToEdit.views
          : [projectToEdit.default_view ?? 'list'];
      setSelectedViews(editViews);
      setDefaultView(
        projectToEdit.default_view && editViews.includes(projectToEdit.default_view)
          ? projectToEdit.default_view
          : editViews[0] ?? 'list'
      );
      setGroupId(projectToEdit.group_id ?? '');
      setAreaId(projectToEdit.area_id ?? orderedAreaIds[0] ?? 'area_default');
      setKeyResultId(projectToEdit.key_result_id ?? null);
      const parked = projectToEdit.is_someday === 1 || projectToEdit.status === 'parked';
      setIsSomeday(parked);
      const set: ExtraProperty[] = [];
      if (projectToEdit.group_id) set.push('folder');
      if (projectToEdit.key_result_id) set.push('keyResult');
      if (projectToEdit.color && projectToEdit.color !== PRESET_COLORS[0]) set.push('color');
      if (parked) set.push('someday');
      setExtras(set);
      setShowEmojiPicker(false);
      setIsSubmitting(false);
      setIsCreatingFolder(false);
      setNewFolderName('');
    } else if (open) {
      setName('');
      setDescription('');
      setIcon('📁');
      setColor(PRESET_COLORS[0]);
      setSelectedViews(['list']);
      setDefaultView('list');
      setGroupId(initialGroupId ?? '');
      setAreaId(initialAreaId ?? orderedAreaIds[0] ?? 'area_default');
      setKeyResultId(null);
      setIsSomeday(false);
      setExtras(initialGroupId ? ['folder'] : []);
      setShowEmojiPicker(false);
      setIsSubmitting(false);
      setIsCreatingFolder(false);
      setNewFolderName('');
    }
  }, [open, projectToEdit, initialGroupId, initialAreaId, orderedAreaIds]);

  const handleQuickCreateFolder = async (e: React.FormEvent | React.MouseEvent) => {
    e.preventDefault();
    if (!newFolderName.trim()) {
      setIsCreatingFolder(false);
      return;
    }
    try {
      const created = await createGroup({ name: newFolderName.trim() });
      addProjectFolder(created.id);
      setGroupId(created.id);
      setIsCreatingFolder(false);
      setNewFolderName('');
    } catch (err) {
      console.error('Failed to create folder:', err);
    }
  };

  const handleToggleViewSelection = (viewId: ProjectViewMode) => {
    if (selectedViews.includes(viewId)) {
      if (selectedViews.length <= 1) return;
      const remaining = selectedViews.filter((v) => v !== viewId);
      setSelectedViews(remaining);
      if (defaultView === viewId) {
        setDefaultView(remaining[0]);
      }
    } else {
      setSelectedViews([...selectedViews, viewId]);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim()) return;

    setIsSubmitting(true);
    try {
      if (projectToEdit) {
        const updated = await updateProject(projectToEdit.id, {
          name: name.trim(),
          description: description.trim() || null,
          color,
          icon,
          default_view: defaultView,
          views: selectedViews,
          area_id: areaId || 'area_default',
          group_id: groupId ? groupId : null,
          key_result_id: keyResultId,
          is_someday: isSomeday ? 1 : 0,
          status: isSomeday ? 'parked' : (projectToEdit.status === 'parked' ? 'active' : projectToEdit.status),
        });
        onSaved?.(updated);
        onOpenChange(false);
      } else {
        const created = await createProject({
          name: name.trim(),
          description: description.trim() || undefined,
          color,
          icon,
          default_view: defaultView,
          views: selectedViews,
          area_id: areaId || 'area_default',
          group_id: groupId ? groupId : null,
          key_result_id: keyResultId,
          is_someday: isSomeday ? 1 : 0,
          status: isSomeday ? 'parked' : 'active',
        });
        setSelectedProjectId(created.id);
        onCreated?.(created);
        onOpenChange(false);
      }
    } catch (err) {
      console.error('Failed to save project:', err);
    } finally {
      setIsSubmitting(false);
    }
  };

  const area = areasById[areaId];
  const keyResult = keyResultId ? keyResultsById[keyResultId] : undefined;
  const objective = keyResult ? objectivesById[keyResult.objective_id] : undefined;
  const viewNames = ALL_VIEWS.filter((v) => selectedViews.includes(v.id))
    .map((v) => v.label)
    .join(', ');

  const areaItems: DropdownMenuItemConfig[] = orderedAreaIds.map((id) => ({
    id,
    label: areasById[id]?.name ?? id,
    icon: areasById[id]?.icon || '📁',
    note: tick(id === areaId),
    onClick: () => setAreaId(id),
  }));

  const folderItems: DropdownMenuItemConfig[] = [
    { id: 'no-folder', label: 'No folder', note: tick(!groupId), onClick: () => setGroupId('') },
    ...orderedGroupIds.map((id) => ({
      id,
      label: listGroupsById[id]?.name ?? id,
      note: tick(id === groupId),
      onClick: () => setGroupId(id),
    })),
  ];

  const addExtra = (property: ExtraProperty) => setExtras((current) => [...current, property]);
  const addItems: DropdownMenuItemConfig[] = [];
  if (!extras.includes('folder')) {
    addItems.push({
      id: 'folder',
      label: 'Folder',
      icon: <ProjectMenuIcon name="folder" />,
      note: 'No folder',
      onClick: () => addExtra('folder'),
    });
  }
  if (!extras.includes('keyResult')) {
    addItems.push({
      id: 'keyResult',
      label: 'Key result (goal)',
      icon: <ProjectMenuIcon name="target" />,
      note: 'None',
      onClick: () => addExtra('keyResult'),
    });
  }
  if (!extras.includes('color')) {
    addItems.push({
      id: 'color',
      label: 'Colour',
      icon: <ProjectMenuIcon name="colour" />,
      note: 'Blue',
      onClick: () => addExtra('color'),
    });
  }
  if (isSomedayEnabled && !extras.includes('someday')) {
    addItems.push({
      id: 'someday',
      label: 'Park in Someday',
      icon: <ProjectMenuIcon name="someday" />,
      note: 'On hold',
      onClick: () => {
        addExtra('someday');
        setIsSomeday(true);
      },
    });
  }

  return (
    <Dialog
      open={open}
      onOpenChange={onOpenChange}
      title={projectToEdit ? 'Edit project' : 'New project'}
      bare
    >
      <form onSubmit={handleSubmit} className={styles.form}>
        <div className={styles.head}>
          <div className={styles.iconWrap}>
            <button
              type="button"
              className={styles.iconButton}
              onClick={() => setShowEmojiPicker((v) => !v)}
              title="Choose icon"
              aria-label="Choose icon"
            >
              {icon}
            </button>
            {showEmojiPicker && (
              <EmojiPicker
                selectedEmoji={icon}
                onSelect={(selected) => {
                  setIcon(selected);
                  setShowEmojiPicker(false);
                }}
                onClose={() => setShowEmojiPicker(false)}
              />
            )}
          </div>
          <div className={styles.headText}>
            <input
              type="text"
              className={styles.nameInput}
              aria-label="Project name"
              placeholder="Project name"
              value={name}
              onChange={(e) => setName(e.target.value)}
              autoFocus
              required
            />
            <input
              type="text"
              className={styles.descriptionInput}
              aria-label="Description"
              placeholder="Add a description"
              value={description}
              onChange={(e) => setDescription(e.target.value)}
            />
          </div>
        </div>

        <div className={styles.properties}>
          {orderedAreaIds.length >= 2 && (
            <PropertyRow icon="area" label="Area">
              <DropdownMenu
                align="start"
                className={styles.menu}
                items={areaItems}
                trigger={
                  <ValueButton aria-label={`Area: ${area?.name ?? 'none'}`}>
                    {area?.icon || '📁'} {area?.name ?? 'Choose an area'}
                  </ValueButton>
                }
              />
            </PropertyRow>
          )}

          <PropertyRow icon="group" label="Views">
            <Popover
              align="start"
              variant="glass"
              className={styles.viewsMenu}
              trigger={<ValueButton aria-label={`Views: ${viewNames}`}>{viewNames}</ValueButton>}
            >
              <div role="group" aria-label="Available project views">
                {ALL_VIEWS.map((v) => {
                  const isSelected = selectedViews.includes(v.id);
                  const isDefault = defaultView === v.id;
                  const isOnlySelected = isSelected && selectedViews.length === 1;

                  return (
                    <div key={v.id} className={styles.viewRow}>
                      <button
                        type="button"
                        className={styles.viewToggle}
                        onClick={() => handleToggleViewSelection(v.id)}
                        disabled={isOnlySelected}
                        title={isOnlySelected ? 'At least one view must be enabled' : undefined}
                        aria-pressed={isSelected}
                      >
                        <span className={styles.viewTick}>{isSelected && <CheckIcon size={13} />}</span>
                        <span className={styles.viewIcon}>{renderViewIcon(v.id, 15)}</span>
                        <span>{v.label}</span>
                      </button>
                      {isSelected &&
                        (isDefault ? (
                          <span className={styles.viewDefault}>Default</span>
                        ) : (
                          <button
                            type="button"
                            className={styles.makeDefault}
                            onClick={() => setDefaultView(v.id)}
                            aria-label={`Make ${v.label} the default view`}
                          >
                            Make default
                          </button>
                        ))}
                    </div>
                  );
                })}
              </div>
            </Popover>
          </PropertyRow>

          {extras.includes('folder') && (
            <PropertyRow icon="folder" label="Folder">
              {isCreatingFolder ? (
                <>
                  <input
                    type="text"
                    className={styles.folderInput}
                    aria-label="Folder name"
                    placeholder="Folder name"
                    value={newFolderName}
                    onChange={(e) => setNewFolderName(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') {
                        e.preventDefault();
                        handleQuickCreateFolder(e);
                      } else if (e.key === 'Escape') {
                        e.preventDefault();
                        e.stopPropagation();
                        setIsCreatingFolder(false);
                      }
                    }}
                    autoFocus
                  />
                  <button
                    type="button"
                    className={styles.textButton}
                    onClick={handleQuickCreateFolder}
                    disabled={!newFolderName.trim()}
                  >
                    Add
                  </button>
                  <button
                    type="button"
                    className={styles.textButton}
                    onClick={() => setIsCreatingFolder(false)}
                  >
                    Cancel
                  </button>
                </>
              ) : (
                <>
                  <DropdownMenu
                    align="start"
                    className={styles.menu}
                    items={folderItems}
                    trigger={
                      <ValueButton aria-label={`Folder: ${listGroupsById[groupId]?.name ?? 'No folder'}`}>
                        {listGroupsById[groupId]?.name ?? 'No folder'}
                      </ValueButton>
                    }
                  />
                  <button
                    type="button"
                    className={styles.textButton}
                    onClick={() => setIsCreatingFolder(true)}
                  >
                    New folder
                  </button>
                </>
              )}
            </PropertyRow>
          )}

          {extras.includes('keyResult') && (
            <PropertyRow icon="target" label="Key result">
              <KeyResultPickerPopover
                value={keyResultId}
                onChange={setKeyResultId}
                trigger={
                  <ValueButton>
                    {keyResult
                      ? `${objective?.title ? objective.title + ' › ' : ''}${keyResult.title}`
                      : 'None'}
                  </ValueButton>
                }
              />
            </PropertyRow>
          )}

          {extras.includes('color') && (
            <PropertyRow icon="colour" label="Colour">
              <div className={styles.swatches}>
                {PRESET_COLORS.map((c) => (
                  <button
                    key={c}
                    type="button"
                    className={`${styles.swatch} ${color === c ? styles.swatchActive : ''}`}
                    style={{ backgroundColor: c }}
                    onClick={() => setColor(c)}
                    aria-label={`Color ${c}`}
                    aria-pressed={color === c}
                  />
                ))}
              </div>
            </PropertyRow>
          )}

          {isSomedayEnabled && extras.includes('someday') && (
            <PropertyRow icon="someday" label="Someday">
              <label className={styles.checkRow}>
                <input
                  type="checkbox"
                  checked={isSomeday}
                  onChange={(e) => setIsSomeday(e.target.checked)}
                />
                Parked: on hold, hidden from active focus
              </label>
            </PropertyRow>
          )}

          {addItems.length > 0 && (
            <DropdownMenu
              align="start"
              className={styles.menu}
              items={addItems}
              trigger={
                <button type="button" className={styles.addButton}>
                  <ProjectMenuIcon name="plus" />
                  Add property
                </button>
              }
            />
          )}
        </div>

        <div className={styles.footer}>
          <span className={styles.hint}>{projectToEdit ? 'Enter to save' : 'Enter to create'}</span>
          <button
            type="button"
            className={styles.cancelBtn}
            onClick={() => onOpenChange(false)}
            disabled={isSubmitting}
          >
            Cancel
          </button>
          <button
            type="submit"
            className={styles.submitBtn}
            disabled={isSubmitting || !name.trim()}
          >
            {isSubmitting
              ? projectToEdit ? 'Saving...' : 'Creating...'
              : projectToEdit ? 'Save changes' : 'Create project'}
          </button>
        </div>
      </form>
    </Dialog>
  );
}

export default CreateProjectModal;
```

### Step 11: take the "after" pictures

```powershell
npm run build
```

```powershell
node scripts/rebuild/shot-screens.cjs p32-after new-project project-edit project-add-property project-choose-views
```

Expected: the lines `saved new-project`, `saved project-add-property`, `saved project-choose-views`, `saved project-edit`, then `8 pictures in docs\rebuild\shots\screens\p32-after`.

## Common mistakes to avoid

- Changing what is saved: `handleSubmit` must stay as the code in step 10 has it.
- Adding `type="submit"` to another button. Enter would then press it instead of creating the project.
- Removing the `.menu.menu:focus-visible` rule because the class is written twice. It is on purpose.
- Changing an old test, or changing the new test to fit the code.
- Running `npm run dev` to look at the result. It opens the owner's real tasks. Use only the screenshot script.

## Done when

| Check | Expected |
|---|---|
| `git status --short -uall -- src tests` | Exactly nine lines: eight files marked `M` and the new test marked `??` |
| `git diff --numstat -- src tests` | `17  0` Dialog.module.css, `10  2` Dialog.tsx, `8  0` DropdownMenu.module.css, `6  1` DropdownMenu.tsx, `249  207` CreateProjectModal.module.css, `328  230` CreateProjectModal.tsx, `15  0` ProjectMenuIcons.tsx, `8  0` tokens.css. Other numbers mean a step was not copied exactly |
| `npm run build` | Finishes without errors |
| `npm test -- --exclude ".claude/**" --exclude "**/node_modules/**"` | All pass: 226 files and 1856 tests. One speed check in `matchTaskSearch.test.ts` sometimes fails on a busy computer. If any test fails, run the command a second time and report the failing test's name and both results. Do not change a test |
| `npm run lint` | The command **ends with an error, and that is expected**: 9 errors and 59 warnings existed before this plan. The numbers must not be higher. Fix none of them |
| The line of that test run that starts `[Bundle Size Test] Initial CSS bundle size` | Copy it into the report |
| Compare `new-project-light.png` in `p32-after` with `p32-before` and the design picture | No heading and no boxes; a folder in a square button; "Project name" large and grey; "Add a description"; a line; "Area" with "Personal", "Views" with "List", "+ Add property"; a line; "Enter to create", "Cancel", "Create project" in blue (pale, because there is no name yet) |
| Compare `project-add-property-light.png` in `p32-after` with `add-property-light.png` | Under "Add property", a menu: "Folder" / "No folder", "Key result (goal)" / "None", "Colour" / "Blue", "Park in Someday" / "On hold", each with an icon |
| Open `project-choose-views-light.png` in `p32-after` | A menu under "Views": "List" ticked and "Default"; "Board", "Timeline", "Calendar", "Table" without ticks |
| Open `project-edit-light.png` in `p32-after` | "City planner" and its description; "Views" lists all five views; "Enter to save" and "Save changes" |
| Open the four `-dark.png` pictures in `p32-after` | The same on dark grey; text, icons and lines can be seen |
