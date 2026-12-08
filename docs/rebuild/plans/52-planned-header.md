# Plan 52: The Planned screen

Approved and built by Claude, 8 December 2026, committed `768a7c2`.

Also changed: the drop rule (`schedulerCollision.ts`), so a dropped task goes to the day the pointer is on, and a new small file, `withEmptyDays.ts`.

## Design

[Planned](../designs/screens/lists/planned-1340-light.png), [with the calendar open](../designs/screens/lists/opt-planned-2-calendar-light.png) and [with a task open](../designs/screens/lists/planned-detail-1340-light.png). All have dark versions.

## What you will see

- A grey line under the title, "Everything with a date", in place of the number.
- A calendar icon beside the search icon opens and closes the small calendar. With it closed, the list uses the full width.
- While a task's details are open there is no room for the calendar, so the icon is greyed out.
- Under a single day, rows stop repeating the day ("Today", "Tomorrow", "10 Dec"). Late tasks and grouped weeks keep theirs.
- An empty day in the days shown one by one reads "Nothing planned".

The design also has a dots menu here. It is left out, because there is nothing to put in it yet.

## Choices for you

New behaviour.

| Choice | My suggestion |
|---|---|
| Start with the calendar closed, and remember when you open it? | Yes to both. |
| Show empty days as "Nothing planned"? | Yes. You see which days are free. |

## Files

- `PlannedView.tsx`, `PlannedTimeline.tsx`, `PlannedDateGroup.tsx`, `PlannedMiniCalendar.tsx` and their stylesheets, in `src/renderer/features/lists/`
- If the day labels need it: `usePlannedGroups.ts` in `src/renderer/hooks/`, and `TaskCard.tsx` in `src/renderer/features/tasks/`
- `src/renderer/styles/tokens.css`, a new test, and `scripts/rebuild/shot-screens.cjs`

## How it will be checked

Tests, type check, lint and build; pictures in light and dark; and in a throwaway copy of the app: opening and closing the calendar, that it is remembered, jumping to a day from the calendar, opening a task, search, and dragging a task to another day.
