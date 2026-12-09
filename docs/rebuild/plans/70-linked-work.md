# Plan 70: Linked work, and the window that links it

Approved by the owner with the suggested choices, 9 December 2026. Built and checked 9 December 2026, committed `3adbb3f`.

## Design

[Linked work](../designs/screens/goal-details/st-goal-work-light.png), [nothing linked](../designs/screens/goal-details/st-goal-work-empty-light.png), [link window](../designs/screens/goal-details/st-goal-link-light.png) and [no match](../designs/screens/goal-details/st-goal-link-empty-light.png). All have dark versions.

The pictures show two columns. We keep the rows you chose.

## What you will see

- In an open "work" key result, "Linked work" comes first and uses the full width. Check-ins move under it.
- Beside the heading: "1 project and 2 tasks". "Link work" moves to the top right.
- A project row shows its progress square and "Project · 3 of 14 done".
- A task row shows its due date, or "Done 17 Nov" once done.
- With nothing linked: "No work linked yet", one line of explanation and a "Link work" button.
- In the link window, "Projects" and "Tasks" are underlined tabs, as drawn.
- Each result has two lines: the name, then its area or project. Work that is already linked elsewhere says "In <key result>".

The key result chooser in task details and new project already has the drawn search, groups and labels (checked in the code), so it does not change.

## Choices for you

New behaviour, or not drawn.

| Choice | My suggestion |
|---|---|
| "Supporting work" under a number or habit key result. | Same rows, but it stays beside the check-ins and has no large empty box. |
| A task with no due date. | Nothing on the right. |

## Files

- `KeyResultRow.tsx`, `WorkPickerPopover.tsx` and their stylesheets, in `src/renderer/features/goals/`, and a new `LinkedWork.tsx` there
- The tests, and `scripts/rebuild/shot-screens.cjs`

No database change.

## How it will be checked

Tests, type check, lint and build; pictures in light and dark; and in a throwaway copy of the app: linking a project and a task, unlinking each, finishing a linked task, the empty state, search with no match, keyboard only.
