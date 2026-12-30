import React, { useState, useEffect, useMemo, useCallback, useRef } from 'react';
import {
  useDndMonitor,
  useDroppable,
  type DragStartEvent,
  type DragMoveEvent,
  type DragEndEvent,
} from '@dnd-kit/core';
import {
  SortableContext,
  verticalListSortingStrategy,
} from '@dnd-kit/sortable';
import type { Project, Section, Task, Milestone } from '@shared/types/index.js';
import { MilestonesBox } from './MilestonesBox.js';
import { between } from '@shared/utils/fractional-index.js';
import { toISODateOnly } from '@shared/utils/date.js';
import { TaskCard } from '../tasks/TaskCard.js';
import { TaskContextMenu, type TaskContextMenuPosition } from '../tasks/TaskContextMenu.js';
import { EmptyState } from '../../components/EmptyState/EmptyState.js';
import { InlineTaskCreator } from '../tasks/InlineTaskCreator.js';
import { useTaskStore, keepSubtaskDates } from '../../stores/taskStore.js';
import { useViewGroupStore } from '../../stores/viewGroupStore.js';
import { useCustomGroupStore } from '../../stores/customGroupStore.js';
import { useCollapsedTasksStore } from '../../stores/collapsedTasksStore.js';
import { useTagStore } from '../../stores/tagStore.js';
import { useGroupedTasks, resolveGroupDropMutation, emptyTimeText, headRow } from '../../hooks/useGroupedTasks.js';
import { useUndoRedoStore } from '../../hooks/useUndoRedo.js';
import { useCompletionLinger } from '../../hooks/useCompletionLinger.js';
import { hasFilter, hasSort, pinnedFirst, sortAndFilterTree } from '../../hooks/useFilteredTasks.js';
import { useViewSortFilter } from '../../hooks/useViewSortFilter.js';
import {
  type FlattenedTaskItem,
  planDrop,
  pinnedSlot,
  rowRectIn,
  isExternalDropTarget,
  INDENT_PX,
  INDENT_LINE_BASE_PADDING,
  ROW_GAP_PX,
  foldRowIds,
  hoveredGroupKey,
  type DropPlan,
} from '../tasks/TaskList.js';
import { useDragUiStore, useAreaZone, useFoldedIds } from '../../stores/dragUiStore.js';
import { areaLook } from '../tasks/dragRules.js';
import { useOptionalViewSearchContext } from '../search/ViewSearchContext.js';
import styles from './ProjectListView.module.css';
import groups from '../tasks/Groups.module.css';
import { GroupActions } from '../tasks/GroupActions.js';
import { RollingCount } from '../tasks/RollingCount.js';
import { shownTasks } from '@shared/utils/repeat-time.js';

interface DroppableGroupHeaderProps {
  groupKey: string;
  title: string;
  count: number;
  isEmpty?: boolean;
  isCollapsed?: boolean;
  onToggle?: () => void;
  isCustomSection?: boolean;
  canHide?: boolean;
  hasOverride?: boolean;
  onRename?: (newName: string) => void;
  onHide?: () => void;
  onResetOverride?: () => void;
  onAdd?: () => void;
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
  onAdd,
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
      aria-label={`${title} (${count})${isEmpty ? ' (empty)' : ''}`}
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
      {count > 0 && <span className={groups.groupCount}>{count}</span>}

      {!isRenaming && (onAdd || isCustomSection) && (
        <GroupActions
          onAdd={onAdd}
          section={
            isCustomSection
              ? {
                  renameLabel: 'Rename section for this project',
                  hideLabel: 'Hide section in this project',
                  canHide: Boolean(canHide),
                  onRename: () => setIsRenaming(true),
                  onHide,
                  onReset: hasOverride ? onResetOverride : undefined,
                }
              : undefined
          }
        />
      )}
    </div>
  );
}

/** While a sort is on, rows do not step aside for a carried task: it cannot change their order */
const stayPut = () => null;

/** Shows while a task is dragged. The group's whole row is what takes it. */
function EmptySectionDropTarget(): React.ReactElement {
  return <div className={groups.emptyDrop}>Drop here</div>;
}

const TICK_ICON = (
  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <circle cx="12" cy="12" r="9" />
    <path d="M8.5 12.5l2.5 2.5 4.5-5.5" />
  </svg>
);

interface ProjectListViewProps {
  project: Project;
  milestones?: Milestone[];
  onOpenMilestones?: () => void;
  sections?: Section[];
  tasks: Task[];
  onSelectTask: (task: Task) => void;
  selectedTaskId?: string | null;
}


export function ProjectListView({
  project,
  milestones = [],
  onOpenMilestones,
  tasks,
  onSelectTask,
  selectedTaskId,
}: ProjectListViewProps): React.ReactElement {
  const {
    tasksById,
    updateTask,
    toggleComplete,
    toggleStar,
    deleteTask,
    duplicateTask,
    makeSubtask,
    reorderTask,
    moveTask,
  } = useTaskStore();

  const containerRef = useRef<HTMLDivElement>(null);
  const [draggingTaskId, setDraggingTaskId] = useState<string | null>(null);
  const [dropIndicator, setDropIndicator] = useState<{
    top: number;
    left: number;
    width: number;
    depth: number;
  } | null>(null);

  const collapsedParentIds = useCollapsedTasksStore((state) => state.collapsedIds);
  const toggleParentExpand = useCollapsedTasksStore((state) => state.toggle);

  const [isCompletedOpen, setIsCompletedOpen] = useState(false);
  const [focusedTaskId, setFocusedTaskId] = useState<string | null>(null);

  // Context menu state
  const [contextMenuTask, setContextMenuTask] = useState<Task | null>(null);
  const [contextMenuPos, setContextMenuPos] = useState<TaskContextMenuPosition | null>(null);

  const viewId = `project:${project.id}`;
  const { config: sortFilter, lookups } = useViewSortFilter(viewId);
  const isSorted = hasSort(sortFilter);
  const groupBy = useViewGroupStore((state) => state.getGroupBy(viewId));
  const collapsedGroupsMap = useViewGroupStore((state) => state.collapsedGroupsMap);
  const { toggleGroupCollapsed } = useViewGroupStore.getState();
  const activeGroupId = useViewGroupStore((state) => state.getActiveCustomGroup(viewId));
  const hideEmpty = useViewGroupStore((state) => state.isHideEmpty(viewId));
  // The group whose "+" was used, which has the box for a new task open
  const [addingGroupKey, setAddingGroupKey] = useState<string | null>(null);

  const customGroups = useCustomGroupStore((state) => state.groups);
  const overrides = useCustomGroupStore((state) => state.overrides);
  const taskValues = useCustomGroupStore((state) => state.taskValues);
  const setActiveProjectAndGroup = useCustomGroupStore((state) => state.setActiveProjectAndGroup);
  const setProjectOverride = useCustomGroupStore((state) => state.setProjectOverride);
  const clearProjectOverride = useCustomGroupStore((state) => state.clearProjectOverride);
  const moveTasks = useCustomGroupStore((state) => state.moveTasks);

  useEffect(() => {
    setActiveProjectAndGroup(project.id, activeGroupId);
  }, [project.id, activeGroupId, setActiveProjectAndGroup]);

  const activeGroup = useMemo(
    () => customGroups.find((g) => g.id === activeGroupId),
    [customGroups, activeGroupId]
  );

  const tagsById = useTagStore((state) => state.tagsById);
  const taskTagsByTaskId = useTagStore((state) => state.taskTagsByTaskId);

  const search = useOptionalViewSearchContext();
  const isSearchFiltering = Boolean(search?.isFiltering);

  // Filter tasks into active and completed
  const { isLingering, isExiting, lingerVersion, markCompleted } = useCompletionLinger(tasks);

  const handleToggleComplete = useCallback(
    async (id: string) => {
      const target = tasks.find((t) => t.id === id);
      if (target && target.is_completed === 0) {
        markCompleted(id, target);
      }
      await toggleComplete(id);
    },
    [tasks, markCompleted, toggleComplete]
  );

  const activeTasks = useMemo(() => {
    return pinnedFirst(
      tasks
        .filter((t) => (t.is_completed === 0 || isLingering(t.id)) && t.is_trashed === 0)
        .sort((a, b) => a.sort_order - b.sort_order)
    );
  }, [tasks, isLingering, lingerVersion]);

  const completedTasks = useMemo(() => {
    return tasks
      .filter((t) => t.is_completed === 1 && !isLingering(t.id) && t.is_trashed === 0)
      .sort((a, b) => (b.completed_at || '').localeCompare(a.completed_at || '') || a.sort_order - b.sort_order);
  }, [tasks, isLingering, lingerVersion]);

  const flattenedActiveItems: FlattenedTaskItem[] = useMemo(() => {
    const activeTasksMap = new Map<string, Task>();
    for (const t of activeTasks) {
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

    const tree = sortAndFilterTree(
      activeTasks.filter((t) => !t.parent_task_id || !activeTasksMap.has(t.parent_task_id)),
      (id) => childrenByParentId.get(id) ?? [],
      sortFilter,
      lookups
    );
    const rootTasks = tree.roots.filter((t) => !search?.isFiltering || search.isRowVisible(t.id));

    const result: FlattenedTaskItem[] = [];

    const appendTree = (task: Task, depth: number) => {
      const stats = subtaskStats.get(task.id) || { completed: 0, total: 0 };
      const hasSubtasks = stats.total > 0;
      let isExpanded = tree.holders.has(task.id) || !collapsedParentIds.has(task.id);

      if (search?.isFiltering) {
        const res = search.results.get(task.id);
        if (res && !res.isTitleMatch && res.isMatch) {
          isExpanded = true;
        }
      }

      result.push({
        task,
        depth,
        hasSubtasks,
        isExpanded,
        subtaskCount: stats,
      });

      if (hasSubtasks && isExpanded) {
        let children = (childrenByParentId.get(task.id) || []).filter((c) => tree.shown?.has(c.id) ?? true);
        if (search?.isFiltering) {
          const parentRes = search.results.get(task.id);
          if (parentRes && !parentRes.isTitleMatch) {
            children = children.filter((c) => search.isRowVisible(c.id));
          }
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
  }, [activeTasks, tasksById, collapsedParentIds, sortFilter, lookups, search?.isFiltering, search?.query, search?.results]);

  const groupedTasks = useGroupedTasks({
    items: flattenedActiveItems,
    groupBy,
    tagsById,
    taskTagsByTaskId,
    includeEmpty: false,
    customSections: activeGroup?.sections,
    customOverrides: overrides,
    taskCustomValues: taskValues,
    isDragging: Boolean(draggingTaskId),
    hideEmpty,
  });

  // The subtasks of a carried task fold away: first they shrink in place, then they leave the list
  // altogether, so that dnd-kit measures every drop target again
  const { folded: foldedIds, removed: removedIds } = useFoldedIds();
  const withoutRemoved = useCallback(
    (items: FlattenedTaskItem[]): FlattenedTaskItem[] =>
      removedIds.size === 0 ? items : items.filter((item) => !removedIds.has(item.task.id)),
    [removedIds]
  );
  const activeRows = useMemo(() => withoutRemoved(flattenedActiveItems), [withoutRemoved, flattenedActiveItems]);

  const allActiveTaskIds = useMemo(() => activeRows.map((item) => item.task.id), [activeRows]);
  const allCompletedTaskIds = useMemo(() => completedTasks.map((t) => t.id), [completedTasks]);

  const sortableTaskIds = useMemo(
    () =>
      groupBy === 'none'
        ? allActiveTaskIds
        : withoutRemoved(groupedTasks.flatMap((g) => g.items)).map((i) => i.task.id),
    [groupBy, allActiveTaskIds, groupedTasks, withoutRemoved]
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

  const computeDropPlan = useCallback(
    (
      activeId: string,
      overId: string,
      deltaX: number,
      activeRect: { top: number; height: number } | null,
      overRect: { top: number; height: number }
    ): DropPlan | null =>
      planDrop({
        items: activeRows,
        activeId,
        overId,
        deltaX,
        activeRect,
        overRect,
        indentPx: INDENT_PX,
        rowGapPx: ROW_GAP_PX,
        hiddenIds: removedIds,
        rectOf: rowRectIn(containerRef.current),
      }),
    [activeRows, removedIds]
  );

  const clearDragState = () => {
    setDraggingTaskId(null);
    setDropIndicator(null);
  };

  const handleDragStart = (event: DragStartEvent) => {
    if (isSearchFiltering) return;
    const activeId = String(event.active.id);
    setDraggingTaskId(activeId);
    // The subtasks close up while the task is carried (nothing to fold in a list that shows none)
    useDragUiStore
      .getState()
      .beginFold(
        activeId,
        foldRowIds(groupBy === 'none' ? activeRows : withoutRemoved(groupedTasks.flatMap((g) => g.items)), activeId)
      );
  };

  const handleDragMove = (event: DragMoveEvent) => {
    if (isSearchFiltering) {
      setDropIndicator(null);
      return;
    }
    const { active, over, delta } = event;
    if (
      !over ||
      isSorted ||
      groupBy !== 'none' ||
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
    const containerRect = containerRef.current?.getBoundingClientRect();
    if (!plan || plan.isNoop || plan.lineTop === null || !containerRect) {
      setDropIndicator(null);
      return;
    }

    const left = containerRect.left + INDENT_LINE_BASE_PADDING + plan.depth * INDENT_PX;
    const nextIndicator = {
      top: plan.lineTop,
      left,
      width: Math.max(40, containerRect.right - left - 16),
      depth: plan.depth,
    };
    setDropIndicator((prev) =>
      prev &&
      prev.top === nextIndicator.top &&
      prev.left === nextIndicator.left &&
      prev.width === nextIndicator.width
        ? prev
        : nextIndicator
    );
  };

  // Whatever way the drop ends, the subtasks come back. A drop in a group keeps them folded until its
  // saves are done; a drop in the flat list brings them back as soon as the task has moved.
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
    if (isSearchFiltering) {
      clearDragState();
      return;
    }
    const { active, over, delta } = event;
    clearDragState();
    if (!over) return;

    const activeIdStr = String(active.id);
    const overIdStr = String(over.id);
    if (isExternalDropTarget(overIdStr)) return;

    const activeTask = tasks.find((t) => t.id === activeIdStr);
    if (!activeTask) return;

    const todayStr = toISODateOnly(new Date());

    if (groupBy !== 'none') {
      if (active.id === over.id) return;
      const { addTagToTask, removeTagFromTask } = useTagStore.getState();

      const onHeading = overIdStr.startsWith('group-header:');
      const targetGroup = onHeading
        ? groupedTasks.find((g) => g.key === overIdStr.replace('group-header:', ''))
        : groupedTasks.find((g) => g.items.some((i) => i.task.id === overIdStr));
      const fromGroup = groupedTasks.find((g) => g.items.some((i) => i.task.id === activeIdStr));
      if (!targetGroup || !fromGroup) return;
      const isSubRow = (fromGroup.items.find((i) => i.task.id === activeIdStr)?.depth ?? 0) > 0;

      // A subtask leaves its task only by going to another group. In its own it changes places with its sisters.
      if (isSubRow && fromGroup.key === targetGroup.key) {
        if (onHeading || isSorted) return;
        const sisters = targetGroup.items
          .map((i) => i.task)
          .filter((t) => t.parent_task_id === activeTask.parent_task_id);
        const at = sisters.findIndex((t) => t.id === overIdStr);
        if (at === -1) return;
        const after = sisters.findIndex((t) => t.id === activeIdStr) < at;
        const prev = after ? sisters[at] : sisters[at - 1];
        const next = after ? sisters[at + 1] : sisters[at];
        await reorderTask(activeIdStr, between(prev?.sort_order ?? null, next?.sort_order ?? null));
        return;
      }

      // The task is placed among the top rows of the group. A drop on a subtask is a drop on the task above it.
      const tops = targetGroup.items.filter((i) => i.depth === 0).map((i) => i.task);
      const head = onHeading ? null : headRow(targetGroup.items, overIdStr)?.task ?? null;
      if (head?.id === activeIdStr) return;

      // While sorted a drop changes the group only: the order belongs to the sort
      let newSortOrder = activeTask.sort_order;
      if (!isSorted && tops.length === 0) {
        newSortOrder = Date.now();
      } else if (!isSorted && (onHeading || head)) {
        const others = tops.filter((t) => t.id !== activeIdStr);
        const from = tops.findIndex((t) => t.id === activeIdStr);
        // A drop on the heading is the top of the group
        let gap = 0;
        if (head) {
          const at = others.findIndex((t) => t.id === head.id);
          // Going down a group lands after the task under the pointer, as does a drop on one of its subtasks
          const after = from !== -1 ? from < tops.findIndex((t) => t.id === head.id) : head.id !== overIdStr;
          gap = after ? at + 1 : at;
        }
        const slot = pinnedSlot(others, gap, activeTask);
        if (slot.gap !== from && (slot.prev || slot.next)) {
          newSortOrder = between(slot.prev?.sort_order ?? null, slot.next?.sort_order ?? null);
        }
      }

      const mutation = resolveGroupDropMutation({
        task: activeTask,
        groupBy,
        targetGroupKey: targetGroup.key,
        targetTask: head,
        taskTagsByTaskId,
        todayStr,
        taskCustomValues: taskValues,
        customSections: activeGroup?.sections,
      });

      const prevParentId = activeTask.parent_task_id ?? null;
      const prevSortOrder = activeTask.sort_order;
      if (!mutation && !isSubRow && newSortOrder === prevSortOrder) return;
      const hasUpdates = Boolean(mutation && Object.keys(mutation.updates).length > 0);

      const restoreSubtaskDates = keepSubtaskDates(activeIdStr);
      const apply = async () => {
        // A subtask taken to another group becomes a task of its own there
        if (isSubRow) await moveTask(activeIdStr, { parentId: null, sortOrder: newSortOrder });
        if (mutation?.customSectionChange) {
          await moveTasks([activeIdStr], mutation.customSectionChange.targetSectionId, newSortOrder);
          return;
        }
        if (mutation && hasUpdates) {
          await updateTask({ id: activeIdStr, sort_order: newSortOrder, ...mutation.updates });
        } else if (newSortOrder !== prevSortOrder) {
          await reorderTask(activeIdStr, newSortOrder);
        }
        if (mutation?.tagChanges?.addTagId) await addTagToTask(activeIdStr, mutation.tagChanges.addTagId);
        if (mutation?.tagChanges?.removeTagId) await removeTagFromTask(activeIdStr, mutation.tagChanges.removeTagId);
      };

      const revert = async () => {
        if (mutation?.customSectionChange) {
          await moveTasks([activeIdStr], mutation.customSectionChange.previousSectionId, prevSortOrder);
        }
        if (mutation && hasUpdates) await updateTask({ id: activeIdStr, ...mutation.previousValues });
        await restoreSubtaskDates();
        if (mutation?.tagChanges?.addTagId) await removeTagFromTask(activeIdStr, mutation.tagChanges.addTagId);
        if (mutation?.tagChanges?.removeTagId) await addTagToTask(activeIdStr, mutation.tagChanges.removeTagId);
        // Back under its task last, so the old values cannot take it out again
        if (isSubRow) await moveTask(activeIdStr, { parentId: prevParentId, sortOrder: prevSortOrder });
        else if (newSortOrder !== prevSortOrder) await reorderTask(activeIdStr, prevSortOrder);
      };

      await apply();
      useUndoRedoStore.getState().pushAction({
        description: mutation?.description ?? `Moved "${activeTask.title}"`,
        showToast: false,
        undoFn: revert,
        redoFn: apply,
      });
      return;
    }

    if (isSorted) return;

    // Flat view tree-aware drop
    const activeId = activeIdStr;
    const activeTaskObj = tasksById[activeId] ?? activeTask;
    const prevParentId = activeTaskObj.parent_task_id ?? null;
    const displayedParentId =
      prevParentId && allActiveTaskIds.includes(prevParentId) ? prevParentId : null;

    const plan = computeDropPlan(
      activeId,
      overIdStr,
      delta.x,
      active.rect.current.translated ?? active.rect.current.initial ?? null,
      over.rect
    );

    if (!plan || plan.isNoop) return;

    const parentChanged = plan.parentId !== displayedParentId;
    const prevSibling = plan.prevSiblingId
      ? tasksById[plan.prevSiblingId] ?? tasks.find((t) => t.id === plan.prevSiblingId) ?? null
      : null;
    const nextSibling = plan.nextSiblingId
      ? tasksById[plan.nextSiblingId] ?? tasks.find((t) => t.id === plan.nextSiblingId) ?? null
      : null;
    const newSortOrder = between(prevSibling?.sort_order ?? null, nextSibling?.sort_order ?? null);
    const nextParentId = parentChanged ? plan.parentId : undefined;

    const moving = moveTask(activeId, { parentId: nextParentId, sortOrder: newSortOrder });
    // The move is written to the screen's data at once, so the subtasks open again under the task's
    // new place in the same update
    useDragUiStore.getState().releaseFold();
    await moving;
  };

  useDndMonitor({
    onDragStart: handleDragStart,
    onDragMove: handleDragMove,
    onDragEnd: handleDragEnd,
    onDragCancel: handleDragCancel,
  });

  return (
    <div
      ref={containerRef}
      className={styles.listContainer}
      data-dragging={Boolean(draggingTaskId)}
      data-drag-areas={groupBy !== 'none' ? '' : undefined}
    >
      <div className={styles.dragPart} data-drag-area={areaOf(null)}>
        <MilestonesBox milestones={milestones} onOpen={() => onOpenMilestones?.()} />
      </div>

      {/* Inline Task Creator */}
      <InlineTaskCreator defaultProjectId={project.id} />

      {/* Active Tasks Reorderable Stream */}
      {search?.isFiltering && search.matchCount === 0 ? (
        <div className={styles.emptySearchState} data-testid="empty-search-state">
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
            in {project.name}
          </div>
        </div>
      ) : hasFilter(sortFilter) && flattenedActiveItems.length === 0 && activeTasks.length > 0 ? (
        <div className={styles.emptyContainer}>
          <EmptyState title="No tasks match this filter" description={`in ${project.name}`} />
        </div>
      ) : activeTasks.length > 0 ? (
        groupBy === 'none' ? (
          <SortableContext items={allActiveTaskIds} strategy={isSorted ? stayPut : verticalListSortingStrategy}>
            <div className={styles.tasksList} role="list" aria-label="Active tasks">
              {activeRows.map((item) => (
                <TaskCard
                  key={item.task.id}
                  task={item.task}
                  depth={item.depth}
                  hasSubtasks={item.hasSubtasks}
                  isExpanded={item.isExpanded}
                  subtaskCount={item.subtaskCount}
                  disableDrag={isSearchFiltering}
                  onToggleExpand={toggleParentExpand}
                  isSelected={selectedTaskId === item.task.id || focusedTaskId === item.task.id}
                  allTaskIds={allActiveTaskIds}
                  onSelect={(t) => {
                    setFocusedTaskId(t.id);
                  }}
                  onOpenDetail={(t) => onSelectTask(t)}
                  onToggleComplete={handleToggleComplete}
                  onToggleStar={toggleStar}
                  onUpdateTitle={(id, title) => updateTask({ id, title })}
                  onDelete={(id) => deleteTask(id)}
                  onDuplicate={duplicateTask}
                  onContextMenu={(e, t) => {
                    e.preventDefault();
                    setContextMenuTask(t);
                    setContextMenuPos({ x: e.clientX, y: e.clientY });
                  }}
                  exiting={isExiting(item.task.id)}
                  folded={foldedIds.has(item.task.id)}
                />
              ))}
            </div>
          </SortableContext>
        ) : (
          <SortableContext items={sortableTaskIds} strategy={isSorted ? stayPut : verticalListSortingStrategy}>
            <div className={groups.groupedContainer} role="list" aria-label="Grouped tasks">
              {groupedTasks.map((group) => {
                if (search?.isFiltering && group.items.length === 0) return null;
                const userCollapsed = Boolean(collapsedGroupsMap[`${viewId}:${group.key}`]);
                const isCollapsed = !search?.groupOpen(group.key, !userCollapsed, group.items.length > 0);
                const isCustomSection =
                  groupBy === 'custom' &&
                  group.key.startsWith('custom-section:') &&
                  group.key !== 'custom-section:__unsorted__';
                const sectionId = isCustomSection
                  ? group.key.replace('custom-section:', '')
                  : undefined;
                const sectionOverride = sectionId
                  ? overrides.find((o) => o.section_id === sectionId)
                  : undefined;
                const canHide = isCustomSection && group.items.length === 0;

                return (
                  <section
                    key={group.key}
                    className={groups.groupSection}
                    role="region"
                    aria-label={group.title}
                    data-drag-area={areaOf(group.key)}
                  >
                    <DroppableGroupHeader
                      onAdd={
                        groupBy === 'custom' && activeGroupId
                          ? () => {
                              if (isCollapsed) toggleGroupCollapsed(viewId, group.key);
                              setAddingGroupKey(group.key);
                            }
                          : undefined
                      }
                      groupKey={group.key}
                      title={group.title}
                      count={group.items.length}
                      isEmpty={group.items.length === 0}
                      isCollapsed={isCollapsed}
                      isCustomSection={isCustomSection}
                      canHide={canHide}
                      hasOverride={Boolean(sectionOverride)}
                      onToggle={() => {
                        if (search?.isFiltering) {
                          search.setGroupOverride(group.key, isCollapsed);
                        } else {
                          toggleGroupCollapsed(viewId, group.key);
                        }
                      }}
                      onRename={async (newName) => {
                        if (sectionId) {
                          await setProjectOverride({
                            project_id: project.id,
                            section_id: sectionId,
                            name_override: newName,
                          });
                        }
                      }}
                      onHide={async () => {
                        if (sectionId) {
                          await setProjectOverride({
                            project_id: project.id,
                            section_id: sectionId,
                            is_hidden: 1,
                          });
                        }
                      }}
                      onResetOverride={async () => {
                        if (sectionId) {
                          await clearProjectOverride(project.id, sectionId);
                        }
                      }}
                    />
                    <div
                      className={styles.collapsibleWrapper}
                      data-collapsed={isCollapsed ? 'true' : 'false'}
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
                                disableDrag={isSearchFiltering}
                                onToggleExpand={toggleParentExpand}
                                isSelected={selectedTaskId === item.task.id || focusedTaskId === item.task.id}
                                allTaskIds={sortableTaskIds}
                                onSelect={(t) => {
                                  setFocusedTaskId(t.id);
                                }}
                                onOpenDetail={(t) => onSelectTask(t)}
                                onToggleComplete={handleToggleComplete}
                                onToggleStar={toggleStar}
                                onUpdateTitle={(id, title) => updateTask({ id, title })}
                                onDelete={(id) => deleteTask(id)}
                                onDuplicate={duplicateTask}
                                onContextMenu={(e, t) => {
                                  e.preventDefault();
                                  setContextMenuTask(t);
                                  setContextMenuPos({ x: e.clientX, y: e.clientY });
                                }}
                                exiting={isExiting(item.task.id)}
                                folded={foldedIds.has(item.task.id)}
                              />
                            ))}
                          </div>
                        ) : emptyTimeText(group.key) ? (
                          <p className={groups.emptyTime}>{emptyTimeText(group.key)}</p>
                        ) : (
                          <EmptySectionDropTarget />
                        )}

                        {groupBy === 'custom' && activeGroupId && addingGroupKey === group.key && (
                          <div className={styles.sectionInlineCreator}>
                            <InlineTaskCreator
                              initialOpen
                              hideTrigger
                              onClose={() => setAddingGroupKey((key) => (key === group.key ? null : key))}
                              defaultProjectId={project.id}
                              customValue={{
                                groupId: activeGroupId,
                                sectionId:
                                  group.key === 'custom-section:__unsorted__'
                                    ? ''
                                    : group.key.replace('custom-section:', ''),
                              }}
                            />
                          </div>
                        )}
                      </div>
                    </div>
                  </section>
                );
              })}
            </div>
          </SortableContext>
        )
      ) : completedTasks.length === 0 ? (
        <div className={styles.emptyContainer}>
          <EmptyState
            icon={TICK_ICON}
            title="No tasks in this project"
            description="Choose New task below, or press C, to add the first one."
          />
        </div>
      ) : null}

      {/* Collapsible Completed Section */}
      {completedTasks.length > 0 &&
        (!search?.isFiltering || completedTasks.some((t) => search?.isRowVisible(t.id))) &&
        (() => {
          const hasCompletedMatches = completedTasks.some((t) => Boolean(search?.isRowVisible(t.id)));
          const completedMatches = search?.isFiltering
            ? completedTasks.filter((t) => search?.isRowVisible(t.id))
            : completedTasks;
          const isSectionOpen =
            search?.groupOpen('completed', isCompletedOpen, hasCompletedMatches) ?? isCompletedOpen;

          return (
            <div className={styles.completedSection} data-drag-area={areaOf(null)}>
              <div
                className={styles.completedHeader}
                role="button"
                tabIndex={0}
                aria-expanded={isSectionOpen}
                aria-label={`Completed tasks (${completedMatches.length})`}
                onClick={() => {
                  if (search?.isFiltering) {
                    search.setGroupOverride('completed', !isSectionOpen);
                  } else {
                    setIsCompletedOpen((prev) => !prev);
                  }
                }}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' || e.key === ' ') {
                    e.preventDefault();
                    if (search?.isFiltering) {
                      search.setGroupOverride('completed', !isSectionOpen);
                    } else {
                      setIsCompletedOpen((prev) => !prev);
                    }
                  }
                }}
              >
                <span
                  className={`${styles.completedCaret} ${
                    isSectionOpen ? styles.completedCaretOpen : ''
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
                <span>Completed (<RollingCount key={project.id} value={completedMatches.length} />)</span>
              </div>

              {isSectionOpen &&
                (groupBy === 'custom' && activeGroup ? (
                  (() => {
                    const sectionsMap = new Map<string, Task[]>();
                    for (const sec of activeGroup.sections ?? []) {
                      sectionsMap.set(sec.id, []);
                    }
                    const unsortedCompleted: Task[] = [];
                    for (const task of completedMatches) {
                      const secId = taskValues[task.id];
                      if (secId && sectionsMap.has(secId)) {
                        sectionsMap.get(secId)!.push(task);
                      } else {
                        unsortedCompleted.push(task);
                      }
                    }

                    return (
                      <div className={styles.completedList} role="list" aria-label="Completed tasks">
                        {(activeGroup.sections ?? []).map((sec) => {
                          const secTasks = sectionsMap.get(sec.id) ?? [];
                          if (secTasks.length === 0) return null;
                          const override = overrides.find((o) => o.section_id === sec.id);
                          const secName = override?.name_override ?? sec.name;
                          return (
                            <div key={sec.id} className={styles.completedCustomSection}>
                              <div className={styles.completedCustomSectionTitle}>
                                {secName} ({secTasks.length})
                              </div>
                              {secTasks.map((task) => (
                                <div key={task.id} className={styles.completedTaskItem}>
                                  <TaskCard
                                    task={task}
                                    disableDrag={true}
                                    isSelected={selectedTaskId === task.id || focusedTaskId === task.id}
                                    allTaskIds={allCompletedTaskIds}
                                    onSelect={(t) => {
                                      setFocusedTaskId(t.id);
                                    }}
                                    onOpenDetail={(t) => onSelectTask(t)}
                                    onToggleComplete={handleToggleComplete}
                                    onToggleStar={toggleStar}
                                    onUpdateTitle={(id, title) => updateTask({ id, title })}
                                    onDelete={(id) => deleteTask(id)}
                                    onDuplicate={duplicateTask}
                                    onContextMenu={(e, t) => {
                                      e.preventDefault();
                                      setContextMenuTask(t);
                                      setContextMenuPos({ x: e.clientX, y: e.clientY });
                                    }}
                                  />
                                </div>
                              ))}
                            </div>
                          );
                        })}
                        {unsortedCompleted.length > 0 && (
                          <div className={styles.completedCustomSection}>
                            <div className={styles.completedCustomSectionTitle}>
                              Unsorted ({unsortedCompleted.length})
                            </div>
                            {unsortedCompleted.map((task) => (
                              <div key={task.id} className={styles.completedTaskItem}>
                                <TaskCard
                                  task={task}
                                  disableDrag={true}
                                  isSelected={selectedTaskId === task.id || focusedTaskId === task.id}
                                  allTaskIds={allCompletedTaskIds}
                                  onSelect={(t) => {
                                    setFocusedTaskId(t.id);
                                  }}
                                  onOpenDetail={(t) => onSelectTask(t)}
                                  onToggleComplete={handleToggleComplete}
                                  onToggleStar={toggleStar}
                                  onUpdateTitle={(id, title) => updateTask({ id, title })}
                                  onDelete={(id) => deleteTask(id)}
                                  onDuplicate={duplicateTask}
                                  onContextMenu={(e, t) => {
                                    e.preventDefault();
                                    setContextMenuTask(t);
                                    setContextMenuPos({ x: e.clientX, y: e.clientY });
                                  }}
                                />
                              </div>
                            ))}
                          </div>
                        )}
                      </div>
                    );
                  })()
                ) : (
                  <div className={styles.completedList} role="list" aria-label="Completed tasks">
                    {completedMatches.map((task) => (
                      <div key={task.id} className={styles.completedTaskItem}>
                        <TaskCard
                          task={task}
                          disableDrag={true}
                          isSelected={selectedTaskId === task.id || focusedTaskId === task.id}
                          allTaskIds={allCompletedTaskIds}
                          onSelect={(t) => {
                            setFocusedTaskId(t.id);
                          }}
                          onOpenDetail={(t) => onSelectTask(t)}
                          onToggleComplete={handleToggleComplete}
                          onToggleStar={toggleStar}
                          onUpdateTitle={(id, title) => updateTask({ id, title })}
                          onDelete={(id) => deleteTask(id)}
                          onDuplicate={duplicateTask}
                          onContextMenu={(e, t) => {
                            e.preventDefault();
                            setContextMenuTask(t);
                            setContextMenuPos({ x: e.clientX, y: e.clientY });
                          }}
                        />
                      </div>
                    ))}
                  </div>
                ))}
            </div>
          );
        })()}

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
          const target = tasks.find((t) => t.id === id);
          const next = target?.my_day_date === today ? null : today;
          updateTask({ id, my_day_date: next });
        }}
        onMoveToList={(id, listId) => updateTask({ id, list_id: listId })}
        onDuplicate={duplicateTask}
        onCreateSubtask={(parentId) => makeSubtask(`task-${Date.now()}`, parentId)}
        onOpenDetail={(t) => onSelectTask(t)}
        onDelete={(id) => deleteTask(id)}
      />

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
    </div>
  );
}

export default ProjectListView;
