import React, { memo } from 'react';
import { useDroppable } from '@dnd-kit/core';
import type { List } from '@shared/types/List.js';
import { TileWatermark } from './tile-icons.js';
import { ProgressMark } from '../../components/ProgressMark/ProgressMark.js';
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
          {showCount && taskCount > 0 && <span className={styles.rowCount}>{taskCount}</span>}
        </>
      )}
    </button>
  );
});

export default ListItem;
