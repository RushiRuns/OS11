import React from 'react';
import { useModuleStore } from '../../stores/moduleStore.js';
import styles from './BucketChips.module.css';

interface BucketChipsProps {
  currentBucket?: 'anytime' | 'someday' | null;
  onSelectBucket: (bucket: 'anytime' | 'someday' | null) => void;
  className?: string;
}

const ICONS = {
  anytime: <path d="M12 3l9 5-9 5-9-5 9-5zM3 13l9 5 9-5M3 18l9 5 9-5" />,
  someday: <path d="M3 4h18v5H3zM5 9v11h14V9M10 13h4" />,
};

const NAMES = { anytime: 'Anytime', someday: 'Someday' };

/** "Anytime" and "Someday" as lines of a menu. Choosing the one a task is in takes it out again. */
export function BucketChips({
  currentBucket,
  onSelectBucket,
  className,
}: BucketChipsProps): React.ReactElement | null {
  const isEnabled = useModuleStore((s) => s.isEnabled);
  const buckets = (['anytime', 'someday'] as const).filter((bucket) => isEnabled(bucket));

  if (buckets.length === 0) {
    return null;
  }

  return (
    <div
      className={`${styles.container} ${className || ''}`}
      role="group"
      aria-label="Bucket selection"
    >
      {buckets.map((bucket) => (
        <button
          key={bucket}
          type="button"
          className={styles.chip}
          onClick={(e) => {
            e.stopPropagation();
            onSelectBucket(currentBucket === bucket ? null : bucket);
          }}
          aria-pressed={currentBucket === bucket}
        >
          <svg className={styles.icon} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
            {ICONS[bucket]}
          </svg>
          <span>{NAMES[bucket]}</span>
          {currentBucket === bucket && <span className={styles.check}>✓</span>}
        </button>
      ))}
    </div>
  );
}

export default BucketChips;
