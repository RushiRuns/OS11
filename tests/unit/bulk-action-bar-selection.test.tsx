// BulkActionBar stays mounted while Ctrl+click changes the selection, so these tests keep one
// component mounted and change the selection under it. Static markup starts afresh each time and
// cannot catch a number of hooks that differs between two renders.
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import type { Task, CustomGroup } from '@shared/types/index.js';

vi.mock('../../src/renderer/services/ipc.js', () => ({
  ipc: { invoke: vi.fn() },
}));

vi.mock('../../src/renderer/hooks/useUndoRedo.js', () => ({
  useUndoRedo: () => ({ pushAction: vi.fn() }),
}));

// The animation wrappers need a real browser; plain elements are enough here.
vi.mock('framer-motion', async () => {
  const { createElement } = await import('react');
  return {
    AnimatePresence: ({ children }: { children: React.ReactNode }) => children,
    motion: {
      div: ({ children }: { children: React.ReactNode }) => createElement('div', null, children),
    },
  };
});

import { BulkActionBar } from '../../src/renderer/features/tasks/BulkActionBar.js';
import { useCustomGroupStore } from '../../src/renderer/stores/customGroupStore.js';
import { useViewGroupStore } from '../../src/renderer/stores/viewGroupStore.js';
import { useSelectionStore } from '../../src/renderer/stores/selectionStore.js';
import { useTaskStore } from '../../src/renderer/stores/taskStore.js';

/** Just enough of a DOM node for React to mount and update elements and text in Node. */
class FakeNode {
  childNodes: FakeNode[] = [];
  parentNode: FakeNode | null = null;
  ownerDocument: unknown = null;
  namespaceURI = 'http://www.w3.org/1999/xhtml';
  nodeValue = '';
  style = { setProperty: () => {} };

  constructor(
    public nodeType: number,
    public nodeName: string
  ) {}

  get tagName(): string {
    return this.nodeName;
  }

  get firstChild(): FakeNode | null {
    return this.childNodes[0] ?? null;
  }

  get lastChild(): FakeNode | null {
    return this.childNodes[this.childNodes.length - 1] ?? null;
  }

  get textContent(): string {
    return this.nodeType === 3
      ? this.nodeValue
      : this.childNodes.map((child) => child.textContent).join('');
  }

  set textContent(text: string) {
    this.childNodes = [];
    if (text) this.appendChild(textNode(text));
  }

  appendChild(child: FakeNode): FakeNode {
    return this.insertBefore(child, null);
  }

  insertBefore(child: FakeNode, before: FakeNode | null): FakeNode {
    child.parentNode?.removeChild(child);
    const at = before ? this.childNodes.indexOf(before) : this.childNodes.length;
    this.childNodes.splice(at, 0, child);
    child.parentNode = this;
    return child;
  }

  removeChild(child: FakeNode): FakeNode {
    this.childNodes.splice(this.childNodes.indexOf(child), 1);
    child.parentNode = null;
    return child;
  }

  attributes: Record<string, string> = {};

  setAttribute(name: string, value: string): void {
    this.attributes[name] = value;
  }
  removeAttribute(): void {}
  addEventListener(): void {}
  removeEventListener(): void {}
}

function textNode(text: string): FakeNode {
  const node = new FakeNode(3, '#text');
  node.nodeValue = text;
  return node;
}

function fakeDocument() {
  const doc = Object.assign(new FakeNode(9, '#document'), {
    createElement: (tag: string) =>
      Object.assign(new FakeNode(1, tag.toUpperCase()), { ownerDocument: doc }),
    // The bar's icons are SVG, which React creates through the namespaced call.
    createElementNS: (_ns: string, tag: string) =>
      Object.assign(new FakeNode(1, tag), { ownerDocument: doc }),
    createTextNode: textNode,
  });
  return doc;
}

describe('BulkActionBar while the selection changes', () => {
  const codingGroup: CustomGroup = {
    id: 'g-coding',
    name: 'Coding',
    sort_order: 1,
    last_used_at: null,
    created_at: '2026-01-01',
    updated_at: '2026-01-01',
    deleted_at: null,
    sections: [],
  };

  const projectTask: Task = {
    id: 't-1',
    title: 'Task in the first project',
    project_id: 'proj-1',
    parent_task_id: null,
    is_completed: 0,
    is_starred: 0,
    is_habit: 0,
    is_trashed: 0,
    created_at: '2026-01-01',
    updated_at: '2026-01-01',
    created_by_device: 'test',
    scheduled_start_min: null,
    scheduled_duration_min: null,
    all_day: 0,
    priority: 0,
    sort_order: 1000,
    pomodoro_count: 0,
  };

  let container: FakeNode;
  let root: Root;

  const toggle = (id: string) => act(() => useSelectionStore.getState().toggleSelect(id));
  const shown = () => container.textContent;
  // The bar's buttons are icons, so they are found by their accessible names.
  const buttons = (node: FakeNode = container): string[] => [
    ...(node.attributes?.['aria-label'] ? [node.attributes['aria-label']] : []),
    ...node.childNodes.flatMap((child) => buttons(child)),
  ];

  beforeEach(() => {
    const doc = fakeDocument();
    vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
    vi.stubGlobal('document', doc);
    vi.stubGlobal('window', {
      document: doc,
      HTMLIFrameElement: class {},
      addEventListener: () => {},
      removeEventListener: () => {},
    });

    useCustomGroupStore.setState({ groups: [codingGroup], overrides: [] });
    useViewGroupStore.setState({
      activeCustomGroupMap: { 'project:proj-1': 'g-coding' },
    });
    useTaskStore.setState({
      tasksById: {
        't-1': projectTask,
        't-2': { ...projectTask, id: 't-2', project_id: 'proj-2' },
        loose: { ...projectTask, id: 'loose', project_id: null },
      },
    });
    useSelectionStore.getState().clearSelection();

    container = doc.createElement('div');
    root = createRoot(container as unknown as Element);
    act(() => root.render(<BulkActionBar />));
  });

  afterEach(() => {
    act(() => root.unmount());
    vi.unstubAllGlobals();
  });

  it('appears when the first task selected belongs to a project', () => {
    expect(shown()).toBe('');

    toggle('t-1');

    expect(shown()).toContain('1 selected');
    expect(buttons()).toContain('Section');
  });

  it('stays when a project task is added after a task with no project', () => {
    toggle('loose');
    expect(shown()).toContain('1 selected');
    expect(buttons()).not.toContain('Section');

    toggle('t-1');

    expect(shown()).toContain('2 selected');
    expect(buttons()).toContain('Section');
  });

  it('stays while the selection gains and loses a second project', () => {
    toggle('t-1');

    toggle('t-2');
    expect(shown()).toContain('2 selected');
    expect(buttons()).not.toContain('Section');

    toggle('t-2');
    expect(shown()).toContain('1 selected');
    expect(buttons()).toContain('Section');
  });

  it('closes and opens again after the selection is cleared', () => {
    toggle('t-1');

    act(() => useSelectionStore.getState().clearSelection());
    expect(shown()).toBe('');

    toggle('t-1');
    expect(shown()).toContain('1 selected');
  });
});
