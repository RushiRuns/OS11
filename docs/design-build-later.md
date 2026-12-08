# Design behaviour to build later

Saved 27 November 2026.

The chosen mockups on the [OS11 desktop app canvas](https://claude.ai/artifact/SKrK7ekMv1naVAapSu6h8E) show some behaviour the app does not have. None of it is applied to the app, and nothing here is scheduled. This file is so it is not forgotten when a screen gets built.

**What is listed:** behaviour in the chosen (default) designs that needs new code. Pure restyling is left out (colours, spacing, the sidebar, the new dialog layouts).

**How it was checked:** compared with the source on branch `feat/lan-sync` by reading and searching it. Nothing was tested in the running app. Search the source again before building an item.

## Task lists

| Screen | To build | Board | Today in the app |
|---|---|---|---|
| My Day | Schedule box under the header listing timed tasks; rows then drop their time range | `Main` | No schedule box |
| Task rows | Click the flag on hover to cycle priority | `row-details-guide` | Not found |
| Task rows | Peek at a task without opening it | `row-details-guide` | Not found |
| Task rows | Natural-language dates while editing a title in place | `row-details-guide` | Not found on the task card |
| Task rows | "Complete all" with an undo toast | `row-details-guide` | Only the bulk bar completes several |
| Scheduler | "To place (n)" list at the bottom of the timeline | `my-day-scheduler-1340` | Shows only an "n not placed" count |
| Suggestions | Collapsible Due, Anytime and Someday groups | `my-day-suggestions-1340` | Excludes Someday (`SuggestionsSidebar.tsx`) |
| Task details | Rename "When" to "Due date"; due date, priority, reminder and tag always shown, grey when empty | `my-day-detail-1340` | Renamed, plan 51; the always-shown properties were already there |
| Right-click menu | Quick "Due date" row with its date pop-up | `my-day-context-1340` | Built, plan 48 |
| Inbox, Important, Anytime, Someday, Waiting For | A grey one-line description under each title | `inbox-1340` and the matching boards | Built for Inbox, Important and Anytime (plan 51); Waiting For shows its overdue count (plan 50); the Someday design has no line |
| Anytime | Flat list by default, "Group by" moved into the three dots menu | `anytime-1340` | Built, plan 51 |
| Waiting For | One list ordered by follow-up date, actions on hover | `waiting-1340` | Built, plan 50 |
| Planned | Calendar opened and closed from a header icon, closed by default | `planned-1340`, `opt-planned-2-calendar` | Calendar always shown, hidden while a task is open |
| Project list | Milestones box above the list | `project-list-1340` | No milestones in the list view |

## Areas, tags and notifications

| Screen | To build | Board | Today in the app |
|---|---|---|---|
| Area | Project tiles above the tasks, each with its next task and open count; actions menu in the header | `area-1340` | Project cards with progress, below the tasks |
| Tag | Columns (task, area, list, due date) and an Open / Completed switch | `tag-1340` | Built, plan 49 |
| Tag | "New task" line | `tag-1340` | Built, plan 49 |
| Notifications | Panel under the bell instead of a side drawer | `notifications-1340` | Built, plan 47 |
| Notifications | All / Tasks / Focus filter | `notifications-1340` | Built, plan 47 |
| Notifications | Focus alerts combined into one row | `notifications-1340` | Built, plan 47 |
| Notifications | Complete and snooze from the panel | `notifications-1340` | Built, plan 47 |

## Goals and Pomodoro

| Screen | To build | Board | Today in the app |
|---|---|---|---|
| Goals | Next check-in date on each row; "Check in" on hover | `goals-1340` | Button always shown, no next date |
| Goal details | One key result at a time, with a chart against an even pace | `goal-detail-1340` | Expanding rows with a small history line |
| New goal | "Why this matters", check-in rhythm and more properties while creating | `goal-new-1340` | Title and period only |
| Check-in | Columns, with a minus / plus stepper on number key results | `goal-checkin-1340` | Cards with a plain number input |
| Goal details, habit | Done today button, this week as seven squares, streak and days this quarter | `st-goal-habit` | A tick button, a count and a streak; no week squares |
| Goal details, linked work | A linked project is one row with its done count; tasks show a date; an empty state with a Link work button | `st-goal-work`, `st-goal-work-empty` | Lists every task, including the project's own; one line of text when empty |
| Goal details, number | Click the large value to type a new one; Enter saves, Esc cancels | `st-goal-update` | A separate "Update number" box in the expanded row |
| Goal details, actions | Deleting a goal or a key result confirmed in an in-app dialog | `st-goal-delete`, `st-goal-kr-delete` | A system confirm pop-up (a deleted goal already gets an Undo toast) |
| Key result dialog | Save is switched off while start equals target | `st-goal-kr-error` | Save can be pressed and then shows an error |
| Task details, key result | Shows the key result's name | `st-krpick-task` | Shows the goal's name and the key result |
| Goals search | The match is highlighted; a goal found through a key result names that key result | `st-goals-search` | The goal is listed with its usual line and no highlight |
| Goals, finished | A completed goal's row gives its completion date | `st-goals-sections-open` | Period, rhythm and key result count |
| Goal details, period | Picking a quarter applies at once; only custom dates need Save | `st-goal-period`, `st-goal-period-custom` | Every change needs Save |
| Goal details, stopped goals | "Paused", "Completed" with its date or "Archived" beside the properties; Resume, Reopen or Unarchive where "Check in" was; no pace wording | `st-goal-paused`, `st-goal-completed`, `st-goal-archived` | No status on the page; the way back is in the goal menu |
| Check-in note | The note field grows with the text; the note button fills in once a note exists | `st-checkin-note` | A one-line field |
| Pomodoro | Pomodoro icon as the timer and the interval counters (black in light, white in dark) | `pomodoro-1340` | Ring and dots |
| Pomodoro | Searchable task dropdown with My Day tasks and estimates | `st-pomodoro-choose` | Plain list of unfinished tasks |
| Settings | A window over the current screen, on all nine tabs | `settings-*-1340` | A full page |

## Capture windows

| Window | To build | Board | Today in the app | If you want the look first |
|---|---|---|---|---|
| Quick add | Choose a due date other than today | `st-qa-date` | The calendar button only sets today | Keep "Today" only |
| Quick add | Priority shown by name | `win-quickadd-typed-win` | Shows P1 to P4 | Keep P numbers |
| Omnibar | One box replacing the four modes, mixing tasks, lists and actions | `win-omnibar-typed-win`, `st-ob-*` | Add, Search, Open List and Start Pomodoro modes | Keep the current omnibar until the whole change is built |
| Omnibar | Suggestions before typing | `win-omnibar-win` | A hint line | Goes with the one box |
| Mini timer | A pill that grows when the pointer is over it | `win-mini-timer-win`, `st-mt-hover` | Fixed 220 x 84 window | Keep that size and always show the expanded layout |
| Mini timer | A cup in place of the pomodoro icon during breaks | `st-mt-break` | Same icon, with a text label | Small icon change |

## Faults in the app today

These are not design changes and can be fixed on their own. Found by reading the code; not reproduced.

- **Omnibar, add:** tags and list typed in the box are dropped when the task is created.
- **Omnibar, search:** Enter does not open the task.
- **Omnibar, open list:** the main window does not switch list.
- **Omnibar, start Pomodoro:** sends `session_type` where `type` is expected.
- **Settings, Quick-Add Default List:** saved but never read.
- **Shortcuts:** `Ctrl+Shift+T` is the default for both Toggle Theme and the system-wide Toggle Always on Top (`src/shared/constants/shortcuts.ts`).

A separate session was suggested for the first five.

- **Goals, unlink:** unlinking a task that is listed only because its project is linked does nothing (`KeyResultRow.tsx`).
- **Goals, search:** if only completed or archived goals match, "No matching goals" shows while the match sits in a closed section (`GoalsView.tsx`).
- **Quit (reproduced 27 November 2026):** the first request to quit closes the windows but leaves OS11 running; a second one quits. Seen on the unpackaged build with sync off, the default. Likely cause, not verified: with sync off the shutdown finishes at once and calls `app.quit()` while Electron is still handling the first request (`stopAppSyncBeforeQuit` in `src/main/sync/app-sync-main.ts`).

Seen in the running app, in the foundation screenshots (28 November 2026). Causes not looked into.

- **Sidebar, tag counts:** they change with the open screen. With three sample tasks tagged `#errands`, My Day shows 1 and Inbox shows 2.
- **Completed:** the number beside the title is 0 while the section under it lists four tasks.
- **My Day (fixed with F2, 28 November 2026):** while the scheduler or suggestions panel was open, the icon on its blue button could hardly be seen.

## Not designed yet

Decide these before building the screen around them.

- Habits screen (still the old design).
- Goals, small ones: the "Goal not found" message, the filled "Check in" button while a check-in is due, and the brief "Saving..." button labels.
- No separate error is needed for habit days, because the stepper stops at 1 and 7.

"Why this matters" under the goal title is drawn on `st-goal-why` and `st-goal-why-edit`; the default board `goal-detail-1340` does not show it.
