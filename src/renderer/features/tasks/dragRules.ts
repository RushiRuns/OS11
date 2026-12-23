import type { Task } from '@shared/types/task.js';

/**
 * Small pure rules for how a dragged task looks and where it may land.
 * The look (dark layer, white row, shrinking card) and the drop itself both ask these, so the two
 * cannot disagree.
 */

/** What is being carried: a task row, a "To place" item, or a time block */
export type DragKind = 'none' | 'task' | 'to-place' | 'block';

/** Where the pointer is: over the main view, or over the sidebar */
export type DragZone = 'none' | 'main' | 'sidebar';

/** A box the card is laid out in, in window pixels */
export interface DragRect {
  left: number;
  top: number;
  width: number;
  height: number;
}

/** Where in the card the pointer took hold of it */
export interface DragGrab {
  x: number;
  y: number;
}

const SIDEBAR_DROP_ID = /^(list|area|project|tag):/;

/** True for the id of a sidebar row that takes a dropped task */
export function isSidebarDropId(id: string | null | undefined): boolean {
  return typeof id === 'string' && SIDEBAR_DROP_ID.test(id);
}

/** The drop ids that stand for the row of the view that is open now */
export function ownRowIds(activeListId: string, selectedProjectId: string | null): string[] {
  const ids = [`list:${activeListId}`];
  if (/^(area|tag|project):/.test(activeListId)) ids.push(activeListId);
  if (activeListId === 'view_projects' && selectedProjectId) ids.push(`project:${selectedProjectId}`);
  return ids;
}

export interface RefusalInput {
  /** The drop id, without the `tile:` prefix of a project tile */
  overId: string | null;
  activeListId: string;
  selectedProjectId: string | null;
  task?: Pick<Task, 'is_starred'> | null;
}

/**
 * True for a sidebar row that does not take this task: the row of the view that is open, All Tasks,
 * Completed, and Important when the task already has its star.
 */
export function refusesDrop(input: RefusalInput): boolean {
  const { overId, activeListId, selectedProjectId, task } = input;
  if (!overId || !isSidebarDropId(overId)) return false;
  if (overId === 'list:smart_all' || overId === 'list:smart_completed') return true;
  if (ownRowIds(activeListId, selectedProjectId).includes(overId)) return true;
  if (overId === 'list:smart_important' && task?.is_starred === 1) return true;
  return false;
}

export interface ZoneInput {
  /** The pointer's x in window pixels */
  x: number;
  /** Where the sidebar's rows end, from `getSidebarEdge` */
  edge: number;
  sidebarVisible: boolean;
  kind: DragKind;
  keyboard: boolean;
}

/**
 * The part of the window the drag counts as being in. Only a task row held with the pointer can be
 * over the sidebar: "To place" items and time blocks can only land on the time grid, and a drag with
 * the keyboard has no pointer.
 */
export function dragZoneAt(input: ZoneInput): DragZone {
  const { x, edge, sidebarVisible, kind, keyboard } = input;
  if (kind === 'none') return 'none';
  if (keyboard || kind !== 'task' || !sidebarVisible) return 'main';
  return edge > 0 && x <= edge ? 'sidebar' : 'main';
}

export interface ShrinkInput {
  zone: DragZone;
  keyboard: boolean;
  overId: string | null;
  refused: boolean;
}

/** True while the card should be the small box: over a sidebar row that takes the task */
export function shouldShrink(input: ShrinkInput): boolean {
  return (
    input.zone === 'sidebar' &&
    !input.keyboard &&
    !input.refused &&
    isSidebarDropId(input.overId)
  );
}

/** What one drop area of a view looks like while a task is carried */
export type AreaLook = 'dim' | 'clear' | undefined;

/**
 * The look of one area of a view with several drop areas (a group, a day, a column). Over the main
 * view the area under the pointer is clear and the others are dim. Over the sidebar the main view
 * is clear, so no area is marked. An area of `null` is a part that is never cleared (a title, a
 * tool bar): it is dim whenever the main view is.
 */
export function areaLook(zone: DragZone, hoveredArea: string | null, area: string | null): AreaLook {
  if (zone !== 'main') return undefined;
  if (area !== null && area === hoveredArea) return 'clear';
  return 'dim';
}

/** True when the number on a row has gone up since the task was dropped on it */
export function shouldPop(base: number | null, current: number): boolean {
  return base !== null && current > base;
}

/** True at the moment a number should pop: the box has landed and the number is above what it was before the drop */
export function popNow(
  phase: 'waiting' | 'landed' | null,
  before: number | null,
  current: number
): boolean {
  return phase === 'landed' && shouldPop(before, current);
}

/** The tasks of a drop that the Important drop will star: those without a star yet */
export function starTargets(
  ids: string[],
  tasksById: Record<string, Pick<Task, 'is_starred'> | undefined>
): string[] {
  return ids.filter((id) => tasksById[id] && tasksById[id]?.is_starred !== 1);
}

/** The tasks of a drop that the tag drop will tag: those without the tag yet */
export function tagTargets(
  ids: string[],
  tagId: string,
  taskTagsByTaskId: Record<string, string[] | undefined>
): string[] {
  return ids.filter((id) => !(taskTagsByTaskId[id] ?? []).includes(tagId));
}

const round = (value: number, places = 2): number => {
  const factor = 10 ** places;
  return Math.round(value * factor) / factor;
};

/**
 * The transform that makes a card of `width` x `height` a box of `targetWidth` x `targetHeight`
 * while the point it was grabbed by stays where it is under the pointer.
 */
export function shrinkTransform(
  width: number,
  height: number,
  grab: DragGrab | null,
  targetWidth: number,
  targetHeight: number
): string {
  const scaleX = targetWidth / Math.max(1, width);
  const scaleY = targetHeight / Math.max(1, height);
  const grabX = Math.min(width, Math.max(0, grab?.x ?? width / 2));
  const grabY = Math.min(height, Math.max(0, grab?.y ?? height / 2));
  const moveX = (1 - scaleX) * (grabX - width / 2);
  const moveY = (1 - scaleY) * (grabY - height / 2);
  return `translate(${round(moveX)}px, ${round(moveY)}px) scale(${round(scaleX, 4)}, ${round(scaleY, 4)})`;
}

/** A length (px) or a time (ms) from a custom property of `element`; `fallback` when it is not set */
export function readCssNumber(element: Element, name: string, fallback: number): number {
  if (typeof getComputedStyle !== 'function') return fallback;
  const raw = getComputedStyle(element).getPropertyValue(name).trim();
  const value = Number.parseFloat(raw);
  if (!Number.isFinite(value)) return fallback;
  if (raw.endsWith('ms')) return value;
  if (raw.endsWith('s')) return value * 1000;
  return value;
}

/** The text of a custom property of `element`, such as an easing curve */
export function readCssText(element: Element, name: string, fallback: string): string {
  if (typeof getComputedStyle !== 'function') return fallback;
  return getComputedStyle(element).getPropertyValue(name).trim() || fallback;
}

/** True when the person asked for less motion. The page's CSS rule for it does not stop animations made in code. */
export function prefersReducedMotion(): boolean {
  return (
    typeof window !== 'undefined' &&
    typeof window.matchMedia === 'function' &&
    window.matchMedia('(prefers-reduced-motion: reduce)').matches
  );
}
