import React, { useState } from 'react';
import * as RadixPopover from '@radix-ui/react-popover';
import { getRadixPortalContainer } from '../primitives/portal.js';
import { TimeList } from './TimeList.js';
import { formatTime } from './timeText.js';
import styles from './TimeField.module.css';

interface TimeFieldProps {
  /** "HH:MM", or null for no time yet */
  value: string | null;
  label: string;
  /** Shown while there is no time */
  placeholder?: string;
  /** Needed inside a dialog, or the list of times cannot be scrolled */
  modal?: boolean;
  onChange: (time: string) => void;
}

export function TimeField({ value, label, placeholder, modal, onChange }: TimeFieldProps): React.ReactElement {
  const shown = value ? formatTime(value) : (placeholder ?? '');
  const [open, setOpen] = useState(false);

  return (
    <RadixPopover.Root open={open} onOpenChange={setOpen} modal={modal}>
      <RadixPopover.Trigger asChild>
        <button type="button" className={styles.box} aria-label={`${label}: ${shown}`}>
          <svg className={styles.icon} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
            <circle cx="12" cy="12" r="10" />
            <polyline points="12 6 12 12 16 14" />
          </svg>
          <span className={value ? undefined : styles.empty}>{shown}</span>
        </button>
      </RadixPopover.Trigger>
      <RadixPopover.Portal container={getRadixPortalContainer()}>
        <RadixPopover.Content
          className={`${styles.popup} ${styles.timePopup}`}
          aria-label={label}
          side="bottom"
          align="start"
          sideOffset={4}
          collisionPadding={8}
          onClick={(e) => e.stopPropagation()}
        >
          <TimeList
            value={value}
            onPick={(time) => {
              if (time) onChange(time);
              setOpen(false);
            }}
          />
        </RadixPopover.Content>
      </RadixPopover.Portal>
    </RadixPopover.Root>
  );
}
