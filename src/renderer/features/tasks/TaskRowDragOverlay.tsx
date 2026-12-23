import React, { useEffect, useRef } from 'react';
import type { Task } from '@shared/types/task.js';
import { capitalizeFirstLetter } from '@shared/utils/index.js';
import { Checkbox } from '../../components/Checkbox/Checkbox.js';
import { useSchedulerUiStore } from '../../stores/schedulerUiStore.js';
import { CardGlyph, SubtaskRing } from './card-glyphs.js';
import {
  prefersReducedMotion,
  readCssNumber,
  readCssText,
  shrinkTransform,
  type DragGrab,
} from './dragRules.js';
import styles from './TaskRowDragOverlay.module.css';

interface TaskRowDragOverlayProps {
  task: Task;
  subtaskCount?: { completed: number; total: number };
  /** The subtasks still open below the task, which fold away while it is carried; they get a label */
  openSubtasks?: number;
  /** True over a sidebar row that takes the task: the card becomes a small box */
  shrunk?: boolean;
  /** Where in the card the pointer holds it; the box shrinks around that point */
  grab?: DragGrab | null;
  /** True for the copy that finishes the drop after the drag layer has let go of the card */
  landing?: boolean;
}

export function TaskRowDragOverlay({
  task,
  subtaskCount,
  openSubtasks = 0,
  shrunk = false,
  grab = null,
  landing = false,
}: TaskRowDragOverlayProps): React.ReactElement {
  // Over the scheduler an outline shows the name and time, so the card steps aside for it
  const isOutlined = useSchedulerUiStore((s) => s.dragPreviewMinutes !== null);
  const cardRef = useRef<HTMLDivElement>(null);
  const shrinkRef = useRef<Animation | null>(null);

  // The card shrinks to the box and grows back as the pointer goes over a row and leaves it. One
  // animation is played forwards and then backwards, so that leaving half way grows from half way.
  useEffect(() => {
    const card = cardRef.current;
    if (!card || landing || typeof card.animate !== 'function') return;
    const animation = shrinkRef.current;
    if (shrunk) {
      if (animation) {
        animation.playbackRate = 1;
        animation.play();
        return;
      }
      const width = card.offsetWidth;
      const height = card.offsetHeight;
      const target = shrinkTransform(
        width,
        height,
        grab,
        readCssNumber(card, '--drag-shrink-width', 25),
        readCssNumber(card, '--drag-shrink-height', 15)
      );
      shrinkRef.current = card.animate([{ transform: 'none' }, { transform: target }], {
        duration: prefersReducedMotion() ? 0 : readCssNumber(card, '--motion-drag-shrink', 400),
        easing: readCssText(card, '--ease-out', 'ease-out'),
        fill: 'both',
      });
    } else if (animation && Number(animation.currentTime ?? 0) > 0 && !prefersReducedMotion()) {
      animation.playbackRate = -1;
      animation.play();
    } else if (animation) {
      // Nothing to grow back from (it never started, or motion is off): whole again at once
      animation.cancel();
      shrinkRef.current = null;
    }
  }, [shrunk, grab, landing]);

  const classes = [styles.preview, isOutlined ? styles.outlined : '', shrunk ? styles.shrunk : '']
    .filter(Boolean)
    .join(' ');

  return (
    <div
      ref={cardRef}
      className={classes}
      data-drag-card={landing ? undefined : 'live'}
      data-shrunk={shrunk ? 'true' : 'false'}
    >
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

      {/* The subtasks that came along, folded into the card */}
      {openSubtasks > 0 && (
        <span className={styles.fold}>{`+${openSubtasks} ${openSubtasks === 1 ? 'subtask' : 'subtasks'}`}</span>
      )}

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
