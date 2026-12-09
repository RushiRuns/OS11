import React from 'react';
import { ConfirmDialog } from '../../components/ConfirmDialog/ConfirmDialog.js';

export interface DeleteGoalDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  title: string;
  keyResultCount: number;
  onConfirm: () => void;
}

/** What goes with a deleted goal, in the words of the list or the page */
export function goalDeleteText(keyResultCount: number): string {
  if (keyResultCount === 0) return ' will be deleted.';
  const what =
    keyResultCount === 1
      ? 'its key result and its check-ins'
      : `its ${keyResultCount} key results and their check-ins`;
  return `, ${what} will be deleted. Linked tasks and projects are kept.`;
}

export function DeleteGoalDialog({
  open,
  onOpenChange,
  title,
  keyResultCount,
  onConfirm,
}: DeleteGoalDialogProps): React.ReactElement {
  return (
    <ConfirmDialog
      open={open}
      onOpenChange={onOpenChange}
      title="Delete this goal?"
      confirmLabel="Delete goal"
      onConfirm={onConfirm}
    >
      <p>
        <strong>{title}</strong>
        {goalDeleteText(keyResultCount)}
      </p>
      <p>You can undo this right afterwards.</p>
    </ConfirmDialog>
  );
}
