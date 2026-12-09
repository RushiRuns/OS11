# Plan 58: Task menu, date pop-up and date boxes

Approved by the owner with the suggested choices, 9 December 2026. Built and checked 9 December 2026, committed `2f24908`.

## Design

[Task menu](../designs/screens/my-day/my-day-context-1340-light.png), [its date pop-up](../designs/screens/my-day/opt-menu-1-date-light.png), [Move for several tasks](../designs/screens/my-day/opt-select-4-move-light.png), [reminder](../designs/screens/task-details/detail-reminder-1340-light.png) and [editing a follow-up](../designs/screens/lists/view-waiting-edit-light.png). All have dark versions.

## What you will see

- In a task's menu, the priority flags are filled with their colours.
- The date pop-up opened from that menu drops "Today, Tomorrow, Next week": the menu already has them.
- In every date pop-up, the "Time" tick box becomes a line reading "All day" or the time.
- "Move" for several selected tasks gains "Waiting for...", "Anytime" and "Someday".
- The reminder pop-up and the follow-up box get the app's own date and time boxes, reading "18 Nov 2026" and "9:00 AM", in place of the Windows ones.

Date boxes on other screens change when those screens are done.

## Choices for you

New behaviour.

| Choice | My suggestion |
|---|---|
| Which times can you pick? Today there are six. | A list every 30 minutes, and you can type any time. |
| You pick a time on a task that already has a date. | It applies at once. |
| What does "Waiting for..." do with several tasks? | Asks once who you are waiting on, then marks them all. |
| What do "Anytime" and "Someday" do with several tasks? | The same as for one task: they move there and lose their due date. |

## Files

- `DatePicker.tsx` and its stylesheet, and new date and time box components, in `src/renderer/components/`
- `TaskContextMenu.tsx`, `BulkActionBar.tsx`, `DetailPanel.tsx` and their stylesheets, in `src/renderer/features/tasks/`
- `WaitingPopover.tsx` and its stylesheet, in `src/renderer/features/gtd/`
- `src/renderer/styles/tokens.css`, the tests, and `scripts/rebuild/shot-screens.cjs`

## How it will be checked

Tests, type check, lint and build; pictures in light and dark; and in a throwaway copy of the app: setting a date and time from both places, each new "Move" line with several tasks, adding a reminder, editing a follow-up, the keyboard, and Escape closing one thing at a time.
