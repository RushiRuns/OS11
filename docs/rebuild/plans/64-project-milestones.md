# Plan 64: Milestones above a project's list

Approved by the owner with the suggested choices, 9 December 2026. Built and checked 9 December 2026, committed `f9e403b`.

## Design

[Project list](../designs/screens/projects/project-list-1340-light.png), with a [dark version](../designs/screens/projects/project-list-1340-dark.png).

## What you will see

- Above a project's task list, a grey box like the one on My Day: each milestone's date, its name and how far off it is ("in 12 days").
- A project with no open milestone shows no box.
- The Milestones window gets the app's own date box in place of the Windows one.

## Choices for you

New behaviour.

| Choice | My suggestion |
|---|---|
| Which milestones? | Those not done, soonest first. |
| One whose date has passed. | It stays, with its date in red and "3 days ago". |
| Clicking one. | Opens the Milestones window. |
| A project with many. | The first three, then "2 more", which opens the window. |
| Board, calendar and table views. | No box. Only the list, as drawn; the timeline already shows milestones. |

## Files

- `ProjectListView.tsx`, `MilestonesModal.tsx` and its stylesheet, and a new box with its stylesheet, in `src/renderer/features/projects/`
- The tests, and `scripts/rebuild/shot-screens.cjs`

## How it will be checked

Tests, type check, lint and build; pictures in light and dark; and in a throwaway copy of the app: no milestones, past, today and far dates, adding and finishing one, long names, and narrow windows.
