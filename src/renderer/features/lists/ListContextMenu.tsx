import React, { useEffect, useRef } from 'react';
import { createPortal } from 'react-dom';
import type { List } from '@shared/types/List.js';
import { ipc } from '../../services/ipc.js';
import { IPC } from '@shared/ipc-channels.js';
import styles from './ListContextMenu.module.css';
import { ProjectMenuIcon } from '../projects/ProjectMenuIcons.js';

export interface ListContextMenuPosition {
  x: number;
  y: number;
}

interface ListContextMenuProps {
  list: List;
  position: ListContextMenuPosition | null;
  onClose: () => void;
  onEdit: (list: List) => void;
  onDuplicate: (list: List) => void;
  onExport: (list: List) => void;
  onDelete: (list: List) => void;
  onTogglePin?: (list: List) => void;
}

export function ListContextMenu({
  list,
  position,
  onClose,
  onEdit,
  onDuplicate,
  onExport,
  onDelete,
  onTogglePin,
}: ListContextMenuProps): React.ReactElement | null {
  const menuRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        onClose();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [onClose]);

  if (!position) return null;

  const isSmart = list.is_smart === 1;
  const isDeletable = list.is_smart !== 1 && list.id !== 'list_inbox';

  // Clamping to avoid viewport overflow
  const menuWidth = 190;
  const menuHeight = 250;
  const posX = Math.min(position.x, window.innerWidth - menuWidth - 8);
  const posY = Math.min(position.y, window.innerHeight - menuHeight - 8);

  const menuContent = (
    <div className={styles.overlay} onClick={onClose} onContextMenu={(e) => { e.preventDefault(); onClose(); }}>
      <div
        ref={menuRef}
        className={styles.menu}
        style={{ left: posX, top: posY }}
        onClick={(e) => e.stopPropagation()}
      >
        {!isSmart && onTogglePin && (
          <button
            type="button"
            className={styles.menuItem}
            onClick={() => {
              onClose();
              onTogglePin(list);
            }}
          >
            <span className={styles.itemIcon}>
              <ProjectMenuIcon name="pin" />
            </span>
            <span>{list.is_pinned === 1 ? 'Unpin from top' : 'Pin to top'}</span>
          </button>
        )}

        <button
          type="button"
          className={styles.menuItem}
          onClick={() => {
            onClose();
            onEdit(list);
          }}
          disabled={isSmart || list.id === 'list_inbox'}
        >
          <span className={styles.itemIcon}>
            <ProjectMenuIcon name="edit" />
          </span>
          <span>Rename and edit</span>
        </button>

        <button
          type="button"
          className={styles.menuItem}
          onClick={() => {
            onClose();
            onDuplicate(list);
          }}
          disabled={isSmart}
        >
          <span className={styles.itemIcon}>
            <ProjectMenuIcon name="template" />
          </span>
          <span>Duplicate list</span>
        </button>

        <button
          type="button"
          className={styles.menuItem}
          onClick={() => {
            onClose();
            onExport(list);
          }}
        >
          <span className={styles.itemIcon}>
            <ProjectMenuIcon name="export" />
          </span>
          <span>Export list</span>
        </button>

        <div className={styles.separator} />

        <button
          type="button"
          className={styles.menuItem}
          onClick={() => {
            onClose();
            ipc.invoke(IPC.APP.TOGGLE_DEV_TOOLS).catch(() => {});
          }}
        >
          <span className={styles.itemIcon}>
            <ProjectMenuIcon name="tools" />
          </span>
          <span>Developer tools</span>
        </button>

        {isDeletable && (
          <>
            <div className={styles.separator} />
            <button
              type="button"
              className={`${styles.menuItem} ${styles.menuItemDanger}`}
              onClick={() => {
                onClose();
                onDelete(list);
              }}
            >
              <span className={styles.itemIcon}>
              <ProjectMenuIcon name="trash" />
            </span>
              <span>Delete list</span>
            </button>
          </>
        )}
      </div>
    </div>
  );

  const portalRoot = document.getElementById('radix-portal') || document.body;
  return createPortal(menuContent, portalRoot);
}

export default ListContextMenu;
