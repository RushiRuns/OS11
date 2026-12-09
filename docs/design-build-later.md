# Design behaviour to build later

Saved 27 November 2026. Status checked 9 December 2026 against the code on branch `ui/rebuild` (plans 02 to 73).

The chosen mockups on the [OS11 desktop app canvas](https://claude.ai/artifact/SKrK7ekMv1naVAapSu6h8E) show some behaviour the app did not have. This file lists it, with whether it is built now.

**What is listed:** behaviour in the chosen (default) designs that needed new code. Pure restyling is left out (colours, spacing, the sidebar, the new dialog layouts).

**How it was checked:** each row was compared with the source by reading and searching it, and most were tried in a throwaway copy of the app while their plan was built. Search the source again before relying on a row.

## Status at a glance

| Status | Meaning | Rows |
|---|---|---|
| **Done** | Built and checked | 41 |
| **Partly** | Some of it is built; the Notes column says what is missing | 2 |
| **Not built** | Not built | 1 |
| **Chose otherwise** | A different design was chosen on purpose | 1 |

45 rows in all. Of the 12 faults below, 7 are fixed and 5 are open.

## Task lists

| Screen | To build | Board | Status | Notes |
|---|---|---|---|---|
| My Day | Schedule box under the header listing timed tasks; rows then drop their time range | `Main` | **Done** | Plan 54 |
| Task rows | Click the flag on hover to cycle priority | `row-details-guide` | **Done** | Plans 59 and 60 |
| Task rows | Peek at a task without opening it | `row-details-guide` | **Done** | Plan 62 |
| Task rows | Natural-language dates while editing a title in place | `row-details-guide` | **Done** | Plan 61 |
| Task rows | "Complete all" with an undo toast | `row-details-guide` | **Done** | Plan 60 (when finishing a task with open subtasks) |
| Scheduler | "To place (n)" list at the bottom of the timeline | `my-day-scheduler-1340` | **Done** | Plan 55 |
| Suggestions | Collapsible Due, Anytime and Someday groups | `my-day-suggestions-1340` | **Done** | Plan 56 |
| Task details | Rename "When" to "Due date"; due date, priority, reminder and tag always shown, grey when empty | `my-day-detail-1340` | **Done** | Plan 51; the properties were already there |
| Right-click menu | Quick "Due date" row with its date pop-up | `my-day-context-1340` | **Done** | Plan 48 |
| Inbox, Important, Anytime, Someday, Waiting For | A grey one-line description under each title | `inbox-1340` and the matching boards | **Done** | Plans 50 and 51; the Someday design has no line |
| Anytime | Flat list by default, "Group by" moved into the three dots menu | `anytime-1340` | **Done** | Plan 51 |
| Waiting For | One list ordered by follow-up date, actions on hover | `waiting-1340` | **Done** | Plan 50 |
| Planned | Calendar opened and closed from a header icon, closed by default | `planned-1340`, `opt-planned-2-calendar` | **Done** | Plan 52 |
| Project list | Milestones box above the list | `project-list-1340` | **Done** | Plan 64 |

## Areas, tags and notifications

| Screen | To build | Board | Status | Notes |
|---|---|---|---|---|
| Area | Project tiles above the tasks, each with its next task and open count; actions menu in the header | `area-1340` | **Done** | Plan 53 |
| Tag | Columns (task, area, list, due date) and an Open / Completed switch | `tag-1340` | **Done** | Plan 49 |
| Tag | "New task" line | `tag-1340` | **Done** | Plan 49 |
| Notifications | Panel under the bell instead of a side drawer | `notifications-1340` | **Done** | Plan 47 |
| Notifications | All / Tasks / Focus filter | `notifications-1340` | **Done** | Plan 47 |
| Notifications | Focus alerts combined into one row | `notifications-1340` | **Done** | Plan 47 |
| Notifications | Complete and snooze from the panel | `notifications-1340` | **Done** | Plan 47 |

## Goals and Pomodoro

| Screen | To build | Board | Status | Notes |
|---|---|---|---|---|
| Goals | Next check-in date on each row; "Check in" on hover | `goals-1340` | **Partly** | The next check-in date is built (plan 66). "Check in" is still always shown, not only on hover |
| Goal details | One key result at a time, with a chart against an even pace | `goal-detail-1340` | **Chose otherwise** | You chose rows that open in place (plans 34 and 36). No chart against an even pace |
| New goal | "Why this matters", check-in rhythm and more properties while creating | `goal-new-1340` | **Done** | Plans 35 and 67 |
| Check-in | Columns, with a minus / plus stepper on number key results | `goal-checkin-1340` | **Done** | Columns in plan 37, stepper in plan 67 |
| Goal details, habit | Done today button, this week as seven squares, streak and days this quarter | `st-goal-habit` | **Done** | Plan 69 |
| Goal details, linked work | A linked project is one row with its done count; tasks show a date; an empty state with a Link work button | `st-goal-work`, `st-goal-work-empty` | **Done** | Plan 70 |
| Goal details, number | Click the large value to type a new one; Enter saves, Esc cancels | `st-goal-update` | **Partly** | Typing a number and Enter saves, with a hint (plan 69), but in the "Update number" box, not on the large value |
| Goal details, actions | Deleting a goal or a key result confirmed in an in-app dialog | `st-goal-delete`, `st-goal-kr-delete` | **Done** | Plan 68 |
| Key result dialog | Save is switched off while start equals target | `st-goal-kr-error` | **Done** | Plan 69 |
| Task details, key result | Shows the key result's name | `st-krpick-task` | **Not built** | Still shows the goal's name and the key result ("Goal › Key result") |
| Goals search | The match is highlighted; a goal found through a key result names that key result | `st-goals-search` | **Done** | Plan 66 |
| Goals, finished | A completed goal's row gives its completion date | `st-goals-sections-open` | **Done** | Plan 66 |
| Goal details, period | Picking a quarter applies at once; only custom dates need Save | `st-goal-period`, `st-goal-period-custom` | **Done** | Plan 68 |
| Goal details, stopped goals | "Paused", "Completed" with its date or "Archived" beside the properties; Resume, Reopen or Unarchive where "Check in" was; no pace wording | `st-goal-paused`, `st-goal-completed`, `st-goal-archived` | **Done** | Plan 68 |
| Check-in note | The note field grows with the text; the note button fills in once a note exists | `st-checkin-note` | **Done** | Plan 67 |
| Pomodoro | Pomodoro icon as the timer and the interval counters (black in light, white in dark) | `pomodoro-1340` | **Done** | Plan 39 |
| Pomodoro | Searchable task dropdown with My Day tasks and estimates | `st-pomodoro-choose` | **Done** | Plan 39 |
| Settings | A window over the current screen, on all nine tabs | `settings-*-1340` | **Done** | Plan 40 |

## Capture windows

| Screen | To build | Board | Status | Notes |
|---|---|---|---|---|
| Quick add | Choose a due date other than today | `st-qa-date` | **Done** | Plan 45 |
| Quick add | Priority shown by name | `win-quickadd-typed-win` | **Done** | Plan 45 |
| Omnibar | One box replacing the four modes, mixing tasks, lists and actions | `win-omnibar-typed-win`, `st-ob-*` | **Done** | Plan 44 |
| Omnibar | Suggestions before typing | `win-omnibar-win` | **Done** | Plan 44 |
| Mini timer | A pill that grows when the pointer is over it | `win-mini-timer-win`, `st-mt-hover` | **Done** | Plans 45 and 72 |
| Mini timer | A cup in place of the pomodoro icon during breaks | `st-mt-break` | **Done** | Plan 45 |

## Faults in the app today

These are not design changes and can be fixed on their own. Found by reading the code; not all reproduced.

| Fault | Status | Notes |
|---|---|---|
| Omnibar, add: tags and list typed in the box are dropped when the task is created. | **Fixed** | plan 44 |
| Omnibar, search: Enter does not open the task. | **Fixed** | plan 44 |
| Omnibar, open list: the main window does not switch list. | **Fixed** | plan 44 |
| Omnibar, start Pomodoro: sends `session_type` where `type` is expected. | **Fixed** | `8d7c405` |
| Settings, Quick-Add Default List: saved but never read. | **Open** | still only saved (`default_list_id`) |
| Shortcuts: `Ctrl+Shift+T` is the default for both Toggle Theme and the system-wide Toggle Always on Top (`src/shared/constants/shortcuts.ts`). | **Open** | still both |
| Goals, unlink: unlinking a task that is listed only because its project is linked does nothing (`KeyResultRow.tsx`). | **Fixed** | plan 70: a linked project is one row, its tasks are no longer listed |
| Goals, search: if only completed or archived goals match, "No matching goals" shows while the match sits in a closed section (`GoalsView.tsx`). | **Fixed** | plan 66 |
| Quit (reproduced 27 November 2026): the first request to quit closes the windows but leaves OS11 running; a second one quits. Seen on the unpackaged build with sync off. Likely cause, not verified: with sync off the shutdown finishes at once and calls `app.quit()` while Electron is still handling the first request (`stopAppSyncBeforeQuit` in `src/main/sync/app-sync-main.ts`). | **Open** | not rechecked since 27 November |
| Sidebar, tag counts: they change with the open screen. With three sample tasks tagged `#errands`, My Day shows 1 and Inbox shows 2. | **Open** | not rechecked since 28 November |
| Completed: the number beside the title is 0 while the section under it lists four tasks. | **Open** | not rechecked since 28 November |
| My Day: while the scheduler or suggestions panel was open, the icon on its blue button could hardly be seen. | **Fixed** | F2, 28 November 2026 |

Other open faults are listed in [ui-rebuild-plan.md](ui-rebuild-plan.md), and the ones plan 73 left alone are named in [plan 73](rebuild/plans/73-leftovers.md).

## Not designed yet

Decide these before building the screen around them.

- Habits screen (still the old design).
- Goals, small ones: the "Goal not found" message, the filled "Check in" button while a check-in is due, and the brief "Saving..." button labels.
- No separate error is needed for habit days, because the stepper stops at 1 and 7.

"Why this matters" under the goal title is drawn on `st-goal-why` and `st-goal-why-edit`; the default board `goal-detail-1340` does not show it.
