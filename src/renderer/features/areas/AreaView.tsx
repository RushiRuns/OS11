import React, { useState, useMemo, useCallback, useRef } from 'react';
import {
  useDndMonitor,
  useDroppable,
  type DragStartEvent,
  type DragMoveEvent,
  type DragEndEvent,
} from '@dnd-kit/core';
import { SortableContext, verticalListSortingStrategy } from '@dnd-kit/sortable';
import { between } from '@shared/utils/fractional-index.js';
import { useArea, useAreaStore } from '../../stores/areaStore.js';
import { useProjectStore } from '../../stores/projectStore.js';
import { useTaskStore, useTasksByArea } from '../../stores/taskStore.js';
import { useAppStore } from '../../stores/app-store.js';
import { useCollapsedTasksStore } from '../../stores/collapsedTasksStore.js';
import { TaskCard } from '../tasks/TaskCard.js';
import { hasFilter, hasSort, pinnedFirst, sortAndFilterTree } from '../../hooks/useFilteredTasks.js';
import { useViewSortFilter } from '../../hooks/useViewSortFilter.js';
import { SortFilterMenu, type SortFilterPanel } from '../tasks/SortFilterMenu.js';
import { TaskContextMenu, type TaskContextMenuPosition } from '../tasks/TaskContextMenu.js';
import { InlineTaskCreator } from '../tasks/InlineTaskCreator.js';
import { CreateProjectModal } from '../projects/CreateProjectModal.js';
import { DropdownMenu, type DropdownMenuItemConfig } from '../../components/primitives/DropdownMenu/DropdownMenu.js';
import { ProgressMark } from '../../components/ProgressMark/ProgressMark.js';
import { ProjectMenuIcon } from '../projects/ProjectMenuIcons.js';
import { CreateAreaModal } from './CreateAreaModal.js';
import { EmptyState } from '../../components/EmptyState/EmptyState.js';
import { useCompletionLinger } from '../../hooks/useCompletionLinger.js';
import { useViewSearch } from '../../hooks/useViewSearch.js';
import { ViewSearch } from '../search/ViewSearch.js';
import { ViewSearchContext } from '../search/ViewSearchContext.js';
import { SearchCollapse } from '../search/SearchCollapse.js';
import type { Project, Task } from '@shared/types/index.js';
import {
  type FlattenedTaskItem,
  planDrop,
  rowRectIn,
  isExternalDropTarget,
  INDENT_PX,
  INDENT_LINE_BASE_PADDING,
  ROW_GAP_PX,
  foldRowIds,
} from '../tasks/TaskList.js';
import { useDragUiStore, useAreaZone, useFoldedIds } from '../../stores/dragUiStore.js';
import { areaLook } from '../tasks/dragRules.js';
import styles from './AreaView.module.css';
import { RollingCount } from '../tasks/RollingCount.js';
import { shownTasks } from '@shared/utils/repeat-time.js';

export interface AreaViewProps {
  areaId: string;
  onSelectTask?: (task: Task) => void;
  selectedTaskId?: string | null;
}

/** The open task a project would take up next: the one due soonest, else the first in its list. */
export function nextTaskOf(tasks: Task[]): Task | undefined {
  const due = (t: Task) => (t.due_date ? `${t.due_date.slice(0, 10)} ${t.due_time ?? ''}` : '9999');
  return [...tasks].sort((a, b) => due(a).localeCompare(due(b)) || a.sort_order - b.sort_order)[0];
}

interface ProjectTileProps {
  project: Project;
  nextTitle?: string;
  open: number;
  percentage: number;
  areaId: string;
  onNavigate: (projectId: string) => void;
  /** Dim while a task is carried and the pointer is not over this tile */
  look?: 'dim' | 'clear';
}

function ProjectTile({
  project,
  nextTitle,
  open,
  percentage,
  areaId,
  onNavigate,
  look,
}: ProjectTileProps): React.ReactElement {
  const { setNodeRef, isOver } = useDroppable({
    // Its own name: the sidebar's row for this project is already `project:<id>`
    id: `tile:project:${project.id}`,
    data: {
      type: 'project-tile',
      projectId: project.id,
      areaId,
    },
  });

  const handleDrop = async (e: React.DragEvent) => {
    e.preventDefault();
    const taskId = e.dataTransfer.getData('text/plain') || (window as any).__draggingTaskId;
    if (taskId) {
      try {
        await useTaskStore.getState().updateTask({
          id: taskId,
          project_id: project.id,
          area_id: project.area_id ?? areaId,
          bucket: null,
        });
      } catch (err) {
        console.error('[AreaView] Failed to drop task onto project tile:', err);
      }
    }
  };

  return (
    <div
      ref={setNodeRef}
      className={`${styles.tile} ${isOver ? styles.tileOver : ''}`}
      data-drag-area={look}
      onClick={() => onNavigate(project.id)}
      role="button"
      tabIndex={0}
      aria-label={`${project.name}, ${open} open, ${percentage}% done`}
      onDragOver={(e) => {
        e.preventDefault();
        e.dataTransfer.dropEffect = 'move';
      }}
      onDrop={handleDrop}
      onKeyDown={(e) => {
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault();
          onNavigate(project.id);
        }
      }}
    >
      <span className={styles.tileName} title={project.name}>
        {project.name}
      </span>
      <span className={styles.tileNext} title={nextTitle}>
        {nextTitle}
      </span>
      <span className={styles.tileFoot}>
        <ProgressMark progress={percentage} />
        {open} open
      </span>
    </div>
  );
}

/** While a sort is on, rows do not step aside for a carried task: it cannot change their order */
const stayPut = () => null;

export function AreaView({
  areaId,
  onSelectTask,
  selectedTaskId,
}: AreaViewProps): React.ReactElement {
  const area = useArea(areaId);
  const looseTasks = useTasksByArea(areaId);
  const { isLingering, isExiting, lingerVersion } = useCompletionLinger(looseTasks);
  const setActiveListId = useAppStore((state) => state.setActiveListId);

  const {
    tasksById,
    toggleComplete,
    toggleStar,
    updateTask,
    deleteTask,
    duplicateTask,
    moveTask,
  } = useTaskStore();

  const projects = useProjectStore((state) =>
    Object.values(state.projectsById).filter((p) => p.area_id === areaId && p.status !== 'archived')
  );

  const [isCreateProjectOpen, setIsCreateProjectOpen] = useState(false);
  const [isEditAreaOpen, setIsEditAreaOpen] = useState(false);
  const areaCount = useAreaStore((state) => state.orderedAreaIds.length);
  const [isCompletedOpen, setIsCompletedOpen] = useState(false);
  const [focusedTaskId, setFocusedTaskId] = useState<string | null>(null);
  const [contextMenuTask, setContextMenuTask] = useState<Task | null>(null);
  const [contextMenuPos, setContextMenuPos] = useState<TaskContextMenuPosition | null>(null);
  const collapsedParentIds = useCollapsedTasksStore((state) => state.collapsedIds);
  const handleToggleExpand = useCollapsedTasksStore((state) => state.toggle);
  const tasksSectionRef = useRef<HTMLDivElement>(null);
  const [dropIndicator, setDropIndicator] = useState<{
    top: number;
    left: number;
    width: number;
  } | null>(null);

  const activeLooseTasks = useMemo(() => {
    return pinnedFirst(looseTasks.filter((t) => (t.is_completed === 0 || isLingering(t.id)) && t.is_trashed === 0));
  }, [looseTasks, isLingering, lingerVersion]);

  const completedLooseTasks = useMemo(() => {
    return looseTasks
      .filter((t) => t.is_completed === 1 && !isLingering(t.id) && t.is_trashed === 0)
      .sort((a, b) => (b.completed_at || '').localeCompare(a.completed_at || '') || a.sort_order - b.sort_order);
  }, [looseTasks, isLingering, lingerVersion]);

  // Subtask hierarchy indexing
  const childrenByParentId = useMemo(() => {
    const map = new Map<string, Task[]>();
    for (const t of shownTasks(tasksById)) {
      if (t.is_trashed === 0 && t.parent_task_id) {
        const list = map.get(t.parent_task_id) || [];
        list.push(t);
        map.set(t.parent_task_id, list);
      }
    }
    for (const list of map.values()) {
      list.sort((a, b) => a.sort_order - b.sort_order);
    }
    return map;
  }, [tasksById]);

  const subtaskStats = useMemo(() => {
    const stats = new Map<string, { completed: number; total: number }>();
    for (const t of shownTasks(tasksById)) {
      if (t.is_trashed === 0 && t.parent_task_id) {
        const s = stats.get(t.parent_task_id) || { completed: 0, total: 0 };
        s.total += 1;
        if (t.is_completed === 1) s.completed += 1;
        stats.set(t.parent_task_id, s);
      }
    }
    return stats;
  }, [tasksById]);

  const allCompletedLooseTaskIds = useMemo(() => completedLooseTasks.map((t) => t.id), [completedLooseTasks]);

  const allSearchTasks = useMemo(() => {
    return [...activeLooseTasks, ...completedLooseTasks];
  }, [activeLooseTasks, completedLooseTasks]);

  const search = useViewSearch({
    tasks: allSearchTasks,
    viewKey: `area:${areaId}`,
    viewName: area?.name ?? 'Area',
  });

  const isSearchFiltering = Boolean(search.isFiltering);

  const hasMatchingCompleted = useMemo(() => {
    if (!isSearchFiltering) return false;
    return completedLooseTasks.some((t) => search.isRowVisible(t.id));
  }, [isSearchFiltering, completedLooseTasks, search.results, search.query]);

  const showCompletedSection = useMemo(() => {
    if (!isSearchFiltering) return completedLooseTasks.length > 0;
    return hasMatchingCompleted;
  }, [isSearchFiltering, completedLooseTasks.length, hasMatchingCompleted]);

  const isCompletedExpanded = isSearchFiltering ? hasMatchingCompleted : isCompletedOpen;

  // Sort and filter, for the area's own open tasks only
  const { config: sortFilter, setConfig: setSortFilter, lookups } = useViewSortFilter(`area:${areaId}`);
  const isSorted = hasSort(sortFilter);
  const [panel, setPanel] = useState<SortFilterPanel | null>(null);
  // Set by the three dots; the panel opens once their menu has closed and let go of the focus
  const askedFor = useRef<SortFilterPanel | null>(null);
  const openAskedPanel = (event: Event) => {
    if (!askedFor.current) return;
    event.preventDefault();
    setPanel(askedFor.current);
    askedFor.current = null;
  };

  const tree = useMemo(
    () =>
      sortAndFilterTree(
        activeLooseTasks,
        (id) => (childrenByParentId.get(id) || []).filter((c) => c.is_completed === 0),
        sortFilter,
        lookups
      ),
    [activeLooseTasks, childrenByParentId, sortFilter, lookups]
  );

  // Flattened hierarchical active task tree
  const flattenedActiveItems: FlattenedTaskItem[] = useMemo(() => {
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
        let children = childrenByParentId.get(task.id) || [];
        children = children.filter(
          (c) => (c.is_completed === 0 || isLingering(c.id)) && c.is_trashed === 0 && (tree.shown?.has(c.id) ?? true)
        );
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

    for (const root of tree.roots) {
      appendTree(root, 0);
    }

    return result;
  }, [tree, subtaskStats, collapsedParentIds, childrenByParentId, isLingering, search]);

  // The subtasks of a carried task fold away: first they shrink in place, then they leave the list
  // altogether, so that dnd-kit measures every drop target again
  const { folded: foldedIds, removed: removedIds } = useFoldedIds();
  const activeRows = useMemo(
    () =>
      removedIds.size === 0
        ? flattenedActiveItems
        : flattenedActiveItems.filter((item) => !removedIds.has(item.task.id)),
    [flattenedActiveItems, removedIds]
  );

  const allRenderedActiveIds = useMemo(
    () => activeRows.map((item) => item.task.id),
    [activeRows]
  );

  // A page with project tiles dims and clears them and the list one by one: the project tile under
  // the pointer is clear, and so is the list while the pointer is over one of its tasks
  const areaZone = useAreaZone();
  const hoveredArea = useDragUiStore((state) =>
    state.zone === 'main' && state.kind !== 'block'
      ? state.overId?.startsWith('tile:project:')
        ? state.overId
        : 'list'
      : null
  );
  const areaOf = (area: string | null): 'dim' | 'clear' | undefined =>
    areaLook(areaZone, hoveredArea, area);

  // Drag a task up or down to reorder it; drag right or left to nest or outdent it
  const computeDropPlan = useCallback(
    (
      activeId: string,
      overId: string,
      deltaX: number,
      activeRect: { top: number; height: number } | null,
      overRect: { top: number; height: number }
    ) =>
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
        rectOf: rowRectIn(tasksSectionRef.current),
      }),
    [activeRows, removedIds]
  );

  const isOwnRow = (id: string) => allRenderedActiveIds.includes(id);

  const handleDragMove = (event: DragMoveEvent) => {
    const { active, over, delta } = event;
    // While sorted the order belongs to the sort: a drop in the list changes nothing
    if (isSorted || isSearchFiltering || !over || !isOwnRow(String(active.id)) || !isOwnRow(String(over.id))) {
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
    const sectionRect = tasksSectionRef.current?.getBoundingClientRect();
    if (!plan || plan.isNoop || plan.lineTop === null || !sectionRect) {
      setDropIndicator(null);
      return;
    }
    const left = sectionRect.left + INDENT_LINE_BASE_PADDING + plan.depth * INDENT_PX;
    const next = {
      top: plan.lineTop,
      left,
      width: Math.max(40, sectionRect.right - left - 16),
    };
    setDropIndicator((prev) =>
      prev && prev.top === next.top && prev.left === next.left && prev.width === next.width
        ? prev
        : next
    );
  };

  // Whatever way the drop ends, the subtasks come back
  const handleDragEnd = async (event: DragEndEvent): Promise<void> => {
    try {
      await finishDrop(event);
    } finally {
      useDragUiStore.getState().releaseFold();
    }
  };

  const finishDrop = async (event: DragEndEvent): Promise<void> => {
    const { active, over, delta } = event;
    setDropIndicator(null);
    if (isSorted || isSearchFiltering || !over) return;

    const activeId = String(active.id);
    const overId = String(over.id);
    if (isExternalDropTarget(overId) || !isOwnRow(activeId) || !isOwnRow(overId)) return;

    const plan = computeDropPlan(
      activeId,
      overId,
      delta.x,
      active.rect.current.translated ?? active.rect.current.initial ?? null,
      over.rect
    );
    if (!plan || plan.isNoop) return;

    const activeTask = tasksById[activeId];
    if (!activeTask) return;
    const displayedParentId =
      activeTask.parent_task_id && isOwnRow(activeTask.parent_task_id)
        ? activeTask.parent_task_id
        : null;
    const parentChanged = plan.parentId !== displayedParentId;
    const prevSibling = plan.prevSiblingId ? tasksById[plan.prevSiblingId] ?? null : null;
    const nextSibling = plan.nextSiblingId ? tasksById[plan.nextSiblingId] ?? null : null;
    const newSortOrder = between(prevSibling?.sort_order ?? null, nextSibling?.sort_order ?? null);

    // The move is written to the screen's data at once, so the subtasks open again under the task's
    // new place in the same update
    useDragUiStore.getState().releaseFold();
    await moveTask(activeId, {
      parentId: parentChanged ? plan.parentId : undefined,
      sortOrder: newSortOrder,
    });
  };

  useDndMonitor({
    onDragStart: (event: DragStartEvent) => {
      setDropIndicator(null);
      // The subtasks close up while the task is carried
      if (!isSearchFiltering) {
        const activeId = String(event.active.id);
        useDragUiStore.getState().beginFold(activeId, foldRowIds(activeRows, activeId));
      }
    },
    onDragMove: handleDragMove,
    onDragEnd: handleDragEnd,
    onDragCancel: () => {
      setDropIndicator(null);
      useDragUiStore.getState().releaseFold();
    },
  });

  // What each project tile says: how many tasks are open, how far it is, and what comes next
  const projectStats = useMemo(() => {
    const allTasks = shownTasks(tasksById).filter((t) => t.is_trashed === 0);
    const stats: Record<string, { open: number; percentage: number; nextTitle?: string }> = {};

    for (const p of projects) {
      const pTasks = allTasks.filter((t) => t.project_id === p.id);
      const completed = pTasks.filter((t) => t.is_completed === 1).length;
      const percentage = pTasks.length > 0 ? Math.round((completed / pTasks.length) * 100) : 0;
      const next = nextTaskOf(pTasks.filter((t) => t.is_completed === 0 && !t.parent_task_id));
      stats[p.id] = { open: pTasks.length - completed, percentage, nextTitle: next?.title };
    }
    return stats;
  }, [projects, tasksById]);

  if (!area) {
    return (
      <div className={styles.container}>
        <div className={styles.emptyWrapper}>
          <EmptyState
            title="Area not found"
            description="The requested area could not be found."
          />
        </div>
      </div>
    );
  }

  // As in the sidebar's right-click menu: only an empty area that is not the last one can go
  const deleteBlockedBy =
    areaCount <= 1
      ? 'At least one area must always exist.'
      : projects.length > 0 ||
          Object.values(tasksById).some(
            (t) => t.area_id === areaId && t.project_id === null && t.is_trashed === 0
          )
        ? "Move or delete this area's projects and loose tasks first."
        : null;

  const areaMenuItems: (DropdownMenuItemConfig | 'separator')[] = [
    {
      id: 'sort_by',
      label: 'Sort by',
      icon: <ProjectMenuIcon name="sort" />,
      onClick: () => {
        askedFor.current = { sort: true, filter: false };
      },
    },
    {
      id: 'filter',
      label: 'Filter',
      icon: <ProjectMenuIcon name="filter" />,
      onClick: () => {
        askedFor.current = { sort: false, filter: true };
      },
    },
    'separator',
    {
      id: 'new-project',
      label: 'New project',
      icon: <ProjectMenuIcon name="plus" />,
      onClick: () => setIsCreateProjectOpen(true),
    },
    {
      id: 'edit-area',
      label: 'Edit area',
      icon: <ProjectMenuIcon name="edit" />,
      onClick: () => setIsEditAreaOpen(true),
    },
    'separator',
    {
      id: 'delete-area',
      label: 'Delete area',
      icon: <ProjectMenuIcon name="trash" />,
      danger: true,
      disabled: deleteBlockedBy !== null,
      onClick: async () => {
        await useAreaStore.getState().deleteArea(areaId);
        setActiveListId('smart_my_day');
      },
    },
    ...(deleteBlockedBy
      ? [{ id: 'delete-reason', label: deleteBlockedBy, heading: true }]
      : []),
  ];

  return (
    <ViewSearchContext.Provider value={search}>
      <div className={styles.container} data-drag-areas="">
        {/* Header */}
        <div className={styles.header} data-drag-area={areaOf(null)}>
          <div className={styles.titleArea}>
            <h1 className={styles.title}>
              <span className={styles.icon}>{area.icon || '📁'}</span>
              {area.name}
            </h1>
            <span className={styles.subtitle}>
              {`${projects.length} ${projects.length === 1 ? 'project' : 'projects'} · ${activeLooseTasks.length} ${activeLooseTasks.length === 1 ? 'task' : 'tasks'} of its own`}
            </span>
          </div>
          <div className={styles.headerControls}>
            <SortFilterMenu
              config={sortFilter}
              onChange={setSortFilter}
              panel={panel}
              onPanelChange={setPanel}
              hidden={['project', 'area']}
            />
            <ViewSearch
              searchState={search}
              onOpenDetail={(taskId) => {
                const target = allSearchTasks.find((t) => t.id === taskId);
                if (target) onSelectTask?.(target);
              }}
            />
            <DropdownMenu
              trigger={
                <button type="button" className={styles.menuBtn} aria-label="Area options">
                  <svg
                    width="19"
                    height="19"
                    viewBox="0 0 24 24"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="2"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    aria-hidden="true"
                  >
                    <circle cx="12" cy="12" r="1" />
                    <circle cx="19" cy="12" r="1" />
                    <circle cx="5" cy="12" r="1" />
                  </svg>
                </button>
              }
              items={areaMenuItems}
              align="end"
              onCloseAutoFocus={openAskedPanel}
              className={styles.areaMenu}
            />
          </div>
        </div>

        {/* The area's projects, as small tiles above its tasks */}
        <div className={styles.projects} role="group" aria-label="Projects">
          {projects.map((p) => {
            const stats = projectStats[p.id] ?? { open: 0, percentage: 0 };
            return (
              <ProjectTile
                key={p.id}
                project={p}
                nextTitle={stats.nextTitle}
                open={stats.open}
                percentage={stats.percentage}
                areaId={areaId}
                onNavigate={(projectId) => {
                  useProjectStore.getState().setSelectedProjectId(projectId);
                  setActiveListId(`project:${projectId}`);
                }}
                look={areaOf(`tile:project:${p.id}`)}
              />
            );
          })}

          <button
            type="button"
            className={styles.addTile}
            data-drag-area={areaOf(null)}
            onClick={() => setIsCreateProjectOpen(true)}
            aria-label="Create Project"
          >
            <ProjectMenuIcon name="plus" />
          </button>
        </div>

        {/* Tasks Section (Directly at top level, no "Loose Tasks" header) */}
        <div ref={tasksSectionRef} className={styles.tasksSection}>
          <InlineTaskCreator defaultAreaId={area.id} />

          {activeLooseTasks.length === 0 && completedLooseTasks.length === 0 ? (
            <div className={styles.emptyWrapper}>
              <EmptyState
                title="No tasks"
                description="Tasks created here belong directly to this area."
              />
            </div>
          ) : isSearchFiltering && search.matchCount === 0 ? (
            <div className={styles.emptyWrapper} data-testid="empty-search-state">
              <EmptyState
                title="No matching tasks"
                description={`No tasks found matching "${search.query}" in ${area.name}`}
              />
            </div>
          ) : (
            <>
              {tree.roots.length === 0 && activeLooseTasks.length > 0 && hasFilter(sortFilter) && (
                <div className={styles.emptyWrapper}>
                  <EmptyState title="No tasks match this filter" description={`in ${area.name}`} />
                </div>
              )}

              {flattenedActiveItems.length > 0 && (
                <SortableContext items={allRenderedActiveIds} strategy={isSorted ? stayPut : verticalListSortingStrategy}>
                <div className={styles.taskList} role="list" data-drag-area={areaOf('list')}>
                  {activeRows.map((item) => (
                    <SearchCollapse
                      key={item.task.id}
                      collapsed={isSearchFiltering && !search.isRowVisible(item.task.id)}
                    >
                      <TaskCard
                        task={item.task}
                        depth={item.depth}
                        hasSubtasks={item.hasSubtasks}
                        isExpanded={item.isExpanded}
                        subtaskCount={item.subtaskCount}
                        onToggleExpand={handleToggleExpand}
                        isSelected={selectedTaskId === item.task.id || focusedTaskId === item.task.id}
                        allTaskIds={allRenderedActiveIds}
                        onSelect={(t) => setFocusedTaskId(t.id)}
                        onOpenDetail={(t) => onSelectTask?.(t)}
                        onToggleComplete={toggleComplete}
                        onToggleStar={toggleStar}
                        onUpdateTitle={(id, title) => updateTask({ id, title })}
                        onDelete={deleteTask}
                        onDuplicate={duplicateTask}
                        onContextMenu={(e, t) => {
                          setContextMenuTask(t);
                          setContextMenuPos({ x: e.clientX, y: e.clientY });
                        }}
                        exiting={isExiting(item.task.id)}
                        folded={foldedIds.has(item.task.id)}
                      />
                    </SearchCollapse>
                  ))}
                </div>
                </SortableContext>
              )}

              {/* Collapsible Completed Section */}
              {showCompletedSection && (
                <div className={styles.completedSection} data-drag-area={areaOf(null)}>
                  <div
                    className={styles.completedHeader}
                    role="button"
                    tabIndex={0}
                    aria-expanded={isCompletedExpanded}
                    aria-label={`Completed tasks (${completedLooseTasks.length})`}
                    onClick={() => {
                      if (!isSearchFiltering) {
                        setIsCompletedOpen((prev) => !prev);
                      }
                    }}
                    onKeyDown={(e) => {
                      if ((e.key === 'Enter' || e.key === ' ') && !isSearchFiltering) {
                        e.preventDefault();
                        setIsCompletedOpen((prev) => !prev);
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
                    <span>Completed (<RollingCount key={areaId} value={completedLooseTasks.length} />)</span>
                  </div>

                  {isCompletedExpanded && (
                    <div className={styles.completedList} role="list" aria-label="Completed tasks">
                      {completedLooseTasks.map((task) => (
                        <SearchCollapse key={task.id} collapsed={isSearchFiltering && !search.isRowVisible(task.id)}>
                          <TaskCard
                            task={task}
                            depth={0}
                            isSelected={selectedTaskId === task.id || focusedTaskId === task.id}
                            allTaskIds={allCompletedLooseTaskIds}
                            onSelect={(t) => setFocusedTaskId(t.id)}
                            onOpenDetail={(t) => onSelectTask?.(t)}
                            onToggleComplete={toggleComplete}
                            onToggleStar={toggleStar}
                            onUpdateTitle={(id, title) => updateTask({ id, title })}
                            onDelete={deleteTask}
                            onDuplicate={duplicateTask}
                            onContextMenu={(e, t) => {
                              setContextMenuTask(t);
                              setContextMenuPos({ x: e.clientX, y: e.clientY });
                            }}
                          />
                        </SearchCollapse>
                      ))}
                    </div>
                  )}
                </div>
              )}
            </>
          )}
        </div>

        {dropIndicator && (
          <>
            <div
              aria-hidden="true"
              className={styles.dropLine}
              style={{ top: dropIndicator.top, left: dropIndicator.left, width: dropIndicator.width }}
            />
            <div
              aria-hidden="true"
              className={styles.dropDot}
              style={{ top: dropIndicator.top, left: dropIndicator.left - 4 }}
            />
          </>
        )}

        {/* Modals and Context Menus */}
        {isEditAreaOpen && (
          <CreateAreaModal open onOpenChange={setIsEditAreaOpen} areaToEdit={area} />
        )}

        <CreateProjectModal
          open={isCreateProjectOpen}
          onOpenChange={setIsCreateProjectOpen}
          initialAreaId={areaId}
          onCreated={(newProj) => {
            useProjectStore.getState().setSelectedProjectId(newProj.id);
            setActiveListId(`project:${newProj.id}`);
          }}
        />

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
          onOpenDetail={onSelectTask}
          onDelete={deleteTask}
          onDuplicate={duplicateTask}
        />
      </div>
    </ViewSearchContext.Provider>
  );
}

export default AreaView;
