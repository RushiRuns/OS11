import type { AlertKind, AlertTag } from '../../../shared/types/OutsideAlert.js';
import styles from './AlertsView.module.css';

const PATHS = {
  close: <path d="M6 6l12 12M18 6 6 18" />,
  tick: <path d="m5 12 5 5 9-10" />,
  snooze: (
    <>
      <circle cx="12" cy="13" r="8" />
      <path d="M9.5 10h5l-5 6h5M4 4 2 6M20 4l2 2" />
    </>
  ),
  timer: (
    <>
      <circle cx="12" cy="14" r="7" />
      <path d="M12 14v-3M9 3h6M12 3v4" />
    </>
  ),
  bell: <path d="M6 16v-5a6 6 0 0 1 12 0v5l2 2H4zM10 21h4" />,
  repeat: <path d="m17 2 4 4-4 4M3 11v-1a4 4 0 0 1 4-4h14M7 22l-4-4 4-4M21 13v1a4 4 0 0 1-4 4H3" />,
  hourglass: <path d="M6 3h12M6 21h12M7 3c0 5 5 6 5 9s-5 4-5 9M17 3c0 5-5 6-5 9s5 4 5 9" />,
};

export function AlertIcon({ name, className }: { name: keyof typeof PATHS; className?: string }) {
  return (
    <svg
      className={className}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.8"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      {PATHS[name]}
    </svg>
  );
}

/** The small mark before a time that says what kind of alert it is */
export const KIND_MARK: Partial<Record<AlertKind, keyof typeof PATHS>> = {
  reminder: 'bell',
  repeat: 'repeat',
  followup: 'hourglass',
};

/** A tag as the app writes it: a # in its colour, then its name */
export function Tag({ tag }: { tag: AlertTag }) {
  return (
    <>
      <span className={styles.hash} style={{ color: tag.color ?? 'var(--tag-gray)' }}>
        #
      </span>
      {tag.name}
    </>
  );
}
