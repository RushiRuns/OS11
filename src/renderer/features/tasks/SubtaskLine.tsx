import React, { useEffect } from 'react';
import { create } from 'zustand';
import { useTaskStore } from '../../stores/taskStore.js';
import type { Task } from '@shared/types/task.js';
import styles from './SubtaskLine.module.css';

/** The empty subtask line that Tab opens while a title is edited. One at a time. */
export const useSubtaskDraft = create<{
  parentId: string | null;
  text: string;
  /** Set by Shift+Tab: the task whose title is to be edited again */
  backToId: string | null;
}>(() => ({ parentId: null, text: '', backToId: null }));

export const openSubtaskLine = (parentId: string): void =>
  useSubtaskDraft.setState({ parentId, text: '', backToId: null });

const closeSubtaskLine = (backToId: string | null = null): void =>
  useSubtaskDraft.setState({ parentId: null, text: '', backToId });

/** How many tasks lie between a row and the task above it, or null when it is not below it */
function levelsBelow(tasksById: Record<string, Task>, rowId: string, parentId: string): number | null {
  let id: string | null | undefined = rowId;
  for (let levels = 0; id; levels++) {
    if (id === parentId) return levels;
    id = tasksById[id]?.parent_task_id;
  }
  return null;
}

/** The line sits under the last shown row of the task and its subtasks */
export function lastRowOfBlock(tasksById: Record<string, Task>, shownIds: string[], parentId: string): string | null {
  let last = shownIds.indexOf(parentId);
  if (last < 0) return null;
  while (last + 1 < shownIds.length && levelsBelow(tasksById, shownIds[last + 1], parentId) !== null) last++;
  return shownIds[last];
}

function addSubtask(parentId: string, text: string): void {
  const { tasksById, createTask } = useTaskStore.getState();
  const parent = tasksById[parentId];
  const title = text.trim();
  if (!parent || !title) return;
  void createTask({
    title,
    parent_task_id: parent.id,
    area_id: parent.area_id,
    project_id: parent.project_id,
    list_id: parent.list_id,
    section_id: parent.section_id,
    my_day_date: parent.my_day_date,
    // After the ones already there
    sort_order: Date.now(),
  });
}

function SubtaskInput({ parentId, depth }: { parentId: string; depth: number }): React.ReactElement {
  const text = useSubtaskDraft((s) => s.text);
  const add = () => {
    addSubtask(parentId, useSubtaskDraft.getState().text);
    useSubtaskDraft.setState({ text: '' });
  };

  const handleKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === 'Enter') {
      if (text.trim()) add();
      else closeSubtaskLine();
    } else if (e.key === 'Tab') {
      if (e.shiftKey) {
        add();
        closeSubtaskLine(parentId);
      }
    } else if (e.key === 'Escape') {
      closeSubtaskLine();
    } else {
      return;
    }
    e.preventDefault();
    e.stopPropagation();
  };

  // Clicking elsewhere keeps what was typed. The line itself moving down is not clicking elsewhere.
  const handleBlur = () => {
    setTimeout(() => {
      if (document.activeElement?.closest('[data-subtask-line]')) return;
      if (useSubtaskDraft.getState().parentId !== parentId) return;
      add();
      closeSubtaskLine();
    }, 0);
  };

  return (
    <div className={styles.block} data-subtask-line style={{ marginLeft: `${depth * 28 - 8}px` }}>
      <div className={styles.line}>
        <span className={styles.circle} aria-hidden="true" />
        <input
          className={styles.input}
          autoFocus
          value={text}
          placeholder="Add a subtask"
          aria-label="Add a subtask"
          onChange={(e) => useSubtaskDraft.setState({ text: e.target.value })}
          onKeyDown={handleKeyDown}
          onBlur={handleBlur}
        />
      </div>
      <p className={styles.hint}>
        <kbd>Enter</kbd> adds another · <kbd>Shift</kbd> <kbd>Tab</kbd> goes back · <kbd>Esc</kbd> closes
      </p>
    </div>
  );
}

interface SubtaskLineProps {
  rowId: string;
  rowDepth: number;
  shownIds: string[];
  onEditTitle: () => void;
}

/** Sits after every row of a list that nests subtasks, and draws only where the open line belongs */
export function SubtaskLine({ rowId, rowDepth, shownIds, onEditTitle }: SubtaskLineProps): React.ReactElement | null {
  const parentId = useSubtaskDraft((s) =>
    s.parentId && lastRowOfBlock(useTaskStore.getState().tasksById, shownIds, s.parentId) === rowId
      ? s.parentId
      : null
  );
  const wantsTitle = useSubtaskDraft((s) => s.backToId === rowId);

  useEffect(() => {
    if (!wantsTitle) return;
    useSubtaskDraft.setState({ backToId: null });
    onEditTitle();
  }, [wantsTitle, onEditTitle]);

  if (!parentId) return null;
  const below = levelsBelow(useTaskStore.getState().tasksById, rowId, parentId) ?? 0;
  return <SubtaskInput parentId={parentId} depth={rowDepth - below + 1} />;
}
