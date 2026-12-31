import { AlertIcon } from './AlertIcons.js';
import styles from './AlertsView.module.css';

/** The top of a card, laid out as Windows lays out its notifications: whose it is, and Close in the corner. */
export function CardTop({ label, onClose }: { label?: string; onClose: () => void }) {
  return (
    <div className={styles.top}>
      <img src="./icon.png" alt="" />
      {label ? `OS11 · ${label}` : 'OS11'}
      <button type="button" className={styles.close} aria-label="Close" onClick={onClose}>
        <AlertIcon name="close" />
      </button>
    </div>
  );
}
