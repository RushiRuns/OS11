# Plan 50: Waiting For

Approved and built by Claude, 8 December 2026. The shared `DropdownMenu` also changed (a heading line in menus), and two older checks were updated for the new wording and the removed numbers.

## Design

[Waiting For](../designs/screens/lists/waiting-1340-light.png), [its row menu](../designs/screens/lists/view-waiting-menu-light.png) and [the edit box](../designs/screens/lists/view-waiting-edit-light.png). All have dark versions.

## What you will see

- One list, ordered by follow-up date. Tasks without a date are last.
- Each row: the title, and under it who you are waiting on and "Follow up yesterday", "in 2 days" or "24 Nov". Late ones are red.
- "1 follow-up overdue" in red under the title, in place of the numbers beside it.
- "Followed up" and the dots menu appear when you point at a row or reach it with the keyboard.
- The "Edit follow-up" box opens beside the row, in the design's look, with "Cancel" and "Save".

## Choices for you

New behaviour.

| Choice | My suggestion |
|---|---|
| Replace the "Overdue", "Upcoming" and "No date" sections with one list? | Yes. |
| Show the two row actions only on pointing or keyboard, not all the time? | Yes. |

## Files

- `WaitingForView.tsx`, `WaitingPopover.tsx` and their stylesheets, in `src/renderer/features/gtd/`
- `src/renderer/styles/tokens.css`, a new test, and `scripts/rebuild/shot-screens.cjs`

## How it will be checked

Tests, type check, lint and build; pictures in light and dark; and in a throwaway copy of the app: the order, "Followed up", each menu item, saving and cancelling the edit box, search, and opening a task.
