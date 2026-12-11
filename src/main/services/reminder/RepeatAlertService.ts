import { TaskRepository } from '../../repositories/TaskRepository.js';
import { SettingsRepository } from '../../repositories/SettingsRepository.js';
import { NotificationService } from '../notification/NotificationService.js';
import { repeatMoment } from '../../../shared/utils/repeat-time.js';

/** Local to this computer: up to when repeat times have been reminded about */
const CHECKED_KEY = 'repeat_alerts_checked_at';
/** After the app was closed, older times are not reminded about any more */
const LONGEST_CATCH_UP_MS = 24 * 60 * 60 * 1000;
const MINUTE_MS = 60 * 1000;

/**
 * Reminds about repeating tasks when their time comes. Nothing is stored per task: each look covers the time
 * since the one before, so each time is reminded about once, also for tasks that arrive from the phone.
 */
export class RepeatAlertService {
  private timer?: NodeJS.Timeout;

  constructor(
    private tasks: Pick<TaskRepository, 'getTimedRepeats'> = new TaskRepository(),
    private settings: Pick<SettingsRepository, 'get' | 'set'> = new SettingsRepository(),
    private notifications: Pick<NotificationService, 'send'> = new NotificationService()
  ) {}

  public check(now = Date.now()): number {
    const last = this.settings.get<number>(CHECKED_KEY, now);
    const since = Math.max(Math.min(last, now), now - LONGEST_CATCH_UP_MS);
    this.settings.set(CHECKED_KEY, now);

    let sent = 0;
    for (const task of this.tasks.getTimedRepeats()) {
      const moment = repeatMoment(task);
      if (moment !== null && moment > since && moment <= now) {
        this.notifications.send('reminder', task.title, 'This repeating task is due now.', task.id);
        sent++;
      }
    }
    return sent;
  }

  /** Looks now, then at the start of every minute */
  public start(): void {
    this.stop();
    const look = () => {
      try {
        this.check();
      } catch (err) {
        console.error('[OS11 Repeat] Could not check repeat times:', err);
      }
      this.timer = setTimeout(look, MINUTE_MS - (Date.now() % MINUTE_MS) + 250);
    };
    look();
  }

  public stop(): void {
    if (this.timer) clearTimeout(this.timer);
    this.timer = undefined;
  }
}
