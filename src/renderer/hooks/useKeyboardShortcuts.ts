import { useEffect } from 'react';
import { useTaskStore } from '../stores/taskStore.js';
import { useListStore } from '../stores/listStore.js';
import { useAppStore } from '../stores/app-store.js';
import { useModuleStore } from '../stores/moduleStore.js';
import { useUndoRedo } from './useUndoRedo.js';
import { useShortcutStore, matchesShortcut } from '../stores/shortcutStore.js';
import { ipc } from '../services/ipc.js';
import { IPC } from '@shared/ipc-channels.js';
import type { Task } from '@shared/types/task.js';
import { toISODateOnly } from '@shared/utils/date.js';

interface UseKeyboardShortcutsOptions {
  activeTasks: Task[];
  selectedTaskId: string | null;
  onSelectTask?: (task: Task | null) => void;
  onToggleDetail?: () => void;
  onToggleFocusMode?: () => void;
  onOpenCommandPalette?: () => void;
  onDeleteTask?: (taskId: string) => void;
}

const OPEN_CHOICE =
  '[role="menu"][data-state="open"], [role="listbox"][data-state="open"], [role="dialog"][data-state="open"]';

/** True while a menu, pop-up or dialog is open, so the list's own keys leave the keyboard to it. */
export function isChoiceOpen(): boolean {
  return typeof document !== 'undefined' && document.querySelector(OPEN_CHOICE) !== null;
}

export function useKeyboardShortcuts({
  activeTasks,
  selectedTaskId,
  onSelectTask,
  onToggleDetail,
  onToggleFocusMode,
  onOpenCommandPalette,
  onDeleteTask,
}: UseKeyboardShortcutsOptions): void {
  const { toggleComplete, toggleStar, duplicateTask, updateTask, makeSubtask, promoteSubtask } =
    useTaskStore();
  const { orderedIds, listsById, setActiveList } = useListStore();
  const { setActiveListId } = useAppStore();
  const { undo, redo, pushAction } = useUndoRedo();

  useEffect(() => {
    useShortcutStore.getState().loadShortcuts();
  }, []);

  useEffect(() => {
    const handleKeyDown = async (e: KeyboardEvent) => {
      // Suspend all app hotkey execution during shortcut recording mode
      if (useShortcutStore.getState().isSuspended) {
        return;
      }

      const target = e.target as HTMLElement;
      const isInput =
        target.tagName === 'INPUT' ||
        target.tagName === 'TEXTAREA' ||
        target.isContentEditable;

      const isMac = typeof navigator !== 'undefined' && /Mac|iPod|iPhone|iPad/.test(navigator.platform);
      const modKey = isMac ? e.metaKey : e.ctrlKey;
      const shortcuts = useShortcutStore.getState().shortcuts;

      // Global hotkeys (work even inside inputs)
      // 0. F12 or Ctrl+Shift+I / Cmd+Option+I -> Toggle Developer Tools
      if (
        matchesShortcut(e, shortcuts['toggle_dev_tools'] || ['F12']) ||
        e.key === 'F12' ||
        (isMac
          ? modKey && e.altKey && (e.key.toLowerCase() === 'i' || e.key.toLowerCase() === 'c')
          : modKey && e.shiftKey && (e.key.toLowerCase() === 'i' || e.key.toLowerCase() === 'c'))
      ) {
        e.preventDefault();
        ipc.invoke(IPC.APP.TOGGLE_DEV_TOOLS).catch(() => {});
        return;
      }

      // 1. Command Palette
      if (matchesShortcut(e, shortcuts['command_palette'] || ['Ctrl', 'K'])) {
        e.preventDefault();
        onOpenCommandPalette?.();
        return;
      }

      // 2. Toggle Focus Mode
      if (matchesShortcut(e, shortcuts['toggle_focus_mode'] || ['Ctrl', 'Shift', 'F'])) {
        e.preventDefault();
        onToggleFocusMode?.();
        return;
      }

      // 4. Toggle Theme
      if (matchesShortcut(e, shortcuts['toggle_theme'] || ['Ctrl', 'Shift', 'T'])) {
        e.preventDefault();
        const root = document.documentElement;
        const currentTheme = root.getAttribute('data-theme') || 'dark';
        const nextTheme = currentTheme === 'dark' ? 'light' : 'dark';
        root.setAttribute('data-theme', nextTheme);
        ipc.invoke(IPC.SETTINGS.SET, { key: 'theme', value: nextTheme }).catch(() => {});
        return;
      }

      // 5. Undo
      if (matchesShortcut(e, shortcuts['undo'] || ['Ctrl', 'Z'])) {
        if (!isInput) {
          e.preventDefault();
          await undo();
          return;
        }
      }

      // 6. Redo
      if (
        matchesShortcut(e, shortcuts['redo'] || ['Ctrl', 'Shift', 'Z']) ||
        (modKey && e.key.toLowerCase() === 'y')
      ) {
        if (!isInput) {
          e.preventDefault();
          await redo();
          return;
        }
      }

      // 7. Ctrl+1..9 -> Jump to list 1..9
      if (modKey && !e.shiftKey && !e.altKey && /^[1-9]$/.test(e.key)) {
        const index = parseInt(e.key, 10) - 1;
        const listKeys = Object.keys(listsById);
        if (index < listKeys.length) {
          e.preventDefault();
          const targetListId = listKeys[index];
          setActiveListId(targetListId);
          setActiveList(targetListId);
          return;
        }
      }

      // 8. Ctrl+Shift+L -> Quick list switcher (focus first list or cycle)
      if (modKey && e.shiftKey && e.key.toLowerCase() === 'l') {
        e.preventDefault();
        onOpenCommandPalette?.();
        return;
      }

      // The remaining shortcuts ONLY execute when focus is NOT inside an editable input/textarea,
      // and while no menu, pop-up or dialog is open: its keys (arrows, Enter, Space) are its own
      if (isInput || isChoiceOpen()) return;

      // Enter and Space on a button, link or other control press that control, not the selected task
      if (
        (e.key === 'Enter' || e.key === ' ') &&
        target.closest?.('button, a[href], select, summary, [role="button"], [role="checkbox"], [role="switch"], [role="menuitem"], [role="tab"]')
      ) {
        return;
      }

      const currentIdx = activeTasks.findIndex((t) => t.id === selectedTaskId);
      const selectedTask = currentIdx >= 0 ? activeTasks[currentIdx] : null;

      // Navigation: ↑ / ↓
      if (e.key === 'ArrowDown') {
        e.preventDefault();
        if (activeTasks.length === 0) return;
        const nextIdx = currentIdx < activeTasks.length - 1 ? currentIdx + 1 : 0;
        onSelectTask?.(activeTasks[nextIdx]);
        return;
      }

      if (e.key === 'ArrowUp') {
        e.preventDefault();
        if (activeTasks.length === 0) return;
        const prevIdx = currentIdx > 0 ? currentIdx - 1 : activeTasks.length - 1;
        onSelectTask?.(activeTasks[prevIdx]);
        return;
      }

      // Space -> Toggle complete
      if (matchesShortcut(e, shortcuts['complete_task'] || ['Space']) && selectedTaskId) {
        e.preventDefault();
        toggleComplete(selectedTaskId);
        return;
      }

      // Enter or F2 -> Edit title / open detail
      if ((e.key === 'Enter' || e.key === 'F2') && selectedTask) {
        e.preventDefault();
        onSelectTask?.(selectedTask);
        // Focus title input inside detail pane if available
        setTimeout(() => {
          const detailTitle = document.querySelector('input[aria-label="Task title"]') as HTMLInputElement;
          detailTitle?.focus();
          detailTitle?.select();
        }, 50);
        return;
      }

      // Delete or Backspace -> Delete selected task
      if (matchesShortcut(e, shortcuts['delete_task'] || ['Delete']) && selectedTaskId) {
        e.preventDefault();
        onDeleteTask?.(selectedTaskId);
        return;
      }

      // Star / Unstar task
      if (matchesShortcut(e, shortcuts['star_task'] || ['S']) && selectedTaskId) {
        e.preventDefault();
        toggleStar(selectedTaskId);
        return;
      }

      // Toggle detail panel
      if (matchesShortcut(e, shortcuts['toggle_detail'] || ['Ctrl', 'I'])) {
        e.preventDefault();
        onToggleDetail?.();
        return;
      }

      // Tab -> Indent subtask (make child of task above it)
      if (e.key === 'Tab' && !e.shiftKey && selectedTaskId && currentIdx > 0) {
        e.preventDefault();
        const parentTask = activeTasks[currentIdx - 1];
        if (parentTask) {
          makeSubtask(selectedTaskId, parentTask.id);
        }
        return;
      }

      // Shift+Tab -> Outdent subtask
      if (e.key === 'Tab' && e.shiftKey && selectedTaskId && selectedTask?.parent_task_id) {
        e.preventDefault();
        promoteSubtask(selectedTaskId);
        return;
      }

      // Ctrl+Shift+M -> Toggle My Day
      if (modKey && e.shiftKey && e.key.toLowerCase() === 'm' && selectedTask) {
        e.preventDefault();
        const today = toISODateOnly();
        const nextDate = selectedTask.my_day_date ? null : today;
        updateTask({ id: selectedTask.id, my_day_date: nextDate });
        return;
      }

      // Duplicate task
      if (
        (matchesShortcut(e, shortcuts['duplicate_task'] || ['Ctrl', 'D']) ||
          (modKey && e.shiftKey && e.key.toLowerCase() === 'd')) &&
        selectedTaskId
      ) {
        e.preventDefault();
        duplicateTask(selectedTaskId);
        return;
      }

      // Navigate to Anytime
      if (matchesShortcut(e, shortcuts['nav_anytime'] || ['Ctrl', 'Shift', 'A'])) {
        if (useModuleStore.getState().isEnabled('anytime')) {
          e.preventDefault();
          setActiveListId('smart_anytime');
          setActiveList('smart_anytime');
          return;
        }
      }

      // Navigate to Someday (or toggle My Day Scheduler panel if someday is disabled)
      if (matchesShortcut(e, shortcuts['nav_someday'] || ['Ctrl', 'Shift', 'S'])) {
        if (useModuleStore.getState().isEnabled('someday')) {
          e.preventDefault();
          setActiveListId('smart_someday');
          setActiveList('smart_someday');
          return;
        }
        const { activeListId } = useAppStore.getState();
        if (activeListId === 'smart_my_day') {
          e.preventDefault();
          window.dispatchEvent(new CustomEvent('os11:toggle-scheduler'));
          return;
        }
      }

      // Navigate to Waiting For
      if (matchesShortcut(e, shortcuts['nav_waiting'] || ['Ctrl', 'Shift', 'W'])) {
        if (useModuleStore.getState().isEnabled('waiting_for')) {
          e.preventDefault();
          setActiveListId('smart_waiting_for');
          setActiveList('smart_waiting_for');
          return;
        }
      }

      // Ctrl+P -> Priority cycle (0 -> 1 -> 2 -> 3 -> 4 -> 0)
      if (modKey && e.key.toLowerCase() === 'p' && selectedTask) {
        e.preventDefault();
        const nextPriority = ((selectedTask.priority || 0) + 1) % 5;
        updateTask({ id: selectedTask.id, priority: nextPriority });
        return;
      }

      // Ctrl+D -> Due date (toggle tomorrow / today)
      if (modKey && e.key.toLowerCase() === 'd' && !e.shiftKey && selectedTask) {
        e.preventDefault();
        const tomorrow = new Date();
        tomorrow.setDate(tomorrow.getDate() + 1);
        const tomorrowStr = toISODateOnly(tomorrow);
        const nextDue = selectedTask.due_date ? null : tomorrowStr;
        updateTask({ id: selectedTask.id, due_date: nextDue });
        return;
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [
    activeTasks,
    selectedTaskId,
    onSelectTask,
    onToggleDetail,
    onToggleFocusMode,
    onOpenCommandPalette,
    onDeleteTask,
    toggleComplete,
    toggleStar,
    duplicateTask,
    updateTask,
    makeSubtask,
    promoteSubtask,
    orderedIds,
    listsById,
    setActiveListId,
    setActiveList,
    undo,
    redo,
    pushAction,
  ]);
}

export default useKeyboardShortcuts;
