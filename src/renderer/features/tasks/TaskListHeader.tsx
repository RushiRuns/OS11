import React, { useState } from 'react';
import type { TaskFilterConfig, SortOption, SortDirection } from '../../hooks/useFilteredTasks.js';
import { Button } from '../../components/Button/Button.js';
import { Tooltip } from '../../components/Tooltip/Tooltip.js';
import { DropdownMenu, type DropdownMenuItemConfig } from '../../components/primitives/DropdownMenu/DropdownMenu.js';
import type { GroupByOption } from '../../stores/viewGroupStore.js';
import { GROUP_BY_LABELS } from '../../stores/viewGroupStore.js';
import type { ViewSearchState } from '../search/ViewSearchContext.js';
import { ViewSearch } from '../search/ViewSearch.js';
import { useCustomGroupStore } from '../../stores/customGroupStore.js';
import styles from './TaskListHeader.module.css';

export interface TaskListHeaderProps {
  title: string;
  count: number;
  /** A line under the title, shown in place of the number */
  subtitle?: string;
  filterConfig: TaskFilterConfig;
  onFilterChange: (config: TaskFilterConfig) => void;
  isMyDayList?: boolean;
  isSuggestionsOpen?: boolean;
  onToggleSuggestions?: () => void;
  isSchedulerOpen?: boolean;
  onToggleScheduler?: () => void;
  suggestionsCount?: number;
  groupBy?: GroupByOption;
  isGroupByVisible?: boolean;
  onGroupByChange?: (opt: GroupByOption) => void;
  onToggleGroupBy?: () => void;
  searchState?: ViewSearchState;
  onOpenTaskDetail?: (taskId: string) => void;
  activeCustomGroupId?: string | null;
  onOpenCustomPicker?: () => void;
  isHideEmpty?: boolean;
  onToggleHideEmpty?: () => void;
}

export function TaskListHeader({
  title,
  count,
  subtitle,
  filterConfig,
  onFilterChange,
  isMyDayList = false,
  isSuggestionsOpen = false,
  onToggleSuggestions,
  isSchedulerOpen = false,
  onToggleScheduler,
  suggestionsCount,
  groupBy = 'none',
  isGroupByVisible = false,
  onGroupByChange,
  onToggleGroupBy,
  searchState,
  onOpenTaskDetail,
  activeCustomGroupId,
  onOpenCustomPicker,
  isHideEmpty = false,
  onToggleHideEmpty,
}: TaskListHeaderProps): React.ReactElement {
  const [isFilterExpanded, setIsFilterExpanded] = useState(false);

  const customGroups = useCustomGroupStore((state) => state.groups);
  const activeCustomGroup = customGroups.find((g) => g.id === activeCustomGroupId);

  const customTriggerLabel =
    groupBy === 'custom'
      ? activeCustomGroup
        ? `Custom: ${activeCustomGroup.name}`
        : 'Custom'
      : GROUP_BY_LABELS[groupBy ?? 'none'];

  const menuItems: (DropdownMenuItemConfig | 'separator')[] = [
    {
      id: 'sort_by',
      label: 'Sort by',
      onClick: () => setIsFilterExpanded((prev) => !prev),
    },
    {
      id: 'filter',
      label: 'Filter',
      onClick: () => setIsFilterExpanded((prev) => !prev),
    },
    {
      id: 'group_by',
      label: 'Group by',
      onClick: () => onToggleGroupBy?.(),
    },
    ...(groupBy === 'custom' && onToggleHideEmpty
      ? [
          {
            id: 'hide_empty_sections',
            label: isHideEmpty ? 'Hide empty sections ✓' : 'Hide empty sections',
            onClick: () => onToggleHideEmpty(),
          } as DropdownMenuItemConfig,
        ]
      : []),
    'separator',
    {
      id: 'email_list',
      label: 'Email list',
      onClick: () => {
        // Action stub for Email list
      },
    },
    {
      id: 'display_completed',
      label: 'Display completed',
      onClick: () =>
        onFilterChange({
          ...filterConfig,
          incompleteOnly: !filterConfig.incompleteOnly,
        }),
    },
    {
      id: 'select_tasks',
      label: 'Select tasks',
      onClick: () => {
        // Action stub for Select tasks
      },
    },
    {
      id: 'save_template',
      label: 'Save as template',
      onClick: () => {
        // Action stub for Save as template
      },
    },
    'separator',
    {
      id: 'delete',
      label: 'Delete',
      danger: true,
      onClick: () => {
        // Action stub for Delete
      },
    },
  ];

  const formattedDate = React.useMemo(() => {
    return new Date().toLocaleDateString(undefined, {
      weekday: 'long',
      month: 'long',
      day: 'numeric',
    });
  }, []);

  const GROUP_BY_OPTIONS: GroupByOption[] = React.useMemo(() => {
    if (isMyDayList || title === 'My Day') {
      return ['none', 'custom', 'time', 'date', 'tag', 'project', 'area', 'priority'];
    }
    return ['none', 'time', 'date', 'tag', 'project', 'area', 'priority'];
  }, [isMyDayList, title]);

  const groupByMenuItems: DropdownMenuItemConfig[] = React.useMemo(
    () =>
      GROUP_BY_OPTIONS.map((opt) => {
        let label = GROUP_BY_LABELS[opt];
        if (opt === 'custom' && activeCustomGroup) {
          label = `Custom: ${activeCustomGroup.name}`;
        }
        return {
          id: `groupby-${opt}`,
          label: `${label}${groupBy === opt ? ' ✓' : ''}`,
          onClick: () => {
            if (opt === 'custom') {
              onOpenCustomPicker?.();
            } else {
              onGroupByChange?.(opt);
            }
          },
        };
      }),
    [GROUP_BY_OPTIONS, groupBy, activeCustomGroup, onOpenCustomPicker, onGroupByChange]
  );

  return (
    <div className={styles.headerContainer}>
      <div className={styles.topRow}>
        <div className={styles.titleColumn}>
          <h1 className={styles.title}>
            {title}
            {!isMyDayList && title !== 'My Day' && !subtitle && (
              <span className={styles.countText}>({count})</span>
            )}
          </h1>
          {(isMyDayList || title === 'My Day') && (
            <div className={styles.dateSub}>{formattedDate}</div>
          )}
          {subtitle && <div className={styles.dateSub}>{subtitle}</div>}
        </div>

        <div className={styles.headerControls}>
          {isGroupByVisible && (
            <div className={styles.groupByControl}>
              <label className={styles.groupByLabel}>Group by:</label>
              {groupBy === 'custom' ? (
                <div className={styles.groupTriggerGroup}>
                  <button
                    type="button"
                    className={styles.groupTriggerBtn}
                    aria-label={`Group by: ${customTriggerLabel}`}
                    onClick={() => onOpenCustomPicker?.()}
                  >
                    <span>{customTriggerLabel}</span>
                  </button>
                  <DropdownMenu
                    trigger={
                      <button
                        type="button"
                        className={styles.groupTriggerChevronBtn}
                        aria-label="More grouping options"
                      >
                        <svg
                          width="12"
                          height="12"
                          viewBox="0 0 24 24"
                          fill="none"
                          stroke="currentColor"
                          strokeWidth="2"
                        >
                          <polyline points="6 9 12 15 18 9" />
                        </svg>
                      </button>
                    }
                    items={groupByMenuItems}
                    align="end"
                    compact
                  />
                </div>
              ) : (
                <DropdownMenu
                  trigger={
                    <button
                      type="button"
                      className={styles.groupTriggerBtn}
                      aria-label={`Group by: ${customTriggerLabel}`}
                    >
                      <span>{customTriggerLabel}</span>
                      <svg
                        width="12"
                        height="12"
                        viewBox="0 0 24 24"
                        fill="none"
                        stroke="currentColor"
                        strokeWidth="2"
                      >
                        <polyline points="6 9 12 15 18 9" />
                      </svg>
                    </button>
                  }
                  items={groupByMenuItems}
                  align="end"
                  compact
                />
              )}
            </div>
          )}

          {searchState && (
            <ViewSearch searchState={searchState} onOpenDetail={onOpenTaskDetail} />
          )}

          {isMyDayList && (
            <>
              <Tooltip
                content={
                  <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
                    <span>Scheduler</span>
                    <kbd style={{ fontSize: '10px', opacity: 0.8 }}>
                      {typeof navigator !== 'undefined' && navigator.platform?.includes('Mac')
                        ? '⌘⇧S'
                        : 'Ctrl+Shift+S'}
                    </kbd>
                  </div>
                }
                side="bottom"
              >
                <Button
                  variant="ghost"
                  size="sm"
                  className={`${styles.iconBtn} ${isSchedulerOpen ? styles.iconBtnOn : ''}`}
                  onClick={onToggleScheduler}
                  aria-label="Toggle scheduler panel"
                >
                  <svg
                    width="19"
                    height="19"
                    viewBox="0 0 24 24"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="1.6"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                  >
                    <path d="M21 7.5V6a2 2 0 0 0-2-2H5a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h3.5" />
                    <path d="M16 2v4M8 2v4M3 10h5" />
                    <path d="M17.5 17.5 16 16.3V14" />
                    <circle cx="16" cy="16" r="6" />
                  </svg>
                </Button>
              </Tooltip>

              <Tooltip
                content={suggestionsCount ? `Suggestions (${suggestionsCount})` : 'Suggestions'}
                side="bottom"
              >
                <Button
                  variant="ghost"
                  size="sm"
                  className={`${styles.iconBtn} ${isSuggestionsOpen ? styles.iconBtnOn : ''}`}
                  onClick={onToggleSuggestions}
                  aria-label="Toggle suggestions"
                >
                  <svg
                    width="19"
                    height="19"
                    viewBox="0 0 24 24"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="1.6"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                  >
                    <path d="M9.937 15.5A2 2 0 0 0 8.5 14.063l-6.135-1.582a.5.5 0 0 1 0-.962L8.5 9.936A2 2 0 0 0 9.937 8.5l1.582-6.135a.5.5 0 0 1 .963 0L14.063 8.5A2 2 0 0 0 15.5 9.937l6.135 1.581a.5.5 0 0 1 0 .964L15.5 14.063a2 2 0 0 0-1.437 1.437l-1.582 6.135a.5.5 0 0 1-.963 0z" />
                    <path d="M20 3v4M22 5h-4M4 17v2M5 18H3" />
                  </svg>
                </Button>
              </Tooltip>
            </>
          )}

          <DropdownMenu
            trigger={
              <Button
                variant="ghost"
                size="sm"
                className={styles.iconBtn}
                aria-label="List options"
              >
                <svg
                  width="19"
                  height="19"
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="2"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                >
                  <circle cx="12" cy="12" r="1" />
                  <circle cx="19" cy="12" r="1" />
                  <circle cx="5" cy="12" r="1" />
                </svg>
              </Button>
            }
            items={menuItems}
            align="end"
          />
        </div>
      </div>

      {isFilterExpanded && (
        <div className={styles.filterBar}>
          {/* Sort Option */}
          <div className={styles.filterGroup}>
            <label>Sort:</label>
            <select
              className={styles.filterSelect}
              value={filterConfig.sortBy}
              onChange={(e) =>
                onFilterChange({
                  ...filterConfig,
                  sortBy: e.target.value as SortOption,
                })
              }
            >
              <option value="manual">Manual (Default)</option>
              <option value="due_date">Due Date</option>
              <option value="priority">Priority</option>
              <option value="alphabetical">Title (A-Z)</option>
              <option value="created_at">Created Date</option>
            </select>

            <select
              className={styles.filterSelect}
              value={filterConfig.sortDirection}
              onChange={(e) =>
                onFilterChange({
                  ...filterConfig,
                  sortDirection: e.target.value as SortDirection,
                })
              }
            >
              <option value="asc">Asc</option>
              <option value="desc">Desc</option>
            </select>
          </div>

          {/* Priority Filter */}
          <div className={styles.filterGroup}>
            <label>Priority:</label>
            <select
              className={styles.filterSelect}
              value={filterConfig.priorityFilter === null ? '' : filterConfig.priorityFilter}
              onChange={(e) =>
                onFilterChange({
                  ...filterConfig,
                  priorityFilter: e.target.value === '' ? null : Number(e.target.value),
                })
              }
            >
              <option value="">All Priorities</option>
              <option value="4">Critical (P4)</option>
              <option value="3">High (P3)</option>
              <option value="2">Medium (P2)</option>
              <option value="1">Low (P1)</option>
              <option value="0">None (P0)</option>
            </select>
          </div>

          {/* Incomplete Only Checkbox */}
          <label className={styles.filterCheckboxLabel}>
            <input
              type="checkbox"
              checked={filterConfig.incompleteOnly}
              onChange={(e) =>
                onFilterChange({
                  ...filterConfig,
                  incompleteOnly: e.target.checked,
                })
              }
            />
            <span>Incomplete only</span>
          </label>

          {/* Starred Only Checkbox */}
          <label className={styles.filterCheckboxLabel}>
            <input
              type="checkbox"
              checked={filterConfig.starredOnly}
              onChange={(e) =>
                onFilterChange({
                  ...filterConfig,
                  starredOnly: e.target.checked,
                })
              }
            />
            <span>Starred ★ only</span>
          </label>
        </div>
      )}
    </div>
  );
}

export default TaskListHeader;
