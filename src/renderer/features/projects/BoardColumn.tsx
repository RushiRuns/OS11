import React, { useState, useRef, useEffect, useMemo } from 'react';
import ReactDOM from 'react-dom';
import { useDroppable } from '@dnd-kit/core';
import {
  SortableContext,
  verticalListSortingStrategy,
} from '@dnd-kit/sortable';
import type { Section, Task } from '@shared/types/index.js';
import type { AreaLook } from '../tasks/dragRules.js';
import { BoardCard } from './BoardCard.js';
import { useOptionalViewSearchContext } from '../search/ViewSearchContext.js';
import { SearchCollapse } from '../search/SearchCollapse.js';
import styles from './BoardColumn.module.css';
import menuStyles from '../lists/ListContextMenu.module.css';

export interface BoardColumnProps {
  section: Section;
  tasks: Task[];
  selectedTaskId?: string | null;
  onSelectTask: (task: Task) => void;
  onOpenDetail?: (task: Task) => void;
  onToggleComplete: (id: string) => void;
  onTaskContextMenu: (e: React.MouseEvent, task: Task) => void;
  onAddCard: (sectionId: string, title: string) => void;
  onRenameSection: (sectionId: string, newName: string) => void;
  onDeleteSection: (sectionId: string) => void;
  /** While a card is carried: this column is clear (under it) or dim (not) */
  dragLook?: AreaLook;
  /** The cards that fold away with the carried card: still in the column, shrinking */
  foldedIds?: ReadonlySet<string>;
  /** The cards that have left the column's list for the rest of the drag, so it is measured again */
  hiddenIds?: ReadonlySet<string>;
  /** While a sort is on the cards do not step aside for a carried card */
  isSorted?: boolean;
  /** While a filter is on, what an empty column says */
  emptyText?: string;
}

const stayPut = () => null;

export function BoardColumn({
  section,
  tasks,
  selectedTaskId,
  onSelectTask,
  onOpenDetail,
  onToggleComplete,
  onTaskContextMenu,
  onAddCard,
  onRenameSection,
  onDeleteSection,
  dragLook,
  foldedIds,
  hiddenIds,
  isSorted,
  emptyText,
}: BoardColumnProps): React.ReactElement {
  const search = useOptionalViewSearchContext();
  const isSearchFiltering = Boolean(search?.isFiltering);

  // Droppable setup
  const { setNodeRef: setDroppableRef } = useDroppable({
    id: `col_${section.id}`,
  });

  // Local states
  const [addCardTitle, setAddCardTitle] = useState('');
  const [isRenaming, setIsRenaming] = useState(false);
  const [renameValue, setRenameValue] = useState(section.name);
  const renameInputRef = useRef<HTMLInputElement>(null);

  // Menu states
  const [isMenuOpen, setIsMenuOpen] = useState(false);
  const [menuPos, setMenuPos] = useState<{ x: number; y: number } | null>(null);
  const menuButtonRef = useRef<HTMLButtonElement>(null);
  const menuDropdownRef = useRef<HTMLDivElement>(null);

  // Focus rename input on entering edit mode
  useEffect(() => {
    if (isRenaming) {
      renameInputRef.current?.focus();
      renameInputRef.current?.select();
    }
  }, [isRenaming]);

  useEffect(() => {
    setRenameValue(section.name);
  }, [section.name]);

  // Click outside and Esc handler for column menu
  useEffect(() => {
    if (!isMenuOpen) return;

    const handlePointerDown = (e: MouseEvent) => {
      const target = e.target as Node;
      if (
        menuDropdownRef.current?.contains(target) ||
        menuButtonRef.current?.contains(target)
      ) {
        return;
      }
      setIsMenuOpen(false);
    };

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setIsMenuOpen(false);
      }
    };

    document.addEventListener('pointerdown', handlePointerDown);
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('pointerdown', handlePointerDown);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [isMenuOpen]);

  // Toggle column menu with viewport clamping
  const handleToggleMenu = () => {
    if (isMenuOpen) {
      setIsMenuOpen(false);
      return;
    }

    if (menuButtonRef.current) {
      const rect = menuButtonRef.current.getBoundingClientRect();
      const menuWidth = 160;
      const x = Math.min(rect.right - menuWidth, window.innerWidth - menuWidth - 8);
      const y = rect.bottom + 4;
      setMenuPos({ x: Math.max(8, x), y });
      setIsMenuOpen(true);
    }
  };

  // Save rename
  const handleSaveRename = () => {
    setIsRenaming(false);
    const trimmed = renameValue.trim();
    if (trimmed && trimmed !== section.name) {
      onRenameSection(section.id, trimmed);
    } else {
      setRenameValue(section.name);
    }
  };

  // Add card submission
  const handleAddCardKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'Enter') {
      e.preventDefault();
      const trimmed = addCardTitle.trim();
      if (trimmed) {
        onAddCard(section.id, trimmed);
        setAddCardTitle('');
      }
    } else if (e.key === 'Escape') {
      setAddCardTitle('');
      (e.target as HTMLInputElement).blur();
    }
  };

  // How many cards there are, and how many a search matches
  const totalCount = tasks.length;
  const matchingCount = useMemo(
    () => (isSearchFiltering ? tasks.filter((t) => search?.isRowVisible(t.id)).length : totalCount),
    [isSearchFiltering, tasks, search?.query, search?.results, totalCount]
  );

  // The badge counts every card of the column; the list leaves out the ones that are folded away
  const shownTasks = useMemo(
    () => (hiddenIds && hiddenIds.size > 0 ? tasks.filter((t) => !hiddenIds.has(t.id)) : tasks),
    [tasks, hiddenIds]
  );
  const taskIds = useMemo(() => shownTasks.map((t) => t.id), [shownTasks]);

  return (
    <div
      className={styles.column}
      id={`col_${section.id}`}
      data-has-matches={matchingCount > 0 ? 'true' : 'false'}
      data-drag-area={dragLook}
    >
      {/* Column Header */}
      <div className={styles.columnHeader}>
        <div className={styles.columnHeaderLeft}>
          {isRenaming ? (
            <input
              ref={renameInputRef}
              type="text"
              className={styles.columnTitleInput}
              value={renameValue}
              onChange={(e) => setRenameValue(e.target.value)}
              onBlur={handleSaveRename}
              onKeyDown={(e) => {
                if (e.key === 'Enter') handleSaveRename();
                if (e.key === 'Escape') {
                  setIsRenaming(false);
                  setRenameValue(section.name);
                }
              }}
              aria-label="Column name"
            />
          ) : (
            <span
              className={styles.columnTitle}
              title={section.name}
              onDoubleClick={() => setIsRenaming(true)}
            >
              {section.name}
            </span>
          )}

          <span
            className={styles.columnCountBadge}
            aria-label={
              isSearchFiltering
                ? `${matchingCount} of ${totalCount} tasks matching in column`
                : `${totalCount} tasks in column`
            }
          >
            {isSearchFiltering ? `${matchingCount}/${totalCount}` : totalCount}
          </span>
        </div>

        <div className={styles.headerActions}>
          <button
            ref={menuButtonRef}
            type="button"
            className={styles.columnMenuBtn}
            onClick={handleToggleMenu}
            aria-label={`Actions for column ${section.name}`}
            title="Column actions"
          >
            <svg width="14" height="14" viewBox="0 0 24 24" fill="currentColor">
              <circle cx="12" cy="12" r="2" />
              <circle cx="19" cy="12" r="2" />
              <circle cx="5" cy="12" r="2" />
            </svg>
          </button>
        </div>
      </div>

      {/* Floating Column Menu Portal */}
      {isMenuOpen &&
        menuPos &&
        ReactDOM.createPortal(
          <>
            <div
              className={menuStyles.overlay}
              onClick={() => setIsMenuOpen(false)}
            />
            <div
              ref={menuDropdownRef}
              className={menuStyles.menu}
              style={{
                left: menuPos.x,
                top: menuPos.y,
                minWidth: '150px',
                zIndex: 1001,
              }}
              role="menu"
            >
              <button
                type="button"
                className={menuStyles.menuItem}
                onClick={() => {
                  setIsMenuOpen(false);
                  setIsRenaming(true);
                }}
                role="menuitem"
              >
                <span>Rename Column</span>
              </button>

              <div className={menuStyles.separator} />

              <button
                type="button"
                className={`${menuStyles.menuItem} ${menuStyles.menuItemDanger}`}
                onClick={() => {
                  setIsMenuOpen(false);
                  if (
                    window.confirm(
                      `Are you sure you want to delete the column "${section.name}"? Tasks in it will remain in the project.`
                    )
                  ) {
                    onDeleteSection(section.id);
                  }
                }}
                role="menuitem"
              >
                <span>Delete Column</span>
              </button>
            </div>
          </>,
          document.body
        )}

      {/* Droppable Column Body with Sortable cards */}
      <div ref={setDroppableRef} className={styles.columnBody}>
        <SortableContext items={taskIds} strategy={isSorted ? stayPut : verticalListSortingStrategy}>
          {shownTasks.map((task) => {
            const folded = foldedIds?.has(task.id) ?? false;
            return (
              <SearchCollapse
                key={task.id}
                collapsed={isSearchFiltering && !search?.isRowVisible(task.id)}
                className={folded ? styles.foldedWrap : undefined}
              >
                <BoardCard
                  task={task}
                  isSelected={selectedTaskId === task.id}
                  onSelect={onSelectTask}
                  onOpenDetail={onOpenDetail}
                  onToggleComplete={onToggleComplete}
                  onContextMenu={onTaskContextMenu}
                  folded={folded}
                />
              </SearchCollapse>
            );
          })}
        </SortableContext>

        {shownTasks.length === 0 ? (
          <div className={styles.emptyColumn}>
            <span>{emptyText ?? 'Drop cards here'}</span>
          </div>
        ) : isSearchFiltering && matchingCount === 0 ? (
          <div className={styles.emptyColumn}>
            <span>No matches</span>
          </div>
        ) : null}
      </div>

      {/* Column Footer: Add Card Input */}
      <div className={styles.columnFooter}>
        <label className={styles.addCard}>
          <svg
            width="14"
            height="14"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="1.7"
            strokeLinecap="round"
            aria-hidden="true"
          >
            <path d="M12 5v14M5 12h14" />
          </svg>
          <input
            type="text"
            className={styles.addCardInput}
            placeholder="Add a card"
            aria-label={`Add card to ${section.name}`}
            value={addCardTitle}
            onChange={(e) => setAddCardTitle(e.target.value)}
            onKeyDown={handleAddCardKeyDown}
          />
        </label>
      </div>
    </div>
  );
}

export default BoardColumn;
