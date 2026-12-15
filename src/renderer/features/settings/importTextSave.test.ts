import { describe, it, expect } from 'vitest';
import { readImportText } from '@shared/utils/import-text-reader.js';
import type { CreateTaskPayload } from '@shared/types/task.js';
import { destinationFields, saveImportDrafts, type SaveDeps } from './importTextSave.js';

const TODAY = '2026-12-15';
const INBOX = { kind: 'inbox' } as const;

function allLines(drafts: ReturnType<typeof readImportText>['tasks']): Set<number> {
  const lines = new Set<number>();
  for (const d of drafts) {
    lines.add(d.line);
    for (const s of d.subtasks) lines.add(s.line);
  }
  return lines;
}

function fakeDeps(options: { failOnTitle?: string; existingTags?: SaveDeps['existingTags'] } = {}) {
  const created: (CreateTaskPayload & { id: string })[] = [];
  const tagsCreated: string[] = [];
  const attached: { taskId: string; tagId: string }[] = [];
  const deps: SaveDeps = {
    existingTags: options.existingTags ?? [],
    createTask: async (payload) => {
      if (options.failOnTitle && payload.title === options.failOnTitle) {
        throw new Error('database is locked');
      }
      const task = { ...payload, id: `task-${created.length + 1}` };
      created.push(task);
      return { id: task.id };
    },
    createTag: async (name) => {
      tagsCreated.push(name);
      return { id: `tag-${tagsCreated.length}` };
    },
    addTagToTask: async (taskId, tagId) => {
      attached.push({ taskId, tagId });
    },
  };
  return { deps, created, tagsCreated, attached };
}

describe('destinationFields', () => {
  it('files a task in the Inbox, an area or a project', () => {
    expect(destinationFields({ kind: 'inbox' })).toEqual({
      list_id: 'list_inbox',
      project_id: null,
      area_id: null,
    });
    expect(destinationFields({ kind: 'area', id: 'a1' })).toEqual({
      project_id: null,
      area_id: 'a1',
    });
    expect(destinationFields({ kind: 'project', id: 'p1' })).toEqual({
      list_id: 'p1',
      project_id: 'p1',
      area_id: null,
    });
  });
});

describe('saveImportDrafts', () => {
  it('creates tasks in order with rising sort_order', async () => {
    const { tasks } = readImportText('- one\n- two\n- three', TODAY);
    const { deps, created } = fakeDeps();
    const result = await saveImportDrafts(
      tasks,
      INBOX,
      { ticked: allLines(tasks), alreadySaved: new Map() },
      deps,
      1000
    );
    expect(result.failure).toBeNull();
    expect(created.map((t) => t.title)).toEqual(['one', 'two', 'three']);
    expect(created.map((t) => t.sort_order)).toEqual([1000, 1001, 1002]);
    expect(created.every((t) => t.list_id === 'list_inbox')).toBe(true);
  });

  it('creates a parent first, then its subtasks under it', async () => {
    const { tasks } = readImportText('- Parent\n  - Sub one\n  - Sub two', TODAY);
    const { deps, created } = fakeDeps();
    await saveImportDrafts(tasks, INBOX, { ticked: allLines(tasks), alreadySaved: new Map() }, deps, 0);
    expect(created.map((t) => t.title)).toEqual(['Parent', 'Sub one', 'Sub two']);
    expect(created[0].parent_task_id).toBeUndefined();
    expect(created[1].parent_task_id).toBe(created[0].id);
    expect(created[2].parent_task_id).toBe(created[0].id);
  });

  it('creates a ticked subtask of an unticked task as a normal task', async () => {
    const { tasks } = readImportText('- Parent\n  - Sub', TODAY);
    const { deps, created } = fakeDeps();
    await saveImportDrafts(
      tasks,
      INBOX,
      { ticked: new Set([tasks[0].subtasks[0].line]), alreadySaved: new Map() },
      deps,
      0
    );
    expect(created.map((t) => t.title)).toEqual(['Sub']);
    expect(created[0].parent_task_id).toBeUndefined();
  });

  it('reuses an existing tag, ignoring letter case', async () => {
    const { tasks } = readImportText('- a #Work', TODAY);
    const { deps, tagsCreated, attached } = fakeDeps({ existingTags: [{ id: 'tag-old', name: 'work' }] });
    await saveImportDrafts(tasks, INBOX, { ticked: allLines(tasks), alreadySaved: new Map() }, deps, 0);
    expect(tagsCreated).toEqual([]);
    expect(attached).toEqual([{ taskId: 'task-1', tagId: 'tag-old' }]);
  });

  it('creates a new tag once, even when two tasks use it', async () => {
    const { tasks } = readImportText('- a #fresh\n- b #Fresh', TODAY);
    const { deps, tagsCreated, attached } = fakeDeps();
    await saveImportDrafts(tasks, INBOX, { ticked: allLines(tasks), alreadySaved: new Map() }, deps, 0);
    expect(tagsCreated).toEqual(['fresh']);
    expect(attached).toHaveLength(2);
    expect(attached[0].tagId).toBe(attached[1].tagId);
  });

  it('does not create a task that was already saved', async () => {
    const { tasks } = readImportText('- one\n- two', TODAY);
    const { deps, created } = fakeDeps();
    await saveImportDrafts(
      tasks,
      INBOX,
      { ticked: allLines(tasks), alreadySaved: new Map([[tasks[0].line, 'old-1']]) },
      deps,
      0
    );
    expect(created.map((t) => t.title)).toEqual(['two']);
  });

  it('puts a new subtask under a parent saved by an earlier try', async () => {
    const { tasks } = readImportText('- Parent\n  - Sub', TODAY);
    const { deps, created } = fakeDeps();
    await saveImportDrafts(
      tasks,
      INBOX,
      { ticked: allLines(tasks), alreadySaved: new Map([[tasks[0].line, 'old-1']]) },
      deps,
      0
    );
    expect(created.map((t) => t.title)).toEqual(['Sub']);
    expect(created[0].parent_task_id).toBe('old-1');
  });

  it('stops at the first error and says where', async () => {
    const { tasks } = readImportText('- one\n- two\n- three\n- four', TODAY);
    const { deps, created } = fakeDeps({ failOnTitle: 'three' });
    const result = await saveImportDrafts(
      tasks,
      INBOX,
      { ticked: allLines(tasks), alreadySaved: new Map() },
      deps,
      0
    );
    expect(result.saved.map((s) => s.line)).toEqual([1, 2]);
    expect(result.failure).toEqual({ line: 3, message: 'database is locked' });
    expect(created.map((t) => t.title)).toEqual(['one', 'two']);
  });

  it('passes the note, priority and due date, and null when there is no note', async () => {
    const { tasks } = readImportText(
      '- Report !high @tomorrow :use the template:\n- Plain',
      TODAY
    );
    const { deps, created } = fakeDeps();
    await saveImportDrafts(tasks, INBOX, { ticked: allLines(tasks), alreadySaved: new Map() }, deps, 0);
    expect(created[0]).toMatchObject({
      title: 'Report',
      notes: 'use the template',
      priority: 3,
      due_date: '2026-12-16',
    });
    expect(created[1]).toMatchObject({ title: 'Plain', notes: null, priority: 0, due_date: null });
  });
});
