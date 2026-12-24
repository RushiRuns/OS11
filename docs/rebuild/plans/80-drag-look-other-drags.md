# Plan 80: Drag look 4 of 4 — the drags that use their own system

Last of four plans (77 to 80). **Before you start:** plans 77 and 78 are built and committed (`AGENTS.md` rule 3). These drags do not go through the shared drag system. The calendar and the sidebar use the browser's own drag (grey ghost picture); the timeline bars and the week view use their own mouse handling.

## Design

[Drag and drop mockup](../designs/drag-drop-mockup.html): "Option 2", the sidebar project reorder in "Reorder and subtasks". Made-up data; its code is never copied.

## What you will see

- **Project calendar.** A task chip is picked up the same way a list task is: the dark layer, the day under the pointer clears (the other days and the month header stay dim), and dropping on a sidebar list shrinks and slides in. Dropping on a day still sets the due date. The floating card is the usual task card, wider than the small chip it came from.
- **Timeline bars.** The bar follows the pointer while you drag (today it only fades, then jumps on release). The original stays at 35%. A plain click does not dim the bar.
- **Sidebar reordering** (the top section and projects). It keeps the browser's own drag. Today the row you hold looks normal and no row shows where it will land (an area's block gets a dashed blue outline). New: the held row is at 35% and a thin neutral line shows where it will land, on the side the item will end up. An area's outline becomes a plain, non-dashed, non-blue one. The main view stays clear: no task is moving.
- **Planned week view.** It keeps its own drag: a dashed box shows where the block will land and the picked block stays at 35%, as it already does. Nothing changes here.

Not changed: dropping files from the computer onto a task row (the green dashed row) and onto the details panel (the "Drop to attach" box); the Pomodoro drop zone, which no task can reach once the calendar leaves the browser's own drag.

## What stays the same

What a drop does: due date from a calendar day, the dates a timeline bar sets, the order sidebar items end up in. The old browser-drag handlers in `Sidebar.tsx`, `AreaView.tsx` and `PomodoroView.tsx` that took the calendar chip are left in place and are no longer reached.

## Choices for you

| Choice | My suggestion |
|---|---|
| Move the project calendar to the shared drag system? Today a calendar task can already be dropped on a sidebar list with the browser's own drag, but without the dark layer, the shrinking card or the new rules. | Yes. |
| The mockup dims the main view and slides the other sidebar rows aside while you reorder projects. | Keep the main view clear and show a landing line; the rows do not move (the browser's drag is fragile). |
| Restyle the file drops (green dashed row, "Drop to attach")? | Leave them. |
| Tests that pin the calendar's old drop and the timeline's mouse handling (`local-date-project-views`, `local-date-timeline`, `project-details`, `calendar-look`) cannot run the new drag code, and a test may not be edited to make it pass. | I keep each day a small component that still carries the existing drop handler and its date key, so those tests keep working. If one still cannot pass, I stop and ask you before changing it. |

## Files you may edit

New: `tests/unit/drag-look-other.test.ts`.

Changed:

- `src/renderer/features/projects/ProjectCalendarView.tsx` and `ProjectCalendarView.module.css`
- `src/renderer/features/projects/ProjectTimelineView.tsx` and `ProjectTimelineView.module.css`
- `src/renderer/features/sidebar/Sidebar.tsx`, `ListItem.tsx`, `ListItem.module.css`, `Sidebar.module.css`
- `src/renderer/features/lists/scheduler/schedulerCollision.ts` (a calendar day becomes a drop target)
- `src/renderer/App.tsx` (small: a calendar-day drop is handled like the other view drops)
- `scripts/rebuild/shot-screens.cjs`

Nothing in `src/main/`. `PlannedWeek.*` is not touched. The unused `SmartListGroup.tsx` and the unused `window.__draggingTaskId` reads are left alone.

## How I will build it

1. **Calendar.** Each chip and each day becomes a small component (hooks cannot sit inside the loop that draws them). The chip's drag id is the bare task id, because `App.tsx` looks the task up from the id and strips only `block:` and `place:`; its data is the same as a task row's. A day is a drop target with id `cal-day:<date>`; the drop saves the due date with the call the calendar already uses. The collision rule gets a case that runs after the sidebar rule, matches the pointer to a day only, and returns nothing outside every day (the fallback would pick the nearest day from the month header). The calendar root sets `data-drag-areas` and each day `data-drag-area` (plan 77's contract); the dashed blue `.dayCellDragOver` goes.
2. **Timeline.** The existing mouse-down handler and window mouse-up listener stay. A window mouse-move listener is added; after the pointer has moved 4 px a preview follows it, so a plain click does not dim the bar. The preview position is one CSS custom property set through a ref (like the bars' left and width today). The picked-bar rule must beat `.taskBarCompleted` (opacity 0.55).
3. **Sidebar reordering.** The held row dims one tick after the drag starts, so the browser's drag picture is not dim. One new piece of state (the row under the pointer) is set in the existing drag-over handlers and cleared by the existing window `dragend` listener; `ListItem` is memoised, so it arrives as props. The line sits where the item ends up: the handlers splice to the target's index, so below the target when dragging down and above it when dragging up. Projects reorder across areas, so the line is drawn per row, not per area.
4. After the build I report the bytes of CSS left; under 400 I stop and ask.

## Done when

- New tests (`tests/unit/drag-look-other.test.ts`): a calendar day is the drop target under the pointer, nothing outside the days, and the sidebar still wins when the pointer is over it; the calendar chip's drag data matches a task row's; the new CSS rules have no `!important`, hex or missing variable (rule by rule); the sidebar rows get the "held" and "landing line" marks.
- Tests that must stay green: `schedulerCollision`, `sidebar-rows`, `timeline-look`, `local-date-project-views`, `local-date-timeline`, `project-details`, `calendar-look`, the CSS size limit.
- Type check, lint (numbers only), build, test run without `.claude/**`.
- With `scripts/rebuild/shot-screens.cjs` (throwaway data folder; heads-up first; animations on): a calendar chip to another day, to a sidebar list and onto an area page tile; a timeline bar dragged and released, and plainly clicked; two projects reordered in the sidebar, across two areas; light and dark.
