import React, { useState, useMemo, useEffect } from 'react';
import type { Task } from '@shared/types/task.js';
import { toISODateOnly } from '@shared/utils/date.js';
import { useToday } from '../../hooks/useToday.js';
import { useWaitingForTasks, useTaskStore } from '../../stores/taskStore.js';
import { useTagStore } from '../../stores/tagStore.js';
import { pickOnClick, useSelectionStore } from '../../stores/selectionStore.js';
import { RowTags } from '../tags/RowTags.js';
import { Checkbox } from '../../components/Checkbox/Checkbox.js';
import { DropdownMenu, type DropdownMenuItemConfig } from '../../components/primitives/DropdownMenu/DropdownMenu.js';
import { EmptyState } from '../../components/EmptyState/EmptyState.js';
import { Toast } from '../../components/Toast/Toast.js';
import { WaitingPopover } from './WaitingPopover.js';
import { useViewSearch } from '../../hooks/useViewSearch.js';
import { ViewSearch } from '../search/ViewSearch.js';
import { ViewSearchContext } from '../search/ViewSearchContext.js';
import { SearchCollapse } from '../search/SearchCollapse.js';
import { HighlightMark } from '../search/HighlightMark.js';
import { formatDueLabel } from '../tasks/due-label.js';
import { openRepeatTaskMenu } from '../tasks/RepeatTaskMenu.js';
import styles from './WaitingForView.module.css';

interface WaitingForViewProps {
  onSelectTask?: (task: Task | null) => void;
  selectedTaskId?: string | null;
}

/** How wide the edit box is, to line it up with its row (--waiting-box-width) */
const EDIT_BOX_WIDTH = 285;

/** "Follow up yesterday", "Follow up in 2 days" or "Follow up 24 Nov", from the local day `today` */
export function followUpText(date: string, today: string): string {
  const day = (iso: string) => {
    const [y, m, d] = iso.split('-').map(Number);
    return new Date(y, m - 1, d);
  };
  const days = Math.round((day(date).getTime() - day(today).getTime()) / 86_400_000);
  if (days >= 2 && days <= 5) return `Follow up in ${days} days`;
  const label = formatDueLabel(date, null, 1, day(today))?.label ?? date;
  return `Follow up ${Math.abs(days) <= 1 ? label.toLowerCase() : label}`;
}

const ICONS = {
  check: <path d="m5 12 5 5 9-10" />,
  clock: <path d="M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18zM12 7v5l3 2" />,
  calendar: <path d="M4 6h16v14H4zM16 3v5M8 3v5M4 11h16" />,
  hourglass: <path d="M6 3h12M6 21h12M8 3v4l4 5-4 5v4M16 3v4l-4 5 4 5v4" />,
  calendarOff: <path d="M4 6h16v14H4zM16 3v5M8 3v5M4 11h16M10 14l4 4M14 14l-4 4" />,
  dots: <path d="M5 12h.01M12 12h.01M19 12h.01" strokeWidth="3" />,
};

function RowIcon({ name }: { name: keyof typeof ICONS }): React.ReactElement {
  return (
    <svg
      width="15"
      height="15"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.7"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      {ICONS[name]}
    </svg>
  );
}

/** Who, when, and the tags: the line under a waiting task's title */
function WaitingMeta({ task, today }: { task: Task; today: string }): React.ReactElement | null {
  const tags = useTagStore((state) => state.getTagsForTask(task.id));
  const loadTagsForTask = useTagStore((state) => state.loadTagsForTask);

  useEffect(() => {
    loadTagsForTask(task.id);
  }, [task.id, loadTagsForTask]);

  if (!task.waiting_on && !task.follow_up_date && tags.length === 0) return null;
  return (
    <span className={styles.feelMeta}>
      {task.waiting_on && <span className={styles.waitingOn}>{task.waiting_on}</span>}
      {task.waiting_on && task.follow_up_date && <span aria-hidden="true">·</span>}
      {task.follow_up_date && (
        <span className={styles.followUp}>{followUpText(task.follow_up_date, today)}</span>
      )}
      <RowTags tags={tags} after={Boolean(task.waiting_on || task.follow_up_date)} />
    </span>
  );
}

export function WaitingForView({
  onSelectTask,
  selectedTaskId,
}: WaitingForViewProps): React.ReactElement {
  const tasks = useWaitingForTasks();
  const pickedIds = useSelectionStore((state) => state.selectedIds);
  const { toggleComplete, clearWaiting, setWaiting } = useTaskStore();

  const [editingTask, setEditingTask] = useState<Task | null>(null);
  const [popoverPos, setPopoverPos] = useState<{ x: number; y: number } | undefined>();
  const [toastMessage, setToastMessage] = useState<string | null>(null);

  const handleOpenTaskDetail = (taskId: string) => {
    const target = tasks.find((t) => t.id === taskId);
    if (target && onSelectTask) {
      onSelectTask(target);
    }
  };

  // One list by follow-up date, with the tasks that have none at the end
  const orderedTasks = useMemo(
    () =>
      [...tasks].sort(
        (a, b) =>
          (b.is_starred === 1 ? 1 : 0) - (a.is_starred === 1 ? 1 : 0) ||
          (a.follow_up_date ?? '9999').localeCompare(b.follow_up_date ?? '9999')
      ),
    [tasks]
  );

  const search = useViewSearch({
    tasks: orderedTasks,
    viewKey: 'smart_waiting_for',
    viewName: 'Waiting For',
    onOpenTaskDetail: handleOpenTaskDetail,
  });

  const todayStr = useToday();
  const isOverdue = (task: Task) => Boolean(task.follow_up_date && task.follow_up_date < todayStr);
  const overdueCount = orderedTasks.filter(isOverdue).length;

  const handleSnooze = async (task: Task, days: number) => {
    const d = new Date();
    d.setDate(d.getDate() + days);
    const nextDate = toISODateOnly(d);
    await setWaiting({
      taskId: task.id,
      waitingOn: task.waiting_on || '',
      followUpDate: nextDate,
    });
    setToastMessage(`Snoozed follow-up to ${nextDate}`);
  };

  const handleFollowedUp = async (task: Task) => {
    await clearWaiting(task.id);
    setToastMessage(`Marked "${task.title}" as followed up`);
  };

  // The edit box opens under the row, lined up with its right edge
  const handleEditClick = (task: Task) => {
    const row = document.querySelector(`[data-waiting-row="${task.id}"]`)?.getBoundingClientRect();
    setPopoverPos(row ? { x: row.right - EDIT_BOX_WIDTH - 11, y: row.bottom + 3 } : undefined);
    setEditingTask(task);
  };

  const handleSaveWaiting = async (waitingOn: string, followUpDate?: string | null) => {
    if (editingTask) {
      await setWaiting({
        taskId: editingTask.id,
        waitingOn,
        followUpDate: followUpDate || null,
      });
      setEditingTask(null);
      setToastMessage('Updated follow-up details');
    }
  };

  const renderCard = (task: Task) => {
    const menuItems: (DropdownMenuItemConfig | 'separator')[] = [
      { id: 'follow-up-heading', label: 'Follow up', heading: true },
      {
        id: 'snooze-2d',
        label: 'In 2 days',
        icon: <RowIcon name="clock" />,
        onClick: () => handleSnooze(task, 2),
      },
      {
        id: 'snooze-7d',
        label: 'In 1 week',
        icon: <RowIcon name="calendar" />,
        onClick: () => handleSnooze(task, 7),
      },
      'separator',
      {
        id: 'edit-waiting',
        label: 'Edit follow-up...',
        icon: <RowIcon name="hourglass" />,
        onClick: () => handleEditClick(task),
      },
      {
        id: 'clear-waiting',
        label: 'Clear waiting state',
        icon: <RowIcon name="calendarOff" />,
        danger: true,
        onClick: () => clearWaiting(task.id),
      },
    ];

    return (
      <SearchCollapse key={task.id} collapsed={!search.isRowVisible(task.id)}>
        <div
          className={`${styles.feelCard} ${isOverdue(task) ? styles.feelCardOverdue : ''} ${
            task.id === selectedTaskId || pickedIds.has(task.id) ? styles.feelCardSelected : ''
          }`}
          data-waiting-row={task.id}
          onContextMenu={(e) => openRepeatTaskMenu(e, task)}
          onClick={(e) => {
            if (!pickOnClick(e, task.id, tasks.map((t) => t.id))) onSelectTask?.(task);
          }}
        >
          <div className={styles.checkboxWrap} onClick={(e) => e.stopPropagation()}>
            <Checkbox
              checked={false}
              onChange={() => toggleComplete(task.id)}
              ariaLabel={`Complete task: ${task.title}`}
              shape="circle"
              size={18}
            />
          </div>

          <div className={styles.feelText}>
            <span className={styles.feelTitle} title={task.title}>
              <HighlightMark text={task.title} tokens={search.tokens} />
            </span>
            <WaitingMeta task={task} today={todayStr} />
          </div>

          <div className={styles.feelActions} onClick={(e) => e.stopPropagation()}>
            <button
              type="button"
              className={styles.followUpBtn}
              onClick={() => handleFollowedUp(task)}
              title="Received response: clear waiting state"
            >
              <RowIcon name="check" />
              Followed up
            </button>

            <DropdownMenu
              trigger={
                <button
                  type="button"
                  className={styles.moreBtn}
                  aria-label="More actions"
                  onClick={(e) => e.stopPropagation()}
                >
                  <RowIcon name="dots" />
                </button>
              }
              items={menuItems}
              align="end"
              className={styles.rowMenu}
              onCloseAutoFocus={(event) => {
                // After "Edit follow-up..." the cursor goes to the box, not back to the dots
                const field = document.querySelector<HTMLInputElement>(
                  '[aria-label="Edit follow-up"] input'
                );
                if (field) {
                  event.preventDefault();
                  field.focus();
                }
              }}
            />
          </div>
        </div>
      </SearchCollapse>
    );
  };

  return (
    <ViewSearchContext.Provider value={search}>
      <div className={styles.container}>
        <header className={styles.header}>
          <div className={styles.titleArea}>
            <h1 className={styles.title}>Waiting For</h1>
            {overdueCount > 0 && (
              <span className={styles.subtitle}>
                {`${overdueCount} ${overdueCount === 1 ? 'follow-up' : 'follow-ups'} overdue`}
              </span>
            )}
          </div>
          <div className={styles.headerControls}>
            <ViewSearch searchState={search} onOpenDetail={handleOpenTaskDetail} />
          </div>
        </header>

        <div className={styles.scrollArea}>
          {search.isFiltering && search.matchCount === 0 ? (
            <div className={styles.emptySearchState} data-testid="empty-search-state">
              <svg
                width="24"
                height="24"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="2"
                strokeLinecap="round"
                strokeLinejoin="round"
                className={styles.emptySearchIcon}
                aria-hidden="true"
              >
                <circle cx="11" cy="11" r="8" />
                <line x1="21" y1="21" x2="16.65" y2="16.65" />
              </svg>
              <div className={styles.emptySearchTitle}>
                No tasks match &ldquo;{search.query}&rdquo;
              </div>
              <div className={styles.emptySearchSubtitle}>
                in Waiting For
              </div>
            </div>
          ) : tasks.length === 0 ? (
            <EmptyState
              icon="⏳"
              title="Nothing Waiting"
              description="When you delegate a task or wait for a reply, mark it Waiting For to track follow-ups."
            />
          ) : (
            <div className={styles.cardList}>{orderedTasks.map(renderCard)}</div>
          )}
        </div>

        {editingTask && (
          <WaitingPopover
            key={editingTask.id}
            initialWaitingOn={editingTask.waiting_on}
            initialFollowUpDate={editingTask.follow_up_date}
            position={popoverPos}
            onSave={handleSaveWaiting}
            onCancel={() => setEditingTask(null)}
          />
        )}

        {toastMessage && (
          <div className={styles.toastWrap}>
            <Toast
              id="waiting-for-toast"
              message={toastMessage}
              variant="success"
              onDismiss={() => setToastMessage(null)}
              duration={3000}
            />
          </div>
        )}
      </div>
    </ViewSearchContext.Provider>
  );
}

export default WaitingForView;
