# Plan 78: Drag look 2 of 4 — subtasks fold into the card, and task lists

Second of four plans (77 to 80). **Before you start:** plan 77 is built and committed (`AGENTS.md` rule 3). You chose the "Collapse and label" animation on 23 December 2026.

## Design

[Drag and drop mockup](../designs/drag-drop-mockup.html): choose "Option 2", the scenes "Reorder and subtasks" and "Group headers", and the subtask animation "Collapse and label". The mockup uses made-up data and its code is never copied.

## What you will see

**A task with subtasks (the new animation).** When you grab it:

- Its subtasks close up where they are: the rows shrink to nothing over about 0.3 seconds and the gap shuts.
- The floating card gets a small blue label, "+2 subtasks" ("+1 subtask" for one). It counts the subtasks that are still open, including ones nested below them. Done subtasks are not shown in lists, so they are not counted. The small progress ring on the card (for example 1/3) stays as it is today, so the ring can say 1/3 while the label says +2.
- The subtasks always travel with it. Drop it in the list (above, below, or as a subtask of another task) and the gap opens again under the task's new place. Press Esc and it opens where it was. Drop it on a sidebar list and the subtasks go along, as they do today for My Day, projects, areas and dates (plan 77 adds Important, Waiting For and tags).

**Lists with "Group by".** The group under the pointer (heading and rows) clears to the normal background. The other groups stay dim, and so do the title and tools at the top. An empty group keeps its "Drop here" box; it loses the dashed blue outline it gets when hovered and clears or dims like the other groups. Without "Group by", the whole view stays dim as in plan 77.

**Area page.** The project tile under the pointer clears; the other tiles and the list stay dim.

**The drop line** (the line that shows where the task will land) keeps its look and its sideways steps for subtasks. It is drawn above the dark layer, so it stays bright.

**Views that list subtasks as their own rows** (Anytime, Someday, Planned, a tag, Waiting For, and My Day when the parent is not on the list) cannot fold anything. They get the label only. In "Group by" modes other than custom sections, a subtask that lands in another group than its parent is its own row: the label counts it, but only the rows right under the parent fold.

## What stays the same

The rules for where a drop lands (`planDrop`), moving sideways by 28 pixels per level to make a task a subtask or bring it back out, multi-select, collapsing a task with its arrow, and the saved collapse state (dragging never writes it).

## Choices for you

| Choice | My suggestion |
|---|---|
| The mockup shows rows sliding aside live while you drag. The app shows a drop line, because its rows deliberately do not move. | Keep the drop line. |
| A task that already has subtasks, dropped under another task, becomes a subtask of a subtask (a second indent level) today. The mockup stopped this. | Keep today's rule; no change. |
| In views where subtasks are their own rows: label only, or also dim those rows? | Label only. |

## Files you may edit

New: `tests/unit/drag-look-lists.test.ts`.

Changed:

- `src/renderer/features/tasks/TaskList.tsx` and `TaskList.module.css`
- `src/renderer/features/tasks/TaskCard.tsx` and `TaskCard.module.css` (folded state; the picked-row look becomes a style rule using `--drag-source-opacity` instead of an inline style; the unused `data-droptarget` block and its `!important` go; the existing 0.45 rule for a dragged card is changed to the same setting)
- `src/renderer/features/tasks/Groups.module.css`
- `src/renderer/features/projects/ProjectListView.tsx` and `ProjectListView.module.css`
- `src/renderer/features/areas/AreaView.tsx` and `AreaView.module.css`
- `src/renderer/features/tasks/TaskRowDragOverlay.tsx` and `TaskRowDragOverlay.module.css` (the label)
- `src/renderer/App.tsx` (the open-subtask count goes into the dragged item as a new field `openSubtasks`, not `subtaskCount`, which is the ring's done/total; it comes from `getDescendantTaskIds` filtered to open tasks, because that function also returns done ones)
- `src/renderer/stores/dragUiStore.ts` (fold state, shared with plan 79)
- `scripts/rebuild/shot-screens.cjs`

Nothing in `src/main/`, and `useGroupedTasks.ts` is not edited.

## How I will build it

1. **Fold in two steps, shared with the board.** The fold state lives in plan 77's store (parent id, the open subtask ids, phase), set when the drag starts, not in a per-list state and never in the saved collapse (that one writes to local storage). Step one (about 280 ms, `--motion-slow`): the subtask rows stay in the list, marked folded and out of the drop targets, and shrink to zero height and fade. The height goes to zero with `interpolate-size: allow-keywords` (Chromium 132), so no inline style is needed. The 4 px gap is cancelled where the list spaces rows with CSS (project list, grouped lists). In the ungrouped task list the virtual list adds the 4 px itself, so it stays until step two and the rows below then move up 4 px per subtask. Accepted. Step two: the rows are removed from the list, which makes dnd-kit measure every drop target again. Folding without step two would leave stale positions.
2. **Unfold.** After a drop the rows mount folded and open over 280 ms; on Esc they open where they were. They reappear in the same update as the optimistic move, so there is no flash. For a drop on a group heading the fold stays until the saves finish.
3. `TaskCard` gets the folded state as a prop, because its test replaces `useSortable` with four fields.
4. **Per-area look.** Grouped lists and the area page put `data-drag-areas` on their root and mark each group or tile `data-drag-area` with plan 77's function. This plan adds no layer CSS and does not touch `layout.module.css`. The group under the pointer is found from the hovered row with the row-to-group lookup `TaskList` already has.
5. **Drop line.** Its fixed styling (position, height, colour, `z-index: var(--z-drag-lift)`) moves into classes in `TaskList` and `ProjectListView`. Top, left and width stay inline because they change on every move; `AreaView` already works this way and its z-index 60 and 61 are raised to the same token. Project tiles use the same token.
6. The label is inline in the card with the same height, so dnd-kit's insert-before/after maths (which reads the overlay's rectangle) does not change.
7. If a real drag shows flicker or jumps, the rows fold with no animation (they vanish at grab) and the label stays.

## Done when

- New tests (`tests/unit/drag-look-lists.test.ts`): the function that lists the subtree to fold (flat, nested, last row, no children); `planDrop` gives the same plan with the subtree present or removed; the open count ignores done subtasks; the overlay shows "+3 subtasks", "+1 subtask" and nothing for none, keeps "1/3" with a ring, and has no "/3" without a count; a folded `TaskCard` sets its data attribute; the new CSS rules have no `!important`, hex or missing variable (rule by rule).
- Tests that must stay green: `project-list-drag-subtask`, `group-drag-drop`, `area-project-tiles`, `area-reorder` (pins strings in `AreaView.tsx`), `area-header-look`, `grouped-tasks-priority-indicator`, `my-day-schedule`, `my-day-add-and-local-date`, `task-row-drag-overlay`, `task-card-title-editing`, the virtualization and subtask-cascade tests, the CSS size limit.
- Type check, lint (numbers only), build, test run without `.claude/**`. After the build I report the bytes of CSS left; under 400 I stop and ask.
- With `scripts/rebuild/shot-screens.cjs` (throwaway data folder; heads-up first; animations on, not "reduced motion"), using the sample task "Review the sidebar design" (two open subtasks and one done): a real drag shows two rows at zero height and the label "+2 subtasks"; the order after a drop in the list, as a subtask, on a group heading, on an area tile and on a sidebar list; subtasks back under the parent at level 1; Esc restores; one picture each for Anytime and Someday (label only); light and dark.
