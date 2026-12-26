import { TaskRepository } from '../../repositories/TaskRepository.js';
import { ProjectRepository } from '../../repositories/ProjectRepository.js';
import { IdentityRepository } from '../../repositories/IdentityRepository.js';
import { ReminderRepository } from '../../repositories/ReminderRepository.js';
import { SettingsRepository } from '../../repositories/SettingsRepository.js';
import { TagRepository } from '../../repositories/TagRepository.js';
import { TaskHistoryRepository } from '../../repositories/TaskHistoryRepository.js';
import { CustomGroupRepository } from '../../repositories/CustomGroupRepository.js';
import { validateCreate, validateUpdate, ValidationError } from '../../domain/task-validation.js';
import { validateTimeBlock, findOverlap } from '../../domain/timeBlock.js';
import {
  mirrorBlockIntoDue,
  mirrorClearedBlockIntoDue,
  mirrorDueIntoBlock,
  placeTodaysCalendarTasks,
} from './timeBlockSync.js';
import { getEffectiveToday, toISODateOnly } from '../../../shared/utils/date.js';
import { calculateNextOccurrence } from '../../../shared/utils/recurrence.js';
import { recurringOccurrenceId } from '../../sync/ids.js';
import { wouldCreateCycle } from '../../domain/dependency-check.js';
import { workerManager } from '../worker-manager.js';
import { AttachmentService } from '../attachment/AttachmentService.js';
import type { Task, CreateTaskPayload, UpdateTaskPayload, TaskHistoryRecord } from '@shared/types/index.js';
import type Database from 'better-sqlite3';
import DOMPurify from 'dompurify';

function sanitizeHtml(html: string): string {
  if (!html) return '';
  try {
    const purify = DOMPurify as unknown as { sanitize?: (s: string) => string };
    if (typeof purify.sanitize === 'function') {
      return purify.sanitize(html);
    }
  } catch {
    // Fallback in Node main process if window is unavailable
  }
  return html
    .replace(/<script\b[^<]*(?:(?!<\/script>)<[^<]*)*<\/script>/gi, '')
    .replace(/<iframe\b[^<]*(?:(?!<\/iframe>)<[^<]*)*<\/iframe>/gi, '')
    .replace(/on\w+="[^"]*"/gi, '')
    .replace(/on\w+='[^']*'/gi, '')
    .replace(/javascript:[^"']*/gi, '');
}

export class TaskService {
  private taskRepo: TaskRepository;
  private projectRepo: ProjectRepository;
  private identityRepo: IdentityRepository;
  private reminderRepo: ReminderRepository;
  private settingsRepo: SettingsRepository;
  private tagRepo: TagRepository;
  private historyRepo: TaskHistoryRepository;
  private customGroupRepo: CustomGroupRepository;
  private attachmentService?: AttachmentService;

  constructor(
    taskRepo?: TaskRepository,
    identityRepo?: IdentityRepository,
    reminderRepo?: ReminderRepository,
    settingsRepo?: SettingsRepository,
    tagRepo?: TagRepository,
    historyRepo?: TaskHistoryRepository,
    attachmentService?: AttachmentService,
    projectRepo?: ProjectRepository,
    customGroupRepo?: CustomGroupRepository
  ) {
    this.taskRepo = taskRepo ?? new TaskRepository();
    this.projectRepo = projectRepo ?? new ProjectRepository();
    this.identityRepo = identityRepo ?? new IdentityRepository();
    this.reminderRepo = reminderRepo ?? new ReminderRepository();
    this.settingsRepo = settingsRepo ?? new SettingsRepository();
    this.tagRepo = tagRepo ?? new TagRepository();
    const customDb = (this.taskRepo as unknown as { customDb?: Database.Database }).customDb;
    this.historyRepo = historyRepo ?? new TaskHistoryRepository(customDb);
    this.customGroupRepo = customGroupRepo ?? new CustomGroupRepository(customDb);
    this.attachmentService = attachmentService;
  }

  public getAll(): Task[] {
    return this.taskRepo.getAll();
  }

  public getById(id: string): Task {
    const task = this.taskRepo.getById(id);
    if (!task) {
      throw new ValidationError(`Task with id "${id}" not found.`);
    }
    return task;
  }

  public getByListId(listId: string, offset = 0, limit = 50): Task[] {
    return this.taskRepo.getByListId(listId, offset, limit);
  }

  public getFirst50(listId?: string): Task[] {
    return this.taskRepo.getFirst50(listId);
  }

  public getMyDay(date?: string): Task[] {
    const targetDate = date ?? toISODateOnly();
    return this.taskRepo.getMyDay(targetDate);
  }

  public getImportant(): Task[] {
    return this.taskRepo.getImportant();
  }

  public getPlanned(): Task[] {
    return this.taskRepo.getPlanned();
  }

  public getCompleted(): Task[] {
    return this.taskRepo.getCompleted();
  }

  public getTrashed(): Task[] {
    return this.taskRepo.getTrashed();
  }

  public getSubtasks(parentId: string): Task[] {
    return this.taskRepo.getSubtasks(parentId);
  }

  public getByAreaId(areaId: string): Task[] {
    return this.taskRepo.getByAreaId(areaId);
  }

  public getInbox(): Task[] {
    return this.taskRepo.getInbox();
  }

  public create(payload: CreateTaskPayload): Task {
    validateCreate(payload);

    let area_id = payload.area_id ?? null;
    if (payload.project_id && !area_id) {
      try {
        const proj = this.projectRepo.getById(payload.project_id);
        if (proj?.area_id) {
          area_id = proj.area_id;
        }
      } catch {
        // fallback
      }
    }

    const identity = this.identityRepo.get();
    const sanitizedNotes = payload.notes ? sanitizeHtml(payload.notes) : null;

    const task = this.taskRepo.create({
      ...payload,
      area_id,
      notes: sanitizedNotes,
      assignee_device_id: identity.id,
    });

    // Auto-tag rules: if project_id, area_id, or list_id is assigned, check settings 'auto_tag_rules'
    const targetContainer = task.project_id || task.area_id || task.list_id;
    if (targetContainer) {
      try {
        const rules = this.settingsRepo.get<Record<string, string[]>>('auto_tag_rules');
        if (rules && rules[targetContainer] && Array.isArray(rules[targetContainer])) {
          for (const tagId of rules[targetContainer]) {
            this.tagRepo.addTagToTask(task.id, tagId);
          }
        }
      } catch {
        // Auto-tag rule application is non-blocking
      }
    }

    // Set custom section value if provided (in same create transaction flow)
    if (payload.customValue?.groupId && payload.customValue?.sectionId) {
      try {
        this.customGroupRepo.setValue(
          task.id,
          payload.customValue.groupId,
          payload.customValue.sectionId,
          task.created_at
        );
      } catch (customErr) {
        console.warn('[TaskService] Failed to set initial custom value on task create:', customErr);
      }
    }

    // Notify worker thread to index in background
    workerManager.send('INDEX_TASK', { id: task.id, title: task.title, notes: task.notes }).catch(() => {
      // Background indexing is best-effort; database triggers already sync FTS5
    });

    return task;
  }

  public update(idOrPayload: string | UpdateTaskPayload, fields?: UpdateTaskPayload): Task {
    const id = typeof idOrPayload === 'string' ? idOrPayload : idOrPayload.id;
    const actualFields = (typeof idOrPayload === 'string' ? fields : idOrPayload) ?? { id };

    validateUpdate({ ...actualFields, id });

    if (actualFields.project_id !== undefined && actualFields.project_id !== null && !actualFields.area_id) {
      try {
        const proj = this.projectRepo.getById(actualFields.project_id);
        if (proj?.area_id) {
          actualFields.area_id = proj.area_id;
        }
      } catch {
        // fallback
      }
    }

    if (actualFields.notes) {
      actualFields.notes = sanitizeHtml(actualFields.notes);
    }

    const existing = this.taskRepo.getById(id);

    // Auto-detach individual subtask if moving to a different container than its parent
    if (existing?.parent_task_id && actualFields.parent_task_id === undefined) {
      const parent = this.taskRepo.getById(existing.parent_task_id);
      if (parent) {
        const targetProjectId = actualFields.project_id !== undefined ? actualFields.project_id : existing.project_id;
        const targetAreaId = actualFields.area_id !== undefined ? actualFields.area_id : existing.area_id;
        const targetListId = actualFields.list_id !== undefined ? actualFields.list_id : existing.list_id;

        const containerChanged =
          (actualFields.project_id !== undefined && targetProjectId !== parent.project_id) ||
          (actualFields.area_id !== undefined && targetAreaId !== parent.area_id) ||
          (actualFields.list_id !== undefined && targetListId !== parent.list_id);

        if (containerChanged) {
          actualFields.parent_task_id = null;
        }
      }
    }

    if (existing) {
      const diffs: Record<string, { from: unknown; to: unknown }> = {};
      for (const [key, value] of Object.entries(actualFields)) {
        if (key === 'id' || key === 'updated_at') continue;
        const oldVal = (existing as unknown as Record<string, unknown>)[key];
        if (
          oldVal !== value &&
          !(oldVal === null && (value === undefined || value === '')) &&
          !(oldVal === undefined && value === null)
        ) {
          diffs[key] = { from: oldVal ?? null, to: value ?? null };
        }
      }
      if (Object.keys(diffs).length > 0) {
        try {
          this.historyRepo.record(id, diffs);
        } catch {
          // History recording is best-effort
        }
      }
    }

    let updated = this.taskRepo.update(id, actualFields);

    // A changed day, time or length on the calendar moves the task's block in the scheduler
    const touchesCalendarSlot =
      actualFields.due_date !== undefined ||
      actualFields.due_time !== undefined ||
      actualFields.all_day !== undefined ||
      actualFields.estimated_minutes !== undefined;
    if (touchesCalendarSlot) {
      updated = mirrorDueIntoBlock(this.taskRepo, id, existing ?? null);
    }

    // If container, bucket, or scheduling was modified on this task, cascade to all child subtasks recursively
    const shouldCascade =
      actualFields.project_id !== undefined ||
      actualFields.area_id !== undefined ||
      actualFields.list_id !== undefined ||
      actualFields.bucket !== undefined ||
      actualFields.my_day_date !== undefined ||
      actualFields.due_date !== undefined;

    let cascadedTasks: Task[] = [];
    if (shouldCascade) {
      cascadedTasks = this.cascadeToSubtasks(id, updated, existing);
    }
    (updated as any).cascadedTasks = cascadedTasks;

    // Notify worker thread to update index
    workerManager.send('INDEX_TASK', { id: updated.id, title: updated.title, notes: updated.notes }).catch(() => {
      // Best-effort notification
    });

    return updated;
  }

  private cascadeToSubtasks(parentId: string, parentUpdated: Task, oldParent: Task | null): Task[] {
    const subtasks = this.taskRepo.getSubtasks(parentId);
    const allCascaded: Task[] = [];

    for (const sub of subtasks) {
      const subUpdates: Partial<Task> = {};

      // 1. Container fields always cascade
      if (parentUpdated.project_id !== undefined) subUpdates.project_id = parentUpdated.project_id;
      if (parentUpdated.area_id !== undefined) subUpdates.area_id = parentUpdated.area_id;
      if (parentUpdated.list_id !== undefined) subUpdates.list_id = parentUpdated.list_id;

      // 2. Bucket cascades unless subtask has an explicit custom override
      if (parentUpdated.bucket !== undefined) {
        const hadOverride = Boolean(sub.bucket && oldParent && sub.bucket !== oldParent.bucket);
        if (!hadOverride) {
          subUpdates.bucket = parentUpdated.bucket;
        }
      }

      // 3. My Day cascades
      if (parentUpdated.my_day_date !== undefined) {
        subUpdates.my_day_date = parentUpdated.my_day_date;
      }

      // 4. Due date cascades unless subtask has an explicit custom due date override
      if (parentUpdated.due_date !== undefined) {
        const hadDateOverride = Boolean(sub.due_date && oldParent && sub.due_date !== oldParent.due_date);
        if (!hadDateOverride) {
          subUpdates.due_date = parentUpdated.due_date;
          if (parentUpdated.due_time !== undefined) subUpdates.due_time = parentUpdated.due_time;
          if (parentUpdated.all_day !== undefined) subUpdates.all_day = parentUpdated.all_day;
        }
      }

      const updatedSub = this.taskRepo.update(sub.id, subUpdates);
      allCascaded.push(updatedSub);

      const grandChildren = this.cascadeToSubtasks(sub.id, updatedSub, sub);
      allCascaded.push(...grandChildren);
    }

    return allCascaded;
  }


  /** Finishes a task, and with it every open subtask below it. Those come back in `cascadedTasks`. */
  public complete(id: string, options?: { skipRecurrence?: boolean }): Task & { cascadedTasks?: Task[] } {
    const existing = this.getById(id);
    const now = new Date().toISOString();

    this.taskRepo.complete(id, now);

    // Auto-clear waiting fields if setting enabled (default: true)
    const autoClearWaiting = this.settingsRepo.get<boolean>('gtd_auto_clear_waiting_on_complete') !== false;
    if (autoClearWaiting) this.clearWaitingOnComplete(existing);

    const completedTask = this.getById(id);

    // Open subtasks go with their parent. A repeating one gets no next copy: its parent is done.
    const closed = this.taskRepo
      .getAllSubtasksRecursive(id)
      .filter((sub) => sub.is_completed !== 1)
      .map((sub) => {
        this.taskRepo.complete(sub.id, now);
        if (autoClearWaiting) this.clearWaitingOnComplete(sub);
        return this.getById(sub.id);
      });

    // If task has recurrence rule and skipRecurrence is not requested, create next instance automatically
    if (existing.recurrence_rule && !options?.skipRecurrence) {
      const nextDate = calculateNextOccurrence(
        existing.recurrence_rule,
        existing.recurrence_basis,
        existing.due_date,
        new Date()
      );
      if (nextDate) {
        const nextDateStr = nextDate.toISOString().split('T')[0];
        // The id is derived from the completed task and the new due date (SYNC.md, "Recurring tasks"): if the phone
        // completes the same task before the two sync, it makes the same row, so the two creates merge into one.
        // The same rule keeps complete -> undo -> complete from adding a second copy on this device.
        const occurrenceId = recurringOccurrenceId(existing.id, nextDateStr);
        if (!this.taskRepo.getById(occurrenceId)) {
          this.create({
            id: occurrenceId,
            title: existing.title,
            notes: existing.notes,
            area_id: existing.area_id,
            list_id: existing.list_id,
            project_id: existing.project_id,
            section_id: existing.section_id,
            parent_task_id: existing.parent_task_id,
            due_date: nextDateStr,
            due_time: existing.due_time,
            all_day: existing.all_day === 1,
            recurrence_rule: existing.recurrence_rule,
            recurrence_basis: existing.recurrence_basis,
            priority: existing.priority,
            is_starred: existing.is_starred === 1,
            estimated_minutes: existing.estimated_minutes,
          });
        }
      }
    }

    return closed.length > 0 ? { ...completedTask, cascadedTasks: closed } : completedTask;
  }

  private clearWaitingOnComplete(task: Task): void {
    if (!task.waiting_since && !task.waiting_on) return;
    this.taskRepo.updateSchedulingFields(task.id, {
      waiting_on: null,
      waiting_since: null,
      follow_up_date: null,
      follow_up_notified_on: null,
    });
  }

  public uncomplete(id: string): Task {
    this.taskRepo.uncomplete(id);
    return this.getById(id);
  }

  public toggleComplete(id: string, options?: { skipRecurrence?: boolean }): Task {
    const existing = this.getById(id);
    return existing.is_completed === 1 ? this.uncomplete(id) : this.complete(id, options);
  }

  public star(id: string): Task {
    this.taskRepo.star(id);
    return this.getById(id);
  }

  public unstar(id: string): Task {
    this.taskRepo.unstar(id);
    return this.getById(id);
  }

  public trash(id: string): Task {
    const now = new Date().toISOString();
    this.taskRepo.trash(id, now);

    // Cancel all scheduled reminders for this trashed task
    try {
      this.reminderRepo.deleteByTaskId(id);
    } catch {
      // Ignore if no reminders exist
    }

    return this.getById(id);
  }

  public restore(id: string): Task {
    this.taskRepo.restore(id);
    return this.getById(id);
  }

  public delete(id: string): boolean {
    if (this.attachmentService) {
      try {
        this.attachmentService.deleteByTaskId(id);
      } catch {
        // Best-effort attachment file cleanup
      }
    }
    this.taskRepo.permanentDelete(id);
    return true;
  }

  public addToMyDay(id: string, date?: string): Task {
    const targetDate = date ?? toISODateOnly();
    const existing = this.getById(id);
    if (existing.bucket === 'someday') {
      this.taskRepo.updateSchedulingFields(id, { bucket: 'anytime' });
    }
    this.taskRepo.addToMyDay(id, targetDate);
    return this.getById(id);
  }

  public removeFromMyDay(id: string): Task {
    this.taskRepo.removeFromMyDay(id);
    return this.getById(id);
  }

  private getEffectiveTodayDate(): string {
    const settings = this.settingsRepo.getAll();
    const dayStartsAt = typeof settings.day_starts_at === 'string' ? settings.day_starts_at : '08:00';
    return getEffectiveToday(dayStartsAt);
  }

  public scheduleTask(id: string, startMin: number, durationMin: number): Task {
    validateTimeBlock(startMin, durationMin);
    const task = this.getById(id);
    if (task.is_trashed === 1) {
      throw new ValidationError('Cannot schedule a trashed task.');
    }
    const today = this.getEffectiveTodayDate();
    const calendarToday = toISODateOnly();
    if (!task.my_day_date || (task.my_day_date !== today && task.my_day_date !== calendarToday)) {
      throw new ValidationError('Task must be in My Day for today to be scheduled.');
    }
    if (task.my_day_date !== today) {
      this.taskRepo.addToMyDay(id, today);
    }
    if (task.is_completed === 1) {
      throw new ValidationError('Cannot schedule a completed task.');
    }

    const myDayTasks = this.getMyDay(today);
    const occupied = myDayTasks
      .filter(
        (t) =>
          t.id !== id &&
          t.is_trashed === 0 &&
          typeof t.scheduled_start_min === 'number' &&
          typeof t.scheduled_duration_min === 'number'
      )
      .map((t) => ({
        id: t.id,
        start: t.scheduled_start_min!,
        duration: t.scheduled_duration_min!,
      }));

    if (findOverlap(occupied, { start: startMin, duration: durationMin })) {
      throw new ValidationError('Time slot overlaps with another scheduled block.');
    }

    this.taskRepo.setTimeBlock(id, startMin, durationMin);
    return mirrorBlockIntoDue(this.taskRepo, id);
  }

  public updateTimeBlock(id: string, startMin: number, durationMin: number): Task {
    validateTimeBlock(startMin, durationMin);
    const task = this.getById(id);
    if (task.is_trashed === 1) {
      throw new ValidationError('Cannot update time block of a trashed task.');
    }
    const today = this.getEffectiveTodayDate();

    const myDayTasks = this.getMyDay(today);
    const occupied = myDayTasks
      .filter(
        (t) =>
          t.id !== id &&
          t.is_trashed === 0 &&
          typeof t.scheduled_start_min === 'number' &&
          typeof t.scheduled_duration_min === 'number'
      )
      .map((t) => ({
        id: t.id,
        start: t.scheduled_start_min!,
        duration: t.scheduled_duration_min!,
      }));

    if (findOverlap(occupied, { start: startMin, duration: durationMin }, id)) {
      throw new ValidationError('Time slot overlaps with another scheduled block.');
    }

    this.taskRepo.setTimeBlock(id, startMin, durationMin);
    return mirrorBlockIntoDue(this.taskRepo, id);
  }

  public unscheduleTask(id: string): Task {
    const before = this.getById(id);
    this.taskRepo.clearTimeBlock(id);
    return mirrorClearedBlockIntoDue(this.taskRepo, id, before);
  }

  public rollOverToToday(ids: string[], today?: string): Task[] {
    const targetDate = today ?? this.getEffectiveTodayDate();
    return this.taskRepo.rollOverToToday(ids, targetDate);
  }

  public ensureDayRollover(dateStr?: string): number {
    const effectiveToday = dateStr ?? this.getEffectiveTodayDate();
    const cleared = this.taskRepo.clearAllTimeBlocks(effectiveToday);
    // Tasks planned on the calendar for today come back as blocks in today's scheduler
    placeTodaysCalendarTasks(this.taskRepo);
    return cleared;
  }

  public moveToList(id: string, listId: string): Task {
    return this.update(id, { id, list_id: listId });
  }

  public makeSubtask(id: string, parentId: string): Task {
    if (id === parentId) {
      throw new ValidationError('A task cannot be a subtask of itself.');
    }

    // Cycle check: verify parentId does not depend on id
    const existingSubtasks = this.taskRepo.getSubtasks(id);
    const subtaskIds = new Set(existingSubtasks.map((s) => s.id));
    if (subtaskIds.has(parentId)) {
      throw new ValidationError('Cannot make task a subtask: creates a cyclic hierarchy.');
    }

    // Check dependency cycle
    const cycle = wouldCreateCycle(id, parentId, () => {
      // Return parent-child relationships as dependency edges
      return this.taskRepo.getAll()
        .filter((t) => t.parent_task_id !== null)
        .map((t) => ({ task_id: t.id, depends_on_task_id: t.parent_task_id! }));
    });

    if (cycle) {
      throw new ValidationError('Cyclic subtask relationship detected.');
    }

    // Rule: when a task becomes a subtask, delete its custom values
    this.customGroupRepo.clearAllValuesForTask(id);

    return this.taskRepo.update(id, { parent_task_id: parentId, key_result_id: null });
  }

  public promoteToTask(id: string, activeGroupId?: string): Task {
    const current = this.taskRepo.getById(id);
    const formerParentId = current?.parent_task_id;
    const promoted = this.taskRepo.update(id, { parent_task_id: null });

    // Rule: when a subtask is promoted to top level, give it its former parent's section
    if (formerParentId) {
      const now = new Date().toISOString();
      if (activeGroupId) {
        const parentVal = this.customGroupRepo.getValue(formerParentId, activeGroupId);
        if (parentVal) {
          this.customGroupRepo.setValue(id, activeGroupId, parentVal.section_id, now);
        }
      } else {
        const parentVals = this.customGroupRepo.getValuesByTaskId(formerParentId);
        for (const pv of parentVals) {
          this.customGroupRepo.setValue(id, pv.group_id, pv.section_id, now);
        }
      }
    }

    return promoted;
  }

  public reorder(id: string, sortOrder: number): Task {
    this.taskRepo.updateSortOrder(id, sortOrder);
    return this.getById(id);
  }

  public duplicate(id: string): Task {
    const existing = this.getById(id);
    const copy = this.create({
      title: `${existing.title} (Copy)`,
      notes: existing.notes,
      area_id: existing.area_id,
      list_id: existing.list_id,
      project_id: existing.project_id,
      section_id: existing.section_id,
      key_result_id: existing.parent_task_id ? null : (existing.key_result_id ?? null),
      due_date: existing.due_date,
      due_time: existing.due_time,
      all_day: existing.all_day === 1,
      recurrence_rule: existing.recurrence_rule,
      recurrence_basis: existing.recurrence_basis,
      priority: existing.priority,
      is_starred: existing.is_starred === 1,
      estimated_minutes: existing.estimated_minutes,
    });

    // Copy custom values to duplicated task
    this.customGroupRepo.copyValues(id, copy.id, copy.created_at);

    return copy;
  }

  public incrementPomodoro(id: string): Task {
    return this.taskRepo.incrementPomodoro(id);
  }

  public getHistory(taskId: string, limit = 50): TaskHistoryRecord[] {
    return this.historyRepo.getByTaskId(taskId, limit);
  }

  public restoreVersion(historyId: string): Task {
    const record = this.historyRepo.getById(historyId);
    if (!record) {
      throw new ValidationError(`Task history record with id "${historyId}" not found.`);
    }

    const rollbackFields: Record<string, unknown> = { id: record.task_id };
    for (const [field, diff] of Object.entries(record.changed_fields)) {
      rollbackFields[field] = diff.from;
    }

    if (rollbackFields.key_result_id) {
      try {
        const stmt = (this.taskRepo as any).db.prepare('SELECT id FROM key_results WHERE id = ?');
        const exists = stmt.get(rollbackFields.key_result_id);
        if (!exists) {
          rollbackFields.key_result_id = null;
        }
      } catch {
        rollbackFields.key_result_id = null;
      }
    }

    return this.update(record.task_id, rollbackFields as unknown as UpdateTaskPayload);
  }

  public purgeOldHistory(days = 30): number {
    return this.historyRepo.purgeOlderThan(days);
  }
}

export default TaskService;
