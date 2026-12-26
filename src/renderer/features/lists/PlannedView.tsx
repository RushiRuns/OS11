import React, { useState, useEffect, useCallback, useMemo, useRef } from 'react';
import { addMonths, subMonths } from 'date-fns';
import type { Task } from '@shared/types/task.js';
import { useTaskStore, usePlanned } from '../../stores/taskStore.js';
import { useToday } from '../../hooks/useToday.js';
import { usePlannedGroups } from '../../hooks/usePlannedGroups.js';
import { undatedSubtasks } from './plannedRows.js';
import { withEmptyDays } from './withEmptyDays.js';
import { useViewGroupStore } from '../../stores/viewGroupStore.js';
import { useCalendarDots } from '../../hooks/useCalendarDots.js';
import { InlineTaskCreator } from '../tasks/InlineTaskCreator.js';
import { PlannedTimeline } from './PlannedTimeline.js';
import { PlannedMiniCalendar } from './PlannedMiniCalendar.js';
import { useCompletionLinger } from '../../hooks/useCompletionLinger.js';
import { useViewSearch } from '../../hooks/useViewSearch.js';
import { ViewSearch } from '../search/ViewSearch.js';
import { ViewSearchContext } from '../search/ViewSearchContext.js';
import { renderViewIcon } from '../projects/ProjectViewIcons.js';
import { PlannedWeek } from './week/PlannedWeek.js';
import { WeekNav } from './week/WeekNav.js';
import { weekStartOf } from './week/weekLayout.js';
import { addDaysISO } from '@shared/utils/date.js';
import { areaLook } from '../tasks/dragRules.js';
import { useAreaZone } from '../../stores/dragUiStore.js';
import styles from './PlannedView.module.css';

/** Where it is remembered whether the calendar is open */
const CALENDAR_ID = 'planned_calendar';
/** Where it is remembered that Planned shows as a week, not a list */
const WEEK_ID = 'planned_week';

export interface PlannedViewProps {
  onSelectTask?: (task: Task | null) => void;
  selectedTaskId?: string | null;
}

/**
 * A part of Planned that is dim whenever a task is carried over the main view. It is a box of its own, so
 * a change of zone draws only the box and not the whole screen.
 */
function DimPart({
  as: Tag,
  className,
  decoration,
  children,
}: {
  as: 'header' | 'div';
  className: string;
  /** A box that only carries the dark layer of something it does not contain */
  decoration?: boolean;
  children?: React.ReactNode;
}): React.ReactElement {
  const look = areaLook(useAreaZone(), null, null);
  return (
    <Tag className={className} data-drag-area={look} aria-hidden={decoration ? true : undefined}>
      {children}
    </Tag>
  );
}

export function PlannedView({
  onSelectTask,
  selectedTaskId,
}: PlannedViewProps): React.ReactElement {
  const { loadTasks, tasksById, loading } = useTaskStore();
  const plannedTasks = usePlanned();
  const { isLingering, lingerVersion } = useCompletionLinger(plannedTasks);
  const todayStr = useToday();

  // Local-only view state: resets when Planned view opens
  const [visibleMonth, setVisibleMonth] = useState<Date>(() => new Date());
  const [selectedDate, setSelectedDate] = useState<string | null>(null);
  const [scrollRequest, setScrollRequest] = useState<{ dateISO: string; timestamp: number } | null>(
    null
  );

  // Derived state: DetailPanel is open when a task is selected
  const isDetailOpen = Boolean(selectedTaskId);

  // Load initial tasks for smart_planned
  useEffect(() => {
    loadTasks();
  }, [loadTasks]);

  // Chronological grouping
  const groups = usePlannedGroups(plannedTasks, todayStr, isLingering, lingerVersion);

  // Month grid task dots
  const dotsByDate = useCalendarDots(plannedTasks, visibleMonth);

  const shownGroups = useMemo(() => withEmptyDays(groups, todayStr), [groups, todayStr]);

  const isCalendarOpen = useViewGroupStore((state) => state.visibleMap?.[CALENDAR_ID] ?? false);
  const setVisible = useViewGroupStore((state) => state.setVisible);

  const toggleCalendar = useCallback(() => {
    // A day picked in the calendar is forgotten with it, so new tasks go to today again
    if (isCalendarOpen) setSelectedDate(null);
    setVisible(CALENDAR_ID, !isCalendarOpen);
  }, [isCalendarOpen, setVisible]);

  // List or week. The fade is for switching only, not for arriving on the screen.
  const isWeek = useViewGroupStore((state) => state.visibleMap?.[WEEK_ID] ?? false);
  const [hasSwitched, setHasSwitched] = useState(false);
  const [weekOffset, setWeekOffset] = useState(0);
  const weekStart = addDaysISO(weekStartOf(todayStr), weekOffset * 7);
  const weekScroll = useRef<number | null>(null);
  const view = isWeek ? 'calendar' : 'list';
  const viewName = isWeek ? 'Calendar' : 'List';

  const switchView = useCallback(() => {
    setHasSwitched(true);
    setVisible(WEEK_ID, !isWeek);
  }, [isWeek, setVisible]);

  const stepWeek = useCallback((step: -1 | 0 | 1) => {
    setWeekOffset((offset) => (step === 0 ? 0 : offset + step));
  }, []);

  // Calendar date click handler
  const handleDateClick = useCallback((dateISO: string) => {
    setSelectedDate(dateISO);
    setScrollRequest({ dateISO, timestamp: Date.now() });
  }, []);

  // Calendar month change handler
  const handleMonthChange = useCallback((direction: -1 | 1) => {
    setVisibleMonth(prev => (direction === 1 ? addMonths(prev, 1) : subMonths(prev, 1)));
  }, []);

  // Calendar Today button click handler
  const handleTodayClick = useCallback(() => {
    setVisibleMonth(new Date());
    setSelectedDate(todayStr);
    setScrollRequest({ dateISO: todayStr, timestamp: Date.now() });
  }, [todayStr]);

  const handleOpenTaskDetail = useCallback(
    (taskId: string) => {
      const target = tasksById[taskId] || plannedTasks.find((t) => t.id === taskId);
      if (target && onSelectTask) {
        onSelectTask(target);
      }
    },
    [tasksById, plannedTasks, onSelectTask]
  );

  const searchTasks = useMemo(
    () => [...plannedTasks, ...undatedSubtasks(tasksById)],
    [plannedTasks, tasksById]
  );

  const search = useViewSearch({
    tasks: searchTasks,
    viewKey: 'smart_planned',
    viewName: 'Planned',
    onOpenTaskDetail: handleOpenTaskDetail,
  });

  return (
    <ViewSearchContext.Provider value={search}>
      <div className={styles.container} data-drag-areas={isWeek ? undefined : ''}>
        {/* Top Header Row */}
        <DimPart as="header" className={styles.headerRow}>
          <div className={styles.titleArea}>
            <h2 className={styles.title}>Planned</h2>
            <span className={styles.subtitle}>Everything with a date</span>
          </div>
          <div className={styles.headerControls}>
            {isWeek && <WeekNav weekStart={weekStart} today={todayStr} onStep={stepWeek} />}
            {!isWeek && (
            <button
              type="button"
              className={styles.calendarBtn}
              aria-label="Calendar"
              aria-pressed={isCalendarOpen}
              title={isCalendarOpen ? 'Hide calendar' : 'Show calendar'}
              disabled={isDetailOpen}
              onClick={toggleCalendar}
            >
              <svg
                width="18"
                height="18"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="2"
                strokeLinecap="round"
                strokeLinejoin="round"
                aria-hidden="true"
              >
                <rect x="3" y="4" width="18" height="18" rx="2" />
                <path d="M16 2v4M8 2v4M3 10h18" />
              </svg>
            </button>
            )}
            <ViewSearch searchState={search} onOpenDetail={handleOpenTaskDetail} />
            {/* One icon, as on a project. Last, so it does not move when the others change */}
            <button
              type="button"
              className={styles.viewBtn}
              aria-label={`View switcher: currently ${viewName}`}
              title={`Current view: ${viewName}. Click to switch view`}
              onClick={switchView}
            >
              <span key={view} className={styles.viewIcon}>
                {renderViewIcon(view, 16)}
              </span>
            </button>
          </div>
        </DimPart>

        {/* Main Two-Panel Content Area */}
        <div className={styles.contentSplit}>
        {/* Left Column: Grouped Timeline & InlineTaskCreator */}
        <div className={styles.leftCol}>
          <InlineTaskCreator defaultDueDate={(!isWeek && selectedDate) || todayStr} />

          <div
            key={view}
            className={`${styles.viewPane} ${hasSwitched ? styles.viewIn : ''}`}
          >
            {isWeek ? (
              <PlannedWeek
                tasks={
                  search.isFiltering
                    ? plannedTasks.filter((t) => search.isRowVisible(t.id))
                    : plannedTasks
                }
                today={todayStr}
                weekStart={weekStart}
                markedIds={[selectedTaskId, search.isFiltering ? search.cursorTaskId : null]}
                scrollMemory={weekScroll}
                onOpenTask={handleOpenTaskDetail}
              />
            ) : (
              <PlannedTimeline
                groups={shownGroups}
                tasksById={tasksById}
                isLoading={loading}
                onSelectTask={onSelectTask}
                selectedTaskId={selectedTaskId}
                targetScrollRequest={scrollRequest}
              />
            )}
          </div>
        </div>

        {/* Right Column: Mini Calendar (fades out when detail panel is open) */}
        {isCalendarOpen && (
          // The week view already is a calendar
          isWeek ? null : (
            <DimPart as="div" className={styles.calendarDrag}>
              <PlannedMiniCalendar
                month={visibleMonth}
                dotsByDate={dotsByDate}
                selectedDate={selectedDate}
                onDateClick={handleDateClick}
                onMonthChange={handleMonthChange}
                onTodayClick={handleTodayClick}
                isDetailOpen={isDetailOpen}
              />
            </DimPart>
          )
        )}

        {/* The new task bar is drawn by the creator; this box lies over it to carry the dark layer */}
        {!isWeek && <DimPart as="div" className={styles.newTaskDrag} decoration />}
      </div>
    </div>
  </ViewSearchContext.Provider>
);
}

export default PlannedView;
