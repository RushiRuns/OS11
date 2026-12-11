import { useTaskStore } from '../stores/taskStore.js';
import { repeatMoment } from '@shared/utils/repeat-time.js';

/** The longest wait a browser timer can hold */
const LONGEST_TIMER_MS = 2147483647;

function redraw(): void {
  useTaskStore.setState((state) => ({ tasksById: { ...state.tasksById } }));
}

/** Redraws the lists at the moment a waiting repeating task is due to appear. Returns how to stop. */
export function watchRepeatTimes(): () => void {
  let timer: ReturnType<typeof setTimeout> | undefined;

  const arm = () => {
    clearTimeout(timer);
    const now = Date.now();
    let next = Infinity;
    for (const task of Object.values(useTaskStore.getState().tasksById)) {
      const moment = repeatMoment(task);
      if (moment !== null && task.is_completed !== 1 && moment > now && moment < next) next = moment;
    }
    if (next !== Infinity) timer = setTimeout(redraw, Math.min(next - now + 250, LONGEST_TIMER_MS));
  };

  arm();
  const unsubscribe = useTaskStore.subscribe((state, previous) => {
    if (state.tasksById !== previous.tasksById) arm();
  });
  // Timers run late after the computer has slept
  window.addEventListener('focus', redraw);

  return () => {
    clearTimeout(timer);
    unsubscribe();
    window.removeEventListener('focus', redraw);
  };
}
