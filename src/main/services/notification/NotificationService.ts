import { NotificationRepository } from '../../repositories/NotificationRepository.js';
import { presentAlert, type AlertExtra } from '../alerts/outlet.js';
import type { NotificationHistoryItem } from '@shared/types/index.js';

export class NotificationService {
  private repository: NotificationRepository;

  constructor(repository?: NotificationRepository) {
    this.repository = repository ?? new NotificationRepository();
  }

  public send(
    type: 'due' | 'reminder' | 'pomodoro' | 'collaboration' | 'agenda' | 'goal' | 'streak',
    title: string,
    body: string,
    taskId?: string | null,
    extra?: AlertExtra
  ): void {
    // 1. Record to database notification_history
    this.repository.add({
      type,
      title,
      body,
      task_id: taskId ?? null,
    });

    // 2. Show it outside the app, on OS11's own card
    presentAlert({ type, title, body, taskId: taskId ?? null, ...extra });
  }

  public getAll(): NotificationHistoryItem[] {
    return this.repository.getAll();
  }

  public markRead(id: string): void {
    this.repository.markRead(id);
  }

  public markAllRead(): void {
    this.repository.markAllRead();
  }

  public clear(): void {
    this.repository.clear();
  }
}

export default NotificationService;
