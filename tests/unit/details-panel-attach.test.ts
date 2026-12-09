import { describe, it, expect } from 'vitest';
import fs from 'fs';
import path from 'path';
import {
  formatReminderLabel,
  formatWaiting,
} from '../../src/renderer/features/tasks/DetailPanel.js';

const tsx = fs
  .readFileSync(
    path.resolve(__dirname, '../../src/renderer/features/tasks/DetailPanel.tsx'),
    'utf-8'
  )
  .replace(/\r\n/g, '\n');

const now = new Date(2026, 10, 18, 8, 0);

describe('Task details (plan 57)', () => {
  it('shows only the time of a reminder for today', () => {
    const today = formatReminderLabel(new Date(2026, 10, 18, 9, 15).toISOString(), now);
    const later = formatReminderLabel(new Date(2026, 10, 20, 9, 15).toISOString(), now);
    expect(today).toMatch(/9:15/);
    expect(today).not.toMatch(/18/);
    expect(later).toMatch(/20/);
    expect(later).toMatch(/9:15/);
  });

  it('says in words until when a task is waiting', () => {
    expect(formatWaiting('Prof. Rao', '2026-11-20', now)).toBe('Prof. Rao, until 20 Nov');
    expect(formatWaiting('Prof. Rao', '2026-11-19', now)).toBe('Prof. Rao, until tomorrow');
    expect(formatWaiting('Prof. Rao', null, now)).toBe('Prof. Rao');
  });

  it('adds files and links from the paperclip, not from "Add property"', () => {
    expect(tsx).toContain('aria-label="Add file or link"');
    expect(tsx).toContain("onSelect={() => addAttachment('file')}");
    expect(tsx).toContain("onSelect={() => addAttachment('link')}");
    expect(tsx).not.toContain("name: 'Attachments'");
  });

  it('adds a tag from "Add property" once the task has one', () => {
    expect(tsx).toContain('<span>Tag</span>');
    expect(tsx).toContain('<RadixPopover.Anchor className={styles.tagAnchor} />');
  });

  it('keeps Enter and Space for its own buttons, so they do not tick the task', () => {
    expect(tsx).toContain('onKeyDown={keepKeysOnButtons}');
    expect(tsx).toContain("closest('button')");
  });

  it('folds finished subtasks, and says "None" for no key result', () => {
    expect(tsx).toContain('Completed ({doneSubtasks.length})');
    expect(tsx).toContain('setShowDoneSubtasks(false)');
    expect(tsx).not.toContain('None (No Key Result)');
  });
});
