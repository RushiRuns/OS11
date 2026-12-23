import React, { useState, useEffect, useMemo } from 'react';
import { Popover } from '../../components/Popover/Popover.js';
import { useOkrStore } from '../../stores/okrStore.js';
import type { KeyResult, Objective } from '@shared/types/index.js';
import styles from './KeyResultPickerPopover.module.css';

export interface KeyResultPickerPopoverProps {
  value?: string | null;
  onChange: (keyResultId: string | null) => void;
  trigger: React.ReactNode;
  align?: 'start' | 'center' | 'end';
  side?: 'top' | 'right' | 'bottom' | 'left';
  /** The words for taking the key result away */
  noneLabel?: string;
  /** For picking for several tasks: no mark shows which one is chosen */
  hideChoice?: boolean;
  /** Give both to open and close it from outside */
  open?: boolean;
  onOpenChange?: (open: boolean) => void;
}

const kindLabel = (keyResult: KeyResult): string => {
  if (keyResult.kind === 'metric') return 'Number';
  if (keyResult.kind === 'habit') return `${keyResult.target_value} a week`;
  return 'Work';
};

const Mark: React.FC<{ chosen: boolean }> = ({ chosen }) => (
  <svg
    className={styles.mark}
    viewBox="0 0 24 24"
    fill="none"
    stroke="currentColor"
    strokeWidth="2"
    strokeLinecap="round"
    strokeLinejoin="round"
    aria-hidden="true"
  >
    {chosen && <polyline points="20 6 9 17 4 12" />}
  </svg>
);

export const KeyResultPickerPopover: React.FC<KeyResultPickerPopoverProps> = ({
  value,
  onChange,
  trigger,
  align = 'start',
  side = 'bottom',
  noneLabel = 'None',
  hideChoice = false,
  open: openFromOutside,
  onOpenChange,
}) => {
  const [ownOpen, setOwnOpen] = useState(false);
  const open = openFromOutside ?? ownOpen;
  const setOpen = onOpenChange ?? setOwnOpen;
  const [query, setQuery] = useState('');

  const loadAll = useOkrStore((s) => s.loadAll);
  const objectivesById = useOkrStore((s) => s.objectivesById);
  const keyResultsById = useOkrStore((s) => s.keyResultsById);

  useEffect(() => {
    if (open) {
      loadAll().catch(() => {});
    }
  }, [open, loadAll]);

  const activeObjectives = useMemo(() => {
    return Object.values(objectivesById).filter((obj) => obj.status === 'active');
  }, [objectivesById]);

  const grouped = useMemo(() => {
    const q = query.trim().toLowerCase();
    const result: Array<{ objective: Objective; keyResults: KeyResult[] }> = [];

    for (const obj of activeObjectives) {
      const allKrs = Object.values(keyResultsById).filter(
        (kr) => kr.objective_id === obj.id
      );

      const matchingKrs = allKrs.filter((kr) => {
        if (!q) return true;
        return (
          kr.title.toLowerCase().includes(q) ||
          obj.title.toLowerCase().includes(q)
        );
      });

      if (matchingKrs.length > 0) {
        result.push({ objective: obj, keyResults: matchingKrs });
      }
    }

    return result;
  }, [activeObjectives, keyResultsById, query]);

  const handleSelect = (krId: string | null) => {
    onChange(krId);
    setOpen(false);
  };

  return (
    <Popover
      trigger={trigger}
      open={open}
      onOpenChange={setOpen}
      align={align}
      side={side}
      variant="glass"
      collisionPadding={8}
      className={styles.popoverContent}
    >
      <div className={styles.searchWrapper}>
        <svg
          className={styles.searchIcon}
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="2"
          strokeLinecap="round"
          strokeLinejoin="round"
          aria-hidden="true"
        >
          <circle cx="11" cy="11" r="7" />
          <line x1="20" y1="20" x2="16.5" y2="16.5" />
        </svg>
        <input
          type="text"
          className={styles.searchInput}
          placeholder="Search key results"
          aria-label="Search key results"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          autoFocus
        />
      </div>

      <div className={styles.listArea}>
        <button
          type="button"
          className={styles.option}
          aria-pressed={hideChoice ? undefined : !value}
          onClick={() => handleSelect(null)}
        >
          <Mark chosen={!hideChoice && !value} />
          <span className={styles.krTitle}>{noneLabel}</span>
        </button>

        {grouped.length === 0 ? (
          <div className={styles.emptyState}>No key results found</div>
        ) : (
          grouped.map(({ objective, keyResults }) => (
            <div key={objective.id} className={styles.group}>
              <div className={styles.groupHeader}>{objective.title}</div>
              {keyResults.map((kr) => (
                <button
                  key={kr.id}
                  type="button"
                  className={styles.option}
                  aria-pressed={hideChoice ? undefined : value === kr.id}
                  onClick={() => handleSelect(kr.id)}
                >
                  <Mark chosen={!hideChoice && value === kr.id} />
                  <span className={styles.krTitle}>{kr.title}</span>
                  <span className={styles.kind}>{kindLabel(kr)}</span>
                </button>
              ))}
            </div>
          ))
        )}
      </div>
    </Popover>
  );
};

export default KeyResultPickerPopover;
