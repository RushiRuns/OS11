# Plan 67: New goal and check-in windows

Approved by the owner with the suggested choices, 9 December 2026. Built and checked 9 December 2026, committed `6897959`.

## Design

[New goal](../designs/screens/goals/goal-new-1340-light.png), [its period menu](../designs/screens/goals/nx-newgoal-1-period-light.png), [wrong dates](../designs/screens/goals/st-goalnew-error-dates-light.png), [check-in](../designs/screens/goals/goal-checkin-1340-light.png) and [check-in notes](../designs/screens/goals/st-checkin-note-light.png). All have dark versions.

## What you will see

- New goal has a "Why this matters" line under the name.
- "Rhythm" becomes a menu: Daily, Weekly, Every 2 weeks, Monthly.
- Custom dates use the app's own date box, not the Windows one, here and on the goal page.
- The wrong-dates message shows once, under the dates, not also at the bottom of the window.
- In the check-in window, a number has "−" and "+" beside it.
- A note box grows as you type, so a long note is not cut to one line.
- The date under the title reads "Wed, 9 Dec".

## Choices for you

New behaviour, or not drawn.

| Choice | My suggestion |
|---|---|
| "Add property" in New goal. No picture shows what it offers. | It adds one thing, the area. |
| How much "−" and "+" change a number. | By 1. You can still type any value. |
| Enter inside a note. | Starts a new line. Ctrl + Enter still saves. |

A large number stays as "1250", not "1,250": the box takes digits only.

## Files

- `CreateGoalModal.tsx`, `CheckInSheet.tsx`, `PeriodSelector.tsx` and their stylesheets, in `src/renderer/features/goals/`
- The tests, and `scripts/rebuild/shot-screens.cjs`

No database change: a goal can already store its reason, rhythm and area.

## How it will be checked

Tests, type check, lint and build; pictures in light and dark; and in a throwaway copy of the app: creating goals with every field, wrong dates, a check-in with several key results, long notes and long names, keyboard only.
