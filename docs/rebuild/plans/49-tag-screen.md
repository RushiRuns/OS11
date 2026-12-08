# Plan 49: The tag screen

Approved and built by Claude, 8 December 2026. The screen now also follows changes made in the task details, and one older check of the number under the title was updated to the new switch.

## Design

[Tag](../designs/screens/areas-tags/tag-1340-light.png). It has a dark version.

## What you will see

- "Open" and "Completed" under the tag's name, each with its number, in place of the closed "Completed" section.
- Columns: Task, Area, List and Due date.
- A "New task" line at the bottom.

## Choices for you

All three are new behaviour.

| Choice | My suggestion |
|---|---|
| Replace the "Completed" section with the "Open" and "Completed" switch? | Yes. |
| Show the columns? "List" is the project's name, or else My Day, Anytime, Someday or Inbox. Rows keep what they do now. | Yes. |
| Add "New task", giving the new task this tag? "C" opens it, as on other screens. | Yes. |

Priority flags and stars are not in the design. I suggest keeping them, beside the title.

In a narrow window, "Area" and "List" are hidden.

## Files

- `TagView.tsx` and its stylesheet, in `src/renderer/features/tags/`
- `TaskCard.tsx` and its stylesheet, and `InlineTaskCreator.tsx`, in `src/renderer/features/tasks/`
- `src/renderer/styles/tokens.css`, a new test, and `scripts/rebuild/shot-screens.cjs`

## How it will be checked

Tests, type check, lint and build; pictures in light and dark, wide and narrow; and in a throwaway copy of the app: switch, search, complete and reopen, open a task, right-click, and add a task.
