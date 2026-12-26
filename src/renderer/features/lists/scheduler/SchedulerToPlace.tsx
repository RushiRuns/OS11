import React, { useState } from 'react';
import { useDraggable } from '@dnd-kit/core';
import type { Task } from '@shared/types/task.js';
import { useTaskStore, useUnplacedTasks } from '../../../stores/taskStore.js';
import { CardGlyph } from '../../tasks/card-glyphs.js';
import { openRepeatTaskMenu } from '../../tasks/RepeatTaskMenu.js';
import styles from './SchedulerPanel.module.css';

function ToPlaceRow({ task }: { task: Task }): React.ReactElement {
  const { attributes, listeners, setNodeRef, isDragging } = useDraggable({
    id: `place:${task.id}`,
    data: { type: 'to-place', taskId: task.id, task },
  });

  return (
    <li>
      <div
        ref={setNodeRef}
        className={`${styles.toPlaceRow} ${isDragging ? styles.toPlaceRowDragging : ''}`}
        data-priority={task.priority ? String(task.priority) : undefined}
        title={task.title}
        onDoubleClick={() => useTaskStore.getState().openDetail(task.id)}
        onContextMenu={(event) => openRepeatTaskMenu(event, task)}
        {...attributes}
        {...listeners}
      >
        <span className={styles.toPlaceTitle}>{task.title}</span>
        {task.priority > 0 && (
          <span className={styles.toPlaceFlag} aria-hidden="true">
            <CardGlyph name="flag" />
          </span>
        )}
      </div>
    </li>
  );
}

/** Today's tasks that have no time yet, folded away at the foot of the scheduler. */
export function SchedulerToPlace(): React.ReactElement | null {
  const tasks = useUnplacedTasks();
  const [isOpen, setIsOpen] = useState(false);
  if (tasks.length === 0) return null;

  return (
    <div className={styles.toPlace}>
      <button
        type="button"
        className={styles.toPlaceToggle}
        aria-expanded={isOpen}
        onClick={() => setIsOpen((open) => !open)}
      >
        <svg
          className={`${styles.toPlaceChevron} ${isOpen ? styles.toPlaceChevronOpen : ''}`}
          width="12"
          height="12"
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="2"
          strokeLinecap="round"
          strokeLinejoin="round"
          aria-hidden="true"
        >
          <polyline points="9 18 15 12 9 6" />
        </svg>
        <span>To place ({tasks.length})</span>
        <span className={styles.toPlaceHint}>Drag onto the day</span>
      </button>

      {isOpen && (
        <ul className={styles.toPlaceList}>
          {tasks.map((task) => (
            <ToPlaceRow key={task.id} task={task} />
          ))}
        </ul>
      )}
    </div>
  );
}
