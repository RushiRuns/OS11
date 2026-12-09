# Plan 59: Task rows

Approved by the owner with the suggested choices, 9 December 2026. Not built yet. Claude does the coding. Built after plan 58.

## Design

[Pointing at a row](../designs/screens/my-day/my-day-hover-1340-light.png), [dates and the waiting label](../designs/screens/task-row/row-details-a-light.png) (with a [dark version](../designs/screens/task-row/row-details-a-dark.png)) and the [task row guide](../designs/screens/task-row/row-details-guide.png). The grouping by morning and evening in the second picture belongs to plan 60.

## What you will see

- Pointing at a row with no priority shows a faint flag. Clicking a flag changes the priority, and a small note says so.
- Dates on rows use day names where they are close, and "Today" is in the accent colour.
- The waiting label becomes a soft pill: "@Landlord".
- The number in "Completed (3)" rolls up when you finish a task.

## Choices for you

New behaviour.

| Choice | My suggestion |
|---|---|
| In what order does clicking the flag go? The design stops at High, but the app also has Critical. | Low, Medium, High, Critical, none: every level the app has. |
| Which dates get a word? The guide shows both "Fri" and "in 3 days". | "Yesterday", "Today", "Tomorrow", a day name for 2 to 6 days ahead, otherwise "16 Nov". No "in 3 days". |
| Where is the new wording used? | On task rows only. Task details, Suggestions and Waiting For keep theirs. |

## Files

- `TaskCard.tsx` and its stylesheet, `due-label.ts` and `task-badges.ts`, in `src/renderer/features/tasks/`
- The screens with a "Completed" line: `TaskList.tsx`, `AreaView.tsx`, `AnytimeView.tsx`, `SomedayView.tsx` and `ProjectListView.tsx`
- `src/renderer/styles/tokens.css`, the tests, and `scripts/rebuild/shot-screens.cjs`

## How it will be checked

Tests, type check, lint and build; pictures in light and dark; and in a throwaway copy of the app: clicking through every priority, with the mouse and the keyboard, without opening or dragging the row; rows dated from last week to next month; a waiting task; and finishing a task.
