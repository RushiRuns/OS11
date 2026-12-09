# Plan 56: The Suggestions panel

Approved and built by Claude, 9 December 2026, committed `b057108`.

## Design

[My Day with Suggestions](../designs/screens/my-day/my-day-suggestions-1340-light.png), with a [dark version](../designs/screens/my-day/my-day-suggestions-1340-dark.png).

## What you will see

- A second line under each suggestion: how late it is or its date, and its project or area.
- A flag after the title of a task with a priority.
- The group headings fold, with an arrow.
- Follow-ups due today move into "Due", with "Follow up today" as their second line.
- A "Someday" group at the bottom.

## Choices for you

New behaviour.

| Choice | My suggestion |
|---|---|
| Add the Someday group? Today the panel leaves Someday tasks out on purpose. | Yes, at the bottom. Which groups you fold is remembered. |
| What happens to a Someday task you add to My Day? | It leaves Someday, as it does when you drag it onto My Day. |
| Keep the "Priority" group? The design has none. | Yes. Without it, an important task with no date would not be suggested. |
| Today the panel stops at 20 tasks in all. | Show every task, since groups now fold. |

## Files

- `SuggestionsSidebar.tsx` and its stylesheet, in `src/renderer/features/lists/`
- `src/renderer/styles/tokens.css`, the tests, and `scripts/rebuild/shot-screens.cjs`

## How it will be checked

Tests, type check, lint and build; pictures in light and dark; and in a throwaway copy of the app: adding from each group, folding and reopening, an empty panel, the keyboard, and a narrow window.
