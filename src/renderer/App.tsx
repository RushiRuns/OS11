import React, { lazy, Suspense, useState, useEffect } from 'react';
import { useAppStore } from './stores/app-store.js';
import { useListStore } from './stores/listStore.js';
import { useModuleStore } from './stores/moduleStore.js';
import { Titlebar } from './components/Titlebar/Titlebar.js';
import { useScreenTitle } from './components/Titlebar/screen-title.js';

// Critical path — always in initial bundle (PERFORMANCE.md §5)
import { Sidebar } from './features/sidebar/Sidebar.js';
import { TaskList, countOpenSubtasks } from './features/tasks/TaskList.js';
import { BulkActionBar } from './features/tasks/BulkActionBar.js';
import { useSelectionStore } from './stores/selectionStore.js';
import { MyDayView } from './features/lists/MyDayView.js';
import { PlannedView } from './features/lists/PlannedView.js';
import { useUndoRedo, useUndoRedoStore } from './hooks/useUndoRedo.js';
import { formatForDisplay, toISODateOnly } from '@shared/utils/date.js';
import { resolvePlannedDrop, type PlannedDropData } from './hooks/usePlannedGroups.js';
import { shownPlannedDay } from './features/lists/plannedRows.js';
import { useActiveScrollbars } from './hooks/useActiveScrollbars.js';
import { SuggestionsSidebar } from './features/lists/SuggestionsSidebar.js';
import { RolloverPrompt } from './features/lists/RolloverPrompt.js';
import { PromptDialog, showPrompt } from './components/PromptDialog/PromptDialog.js';
import { TagView } from './features/tags/TagView.js';
import { Toast } from './components/Toast/Toast.js';
import { PeekHost } from './features/tasks/PeekHost.js';
import { RepeatTaskMenuHost } from './features/tasks/RepeatTaskMenu.js';
import { ReviewManager } from './features/review/ReviewManager.js';
import { AnimatePresence, motion } from 'framer-motion';
import { useTaskStore, getDescendantTaskIds, keepSubtaskDates, maybeCheckInLinkedHabit } from './stores/taskStore.js';
import { useNotificationStore } from './stores/notificationStore.js';
import { useSchedulerUiStore } from './stores/schedulerUiStore.js';
import { SchedulerSkeleton } from './features/lists/scheduler/SchedulerSkeleton.js';
import type { TimeBlockDragOverlayProps } from './features/lists/scheduler/TimeBlockDragOverlay.js';
import type { BoardCardProps } from './features/projects/BoardCard.js';
import { usePomodoroStore } from './stores/pomodoroStore.js';
import { useAttachmentStore } from './stores/attachmentStore.js';
import { useTagStore } from './stores/tagStore.js';
import { useProjectStore } from './stores/projectStore.js';
import { useAreaStore } from './stores/areaStore.js';
import { useCountsStore } from './stores/countsStore.js';
import {
  DndContext,
  DragOverlay,
  KeyboardSensor,
  useSensor,
  useSensors,
  type Active,
  type DragEndEvent,
  type DragMoveEvent,
  type DragStartEvent,
  type DragOverEvent,
} from '@dnd-kit/core';
import { AppPointerSensor } from './utils/dndSensors.js';
import { sortableKeyboardCoordinates } from '@dnd-kit/sortable';
import { schedulerCollisionDetection, calendarDayOf } from './features/lists/scheduler/schedulerCollision.js';
import { TaskRowDragOverlay } from './features/tasks/TaskRowDragOverlay.js';
import { DragLanding, captureDragCard } from './components/DragLayer/DragLanding.js';
import { DragZoneWatcher } from './components/DragLayer/DragZoneWatcher.js';
import {
  useDragUiStore,
  useCardShrunk,
  type LandingMode,
} from './stores/dragUiStore.js';
import {
  isSidebarDropId,
  refusesDrop,
  starTargets,
  tagTargets,
  type DragKind,
} from './features/tasks/dragRules.js';
import { HOUR_HEIGHT } from './features/lists/scheduler/useSchedulerLayout.js';
import { toISODate } from '../shared/utils/date.js';
import {
  placeBlock,
  snapToGrid,
  yToMinutes,
  defaultDuration,
  type BlockInterval,
} from '../shared/utils/schedulerMath.js';
import { ipc, invoke } from './services/ipc.js';
import { reloadAfterSync } from './services/sync-refresh.js';
import { IPC } from '@shared/ipc-channels.js';
import type { SystemInfo } from '@shared/types/settings.js';
import type { Task } from '../shared/types/task.js';

// Lazy views — loaded on-demand per PERFORMANCE.md §5 & vite.config.ts manualChunks
const OmnibarView = lazy(() =>
  import('./features/omnibar/OmnibarView.js').then((m) => ({ default: m.OmnibarView }))
);
const MiniTimerView = lazy(() =>
  import('./features/pomodoro/MiniTimerView.js').then((m) => ({ default: m.MiniTimerView }))
);
const FloatingQuickAddModal = lazy(() =>
  import('./features/quickadd/FloatingQuickAddModal.js').then((m) => ({ default: m.FloatingQuickAddModal }))
);
const AlertsView = lazy(() =>
  import('./features/alerts/AlertsView.js').then((m) => ({ default: m.AlertsView }))
);
const FocusModeView = lazy(() =>
  import('./features/focus/FocusModeView.js').then((m) => ({ default: m.FocusModeView }))
);
const DetailPanel = lazy(() => import('./features/tasks/DetailPanel.js'));
const Dashboard = lazy(() => import('./features/dashboard/Dashboard.js'));
const Goals = lazy(() => import('./features/goals/GoalsView.js'));
const Projects = lazy(() => import('./features/projects/Projects.js'));
const AreaView = lazy(() => import('./features/areas/AreaView.js'));
const Settings = lazy(() => import('./features/settings/Settings.js'));
const Pomodoro = lazy(() => import('./features/pomodoro/PomodoroView.js'));
const SchedulerPanel = lazy(() => import('./features/lists/scheduler/SchedulerPanel.js'));
const InboxTriageList = lazy(() => import('./features/inbox/InboxTriageList.js'));
const AnytimeView = lazy(() => import('./features/gtd/AnytimeView.js'));
const SomedayView = lazy(() => import('./features/gtd/SomedayView.js'));
const WaitingForView = lazy(() => import('./features/gtd/WaitingForView.js'));
const WeeklyReviewFlow = lazy(() => import('./features/review/WeeklyReviewFlow.js'));
const OnboardingFlow = lazy(() =>
  import('./features/onboarding/OnboardingFlow.js').then((m) => ({ default: m.OnboardingFlow }))
);
const AppLockScreen = lazy(() =>
  import('./features/settings/AppLockScreen.js').then((m) => ({ default: m.AppLockScreen }))
);
const CommandPalette = lazy(() =>
  import('./features/command-palette/CommandPalette.js').then((m) => ({ default: m.CommandPalette }))
);
const NotificationCenter = lazy(() =>
  import('./features/notifications/NotificationCenter.js').then((m) => ({ default: m.NotificationCenter }))
);

import {
  applyTheme,
  applyAccentColor,
  applyDensity,
  applySidebarGlass,
  applyFontSize,
  applyFontFamily,
} from './utils/theme.js';

import layoutStyles from './styles/layout.module.css';
import { isInMyDay } from './features/lists/my-day.js';
import { watchRepeatTimes } from './services/repeat-reveal.js';

function ViewSkeleton(): React.ReactElement {
  return (
    <div className={layoutStyles.skeletonLayout} aria-label="Loading view content">
      <div className={layoutStyles.skeletonHeader} />
      <div className={layoutStyles.skeletonBar} />
      <div className={layoutStyles.skeletonRows}>
        <div className={layoutStyles.skeletonRow} />
        <div className={layoutStyles.skeletonRow} />
        <div className={layoutStyles.skeletonRow} />
        <div className={layoutStyles.skeletonRow} />
      </div>
    </div>
  );
}

// Stable reference. An inline options object makes useSensor/useSensors return new objects on
// every App render, which re-creates every draggable's listeners in the middle of a drag.
const KEYBOARD_SENSOR_OPTIONS = { coordinateGetter: sortableKeyboardCoordinates };

type GridPlacement =
  | { kind: 'blocked' }
  | {
      kind: 'ok';
      task: Task;
      isTimeBlock: boolean;
      desiredStart: number;
      duration: number;
      placed: ReturnType<typeof placeBlock>;
    };

/**
 * Single source of truth for "where would this drag land in the scheduler grid".
 * Used by the live ghost preview (onDragMove) AND by the actual drop (onDragEnd), so the
 * preview can never disagree with where the block really ends up.
 *
 * `gridTop` is `over.rect.top`. dnd-kit's Rect compensates for scroll of the grid's scrollable
 * ancestors, so scrolling the scheduler panel mid-drag stays correct.
 */
function resolveGridPlacement(
  active: Active,
  gridTop: number,
  deltaY: number
): GridPlacement | null {
  const activeTop =
    active.rect.current.translated?.top ??
    (active.rect.current.initial ? active.rect.current.initial.top + deltaY : null);
  if (activeTop === null) return null;

  const isTimeBlock = active.data.current?.type === 'time-block';
  // A block is dragged as `block:<id>`, a row of the "To place" list as `place:<id>`
  const taskId = String(active.id).replace(/^(block|place):/, '');
  const task = useTaskStore.getState().tasksById[taskId];
  if (!task) return null;

  // Completed tasks and subtasks cannot be newly scheduled (v1 rule).
  if (!isTimeBlock && (task.is_completed === 1 || task.parent_task_id !== null)) {
    return { kind: 'blocked' };
  }

  const desiredStart = snapToGrid(yToMinutes(activeTop - gridTop, HOUR_HEIGHT));
  const duration = isTimeBlock ? (task.scheduled_duration_min ?? 30) : defaultDuration(task);
  const today = toISODate(new Date());
  const isDueToday =
    task.due_date === today && isInMyDay(task, today, useTaskStore.getState().showDueTodayInMyDay);
  const day = isDueToday ? today : (task.my_day_date ?? today);
  const others: BlockInterval[] = Object.values(useTaskStore.getState().tasksById)
    .filter(
      (t): t is Task =>
        t.id !== taskId &&
        t.my_day_date === day &&
        t.is_trashed === 0 &&
        typeof t.scheduled_start_min === 'number' &&
        typeof t.scheduled_duration_min === 'number'
    )
    .map((t) => ({
      id: t.id,
      start: t.scheduled_start_min!,
      duration: t.scheduled_duration_min!,
    }));

  const placed = placeBlock(others, desiredStart, duration, { allowShrink: !isTimeBlock });
  return { kind: 'ok', task, isTimeBlock, desiredStart, duration, placed };
}

export function App(): React.ReactElement {
  useActiveScrollbars();

  const isOmnibar = typeof window !== 'undefined' && window.location.hash.includes('omnibar');
  const isMiniTimer = typeof window !== 'undefined' && window.location.hash.includes('mini-timer');
  const isQuickAddModal =
    typeof window !== 'undefined' && window.location.hash.includes('quickadd-modal');
  const isAlerts = typeof window !== 'undefined' && window.location.hash.includes('#alerts');

  const {
    activeListId,
    setActiveListId,
    fetchSystemInfo,
    isSidebarVisible,
    setSidebarVisible,
    isSettingsOpen,
    closeSettings,
  } = useAppStore();

  const selectedTaskId = useTaskStore(s => s.selectedTaskId);
  const rightSlotActive = useTaskStore(s => s.rightSlotActive);
  const toggleRightSlotPeer = useTaskStore(s => s.toggleRightSlotPeer);
  const openDetail = useTaskStore(s => s.openDetail);
  const closeDetail = useTaskStore(s => s.closeDetail);
  const schedulerPanelWidth = useSchedulerUiStore(s => s.panelWidth);

  // Derive live task directly from Zustand store to ensure changes reflect instantly in sidebar
  const liveSelectedTask = useTaskStore(state =>
    selectedTaskId ? (state.tasksById[selectedTaskId] ?? null) : null
  );

  const titlebarTitle = useScreenTitle(activeListId);

  // Picked tasks belong to the screen they were picked on
  useEffect(() => {
    useSelectionStore.getState().clearSelection();
  }, [activeListId]);

  const handleSelectTask = (task: Task | null) => {
    if (task) {
      openDetail(task.id);
    } else {
      closeDetail();
    }
  };

  // Repeating tasks with a time appear in the lists when it comes
  useEffect(() => watchRepeatTimes(), []);

  // Auto-close detail sidebar if task is deleted or trashed
  useEffect(() => {
    if (selectedTaskId && (!liveSelectedTask || liveSelectedTask.is_trashed === 1)) {
      closeDetail();
    }
  }, [selectedTaskId, liveSelectedTask, closeDetail]);

  useEffect(() => {
    const handleToggleScheduler = () => {
      toggleRightSlotPeer('scheduler');
    };
    window.addEventListener('os11:toggle-scheduler', handleToggleScheduler);
    return () => window.removeEventListener('os11:toggle-scheduler', handleToggleScheduler);
  }, [toggleRightSlotPeer]);

  const [isCommandPaletteOpen, setIsCommandPaletteOpen] = useState(false);
  const [isFocusMode, setIsFocusMode] = useState(false);
  const [isOnboardingOpen, setIsOnboardingOpen] = useState(false);
  const [isLocked, setIsLocked] = useState(false);
  const isPomodoroFocus = usePomodoroStore(state => state.isFocusMode);
  const togglePomodoroFocus = usePomodoroStore(state => state.toggleFocusMode);
  const effectiveFocusMode = isFocusMode || isPomodoroFocus;
  // Ctrl+Z works on every screen, the ones without a task list too
  useUndoRedo();
  const lastToastAction = useUndoRedoStore(state => state.lastToastAction);
  const undo = useUndoRedoStore(state => state.undo);
  const clearToast = useUndoRedoStore(state => state.clearToast);

  useEffect(() => {
    fetchSystemInfo();
    useAttachmentStore.getState().loadCounts();

    // Check lock status
    invoke<{ isEnabled: boolean; isLocked: boolean }>(IPC.SECURITY.GET_STATUS)
      .then(status => {
        if (status?.isLocked) {
          setIsLocked(true);
        }
      })
      .catch(() => {});

    // Load initial settings and apply tokens
    invoke<Record<string, unknown>>(IPC.SETTINGS.GET_ALL)
      .then(settings => {
        if (settings) {
          if (
            settings.onboarding_completed === false ||
            settings.onboarding_completed === undefined
          ) {
            setIsOnboardingOpen(true);
          }
          if (settings.theme) applyTheme(settings.theme as 'auto');
          if (settings.accent_color) applyAccentColor(String(settings.accent_color));
          if (settings.density) applyDensity(settings.density as 'comfortable');
          if (settings.font_size) applyFontSize(String(settings.font_size));
          if (settings.font_family) applyFontFamily(String(settings.font_family));
          // On unless switched off, where the window can show it
          invoke<SystemInfo>(IPC.SYSTEM.GET_INFO)
            .then((info) => applySidebarGlass(info?.glass === true && settings.sidebar_glass !== false))
            .catch(() => {});
          // The titlebar's pin used to keep the window on top too. Nothing else saves that,
          // so a value left from then is turned off here.
          if (settings.always_on_top === true) {
            ipc.invoke(IPC.APP.SET_ALWAYS_ON_TOP, { pinned: false }).catch(console.error);
          }
          useTaskStore.setState({ showDueTodayInMyDay: settings.my_day_show_due_today === true });
        }
      })
      .catch(() => {});

    // Listen to theme and accent IPC events
    const unsubTheme = ipc.on(IPC.APP.SET_THEME, (data: unknown) => {
      const payload = data as {
        theme?: 'auto' | 'dark' | 'light';
        effectiveTheme?: 'dark' | 'light';
      };
      if (payload) {
        applyTheme(payload.theme ?? 'auto', payload.effectiveTheme);
      }
    });

    const unsubAccent = ipc.on(IPC.APP.SET_ACCENT_COLOR, (data: unknown) => {
      const payload = data as { hex?: string };
      if (payload?.hex) {
        applyAccentColor(payload.hex);
      }
    });

    const unsubSettingsTheme = ipc.on(IPC.SETTINGS.THEME_CHANGED, (theme: unknown) => {
      if (typeof theme === 'string') {
        applyTheme(theme as 'light' | 'dark');
      }
    });

    const unsubSettingsAccent = ipc.on(IPC.SETTINGS.ACCENT_COLOR_CHANGED, (hex: unknown) => {
      if (typeof hex === 'string') {
        applyAccentColor(hex);
      }
    });

    const unsubFocus = ipc.on(IPC.APP.FOCUS_QUICK_ADD, (_event: unknown, payload?: unknown) => {
      const data = payload as { navigateToInbox?: boolean } | undefined;
      if (data?.navigateToInbox) {
        useAppStore.getState().setActiveListId('list_inbox');
      }
      setTimeout(() => {
        const quickAddInput = document.querySelector(
          'input[placeholder*="Add a task"], textarea[placeholder*="Add a task"]'
        ) as HTMLInputElement | HTMLTextAreaElement | null;
        quickAddInput?.focus();
        quickAddInput?.select();
      }, 50);
    });

    const handleReplayOnboarding = () => {
      setIsOnboardingOpen(true);
    };
    window.addEventListener('os11:replay-onboarding', handleReplayOnboarding);

    // What Settings starts from a button opens in its place, not behind it
    const leaveSettings = () => useAppStore.getState().closeSettings();
    const SETTINGS_LEAVERS = ['os11:replay-onboarding', 'os11:start-monthly-review'];
    SETTINGS_LEAVERS.forEach((name) => window.addEventListener(name, leaveSettings));

    const handleKeyDown = (e: KeyboardEvent) => {
      const isMac =
        typeof navigator !== 'undefined' && /Mac|iPod|iPhone|iPad/.test(navigator.platform);
      const modKey = isMac ? e.metaKey : e.ctrlKey;

      if (
        e.key === 'F12' ||
        (isMac
          ? modKey && e.altKey && (e.key.toLowerCase() === 'i' || e.key.toLowerCase() === 'c')
          : modKey && e.shiftKey && (e.key.toLowerCase() === 'i' || e.key.toLowerCase() === 'c'))
      ) {
        e.preventDefault();
        ipc.invoke(IPC.APP.TOGGLE_DEV_TOOLS).catch(() => {});
        return;
      }

      if (e.key === 'Escape' && (isFocusMode || isPomodoroFocus)) {
        e.preventDefault();
        setIsFocusMode(false);
        if (isPomodoroFocus) togglePomodoroFocus();
      } else if (modKey && e.key.toLowerCase() === 'k' && !e.shiftKey) {
        e.preventDefault();
        setIsCommandPaletteOpen(prev => !prev);
      } else if (modKey && e.shiftKey && e.key.toLowerCase() === 'f') {
        e.preventDefault();
        setIsFocusMode(prev => !prev);
        togglePomodoroFocus();
      } else if (modKey && e.shiftKey && e.key.toLowerCase() === 'a') {
        if (useModuleStore.getState().isEnabled('anytime')) {
          e.preventDefault();
          setActiveListId('smart_anytime');
          useListStore.getState().setActiveList('smart_anytime');
        }
      } else if (modKey && e.shiftKey && e.key.toLowerCase() === 's') {
        if (useModuleStore.getState().isEnabled('someday')) {
          e.preventDefault();
          setActiveListId('smart_someday');
          useListStore.getState().setActiveList('smart_someday');
        }
      } else if (modKey && e.shiftKey && e.key.toLowerCase() === 'w') {
        if (useModuleStore.getState().isEnabled('waiting_for')) {
          e.preventDefault();
          setActiveListId('smart_waiting_for');
          useListStore.getState().setActiveList('smart_waiting_for');
        }
      }
    };

    const unsubTasksChanged = ipc.on(IPC.TASKS.CHANGED, () => {
      useTaskStore.getState().loadTasks();
    });

    // A small window saved a task: show it, with its tags, on the screen that is open
    const unsubTaskAdded = ipc.on(IPC.APP.TASK_ADDED, (_event, taskId) => {
      void useTaskStore
        .getState()
        .loadTasks()
        .then(() => useTagStore.getState().loadTagsForTask(String(taskId)));
      void useCountsStore.getState().loadCounts();
    });

    // The quick bar chose a list or a task
    const unsubShow = ipc.on(IPC.APP.SHOW_IN_MAIN, (_event, payload) => {
      const target = payload as { listId: string; taskId?: string };
      useAppStore.getState().setActiveListId(target.listId);
      if (target.taskId) {
        useTaskStore.getState().openDetail(target.taskId);
      } else {
        useTaskStore.getState().closeDetail();
      }
    });

    // The phone's changes were applied behind the screens' backs (Settings > Sync): read everything again.
    const unsubSyncData = ipc.on(IPC.SYNC.DATA_CHANGED, () => {
      void reloadAfterSync();
    });

    // A card outside the app ticked a task off
    const unsubOutsideDone = ipc.on(IPC.ALERTS.COMPLETED, (_event, taskId) => {
      void useTaskStore
        .getState()
        .loadTasks()
        .then(() => maybeCheckInLinkedHabit(String(taskId)));
      void useCountsStore.getState().loadCounts();
    });

    // "See all" on a card: the list under the bell
    const unsubShowAll = ipc.on(IPC.ALERTS.SHOW_ALL, () => {
      useNotificationStore.getState().setOpen(true);
    });

    window.addEventListener('keydown', handleKeyDown);

    return () => {
      unsubOutsideDone?.();
      unsubShowAll?.();
      unsubTasksChanged?.();
      unsubTaskAdded?.();
      unsubShow?.();
      unsubSyncData?.();
      unsubFocus?.();
      unsubTheme?.();
      unsubAccent?.();
      unsubSettingsTheme?.();
      unsubSettingsAccent?.();
      window.removeEventListener('os11:replay-onboarding', handleReplayOnboarding);
      SETTINGS_LEAVERS.forEach((name) => window.removeEventListener(name, leaveSettings));
      window.removeEventListener('keydown', handleKeyDown);
    };
  }, [fetchSystemInfo, togglePomodoroFocus, isFocusMode, isPomodoroFocus]);

  // ONE pointer sensor. Two sensors on the same event name overwrite each other in dnd-kit
  // (see dndSensors.ts), and no inline options objects, so these stay referentially stable.
  const dndSensors = useSensors(
    useSensor(AppPointerSensor),
    useSensor(KeyboardSensor, KEYBOARD_SENSOR_OPTIONS)
  );

  const isRightSlotVisible =
    !activeListId.startsWith('view_') &&
    ((activeListId === 'smart_my_day' &&
      (rightSlotActive === 'scheduler' || rightSlotActive === 'suggestions')) ||
      (rightSlotActive === 'detail' && Boolean(liveSelectedTask)));

  const rightSlotWidth = React.useMemo(() => {
    if (activeListId === 'smart_my_day') {
      if (rightSlotActive === 'scheduler') return `${schedulerPanelWidth}px`;
      if (rightSlotActive === 'suggestions') return 'var(--detail-panel-width, 360px)';
    }
    if (rightSlotActive === 'detail' && liveSelectedTask) {
      return 'var(--detail-panel-width, 360px)';
    }
    return '0px';
  }, [activeListId, rightSlotActive, schedulerPanelWidth, liveSelectedTask]);

  const [activeDragItem, setActiveDragItem] = useState<{
    type: 'time-block' | 'task-row';
    task?: Task;
    subtaskCount?: { completed: number; total: number };
    /** The subtasks still open below the task, however deep: they fold into the card */
    openSubtasks?: number;
    /** A card of a project's board: it has its own shape and folds only the subtasks in its column */
    board?: boolean;
  } | null>(null);
  const [dragOverTarget, setDragOverTarget] = useState<string | null>(null);
  // What the dark layer and the card look like: which part of the window the pointer is over, what
  // is carried, and whether the card is the small box over a sidebar row
  const dragZone = useDragUiStore((state) => state.zone);
  const dragKind = useDragUiStore((state) => state.kind);
  const dragGrab = useDragUiStore((state) => state.grab);
  const cardShrunk = useCardShrunk();
  // A board card folds only its subtasks in the same column, so its label counts the cards that fold
  const boardFoldCount = useDragUiStore((state) =>
    state.fold && state.fold.parentId === activeDragItem?.task?.id ? state.fold.ids.length : 0
  );

  // The preview of a dragged block shares the scheduler panel's stylesheet, so it is fetched when the
  // panel opens, which keeps that stylesheet out of the startup one. React.lazy cannot do this: inside
  // the drag layer the preview stayed blank.
  const [TimeBlockPreview, setTimeBlockPreview] =
    useState<React.ComponentType<TimeBlockDragOverlayProps> | null>(null);
  useEffect(() => {
    if (rightSlotActive !== 'scheduler') return;
    void import('./features/lists/scheduler/TimeBlockDragOverlay.js').then((module) =>
      setTimeBlockPreview(() => module.TimeBlockDragOverlay)
    );
  }, [rightSlotActive]);

  // The same for a dragged board card, which shares the board's stylesheet: fetched when a project
  // is open, so that the card is ready at the first drag
  const [BoardCardPreview, setBoardCardPreview] =
    useState<React.ComponentType<BoardCardProps> | null>(null);
  const isProjectOpen = activeListId.startsWith('project:') || activeListId === 'view_projects';
  useEffect(() => {
    if (!isProjectOpen) return;
    void import('./features/projects/BoardCard.js').then((module) =>
      setBoardCardPreview(() => module.BoardCard)
    );
  }, [isProjectOpen]);

  // Fetched once the window is up, so that opening a task's details for the first time has no wait.
  // The small windows never show the panel.
  useEffect(() => {
    if (isAlerts) return;
    if (isOmnibar || isMiniTimer || isQuickAddModal) return;
    void import('./features/tasks/DetailPanel.js');
  }, [isOmnibar, isMiniTimer, isQuickAddModal, isAlerts]);

  // The small windows
  if (isOmnibar || isMiniTimer || isQuickAddModal || isAlerts) {
    return (
      <Suspense fallback={null}>
        {isAlerts ? (
          <AlertsView />
        ) : isOmnibar ? (
          <OmnibarView />
        ) : isMiniTimer ? (
          <MiniTimerView />
        ) : (
          <FloatingQuickAddModal />
        )}
      </Suspense>
    );
  }

  const handleFocusTask = async (taskId: string) => {
    let task = useTaskStore.getState().tasksById[taskId];
    if (!task) {
      try {
        task = await ipc.invoke<Task>(IPC.TASKS.GET_BY_ID, taskId);
      } catch {
        // Best effort lookup
      }
    }
    if (task) {
      handleSelectTask(task);
      if (task.list_id) {
        useAppStore.getState().setActiveListId(task.list_id);
      } else {
        useAppStore.getState().setActiveListId('smart_all');
      }
    }
  };

  const renderMainContent = () => {
    if (activeListId.startsWith('tag:')) {
      const tagId = activeListId.slice(4);
      return (
        <TagView
          tagId={tagId}
          onSelectTask={handleSelectTask}
          selectedTaskId={liveSelectedTask?.id}
        />
      );
    }

    if (activeListId.startsWith('area:')) {
      const areaId = activeListId.slice(5);
      return (
        <Suspense fallback={<ViewSkeleton />}>
          <AreaView
            areaId={areaId}
            onSelectTask={handleSelectTask}
            selectedTaskId={liveSelectedTask?.id}
          />
        </Suspense>
      );
    }

    if (activeListId.startsWith('project:')) {
      return (
        <Suspense fallback={<ViewSkeleton />}>
          <Projects />
        </Suspense>
      );
    }

    switch (activeListId) {
      case 'list_inbox':
        return (
          <Suspense fallback={<ViewSkeleton />}>
            <InboxTriageList
              onSelectTask={handleSelectTask}
              selectedTaskId={liveSelectedTask?.id}
            />
          </Suspense>
        );
      case 'smart_my_day':
        return (
          <MyDayView
            onSelectTask={handleSelectTask}
            selectedTaskId={liveSelectedTask?.id}
            isSuggestionsOpen={rightSlotActive === 'suggestions'}
            onToggleSuggestions={() => toggleRightSlotPeer('suggestions')}
            isSchedulerOpen={rightSlotActive === 'scheduler'}
            onToggleScheduler={() => toggleRightSlotPeer('scheduler')}
          />
        );
      case 'smart_planned':
        return (
          <PlannedView onSelectTask={handleSelectTask} selectedTaskId={liveSelectedTask?.id} />
        );
      case 'smart_anytime':
        return (
          <Suspense fallback={<ViewSkeleton />}>
            <AnytimeView
              onSelectTask={handleSelectTask}
              selectedTaskId={liveSelectedTask?.id}
            />
          </Suspense>
        );
      case 'smart_someday':
        return (
          <Suspense fallback={<ViewSkeleton />}>
            <SomedayView
              onSelectTask={handleSelectTask}
              selectedTaskId={liveSelectedTask?.id}
            />
          </Suspense>
        );
      case 'smart_waiting_for':
        return (
          <Suspense fallback={<ViewSkeleton />}>
            <WaitingForView
              onSelectTask={handleSelectTask}
              selectedTaskId={liveSelectedTask?.id}
            />
          </Suspense>
        );
      case 'view_weekly_review':
        return (
          <Suspense fallback={<ViewSkeleton />}>
            <WeeklyReviewFlow onFinish={() => setActiveListId('smart_my_day')} />
          </Suspense>
        );
      case 'view_dashboard':
        return (
          <Suspense fallback={<ViewSkeleton />}>
            <Dashboard />
          </Suspense>
        );
      case 'view_agenda':
      case 'view_goals':
        return (
          <Suspense fallback={<ViewSkeleton />}>
            <Goals />
          </Suspense>
        );
      case 'view_projects':
        return (
          <Suspense fallback={<ViewSkeleton />}>
            <Projects />
          </Suspense>
        );
      case 'view_pomodoro':
        return (
          <Suspense fallback={<ViewSkeleton />}>
            <Pomodoro />
          </Suspense>
        );
      default:
        return <TaskList onSelectTask={handleSelectTask} selectedTaskId={liveSelectedTask?.id} />;
    }
  };


  const handleAppDragStart = (event: DragStartEvent) => {
    useSchedulerUiStore.getState().setIsDragging(true);
    const activeData = event.active.data?.current;

    // A drag with the keyboard has no pointer: it never shrinks the card or moves the layer
    const origin = event.activatorEvent as Partial<PointerEvent>;
    const withPointer = typeof origin.clientX === 'number' && typeof origin.clientY === 'number';
    const kind: DragKind =
      activeData?.type === 'time-block' ? 'block' : activeData?.type === 'to-place' ? 'to-place' : 'task';
    useDragUiStore.getState().begin({
      kind,
      keyboard: !withPointer,
      // Where the card is held is measured by DragZoneWatcher, once the row can be measured
      grab: null,
    });
    if (activeData?.type === 'time-block') {
      setActiveDragItem({
        type: 'time-block',
        task: activeData.task as Task,
      });
    } else if (activeData?.type === 'task-row' && activeData.board && activeData.task) {
      setActiveDragItem({ type: 'task-row', task: activeData.task as Task, board: true });
    } else if (
      (activeData?.type === 'task-row' || activeData?.type === 'to-place') &&
      activeData.task
    ) {
      setActiveDragItem({
        type: 'task-row',
        task: activeData.task as Task,
        subtaskCount: activeData.subtaskCount,
        openSubtasks: countOpenSubtasks((activeData.task as Task).id, useTaskStore.getState().tasksById),
      });
    } else {
      const task = useTaskStore.getState().tasksById[String(event.active.id)];
      if (task) {
        setActiveDragItem({
          type: 'task-row',
          task,
          openSubtasks: countOpenSubtasks(task.id, useTaskStore.getState().tasksById),
        });
      } else {
        setActiveDragItem(null);
      }
    }
  };

  const resetDragUi = () => {
    document.body.classList.remove('dnd-cursor-not-allowed');
    useSchedulerUiStore.getState().setIsDragging(false);
    useSchedulerUiStore.getState().setDragPreviewMinutes(null);
    useDragUiStore.getState().end();
    setActiveDragItem(null);
    setDragOverTarget(null);
  };

  // Ends the drag and says what the card does next. dnd-kit removes its own card the moment the
  // pointer lets go, so the state of the drag and the card's box are read first, and a copy of the
  // card plays out the landing (it slides into a row, or fades where it is).
  const endDragLook = () => {
    const snapshot = useDragUiStore.getState();
    const card = captureDragCard();
    resetDragUi();
    const land = (mode: LandingMode, targetId: string | null): boolean => {
      if (!card || !activeDragItem?.task || snapshot.kind === 'block') return false;
      useDragUiStore.getState().beginLanding({
        mode,
        task: activeDragItem.task,
        subtaskCount: activeDragItem.subtaskCount,
        rect: card.rect,
        startTransform: card.startTransform,
        shrunk: card.shrunk,
        grab: snapshot.grab,
        targetId,
      });
      return true;
    };
    return { snapshot, land };
  };

  // Esc: the dark layer fades and the card fades where it is
  const handleAppDragCancel = () => {
    const { land } = endDragLook();
    land('fade', null);
  };

  // Fires only when the hovered droppable CHANGES, not as the pointer moves inside one.
  // Keep position-dependent work out of here (see handleAppDragMove).
  const handleAppDragOver = (event: DragOverEvent) => {
    const { active, over } = event;
    const overIdStr = over ? String(over.id) : null;
    setDragOverTarget(overIdStr);

    const isTimeBlock = active.data?.current?.type === 'time-block';
    let notAllowed: boolean;
    let refused = false;
    if (isTimeBlock) {
      notAllowed = overIdStr !== 'scheduler-grid' && overIdStr !== 'my-day-list-drop-zone';
    } else {
      const overData = over?.data?.current as PlannedDropData | undefined;
      notAllowed = overData?.type === 'planned-group' && overData.kind === 'overdue';
      // A sidebar row that does not take this task: the open view's own row, All Tasks, Completed
      refused = refusesDrop({
        overId: overIdStr,
        activeListId: useAppStore.getState().activeListId,
        selectedProjectId: useProjectStore.getState().selectedProjectId,
        task: useTaskStore.getState().tasksById[String(active.id).replace(/^(block|place):/, '')],
      });
      notAllowed = notAllowed || refused;
      if (overIdStr === 'scheduler-grid') {
        // Completed tasks and subtasks cannot be scheduled: say so with the cursor instead of
        // silently doing nothing on drop.
        const dragged = useTaskStore.getState().tasksById[String(active.id).replace(/^place:/, '')];
        notAllowed = !dragged || dragged.is_completed === 1 || dragged.parent_task_id !== null;
      }
    }
    document.body.classList.toggle('dnd-cursor-not-allowed', notAllowed);
    useDragUiStore
      .getState()
      .setOver(
        overIdStr,
        (over?.data?.current as { groupKey?: string } | undefined)?.groupKey ?? null,
        refused
      );

    if (overIdStr !== 'scheduler-grid') {
      useSchedulerUiStore.getState().setDragPreviewMinutes(null);
    }
  };

  // Fires on every pointer move. This is what keeps the ghost block glued to the cursor.
  const handleAppDragMove = (event: DragMoveEvent) => {
    const { active, over, delta } = event;
    const ui = useSchedulerUiStore.getState();

    if (over?.id !== 'scheduler-grid') {
      if (ui.dragPreviewMinutes !== null) ui.setDragPreviewMinutes(null);
      return;
    }

    const plan = resolveGridPlacement(active, over.rect.top, delta.y);
    let next: { startMin: number; durationMin: number; isValid: boolean; title: string } | null =
      null;
    if (plan?.kind === 'ok') {
      const title = plan.task.title;
      next = plan.placed
        ? { startMin: plan.placed.start, durationMin: plan.placed.duration, isValid: true, title }
        : {
            startMin: Math.max(0, plan.desiredStart),
            durationMin: plan.duration,
            isValid: false,
            title,
          };
    }

    const prev = ui.dragPreviewMinutes;
    if (
      prev?.startMin === next?.startMin &&
      prev?.durationMin === next?.durationMin &&
      prev?.isValid === next?.isValid
    ) {
      return; // same snapped slot: skip the store write so the grid does not re-render per pixel
    }
    ui.setDragPreviewMinutes(next);
  };

  const handleAppDragEnd = async (event: DragEndEvent) => {
    const { snapshot, land } = endDragLook();

    const { active, over, delta } = event;
    if (!over) {
      land('fade', null);
      return;
    }

    // A project's tile on its area takes a drop just as its sidebar row does
    const overIdStr = String(over.id).replace(/^tile:/, '');
    const isTimeBlock = active.data?.current?.type === 'time-block';
    const activeTaskId = String(active.id).replace(/^(block|place):/, '');
    const task = useTaskStore.getState().tasksById[activeTaskId];
    if (!task) return;

    if (overIdStr === 'scheduler-grid') {
      const plan = resolveGridPlacement(active, over.rect.top, delta.y);
      if (plan?.kind !== 'ok' || !plan.placed) return;
      const placed = plan.placed;

      if (plan.isTimeBlock) {
        const prevStart = task.scheduled_start_min;
        const prevDuration = task.scheduled_duration_min;
        if (placed.start === prevStart && placed.duration === prevDuration) return;

        await useTaskStore.getState().updateTimeBlock(activeTaskId, placed.start, placed.duration);
        if (typeof prevStart === 'number' && typeof prevDuration === 'number') {
          useUndoRedoStore.getState().pushAction({
            description: `Moved "${task.title}"`,
            showToast: false,
            undoFn: async () => {
              await useTaskStore.getState().updateTimeBlock(activeTaskId, prevStart, prevDuration);
            },
            redoFn: async () => {
              await useTaskStore.getState().updateTimeBlock(activeTaskId, placed.start, placed.duration);
            },
          });
        }
        return;
      }

      await useTaskStore.getState().scheduleTask(activeTaskId, placed.start, placed.duration);
      useUndoRedoStore.getState().pushAction({
        description: `Scheduled "${task.title}"`,
        showToast: false,
        undoFn: async () => {
          await useTaskStore.getState().unscheduleTask(activeTaskId);
        },
        redoFn: async () => {
          await useTaskStore.getState().scheduleTask(activeTaskId, placed.start, placed.duration);
        },
      });
      return;
    }

    if (overIdStr === 'my-day-list-drop-zone') {
      if (isTimeBlock) {
        const prevStart = task.scheduled_start_min;
        const prevDuration = task.scheduled_duration_min;
        await useTaskStore.getState().unscheduleTask(activeTaskId);
        if (prevStart !== null && prevDuration !== null && prevStart !== undefined && prevDuration !== undefined) {
          useUndoRedoStore.getState().pushAction({
            description: `Unscheduled "${task.title}"`,
            showToast: false,
            undoFn: async () => {
              await useTaskStore.getState().updateTimeBlock(activeTaskId, prevStart, prevDuration);
            },
            redoFn: async () => {
              await useTaskStore.getState().unscheduleTask(activeTaskId);
            },
          });
        }
      }
      return;
    }

    if (isTimeBlock) {
      // Drop time-block anywhere else is cancelled
      return;
    }

    // A sidebar row that does not take this task changes nothing, whether the pointer or the keyboard
    // chose it
    if (
      refusesDrop({
        overId: String(over.id),
        activeListId: useAppStore.getState().activeListId,
        selectedProjectId: useProjectStore.getState().selectedProjectId,
        task,
      })
    ) {
      land('fade', null);
      return;
    }

    // Dropped on a sidebar row (not on a project's tile in an area): the box slides into the row and
    // the number on it pops. A drop with the keyboard has no box, so the number pops at once.
    const rowId = String(over.id);
    const onSidebarRow = isSidebarDropId(rowId);
    const asksFirst = rowId === 'list:smart_waiting_for';
    if (onSidebarRow && !asksFirst) {
      if (snapshot.keyboard) {
        land('fade', null);
        useDragUiStore.getState().landNow(rowId);
      } else if (!land('slide', rowId)) {
        useDragUiStore.getState().landNow(rowId);
      }
    }

    const originalTask = { ...task };
    const tasksByIdBefore = useTaskStore.getState().tasksById;
    const descendantIds = getDescendantTaskIds(activeTaskId, tasksByIdBefore);
    const affectedSnapshots: Task[] = [
      originalTask,
      ...descendantIds
        .map((id) => (tasksByIdBefore[id] ? { ...tasksByIdBefore[id] } : null))
        .filter(Boolean) as Task[],
    ];

    const pushMoveUndo = (destinationLabel: string) => {
      useUndoRedoStore.getState().pushAction({
        description: `Moved "${originalTask.title}" to ${destinationLabel}`,
        showToast: false,
        undoFn: async () => {
          for (const snap of affectedSnapshots) {
            await useTaskStore.getState().updateTask({
              id: snap.id,
              parent_task_id: snap.parent_task_id ?? null,
              bucket: snap.bucket ?? null,
              my_day_date: snap.my_day_date ?? null,
              project_id: snap.project_id ?? null,
              area_id: snap.area_id ?? null,
              list_id: snap.list_id ?? null,
              due_date: snap.due_date ?? null,
              due_time: snap.due_time ?? null,
              waiting_on: snap.waiting_on ?? null,
              waiting_since: snap.waiting_since ?? null,
              follow_up_date: snap.follow_up_date ?? null,
            });
          }
        },
      });
    };

    if (overIdStr.startsWith('list:')) {
      const targetListId = overIdStr.slice(5);
      if (targetListId === 'smart_my_day') {
        const today = toISODateOnly(new Date());
        await useTaskStore.getState().updateTask({ id: activeTaskId, my_day_date: today, bucket: null });
        pushMoveUndo('My Day');
      } else if (targetListId === 'smart_anytime') {
        await useTaskStore.getState().setBucket(activeTaskId, 'anytime');
        pushMoveUndo('Anytime');
      } else if (targetListId === 'smart_someday') {
        await useTaskStore.getState().setBucket(activeTaskId, 'someday');
        pushMoveUndo('Someday');
      } else if (targetListId === 'smart_waiting_for') {
        // The box waits on the row while the question is open
        const boxWaits = !snapshot.keyboard && land('wait', rowId);
        const person = await showPrompt({
          title: 'Waiting For',
          message: 'Waiting on whom or what?',
          placeholder: 'e.g. Sarah for approval',
        });
        if (person && person.trim()) {
          if (boxWaits) useDragUiStore.getState().setLandingMode('slide');
          else useDragUiStore.getState().landNow(rowId);
          // The task and its open subtasks wait on the same person
          const waitingIds = [
            activeTaskId,
            ...descendantIds.filter((id) => useTaskStore.getState().tasksById[id]?.is_completed !== 1),
          ];
          for (const id of waitingIds) {
            await useTaskStore.getState().setWaiting({ taskId: id, waitingOn: person.trim() });
          }
          pushMoveUndo(`Waiting For (${person.trim()})`);
        } else if (boxWaits) {
          // Cancelled: it grows back and fades, and nothing changes
          useDragUiStore.getState().setLandingMode('back');
        }
      } else if (targetListId === 'list_inbox') {
        await useTaskStore.getState().updateTask({
          id: activeTaskId,
          list_id: 'list_inbox',
          project_id: null,
          area_id: null,
          bucket: null,
        });
        pushMoveUndo('Inbox');
      } else if (targetListId === 'smart_important') {
        // The task and its subtasks get the star; one that has it already keeps it
        const starred = starTargets([activeTaskId, ...descendantIds], useTaskStore.getState().tasksById);
        for (const id of starred) await useTaskStore.getState().toggleStar(id);
        if (starred.length > 0) {
          const setStars = async (wanted: boolean): Promise<void> => {
            for (const id of starred) {
              const isStarred = useTaskStore.getState().tasksById[id]?.is_starred === 1;
              if (isStarred !== wanted) await useTaskStore.getState().toggleStar(id);
            }
          };
          useUndoRedoStore.getState().pushAction({
            description: `Starred "${originalTask.title}"`,
            showToast: false,
            undoFn: () => setStars(false),
            redoFn: () => setStars(true),
          });
        }
      } else if (targetListId === 'smart_planned') {
        const today = toISODateOnly(new Date());
        await useTaskStore.getState().updateTask({ id: activeTaskId, due_date: today, bucket: null });
        pushMoveUndo('Planned');
      } else {
        await useTaskStore.getState().updateTask({ id: activeTaskId, list_id: targetListId, bucket: null });
        const listName = useListStore.getState().listsById[targetListId]?.name || 'List';
        pushMoveUndo(listName);
      }
      return;
    }

    if (overIdStr.startsWith('area:')) {
      const targetAreaId = overIdStr.slice(5);
      await useTaskStore.getState().updateTask({
        id: activeTaskId,
        area_id: targetAreaId,
        project_id: null,
        list_id: null,
      });
      const areaName = useAreaStore.getState().areasById[targetAreaId]?.name || 'Area';
      pushMoveUndo(areaName);
      return;
    }

    if (overIdStr.startsWith('project:')) {
      const targetProjectId = overIdStr.slice(8);
      const proj = useProjectStore.getState().projectsById[targetProjectId];
      await useTaskStore.getState().updateTask({
        id: activeTaskId,
        project_id: targetProjectId,
        area_id: proj?.area_id ?? null,
        bucket: null,
      });
      pushMoveUndo(proj?.name || 'Project');
      return;
    }

    if (overIdStr.startsWith('tag:')) {
      const targetTagId = overIdStr.slice(4);
      // The task and its subtasks get the tag; one that has it already keeps it. The tags of a
      // subtask that was never on screen are not loaded yet, so they are read first.
      await Promise.all(
        [activeTaskId, ...descendantIds].map((id) => useTagStore.getState().loadTagsForTask(id))
      );
      const tagged = tagTargets(
        [activeTaskId, ...descendantIds],
        targetTagId,
        useTagStore.getState().taskTagsByTaskId
      );
      for (const id of tagged) await useTagStore.getState().addTagToTask(id, targetTagId);
      if (tagged.length > 0) {
        useUndoRedoStore.getState().pushAction({
          description: `Tagged "${originalTask.title}"`,
          showToast: false,
          undoFn: async () => {
            for (const id of tagged) await useTagStore.getState().removeTagFromTask(id, targetTagId);
          },
          redoFn: async () => {
            for (const id of tagged) await useTagStore.getState().addTagToTask(id, targetTagId);
          },
        });
      }
      return;
    }

    // A day of a project's calendar: the task is due that day
    const calendarDay = calendarDayOf(over.id);
    if (calendarDay) {
      if (task.due_date !== calendarDay) {
        await useTaskStore.getState().updateTask({ id: activeTaskId, due_date: calendarDay });
      }
      return;
    }

    const overData = over.data?.current as PlannedDropData | undefined;

    if (overData?.type === 'planned-group') {
      const target = useTaskStore.getState().tasksById[activeTaskId];
      if (!target) return;

      const todayStr = toISODateOnly(new Date());
      // A subtask without a day is on its task's: dropped back there it must not be given one
      const onDay = shownPlannedDay(target, useTaskStore.getState().tasksById);
      const resolvedTargetDate = resolvePlannedDrop({ ...target, due_date: onDay }, overData, todayStr);
      if (!resolvedTargetDate) {
        return;
      }

      const prevDueDate = target.due_date;
      const restoreSubtaskDates = keepSubtaskDates(activeTaskId);
      await useTaskStore.getState().updateTask({ id: activeTaskId, due_date: resolvedTargetDate });

      const displayDate = formatForDisplay(resolvedTargetDate);
      useUndoRedoStore.getState().pushAction({
        description: `Moved to ${displayDate}`,
        showToast: false,
        undoFn: async () => {
          await useTaskStore.getState().updateTask({ id: activeTaskId, due_date: prevDueDate });
          await restoreSubtaskDates();
        },
        redoFn: async () => {
          await useTaskStore.getState().updateTask({ id: activeTaskId, due_date: resolvedTargetDate });
        },
      });
      return;
    }
  };

  return (
    <div className={layoutStyles.container}>
      {/* App Lock Protection Overlay */}
      {isLocked && (
        <Suspense fallback={null}>
          <AppLockScreen onUnlock={() => setIsLocked(false)} />
        </Suspense>
      )}

      {/* Onboarding Flow for First Launch or Replay */}
      {isOnboardingOpen && (
        <Suspense fallback={null}>
          <OnboardingFlow onComplete={() => setIsOnboardingOpen(false)} />
        </Suspense>
      )}

      {/* Recurring Review Manager */}
      <ReviewManager />

      <PeekHost />
      <RepeatTaskMenuHost />

      {/* Settings, as a window over the current screen */}
      {isSettingsOpen && !isLocked && !isOnboardingOpen && (
        <Suspense fallback={null}>
          <Settings onClose={closeSettings} />
        </Suspense>
      )}

      {/* Custom Frameless Titlebar */}
      <Titlebar title={titlebarTitle} />

      {/* Full-Screen Focus Mode View or Three-Column Grid */}
      {effectiveFocusMode ? (
        <Suspense fallback={null}>
          <FocusModeView
            task={liveSelectedTask}
            onClose={() => {
              setIsFocusMode(false);
              if (isPomodoroFocus) togglePomodoroFocus();
            }}
            onSelectTask={handleSelectTask}
          />
        </Suspense>
      ) : (
        <DndContext
          sensors={dndSensors}
          collisionDetection={schedulerCollisionDetection}
          onDragStart={handleAppDragStart}
          onDragOver={handleAppDragOver}
          onDragMove={handleAppDragMove}
          onDragEnd={handleAppDragEnd}
          onDragCancel={handleAppDragCancel}
        >
          <DragZoneWatcher />
          <div
            className={layoutStyles.shellGrid}
            style={{ '--right-slot-width': rightSlotWidth } as React.CSSProperties}
            data-sidebar={effectiveFocusMode || !isSidebarVisible ? 'hidden' : 'visible'}
            data-detail={effectiveFocusMode || !isRightSlotVisible ? 'hidden' : 'visible'}
            data-focus={effectiveFocusMode ? 'active' : 'inactive'}
            data-dragging={activeDragItem ? 'true' : 'false'}
            data-drag-zone={dragZone}
            data-drag-kind={dragKind}
          >
            {/* Column 1: Sidebar (Critical path) */}
            <div className={layoutStyles.sidebarCol}>
              <Sidebar />
            </div>

            {/* Column 2: Center Main Content (TaskList, MyDayView, or Lazy View) */}
            <main
              className={`${layoutStyles.mainCol} ${!isSidebarVisible ? layoutStyles.mainColSidebarHidden : ''}`}
            >
              {!isSidebarVisible && !effectiveFocusMode && (
                <button
                  type="button"
                  className={layoutStyles.floatingSidebarToggle}
                  onClick={() => setSidebarVisible(true)}
                  title="Expand sidebar"
                  aria-label="Expand sidebar"
                >
                  <svg
                    viewBox="0 0 24 24"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="1.6"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    aria-hidden="true"
                  >
                    <rect width="18" height="18" x="3" y="3" rx="2" />
                    <path d="M9 3v18" />
                  </svg>
                </button>
              )}
              {renderMainContent()}
            </main>

            {/* Column 3: Right Slot (Detail Panel / Suggestions / Scheduler) */}
            <div className={layoutStyles.detailCol} data-slot={rightSlotActive}>
              <AnimatePresence mode="wait">
                {activeListId === 'smart_my_day' && rightSlotActive === 'scheduler' ? (
                  <motion.div
                    key="scheduler"
                    initial={{ opacity: 0 }}
                    animate={{ opacity: 1 }}
                    exit={{ opacity: 0 }}
                    transition={{ duration: 0.15 }}
                    style={{ height: '100%', width: '100%' }}
                  >
                    <Suspense fallback={<SchedulerSkeleton />}>
                      <SchedulerPanel />
                    </Suspense>
                  </motion.div>
                ) : activeListId === 'smart_my_day' && rightSlotActive === 'suggestions' ? (
                  <motion.div
                    key="suggestions"
                    initial={{ opacity: 0 }}
                    animate={{ opacity: 1 }}
                    exit={{ opacity: 0 }}
                    transition={{ duration: 0.15 }}
                    style={{ height: '100%', width: '100%' }}
                  >
                    <SuggestionsSidebar onClose={() => toggleRightSlotPeer('suggestions')} />
                  </motion.div>
                ) : rightSlotActive === 'detail' && liveSelectedTask ? (
                  <motion.div
                    key={`detail-${liveSelectedTask.id}`}
                    initial={{ opacity: 0 }}
                    animate={{ opacity: 1 }}
                    exit={{ opacity: 0 }}
                    transition={{ duration: 0.15 }}
                    style={{ height: '100%', width: '100%' }}
                  >
                    <Suspense fallback={null}>
                      <DetailPanel
                        task={liveSelectedTask}
                        onClose={closeDetail}
                      />
                    </Suspense>
                  </motion.div>
                ) : null}
              </AnimatePresence>
            </div>
          </div>

          {/* Centralized Floating Drag Overlay */}
          <DragOverlay dropAnimation={null}>
            {activeDragItem?.type === 'time-block' && activeDragItem.task && TimeBlockPreview ? (
              <TimeBlockPreview
                task={activeDragItem.task}
                isOverGrid={dragOverTarget === 'scheduler-grid'}
                isOverList={dragOverTarget === 'my-day-list-drop-zone'}
                isOutside={
                  dragOverTarget !== 'scheduler-grid' &&
                  dragOverTarget !== 'my-day-list-drop-zone'
                }
              />
            ) : activeDragItem?.type === 'task-row' && activeDragItem.board && activeDragItem.task ? (
              // Over the main view the card keeps its own shape; over the sidebar it is the row that shrinks
              BoardCardPreview && dragZone !== 'sidebar' ? (
                <BoardCardPreview task={activeDragItem.task} isOverlay openSubtasks={boardFoldCount} />
              ) : (
                <TaskRowDragOverlay
                  task={activeDragItem.task}
                  openSubtasks={boardFoldCount}
                  shrunk={cardShrunk}
                  grab={dragGrab}
                />
              )
            ) : activeDragItem?.type === 'task-row' && activeDragItem.task ? (
              <TaskRowDragOverlay
                task={activeDragItem.task}
                subtaskCount={activeDragItem.subtaskCount}
                openSubtasks={activeDragItem.openSubtasks}
                shrunk={cardShrunk}
                grab={dragGrab}
              />
            ) : null}
          </DragOverlay>

          {/* What the card does after the pointer lets go: slides into a row, or fades */}
          <DragLanding />
        </DndContext>
      )}

      {/* Actions for the picked tasks, on every screen */}
      {!effectiveFocusMode && <BulkActionBar />}

      {/* Rollover Prompt on day change for incomplete yesterday tasks */}
      <RolloverPrompt />

      {/* Global Prompt Dialog (replaces window.prompt for Electron) */}
      <PromptDialog />

      {/* Command Palette Spotlight modal (Ctrl+K) */}
      <Suspense fallback={null}>
        <CommandPalette
          isOpen={isCommandPaletteOpen}
          onClose={() => setIsCommandPaletteOpen(false)}
          onToggleFocusMode={() => {
            setIsFocusMode(prev => !prev);
            togglePomodoroFocus();
          }}
        />
      </Suspense>

      {/* Slide-In In-App Notification Center Drawer */}
      <Suspense fallback={null}>
        <NotificationCenter onFocusTask={handleFocusTask} />
      </Suspense>

      {/* Global In-App Notification Toast */}
      {lastToastAction && (
        <div
          style={{
            position: 'fixed',
            bottom: 'var(--toast-bottom)',
            right: 'var(--space-6, 24px)',
            zIndex: 'var(--z-notification, 500)',
            pointerEvents: 'none',
          }}
        >
          <Toast
            key={lastToastAction.id}
            id={lastToastAction.id}
            message={lastToastAction.description}
            variant="undo"
            actionLabel="Undo"
            onAction={async () => {
              await undo();
              clearToast();
            }}
            // A message that has been replaced must not take the new one away with it
            onDismiss={(id) => {
              if (useUndoRedoStore.getState().lastToastAction?.id === id) clearToast();
            }}
            duration={3500}
          />
        </div>
      )}
    </div>
  );
}

export default App;
