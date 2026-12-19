import type { AlertKind } from '../../../shared/types/OutsideAlert.js';

/** What an alert says about itself beyond the words kept in the notification history. */
export interface AlertExtra {
  kind?: AlertKind;
  reminderId?: string;
  /** When it came due, if that is not now */
  at?: number;
  /** The card's own title, where the history's wording does not suit it */
  cardTitle?: string;
  taskName?: string;
  minutes?: number;
  canStart?: boolean;
}

export interface AlertInput extends AlertExtra {
  type: string;
  title: string;
  body: string;
  taskId: string | null;
}

type Presenter = (input: AlertInput) => void;

// Kept apart from the cards themselves, so that whatever raises an alert needs no window to run.
let presenter: Presenter | null = null;

export function setAlertPresenter(next: Presenter | null): void {
  presenter = next;
}

export function presentAlert(input: AlertInput): void {
  try {
    presenter?.(input);
  } catch (err) {
    console.error('[OS11 Alerts] Could not show an alert:', err);
  }
}
