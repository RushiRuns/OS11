import React, { useState, useEffect, useMemo } from 'react';
import type { Objective } from '@shared/types/index.js';
import { useOkrStore } from '../../stores/okrStore.js';
import { useModuleStore } from '../../stores/moduleStore.js';
import { useViewSearch } from '../../hooks/useViewSearch.js';
import { ViewSearchContext } from '../search/ViewSearchContext.js';
import { ViewSearch } from '../search/ViewSearch.js';
import { GoalRow } from './GoalRow.js';
import { GoalDetail } from './GoalDetail.js';
import { CreateGoalModal } from './CreateGoalModal.js';
import { CheckInSheet } from './CheckInSheet.js';
import { HabitTracker } from './HabitTracker.js';
import { EmptyState } from '../../components/EmptyState/EmptyState.js';
import { ProjectMenuIcon } from '../projects/ProjectMenuIcons.js';
import styles from './GoalsView.module.css';

export function GoalsView(): React.ReactElement {
  const isHabitsEnabled = useModuleStore((state) => state.isEnabled('habit_tracker'));
  const [activeTab, setActiveTab] = useState<'goals' | 'habits'>('goals');
  const effectiveTab = isHabitsEnabled && activeTab === 'habits' ? 'habits' : 'goals';

  const objectivesById = useOkrStore((s) => s.objectivesById);
  const keyResultsById = useOkrStore((s) => s.keyResultsById);
  const loadAll = useOkrStore((s) => s.loadAll);

  const [selectedObjectiveId, setSelectedObjectiveId] = useState<string | null>(null);
  const [isCreateOpen, setIsCreateOpen] = useState(false);
  const [checkInObjective, setCheckInObjective] = useState<Objective | null>(null);
  const [showCompleted, setShowCompleted] = useState(false);
  const [showArchived, setShowArchived] = useState(false);

  useEffect(() => {
    loadAll();
  }, [loadAll]);

  const allObjectives = useMemo(() => Object.values(objectivesById), [objectivesById]);

  // Search items setup
  const searchTasks = useMemo(
    () => allObjectives.map((o) => ({ id: o.id, title: o.title })),
    [allObjectives]
  );

  const getChildren = useMemo(() => {
    return (objectiveId: string) =>
      Object.values(keyResultsById)
        .filter((kr) => kr.objective_id === objectiveId)
        .map((kr) => ({ id: kr.id, title: kr.title }));
  }, [keyResultsById]);

  const search = useViewSearch({
    tasks: searchTasks,
    getChildren,
    viewKey: 'goals-view',
    viewName: 'Goals',
    enabled: effectiveTab === 'goals' && !selectedObjectiveId,
    onOpenTaskDetail: (id) => setSelectedObjectiveId(id),
  });

  const visibleObjectives = useMemo(() => {
    if (!search.query.trim()) return allObjectives;
    return allObjectives.filter((o) => search.isRowVisible(o.id));
  }, [allObjectives, search]);

  const activeGoals = useMemo(
    () => visibleObjectives.filter((o) => o.status === 'active' || o.status === 'paused'),
    [visibleObjectives]
  );

  const completedGoals = useMemo(
    () => visibleObjectives.filter((o) => o.status === 'completed'),
    [visibleObjectives]
  );

  const archivedGoals = useMemo(
    () => visibleObjectives.filter((o) => o.status === 'archived'),
    [visibleObjectives]
  );

  // Keyboard shortcut 'c' to create a goal
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      const isInput =
        target &&
        (target.tagName === 'INPUT' ||
          target.tagName === 'TEXTAREA' ||
          target.isContentEditable);

      if ((e.key === 'c' || e.key === 'C') && !isInput && !e.metaKey && !e.ctrlKey && !isCreateOpen && !selectedObjectiveId) {
        e.preventDefault();
        setIsCreateOpen(true);
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isCreateOpen, selectedObjectiveId]);

  // If a goal is selected, render GoalDetail full pane
  if (selectedObjectiveId) {
    return (
      <div className={styles.pageContainer}>
        <GoalDetail
          objectiveId={selectedObjectiveId}
          onBack={() => setSelectedObjectiveId(null)}
        />
      </div>
    );
  }

  /** Only when the goal's own name did not match: the row then says why it is here */
  const matchedKeyResult = (objectiveId: string) => {
    const result = search.isFiltering ? search.results.get(objectiveId) : undefined;
    if (!result || result.isTitleMatch) return null;
    const [first] = result.matchingIds;
    return first ? (keyResultsById[first]?.title ?? null) : null;
  };

  const renderRows = (goals: Objective[]) => (
    <div className={styles.goalList}>
      {goals.map((obj) => (
        <GoalRow
          key={obj.id}
          objective={obj}
          onClick={() => setSelectedObjectiveId(obj.id)}
          onCheckInClick={() => setCheckInObjective(obj)}
          matchedKeyResult={matchedKeyResult(obj.id)}
          searchTokens={search.tokens}
        />
      ))}
    </div>
  );

  const renderPastSection = (
    label: string,
    goals: Objective[],
    userOpen: boolean,
    toggle: () => void
  ) => {
    if (goals.length === 0) return null;
    // A search opens a folded group that holds a match
    const isOpen = search.groupOpen(label, userOpen, true);

    return (
      <div className={styles.section}>
        <button
          type="button"
          className={styles.sectionToggle}
          aria-expanded={isOpen}
          onClick={() => (search.isFiltering ? search.setGroupOverride(label, !isOpen) : toggle())}
        >
          <ProjectMenuIcon name={isOpen ? 'down' : 'chevron'} />
          {label} ({goals.length})
        </button>
        {isOpen && renderRows(goals)}
      </div>
    );
  };

  const hasPastGoals = completedGoals.length > 0 || archivedGoals.length > 0;

  return (
    <ViewSearchContext.Provider value={search}>
      <div className={styles.pageContainer}>
        <header className={styles.header}>
          <div className={styles.titleArea}>
            <h1 className={styles.title}>Goals</h1>
            {isHabitsEnabled && (
              <div className={styles.tabList}>
                <button
                  type="button"
                  className={`${styles.tabItem} ${effectiveTab === 'goals' ? styles.tabItemActive : ''}`}
                  onClick={() => setActiveTab('goals')}
                >
                  Goals
                </button>
                <button
                  type="button"
                  className={`${styles.tabItem} ${effectiveTab === 'habits' ? styles.tabItemActive : ''}`}
                  onClick={() => setActiveTab('habits')}
                >
                  Habits
                </button>
              </div>
            )}
          </div>

          {effectiveTab === 'goals' && (
            <div className={styles.headerControls}>
              <ViewSearch searchState={search} />
            </div>
          )}
        </header>

        {effectiveTab === 'habits' ? (
          <div className={styles.habits}>
            <HabitTracker />
          </div>
        ) : (
          <>
            <div className={styles.scrollArea}>
              {activeGoals.length > 0 ? (
                renderRows(activeGoals)
              ) : search.query.trim() && visibleObjectives.length > 0 ? null : (
                <div className={hasPastGoals ? undefined : styles.empty}>
                  {!search.query.trim() ? (
                    <EmptyState
                      icon={
                        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.4" aria-hidden="true">
                          <rect x="1" y="1" width="22" height="22" rx="3" />
                        </svg>
                      }
                      title="No goals yet"
                      description="Set one for this quarter, then add two or three key results."
                    />
                  ) : (
                    <EmptyState
                      icon={
                        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" aria-hidden="true">
                          <circle cx="11" cy="11" r="7" />
                          <path d="m20 20-4-4" />
                        </svg>
                      }
                      title="No matching goals"
                      description="Try a different search term."
                    />
                  )}
                </div>
              )}

              {renderPastSection('Completed', completedGoals, showCompleted, () =>
                setShowCompleted((v) => !v)
              )}
              {renderPastSection('Archived', archivedGoals, showArchived, () =>
                setShowArchived((v) => !v)
              )}
            </div>

            <button type="button" className={styles.newGoalBar} onClick={() => setIsCreateOpen(true)}>
              <span className={styles.newGoalPlus}>
                <svg
                  width="18"
                  height="18"
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="1.8"
                  strokeLinecap="round"
                  aria-hidden="true"
                >
                  <path d="M12 5v14M5 12h14" />
                </svg>
              </span>
              <span>New goal</span>
              <kbd className={styles.newGoalKey} aria-hidden="true">
                C
              </kbd>
            </button>
          </>
        )}

        {/* Create Goal Modal */}
        <CreateGoalModal
          open={isCreateOpen}
          onOpenChange={setIsCreateOpen}
          onCreated={(newObj) => setSelectedObjectiveId(newObj.id)}
        />

        {/* Check-In Sheet */}
        {checkInObjective && (
          <CheckInSheet
            objective={checkInObjective}
            open={!!checkInObjective}
            onOpenChange={(open) => {
              if (!open) setCheckInObjective(null);
            }}
          />
        )}
      </div>
    </ViewSearchContext.Provider>
  );
}

export default GoalsView;
