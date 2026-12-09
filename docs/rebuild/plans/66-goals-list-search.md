# Plan 66: Goals list and its search

Approved by the owner with the suggested choices, 9 December 2026. Built and checked 9 December 2026, committed `88382f0`.

## Design

[Goals list](../designs/screens/goals/goals-1340-light.png), [folded groups open](../designs/screens/goals/st-goals-sections-open-light.png) and [search](../designs/screens/goals/st-goals-search-light.png). All have dark versions.

## What you will see

- The grey line under a goal says what comes next: "3 key results · next check-in 25 Nov", or "check-in was due 15 Nov". It replaces "Check in weekly".
- A paused goal reads "1 key result · Q4 2026". A completed one reads "Completed 24 Sep · Q3 2026", an archived one "Archived · Q2 2026".
- When search finds a goal through one of its key results, the goal shows "Key result: Open bugs under control" with the typed letters marked.
- Search opens the Completed and Archived groups when the match is inside. Today it stays hidden in a folded group.

## Choices for you

New behaviour, or not drawn.

| Choice | My suggestion |
|---|---|
| The "Check in" button. The pictures show it only on the row you point at. | Keep it showing on a goal that is due. Show it on other rows only when you point at them. |
| The three dots beside search. No picture shows what they open. | Leave them out. |
| A goal with no key results. | "No key results yet". |

## Files

- `GoalsView.tsx`, `GoalRow.tsx` and their stylesheets, in `src/renderer/features/goals/`
- The tests, and `scripts/rebuild/shot-screens.cjs`

## How it will be checked

Tests, type check, lint and build; pictures in light and dark; and in a throwaway copy of the app: goals that are due, not yet due, paused, completed and archived, and search by goal name and by key result name, by mouse and keyboard.
