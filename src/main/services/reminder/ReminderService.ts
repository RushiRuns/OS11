import { ReminderRepository } from '../../repositories/ReminderRepository.js';
import { NotificationService } from '../notification/NotificationService.js';
import { TaskRepository } from '../../repositories/TaskRepository.js';
import { toISODateOnly } from '@shared/utils/date.js';
import type { Reminder, CreateReminderPayload } from '@shared/types/index.js';

export class ReminderService {
  private repository: ReminderRepository;
  private notificationService: NotificationService;
  private taskRepository: TaskRepository;
  private activeTimers = new Map<string, NodeJS.Timeout>();
  private followUpInterval?: NodeJS.Timeout;

  constructor(
    repository?: ReminderRepository,
    notificationService?: NotificationService,
    taskRepository?: TaskRepository
  ) {
    this.repository = repository ?? new ReminderRepository();
    this.notificationService = notificationService ?? new NotificationService();
    this.taskRepository = taskRepository ?? new TaskRepository();
  }

  public getUpcomingAndOverdue(): Reminder[] {
    return this.repository.getUpcomingAndOverdue();
  }

  public create(payload: CreateReminderPayload): Reminder {
    const reminder = this.repository.create(payload);
    this.schedule(reminder);
    return reminder;
  }

  public schedule(reminder: Reminder): void {
    // Clear any existing timer for this reminder
    if (this.activeTimers.has(reminder.id)) {
      clearTimeout(this.activeTimers.get(reminder.id)!);
      this.activeTimers.delete(reminder.id);
    }

    const targetTime = reminder.snoozed_until ?? reminder.remind_at;
    const remindTime = new Date(targetTime).getTime();
    const now = Date.now();
    const delay = remindTime - now;

    if (delay <= 0) {
      // Already overdue or due immediately
      this.trigger(reminder);
      return;
    }

    // Node.js setTimeout max limit is 2147483647 ms (~24.8 days)
    const safeDelay = Math.min(delay, 2147483647);
    const timer = setTimeout(() => {
      this.activeTimers.delete(reminder.id);
      if (delay <= safeDelay) {
        this.trigger(reminder);
      } else {
        // Reschedule remainder
        this.schedule(reminder);
      }
    }, safeDelay);

    this.activeTimers.set(reminder.id, timer);
  }

  private trigger(timer: Reminder): void {
    // The row may have changed since the timer was set: deleted with its task, moved, or already dealt with
    const reminder = this.repository.getById(timer.id);
    if (!reminder || reminder.is_triggered === 1) return;
    const due = new Date(reminder.snoozed_until ?? reminder.remind_at).getTime();
    if (due > Date.now()) {
      this.schedule(reminder);
      return;
    }
    this.repository.markTriggered(reminder.id);

    // Fetch task details for rich notification
    let title = 'Task Reminder';
    let body = 'You have a scheduled reminder.';
    try {
      const task = this.taskRepository.getById(reminder.task_id);
      // Nothing to remind about once the task is ticked off or binned
      if (task && (task.is_completed === 1 || task.is_trashed === 1)) return;
      if (task) {
        title = task.title;
        body = task.notes ? task.notes.slice(0, 100) : 'Reminder is due now.';
      }
    } catch {
      // Fallback to generic message
    }

    this.notificationService.send('reminder', title, body, reminder.task_id, {
      reminderId: reminder.id,
      at: due,
    });
  }

  public checkDueFollowUps(dateStr?: string): number {
    const today = dateStr ?? toISODateOnly();
    const dueFollowUps = this.taskRepository.getDueFollowUps(today);
    for (const task of dueFollowUps) {
      const title = task.waiting_on ? `Waiting For: ${task.waiting_on}` : 'Waiting For Follow-Up';
      const body = task.title;
      this.notificationService.send('reminder', title, body, task.id, { kind: 'followup' });
      this.taskRepository.setFollowUpNotified(task.id, today);
    }
    return dueFollowUps.length;
  }

  public startPeriodicFollowUpCheck(intervalMs = 30 * 60 * 1000): void {
    if (this.followUpInterval) {
      clearInterval(this.followUpInterval);
    }
    this.followUpInterval = setInterval(() => {
      this.checkDueFollowUps();
    }, intervalMs);
  }

  public processOverdueAtStartup(): void {
    const pending = this.repository.getUpcomingAndOverdue();
    for (const reminder of pending) {
      this.schedule(reminder);
    }
    this.checkDueFollowUps();
  }

  public rescheduleAfterSleep(): void {
    // Clear all pending in-memory timers
    for (const timer of this.activeTimers.values()) {
      clearTimeout(timer);
    }
    this.activeTimers.clear();

    // Re-evaluate pending and overdue from database
    this.processOverdueAtStartup();
  }

  public getByTaskId(taskId: string): Reminder[] {
    return this.repository.getByTaskId(taskId);
  }

  public snooze(id: string, until: string): void {
    if (this.activeTimers.has(id)) {
      clearTimeout(this.activeTimers.get(id)!);
      this.activeTimers.delete(id);
    }
    this.repository.snooze(id, until);

    const updated = this.repository.getUpcomingAndOverdue().find((r) => r.id === id);
    if (updated) {
      this.schedule(updated);
    }
  }

  public snoozePreset(id: string, preset: '15m' | '1h' | 'tomorrow_8am'): void {
    let untilDate: Date;
    const now = Date.now();
    if (preset === '15m') {
      untilDate = new Date(now + 15 * 60 * 1000);
    } else if (preset === '1h') {
      untilDate = new Date(now + 60 * 60 * 1000);
    } else {
      const d = new Date();
      d.setDate(d.getDate() + 1);
      d.setHours(8, 0, 0, 0);
      untilDate = d;
    }
    this.snooze(id, untilDate.toISOString());
  }

  public cancel(id: string): void {
    if (this.activeTimers.has(id)) {
      clearTimeout(this.activeTimers.get(id)!);
      this.activeTimers.delete(id);
    }
    this.repository.markTriggered(id);
  }

  public delete(id: string): void {
    if (this.activeTimers.has(id)) {
      clearTimeout(this.activeTimers.get(id)!);
      this.activeTimers.delete(id);
    }
    this.repository.delete(id);
  }

  public cancelTimer(id: string): void {
    if (this.activeTimers.has(id)) {
      clearTimeout(this.activeTimers.get(id)!);
      this.activeTimers.delete(id);
    }
  }

  public deleteByTaskId(taskId: string): string[] {
    const pending = this.repository.getByTaskId(taskId);
    for (const reminder of pending) {
      this.cancelTimer(reminder.id);
    }
    const cancelledIds = this.repository.deleteByTaskId(taskId);
    for (const id of cancelledIds) {
      this.cancelTimer(id);
    }
    return cancelledIds;
  }

  public dispose(): void {
    if (this.followUpInterval) {
      clearInterval(this.followUpInterval);
      this.followUpInterval = undefined;
    }
    for (const timer of this.activeTimers.values()) {
      clearTimeout(timer);
    }
    this.activeTimers.clear();
  }

  public sendMorningSummary(dateStr?: string): number {
    const today = dateStr ?? toISODateOnly();
    const myDayTasks = this.taskRepository.getMyDay(today);
    const plannedTasks = this.taskRepository.getPlanned().filter(
      (t) => t.due_date === today && t.is_completed === 0
    );

    const taskMap = new Map<string, typeof myDayTasks[0]>();
    for (const t of myDayTasks) {
      if (t.is_completed === 0) taskMap.set(t.id, t);
    }
    for (const t of plannedTasks) {
      taskMap.set(t.id, t);
    }

    const todayTasks = Array.from(taskMap.values());
    const count = todayTasks.length;

    if (count > 0) {
      const title = `Morning Agenda ☀️ (${count} task${count > 1 ? 's' : ''})`;
      const preview = todayTasks.slice(0, 3).map((t) => t.title).join(', ');
      const body = count > 3 ? `${preview}, and ${count - 3} more.` : preview;
      this.notificationService.send('reminder', title, body);
    }

    return count;
  }
}

let shared: ReminderService | null = null;

/**
 * The one the running app uses. Two of them each held their own timers, so a reminder could be shown twice after the
 * computer woke, and a deleted one could still be shown.
 */
export function getSharedReminderService(): ReminderService {
  shared ??= new ReminderService();
  return shared;
}

export default ReminderService;
