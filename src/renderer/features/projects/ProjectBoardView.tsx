import React, { useState, useEffect, useMemo, useRef } from 'react';
import {
  useDndMonitor,
  type DragStartEvent,
  type DragOverEvent,
  type DragEndEvent,
} from '@dnd-kit/core';
import type { Project, Section, Task } from '@shared/types/index.js';
import { between } from '@shared/utils/fractional-index.js';
import { toISODateOnly } from '@shared/utils/date.js';
import { useTaskStore } from '../../stores/taskStore.js';
import { useProjectStore } from '../../stores/projectStore.js';
import { useAreaZone, useDragUiStore, useFoldedIds } from '../../stores/dragUiStore.js';
import { areaLook, type AreaLook, type DragZone } from '../tasks/dragRules.js';
import { BoardColumn } from './BoardColumn.js';
import { TaskContextMenu, type TaskContextMenuPosition } from '../tasks/TaskContextMenu.js';
import { useOptionalViewSearchContext } from '../search/ViewSearchContext.js';
import {
  hasFilter,
  hasSort,
  sortAndFilterTree,
  type FilterLookups,
  type TaskFilterConfig,
} from '../../hooks/useFilteredTasks.js';
import { useViewSortFilter } from '../../hooks/useViewSortFilter.js';
import styles from './ProjectBoardView.module.css';

interface ProjectBoardViewProps {
  project: Project;
  sections: Section[];
  tasks: Task[];
  onSelectTask: (task: Task) => void;
  selectedTaskId?: string | null;
}

function arrayMove<T>(array: T[], from: number, to: number): T[] {
  const newArray = array.slice();
  const [removed] = newArray.splice(from, 1);
  newArray.splice(to, 0, removed);
  return newArray;
}

/** The "No Section" column: where a card with no section, or with a section that is gone, is drawn */
export const UNASSIGNED_COLUMN = '__unassigned__';

/** The column a card is drawn in */
export function boardColumnKey(
  sectionId: string | null | undefined,
  sectionIds: ReadonlySet<string>
): string {
  return sectionId && sectionIds.has(sectionId) ? sectionId : UNASSIGNED_COLUMN;
}

/**
 * The column that is clear while a card is carried: the one the card is in, in the board's working
 * copy, which follows the card's middle as the drop does. Over the sidebar, or with no card of this
 * board, no column is.
 */
export function boardClearColumnKey(
  zone: DragZone,
  card: { section_id?: string | null } | null | undefined,
  sectionIds: ReadonlySet<string>
): string | null {
  if (zone !== 'main' || !card) return null;
  return boardColumnKey(card.section_id, sectionIds);
}

/** The look of one part of the board: the clear column, and the others and the Add Column tile dim */
export function boardAreaLook(zone: DragZone, clearKey: string | null, area: string | null): AreaLook {
  return clearKey === null ? undefined : areaLook(zone, clearKey, area);
}

/**
 * The cards that fold into a carried card and follow it to its new column: its subtasks, however
 * deep, that are drawn in the same column (a subtask in another column stays where it is). Done
 * cards are drawn too, so they go along. In the order they have in the column.
 */
export function boardFollowerIds(
  tasks: ReadonlyArray<Task>,
  cardId: string,
  sectionIds: ReadonlySet<string>
): string[] {
  const card = tasks.find((t) => t.id === cardId);
  if (!card) return [];
  const column = boardColumnKey(card.section_id, sectionIds);
  const inRun = new Set<string>([cardId]);
  const followers: Task[] = [];
  let grew = true;
  while (grew) {
    grew = false;
    for (const t of tasks) {
      if (
        inRun.has(t.id) ||
        t.is_trashed ||
        !t.parent_task_id ||
        !inRun.has(t.parent_task_id) ||
        boardColumnKey(t.section_id, sectionIds) !== column
      ) {
        continue;
      }
      inRun.add(t.id);
      followers.push(t);
      grew = true;
    }
  }
  return followers.sort((a, b) => a.sort_order - b.sort_order).map((t) => t.id);
}

/**
 * The cards as sort and filter leave them. Done cards are neither sorted nor filtered. Under a sort
 * each subtask comes after the card it belongs to, in its own order.
 */
export function boardCards(
  tasks: Task[],
  config: TaskFilterConfig,
  lookups: FilterLookups = {}
): Task[] {
  if (!hasSort(config) && !hasFilter(config)) return tasks;

  const open = tasks.filter((t) => t.is_completed !== 1);
  const openIds = new Set(open.map((t) => t.id));
  const childrenByParentId = new Map<string, Task[]>();
  for (const t of open) {
    if (!t.parent_task_id || !openIds.has(t.parent_task_id)) continue;
    const list = childrenByParentId.get(t.parent_task_id) ?? [];
    list.push(t);
    childrenByParentId.set(t.parent_task_id, list);
  }
  const childrenOf = (id: string) => childrenByParentId.get(id) ?? [];
  const tree = sortAndFilterTree(
    open.filter((t) => !t.parent_task_id || !openIds.has(t.parent_task_id)),
    childrenOf,
    config,
    lookups
  );
  const isShown = (t: Task) => tree.shown?.has(t.id) ?? true;
  if (!hasSort(config)) return tasks.filter((t) => t.is_completed === 1 || isShown(t));

  const ordered: Task[] = [];
  const add = (task: Task) => {
    if (!isShown(task)) return;
    ordered.push(task);
    childrenOf(task.id).forEach(add);
  };
  tree.roots.forEach(add);
  return [...ordered, ...tasks.filter((t) => t.is_completed === 1)];
}

export function ProjectBoardView({
  project,
  sections,
  tasks,
  onSelectTask,
  selectedTaskId,
}: ProjectBoardViewProps): React.ReactElement {
  const {
    createTask,
    updateTask,
    toggleComplete,
    toggleStar,
    deleteTask,
    duplicateTask,
    makeSubtask,
  } = useTaskStore();
  const { createSection, deleteSection, updateSection } = useProjectStore();
  const search = useOptionalViewSearchContext();
  const isSearchFiltering = Boolean(search?.isFiltering);
  const boardContainerRef = useRef<HTMLDivElement>(null);

  // Local optimistic task list for smooth cross-column dragging
  const [localTasks, setLocalTasks] = useState<Task[]>(tasks);
  const [activeTaskId, setActiveTaskId] = useState<string | null>(null);
  const [focusedTaskId, setFocusedTaskId] = useState<string | null>(null);

  // Column creation state
  const [isAddingColumn, setIsAddingColumn] = useState(false);
  const [newColumnName, setNewColumnName] = useState('');

  // Context menu state
  const [contextMenuTask, setContextMenuTask] = useState<Task | null>(null);
  const [contextMenuPos, setContextMenuPos] = useState<TaskContextMenuPosition | null>(null);

  // Sync localTasks when tasks prop changes and no drag is active
  useEffect(() => {
    if (!activeTaskId) {
      setLocalTasks(tasks);
    }
  }, [tasks, activeTaskId]);

  // Auto-scroll horizontally to the first matching column when search filtering and matches exist
  useEffect(() => {
    if (!isSearchFiltering || !search || search.matchCount === 0 || !boardContainerRef.current) {
      return;
    }
    const container = boardContainerRef.current;
    const firstMatchingCol = container.querySelector('[data-has-matches="true"]');
    if (firstMatchingCol) {
      firstMatchingCol.scrollIntoView({ behavior: 'smooth', block: 'nearest', inline: 'nearest' });
    }
  }, [search?.query, isSearchFiltering, search?.matchCount]);

  // Non-trashed tasks
  const activeTasks = useMemo(() => {
    return localTasks
      .filter((t) => t.is_trashed === 0)
      .sort((a, b) => a.sort_order - b.sort_order);
  }, [localTasks]);

  const { config: sortFilter, lookups } = useViewSortFilter(`project:${project.id}`);
  const isSorted = hasSort(sortFilter);
  const emptyText = hasFilter(sortFilter) ? 'No matches' : undefined;
  const cards = useMemo(
    () => boardCards(activeTasks, sortFilter, lookups),
    [activeTasks, sortFilter, lookups]
  );

  // Tasks without a valid section
  const unassignedTasks = useMemo(() => {
    const sectionIds = new Set(sections.map((s) => s.id));
    return cards.filter((t) => !t.section_id || !sectionIds.has(t.section_id));
  }, [cards, sections]);

  // While a card is carried: which column is clear, and which cards are folded into it
  const columnSectionIds = useMemo(() => new Set(sections.map((s) => s.id)), [sections]);
  const areaZone = useAreaZone();
  const { folded: foldedIds, removed: hiddenIds } = useFoldedIds();
  const clearColumnKey = boardClearColumnKey(
    areaZone,
    activeTaskId ? localTasks.find((t) => t.id === activeTaskId) : null,
    columnSectionIds
  );
  const followerIdsRef = useRef<string[]>([]);

  // Drag handlers
  const handleDragStart = (event: DragStartEvent) => {
    if (isSearchFiltering) return;
    const activeId = String(event.active.id);
    setActiveTaskId(activeId);
    // This runs for every drag in the app: only a card of this board folds its subtasks
    followerIdsRef.current = boardFollowerIds(localTasks, activeId, columnSectionIds);
    if (followerIdsRef.current.length > 0) {
      useDragUiStore.getState().beginFold(activeId, followerIdsRef.current);
    }
  };

  const handleDragOver = (event: DragOverEvent) => {
    if (isSearchFiltering) return;
    const { active, over } = event;
    if (!over) return;

    const activeId = String(active.id);
    const overId = String(over.id);
    if (activeId === overId) return;

    const activeTask = localTasks.find((t) => t.id === activeId);
    if (!activeTask) return;

    let targetSectionId: string | null = null;
    if (overId.startsWith('col_')) {
      targetSectionId = overId.replace('col_', '');
    } else {
      const overTask = localTasks.find((t) => t.id === overId);
      if (overTask) {
        targetSectionId = overTask.section_id ?? null;
      }
    }

    if (!targetSectionId) return;

    // Moving across columns optimistically
    if (activeTask.section_id !== targetSectionId) {
      setLocalTasks((prev) => {
        const activeIndex = prev.findIndex((t) => t.id === activeId);
        if (activeIndex === -1) return prev;

        const updated = { ...prev[activeIndex], section_id: targetSectionId };
        const next = [...prev];
        next.splice(activeIndex, 1);

        if (!overId.startsWith('col_')) {
          const overIndex = next.findIndex((t) => t.id === overId);
          if (overIndex !== -1) {
            next.splice(overIndex, 0, updated);
            return next;
          }
        }

        next.push(updated);
        return next;
      });
    } else if (!overId.startsWith('col_')) {
      // Reordering within the same column
      const overTask = localTasks.find((t) => t.id === overId);
      if (overTask && overTask.section_id === activeTask.section_id) {
        const activeIndex = localTasks.findIndex((t) => t.id === activeId);
        const overIndex = localTasks.findIndex((t) => t.id === overId);
        if (activeIndex !== -1 && overIndex !== -1 && activeIndex !== overIndex) {
          setLocalTasks(arrayMove(localTasks, activeIndex, overIndex));
        }
      }
    }
  };

  const handleDragEnd = async (event: DragEndEvent) => {
    const followerIds = followerIdsRef.current;
    followerIdsRef.current = [];
    // The folded subtasks open again on every way out; a drop that is saved opens them at once
    let released = followerIds.length === 0;
    const release = () => {
      if (released) return;
      released = true;
      useDragUiStore.getState().releaseFold();
    };

    try {
      if (isSearchFiltering) {
        setActiveTaskId(null);
        return;
      }
      const { active, over } = event;
      const activeId = String(active.id);
      setActiveTaskId(null);

      if (!over) {
        setLocalTasks(tasks);
        return;
      }

      const overId = String(over.id);
      if (
        overId.startsWith('list:') ||
        overId.startsWith('area:') ||
        overId.startsWith('project:') ||
        overId.startsWith('tag:')
      ) {
        setLocalTasks(tasks);
        return;
      }

      const currentTask = localTasks.find((t) => t.id === activeId);
      if (!currentTask) {
        setLocalTasks(tasks);
        return;
      }

      const finalSectionId = currentTask.section_id ?? null;
      // While sorted a drop changes the column only: the order belongs to the sort
      if (isSorted) {
        const sectionId = finalSectionId === '__unassigned__' ? null : finalSectionId;
        if (sectionId === (tasks.find((t) => t.id === activeId)?.section_id ?? null)) {
          setLocalTasks(tasks);
          return;
        }
        const moves = [activeId, ...followerIds].map((id) => updateTask({ id, section_id: sectionId }));
        release();
        await Promise.all(moves);
        return;
      }

      // The card is placed among the cards that stay, not against its own subtasks
      const columnTasks = localTasks.filter(
        (t) =>
          (t.section_id ?? null) === finalSectionId &&
          t.is_trashed === 0 &&
          !followerIds.includes(t.id)
      );

      const taskIndex = columnTasks.findIndex((t) => t.id === activeId);
      if (taskIndex === -1) return;

      const prevTask = taskIndex > 0 ? columnTasks[taskIndex - 1] : null;
      const nextTask = taskIndex < columnTasks.length - 1 ? columnTasks[taskIndex + 1] : null;

      const newSortOrder = between(
        prevTask?.sort_order ?? null,
        nextTask?.sort_order ?? null
      );

      // The card and its subtasks are all saved in this tick, so they open under the card's new place
      const savedSectionId = finalSectionId === '__unassigned__' ? null : finalSectionId;
      const saves = [
        updateTask({
          id: activeId,
          section_id: savedSectionId,
          sort_order: newSortOrder,
        }),
      ];
      let order = newSortOrder;
      for (const followerId of followerIds) {
        order = between(order, nextTask?.sort_order ?? null);
        saves.push(updateTask({ id: followerId, section_id: savedSectionId, sort_order: order }));
      }
      release();
      await Promise.all(saves);
    } finally {
      release();
    }
  };

  const handleDragCancel = () => {
    setActiveTaskId(null);
    setLocalTasks(tasks);
    if (followerIdsRef.current.length > 0) {
      followerIdsRef.current = [];
      useDragUiStore.getState().releaseFold();
    }
  };

  useDndMonitor({
    onDragStart: handleDragStart,
    onDragOver: handleDragOver,
    onDragEnd: handleDragEnd,
    onDragCancel: handleDragCancel,
  });

  // Card creation in column
  const handleAddCard = async (sectionId: string, title: string) => {
    const targetSectionId = sectionId === '__unassigned__' ? null : sectionId;
    await createTask({
      title,
      project_id: project.id,
      section_id: targetSectionId,
      list_id: 'smart_all',
    });
  };

  // Section actions
  const handleRenameSection = async (sectionId: string, newName: string) => {
    await updateSection(sectionId, { name: newName });
  };

  const handleDeleteSection = async (sectionId: string) => {
    await deleteSection(sectionId);
  };

  // Column creation submit
  const handleAddColumnSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const name = newColumnName.trim();
    if (!name) return;

    await createSection({
      project_id: project.id,
      name,
      sort_order: sections.length,
    });
    setNewColumnName('');
    setIsAddingColumn(false);
  };

  return (
    <>
      <div
        className={styles.boardContainer}
        ref={boardContainerRef}
        data-drag-areas={clearColumnKey !== null ? '' : undefined}
      >
        {/* Unassigned column if any tasks lack section */}
        {unassignedTasks.length > 0 && (
          <BoardColumn
            key="__unassigned__"
            section={{
              id: '__unassigned__',
              project_id: project.id,
              name: 'No Section',
              sort_order: -1,
              is_collapsed: 0,
              created_at: '',
            }}
            tasks={unassignedTasks}
            selectedTaskId={selectedTaskId || focusedTaskId}
            onSelectTask={(t) => setFocusedTaskId(t.id)}
            onOpenDetail={onSelectTask}
            onToggleComplete={toggleComplete}
            onTaskContextMenu={(e, t) => {
              setContextMenuTask(t);
              setContextMenuPos({ x: e.clientX, y: e.clientY });
            }}
            onAddCard={handleAddCard}
            onRenameSection={() => {}}
            onDeleteSection={() => {}}
            dragLook={boardAreaLook(areaZone, clearColumnKey, UNASSIGNED_COLUMN)}
            foldedIds={foldedIds}
            hiddenIds={hiddenIds}
            isSorted={isSorted}
            emptyText={emptyText}
          />
        )}

        {/* Regular Sections */}
        {sections.map((section) => {
          const colTasks = cards.filter((t) => t.section_id === section.id);

          return (
            <BoardColumn
              key={section.id}
              section={section}
              tasks={colTasks}
              selectedTaskId={selectedTaskId || focusedTaskId}
              onSelectTask={(t) => setFocusedTaskId(t.id)}
              onOpenDetail={onSelectTask}
              onToggleComplete={toggleComplete}
              onTaskContextMenu={(e, t) => {
                setContextMenuTask(t);
                setContextMenuPos({ x: e.clientX, y: e.clientY });
              }}
              onAddCard={handleAddCard}
              onRenameSection={handleRenameSection}
              onDeleteSection={handleDeleteSection}
              dragLook={boardAreaLook(areaZone, clearColumnKey, section.id)}
              foldedIds={foldedIds}
              hiddenIds={hiddenIds}
              isSorted={isSorted}
              emptyText={emptyText}
            />
          );
        })}

        {/* Add Column Column */}
        <div
          className={styles.addColumnColumn}
          data-drag-area={boardAreaLook(areaZone, clearColumnKey, null)}
        >
          {isAddingColumn ? (
            <form onSubmit={handleAddColumnSubmit} className={styles.addColumnForm}>
              <input
                type="text"
                autoFocus
                className={styles.columnInput}
                placeholder="Column name (e.g. In Review)..."
                aria-label="New column name"
                value={newColumnName}
                onChange={(e) => setNewColumnName(e.target.value)}
              />
              <div className={styles.formActions}>
                <button type="submit" className={styles.submitBtn}>
                  Add Column
                </button>
                <button
                  type="button"
                  className={styles.cancelBtn}
                  onClick={() => {
                    setIsAddingColumn(false);
                    setNewColumnName('');
                  }}
                >
                  Cancel
                </button>
              </div>
            </form>
          ) : (
            <button
              type="button"
              className={styles.addColumnBtn}
              onClick={() => setIsAddingColumn(true)}
              aria-label="Add new column"
            >
              <span>+</span>
              <span>Add Column</span>
            </button>
          )}
        </div>
      </div>

      {/* Task Context Menu */}
      <TaskContextMenu
        task={contextMenuTask}
        position={contextMenuPos}
        onClose={() => {
          setContextMenuTask(null);
          setContextMenuPos(null);
        }}
        onToggleComplete={toggleComplete}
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
    </>
  );
}

export default ProjectBoardView;
