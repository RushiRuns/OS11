import React, { memo, useEffect, useRef, useState } from 'react';
import { useDroppable } from '@dnd-kit/core';
import type { List } from '@shared/types/List.js';
import { TileWatermark } from './tile-icons.js';
import { ProgressMark } from '../../components/ProgressMark/ProgressMark.js';
import { popNow } from '../tasks/dragRules.js';
import { useDragUiStore, useDropLit, usePopPhase } from '../../stores/dragUiStore.js';
import styles from './ListItem.module.css';

interface ListItemProps {
  list: List;
  isActive: boolean;
  taskCount?: number;
  droppableId?: string;
  isStalled?: boolean;
  /**
   * Set for the smart lists and pins at the top, which show their count and their own drawing.
   * Rows under an area, and tags, show no count.
   */
  showCount?: boolean;
  /** Percent done, drawn as a progress mark. Given for a project's row. */
  progress?: number;
  /** For a row under an area that is not a project. */
  rowIcon?: React.ReactNode;
  /** Given for a tag, drawn as a name after a `#` in its colour. */
  tag?: { name: string; color: string };
  onClick: (listId: string) => void;
  onContextMenu?: (e: React.MouseEvent, list: List) => void;
  isDraggable?: boolean;
  onDragStart?: (e: React.DragEvent, listId: string) => void;
  onDragOver?: (e: React.DragEvent, listId: string) => void;
  onDrop?: (e: React.DragEvent, listId: string) => void;
  /** The row is carried with the browser's own drag */
  isHeld?: boolean;
  /** A carried row ends up on this side of this row */
  landing?: 'above' | 'below';
}

/**
 * The side of the row under the pointer that a carried row ends up on. The drop moves the carried
 * row to the index of the row under it, so it ends below that row when it came from above in
 * `order`, and above it when it came from below. No side for the same row or a row not in `order`.
 */
export function landingSide(
  order: readonly string[],
  heldId: string,
  overId: string
): 'above' | 'below' | null {
  const from = order.indexOf(heldId);
  const to = order.indexOf(overId);
  if (from === -1 || to === -1 || from === to) return null;
  return from < to ? 'below' : 'above';
}

export const ListItem = memo(function ListItem({
  list,
  isActive,
  taskCount = 0,
  droppableId,
  isStalled = false,
  showCount = false,
  progress,
  rowIcon,
  tag,
  onClick,
  onContextMenu,
  isDraggable = false,
  onDragStart,
  onDragOver,
  onDrop,
  isHeld = false,
  landing,
}: ListItemProps): React.ReactElement {
  const { setNodeRef } = useDroppable({
    id: droppableId || `droppable-${list.id}`,
    disabled: !droppableId,
    data: {
      type: 'sidebar-item',
      id: droppableId,
      listId: list.id,
    },
  });

  // The row a carried task is over, when it takes the task: held white above the dark layer
  const lit = useDropLit(droppableId);

  // The number pops once a task dropped on this row has landed and the number has gone up. The
  // number the row showed before the drop is kept while no drop is on this row, so a number that
  // rises in the same moment as the drop, or before the box lands, still pops.
  const popPhase = usePopPhase(droppableId);
  const idleCount = useRef(taskCount);
  const [pops, setPops] = useState(0);
  const [popping, setPopping] = useState(false);
  useEffect(() => {
    if (popPhase === null) {
      idleCount.current = taskCount;
      return;
    }
    if (popNow(popPhase, idleCount.current, taskCount)) {
      idleCount.current = taskCount;
      setPops((count) => count + 1);
      setPopping(true);
      const { popToken, clearPop } = useDragUiStore.getState();
      clearPop(popToken);
    }
  }, [popPhase, taskCount]);
  // The pop class goes again once the pop is over, so a number that appears later does not replay it
  useEffect(() => {
    if (!popping) return undefined;
    const timer = setTimeout(() => setPopping(false), 700);
    return () => clearTimeout(timer);
  }, [popping, pops]);

  const handleClick = (e: React.MouseEvent) => {
    e.preventDefault();
    onClick(list.id);
  };

  const handleContextMenu = (e: React.MouseEvent) => {
    if (onContextMenu) {
      e.preventDefault();
      onContextMenu(e, list);
    }
  };

  let shapeClass = `${styles.row} ${isActive ? styles.rowActive : ''}`;
  if (tag) {
    shapeClass = `${styles.tag} ${isActive ? styles.tagActive : ''}`;
  }

  const spoken = [
    list.name,
    taskCount > 0 ? `${taskCount} items` : null,
    progress !== undefined ? `${progress} percent done` : null,
  ]
    .filter(Boolean)
    .join(', ');

  const icon = rowIcon ?? (showCount ? <TileWatermark list={list} /> : null);

  const stalledDot = isStalled && (
    <span
      className={styles.stalledDot}
      title="Stalled project: no next action scheduled"
      aria-label="Stalled project: no next action scheduled"
    />
  );

  return (
    <button
      ref={setNodeRef}
      type="button"
      className={`${shapeClass} ${lit ? styles.dropLit : ''} ${isHeld ? styles.rowHeld : ''} ${landing === 'above' ? styles.rowLandAbove : ''} ${landing === 'below' ? styles.rowLandBelow : ''}`}
      data-drop-id={droppableId}
      data-landing={landing}
      onClick={handleClick}
      onContextMenu={handleContextMenu}
      draggable={isDraggable}
      onDragStart={(e) => onDragStart?.(e, list.id)}
      onDragOver={(e) => onDragOver?.(e, list.id)}
      onDrop={(e) => {
        console.log('[DragDrop] Native drop on item:', { id: list.id, droppableId });
        onDrop?.(e, list.id);
      }}
      title={list.name}
      aria-selected={isActive}
      aria-label={spoken}
    >
      {tag ? (
        <>
          {/* The colour is the tag's own, saved with it */}
          <b className={styles.tagHash} style={{ color: tag.color }}>
            #
          </b>
          <span className={styles.tagLabel}>{tag.name}</span>
        </>
      ) : (
        <>
          {progress !== undefined ? (
            <ProgressMark progress={progress} className={styles.rowMark} />
          ) : (
            icon && <span className={styles.rowIcon}>{icon}</span>
          )}
          <span className={styles.rowLabel}>{list.name}</span>
          {stalledDot}
          {showCount && taskCount > 0 && (
            <span key={pops} className={popping ? `${styles.rowCount} ${styles.rowCountPop}` : styles.rowCount}>
              {taskCount}
            </span>
          )}
        </>
      )}
    </button>
  );
});

export default ListItem;
