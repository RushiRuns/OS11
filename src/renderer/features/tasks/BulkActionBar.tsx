import React, { useState, useEffect, Suspense } from 'react';
import ReactDOM from 'react-dom';
import { motion, AnimatePresence } from 'framer-motion';
import { useSelectionStore } from '../../stores/selectionStore.js';
import { completeTasks, useTaskStore } from '../../stores/taskStore.js';
import { useAreaStore } from '../../stores/areaStore.js';
import { useProjectStore } from '../../stores/projectStore.js';
import { useViewGroupStore } from '../../stores/viewGroupStore.js';
import { useCustomGroupStore } from '../../stores/customGroupStore.js';
import { useModuleStore } from '../../stores/moduleStore.js';
import { showPrompt } from '../../components/PromptDialog/PromptDialog.js';
import { useUndoRedoStore } from '../../hooks/useUndoRedo.js';
import { DatePicker } from '../../components/DatePicker/DatePicker.js';

// Its words and look load when first needed, as in the task details
const KeyResultPickerPopover = React.lazy(() =>
  import('../goals/KeyResultPickerPopover.js').then((m) => ({ default: m.KeyResultPickerPopover }))
);
import styles from './BulkActionBar.module.css';
import { toISODateOnly } from '@shared/utils/date.js';
import { CardGlyph } from './card-glyphs.js';

/* Line icons of the selection bar and its menus */
const ICONS = {
  complete: (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.7"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <circle cx="12" cy="12" r="9.5" />
      <path d="m8 12 3 3 5-6" />
    </svg>
  ),
  myDay: (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.7"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <circle cx="12" cy="12" r="4" />
      <path d="M12 2v2M12 20v2M4.93 4.93l1.41 1.41M17.66 17.66l1.41 1.41M2 12h2M20 12h2M6.34 17.66l-1.41 1.41M19.07 4.93l-1.41 1.41" />
    </svg>
  ),
  section: (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.7"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <rect x="3" y="4" width="18" height="6" rx="2" />
      <rect x="3" y="14" width="18" height="6" rx="2" />
    </svg>
  ),
  priority: (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.7"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <path d="M4 15s1-1 4-1 5 2 8 2 4-1 4-1V3s-1 1-4 1-5-2-8-2-4 1-4 1z" />
      <path d="M4 22v-7" />
    </svg>
  ),
  move: (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.7"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <path d="M2 9V5a2 2 0 0 1 2-2h3.9a2 2 0 0 1 1.7.9l.8 1.2a2 2 0 0 0 1.7.9H20a2 2 0 0 1 2 2v10a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2v-1M2 13h10M9 16l3-3-3-3" />
    </svg>
  ),
  remove: (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.7"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <path d="M3 6h18M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6M8 6V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2M10 11v6M14 11v6" />
    </svg>
  ),
  date: (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.7"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <rect x="3" y="4" width="18" height="18" rx="2" />
      <path d="M16 2v4M8 2v4M3 10h18" />
    </svg>
  ),
  keyResult: (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.7"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <circle cx="12" cy="12" r="10" />
      <circle cx="12" cy="12" r="6" />
      <circle cx="12" cy="12" r="2" />
    </svg>
  ),
  close: (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.7"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <path d="M6 6l12 12M18 6 6 18" />
    </svg>
  ),
  waiting: (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.7"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <path d="M5 22h14M5 2h14M17 22v-4.2a2 2 0 0 0-.6-1.4L12 12l-4.4 4.4a2 2 0 0 0-.6 1.4V22M7 2v4.2a2 2 0 0 0 .6 1.4L12 12l4.4-4.4a2 2 0 0 0 .6-1.4V2" />
    </svg>
  ),
  anytime: (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.7"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <path d="M12 3l9 5-9 5-9-5 9-5zM3 13l9 5 9-5M3 18l9 5 9-5" />
    </svg>
  ),
  someday: (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.7"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <path d="M3 4h18v5H3zM5 9v11h14V9M10 13h4" />
    </svg>
  ),
  inbox: (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.7"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <path d="M22 12h-6l-2 3h-4l-2-3H2" />
      <path d="M5.5 5.1 2 12v6a2 2 0 0 0 2 2h16a2 2 0 0 0 2-2v-6l-3.5-6.9A2 2 0 0 0 16.7 4H7.3a2 2 0 0 0-1.8 1.1z" />
    </svg>
  ),
  folder: (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.7"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <path d="M20 20a2 2 0 0 0 2-2V8a2 2 0 0 0-2-2h-7.9a2 2 0 0 1-1.7-.9L9.6 3.9A2 2 0 0 0 7.9 3H4a2 2 0 0 0-2 2v13a2 2 0 0 0 2 2z" />
    </svg>
  ),
} as const;

const PRIORITY_CHOICES = [
  { val: 0, label: 'None', flagClass: 'flagNone' },
  { val: 1, label: 'Low', flagClass: 'flag1' },
  { val: 2, label: 'Medium', flagClass: 'flag2' },
  { val: 3, label: 'High', flagClass: 'flag3' },
  { val: 4, label: 'Critical', flagClass: 'flag4' },
] as const;

export function BulkActionBar(): React.ReactElement {
  const storeSelection = useSelectionStore();
  const { selectedIds, isMultiSelectActive, clearSelection } =
    typeof window === 'undefined' ? useSelectionStore.getState() : storeSelection;

  const storeTasks = useTaskStore();
  const { tasksById, updateTask, deleteTask, restoreTask } =
    typeof window === 'undefined' ? useTaskStore.getState() : storeTasks;
  const areas = useAreaStore((state) => state.orderedAreaIds.map((id) => state.areasById[id]).filter(Boolean));
  const projects = useProjectStore((state) => Object.values(state.projectsById).filter((p) => p.status !== 'archived'));
  const isEnabled = useModuleStore((state) => state.isEnabled);

  const [showPriorityPopover, setShowPriorityPopover] = useState(false);
  const [showMovePopover, setShowMovePopover] = useState(false);
  const [showSectionPopover, setShowSectionPopover] = useState(false);
  const [datePosition, setDatePosition] = useState<{ x: number; y: number } | null>(null);
  const [showKeyResultPopover, setShowKeyResultPopover] = useState(false);

  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      // An open menu or question takes Escape first
      if (e.key === 'Escape' && isMultiSelectActive && !e.defaultPrevented) {
        e.preventDefault();
        if (showMovePopover || showPriorityPopover || showSectionPopover || datePosition || showKeyResultPopover) {
          setShowMovePopover(false);
          setShowPriorityPopover(false);
          setShowSectionPopover(false);
          setDatePosition(null);
          setShowKeyResultPopover(false);
          return;
        }
        clearSelection();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [
    isMultiSelectActive,
    clearSelection,
    showMovePopover,
    showPriorityPopover,
    showSectionPopover,
    datePosition,
    showKeyResultPopover,
  ]);

  const count = selectedIds.size;
  const idsArray = Array.from(selectedIds);

  const activeProjectIds = new Set(
    idsArray.map((id) => tasksById[id]?.project_id).filter(Boolean)
  );
  const commonProjectId = activeProjectIds.size === 1 ? Array.from(activeProjectIds)[0] : null;
  const hookActiveGroupId = useViewGroupStore((state) =>
    commonProjectId ? state.getActiveCustomGroup(`project:${commonProjectId}`) : null
  );
  const activeGroupId = typeof window === 'undefined'
    ? (commonProjectId ? useViewGroupStore.getState().getActiveCustomGroup(`project:${commonProjectId}`) : null)
    : hookActiveGroupId;

  const hookCustomGroups = useCustomGroupStore((state) => state.groups);
  const customGroups = typeof window === 'undefined' ? useCustomGroupStore.getState().groups : hookCustomGroups;
  const activeCustomGroup = commonProjectId && activeGroupId
    ? customGroups.find((g) => g.id === activeGroupId)
    : null;
  const hookCustomOverrides = useCustomGroupStore((state) => state.overrides);
  const customOverrides = typeof window === 'undefined' ? useCustomGroupStore.getState().overrides : hookCustomOverrides;

  const handleBulkMoveToSection = async (sectionId: string | null) => {
    await useCustomGroupStore.getState().moveTasks(idsArray, sectionId);
    setShowSectionPopover(false);
    clearSelection();
  };

  const handleBulkComplete = async () => {
    await completeTasks(idsArray);
    clearSelection();
  };

  const handleBulkDelete = async () => {
    const targets = idsArray.map((id) => tasksById[id]).filter(Boolean);
    for (const id of idsArray) {
      await deleteTask(id);
    }

    useUndoRedoStore.getState().pushAction({
      description: `Deleted ${count} tasks`,
      undoFn: async () => {
        for (const t of targets) {
          await restoreTask(t.id);
        }
      },
      redoFn: async () => {
        for (const t of targets) {
          await deleteTask(t.id);
        }
      },
    });

    clearSelection();
  };

  /** The selected tasks, leaving out those whose parent is selected too: they follow it. */
  const topLevelSelected = () => {
    const selectedSet = new Set(idsArray);
    return idsArray.filter((id) => {
      let current = tasksById[id];
      while (current?.parent_task_id) {
        if (selectedSet.has(current.parent_task_id)) return false;
        current = tasksById[current.parent_task_id];
      }
      return true;
    });
  };

  const handleBulkBucket = async (bucket: 'anytime' | 'someday') => {
    const { setBucket } = useTaskStore.getState();
    for (const id of topLevelSelected()) {
      await setBucket(id, bucket);
    }
    setShowMovePopover(false);
    clearSelection();
  };

  /** Asks once, then marks every selected task. A follow-up date a task already has stays. */
  const handleBulkWaiting = async () => {
    setShowMovePopover(false);
    const person = await showPrompt({
      title: 'Waiting For',
      message: 'Waiting on whom or what?',
      placeholder: 'e.g. Sarah for approval',
    });
    if (!person?.trim()) return;

    const { setWaiting } = useTaskStore.getState();
    for (const id of idsArray) {
      await setWaiting({ taskId: id, waitingOn: person.trim(), followUpDate: tasksById[id]?.follow_up_date });
    }
    clearSelection();
  };

  const handleBulkMove = async (target: { area_id: string | null; project_id: string | null }) => {
    for (const id of topLevelSelected()) {
      await updateTask({
        id,
        area_id: target.area_id,
        project_id: target.project_id,
        list_id: target.project_id,
      });
    }
    setShowMovePopover(false);
    clearSelection();
  };


  const handleBulkPriority = async (priority: number) => {
    for (const id of idsArray) {
      await updateTask({ id, priority });
    }
    setShowPriorityPopover(false);
    clearSelection();
  };

  /** Sets or clears the day (and time) of every picked task, with one Undo for all of them. */
  const handleBulkDate = async (date: string | null, time: string | null, allDay: boolean) => {
    const before = idsArray
      .map((id) => tasksById[id])
      .filter(Boolean)
      .map((t) => ({ id: t.id, due_date: t.due_date, due_time: t.due_time, all_day: t.all_day }));
    const apply = async (changes: typeof before) => {
      for (const change of changes) await updateTask(change);
    };
    await apply(before.map((t) => ({ ...t, due_date: date, due_time: time, all_day: allDay ? 1 : 0 })));
    useUndoRedoStore.getState().pushAction({
      description: date
        ? `Date set for ${before.length} ${before.length === 1 ? 'task' : 'tasks'}`
        : `Date cleared for ${before.length} ${before.length === 1 ? 'task' : 'tasks'}`,
      undoFn: () => apply(before),
      redoFn: () => apply(before.map((t) => ({ ...t, due_date: date, due_time: time, all_day: allDay ? 1 : 0 }))),
    });
    clearSelection();
  };

  /** Links every picked task to the key result, or unlinks them, with one Undo for all of them. */
  const handleBulkKeyResult = async (keyResultId: string | null) => {
    const before = idsArray
      .map((id) => tasksById[id])
      .filter(Boolean)
      .map((t) => ({ id: t.id, key_result_id: t.key_result_id ?? null }));
    const apply = async (changes: typeof before) => {
      for (const change of changes) await updateTask(change);
    };
    await apply(before.map((t) => ({ ...t, key_result_id: keyResultId })));
    useUndoRedoStore.getState().pushAction({
      description: keyResultId
        ? `Key result set for ${before.length} ${before.length === 1 ? 'task' : 'tasks'}`
        : `Key result removed from ${before.length} ${before.length === 1 ? 'task' : 'tasks'}`,
      undoFn: () => apply(before),
      redoFn: () => apply(before.map((t) => ({ ...t, key_result_id: keyResultId }))),
    });
    clearSelection();
  };

  const handleBulkMyDay = async () => {
    const today = toISODateOnly();
    for (const id of idsArray) {
      await updateTask({ id, my_day_date: today });
    }
    clearSelection();
  };

  const keyResultButton = (
    <button
      type="button"
      className={styles.actionBtn}
      title="Set key result for all"
      aria-label="Key result"
      aria-expanded={showKeyResultPopover}
    >
      {ICONS.keyResult}
    </button>
  );

  return (
    <AnimatePresence>
      {isMultiSelectActive && count > 0 && (
        <motion.div
          className={styles.barContainer}
          initial={{ y: 50, opacity: 0, scale: 0.95 }}
          animate={{ y: 0, opacity: 1, scale: 1 }}
          exit={{ y: 50, opacity: 0, scale: 0.95 }}
          transition={{ duration: 0.15, ease: 'easeOut' }}
          role="toolbar"
          aria-label="Bulk actions toolbar"
        >
          <span className={styles.count}>{`${count} selected`}</span>
          <span className={styles.divider} />

          {/* Complete */}
          <button
            type="button"
            className={styles.actionBtn}
            onClick={handleBulkComplete}
            title="Complete all selected tasks"
            aria-label="Complete"
          >
            {ICONS.complete}
          </button>

          {/* My Day */}
          <button
            type="button"
            className={styles.actionBtn}
            onClick={handleBulkMyDay}
            title="Add all to My Day"
            aria-label="My Day"
          >
            {ICONS.myDay}
          </button>

          {/* Date: pick a day for all, or clear it */}
          <button
            type="button"
            className={styles.actionBtn}
            onClick={(e) => {
              const box = e.currentTarget.getBoundingClientRect();
              setDatePosition(datePosition ? null : { x: box.left, y: box.top - 400 });
              setShowPriorityPopover(false);
              setShowMovePopover(false);
              setShowSectionPopover(false);
              setShowKeyResultPopover(false);
            }}
            title="Set date for all"
            aria-label="Date"
            aria-expanded={datePosition !== null}
          >
            {ICONS.date}
          </button>

          {datePosition &&
            ReactDOM.createPortal(
              <DatePicker
                position={datePosition}
                onSelect={(date, time, allDay) => {
                  void handleBulkDate(date, time, allDay);
                }}
                onClose={() => setDatePosition(null)}
              />,
              document.getElementById('radix-portal') || document.body
            )}

          {/* Section Popover Toggle */}
          {activeCustomGroup && (
            <div className={styles.anchor}>
              <button
                type="button"
                className={styles.actionBtn}
                onClick={() => {
                  setShowSectionPopover(!showSectionPopover);
                  setShowPriorityPopover(false);
                  setShowMovePopover(false);
                }}
                title="Move all to section"
                aria-label="Section"
                aria-expanded={showSectionPopover}
              >
                {ICONS.section}
              </button>

              {showSectionPopover && (
                <div className={`${styles.menu} ${styles.moveListPopover}`}>
                  <button
                    type="button"
                    className={styles.moveListItem}
                    onClick={() => handleBulkMoveToSection(null)}
                  >
                    <span>Unsorted</span>
                  </button>

                  {(activeCustomGroup.sections ?? [])
                    .filter((s) => !customOverrides.some((o) => o.section_id === s.id && o.is_hidden === 1))
                    .map((sec) => {
                      const override = customOverrides.find((o) => o.section_id === sec.id);
                      const secName = override?.name_override ?? sec.name;

                      return (
                        <button
                          key={sec.id}
                          type="button"
                          className={styles.moveListItem}
                          onClick={() => handleBulkMoveToSection(sec.id)}
                        >
                          <span>{secName}</span>
                        </button>
                      );
                    })}
                </div>
              )}
            </div>
          )}

          {/* Priority Popover Toggle */}
          <div className={styles.anchor}>
            <button
              type="button"
              className={styles.actionBtn}
              onClick={() => {
                setShowPriorityPopover(!showPriorityPopover);
                setShowMovePopover(false);
                setShowSectionPopover(false);
              }}
              title="Set priority for all"
              aria-label="Priority"
              aria-expanded={showPriorityPopover}
            >
              {ICONS.priority}
            </button>

            {showPriorityPopover && (
              <div className={`${styles.menu} ${styles.priorityPopover}`}>
                {PRIORITY_CHOICES.map((p) => (
                  <button
                    key={p.val}
                    type="button"
                    className={styles.priorityOption}
                    onClick={() => handleBulkPriority(p.val)}
                  >
                    <CardGlyph
                      name={p.val === 0 ? 'flagOutline' : 'flag'}
                      className={styles[p.flagClass]}
                    />
                    <span>{p.label}</span>
                  </button>
                ))}
              </div>
            )}
          </div>

          {/* Key result: the goals are headings, the key results sit under them */}
          <Suspense fallback={keyResultButton}>
            <KeyResultPickerPopover
              value={null}
              onChange={(keyResultId) => {
                void handleBulkKeyResult(keyResultId);
              }}
              open={showKeyResultPopover}
              onOpenChange={(open) => {
                setShowKeyResultPopover(open);
                if (open) {
                  setShowPriorityPopover(false);
                  setShowMovePopover(false);
                  setShowSectionPopover(false);
                  setDatePosition(null);
                }
              }}
              side="top"
              noneLabel="No key result"
              hideChoice
              trigger={keyResultButton}
            />
          </Suspense>

          {/* Move to List Toggle */}
          <div className={styles.anchor}>
            <button
              type="button"
              className={styles.actionBtn}
              onClick={() => {
                setShowMovePopover(!showMovePopover);
                setShowPriorityPopover(false);
                setShowSectionPopover(false);
              }}
              title="Move all to list"
              aria-label="Move"
              aria-expanded={showMovePopover}
            >
              {ICONS.move}
            </button>

            {showMovePopover && (
              <div className={`${styles.menu} ${styles.moveListPopover}`}>
                {isEnabled('waiting_for') && (
                  <button type="button" className={styles.moveListItem} onClick={handleBulkWaiting}>
                    {ICONS.waiting}
                    <span>Waiting for...</span>
                  </button>
                )}
                {isEnabled('anytime') && (
                  <button type="button" className={styles.moveListItem} onClick={() => handleBulkBucket('anytime')}>
                    {ICONS.anytime}
                    <span>Anytime</span>
                  </button>
                )}
                {isEnabled('someday') && (
                  <button type="button" className={styles.moveListItem} onClick={() => handleBulkBucket('someday')}>
                    {ICONS.someday}
                    <span>Someday</span>
                  </button>
                )}
                {(isEnabled('waiting_for') || isEnabled('anytime') || isEnabled('someday')) && (
                  <div className={styles.menuRule} role="separator" />
                )}

                {/* Inbox */}
                <button
                  type="button"
                  className={styles.moveListItem}
                  onClick={() => handleBulkMove({ area_id: null, project_id: null })}
                >
                  {ICONS.inbox}
                  <span>Inbox</span>
                </button>

                {/* Areas & Projects */}
                {areas.map((area) => {
                  const areaProjects = projects.filter((p) => p.area_id === area.id);
                  return (
                    <React.Fragment key={area.id}>
                      <button
                        type="button"
                        className={styles.moveListItem}
                        onClick={() => handleBulkMove({ area_id: area.id, project_id: null })}
                      >
                        {ICONS.folder}
                        <span>{area.name}</span>
                      </button>
                      {areaProjects.map((p) => (
                        <button
                          key={p.id}
                          type="button"
                          className={`${styles.moveListItem} ${styles.moveListNested}`}
                          onClick={() => handleBulkMove({ area_id: p.area_id ?? area.id, project_id: p.id })}
                        >
                          <span>{p.name}</span>
                        </button>
                      ))}
                    </React.Fragment>
                  );
                })}
              </div>
            )}
          </div>

          <span className={styles.divider} />

          {/* Delete */}
          <button
            type="button"
            className={`${styles.actionBtn} ${styles.actionBtnDanger}`}
            onClick={handleBulkDelete}
            title="Delete all selected tasks"
            aria-label="Delete"
          >
            {ICONS.remove}
          </button>

          <span className={styles.divider} />

          <button
            type="button"
            className={styles.actionBtn}
            onClick={clearSelection}
            title="Deselect all (Esc)"
            aria-label="Exit multi-select mode"
          >
            {ICONS.close}
          </button>
        </motion.div>
      )}
    </AnimatePresence>
  );
}

export default BulkActionBar;
