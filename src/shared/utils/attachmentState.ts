/**
 * Whether the file of an attachment is on this computer. Attachment rows travel between devices first and the files
 * after (SYNC.md section 7, "Attachment blobs"), so a row can be here before its file: `local_path` is empty until the
 * file has arrived and passed its check. A link has no file at all.
 */

/** The default of `sync_attachment_max_mb`: a larger file is not transferred. */
export const ATTACHMENT_SYNC_MAX_BYTES = 25 * 1024 * 1024;

export type AttachmentFileState = 'link' | 'present' | 'pending' | 'too_large';

export interface AttachmentFileFields {
  is_link?: number;
  local_path: string;
  size_bytes: number;
}

export function attachmentFileState(attachment: AttachmentFileFields): AttachmentFileState {
  if (attachment.is_link === 1) return 'link';
  if (attachment.local_path) return 'present';
  return attachment.size_bytes > ATTACHMENT_SYNC_MAX_BYTES ? 'too_large' : 'pending';
}

/** What the card says instead of the size when the file is not here; null when it is. */
export function attachmentStateLabel(state: AttachmentFileState): string | null {
  if (state === 'pending') return 'Not downloaded yet';
  if (state === 'too_large') return 'Too large to sync';
  return null;
}
