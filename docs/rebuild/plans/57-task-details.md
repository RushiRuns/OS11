# Plan 57: Task details

Approved and built by Claude, 9 December 2026, committed `9fc057a`. Also fixed: Enter and Space on the panel's buttons no longer go to the open task (Space on one would tick it).

## Design

[Task details](../designs/screens/task-details/detail-full-1340-light.png), [Add property](../designs/screens/task-details/detail-property-1340-light.png), [a waiting task](../designs/screens/task-details/detail-waiting-1340-light.png) and [subtasks](../designs/screens/task-details/detail-project-task-1340-light.png). All have dark versions.

## What you will see

- A paperclip at the bottom left adds a file or a link. "Attachments" leaves "Add property".
- A reminder for today shows only its time, such as "9:15 AM".
- "Add property" gains "Tag", and the small "+" beside your tags goes.
- Finished subtasks fold under "Completed (1)".
- A waiting task reads "Prof. Rao, until 20 Nov" instead of "(Until 2026-11-20)".
- A task with no key result reads "None".

The date and time boxes in the reminder pop-up change in plan 58.

## Choices for you

New behaviour.

| Choice | My suggestion |
|---|---|
| What does the paperclip do? | Opens a small menu: Add file, Add link. |
| The design has no "History" line. Keep it? | Yes, beside the paperclip, when a task has a history. |
| Fold finished subtasks? | Yes, closed until you open it. |

## Files

- `DetailPanel.tsx` and its stylesheet, in `src/renderer/features/tasks/`
- `src/renderer/styles/tokens.css`, the tests, and `scripts/rebuild/shot-screens.cjs`

## How it will be checked

Tests, type check, lint and build; pictures in light and dark; and in a throwaway copy of the app: adding a file link, a tag and a reminder, ticking and unticking subtasks, a waiting task, History, and a narrow window.
