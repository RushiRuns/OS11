import { closestCenter, pointerWithin, type CollisionDetection } from '@dnd-kit/core';

/**
 * Where the sidebar's rows end, in window pixels: the right edge of the rightmost sidebar row, or 0
 * when there is none. The collision rule below and the dark layer (which moves to the sidebar when
 * the pointer is left of this edge) both use it, so the layer and the drop target cannot disagree.
 */
export function getSidebarEdge(
  containers: ReadonlyArray<{ id: string | number; data: { current?: { type?: unknown } } }>,
  rects: { get(id: string | number): { right: number } | undefined }
): number {
  return Math.max(
    0,
    ...containers
      .filter((c) => c.data.current?.type === 'sidebar-item')
      .map((c) => rects.get(c.id)?.right ?? 0)
  );
}

/** The kind of a drop area that is one day of a project's calendar */
export const CALENDAR_DAY_TYPE = 'calendar-day';

const CALENDAR_DAY_PREFIX = 'cal-day:';

/** The drop id of one day of a project's calendar, from its local YYYY-MM-DD */
export function calendarDayId(date: string): string {
  return `${CALENDAR_DAY_PREFIX}${date}`;
}

/** The local YYYY-MM-DD of a calendar day's drop id, or null for any other id */
export function calendarDayOf(id: string | number | null | undefined): string | null {
  const match = /^cal-day:(\d{4}-\d{2}-\d{2})$/.exec(String(id ?? ''));
  return match ? match[1] : null;
}

/**
 * Custom collision detection for the single shared DndContext.
 *
 * Rules (per §6.4 and design decisions):
 * 1. If pointer is inside the visible part of the scheduler's grid, returns ONLY 'scheduler-grid'.
 *    A drag from the "To place" list has no other target.
 * 2. If active drag item is a 'time-block':
 *    - If pointer is inside 'my-day-list-drop-zone', returns ONLY 'my-day-list-drop-zone'.
 *    - Otherwise returns empty [] (outside both, drop is cancelled, cursor shows not-allowed).
 *    - Task rows are excluded from collision so nesting and reordering are suppressed.
 * 3. Otherwise (task row or list drag), excludes 'scheduler-grid' and 'my-day-list-drop-zone'.
 *    - If the pointer is in the sidebar's column, returns the sidebar item under it, or nothing.
 *      Sidebar items sit side by side, and the dragged row's centre can be far from the pointer.
 *    - On a project's calendar the days are the only targets, and the pointer must be on one: over the
 *      month header, the weekday row or the gaps there is none.
 *    - An area's project tile takes the drop only while the pointer is on it.
 *    - On Planned, picks from what is on the same line as the pointer, so the day is the one pointed at.
 *    - Otherwise runs standard closestCenter collision for list rows.
 */
export const schedulerCollisionDetection: CollisionDetection = (args) => {
  const { active, droppableContainers, droppableRects, pointerCoordinates } = args;

  if (!pointerCoordinates) {
    return closestCenter(args);
  }

  const isTimeBlock = active.data?.current?.type === 'time-block';

  // 1. Check if pointer is inside scheduler-grid rect
  const schedulerGridContainer = droppableContainers.find(
    (c) => c.id === 'scheduler-grid'
  );

  let isPointerOverScheduler = false;
  if (schedulerGridContainer) {
    const gridRect =
      schedulerGridContainer.node.current?.getBoundingClientRect() ??
      droppableRects.get(schedulerGridContainer.id);
    // The grid is a whole day long: only what its scroll box shows can take a drop
    const viewRect = schedulerGridContainer.node.current
      ?.closest?.('[data-testid="scheduler-scroll-container"]')
      ?.getBoundingClientRect();
    const isInside = (rect: { left: number; right: number; top: number; bottom: number }) =>
      pointerCoordinates.x >= rect.left &&
      pointerCoordinates.x <= rect.right &&
      pointerCoordinates.y >= rect.top &&
      pointerCoordinates.y <= rect.bottom;
    isPointerOverScheduler = Boolean(
      gridRect && isInside(gridRect) && (!viewRect || isInside(viewRect))
    );
  }

  if (isPointerOverScheduler && schedulerGridContainer) {
    return [
      {
        id: 'scheduler-grid',
        data: schedulerGridContainer.data.current,
      },
    ];
  }

  if (active.data?.current?.type === 'to-place') {
    return [];
  }

  // 2. If active item is a time-block:
  if (isTimeBlock) {
    const myDayListContainer = droppableContainers.find(
      (c) => c.id === 'my-day-list-drop-zone'
    );
    if (myDayListContainer) {
      const listRect =
        myDayListContainer.node.current?.getBoundingClientRect() ??
        droppableRects.get(myDayListContainer.id);
      if (
        listRect &&
        pointerCoordinates.x >= listRect.left &&
        pointerCoordinates.x <= listRect.right &&
        pointerCoordinates.y >= listRect.top &&
        pointerCoordinates.y <= listRect.bottom
      ) {
        return [
          {
            id: 'my-day-list-drop-zone',
            data: myDayListContainer.data.current,
          },
        ];
      }
    }
    // Time block is outside both grid and list -> no target
    return [];
  }

  // 3. Otherwise (task row or list reordering drag):
  // Exclude scheduler-grid and my-day-list-drop-zone from collision candidates
  const filteredContainers = droppableContainers.filter(
    (c) => c.id !== 'scheduler-grid' && c.id !== 'my-day-list-drop-zone'
  );

  const isSidebarItem = (c: (typeof filteredContainers)[number]) =>
    c.data.current?.type === 'sidebar-item';
  const sidebarItems = filteredContainers.filter(isSidebarItem);
  const sidebarRight = getSidebarEdge(sidebarItems, droppableRects);

  if (pointerCoordinates.x <= sidebarRight) {
    return pointerWithin({ ...args, droppableContainers: sidebarItems });
  }

  // A calendar's days: only the one under the pointer takes the drop, never the nearest by centre.
  // A day scrolled out of the grid still has a box under the header, so the grid's own box clips it.
  const calendarDays = filteredContainers.filter((c) => c.data.current?.type === CALENDAR_DAY_TYPE);
  if (calendarDays.length > 0) {
    const shownDays = calendarDays.filter((c) => {
      const view = c.node.current?.parentElement?.getBoundingClientRect();
      return (
        !view ||
        (pointerCoordinates.x >= view.left &&
          pointerCoordinates.x <= view.right &&
          pointerCoordinates.y >= view.top &&
          pointerCoordinates.y <= view.bottom)
      );
    });
    return pointerWithin({ ...args, droppableContainers: shownDays });
  }

  const isProjectTile = (c: (typeof filteredContainers)[number]) =>
    c.data.current?.type === 'project-tile';
  const onTile = pointerWithin({
    ...args,
    droppableContainers: filteredContainers.filter(isProjectTile),
  });
  if (onTile.length > 0) {
    return onTile;
  }

  const listContainers = filteredContainers.filter((c) => !isSidebarItem(c) && !isProjectTile(c));

  // An empty or closed group has no tasks to aim at: the pointer on its row is enough
  const onEmptyGroup = pointerWithin({
    ...args,
    droppableContainers: listContainers.filter((c) => c.data.current?.takesWholeRow),
  });
  if (onEmptyGroup.length > 0) {
    return onEmptyGroup;
  }
  const onPointerLine = listContainers.filter((c) => {
    const rect = c.data.current?.type === 'planned-group' ? droppableRects.get(c.id) : undefined;
    return rect && pointerCoordinates.y >= rect.top && pointerCoordinates.y <= rect.bottom;
  });

  return closestCenter({
    ...args,
    droppableContainers: onPointerLine.length > 0 ? onPointerLine : listContainers,
  });
};
