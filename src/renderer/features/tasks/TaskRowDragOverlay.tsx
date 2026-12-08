import React from 'react';
import type { Task } from '@shared/types/task.js';
import { capitalizeFirstLetter } from '@shared/utils/index.js';
import { Checkbox } from '../../components/Checkbox/Checkbox.js';
import { useSchedulerUiStore } from '../../stores/schedulerUiStore.js';
import { CardGlyph, SubtaskRing } from './card-glyphs.js';
import styles from './TaskRowDragOverlay.module.css';

interface TaskRowDragOverlayProps {
  task: Task;
  subtaskCount?: { completed: number; total: number };
}

export function TaskRowDragOverlay({ task, subtaskCount }: TaskRowDragOverlayProps): React.ReactElement {
  // Over the scheduler an outline shows the name and time, so the card steps aside for it
  const isOutlined = useSchedulerUiStore((s) => s.dragPreviewMinutes !== null);

  return (
    <div className={`${styles.preview} ${isOutlined ? styles.outlined : ''}`}>
      {/* Circle Checkbox */}
      <Checkbox
        checked={Boolean(task.is_completed)}
        onChange={() => {}}
        shape="circle"
        size={18}
        disabled
      />

      {/* Task title */}
      <span className={styles.title}>
        {task.title ? capitalizeFirstLetter(task.title) : 'Untitled task'}
      </span>

      {/* Subtask count progress */}
      {subtaskCount && subtaskCount.total > 0 && (
        <span className={styles.detail}>
          <SubtaskRing completed={subtaskCount.completed} total={subtaskCount.total} />
          <span>{`${subtaskCount.completed}/${subtaskCount.total}`}</span>
        </span>
      )}

      {/* Scheduled duration if already scheduled */}
      {typeof task.scheduled_start_min === 'number' && typeof task.scheduled_duration_min === 'number' && (
        <span className={styles.detail}>
          <CardGlyph name="clock" />
          <span>{`${task.scheduled_duration_min}m`}</span>
        </span>
      )}
    </div>
  );
}

export default TaskRowDragOverlay;
