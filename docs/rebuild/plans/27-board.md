# Plan 27: the project board

Follow `AGENTS.md` at the project root.

## Goal

Make a project's Board view match the design: columns with only a name, a number and a thin line (no grey box, no ring); bordered cards with a round tick box, the title and one quiet line of details; a flag at the top right instead of a coloured left edge; and "Add a card" as a plain line. Searching the board no longer leaves holes where hidden cards were. What the board does stays the same.

## Design

Both in `docs/rebuild/designs/27-board/`.

| Picture | What it shows |
|---|---|
| `project-board-light.png` and `project-board-dark.png` | A project's Board view |

Match the **column headings**, the **cards**, and the **"Add a card"** lines.

Where the app differs from the pictures, on purpose:

- The pictures show a date like "25 Nov" in grey when it is past. **Ours stays red when overdue.**
- A starred task keeps its **star**, beside the flag. Hovering a card shows the **details button** in the same corner, in place of the star and flag.
- A task with files shows a **paperclip and a number** in the quiet line.
- Our boards have an **"Add Column"** button after the last column; the pictures have none. It is now a quiet text button.
- Our first column is still called "No Section".

Not part of this plan: the other four project views, the project header, the form that opens from "Add Column", and the card that follows the mouse while dragging.

## Files you may edit

1. `src/renderer/styles/tokens.css`
2. `src/renderer/features/projects/BoardColumn.tsx`
3. `src/renderer/features/projects/BoardColumn.module.css`
4. `src/renderer/features/projects/BoardCard.tsx`
5. `src/renderer/features/projects/BoardCard.module.css`
6. `src/renderer/features/projects/ProjectBoardView.module.css`
7. `tests/unit/board-look.test.ts` (new)

Nothing else.

## Steps

In steps 3 to 8, there are two kinds of change:

- **Replace** and **With**: the first block is code that is in the file now. Put the second block in its place. Keep the spaces at the start of each line exactly as shown, and change nothing between or around the blocks. If a block is not in the file exactly as written, stop and tell the owner.
- **Replace the whole file**: delete everything in the file and put in exactly the block shown. Add nothing and leave nothing out.

### Step 1: take the "before" pictures

```powershell
npm run build
```

```powershell
node scripts/rebuild/shot-screens.cjs p27-before project-board
```

Expected: the line `saved project-board`, then `2 pictures in docs\rebuild\shots\screens\p27-before`.

A see-through copy of the app runs for a few minutes and closes by itself. Only its tray icon shows. Do not click it. If a line starts `FAILED`, run the command once more and report both results. If it is still running after eight minutes, stop and tell the owner.

### Step 2: create the test

Create `tests/unit/board-look.test.ts` with exactly this content. It describes what the board must draw. Do not change it later.

```ts
import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import path from 'node:path';

const read = (file: string): string =>
  readFileSync(path.resolve(process.cwd(), 'src/renderer/features/projects', file), 'utf8');

const cardTsx = read('BoardCard.tsx');
const cardCss = read('BoardCard.module.css');
const columnTsx = read('BoardColumn.tsx');
const columnCss = read('BoardColumn.module.css');

const rule = (css: string, selector: string): string => {
  const start = css.indexOf(`${selector} {`);
  return start === -1 ? '' : css.slice(start, css.indexOf('}', start));
};

describe('The project board', () => {
  it('draws a round checkbox and a flag instead of a coloured edge', () => {
    expect(cardTsx).toContain('shape="circle"');
    expect(cardTsx).toContain('<CardGlyph name="flag" />');
    expect(cardCss).not.toContain('border-left');
  });

  it('puts the details in one quiet line, without emoji', () => {
    expect(cardTsx).toContain('formatDueLabel(');
    expect(cardTsx).toContain('subtasks`}');
    expect(cardTsx).toContain('min`}');
    expect(cardTsx).not.toMatch(/📅|⏱|📎/);
  });

  it('draws columns without a box or a ring', () => {
    expect(columnTsx).not.toContain('columnRing');
    expect(columnTsx).not.toMatch(/✏|🗑/);
    expect(rule(columnCss, '.column')).not.toContain('border');
    expect(rule(columnCss, '.columnHeader')).toContain('border-bottom: 1px solid var(--border-subtle)');
  });

  it('leaves no holes for the cards a search hides', () => {
    expect(rule(columnCss, '.columnBody')).not.toContain('gap');
    expect(rule(columnCss, ".columnBody > [data-collapsed='false']")).toContain('margin-bottom');
  });

  it('offers "Add a card" as a plain line', () => {
    expect(columnTsx).toContain('placeholder="Add a card"');
    expect(rule(columnCss, '.addCard')).toContain('border: 1px solid transparent');
  });
});
```

### Step 3: what a column shows

All of this step is in `src/renderer/features/projects/BoardColumn.tsx`.

#### 3a: the ring's numbers

Replace:

```tsx
  // Metrics for Column Ring SVG
  const totalCount = tasks.length;
  const matchingCount = useMemo(
    () => (isSearchFiltering ? tasks.filter((t) => search?.isRowVisible(t.id)).length : totalCount),
    [isSearchFiltering, tasks, search?.query, search?.results, totalCount]
  );
  const completedCount = useMemo(
    () => tasks.filter((t) => t.is_completed === 1).length,
    [tasks]
  );
  const colPercent = totalCount > 0 ? Math.round((completedCount / totalCount) * 100) : 0;
  const colRadius = 7.5;
  const colCircumference = 2 * Math.PI * colRadius;
  const colOffset = colCircumference - (colPercent / 100) * colCircumference;
```

With:

```tsx
  // How many cards there are, and how many a search matches
  const totalCount = tasks.length;
  const matchingCount = useMemo(
    () => (isSearchFiltering ? tasks.filter((t) => search?.isRowVisible(t.id)).length : totalCount),
    [isSearchFiltering, tasks, search?.query, search?.results, totalCount]
  );
```

#### 3b: the ring in the heading

Replace:

```tsx
          <svg className={styles.columnRingSvg} viewBox="0 0 20 20" aria-hidden="true">
            <circle className={styles.columnRingBg} cx="10" cy="10" r={colRadius} />
            <circle
              className={`${styles.columnRingProg} ${
                colPercent === 100 ? styles.columnRingProgComplete : ''
              }`}
              cx="10"
              cy="10"
              r={colRadius}
              style={{
                strokeDasharray: colCircumference,
                strokeDashoffset: colOffset,
              }}
            />
          </svg>

          {isRenaming ? (
```

With:

```tsx
          {isRenaming ? (
```

#### 3c: the picture before "Rename Column"

Replace:

```tsx
                <span>✏️</span>
                <span>Rename Column</span>
```

With:

```tsx
                <span>Rename Column</span>
```

#### 3d: the picture before "Delete Column"

Replace:

```tsx
                <span>🗑️</span>
                <span>Delete Column</span>
```

With:

```tsx
                <span>Delete Column</span>
```

#### 3e: "Add a card"

Replace:

```tsx
        <input
          type="text"
          className={styles.addCardInput}
          placeholder="+ Add a card..."
          aria-label={`Add card to ${section.name}`}
          value={addCardTitle}
          onChange={(e) => setAddCardTitle(e.target.value)}
          onKeyDown={handleAddCardKeyDown}
        />
```

With:

```tsx
        <label className={styles.addCard}>
          <svg
            width="14"
            height="14"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="1.7"
            strokeLinecap="round"
            aria-hidden="true"
          >
            <path d="M12 5v14M5 12h14" />
          </svg>
          <input
            type="text"
            className={styles.addCardInput}
            placeholder="Add a card"
            aria-label={`Add card to ${section.name}`}
            value={addCardTitle}
            onChange={(e) => setAddCardTitle(e.target.value)}
            onKeyDown={handleAddCardKeyDown}
          />
        </label>
```

### Step 4: the column styles

**Replace the whole file** `src/renderer/features/projects/BoardColumn.module.css` with:

```css
.column {
  flex: 0 0 var(--board-column-width);
  width: var(--board-column-width);
  min-width: 0;
  display: flex;
  flex-direction: column;
  max-height: 100%;
}

.columnHeader {
  flex-shrink: 0;
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: var(--space-2);
  height: var(--space-8);
  border-bottom: 1px solid var(--border-subtle);
  user-select: none;
}

.columnHeaderLeft {
  display: flex;
  align-items: baseline;
  gap: var(--space-2);
  min-width: 0;
  flex: 1;
}

.columnTitle {
  min-width: 0;
  font-size: var(--text-base);
  font-weight: var(--weight-semibold);
  color: var(--text-primary);
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}

.columnTitleInput {
  font-size: var(--text-base);
  font-weight: var(--weight-semibold);
  color: var(--text-primary);
  background-color: var(--surface-base);
  border: 1px solid var(--border-default);
  border-radius: var(--radius-xs);
  padding: var(--space-px) var(--space-1);
  outline: none;
  box-shadow: none;
  width: 100%;
  font-family: inherit;
}

.columnTitleInput:focus {
  border-color: var(--border-strong);
  outline: none;
  box-shadow: none;
}

.columnCountBadge {
  flex-shrink: 0;
  font-size: var(--text-sm);
  color: var(--text-tertiary);
  font-variant-numeric: tabular-nums;
}

.headerActions {
  display: flex;
  align-items: center;
  gap: var(--space-1);
  margin-right: calc(-1 * var(--space-1));
}

.columnMenuBtn {
  display: flex;
  align-items: center;
  justify-content: center;
  width: var(--space-6);
  height: var(--space-6);
  background: transparent;
  border: none;
  border-radius: var(--radius-sm);
  color: var(--text-tertiary);
  cursor: pointer;
  padding: 0;
  transition: background-color var(--transition-fast), color var(--transition-fast);
}

.columnMenuBtn:hover {
  background-color: var(--surface-hover);
  color: var(--text-primary);
}

/* Droppable Column Body */
.columnBody {
  flex: 0 1 auto;
  min-height: 0;
  display: flex;
  flex-direction: column;
  padding-top: var(--space-2);
  overflow-y: auto;
  border-radius: var(--board-card-radius);
  transition: outline 0.15s ease, background-color 0.15s ease;
}

/* A margin, not a gap, so cards hidden by a search leave no holes */
.columnBody > [data-collapsed='false'] {
  margin-bottom: var(--space-2);
}

.columnBody[data-dragover='true'] {
  outline: 2px dashed var(--accent);
  outline-offset: -2px;
  background-color: var(--surface-selected);
}

/* Empty column placeholder */
.emptyColumn {
  flex-shrink: 0;
  display: flex;
  align-items: center;
  justify-content: center;
  min-height: var(--space-20);
  margin-bottom: var(--space-2);
  border: 1px dashed var(--border-default);
  border-radius: var(--board-card-radius);
  color: var(--text-tertiary);
  font-size: var(--text-sm);
  user-select: none;
}

/* Column Footer / Add Card line */
.columnFooter {
  flex-shrink: 0;
}

.addCard {
  display: flex;
  align-items: center;
  gap: var(--space-2);
  height: var(--view-tool-height);
  padding: 0 var(--space-1);
  border: 1px solid transparent;
  border-radius: var(--board-card-radius);
  color: var(--text-tertiary);
  cursor: text;
}

.addCard:hover {
  background-color: var(--surface-hover);
}

.addCard:focus-within {
  border-color: var(--accent);
  background-color: var(--surface-base);
}

.addCardInput {
  flex: 1;
  min-width: 0;
  padding: 0;
  border: none;
  background: transparent;
  font-family: inherit;
  font-size: var(--text-base);
  color: var(--text-primary);
  outline: none;
}

.addCardInput:focus {
  outline: none;
  box-shadow: none;
}

.addCardInput::placeholder {
  color: var(--text-tertiary);
}
```

### Step 5: what a card shows

**Replace the whole file** `src/renderer/features/projects/BoardCard.tsx` with:

```tsx
import React, { memo, useEffect, useMemo } from 'react';
import { useSortable } from '@dnd-kit/sortable';
import type { Task } from '@shared/types/index.js';
import { capitalizeFirstLetter } from '@shared/utils/index.js';
import { Checkbox } from '../../components/Checkbox/Checkbox.js';
import { useTagStore } from '../../stores/tagStore.js';
import { useAttachmentStore } from '../../stores/attachmentStore.js';
import { useTaskStore } from '../../stores/taskStore.js';
import { CardGlyph } from '../tasks/card-glyphs.js';
import { formatDueLabel } from '../tasks/due-label.js';
import { useOptionalViewSearchContext } from '../search/ViewSearchContext.js';
import { HighlightMark } from '../search/HighlightMark.js';
import styles from './BoardCard.module.css';

export interface BoardCardProps {
  task: Task;
  isSelected?: boolean;
  onSelect?: (task: Task) => void;
  onOpenDetail?: (task: Task) => void;
  onToggleComplete?: (id: string) => void;
  onContextMenu?: (e: React.MouseEvent, task: Task) => void;
  isOverlay?: boolean;
}

const PRIORITY_LABELS: Record<number, string> = {
  1: 'Low priority',
  2: 'Medium priority',
  3: 'High priority',
  4: 'Critical priority',
};

export const BoardCard = memo(function BoardCard({
  task,
  isSelected = false,
  onSelect,
  onOpenDetail,
  onToggleComplete,
  onContextMenu,
  isOverlay = false,
}: BoardCardProps): React.ReactElement {
  const search = useOptionalViewSearchContext();
  const isSearchFiltering = Boolean(search?.isFiltering);

  // Sortable hook only when not rendered inside a DragOverlay
  const sortable = useSortable({
    id: task.id,
    disabled: isOverlay || isSearchFiltering,
    data: {
      type: 'task-row',
      taskId: task.id,
      task,
    },
  });

  const { attributes, listeners, setNodeRef, isDragging } = sortable;

  // Tags & Attachments
  const taskTags = useTagStore((state) => state.getTagsForTask(task.id));
  const loadTagsForTask = useTagStore((state) => state.loadTagsForTask);
  const attachmentCount = useAttachmentStore((state) => state.countsByTaskId[task.id] ?? 0);

  useEffect(() => {
    if (!isOverlay) {
      loadTagsForTask(task.id);
    }
  }, [task.id, loadTagsForTask, isOverlay]);

  // Subtasks calculation
  const tasksById = useTaskStore((state) => state.tasksById);
  const subtasks = useMemo(() => {
    return Object.values(tasksById).filter(
      (t) => t.parent_task_id === task.id && t.is_trashed === 0
    );
  }, [tasksById, task.id]);

  const totalSubtasks = subtasks.length;
  const completedSubtasks = subtasks.filter((t) => t.is_completed === 1).length;

  const isDone = task.is_completed === 1;
  const due = formatDueLabel(task.due_date, task.due_time, task.all_day);
  const isOverdue = Boolean(due?.isOverdue) && !isDone;
  const isToday = Boolean(due?.label.startsWith('Today')) && !isDone;
  const priorityLabel = PRIORITY_LABELS[task.priority];

  const hasDetails =
    due !== null ||
    totalSubtasks > 0 ||
    Boolean(task.estimated_minutes) ||
    attachmentCount > 0 ||
    taskTags.length > 0;

  const cardClassName = [
    styles.boardCard,
    isSelected ? styles.boardCardSelected : '',
    isOverlay ? styles.boardCardGhost : '',
  ]
    .filter(Boolean)
    .join(' ');

  const cardStyle: React.CSSProperties = {
    opacity: isDragging ? 0 : 1,
  };

  return (
    <div
      ref={isOverlay ? undefined : setNodeRef}
      style={cardStyle}
      className={cardClassName}
      {...(isOverlay ? {} : attributes)}
      {...(isOverlay ? {} : listeners)}
      onClick={() => onSelect?.(task)}
      onContextMenu={(e) => {
        if (onContextMenu) {
          e.preventDefault();
          onContextMenu(e, task);
        }
      }}
      role="button"
      tabIndex={0}
      aria-label={`Task: ${task.title}`}
      onKeyDown={(e) => {
        if (e.key === 'Enter') {
          onSelect?.(task);
        }
      }}
    >
      <div
        className={styles.checkboxWrap}
        onClick={(e) => e.stopPropagation()}
      >
        <Checkbox
          checked={isDone}
          onChange={() => onToggleComplete?.(task.id)}
          ariaLabel={`Mark "${task.title}" as ${isDone ? 'incomplete' : 'complete'}`}
          shape="circle"
          size={16}
        />
      </div>

      <div className={styles.cardText}>
        <span className={`${styles.cardTitle} ${isDone ? styles.cardTitleCompleted : ''}`}>
          <HighlightMark text={capitalizeFirstLetter(task.title)} tokens={search?.tokens ?? []} />
        </span>

        {hasDetails && (
          <div className={styles.cardMeta}>
            {due && (
              <span
                className={isOverdue ? styles.metaOverdue : isToday ? styles.metaToday : undefined}
                title={isOverdue ? 'Overdue' : 'Due date'}
              >
                {due.label}
              </span>
            )}
            {totalSubtasks > 0 && <span>{`${completedSubtasks}/${totalSubtasks} subtasks`}</span>}
            {task.estimated_minutes ? (
              <span title="Estimated time">{`${task.estimated_minutes} min`}</span>
            ) : null}
            {attachmentCount > 0 && (
              <span className={styles.metaFiles} title={`${attachmentCount} attachment(s)`}>
                <CardGlyph name="clip" />
                {attachmentCount}
              </span>
            )}
            {taskTags.map((tag) => (
              <span key={tag.id} className={styles.metaTag} title={tag.name}>
                {/* The colour is the tag's own, saved with it */}
                <span className={styles.metaHash} style={{ color: tag.color ?? 'var(--tag-gray)' }}>
                  #
                </span>
                {tag.name}
              </span>
            ))}
          </div>
        )}
      </div>

      {/* Top right: star and flag, covered by the details button on hover */}
      <div className={styles.cardEdge}>
        <div className={styles.cardMarks}>
          {task.is_starred === 1 && (
            <span className={styles.starMark} role="img" title="Starred" aria-label="Starred">
              <CardGlyph name="star" />
            </span>
          )}
          {priorityLabel && (
            <span
              className={styles[`priorityFlag${task.priority}`]}
              role="img"
              title={priorityLabel}
              aria-label={priorityLabel}
            >
              <CardGlyph name="flag" />
            </span>
          )}
        </div>
        <button
          type="button"
          className={styles.detailBtn}
          onPointerDown={(e) => e.stopPropagation()}
          onClick={(e) => {
            e.stopPropagation();
            onOpenDetail?.(task);
          }}
          title="Open task details"
          aria-label="Open task details"
        >
          <CardGlyph name="details" />
        </button>
      </div>
    </div>
  );
});

export default BoardCard;
```

### Step 6: the card styles

**Replace the whole file** `src/renderer/features/projects/BoardCard.module.css` with:

```css
.boardCard {
  display: flex;
  align-items: flex-start;
  gap: var(--space-2);
  padding: var(--board-card-padding);
  border: 1px solid var(--border-subtle);
  border-radius: var(--board-card-radius);
  background-color: var(--surface-base);
  cursor: grab;
  user-select: none;
  transition: border-color var(--transition-fast), background-color var(--transition-fast);
}

.boardCard:hover {
  border-color: var(--border-default);
}

.boardCard:active {
  cursor: grabbing;
}

.boardCard.boardCardSelected {
  border-color: var(--accent);
  background-color: var(--surface-selected);
}

/* Drag Ghost Preview in DragOverlay */
.boardCard.boardCardGhost {
  transform: rotate(3deg);
  opacity: 0.9;
  box-shadow: var(--shadow-lg);
  cursor: grabbing;
  pointer-events: none;
  border-color: var(--accent);
  background-color: var(--surface-overlay);
}

.checkboxWrap {
  flex-shrink: 0;
  display: flex;
  margin-top: var(--space-px);
}

.cardText {
  flex: 1;
  min-width: 0;
  display: flex;
  flex-direction: column;
  gap: var(--space-0-5);
}

.cardTitle {
  font-size: var(--text-base);
  line-height: var(--leading-snug);
  color: var(--text-primary);
  word-break: break-word;
}

.cardTitleCompleted {
  text-decoration: line-through;
  color: var(--text-tertiary);
}

/* One quiet line: date, subtasks, time, files, tags */
.cardMeta {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: var(--space-0-5) var(--space-2);
  font-size: var(--text-sm);
  line-height: var(--view-sub-leading);
  color: var(--text-tertiary);
  font-variant-numeric: tabular-nums;
}

.metaToday {
  color: var(--accent-active);
}

.metaOverdue {
  color: var(--card-overdue);
  font-weight: var(--weight-medium);
}

.metaFiles {
  display: inline-flex;
  align-items: center;
  gap: var(--space-0-5);
}

.metaTag {
  min-width: 0;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}

.metaHash {
  margin-right: var(--space-px);
  font-weight: var(--weight-semibold);
}

/* Top right corner */
.cardEdge {
  position: relative;
  flex-shrink: 0;
  display: flex;
  justify-content: flex-end;
  min-width: var(--space-4);
}

.cardMarks {
  display: flex;
  align-items: flex-start;
  gap: var(--space-1);
  margin-top: var(--space-0-5);
}

.starMark {
  display: inline-flex;
  color: var(--color-star);
}

.priorityFlag1,
.priorityFlag2,
.priorityFlag3,
.priorityFlag4 {
  display: inline-flex;
}

.priorityFlag1 {
  color: var(--priority-low);
}

.priorityFlag2 {
  color: var(--priority-medium);
}

.priorityFlag3 {
  color: var(--priority-high);
}

.priorityFlag4 {
  color: var(--priority-critical);
}

.detailBtn {
  position: absolute;
  top: calc(-1 * var(--space-0-5));
  right: calc(-1 * var(--space-0-5));
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: var(--space-5);
  height: var(--space-5);
  padding: 0;
  border: none;
  border-radius: var(--radius-sm);
  background: transparent;
  color: var(--text-tertiary);
  cursor: pointer;
  opacity: 0;
  pointer-events: none;
  transition:
    opacity var(--transition-fast),
    background-color var(--transition-fast),
    color var(--transition-fast);
}

.boardCard:hover .detailBtn,
.boardCard:focus-visible .detailBtn,
.boardCard:has(:focus-visible) .detailBtn {
  opacity: 1;
  pointer-events: auto;
}

.boardCard:hover .cardMarks,
.boardCard:focus-visible .cardMarks,
.boardCard:has(:focus-visible) .cardMarks {
  visibility: hidden;
}

.detailBtn:hover {
  background: var(--surface-hover);
  color: var(--text-primary);
}

.detailBtn:active {
  background: var(--surface-active);
}
```

### Step 7: the "Add Column" button

All of this step is in `src/renderer/features/projects/ProjectBoardView.module.css`.

Replace:

```css
.addColumnColumn {
  flex: 0 0 280px;
  width: 280px;
}

.addColumnBtn {
  width: 100%;
  height: 90px;
  border: 1px dashed var(--border-subtle);
  border-radius: var(--radius-lg);
  background-color: var(--surface-raised);
  color: var(--text-secondary);
  font-size: var(--text-sm);
  font-weight: var(--weight-medium);
  display: flex;
  align-items: center;
  justify-content: center;
  gap: var(--space-2);
  cursor: pointer;
  transition: background-color var(--transition-fast), border-color var(--transition-fast), color var(--transition-fast);
}

.addColumnBtn:hover {
  background-color: var(--surface-hover);
  border-color: var(--border-strong);
  color: var(--text-primary);
}

.addColumnForm {
```

With:

```css
.addColumnColumn {
  flex: 0 0 var(--board-column-width);
  width: var(--board-column-width);
}

.addColumnBtn {
  display: flex;
  align-items: center;
  gap: var(--space-2);
  height: var(--space-8);
  padding: 0 var(--space-2);
  border: none;
  border-radius: var(--radius-md);
  background: transparent;
  color: var(--text-tertiary);
  font-size: var(--text-base);
  cursor: pointer;
  transition: background-color var(--transition-fast), color var(--transition-fast);
}

.addColumnBtn:hover {
  background-color: var(--surface-hover);
  color: var(--text-primary);
}

.addColumnForm {
```

### Step 8: three new sizes

All of this step is in `src/renderer/styles/tokens.css`.

Replace:

```css
  --view-title-min-width: 220px; /* A long description wraps down to this before the buttons drop */
```

With:

```css
  --view-title-min-width: 220px; /* A long description wraps down to this before the buttons drop */
  --board-column-width: 244px; /* Four columns fill a 1340px window */
  --board-card-padding: 10px;
  --board-card-radius: 10px;
```

### Step 9: take the "after" pictures

```powershell
npm run build
```

```powershell
node scripts/rebuild/shot-screens.cjs p27-after project-board
```

Expected: the same lines as step 1, ending `2 pictures in docs\rebuild\shots\screens\p27-after`.

## Common mistakes to avoid

- Keeping parts of the old file when a step says to replace the whole file.
- Putting the ring, the grey column box or the coloured left edge back.
- Removing the star, the paperclip, the details button or "Add Column" because the pictures do not show them.
- Editing an existing test, or changing the new one to fit the code.
- Running `npm run dev` to look at the result. It opens the owner's real tasks. Use only the screenshot script.

## Done when

| Check | Expected |
|---|---|
| `git status --short -uall -- src tests` | Exactly seven lines: six files marked `M` and the new test marked `??` |
| `git diff --numstat -- src` | `84  156` BoardCard.module.css, `93  143` BoardCard.tsx, `68  80` BoardColumn.module.css, `24  36` BoardColumn.tsx, `10  13` ProjectBoardView.module.css, `3  0` tokens.css. Other numbers mean a step was not copied exactly |
| `npm run build` | Finishes without errors |
| `npm test -- --exclude ".claude/**" --exclude "**/node_modules/**"` | All pass: 221 files and 1836 tests. If any test fails, run the command a second time and report the failing test's name and both results. Do not change a test |
| `npm run lint` | The command **ends with an error, and that is expected**: 9 errors and 59 warnings existed before this plan. The numbers must not be higher. Fix none of them |
| The line of that test run that starts `[Bundle Size Test] Initial CSS bundle size` | Copy it into the report |
| Compare `project-board-light.png` in `p27-after` with `p27-before` and the design picture | Columns with no grey box and no ring, each with a name, a number, dots and a thin line; bordered cards with round tick boxes, flags at the top right, one grey line for date, subtasks, minutes and "#" tags; no emoji; "Add a card" as a plain line; four columns fit across the screen |
| Open `project-board-dark.png` in `p27-after` | The same on dark grey; the card borders, tick boxes, flags and grey lines can be seen |
