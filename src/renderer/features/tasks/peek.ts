import { create } from 'zustand';
import type { Task } from '@shared/types/task.js';
import type { Attachment } from '@shared/types/index.js';
import { IPC } from '@shared/ipc-channels.js';
import { ipc } from '../../services/ipc.js';
import { useAttachmentStore } from '../../stores/attachmentStore.js';
import { useShortcutStore, matchesShortcut } from '../../stores/shortcutStore.js';
import { isChoiceOpen } from '../../hooks/useKeyboardShortcuts.js';

export const PEEK_REST_MS = 1000;
export const PEEK_HOLD_MS = 500;
/** Time to move the pointer from the title onto the card */
const PEEK_LEAVE_MS = 150;

export interface Peek {
  task: Task;
  notes: string;
  subtasks: Task[];
  files: string[];
  /** Where the row and its title are on the screen */
  anchor: { top: number; bottom: number; left: number };
  by: 'pointer' | 'keys';
  openDetail?: () => void;
}

/** What a row tells the peek about itself */
export interface PeekRow {
  task: Task;
  notes: string;
  element: HTMLElement;
  openDetail?: () => void;
}

export const usePeek = create<{ peek: Peek | null }>(() => ({ peek: null }));

let opening: ReturnType<typeof setTimeout> | undefined;
let leaving: ReturnType<typeof setTimeout> | undefined;
/** Raised to drop a card that is still being read */
let turn = 0;
/** The finish key while it is down on a row */
let press: { taskId: string; code: string; long: boolean } | null = null;

const isTyping = (target: EventTarget | null) =>
  target instanceof HTMLElement && (target.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(target.tagName));
const isInCard = (target: EventTarget | null) =>
  target instanceof Element && target.closest('[data-peek-card]') !== null;

function onKeyDown(e: KeyboardEvent): void {
  const finishKeys = useShortcutStore.getState().shortcuts['complete_task'] || ['Space'];
  if (e.key === 'Escape') {
    closePeek();
  } else if (!isTyping(e.target) && matchesShortcut(e, finishKeys)) {
    // The key still held from opening the card repeats: that is not a second press
    if (!e.repeat) {
      const open = usePeek.getState().peek?.openDetail;
      closePeek();
      open?.();
    }
  } else {
    closePeek();
    return;
  }
  e.preventDefault();
  e.stopImmediatePropagation();
}

const onOutside = (e: Event) => {
  if (!isInCard(e.target)) closePeek();
};

function listen(on: boolean): void {
  const change = on ? 'addEventListener' : 'removeEventListener';
  window[change]('keydown', onKeyDown as EventListener, true);
  window[change]('pointerdown', onOutside, true);
  window[change]('scroll', onOutside, true);
  window[change]('resize', closePeek);
  window[change]('blur', closePeek);
}

export function closePeek(): void {
  turn++;
  clearTimeout(opening);
  clearTimeout(leaving);
  if (!usePeek.getState().peek) return;
  listen(false);
  usePeek.setState({ peek: null });
}

/** Reads what there is to show; a task with no notes, subtasks or files has no card */
async function read({ task, notes }: PeekRow): Promise<Pick<Peek, 'task' | 'notes' | 'subtasks' | 'files'> | null> {
  const hasFiles = (useAttachmentStore.getState().countsByTaskId[task.id] ?? 0) > 0;
  const [subtasks, files] = await Promise.all([
    ipc.invoke<Task[]>(IPC.TASKS.GET_SUBTASKS, task.id).catch(() => [] as Task[]),
    hasFiles
      ? ipc.invoke<Attachment[]>(IPC.ATTACHMENTS.GET_ALL, task.id).catch(() => [] as Attachment[])
      : Promise.resolve([] as Attachment[]),
  ]);
  const content = {
    task,
    notes,
    subtasks: (subtasks ?? []).filter((t) => !t.is_trashed),
    files: (files ?? []).map((file) => file.original_name || file.filename),
  };
  return content.notes || content.subtasks.length || content.files.length ? content : null;
}

async function show(row: PeekRow, by: Peek['by']): Promise<boolean> {
  const mine = ++turn;
  const content = await read(row);
  if (mine !== turn || !content || !row.element.isConnected || isChoiceOpen()) return false;
  const box = row.element.getBoundingClientRect();
  const title = (row.element.querySelector('[data-peek-title]') ?? row.element).getBoundingClientRect();
  if (!usePeek.getState().peek) listen(true);
  usePeek.setState({
    peek: {
      ...content,
      anchor: { top: box.top, bottom: box.bottom, left: title.left },
      by,
      openDetail: row.openDetail,
    },
  });
  return true;
}

/** The pointer has come to a title */
export function restOnTitle(row: PeekRow): void {
  clearTimeout(leaving);
  if (usePeek.getState().peek?.task.id === row.task.id) return;
  closePeek();
  opening = setTimeout(() => void show(row, 'pointer'), PEEK_REST_MS);
}

/** The pointer has left the title or the card; a card opened with the keyboard stays */
export function leavePeek(): void {
  const peek = usePeek.getState().peek;
  if (peek?.by === 'keys') return;
  clearTimeout(opening);
  if (!peek) turn++;
  else leaving = setTimeout(closePeek, PEEK_LEAVE_MS);
}

export function stayOnPeek(): void {
  clearTimeout(leaving);
}

/** The finish key went down on a row: letting go soon finishes the task, holding peeks */
export function pressFinishKey(code: string, row: PeekRow): void {
  closePeek();
  const mine = { taskId: row.task.id, code, long: false };
  press = mine;
  opening = setTimeout(async () => {
    mine.long = true;
    mine.long = (await show(row, 'keys')) || press !== mine;
  }, PEEK_HOLD_MS);
}

/** True for a short press, which is the one that finishes the task */
export function releaseFinishKey(code: string, taskId: string): boolean {
  const mine = press;
  if (!mine || mine.taskId !== taskId || mine.code !== code) return false;
  press = null;
  if (mine.long) return false;
  clearTimeout(opening);
  return true;
}

/** The row lost the keyboard while the key was down */
export function dropFinishKey(): void {
  if (!press) return;
  press = null;
  clearTimeout(opening);
}
