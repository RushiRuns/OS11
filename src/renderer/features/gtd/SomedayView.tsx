import React, { useState, useMemo } from 'react';
import { SortableContext, verticalListSortingStrategy } from '@dnd-kit/sortable';
import type { Task } from '@shared/types/task.js';
import type { Project } from '@shared/types/index.js';
import { useSelectionStore } from '../../stores/selectionStore.js';
import { useSomedayTasks, useCompletedTasks, useTaskStore } from '../../stores/taskStore.js';
import { useProjectStore } from '../../stores/projectStore.js';
import { TaskCard } from '../tasks/TaskCard.js';
import { TaskContextMenu, type TaskContextMenuPosition } from '../tasks/TaskContextMenu.js';
import { EmptyState } from '../../components/EmptyState/EmptyState.js';
import { InlineTaskCreator } from '../tasks/InlineTaskCreator.js';
import { useCompletionLinger } from '../../hooks/useCompletionLinger.js';
import { useAppStore } from '../../stores/app-store.js';
import { formatDueLabel } from '../tasks/due-label.js';
import { toISODateOnly } from '@shared/utils/date.js';
import { useViewSearch } from '../../hooks/useViewSearch.js';
import { ViewSearch } from '../search/ViewSearch.js';
import { ViewSearchContext } from '../search/ViewSearchContext.js';
import { SearchCollapse } from '../search/SearchCollapse.js';
import styles from './SomedayView.module.css';
import { ListIcon } from '../projects/ProjectViewIcons.js';
import { ProjectMenuIcon } from '../projects/ProjectMenuIcons.js';
import { RollingCount } from '../tasks/RollingCount.js';
import { pinnedFirst } from '../../hooks/useFilteredTasks.js';
import { nestedList, subtasksByParent, type NestedRow } from '../tasks/nestedList.js';
import { useCollapsedTasksStore } from '../../stores/collapsedTasksStore.js';
import { shownTasks } from '@shared/utils/repeat-time.js';

/** The box that Someday has in the sidebar */
const BOX_ICON = (
  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <rect x="3" y="4" width="18" height="5" rx="1" />
    <path d="M5 9v10a1 1 0 0 0 1 1h12a1 1 0 0 0 1-1V9M10 13h4" />
  </svg>
);

function lastReviewed(project: Project): string {
  const label = project.reviewed_at && formatDueLabel(toISODateOnly(new Date(project.reviewed_at)))?.label;
  return `Last reviewed: ${label || 'never'}`;
}

interface SomedayViewProps {
  onSelectTask?: (task: Task | null) => void;
  selectedTaskId?: string | null;
}

export function SomedayView({
  onSelectTask,
  selectedTaskId,
}: SomedayViewProps): React.ReactElement {
  const rawTasks = useSomedayTasks();
  const { isExiting, withLingering, isLingering, markCompleted, lingerVersion } = useCompletionLinger();
  const tasks = pinnedFirst(withLingering(rawTasks));
  const completedTasks = useCompletedTasks('smart_someday');
  const visibleCompletedTasks = useMemo(
    () => completedTasks.filter((t) => !isLingering(t.id)),
    [completedTasks, isLingering, lingerVersion]
  );
  const allCompletedTaskIds = useMemo(
    () => visibleCompletedTasks.map((t) => t.id),
    [visibleCompletedTasks]
  );
  const [isCompletedOpen, setIsCompletedOpen] = useState(false);
  const [focusedTaskId, setFocusedTaskId] = useState<string | null>(null);
  const projectsById = useProjectStore((s) => s.projectsById);
  const updateProject = useProjectStore((s) => s.updateProject);
  const { toggleComplete, toggleStar, deleteTask, duplicateTask, updateTask } = useTaskStore();

  const [activeTab, setActiveTab] = useState<'tasks' | 'projects'>('tasks');
  const [contextMenuPos, setContextMenuPos] = useState<TaskContextMenuPosition | null>(null);
  const [contextMenuTask, setContextMenuTask] = useState<Task | null>(null);


  // Each listed task with its open subtasks under it
  const tasksById = useTaskStore((s) => s.tasksById);
  const collapsedIds = useCollapsedTasksStore((s) => s.collapsedIds);
  const toggleExpand = useCollapsedTasksStore((s) => s.toggle);
  const childrenByParentId = useMemo(() => subtasksByParent(shownTasks(tasksById ?? {})), [tasksById]);
  const tree = useMemo(
    () =>
      nestedList(
        tasks,
        childrenByParentId,
        // A subtask moved to Anytime on its own has left this list
        (sub) => sub.bucket !== 'anytime' && (sub.is_completed === 0 || isLingering(sub.id))
      ),
    [tasks, childrenByParentId, isLingering]
  );
  const unlisted = useMemo(() => {
    const listedIds = new Set(tasks.map((t) => t.id));
    return tree.below.filter((t) => !listedIds.has(t.id));
  }, [tree, tasks]);

  const searchTasks = useMemo(
    () => [...tasks, ...unlisted, ...visibleCompletedTasks],
    [tasks, unlisted, visibleCompletedTasks]
  );

  const handleOpenTaskDetail = (taskId: string) => {
    const target = searchTasks.find((t) => t.id === taskId);
    if (target && onSelectTask) {
      onSelectTask(target);
    }
  };

  const search = useViewSearch({
    tasks: searchTasks,
    viewKey: 'smart_someday',
    viewName: 'Someday / Maybe',
    enabled: activeTab === 'tasks',
    onOpenTaskDetail: handleOpenTaskDetail,
  });

  // A task found by its own name brings all its subtasks, one found by a subtask opens
  const isFound = (row: NestedRow) =>
    search.isRowVisible(row.task.id) ||
    Boolean(row.depth > 0 && search.results.get(row.task.parent_task_id!)?.isTitleMatch);
  const isExpanded = (task: Task) => {
    const found = search.isFiltering ? search.results.get(task.id) : undefined;
    return Boolean(found && !found.isTitleMatch && found.isMatch) || !collapsedIds.has(task.id);
  };
  const treeProps = (row: NestedRow) => ({
    depth: row.depth,
    hasSubtasks: row.hasSubtasks,
    isExpanded: row.isExpanded,
    subtaskCount: row.subtaskCount,
    onToggleExpand: toggleExpand,
    // Under its task the name is already in sight
    parentTitle:
      row.depth === 0 && row.task.parent_task_id ? tasksById?.[row.task.parent_task_id]?.title : undefined,
  });
  const rows = tree.tops.flatMap((top) => tree.block(top, isExpanded).rows);
  const foundIds = rows.filter(isFound).map((row) => row.task.id);

  const somedayProjects = useMemo(() => {
    return (Object.values(projectsById) as Project[]).filter(
      (p) => (p.is_someday === 1 || p.status === 'parked') && p.status !== 'archived'
    );
  }, [projectsById]);

  const handleUnparkProject = async (project: Project) => {
    await updateProject(project.id, { is_someday: 0, status: 'active' });
  };

  const handleOpenProject = (project: Project) => {
    useProjectStore.getState().setSelectedProjectId(project.id);
    useAppStore.getState().setActiveListId(`project:${project.id}`);
  };

  const viewName = activeTab === 'tasks' ? 'Tasks' : 'Projects';

  const switchView = () => {
    if (activeTab === 'tasks') search.close();
    useSelectionStore.getState().clearSelection();
    setActiveTab(activeTab === 'tasks' ? 'projects' : 'tasks');
  };

  const handleContextMenu = (e: React.MouseEvent, task: Task) => {
    e.preventDefault();
    e.stopPropagation();
    setContextMenuPos({ x: e.clientX, y: e.clientY });
    setContextMenuTask(task);
  };

  const handleCloseContextMenu = () => {
    setContextMenuPos(null);
    setContextMenuTask(null);
  };

  return (
    <ViewSearchContext.Provider value={search}>
      <div className={styles.container}>
        <header className={styles.header}>
          <div className={styles.titleArea}>
            <h1 className={styles.title}>Someday / Maybe</h1>
            <span className={styles.subtitle}>{activeTab === 'tasks' ? 'Parked tasks' : 'Parked projects'}</span>
          </div>

          <div className={styles.headerControls}>
            {activeTab === 'tasks' && (
              <ViewSearch searchState={search} onOpenDetail={handleOpenTaskDetail} />
            )}
            {/* One icon, as on a project. Last, so it does not move when search goes away */}
            <button
              type="button"
              className={styles.viewBtn}
              aria-label={`View switcher: currently ${viewName}`}
              title={`Current view: ${viewName}. Click to switch view`}
              onClick={switchView}
            >
              <span key={activeTab} className={styles.viewIcon}>
                {activeTab === 'tasks' ? <ListIcon size={16} /> : <ProjectMenuIcon name="folder" />}
              </span>
            </button>
          </div>
        </header>

        {activeTab === 'tasks' && <InlineTaskCreator defaultBucket="someday" />}

        <div className={styles.scrollArea}>
          {activeTab === 'tasks' ? (
            search.isFiltering && search.matchCount === 0 ? (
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
                  in Someday / Maybe
                </div>
              </div>
            ) : tasks.length === 0 && visibleCompletedTasks.length === 0 ? (
              <EmptyState
                icon={BOX_ICON}
                title="No someday tasks"
                description="Park ideas, aspirational goals, or deferred tasks here until you are ready to review them."
              />
            ) : (
              <>
                {tasks.length > 0 && (
                  <SortableContext
                    items={rows.map((row) => row.task.id)}
                    strategy={verticalListSortingStrategy}
                  >
                    <div className={styles.taskList}>
                      {rows.map((row) => {
                        const { task } = row;
                        return (
                        <SearchCollapse key={task.id} collapsed={!isFound(row)}>
                          <TaskCard
                            key={task.id}
                            task={task}
                            {...treeProps(row)}
                            isSelected={task.id === selectedTaskId || task.id === focusedTaskId}
                            allTaskIds={foundIds}
                            onSelect={() => setFocusedTaskId(task.id)}
                            onOpenDetail={() => onSelectTask?.(task)}
                            onToggleComplete={() => {
                              markCompleted(task.id, task);
                              toggleComplete(task.id);
                            }}
                            onToggleStar={() => toggleStar(task.id)}
                            onDelete={() => deleteTask(task.id)}
                            onDuplicate={() => duplicateTask(task.id)}
                            onContextMenu={(e) => handleContextMenu(e, task)}
                            disableDrag={search.isFiltering}
                            exiting={isExiting(task.id)}
                          />
                        </SearchCollapse>
                        );
                      })}
                    </div>
                  </SortableContext>
                )}

                {/* Collapsible Completed Section */}
                {visibleCompletedTasks.length > 0 &&
                  (!search.isFiltering || visibleCompletedTasks.some((t) => search.isRowVisible(t.id))) &&
                  (() => {
                    const hasCompletedMatches = visibleCompletedTasks.some((t) => search.isRowVisible(t.id));
                    const completedMatchingCount = search.isFiltering
                      ? visibleCompletedTasks.filter((t) => search.isRowVisible(t.id)).length
                      : visibleCompletedTasks.length;
                    const isSectionOpen = search.groupOpen('completed', isCompletedOpen, hasCompletedMatches);

                    return (
                      <div className={styles.completedSection}>
                        <div
                          className={styles.completedHeader}
                          role="button"
                          tabIndex={0}
                          aria-expanded={isSectionOpen}
                          aria-label={`Completed tasks (${completedMatchingCount})`}
                          onClick={() => {
                            if (search.isFiltering) {
                              search.setGroupOverride('completed', !isSectionOpen);
                            } else {
                              setIsCompletedOpen((prev) => !prev);
                            }
                          }}
                          onKeyDown={(e) => {
                            if (e.key === 'Enter' || e.key === ' ') {
                              e.preventDefault();
                              if (search.isFiltering) {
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
                          <span>Completed (<RollingCount value={completedMatchingCount} />)</span>
                        </div>

                        {isSectionOpen && (
                          <div className={styles.completedList} role="list" aria-label="Completed tasks">
                            {visibleCompletedTasks.map((task) => (
                              <SearchCollapse key={task.id} collapsed={!search.isRowVisible(task.id)}>
                                <TaskCard
                                  key={task.id}
                                  task={task}
                                  isSelected={task.id === selectedTaskId || task.id === focusedTaskId}
                                  allTaskIds={allCompletedTaskIds}
                                  onSelect={() => setFocusedTaskId(task.id)}
                                  onOpenDetail={() => onSelectTask?.(task)}
                                  onToggleComplete={() => toggleComplete(task.id)}
                                  onToggleStar={() => toggleStar(task.id)}
                                  onDelete={() => deleteTask(task.id)}
                                  onDuplicate={() => duplicateTask(task.id)}
                                  onContextMenu={(e) => handleContextMenu(e, task)}
                                  disableDrag={true}
                                />
                              </SearchCollapse>
                            ))}
                          </div>
                        )}
                      </div>
                    );
                  })()}
              </>
            )
          ) : somedayProjects.length === 0 ? (
            <EmptyState
              icon={BOX_ICON}
              title="No parked projects"
              description="Projects marked as Someday are paused and hidden from active sidebar counts."
            />
          ) : (
            somedayProjects.map((project) => (
              <div key={project.id} className={styles.projectRow}>
                <button type="button" className={styles.projectOpen} onClick={() => handleOpenProject(project)}>
                  <span className={styles.projectIcon} aria-hidden="true">
                    {project.icon || BOX_ICON}
                  </span>
                  <span className={styles.projectText}>
                    <span className={styles.projectName}>{project.name}</span>
                    <span className={styles.projectMeta}>{lastReviewed(project)}</span>
                  </span>
                </button>
                <button type="button" className={styles.makeActive} onClick={() => handleUnparkProject(project)}>
                  Make active
                </button>
              </div>
            ))
          )}
        </div>

        {contextMenuPos && contextMenuTask && (
          <TaskContextMenu
            task={contextMenuTask}
            position={contextMenuPos}
            onClose={handleCloseContextMenu}
            onToggleComplete={(id) => {
              const t = tasks.find((x) => x.id === id) ?? unlisted.find((x) => x.id === id);
              if (t && t.is_completed === 0) markCompleted(id, t);
              toggleComplete(id);
            }}
            onToggleStar={(id) => toggleStar(id)}
            onSetPriority={(id, priority) => updateTask({ id, priority })}
            onSetDueDate={(id, date, time, allDay) =>
              updateTask({
                id,
                due_date: date,
                due_time: time,
                all_day: allDay ? 1 : 0,
              })
            }
            onDelete={(id) => deleteTask(id)}
            onDuplicate={(id) => duplicateTask(id)}
            onOpenDetail={(task) => {
              onSelectTask?.(task);
              handleCloseContextMenu();
            }}
            onMoveToList={async (id, listId) => {
              await updateTask({ id, list_id: listId, bucket: null });
              handleCloseContextMenu();
            }}
            onMoveTo={async (id, dest) => {
              await updateTask({ id, ...dest, bucket: null });
              handleCloseContextMenu();
            }}
          />
        )}
      </div>
    </ViewSearchContext.Provider>
  );
}

export default SomedayView;
