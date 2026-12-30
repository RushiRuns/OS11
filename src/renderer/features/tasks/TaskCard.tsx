import React, { memo, useState, useRef, useEffect, useMemo, useCallback } from 'react';
import { createPortal } from 'react-dom';
import { useSortable } from '@dnd-kit/sortable';
import { Checkbox } from '../../components/Checkbox/Checkbox.js';
import { useSelectionStore } from '../../stores/selectionStore.js';
import { useTagStore } from '../../stores/tagStore.js';
import { useAppStore } from '../../stores/app-store.js';
import { TagPicker } from '../tags/TagPicker.js';
import { RowTags } from '../tags/RowTags.js';
import { ipc } from '../../services/ipc.js';
import { IPC } from '@shared/ipc-channels.js';
import { useAttachmentStore } from '../../stores/attachmentStore.js';
import { useOkrStore } from '../../stores/okrStore.js';
import { useSchedulerUiStore } from '../../stores/schedulerUiStore.js';
import { useProjectStore } from '../../stores/projectStore.js';
import { useAreaStore } from '../../stores/areaStore.js';
import { useListStore } from '../../stores/listStore.js';
import { useTaskStore } from '../../stores/taskStore.js';
import { useShortcutStore, matchesShortcut } from '../../stores/shortcutStore.js';
import { isChoiceOpen } from '../../hooks/useKeyboardShortcuts.js';
import { useToday } from '../../hooks/useToday.js';
import { resolveContainerBadge, resolveSmartBadges } from './task-badges.js';
import { CardGlyph, SubtaskRing } from './card-glyphs.js';
import { formatDueLabel, daysLate, lateLevel } from './due-label.js';
import { DatePicker } from '../../components/DatePicker/DatePicker.js';
import { EstimatePopover } from './EstimatePopover.js';
import { formatEstimate } from '@shared/utils/estimate.js';
import { formatTime } from '../../components/TimeField/timeText.js';
import { SubtaskLine, openSubtaskLine } from './SubtaskLine.js';
import { restOnTitle, leavePeek, closePeek, pressFinishKey, releaseFinishKey, dropFinishKey } from './peek.js';
import { useUndoRedoStore } from '../../hooks/useUndoRedo.js';
import type { readTypedDate, TypedDate } from './titleDate.js';
import type { Task } from '@shared/types/task.js';
import { capitalizeFirstLetter } from '@shared/utils/index.js';
import { useOptionalViewSearchContext } from '../search/ViewSearchContext.js';
import { HighlightMark } from '../search/HighlightMark.js';
import styles from './TaskCard.module.css';

export interface TaskCardProps {
  task: Task;
  depth?: number;
  hasSubtasks?: boolean;
  isExpanded?: boolean;
  subtaskCount?: { completed: number; total: number };
  onToggleExpand?: (taskId: string) => void;
  isSelected?: boolean;
  allTaskIds?: string[];
  onOpenDetail?: (task: Task) => void;
  onSelect?: (task: Task) => void;
  onToggleComplete?: (id: string) => void;
  onToggleStar?: (id: string) => void;
  onUpdateTitle?: (id: string, newTitle: string) => void;
  onDelete?: (id: string) => void;
  onDuplicate?: (id: string) => void;
  onContextMenu?: (e: React.MouseEvent, task: Task) => void;
  onFileDrop?: (taskId: string, files: FileList) => void;
  parentTitle?: string;
  disableDrag?: boolean;
  exiting?: boolean;
  /** Makes the row one line, with these places and the due date after the title */
  columns?: { area: string | null; list: string | null };
  /** Leaves the day out of the due date, keeping its time, where the row already sits under its day */
  hideDueDay?: boolean;
  /** A tag the row leaves out: the one whose screen it is on */
  hiddenTagId?: string;
  /** The row of a subtask whose parent is carried: it shrinks to nothing and is not a drop target */
  folded?: boolean;
}

const PRIORITY_LABELS: Record<number, string> = {
  1: 'Low priority',
  2: 'Medium priority',
  3: 'High priority',
  4: 'Critical priority',
};

/** Opens a pop-up under the thing that was clicked */
function openUnder(e: React.SyntheticEvent, open: (at: { x: number; y: number }) => void): void {
  e.stopPropagation();
  const rect = (e.currentTarget as HTMLElement).getBoundingClientRect();
  open({ x: rect.left, y: rect.bottom + 4 });
}

/** A key press on the date or estimate: Enter and Space open it, and nothing else reaches the list */
function openOnKey(e: React.KeyboardEvent, open: (at: { x: number; y: number }) => void): void {
  if (e.key === 'Enter' || e.key === ' ') {
    e.preventDefault();
    openUnder(e, open);
  }
}

/** Enter and Space press a button in a row. Every other key must still reach the app's shortcuts. */
const keepPressKeys = (e: React.KeyboardEvent): void => {
  if (e.key === 'Enter' || e.key === ' ') e.stopPropagation();
};

export function stripHtmlNotes(html?: string | null): string {
  if (!html) return '';
  return html
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(/<\/p>/gi, '\n')
    .replace(/<[^>]+>/g, '')
    .replace(/&nbsp;/g, ' ')
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

export function formatDateTime(
  dueDate?: string | null,
  dueTime?: string | null,
  allDay?: number
): string | null {
  if (!dueDate && !dueTime) return null;

  let formattedDate: string | null = null;
  let timeStr: string | null = null;

  if (dueDate) {
    if (dueDate.includes('T')) {
      const [dPart, tPart] = dueDate.split('T');
      const parts = dPart.split('-');
      if (parts.length === 3) {
        formattedDate = `${parts[1]}/${parts[2]}/${parts[0]}`;
      } else {
        formattedDate = dPart;
      }
      if (!dueTime && tPart && allDay !== 1) {
        timeStr = tPart.slice(0, 5);
      }
    } else {
      const parts = dueDate.split('-');
      if (parts.length === 3) {
        formattedDate = `${parts[1]}/${parts[2]}/${parts[0]}`;
      } else {
        formattedDate = dueDate;
      }
    }
  }

  if (dueTime && allDay !== 1) {
    timeStr = dueTime;
  }

  let formattedTime: string | null = null;
  if (timeStr && allDay !== 1) {
    const match = timeStr.match(/^(\d{1,2}):(\d{2})/);
    if (match) {
      let hours = parseInt(match[1], 10);
      const minutes = match[2];
      const ampm = hours >= 12 ? 'PM' : 'AM';
      hours = hours % 12 || 12;
      formattedTime = `${hours}:${minutes} ${ampm}`;
    } else {
      formattedTime = timeStr;
    }
  }

  if (formattedDate && formattedTime) {
    return `${formattedDate}, ${formattedTime}`;
  }
  return formattedDate || formattedTime;
}

/** Saves the title without the date words, and the date they named. Ctrl+Z puts both back. */
function saveTypedDate(task: Task, typed: TypedDate, saveTitle: (id: string, title: string) => void): void {
  const put = async (
    title: string,
    dueDate: string | null,
    dueTime: string | null,
    allDay: boolean
  ): Promise<void> => {
    saveTitle(task.id, title);
    await useTaskStore
      .getState()
      .setDate({ taskId: task.id, dueDate, dueTime, allDay, recurrenceRule: task.recurrence_rule });
  };
  const set = () => put(typed.title, typed.dueDate, typed.dueTime, !typed.dueTime);

  void set();
  useUndoRedoStore.getState().pushAction({
    description: 'Date set from the title',
    showToast: false,
    undoFn: async () => {
      await put(task.title, task.due_date ?? null, task.due_time ?? null, task.all_day === 1);
      // Setting a date had taken the task out of Anytime or Someday
      if (task.bucket) await useTaskStore.getState().updateTask({ id: task.id, bucket: task.bucket });
    },
    redoFn: set,
  });
}

export const TaskCard = memo(function TaskCard({
  task,
  depth = 0,
  hasSubtasks = false,
  isExpanded = true,
  subtaskCount,
  onToggleExpand,
  isSelected = false,
  allTaskIds,
  onOpenDetail,
  onSelect,
  onToggleComplete,
  onToggleStar,
  onUpdateTitle,
  onContextMenu,
  onFileDrop,
  parentTitle,
  disableDrag = false,
  exiting = false,
  columns,
  hideDueDay,
  hiddenTagId,
  folded = false,
}: TaskCardProps): React.ReactElement {
  const [isEditing, setIsEditing] = useState(false);
  const [editTitle, setEditTitle] = useState(task.title);
  const [fileOver, setFileOver] = useState(false);
  const [isTagPickerOpen, setIsTagPickerOpen] = useState(false);
  // The flag's note is only made while the flag is pointed at or focused
  const [isFlagNoted, setIsFlagNoted] = useState(false);
  // Reading dates is loaded when a title is first edited
  const [dateReader, setDateReader] = useState<typeof readTypedDate | null>(null);
  const [plainWords, setPlainWords] = useState<string | null>(null);
  // The date pop-up and the estimate pop-up, opened from the row; each opens at the corner of what was clicked
  const [datePickerAt, setDatePickerAt] = useState<{ x: number; y: number } | null>(null);
  const [estimateAt, setEstimateAt] = useState<{ x: number; y: number } | null>(null);
  const markRef = useRef<HTMLSpanElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);

  const prevCompletedRef = useRef(task.is_completed);
  const [justDone, setJustDone] = useState(false);

  useEffect(() => {
    if (prevCompletedRef.current === 0 && task.is_completed === 1) {
      setJustDone(true);
      const timer = setTimeout(() => setJustDone(false), 220);
      return () => clearTimeout(timer);
    }
    prevCompletedRef.current = task.is_completed;
  }, [task.is_completed]);

  const searchCtx = useOptionalViewSearchContext();
  const isSearchFiltering = Boolean(searchCtx?.isFiltering);
  const isSearchCursor = Boolean(searchCtx?.cursorTaskId === task.id);
  const matchResult = searchCtx?.results.get(task.id);
  const isTitleMatch = matchResult?.isTitleMatch ?? false;
  const searchTokens = searchCtx?.tokens ?? [];

  useEffect(() => {
    if (isEditing && searchCtx?.pin) {
      searchCtx.pin(task.id);
      return () => {
        searchCtx.unpin(task.id);
      };
    }
  }, [isEditing, task.id, searchCtx]);

  const cardRef = useRef<HTMLDivElement | null>(null);
  const [collapseStyle, setCollapseStyle] = useState<React.CSSProperties | null>(null);

  useEffect(() => {
    if (exiting && cardRef.current) {
      const currentHeight = cardRef.current.offsetHeight;
      setCollapseStyle({
        height: `${currentHeight}px`,
        minHeight: '0px',
        overflow: 'hidden',
        transition: 'none',
      });
      // Force reflow so initial height is committed before transition begins
      void cardRef.current.offsetHeight;
      const rafId = requestAnimationFrame(() => {
        setCollapseStyle({
          height: '0px',
          minHeight: '0px',
          paddingTop: '0px',
          paddingBottom: '0px',
          marginTop: '0px',
          marginBottom: '-4px',
          overflow: 'hidden',
          opacity: 0,
          pointerEvents: 'none',
          transition:
            'height 280ms cubic-bezier(0.4, 0, 0.2, 1), min-height 280ms cubic-bezier(0.4, 0, 0.2, 1), padding 280ms cubic-bezier(0.4, 0, 0.2, 1), margin 280ms cubic-bezier(0.4, 0, 0.2, 1), opacity 200ms cubic-bezier(0.4, 0, 0.2, 1), transform 200ms cubic-bezier(0.4, 0, 0.2, 1)',
        });
      });
      return () => cancelAnimationFrame(rafId);
    } else {
      setCollapseStyle(null);
    }
  }, [exiting]);

  const { selectedIds, isMultiSelectActive, toggleSelect, selectRange } = useSelectionStore();
  const isMultiSelected = selectedIds.has(task.id);

  const taskTags = useTagStore(state => state.getTagsForTask(task.id));
  const loadTagsForTask = useTagStore(state => state.loadTagsForTask);
  const attachmentCount = useAttachmentStore(state => state.countsByTaskId[task.id] ?? 0);
  const linkedKeyResult = useOkrStore(state =>
    task.key_result_id ? state.keyResultsById[task.key_result_id] : undefined
  );
  const linkedObjective = useOkrStore(state =>
    linkedKeyResult ? state.objectivesById[linkedKeyResult.objective_id] : undefined
  );

  // Worked out on every render: the words change at midnight
  const today = useToday();
  const due = formatDueLabel(task.due_date, task.due_time, task.all_day, new Date(), true);
  const dueInfo = due && task.is_completed === 1 ? { ...due, isOverdue: false } : due;

  const hookActiveListId = useAppStore(state => state.activeListId);
  const activeListId = typeof window === 'undefined' ? (useAppStore.getState().activeListId || hookActiveListId) : hookActiveListId;
  const isMyDayView = activeListId === 'smart_my_day';

  const hookProject = useProjectStore(state => (task.project_id ? state.projectsById[task.project_id] : undefined));
  const project = typeof window === 'undefined'
    ? (task.project_id ? (useProjectStore.getState().projectsById[task.project_id] || hookProject) : undefined)
    : hookProject;

  const hookArea = useAreaStore(state => (task.area_id ? state.areasById[task.area_id] : undefined));
  const area = typeof window === 'undefined'
    ? (task.area_id ? (useAreaStore.getState().areasById[task.area_id] || hookArea) : undefined)
    : hookArea;

  const hookList = useListStore(state => (task.list_id ? state.listsById[task.list_id] : undefined));
  const list = typeof window === 'undefined'
    ? (task.list_id ? (useListStore.getState().listsById[task.list_id] || hookList) : undefined)
    : hookList;

  const containerBadge = useMemo(() => {
    return resolveContainerBadge({
      task,
      activeListId,
      project,
      area,
      list,
      depth,
    });
  }, [task, activeListId, project, area, list, depth]);

  const smartBadges = useMemo(() => {
    return resolveSmartBadges({
      task,
      activeListId,
      today,
    });
  }, [task, activeListId, today]);

  const hasScheduledTime =
    isMyDayView &&
    typeof task.scheduled_start_min === 'number' &&
    typeof task.scheduled_duration_min === 'number';

  const hoveredBlockId = useSchedulerUiStore(state => state.hoveredBlockId);
  const isHoveredFromBlock = hoveredBlockId === task.id;

  useEffect(() => {
    loadTagsForTask(task.id);
  }, [task.id, loadTagsForTask]);

  const effectiveDisableDrag = disableDrag || isSearchFiltering;
  const { attributes, listeners, setNodeRef, isDragging } = useSortable({
    id: task.id,
    // A folded row is out of the drop targets as well; the plain `true` leaves it one
    disabled: folded ? { draggable: true, droppable: true } : effectiveDisableDrag,
    data: {
      type: 'task-row',
      taskId: task.id,
      task,
      subtaskCount,
    },
  });

  // Keep a semi-transparent placeholder in place with exact layout dimensions
  // so TanStack Virtualizer does not suffer height shifts or re-measurement layout jumps.
  // The floating preview is handled by the root DragOverlay in App.tsx.
  const sortableStyle: React.CSSProperties = {
    // The picked row's look is a style rule; a folded row is left to its own
    opacity: isDragging || folded ? undefined : 1,
    marginLeft: depth > 0 ? `${depth * 28 - 8}px` : undefined,
    width: depth > 0 ? `calc(100% - ${depth * 28 - 18}px)` : undefined,
  };

  const setCombinedRef = useCallback(
    (node: HTMLDivElement | null) => {
      cardRef.current = node;
      setNodeRef(node);
    },
    [setNodeRef]
  );

  useEffect(() => {
    setEditTitle(task.title);
  }, [task.title]);

  useEffect(() => {
    if (isEditing) {
      inputRef.current?.focus();
      inputRef.current?.select();
      setPlainWords(null);
      void import('./titleDate.js').then(m => setDateReader(() => m.readTypedDate));
    }
  }, [isEditing]);

  const typedDate = isEditing && dateReader ? dateReader(editTitle, task.title) : null;
  const dateOn = Boolean(typedDate && typedDate.words !== plainWords);

  // The mark behind the words follows the box when a long title scrolls in it
  const alignMark = () => {
    if (markRef.current && inputRef.current) markRef.current.scrollLeft = inputRef.current.scrollLeft;
  };
  useEffect(alignMark);

  const commitEdit = useCallback(
    (valueToCommit: string) => {
      setIsEditing(false);
      const trimmed = valueToCommit.trim();
      if (trimmed && trimmed !== task.title) {
        setEditTitle(trimmed);
        onUpdateTitle?.(task.id, trimmed);
      } else {
        setEditTitle(task.title);
      }
    },
    [task.id, task.title, onUpdateTitle]
  );

  const cancelEdit = useCallback(() => {
    setIsEditing(false);
    setEditTitle(task.title);
  }, [task.title]);

  // Enter and Tab also set a date typed at the end; clicking elsewhere saves the words as they are
  const saveEdit = () => {
    if (!typedDate || !dateOn) {
      commitEdit(editTitle);
      return;
    }
    setIsEditing(false);
    setEditTitle(typedDate.title);
    saveTypedDate(task, typedDate, (id, title) => onUpdateTitle?.(id, title));
  };

  const editAgain = useCallback(() => setIsEditing(true), []);

  // Keep a ref to the latest editTitle and commitEdit for cleanup on unmount
  const editTitleRef = useRef(editTitle);
  editTitleRef.current = editTitle;
  const isEditingRef = useRef(isEditing);
  isEditingRef.current = isEditing;
  const commitEditRef = useRef(commitEdit);
  commitEditRef.current = commitEdit;

  // Unmount cleanup: if task card unmounts while editing, safely commit pending changes
  useEffect(() => {
    return () => {
      if (isEditingRef.current) {
        commitEditRef.current(editTitleRef.current);
      }
    };
  }, []);

  // When selection moves to another task, commit any ongoing edit
  const prevSelectedRef = useRef(isSelected);
  useEffect(() => {
    if (prevSelectedRef.current && !isSelected && isEditing) {
      commitEdit(editTitle);
    }
    prevSelectedRef.current = isSelected;
  }, [isSelected, isEditing, editTitle, commitEdit]);

  const handleInputKeyDown = (e: React.KeyboardEvent) => {
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 't') {
      e.preventDefault();
      e.stopPropagation();
      setIsTagPickerOpen(true);
      return;
    }
    if (e.key === 'Enter') {
      e.preventDefault();
      e.stopPropagation();
      saveEdit();
    } else if (e.key === 'Tab' && !e.shiftKey && onToggleExpand) {
      e.preventDefault();
      e.stopPropagation();
      saveEdit();
      if (hasSubtasks && !isExpanded) onToggleExpand(task.id);
      openSubtaskLine(task.id);
    } else if (e.key === 'Escape') {
      e.preventDefault();
      e.stopPropagation();
      cancelEdit();
    }
  };

  const peekRow = (element: HTMLElement) => ({
    task,
    notes: stripHtmlNotes(task.notes),
    element,
    openDetail: onOpenDetail && (() => onOpenDetail(task)),
  });

  const handleCardKeyDown = (e: React.KeyboardEvent) => {
    // The row's own keys: not its buttons', not while editing or picking several, not under a menu
    if (isEditing || isMultiSelectActive || e.target !== e.currentTarget || isChoiceOpen()) return;
    if (e.ctrlKey || e.metaKey || e.altKey) return;

    const finishKeys = () => useShortcutStore.getState().shortcuts['complete_task'] || ['Space'];
    if (e.key === 'F2') {
      setIsEditing(true);
    } else if (matchesShortcut(e.nativeEvent, finishKeys())) {
      // A short press finishes the task when let go; held, it peeks
      if (!e.repeat) pressFinishKey(e.nativeEvent.code, peekRow(e.currentTarget as HTMLElement));
    } else if (e.key === 'Enter') {
      onOpenDetail?.(task);
    } else if (e.key.toLowerCase() === 'e') {
      setIsEditing(true);
    } else if (/^[0-4]$/.test(e.key)) {
      // 1 Low, 2 Medium, 3 High, 4 Critical, 0 none
      useTaskStore.getState().updateTask({ id: task.id, priority: Number(e.key) });
    } else {
      return;
    }
    // Handled here, so that the list's keys do not also act on the task in the details
    e.preventDefault();
    e.stopPropagation();
  };

  const handleClick = (e: React.MouseEvent) => {
    if (e.ctrlKey || e.metaKey) {
      e.stopPropagation();
      toggleSelect(task.id);
      return;
    }
    if (e.shiftKey) {
      e.stopPropagation();
      selectRange(allTaskIds || [], task.id);
      return;
    }
    if (isMultiSelectActive) {
      e.stopPropagation();
      toggleSelect(task.id);
      return;
    }
    onSelect?.(task);
  };

  const priorityLabel = PRIORITY_LABELS[task.priority];

  /** Goal and repeat marks: at the end of the second line, or beside the title in columns */
  const statusGlyphs = useMemo(() => {
    const trailingGlyphs: React.ReactNode[] = [];
    if (linkedKeyResult) {
      const tooltip = linkedObjective
        ? `Goal: ${linkedObjective.title} › ${linkedKeyResult.title}`
        : `Key Result: ${linkedKeyResult.title}`;
      trailingGlyphs.push(
        <span
          key="goal-glyph"
          className={styles.metaGlyphBtn}
          role="button"
          tabIndex={0}
          onPointerDown={e => e.stopPropagation()}
          onClick={e => {
            e.stopPropagation();
            useAppStore.getState().setActiveListId('view_goals');
          }}
          onKeyDown={e => {
            if (e.key === 'Enter' || e.key === ' ') {
              e.preventDefault();
              e.stopPropagation();
              useAppStore.getState().setActiveListId('view_goals');
            }
          }}
          title={tooltip}
          aria-label={tooltip}
        >
          <CardGlyph name="goal" />
        </span>
      );
    }

    if (task.recurrence_rule) {
      trailingGlyphs.push(
        <span
          key="repeat-glyph"
          className={styles.metaGlyph}
          title={`Repeats: ${task.recurrence_rule}`}
          aria-label={`Repeats: ${task.recurrence_rule}`}
        >
          <CardGlyph name="repeat" />
        </span>
      );
    }

    return trailingGlyphs;
  }, [task.recurrence_rule, linkedKeyResult, linkedObjective]);

  const metadataSegments = useMemo(() => {
    const segments: React.ReactNode[] = [];

    // 2. Due Date
    // A label with a time reads "Today, 5:00 PM"
    // A day or more past its day, it says how late: "3d late", stronger the later it is
    const late = task.is_completed === 1 ? 0 : daysLate(task.due_date, new Date());
    const level = lateLevel(late);
    const dueText = level > 0 ? `${late}d late` : hideDueDay ? dueInfo?.label.split(', ')[1] : dueInfo?.label;
    if (dueInfo && dueText) {
      const dueClass =
        level > 0 ? styles.metaDateLate : dueInfo.isOverdue ? styles.metaDateOverdue : '';
      const levelClass = level > 0 ? styles[`metaDateLate${level}`] : '';
      segments.push(
        <span
          key="due-date"
          className={`${styles.metaDate} ${styles.metaDateBtn} ${dueClass} ${levelClass}`}
          role="button"
          tabIndex={0}
          title={level > 0 ? `Due: ${dueInfo.label} (${late} ${late === 1 ? 'day' : 'days'} late). Click to change.` : `Due: ${dueInfo.label}. Click to change.`}
          aria-label={`Due date: ${dueInfo.label}. Change`}
          onPointerDown={e => e.stopPropagation()}
          onClick={e => openUnder(e, setDatePickerAt)}
          onKeyDown={e => openOnKey(e, setDatePickerAt)}
        >
          {dueText}
        </span>
      );
    }

    // 3. Container Badge (plain text label, no emoji, max 180px with ellipsis)
    if (containerBadge) {
      segments.push(
        <span
          key="container-badge"
          className={styles.inlineContainerBadge}
          role="button"
          tabIndex={0}
          data-testid="container-badge"
          title={containerBadge.title}
          onPointerDown={e => e.stopPropagation()}
          onClick={e => {
            e.stopPropagation();
            useAppStore.getState().setActiveListId(containerBadge.targetListId);
          }}
          onKeyDown={e => {
            if (e.key === 'Enter' || e.key === ' ') {
              e.preventDefault();
              e.stopPropagation();
              useAppStore.getState().setActiveListId(containerBadge.targetListId);
            }
          }}
        >
          <span className={styles.inlineContainerBadgeLabel}>{containerBadge.label}</span>
        </span>
      );
    }

    // 4. Smart lists, as plain words (a waiting task is a pill with its name)
    for (const smartBadge of smartBadges) {
      segments.push(
        <span
          key={`smart-badge-${smartBadge.id}`}
          className={`${styles.inlineSmartBadge} ${styles[`inlineSmartBadge_${smartBadge.badgeType}`] || ''} ${smartBadge.isOverdue ? styles.inlineSmartBadgeOverdue : ''}`}
          role="button"
          tabIndex={0}
          data-testid="smart-status-badge"
          data-badge-id={smartBadge.id}
          title={smartBadge.title}
          aria-label={smartBadge.shortLabel ? smartBadge.label : undefined}
          onPointerDown={e => e.stopPropagation()}
          onClick={e => {
            e.stopPropagation();
            useAppStore.getState().setActiveListId(smartBadge.targetListId);
          }}
          onKeyDown={e => {
            if (e.key === 'Enter' || e.key === ' ') {
              e.preventDefault();
              e.stopPropagation();
              useAppStore.getState().setActiveListId(smartBadge.targetListId);
            }
          }}
        >
          <span className={styles.inlineSmartBadgeLabel}>{smartBadge.shortLabel ?? smartBadge.label}</span>
        </span>
      );
    }

    // 4b. The time it should take: "30m". Clicking it changes it.
    if (task.estimated_minutes && task.estimated_minutes > 0) {
      const estimateText = formatEstimate(task.estimated_minutes);
      segments.push(
        <span
          key="estimate"
          className={`${styles.metaEstimate} ${styles.metaDateBtn}`}
          role="button"
          tabIndex={0}
          data-testid="estimate-chip"
          title={`Estimate: ${estimateText}. Click to change.`}
          aria-label={`Estimate: ${estimateText}. Change`}
          onPointerDown={e => e.stopPropagation()}
          onClick={e => openUnder(e, setEstimateAt)}
          onKeyDown={e => openOnKey(e, setEstimateAt)}
        >
          <CardGlyph name="clock" />
          {estimateText}
        </span>
      );
    }

    // 5. Glyphs Group: Goal, Repeat
    if (statusGlyphs.length > 0) {
      segments.push(
        <span key="trailing-glyphs" className={styles.metaGlyphsGroup}>
          {statusGlyphs}
        </span>
      );
    }

    return segments;
  }, [
    task.id,
    task.recurrence_rule,
    task.due_date,
    task.is_completed,
    task.estimated_minutes,
    dueInfo,
    hideDueDay,
    containerBadge,
    smartBadges,
    statusGlyphs,
  ]);

  const cleanNotes = stripHtmlNotes(task.notes);

  const rowTags = hiddenTagId ? taskTags.filter(tag => tag.id !== hiddenTagId) : taskTags;
  // In columns the places and date have their own cells, so only the tags go under the title
  const lineSegments = columns ? [] : metadataSegments;

  // Right edge: priority flag, star, details, fold arrow. In columns it sits beside the title.
  const rowControls = (
      <div className={styles.rightControls}>
        <span
          className={styles.flagWrap}
          onPointerEnter={() => setIsFlagNoted(true)}
          onPointerLeave={() => setIsFlagNoted(false)}
          onFocus={() => setIsFlagNoted(true)}
          onBlur={() => setIsFlagNoted(false)}
        >
          <button
            type="button"
            className={`${styles.rightControlBtn} ${
              priorityLabel
                ? `${styles.priorityFlag} ${styles.flagBtnSet} ${styles[`priorityFlag${task.priority}`]}`
                : ''
            }`}
            onPointerDown={e => e.stopPropagation()}
            onKeyDown={keepPressKeys}
            onClick={e => {
              e.stopPropagation();
              // Low, Medium, High, Critical, then none again
              useTaskStore.getState().updateTask({ id: task.id, priority: (task.priority + 1) % 5 });
            }}
            aria-label={priorityLabel ?? 'Priority: none'}
          >
            <CardGlyph name={priorityLabel ? 'flag' : 'flagOutline'} />
          </button>
          {isFlagNoted && (
            <span className={styles.flagNote} aria-hidden="true">
              <span>
                <strong>Priority</strong> · click to cycle
              </span>
              <span>
                <span className={styles.priorityFlag1}>Low</span> → <span className={styles.priorityFlag2}>Medium</span> →{' '}
                <span className={styles.priorityFlag3}>High</span> → <span className={styles.priorityFlag4}>Critical</span> → none
              </span>
            </span>
          )}
        </span>

        <button
          type="button"
          className={`${styles.rightControlBtn} ${styles.starBtn} ${
            task.is_starred === 1 ? styles.starBtnActive : ''
          }`}
          onPointerDown={e => e.stopPropagation()}
          onKeyDown={keepPressKeys}
          onClick={e => {
            e.stopPropagation();
            onToggleStar?.(task.id);
          }}
          title={task.is_starred === 1 ? 'Unpin from the top' : 'Pin to the top'}
          aria-label={task.is_starred === 1 ? 'Unpin from the top' : 'Pin to the top'}
        >
          <CardGlyph name={task.is_starred === 1 ? 'star' : 'starOutline'} />
        </button>

        <button
          type="button"
          className={styles.rightControlBtn}
          onPointerDown={e => e.stopPropagation()}
          onKeyDown={keepPressKeys}
          onClick={e => {
            e.stopPropagation();
            onOpenDetail?.(task);
          }}
          title="Open task details"
          aria-label="Open task details"
        >
          <CardGlyph name="details" />
        </button>

        {hasSubtasks && (
          <button
            type="button"
            className={`${styles.subtaskChevronBtn} ${isExpanded ? styles.subtaskChevronExpanded : ''}`}
            onPointerDown={e => e.stopPropagation()}
            onKeyDown={keepPressKeys}
            onClick={e => {
              e.stopPropagation();
              onToggleExpand?.(task.id);
            }}
            aria-label={isExpanded ? 'Collapse subtasks' : 'Expand subtasks'}
          >
            <span className={styles.subtaskChevron}>
              <svg
                width="15"
                height="15"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="2.5"
                strokeLinecap="round"
                strokeLinejoin="round"
                aria-hidden="true"
              >
                <polyline points="9 18 15 12 9 6" />
              </svg>
            </span>
          </button>
        )}
      </div>
  );

  const row = (
    <div
      ref={setCombinedRef}
      style={{ ...sortableStyle, ...collapseStyle }}
      {...attributes}
      {...listeners}
      // NOTE: Task reordering + "drop onto a card to nest as a subtask" is handled
      // ENTIRELY by @dnd-kit (via the {...attributes}/{...listeners} above, plus
      // handleDragOver/handleDragEnd in TaskList.tsx). This card is intentionally
      // NOT natively `draggable` and no longer starts a native HTML5 drag for
      // task-to-task moves - that used to run *in parallel* with dnd-kit's pointer
      // based drag and the two systems fought over the same pointerdown, which is
      // why nesting felt broken/inconsistent. The native onDragOver/onDrop below
      // are kept ONLY for dropping real OS files (e.g. from Finder/Explorer) onto
      // a card to attach them - that is a different feature and still needs them.
      className={`${styles.taskCard} ${depth > 0 ? styles.subtaskRow : ''} ${
        (isMultiSelectActive ? isMultiSelected : isSelected) ? styles.taskCardSelected : ''
      } ${isSelected && !isMultiSelectActive ? styles.taskCardCurrent : ''
      } ${isHoveredFromBlock ? styles.rowHighlightedFromBlock : ''} ${
        isSearchCursor ? styles.searchCursorRow : ''
      } ${columns ? styles.columnRow : ''}`}
      aria-current={isSearchCursor ? 'true' : undefined}
      data-task-row={task.id}
      data-multiselect={isMultiSelectActive || isMultiSelected ? 'active' : 'inactive'}
      data-dragging={isDragging ? 'true' : 'false'}
      data-folded={folded ? 'true' : undefined}
      aria-hidden={folded ? true : undefined}
      data-filedrop={fileOver ? 'true' : 'false'}
      data-completed={task.is_completed === 1 ? 'true' : undefined}
      data-just-done={justDone ? 'true' : undefined}
      data-exiting={exiting ? 'true' : undefined}
      onClick={handleClick}
      onMouseEnter={() => {
        if (hasScheduledTime) useSchedulerUiStore.getState().setHoveredBlockId(task.id);
      }}
      onMouseLeave={() => {
        if (hasScheduledTime) useSchedulerUiStore.getState().setHoveredBlockId(null);
      }}
      onContextMenu={e => {
        e.preventDefault();
        onContextMenu?.(e, task);
      }}
      onDragOver={e => {
        // Only react to real OS file drags here. Internal task-card drags are
        // handled by dnd-kit and must never be intercepted by this handler.
        if (e.dataTransfer.types.includes('Files')) {
          e.preventDefault();
          setFileOver(true);
        }
      }}
      onDragLeave={() => setFileOver(false)}
      onDrop={async e => {
        setFileOver(false);
        // Only real OS files are handled here now. Task-to-task nesting is
        // handled by dnd-kit's onDragEnd in TaskList.tsx, not here.
        if (e.dataTransfer.files && e.dataTransfer.files.length > 0) {
          e.preventDefault();
          e.stopPropagation();
          if (onFileDrop) {
            onFileDrop(task.id, e.dataTransfer.files);
          } else {
            for (let i = 0; i < e.dataTransfer.files.length; i++) {
              const filePath = (e.dataTransfer.files[i] as unknown as { path?: string }).path;
              if (filePath) {
                try {
                  await ipc.invoke(IPC.ATTACHMENTS.UPLOAD, {
                    taskId: task.id,
                    sourcePath: filePath,
                  });
                } catch {
                  // ignore
                }
              }
            }
            useAttachmentStore.getState().incrementCount(task.id, e.dataTransfer.files.length);
          }
        }
      }}
      tabIndex={folded ? -1 : 0}
      role="row"
      aria-selected={isSelected || isMultiSelected}
      onKeyDown={handleCardKeyDown}
      onKeyUp={e => {
        if (releaseFinishKey(e.nativeEvent.code, task.id)) onToggleComplete?.(task.id);
      }}
      onBlur={e => {
        if (e.target === e.currentTarget) dropFinishKey();
      }}
    >
      {/* Multi-Select Checkbox (only rendered when multi-select is active) */}
      {(isMultiSelectActive || isMultiSelected) && (
        <div
          className={styles.multiSelectCheckboxWrap}
          onPointerDown={e => e.stopPropagation()}
          onClick={e => {
            e.stopPropagation();
            if (e.shiftKey) {
              selectRange(allTaskIds || [], task.id);
            } else {
              toggleSelect(task.id);
            }
          }}
        >
          <input
            type="checkbox"
            className={styles.multiSelectInput}
            checked={isMultiSelected}
            onChange={() => {}}
            aria-label={`Select ${task.title}`}
          />
        </div>
      )}

      {/* Checkbox */}
      <div
        className={styles.checkboxWrap}
        onPointerDown={e => e.stopPropagation()}
      >
        <Checkbox
          checked={task.is_completed === 1}
          onChange={() => onToggleComplete?.(task.id)}
          ariaLabel={`Mark "${task.title}" as ${task.is_completed === 1 ? 'incomplete' : 'complete'}`}
          shape="circle"
          size={depth > 0 ? 15 : 18}
        />
      </div>

      {/* Standard View: Multi-Layer Apple Reminders Layout */}
      <div className={styles.contentColumn}>
        {/* Optional parent task meta line for dated subtasks */}
        {parentTitle && (
          <div className={styles.parentMetaLine} title={`Subtask of ${parentTitle}`}>
            <span className={styles.parentMetaIcon}>↳</span>
            <span className={styles.parentMetaText}>{parentTitle}</span>
          </div>
        )}

        {/* Row 1: Title */}
        <div className={styles.titleArea}>
          {isEditing ? (
            <span className={styles.titleEditor}>
              {typedDate && (
                <span ref={markRef} className={styles.titleMirror} aria-hidden="true">
                  {editTitle.slice(0, typedDate.start)}
                  <span className={dateOn ? styles.dateWords : undefined}>{typedDate.words}</span>
                </span>
              )}
              <input
                ref={inputRef}
                type="text"
                className={styles.titleInput}
                value={editTitle}
                onChange={e => setEditTitle(e.target.value)}
                onScroll={alignMark}
                onBlur={() => commitEdit(editTitle)}
                onKeyDown={handleInputKeyDown}
                onPointerDown={e => e.stopPropagation()}
                onClick={e => e.stopPropagation()}
                aria-label={`Edit title for ${task.title}`}
              />
            </span>
          ) : (
            <span
              className={`${styles.titleText} ${
                task.is_completed === 1 ? styles.completedTitle : ''
              }`}
              onDoubleClick={e => {
                e.stopPropagation();
                setIsEditing(true);
              }}
              data-peek-title
              onPointerEnter={e => {
                // Not while dragging, picking several or under a menu
                const row = cardRef.current;
                if (row && !e.buttons && !isMultiSelectActive && !isChoiceOpen()) restOnTitle(peekRow(row));
              }}
              onPointerLeave={leavePeek}
              onPointerDown={closePeek}
              // A task with something to peek at shows the card in place of the system's tooltip
              title={
                cleanNotes || attachmentCount > 0 || subtaskCount?.total
                  ? undefined
                  : capitalizeFirstLetter(task.title)
              }
            >
              {isSearchFiltering && isTitleMatch && searchTokens.length > 0 ? (
                <HighlightMark
                  text={capitalizeFirstLetter(task.title)}
                  tokens={searchTokens}
                />
              ) : (
                capitalizeFirstLetter(task.title)
              )}
            </span>
          )}

          {!isEditing && cleanNotes && (
            <span className={styles.titleGlyph} role="img" title={cleanNotes} aria-label="Has notes">
              <CardGlyph name="notes" />
            </span>
          )}

          {!isEditing && attachmentCount > 0 && (
            <span
              className={styles.titleGlyph}
              role="img"
              title={`${attachmentCount} attachment${attachmentCount === 1 ? '' : 's'}`}
              aria-label={`${attachmentCount} attachment${attachmentCount === 1 ? '' : 's'}`}
            >
              <CardGlyph name="clip" />
            </span>
          )}

          {!isEditing && hasSubtasks && subtaskCount && subtaskCount.total > 0 && (
            <button
              type="button"
              className={styles.subtaskRing}
              title={`${subtaskCount.completed} of ${subtaskCount.total} subtasks completed`}
              aria-label={`${subtaskCount.completed} of ${subtaskCount.total} subtasks completed`}
              aria-expanded={isExpanded}
              onPointerDown={e => e.stopPropagation()}
              onKeyDown={keepPressKeys}
              onClick={e => {
                e.stopPropagation();
                onToggleExpand?.(task.id);
              }}
            >
              <SubtaskRing completed={subtaskCount.completed} total={subtaskCount.total} />
              <span>
                {subtaskCount.completed}/{subtaskCount.total}
              </span>
            </button>
          )}

          {columns && !isEditing && statusGlyphs.length > 0 && (
            <span className={`${styles.metaGlyphsGroup} ${styles.columnGlyphs}`}>{statusGlyphs}</span>
          )}
          {columns && rowControls}
        </div>

        {/* Second line: [Due date] · [Container] · [Smart status] · [Goal, repeat] · [Tags] */}
        {isEditing && (
          <div className={styles.editBar} onClick={e => e.stopPropagation()}>
            {typedDate && (
              <button
                type="button"
                className={`${styles.datePreview} ${dateOn ? '' : styles.datePreviewOff}`}
                aria-pressed={dateOn}
                title={dateOn ? 'Keep these words in the title' : 'Set this as the due date'}
                // The title box keeps the focus, so that this click does not save it
                onMouseDown={e => e.preventDefault()}
                onPointerDown={e => e.stopPropagation()}
                onClick={() => setPlainWords(dateOn ? typedDate.words : null)}
              >
                <span className={styles.dateChip}>
                  <CardGlyph name="calendar" />
                  {formatDueLabel(typedDate.dueDate, null, 1, new Date(), true)?.label}
                </span>
                {typedDate.dueTime && (
                  <span className={styles.dateChip}>
                    <CardGlyph name="clock" />
                    {formatTime(typedDate.dueTime)}
                  </span>
                )}
                <span>from “{typedDate.words}”</span>
              </button>
            )}
            <span className={styles.editKeys}>
              <kbd>Enter</kbd> save · <kbd>Esc</kbd> cancel
            </span>
          </div>
        )}

        {!isEditing && (lineSegments.length > 0 || rowTags.length > 0) && (
          <div className={styles.metadataRow}>
            {lineSegments.map((segment, idx) => (
              <React.Fragment key={idx}>
                {idx > 0 && (
                  <span className={styles.metaDot} aria-hidden="true">
                    ·
                  </span>
                )}
                {segment}
              </React.Fragment>
            ))}
            <RowTags tags={rowTags} after={lineSegments.length > 0} />
          </div>
        )}
      </div>

      {columns ? (
        <>
          <span className={`${styles.cell} ${styles.cellPlace}`}>{columns.area ?? '—'}</span>
          <span className={`${styles.cell} ${styles.cellPlace}`}>{columns.list ?? '—'}</span>
          <span
            className={`${styles.cell} ${styles.cellDue} ${
              dueInfo?.isOverdue
                ? styles.cellOverdue
                : dueInfo?.label.startsWith('Today')
                  ? styles.cellToday
                  : ''
            }`}
          >
            {dueInfo?.label ?? '—'}
          </span>
        </>
      ) : (
        rowControls
      )}

      {datePickerAt &&
        typeof document !== 'undefined' &&
        createPortal(
          <DatePicker
            initialDate={task.due_date}
            initialTime={task.due_time}
            initialAllDay={task.all_day === 1}
            initialBucket={task.bucket}
            position={datePickerAt}
            onSelect={(date, time, allDay) =>
              void useTaskStore.getState().updateTask({
                id: task.id,
                due_date: date,
                due_time: time,
                all_day: allDay ? 1 : 0,
              })
            }
            onSelectBucket={bucket => void useTaskStore.getState().setBucket(task.id, bucket)}
            onClose={() => setDatePickerAt(null)}
          />,
          document.getElementById('radix-portal') || document.body
        )}
      {estimateAt && (
        <EstimatePopover
          value={task.estimated_minutes}
          position={estimateAt}
          onSelect={minutes => void useTaskStore.getState().updateTask({ id: task.id, estimated_minutes: minutes })}
          onClose={() => setEstimateAt(null)}
        />
      )}

      {isTagPickerOpen && (
        <TagPicker
          taskId={task.id}
          selectedTagIds={taskTags.map(t => t.id)}
          onClose={() => setIsTagPickerOpen(false)}
        />
      )}
    </div>
  );

  // Lists that nest subtasks can open an empty subtask line under a task
  if (!onToggleExpand) return row;
  return (
    <>
      {row}
      <SubtaskLine rowId={task.id} rowDepth={depth} shownIds={allTaskIds ?? []} onEditTitle={editAgain} />
    </>
  );
});

export default TaskCard;
