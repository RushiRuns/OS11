import { describe, it, expect, beforeEach, vi } from 'vitest';
import { IPC } from '../../src/shared/ipc-channels.js';
import type { Milestone, Section } from '../../src/shared/types/index.js';

const { invokeMock } = vi.hoisted(() => ({ invokeMock: vi.fn() }));
vi.mock('../../src/renderer/services/ipc.js', () => ({
  ipc: { invoke: invokeMock, on: vi.fn(() => () => undefined) },
  invoke: invokeMock,
  invokeRaw: vi.fn(),
  on: vi.fn(() => () => undefined),
}));

import { reloadAfterSync } from '../../src/renderer/services/sync-refresh.js';
import { useAreaStore } from '../../src/renderer/stores/areaStore.js';
import { useAttachmentStore } from '../../src/renderer/stores/attachmentStore.js';
import { useCountsStore } from '../../src/renderer/stores/countsStore.js';
import { useListStore } from '../../src/renderer/stores/listStore.js';
import { useProjectStore } from '../../src/renderer/stores/projectStore.js';
import { useTagStore } from '../../src/renderer/stores/tagStore.js';
import { useTaskStore } from '../../src/renderer/stores/taskStore.js';

const section = (id: string, project_id: string): Section => ({ id, project_id, name: id, sort_order: 0, is_collapsed: 0, created_at: '', updated_at: '', created_by_device: 'x' }) as unknown as Section;
const milestone = (id: string, project_id: string): Milestone => ({ id, project_id, title: id, due_date: null, is_completed: 0, sort_order: 0, created_at: '', updated_at: '', created_by_device: 'x' }) as unknown as Milestone;

describe("Reading everything again after the phone's changes arrived", () => {
  const loaders = {
    tasks: vi.fn(async () => undefined),
    lists: vi.fn(async () => undefined),
    projects: vi.fn(async () => undefined),
    areas: vi.fn(async () => undefined),
    tags: vi.fn(async () => undefined),
    counts: vi.fn(async () => undefined),
    attachments: vi.fn(async () => undefined),
    dependencies: vi.fn(async () => undefined),
  };

  beforeEach(() => {
    vi.clearAllMocks();
    useTaskStore.setState({ loadTasks: loaders.tasks });
    useListStore.setState({ loadLists: loaders.lists });
    useProjectStore.setState({
      loadProjects: loaders.projects,
      loadDependencies: loaders.dependencies,
      selectedProjectId: 'p1',
      sectionsById: { s1: section('s1', 'p1'), 'gone-on-phone': section('gone-on-phone', 'p1'), other: section('other', 'p2') },
      milestonesById: { m1: milestone('m1', 'p1'), 'gone-too': milestone('gone-too', 'p1') },
    });
    useAreaStore.setState({ loadAreas: loaders.areas });
    useTagStore.setState({ loadTags: loaders.tags });
    useCountsStore.setState({ loadCounts: loaders.counts });
    useAttachmentStore.setState({ loadCounts: loaders.attachments });
    invokeMock.mockImplementation(async (channel: string, projectId: string) => {
      if (channel === IPC.SECTIONS.GET_ALL) return projectId === 'p1' ? [section('s1', 'p1'), section('new-from-phone', 'p1')] : [section('other', 'p2')];
      if (channel === IPC.MILESTONES.GET_ALL) return projectId === 'p1' ? [milestone('m1', 'p1')] : [];
      return [];
    });
  });

  it('makes every store that holds a copy read it again', async () => {
    await reloadAfterSync();
    for (const [name, loader] of Object.entries(loaders)) expect(loader, `${name} was read again`).toHaveBeenCalledTimes(1);
  });

  it('replaces the sections and milestones of the projects in memory, so one the phone deleted disappears and a new one shows', async () => {
    await reloadAfterSync();
    const { sectionsById, milestonesById } = useProjectStore.getState();
    expect(Object.keys(sectionsById).sort()).toEqual(['new-from-phone', 'other', 's1']);
    expect(Object.keys(milestonesById)).toEqual(['m1']);
  });

  it('leaves the other projects as they are when asking for them fails, and does not stop at the first failure', async () => {
    invokeMock.mockImplementation(async (channel: string, projectId: string) => {
      if (projectId === 'p2') throw new Error('database busy');
      return channel === IPC.SECTIONS.GET_ALL ? [section('s1', 'p1')] : [];
    });
    loaders.areas.mockRejectedValueOnce(new Error('nope'));
    await expect(reloadAfterSync()).resolves.toBeUndefined();
    const { sectionsById } = useProjectStore.getState();
    expect(sectionsById.other).toBeDefined(); // p2 could not be read: what was there stays
    expect(sectionsById['gone-on-phone']).toBeUndefined(); // p1 could: it was replaced
    expect(loaders.tags).toHaveBeenCalled();
  });
});
