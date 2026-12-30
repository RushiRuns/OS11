import React, { useState, useRef, useEffect, useDeferredValue, useCallback, useMemo } from 'react';
import { useVirtualizer } from '@tanstack/react-virtual';
import {
  useDndMonitor,
  useDroppable,
  type DragStartEvent,
  type DragEndEvent,
  type DragMoveEvent,
} from '@dnd-kit/core';
import {
  SortableContext,
  verticalListSortingStrategy,
} from '@dnd-kit/sortable';
import { between } from '@shared/utils/fractional-index.js';
import { toISODateOnly } from '@shared/utils/date.js';
import { isInMyDay } from '../lists/my-day.js';
import {
  useTaskStore,
  keepSubtaskDates,
  useCompletedTasks,
  getDescendantTaskIds,
} from '../../stores/taskStore.js';
import { useAppStore } from '../../stores/app-store.js';
import { useAreaStore } from '../../stores/areaStore.js';
import { useProjectStore } from '../../stores/projectStore.js';
import { useTagStore } from '../../stores/tagStore.js';
import { useSelectionStore } from '../../stores/selectionStore.js';
import { useViewGroupStore } from '../../stores/viewGroupStore.js';
import { useCustomGroupStore } from '../../stores/customGroupStore.js';
import { useCollapsedTasksStore } from '../../stores/collapsedTasksStore.js';
import { useSortFilterStore } from '../../stores/sortFilterStore.js';
import { useTaggedTaskIds } from '../../hooks/useTaggedTaskIds.js';
import { useGroupedTasks, resolveGroupDropMutation, emptyTimeText, headRow } from '../../hooks/useGroupedTasks.js';
import { TaskCard } from './TaskCard.js';
import { TaskListHeader } from './TaskListHeader.js';
import { CustomGroupPickerModal } from '../projects/CustomGroupPickerModal.js';
import { CustomGroupEditorModal } from '../projects/CustomGroupEditorModal.js';
import type { CustomGroup } from '@shared/types/CustomGroup.js';
import { TaskContextMenu, type TaskContextMenuPosition } from './TaskContextMenu.js';
import { InlineTaskCreator } from './InlineTaskCreator.js';
import { GroupActions } from './GroupActions.js';
import groups from './Groups.module.css';
import { MyDaySchedule } from '../lists/MyDaySchedule.js';
import { useViewSearch } from '../../hooks/useViewSearch.js';
import { ViewSearchContext } from '../search/ViewSearchContext.js';
import { EmptyState } from '../../components/EmptyState/EmptyState.js';
import {
  useFilteredTasks,
  hasFilter,
  DEFAULT_FILTER_CONFIG,
  type TaskFilterConfig,
} from '../../hooks/useFilteredTasks.js';
import { useUndoRedo } from '../../hooks/useUndoRedo.js';
import { useCompletionLinger } from '../../hooks/useCompletionLinger.js';
import { useKeyboardShortcuts } from '../../hooks/useKeyboardShortcuts.js';
import { useVimMode } from '../../hooks/useVimMode.js';
import type { Task } from '@shared/types/task.js';
import styles from './TaskList.module.css';
import { useToday } from '../../hooks/useToday.js';
import { RollingCount } from './RollingCount.js';
import { shownTasks } from '@shared/utils/repeat-time.js';
import { sumEstimates, formatEstimate } from '@shared/utils/estimate.js';
import { useMyDayDisplayStore } from '../../stores/myDayDisplayStore.js';
import { useDragUiStore, useAreaZone, useFoldedIds } from '../../stores/dragUiStore.js';
import { areaLook, type AreaLook, type DragKind, type DragZone } from './dragRules.js';

/** The line under the title of a list that has one */
const LIST_SUBTITLES: Record<string, string> = {
  list_inbox: 'Capture now, sort later',
  smart_inbox: 'Capture now, sort later',
  smart_important: 'Your starred tasks',
};

export interface TaskListProps {
  onSelectTask?: (task: Task | null) => void;
  selectedTaskId?: string | null;
  isMyDayList?: boolean;
  isSuggestionsOpen?: boolean;
  onToggleSuggestions?: () => void;
  isSchedulerOpen?: boolean;
  onToggleScheduler?: () => void;
  suggestionsCount?: number;
}

export interface FlattenedTaskItem {
  task: Task;
  depth: number;
  hasSubtasks: boolean;
  isExpanded: boolean;
  subtaskCount: { completed: number; total: number };
}

// --- Drag-and-drop geometry ---------------------------------------------------
// Pixels of horizontal drag that equal one indent level. Matches the 28px per-depth indent
// TaskCard already uses, so the drop line lines up with where a card at that depth would sit.
export const INDENT_PX = 28;
// How far in from the list's left edge a depth-0 drop line starts (about where a row's checkbox begins).
// Nudge this one number if the line looks offset from your cards.
export const INDENT_LINE_BASE_PADDING = 24;
// Keep in sync with the virtualizer gap in createTaskListVirtualizerOptions.
export const ROW_GAP_PX = 4;

export interface DropPlan {
  parentId: string | null;
  prevSiblingId: string | null;
  nextSiblingId: string | null;
  depth: number;
  lineTop: number | null; // viewport-relative Y of the insertion point; null when its row is not on screen
  isNoop: boolean; // dropping here would leave the task exactly where it already is
}

export function isExternalDropTarget(id: string): boolean {
  return (
    id === 'scheduler-grid' ||
    id === 'my-day-list-drop-zone' ||
    id.startsWith('list:') ||
    id.startsWith('project:') ||
    id.startsWith('area:') ||
    id.startsWith('tag:')
  );
}

/**
 * The rows that fold away while a task is carried: the run right under it that is indented further,
 * however deep. A subtask that a "Group by" mode put in another group than its parent is not in the
 * run, because it is a row of its own there.
 */
export function foldRowIds(
  items: ReadonlyArray<{ task: { id: string; parent_task_id?: string | null }; depth: number }>,
  activeId: string
): string[] {
  const at = items.findIndex((item) => item.task.id === activeId);
  if (at === -1) return [];
  const ids: string[] = [];
  const inRun = new Set<string>([activeId]);
  for (let i = at + 1; i < items.length && items[i].depth > items[at].depth; i++) {
    const parentId = items[i].task.parent_task_id;
    // Only the task's own subtasks, however deep: a row whose parent is somewhere else ends the run
    if (!parentId || !inRun.has(parentId)) break;
    inRun.add(items[i].task.id);
    ids.push(items[i].task.id);
  }
  return ids;
}

/**
 * How many subtasks are still open below a task, however deep. The label on the carried card says
 * so. Done subtasks are not shown in lists, so they are not counted (getDescendantTaskIds has them).
 */
export function countOpenSubtasks(taskId: string, tasksById: Record<string, Task>): number {
  return getDescendantTaskIds(taskId, tasksById).filter((id) => tasksById[id]?.is_completed !== 1)
    .length;
}

/** The key of the group that has this row, or null when no group does */
export function groupKeyOfRow(
  groups: ReadonlyArray<{ key: string; items: ReadonlyArray<{ task: { id: string } }> }>,
  rowId: string | null
): string | null {
  if (!rowId) return null;
  return groups.find((group) => group.items.some((item) => item.task.id === rowId))?.key ?? null;
}

/**
 * The group under the pointer while a task is carried. A group heading says its own key; over a row
 * it is the group of that row.
 */
export function hoveredGroupKey(
  groups: ReadonlyArray<{ key: string; items: ReadonlyArray<{ task: { id: string } }> }>,
  overId: string | null,
  overGroupKey: string | null
): string | null {
  return overGroupKey ?? groupKeyOfRow(groups, overId);
}

/**
 * The look of the My Day list while a time block is carried: clear while the block is over the list
 * (letting go there takes the time off), dim anywhere else. No other kind of drag marks the list.
 */
export function blockListLook(kind: DragKind, zone: DragZone, overId: string | null): AreaLook {
  if (kind !== 'block') return undefined;
  return areaLook(zone, overId, 'my-day-list-drop-zone');
}

interface PlanDropArgs {
  items: Array<Pick<FlattenedTaskItem, 'task' | 'depth'>>; // rows exactly as rendered
  activeId: string;
  overId: string;
  deltaX: number; // total horizontal pointer travel since the drag started
  activeRect: { top: number; height: number } | null;
  overRect: { top: number; height: number };
  indentPx: number;
  rowGapPx: number;
  /** Rows that are folded out of `items` during a drag: a row whose parent is one of them still has a parent */
  hiddenIds?: ReadonlySet<string>;
  /** Where a row is on screen, to draw the line by a row that is not the one under the pointer */
  rectOf?: RowRect;
}

type RowRect = (id: string) => { top: number; height: number } | null;

/** Looks up where a row of this list is on screen */
export function rowRectIn(list: Element | null): RowRect {
  return (id) => list?.querySelector(`[data-task-row="${id}"]`)?.getBoundingClientRect() ?? null;
}

/**
 * Starred tasks are drawn above the others, so a top task only changes places with its own kind.
 * `others` are the top tasks as drawn, without the carried one, and `gap` is the place between them that
 * the pointer asks for. Returns the place the task really gets, with the neighbours whose numbers give its
 * own. A neighbour of the other kind is left out: its number says nothing about this side.
 */
export function pinnedSlot<T extends { is_starred?: number }>(
  others: readonly T[],
  gap: number,
  carried: T
): { gap: number; prev: T | null; next: T | null } {
  const starred = carried.is_starred === 1;
  const sameKind = (task: T | undefined): T | null =>
    task && (task.is_starred === 1) === starred ? task : null;
  const firstPlain = others.findIndex((task) => task.is_starred !== 1);
  const border = firstPlain === -1 ? others.length : firstPlain;
  const at = starred ? Math.min(gap, border) : Math.max(gap, border);
  return { gap: at, prev: sameKind(others[at - 1]), next: sameKind(others[at]) };
}

/** Where the line goes for a gap between `rows` that is not the one under the pointer */
function lineAt(
  rows: PlanDropArgs['items'],
  gap: number,
  rowGapPx: number,
  rectOf: RowRect | undefined
): number | null {
  const below = rows[gap];
  const row = below ?? rows[gap - 1];
  const rect = row && rectOf?.(row.task.id);
  if (!rect) return null;
  return below ? rect.top - rowGapPx / 2 : rect.top + rect.height + rowGapPx / 2;
}

/**
 * Pure drop planning (no React, no store) so it can be unit tested.
 *
 * Depth rule (same model as dnd-kit's sortable-tree and Todoist): the dragged row STARTS at
 * its current depth and horizontal travel adds or removes levels, clamped to what the
 * insertion gap allows:
 *   maxDepth = (row above the gap).depth + 1   -> can become that row's child
 *   minDepth = (row below the gap).depth       -> cannot steal the row below from its parent
 * So a plain vertical drag is a reorder. Dragging right nests, dragging left outdents, and
 * both work in place (pointer still over the dragged row's own slot).
 *
 * The dragged row and its visible subtree move as one unit, so none of them can be the anchor
 * or the new parent (that would create a cycle).
 *
 * Subtasks whose parent is not in the current list (My Day, Important, ...) are rendered as
 * depth-0 rows. They are treated as roots here, so reordering them never detaches their real
 * parent.
 */
export function planDrop({
  items,
  activeId,
  overId,
  deltaX,
  activeRect,
  overRect,
  indentPx,
  rowGapPx,
  hiddenIds,
  rectOf,
}: PlanDropArgs): DropPlan | null {
  const activeIndex = items.findIndex((i) => i.task.id === activeId);
  const overIndex = items.findIndex((i) => i.task.id === overId);
  if (activeIndex === -1 || overIndex === -1) return null;
  const activeItem = items[activeIndex];

  let subtreeEnd = activeIndex + 1;
  while (subtreeEnd < items.length && items[subtreeEnd].depth > activeItem.depth) subtreeEnd++;

  // Hovering inside the dragged row's own subtree: nothing sensible to drop onto.
  if (overIndex > activeIndex && overIndex < subtreeEnd) return null;

  const visible = [...items.slice(0, activeIndex), ...items.slice(subtreeEnd)];
  const byId = new Map(items.map((i) => [i.task.id, i]));
  const displayParentId = (t: PlanDropArgs['items'][number]['task']): string | null =>
    t.parent_task_id && (byId.has(t.parent_task_id) || hiddenIds?.has(t.parent_task_id))
      ? t.parent_task_id
      : null;

  let gapIndex: number;
  let lineTop: number | null;
  if (overId === activeId) {
    // Pointer still over the dragged row's own slot: the gap is where it already sits.
    gapIndex = activeIndex;
    lineTop = overRect.top - rowGapPx / 2;
  } else {
    const overVisible =
      overIndex < activeIndex ? overIndex : overIndex - (subtreeEnd - activeIndex);
    const activeCenterY = activeRect
      ? activeRect.top + activeRect.height / 2
      : overRect.top + overRect.height / 2;
    const insertBefore = activeCenterY < overRect.top + overRect.height / 2;
    gapIndex = insertBefore ? overVisible : overVisible + 1;
    lineTop = insertBefore
      ? overRect.top - rowGapPx / 2
      : overRect.top + overRect.height + rowGapPx / 2;
  }

  const prev = gapIndex > 0 ? visible[gapIndex - 1] : null;
  const next = gapIndex < visible.length ? visible[gapIndex] : null;
  const maxDepth = prev ? prev.depth + 1 : 0;
  const minDepth = next ? next.depth : 0;
  const projected = activeItem.depth + Math.round(deltaX / indentPx);
  const depth = Math.min(maxDepth, Math.max(minDepth, projected));

  // A top task stays on its side of the starred ones, and the line shows where that is
  if (depth === 0) {
    const isTop = (i: (typeof items)[number]) => displayParentId(i.task) === null;
    const tops = visible.filter(isTop);
    const asked = visible.slice(0, gapIndex).filter(isTop).length;
    const slot = pinnedSlot(tops.map((i) => i.task), asked, activeItem.task);
    if (slot.gap !== asked) {
      gapIndex = slot.gap < tops.length ? visible.indexOf(tops[slot.gap]) : visible.length;
      lineTop = lineAt(visible, gapIndex, rowGapPx, rectOf);
    }
  }

  // New parent = the ancestor of the row above the gap that sits at (depth - 1).
  let parentId: string | null = null;
  if (depth > 0 && prev) {
    let cursor: (typeof items)[number] | undefined = prev;
    while (cursor && cursor.depth > depth - 1) {
      const pid = displayParentId(cursor.task);
      cursor = pid ? byId.get(pid) : undefined;
    }
    parentId = cursor ? cursor.task.id : null;
  }

  // Nearest siblings under that parent, scanning outward from the gap. A sibling's own
  // nested rows are skipped automatically because their parent differs.
  const starred = activeItem.task.is_starred === 1;
  const isSibling = (task: (typeof items)[number]['task'], parent: string | null) =>
    displayParentId(task) === parent && (parent !== null || (task.is_starred === 1) === starred);
  const findSiblings = (gap: number, parent: string | null) => {
    let prevId: string | null = null;
    for (let i = gap - 1; i >= 0; i--) {
      if (isSibling(visible[i].task, parent)) {
        prevId = visible[i].task.id;
        break;
      }
    }
    let nextId: string | null = null;
    for (let i = gap; i < visible.length; i++) {
      if (isSibling(visible[i].task, parent)) {
        nextId = visible[i].task.id;
        break;
      }
    }
    return { prevId, nextId };
  };

  const { prevId, nextId } = findSiblings(gapIndex, parentId);
  const currentParent = displayParentId(activeItem.task);
  const current = findSiblings(activeIndex, currentParent);
  const isNoop =
    parentId === currentParent && prevId === current.prevId && nextId === current.nextId;

  return { parentId, prevSiblingId: prevId, nextSiblingId: nextId, depth, lineTop, isNoop };
}

/**
 * Drop planning in a list with groups. `items` are the rows of the group under the pointer. A move to another
 * group, and a task that has subtasks, stay top tasks: they are placed among the top rows and get no parent from
 * the drop. Anything else drops as in a plain list.
 */
export function planGroupedDrop({
  active,
  leavesGroup,
  ...args
}: PlanDropArgs & {
  active: Pick<FlattenedTaskItem, 'task' | 'depth' | 'hasSubtasks'>;
  leavesGroup: boolean;
}): DropPlan | null {
  if (!leavesGroup && !(active.hasSubtasks && active.depth === 0)) return planDrop(args);

  const { items, activeId, overId, activeRect, overRect, rowGapPx, rectOf } = args;
  const head = headRow(items, overId);
  // Over the dragged task's own rows there is nowhere to go
  if (!head || head.task.id === activeId) return null;

  const tops = items.filter((item) => item.depth === 0);
  const others = tops.filter((item) => item.task.id !== activeId);
  const at = others.findIndex((item) => item.task.id === head.task.id);
  const middle = overRect.top + overRect.height / 2;
  const pointer = activeRect ? activeRect.top + activeRect.height / 2 : middle;
  // A subtask row counts as the end of its task's block
  const below = head.task.id !== overId || pointer >= middle;
  const tasks = others.map((item) => item.task);
  const asked = below ? at + 1 : at;
  const slot = pinnedSlot(tasks, asked, active.task);
  const from = tops.findIndex((item) => item.task.id === activeId);
  const isNoop = !leavesGroup && from !== -1 && slot.gap === from;

  let lineTop: number | null = below
    ? overRect.top + overRect.height + rowGapPx / 2
    : overRect.top - rowGapPx / 2;
  if (slot.gap !== asked) {
    // The rows without the carried task and its own, so that the line is not drawn by one of them
    const start = items.findIndex((item) => item.task.id === activeId);
    let end = start + 1;
    while (start !== -1 && end < items.length && items[end].depth > items[start].depth) end++;
    const rest = start === -1 ? items : [...items.slice(0, start), ...items.slice(end)];
    const gapInRest = slot.gap < others.length ? rest.indexOf(others[slot.gap]) : rest.length;
    lineTop = lineAt(rest, gapInRest, rowGapPx, rectOf);
  }

  return {
    parentId: null,
    prevSiblingId: slot.prev?.id ?? null,
    nextSiblingId: slot.next?.id ?? null,
    depth: 0,
    lineTop,
    isNoop,
  };
}

export function computeTaskItemEstimate(item?: {
  task?: {
    notes?: string | null;
    due_date?: string | null;
    bucket?: string | null;
    waiting_on?: string | null;
    my_day_date?: string | null;
    project_id?: string | null;
    area_id?: string | null;
    list_id?: string | null;
  };
  hasSubtasks?: boolean;
}): number {
  if (!item) return 40;
  let height = 40; // base single-line title compact height
  if (item.task?.notes) {
    height += 20; // notes row
  }
  const hasMeta = Boolean(
    item.task?.due_date ||
      item.task?.bucket ||
      item.task?.waiting_on ||
      item.task?.my_day_date ||
      item.task?.project_id ||
      item.task?.area_id ||
      (item.task?.list_id && item.task.list_id !== 'default')
  );
  if (hasMeta) {
    height += 19; // metadata row
  }
  return height;
}

export function createTaskListVirtualizerOptions<TElement extends Element>(
  items: Array<{
    task: {
      id: string;
      notes?: string | null;
      due_date?: string | null;
      bucket?: string | null;
      waiting_on?: string | null;
      my_day_date?: string | null;
      project_id?: string | null;
      area_id?: string | null;
      list_id?: string | null;
    };
    hasSubtasks?: boolean;
  }>,
  getScrollElement: () => TElement | null
) {
  return {
    count: items.length,
    getScrollElement,
    getItemKey: (index: number) => items[index]?.task.id ?? index,
    estimateSize: (index: number) => computeTaskItemEstimate(items[index]),
    gap: ROW_GAP_PX,
    overscan: 10,
  };
}

interface DroppableGroupHeaderProps {
  groupKey: string;
  title: string;
  count?: number;
  isEmpty?: boolean;
  isCollapsed?: boolean;
  onToggle?: () => void;
  isCustomSection?: boolean;
  canHide?: boolean;
  hasOverride?: boolean;
  onRename?: (newName: string) => void;
  onHide?: () => void;
  onResetOverride?: () => void;
}

function DroppableGroupHeader({
  groupKey,
  title,
  count,
  isEmpty,
  isCollapsed,
  onToggle,
  isCustomSection,
  canHide,
  hasOverride,
  onRename,
  onHide,
  onResetOverride,
}: DroppableGroupHeaderProps): React.ReactElement {
  // An empty or closed group takes a task anywhere across its row. An open one has its tasks for that.
  const takesWholeRow = Boolean(isEmpty || isCollapsed);
  const { setNodeRef, isOver } = useDroppable({
    id: `group-header:${groupKey}`,
    data: {
      type: 'group-header',
      groupKey,
      takesWholeRow,
    },
  });
  const setDropRef = useCallback(
    (node: HTMLDivElement | null) => setNodeRef(takesWholeRow ? (node?.parentElement ?? null) : node),
    [setNodeRef, takesWholeRow]
  );

  const [isRenaming, setIsRenaming] = useState(false);
  const [renameText, setRenameText] = useState(title);
  const renameInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    setRenameText(title);
  }, [title]);

  useEffect(() => {
    if (isRenaming) {
      renameInputRef.current?.focus();
      renameInputRef.current?.select();
    }
  }, [isRenaming]);

  const handleCommitRename = () => {
    const trimmed = renameText.trim();
    setIsRenaming(false);
    if (trimmed && trimmed !== title) {
      onRename?.(trimmed);
    } else {
      setRenameText(title);
    }
  };

  return (
    <div
      ref={setDropRef}
      className={`${groups.groupHeader} ${isOver ? groups.groupHeaderDropActive : ''} ${
        isEmpty ? groups.groupHeaderEmpty : ''
      }`}
      role="button"
      tabIndex={0}
      aria-expanded={!isCollapsed}
      aria-label={`${title}${count !== undefined ? ` (${count})` : ''}${isEmpty ? ' (empty)' : ''}`}
      onClick={() => {
        if (!isRenaming) {
          onToggle?.();
        }
      }}
      onKeyDown={(e) => {
        if (!isRenaming && (e.key === 'Enter' || e.key === ' ')) {
          e.preventDefault();
          onToggle?.();
        }
      }}
    >
      <span
        className={`${groups.groupChevron} ${isCollapsed ? groups.groupChevronCollapsed : ''}`}
        aria-hidden="true"
      >
        <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5">
          <polyline points="6 9 12 15 18 9" />
        </svg>
      </span>
      {isRenaming ? (
        <input
          ref={renameInputRef}
          type="text"
          className={groups.renameInput}
          value={renameText}
          maxLength={40}
          onClick={(e) => e.stopPropagation()}
          onChange={(e) => setRenameText(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter') {
              e.preventDefault();
              handleCommitRename();
            } else if (e.key === 'Escape') {
              setIsRenaming(false);
              setRenameText(title);
            }
          }}
          onBlur={handleCommitRename}
        />
      ) : (
        <span
          className={groups.groupHeaderTitle}
          onDoubleClick={(e) => {
            if (isCustomSection) {
              e.stopPropagation();
              setIsRenaming(true);
            }
          }}
        >
          {title}
        </span>
      )}
      {count !== undefined && count > 0 && <span className={groups.groupCount}>{count}</span>}

      {isCustomSection && !isRenaming && (
        <GroupActions
          section={{
            renameLabel: 'Rename section',
            hideLabel: 'Hide section',
            canHide: Boolean(canHide),
            onRename: () => setIsRenaming(true),
            onHide,
            onReset: hasOverride ? onResetOverride : undefined,
          }}
        />
      )}
    </div>
  );
}

/** Shows while a task is dragged. The group's whole row is what takes it. */
function EmptySectionDropTarget(): React.ReactElement {
  return <div className={groups.emptyDrop}>Drop here</div>;
}

export function TaskList({
  onSelectTask,
  selectedTaskId,
  isMyDayList: propIsMyDayList,
  isSuggestionsOpen,
  onToggleSuggestions,
  isSchedulerOpen,
  onToggleScheduler,
  suggestionsCount: propSuggestionsCount,
}: TaskListProps): React.ReactElement {
  const { activeListId } = useAppStore();
  const headerTitle = useMemo(() => {
    switch (activeListId) {
      case 'list_inbox':
      case 'smart_inbox':
        return 'Inbox';
      case 'smart_my_day':
        return 'My Day';
      case 'smart_important':
        return 'Important';
      case 'smart_planned':
        return 'Planned';
      case 'smart_all':
      case 'smart_all_tasks':
        return 'All Tasks';
      case 'smart_completed':
        return 'Completed';
      default:
        if (activeListId.startsWith('project:')) {
          const proj = useProjectStore.getState().projectsById[activeListId.slice(8)];
          return proj?.name ?? 'Project';
        }
        if (activeListId.startsWith('area:')) {
          const area = useAreaStore.getState().areasById[activeListId.slice(5)];
          return area ? `${area.name} — Tasks` : 'Area Tasks';
        }
        return 'Tasks';
    }
  }, [activeListId]);
  const groupBy = useViewGroupStore((s) => s.getGroupBy(activeListId));
  const isGroupByVisible = useViewGroupStore((s) => s.isVisible(activeListId));
  const collapsedGroupsMap = useViewGroupStore((s) => s.collapsedGroupsMap);
  const { setGroupBy, toggleVisible, toggleGroupCollapsed } = useViewGroupStore.getState();
  const projectsById = useProjectStore((s) => s.projectsById);
  const areasById = useAreaStore((s) => s.areasById);
  const tagsById = useTagStore((s) => s.tagsById);
  const taskTagsByTaskId = useTagStore((s) => s.taskTagsByTaskId);
  const {
    loadTasks,
    updateTask,
    toggleComplete,
    toggleStar,
    deleteTask,
    restoreTask,
    duplicateTask,
    makeSubtask,
    moveTask,
  } = useTaskStore();

  const { selectAll } = useSelectionStore();
  const { pushAction } = useUndoRedo();
  const filterConfig = useSortFilterStore((s) => s.byList[activeListId] ?? DEFAULT_FILTER_CONFIG);
  const setListConfig = useSortFilterStore((s) => s.setConfig);
  const setFilterConfig = useCallback(
    (config: TaskFilterConfig) => setListConfig(activeListId, config),
    [activeListId, setListConfig]
  );
  const [isCompletedOpen, setIsCompletedOpen] = useState(false);

  // --- Drag-and-drop nesting state -----------------------------------------
  // Outliner-style DnD (Todoist/Workflowy pattern): the row you're hovering
  // determines WHERE in the list you'd land (draggingTaskId + dropIndicator.top),
  // and how far LEFT you drag horizontally determines how shallow the nesting
  // is (dropIndicator.depth). Dropping with no horizontal movement nests as a
  // child of whatever row is directly above the insertion point - dragging
  // left "outdents" it back out, one level per INDENT_PX pixels.
  const [draggingTaskId, setDraggingTaskId] = useState<string | null>(null);
  const [dropIndicator, setDropIndicator] = useState<{
    top: number;
    left: number;
    width: number;
    depth: number;
  } | null>(null);

  // Context menu state
  const [contextMenuTask, setContextMenuTask] = useState<Task | null>(null);
  const [contextMenuPos, setContextMenuPos] = useState<TaskContextMenuPosition | null>(null);
  const [focusedTaskId, setFocusedTaskId] = useState<string | null>(null);

  const isMyDay = propIsMyDayList ?? (activeListId === 'smart_my_day');

  // Custom group modal & store states
  const [isCustomPickerOpen, setIsCustomPickerOpen] = useState(false);
  const [isCustomEditorOpen, setIsCustomEditorOpen] = useState(false);
  const [editingGroup, setEditingGroup] = useState<CustomGroup | null>(null);

  const activeCustomGroupId = useViewGroupStore((s) => s.getActiveCustomGroup(activeListId));
  const isHideEmpty = useViewGroupStore((s) => s.isHideEmpty(activeListId));
  const { setHideEmpty } = useViewGroupStore.getState();

  const customGroups = useCustomGroupStore((s) => s.groups);
  const taskCustomValues = useCustomGroupStore((s) => s.taskValues);
  const { loadGroups, setActiveViewAndGroup, moveTasks, updateSection } = useCustomGroupStore();

  const activeCustomGroup = useMemo(
    () => customGroups.find((g) => g.id === activeCustomGroupId),
    [customGroups, activeCustomGroupId]
  );

  useEffect(() => {
    if (isMyDay) {
      loadGroups();
    }
  }, [isMyDay, loadGroups]);

  useEffect(() => {
    if (isMyDay && groupBy === 'custom') {
      setActiveViewAndGroup(activeListId, activeCustomGroupId);
    }
  }, [isMyDay, groupBy, activeListId, activeCustomGroupId, setActiveViewAndGroup]);

  const [isTimeBlockDragging, setIsTimeBlockDragging] = useState(false);
  const parentRef = useRef<HTMLDivElement>(null);

  const { setNodeRef: setMyDayListDropRef, isOver: isOverMyDayList } = useDroppable({
    id: 'my-day-list-drop-zone',
    data: { type: 'my-day-list' },
    disabled: !isMyDay || !isTimeBlockDragging,
  });

  const setCombinedListRef = useCallback(
    (node: HTMLDivElement | null) => {
      (parentRef as React.MutableRefObject<HTMLDivElement | null>).current = node;
      setMyDayListDropRef(node);
    },
    [setMyDayListDropRef]
  );

  const tasksById = useTaskStore((state) => state.tasksById);
  const collapsedParentIds = useCollapsedTasksStore((state) => state.collapsedIds);
  const toggleParentExpand = useCollapsedTasksStore((state) => state.toggle);

  useEffect(() => {
    loadTasks();
  }, [loadTasks, activeListId]);

  // Derive active tasks based on current smart list or user list
  const activeTasks = useTaskStore(
    useCallback(
      (state) => {
        // Planned and Completed show everything; the other lists wait for a repeating task's time
        const listed =
          activeListId === 'smart_planned' || activeListId === 'smart_completed'
            ? Object.values(state.tasksById)
            : shownTasks(state.tasksById);
        const tasks = listed.filter((t) => t.is_trashed === 0);
        const today = toISODateOnly(new Date());
        switch (activeListId) {
          case 'smart_my_day':
            return tasks
              .filter((t) => isInMyDay(t, today, state.showDueTodayInMyDay))
              .sort((a, b) => a.sort_order - b.sort_order);
          case 'smart_important':
            return tasks
              .filter((t) => t.is_starred === 1)
              .sort((a, b) => a.sort_order - b.sort_order);
          case 'smart_planned':
            return tasks
              .filter((t) => t.due_date !== null)
              .sort((a, b) => {
                if (a.due_date && b.due_date) {
                  return a.due_date.localeCompare(b.due_date);
                }
                return a.sort_order - b.sort_order;
              });
          case 'smart_all':
          case 'smart_all_tasks':
            return tasks
              .sort((a, b) => a.sort_order - b.sort_order);
          case 'smart_completed':
            return tasks
              .filter((t) => t.is_completed === 1)
              .sort((a, b) => (b.completed_at || '').localeCompare(a.completed_at || ''));
          default:
            if (activeListId.startsWith('project:')) {
              const projId = activeListId.slice(8);
              return tasks
                .filter((t) => t.project_id === projId)
                .sort((a, b) => a.sort_order - b.sort_order);
            }
            if (activeListId.startsWith('area:')) {
              const areaId = activeListId.slice(5);
              return tasks
                .filter((t) => t.area_id === areaId && !t.project_id)
                .sort((a, b) => a.sort_order - b.sort_order);
            }
            if (activeListId === 'list_inbox') {
              return tasks
                .filter(
                  (t) =>
                    !t.area_id &&
                    !t.project_id &&
                    !t.my_day_date &&
                    !t.due_date &&
                    !t.bucket &&
                    !t.waiting_since &&
                    !t.waiting_on
                )
                .sort((a, b) => a.sort_order - b.sort_order);
            }
            return tasks
              .filter((t) => t.list_id === activeListId || t.project_id === activeListId)
              .sort((a, b) => a.sort_order - b.sort_order);
        }
      },
      [activeListId]
    )
  );

  const { isLingering, isExiting, lingerVersion, markCompleted } = useCompletionLinger(activeTasks);

  const handleToggleComplete = useCallback(
    async (id: string) => {
      const target = activeTasks.find((t) => t.id === id) || tasksById[id];
      if (target && target.is_completed === 0) {
        markCompleted(id, target);
      }
      await toggleComplete(id);
    },
    [activeTasks, tasksById, markCompleted, toggleComplete]
  );

  const completedTasks = useCompletedTasks(activeListId);
  const visibleCompletedTasks = useMemo(
    () => completedTasks.filter((t) => !isLingering(t.id)),
    [completedTasks, isLingering, lingerVersion]
  );

  const getChildren = useCallback(
    (parentId: string) => {
      return Object.values(tasksById).filter(
        (t) => t.parent_task_id === parentId && t.is_trashed === 0
      );
    },
    [tasksById]
  );

  const searchTasks = useMemo(
    () => [...activeTasks, ...visibleCompletedTasks],
    [activeTasks, visibleCompletedTasks]
  );

  const handleOpenTaskDetail = useCallback(
    (taskId: string) => {
      const target =
        activeTasks.find((t) => t.id === taskId) ||
        visibleCompletedTasks.find((t) => t.id === taskId) ||
        tasksById[taskId];
      if (target && onSelectTask) {
        onSelectTask(target);
      }
    },
    [activeTasks, visibleCompletedTasks, tasksById, onSelectTask]
  );

  const search = useViewSearch({
    tasks: searchTasks,
    getChildren,
    viewKey: activeListId,
    viewName: headerTitle,
    onOpenTaskDetail: handleOpenTaskDetail,
  });

  const hasCompletedMatches = useMemo(() => {
    return visibleCompletedTasks.some((t) => search.results.get(t.id)?.isMatch);
  }, [visibleCompletedTasks, search.results]);

  const isCompletedSectionVisible = search.isFiltering
    ? hasCompletedMatches
    : visibleCompletedTasks.length > 0;

  const isCompletedExpanded = search.groupOpen('completed', isCompletedOpen, hasCompletedMatches);

  const displayedCompletedTasks = useMemo(() => {
    if (!search.isFiltering) return visibleCompletedTasks;
    return visibleCompletedTasks.filter((t) => search.isRowVisible(t.id));
  }, [visibleCompletedTasks, search]);

  // Filter & Sort (deferred value avoids blocking user inputs)
  const deferredConfig = useDeferredValue(filterConfig);
  // Memoised: an inline .filter() hands useFilteredTasks a new array every render, which
  // re-flattens the tree and re-keys the virtualizer on every drag-indicator update.
  const incompleteActive = useMemo(
    () => activeTasks.filter((t) => t.is_completed === 0 || isLingering(t.id)),
    [activeTasks, isLingering, lingerVersion]
  );
  const taggedIds = useTaggedTaskIds(deferredConfig.tagIds);
  // Handed over only while their filter is on, so reading a row's tags does not re-filter the list
  const filteredIncomplete = useFilteredTasks(incompleteActive, deferredConfig, {
    projectsById: deferredConfig.areaIds?.length ? projectsById : undefined,
    taskTagsByTaskId: deferredConfig.tagIds?.length ? taskTagsByTaskId : undefined,
    taggedIds,
  });

  // My Day only: the estimates of what is on the list, added up (a task without one adds nothing)
  const showEstimates = useMyDayDisplayStore((s) => s.showEstimates);
  const setShowEstimates = useMyDayDisplayStore((s) => s.setShowEstimates);
  const estimatesSummary = useMemo(() => {
    if (!isMyDay) return undefined;
    const total = sumEstimates(filteredIncomplete);
    return total > 0 ? `${formatEstimate(total)} planned` : undefined;
  }, [isMyDay, filteredIncomplete]);

  // Hierarchical tree flattening with indentation depth and collapse state
  const flattenedIncomplete = useMemo(() => {
    const activeTasksMap = new Map<string, Task>();
    for (const t of filteredIncomplete) {
      activeTasksMap.set(t.id, t);
    }

    const childrenByParentId = new Map<string, Task[]>();
    const shown = shownTasks(tasksById);
    for (const t of shown) {
      if (t.is_trashed === 0 && t.is_completed === 0 && t.parent_task_id) {
        const list = childrenByParentId.get(t.parent_task_id) || [];
        list.push(t);
        childrenByParentId.set(t.parent_task_id, list);
      }
    }
    // Ensure stable sort order for subtasks
    for (const childList of childrenByParentId.values()) {
      childList.sort((a, b) => a.sort_order - b.sort_order);
    }

    const subtaskStats = new Map<string, { completed: number; total: number }>();
    for (const t of shown) {
      if (t.is_trashed === 0 && t.parent_task_id) {
        const stats = subtaskStats.get(t.parent_task_id) || { completed: 0, total: 0 };
        stats.total += 1;
        if (t.is_completed === 1) stats.completed += 1;
        subtaskStats.set(t.parent_task_id, stats);
      }
    }

    const rootTasks = filteredIncomplete.filter((t) => {
      const isRoot = !t.parent_task_id || !activeTasksMap.has(t.parent_task_id);
      if (!isRoot) return false;
      if (search.isFiltering) {
        return search.isRowVisible(t.id);
      }
      return true;
    });

    const result: FlattenedTaskItem[] = [];

    const appendTree = (task: Task, depth: number) => {
      const stats = subtaskStats.get(task.id) || { completed: 0, total: 0 };
      const hasSubtasks = stats.total > 0;
      const matchResult = search.isFiltering ? search.results.get(task.id) : undefined;
      const isSubtaskOnlyMatch =
        search.isFiltering && !matchResult?.isTitleMatch && Boolean(matchResult?.isMatch);
      const isExpanded = isSubtaskOnlyMatch ? true : !collapsedParentIds.has(task.id);

      result.push({
        task,
        depth,
        hasSubtasks,
        isExpanded,
        subtaskCount: stats,
      });

      if (hasSubtasks && isExpanded) {
        let children = childrenByParentId.get(task.id) || [];
        if (isSubtaskOnlyMatch && matchResult) {
          children = children.filter((child) => matchResult.visibleIds.has(child.id));
        }
        for (const child of children) {
          appendTree(child, depth + 1);
        }
      }
    };

    for (const root of rootTasks) {
      appendTree(root, 0);
    }

    return result;
  }, [
    filteredIncomplete,
    tasksById,
    collapsedParentIds,
    search.isFiltering,
    search.results,
    search.isRowVisible,
  ]);

  // Inbox keeps Completed at the bottom, also when nothing is left to do
  const docksCompleted = activeListId === 'list_inbox';
  const showEmptyList =
    flattenedIncomplete.length === 0 &&
    (completedTasks.length === 0 || (docksCompleted && !search.isFiltering));

  const allTaskIds = useMemo(
    () => flattenedIncomplete.map((item) => item.task.id),
    [flattenedIncomplete]
  );

  // The subtasks of a carried task fold away: first they shrink in place, then they leave the list
  // altogether, so that dnd-kit measures every drop target again
  const { folded: foldedIds, removed: removedIds } = useFoldedIds();
  const listRows = useMemo(
    () =>
      removedIds.size === 0
        ? flattenedIncomplete
        : flattenedIncomplete.filter((item) => !removedIds.has(item.task.id)),
    [flattenedIncomplete, removedIds]
  );

  // TanStack Virtualizer with dynamic measurement, getItemKey by task.id, and uniform 8px gap
  const virtualizer = useVirtualizer(
    useMemo(
      () => createTaskListVirtualizerOptions(listRows, () => parentRef.current),
      [listRows]
    )
  );

  // Task deletion with Undo Toast
  const handleDeleteTask = useCallback(
    async (id: string) => {
      const target = activeTasks.find((t) => t.id === id);
      if (!target) return;

      await deleteTask(id);

      pushAction({
        description: `Task "${target.title}" moved to trash`,
        undoFn: async () => {
          await restoreTask(target.id);
        },
        redoFn: async () => {
          await deleteTask(target.id);
        },
      });
    },
    [activeTasks, deleteTask, pushAction, restoreTask]
  );

  // Ctrl+A select all visible tasks
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement;
      if (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.isContentEditable) {
        return;
      }
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'a') {
        e.preventDefault();
        selectAll(allTaskIds);
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [allTaskIds, selectAll]);

  // Moving by keys leaves the row that was clicked, so that its own keys do not act on it
  const moveSelection = useCallback(
    (task: Task | null) => {
      const focused = document.activeElement as HTMLElement | null;
      if (focused?.getAttribute('role') === 'row') focused.blur();
      setFocusedTaskId(task?.id ?? null);
      onSelectTask?.(task);
    },
    [onSelectTask]
  );

  // Vim mode navigation (gated by vim_keybindings module toggle)
  useVimMode({
    tasks: filteredIncomplete,
    selectedTaskId: selectedTaskId ?? null,
    onSelectTask: moveSelection,
    onDeleteTask: handleDeleteTask,
    onToggleComplete: toggleComplete,
    onToggleStar: toggleStar,
    onOpenQuickAdd: () => {
      const trigger = document.querySelector('button[aria-label="New task trigger"]') as HTMLButtonElement;
      if (trigger) {
        trigger.click();
      } else {
        const input = document.querySelector('input[aria-label="New Task"]') as HTMLInputElement;
        input?.focus();
      }
    },
  });

  // Feature Spec §5.2 standard keyboard shortcuts
  useKeyboardShortcuts({
    activeTasks: filteredIncomplete,
    selectedTaskId: selectedTaskId ?? null,
    onSelectTask: moveSelection,
    onDeleteTask: handleDeleteTask,
  });

  // --- Outliner-style drop planning ----------------------------------------
  // The geometry lives in planDrop() at the top of this file (pure, unit-testable).
  const todayStr = useToday();

  const groupedTasks = useGroupedTasks({
    items: flattenedIncomplete,
    groupBy,
    projectsById,
    areasById,
    tagsById,
    taskTagsByTaskId,
    todayStr,
    includeEmpty: Boolean(draggingTaskId),
    customSections: isMyDay && groupBy === 'custom' ? activeCustomGroup?.sections : undefined,
    taskCustomValues: isMyDay && groupBy === 'custom' ? taskCustomValues : undefined,
    hideEmpty: isMyDay && groupBy === 'custom' ? isHideEmpty : false,
    isDragging: Boolean(draggingTaskId),
  });

  // The rows as they are drawn: without the subtasks that have left the list for the drag
  const withoutRemoved = useCallback(
    (items: FlattenedTaskItem[]): FlattenedTaskItem[] =>
      removedIds.size === 0 ? items : items.filter((item) => !removedIds.has(item.task.id)),
    [removedIds]
  );

  const displayedItems = useMemo(
    () => (groupBy === 'none' ? listRows : withoutRemoved(groupedTasks.flatMap((g) => g.items))),
    [groupBy, listRows, groupedTasks, withoutRemoved]
  );

  const sortableTaskIds = useMemo(
    () => displayedItems.map((item) => item.task.id),
    [displayedItems]
  );

  // A list with groups dims and clears them one by one: the group under the pointer is clear
  const areaZone = useAreaZone();
  const hoveredGroup = useDragUiStore((state) =>
    groupBy !== 'none' && state.zone === 'main' && state.kind !== 'block'
      ? hoveredGroupKey(groupedTasks, state.overId, state.overGroupKey)
      : null
  );
  const areaOf = (area: string | null): 'dim' | 'clear' | undefined =>
    groupBy === 'none' ? undefined : areaLook(areaZone, hoveredGroup, area);

  // A time block carried over My Day: the whole list (a part that does not scroll) dims and clears
  const blockLook = useDragUiStore((state) =>
    isMyDay ? blockListLook(state.kind, state.zone, state.overId) : undefined
  );

  const computeDropPlan = useCallback(
    (
      activeId: string,
      overId: string,
      deltaX: number,
      activeRect: { top: number; height: number } | null,
      overRect: { top: number; height: number }
    ): DropPlan | null => {
      const args = {
        items: displayedItems,
        activeId,
        overId,
        deltaX,
        activeRect,
        overRect,
        indentPx: INDENT_PX,
        rowGapPx: ROW_GAP_PX,
        hiddenIds: removedIds,
        rectOf: rowRectIn(parentRef.current),
      };
      if (groupBy === 'none') return planDrop(args);

      const from = groupedTasks.find((g) => g.items.some((i) => i.task.id === activeId));
      const to = groupedTasks.find((g) => g.items.some((i) => i.task.id === overId));
      const active = from?.items.find((i) => i.task.id === activeId);
      if (!to || !active) return null;
      return planGroupedDrop({ ...args, items: withoutRemoved(to.items), active, leavesGroup: from !== to });
    },
    [displayedItems, removedIds, groupBy, groupedTasks, withoutRemoved]
  );

  const clearDragState = () => {
    setIsTimeBlockDragging(false);
    setDraggingTaskId(null);
    setDropIndicator(null);
  };

  const handleDragStart = (event: DragStartEvent) => {
    if (event.active.data?.current?.type === 'time-block') {
      setIsTimeBlockDragging(true);
      return;
    }
    setIsTimeBlockDragging(false);
    const activeId = String(event.active.id);
    setDraggingTaskId(activeId);
    // The subtasks close up while the task is carried (nothing to fold in a list that shows none)
    useDragUiStore.getState().beginFold(activeId, foldRowIds(displayedItems, activeId));
  };

  // onDragMove, NOT onDragOver. dnd-kit only fires onDragOver when the hovered row CHANGES, so
  // horizontal travel (indent / outdent) and crossing a row's midpoint never reached it and the
  // drop line sat frozen while the drop itself used different numbers.
  const handleDragMove = (event: DragMoveEvent) => {
    const { active, over, delta } = event;
    if (
      !over ||
      active.data?.current?.type === 'time-block' ||
      isExternalDropTarget(String(over.id)) ||
      String(over.id).startsWith('group-header:')
    ) {
      setDropIndicator(null);
      return;
    }

    const plan = computeDropPlan(
      String(active.id),
      String(over.id),
      delta.x,
      active.rect.current.translated ?? active.rect.current.initial ?? null,
      over.rect
    );
    const container = parentRef.current;
    const containerRect = container?.getBoundingClientRect();
    // No line when the drop would change nothing: nothing flashes at the start of a drag.
    if (!plan || plan.isNoop || plan.lineTop === null || !container || !containerRect) {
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
      depth: plan.depth,
    };
    // Same slot as the previous frame: return the old object so React skips the re-render.
    setDropIndicator((prev) =>
      prev &&
      prev.top === nextIndicator.top &&
      prev.left === nextIndicator.left &&
      prev.width === nextIndicator.width
        ? prev
        : nextIndicator
    );
  };

  // Whatever way the drop ends, the subtasks come back. A drop on a group heading keeps them folded
  // until its saves are done; a drop between rows brings them back as soon as the task has moved.
  const handleDragEnd = async (event: DragEndEvent): Promise<void> => {
    try {
      await finishDrop(event);
    } finally {
      useDragUiStore.getState().releaseFold();
    }
  };

  const handleDragCancel = () => {
    clearDragState();
    useDragUiStore.getState().releaseFold();
  };

  const finishDrop = async (event: DragEndEvent): Promise<void> => {
    const { active, over, delta } = event;
    clearDragState();

    if (!over || active.data?.current?.type === 'time-block') return;
    const overIdStr = String(over.id);
    if (isExternalDropTarget(overIdStr)) return; // handled by App.tsx

    const activeId = String(active.id);
    const activeTask = tasksById[activeId];
    if (!activeTask || activeTask.is_completed === 1) return;

    const prevParentId = activeTask.parent_task_id ?? null;
    const displayedParentId =
      prevParentId && allTaskIds.includes(prevParentId) ? prevParentId : null;
    const prevSortOrder = activeTask.sort_order;

    // 1. Dropped directly onto a group header
    if (overIdStr.startsWith('group-header:')) {
      const targetGroupKey = overIdStr.replace('group-header:', '');
      const targetGroup = groupedTasks.find((g) => g.key === targetGroupKey);
      const activeRow = groupedTasks.flatMap((g) => g.items).find((i) => i.task.id === activeId);
      const isSubRow = (activeRow?.depth ?? 0) > 0;
      // A subtask leaves its task only by going to another group
      if (isSubRow && targetGroup?.items.some((i) => i.task.id === activeId)) return;

      let newSortOrder: number;
      if (targetGroup && targetGroup.items.length > 0) {
        // The top of the group: for a task without a star, right below the starred ones
        const tops = targetGroup.items.filter((i) => i.depth === 0).map((i) => i.task);
        const slot = pinnedSlot(tops.filter((t) => t.id !== activeId), 0, activeTask);
        const stays = tops.findIndex((t) => t.id === activeId) === slot.gap;
        newSortOrder =
          !stays && slot.next ? between(null, slot.next.sort_order) : activeTask.sort_order;
      } else {
        newSortOrder = Date.now();
      }

      const mutation = resolveGroupDropMutation({
        task: activeTask,
        groupBy,
        targetGroupKey,
        targetTask: null,
        projectsById,
        areasById,
        taskTagsByTaskId,
        todayStr,
        customSections: isMyDay && groupBy === 'custom' ? activeCustomGroup?.sections : undefined,
        taskCustomValues: isMyDay && groupBy === 'custom' ? taskCustomValues : undefined,
      });

      // A subtask taken to another group becomes a task of its own there
      const nextParentId = isSubRow ? null : undefined;
      const restoreSubtaskDates = keepSubtaskDates(activeId);
      await moveTask(activeId, { parentId: nextParentId, sortOrder: newSortOrder });

      if (mutation) {
        if (mutation.customSectionChange) {
          const { targetSectionId } = mutation.customSectionChange;
          await moveTasks([activeId], targetSectionId);
        }
        if (Object.keys(mutation.updates).length > 0) {
          await updateTask({ id: activeId, ...mutation.updates });
        }
        if (mutation.tagChanges) {
          if (mutation.tagChanges.removeTagId) {
            await useTagStore.getState().removeTagFromTask(activeId, mutation.tagChanges.removeTagId);
          }
          if (mutation.tagChanges.addTagId) {
            await useTagStore.getState().addTagToTask(activeId, mutation.tagChanges.addTagId);
          }
        }
      }

      pushAction({
        description: mutation?.description ?? `Moved "${activeTask.title}"`,
        showToast: false,
        undoFn: async () => {
          if (mutation) {
            if (mutation.customSectionChange) {
              await moveTasks([activeId], mutation.customSectionChange.previousSectionId);
            }
            if (Object.keys(mutation.previousValues).length > 0) {
              await updateTask({ id: activeId, ...mutation.previousValues });
            }
            await restoreSubtaskDates();
            if (mutation.tagChanges) {
              if (mutation.tagChanges.addTagId) {
                await useTagStore.getState().removeTagFromTask(activeId, mutation.tagChanges.addTagId);
              }
              if (mutation.tagChanges.removeTagId) {
                await useTagStore.getState().addTagToTask(activeId, mutation.tagChanges.removeTagId);
              }
            }
          }
          // Back under its task last, so the old values cannot take it out again
          await moveTask(activeId, {
            parentId: prevParentId,
            sortOrder: prevSortOrder,
          });
        },
        redoFn: async () => {
          await moveTask(activeId, {
            parentId: nextParentId,
            sortOrder: newSortOrder,
          });
          if (mutation) {
            if (mutation.customSectionChange) {
              const { targetSectionId } = mutation.customSectionChange;
              await moveTasks([activeId], targetSectionId);
            }
            if (Object.keys(mutation.updates).length > 0) {
              await updateTask({ id: activeId, ...mutation.updates });
            }
            if (mutation.tagChanges) {
              if (mutation.tagChanges.removeTagId) {
                await useTagStore.getState().removeTagFromTask(activeId, mutation.tagChanges.removeTagId);
              }
              if (mutation.tagChanges.addTagId) {
                await useTagStore.getState().addTagToTask(activeId, mutation.tagChanges.addTagId);
              }
            }
          }
        },
      });
      return;
    }

    // 2. Dropped onto another task row
    const targetGroup =
      groupBy !== 'none'
        ? groupedTasks.find((g) => g.items.some((i) => i.task.id === overIdStr))
        : null;
    // A drop on a subtask is a drop on the task above it, which picks the group
    const targetTask = (targetGroup && headRow(targetGroup.items, overIdStr)?.task) || null;

    const plan = computeDropPlan(
      activeId,
      overIdStr,
      delta.x,
      active.rect.current.translated ?? active.rect.current.initial ?? null,
      over.rect
    );
    // One that ends up under a task goes to that task's group, so nothing is written on it for the group
    const endsAsSubtask = plan
      ? plan.parentId !== null
      : (displayedItems.find((i) => i.task.id === activeId)?.depth ?? 0) > 0;

    const mutation =
      groupBy !== 'none' && targetGroup && !endsAsSubtask
        ? resolveGroupDropMutation({
            task: activeTask,
            groupBy,
            targetGroupKey: targetGroup.key,
            targetTask,
            projectsById,
            areasById,
            taskTagsByTaskId,
            todayStr,
            customSections: isMyDay && groupBy === 'custom' ? activeCustomGroup?.sections : undefined,
            taskCustomValues: isMyDay && groupBy === 'custom' ? taskCustomValues : undefined,
          })
        : null;

    if ((!plan || plan.isNoop) && !mutation) return;

    const parentChanged = plan ? plan.parentId !== displayedParentId : false;
    const prevSibling = plan?.prevSiblingId ? tasksById[plan.prevSiblingId] : null;
    const nextSibling = plan?.nextSiblingId ? tasksById[plan.nextSiblingId] : null;
    // With no neighbour of its own kind to go by, the task keeps its number
    const newSortOrder =
      prevSibling || nextSibling
        ? between(prevSibling?.sort_order ?? null, nextSibling?.sort_order ?? null)
        : activeTask.sort_order;
    const nextParentId = parentChanged ? plan?.parentId : undefined;

    const restoreSubtaskDates = keepSubtaskDates(activeId);
    const moving = moveTask(activeId, { parentId: nextParentId, sortOrder: newSortOrder });
    // The move is written to the screen's data at once, so the subtasks open again under the task's
    // new place in the same update
    useDragUiStore.getState().releaseFold();
    await moving;

    if (mutation) {
      if (mutation.customSectionChange) {
        const { targetSectionId } = mutation.customSectionChange;
        await moveTasks([activeId], targetSectionId);
      }
      if (Object.keys(mutation.updates).length > 0) {
        await updateTask({ id: activeId, ...mutation.updates });
      }
      if (mutation.tagChanges) {
        if (mutation.tagChanges.removeTagId) {
          await useTagStore.getState().removeTagFromTask(activeId, mutation.tagChanges.removeTagId);
        }
        if (mutation.tagChanges.addTagId) {
          await useTagStore.getState().addTagToTask(activeId, mutation.tagChanges.addTagId);
        }
      }
    }

    pushAction({
      description: mutation?.description ?? `Moved "${activeTask.title}"`,
      showToast: false,
      undoFn: async () => {
        if (mutation) {
          if (mutation.customSectionChange) {
            await moveTasks([activeId], mutation.customSectionChange.previousSectionId);
          }
          if (Object.keys(mutation.previousValues).length > 0) {
            await updateTask({ id: activeId, ...mutation.previousValues });
          }
          await restoreSubtaskDates();
          if (mutation.tagChanges) {
            if (mutation.tagChanges.addTagId) {
              await useTagStore.getState().removeTagFromTask(activeId, mutation.tagChanges.addTagId);
            }
            if (mutation.tagChanges.removeTagId) {
              await useTagStore.getState().addTagToTask(activeId, mutation.tagChanges.removeTagId);
            }
          }
        }
        await moveTask(activeId, {
          parentId: parentChanged ? prevParentId : undefined,
          sortOrder: prevSortOrder,
        });
      },
      redoFn: async () => {
        await moveTask(activeId, {
          parentId: nextParentId,
          sortOrder: newSortOrder,
        });
        if (mutation) {
          if (mutation.customSectionChange) {
            await moveTasks([activeId], mutation.customSectionChange.targetSectionId);
          }
          if (Object.keys(mutation.updates).length > 0) {
            await updateTask({ id: activeId, ...mutation.updates });
          }
          if (mutation.tagChanges) {
            if (mutation.tagChanges.removeTagId) {
              await useTagStore.getState().removeTagFromTask(activeId, mutation.tagChanges.removeTagId);
            }
            if (mutation.tagChanges.addTagId) {
              await useTagStore.getState().addTagToTask(activeId, mutation.tagChanges.addTagId);
            }
          }
        }
      },
    });
  };

  useDndMonitor({
    onDragStart: handleDragStart,
    onDragMove: handleDragMove,
    onDragEnd: handleDragEnd,
    onDragCancel: handleDragCancel,
  });

  const showDueToday = useTaskStore((state) => state.showDueTodayInMyDay);
  const calculatedSuggestionsCount = useMemo(() => {
    if (!isMyDay) return 0;
    if (propSuggestionsCount !== undefined) return propSuggestionsCount;
    return Object.values(tasksById).filter((t) => {
      if (t.is_trashed === 1 || t.is_completed === 1) return false;
      if (isInMyDay(t, todayStr, showDueToday)) return false;
      const isDueTodayOrOverdue = t.due_date && t.due_date <= todayStr;
      const isHighPriority = t.priority >= 2;
      return isDueTodayOrOverdue || isHighPriority;
    }).length;
  }, [isMyDay, propSuggestionsCount, tasksById, todayStr, showDueToday]);

  return (
    <ViewSearchContext.Provider value={search}>
      <div
        className={styles.taskListContainer}
        data-dragging={Boolean(draggingTaskId)}
        data-drag-areas={groupBy !== 'none' ? '' : undefined}
        data-drag-area={blockLook}
      >
        {/* Title and tools: dim while a task is carried over a list with groups */}
        <div className={styles.dragPart} data-drag-area={areaOf(null)}>
        {/* Header with Search/Filter bar */}
        <TaskListHeader
          title={headerTitle}
          subtitle={LIST_SUBTITLES[activeListId]}
          count={filteredIncomplete.length}
          filterConfig={filterConfig}
          onFilterChange={setFilterConfig}
          isMyDayList={isMyDay}
          isSuggestionsOpen={isSuggestionsOpen}
          onToggleSuggestions={onToggleSuggestions}
          isSchedulerOpen={isSchedulerOpen}
          onToggleScheduler={onToggleScheduler}
          suggestionsCount={calculatedSuggestionsCount}
          groupBy={groupBy}
          isGroupByVisible={isGroupByVisible}
          onGroupByChange={(opt) => {
            if (opt === 'custom') {
              setIsCustomPickerOpen(true);
            } else {
              setGroupBy(activeListId, opt);
            }
          }}
          onToggleGroupBy={() => toggleVisible(activeListId)}
          searchState={search}
          onOpenTaskDetail={handleOpenTaskDetail}
          activeCustomGroupId={activeCustomGroupId}
          onOpenCustomPicker={() => setIsCustomPickerOpen(true)}
          isHideEmpty={isHideEmpty}
          onToggleHideEmpty={() => setHideEmpty(activeListId, !isHideEmpty)}
          showEstimates={showEstimates}
          estimatesSummary={estimatesSummary}
          onToggleShowEstimates={() => setShowEstimates(!showEstimates)}
        />

        {/* Today's timed tasks. The scheduler shows the same, so not while it is open. */}
        {isMyDay && !isSchedulerOpen && !search.isFiltering && <MyDaySchedule />}
        </div>

        {/* Inline Task Creator (Active row rendered at top, resting trigger anchored at bottom) */}
        <InlineTaskCreator listId={activeListId} />

        {/* Virtual Scroll Area wrapped in SortableContext */}
        <SortableContext
          items={sortableTaskIds}
          strategy={verticalListSortingStrategy}
        >
          <div
            ref={setCombinedListRef}
            className={`${styles.virtualScrollArea} ${docksCompleted ? styles.dockCompleted : ''} ${isMyDay && isTimeBlockDragging && isOverMyDayList ? styles.unscheduleTarget : ''}`}
          >
            {isMyDay && isTimeBlockDragging && isOverMyDayList && (
              <div className={styles.unscheduleBadge} aria-hidden="true">
                Drop to unschedule
              </div>
            )}
            {search.isFiltering && search.matchCount === 0 ? (
              <div className={styles.emptySearchState}>
                <svg
                  width="24"
                  height="24"
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="2"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  className={styles.emptySearchIcon}
                  aria-hidden="true"
                >
                  <circle cx="11" cy="11" r="8" />
                  <line x1="21" y1="21" x2="16.65" y2="16.65" />
                </svg>
                <div className={styles.emptySearchTitle}>
                  No tasks match &ldquo;{search.query}&rdquo;
                </div>
                <div className={styles.emptySearchSubtitle}>
                  in {headerTitle}
                </div>
              </div>
            ) : flattenedIncomplete.length === 0 && incompleteActive.length > 0 && hasFilter(deferredConfig) ? (
              <div className={styles.emptySearchState}>
                <div className={styles.emptySearchTitle}>No tasks match this filter</div>
                <div className={styles.emptySearchSubtitle}>in {headerTitle}</div>
              </div>
            ) : showEmptyList ? (
            <EmptyState
              title="All clear"
              description="No tasks in this list. Press Ctrl+N to add one."
            />
          ) : groupBy === 'none' ? (
            <div
              className={styles.virtualInner}
              style={{ height: `${virtualizer.getTotalSize()}px` }}
              role="list"
              aria-label="Tasks"
            >
              {virtualizer.getVirtualItems().map((virtualItem) => {
                const item = listRows[virtualItem.index];
                if (!item) return null;
                const { task, depth, hasSubtasks, isExpanded, subtaskCount } = item;

                return (
                  <div
                    key={virtualItem.key}
                    ref={virtualizer.measureElement}
                    data-index={virtualItem.index}
                    className={styles.virtualItem}
                    style={{
                      transform: `translateY(${virtualItem.start}px)`,
                    }}
                    role="listitem"
                    // Marked once it has faded in: React moves a row by taking it out and putting it
                    // back, which would otherwise play the fade again after every drop
                    onAnimationEnd={(event) => {
                      if (event.target === event.currentTarget) event.currentTarget.dataset.shown = '';
                    }}
                  >
                    <TaskCard
                      task={task}
                      depth={depth}
                      hasSubtasks={hasSubtasks}
                      isExpanded={isExpanded}
                      subtaskCount={subtaskCount}
                      onToggleExpand={toggleParentExpand}
                      isSelected={selectedTaskId === task.id || focusedTaskId === task.id}
                      allTaskIds={sortableTaskIds}
                      onSelect={(t) => setFocusedTaskId(t.id)}
                      onOpenDetail={(t) => onSelectTask?.(t)}
                      onToggleComplete={handleToggleComplete}
                      onToggleStar={toggleStar}
                      onUpdateTitle={(id, title) => updateTask({ id, title })}
                      onDelete={handleDeleteTask}
                      onDuplicate={duplicateTask}
                      onContextMenu={(e, t) => {
                        setContextMenuTask(t);
                        setContextMenuPos({ x: e.clientX, y: e.clientY });
                      }}
                      exiting={isExiting(task.id)}
                      folded={foldedIds.has(task.id)}
                    />
                  </div>
                );
              })}
            </div>
          ) : (
            <div className={groups.groupedContainer} role="list" aria-label="Grouped tasks">
              {groupedTasks.map((group) => {
                if (search.isFiltering && group.items.length === 0) {
                  return null;
                }
                const isGroupCollapsed = !search.groupOpen(
                  group.key,
                  !Boolean(collapsedGroupsMap[`${activeListId}:${group.key}`]),
                  group.items.length > 0
                );
                return (
                  <section
                    key={group.key}
                    className={groups.groupSection}
                    role="region"
                    aria-label={group.title}
                    data-drag-area={areaOf(group.key)}
                  >
                    <DroppableGroupHeader
                      groupKey={group.key}
                      title={group.title}
                      count={group.items.length}
                      isEmpty={group.items.length === 0}
                      isCollapsed={isGroupCollapsed}
                      isCustomSection={isMyDay && groupBy === 'custom' && !group.key.endsWith('__unsorted__')}
                      canHide={isMyDay && groupBy === 'custom' && group.items.length === 0}
                      onRename={(newName) => {
                        const sectionId = group.key.replace('custom-section:', '');
                        updateSection({ id: sectionId, name: newName });
                      }}
                      onHide={() => {
                        setHideEmpty(activeListId, true);
                      }}
                      onToggle={() => {
                        if (search.isFiltering) {
                          search.setGroupOverride(group.key, isGroupCollapsed);
                        } else {
                          toggleGroupCollapsed(activeListId, group.key);
                        }
                      }}
                    />
                    <div
                      className={styles.collapsibleWrapper}
                      data-collapsed={isGroupCollapsed ? 'true' : 'false'}
                    >
                      <div className={styles.collapsibleInner}>
                        {group.items.length > 0 ? (
                          <div className={styles.groupedTaskList}>
                            {withoutRemoved(group.items).map((item) => (
                              <TaskCard
                                key={item.task.id}
                                task={item.task}
                                depth={item.depth}
                                hasSubtasks={item.hasSubtasks}
                                isExpanded={item.isExpanded}
                                subtaskCount={item.subtaskCount}
                                onToggleExpand={toggleParentExpand}
                                isSelected={selectedTaskId === item.task.id || focusedTaskId === item.task.id}
                                allTaskIds={sortableTaskIds}
                                onSelect={(t) => setFocusedTaskId(t.id)}
                                onOpenDetail={(t) => onSelectTask?.(t)}
                                onToggleComplete={handleToggleComplete}
                                onToggleStar={toggleStar}
                                onUpdateTitle={(id, title) => updateTask({ id, title })}
                                onDelete={handleDeleteTask}
                                onDuplicate={duplicateTask}
                                onContextMenu={(e, t) => {
                                  setContextMenuTask(t);
                                  setContextMenuPos({ x: e.clientX, y: e.clientY });
                                }}
                                exiting={isExiting(item.task.id)}
                                folded={foldedIds.has(item.task.id)}
                              />
                            ))}
                          </div>
                        ) : (
                          (isMyDay && groupBy === 'custom' && <EmptySectionDropTarget />) ||
                          (emptyTimeText(group.key) && <p className={groups.emptyTime}>{emptyTimeText(group.key)}</p>)
                        )}
                      </div>
                    </div>
                  </section>
                );
              })}
            </div>
          )}

          {/* Collapsible Completed Section */}
          {isCompletedSectionVisible && (
            <div className={styles.completedSection} data-drag-area={areaOf(null)}>
              <div
                className={styles.completedHeader}
                role="button"
                tabIndex={0}
                aria-expanded={isCompletedExpanded}
                aria-label={`Completed tasks (${displayedCompletedTasks.length})`}
                onClick={() => {
                  if (search.isFiltering) {
                    search.setGroupOverride('completed', !isCompletedExpanded);
                  } else {
                    setIsCompletedOpen(!isCompletedOpen);
                  }
                }}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' || e.key === ' ') {
                    e.preventDefault();
                    if (search.isFiltering) {
                      search.setGroupOverride('completed', !isCompletedExpanded);
                    } else {
                      setIsCompletedOpen(!isCompletedOpen);
                    }
                  }
                }}
              >
                <span
                  className={`${styles.completedCaret} ${
                    isCompletedExpanded ? styles.completedCaretOpen : ''
                  }`}
                  aria-hidden="true"
                >
                  <svg
                    width="12"
                    height="12"
                    viewBox="0 0 24 24"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="2.5"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                  >
                    <polyline points="9 18 15 12 9 6" />
                  </svg>
                </span>
                <span>Completed (<RollingCount key={activeListId} value={displayedCompletedTasks.length} />)</span>
              </div>

              {isCompletedExpanded && (
                <div className={styles.completedList} role="list" aria-label="Completed tasks">
                  {displayedCompletedTasks.map((task) => (
                    <div key={task.id} role="listitem" className={styles.completedTaskItem}>
                      <TaskCard
                        task={task}
                        depth={task.parent_task_id ? 1 : 0}
                        isSelected={selectedTaskId === task.id || focusedTaskId === task.id}
                        allTaskIds={allTaskIds}
                        onSelect={(t) => setFocusedTaskId(t.id)}
                        onOpenDetail={(t) => onSelectTask?.(t)}
                        onToggleComplete={handleToggleComplete}
                        onToggleStar={toggleStar}
                        onUpdateTitle={(id, title) => updateTask({ id, title })}
                        onDelete={handleDeleteTask}
                        onDuplicate={duplicateTask}
                        onContextMenu={(e, t) => {
                          setContextMenuTask(t);
                          setContextMenuPos({ x: e.clientX, y: e.clientY });
                        }}
                      />
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}
        </div>
      </SortableContext>

      {/* Insertion-point indicator: a thin line at the exact row-gap the
          dragged task would land in, indented to preview the nesting depth
          it would land at. Positioned fixed (viewport coords) so it doesn't
          need to know about the virtualizer's internal scroll math. */}
      {dropIndicator && (
        <>
          <div
            aria-hidden="true"
            className={styles.dropLine}
            style={{
              top: `${dropIndicator.top}px`,
              left: `${dropIndicator.left}px`,
              width: `${dropIndicator.width}px`,
            }}
          />
          <div
            aria-hidden="true"
            className={styles.dropDot}
            style={{
              top: `${dropIndicator.top}px`,
              left: `${dropIndicator.left - 4}px`,
            }}
          />
        </>
      )}



      {/* Task Context Menu */}
      <TaskContextMenu
        task={contextMenuTask}
        position={contextMenuPos}
        onClose={() => {
          setContextMenuTask(null);
          setContextMenuPos(null);
        }}
        onToggleComplete={handleToggleComplete}
        onToggleStar={toggleStar}
        onSetPriority={(id, priority) => updateTask({ id, priority })}
        onSetDueDate={(id, date, time, allDay) =>
          updateTask({
            id,
            due_date: date,
            due_time: time,
            all_day: allDay ? 1 : 0,
          })
        }
        onToggleMyDay={(id) => {
          const today = toISODateOnly(new Date());
          const target = activeTasks.find((t) => t.id === id);
          const next = target?.my_day_date === today ? null : today;
          updateTask({ id, my_day_date: next });
        }}
        onMoveToList={(id, listId) => updateTask({ id, list_id: listId })}
        onDuplicate={duplicateTask}
        onCreateSubtask={(parentId) => makeSubtask(`task-${Date.now()}`, parentId)}
        onOpenDetail={(t) => onSelectTask?.(t)}
        onDelete={handleDeleteTask}
      />

      {/* Custom Group Modals for My Day */}
      {isMyDay && isCustomPickerOpen && (
        <CustomGroupPickerModal
          viewId={activeListId}
          isOpen={isCustomPickerOpen}
          onClose={() => setIsCustomPickerOpen(false)}
          onOpenEditor={(g) => {
            setEditingGroup(g ?? null);
            setIsCustomEditorOpen(true);
          }}
        />
      )}

      {isMyDay && isCustomEditorOpen && (
        <CustomGroupEditorModal
          group={editingGroup}
          isOpen={isCustomEditorOpen}
          viewId={activeListId}
          onClose={() => {
            setIsCustomEditorOpen(false);
            setEditingGroup(null);
          }}
          onSaved={(savedGroup) => {
            if (!editingGroup) {
              setIsCustomPickerOpen(false);
              useViewGroupStore.getState().setActiveCustomGroup(activeListId, savedGroup.id);
              useViewGroupStore.getState().setGroupBy(activeListId, 'custom');
              useCustomGroupStore.getState().setActiveViewAndGroup(activeListId, savedGroup.id);
            }
          }}
        />
      )}
    </div>
  </ViewSearchContext.Provider>
);
}

export default TaskList;
