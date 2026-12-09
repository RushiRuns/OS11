# Plan 68: Goal page states, period and delete boxes

Approved by the owner with the suggested choices, 9 December 2026. Built and checked 9 December 2026, committed `37f23bc`.

## Design

[Paused](../designs/screens/goal-details/st-goal-paused-light.png), [completed](../designs/screens/goal-details/st-goal-completed-light.png), [archived](../designs/screens/goal-details/st-goal-archived-light.png), [period menu](../designs/screens/goal-details/st-goal-period-light.png), [delete a goal](../designs/screens/goal-details/st-goal-delete-light.png), [delete a key result](../designs/screens/goal-details/st-goal-kr-delete-light.png) and [rename](../designs/screens/goal-details/st-goal-rename-light.png). All have dark versions.

The pictures show two columns with a chart. We keep the rows you chose.

## What you will see

- A paused, completed or archived goal says so under its name: "Paused", "Completed 18 Nov" or "Archived".
- In place of "Check in" it has one button: "Resume", "Reopen" or "Unarchive".
- An archived goal shows its period, rhythm and area as plain text, with no arrows.
- Deleting a goal, from its page or the list, asks in the app's own box. It names what goes, says linked tasks and projects are kept, and that you can undo it.
- Deleting a key result asks the same way, and says you can't undo it.
- While you rename a goal, "Enter saves" shows beside the name.

## Choices for you

New behaviour, or not drawn.

| Choice | My suggestion |
|---|---|
| Picking "This quarter" or "Next quarter". | Saves at once, as drawn. "Cancel" and "Save" show only for custom dates. |
| Esc while renaming. | Puts the old name back. |
| Key results of an archived goal. | Stay editable, as drawn and as today. |

## Files

- `GoalDetail.tsx`, `GoalRow.tsx`, `KeyResultRow.tsx`, `PeriodPopover.tsx` and their stylesheets, in `src/renderer/features/goals/`
- A small shared box for "delete this?" in `src/renderer/components/`
- The tests, and `scripts/rebuild/shot-screens.cjs`

## How it will be checked

Tests, type check, lint and build; pictures in light and dark; and in a throwaway copy of the app: pausing, completing and archiving a goal and bringing it back, changing the period, deleting a goal then undoing it, deleting and cancelling a key result, keyboard only.
