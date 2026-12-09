# Plan 62: Peek at a task

Approved by the owner with the suggested choices, 9 December 2026. Built and checked 9 December 2026, committed `b5db883`, with `e3b717d` for the stylesheet room.

## Design

From the task row guide: [peek](../designs/screens/task-row/row-details-b-light.png), with a [dark version](../designs/screens/task-row/row-details-b-dark.png).

## What you will see

- Rest the pointer on a task's title, or hold Space on a clicked row: a small card opens under the row.
- The card shows the title, list and due date, notes, subtasks ("1 of 2" done) and file names. You can read it, not change it.
- Esc closes it. While it is open, a press of Space opens the task's details.

Not built: the line of keys at the foot of that picture, which only explains the picture.

**Room in the stylesheet first.** Only 759 bytes are left of its limit. Quick add, the quick bar, the mini timer and Focus mode will load when opened instead of at start. This frees about 3,800 bytes (tried and undone). They look and work the same.

## Choices for you

New behaviour.

| Choice | My suggestion |
|---|---|
| What opens it with the pointer? | Resting on the title for one second, not anywhere on the row. |
| Space completes a task today. How can holding it also peek? | A short press completes, now when you let go. Holding half a second peeks and completes nothing. |
| A task with no notes, subtasks or files. | No card. |
| When does it close by itself? | When the pointer leaves the title and the card, and on a click or scroll. |
| Which screens? | Every screen with task rows. |

## Files

- `TaskCard.tsx`, and a new peek card with its stylesheet, in `src/renderer/features/tasks/`
- `src/renderer/App.tsx`
- `src/renderer/styles/tokens.css`, the tests, and `scripts/rebuild/shot-screens.cjs`

The test for row keys will change, because Space will complete on release.

## How it will be checked

Tests, type check, lint and build; pictures in light and dark; and in a throwaway copy of the app: short and long presses of Space, resting and moving the pointer, a row near the bottom of the window, narrow windows, and opening quick add, the quick bar, the mini timer and Focus mode.
