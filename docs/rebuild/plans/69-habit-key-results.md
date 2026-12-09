# Plan 69: Habit key results, and Save on a wrong value

Approved by the owner with the suggested choices, 9 December 2026. Built and checked 9 December 2026, committed `41dd921`.

## Design

[Habit](../designs/screens/goal-details/st-goal-habit-light.png), [wrong value](../designs/screens/goal-details/st-goal-kr-error-light.png) and [updating a number](../designs/screens/goal-details/st-goal-update-light.png). All have dark versions.

## What you will see

- An open habit row shows this week, Monday to Sunday, as seven boxes. Done days are ticked and today is outlined.
- Above them: "2 of 5 days this week" and a "Done today" button.
- Below them: "1 week streak · 8 days this quarter". Check-ins and linked work stay underneath.
- "Save changes" and "Add key result" are switched off while start and target are the same, or a habit is not 1 to 7 days.
- Under "Update number", while you type: "Enter saves a check-in and keeps On track · Esc cancels".

## Choices for you

New behaviour, or not drawn.

| Choice | My suggestion |
|---|---|
| Clicking another day of this week. | An earlier day can be ticked or unticked. A coming day can't. |
| A goal with custom dates. | "8 days in this period" instead of "this quarter". |
| A goal that is paused, completed or archived. | The week shows, but nothing can be ticked. |

## Files

- `KeyResultRow.tsx`, `KeyResultModal.tsx` and their stylesheets, in `src/renderer/features/goals/`
- The tests, and `scripts/rebuild/shot-screens.cjs`

No database change: ticking a day already saves it by date.

## How it will be checked

Tests, type check, lint and build; pictures in light and dark; and in a throwaway copy of the app: ticking today and earlier days, a week that crosses into a new month, wrong start, target and day values, updating a number, keyboard only.
