import React, { memo, useEffect, useMemo } from 'react';
import { useSortable } from '@dnd-kit/sortable';
import type { Task } from '@shared/types/index.js';
import { capitalizeFirstLetter } from '@shared/utils/index.js';
import { Checkbox } from '../../components/Checkbox/Checkbox.js';
import { useTagStore } from '../../stores/tagStore.js';
import { useAttachmentStore } from '../../stores/attachmentStore.js';
import { useTaskStore } from '../../stores/taskStore.js';
import { pickOnClick, useSelectionStore } from '../../stores/selectionStore.js';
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
  /** True for a subtask that folds away while the card above it is carried */
  folded?: boolean;
  /** In the overlay: how many subtasks fold into the carried card, which get a label */
  openSubtasks?: number;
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
  folded = false,
  openSubtasks = 0,
}: BoardCardProps): React.ReactElement {
  const search = useOptionalViewSearchContext();
  const isSearchFiltering = Boolean(search?.isFiltering);

  // Sortable hook only when not rendered inside a DragOverlay. A folded card is out of the drop
  // targets as well; `board` is how the app tells a board card from a list row.
  const sortable = useSortable({
    id: task.id,
    disabled: folded ? { draggable: true, droppable: true } : isOverlay || isSearchFiltering,
    data: {
      type: 'task-row',
      taskId: task.id,
      task,
      board: true,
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

  const isPicked = useSelectionStore((state) => state.selectedIds.has(task.id));
  const isDone = task.is_completed === 1;
  const due = formatDueLabel(task.due_date, task.due_time, task.all_day);
  const isOverdue = Boolean(due?.isOverdue) && !isDone;
  const isToday = Boolean(due?.label.startsWith('Today')) && !isDone;
  const priorityLabel = PRIORITY_LABELS[task.priority];

  const foldLabel =
    isOverlay && openSubtasks > 0
      ? `+${openSubtasks} ${openSubtasks === 1 ? 'subtask' : 'subtasks'}`
      : null;

  const hasDetails =
    foldLabel !== null ||
    due !== null ||
    totalSubtasks > 0 ||
    Boolean(task.estimated_minutes) ||
    attachmentCount > 0 ||
    taskTags.length > 0;

  const cardClassName = [
    styles.boardCard,
    isSelected || isPicked ? styles.boardCardSelected : '',
    isOverlay ? styles.boardCardGhost : '',
  ]
    .filter(Boolean)
    .join(' ');

  return (
    <div
      ref={isOverlay ? undefined : setNodeRef}
      className={cardClassName}
      data-dragging={isDragging ? 'true' : 'false'}
      data-folded={folded ? 'true' : undefined}
      data-drag-card={isOverlay ? 'live' : undefined}
      data-shrunk={isOverlay ? 'false' : undefined}
      {...(isOverlay ? {} : attributes)}
      {...(isOverlay ? {} : listeners)}
      onClick={(e) => {
        if (!pickOnClick(e, task.id)) onSelect?.(task);
      }}
      onContextMenu={(e) => {
        if (onContextMenu) {
          e.preventDefault();
          onContextMenu(e, task);
        }
      }}
      role="button"
      tabIndex={folded || isOverlay ? -1 : 0}
      aria-hidden={folded || isOverlay ? true : undefined}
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
            {foldLabel && <span className={styles.foldLabel}>{foldLabel}</span>}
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
