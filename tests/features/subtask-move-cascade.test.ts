import { describe, it, expect, vi, beforeEach } from 'vitest';
import type { Task } from '../../src/shared/types/task.js';
import { useTaskStore } from '../../src/renderer/stores/taskStore.js';

// Mock IPC
vi.mock('../../src/renderer/services/ipc.js', () => ({
  invoke: vi.fn().mockImplementation((_channel: string, payload: any) => {
    return Promise.resolve({ ok: true, data: payload });
  }),
  ipc: {
    invoke: vi.fn().mockImplementation((_channel: string, payload: any) => {
      return Promise.resolve({ ok: true, data: payload });
    }),
    on: vi.fn().mockReturnValue(() => {}),
  },
}));

describe('Feature Specification: Subtask Cascading on Parent Task Move', () => {
  const createMockTask = (overrides: Partial<Task>): Task => ({
    id: 'task-' + Math.random().toString(36).slice(2, 9),
    title: 'Test Task',
    is_completed: 0,
    is_starred: 0,
    is_trashed: 0,
    priority: 0,
    bucket: null,
    due_date: null,
    due_time: null,
    all_day: 0,
    created_by_device: 'device-1',
    pomodoro_count: 0,
    sort_order: 1,
    created_at: new Date().toISOString(),
    updated_at: new Date().toISOString(),
    ...overrides,
  });

  beforeEach(() => {
    useTaskStore.setState({
      tasksById: {},
      loading: false,
      error: null,
      selectedTaskId: null,
    });
  });

  describe('1. Current Issue Reproduction: Orphaned Subtasks in Source View', () => {
    it('demonstrates why subtasks currently look like root/single tasks when parent leaves the view', () => {
      const parent = createMockTask({ id: 'parent-1', title: 'Parent', project_id: 'proj-alpha' });
      const child = createMockTask({ id: 'child-1', title: 'Child', parent_task_id: 'parent-1', project_id: 'proj-alpha' });

      // In Project Alpha: both parent and child are present
      const alphaTasks = [parent, child];
      const alphaMap = new Map(alphaTasks.map((t) => [t.id, t]));

      // Flattening check: is child considered root?
      const isChildRootInAlpha = !child.parent_task_id || !alphaMap.has(child.parent_task_id);
      expect(isChildRootInAlpha).toBe(false); // correctly treated as nested subtask

      // BUG SIMULATION: Parent moves to proj-beta, but subtask remains in proj-alpha
      const movedParent = { ...parent, project_id: 'proj-beta' };
      const tasksInAlphaAfterBuggyMove = [movedParent, child].filter((t) => t.project_id === 'proj-alpha');

      // Now only child is in proj-alpha
      expect(tasksInAlphaAfterBuggyMove).toEqual([child]);
      const newAlphaMap = new Map(tasksInAlphaAfterBuggyMove.map((t) => [t.id, t]));

      // Because parent is not in Alpha anymore, the UI treats child as a root task (depth 0, no indent)!
      const isChildRootNow = !child.parent_task_id || !newAlphaMap.has(child.parent_task_id);
      expect(isChildRootNow).toBe(true); // <--- This is the exact bug the user described!
    });
  });

  describe('2. Proposed Solution: Cascading Move Behavior', () => {
    it('should move parent and all recursive subtasks to the target project', () => {
      const parent = createMockTask({ id: 'p1', title: 'Parent', project_id: 'proj-alpha', area_id: 'area-1' });
      const child = createMockTask({ id: 'c1', title: 'Child', parent_task_id: 'p1', project_id: 'proj-alpha', area_id: 'area-1' });
      const grandchild = createMockTask({ id: 'g1', title: 'Grandchild', parent_task_id: 'c1', project_id: 'proj-alpha', area_id: 'area-1' });

      const allTasks = [parent, child, grandchild];

      // Helper function representing the desired cascade logic
      const getDescendantIds = (rootId: string, tasks: Task[]): string[] => {
        const directChildren = tasks.filter((t) => t.parent_task_id === rootId);
        return directChildren.flatMap((c) => [c.id, ...getDescendantIds(c.id, tasks)]);
      };

      const descendantIds = getDescendantIds('p1', allTasks);
      expect(descendantIds).toEqual(['c1', 'g1']);

      // Perform cascading update to 'proj-beta' (with area-2)
      const targetProjectId = 'proj-beta';
      const targetAreaId = 'area-2';

      const updatedTasks = allTasks.map((t) => {
        if (t.id === 'p1' || descendantIds.includes(t.id)) {
          return { ...t, project_id: targetProjectId, area_id: targetAreaId };
        }
        return t;
      });

      // Assertions
      const sourceViewTasks = updatedTasks.filter((t) => t.project_id === 'proj-alpha');
      expect(sourceViewTasks).toHaveLength(0); // Source view completely cleared

      const targetViewTasks = updatedTasks.filter((t) => t.project_id === 'proj-beta');
      expect(targetViewTasks).toHaveLength(3); // All 3 tasks present in target view

      const targetMap = new Map(targetViewTasks.map((t) => [t.id, t]));
      // Verify children remain properly nested under their parents
      expect(!child.parent_task_id || !targetMap.has(child.parent_task_id)).toBe(false);
      expect(!grandchild.parent_task_id || !targetMap.has(grandchild.parent_task_id)).toBe(false);
    });

    it('should cascade moving to Smart Lists (Anytime / Someday / Inbox / My Day)', () => {
      const parent = createMockTask({ id: 'p1', title: 'Parent', bucket: null });
      const child = createMockTask({ id: 'c1', title: 'Child', parent_task_id: 'p1', bucket: null });

      const allTasks = [parent, child];

      // Moving parent to 'someday'
      const movedTasks = allTasks.map((t) => ({ ...t, bucket: 'someday' }));

      const somedayTasks = movedTasks.filter((t) => t.bucket === 'someday');
      expect(somedayTasks).toHaveLength(2);
      expect(somedayTasks.find((t) => t.id === 'c1')?.parent_task_id).toBe('p1');
    });

    it('should support atomic undo: restoring parent and subtasks to original containers together', () => {
      const originalParent = createMockTask({ id: 'p1', title: 'Parent', project_id: 'proj-alpha' });
      const originalChild = createMockTask({ id: 'c1', title: 'Child', parent_task_id: 'p1', project_id: 'proj-alpha' });

      // State after move
      const movedParent = { ...originalParent, project_id: 'proj-beta' };
      const movedChild = { ...originalChild, project_id: 'proj-beta' };

      // Undo operation restores previous snapshots of all affected tasks
      const previousSnapshots = [originalParent, originalChild];
      const reverted = [movedParent, movedChild].map((t) => {
        const snap = previousSnapshots.find((s) => s.id === t.id);
        return snap ? { ...snap } : t;
      });

      expect(reverted[0].project_id).toBe('proj-alpha');
      expect(reverted[1].project_id).toBe('proj-alpha');
    });
  });

  describe('3. Live Zustand store integration tests', () => {
    it('useTaskStore.getState().updateTask cascades project_id and area_id down to children and grandchildren', async () => {
      const parent = createMockTask({ id: 'parent-10', project_id: 'proj-old', area_id: 'area-old' });
      const child = createMockTask({ id: 'child-10', parent_task_id: 'parent-10', project_id: 'proj-old', area_id: 'area-old' });
      const grandchild = createMockTask({ id: 'grandchild-10', parent_task_id: 'child-10', project_id: 'proj-old', area_id: 'area-old' });

      useTaskStore.setState({
        tasksById: {
          [parent.id]: parent,
          [child.id]: child,
          [grandchild.id]: grandchild,
        },
      });

      // User moves parent to proj-new
      await useTaskStore.getState().updateTask({
        id: 'parent-10',
        project_id: 'proj-new',
        area_id: 'area-new',
      });

      const store = useTaskStore.getState().tasksById;
      expect(store['parent-10'].project_id).toBe('proj-new');
      expect(store['child-10'].project_id).toBe('proj-new');
      expect(store['grandchild-10'].project_id).toBe('proj-new');

      expect(store['parent-10'].area_id).toBe('area-new');
      expect(store['child-10'].area_id).toBe('area-new');
      expect(store['grandchild-10'].area_id).toBe('area-new');

      // Hierarchy intact
      expect(store['child-10'].parent_task_id).toBe('parent-10');
      expect(store['grandchild-10'].parent_task_id).toBe('child-10');
    });

    it('auto-detaches an individual subtask when moved alone to a different container', async () => {
      const parent = createMockTask({ id: 'parent-20', project_id: 'proj-alpha' });
      const child = createMockTask({ id: 'child-20', parent_task_id: 'parent-20', project_id: 'proj-alpha' });

      useTaskStore.setState({
        tasksById: {
          [parent.id]: parent,
          [child.id]: child,
        },
      });

      // User moves only the child to proj-beta
      await useTaskStore.getState().updateTask({
        id: 'child-20',
        project_id: 'proj-beta',
      });

      const store = useTaskStore.getState().tasksById;
      expect(store['child-20'].project_id).toBe('proj-beta');
      expect(store['child-20'].parent_task_id).toBeNull(); // Auto-detached!
      expect(store['parent-20'].project_id).toBe('proj-alpha'); // Parent unchanged
    });

    it('preserves subtask-level overrides when cascading', async () => {
      const parent = createMockTask({ id: 'parent-30', bucket: null, due_date: null });
      const normalChild = createMockTask({ id: 'child-normal', parent_task_id: 'parent-30', bucket: null, due_date: null });
      const overriddenChild = createMockTask({
        id: 'child-override',
        parent_task_id: 'parent-30',
        bucket: 'someday',
        due_date: '2026-12-25',
      });

      useTaskStore.setState({
        tasksById: {
          [parent.id]: parent,
          [normalChild.id]: normalChild,
          [overriddenChild.id]: overriddenChild,
        },
      });

      // Move parent to Anytime with due date
      await useTaskStore.getState().updateTask({
        id: 'parent-30',
        bucket: 'anytime',
        due_date: '2026-10-31',
      });

      const store = useTaskStore.getState().tasksById;
      expect(store['parent-30'].bucket).toBe('anytime');
      expect(store['parent-30'].due_date).toBe('2026-10-31');

      // Normal child inherited both
      expect(store['child-normal'].bucket).toBe('anytime');
      expect(store['child-normal'].due_date).toBe('2026-10-31');

      // Overridden child preserved its custom bucket and due_date!
      expect(store['child-override'].bucket).toBe('someday');
      expect(store['child-override'].due_date).toBe('2026-12-25');
    });

    it('setBucket cascades to subtasks while preserving subtask overrides', async () => {
      const parent = createMockTask({ id: 'p-bucket', bucket: null });
      const child1 = createMockTask({ id: 'c-bucket-1', parent_task_id: 'p-bucket', bucket: null });
      const child2 = createMockTask({ id: 'c-bucket-2', parent_task_id: 'p-bucket', bucket: 'someday' });

      useTaskStore.setState({
        tasksById: {
          [parent.id]: parent,
          [child1.id]: child1,
          [child2.id]: child2,
        },
      });

      await useTaskStore.getState().setBucket('p-bucket', 'anytime');

      const store = useTaskStore.getState().tasksById;
      expect(store['p-bucket'].bucket).toBe('anytime');
      expect(store['c-bucket-1'].bucket).toBe('anytime');
      expect(store['c-bucket-2'].bucket).toBe('someday'); // preserved!
    });
  });
});

