# Plan 53: The area screen

Approved and built by Claude, 8 December 2026, committed `8e1671e`.

Also changed: `App.tsx` and the drop rule (`schedulerCollision.ts`), so a task dropped on a tile goes into that project and not a neighbouring one.

## Design

[Area](../designs/screens/areas-tags/area-1340-light.png), with a dark version.

## What you will see

- The area's projects become small tiles above the tasks: name, next task, pie and "11 open". A dashed "+" tile makes a new project.
- The progress bar and its percentage go. The pie shows the progress.
- "+ New Project" becomes a dots menu: New project, Edit area, Delete area. They work as they do on a right-click in the sidebar.
- Dragging a task onto a tile still moves it into that project.
- On Area and Someday, a very long title is cut off. Today it makes a narrow window scroll sideways.

The labels under tasks ("Anytime", "Someday", "Waiting") stay.

## Choices for you

New behaviour.

| Choice | My suggestion |
|---|---|
| Move the projects above the tasks, as tiles? | Yes. |
| Which task is a project's "next" one? | The one due soonest. If none has a date, the first in the project's list. |

## Files

- `AreaView.tsx` and its stylesheet, in `src/renderer/features/areas/`
- `SomedayView.module.css` in `src/renderer/features/gtd/`
- `src/renderer/styles/tokens.css`, a new test, and `scripts/rebuild/shot-screens.cjs`

## How it will be checked

Tests, type check, lint and build; pictures in light and dark; and in a throwaway copy of the app: opening a tile, the "+" tile, each menu item, dragging a task onto a tile, an area with no projects, and a narrow window.
