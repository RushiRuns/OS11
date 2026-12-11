import { BaseRepository } from './base-repository.js';
import type { Task, CreateTaskPayload, UpdateTaskPayload } from '../../shared/types/task.js';
import type { SchedulingColumns } from '../../shared/types/Scheduling.js';
import { GTD_SQL } from './scheduling-sql.js';
import { validateKeyResultExists } from './key-result-validation.js';
import { v4 as uuidv4 } from 'uuid';

export class TaskRepository extends BaseRepository {
  public getAll(): Task[] {
    const stmt = this.db.prepare(`
      SELECT * FROM tasks
      WHERE is_trashed = 0
      ORDER BY sort_order ASC, created_at DESC
    `);
    return stmt.all() as Task[];
  }

  public getByListId(listId: string, offset = 0, limit = 50): Task[] {
    const stmt = this.db.prepare(`
      SELECT * FROM tasks
      WHERE list_id = ? AND is_trashed = 0
      ORDER BY sort_order ASC, created_at DESC
      LIMIT ? OFFSET ?
    `);
    return stmt.all(listId, limit, offset) as Task[];
  }

  public getFirst50(listId?: string): Task[] {
    if (listId) {
      return this.getByListId(listId, 0, 50);
    }
    const stmt = this.db.prepare(`
      SELECT * FROM tasks
      WHERE is_trashed = 0 AND parent_task_id IS NULL
      ORDER BY sort_order ASC, created_at DESC
      LIMIT 50
    `);
    return stmt.all() as Task[];
  }

  public getByProjectId(projectId: string): Task[] {
    const stmt = this.db.prepare(`
      SELECT * FROM tasks
      WHERE project_id = ? AND is_trashed = 0
      ORDER BY sort_order ASC, created_at DESC
    `);
    return stmt.all(projectId) as Task[];
  }

  public getByAreaId(areaId: string): Task[] {
    const stmt = this.db.prepare(`
      SELECT * FROM tasks
      WHERE area_id = ? AND project_id IS NULL AND is_trashed = 0 AND parent_task_id IS NULL
      ORDER BY sort_order ASC, created_at DESC
    `);
    return stmt.all(areaId) as Task[];
  }

  public countLooseByAreaId(areaId: string, options?: { includeTrashed?: boolean }): number {
    const sql = options?.includeTrashed
      ? `SELECT COUNT(*) as count FROM tasks WHERE area_id = ? AND project_id IS NULL`
      : `SELECT COUNT(*) as count FROM tasks WHERE area_id = ? AND project_id IS NULL AND is_trashed = 0 AND parent_task_id IS NULL`;
    const stmt = this.db.prepare(sql);
    const res = stmt.get(areaId) as { count: number };
    return res?.count ?? 0;
  }

  public countAllByAreaId(areaId: string): number {
    const stmt = this.db.prepare(`
      SELECT COUNT(*) as count FROM tasks WHERE area_id = ?
    `);
    const res = stmt.get(areaId) as { count: number };
    return res?.count ?? 0;
  }

  public getInbox(): Task[] {
    if (this.hasGtdCols()) {
      const stmt = this.db.prepare(GTD_SQL.INBOX_TASKS);
      return stmt.all() as Task[];
    }
    const stmt = this.db.prepare(`
      SELECT * FROM tasks
      WHERE area_id IS NULL AND project_id IS NULL AND is_trashed = 0 AND parent_task_id IS NULL
      ORDER BY sort_order ASC, created_at DESC
    `);
    return stmt.all() as Task[];
  }

  public getAnytime(filter?: { areaId?: string; projectId?: string }): Task[] {
    let sql = `
      SELECT * FROM tasks
      WHERE bucket = 'anytime'
        AND is_completed = 0
        AND is_trashed = 0
    `;
    const params: unknown[] = [];
    if (filter?.areaId) {
      sql += ' AND area_id = ?';
      params.push(filter.areaId);
    }
    if (filter?.projectId) {
      sql += ' AND project_id = ?';
      params.push(filter.projectId);
    }
    sql += ' ORDER BY sort_order ASC, created_at DESC';
    const stmt = this.db.prepare(sql);
    return stmt.all(...params) as Task[];
  }

  public getSomeday(filter?: { projectId?: string }): Task[] {
    let sql = `
      SELECT * FROM tasks
      WHERE bucket = 'someday'
        AND is_completed = 0
        AND is_trashed = 0
    `;
    const params: unknown[] = [];
    if (filter?.projectId) {
      sql += ' AND project_id = ?';
      params.push(filter.projectId);
    }
    sql += ' ORDER BY sort_order ASC, created_at DESC';
    const stmt = this.db.prepare(sql);
    return stmt.all(...params) as Task[];
  }

  public getWaitingFor(): Task[] {
    if (!this.hasGtdCols()) {
      return [];
    }
    const stmt = this.db.prepare(GTD_SQL.WAITING_FOR_TASKS);
    return stmt.all() as Task[];
  }

  public getGtdTaskCounts(today: string): {
    inbox: number;
    anytime: number;
    someday: number;
    waitingFor: number;
    waitingOverdue: number;
  } {
    if (!this.hasGtdCols()) {
      return { inbox: 0, anytime: 0, someday: 0, waitingFor: 0, waitingOverdue: 0 };
    }
    const stmt = this.db.prepare(GTD_SQL.GTD_TASK_COUNTS);
    const row = stmt.get({ today }) as any;
    return {
      inbox: Number(row?.inbox ?? 0),
      anytime: Number(row?.anytime ?? 0),
      someday: Number(row?.someday ?? 0),
      waitingFor: Number(row?.waitingFor ?? 0),
      waitingOverdue: Number(row?.waitingOverdue ?? 0),
    };
  }

  /** Open repeating tasks that have a day and a time */
  public getTimedRepeats(): Task[] {
    return this.db
      .prepare(
        `SELECT * FROM tasks
         WHERE recurrence_rule IS NOT NULL AND due_date IS NOT NULL AND due_time IS NOT NULL
           AND is_completed = 0 AND is_trashed = 0`
      )
      .all() as Task[];
  }

  public getDueFollowUps(today: string): Task[] {
    if (!this.hasGtdCols()) {
      return [];
    }
    const stmt = this.db.prepare(GTD_SQL.DUE_FOLLOW_UPS);
    return stmt.all({ today }) as Task[];
  }

  public setFollowUpNotified(taskId: string, today: string): void {
    if (!this.hasGtdCols()) {
      return;
    }
    const stmt = this.db.prepare(`
      UPDATE tasks
      SET follow_up_notified_on = ?,
          updated_at = ?
      WHERE id = ?
    `);
    const now = new Date().toISOString();
    stmt.run(today, now, taskId);
  }

  public markSomedayReviewedBatch(taskIds: string[], reviewedAt: string): void {
    if (taskIds.length === 0) return;
    const now = new Date().toISOString();
    const placeholders = taskIds.map(() => '?').join(',');
    const stmt = this.db.prepare(`
      UPDATE tasks
      SET reviewed_at = ?,
          updated_at = ?
      WHERE id IN (${placeholders})
    `);
    stmt.run(reviewedAt, now, ...taskIds);
  }

  public getRecentWaitingOn(limit = 10): string[] {
    const stmt = this.db.prepare(`
      SELECT DISTINCT waiting_on
      FROM tasks
      WHERE waiting_on IS NOT NULL AND TRIM(waiting_on) != ''
      ORDER BY updated_at DESC
      LIMIT ?
    `);
    const rows = stmt.all(limit) as Array<{ waiting_on: string }>;
    return rows.map((r) => r.waiting_on);
  }

  public updateSchedulingFields(id: string, cols: Partial<SchedulingColumns>, updatedAt?: string): Task {
    const current = this.getById(id);
    if (!current) {
      throw new Error(`Task not found: ${id}`);
    }

    const merged: SchedulingColumns = {
      bucket: cols.bucket !== undefined ? cols.bucket : (current.bucket ?? null),
      due_date: cols.due_date !== undefined ? cols.due_date : (current.due_date ?? null),
      due_time: cols.due_time !== undefined ? cols.due_time : (current.due_time ?? null),
      all_day: cols.all_day !== undefined ? cols.all_day : (current.all_day ?? 0),
      recurrence_rule: cols.recurrence_rule !== undefined ? cols.recurrence_rule : (current.recurrence_rule ?? null),
      waiting_on: cols.waiting_on !== undefined ? cols.waiting_on : (current.waiting_on ?? null),
      waiting_since: cols.waiting_since !== undefined ? cols.waiting_since : (current.waiting_since ?? null),
      follow_up_date: cols.follow_up_date !== undefined ? cols.follow_up_date : (current.follow_up_date ?? null),
      follow_up_notified_on: cols.follow_up_notified_on !== undefined ? cols.follow_up_notified_on : (current.follow_up_notified_on ?? null),
      reviewed_at: cols.reviewed_at !== undefined ? cols.reviewed_at : (current.reviewed_at ?? null),
    };

    const stmt = this.db.prepare(GTD_SQL.UPDATE_SCHEDULING_FIELDS);
    stmt.run({
      ...merged,
      id,
      updated_at: updatedAt ?? new Date().toISOString(),
    });

    return this.getById(id)!;
  }

  public getById(id: string): Task | null {
    const stmt = this.db.prepare(`
      SELECT * FROM tasks
      WHERE id = ?
    `);
    const result = stmt.get(id) as Task | undefined;
    return result ?? null;
  }

  public getSubtasks(parentId: string): Task[] {
    const stmt = this.db.prepare(`
      SELECT * FROM tasks
      WHERE parent_task_id = ? AND is_trashed = 0
      ORDER BY sort_order ASC, created_at ASC
    `);
    return stmt.all(parentId) as Task[];
  }

  public getAllSubtasksRecursive(parentId: string): Task[] {
    const result: Task[] = [];
    const queue = [parentId];
    while (queue.length > 0) {
      const currentId = queue.shift()!;
      const children = this.getSubtasks(currentId);
      for (const child of children) {
        result.push(child);
        queue.push(child.id);
      }
    }
    return result;
  }

  public getMyDay(date: string): Task[] {
    const stmt = this.db.prepare(`
      SELECT * FROM tasks
      WHERE my_day_date = ? AND is_trashed = 0
      ORDER BY sort_order ASC, created_at DESC
    `);
    return stmt.all(date) as Task[];
  }

  public getImportant(): Task[] {
    const stmt = this.db.prepare(`
      SELECT * FROM tasks
      WHERE is_starred = 1 AND is_trashed = 0
      ORDER BY sort_order ASC, created_at DESC
    `);
    return stmt.all() as Task[];
  }

  public getPlanned(): Task[] {
    const stmt = this.db.prepare(`
      SELECT * FROM tasks
      WHERE due_date IS NOT NULL AND is_trashed = 0 AND is_completed = 0
      ORDER BY due_date ASC, due_time ASC, sort_order ASC
    `);
    return stmt.all() as Task[];
  }

  public getAllTasks(): Task[] {
    const stmt = this.db.prepare(`
      SELECT * FROM tasks
      WHERE is_trashed = 0 AND parent_task_id IS NULL
      ORDER BY sort_order ASC, created_at DESC
    `);
    return stmt.all() as Task[];
  }

  public getCompleted(): Task[] {
    const stmt = this.db.prepare(`
      SELECT * FROM tasks
      WHERE is_completed = 1 AND is_trashed = 0
      ORDER BY completed_at DESC
    `);
    return stmt.all() as Task[];
  }

  public getTrashed(): Task[] {
    const stmt = this.db.prepare(`
      SELECT * FROM tasks
      WHERE is_trashed = 1
      ORDER BY trashed_at DESC
    `);
    return stmt.all() as Task[];
  }

  private hasAreaIdCol: boolean | null = null;
  private hasAreaId(): boolean {
    if (this.hasAreaIdCol === null) {
      try {
        const cols = this.db.pragma('table_info(tasks)') as Array<{ name: string }>;
        this.hasAreaIdCol = cols.some((c) => c.name === 'area_id');
      } catch {
        this.hasAreaIdCol = false;
      }
    }
    return this.hasAreaIdCol;
  }

  private hasKeyResultIdCol: boolean | null = null;
  private hasKeyResultId(): boolean {
    if (this.hasKeyResultIdCol === null) {
      try {
        const cols = this.db.pragma('table_info(tasks)') as Array<{ name: string }>;
        this.hasKeyResultIdCol = cols.some((c) => c.name === 'key_result_id');
      } catch {
        this.hasKeyResultIdCol = false;
      }
    }
    return this.hasKeyResultIdCol;
  }

  private isListIdNotNullState: boolean | null = null;
  private isListIdNotNull(): boolean {
    if (this.isListIdNotNullState === null) {
      try {
        const cols = this.db.pragma('table_info(tasks)') as Array<{ name: string; notnull: number }>;
        const col = cols.find((c) => c.name === 'list_id');
        this.isListIdNotNullState = col ? col.notnull === 1 : false;
      } catch {
        this.isListIdNotNullState = false;
      }
    }
    return this.isListIdNotNullState;
  }

  private hasTimeBlockCol: boolean | null = null;
  private hasTimeBlock(): boolean {
    if (this.hasTimeBlockCol === null) {
      try {
        const cols = this.db.pragma('table_info(tasks)') as Array<{ name: string }>;
        this.hasTimeBlockCol = cols.some((c) => c.name === 'scheduled_start_min');
      } catch {
        this.hasTimeBlockCol = false;
      }
    }
    return this.hasTimeBlockCol;
  }

  private hasGtdColsState: boolean | null = null;
  private hasGtdCols(): boolean {
    if (this.hasGtdColsState === null) {
      try {
        const cols = this.db.pragma('table_info(tasks)') as Array<{ name: string }>;
        this.hasGtdColsState = cols.some((c) => c.name === 'bucket');
      } catch {
        this.hasGtdColsState = false;
      }
    }
    return this.hasGtdColsState;
  }


  public create(payload: CreateTaskPayload | (Partial<Task> & { title: string })): Task {
    const id = ('id' in payload && payload.id) ? payload.id : uuidv4();
    const now = new Date().toISOString();

    let listId = payload.list_id ?? null;
    if (listId) {
      try {
        const checkStmt = this.db.prepare<[string], { id: string }>('SELECT id FROM lists WHERE id = ?');
        if (!checkStmt.get(listId)) {
          const inbox = checkStmt.get('list_inbox');
          if (inbox) {
            listId = 'list_inbox';
          } else {
            const fallback = this.db.prepare<[], { id: string }>('SELECT id FROM lists ORDER BY sort_order ASC LIMIT 1').get();
            listId = fallback ? fallback.id : null;
          }
        }
      } catch {
        // table might not exist
      }
    } else if (this.isListIdNotNull()) {
      try {
        const inbox = this.db.prepare<[string], { id: string }>('SELECT id FROM lists WHERE id = ?').get('list_inbox');
        if (inbox) {
          listId = 'list_inbox';
        } else {
          const fallback = this.db.prepare<[], { id: string }>('SELECT id FROM lists ORDER BY sort_order ASC LIMIT 1').get();
          listId = fallback ? fallback.id : null;
        }
      } catch {
        listId = 'list_inbox';
      }
    }

    let areaId = payload.area_id ?? null;
    if (payload.project_id && !areaId) {
      try {
        const proj = this.db.prepare<[string], { area_id: string }>('SELECT area_id FROM projects WHERE id = ?').get(payload.project_id);
        if (proj?.area_id) {
          areaId = proj.area_id;
        }
      } catch {
        // fallback
      }
    }

    let computedSortOrder = payload.sort_order;
    if (computedSortOrder === undefined || computedSortOrder === null) {
      try {
        let minRow: { min_sort: number | null } | undefined;
        if (payload.parent_task_id) {
          minRow = this.db
            .prepare<[string], { min_sort: number | null }>(
              'SELECT MIN(sort_order) AS min_sort FROM tasks WHERE parent_task_id = ? AND is_trashed = 0'
            )
            .get(payload.parent_task_id);
        } else if (payload.project_id) {
          if (payload.section_id) {
            minRow = this.db
              .prepare<[string, string], { min_sort: number | null }>(
                'SELECT MIN(sort_order) AS min_sort FROM tasks WHERE project_id = ? AND section_id = ? AND is_trashed = 0 AND parent_task_id IS NULL'
              )
              .get(payload.project_id, payload.section_id);
          } else {
            minRow = this.db
              .prepare<[string], { min_sort: number | null }>(
                'SELECT MIN(sort_order) AS min_sort FROM tasks WHERE project_id = ? AND is_trashed = 0 AND parent_task_id IS NULL'
              )
              .get(payload.project_id);
          }
        } else if (payload.area_id) {
          minRow = this.db
            .prepare<[string], { min_sort: number | null }>(
              'SELECT MIN(sort_order) AS min_sort FROM tasks WHERE area_id = ? AND project_id IS NULL AND is_trashed = 0 AND parent_task_id IS NULL'
            )
            .get(payload.area_id);
        } else if (payload.my_day_date) {
          minRow = this.db
            .prepare<[string], { min_sort: number | null }>(
              'SELECT MIN(sort_order) AS min_sort FROM tasks WHERE my_day_date = ? AND is_trashed = 0 AND parent_task_id IS NULL'
            )
            .get(payload.my_day_date);
        } else if (listId) {
          minRow = this.db
            .prepare<[string], { min_sort: number | null }>(
              'SELECT MIN(sort_order) AS min_sort FROM tasks WHERE list_id = ? AND is_trashed = 0 AND parent_task_id IS NULL'
            )
            .get(listId);
        }

        if (minRow && typeof minRow.min_sort === 'number' && !isNaN(minRow.min_sort)) {
          computedSortOrder = minRow.min_sort - 1000;
        } else {
          computedSortOrder = 1000;
        }
      } catch {
        computedSortOrder = Date.now();
      }
    }

    validateKeyResultExists(this.db, payload.key_result_id);

    const record: Task = {
      id,
      title: payload.title,
      notes: payload.notes ?? null,
      list_id: listId,
      project_id: payload.project_id ?? null,
      area_id: areaId,
      section_id: payload.section_id ?? null,
      parent_task_id: payload.parent_task_id ?? null,
      key_result_id: payload.parent_task_id ? null : (payload.key_result_id ?? null),
      due_date: payload.due_date ?? null,
      due_time: payload.due_time ?? null,
      all_day: typeof payload.all_day === 'boolean' ? (payload.all_day ? 1 : 0) : (payload.all_day ?? 1),
      recurrence_rule: payload.recurrence_rule ?? null,
      recurrence_basis: payload.recurrence_basis ?? null,
      priority: payload.priority ?? 0,
      is_starred: typeof payload.is_starred === 'boolean' ? (payload.is_starred ? 1 : 0) : (payload.is_starred ?? 0),
      is_completed: 0,
      completed_at: null,
      estimated_minutes: payload.estimated_minutes ?? null,
      assignee_device_id: null,
      created_by_device: 'local',
      sort_order: computedSortOrder,
      my_day_date: payload.my_day_date ?? null,
      pomodoro_count: 0,
      is_habit: typeof payload.is_habit === 'boolean' ? (payload.is_habit ? 1 : 0) : (payload.is_habit ?? 0),
      is_trashed: 0,
      trashed_at: null,
      scheduled_start_min: null,
      scheduled_duration_min: null,
      bucket: payload.bucket ?? null,
      waiting_on: payload.waiting_on ?? null,
      waiting_since: payload.waiting_since ?? null,
      follow_up_date: payload.follow_up_date ?? null,
      follow_up_notified_on: payload.follow_up_notified_on ?? null,
      reviewed_at: payload.reviewed_at ?? null,
      created_at: now,
      updated_at: now,
    };

    let sqlCols = `
      id, title, notes, list_id, project_id, section_id,
      parent_task_id, due_date, due_time, all_day,
      recurrence_rule, recurrence_basis, priority,
      is_starred, is_completed, completed_at, estimated_minutes,
      assignee_device_id, created_by_device, sort_order,
      my_day_date, pomodoro_count, is_habit, is_trashed, trashed_at,
      created_at, updated_at
    `;
    let sqlVals = `
      @id, @title, @notes, @list_id, @project_id, @section_id,
      @parent_task_id, @due_date, @due_time, @all_day,
      @recurrence_rule, @recurrence_basis, @priority,
      @is_starred, @is_completed, @completed_at, @estimated_minutes,
      @assignee_device_id, @created_by_device, @sort_order,
      @my_day_date, @pomodoro_count, @is_habit, @is_trashed, @trashed_at,
      @created_at, @updated_at
    `;

    if (this.hasKeyResultId()) {
      if (record.key_result_id) {
        validateKeyResultExists(this.db, record.key_result_id);
      }
      sqlCols += ', key_result_id';
      sqlVals += ', @key_result_id';
    }

    if (this.hasAreaId()) {
      sqlCols += ', area_id';
      sqlVals += ', @area_id';
    }

    if (this.hasGtdCols()) {
      sqlCols += ', bucket, waiting_on, waiting_since, follow_up_date, follow_up_notified_on, reviewed_at';
      sqlVals += ', @bucket, @waiting_on, @waiting_since, @follow_up_date, @follow_up_notified_on, @reviewed_at';
    }

    const stmt = this.db.prepare(`
      INSERT INTO tasks (${sqlCols}) VALUES (${sqlVals})
    `);

    stmt.run(record);
    return record;
  }

  public update(idOrPayload: string | (UpdateTaskPayload & { id: string }), fields?: Partial<Task> | UpdateTaskPayload): Task {
    const id = typeof idOrPayload === 'string' ? idOrPayload : idOrPayload.id;
    const rawFields = (typeof idOrPayload === 'string' ? fields : idOrPayload) ?? {};
    const {
      scheduled_start_min: _ignoredStart,
      scheduled_duration_min: _ignoredDuration,
      ...actualFields
    } = rawFields as any;
    const current = this.getById(id);
    if (!current) {
      throw new Error(`Task not found: ${id}`);
    }

    if (actualFields.project_id !== undefined && actualFields.project_id !== null && actualFields.area_id === undefined) {
      try {
        const proj = this.db.prepare<[string], { area_id: string }>('SELECT area_id FROM projects WHERE id = ?').get(actualFields.project_id);
        if (proj?.area_id) {
          actualFields.area_id = proj.area_id;
        }
      } catch {
        // fallback
      }
    }

    const isCompleted = actualFields.is_completed !== undefined
      ? (typeof actualFields.is_completed === 'boolean' ? (actualFields.is_completed ? 1 : 0) : actualFields.is_completed)
      : current.is_completed;

    let completedAt = current.completed_at;
    if (actualFields.is_completed !== undefined) {
      if (isCompleted === 1 && !completedAt) {
        completedAt = new Date().toISOString();
      } else if (isCompleted === 0) {
        completedAt = null;
      }
    }

    const isRemovingFromMyDay = actualFields.my_day_date === null && current.my_day_date !== null;
    const finalStartMin = isRemovingFromMyDay ? null : (current.scheduled_start_min ?? null);
    const finalDurationMin = isRemovingFromMyDay ? null : (current.scheduled_duration_min ?? null);

    const effectiveParentTaskId = actualFields.parent_task_id !== undefined
      ? actualFields.parent_task_id
      : current.parent_task_id;

    let finalKeyResultId = actualFields.key_result_id !== undefined
      ? actualFields.key_result_id
      : current.key_result_id;

    if (effectiveParentTaskId) {
      finalKeyResultId = null;
    }

    if (this.hasKeyResultId() && finalKeyResultId) {
      validateKeyResultExists(this.db, finalKeyResultId);
    }

    const updated: Task = {
      ...current,
      ...actualFields,
      id, // Preserve id
      key_result_id: finalKeyResultId ?? null,
      scheduled_start_min: finalStartMin,
      scheduled_duration_min: finalDurationMin,
      area_id: actualFields.area_id !== undefined ? actualFields.area_id : current.area_id,
      all_day: actualFields.all_day !== undefined
        ? (typeof actualFields.all_day === 'boolean' ? (actualFields.all_day ? 1 : 0) : actualFields.all_day)
        : current.all_day,
      is_starred: actualFields.is_starred !== undefined
        ? (typeof actualFields.is_starred === 'boolean' ? (actualFields.is_starred ? 1 : 0) : actualFields.is_starred)
        : current.is_starred,
      is_completed: isCompleted,
      completed_at: completedAt,
      is_habit: actualFields.is_habit !== undefined
        ? (typeof actualFields.is_habit === 'boolean' ? (actualFields.is_habit ? 1 : 0) : actualFields.is_habit)
        : (current.is_habit ?? 0),
      bucket: actualFields.bucket !== undefined ? actualFields.bucket : (current.bucket ?? null),
      waiting_on: actualFields.waiting_on !== undefined ? actualFields.waiting_on : (current.waiting_on ?? null),
      waiting_since: actualFields.waiting_since !== undefined ? actualFields.waiting_since : (current.waiting_since ?? null),
      follow_up_date: actualFields.follow_up_date !== undefined ? actualFields.follow_up_date : (current.follow_up_date ?? null),
      follow_up_notified_on: actualFields.follow_up_notified_on !== undefined ? actualFields.follow_up_notified_on : (current.follow_up_notified_on ?? null),
      reviewed_at: actualFields.reviewed_at !== undefined ? actualFields.reviewed_at : (current.reviewed_at ?? null),
      updated_at: new Date().toISOString(),
    };

    let setClauses = `
      title = @title,
      notes = @notes,
      list_id = @list_id,
      project_id = @project_id,
      section_id = @section_id,
      parent_task_id = @parent_task_id,
      due_date = @due_date,
      due_time = @due_time,
      all_day = @all_day,
      recurrence_rule = @recurrence_rule,
      recurrence_basis = @recurrence_basis,
      priority = @priority,
      is_starred = @is_starred,
      is_completed = @is_completed,
      completed_at = @completed_at,
      estimated_minutes = @estimated_minutes,
      sort_order = @sort_order,
      my_day_date = @my_day_date,
      pomodoro_count = @pomodoro_count,
      is_habit = @is_habit,
      is_trashed = @is_trashed,
      trashed_at = @trashed_at,
      updated_at = @updated_at
    `;

    if (this.hasAreaId()) {
      setClauses += ', area_id = @area_id';
    }

    if (this.hasKeyResultId()) {
      setClauses += ', key_result_id = @key_result_id';
    }

    if (this.hasTimeBlock()) {
      setClauses += ', scheduled_start_min = @scheduled_start_min, scheduled_duration_min = @scheduled_duration_min';
    }

    if (this.hasGtdCols()) {
      setClauses += ', bucket = @bucket, waiting_on = @waiting_on, waiting_since = @waiting_since, follow_up_date = @follow_up_date, follow_up_notified_on = @follow_up_notified_on, reviewed_at = @reviewed_at';
    }

    const stmt = this.db.prepare(`
      UPDATE tasks SET ${setClauses} WHERE id = @id
    `);

    stmt.run(updated);
    return updated;
  }

  public complete(id: string, completedAt?: string): void {
    const timestamp = completedAt ?? new Date().toISOString();
    const stmt = this.db.prepare(`
      UPDATE tasks SET
        is_completed = 1,
        completed_at = ?,
        updated_at = ?
      WHERE id = ?
    `);
    stmt.run(timestamp, timestamp, id);
  }

  public uncomplete(id: string): void {
    const now = new Date().toISOString();
    const stmt = this.db.prepare(`
      UPDATE tasks SET
        is_completed = 0,
        completed_at = NULL,
        updated_at = ?
      WHERE id = ?
    `);
    stmt.run(now, id);
  }

  public toggleComplete(id: string): Task {
    const task = this.getById(id);
    if (!task) {
      throw new Error(`Task with id ${id} not found`);
    }

    if (task.is_completed === 1) {
      this.uncomplete(id);
    } else {
      this.complete(id);
    }

    return this.getById(id)!;
  }

  public star(id: string): void {
    const now = new Date().toISOString();
    const stmt = this.db.prepare(`
      UPDATE tasks SET is_starred = 1, updated_at = ? WHERE id = ?
    `);
    stmt.run(now, id);
  }

  public unstar(id: string): void {
    const now = new Date().toISOString();
    const stmt = this.db.prepare(`
      UPDATE tasks SET is_starred = 0, updated_at = ? WHERE id = ?
    `);
    stmt.run(now, id);
  }

  public trash(id: string, trashedAt?: string): void {
    const timestamp = trashedAt ?? new Date().toISOString();
    const stmt = this.db.prepare(`
      UPDATE tasks SET is_trashed = 1, trashed_at = ?, updated_at = ? WHERE id = ?
    `);
    stmt.run(timestamp, timestamp, id);
  }

  public restore(id: string): void {
    const hasArea = this.hasAreaId();
    const now = new Date().toISOString();

    if (!hasArea) {
      const stmt = this.db.prepare(`
        UPDATE tasks
        SET is_trashed = 0,
            trashed_at = NULL,
            updated_at = ?
        WHERE id = ?
      `);
      stmt.run(now, id);
      return;
    }

    const task = this.getById(id);
    let targetProjectId = task?.project_id ?? null;
    let targetAreaId = task?.area_id ?? null;

    if (targetProjectId) {
      try {
        const proj = this.db.prepare(`SELECT id, area_id FROM projects WHERE id = ?`).get(targetProjectId) as
          | { id: string; area_id: string | null }
          | undefined;
        if (!proj) {
          targetProjectId = null;
          targetAreaId = null;
        } else {
          targetAreaId = proj.area_id ?? targetAreaId;
        }
      } catch {
        targetProjectId = null;
        targetAreaId = null;
      }
    }

    if (targetAreaId) {
      try {
        const area = this.db.prepare(`SELECT id FROM areas WHERE id = ?`).get(targetAreaId);
        if (!area) {
          targetAreaId = null;
          targetProjectId = null;
        }
      } catch {
        targetAreaId = null;
        targetProjectId = null;
      }
    }

    const stmt = this.db.prepare(`
      UPDATE tasks
      SET is_trashed = 0,
          trashed_at = NULL,
          project_id = ?,
          area_id = ?,
          updated_at = ?
      WHERE id = ?
    `);
    stmt.run(targetProjectId, targetAreaId, now, id);
  }

  public delete(id: string): boolean {
    this.trash(id);
    return true;
  }

  public permanentDelete(id: string): void {
    const stmt = this.db.prepare(`DELETE FROM tasks WHERE id = ?`);
    stmt.run(id);
  }

  public updateAreaByProjectId(projectId: string, areaId: string): void {
    const now = new Date().toISOString();
    const stmt = this.db.prepare(`
      UPDATE tasks SET area_id = ?, updated_at = ? WHERE project_id = ?
    `);
    stmt.run(areaId, now, projectId);
  }

  public addToMyDay(id: string, date: string): void {
    const now = new Date().toISOString();
    const stmt = this.db.prepare(`
      UPDATE tasks SET my_day_date = ?, updated_at = ? WHERE id = ?
    `);
    stmt.run(date, now, id);
  }

  public removeFromMyDay(id: string): void {
    const now = new Date().toISOString();
    if (this.hasTimeBlock()) {
      const stmt = this.db.prepare(`
        UPDATE tasks
        SET my_day_date = NULL,
            scheduled_start_min = NULL,
            scheduled_duration_min = NULL,
            updated_at = ?
        WHERE id = ?
      `);
      stmt.run(now, id);
    } else {
      const stmt = this.db.prepare(`
        UPDATE tasks
        SET my_day_date = NULL,
            updated_at = ?
        WHERE id = ?
      `);
      stmt.run(now, id);
    }
  }

  public setTimeBlock(id: string, startMin: number, durationMin: number): Task {
    const now = new Date().toISOString();
    const stmt = this.db.prepare(`
      UPDATE tasks
      SET scheduled_start_min = ?,
          scheduled_duration_min = ?,
          updated_at = ?
      WHERE id = ?
    `);
    stmt.run(startMin, durationMin, now, id);
    const updated = this.getById(id);
    if (!updated) throw new Error(`Task with id "${id}" not found.`);
    return updated;
  }

  public clearTimeBlock(id: string): Task {
    const now = new Date().toISOString();
    const stmt = this.db.prepare(`
      UPDATE tasks
      SET scheduled_start_min = NULL,
          scheduled_duration_min = NULL,
          updated_at = ?
      WHERE id = ?
    `);
    stmt.run(now, id);
    const updated = this.getById(id);
    if (!updated) throw new Error(`Task with id "${id}" not found.`);
    return updated;
  }

  public clearAllTimeBlocks(effectiveToday?: string): number {
    const now = new Date().toISOString();
    if (effectiveToday) {
      const stmt = this.db.prepare(`
        UPDATE tasks
        SET scheduled_start_min = NULL,
            scheduled_duration_min = NULL,
            updated_at = ?
        WHERE scheduled_start_min IS NOT NULL
          AND (my_day_date IS NULL OR my_day_date <> ?)
      `);
      const res = stmt.run(now, effectiveToday);
      return res.changes;
    } else {
      const stmt = this.db.prepare(`
        UPDATE tasks
        SET scheduled_start_min = NULL,
            scheduled_duration_min = NULL,
            updated_at = ?
        WHERE scheduled_start_min IS NOT NULL
      `);
      const res = stmt.run(now);
      return res.changes;
    }
  }

  public rollOverToToday(ids: string[], today: string): Task[] {
    if (ids.length === 0) return [];
    const now = new Date().toISOString();
    const stmt = this.db.prepare(`
      UPDATE tasks
      SET my_day_date = ?,
          scheduled_start_min = NULL,
          scheduled_duration_min = NULL,
          updated_at = ?
      WHERE id = ?
    `);

    const runTx = this.db.transaction(() => {
      for (const id of ids) {
        stmt.run(today, now, id);
      }
    });

    runTx();
    return ids.map((id) => this.getById(id)!).filter(Boolean);
  }

  public updateSortOrder(id: string, sortOrder: number): void {
    const now = new Date().toISOString();
    const stmt = this.db.prepare(`
      UPDATE tasks SET sort_order = ?, updated_at = ? WHERE id = ?
    `);
    stmt.run(sortOrder, now, id);
  }

  public incrementPomodoro(id: string): Task {
    const now = new Date().toISOString();
    const stmt = this.db.prepare(`
      UPDATE tasks
      SET pomodoro_count = pomodoro_count + 1,
          updated_at = ?
      WHERE id = ?
    `);
    stmt.run(now, id);
    return this.getById(id)!;
  }
}

export default TaskRepository;
