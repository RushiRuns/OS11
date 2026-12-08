# Plan 55: The scheduler panel

Approved and built by Claude, 9 December 2026, committed `e824561`.

Also changed: the dragged card (`TaskRowDragOverlay`) steps aside over the day so the outline can be read, a drop counts only on the part of the day on screen, and subtasks are no longer counted as "to place".

## Design

[My Day with the scheduler](../designs/screens/my-day/my-day-scheduler-1340-light.png), with a [dark version](../designs/screens/my-day/my-day-scheduler-1340-dark.png).

## What you will see

- The line under "Today" reads "3 h planned · 3 to place".
- A "To place (3)" line at the bottom of the panel. Open it to see today's tasks that have no time, and drag one onto the day.
- A circle on each block ticks the task off.
- While you drag a task over the day, the outline shows its name as well as the time.

## Choices for you

New behaviour.

| Choice | My suggestion |
|---|---|
| Add the "To place" list? | Yes, closed until you open it. |
| Add the circle on each block? | Yes. A finished block stays, crossed out, so the day still shows what you did. |

## Files

- The files of the panel in `src/renderer/features/lists/scheduler/`, and a new "To place" component there
- `App.tsx` in `src/renderer/`, if dragging from the new list needs it
- `src/renderer/styles/tokens.css`, a new test, and `scripts/rebuild/shot-screens.cjs`

## How it will be checked

Tests, type check, lint and build; pictures in light and dark; and in a throwaway copy of the app: dragging from the new list and from My Day, moving and resizing a block, ticking and unticking on a block, and removing a time.
