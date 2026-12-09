# Plan 61: Editing a title

Approved by the owner with the suggested choices, 9 December 2026. Built and checked 9 December 2026, committed `363a8f3`.

## Design

From the task row guide: [editing in place](../designs/screens/task-row/row-details-c-light.png), with a [dark version](../designs/screens/task-row/row-details-c-dark.png).

## What you will see

- While you edit a title, it has a line under it in the accent colour, with "Enter save · Esc cancel".
- Type a date such as "tmrw 3pm", "fri", "in 3d" or "15 nov": the words are marked and a preview shows "Tomorrow" and "3:00 PM". Enter sets them as the due date, replacing any old one.
- Tab while editing opens an empty subtask line under the task. Enter adds it and opens the next one. Shift+Tab goes back to the task's title. This is on screens that show subtasks under their task.

## Choices for you

New behaviour. Reading dates can guess wrong: "Prepare for the Friday review" holds a day, and "Read chapter 2 may" reads as 2 May.

| Choice | My suggestion |
|---|---|
| Which words are read? | Only a date you typed during this edit, at the end of the title. Words already there are left alone. |
| Do the words stay in the title? | No. They become the due date. |
| How do you keep them as plain words? | Click the preview to switch it off, then press Enter. |
| You click elsewhere instead of pressing Enter. | The title is saved exactly as typed and no date changes. |
| Does the "New task" bar change too? | No. Only editing an existing title. |

## Files

- `TaskCard.tsx` and its stylesheet, and a new small file that reads typed dates, in `src/renderer/features/tasks/`
- The screens that save a title from a row: `TaskList.tsx`, `AreaView.tsx`, `AnytimeView.tsx`, `SomedayView.tsx`, `ProjectListView.tsx`, `TagView.tsx` and `PlannedTimeline.tsx`
- `src/renderer/styles/tokens.css`, the tests, and `scripts/rebuild/shot-screens.cjs`

## How it will be checked

Tests, type check, lint and build; pictures in light and dark; and in a throwaway copy of the app: each way of typing a date, titles with day names already in them, Escape and clicking away, adding several subtasks by keyboard, an empty subtask line leaving nothing behind, and Ctrl+Z.
