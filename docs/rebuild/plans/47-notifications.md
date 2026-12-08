# Plan 47: Notifications

Approved and built by Claude, 8 December 2026. The alert list now also reloads each time the panel opens; before, it loaded only when the app started.

## Design

[Notifications](../designs/screens/menus/notifications-1340-light.png). It has a dark version.

## What you will see

- Alerts under Today, Yesterday and Earlier, each with a drawn icon and a blue dot while unread.
- "Mark all as read" at the top; the number unread and "Clear history" at the bottom.
- No emoji, also not the tomato inside the titles of focus alerts.

## Choices for you

The first four are new behaviour.

| Choice | My suggestion |
|---|---|
| Open it as a small panel under the bell, in place of the drawer from the side? | Yes. |
| Add the All, Tasks and Focus filter? | Yes. |
| Put one day's focus alerts into one row, such as "12 focus session updates"? | Yes. |
| Add "Complete" and "Snooze" on a task's alert, shown when you point at it? Snooze offers 15 minutes, 1 hour or tomorrow 8 AM, as the Windows notification does. | Yes. |

## Files

- `NotificationCenter.tsx` and its stylesheet, in `src/renderer/features/notifications/`
- `src/main/services/pomodoro/PomodoroService.ts`, for the two titles only
- `src/renderer/styles/tokens.css`, a new test, and `scripts/rebuild/shot-screens.cjs`

## How it will be checked

Tests, type check, lint and build; pictures in light and dark; and in a throwaway copy of the app: filter, open a task from an alert, complete, snooze, mark all as read and clear.
