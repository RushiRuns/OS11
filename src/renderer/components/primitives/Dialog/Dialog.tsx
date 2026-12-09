import React from 'react';
import * as RadixDialog from '@radix-ui/react-dialog';
import { getRadixPortalContainer } from '../portal.js';
import styles from './Dialog.module.css';

interface DialogProps {
  trigger?: React.ReactNode;
  title: string;
  description?: string;
  children: React.ReactNode;
  open?: boolean;
  onOpenChange?: (open: boolean) => void;
  /** The window draws its own header and footer: no padding, and the title is only read out */
  bare?: boolean;
  /** For a window that needs a width of its own */
  className?: string;
  /** A short question has its answers as buttons, so it needs no close button */
  hideClose?: boolean;
}

export function Dialog({
  trigger,
  title,
  description,
  children,
  open,
  onOpenChange,
  bare = false,
  className,
  hideClose = false,
}: DialogProps): React.ReactElement {
  const portalContainer = getRadixPortalContainer();

  return (
    <RadixDialog.Root open={open} onOpenChange={onOpenChange}>
      {trigger && <RadixDialog.Trigger asChild>{trigger}</RadixDialog.Trigger>}
      <RadixDialog.Portal container={portalContainer}>
        <RadixDialog.Overlay className={styles.overlay} />
        <RadixDialog.Content
          className={[styles.content, bare ? styles.bare : '', className].filter(Boolean).join(' ')}
          {...(bare ? { 'aria-describedby': undefined } : {})}
        >
          <RadixDialog.Title className={bare ? styles.hiddenTitle : styles.title}>
            {title}
          </RadixDialog.Title>
          {description && (
            <RadixDialog.Description className={styles.description}>
              {description}
            </RadixDialog.Description>
          )}
          {children}
          {!hideClose && (
            <RadixDialog.Close asChild>
              <button
                type="button"
                className={styles.closeButton}
                aria-label="Close dialog"
              >
                ✕
              </button>
            </RadixDialog.Close>
          )}
        </RadixDialog.Content>
      </RadixDialog.Portal>
    </RadixDialog.Root>
  );
}

export default Dialog;
