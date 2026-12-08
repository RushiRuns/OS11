import React, { useEffect, useMemo, useRef, useState } from 'react';
import { motion, AnimatePresence, useReducedMotion } from 'framer-motion';
import { useNotificationStore } from '../../stores/notificationStore.js';
import { useTaskStore } from '../../stores/taskStore.js';
import { ipc } from '../../services/ipc.js';
import { IPC } from '@shared/ipc-channels.js';
import { DropdownMenu } from '../../components/primitives/DropdownMenu/DropdownMenu.js';
import type { NotificationHistoryItem } from '@shared/types/NotificationHistoryItem.js';
import type { Task } from '@shared/types/task.js';
import styles from './NotificationCenter.module.css';

export interface NotificationCenterProps {
  onFocusTask?: (taskId: string) => void;
}

export function groupNotificationsByDate(items: NotificationHistoryItem[]): {
  today: NotificationHistoryItem[];
  yesterday: NotificationHistoryItem[];
  earlier: NotificationHistoryItem[];
} {
  const today = new Date();
  today.setHours(0, 0, 0, 0);

  const yesterday = new Date(today);
  yesterday.setDate(yesterday.getDate() - 1);

  const groups = {
    today: [] as NotificationHistoryItem[],
    yesterday: [] as NotificationHistoryItem[],
    earlier: [] as NotificationHistoryItem[],
  };

  for (const item of items) {
    const itemDate = new Date(item.created_at);
    if (itemDate >= today) {
      groups.today.push(item);
    } else if (itemDate >= yesterday) {
      groups.yesterday.push(item);
    } else {
      groups.earlier.push(item);
    }
  }

  return groups;
}

type AlertIconName = 'waiting' | 'reminder' | 'focus' | 'agenda' | 'due' | 'goal';

export interface Alert {
  key: string;
  icon: AlertIconName;
  title: string;
  body: string;
  createdAt: string;
  /** Every saved notification this row stands for */
  items: NotificationHistoryItem[];
  /** Set only on a task's own alert, which can be completed or snoozed */
  taskId: string | null;
}

/** Focus alerts saved by older versions carry an emoji in their title */
const plainTitle = (item: NotificationHistoryItem): string =>
  item.type === 'pomodoro'
    ? item.title.replace(/\s*\p{Extended_Pictographic}️?/gu, '')
    : item.title;

function iconFor(item: NotificationHistoryItem): AlertIconName {
  if (item.type === 'pomodoro') return 'focus';
  if (item.type === 'agenda') return 'agenda';
  if (item.type === 'due') return 'due';
  if (item.type === 'goal') return 'goal';
  return item.title.startsWith('Waiting For') ? 'waiting' : 'reminder';
}

const counted = (n: number, one: string): string => `${n} ${one}${n === 1 ? '' : 's'}`;

/** Rows to show, newest first, with each day's focus alerts put into one row */
export function toAlerts(items: NotificationHistoryItem[]): Alert[] {
  const newestFirst = [...items].sort((a, b) => b.created_at.localeCompare(a.created_at));
  const alerts: Alert[] = [];
  const focusByDay = new Map<string, Alert>();

  for (const item of newestFirst) {
    const day = new Date(item.created_at).toDateString();
    const sameDay = item.type === 'pomodoro' ? focusByDay.get(day) : undefined;
    if (sameDay) {
      sameDay.items.push(item);
      continue;
    }
    const alert: Alert = {
      key: item.id,
      icon: iconFor(item),
      title: plainTitle(item),
      body: item.body,
      createdAt: item.created_at,
      items: [item],
      taskId: item.type === 'pomodoro' ? null : (item.task_id ?? null),
    };
    if (item.type === 'pomodoro') focusByDay.set(day, alert);
    alerts.push(alert);
  }

  for (const alert of focusByDay.values()) {
    if (alert.items.length < 2) continue;
    const completed = alert.items.filter((i) => i.title.startsWith('Interval Completed')).length;
    alert.title = `${alert.items.length} focus session updates`;
    alert.body = completed
      ? `${counted(completed, 'interval')} completed`
      : `${counted(alert.items.length, 'session')} started`;
  }

  return alerts;
}

type SnoozePreset = '15m' | '1h' | 'tomorrow_8am';

/** The same three choices as the Windows notification */
export function snoozeTime(preset: SnoozePreset, from: Date = new Date()): Date {
  const time = new Date(from);
  if (preset === '15m') time.setMinutes(time.getMinutes() + 15);
  if (preset === '1h') time.setHours(time.getHours() + 1);
  if (preset === 'tomorrow_8am') {
    time.setDate(time.getDate() + 1);
    time.setHours(8, 0, 0, 0);
  }
  return time;
}

const clockTime = (date: Date): string =>
  date.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });

/** A time for today and yesterday, a weekday within the week, then the date */
export function alertTime(iso: string): string {
  const date = new Date(iso);
  const start = new Date();
  start.setHours(0, 0, 0, 0);
  start.setDate(start.getDate() - 1);
  if (date >= start) return clockTime(date);
  start.setDate(start.getDate() - 5);
  if (date >= start) return date.toLocaleDateString([], { weekday: 'short' });
  return date.toLocaleDateString([], { day: 'numeric', month: 'short' });
}

const ICON_PATHS = {
  waiting: <path d="M6 3h12M6 21h12M7 3c0 5 5 6 5 9s-5 4-5 9M17 3c0 5-5 6-5 9s5 4 5 9" />,
  reminder: <path d="M6 16v-5a6 6 0 0 1 12 0v5l2 2H4zM10 21h4" />,
  focus: (
    <>
      <circle cx="12" cy="14" r="7" />
      <path d="M12 14v-3M9 3h6M12 3v4" />
    </>
  ),
  agenda: (
    <>
      <rect x="3" y="4" width="18" height="17" rx="2" />
      <path d="M16 2v4M8 2v4M3 10h18" />
    </>
  ),
  due: (
    <>
      <circle cx="12" cy="12" r="9" />
      <path d="M12 7v5l3 2" />
    </>
  ),
  goal: (
    <>
      <circle cx="12" cy="12" r="9" />
      <circle cx="12" cy="12" r="4" />
    </>
  ),
  check: <path d="m5 12 5 5 9-10" />,
  snooze: (
    <>
      <circle cx="12" cy="13" r="8" />
      <path d="M9.5 10h5l-5 6h5M4 4 2 6M20 4l2 2" />
    </>
  ),
};

function Icon({ name }: { name: keyof typeof ICON_PATHS }): React.ReactElement {
  return (
    <svg
      className={styles.icon}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.8"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      {ICON_PATHS[name]}
    </svg>
  );
}

const FILTERS = [
  { id: 'all', label: 'All' },
  { id: 'tasks', label: 'Tasks' },
  { id: 'focus', label: 'Focus' },
] as const;

type Filter = (typeof FILTERS)[number]['id'];

const GROUPS = [
  { id: 'today', label: 'Today' },
  { id: 'yesterday', label: 'Yesterday' },
  { id: 'earlier', label: 'Earlier' },
] as const;

export function NotificationCenter({ onFocusTask }: NotificationCenterProps): React.ReactElement {
  const { items, unreadCount, isOpen, setOpen, loadNotifications, markRead, markAllRead, clearHistory } =
    useNotificationStore();
  const shouldReduceMotion = useReducedMotion();
  const [filter, setFilter] = useState<Filter>('all');
  const [openTasks, setOpenTasks] = useState<Record<string, Task>>({});
  const [snoozed, setSnoozed] = useState<Record<string, string>>({});
  const panelRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    loadNotifications();
  }, [loadNotifications]);

  // Opening the panel brings in alerts that arrived since, and the tasks they can still act on
  useEffect(() => {
    if (!isOpen) return;
    setSnoozed({});
    loadNotifications();
    ipc
      .invoke<Task[]>(IPC.TASKS.GET_ALL)
      .then((tasks) =>
        setOpenTasks(
          Object.fromEntries(tasks.filter((t) => !t.is_completed).map((t) => [t.id, t]))
        )
      )
      .catch(() => setOpenTasks({}));
  }, [isOpen, loadNotifications]);

  useEffect(() => {
    if (!isOpen) return;
    const onKeyDown = (event: KeyboardEvent) => {
      // An open snooze menu takes the key first
      if (event.key !== 'Escape' || event.defaultPrevented) return;
      event.stopPropagation();
      setOpen(false);
    };
    document.addEventListener('keydown', onKeyDown);
    return () => document.removeEventListener('keydown', onKeyDown);
  }, [isOpen, setOpen]);

  const groups = useMemo(() => {
    const shown = items.filter(
      (item) => filter === 'all' || (filter === 'focus') === (item.type === 'pomodoro')
    );
    return groupNotificationsByDate(shown);
  }, [items, filter]);

  const isEmpty = GROUPS.every((group) => groups[group.id].length === 0);

  const readAll = async (alert: Alert) => {
    for (const item of alert.items) {
      if (!item.read_at) await markRead(item.id);
    }
  };

  const handleOpen = async (alert: Alert) => {
    await readAll(alert);
    if (alert.taskId && onFocusTask) {
      onFocusTask(alert.taskId);
      setOpen(false);
    }
  };

  const handleComplete = async (alert: Alert, task: Task) => {
    const store = useTaskStore.getState();
    if (!store.tasksById[task.id]) {
      useTaskStore.setState((state) => ({ tasksById: { ...state.tasksById, [task.id]: task } }));
    }
    try {
      await useTaskStore.getState().completeTask(task.id);
      setOpenTasks(({ [task.id]: _done, ...rest }) => rest);
      await readAll(alert);
    } catch (err) {
      console.error('Failed to complete the task of an alert:', err);
    }
  };

  const handleSnooze = async (alert: Alert, taskId: string, preset: SnoozePreset) => {
    const until = snoozeTime(preset);
    try {
      await ipc.invoke(IPC.REMINDERS.SET, { task_id: taskId, remind_at: until.toISOString() });
      const day = preset === 'tomorrow_8am' ? 'tomorrow at ' : '';
      setSnoozed((current) => ({ ...current, [alert.key]: `Snoozed until ${day}${clockTime(until)}` }));
      await readAll(alert);
    } catch (err) {
      console.error('Failed to snooze:', err);
    }
  };

  const renderAlert = (alert: Alert) => {
    const unread = alert.items.some((item) => !item.read_at);
    const task = alert.taskId ? openTasks[alert.taskId] : undefined;
    return (
      <div key={alert.key} className={`${styles.row} ${task ? styles.rowWithActions : ''}`}>
        <button type="button" className={styles.open} onClick={() => handleOpen(alert)}>
          <span className={unread ? styles.dot : styles.noDot} aria-hidden="true" />
          <Icon name={alert.icon} />
          <span className={styles.text}>
            <span className={`${styles.itemTitle} ${unread ? styles.itemUnread : ''}`}>
              {alert.title}
            </span>
            <span className={styles.itemBody}>{snoozed[alert.key] ?? alert.body}</span>
          </span>
        </button>
        <span className={styles.time}>{alertTime(alert.createdAt)}</span>
        {task && (
          <span className={styles.actions}>
            <button
              type="button"
              className={styles.action}
              aria-label="Complete"
              title="Complete"
              onClick={() => handleComplete(alert, task)}
            >
              <Icon name="check" />
            </button>
            <DropdownMenu
              className={styles.snoozeMenu}
              trigger={
                <button type="button" className={styles.action} aria-label="Snooze" title="Snooze">
                  <Icon name="snooze" />
                </button>
              }
              items={[
                { id: '15m', label: '15 minutes', onClick: () => handleSnooze(alert, task.id, '15m') },
                { id: '1h', label: '1 hour', onClick: () => handleSnooze(alert, task.id, '1h') },
                {
                  id: 'tomorrow',
                  label: 'Tomorrow 8 AM',
                  onClick: () => handleSnooze(alert, task.id, 'tomorrow_8am'),
                },
              ]}
            />
          </span>
        )}
      </div>
    );
  };

  return (
    <AnimatePresence>
      {isOpen && (
        <React.Fragment key="notifications">
          <div className={styles.backdrop} onClick={() => setOpen(false)} />

          <motion.div
            ref={panelRef}
            className={styles.panel}
            role="dialog"
            aria-label="Notifications"
            data-state="open"
            initial={shouldReduceMotion ? false : { opacity: 0, y: -4 }}
            animate={{ opacity: 1, y: 0 }}
            exit={shouldReduceMotion ? undefined : { opacity: 0, y: -4 }}
            transition={{ duration: 0.12 }}
          >
            <div className={styles.header}>
              <div className={styles.filters}>
                {FILTERS.map(({ id, label }) => (
                  <button
                    key={id}
                    type="button"
                    className={styles.filter}
                    aria-pressed={filter === id}
                    onClick={() => setFilter(id)}
                  >
                    {label}
                  </button>
                ))}
              </div>
              {unreadCount > 0 && (
                <button type="button" className={styles.readAll} onClick={() => markAllRead()}>
                  Mark all as read
                </button>
              )}
            </div>

            <div className={styles.scrollArea}>
              {isEmpty ? (
                <p className={styles.empty}>
                  {items.length === 0 ? 'No notifications yet' : 'Nothing here'}
                </p>
              ) : (
                GROUPS.map(({ id, label }) =>
                  groups[id].length === 0 ? null : (
                    <section key={id}>
                      <h3 className={styles.groupHeader}>{label}</h3>
                      {toAlerts(groups[id]).map(renderAlert)}
                    </section>
                  )
                )
              )}
            </div>

            {items.length > 0 && (
              <div className={styles.footer}>
                <span>{unreadCount} unread</span>
                <button type="button" className={styles.clear} onClick={() => clearHistory()}>
                  Clear history
                </button>
              </div>
            )}
          </motion.div>
        </React.Fragment>
      )}
    </AnimatePresence>
  );
}

export default NotificationCenter;
