# Plan 54: The schedule box on My Day

Approved and built by Claude, 9 December 2026, committed `b128cb6`.

## Design

[My Day](../designs/screens/my-day/Main.png), [dark](../designs/screens/my-day/my-day-1340-dark.png) and [with a task open](../designs/screens/my-day/my-day-detail-1340-light.png).

## What you will see

- A grey box under the date lists today's tasks that have a time, earliest first: the start time and the title.
- The rows below stop showing the time range, so a time appears once.
- No box when no task has a time, while you search, or while the scheduler is open (it shows the same thing).

## Choices for you

New behaviour.

| Choice | My suggestion |
|---|---|
| Add the box and take the time range off the rows? | Yes. |
| What does clicking a line do? | Opens the scheduler at that task, as clicking the time under a row does today. |
| Keep a finished task in the box? | No. The box shows what is still to do. |

## Files

- A new box component and its stylesheet, in `src/renderer/features/lists/`
- `TaskList.tsx` and `TaskCard.tsx` in `src/renderer/features/tasks/`
- `src/renderer/styles/tokens.css`, a new test, and `scripts/rebuild/shot-screens.cjs`

## How it will be checked

Tests, type check, lint and build; pictures in light and dark; and in a throwaway copy of the app: placing and removing a time, ticking a timed task, clicking a line, search, the scheduler and details panels, and a narrow window.
