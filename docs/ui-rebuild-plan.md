# UI and behaviour rebuild: working plan

Saved 27 November 2026. This is the reference for the whole process. Read it before planning or reviewing any step.

## The idea

Antigravity (an AI IDE) makes the changes to the app. Claude writes small plans it can follow without guessing, and reviews the results. Antigravity is weaker at planning and coding, so each plan must leave nothing to interpretation.

Small plans alone won't stop a weaker agent from making mistakes. It also needs a clear picture to copy and a way to catch errors.

## How it works

1. **Claude builds the foundation.** Colours, font, shared parts (task row, menu, dialog, empty state) and the sidebar. Every screen depends on these, so a mistake here spreads everywhere. Once they exist, Antigravity mostly assembles screens from them.
2. **The designs go in the repo.** The canvas is private, so don't count on Antigravity opening it. Claude exports each board as a screenshot plus its HTML and CSS. The HTML shows the look only; it has made-up data and isn't code to paste into the app.
3. **One rules file Antigravity reads every time.** For example: don't touch the database or sync, don't add libraries, don't restyle anything outside the plan, stop and ask if something is unclear.
4. **One small plan per screen or state**, written just before it's needed. Plans written all at once would describe code that has already changed.
5. **Automatic checks.** Each plan ends with the build, the tests and a screenshot of the real app to compare with the board. "It looks done" doesn't count.
6. **Claude reviews each result** before it's committed. If it fails, Claude writes a short fix plan.

## What each plan contains

| Section | What it says |
|---|---|
| Goal | One sentence |
| Design | The exact screenshots to match |
| Files | The ones it may edit; everything else is off limits |
| Steps | Small, numbered, with names of existing components to reuse |
| States | Empty, error, hover, light and dark |
| Don't | The likely mistakes for this screen |
| Done when | A checklist with commands and expected results |

## Order of work

- **First, restyle only.** Screens change their look, with no new behaviour.
- **Then new behaviour**, one item at a time from [design-build-later.md](design-build-later.md). The owner has said not to apply it yet, so it waits for their go-ahead.
- **Skip undesigned screens**, such as Habits and Dashboard, until the owner has chosen designs.

## Before it starts

The branch has uncommitted changes and unpushed work. Save that and give Antigravity its own branch, so any bad result is easy to throw away.

**Test it with one plan first.** Pick something small, such as the empty states, and see where Antigravity goes wrong. Its mistakes show how detailed the other plans need to be.

## Trade-off

Reviewing costs some of Claude's time on every step. If Antigravity keeps failing a particular kind of task, it's cheaper for Claude to do that one.

## Where the designs are

- Canvas: [OS11 desktop app](https://claude.ai/artifact/SKrK7ekMv1naVAapSu6h8E)
- In the repo: [rebuild/designs/README.md](rebuild/designs/README.md) (a picture of every chosen board, with its HTML and CSS)
- Behaviour not yet in the app: [design-build-later.md](design-build-later.md)

## Progress

Update this after every step.

| Step | Status |
|---|---|
| Plan agreed and saved | Saved 27 November 2026 |
| Save current work, create Antigravity's branch `ui/rebuild` | Done 28 November 2026 (from `feat/lan-sync`, not pushed) |
| Export the designs into the repo | Done 1 December 2026 (F8): [rebuild/designs/README.md](rebuild/designs/README.md). Committed 1 December 2026 |
| Rules file for Antigravity | Written 27 November 2026: `AGENTS.md`. On 29 November 2026 it was changed to require pasted command output in reports |
| Foundation | [rebuild/foundation-plan.md](rebuild/foundation-plan.md): F1 (screenshot tool) built and committed 28 November 2026. F2 (colours) built and committed the same day. F3 (Inter) built and committed the same day. F4 (square progress mark) built by Antigravity, reviewed and committed the same day. F5 (shared pieces) done: empty state (plan 01), menus (plan 03) and dialog (plan 04), committed 29 November 2026; the toast needed no change. F6 (task row) is split into small plans; plans 05 and 06 are committed; part 3 is committed; part 4 is committed. F7 (sidebar): all 4 parts are committed; a drag bug it introduced is fixed and committed. F8 (designs in the repo) built and committed 1 December 2026 |
| First test plan | [rebuild/plans/01-empty-state.md](rebuild/plans/01-empty-state.md): carried out by Antigravity, reviewed, passed and committed 28 November 2026 |
| Plan 02, square progress mark (F4) | [rebuild/plans/02-progress-mark.md](rebuild/plans/02-progress-mark.md): carried out by Antigravity, reviewed, passed and committed 28 November 2026 |
| Plan 03, menus (F5) | [rebuild/plans/03-menus.md](rebuild/plans/03-menus.md): written 28 November 2026; carried out by Antigravity, reviewed, passed and committed 29 November 2026 |
| Plan 04, dialog (F5) | [rebuild/plans/04-dialog.md](rebuild/plans/04-dialog.md): written 29 November 2026; carried out by Antigravity, reviewed, passed and committed the same day |
| Plan 05, task row text and spacing (F6) | [rebuild/plans/05-task-row-text.md](rebuild/plans/05-task-row-text.md): written 29 November 2026; carried out by Antigravity, reviewed and passed the same day, committed 30 November 2026 |
| Plan 06, what a task row shows (F6) | [rebuild/plans/06-task-row-contents.md](rebuild/plans/06-task-row-contents.md): written and dry-run 30 November 2026; carried out by Antigravity the same day, code passed review. Review found a bug written in the plan: after the ring was clicked, app shortcuts such as Ctrl+K did nothing, because the ring stopped every key. Claude fixed it the same day on the owner's request (`TaskCard.tsx`) and checked it in a throwaway copy of the app. Committed 30 November 2026 |
| Task row part 3, the right edge (F6) | Built by Claude on 30 November 2026 at the owner's request, without a plan for Antigravity: [rebuild/foundation-plan.md](rebuild/foundation-plan.md). Build, 1717 tests and a throwaway-app check pass. Committed 1 December 2026 |
| Task row part 4, selection and drag (F6) | Built by Claude on 1 December 2026 at the owner's request: [rebuild/foundation-plan.md](rebuild/foundation-plan.md). Build, 1717 tests and a throwaway-app check pass. Committed 1 December 2026 |
| Sidebar part 1, the tiles (F7) | Built by Claude on 1 December 2026 at the owner's request: [rebuild/foundation-plan.md](rebuild/foundation-plan.md). Build, 1723 tests and a throwaway-app check pass. Committed 1 December 2026 |
| Sidebar part 2, areas and projects (F7) | Built by Claude on 1 December 2026 at the owner's request: [rebuild/foundation-plan.md](rebuild/foundation-plan.md). Build, 1727 tests and a throwaway-app check pass. Committed 1 December 2026 |
| Sidebar part 3, tags, profile row and bottom button (F7) | Built by Claude on 1 December 2026 at the owner's request: [rebuild/foundation-plan.md](rebuild/foundation-plan.md). Build, 1729 tests and a throwaway-app check pass. Committed 1 December 2026 |
| Sidebar part 4, collapsed sidebar (F7) | Built by Claude on 1 December 2026 at the owner's request: [rebuild/foundation-plan.md](rebuild/foundation-plan.md). Build, 1729 tests and a throwaway-app check pass. Committed 1 December 2026 |
| Stylesheet room, drag mark and sidebar drop bug | Done by Claude on 1 December 2026 at the owner's request: [rebuild/foundation-plan.md](rebuild/foundation-plan.md). Main stylesheet 33,380 bytes of 35,840; build, 1732 tests and throwaway-app checks pass. Committed 1 December 2026 |
| Plan 07, the top of a task list (My Day, part 1) | [rebuild/plans/07-my-day-header.md](rebuild/plans/07-my-day-header.md): written and dry-run 1 December 2026; carried out by Antigravity the same day. Review: all eight files are identical to the plan, 199 files and 1737 tests pass, lint 9/59. It passed. The review found two faults in the plan itself. With the scheduler, "Group by" and search all open, the date broke onto two lines; Claude fixed it on the owner's request (`TaskListHeader.module.css`, `ViewSearch.module.css`, one new token) and checked it in a throwaway copy of the app. The plan also expected only the magnifier to change on the tag screen, but the shape before the tag name is random, and the report did not notice it had changed. Committed 1 December 2026 |
| Plan 08, the "New task" bar (My Day, part 2) | [rebuild/plans/08-new-task-bar.md](rebuild/plans/08-new-task-bar.md): written and dry-run 1 December 2026 (200 files, 1743 tests, lint 9/59, main stylesheet 33,816 bytes), then checked in a throwaway copy of the app. It also removes a second undo message on Planned, whose extra listener made `Ctrl+Z` do nothing there. Carried out by Antigravity the same day. Review: all thirteen files are identical to the plan, 200 files and 1743 tests pass, lint 9/59. It passed. The review found two faults in the plan itself, fixed by Claude on the owner's request and checked in a throwaway copy of the app: in areas and project lists the bottom of the scrolling list, scrollbar included, ran under the bar; with the sidebar closed the bar started further left on some screens than on others. Committed 1 December 2026 |
| Plan 09, the open search field (My Day, part 3) | [rebuild/plans/09-open-search.md](rebuild/plans/09-open-search.md): written and dry-run 1 December 2026 (201 files, 1749 tests, lint 9/59, main stylesheet 34,028 bytes), then measured in a throwaway copy of the app on every screen with search, at 1340, 900, 760 and 640px. Carried out by Antigravity the same day. Review: all five files are identical to the plan, 201 files and 1749 tests pass, lint 9/59. It passed; the report missed that the scheduler panel's text was drawn differently in its two pictures (chance, not the plan). The review found a fault in the plan: with "Group by" open, a task list's last buttons left the screen at several narrow widths, and on All Tasks the title broke onto two lines. Claude fixed it on the owner's request (`TaskListHeader.module.css`) and checked it in a throwaway copy of the app. Committed 2 December 2026 |
| Plan 10, the scheduler panel (My Day, part 4) | [rebuild/plans/10-scheduler-panel.md](rebuild/plans/10-scheduler-panel.md): written and dry-run 2 December 2026 (202 files, 1756 tests, lint 9/59, main stylesheet 33,973 bytes). Checked in a throwaway copy of the app: dragging, resizing and removing blocks, the flag hiding while the remove mark shows, the "now" line's time, light and dark, and the task details panel staying grey. The right column behind the suggestions panel turns white too, but that panel's own grey covers it until plan 11. Carried out by Antigravity on 2 December 2026: all eight files identical to the plan, 202 files and 1756 tests pass, lint 9/59. It passed. Review found one fault in the plan itself: the plan and the reports wrongly said the suggestions panel turns white. Committed 2 December 2026 (`b92a2ce`) |
| Plan 11, the suggestions panel (My Day, part 5) | [rebuild/plans/11-suggestions-panel.md](rebuild/plans/11-suggestions-panel.md): written and dry-run 2 December 2026 (203 files, 1760 tests, lint 9/59, main stylesheet 34,184 bytes), then checked in a throwaway copy of the app: the panel's white colour, header, group counts, plus buttons, a two-line title, adding every task (header line stays put, empty state shows), focus after adding, `Esc`, light and dark. Left out as new behaviour: folding groups, the Someday group, the second line under a task. Carried out by Antigravity on 2 December 2026: all four files identical to the plan, 203 files and 1760 tests pass, lint 9/59. It passed. Committed 2 December 2026 (`a7f0816`) |
| Plan 12, the top of Anytime, Someday and Waiting For | [rebuild/plans/12-gtd-headers.md](rebuild/plans/12-gtd-headers.md): written and dry-run 3 December 2026 (204 files, 1769 tests, lint 9/59, main stylesheet 34,181 bytes), then measured in a throwaway copy of the app: at 1340, 900, 760 and 640px, with search closed and open, nothing leaves the screen and the line under the title is level with Inbox; the Someday switch, the Group by menu and the overdue count work. Left out as new behaviour: the second line under the title, and the new Waiting For list. Also left for later: the board puts Someday's "Tasks / Projects" switch under the title. Carried out by Antigravity on 3 December 2026: all seven files identical to the plan, 204 files and 1769 tests pass, lint 9/59, and its before and after pictures show the change. It passed. Committed 3 December 2026 (`6f8b5e5`) |
| Plan 13, the top of Planned | [rebuild/plans/13-planned-header.md](rebuild/plans/13-planned-header.md): written and dry-run 3 December 2026 (205 files, 1772 tests, lint 9/59, main stylesheet 34,402 bytes of 35,840), then measured in a throwaway copy of the app at 1340, 900, 760 and 640px, with search closed and open and with task details open: the title and the line under it are level with Inbox, and the search field stays on the screen. In narrow windows the task list, already squeezed beside the calendar, gets 36px narrower (see below). Left out as new behaviour: the second line under the title, the calendar button and the dots. Carried out by Antigravity on 3 December 2026: all four files identical to the plan, 205 files and 1772 tests pass, lint 9/59, and its report matches its pictures. It passed. Committed 3 December 2026 (`789cef4`) |
| Plan 14, Planned's calendar | [rebuild/plans/14-planned-calendar.md](rebuild/plans/14-planned-calendar.md): written and dry-run 3 December 2026 (206 files, 1777 tests, lint 9/59, main stylesheet 34,634 bytes of 35,840), then checked in a throwaway copy of the app: the calendar shows in windows 969px and wider (narrower with the sidebar closed) and is hidden below that; today stays blue under the pointer; the ring on a day shows only with the keyboard; the right-click menu, dragging a task to another day, typing a task at 640px and task details opening and closing all work. Left out as new behaviour: the calendar button that opens and closes it. Carried out by Antigravity on 3 December 2026: all four files identical to the plan, 206 files and 1777 tests pass, lint 9/59, and its report matches its pictures. It passed. Committed 3 December 2026 (`41130be`) |
| Plan 15, the days on Planned | [rebuild/plans/15-planned-days.md](rebuild/plans/15-planned-days.md): written and dry-run 3 December 2026 (207 files, 1783 tests, lint 9/59, main stylesheet 34,870 bytes of 35,840), then checked in a throwaway copy of the app at 1340, 1000, 900, 760 and 640px: dropping a task on a date or on a task of another day moves it, dropping on an overdue day does nothing, and search, the calendar's jump to a day and task details work. The number of tasks beside each day goes away, as in the design. Left out as new behaviour: days with nothing planned. Carried out by Antigravity on 3 December 2026: all six files identical to the plan, 207 files and 1783 tests pass, lint 9/59, and its report matches its pictures. It passed. Committed 3 December 2026 (`6208e25`) |
| Plan 16, room in the startup stylesheet | [rebuild/plans/16-details-loading.md](rebuild/plans/16-details-loading.md): the task details panel loads just after the app starts instead of with it. Written and dry-run 3 December 2026 (208 files, 1786 tests, lint 9/59, main stylesheet 30,779 bytes, down from 34,870, so 5,061 left). All screens were pictured before and after, and the panel's menus and pickers compared in a throwaway copy: no difference from the change. One picture, focus mode in light, loses its card in the picture script only: the script freezes the clock, and then the card's fade-in sometimes never runs, on the committed code too; with a normal clock both versions behave the same. Carried out by Antigravity on 4 December 2026: both files identical to the plan, 208 files and 1786 tests pass, lint 9/59, main stylesheet 30,779 bytes, and its report matches its pictures. It passed. Committed 4 December 2026 (`76c9985`) |
| Plan 17, the frame of the task details | [rebuild/plans/17-details-frame.md](rebuild/plans/17-details-frame.md): white panel, round checkbox and bold title beside the close button, a line under it, and a bottom bar with a red delete icon. Written and dry-run 4 December 2026 (209 files, 1790 tests, lint 9/59, main stylesheet 30,837 bytes), then checked in a throwaway copy of the app: a five-line title, ticking the task, scrolling a long panel (the bar stays put), opening the history, the delete question and closing all work. Left for later plans: the properties side by side, notes above subtasks, the pop-ups. Left out as new behaviour: the paperclip in the bar. Carried out by Antigravity on 4 December 2026: all five files identical to the plan, 209 files and 1790 tests pass, lint 9/59, and its report matches its pictures. It passed. Committed 4 December 2026 (`bfa8c95`) |
| Plan 18, the properties in the task details | [rebuild/plans/18-details-properties.md](rebuild/plans/18-details-properties.md): the properties side by side under the title, "When" first, grey names for the empty ones, "#" in the tag's colour. Written and dry-run 4 December 2026 (210 files, 1794 tests, lint 9/59, main stylesheet 30,867 bytes), then clicked through in a throwaway copy of the app: the date and priority pop-ups, adding and removing a reminder, the tag remove mark with pointer and keyboard, and adding the other properties. The click tests found a fault in the first version of the plan (a click on the bell of an empty reminder did nothing), fixed before hand-over. Not tried: a group of the person's own. With the "Waiting For" fix below committed first, the plan expects 211 files and 1796 tests (checked by applying the plan on top of the fix). Kept the word "When" (the design says "Due date", which is a rename the owner has not asked for). Carried out by Antigravity on 4 December 2026: all four files identical to the plan, 211 files and 1796 tests pass, lint 9/59, and its report matches its pictures; "Waiting For" and the reminder clicks were tried again in the throwaway copy with the new layout. It passed. Committed 4 December 2026 (`99cb90b`) |
| Plan 19, the notes and subtasks in the task details | [rebuild/plans/19-details-writing.md](rebuild/plans/19-details-writing.md): notes above the subtasks, no headings or "1 of 3", the design's sizes, "Add notes…" when empty, and list marks kept inside the text's edge. Written and dry-run 4 December 2026 (212 files, 1800 tests, lint 9/59, main stylesheet 30,912 bytes), then used in a throwaway copy of the app: typing and saving notes, switching tasks, clearing, a bulleted list, adding, ticking and deleting subtasks. Left out as new behaviour: folding finished subtasks. Seen, from plan 18: when a task's tags do not fit one line, the small "+" after them can drop onto a line of its own. Carried out by Antigravity on 4 December 2026: all four files identical to the plan, 212 files and 1800 tests pass, lint 9/59, and its report matches its pictures. It passed. Committed 4 December 2026 (`1cc691a`) |
| Plan 20, the pop-ups in the task details | [rebuild/plans/20-details-menus.md](rebuild/plans/20-details-menus.md): the priority pop-up, the "Add property" menu and the reminder pop-up. Written and dry-run 4 December 2026 (213 files, 1804 tests, lint 9/59, main stylesheet 30,951 bytes), then used in light and dark in a throwaway copy of the app: choosing a priority, `Esc`, both reminder presets and a reminder with its own date and time. The pictures Antigravity takes cannot show the pop-ups; check them at review. Carried out by Antigravity on 6 December 2026: all four files identical to the plan, 213 files and 1804 tests pass, lint 9/59. At review the pop-ups were opened in light and dark in a throwaway copy of the app and behaved as in the dry run. It passed. Committed 6 December 2026 (`fcce33c`) |
| Plan 21, the tag pop-up | [rebuild/plans/21-tag-popup.md](rebuild/plans/21-tag-popup.md): the tag pop-up with a magnifier, a "#" in each tag's colour and no emoji or close button; in the task details it opens under its button instead of in the middle of the window. Written and dry-run 6 December 2026 (214 files, 1808 tests before the arrow-key fix, so 215 files and 1810 tests now; lint 9/59, main stylesheet 31,004 bytes of 35,840), then used in light and dark in a throwaway copy of the app: searching, picking and unpicking, creating a tag, `Esc`, a click outside, and opening it from a task row (`Ctrl+T` while editing a title), where it stays in the middle on a backdrop. The pictures Antigravity takes cannot show it; check it at review. Carried out by Antigravity on 7 December 2026: all files identical to the plan, 215 files and 1810 tests pass, lint 9/59; it rightly reported that the plan counted one changed file too many. The pop-up was used again in light and dark in a throwaway copy of the app and passed. Review found one colour dot left alone on a second line; Claude set the colours out in two even rows. Committed 7 December 2026 (`b136590`) |
| Plan 22, the date pop-up | [rebuild/plans/22-date-popup.md](rebuild/plans/22-date-popup.md): the design's order and look, in the task details, the right-click menu and the new task line. Written and dry-run 7 December 2026 (216 files, 1814 tests, lint 9/59, main stylesheet 31,101 bytes), then used from all three places in a throwaway copy of the app. The dry run caught a fault in the draft (the pop-up sat behind the right-click menu), fixed before hand-over. The time keeps our tick box and list. The pictures Antigravity takes cannot show the pop-up; check it at review. Carried out by Antigravity 7 December 2026; reviewed the same day: code identical to the plan, checks as expected, pictures unchanged, and the pop-up used from all three places with no faults. Committed 7 December 2026 (`7fcc8c1`) |
| Plan 23, the "Key Result" pop-up | [rebuild/plans/23-key-result-popup.md](rebuild/plans/23-key-result-popup.md): the design's look in the task details and the New project dialog. It also fixes two older faults: in New project the pop-up opened behind the dialog and could not be used, and "Add property" › "Key Result" did not open it. Written and dry-run 7 December 2026 (217 files, 1819 tests, lint 9/59, main stylesheet 31,034 bytes), then used from both places in a throwaway copy of the app. The pictures Antigravity takes cannot show the pop-up; check it at review. Carried out by Antigravity on 7 December 2026: code and test identical to the plan, 217 files and 1819 tests pass, lint 9/59. At review the pop-up was used from both places in a throwaway copy of the app with no faults. It passed. Committed 7 December 2026 (`fe97849`) |
| Plan 24, the top of an area | [rebuild/plans/24-area-header.md](rebuild/plans/24-area-header.md): the large title, the line "3 projects · 8 tasks of its own", the thin line, a quiet "+ New Project" and the tasks starting under the title. Written and dry-run 7 December 2026 (218 files, 1823 tests, lint 9/59, main stylesheet 31,034 bytes), then measured at 1340, 900, 760 and 640px with search open and closed. The project cards stay below the tasks: tiles above them are new behaviour. Carried out by Antigravity on 7 December 2026: all four files identical to the plan, 218 files and 1823 tests pass, lint 9/59. It passed. Committed 7 December 2026 (`eb57576`) |
| Plan 25, the top of a tag | [rebuild/plans/25-tag-header.md](rebuild/plans/25-tag-header.md): a "#" in the tag's colour instead of a shape, the number of tasks under the title, the thin line, and "No tasks yet" without an emoji. Written and dry-run 7 December 2026 (219 files, 1827 tests, lint 9/59, main stylesheet 30,988 bytes), then measured at 1340, 760 and 640px, with search, task details and an empty tag. The switch, columns, header dots and "New task" bar in the design are new behaviour and are left out. Not yet carried out by Antigravity |

## My Day

The screen is split into small plans: 07 (header), 08 ("New task" bar), 09 (open search field), 10 (scheduler panel) and 11 (suggestions panel) are written. That finishes the restyle of My Day itself, apart from the task details panel and the schedule box.

The schedule box, the "To place" bar, the tick mark on a block, folding groups, the Someday group and the second line under a suggestion are new behaviour and wait for the owner's go-ahead.

The font size is the user's setting: `--text-base` is 14px by default (set in `theme.ts`), not the 13px written in `tokens.css`. Work out sizes from 14px. Task details are their own screen. Left as it is: the app puts 4px between task rows, and the boards put none.

Still tight in narrow windows after plan 09 and its review: areas and projects run past the edge with search open (as before; their own plans). Task lists fit down to 640px, and so do Anytime, Someday and Waiting For since plan 12.

## Other screens

Plan 12 covers the top of Anytime, Someday and Waiting For, and plan 13 the top of Planned. Plan 14 covers Planned's calendar and plan 15 its days. Still to write, one at a time and just before each is needed: the task details panel, areas, tags, projects, then the screens opened from the profile menu. Plan 16 made room in the main stylesheet first, which had under 1,000 bytes left after plan 15. Plan 17 covers the frame of the task details; plan 18 their properties. Plan 19 covers their notes and subtasks, and plan 20 their three own pop-ups, and plan 21 the tag pop-up. Plan 22 covers the date pop-up and plan 23 the "Key Result" pop-up, and plan 24 the top of an area, and plan 25 the top of a tag. The "Repeat" window has no design: it waits for the owner to ask for one or to leave it as it is.

Planned in narrow windows, older than the rebuild, seen 3 December 2026: the calendar keeps its 240px, so at 640px task names are cut to a letter or two, and a new task typed there slides the list under the sidebar. Plan 14 deals with this by not showing the calendar when there is no room for it; the owner agreed to that on 3 December 2026. The design instead opens it from a button and keeps it closed by default, which is new behaviour.

Task details in narrow windows, older than the rebuild, seen 4 December 2026: in windows narrower than about 930px the panel runs past the right edge, and at 640px most of it cannot be seen.

## Faults in the saving code

Older than the rebuild (`buildCreatorPayload` in `InlineTaskCreator.tsx`), seen 1 December 2026.

- **Fixed the same day on the owner's request:** a task typed on Important disappeared from the screen, because it was saved without a star. It is now starred and filed in the Inbox (build, 1745 tests and a throwaway-app check pass; committed). Tasks typed there before the fix stay as they are: no star, under the built-in Important list.
- **Open:** a task typed on Completed disappears from the screen, because it is not finished. Tasks typed on All Tasks or Completed are filed under those built-in lists, not the Inbox.

- **Fixed 4 December 2026 on the owner's request:** in the task details, "Waiting For" could not be set. Both places that ask for the name (`DetailPanel.tsx`) used the browser's `prompt()`, which the app does not support, so nothing happened. They now use the app's own dialog, and a test stops the browser's prompt coming back anywhere. Checked in a throwaway copy of the app: from "Add property" and from the property itself, `Esc`, Cancel, spaces only, Enter, Save and clearing; the task shows on the Waiting For screen. 210 files and 1792 tests pass, lint 9/59. Committed 4 December 2026.

- **Open, seen 4 December 2026:** in the task details' reminder pop-up, "1 hour before" and "1 day before" set a reminder one hour or one day from now, whatever the task's due date is.
- **Fixed 6 December 2026 on the owner's request:** with "Add property" open, the arrow keys moved to the next task in the list and closed the menu. While a menu, pop-up or dialog is open, the list's keys (arrows, Enter, Space, `S`, Delete) now leave the keyboard to it (`useKeyboardShortcuts.ts`). Tried in a throwaway copy of the app; 214 files and 1806 tests pass, lint 9/59. Committed 6 December 2026.

- **Open, seen 7 December 2026:** with a task's details open, the tag pop-up opened from another task row needs `Esc` twice: the first closes the details, the second the pop-up.

## Faults in search

Older than plan 09, seen 1 December 2026.

- **Fixed the same day on the owner's request:** closing the search field left keyboard focus nowhere. `ViewSearch.tsx` now gives it to the search button a frame later, once the button is back. The button's focus ring was also cut off by the box around it, so it is now drawn inside the button (`ViewSearch.module.css`). Checked on ten screens in a throwaway copy of the app; the tests have no page to move focus on, so no automated test covers it. Committed 2 December 2026.

## How to hand a plan to Antigravity

Open this folder in Antigravity on the branch `ui/rebuild`, set it to ask before running terminal commands, and send:

Plan 25 is waiting:

```text
Follow AGENTS.md. Carry out docs/rebuild/plans/25-tag-header.md.
```

For later plans, the message has the same form with the plan's file name.

Then bring its reply back to Claude for review before committing.
