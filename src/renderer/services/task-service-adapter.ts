import { IPC } from '@shared/ipc-channels.js';
import type { Task, CreateTaskPayload, UpdateTaskPayload } from '@shared/types/task.js';
import { invoke } from './ipc.js';

export const taskServiceAdapter = {
  getAll(): Promise<Task[]> {
    return invoke<Task[]>(IPC.TASKS.GET_ALL);
  },

  getById(id: string): Promise<Task> {
    return invoke<Task>(IPC.TASKS.GET_BY_ID, id);
  },

  getByList(listId: string, offset = 0, limit = 50): Promise<Task[]> {
    return invoke<Task[]>(IPC.TASKS.GET_BY_LIST, { listId, offset, limit });
  },

  create(payload: CreateTaskPayload): Promise<Task> {
    return invoke<Task>(IPC.TASKS.CREATE, payload);
  },

  update(payload: UpdateTaskPayload): Promise<Task & { cascadedTasks?: Task[] }> {
    return invoke<Task & { cascadedTasks?: Task[] }>(IPC.TASKS.UPDATE, payload);
  },

  toggleComplete(id: string): Promise<Task & { cascadedTasks?: Task[] }> {
    return invoke<Task & { cascadedTasks?: Task[] }>(IPC.TASKS.TOGGLE_COMPLETE, id);
  },

  complete(id: string, options?: { skipRecurrence?: boolean }): Promise<Task & { cascadedTasks?: Task[] }> {
    return invoke<Task & { cascadedTasks?: Task[] }>(IPC.TASKS.COMPLETE, { id, skipRecurrence: options?.skipRecurrence });
  },

  star(id: string): Promise<Task> {
    return invoke<Task>(IPC.TASKS.STAR, id);
  },

  unstar(id: string): Promise<Task> {
    return invoke<Task>(IPC.TASKS.UNSTAR, id);
  },

  restore(id: string): Promise<Task> {
    return invoke<Task>(IPC.TASKS.RESTORE, id);
  },

  duplicate(id: string): Promise<Task> {
    return invoke<Task>(IPC.TASKS.DUPLICATE, id);
  },

  makeSubtask(id: string, parentId: string): Promise<Task> {
    return invoke<Task>(IPC.TASKS.MAKE_SUBTASK, { id, parentId });
  },

  promoteSubtask(id: string): Promise<Task> {
    return invoke<Task>(IPC.TASKS.PROMOTE_SUBTASK, id);
  },

  getSubtasks(parentId: string): Promise<Task[]> {
    return invoke<Task[]>(IPC.TASKS.GET_SUBTASKS, parentId);
  },

  delete(id: string): Promise<boolean> {
    return invoke<boolean>(IPC.TASKS.DELETE, id);
  },

  reorder(id: string, sortOrder: number): Promise<Task> {
    return invoke<Task>(IPC.TASKS.REORDER, { id, sortOrder });
  },

  batchUpdate(updates: UpdateTaskPayload[]): Promise<Task[]> {
    return invoke<Task[]>(IPC.TASKS.BATCH_UPDATE, updates);
  },

  getMyDay(date?: string): Promise<Task[]> {
    return invoke<Task[]>(IPC.TASKS.GET_MY_DAY, date);
  },

  getImportant(): Promise<Task[]> {
    return invoke<Task[]>(IPC.TASKS.GET_IMPORTANT);
  },

  getPlanned(): Promise<Task[]> {
    return invoke<Task[]>(IPC.TASKS.GET_PLANNED);
  },

  getCompleted(): Promise<Task[]> {
    return invoke<Task[]>(IPC.TASKS.GET_COMPLETED);
  },

  addToMyDay(id: string, date?: string): Promise<Task> {
    return invoke<Task>(IPC.TASKS.ADD_TO_MY_DAY, { id, date });
  },

  removeFromMyDay(id: string): Promise<Task> {
    return invoke<Task>(IPC.TASKS.REMOVE_FROM_MY_DAY, id);
  },

  setTimeBlock(id: string, startMin: number, durationMin: number): Promise<Task> {
    return invoke<Task>(IPC.TASKS.SET_TIME_BLOCK, { id, startMin, durationMin });
  },

  clearTimeBlock(id: string): Promise<Task> {
    return invoke<Task>(IPC.TASKS.CLEAR_TIME_BLOCK, { id });
  },

  rolloverToToday(ids: string[], today?: string): Promise<Task[]> {
    return invoke<Task[]>(IPC.TASKS.ROLLOVER_TO_TODAY, { ids, today });
  },

  setBucket(payload: { taskId: string; bucket: 'anytime' | 'someday' | null }): Promise<{ task: Task; changeReport: any }> {
    return invoke(IPC.TASKS.SET_BUCKET, payload);
  },

  clearBucket(taskId: string): Promise<{ task: Task; changeReport: any }> {
    return invoke(IPC.TASKS.CLEAR_BUCKET, taskId);
  },

  setDate(payload: { taskId: string; dueDate: string | null; dueTime?: string | null; allDay?: boolean; recurrenceRule?: string | null }): Promise<{ task: Task; changeReport: any }> {
    return invoke(IPC.TASKS.SET_DATE, payload);
  },

  clearDate(taskId: string): Promise<{ task: Task; changeReport: any }> {
    return invoke(IPC.TASKS.CLEAR_DATE, taskId);
  },

  setWaiting(payload: { taskId: string; waitingOn: string; followUpDate?: string | null }): Promise<{ task: Task; changeReport: any }> {
    return invoke(IPC.TASKS.SET_WAITING, payload);
  },

  clearWaiting(taskId: string): Promise<{ task: Task; changeReport: any }> {
    return invoke(IPC.TASKS.CLEAR_WAITING, taskId);
  },

  restoreSchedulingState(taskId: string, state: any): Promise<{ task: Task; changeReport: any }> {
    return invoke(IPC.TASKS.RESTORE_SCHEDULING_STATE, { taskId, state });
  },
};

export default taskServiceAdapter;
