import { format } from 'date-fns';
import { addDaysISO, toISODateOnly } from '@shared/utils/date.js';
import type { Area, Project, Task, Tag } from '@shared/types/index.js';
import type { ParsedQuickAddResult } from '@shared/types/nlp.js';
import type { SearchResult } from '@shared/types/search.js';
import { isInMyDay } from '../lists/my-day.js';
import { isWaitingForRepeatTime } from '@shared/utils/repeat-time.js';

/** What the quick bar needs to know, read each time it is opened. */
export interface QuickBarData {
  tasks: Task[];
  areas: Area[];
  projects: Project[];
  tags: Tag[];
  isEnabled: (module: string) => boolean;
  focusMinutes: number;
  /** Tasks due today count as part of My Day */
  showDueToday?: boolean;
}

export type RowAction =
  | { kind: 'task'; taskId: string; listId: string }
  | { kind: 'list'; listId: string }
  | { kind: 'focus'; minutes: number; taskId?: string; taskTitle?: string; createFirst?: boolean }
  | { kind: 'create' };

export interface Row {
  key: string;
  /** 'task', 'done', 'focus', 'create', 'project', or the id of a smart list. */
  icon: string;
  title: string;
  /** Marks the part of the title that matches what was typed. */
  match?: string;
  sub?: string;
  /** Tag names, written after `sub` with their coloured "#". */
  tags?: { name: string; color: string | null }[];
  after?: string;
  meta?: string;
  action: RowAction;
}

export interface Section {
  title: string;
  rows: Row[];
}

const PRIORITY_NAMES = ['', 'Low', 'Medium', 'High', 'Critical'];
const MOST_TASKS = 4;
const MOST_LISTS = 4;

/** `@"Two words"` and `/"Two words"`, as the "New task" bar understands them. */
export function splitQuotedNames(input: string): {
  text: string;
  areaName: string | null;
  projectName: string | null;
} {
  let areaName: string | null = null;
  let projectName: string | null = null;
  const text = input.replace(
    /(^|\s)([@/])"([^"]+)"(?=\s|$)/g,
    (_found, before: string, mark: string, name: string) => {
      if (mark === '@') areaName = name;
      else projectName = name;
      return before;
    }
  );
  return { text: text.replace(/\s+/g, ' ').trim(), areaName, projectName };
}

export function dayLabel(date: string, today = toISODateOnly()): string {
  if (date === today) return 'Today';
  if (date === addDaysISO(today, 1)) return 'Tomorrow';
  if (date === addDaysISO(today, -1)) return 'Yesterday';
  const [year, month, day] = date.slice(0, 10).split('-').map(Number);
  const sameYear = date.slice(0, 4) === today.slice(0, 4);
  return format(new Date(year, month - 1, day), sameYear ? 'd MMM' : 'd MMM yyyy');
}

function timeLabel(time: string): string {
  const [hours, minutes] = time.split(':').map(Number);
  return format(new Date(2000, 0, 1, hours, minutes), 'h:mm a');
}

const byName = <T extends { name: string }>(items: T[], name: string | null | undefined) =>
  name ? items.find((item) => item.name.toLowerCase() === name.toLowerCase()) : undefined;

/** Where a typed task is filed: its project, else its area, else the Inbox. */
export function placeFor(parsed: ParsedQuickAddResult, data: QuickBarData) {
  const project = byName(data.projects, parsed.projectName);
  const area = byName(data.areas, parsed.areaName);
  const areaId = project?.area_id ?? area?.id ?? null;
  return {
    area_id: areaId,
    project_id: project?.id ?? null,
    list_id: project?.id ?? (areaId ? undefined : 'list_inbox'),
    name:
      project?.name ??
      area?.name ??
      (parsed.bucket === 'anytime' ? 'Anytime' : parsed.bucket === 'someday' ? 'Someday' : 'Inbox'),
  };
}

function createRow(parsed: ParsedQuickAddResult, data: QuickBarData): Row {
  const place = placeFor(parsed, data);
  const when = parsed.dueDate
    ? [dayLabel(parsed.dueDate), parsed.dueTime ? timeLabel(parsed.dueTime) : null]
        .filter(Boolean)
        .join(', ')
    : null;
  const after = [
    parsed.priority > 0 ? `${PRIORITY_NAMES[parsed.priority]} priority` : null,
    parsed.recurrenceRule ? 'Repeats' : null,
  ].filter(Boolean);
  return {
    key: 'create',
    icon: 'create',
    title: `Create “${parsed.cleanTitle}”`,
    sub: [when, place.name].filter(Boolean).join(' · '),
    tags: parsed.tagNames.map((name) => ({
      name,
      color: byName(data.tags, name)?.color ?? null,
    })),
    after: after.join(' · ') || undefined,
    action: { kind: 'create' },
  };
}

/** True when the words typed say more than a title: a date, a tag, a place and so on. */
export function saysMore(parsed: ParsedQuickAddResult): boolean {
  return Boolean(
    parsed.dueDate ||
      parsed.priority ||
      parsed.tagNames.length ||
      parsed.areaName ||
      parsed.projectName ||
      parsed.recurrenceRule ||
      parsed.bucket
  );
}

const open = (task: Task) => task.is_completed === 0 && task.is_trashed === 0;

/** The screen a task is shown on. */
export function homeOf(task: Task): string {
  if (task.is_completed === 1) return 'smart_completed';
  if (task.project_id) return `project:${task.project_id}`;
  if (task.area_id) return `area:${task.area_id}`;
  if (task.waiting_on) return 'smart_waiting_for';
  if (task.bucket) return `smart_${task.bucket}`;
  if (task.due_date) return 'smart_planned';
  if (task.my_day_date === toISODateOnly()) return 'smart_my_day';
  return 'list_inbox';
}

interface ListEntry {
  id: string;
  name: string;
  sub: string;
  count: number;
  smart: boolean;
}

function lists(data: QuickBarData): ListEntry[] {
  const today = toISODateOnly();
  const active = data.tasks.filter(open);
  const smart = (id: string, name: string, count: number, module?: string): ListEntry[] =>
    module && !data.isEnabled(module)
      ? []
      : [{ id, name, count, sub: 'Smart list', smart: true }];
  const count = (test: (task: Task) => boolean) => active.filter(test).length;

  return [
    ...smart('smart_my_day', 'My Day', count((t) => isInMyDay(t, today, data.showDueToday) && !isWaitingForRepeatTime(t)), 'my_day'),
    ...smart(
      'list_inbox',
      'Inbox',
      count(
        (t) =>
          !t.area_id &&
          !t.project_id &&
          !t.my_day_date &&
          !t.due_date &&
          !t.bucket &&
          !t.waiting_since &&
          !t.waiting_on
      )
    ),
    ...smart('smart_planned', 'Planned', count((t) => t.due_date !== null)),
    ...smart('smart_important', 'Important', count((t) => t.is_starred === 1)),
    ...smart('smart_all', 'All Tasks', count((t) => t.parent_task_id === null)),
    ...smart('smart_anytime', 'Anytime', count((t) => t.bucket === 'anytime'), 'anytime'),
    ...smart('smart_someday', 'Someday', count((t) => t.bucket === 'someday'), 'someday'),
    ...smart('smart_waiting_for', 'Waiting For', count((t) => Boolean(t.waiting_on)), 'waiting_for'),
    ...data.areas.map((area) => ({
      id: `area:${area.id}`,
      name: area.name,
      sub: 'Area',
      count: count((t) => t.area_id === area.id && !t.project_id),
      smart: false,
    })),
    ...data.projects.map((project) => {
      const area = data.areas.find((a) => a.id === project.area_id);
      return {
        id: `project:${project.id}`,
        name: project.name,
        sub: area ? `Project in ${area.name}` : 'Project',
        count: count((t) => t.project_id === project.id),
        smart: false,
      };
    }),
  ];
}

const listRow = (entry: ListEntry, match?: string): Row => ({
  key: entry.id,
  icon: entry.smart ? entry.id : 'project',
  title: entry.name,
  match,
  sub: match ? entry.sub : undefined,
  meta: entry.smart
    ? `${entry.count} ${entry.count === 1 ? 'task' : 'tasks'}`
    : `${entry.count} open`,
  action: { kind: 'list', listId: entry.id },
});

function taskRow(task: Task, data: QuickBarData, match: string): Row {
  const home =
    data.projects.find((p) => p.id === task.project_id)?.name ??
    data.areas.find((a) => a.id === task.area_id)?.name ??
    'Inbox';
  const done = task.is_completed === 1;
  return {
    key: task.id,
    icon: done ? 'done' : 'task',
    title: task.title,
    match,
    sub: done ? `${home} · Completed` : home,
    meta: task.due_date ? dayLabel(task.due_date) : undefined,
    action: { kind: 'task', taskId: task.id, listId: homeOf(task) },
  };
}

/** The minutes asked for by "focus", "focus 40" or "40"; null when the words are about something else. */
export function focusAsked(input: string): { minutes: number | null } | null {
  const words = input.trim().toLowerCase();
  const typed = words.match(/^(?:(?:focus|pomodoro)\s*)?([0-9]{1,3})\s*(?:m|min|minutes)?$/);
  if (typed && Number(typed[1]) > 0) return { minutes: Number(typed[1]) };
  const named = ['focus', 'pomodoro', 'timer'].some((w) => words.length >= 3 && w.startsWith(words));
  return named ? { minutes: null } : null;
}

function focusRows(asked: number | null, own: number): Row[] {
  const names: Record<number, string> = { 25: 'Standard focus', 50: 'Deep work', 15: 'Sprint' };
  const minutes = [...new Set([asked ?? own, own, 25, 50, 15])].slice(0, 4);
  return minutes.map((m) => ({
    key: `focus-${m}`,
    icon: 'focus',
    title: `${m} minutes`,
    sub: m === own ? (names[m] ?? 'Your focus length') : (names[m] ?? 'Custom length'),
    action: { kind: 'focus', minutes: m },
  }));
}

/**
 * Everything the quick bar lists for what is typed, in order. `parsed` and `found` belong to the same
 * words as `input`; both are empty until the app has read them.
 */
export function buildSections(
  input: string,
  data: QuickBarData,
  parsed: ParsedQuickAddResult | null,
  found: SearchResult[]
): Section[] {
  const words = input.trim();
  const canFocus = data.isEnabled('pomodoro');

  if (!words) {
    const jump = ['smart_my_day', 'list_inbox', 'smart_planned'];
    return [
      {
        title: 'Actions',
        rows: canFocus
          ? [
              {
                key: 'focus',
                icon: 'focus',
                title: `Start a ${data.focusMinutes} minute focus`,
                sub: 'Pomodoro',
                action: { kind: 'focus' as const, minutes: data.focusMinutes },
              },
            ]
          : [],
      },
      {
        title: 'Jump to',
        rows: lists(data)
          .filter((entry) => jump.includes(entry.id))
          .map((entry) => listRow(entry)),
      },
    ].filter((section) => section.rows.length > 0);
  }

  const tasksById = new Map(data.tasks.map((task) => [task.id, task]));
  const matches = found
    .map((hit) => tasksById.get(hit.id))
    .filter((task): task is Task => Boolean(task) && task!.is_trashed === 0)
    .sort((a, b) => a.is_completed - b.is_completed)
    .slice(0, MOST_TASKS);

  const wanted = words.toLowerCase();
  const tasks: Section = { title: 'Tasks', rows: matches.map((t) => taskRow(t, data, words)) };
  const places: Section = {
    title: 'Lists',
    rows: lists(data)
      .filter((entry) => entry.name.toLowerCase().includes(wanted))
      .slice(0, MOST_LISTS)
      .map((entry) => listRow(entry, words)),
  };

  const focus = canFocus ? focusAsked(words) : null;
  const more = parsed ? saysMore(parsed) : false;
  const actions: Section = { title: 'Actions', rows: [] };
  if (parsed?.cleanTitle) {
    const create = createRow(parsed, data);
    const on = more ? null : matches.find(open);
    if (more) actions.rows.push(create);
    if (canFocus && !focus && (more || on)) {
      actions.rows.push({
        key: 'focus',
        icon: 'focus',
        title: `Start a ${data.focusMinutes} minute focus`,
        sub: more ? 'On: this new task' : `On: ${on!.title}`,
        action: {
          kind: 'focus',
          minutes: data.focusMinutes,
          taskId: on?.id,
          taskTitle: on?.title,
          createFirst: more,
        },
      });
    }
    if (!more) {
      actions.rows.push({
        ...create,
        title: `Create task “${parsed.cleanTitle}”`,
        sub: undefined,
        tags: [],
        after: undefined,
      });
    }
  }

  const order = focus
    ? [{ title: 'Start a focus', rows: focusRows(focus.minutes, data.focusMinutes) }, tasks, places, actions]
    : more
      ? [actions, tasks, places]
      : // Finished tasks wait behind the lists, so that Enter does not open one by surprise
        matches.some(open)
        ? [tasks, places, actions]
        : [places, tasks, actions];
  return order.filter((section) => section.rows.length > 0);
}
