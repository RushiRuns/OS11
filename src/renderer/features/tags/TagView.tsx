import React, { useState, useEffect, useCallback, useMemo } from 'react';
import { useTagStore } from '../../stores/tagStore.js';
import { useSelectionStore } from '../../stores/selectionStore.js';
import { useTaskStore } from '../../stores/taskStore.js';
import { useCompletionLinger } from '../../hooks/useCompletionLinger.js';
import { TaskCard } from '../tasks/TaskCard.js';
import { pinnedFirst } from '../../hooks/useFilteredTasks.js';
import { TaskContextMenu, type TaskContextMenuPosition } from '../tasks/TaskContextMenu.js';
import { ipc } from '../../services/ipc.js';
import { IPC } from '@shared/ipc-channels.js';
import type { Task, UpdateTaskPayload } from '@shared/types/task.js';
import { EmptyState } from '../../components/EmptyState/EmptyState.js';
import { useViewSearch } from '../../hooks/useViewSearch.js';
import { ViewSearch } from '../search/ViewSearch.js';
import { ViewSearchContext } from '../search/ViewSearchContext.js';
import { SearchCollapse } from '../search/SearchCollapse.js';
import { InlineTaskCreator } from '../tasks/InlineTaskCreator.js';
import { useProjectStore } from '../../stores/projectStore.js';
import { useAreaStore } from '../../stores/areaStore.js';
import { useListStore } from '../../stores/listStore.js';
import { useToday } from '../../hooks/useToday.js';
import { useAppStore } from '../../stores/app-store.js';
import { DropdownMenu, type DropdownMenuItemConfig } from '../../components/primitives/DropdownMenu/DropdownMenu.js';
import { ProjectMenuIcon } from '../projects/ProjectMenuIcons.js';
import { TagEditModal } from './TagEditModal.js';
import styles from './TagView.module.css';
import { isWaitingForRepeatTime } from '@shared/utils/repeat-time.js';

export interface TagViewProps {
  tagId: string;
  onSelectTask?: (task: Task) => void;
  selectedTaskId?: string;
}

export function TagView({
  tagId,
  onSelectTask,
  selectedTaskId,
}: TagViewProps): React.ReactElement {
  const { tagsById, loadTags } = useTagStore();
  const { toggleComplete, toggleStar, updateTask, deleteTask, duplicateTask, tasksById } =
    useTaskStore();
  const projectsById = useProjectStore((state) => state.projectsById);
  const areasById = useAreaStore((state) => state.areasById);
  const listsById = useListStore((state) => state.listsById);
  const today = useToday();
  const [tasks, setTasks] = useState<Task[]>([]);
  const { isLingering, isExiting, lingerVersion } = useCompletionLinger(tasks);
  const [tab, setTab] = useState<'open' | 'completed'>('open');
  const [focusedTaskId, setFocusedTaskId] = useState<string | null>(null);
  const [isLoading, setIsLoading] = useState(true);

  const activeTasks = useMemo(
    () => pinnedFirst(tasks.filter((t) => (t.is_completed === 0 || isLingering(t.id)) && t.is_trashed === 0)),
    [tasks, isLingering, lingerVersion]
  );

  const completedTasks = useMemo(
    () => tasks.filter((t) => t.is_completed === 1 && !isLingering(t.id) && t.is_trashed === 0),
    [tasks, isLingering, lingerVersion]
  );

  // Context menu state
  const [contextMenuTask, setContextMenuTask] = useState<Task | null>(null);
  const [contextMenuPos, setContextMenuPos] = useState<TaskContextMenuPosition | null>(null);

  const currentTag = tagsById[tagId];
  const [isEditingTag, setIsEditingTag] = useState(false);

  // The same two things as the tag's right-click menu in the sidebar
  const tagMenuItems: (DropdownMenuItemConfig | 'separator')[] = [
    { id: 'edit-tag', label: 'Edit tag', icon: <ProjectMenuIcon name="edit" />, onClick: () => setIsEditingTag(true) },
    'separator',
    {
      id: 'delete-tag',
      label: 'Delete tag',
      icon: <ProjectMenuIcon name="trash" />,
      danger: true,
      onClick: async () => {
        if (!currentTag) return;
        if (!window.confirm(`Delete tag #${currentTag.name}? It will be removed from all tasks.`)) return;
        useAppStore.getState().setActiveListId('smart_my_day');
        await useTagStore.getState().deleteTag(currentTag.id);
      },
    },
  ];

  const fetchTasksForTag = useCallback(async () => {
    try {
      const result = await ipc.invoke<Task[]>(IPC.TAGS.GET_TASKS_FOR_TAG, tagId);
      // A repeating task with a time joins the list when that time comes
      setTasks((result || []).filter((t) => !isWaitingForRepeatTime(t)));
    } catch (err) {
      console.error('Failed to fetch tasks for tag:', err);
    } finally {
      setIsLoading(false);
    }
  }, [tagId]);

  // "Loading" only for another tag, so that a change does not blank the list
  useEffect(() => {
    setIsLoading(true);
    setTab('open');
    loadTags();
  }, [tagId, loadTags]);

  // Read again when a task changes elsewhere, such as in the task details
  useEffect(() => {
    fetchTasksForTag();
  }, [fetchTasksForTag, tasksById]);

  const handleContextMenu = (e: React.MouseEvent, task: Task) => {
    e.preventDefault();
    setContextMenuTask(task);
    setContextMenuPos({ x: e.clientX, y: e.clientY });
  };

  /** A completed task is not in the store until it is put there, and the store changes only what it holds */
  const keepInStore = (taskId: string) => {
    const task = tasks.find((t) => t.id === taskId);
    if (task && !useTaskStore.getState().tasksById[taskId]) {
      useTaskStore.setState((state) => ({ tasksById: { ...state.tasksById, [taskId]: task } }));
    }
  };

  const handleToggleComplete = async (taskId: string) => {
    keepInStore(taskId);
    await toggleComplete(taskId);
    fetchTasksForTag();
  };

  const handleToggleStar = async (taskId: string) => {
    keepInStore(taskId);
    await toggleStar(taskId);
    fetchTasksForTag();
  };

  const handleUpdateTitle = async (taskId: string, newTitle: string) => {
    keepInStore(taskId);
    await updateTask({ id: taskId, title: newTitle });
    fetchTasksForTag();
  };

  // The menu's due date and priority
  const handleMenuChange = async (changes: UpdateTaskPayload) => {
    keepInStore(changes.id);
    await updateTask(changes);
    fetchTasksForTag();
  };

  const handleDelete = async (taskId: string) => {
    keepInStore(taskId);
    await deleteTask(taskId);
    fetchTasksForTag();
  };

  const handleDuplicate = async (taskId: string) => {
    keepInStore(taskId);
    await duplicateTask(taskId);
    fetchTasksForTag();
  };

  const searchTasks = useMemo(
    () => [...activeTasks, ...completedTasks],
    [activeTasks, completedTasks]
  );

  const handleOpenTaskDetail = useCallback(
    (taskId: string) => {
      const target = tasks.find((t) => t.id === taskId);
      if (target && onSelectTask) {
        onSelectTask(target);
      }
    },
    [tasks, onSelectTask]
  );

  const tagName = currentTag?.name ? `#${currentTag.name}` : '#Tag';

  const search = useViewSearch({
    tasks: searchTasks,
    viewKey: `tag:${tagId}`,
    viewName: tagName,
    onOpenTaskDetail: handleOpenTaskDetail,
  });

  // A search looks through open and completed tasks alike
  const shownTasks = search.isFiltering
    ? searchTasks
    : tab === 'open'
      ? activeTasks
      : completedTasks;
  const shownTaskIds = shownTasks.map((t) => t.id);

  /** The area, and the project or else the list the task is in */
  const placeOf = (task: Task): { area: string | null; list: string | null } => {
    const project = task.project_id ? projectsById[task.project_id] : undefined;
    const areaId = task.area_id ?? project?.area_id;
    const ownList =
      task.list_id && task.list_id !== 'list_inbox' ? listsById[task.list_id]?.name : undefined;
    let list: string | null = project?.name ?? ownList ?? null;
    if (!list) {
      if (task.my_day_date === today) list = 'My Day';
      else if (task.bucket === 'anytime') list = 'Anytime';
      else if (task.bucket === 'someday') list = 'Someday';
      else if (task.list_id === 'list_inbox' && !areaId && !task.due_date && !task.waiting_since)
        list = 'Inbox';
    }
    return { area: (areaId ? areasById[areaId]?.name : undefined) ?? null, list };
  };

  return (
    <ViewSearchContext.Provider value={search}>
      <div className={styles.tagViewContainer}>
        <header className={styles.header}>
          <div className={styles.titleArea}>
            <h1 className={styles.title}>
              {/* The colour is the tag's own, saved with it */}
              <span className={styles.hash} style={{ color: currentTag?.color ?? 'var(--tag-gray)' }}>
                #
              </span>
              {currentTag?.name ?? 'Tag'}
            </h1>
            <div className={styles.tabs} role="tablist" aria-label="Show tasks">
              {(
                [
                  ['open', 'Open', activeTasks.length],
                  ['completed', 'Completed', completedTasks.length],
                ] as const
              ).map(([id, label, count]) => (
                <button
                  key={id}
                  type="button"
                  role="tab"
                  className={styles.tab}
                  aria-selected={tab === id}
                  onClick={() => {
                    // Rows that leave the screen must not stay picked
                    useSelectionStore.getState().clearSelection();
                    setTab(id);
                  }}
                >
                  {label} <span className={styles.tabCount}>{count}</span>
                </button>
              ))}
            </div>
          </div>
          <div className={styles.headerControls}>
            <ViewSearch searchState={search} onOpenDetail={handleOpenTaskDetail} />
            <DropdownMenu
              trigger={
                <button type="button" className={styles.menuBtn} aria-label="Tag options">
                  <svg width="19" height="19" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                    <circle cx="12" cy="12" r="1" />
                    <circle cx="19" cy="12" r="1" />
                    <circle cx="5" cy="12" r="1" />
                  </svg>
                </button>
              }
              items={tagMenuItems}
              align="end"
            />
          </div>
        </header>
        {isEditingTag && currentTag && (
          <TagEditModal open onOpenChange={setIsEditingTag} tagToEdit={currentTag} />
        )}

        <div className={styles.scrollArea}>
          <InlineTaskCreator defaultTagId={tagId} onTaskCreated={() => fetchTasksForTag()} />
          {isLoading ? (
            <div className={styles.emptyState}>
              <span className={styles.emptyText}>Loading tasks...</span>
            </div>
          ) : activeTasks.length === 0 && completedTasks.length === 0 ? (
            <div className={styles.emptyState}>
              <EmptyState
                icon="#"
                title="No tasks yet"
                description={`No tasks tagged with #${currentTag?.name ?? 'this tag'}`}
              />
            </div>
          ) : search.isFiltering && search.matchCount === 0 ? (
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
                in #{currentTag?.name ?? 'tag'}
              </div>
            </div>
          ) : shownTasks.length === 0 ? (
            <div className={styles.emptyState}>
              <span className={styles.emptyText}>
                {tab === 'open' ? 'No open tasks' : 'No completed tasks'}
              </span>
            </div>
          ) : (
            <>
              <div className={styles.columnHead} aria-hidden="true">
                <span className={styles.headTask}>Task</span>
                <span className={styles.headPlace}>Area</span>
                <span className={styles.headPlace}>List</span>
                <span className={styles.headDue}>Due date</span>
              </div>
              <div className={styles.rows} role="list" aria-label={`Tasks tagged ${tagName}`}>
                {shownTasks.map((task) => (
                  <SearchCollapse key={task.id} collapsed={!search.isRowVisible(task.id)}>
                    <TaskCard
                      task={task}
                      columns={placeOf(task)}
                      hiddenTagId={tagId}
                      isSelected={task.id === selectedTaskId || task.id === focusedTaskId}
                      allTaskIds={shownTaskIds}
                      onSelect={(t) => setFocusedTaskId(t.id)}
                      onOpenDetail={onSelectTask}
                      onToggleComplete={handleToggleComplete}
                      onToggleStar={handleToggleStar}
                      onUpdateTitle={handleUpdateTitle}
                      onDelete={handleDelete}
                      onDuplicate={handleDuplicate}
                      onContextMenu={handleContextMenu}
                      exiting={isExiting(task.id)}
                    />
                  </SearchCollapse>
                ))}
              </div>
            </>
          )}
        </div>

      {contextMenuTask && (
        <TaskContextMenu
          task={contextMenuTask}
          position={contextMenuPos}
          onClose={() => {
            setContextMenuTask(null);
            setContextMenuPos(null);
          }}
          onToggleComplete={handleToggleComplete}
          onToggleStar={handleToggleStar}
          onDelete={handleDelete}
          onDuplicate={handleDuplicate}
          onOpenDetail={onSelectTask}
          onSetPriority={(id, priority) => handleMenuChange({ id, priority })}
          onSetDueDate={(id, date, time, allDay) =>
            handleMenuChange({ id, due_date: date, due_time: time, all_day: allDay ? 1 : 0 })
          }
        />
      )}
    </div>
  </ViewSearchContext.Provider>
  );
}

export default TagView;
