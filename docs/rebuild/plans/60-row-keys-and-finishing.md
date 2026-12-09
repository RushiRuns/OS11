# Plan 60: Row keys, finishing a task, time groups

Approved by the owner with the suggested choices, 9 December 2026. Built and checked 9 December 2026, committed `88625b6`.

## Design

From the task row guide: [keys and long titles](../designs/screens/task-row/row-details-b-light.png), [finishing a task](../designs/screens/task-row/row-details-d-light.png) and [time groups](../designs/screens/task-row/row-details-a-light.png). All have dark versions. The preview card in the first picture belongs to plan 62.

## What you will see

- On the row you clicked or reached with Tab, without opening its details: Space finishes the task, E edits its title, Enter opens its details, and number keys set the priority. This works on every list. Today these rows answer only to Enter, which edits the title.
- A long title on that row shows on two lines instead of one.
- Finishing a task that has open subtasks asks "Complete all 2 subtasks too?", with "Complete all" and "Undo". If you ignore it, they stay open.
- With "Group by: Time", headings read "Morning · 2", and an empty part of the day says "Nothing for this afternoon". Other groupings stay as they are.

## Choices for you

New behaviour.

| Choice | My suggestion |
|---|---|
| Enter edits the title today. The design makes it open the details. | Follow the design. E, F2 and double-click edit the title. |
| Which number sets which priority? The design stops at 3. | 1 Low, 2 Medium, 3 High, 4 Critical, 0 none. |
| J and K to move, as drawn. The arrows already move. | Leave J and K to the "Vim keys" switch. |
| Does pointing at a row also open its long title? | No: the list would jump as the mouse moves. |
| How long does the subtask question stay? Today's message lasts 4 seconds. | 8 seconds, and it waits while you point at it. |
| What does "Undo" do after "Complete all"? | Reopens those subtasks. |
| The app has a "Night" group (after 9 PM) that the design lacks. | Keep it, shown only when it has tasks. |

## Files

- `TaskCard.tsx`, `TaskList.tsx` and their stylesheets, in `src/renderer/features/tasks/`
- `useKeyboardShortcuts.ts` and `useGroupedTasks.ts`, in `src/renderer/hooks/`
- `taskStore.ts` and `undoRedoStore.ts`, in `src/renderer/stores/`
- `src/renderer/App.tsx`, the message box in `src/renderer/components/Toast/`, `tokens.css`, the tests, and `scripts/rebuild/shot-screens.cjs`

## How it will be checked

Tests, type check, lint and build; pictures in light and dark; and in a throwaway copy of the app: each key with details open and closed, on a list, an area and a project; no key doing anything while you type or a menu is open; finishing a task with and without subtasks, both buttons and Ctrl+Z; and the time groups with empty parts.
