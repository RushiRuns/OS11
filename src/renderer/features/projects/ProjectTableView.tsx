import React, { useState, useMemo, useRef, useEffect } from 'react';
import ReactDOM from 'react-dom';
import type { Project, Section, Task } from '@shared/types/index.js';
import { capitalizeFirstLetter } from '@shared/utils/index.js';
import { toISODateOnly } from '@shared/utils/date.js';
import { useTaskStore } from '../../stores/taskStore.js';
import { useTagStore } from '../../stores/tagStore.js';
import { pickOnClick, useSelectionStore } from '../../stores/selectionStore.js';
import { Checkbox } from '../../components/Checkbox/Checkbox.js';
import { TaskContextMenu, type TaskContextMenuPosition } from '../tasks/TaskContextMenu.js';
import { EmptyState } from '../../components/EmptyState/EmptyState.js';
import { InlineTaskCreator } from '../tasks/InlineTaskCreator.js';
import { CardGlyph } from '../tasks/card-glyphs.js';
import { formatDueLabel } from '../tasks/due-label.js';
import { DatePicker } from '../../components/DatePicker/DatePicker.js';
import styles from './ProjectTableView.module.css';
import menuStyles from '../lists/ListContextMenu.module.css';

interface ProjectTableViewProps {
  project: Project;
  sections: Section[];
  tasks: Task[];
  onSelectTask: (task: Task) => void;
  selectedTaskId?: string | null;
}

type ColumnKey =
  | 'status'
  | 'title'
  | 'due_date'
  | 'priority'
  | 'tags'
  | 'estimated_minutes'
  | 'section'
  | 'assignee';

interface ColumnDef {
  key: ColumnKey;
  label: string;
  defaultWidth: number;
}

const ALL_COLUMNS: ColumnDef[] = [
  { key: 'status', label: 'Status', defaultWidth: 60 },
  { key: 'title', label: 'Title', defaultWidth: 230 },
  { key: 'due_date', label: 'Due date', defaultWidth: 145 },
  { key: 'priority', label: 'Priority', defaultWidth: 110 },
  { key: 'tags', label: 'Tags', defaultWidth: 150 },
  { key: 'estimated_minutes', label: 'Est. time', defaultWidth: 90 },
  { key: 'section', label: 'Section', defaultWidth: 130 },
  { key: 'assignee', label: 'Assignee', defaultWidth: 110 },
];

const PRIORITY_NAMES: Record<number, string> = {
  1: 'Low',
  2: 'Medium',
  3: 'High',
  4: 'Critical',
};

/** The tasks of the table in the order shown, for a Shift click. */
const rowIds = (row: Element): string[] =>
  Array.from(row.parentElement?.children ?? [])
    .map((each) => (each as HTMLElement).dataset.taskRow ?? '')
    .filter(Boolean);

export function ProjectTableView({
  project,
  sections,
  tasks,
  onSelectTask,
  selectedTaskId,
}: ProjectTableViewProps): React.ReactElement {
  const {
    updateTask,
    toggleComplete,
    toggleStar,
    deleteTask,
    duplicateTask,
    makeSubtask,
  } = useTaskStore();
  const { getTagsForTask, loadTagsForTask } = useTagStore();

  const [visibleColumns, setVisibleColumns] = useState<Record<ColumnKey, boolean>>({
    status: true,
    title: true,
    due_date: true,
    priority: true,
    tags: true,
    estimated_minutes: true,
    section: true,
    assignee: true,
  });

  const [columnWidths, setColumnWidths] = useState<Record<ColumnKey, number>>({
    status: 34,
    title: 0,
    due_date: 132,
    priority: 104,
    tags: 128,
    estimated_minutes: 82,
    section: 108,
    assignee: 80,
  });

  const [sortKey, setSortKey] = useState<ColumnKey | null>(null);
  const pickedIds = useSelectionStore((state) => state.selectedIds);
  const [sortOrder, setSortOrder] = useState<'asc' | 'desc'>('asc');
  const [isColumnPickerOpen, setIsColumnPickerOpen] = useState(false);
  const [pickerPos, setPickerPos] = useState<{ x: number; y: number } | null>(null);
  const [activeResizingKey, setActiveResizingKey] = useState<ColumnKey | null>(null);

  const pickerBtnRef = useRef<HTMLButtonElement>(null);

  // "Columns" goes in the project header, which is on screen by the time this is
  const [toolSlot, setToolSlot] = useState<HTMLElement | null>(null);
  useEffect(() => {
    setToolSlot(document.getElementById('project-view-tools'));
  }, []);
  const pickerDropdownRef = useRef<HTMLDivElement>(null);

  // Context menu state
  const [contextMenuTask, setContextMenuTask] = useState<Task | null>(null);
  const [contextMenuPos, setContextMenuPos] = useState<TaskContextMenuPosition | null>(null);
  const [dateFor, setDateFor] = useState<{ task: Task; x: number; y: number; from: HTMLElement } | null>(null);

  const sectionMap = useMemo(() => new Map(sections.map((s) => [s.id, s.name])), [sections]);

  // Load tags for active tasks
  useEffect(() => {
    for (const t of tasks) {
      loadTagsForTask(t.id);
    }
  }, [tasks, loadTagsForTask]);

  // Column picker click-outside and Escape listener
  useEffect(() => {
    if (!isColumnPickerOpen) return;

    const handlePointerDown = (e: MouseEvent) => {
      const target = e.target as Node;
      if (
        pickerDropdownRef.current?.contains(target) ||
        pickerBtnRef.current?.contains(target)
      ) {
        return;
      }
      setIsColumnPickerOpen(false);
    };

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setIsColumnPickerOpen(false);
      }
    };

    document.addEventListener('pointerdown', handlePointerDown);
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('pointerdown', handlePointerDown);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [isColumnPickerOpen]);

  // Column picker toggle
  const handleToggleColumnPicker = () => {
    if (isColumnPickerOpen) {
      setIsColumnPickerOpen(false);
      return;
    }

    if (pickerBtnRef.current) {
      const rect = pickerBtnRef.current.getBoundingClientRect();
      const width = 170;
      const x = Math.min(rect.right - width, window.innerWidth - width - 8);
      const y = rect.bottom + 4;
      setPickerPos({ x: Math.max(8, x), y });
      setIsColumnPickerOpen(true);
    }
  };

  // Column resizing handler
  const handleResizeStart = (e: React.MouseEvent, key: ColumnKey) => {
    e.stopPropagation();
    e.preventDefault();
    setActiveResizingKey(key);
    const startX = e.clientX;
    const startWidth = e.currentTarget.parentElement?.offsetWidth || columnWidths[key];

    const handleMouseMove = (moveEvent: MouseEvent) => {
      const delta = moveEvent.clientX - startX;
      setColumnWidths((prev) => ({
        ...prev,
        [key]: Math.max(50, startWidth + delta),
      }));
    };

    const handleMouseUp = () => {
      setActiveResizingKey(null);
      window.removeEventListener('mousemove', handleMouseMove);
      window.removeEventListener('mouseup', handleMouseUp);
    };

    window.addEventListener('mousemove', handleMouseMove);
    window.addEventListener('mouseup', handleMouseUp);
  };

  // Sort click
  const handleSort = (key: ColumnKey) => {
    if (sortKey === key) {
      if (sortOrder === 'asc') {
        setSortOrder('desc');
      } else {
        setSortKey(null);
        setSortOrder('asc');
      }
    } else {
      setSortKey(key);
      setSortOrder('asc');
    }
  };

  // Sorted tasks
  const sortedTasks = useMemo(() => {
    const list = tasks.filter((t) => t.is_trashed === 0);
    if (!sortKey) return list;

    return [...list].sort((a, b) => {
      let res = 0;
      if (sortKey === 'title') {
        res = a.title.localeCompare(b.title);
      } else if (sortKey === 'due_date') {
        res = (a.due_date || '').localeCompare(b.due_date || '');
      } else if (sortKey === 'priority') {
        res = a.priority - b.priority;
      } else if (sortKey === 'status') {
        res = a.is_completed - b.is_completed;
      } else if (sortKey === 'estimated_minutes') {
        res = (a.estimated_minutes || 0) - (b.estimated_minutes || 0);
      } else if (sortKey === 'section') {
        const sA = a.section_id ? (sectionMap.get(a.section_id) || '') : '';
        const sB = b.section_id ? (sectionMap.get(b.section_id) || '') : '';
        res = sA.localeCompare(sB);
      }
      return sortOrder === 'asc' ? res : -res;
    });
  }, [tasks, sortKey, sortOrder, sectionMap]);

  return (
    <div className={styles.tableContainer}>
      <InlineTaskCreator defaultProjectId={project.id} />

      {/* "Columns", shown in the project header */}
      {toolSlot &&
        ReactDOM.createPortal(
          <button
            ref={pickerBtnRef}
            type="button"
            className={styles.columnsBtn}
            onClick={handleToggleColumnPicker}
            aria-label="Customize columns"
            title="Columns"
          >
            <svg
              width="19"
              height="19"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="1.7"
              strokeLinecap="round"
              strokeLinejoin="round"
              aria-hidden="true"
            >
              <rect x="3" y="4" width="18" height="16" rx="2" />
              <path d="M9 4v16M15 4v16" />
            </svg>
          </button>,
          toolSlot
        )}

      {/* Column Picker Portal */}
      {isColumnPickerOpen &&
        pickerPos &&
        ReactDOM.createPortal(
          <>
            <div
              className={menuStyles.overlay}
              onClick={() => setIsColumnPickerOpen(false)}
            />
            <div
              ref={pickerDropdownRef}
              className={styles.columnPickerPopover}
              style={{
                left: pickerPos.x,
                top: pickerPos.y,
              }}
              role="dialog"
              aria-label="Column visibility settings"
            >
              {ALL_COLUMNS.map((col) => (
                <label key={col.key} className={styles.columnPickerItem}>
                  <input
                    type="checkbox"
                    checked={visibleColumns[col.key]}
                    onChange={(e) =>
                      setVisibleColumns((prev) => ({
                        ...prev,
                        [col.key]: e.target.checked,
                      }))
                    }
                  />
                  <span>{col.label}</span>
                </label>
              ))}
            </div>
          </>,
          document.body
        )}

      {/* Table Scroll Wrapper */}
      <div className={styles.scrollWrap}>
        <table className={styles.table}>
          <thead>
            <tr>
              {ALL_COLUMNS.map((col) => {
                if (!visibleColumns[col.key]) return null;
                const isSorted = sortKey === col.key;

                return (
                  <th
                    key={col.key}
                    className={styles.th}
                    style={{ width: columnWidths[col.key] || undefined }}
                  >
                    <div
                      className={styles.thContent}
                      onClick={() => handleSort(col.key)}
                      title={`Sort by ${col.label}`}
                    >
                      <span className={col.key === 'status' ? styles.hiddenLabel : undefined}>
                        {col.label}
                      </span>
                      {isSorted && (
                        <svg
                          className={styles.sortArrow}
                          width="11"
                          height="11"
                          viewBox="0 0 24 24"
                          fill="none"
                          stroke="currentColor"
                          strokeWidth="2.4"
                          strokeLinecap="round"
                          strokeLinejoin="round"
                          aria-hidden="true"
                        >
                          <polyline points={sortOrder === 'asc' ? '6 15 12 9 18 15' : '6 9 12 15 18 9'} />
                        </svg>
                      )}
                    </div>
                    <div
                      className={`${styles.resizer} ${
                        activeResizingKey === col.key ? styles.resizerActive : ''
                      }`}
                      onMouseDown={(e) => handleResizeStart(e, col.key)}
                      title="Drag to resize column"
                    />
                  </th>
                );
              })}
            </tr>
          </thead>
          <tbody>
            {sortedTasks.map((task) => {
              const isSelected = selectedTaskId === task.id;
              const isCompleted = task.is_completed === 1;
              const tags = getTagsForTask(task.id);
              const due = formatDueLabel(task.due_date, task.due_time, task.all_day);
              const overdue = Boolean(due?.isOverdue) && !isCompleted;
              const sectionName = task.section_id ? sectionMap.get(task.section_id) : undefined;

              return (
                <tr
                  key={task.id}
                  className={`${styles.tr} ${isSelected || pickedIds.has(task.id) ? styles.trSelected : ''} ${
                    isCompleted ? styles.trCompleted : ''
                  }`}
                  // A picking click must not open a cell's list or mark text on the way
                  onMouseDownCapture={(e) => {
                    if (e.ctrlKey || e.metaKey || e.shiftKey) e.preventDefault();
                  }}
                  // Ctrl or Shift picks the row from any cell, before the cell's own control gets the click
                  onClickCapture={(e) => {
                    if (!e.ctrlKey && !e.metaKey && !e.shiftKey) return;
                    e.preventDefault();
                    pickOnClick(e, task.id, rowIds(e.currentTarget));
                  }}
                  onClick={(e) => {
                    if (!pickOnClick(e, task.id, rowIds(e.currentTarget))) onSelectTask(task);
                  }}
                  data-task-row={task.id}
                  onContextMenu={(e) => {
                    e.preventDefault();
                    setContextMenuTask(task);
                    setContextMenuPos({ x: e.clientX, y: e.clientY });
                  }}
                  tabIndex={0}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') onSelectTask(task);
                  }}
                >
                  {/* Status Checkbox */}
                  {visibleColumns.status && (
                    <td
                      className={styles.tdCheck}
                      onClick={(e) => e.stopPropagation()}
                    >
                      <div className={styles.checkboxWrap}>
                        <Checkbox
                          checked={isCompleted}
                          onChange={() => toggleComplete(task.id)}
                          ariaLabel={`Mark "${task.title}" as ${isCompleted ? 'incomplete' : 'complete'}`}
                          shape="circle"
                          size={16}
                        />
                      </div>
                    </td>
                  )}

                  {/* Title (inline editable) */}
                  {visibleColumns.title && (
                    <td className={styles.td}>
                      <input
                        type="text"
                        className={`${styles.inlineInput} ${
                          isCompleted ? styles.titleCompleted : ''
                        }`}
                        defaultValue={capitalizeFirstLetter(task.title)}
                        onBlur={(e) => {
                          const val = e.target.value.trim();
                          if (val && val !== task.title) {
                            updateTask({ id: task.id, title: val });
                          }
                        }}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter') (e.target as HTMLInputElement).blur();
                        }}
                        onClick={(e) => e.stopPropagation()}
                      />
                    </td>
                  )}

                  {/* Due Date */}
                  {visibleColumns.due_date && (
                    <td className={styles.td} onClick={(e) => e.stopPropagation()}>
                      <button
                        type="button"
                        className={styles.dateBtn}
                        onKeyDown={(e) => {
                          // Enter and Space open the picker, not the task's details too
                          if (e.key === 'Enter' || e.key === ' ') e.stopPropagation();
                        }}
                        aria-label={`Due date: ${due ? due.label : 'none'}`}
                        title={overdue ? 'Overdue' : 'Set due date'}
                        onClick={(e) => {
                          const cell = e.currentTarget.getBoundingClientRect();
                          setDateFor({ task, x: cell.left, y: cell.bottom + 4, from: e.currentTarget });
                        }}
                      >
                        <span className={overdue ? styles.overdue : undefined}>
                          {due ? due.label : <span className={styles.none}>—</span>}
                        </span>
                      </button>
                    </td>
                  )}

                  {/* Priority Pill Select */}
                  {visibleColumns.priority && (
                    <td className={styles.td} onClick={(e) => e.stopPropagation()}>
                      <div className={styles.field}>
                        <select
                          className={styles.fieldInput}
                          value={task.priority}
                          onChange={(e) =>
                            updateTask({ id: task.id, priority: Number(e.target.value) })
                          }
                          aria-label="Task priority"
                          title="Change priority"
                        >
                          <option value="0">None</option>
                          <option value="1">Low</option>
                          <option value="2">Medium</option>
                          <option value="3">High</option>
                          <option value="4">Critical</option>
                        </select>
                        <span className={styles.fieldText}>
                          {task.priority > 0 ? (
                            <span className={styles.priority}>
                              <span className={styles[`priorityFlag${task.priority}`]}>
                                <CardGlyph name="flag" />
                              </span>
                              {PRIORITY_NAMES[task.priority]}
                            </span>
                          ) : (
                            <span className={styles.none}>—</span>
                          )}
                        </span>
                      </div>
                    </td>
                  )}

                  {/* Tags */}
                  {visibleColumns.tags && (
                    <td className={styles.td}>
                      <div className={styles.tagsWrap}>
                        {tags.length > 0 ? (
                          tags.map((tg) => (
                            <span key={tg.id} className={styles.tag} title={tg.name}>
                              {/* The colour is the tag's own, saved with it */}
                              <span className={styles.tagHash} style={{ color: tg.color ?? 'var(--tag-gray)' }}>
                                #
                              </span>
                              {tg.name}
                            </span>
                          ))
                        ) : (
                          <span className={styles.none}>—</span>
                        )}
                      </div>
                    </td>
                  )}

                  {/* Estimated Minutes */}
                  {visibleColumns.estimated_minutes && (
                    <td className={styles.td} onClick={(e) => e.stopPropagation()}>
                      <div className={styles.field}>
                        <input
                          type="number"
                          min="0"
                          className={styles.fieldInput}
                          defaultValue={task.estimated_minutes ?? ''}
                          title="Estimated minutes"
                          aria-label="Estimated minutes"
                          onBlur={(e) => {
                            const val = e.target.value ? Number(e.target.value) : null;
                            if (val !== task.estimated_minutes) {
                              updateTask({ id: task.id, estimated_minutes: val });
                            }
                          }}
                          onKeyDown={(e) => {
                            if (e.key === 'Enter') (e.target as HTMLInputElement).blur();
                          }}
                        />
                        <span className={styles.fieldText}>
                          {task.estimated_minutes ? (
                            `${task.estimated_minutes} min`
                          ) : (
                            <span className={styles.none}>—</span>
                          )}
                        </span>
                      </div>
                    </td>
                  )}

                  {/* Section */}
                  {visibleColumns.section && (
                    <td className={styles.td} onClick={(e) => e.stopPropagation()}>
                      <div className={styles.field}>
                        <select
                          className={styles.fieldInput}
                          value={task.section_id ?? ''}
                          onChange={(e) =>
                            updateTask({ id: task.id, section_id: e.target.value || null })
                          }
                          aria-label="Task section"
                        >
                          <option value="">None</option>
                          {sections.map((s) => (
                            <option key={s.id} value={s.id}>
                              {s.name}
                            </option>
                          ))}
                        </select>
                        <span className={styles.fieldText}>
                          {sectionName ?? <span className={styles.none}>—</span>}
                        </span>
                      </div>
                    </td>
                  )}

                  {/* Assignee */}
                  {visibleColumns.assignee && (
                    <td className={styles.td}>
                      <span>
                        {task.assignee_device_id ? `Device ${task.assignee_device_id}` : 'Local'}
                      </span>
                    </td>
                  )}
                </tr>
              );
            })}
          </tbody>
        </table>

        {/* Empty state when 0 tasks exist in project */}
        {sortedTasks.length === 0 && (
          <div className={styles.emptyStateContainer}>
            <EmptyState
              title="No tasks in this table yet"
              description="Use New task below to add the first one."
            />
          </div>
        )}
      </div>

      {dateFor &&
        ReactDOM.createPortal(
          <DatePicker
            initialDate={dateFor.task.due_date}
            initialTime={dateFor.task.due_time}
            initialAllDay={dateFor.task.all_day === 1}
            position={{ x: dateFor.x, y: dateFor.y }}
            onSelect={(date, time, allDay) =>
              updateTask({ id: dateFor.task.id, due_date: date, due_time: time, all_day: allDay ? 1 : 0 })
            }
            onClose={() => {
              dateFor.from.focus();
              setDateFor(null);
            }}
          />,
          document.getElementById('radix-portal') || document.body
        )}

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
    </div>
  );
}

export default ProjectTableView;
