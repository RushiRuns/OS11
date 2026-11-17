import { describe, it, expect } from 'vitest';
import { ATTACHMENT_SYNC_MAX_BYTES, attachmentFileState, attachmentStateLabel } from '../../src/shared/utils/attachmentState.js';

describe('Whether the file of an attachment is on this computer', () => {
  it('a link has no file, and one with a path has it', () => {
    expect(attachmentFileState({ is_link: 1, local_path: 'https://example.com', size_bytes: 0 })).toBe('link');
    expect(attachmentFileState({ is_link: 0, local_path: 'C:/Users/me/attachments/t/a.pdf', size_bytes: 1000 })).toBe('present');
    expect(attachmentFileState({ local_path: 'C:/x/a.pdf', size_bytes: 1000 })).toBe('present');
  });

  it('a row that came from the phone has an empty path until its file has arrived', () => {
    expect(attachmentFileState({ is_link: 0, local_path: '', size_bytes: 1000 })).toBe('pending');
    expect(attachmentFileState({ is_link: 0, local_path: '', size_bytes: ATTACHMENT_SYNC_MAX_BYTES })).toBe('pending');
  });

  it('a file over 25 MB is never transferred, and says so', () => {
    expect(attachmentFileState({ is_link: 0, local_path: '', size_bytes: ATTACHMENT_SYNC_MAX_BYTES + 1 })).toBe('too_large');
  });

  it('the card says what is wrong instead of the size, and nothing when the file is here', () => {
    expect(attachmentStateLabel('pending')).toBe('Not downloaded yet');
    expect(attachmentStateLabel('too_large')).toBe('Too large to sync');
    expect(attachmentStateLabel('present')).toBeNull();
    expect(attachmentStateLabel('link')).toBeNull();
  });
});
