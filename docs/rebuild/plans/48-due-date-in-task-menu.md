# Plan 48: Due date in the task's right-click menu

Approved and built by Claude, 8 December 2026. The tag screen fault was confirmed first; its fix is in `TagView.tsx`, which also had to change.

## Design

[Right-click menu](../designs/screens/my-day/my-day-context-1340-light.png) and [with the date pop-up](../designs/screens/my-day/opt-menu-1-date-light.png). Both have dark versions.

## What you will see

- A "Due date" row: "Today", "Tomorrow", "Next week" and a calendar button. The task's current choice is shaded.
- The calendar button opens the same date pop-up as now, beside the menu. The "Set Due Date..." row goes.
- Sentence-style words: "Star task", "Start timer", "Delete task".

## A fault it fixes

On a tag screen, picking a due date or a priority flag in this menu saves nothing. This is from reading the code; I will confirm it in the throwaway copy first.

## Choices for you

New behaviour.

| Choice | My suggestion |
|---|---|
| Add the three one-click dates? "Next week" is seven days from today, as in the date pop-up. | Yes. |
| When a task already has a time, keep the time and change only the day? | Yes. |

## Files

- `TaskContextMenu.tsx` and its stylesheet, in `src/renderer/features/tasks/`
- `src/renderer/styles/tokens.css`, a new test, and `scripts/rebuild/shot-screens.cjs`

## How it will be checked

Tests, type check, lint and build; pictures in light and dark; and in a throwaway copy of the app: each date button, the calendar and a priority flag, on My Day and on a tag screen.
