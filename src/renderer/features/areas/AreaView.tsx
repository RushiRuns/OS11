import React, { useState, useMemo, useCallback } from 'react';
import { useDroppable } from '@dnd-kit/core';
import { useArea, useAreaStore } from '../../stores/areaStore.js';
import { useProjectStore } from '../../stores/projectStore.js';
import { useTaskStore, useTasksByArea } from '../../stores/taskStore.js';
import { useAppStore } from '../../stores/app-store.js';
import { TaskCard } from '../tasks/TaskCard.js';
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
import type { FlattenedTaskItem } from '../tasks/TaskList.js';
import styles from './AreaView.module.css';
import { RollingCount } from '../tasks/RollingCount.js';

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
}

function ProjectTile({
  project,
  nextTitle,
  open,
  percentage,
  areaId,
  onNavigate,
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
  const [collapsedParentIds, setCollapsedParentIds] = useState<Set<string>>(new Set());

  const handleToggleExpand = useCallback((taskId: string) => {
    setCollapsedParentIds((prev) => {
      const next = new Set(prev);
      if (next.has(taskId)) {
        next.delete(taskId);
      } else {
        next.add(taskId);
      }
      return next;
    });
  }, []);

  const activeLooseTasks = useMemo(() => {
    return looseTasks.filter((t) => (t.is_completed === 0 || isLingering(t.id)) && t.is_trashed === 0);
  }, [looseTasks, isLingering, lingerVersion]);

  const completedLooseTasks = useMemo(() => {
    return looseTasks
      .filter((t) => t.is_completed === 1 && !isLingering(t.id) && t.is_trashed === 0)
      .sort((a, b) => (b.completed_at || '').localeCompare(a.completed_at || '') || a.sort_order - b.sort_order);
  }, [looseTasks, isLingering, lingerVersion]);

  // Subtask hierarchy indexing
  const childrenByParentId = useMemo(() => {
    const map = new Map<string, Task[]>();
    for (const t of Object.values(tasksById)) {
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
    for (const t of Object.values(tasksById)) {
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

  // Flattened hierarchical active task tree
  const flattenedActiveItems: FlattenedTaskItem[] = useMemo(() => {
    const result: FlattenedTaskItem[] = [];

    const appendTree = (task: Task, depth: number) => {
      const stats = subtaskStats.get(task.id) || { completed: 0, total: 0 };
      const hasSubtasks = stats.total > 0;
      let isExpanded = !collapsedParentIds.has(task.id);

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
          (c) => (c.is_completed === 0 || isLingering(c.id)) && c.is_trashed === 0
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

    for (const root of activeLooseTasks) {
      appendTree(root, 0);
    }

    return result;
  }, [activeLooseTasks, subtaskStats, collapsedParentIds, childrenByParentId, isLingering, search]);

  const allRenderedActiveIds = useMemo(
    () => flattenedActiveItems.map((item) => item.task.id),
    [flattenedActiveItems]
  );

  // What each project tile says: how many tasks are open, how far it is, and what comes next
  const projectStats = useMemo(() => {
    const allTasks = Object.values(tasksById).filter((t) => t.is_trashed === 0);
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
      <div className={styles.container}>
        {/* Header */}
        <div className={styles.header}>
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
              />
            );
          })}

          <button
            type="button"
            className={styles.addTile}
            onClick={() => setIsCreateProjectOpen(true)}
            aria-label="Create Project"
          >
            <ProjectMenuIcon name="plus" />
          </button>
        </div>

        {/* Tasks Section (Directly at top level, no "Loose Tasks" header) */}
        <div className={styles.tasksSection}>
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
              {flattenedActiveItems.length > 0 && (
                <div className={styles.taskList} role="list">
                  {flattenedActiveItems.map((item) => (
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
                      />
                    </SearchCollapse>
                  ))}
                </div>
              )}

              {/* Collapsible Completed Section */}
              {showCompletedSection && (
                <div className={styles.completedSection}>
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
