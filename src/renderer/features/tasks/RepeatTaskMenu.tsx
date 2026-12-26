import React from 'react';
import { create } from 'zustand';
import type { Task } from '@shared/types/task.js';
import { useTaskStore } from '../../stores/taskStore.js';
import { useUndoRedoStore } from '../../hooks/useUndoRedo.js';
import { TaskContextMenu, type TaskContextMenuPosition } from './TaskContextMenu.js';
import { canSkipOccurrence } from './saveRepeat.js';

/**
 * The task menu for the places that have no right-click menu of their own: the calendars, the timeline, the schedule
 * and Waiting For. There only a repeating task gets it, so that this one time can be skipped.
 */

const useRepeatTaskMenu = create<{ task: Task | null; position: TaskContextMenuPosition | null }>(() => ({
  task: null,
  position: null,
}));

/** For `onContextMenu`. A task with nothing to skip is left alone. */
export function openRepeatTaskMenu(event: React.MouseEvent, task: Task): void {
  if (!canSkipOccurrence(task)) return;
  event.preventDefault();
  event.stopPropagation();
  useRepeatTaskMenu.setState({ task, position: { x: event.clientX, y: event.clientY } });
}

const close = (): void => useRepeatTaskMenu.setState({ task: null, position: null });

async function deleteWithUndo(id: string): Promise<void> {
  const { tasksById, deleteTask } = useTaskStore.getState();
  const target = tasksById[id];
  if (!target) return;
  await deleteTask(id);
  useUndoRedoStore.getState().pushAction({
    description: `Task "${target.title}" moved to trash`,
    undoFn: async () => {
      await useTaskStore.getState().restoreTask(id);
    },
    redoFn: async () => {
      await useTaskStore.getState().deleteTask(id);
    },
  });
}

/** Drawn once, at the top of the app */
export function RepeatTaskMenuHost(): React.ReactElement | null {
  const { task, position } = useRepeatTaskMenu();
  if (!task) return null;

  return (
    <TaskContextMenu
      task={task}
      position={position}
      onClose={close}
      onToggleStar={(id) => void useTaskStore.getState().toggleStar(id)}
      onSetPriority={(id, priority) => void useTaskStore.getState().updateTask({ id, priority })}
      onSetDueDate={(id, date, time, allDay) =>
        void useTaskStore
          .getState()
          .updateTask({ id, due_date: date, due_time: time, all_day: allDay ? 1 : 0 })
      }
      onDelete={(id) => void deleteWithUndo(id)}
    />
  );
}
