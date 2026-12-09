import React, { useState } from 'react';
import * as RadixPopover from '@radix-ui/react-popover';
import { getRadixPortalContainer } from '../primitives/portal.js';
import { MonthCalendar, monthOf } from '../DatePicker/MonthCalendar.js';
import styles from '../TimeField/TimeField.module.css';

const MONTHS_SHORT = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

/** "2026-11-18" as "18 Nov 2026". */
export function formatDateField(date: string): string {
  const [year, month, day] = date.slice(0, 10).split('-').map(Number);
  return `${day} ${MONTHS_SHORT[month - 1]} ${year}`;
}

interface DateFieldProps {
  /** "YYYY-MM-DD", or '' for none */
  value: string;
  label: string;
  onChange: (date: string) => void;
  'aria-invalid'?: boolean;
}

export function DateField({
  value,
  label,
  onChange,
  'aria-invalid': invalid,
}: DateFieldProps): React.ReactElement {
  const [open, setOpen] = useState(false);
  const [view, setView] = useState(() => monthOf(value));
  const text = value ? formatDateField(value) : 'No date';

  return (
    <RadixPopover.Root
      open={open}
      onOpenChange={(next) => {
        if (next) setView(monthOf(value));
        setOpen(next);
      }}
    >
      <RadixPopover.Trigger asChild>
        <button
          type="button"
          className={styles.box}
          aria-label={`${label}: ${text}`}
          aria-invalid={invalid}
        >
          <svg className={styles.icon} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
            <rect x="3" y="4" width="18" height="18" rx="2" />
            <path d="M16 2v4M8 2v4M3 10h18" />
          </svg>
          <span className={value ? undefined : styles.empty}>{text}</span>
        </button>
      </RadixPopover.Trigger>
      <RadixPopover.Portal container={getRadixPortalContainer()}>
        <RadixPopover.Content
          className={`${styles.popup} ${styles.calendarPopup}`}
          aria-label={label}
          side="bottom"
          align="start"
          sideOffset={4}
          collisionPadding={8}
          onClick={(e) => e.stopPropagation()}
          onOpenAutoFocus={(e) => {
            // The keyboard starts on the chosen day, not on "Previous month"
            e.preventDefault();
            (e.currentTarget as HTMLElement).querySelector<HTMLElement>('[data-date][tabindex="0"]')?.focus();
          }}
        >
          <MonthCalendar
            view={view}
            onViewChange={setView}
            selected={value || null}
            onPick={(date) => {
              onChange(date);
              setOpen(false);
            }}
          />
        </RadixPopover.Content>
      </RadixPopover.Portal>
    </RadixPopover.Root>
  );
}
