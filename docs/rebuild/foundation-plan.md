# Foundation plan (Claude's work)

Written 27 November 2026. The shared pieces every screen needs. Claude builds these before Antigravity restyles whole screens. F1 to F4 were built on 28 November 2026, F5 on 29 November, F6 from 29 November to 1 December, and F7 on 1 December. F8 was built on 1 December.

Rules for every step: look only, no new behaviour; light and dark; build, tests and screenshots pass; the owner reviews before it's committed.

## Where the app stands

| Area | Today | Design |
|---|---|---|
| Colours | **Done (F2).** `styles/tokens.css` has the design's values. Dark values appear twice (system setting and `data-theme`) | Wrriter colours, in the canvas file `project/os11-theme.css` |
| Accent | **Done (F2).** The default follows the tokens; a chosen accent replaces them (`utils/theme.ts`) | `#2F96E0` light, `#5BB8F2` dark |
| Font | **Done (F3).** Inter 4.1 is packaged as one variable file; the stored `system` shows Inter (`utils/theme.ts`) | Inter, with weights from 400 to 700 |
| Sidebar | **Done (F7).** See "Sidebar (F7)" below | Sidebar H: brick tiles, square progress, coloured `#` tags |
| Task row | `TaskCard.tsx`, 970 lines | Two lines, round checkbox, priority flag at the right |

## Steps, in order

| # | Step | Main files | Done when |
|---|---|---|---|
| F1 | Screenshot tool for whole screens, filled with sample tasks in a throwaway data folder | `scripts/rebuild/` | Before pictures exist for every screen in light and dark |
| F2 | Colour tokens | `styles/tokens.css`, `utils/theme.ts` | Token values match the design; a chosen custom accent still works |
| F3 | Inter | `styles/fonts.css`, `assets/fonts/`, `utils/theme.ts` | A new install shows Inter, offline, and a font the user picked still applies |
| F4 | Square progress mark as one shared component | `components/` | Used nowhere yet; has a test |
| F5 | Shared pieces: dialog, menu, toast, empty state | `components/` | Each matches its board |
| F6 | Task row | `features/tasks/TaskCard.*` | Matches the "Task row guide" board; drag, subtasks, selection and keys still work |
| F7 | Sidebar | `features/sidebar/` | Matches sidebar H; drag and drop, right-click menus, resize and collapse still work |
| F8 | Export the designs for each screen into `docs/rebuild/designs/` | `docs/`, `scripts/rebuild/` | Each later plan has its pictures |

F4 goes to Antigravity as [plans/02-progress-mark.md](plans/02-progress-mark.md) (the plan gave the test, Antigravity wrote the component; reviewed and passed 28 November 2026). The empty state was done as plan 01.

F5 is split into small plans:

| Part | State |
|---|---|
| Empty state | Done: [plans/01-empty-state.md](plans/01-empty-state.md) |
| Toast | No plan needed: its board `toast-complete-1340` is a copy of the app's toast. The toast with "Complete all" is new behaviour |
| Menus | Done: [plans/03-menus.md](plans/03-menus.md), passed review 29 November 2026. The boards' task, area, project and tag menus have no shadow; the newer goal menus have one. The plan follows the first |
| Dialog (shared shell and prompt) | Done: [plans/04-dialog.md](plans/04-dialog.md), passed review 29 November 2026. The panel keeps its colour in dark: the design is darker, but fields in the other dialogs would disappear into it until those are restyled |

Left out of the menu plan: emoji icons in the right-click menus, the "Due date" row, the wider task menu and the sidebar's profile menu.

F6 is split into small plans, in this order:

| Part | State |
|---|---|
| Text, spacing, checkbox outline, overdue dot | Done: [plans/05-task-row-text.md](plans/05-task-row-text.md), passed review 29 November 2026 |
| What a row shows: tags hidden, notes icon, paperclip, subtask ring | [plans/06-task-row-contents.md](plans/06-task-row-contents.md), written 30 November 2026. The chosen boards show "1/3" all the time; the row guide says on hover. The plan follows the boards. Tags can no longer be clicked on a row. The list height estimate in `TaskList.tsx` still counts a notes line; rows are measured, so it was left. Built, reviewed and committed 30 November 2026. After the review the ring was changed to stop only Enter and Space (the plan's line stopped every key, so app shortcuts did nothing while it had focus); no automated test covers this, because the tests have no page to press keys on. The Planned list passes no subtask count to its rows, so it shows no ring (it showed no count before either) |
| Priority flag, fold arrow and hover buttons at the right (this also gives the design's row height) | Built by Claude on 30 November 2026 at the owner's request, with no plan for Antigravity. See below. Committed 1 December 2026 |
| Selected, multi-select and drag states, and the drag preview | Built by Claude on 1 December 2026 at the owner's request, with no plan for Antigravity. See below. Committed 1 December 2026 |

Left out as new behaviour: the schedule box (so rows keep their times), the hover flag cycle, peek, dates typed in a title and "Complete all".

Part 3, as built:

- The row follows the board `Main` and its hover board: at the right come the flag, the star, the details button and the fold arrow. The row guide puts the flag after the title; the plan follows the boards. A critical task gets its own darker or pinker flag, and no longer pulses.
- Rows now reach 10px past their list on both sides, so checkboxes line up with the screen's title. Lists that cut things off were given room (`SearchCollapse`, the grouped lists, Planned, the project screen), and the New Task input, Planned's date headings and the drag drop line moved with the checkboxes.
- While tasks are being picked, rows make room for the pick box, so their content shifts right.
- Enter and Space on a row's buttons now press only the button.
- Two older tests were changed on purpose: `grouped-tasks-priority-indicator` (flag instead of bar) and the drop line numbers in `project-list-drag-subtask`.
- Not changed: the drag preview, selection colours, and Planned's rows, which get no subtask count and so no fold arrow (as before).

Part 4, as built:

- Boards followed: `my-day-multi-1340`, `my-day-bulk-1340`, `opt-select-4-move`, and for the focus ring `row-details-b`. A selected or picked row has a grey fill. The row guide's blue tint is older than these boards.
- While tasks are picked, rows no longer show a square pick box or shift to the right. The box is still there for the keyboard and screen readers. A row that was only clicked before the picking loses its fill until the picking ends.
- A row reached with the keyboard has a 2px ring in the accent colour, drawn inside the row (the board draws it outside, where some lists would cut it off).
- The selection bar is a centred row of icons with the count. It had been drawn off centre, because its entrance animation replaced the centring. Priority and Move open the boards' menus. Emoji are gone, and areas lost the word "(Loose)".
- No board shows dragging. The dragged row and the drop and file-drop marks are unchanged. The preview under the pointer now uses the app's tokens, a progress ring and a clock in place of an emoji, without blur or enlargement.
- Left out as new behaviour: "Waiting for...", Anytime and Someday in the Move menu, and long titles wrapping to two lines on focus. The bar's tooltips are the system's, not the board's.
- Two tests were changed on purpose: `task-row-drag-overlay` (no inline styles) and `bulk-action-bar-selection` (buttons found by name).
- `shot-screens.cjs` has five new screens, `row-state-*`: selected with focus, picked, priority menu, move menu and dragging.
- Selected cards on the project board and rows of the table view are unchanged.

## Sidebar (F7)

Built by Claude from 1 December 2026 at the owner's request, in four parts, each checked and committed on its own. The owner agreed that when a list is switched off, the remaining tiles close up.

| Part | State |
|---|---|
| 1. Tiles at the top | Built and committed 1 December 2026 |
| 2. Areas and projects, with the progress marks | Built and committed 1 December 2026 |
| 3. Tags, the profile row and the bottom button | Built and committed 1 December 2026 |
| 4. Collapsed sidebar | Built and committed 1 December 2026 |

Part 1, as built:

- Boards followed: `sidebar-h-light` and `sidebar-h-dark`. The smart lists and pins are tiles on twelve columns. A tile left over takes the whole row, and a list with nothing in it shows no number.
- The board's fixed widths became a rule: the longer name of a pair gets the wider tile, and equal lengths alternate. It gives the board's layout for the seven default lists, and keeps most names whole after a reorder or with All Tasks and Completed on. Two long names side by side can still be cut off; the full name shows on hover.
- Under 224px wide, every tile takes a whole row.
- Pinned projects get a folder drawing; tiles show no emoji.
- The sidebar's default width went from 224 to 248, the board's width. It can still be dragged from 180 to 280. The table view's Title column went from 280 to 230, because the Assignee column was cut off.
- The board gives no hover, drop or focus look for tiles beyond a darker edge on hover; the drop mark and focus ring are the app's own.
- The header above the tiles is unchanged until part 3, so the tiles sit close under its line.
- `shot-screens.cjs` has two new screens: `sidebar-lists-default` and `sidebar-narrow`.

Part 2, as built:

- Boards followed: `sidebar-h-light`, `sidebar-h-dark`, `area-1340` (selected area) and the empty-project board (stalled dot). A project is a row with the square progress mark; the selected one has a grey fill.
- The mark shows the same percentage as the area screen: finished tasks out of all tasks not in the trash, subtasks too.
- Project rows no longer show how many tasks are open, and neither projects nor areas show their emoji. The open count is still read aloud.
- An area is a small name. Its "+" appears under the pointer or keyboard focus. A click on the name still opens the area, and the area on screen is marked.
- No downloaded board shows a closed area, though the design's styles give it an arrow. The arrow sits before the "+": it points right while closed, and shows pointing down under the pointer. A click on it, or Enter on the header, opens and closes the area.
- With only one area, its loose "Tasks" row has the same row style, a list drawing and no count. No board shows this case.
- `shot-screens.cjs` has one new screen, `sidebar-area-closed`, and finds sidebar buttons by their new names.

Part 3, as built:

- Boards followed: `sidebar-h-light`, `sidebar-h-dark` and `tag-1340` (selected tag).
- Tags sit side by side, each a name after a `#` in the tag's own colour. They no longer show how many tasks they have; the count is still read aloud.
- The profile row and the collapse button are smaller, and the lines under the profile row and above the bottom button are gone.
- With only one area the bottom keeps its two buttons, "New project" and a new-area icon, in the same style. No board shows this case.
- The profile menu was left alone: it already looks like its board.
- A bug from part 2 is fixed: the focus ring of a project row was cut off at its sides.
- The old sidebar row style is removed, with the styles and tokens nothing used any more. `SmartListGroup.tsx` was already unused and is still there.
- `shot-screens.cjs` has two new screens, `sidebar-focus` and `sidebar-focus-tag`.

Part 4, as built:

- No board on the canvas shows a collapsed sidebar, so the app's behaviour is unchanged: the sidebar disappears and one button brings it back.
- That button is now drawn as sidebar H's own toggle, without its box and border, and sits at the same height as the button that closed the sidebar.
- Checked in a throwaway copy of the app: the width set by dragging returns after reopening, `Ctrl+K` and `Enter` on the button work, and the Tab key does not reach the closed sidebar.
- `shot-screens.cjs` has six new screens, `sidebar-collapsed-*`.

The mark shown while something is dragged onto a sidebar item was left in the old blue by F7; it follows the accent since the work below.

Bug from F7, fixed 1 December 2026: with tiles and tags side by side, a dragged task could go to a neighbour of the item under the pointer. In a throwaway copy, as few as 3 of 23 sidebar items were marked correctly, depending on where the row was picked up; a drop on `#errands` added `#work`, and a reorder inside the list could go to the sidebar. The app chose the item nearest the middle of the dragged row. `schedulerCollision.ts` now takes the sidebar item under the pointer while the pointer is in the sidebar's column, and never a sidebar item outside it. The F7 checks above had tried only items where the old rule happened to be right.

## Stylesheet room (1 December 2026)

The main stylesheet went from 35,725 to 33,380 bytes gzipped, leaving 2,460 under the test's limit of 35,840. The limit was not changed.

- The scheduler's stylesheet no longer loads at startup. Two parts that are always loaded shared it: the loading placeholder, whose classes did not exist (it now draws nothing, as before), and the preview of a dragged block, which is now fetched when the scheduler opens. `React.lazy` left that preview blank, so it is not used.
- Rules for class names that no code read were removed from nine stylesheets.
- Pictures of every screen before and after: 157 of 168 identical. The other 11 differed in a one-pixel row shift that appears at random in both builds, notification times, the backup folder's name and a thin line in focus mode.

Bug found on 29 November 2026, in code from before the rebuild: Ctrl+clicking a task that belongs to a project blanks the whole app (React error 310). `BulkActionBar.tsx` calls a hook only when the chosen tasks share one project. The line is also on `main` and `feat/lan-sync`. Fixed on 29 November 2026 as `df56692` on `claude/strange-cray-33200e` and merged into `ui/rebuild` on 30 November 2026 (`f86483e`); `main` and `feat/lan-sync` still lack it. The project screen selects rows on Ctrl+click but has no bulk action bar (only `TaskList.tsx` shows one).

## Designs in the repo (F8)

Built on 1 December 2026: [designs/README.md](designs/README.md) lists every picture, what it shows and which behaviour in it the app does not have.

- 145 screens (288 pictures with light and dark) are in `designs/screens/`, with each board's HTML and CSS in `designs/boards/`. The owner chose to keep the pictures out of git (they are about 28 MB); the boards, the index and the script go in. A plan copies the pictures it needs into its numbered folder.
- `scripts/rebuild/render-designs.cjs` makes the pictures from those files in hidden windows, without the app and without the network. Two full runs on the same day gave the same 287 pictures; one differed by 48 pixels on a board that shows a text cursor.
- Left on the canvas: exact copies, older versions, a reference picture of another app, a weekly review board that shows the command palette with no results, and a "completed open" board that shows the section closed.
- Habits, Dashboard, focus mode, the lock screen and onboarding are in `screens/not-redesigned/`: old layouts in the new colours and font.
- Pictures were looked at as contact sheets (every kept light picture, a sample of dark ones), not one by one at full size.

## Screenshots (F1)

```powershell
npm run build
node scripts/rebuild/shot-screens.cjs before
```

- 68 screens in light and dark (136 pictures) go to `docs/rebuild/shots/screens/<stage>/`, which git ignores. A full run takes about five minutes. Add words after the stage to take only the screens whose names contain them.
- The app starts on a throwaway data folder with made-up data, and its system notifications are turned off. Since 30 November 2026 its windows are see-through and pass clicks and typing to what is behind them (`scripts/rebuild/quiet.cjs`); only its tray icon appears. Hidden or off-screen windows did not work: pictures timed out or panels came out empty. A side panel still came out empty in one scheduler picture that day; retake a picture that looks like that.
- Take "before" and "after" on the same day: the pictures show dates.
- The app is asked to reduce motion, so that no screen is caught while fading in. Added during F2, after one board picture came out blank.
- A row of the task list can sit one pixel higher or lower from one run to the next (seen 1 December 2026).
- Two runs of the same build, compared on 28 November 2026 (66 screens then), gave 121 of 132 pictures with no visible difference. The others differed in small places: notification times, the backup folder's name in Settings, tag shapes (the app picks a shape from each new tag's ID), and thin lines in focus mode and the New Area dialog.
- Each picture shows one 1340x910 window. What is further down a screen is not in it.
- Selected, multi-select and drag states of rows are pictured since 1 December 2026 (`row-state-*`).
- Not pictured: the lock screen (a PIN would be written to the Windows credential store), dialogs and pop-overs other than New project, New area, New goal and Monthly review (tags, milestones, templates, check-in, date, repeat, reminder and others), and other hover states.

## Colours (F2)

- Every value in `os11-theme.css` is in `tokens.css`. Tokens the design does not set (warning, danger, priority, tag, shadow and task card colours) are unchanged.
- The stored accents `#1B88FF` (what every install saved until now) and `#2F96E0` both mean "default": light and dark get their own shade. Someone who picked the old "Royal Blue" swatch on purpose gets the new blue too, because the two cannot be told apart.
- In dark, text on the default accent is dark (`--text-on-accent`). A chosen accent keeps white text.
- Fixed with it, because the new colours would have hurt readability: the hover colour of danger buttons (new token `--text-on-danger`), the chosen day in the date picker, the toast's Undo hover, and the icons on the My Day scheduler and suggestions buttons.
- Still the old blue, written into the code instead of a token, so for the plan of each screen: the activity heat map (`ActivityHeatmap.tsx`), two settings rules (`SettingsView.module.css`), the new project dialog (`CreateProjectModal.module.css`) and a quick add shadow (`FloatingQuickAddModal.module.css`). Tag and project colours are saved data or tag tokens and did not change.

## Inter (F3)

- `assets/fonts/inter-variable.woff2` is `web/InterVariable.woff2` from the official `Inter-4.1.zip` (SHA-256 of the zip as downloaded: `9883fdd4a49d4fb66bd8177ba6625ef9a64aa45899767dde3d36aa425756b11e`; the release lists none to compare with). Its licence is `inter-LICENSE.txt`. It replaced the two Latin files.
- Installed copies of Inter are no longer used, so every computer shows the same version.
- Italic is still drawn by slanting the upright font.
- Inter is wider than the old fallback: some titles wrap or shorten sooner (project board cards, long names in the sidebar).
- Fixed with it: the table view's Due Date column was cut off, so its width went from 130 to 145.

## Watch for

- Tests that read `tokens.css` directly: `scrollbar-sleek`, `text-input-focus-outline`, `timeBlock-restyle`.
- `npm test` also picks up copies of the tests in `.claude/worktrees/`. Always pass `--exclude ".claude/**" --exclude "**/node_modules/**"`.
- The main stylesheet has a limit of 35 KB gzipped (`tests/performance/bundle-size.test.ts`). It is 33,380 bytes of 35,840. A stylesheet imported by anything loaded at startup counts, so a part that loads late must not share one with a part that does not.
- Baseline on 1 December 2026, after the stylesheet work: 198 test files and 1732 tests pass (on 27 November one unnamed test failed once in seven runs); lint has 9 errors and 59 warnings.
- `scripts/capture-view-screenshots.cjs` opens the app with real data. Don't use it.
- `npm run dev` and `npm run preview` use the same data folder as the installed app (read from the configuration, not run).
- The app ignores the first request to quit, so `app.close()` in a script waits for ever. End it as `scripts/rebuild/shot-empty.cjs` does.
- Tokens change many screens at once. Compare all screenshots after F2 and F3.

## Questions for the owner

| Question | Needed before | Recommendation |
|---|---|---|
| Should the default accent become the design's blue, including on your installed app if you never changed it? | F2 | Answered yes, 28 November 2026 |
| Should the stored value `system` show Inter, including on your installed app? | F3 | Answered yes, 28 November 2026 |
| Inter needs more weights. May Claude download the Inter font file from its official release? | F3 | Answered yes, 28 November 2026 |
| Sidebar H has no design for switched-off modules (a missing tile). Reflow the remaining tiles? | F7 | Answered yes, 1 December 2026 |
| The design pictures are about 28 MB and the repository about 11 MB. Commit them, or keep them out of git and make them with the script? | Committing F8 | Answered 1 December 2026: keep them out; commit the boards, the list and the script, and each plan's own pictures |
