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
  /** Given for the smart lists and pins at the top, which are drawn as tiles. */
  tileSpan?: TileSpan;
  /**
   * Percent done. Given for a project under an area, drawn as a row with a progress mark.
   * Such a row, and one with a `rowIcon`, shows no count.
   */
  progress?: number;
  /** For a row under an area that is not a project. */
  rowIcon?: React.ReactNode;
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

  const isAreaRow = progress !== undefined || rowIcon !== undefined;

  let shapeClass = `${styles.itemButton} ${isActive ? styles.itemActive : ''}`;
  if (tileSpan) {
    shapeClass = `${styles.tile} ${styles[`tileSpan${tileSpan}`]} ${isActive ? styles.tileActive : ''}`;
  } else if (isAreaRow) {
    shapeClass = `${styles.row} ${isActive ? styles.rowActive : ''}`;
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
      title={tileSpan || isAreaRow ? list.name : undefined}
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
      ) : isAreaRow ? (
        <>
          {progress !== undefined ? (
            <ProgressMark progress={progress} className={styles.rowMark} />
          ) : (
            <span className={styles.rowIcon}>{rowIcon}</span>
          )}
          <span className={styles.rowLabel}>{list.name}</span>
          {stalledDot}
        </>
      ) : (
        <>
          {list.icon && <span className={styles.icon}>{list.icon}</span>}
          {!list.icon && list.color && (
            <span
              className={styles.colorDot}
              style={{ backgroundColor: list.color }}
            />
          )}
          <span className={styles.label}>{list.name}</span>
          {stalledDot}

          {/* FEEL UI: Pending count badge only rendered when count > 0 */}
          {taskCount > 0 && <span className={styles.badge}>{taskCount}</span>}
        </>
      )}
    </button>
  );
});

export default ListItem;
