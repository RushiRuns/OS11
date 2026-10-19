import { describe, it, expect, vi, beforeEach } from 'vitest';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';

if (typeof (globalThis as any).window === 'undefined') {
  (globalThis as any).window = {};
}

import { AreaView } from '../../src/renderer/features/areas/AreaView.js';
import { useAreaStore } from '../../src/renderer/stores/areaStore.js';
import { useProjectStore } from '../../src/renderer/stores/projectStore.js';
import { useTaskStore } from '../../src/renderer/stores/taskStore.js';
import { useAppStore } from '../../src/renderer/stores/app-store.js';
import type { Area, Project, Task } from '../../src/shared/types/index.js';

const { mockArea, mockProject, mockTasks } = vi.hoisted(() => {
  const mockArea: any = {
    id: 'area-work',
    name: 'Work',
    icon: '💼',
    color: '#1b88ff',
    sort_order: 1,
    created_at: '2026-01-01T00:00:00.000Z',
    updated_at: '2026-01-01T00:00:00.000Z',
    created_by_device: 'dev-1',
  };

  const mockProject: any = {
    id: 'proj-1',
    name: 'Website Redesign',
    description: 'Q4 Redesign project',
    area_id: 'area-work',
    icon: '🚀',
    color: '#1b88ff',
    sort_order: 1,
    status: 'active',
    created_at: '2026-01-01T00:00:00.000Z',
    updated_at: '2026-01-01T00:00:00.000Z',
    created_by_device: 'dev-1',
  };

  const mockTasks: Record<string, any> = {
    'task-loose-1': {
      id: 'task-loose-1',
      title: 'Parent loose task',
      is_completed: 0,
      is_trashed: 0,
      area_id: 'area-work',
      project_id: null,
      parent_task_id: null,
      sort_order: 1,
      priority: 1,
      bucket: null,
      list_id: 'default',
      all_day: 0,
      pomodoro_count: 0,
      is_habit: 0,
      is_starred: 0,
      created_at: '2026-01-01T00:00:00.000Z',
      updated_at: '2026-01-01T00:00:00.000Z',
      created_by_device: 'dev-1',
    },
    'task-sub-1': {
      id: 'task-sub-1',
      title: 'Child subtask of loose task',
      is_completed: 0,
      is_trashed: 0,
      area_id: 'area-work',
      project_id: null,
      parent_task_id: 'task-loose-1',
      sort_order: 1,
      priority: 0,
      bucket: null,
      list_id: 'default',
      all_day: 0,
      pomodoro_count: 0,
      is_habit: 0,
      is_starred: 0,
      created_at: '2026-01-01T00:00:00.000Z',
      updated_at: '2026-01-01T00:00:00.000Z',
      created_by_device: 'dev-1',
    },
    'task-proj-1': {
      id: 'task-proj-1',
      title: 'Project task 1',
      is_completed: 1,
      is_trashed: 0,
      area_id: 'area-work',
      project_id: 'proj-1',
      parent_task_id: null,
      sort_order: 1,
      priority: 0,
      bucket: null,
      list_id: 'default',
      all_day: 0,
      pomodoro_count: 0,
      is_habit: 0,
      is_starred: 0,
      created_at: '2026-01-01T00:00:00.000Z',
      updated_at: '2026-01-01T00:00:00.000Z',
      created_by_device: 'dev-1',
    },
  };

  return { mockArea, mockProject, mockTasks };
});

vi.mock('../../src/renderer/stores/areaStore.js', async () => {
  const actual = await vi.importActual<any>('../../src/renderer/stores/areaStore.js');
  return {
    ...actual,
    useArea: (id?: string | null) => (id === 'area-work' ? mockArea : undefined),
  };
});

vi.mock('../../src/renderer/stores/projectStore.js', async () => {
  const actual = await vi.importActual<any>('../../src/renderer/stores/projectStore.js');
  const projectState = {
    projectsById: { 'proj-1': mockProject },
    selectedProjectId: null,
    setSelectedProjectId: vi.fn(),
    createProject: vi.fn(),
  };
  const projectStoreMock = (selector?: any) =>
    typeof selector === 'function' ? selector(projectState) : projectState;
  projectStoreMock.getState = () => projectState;
  projectStoreMock.setState = vi.fn();
  return {
    ...actual,
    useProjectStore: projectStoreMock,
  };
});

vi.mock('../../src/renderer/stores/taskStore.js', async () => {
  const actual = await vi.importActual<any>('../../src/renderer/stores/taskStore.js');
  const taskStoreMock = () => ({
    tasksById: mockTasks,
    toggleComplete: vi.fn(),
    toggleStar: vi.fn(),
    updateTask: vi.fn(),
    deleteTask: vi.fn(),
    duplicateTask: vi.fn(),
  });
  taskStoreMock.getState = () => ({
    tasksById: mockTasks,
  });
  taskStoreMock.setState = vi.fn();
  return {
    ...actual,
    useTaskStore: taskStoreMock,
    useTasksByArea: (areaId: string) =>
      Object.values(mockTasks).filter(
        (t) => t.area_id === areaId && !t.project_id && t.is_trashed === 0 && t.parent_task_id === null
      ),
  };
});

describe('AreaView Design System & Component Integration', () => {

  beforeEach(() => {
    vi.clearAllMocks();
    useAreaStore.setState({
      areasById: { [mockArea.id]: mockArea },
      orderedAreaIds: [mockArea.id],
    });
    (useAreaStore as any).getInitialState = useAreaStore.getState;

    useProjectStore.setState({
      projectsById: { [mockProject.id]: mockProject },
      selectedProjectId: null,
    });
    (useProjectStore as any).getInitialState = useProjectStore.getState;

    useTaskStore.setState({
      tasksById: { ...mockTasks },
    });
    (useTaskStore as any).getInitialState = useTaskStore.getState;

    useAppStore.setState({
      activeListId: 'area:area-work',
    });
    (useAppStore as any).getInitialState = useAppStore.getState;
  });

  it('renders Area not found with EmptyState component when area does not exist', () => {
    const html = renderToStaticMarkup(
      React.createElement(AreaView, { areaId: 'non-existent' })
    );
    expect(html).toContain('Area not found');
    expect(html).toContain('The requested area could not be found.');
  });

  it('renders Area header with icon, title, and count badge without calling tasks "loose"', () => {
    const html = renderToStaticMarkup(
      React.createElement(AreaView, { areaId: 'area-work' })
    );
    expect(html).toContain('💼');
    expect(html).toContain('Work');
    expect(html).toContain('1 task · 1 project');
  });

  it('does NOT render a section heading named "Loose Tasks" or "Loose tasks"', () => {
    const html = renderToStaticMarkup(
      React.createElement(AreaView, { areaId: 'area-work' })
    );
    expect(html).not.toContain('Loose Tasks');
    expect(html).not.toContain('Loose tasks');
  });

  it('renders project card with ProgressBar component and accessible attributes', () => {
    const html = renderToStaticMarkup(
      React.createElement(AreaView, { areaId: 'area-work' })
    );
    expect(html).toContain('Website Redesign');
    expect(html).toContain('Q4 Redesign project');
    // Design system ProgressBar renders role="progressbar" with aria values
    expect(html).toContain('role="progressbar"');
    expect(html).toContain('aria-valuenow="100"');
    expect(html).toContain('1/1 (100%)');
  });

  it('renders hierarchical subtask tree beneath parent loose task', () => {
    const html = renderToStaticMarkup(
      React.createElement(AreaView, { areaId: 'area-work' })
    );
    expect(html).toContain('Parent loose task');
    expect(html).toContain('Child subtask of loose task');
  });

  it('preserves InlineTaskCreator with defaultAreaId for loose task creation', () => {
    const html = renderToStaticMarkup(
      React.createElement(AreaView, { areaId: 'area-work' })
    );
    expect(html).toContain('aria-label="New task trigger"');
  });

  it('renders Projects section below tasks with + Create Project card button', () => {
    const html = renderToStaticMarkup(
      React.createElement(AreaView, { areaId: 'area-work' })
    );
    expect(html).toContain('Projects');
    expect(html).toContain('Create Project');
    // Verifies no hardcoded inline font-size on the create project button
    expect(html).not.toContain('font-size:20px');
  });
});
