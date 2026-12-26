import React, { useMemo, useEffect, useState, useRef } from 'react';
import { useTaskStore } from '../../stores/taskStore.js';
import { isInMyDay } from './my-day.js';
import { EmptyState } from '../../components/EmptyState/EmptyState.js';
import type { Task } from '@shared/types/task.js';
import styles from './SuggestionsSidebar.module.css';
import { useToday } from '../../hooks/useToday.js';
import { useProjectStore } from '../../stores/projectStore.js';
import { useAreaStore } from '../../stores/areaStore.js';
import { useListStore } from '../../stores/listStore.js';
import { useViewGroupStore } from '../../stores/viewGroupStore.js';
import { resolveContainerBadge } from '../tasks/task-badges.js';
import { formatDueLabel } from '../tasks/due-label.js';
import { CardGlyph } from '../tasks/card-glyphs.js';
import { openRepeatTaskMenu } from '../tasks/RepeatTaskMenu.js';
import { shownTasks } from '@shared/utils/repeat-time.js';

export interface SuggestionsSidebarProps {
  onClose: () => void;
}

type SectionId = 'due' | 'priority' | 'anytime' | 'someday';

const SECTIONS: { id: SectionId; title: string }[] = [
  { id: 'due', title: 'Due' },
  { id: 'priority', title: 'Priority' },
  { id: 'anytime', title: 'Anytime' },
  { id: 'someday', title: 'Someday' },
];

/** Under which name the folded groups are remembered */
const FOLD_KEY = 'suggestions';

interface SuggestionItem {
  task: Task;
  section: SectionId;
  isFollowUp?: boolean;
}

/** The first part of a suggestion's second line: "2 days ago", "Tomorrow", "Follow up today". */
export function describeWhen(
  task: Task,
  isFollowUp: boolean | undefined,
  today: string,
  now: Date = new Date()
): { text: string; isLate: boolean } | null {
  const daysAgo = (date: string) =>
    Math.round((Date.parse(today) - Date.parse(date.slice(0, 10))) / 86_400_000);

  if (isFollowUp && task.follow_up_date) {
    const days = daysAgo(task.follow_up_date);
    const ago = days === 0 ? 'today' : days === 1 ? 'yesterday' : `${days} days ago`;
    return { text: `Follow up ${ago}`, isLate: days > 0 };
  }

  const due = formatDueLabel(task.due_date, task.due_time, task.all_day, now);
  if (!due) return null;
  const days = daysAgo(task.due_date!);
  return { text: days > 1 ? `${days} days ago` : due.label, isLate: due.isOverdue };
}

interface SectionGroup {
  id: SectionId;
  title: string;
  items: Array<SuggestionItem & { isLeaving: boolean; globalIndex: number }>;
}

export function SuggestionsSidebar({ onClose }: SuggestionsSidebarProps): React.ReactElement {
  const { tasksById, updateTask, showDueTodayInMyDay } = useTaskStore();
  const todayStr = useToday();
  const projectsById = useProjectStore((s) => s.projectsById);
  const areasById = useAreaStore((s) => s.areasById);
  const listsById = useListStore((s) => s.listsById);
  const foldedGroups = useViewGroupStore((s) => s.collapsedGroupsMap);

  // Each open task that is not in My Day goes into one group at most:
  // Due (late, due today, or a follow-up that has come), Priority, Anytime or Someday.
  const suggestions = useMemo(() => {
    const dueTasks: SuggestionItem[] = [];
    const followUps: SuggestionItem[] = [];
    const priorityTasks: SuggestionItem[] = [];
    const anytimeTasks: SuggestionItem[] = [];
    const somedayTasks: SuggestionItem[] = [];

    for (const t of shownTasks(tasksById)) {
      if (t.is_trashed === 1 || t.is_completed === 1) continue;
      if (isInMyDay(t, todayStr, showDueTodayInMyDay)) continue;

      if (t.bucket === 'someday') {
        somedayTasks.push({ task: t, section: 'someday' });
      } else if (t.due_date && t.due_date <= todayStr) {
        dueTasks.push({ task: t, section: 'due' });
      } else if (t.waiting_since && t.follow_up_date && t.follow_up_date <= todayStr) {
        followUps.push({ task: t, section: 'due', isFollowUp: true });
      } else if (t.priority >= 2) {
        priorityTasks.push({ task: t, section: 'priority' });
      } else if (t.bucket === 'anytime') {
        anytimeTasks.push({ task: t, section: 'anytime' });
      }
    }

    const newestFirst = (a: SuggestionItem, b: SuggestionItem) =>
      (b.task.created_at || '').localeCompare(a.task.created_at || '');
    anytimeTasks.sort(newestFirst);
    somedayTasks.sort(newestFirst);

    return [...dueTasks, ...followUps, ...priorityTasks, ...anytimeTasks, ...somedayTasks];
  }, [tasksById, todayStr, showDueTodayInMyDay]);

  const handleAddToMyDay = async (task: Task) => {
    await updateTask({
      id: task.id,
      my_day_date: todayStr,
      // As when it is dragged onto My Day, a Someday task stops being one
      ...(task.bucket === 'someday' ? { bucket: null } : {}),
    });
  };

  // State to track leaving rows for staged exit animation
  const [leavingMap, setLeavingMap] = useState<Map<string, SuggestionItem>>(new Map());
  const lastOrderedIdsRef = useRef<string[]>([]);
  const buttonRefs = useRef<Map<string, HTMLButtonElement>>(new Map());
  const closeButtonRef = useRef<HTMLButtonElement>(null);
  const [announcement, setAnnouncement] = useState('');
  const announceTimerRef = useRef<number | null>(null);
  const [isEntering, setIsEntering] = useState(true);

  // Entrance stagger safety timer: motion-fast (120ms) + 7 * detail-stagger-step (168ms) + motion-default (180ms) + buffer
  useEffect(() => {
    const timer = window.setTimeout(() => {
      setIsEntering(false);
    }, 600);
    return () => window.clearTimeout(timer);
  }, []);

  // Close on Escape key press
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        onClose();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [onClose]);

  // Cleanup announcement timer on unmount
  useEffect(() => {
    return () => {
      if (announceTimerRef.current) {
        window.clearTimeout(announceTimerRef.current);
      }
    };
  }, []);

  // Merge live suggestions with leaving rows while maintaining visual order across sections
  const { displayedSections, totalVisibleCount } = useMemo(() => {
    const liveMap = new Map(suggestions.map((s) => [s.task.id, s]));
    const prevOrder = lastOrderedIdsRef.current;

    const activeIds = new Set([...liveMap.keys(), ...leavingMap.keys()]);
    const orderedIds: string[] = [];

    for (const id of prevOrder) {
      if (activeIds.has(id)) {
        orderedIds.push(id);
        activeIds.delete(id);
      }
    }
    for (const id of activeIds) {
      orderedIds.push(id);
    }

    lastOrderedIdsRef.current = orderedIds;

    const allItems = orderedIds.map((id) => {
      const leavingItem = leavingMap.get(id);
      if (leavingItem) {
        return { ...leavingItem, isLeaving: true };
      }
      const liveItem = liveMap.get(id)!;
      return { ...liveItem, isLeaving: false };
    });

    let runningIndex = 0;
    const sections: SectionGroup[] = [];

    for (const config of SECTIONS) {
      const sectionItems = allItems.filter((item) => item.section === config.id);
      if (sectionItems.length > 0) {
        const indexedItems = sectionItems.map((item) => ({
          ...item,
          globalIndex: runningIndex++,
        }));
        sections.push({
          id: config.id,
          title: config.title,
          items: indexedItems,
        });
      }
    }

    return { displayedSections: sections, totalVisibleCount: runningIndex };
  }, [suggestions, leavingMap]);

  const handleRowAnimationEnd = (index: number) => {
    const maxStaggerIndex = Math.min(totalVisibleCount - 1, 7);
    if (index >= maxStaggerIndex) {
      setIsEntering(false);
    }
  };

  const handleAddClick = async (item: SuggestionItem) => {
    const { task } = item;
    if (leavingMap.has(task.id)) return;

    // 1. Focus shift: find next non-leaving Add button
    const orderedIds = lastOrderedIdsRef.current;
    const currentIndex = orderedIds.indexOf(task.id);
    let nextFocusBtn: HTMLButtonElement | null = null;

    for (let i = currentIndex + 1; i < orderedIds.length; i++) {
      const id = orderedIds[i];
      if (!leavingMap.has(id) && id !== task.id) {
        const btn = buttonRefs.current.get(id);
        if (btn) {
          nextFocusBtn = btn;
          break;
        }
      }
    }

    if (!nextFocusBtn) {
      for (let i = currentIndex - 1; i >= 0; i--) {
        const id = orderedIds[i];
        if (!leavingMap.has(id) && id !== task.id) {
          const btn = buttonRefs.current.get(id);
          if (btn) {
            nextFocusBtn = btn;
            break;
          }
        }
      }
    }

    if (!nextFocusBtn) {
      nextFocusBtn = closeButtonRef.current;
    }

    if (nextFocusBtn) {
      nextFocusBtn.focus();
    }

    // 2. Announce to polite live region
    setAnnouncement('Added to My Day');
    if (announceTimerRef.current) window.clearTimeout(announceTimerRef.current);
    announceTimerRef.current = window.setTimeout(() => {
      setAnnouncement('');
    }, 3000);

    // 3. Mark row as leaving at 0ms
    setLeavingMap((prev) => {
      const next = new Map(prev);
      next.set(task.id, item);
      return next;
    });

    // 4. Safety timer: motion-fast (120ms) + motion-slow (280ms) + 100ms buffer = 500ms
    const SAFETY_LEAVING_TIMEOUT_MS = 500;
    window.setTimeout(() => {
      setLeavingMap((prev) => {
        if (!prev.has(task.id)) return prev;
        const next = new Map(prev);
        next.delete(task.id);
        return next;
      });
    }, SAFETY_LEAVING_TIMEOUT_MS);

    // 5. Fire store write immediately
    await handleAddToMyDay(task);
  };

  const handleWrapperTransitionEnd = (
    e: React.TransitionEvent<HTMLDivElement>,
    taskId: string
  ) => {
    if (e.target !== e.currentTarget) return;
    if (e.propertyName === 'grid-template-rows') {
      setLeavingMap((prev) => {
        if (!prev.has(taskId)) return prev;
        const next = new Map(prev);
        next.delete(taskId);
        return next;
      });
    }
  };

  const subtitle =
    suggestions.length === 0
      ? ''
      : `${suggestions.length} ${suggestions.length === 1 ? 'task' : 'tasks'} you could add today`;

  return (
    <aside className={styles.panelContainer} aria-label="Suggestions Sidebar">
      {/* Polite live region for accessibility announcements */}
      <div aria-live="polite" className={styles.visuallyHidden}>
        {announcement}
      </div>

      <div className={styles.header}>
        <div className={styles.headerTitleRow}>
          <div className={styles.headerLeft}>
            <h2 className={styles.title}>Suggestions</h2>
            <div className={styles.metaRow}>{subtitle}</div>
          </div>
          <button
            ref={closeButtonRef}
            type="button"
            className={styles.closeButton}
            onClick={onClose}
            aria-label="Close suggestions"
            title="Close suggestions"
          >
            <svg
              className={styles.closeIcon}
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="2"
              strokeLinecap="round"
              strokeLinejoin="round"
              aria-hidden="true"
            >
              <line x1="18" y1="6" x2="6" y2="18" />
              <line x1="6" y1="6" x2="18" y2="18" />
            </svg>
          </button>
        </div>
      </div>

      {totalVisibleCount === 0 ? (
        <div className={styles.emptyStateContainer}>
          <EmptyState
            title="All caught up!"
            description="No suggestions recommended for today."
            className={styles.emptyStateCustom}
          />
        </div>
      ) : (
        <div className={styles.content}>
          <div
            className={styles.suggestionList}
            data-entering={isEntering ? 'true' : undefined}
          >
            {displayedSections.map((section) => {
              const isFolded = Boolean(foldedGroups[`${FOLD_KEY}:${section.id}`]);
              return (
              <div key={section.id} className={styles.section}>
                <button
                  type="button"
                  className={styles.sectionHeader}
                  aria-expanded={!isFolded}
                  onClick={() => useViewGroupStore.getState().toggleGroupCollapsed(FOLD_KEY, section.id)}
                >
                  <svg
                    className={`${styles.sectionChevron} ${isFolded ? '' : styles.sectionChevronOpen}`}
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
                  <span>{`${section.title} (${section.items.length})`}</span>
                </button>
                {!isFolded && (
                <div className={styles.sectionRows}>
                  {section.items.map(({ task, isFollowUp, isLeaving, globalIndex }) => {
                    const when = describeWhen(task, isFollowUp, todayStr);
                    const place = resolveContainerBadge({
                      task,
                      activeListId: FOLD_KEY,
                      project: task.project_id ? projectsById[task.project_id] : undefined,
                      area: task.area_id ? areasById[task.area_id] : undefined,
                      list: task.list_id ? listsById[task.list_id] : undefined,
                    })?.label;
                    return (
                    <div
                      key={task.id}
                      className={styles.rowWrapper}
                      data-leaving={isLeaving ? 'true' : undefined}
                      onTransitionEnd={(e) => handleWrapperTransitionEnd(e, task.id)}
                    >
                      <div className={styles.rowClip}>
                        <div
                          className={styles.suggestionRow}
                          style={{ '--row-index': globalIndex } as React.CSSProperties}
                          onAnimationEnd={() => handleRowAnimationEnd(globalIndex)}
                          onContextMenu={(e) => openRepeatTaskMenu(e, task)}
                        >
                          <div className={styles.suggestionInfo}>
                            <span className={styles.suggestionTitleLine}>
                              <span className={styles.suggestionTitle} title={task.title}>
                                {task.title}
                              </span>
                              {task.priority > 0 && (
                                <span
                                  className={styles.flag}
                                  data-priority={task.priority}
                                  aria-hidden="true"
                                >
                                  <CardGlyph name="flag" />
                                </span>
                              )}
                            </span>
                            {(when || place) && (
                              <span className={styles.suggestionMeta}>
                                {when && (
                                  <span className={when.isLate ? styles.late : styles.when}>
                                    {when.text}
                                  </span>
                                )}
                                {when && place && <span aria-hidden="true">·</span>}
                                {place && <span className={styles.place}>{place}</span>}
                              </span>
                            )}
                          </div>
                          <button
                            type="button"
                            ref={(el) => {
                              if (el) buttonRefs.current.set(task.id, el);
                              else buttonRefs.current.delete(task.id);
                            }}
                            className={styles.addButton}
                            data-added={isLeaving ? 'true' : undefined}
                            aria-disabled={isLeaving ? 'true' : undefined}
                            aria-label={`Add to My Day: ${task.title}`}
                            onClick={() =>
                              handleAddClick({
                                task,
                                section: section.id,
                                isFollowUp,
                              })
                            }
                          >
                            {isLeaving ? (
                              <>
                                <svg
                                  className={styles.checkIcon}
                                  viewBox="0 0 24 24"
                                  fill="none"
                                  stroke="currentColor"
                                  strokeWidth="2.5"
                                  strokeLinecap="round"
                                  strokeLinejoin="round"
                                  aria-hidden="true"
                                >
                                  <polyline points="20 6 9 17 4 12" />
                                </svg>
                                <span>Added</span>
                              </>
                            ) : (
                              <>
                                <svg
                                  className={styles.addButtonIcon}
                                  viewBox="0 0 24 24"
                                  fill="none"
                                  stroke="currentColor"
                                  strokeWidth="2"
                                  strokeLinecap="round"
                                  strokeLinejoin="round"
                                  aria-hidden="true"
                                >
                                  <line x1="12" y1="5" x2="12" y2="19" />
                                  <line x1="5" y1="12" x2="19" y2="12" />
                                </svg>
                              </>
                            )}
                          </button>
                        </div>
                      </div>
                    </div>
                    );
                  })}
                </div>
                )}
              </div>
              );
            })}
          </div>
        </div>
      )}
    </aside>
  );
}

export default SuggestionsSidebar;
