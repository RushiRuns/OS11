import React, { useState, useEffect, useRef, useLayoutEffect } from 'react';
import { useAreaStore } from '../../stores/areaStore.js';
import { useProjectStore } from '../../stores/projectStore.js';
import { useTaskStore } from '../../stores/taskStore.js';
import { useUndoRedoStore } from '../../hooks/useUndoRedo.js';
import { useModuleStore } from '../../stores/moduleStore.js';
import { usePomodoroStore } from '../../stores/pomodoroStore.js';
import { useAppStore } from '../../stores/app-store.js';
import { useViewGroupStore } from '../../stores/viewGroupStore.js';
import { useCustomGroupStore } from '../../stores/customGroupStore.js';
import { useSelectionStore } from '../../stores/selectionStore.js';
import { IPC } from '@shared/ipc-channels.js';
import { invoke } from '../../services/ipc.js';
import { DatePicker } from '../../components/DatePicker/DatePicker.js';
import { EstimatePopover } from './EstimatePopover.js';
import { formatEstimate } from '@shared/utils/estimate.js';
import type { Task } from '@shared/types/task.js';
import { addDaysISO, toISODateOnly } from '@shared/utils/date.js';
import { showPrompt } from '../../components/PromptDialog/PromptDialog.js';
import { canSkipOccurrence, skipOccurrence } from './saveRepeat.js';
import styles from './TaskContextMenu.module.css';

export interface TaskContextMenuPosition {
  x: number;
  y: number;
}

export interface TaskContextMenuProps {
  task: Task | null;
  position: TaskContextMenuPosition | null;
  onClose: () => void;
  onToggleComplete?: (id: string) => void;
  onToggleStar?: (id: string) => void;
  onSetPriority?: (id: string, priority: number) => void;
  onSetDueDate?: (id: string, date: string | null, time: string | null, allDay: boolean) => void;
  onToggleMyDay?: (id: string) => void;
  onStartTimer?: (task: Task) => void;
  onMoveToList?: (id: string, listId: string) => void;
  onMoveTo?: (id: string, destination: { area_id: string | null; project_id: string | null }) => void;
  onDuplicate?: (id: string) => void;
  onCreateSubtask?: (parentId: string) => void;
  onOpenDetail?: (task: Task) => void;
  onDelete?: (id: string) => void;
}

/* --- SVG Icons --- */
function TomatoIcon() {
  return (
    <svg className={styles.itemIconSvg} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
      <circle cx="12" cy="13" r="8" />
      <path d="M12 9v4l2.5 2.5" />
      <path d="M10 2h4" />
      <path d="M12 2v3" />
    </svg>
  );
}

function StarIcon({ filled }: { filled?: boolean }) {
  return (
    <svg className={styles.itemIconSvg} viewBox="0 0 24 24" fill={filled ? 'currentColor' : 'none'} stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
      <polygon points="12 2 15.09 8.26 22 9.27 17 14.14 18.18 21.02 12 17.77 5.82 21.02 7 14.14 2 9.27 8.91 8.26 12 2" />
    </svg>
  );
}

function SunIcon() {
  return (
    <svg className={styles.itemIconSvg} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
      <circle cx="12" cy="12" r="5" />
      <line x1="12" y1="1" x2="12" y2="3" />
      <line x1="12" y1="21" x2="12" y2="23" />
      <line x1="4.22" y1="4.22" x2="5.64" y2="5.64" />
      <line x1="18.36" y1="18.36" x2="19.78" y2="19.78" />
      <line x1="1" y1="12" x2="3" y2="12" />
      <line x1="21" y1="12" x2="23" y2="12" />
      <line x1="4.22" y1="19.78" x2="5.64" y2="18.36" />
      <line x1="18.36" y1="5.64" x2="19.78" y2="4.22" />
    </svg>
  );
}

function ClockIcon() {
  return (
    <svg className={styles.itemIconSvg} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
      <circle cx="12" cy="12" r="10" />
      <polyline points="12 6 12 12 16 14" />
    </svg>
  );
}

function CalendarIcon() {
  return (
    <svg className={styles.itemIconSvg} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
      <rect x="3" y="4" width="18" height="18" rx="2" ry="2" />
      <line x1="16" y1="2" x2="16" y2="6" />
      <line x1="8" y1="2" x2="8" y2="6" />
      <line x1="3" y1="10" x2="21" y2="10" />
    </svg>
  );
}

function SkipIcon() {
  return (
    <svg className={styles.itemIconSvg} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
      <polygon points="5 4 15 12 5 20 5 4" />
      <line x1="19" y1="5" x2="19" y2="19" />
    </svg>
  );
}

function MoveArrowIcon() {
  return (
    <svg className={styles.itemIconSvg} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
      <line x1="7" y1="17" x2="17" y2="7" />
      <polyline points="7 7 17 7 17 17" />
    </svg>
  );
}

function ChevronRightIcon() {
  return (
    <svg className={styles.itemChevron} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
      <polyline points="9 18 15 12 9 6" />
    </svg>
  );
}

function TrashIcon() {
  return (
    <svg className={styles.itemIconSvg} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
      <polyline points="3 6 5 6 21 6" />
      <path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6m3 0V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2" />
    </svg>
  );
}

function HourglassIcon() {
  return (
    <svg className={styles.itemIconSvg} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
      <path d="M5 22h14" />
      <path d="M5 2h14" />
      <path d="M17 22v-4.172a2 2 0 0 0-.586-1.414L12 12l-4.414 4.414A2 2 0 0 0 7 17.828V22" />
      <path d="M7 2v4.172a2 2 0 0 0 .586 1.414L12 12l4.414-4.414A2 2 0 0 0 17 6.172V2" />
    </svg>
  );
}

function ZapIcon() {
  return (
    <svg className={styles.itemIconSvg} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
      <polygon points="13 2 3 14 12 14 11 22 21 10 12 10 13 2" />
    </svg>
  );
}

function BoxIcon() {
  return (
    <svg className={styles.itemIconSvg} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
      <path d="M21 8a2 2 0 0 0-1-1.73l-7-4a2 2 0 0 0-2 0l-7 4A2 2 0 0 0 3 8v8a2 2 0 0 0 1 1.73l7 4a2 2 0 0 0 2 0l7-4A2 2 0 0 0 21 16Z" />
      <path d="m3.3 7 8.7 5 8.7-5" />
      <path d="M12 22V12" />
    </svg>
  );
}

function InboxIcon() {
  return (
    <svg className={styles.itemIconSvg} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
      <polyline points="22 12 16 12 14 15 10 15 8 12 2 12" />
      <path d="M5.45 5.11 2 12v6a2 2 0 0 0 2 2h16a2 2 0 0 0 2-2v-6l-3.45-6.89A2 2 0 0 0 16.76 4H7.24a2 2 0 0 0-1.79 1.11z" />
    </svg>
  );
}

function FolderIcon() {
  return (
    <svg className={styles.itemIconSvg} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
      <path d="M22 19a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h5l2 3h9a2 2 0 0 1 2 2z" />
    </svg>
  );
}

function FlagIcon({ color, filled }: { color: string; filled?: boolean }) {
  return (
    <svg className={styles.flagIcon} viewBox="0 0 24 24" fill={filled ? color : 'none'} stroke={color} strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
      <path d="M4 15s1-1 4-1 5 2 8 2 4-1 4-1V3s-1 1-4 1-5-2-8-2-4 1-4 1z" />
      <line x1="4" y1="22" x2="4" y2="15" />
    </svg>
  );
}

/** The date pop-up's width, with the room it keeps from the window's edge */
const DATE_PICKER_WIDTH = 272;

const PRIORITIES = [
  { val: 0, title: 'Priority: None', color: 'var(--text-tertiary)' },
  { val: 1, title: 'Priority: Low', color: 'var(--priority-low, #3b82f6)' },
  { val: 2, title: 'Priority: Medium', color: 'var(--priority-medium, #eab308)' },
  { val: 3, title: 'Priority: High', color: 'var(--priority-high, #f97316)' },
  { val: 4, title: 'Priority: Critical', color: 'var(--priority-critical, #ef4444)' },
];

export function TaskContextMenu({
  task,
  position,
  onClose,
  onToggleStar,
  onSetPriority,
  onSetDueDate,
  onToggleMyDay,
  onStartTimer,
  onMoveTo,
  onDelete,
}: TaskContextMenuProps): React.ReactElement | null {
  const [showDatePicker, setShowDatePicker] = useState(false);
  const [showEstimate, setShowEstimate] = useState(false);
  const [showMoveSubMenu, setShowMoveSubMenu] = useState(false);
  const [showSectionSubMenu, setShowSectionSubMenu] = useState(false);
  const [menuCoords, setMenuCoords] = useState<{ x: number; y: number }>({ x: 0, y: 0 });
  const [subMenuCoords, setSubMenuCoords] = useState<{ x: number; y: number }>({ x: 0, y: 0 });
  const [sectionSubMenuCoords, setSectionSubMenuCoords] = useState<{ x: number; y: number }>({ x: 0, y: 0 });

  const menuRef = useRef<HTMLDivElement>(null);
  const moveToItemRef = useRef<HTMLButtonElement>(null);
  const sectionItemRef = useRef<HTMLButtonElement>(null);
  const subMenuRef = useRef<HTMLDivElement>(null);
  const sectionSubMenuRef = useRef<HTMLDivElement>(null);
  const hoverTimeoutRef = useRef<NodeJS.Timeout | null>(null);
  const sectionHoverTimeoutRef = useRef<NodeJS.Timeout | null>(null);

  const areas = useAreaStore((state) => state.orderedAreaIds.map((id) => state.areasById[id]).filter(Boolean));
  const projects = useProjectStore((state) => Object.values(state.projectsById).filter((p) => p.status !== 'archived'));
  const updateTask = useTaskStore((state) => state.updateTask);
  const isEnabled = useModuleStore((state) => state.isEnabled);
  const setBucket = useTaskStore((state) => state.setBucket);
  const setWaiting = useTaskStore((state) => state.setWaiting);
  const clearWaiting = useTaskStore((state) => state.clearWaiting);

  const isTopLevel = Boolean(task && !task.parent_task_id);
  const projectViewId = task?.project_id ? `project:${task.project_id}` : null;
  const hookActiveCustomGroupId = useViewGroupStore((state) =>
    projectViewId ? state.getActiveCustomGroup(projectViewId) : null
  );
  const activeCustomGroupId = typeof window === 'undefined'
    ? (projectViewId ? useViewGroupStore.getState().getActiveCustomGroup(projectViewId) : null)
    : hookActiveCustomGroupId;

  const hookCustomGroups = useCustomGroupStore((state) => state.groups);
  const customGroups = typeof window === 'undefined' ? useCustomGroupStore.getState().groups : hookCustomGroups;
  const activeCustomGroup = isTopLevel && activeCustomGroupId ? customGroups.find((g) => g.id === activeCustomGroupId) : null;

  const hookTaskCustomValues = useCustomGroupStore((state) => state.taskValues);
  const taskCustomValues = typeof window === 'undefined' ? useCustomGroupStore.getState().taskValues : hookTaskCustomValues;

  const hookCustomOverrides = useCustomGroupStore((state) => state.overrides);
  const customOverrides = typeof window === 'undefined' ? useCustomGroupStore.getState().overrides : hookCustomOverrides;
  const currentSectionId = task ? taskCustomValues[task.id] || null : null;

  const selectedIds = useSelectionStore((state) => state.selectedIds);
  const isMultiSelectActive = useSelectionStore((state) => state.isMultiSelectActive);

  useEffect(() => {
    setShowDatePicker(false);
    setShowEstimate(false);
    setShowMoveSubMenu(false);
    setShowSectionSubMenu(false);
  }, [task, position]);

  // Viewport-aware positioning for main menu
  useLayoutEffect(() => {
    if (!position) return;

    const estimatedWidth = menuRef.current?.offsetWidth ?? 266;
    const estimatedHeight = menuRef.current?.offsetHeight ?? 340;
    const padding = 10;

    let posX = position.x;
    let posY = position.y;

    // Boundary detection & flipping
    if (posX + estimatedWidth > window.innerWidth - padding) {
      posX = Math.max(padding, posX - estimatedWidth);
    }
    if (posY + estimatedHeight > window.innerHeight - padding) {
      posY = Math.max(padding, posY - estimatedHeight);
    }

    setMenuCoords({ x: Math.max(padding, posX), y: Math.max(padding, posY) });
  }, [position]);

  // Viewport-aware positioning for floating sub-menu
  const calculateSubMenuPosition = () => {
    if (!moveToItemRef.current) return;
    const itemRect = moveToItemRef.current.getBoundingClientRect();
    const subMenuWidth = 210;
    const subMenuHeight = 260;
    const padding = 10;

    // Horizontal: prefer right side, flip to left if overflowing
    let subX = itemRect.right + 4;
    if (subX + subMenuWidth > window.innerWidth - padding) {
      subX = itemRect.left - subMenuWidth - 4;
    }

    // Vertical: align with item top, clamp or flip upwards if overflowing
    let subY = itemRect.top - 4;
    if (subY + subMenuHeight > window.innerHeight - padding) {
      subY = Math.max(padding, window.innerHeight - subMenuHeight - padding);
    }

    setSubMenuCoords({ x: Math.max(padding, subX), y: Math.max(padding, subY) });
  };

  const calculateSectionSubMenuPosition = () => {
    if (!sectionItemRef.current) return;
    const itemRect = sectionItemRef.current.getBoundingClientRect();
    const subMenuWidth = 210;
    const subMenuHeight = 260;
    const padding = 10;

    let subX = itemRect.right + 4;
    if (subX + subMenuWidth > window.innerWidth - padding) {
      subX = itemRect.left - subMenuWidth - 4;
    }

    let subY = itemRect.top - 4;
    if (subY + subMenuHeight > window.innerHeight - padding) {
      subY = Math.max(padding, window.innerHeight - subMenuHeight - padding);
    }

    setSectionSubMenuCoords({ x: Math.max(padding, subX), y: Math.max(padding, subY) });
  };

  const handleMoveToMouseEnter = () => {
    if (hoverTimeoutRef.current) clearTimeout(hoverTimeoutRef.current);
    if (sectionHoverTimeoutRef.current) clearTimeout(sectionHoverTimeoutRef.current);
    setShowSectionSubMenu(false);
    calculateSubMenuPosition();
    setShowMoveSubMenu(true);
  };

  const handleMoveToMouseLeave = () => {
    if (hoverTimeoutRef.current) clearTimeout(hoverTimeoutRef.current);
    hoverTimeoutRef.current = setTimeout(() => {
      setShowMoveSubMenu(false);
    }, 150);
  };

  const handleSubMenuMouseEnter = () => {
    if (hoverTimeoutRef.current) clearTimeout(hoverTimeoutRef.current);
  };

  const handleSubMenuMouseLeave = () => {
    if (hoverTimeoutRef.current) clearTimeout(hoverTimeoutRef.current);
    hoverTimeoutRef.current = setTimeout(() => {
      setShowMoveSubMenu(false);
    }, 150);
  };

  const handleSectionMouseEnter = () => {
    if (sectionHoverTimeoutRef.current) clearTimeout(sectionHoverTimeoutRef.current);
    if (hoverTimeoutRef.current) clearTimeout(hoverTimeoutRef.current);
    setShowMoveSubMenu(false);
    calculateSectionSubMenuPosition();
    setShowSectionSubMenu(true);
  };

  const handleSectionMouseLeave = () => {
    if (sectionHoverTimeoutRef.current) clearTimeout(sectionHoverTimeoutRef.current);
    sectionHoverTimeoutRef.current = setTimeout(() => {
      setShowSectionSubMenu(false);
    }, 150);
  };

  const handleSectionSubMenuMouseEnter = () => {
    if (sectionHoverTimeoutRef.current) clearTimeout(sectionHoverTimeoutRef.current);
  };

  const handleSectionSubMenuMouseLeave = () => {
    if (sectionHoverTimeoutRef.current) clearTimeout(sectionHoverTimeoutRef.current);
    sectionHoverTimeoutRef.current = setTimeout(() => {
      setShowSectionSubMenu(false);
    }, 150);
  };

  // Close on Escape or outside interactions
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      // With the date pop-up open, Escape closes that first
      if (e.key === 'Escape' && !e.defaultPrevented && !showDatePicker) {
        onClose();
      }
    };
    const handleScroll = (e: Event) => {
      // Scrolling the page closes the menu; scrolling its own lists does not
      if ((e.target as HTMLElement | null)?.closest?.('[role="dialog"], [role="menu"]')) return;
      onClose();
    };

    window.addEventListener('keydown', handleKeyDown);
    window.addEventListener('scroll', handleScroll, true);
    window.addEventListener('resize', handleScroll);
    return () => {
      window.removeEventListener('keydown', handleKeyDown);
      window.removeEventListener('scroll', handleScroll, true);
      window.removeEventListener('resize', handleScroll);
      if (hoverTimeoutRef.current) clearTimeout(hoverTimeoutRef.current);
      if (sectionHoverTimeoutRef.current) clearTimeout(sectionHoverTimeoutRef.current);
    };
  }, [onClose, showDatePicker]);

  if (!task || !position) return null;

  const isStarred = task.is_starred === 1;
  const today = toISODateOnly(new Date());
  const isInMyDay = task.my_day_date === today;

  const dueDay = task.due_date ? toISODateOnly(task.due_date) : null;
  const quickDays = [
    { label: 'Today', date: today },
    { label: 'Tomorrow', date: addDaysISO(today, 1) },
    { label: 'Next week', date: addDaysISO(today, 7) },
  ];
  const isOtherDay = dueDay !== null && !quickDays.some((day) => day.date === dueDay);

  /** Changes only the day: a time the task already has stays. As in the date pop-up, it leaves Anytime or Someday. */
  const chooseDay = (date: string) => {
    if (task.bucket) setBucket(task.id, null);
    onSetDueDate?.(task.id, date, task.due_time ?? null, !task.due_time);
    onClose();
  };

  /** Beside the menu: on the left when the right has no room for the date pop-up */
  const datePickerX = (): number => {
    const right = menuCoords.x + (menuRef.current?.offsetWidth ?? 0);
    return right + DATE_PICKER_WIDTH <= window.innerWidth ? right + 5 : menuCoords.x - DATE_PICKER_WIDTH;
  };

  return (
    <>
      <div
        className={styles.backdrop}
        onClick={onClose}
        onContextMenu={(e) => {
          e.preventDefault();
          onClose();
        }}
      >
        {/* Main Context Menu */}
        <div
          ref={menuRef}
          className={styles.menu}
          style={{ top: `${menuCoords.y}px`, left: `${menuCoords.x}px` }}
          onClick={(e) => e.stopPropagation()}
          role="menu"
          data-state="open"
        >
          {/* Star / Unstar */}
          <button
            type="button"
            className={styles.item}
            onClick={() => {
              onToggleStar?.(task.id);
              onClose();
            }}
          >
            <span className={styles.itemIcon}>
              <StarIcon filled={isStarred} />
            </span>
            <span className={styles.itemLabel}>{isStarred ? 'Unpin from the top' : 'Pin to the top'}</span>
          </button>

          {/* My Day */}
          <button
            type="button"
            className={styles.item}
            onClick={() => {
              if (onToggleMyDay) {
                onToggleMyDay(task.id);
              } else {
                updateTask({
                  id: task.id,
                  my_day_date: isInMyDay ? null : today,
                });
              }
              onClose();
            }}
          >
            <span className={styles.itemIcon}>
              <SunIcon />
            </span>
            <span className={styles.itemLabel}>{isInMyDay ? 'Remove from My Day' : 'Add to My Day'}</span>
          </button>

          {/* Start Timer */}
          <button
            type="button"
            className={styles.item}
            onClick={async () => {
              onClose();
              if (onStartTimer) {
                onStartTimer(task);
              } else {
                const currentView = useAppStore.getState().activeListId;
                await usePomodoroStore.getState().startSession(task.id, 'work', task.title, currentView);
                await invoke(IPC.POMODORO.SHOW_MINI_WINDOW);
                await invoke(IPC.APP.MINIMIZE);
              }
            }}
          >
            <span className={styles.itemIcon}>
              <TomatoIcon />
            </span>
            <span className={styles.itemLabel}>Start timer</span>
          </button>

          {/* Estimate: how long it should take */}
          <button type="button" className={styles.item} onClick={() => setShowEstimate(true)}>
            <span className={styles.itemIcon}>
              <ClockIcon />
            </span>
            <span className={styles.itemLabel}>
              {task.estimated_minutes ? `Estimate: ${formatEstimate(task.estimated_minutes)}` : 'Set estimate'}
            </span>
          </button>

          {/* Unschedule Time Block */}
          {typeof task.scheduled_start_min === 'number' && (
            <button
              type="button"
              className={styles.item}
              onClick={async () => {
                const prevStart = task.scheduled_start_min;
                const prevDuration = task.scheduled_duration_min;
                await useTaskStore.getState().unscheduleTask(task.id);
                if (prevStart !== null && prevDuration !== null && prevStart !== undefined && prevDuration !== undefined) {
                  useUndoRedoStore.getState().pushAction({
                    description: `Unscheduled "${task.title}"`,
                    undoFn: async () => {
                      await useTaskStore.getState().updateTimeBlock(task.id, prevStart, prevDuration);
                    },
                    redoFn: async () => {
                      await useTaskStore.getState().unscheduleTask(task.id);
                    },
                  });
                }
                onClose();
              }}
            >
              <span className={styles.itemIcon}>
                <ClockIcon />
              </span>
              <span className={styles.itemLabel}>Unschedule</span>
            </button>
          )}

          <div className={styles.divider} />

          {/* Due date */}
          <div className={styles.dueLabel}>Due date</div>
          <div className={styles.dueRow} role="group" aria-label="Due date">
            {quickDays.map((day) => (
              <button
                key={day.label}
                type="button"
                className={styles.dueButton}
                aria-pressed={dueDay === day.date}
                onClick={() => chooseDay(day.date)}
              >
                {day.label}
              </button>
            ))}
            <button
              type="button"
              className={`${styles.dueButton} ${styles.dueCalendar}`}
              aria-label="Choose a date"
              title="Choose a date"
              aria-pressed={showDatePicker || isOtherDay}
              onClick={() => setShowDatePicker(true)}
            >
              <CalendarIcon />
            </button>
          </div>

          {/* Repeating tasks: leave out this one time */}
          {canSkipOccurrence(task) && (
            <button
              type="button"
              className={styles.item}
              onClick={() => {
                onClose();
                void skipOccurrence(task);
              }}
            >
              <span className={styles.itemIcon}>
                <SkipIcon />
              </span>
              <span className={styles.itemLabel}>Skip occurrence</span>
            </button>
          )}

          <div className={styles.divider} />

          {/* Move to... (Sub-floating menu trigger) */}
          <button
            ref={moveToItemRef}
            type="button"
            className={styles.item}
            onMouseEnter={handleMoveToMouseEnter}
            onMouseLeave={handleMoveToMouseLeave}
            onClick={() => {
              calculateSubMenuPosition();
              setShowMoveSubMenu((prev) => !prev);
            }}
          >
            <span className={styles.itemIcon}>
              <MoveArrowIcon />
            </span>
            <span className={styles.itemLabel}>Move to...</span>
            <ChevronRightIcon />
          </button>

          {/* Move to section... */}
          {activeCustomGroup && (
            <button
              ref={sectionItemRef}
              type="button"
              className={styles.item}
              onMouseEnter={handleSectionMouseEnter}
              onMouseLeave={handleSectionMouseLeave}
              onClick={() => {
                calculateSectionSubMenuPosition();
                setShowSectionSubMenu((prev) => !prev);
              }}
            >
              <span className={styles.itemIcon}>
                <MoveArrowIcon />
              </span>
              <span className={styles.itemLabel}>Move to section...</span>
              <ChevronRightIcon />
            </button>
          )}

          <div className={styles.divider} />

          {/* Priority Row (Clean Flags without labels or headers) */}
          <div className={styles.priorityRow}>
            {PRIORITIES.map((p) => {
              const isActive = task.priority === p.val;
              return (
                <button
                  key={p.val}
                  type="button"
                  title={p.title}
                  aria-label={p.title}
                  style={{ color: p.color }}
                  className={`${styles.priorityFlagBtn} ${isActive ? styles.priorityFlagBtnActive : ''}`}
                  onClick={() => {
                    onSetPriority?.(task.id, p.val);
                    onClose();
                  }}
                >
                  <FlagIcon color={p.color} filled={p.val !== 0} />
                </button>
              );
            })}
          </div>

          <div className={styles.divider} />

          {/* Delete Task */}
          <button
            type="button"
            className={`${styles.item} ${styles.itemDanger}`}
            onClick={() => {
              onDelete?.(task.id);
              onClose();
            }}
          >
            <span className={styles.itemIcon}>
              <TrashIcon />
            </span>
            <span className={styles.itemLabel}>Delete task</span>
          </button>
        </div>

        {/* Sub-Floating Menu: Move to... */}
        {showMoveSubMenu && (
          <div
            ref={subMenuRef}
            className={styles.subMenu}
            style={{ top: `${subMenuCoords.y}px`, left: `${subMenuCoords.x}px` }}
            onMouseEnter={handleSubMenuMouseEnter}
            onMouseLeave={handleSubMenuMouseLeave}
            onClick={(e) => e.stopPropagation()}
            role="menu"
            data-state="open"
          >
            {/* Waiting for */}
            {isEnabled('waiting_for') && (
              <button
                type="button"
                className={styles.item}
                onClick={async () => {
                  onClose();
                  if (task.waiting_on) {
                    await clearWaiting(task.id);
                  } else {
                    const person = await showPrompt({
                      title: 'Waiting For',
                      message: 'Waiting on whom or what?',
                      placeholder: 'e.g. Sarah for approval',
                    });
                    if (person && person.trim()) {
                      await setWaiting({ taskId: task.id, waitingOn: person.trim() });
                    }
                  }
                }}
              >
                <span className={styles.itemIcon}>
                  <HourglassIcon />
                </span>
                <span className={styles.itemLabel}>
                  {task.waiting_on ? `Waiting for: ${task.waiting_on} (Clear)` : 'Waiting for...'}
                </span>
              </button>
            )}

            {/* Anytime */}
            {isEnabled('anytime') && (
              <button
                type="button"
                className={styles.item}
                onClick={async () => {
                  await setBucket(task.id, task.bucket === 'anytime' ? null : 'anytime');
                  onClose();
                }}
              >
                <span className={styles.itemIcon}>
                  <ZapIcon />
                </span>
                <span className={styles.itemLabel}>
                  {task.bucket === 'anytime' ? 'Remove from Anytime' : 'Anytime'}
                </span>
              </button>
            )}

            {/* Someday */}
            {isEnabled('someday') && (
              <button
                type="button"
                className={styles.item}
                onClick={async () => {
                  await setBucket(task.id, task.bucket === 'someday' ? null : 'someday');
                  onClose();
                }}
              >
                <span className={styles.itemIcon}>
                  <BoxIcon />
                </span>
                <span className={styles.itemLabel}>
                  {task.bucket === 'someday' ? 'Remove from Someday' : 'Someday'}
                </span>
              </button>
            )}

            <div className={styles.divider} />

            {/* Inbox */}
            <button
              type="button"
              className={styles.item}
              onClick={() => {
                if (onMoveTo) {
                  onMoveTo(task.id, { area_id: null, project_id: null });
                }
                updateTask({
                  id: task.id,
                  area_id: null,
                  project_id: null,
                  list_id: 'list_inbox',
                  my_day_date: null,
                  due_date: null,
                  due_time: null,
                  bucket: null,
                  waiting_on: null,
                  waiting_since: null,
                  follow_up_date: null,
                });
                onClose();
              }}
            >
              <span className={styles.itemIcon}>
                <InboxIcon />
              </span>
              <span className={styles.itemLabel}>Inbox</span>
            </button>

            {/* Areas & Projects */}
            {areas.map((area) => {
              const areaProjects = projects.filter((p) => p.area_id === area.id);
              return (
                <React.Fragment key={area.id}>
                  <button
                    type="button"
                    className={styles.item}
                    onClick={() => {
                      if (onMoveTo) {
                        onMoveTo(task.id, { area_id: area.id, project_id: null });
                      } else {
                        updateTask({ id: task.id, area_id: area.id, project_id: null, list_id: null });
                      }
                      onClose();
                    }}
                  >
                    <span className={styles.itemIcon}>
                      <FolderIcon />
                    </span>
                    <span className={styles.itemLabel}>{area.name}</span>
                  </button>
                  {areaProjects.map((p) => (
                    <button
                      key={p.id}
                      type="button"
                      className={`${styles.item} ${styles.subNestedItem}`}
                      onClick={() => {
                        if (onMoveTo) {
                          onMoveTo(task.id, { area_id: p.area_id ?? null, project_id: p.id });
                        } else {
                          updateTask({ id: task.id, area_id: p.area_id ?? null, project_id: p.id, list_id: p.id });
                        }
                        onClose();
                      }}
                    >
                      <span className={styles.itemIcon}>
                        <FolderIcon />
                      </span>
                      <span className={styles.itemLabel}>{p.name}</span>
                    </button>
                  ))}
                </React.Fragment>
              );
            })}
          </div>
        )}

        {/* Sub-Floating Menu: Move to section... */}
        {showSectionSubMenu && activeCustomGroup && (
          <div
            ref={sectionSubMenuRef}
            className={styles.subMenu}
            style={{ top: `${sectionSubMenuCoords.y}px`, left: `${sectionSubMenuCoords.x}px` }}
            onMouseEnter={handleSectionSubMenuMouseEnter}
            onMouseLeave={handleSectionSubMenuMouseLeave}
            onClick={(e) => e.stopPropagation()}
            role="menu"
            data-state="open"
          >
            {/* Unsorted */}
            <button
              type="button"
              className={styles.item}
              onClick={async () => {
                const targetIds =
                  isMultiSelectActive && selectedIds.has(task.id)
                    ? Array.from(selectedIds)
                    : [task.id];
                await useCustomGroupStore.getState().moveTasks(targetIds, null);
                onClose();
              }}
            >
              <span className={styles.itemLabel}>Unsorted</span>
              {!currentSectionId && <span className={styles.itemIcon}>✓</span>}
            </button>

            <div className={styles.divider} />

            {/* Sections */}
            {(activeCustomGroup.sections ?? [])
              .filter((s) => {
                const isHidden = customOverrides.some((o) => o.section_id === s.id && o.is_hidden === 1);
                return !isHidden || s.id === currentSectionId;
              })
              .map((sec) => {
                const isSelected = currentSectionId === sec.id;
                const override = customOverrides.find((o) => o.section_id === sec.id);
                const secName = override?.name_override ?? sec.name;

                return (
                  <button
                    key={sec.id}
                    type="button"
                    className={styles.item}
                    onClick={async () => {
                      const targetIds =
                        isMultiSelectActive && selectedIds.has(task.id)
                          ? Array.from(selectedIds)
                          : [task.id];
                      await useCustomGroupStore.getState().moveTasks(targetIds, sec.id);
                      onClose();
                    }}
                  >
                    <span className={styles.itemLabel}>{secName}</span>
                    {isSelected && <span className={styles.itemIcon}>✓</span>}
                  </button>
                );
              })}
          </div>
        )}
      </div>

      {showEstimate && (
        <EstimatePopover
          value={task.estimated_minutes}
          position={{ x: datePickerX(), y: menuCoords.y }}
          onSelect={(minutes) => updateTask({ id: task.id, estimated_minutes: minutes })}
          onClose={() => {
            setShowEstimate(false);
            onClose();
          }}
        />
      )}

      {/* Inline Date Picker modal */}
      {showDatePicker && (
        <DatePicker
          initialDate={task.due_date}
          initialTime={task.due_time}
          initialAllDay={task.all_day === 1}
          initialBucket={task.bucket}
          position={{ x: datePickerX(), y: menuCoords.y }}
          hideQuickDays
          onSelect={(date, time, allDay) => {
            onSetDueDate?.(task.id, date, time, allDay);
            setShowDatePicker(false);
            onClose();
          }}
          onSelectBucket={(bucket) => {
            setBucket(task.id, bucket);
            setShowDatePicker(false);
            onClose();
          }}
          onClose={() => setShowDatePicker(false)}
        />
      )}
    </>
  );
}

export default TaskContextMenu;
