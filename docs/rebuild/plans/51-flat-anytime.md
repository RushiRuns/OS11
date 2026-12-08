# Plan 51: A flat Anytime list, lines under titles, and "Due date"

Approved and built by Claude, 8 December 2026. The line under Inbox and Important also needed `TaskListHeader.tsx`, and older checks of the old default were updated.

## Design

[Anytime](../designs/screens/lists/anytime-1340-light.png), [grouped](../designs/screens/lists/view-anytime-grouped-light.png), [Inbox](../designs/screens/lists/inbox-1340-light.png), [Important](../designs/screens/lists/important-1340-light.png) and [task details](../designs/screens/my-day/my-day-detail-1340-light.png). All have dark versions.

## What you will see

- Anytime opens as one flat list. "Group by" (Area, Project, None) moves into the dots menu.
- A grey line under three titles: Inbox "Capture now, sort later", Important "Your starred tasks", Anytime "No date, ready whenever you are".
- In the task details, "When" is called "Due date".

## Choices for you

New behaviour.

| Choice | My suggestion |
|---|---|
| Make Anytime flat by default? If you already picked Area or Project, that stays. | Yes. It is your rule for lists. |
| Show the grey line in place of the number beside these three titles? The sidebar still shows the numbers. | Yes. |

## Files

- `AnytimeView.tsx` in `src/renderer/features/gtd/`
- `TaskList.tsx` and `DetailPanel.tsx`, in `src/renderer/features/tasks/`
- Their stylesheets, a new test, and `scripts/rebuild/shot-screens.cjs`

## How it will be checked

Tests, type check, lint and build; pictures in light and dark; and in a throwaway copy of the app: each "Group by" choice, that it is remembered, and setting a due date from the task details.
