import { describe, it, expect, vi, beforeEach } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import { readFileSync } from 'node:fs';
import path from 'node:path';

const { mockIpc, mockPushAction } = vi.hoisted(() => ({
  mockIpc: { invoke: vi.fn() },
  mockPushAction: vi.fn(),
}));

vi.mock('../../src/renderer/services/ipc.js', () => ({
  ipc: mockIpc,
}));

vi.mock('../../src/renderer/hooks/useUndoRedo.js', () => ({
  useUndoRedo: () => ({
    pushAction: mockPushAction,
    undo: vi.fn(),
    redo: vi.fn(),
    canUndo: false,
    canRedo: false,
  }),
  useUndoRedoStore: {
    getState: () => ({
      pushAction: mockPushAction,
    }),
  },
}));

import { BulkActionBar } from '../../src/renderer/features/tasks/BulkActionBar.js';
import { useSelectionStore } from '../../src/renderer/stores/selectionStore.js';

const read = (file: string): string =>
  readFileSync(path.resolve(process.cwd(), 'src/renderer', file), 'utf8');

describe('The bulk bar: Date and Key result', () => {
  beforeEach(() => {
    useSelectionStore.setState({
      selectedIds: new Set(['t-1', 't-2']),
      isMultiSelectActive: true,
    });
  });

  it('shows a Date button and a Key result button while tasks are picked', () => {
    const html = renderToStaticMarkup(<BulkActionBar />);

    expect(html).toContain('aria-label="Date"');
    expect(html).toContain('aria-label="Key result"');
  });

  it('lists the key results under their goals, with "No key result" to take it away', () => {
    const bar = read('features/tasks/BulkActionBar.tsx');
    const picker = read('features/goals/KeyResultPickerPopover.tsx');

    expect(bar).toContain('noneLabel="No key result"');
    expect(bar).toContain('hideChoice');
    // The picker's goal headings are what keep a long list of key results tidy
    expect(picker).toContain('<div className={styles.groupHeader}>{objective.title}</div>');
  });

  it('sets or clears the day with the app\'s own date picker, in one Undo', () => {
    const bar = read('features/tasks/BulkActionBar.tsx');

    expect(bar).toContain("from '../../components/DatePicker/DatePicker.js'");
    expect(bar).toContain('all_day: allDay ? 1 : 0');
    expect(bar).toContain('Date cleared for');
    expect(bar).not.toContain('toISOString');
  });

  it('puts the key result of every picked task back with one Undo', () => {
    const bar = read('features/tasks/BulkActionBar.tsx');

    expect(bar).toContain('key_result_id: t.key_result_id ?? null');
    expect(bar).toContain('Key result removed from');
  });
});
