# Plan 77: Drag look 1 of 4 — the dark layer and drops on the sidebar

You chose "Option 2: dim and spotlight" and the "Collapse and label" subtask animation on 23 December 2026. This is the first of four plans (77 to 80). It builds the shared part: the dark layer, the floating card, the landing, and dropping a task on a sidebar list. Plans 78 to 80 build on it.

**Before you start:** the calendar and scheduler sync work (`src/main/domain/timeBlock.ts`, `src/main/services/task/TaskSchedulingService.ts`, `TaskService.ts`, `timeBlockSync.ts` and `tests/domain/calendar-scheduler-sync.test.ts`) is still uncommitted. It must be committed first, or `AGENTS.md` rule 3 stops the build. Each later plan starts only after the plan before it is built and committed.

## Design

[Drag and drop mockup](../designs/drag-drop-mockup.html), with "Option 2" selected. It uses made-up data and shows parts that belong to the next plans. Only what is written here is built, and its HTML and CSS are never copied.

## What you will see

When you grab a task (a list row, a board card or a Planned row):

- A faint dark layer covers the **main view only**. The sidebar, title bar and right-hand panel stay clear.
- The row you picked stays where it is at about 35% strength. (Lists do this today. The board, Planned and "To place" rows change to 35% in plan 79, and the list row moves to a style rule in plan 78. This plan adds the strength as a setting.)
- The floating card keeps its size and has a soft shadow. It does not lift, grow or bounce.

When the pointer goes over the sidebar:

- The dark layer moves to the sidebar and the main view clears (about a quarter of a second).
- The list under the pointer turns plain white (light theme) or the raised dark grey (dark theme). Today it gets a dashed blue outline. The other lists stay dim.
- Over a list that accepts the task, the card slowly shrinks (0.4 seconds) to a solid blue **25 × 15 pixel box** at the pointer. It grows back when you leave. Reordering inside the view never shrinks it.
- Between rows, on a heading or in the margins, the sidebar is still the dim one, no row is white, and the card stays full size.

When you let go:

- On a list: the small box slides into the row and fades, the dark layer fades, and then the number **pops** (grows to 1.5 times, turns blue, settles back). The row you moved leaves or stays in the view at once, as today.
- Esc, or letting go over nothing: the layer fades and the card fades where it is.
- Waiting For asks its question as today. The small box waits on the row while the question is open. OK: it slides in. Cancel: it grows back and fades, and nothing changes.

A "To place" item and a time block keep the dark layer on the main view only and never use the sidebar layer, because they can only be dropped on the time grid. A drag with the keyboard dims the main view and never shrinks the card (there is no pointer). The right-hand panel never dims. In the dark theme the layer is 30% black.

## What stays the same

Every drop does what it does today: which list sets what, the Waiting For question, the drop line in lists, the "not allowed" cursor over Overdue, and undo where it exists today. Views with several drop areas (groups, Planned days, board columns, calendar days) get their per-area look in plans 78 to 80; until those are built they use the whole-view layer.

## Choices for you

| Choice | My suggestion |
|---|---|
| Today every sidebar row accepts a task, even its own list. A drop on All Tasks or Completed silently writes a wrong list id, and a starred task dropped on Important loses its star. | These rows refuse: the open view's own row, All Tasks, Completed, and Important when the task is already starred. A refusing row stays dim, the card does not shrink, the cursor says "not allowed", and the drop changes nothing (also for keyboard drags). |
| Subtasks and drops on Important, Waiting For and tags. Today only the parent changes; the subtasks stay behind. | Subtasks follow. Important stars the task and its subtasks (it never un-stars one). Important and tag drops have no undo today; I add one that puts the star and the tag back, for the task and its subtasks. |
| Number pop. The app has no number animation today. Only the top section (the smart lists and pinned projects) shows a number. Projects under an area, areas and tags show none. | The pop runs on rows that show a number. Rows without one get no pop; the white row and the box sliding in are their feedback. Tell me if you want numbers on those rows too. |
| A "To place" item can only be dropped on the time grid today (a test pins this). The mockup also lets it go on a sidebar list. | Keep today's rule. |

Good to know: sidebar numbers count subtasks, so dropping a task with 3 subtasks raises a project by 4. Inbox, Anytime, Someday and Waiting For numbers load a moment after the drop; the pop plays when the box has landed and the number has risen, whichever comes last.

## Files you may edit

New:

- `src/renderer/stores/dragUiStore.ts` (the drag state)
- `src/renderer/features/tasks/dragRules.ts` (small pure functions: which rows refuse, which area is hovered)
- `src/renderer/components/DragLayer/DragZoneWatcher.tsx` (finds out whether the pointer is over the sidebar)
- `src/renderer/components/DragLayer/DragLanding.tsx` and `DragLanding.module.css` (the box that slides into a row)
- `tests/unit/drag-look-shell.test.ts`

Changed:

- `src/renderer/App.tsx`
- `src/renderer/features/lists/scheduler/schedulerCollision.ts`
- `src/renderer/styles/tokens.css`, `src/renderer/styles/layout.module.css`
- `src/renderer/features/tasks/TaskRowDragOverlay.tsx` and `TaskRowDragOverlay.module.css`
- `src/renderer/features/sidebar/ListItem.tsx`, `ListItem.module.css`, `Sidebar.tsx`, `Sidebar.module.css`
- `scripts/rebuild/shot-screens.cjs` (drag pictures)
- `src/renderer/stores/taskStore.ts` and `tagStore.ts`, only if a small helper is needed to star, or remove a tag from, a task and its subtasks together

Nothing in `src/main/`. Tests already in place are not edited.

## How I will build it

1. **Store.** `dragUiStore` holds: the drag kind (task, to-place, block), the zone (none, main, sidebar), the hovered drop id and its group key (from the drop's data), the last card rectangle and the landing target. `App.tsx` fills it from the drag events and empties it when the drag ends. The existing `data-dragging` attribute keeps its meaning (the empty-group hints use it). The shell gets two new attributes: `data-drag-zone` and `data-drag-kind`.
2. **Zone.** `App` sits above the drag context, so it cannot see the drop rectangles. A small component inside the drag context listens to the real pointer while a drag runs and writes the zone only when it changes. One exported function in `schedulerCollision.ts` decides where the sidebar ends; the collision rule uses the same function, so the layer and the drop target cannot disagree. It reports no sidebar zone when the sidebar is hidden (the sidebar stays mounted, so this needs an explicit check of `isSidebarVisible`). Only list rows, board cards and Planned rows can have the sidebar zone. A keyboard drag keeps zone "main".
3. **Dark layer.** A pseudo-element on the main column (it keeps the rounded corners) and one on the sidebar column (which gets `position: relative`), `pointer-events: none`, fading with `--motion-drag-fade`, sitting at the existing `--z-overlay`; the bulk action bar (`--z-modal`) stays above. No `!important`, no inline styles, no gradients; the dashed blue rules `.dropTargetActive` and the dnd-kit use of `.groupDragOver` go. `.groupDragOver` stays for the browser-drag paths until plan 80. New tokens (light block and both identical dark blocks, in the same position): `--drag-veil`, `--drag-source-opacity`, `--drag-card-shadow`. In the light block only: `--drag-shrink-width`, `--drag-shrink-height`, `--motion-drag-fade`, `--motion-drag-shrink`, `--motion-drag-drop`, `--motion-count-pop`, `--z-drag-lift: calc(var(--z-overlay) + 1)`.
4. **Several drop areas, shared by plans 78 to 80.** A view with several drop areas puts `data-drag-areas` on its root. One rule in `layout.module.css` then switches the whole-view layer off, and one shared rule dims any element marked `data-drag-area="dim"` and leaves `data-drag-area="clear"` alone. A pure function in `dragRules.ts` turns (zone, hovered area, this area) into "dim", "clear" or nothing. The title, filter bar and tools of such a view are marked "dim" and never clear, so the look matches the mockup. If a view's per-area look cannot be made to work, that view keeps the whole-view layer. Time-block drags never get the whole-view layer (`data-drag-kind="block"`); plan 79 gives the My Day list its own look.
5. **White row.** Sidebar rows sit above the sidebar layer with `--surface-overlay` (white in light, #353535 in dark), lifted with `--z-drag-lift`. If the throwaway app shows a stacking problem, the fallback is that every other row dims itself.
6. **Shrink.** The Web Animations API takes the card from its measured size to the token size, from the grab point, solid `--accent`, content hidden, no shadow, and plays back on leaving. It checks the reduced-motion setting itself, since the global CSS rule does not stop it.
7. **Landing.** dnd-kit removes the card the moment you let go (`resetDragUi()` runs first and `dropAnimation` is `null`), and cannot animate to a row that has already left the list. So before the reset, the drop handler writes the card's last rectangle and the target row to the store, and `DragLanding`, outside the drag overlay, plays the slide and fade with the Web Animations API and clears the store when it finishes. The same element serves Esc, a drop on nothing and the Waiting For wait. The data write still happens at the drop, exactly as today. If the landing proves unreliable in the throwaway app, the card simply disappears on drop and the number still pops.
8. **Refusals.** One pure function decides which rows refuse. The look uses it, and so does `handleAppDragEnd`, so a refused row never changes data (a keyboard drag picks the nearest row without a pointer). `handleAppDragOver` sets the "not allowed" cursor for them.
9. **Pop.** `ListItem` keeps the last number it showed and, when the number rises after a landing on its row, restarts a keyframe on the number (the markup keeps `>6</span>`; tests pin it).
10. The new overlay, layer and landing styles live in the main CSS, not in the lazily loaded scheduler CSS (a lazy overlay renders blank).

## Done when

- New tests (`tests/unit/drag-look-shell.test.ts`): the shared sidebar-edge function (and the existing collision tests stay green); no sidebar zone when the sidebar is hidden; store start, change and reset; which rows refuse, including keyboard drops; the area function (dim, clear, nothing); the overlay markup with and without the shrink flag; the pop class appears only when a number rises after a landing; the new CSS rules (checked rule by rule, not whole files, because older rules in those files already hold `!important` and a hex colour) have no `!important`, hex, `rgb()` or missing `var(--…)`; both dark blocks hold the new tokens at the same position (`theme-accent.test.ts` stays green).
- Type check, lint (numbers reported, none fixed), the test run without `.claude/**`, and a build to measure the CSS size. The limit is 35,840 bytes; 33,875 were measured on 23 December. If fewer than 700 bytes are left after this plan, I make room first and tell you; I report the bytes left either way.
- Pictures and checks with `scripts/rebuild/shot-screens.cjs` (a throwaway data folder; heads-up before I open anything; never your real tasks). The new drag pictures switch the script back from "reduced motion" and wait for each animation to finish. They show: the layer on the main view at grab, moving to the sidebar, the white row (computed colour), the card at exactly 25 × 15 over a list and back to full size on leaving, Esc, a refused row, the landing and the pop; in light and dark, with the sidebar hidden, and with the keyboard. Ordinary screens before and after are compared to show nothing else changed.
