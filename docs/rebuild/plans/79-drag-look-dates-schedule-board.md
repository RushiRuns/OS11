# Plan 79: Drag look 3 of 4 — Planned days, the My Day schedule and the board

Third of four plans (77 to 80). **Before you start:** plans 77 and 78 are built and committed (`AGENTS.md` rule 3).

## Design

[Drag and drop mockup](../designs/drag-drop-mockup.html): "Option 2", scenes "Planned dates", "Time schedule" and "Board". Made-up data; its code is never copied. The mockup has no empty "Nothing planned" day and no board fold; those follow the same rules.

## What you will see

**Planned.** The day under the pointer clears (its heading and big day number, its tasks and an empty "Nothing planned" day). The other days stay dim, and so do the title, the new-task box and the mini calendar. Overdue never clears: it stays dim, the cursor says "not allowed" and its date keeps today's red tint. The picked row is at 35% (today 40%).

**My Day schedule (right-hand panel).**

- The panel never dims when you grab a task. It is a place to drop, and you said only the view dims. Over the grid, the dashed outline that shows the name and time stays as it is today.
- A "To place" item keeps today's rule (it can only be dropped on the grid): the main view dims, the card has a soft shadow, and the row it came from is at 35% (today 40%).
- When you carry a time block, the My Day list dims and clears when the block is over it (letting go there removes the time, as now). The block you are moving stays in place at 35% instead of vanishing behind a dashed box. The floating block loses its lift animation, its blue gradient and its `!important` rules, and keeps a soft shadow only.

**Board.**

- The column under the pointer clears (by the card's middle, as the drop does); the other columns and the board header stay dim. Today the column gets a dashed blue outline. A card with no column, or a deleted one, counts as the "No Section" column.
- The card you picked stays in its column at 35% (today it is invisible).
- The floating card keeps the card's own shape at column width (today it is a thin row).
- A card whose subtasks sit **in the same column** folds them with the same "Collapse and label" animation, shows "+N subtasks", and they follow it into the new column.

## What stays the same

Which day a drop sets (`resolvePlannedDrop`), the 15-minute snapping, subtasks and completed tasks not being schedulable, board ordering inside and between columns, the "Drop cards here" hint.

## Choices for you

| Choice | My suggestion |
|---|---|
| Board subtasks. Subtasks usually have no column ("No Section"), so they sit apart from their parent's card. | Only subtasks in the same column as the card fold and follow it. Subtasks in other columns stay where they are, as today. |
| The "Drop to unschedule" pill on the My Day list while carrying a block. | Keep its words and shape; it uses the app's own colours (today it has fallback colours, a colour that does not exist in the design tokens, and two `!important`). |
| The right-hand schedule panel while you carry a normal task: the mockup dims the grid until you hover it. | Keep it bright (you said only the view dims). |

## Files you may edit

New: `tests/unit/drag-look-dates-board.test.ts`.

Changed:

- `src/renderer/features/lists/PlannedTimeline.tsx` and `PlannedTimeline.module.css`; `PlannedDateGroup.tsx` and `PlannedDateGroup.module.css`; `PlannedView.tsx` and `PlannedView.module.css` (the root marker and the dim title area)
- `src/renderer/features/lists/scheduler/SchedulerPanel.module.css`, `SchedulerGrid.tsx`, `SchedulerToPlace.tsx`, `TimeBlock.tsx`, `TimeBlockDragOverlay.tsx`
- `src/renderer/features/tasks/TaskList.tsx` and `TaskList.module.css` (only the My Day "unschedule" area)
- `src/renderer/features/projects/BoardColumn.tsx` and `.module.css`; `BoardCard.tsx` and `.module.css`; `ProjectBoardView.tsx` and `ProjectBoardView.module.css`
- `src/renderer/App.tsx` (the board's floating card, the hovered group key)
- `src/renderer/stores/dragUiStore.ts` (only if a field is missing)
- `scripts/rebuild/shot-screens.cjs`

Nothing in `src/main/`. The sample data file is not changed.

## How I will build it

1. **Planned.** Rows and headings are separate absolutely placed pieces, so a single layer cannot cut a hole in them: each piece gets "dim" or "clear" from plan 77's function. The hovered day is the drop's group key, which `App.tsx` reads from the drop's data (the drop id alone does not contain it). The day number hangs outside the heading box (`PlannedDateGroup.module.css`), so it gets its own state. The whole-view layer is off here (`data-drag-areas`).
2. **Overdue** has no drop date, so it can never be the clear day.
3. **My Day.** During a block drag the My Day view sets `data-drag-areas`; the list is clear while the hovered drop is `my-day-list-drop-zone` and dim otherwise. The badge keeps its words and is rebuilt with `--accent-muted`, `--surface-raised`, `--shadow-sm` and `--z-dropdown`.
4. **Board.** The clear column comes from where the dragged card is in the board's working copy of the tasks; the board uses closest-centre matching, so it follows the card's middle. The floating card is `BoardCard` in its overlay form inside `App`'s overlay (safe: the overlay gets its own isolated drag context), loaded with the same preloaded dynamic import `TimeBlockPreview` uses, so the board CSS stays out of the main sheet. Its ghost style loses `rotate(3deg)` and the large shadow for the plan 77 shadow. Subtask cards in the same column fold with plan 78's shared fold, then are removed from the column's list so dnd-kit measures again (`SearchCollapse` is not used: it keeps the cards in the list and runs at 180 ms). They are saved with the card's new column and an order right under it, in their old order. The label count comes from `App` as in plan 78; no new drag field is added.
5. **Source rows at 35%.** The inline opacity in `BoardCard.tsx` and `PlannedTimeline.tsx` and the `.toPlaceRowDragging` rule use `--drag-source-opacity`.
6. The scheduler's CSS loads lazily, so only scheduler-only rules go there; shared card styles stay in the main CSS. Old rules in these files that break the project rules (`!important`, a gradient, inline styles, fallback colours) are replaced as the rules are rewritten, not copied.
7. If a view's per-day or per-column look cannot be made to work, that view keeps plan 77's whole-view layer.

## Done when

- New tests (`tests/unit/drag-look-dates-board.test.ts`): Overdue never gets the clear state; only the hovered day clears; the board's clear-column function (card in column B gives B; no section gives "No Section"; over the sidebar gives none); which subtasks fold (same column only); `BoardCard` has no `isDragging ? 0`; `BoardColumn` has the clear and dim marks and no dashed blue; the new CSS rules have no `!important`, hex or missing variable (rule by rule).
- Tests that must stay green: `board-look` (the `.column` block has no `border`, `.columnBody` no `gap`, the margin-bottom rule stays), `planned-day-headings` (pins the `.taskRowDroppable` rules), `planned-header-and-free-days` (every `var(--x)` exists, so plan 77's tokens come first), `planned-view-header`, `Phase6ViewsSearch` (board props I add are optional), `context-menu-due-priority`, `schedulerCollision`, `scheduler-to-place`, `scheduler-panel-look`, `planned-view-grouping`, the CSS size limit.
- Type check, lint (numbers only), build, test run without `.claude/**`. After the build I report the bytes of CSS left; under 400 I stop and ask.
- With `scripts/rebuild/shot-screens.cjs` (throwaway data folder; heads-up first; animations on): real drags of a Planned task onto a day and onto Overdue; a "To place" item and a block on the grid and back to the list; a board card moved to another column. For the fold check I create a card with subtasks in one column through the app itself in the throwaway copy (the sample subtasks have no column). Light and dark; pictures taken mid-drag.
