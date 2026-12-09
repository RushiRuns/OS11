import React from 'react';
import { Dialog } from '../primitives/Dialog/Dialog.js';
import styles from './ConfirmDialog.module.css';

export interface ConfirmDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  title: string;
  /** What will happen, and whether it can be undone */
  children: React.ReactNode;
  confirmLabel: string;
  onConfirm: () => void;
}

/** The app's own "delete this?" box. "Cancel" comes first, so Enter alone deletes nothing */
export function ConfirmDialog({
  open,
  onOpenChange,
  title,
  children,
  confirmLabel,
  onConfirm,
}: ConfirmDialogProps): React.ReactElement {
  return (
    <Dialog
      open={open}
      onOpenChange={onOpenChange}
      title={title}
      className={styles.window}
      bare
      hideClose
    >
      <div className={styles.body}>
        <p className={styles.heading} aria-hidden="true">
          {title}
        </p>
        {children}
      </div>
      <div className={styles.footer}>
        <button type="button" className={styles.cancelBtn} onClick={() => onOpenChange(false)}>
          Cancel
        </button>
        <button
          type="button"
          className={styles.dangerBtn}
          onClick={() => {
            onOpenChange(false);
            onConfirm();
          }}
        >
          {confirmLabel}
        </button>
      </div>
    </Dialog>
  );
}

export default ConfirmDialog;
