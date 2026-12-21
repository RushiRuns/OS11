import { describe, it, expect, vi, beforeEach } from 'vitest';
import { pickOnClick, useSelectionStore } from '../../src/renderer/stores/selectionStore.js';

const click = (keys: { ctrlKey?: boolean; metaKey?: boolean; shiftKey?: boolean } = {}) => ({
  ctrlKey: false,
  metaKey: false,
  shiftKey: false,
  stopPropagation: vi.fn(),
  ...keys,
});
const picked = () => [...useSelectionStore.getState().selectedIds];

describe('picking tasks by clicking', () => {
  beforeEach(() => useSelectionStore.getState().clearSelection());

  it('leaves a plain click alone while nothing is picked', () => {
    const e = click();

    expect(pickOnClick(e, 'a')).toBe(false);
    expect(picked()).toEqual([]);
    expect(e.stopPropagation).not.toHaveBeenCalled();
  });

  it('adds and removes a task with Ctrl or ⌘', () => {
    expect(pickOnClick(click({ ctrlKey: true }), 'a')).toBe(true);
    pickOnClick(click({ metaKey: true }), 'b');
    expect(picked()).toEqual(['a', 'b']);

    pickOnClick(click({ ctrlKey: true }), 'a');
    expect(picked()).toEqual(['b']);
  });

  it('takes a plain click as a pick while some are picked', () => {
    pickOnClick(click({ ctrlKey: true }), 'a');

    expect(pickOnClick(click(), 'b')).toBe(true);
    expect(picked()).toEqual(['a', 'b']);
  });

  it('picks the run up to a Shift click', () => {
    pickOnClick(click({ ctrlKey: true }), 'a');
    pickOnClick(click({ shiftKey: true }), 'c', ['a', 'b', 'c', 'd']);

    expect(picked()).toEqual(['a', 'b', 'c']);
  });
});
