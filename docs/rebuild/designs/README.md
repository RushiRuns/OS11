# Design pictures

Exported on 1 December 2026 from the private canvas [OS11 desktop app](https://claude.ai/artifact/SKrK7ekMv1naVAapSu6h8E) (foundation step F8).

| Folder | What is in it |
|---|---|
| `screens/` | A picture of every chosen board, light and dark. Not in git: if the folder is missing, make it with the command below. A plan copies the pictures it needs into its numbered folder, which is committed |
| `boards/` | Each board's HTML and CSS, as exported, and `boards.json` (the list the picture script reads) |
| `01-empty-state/` and the other numbered folders | Pictures cut for one plan |

## Before using a picture

- It shows the goal for the look. The tasks, names and numbers are made up.
- **Never copy HTML or CSS from `boards/` into the app.** Take colours and sizes from `src/renderer/styles/tokens.css` and the plan.
- Many pictures include behaviour the app does not have. The last column below names it; [design-build-later.md](../../design-build-later.md) explains it. None of it is built without the owner's go-ahead. "None listed" means that file lists nothing for the screen, not that someone has checked it.
- Where a screen's picture and the task row guide differ, the screen wins: the guide is older.
- A picture is one window. What is further down a screen is not in it.

## Making the pictures again

From the project folder (it opens hidden windows on these files only, not the app, and blocks the network):

```powershell
npx electron scripts/rebuild/render-designs.cjs
```

Add words to render only the boards whose names contain them. A full run takes a few minutes. The text cursor on a board that shows one may differ between runs.

In the tables, a name such as `inbox-1340` stands for `inbox-1340-light.png` and `inbox-1340-dark.png`.

## Sidebar

Pictures in `screens/sidebar/`.

| Picture | Shows | New behaviour in it |
|---|---|---|
| `sidebar-h` | Sidebar H, shown on My Day | None listed |

## Task row guide

Pictures in `screens/task-row/`.

| Picture | Shows | New behaviour in it |
|---|---|---|
| `row-details-guide.png` | The written guide to the row (one tall picture, light only) | Flag click cycles priority, peek, natural-language dates in a title, "Complete all" |
| `row-details-a` | Dates, subtasks and sections | None listed |
| `row-details-b` | Focus, hover and peek | Peek |
| `row-details-c` | Editing in place | Natural-language dates |
| `row-details-d` | Completing a task | "Complete all" |
| `row-details-try.png` | The guide's try-it board (light only) | None listed |

## My Day

Pictures in `screens/my-day/`.

| Picture | Shows | New behaviour in it |
|---|---|---|
| `Main.png` (light), `my-day-1340-dark.png` | My Day | Schedule box under the header |
| `my-day-hover-1340` | Pointer over a row | Flag click cycles priority |
| `my-day-search-1340` | Search | None listed |
| `search-empty-1340` | Search with no results | None listed |
| `my-day-new-task-1340` | Adding a task | None listed |
| `my-day-detail-1340` | Task details open | "Due date" label; due date, priority, reminder and tag always shown |
| `my-day-scheduler-1340` | Scheduler open | "To place" list |
| `my-day-suggestions-1340` | Suggestions open | Due, Anytime and Someday groups |
| `my-day-context-1340` | Menu on a task | Quick "Due date" row |
| `opt-menu-1-date` | Menu on a task, date pop-up open | Due date pop-up in the menu |
| `my-day-multi-1340` | Several tasks selected | None listed |
| `my-day-bulk-1340` | Several selected, priority open | None listed |
| `opt-select-4-move` | Several selected, Move to open | None listed |
| `toast-complete-1340` | Undo toast after completing | None listed |

## Other lists

Pictures in `screens/lists/`.

| Picture | Shows | New behaviour in it |
|---|---|---|
| `inbox-1340` | Inbox | Line under the title |
| `planned-1340` | Planned, calendar closed | Calendar opened from a header icon |
| `opt-planned-2-calendar` | Planned, calendar open | Calendar opened from a header icon |
| `planned-detail-1340` | Planned with task details | None listed |
| `important-1340` | Important | Line under the title |
| `anytime-1340` | Anytime | Line under the title; flat list with "Group by" in the three dots menu |
| `view-anytime-grouped` | Anytime grouped by area | "Group by" in the three dots menu |
| `someday-1340` | Someday | Line under the title |
| `view-someday-projects` | Someday, Projects tab | None listed |
| `waiting-1340` | Waiting For | Line under the title; one list by follow-up date; actions on hover |
| `view-waiting-menu` | Waiting For, actions on a row | Actions on hover |
| `view-waiting-edit` | Waiting For, editing the follow-up | None listed |

## Projects

Pictures in `screens/projects/`.

| Picture | Shows | New behaviour in it |
|---|---|---|
| `project-list-1340` | List view | Milestones box above the list |
| `project-board-1340` | Board view | None listed |
| `project-timeline-1340` | Timeline view | None listed |
| `project-calendar-1340` | Calendar view | None listed |
| `project-table-1340` | Table view | None listed |
| `project-actions-1340` | Project actions menu | None listed |
| `project-context-1340` | Menu on a project in the sidebar | None listed |
| `project-views-manage-1340` | Views menu | None listed |
| `project-empty-1340` | Empty project | None listed |
| `new-project-1340` | New project dialog | None listed |
| `fx-mproject-1-add` | New project dialog, "Add property" open | None listed |

## Areas and tags

Pictures in `screens/areas-tags/`.

| Picture | Shows | New behaviour in it |
|---|---|---|
| `area-1340` | Area | Project tiles above the tasks; actions menu in the header |
| `area-context-1340` | Menu on an area | None listed |
| `new-area-1340` | New area dialog | None listed |
| `tag-1340` | Tag | Columns, Open / Completed switch, "New task" line |
| `tag-context-1340` | Menu on a tag | None listed |
| `tag-empty-1340` | Tag with no tasks | None listed |

## Task details

Pictures in `screens/task-details/`.

| Picture | Shows | New behaviour in it |
|---|---|---|
| `detail-full-1340` | A scheduled task | None listed |
| `opt-details-2-empty` | Nothing set | Due date, priority, reminder and tag shown grey when empty |
| `opt-details-2-notags` | No tags | None listed |
| `opt-details-2-tags` | Several tags | None listed |
| `detail-project-task-1340` | A project task with subtasks | None listed |
| `detail-waiting-1340` | A task in Waiting For | None listed |
| `detail-when-1340` | Due date pop-up | "When" renamed "Due date" |
| `detail-priority-1340` | Priority pop-up | None listed |
| `detail-tag-1340` | Tag pop-up | None listed |
| `detail-reminder-1340` | Reminder pop-up | None listed |
| `detail-property-1340` | "Add property" menu | None listed |

## Menus and overlays

Pictures in `screens/menus/`.

| Picture | Shows | New behaviour in it |
|---|---|---|
| `notifications-1340` | Notifications under the bell | Panel under the bell, filter, combined focus alerts, complete and snooze |
| `profile-menu-1340` | Profile menu (drawn with the app's current parts) | None listed |
| `command-palette-1340` | Command palette (still the old layout, with emoji icons, which the rules forbid) | None listed |
| `command-palette-query-1340` | Command palette while searching (same note) | None listed |

## Goals: list, new goal and check-in

Pictures in `screens/goals/`.

| Picture | Shows | New behaviour in it |
|---|---|---|
| `goals-1340` | Goals | Next check-in date; "Check in" on hover |
| `st-goals-sections` | Completed and archived closed | None listed |
| `st-goals-sections-open` | Completed and archived open | Completion date on a finished goal |
| `st-goals-row-menu` | Menu on a goal | None listed |
| `st-goals-search` | Search | Match highlighted; key result named |
| `st-goals-search-empty` | Search with no matches | None listed |
| `st-goals-empty` | No goals yet | None listed |
| `st-goal-deleted` | Goal deleted, with undo | None listed |
| `goal-new-1340` | New goal | Why, check-in rhythm and more while creating |
| `nx-newgoal-1-period` | New goal, choosing the period | None listed |
| `st-goalnew-error-title` | New goal, title missing | None listed |
| `st-goalnew-error-dates` | New goal, dates in the wrong order | None listed |
| `goal-checkin-1340` | Check-in | Columns; minus / plus on number key results |
| `st-checkin-note` | Check-in, writing notes | Note field grows; note button fills in |
| `st-checkin-long` | Check-in with long key results | None listed |

## Goal details and key results

Pictures in `screens/goal-details/`.

| Picture | Shows | New behaviour in it |
|---|---|---|
| `goal-detail-1340` | Goal details | One key result at a time, with a chart |
| `st-goal-habit` | Habit key result | Done today, week squares, streak |
| `st-goal-work` | Linked work | A linked project is one row; task dates |
| `st-goal-work-empty` | No work linked | Empty state with "Link work" |
| `st-goal-link` | Linking work | None listed |
| `st-goal-link-empty` | Nothing to link | None listed |
| `st-goal-update` | Updating a number | Click the value to type a new one |
| `st-goal-menu` | Key result menu | None listed |
| `st-goal-kr-add` | New key result, choosing how to measure | None listed |
| `st-goal-kr-add-habit` | New habit key result | None listed |
| `st-goal-kr-edit` | Edit key result | None listed |
| `st-goal-kr-error` | Start equals target | Save switched off |
| `st-goal-kr-delete` | Delete key result | In-app confirm dialog |
| `st-goal-options` | Goal menu | None listed |
| `st-goal-delete` | Delete goal | In-app confirm dialog |
| `st-goal-rename` | Renaming | None listed |
| `st-goal-why` | "Why this matters" shown | None listed |
| `st-goal-why-edit` | "Why this matters" being written | None listed |
| `st-goal-period` | Period menu | A quarter applies at once |
| `st-goal-period-custom` | Custom dates | Only custom dates need Save |
| `st-goal-period-error` | Dates in the wrong order | None listed |
| `st-goal-rhythm` | Check-in rhythm menu | None listed |
| `st-goal-area` | Area menu | None listed |
| `st-goal-no-krs` | No key results | None listed |
| `st-goal-paused` | Paused | Status and Resume on the page |
| `st-goal-completed` | Completed | Status and Reopen on the page |
| `st-goal-archived` | Archived | Status and Unarchive on the page |
| `st-krpick-task` | Task details, choosing a key result | Shows the key result's name |
| `st-krpick-task-empty` | Task details, no key result found | None listed |
| `st-krpick-project` | New project, choosing a key result | None listed |

## Pomodoro

Pictures in `screens/pomodoro/`.

| Picture | Shows | New behaviour in it |
|---|---|---|
| `pomodoro-1340` | Pomodoro | Pomodoro icon as timer and counters |
| `st-pomodoro-choose` | Choosing a task | Searchable list with My Day tasks and estimates |
| `st-pomodoro-running` | Running | None listed |
| `st-pomodoro-settings` | Timer settings | None listed |

## Settings (a window over your work: new behaviour on every tab)

Pictures in `screens/settings/`.

| Picture | Shows | New behaviour in it |
|---|---|---|
| `settings-general-1340` | General | Window over the current screen |
| `settings-appearance-1340` | Appearance | Window over the current screen |
| `settings-modules-1340` | Modules | Window over the current screen |
| `settings-keyboard-1340` | Keyboard | Window over the current screen |
| `settings-notifications-1340` | Notifications | Window over the current screen |
| `settings-privacy-lock-1340` | Privacy & Lock | Window over the current screen |
| `settings-data-backup-1340` | Data & Backup | Window over the current screen |
| `settings-sync-1340` | Sync | Window over the current screen |
| `settings-advanced-1340` | Advanced | Window over the current screen |

## Small windows

Pictures in `screens/windows/`.

| Picture | Shows | New behaviour in it |
|---|---|---|
| `win-quickadd-win` | Quick add | None listed |
| `win-quickadd-typed-win` | Quick add, typing | Priority by name |
| `st-qa-date` | Quick add, due date | Due dates other than today |
| `st-qa-tags` | Quick add, tags | None listed |
| `win-omnibar-win` | Omnibar | Suggestions before typing |
| `win-omnibar-typed-win` | Omnibar, searching | One box in place of four modes |
| `st-ob-add` | Omnibar, adding a task | One box |
| `st-ob-lists` | Omnibar, opening a list | One box |
| `st-ob-focus` | Omnibar, starting a focus | One box |
| `win-mini-timer-win` | Mini timer | Pill |
| `st-mt-hover` | Mini timer, pointer over it | Pill that grows |
| `st-mt-paused` | Mini timer, paused | None listed |
| `st-mt-idle` | Mini timer, no task | None listed |
| `st-mt-break` | Mini timer, short break | Cup during breaks |

## Not redesigned: the old layout in the new colours and font. Not a design to build from

Pictures in `screens/not-redesigned/`.

| Picture | Shows | New behaviour in it |
|---|---|---|
| `habits-1340` | Habits | None listed |
| `dashboard-1340` | Dashboard | None listed |
| `focus-mode-1340` | Focus mode | None listed |
| `app-lock-1340` | Lock screen | None listed |
| `onboarding-1-1340` | Onboarding, step 1 | None listed |
| `onboarding-2-1340` | Onboarding, step 2 | None listed |
| `onboarding-3-1340` | Onboarding, step 3 | None listed |
| `onboarding-4-1340` | Onboarding, step 4 | None listed |

## No picture

| Missing | Why |
|---|---|
| Weekly review | The canvas board shows the command palette with no results: a bad capture |
| My Day with completed tasks open | The canvas board shows the section closed, the same as My Day |
| Collapsed sidebar | No board exists |

## Left on the canvas

- Boards that came out pixel for pixel the same as one listed above (the "chosen" and "Projects: layout A views" copies).
- Older versions: `fx-mproject-1`, `fx-marea-1` and `fx-notif-2` (same dialog or panel over an older screen), `nx-settings-2`, `nx-checkin-3` and `nx-pomodoro-2` (first versions).
- `my-day-ref-things`: a reference picture of another app.
