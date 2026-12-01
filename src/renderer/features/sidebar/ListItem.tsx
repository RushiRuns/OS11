import React, { memo } from 'react';
import { useDroppable } from '@dnd-kit/core';
import type { List } from '@shared/types/List.js';
import { ProgressMark } from '../../components/ProgressMark/ProgressMark.js';
import { TileWatermark } from './tile-icons.js';
import type { TileSpan } from './tile-layout.js';
import styles from './ListItem.module.css';

interface ListItemProps {
  list: List;
  isActive: boolean;
  taskCount?: number;
  droppableId?: string;
  isStalled?: boolean;
  /**
   * Given for the smart lists and pins at the top, which are drawn as tiles with their count.
   * Without it, and without `tag`, the item is a row under an area. Rows and tags show no count.
   */
  tileSpan?: TileSpan;
  /** Percent done, drawn as a progress mark. Given for a project's row. */
  progress?: number;
  /** For a row that is not a project. */
  rowIcon?: React.ReactNode;
  /** Given for a tag, drawn as a name after a `#` in its colour. */
  tag?: { name: string; color: string };
  onClick: (listId: string) => void;
  onContextMenu?: (e: React.MouseEvent, list: List) => void;
  isDraggable?: boolean;
  onDragStart?: (e: React.DragEvent, listId: string) => void;
  onDragOver?: (e: React.DragEvent, listId: string) => void;
  onDrop?: (e: React.DragEvent, listId: string) => void;
}

export const ListItem = memo(function ListItem({
  list,
  isActive,
  taskCount = 0,
  droppableId,
  isStalled = false,
  tileSpan,
  progress,
  rowIcon,
  tag,
  onClick,
  onContextMenu,
  isDraggable = false,
  onDragStart,
  onDragOver,
  onDrop,
}: ListItemProps): React.ReactElement {
  const { setNodeRef, isOver } = useDroppable({
    id: droppableId || `droppable-${list.id}`,
    disabled: !droppableId,
    data: {
      type: 'sidebar-item',
      id: droppableId,
      listId: list.id,
    },
  });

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
  if (tileSpan) {
    shapeClass = `${styles.tile} ${styles[`tileSpan${tileSpan}`]} ${isActive ? styles.tileActive : ''}`;
  } else if (tag) {
    shapeClass = `${styles.tag} ${isActive ? styles.tagActive : ''}`;
  }

  const spoken = [
    list.name,
    taskCount > 0 ? `${taskCount} items` : null,
    progress !== undefined ? `${progress} percent done` : null,
  ]
    .filter(Boolean)
    .join(', ');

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
      className={`${shapeClass} ${isOver ? styles.dropTargetActive : ''}`}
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
      {tileSpan ? (
        <>
          <span className={styles.tileHeading}>
            <span className={styles.tileLabel}>{list.name}</span>
            {stalledDot}
          </span>
          {taskCount > 0 && <span className={styles.tileCount}>{taskCount}</span>}
          <TileWatermark list={list} className={styles.tileWatermark} />
        </>
      ) : tag ? (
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
            rowIcon && <span className={styles.rowIcon}>{rowIcon}</span>
          )}
          <span className={styles.rowLabel}>{list.name}</span>
          {stalledDot}
        </>
      )}
    </button>
  );
});

export default ListItem;
