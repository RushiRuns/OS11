# Plan 73: Leftover faults and the dark small windows

Written and built by Claude on the owner's request, 9 December 2026 (the owner asked for the plan and the fixes together, so there was no separate approval step).

## Design

The dark pictures of [Quick add](../designs/screens/windows/win-quickadd-win-dark.png), [quick bar](../designs/screens/windows/win-omnibar-win-dark.png) and [mini timer](../designs/screens/windows/st-mt-idle-dark.png). The other items are faults, not design.

## What you will see

1. **Dark small windows.** The quick bar, Quick add and mini timer are #262626 in dark, as drawn. Today they are #353535. Light does not change.
2. **Missing gaps.** `--space-1-5` (6 pixels) is added to `tokens.css`. Reminder chips, the habit button in the task details and the tag colour grid get the gap they were meant to have.
3. **Goals with no key results** no longer say "Behind pace". They show nothing, as a goal on pace does.
4. **"Group by Custom" window** closes after you make a group of your own (project screens and My Day).
5. **Reminder pop-up.** "1 hour before" and "1 day before" count back from the task's due date and time (9:00 when it has a date but no time). With no due date they keep their old meaning: one hour or one day from now.
6. **Task details, keyboard.** Enter and Space open any property row reached with Tab (Due date, Priority, Repeat, Waiting For and the rest). Today they do nothing.
7. **Tag pop-up opened from a task row** closes with one `Esc`. The details panel stays open. Today the first `Esc` closes the details and only the second closes the pop-up.
8. **Enter and Space on a focused button** (anywhere outside the list) press that button. They no longer also finish or open the selected task.

## Left alone, and why

These need a decision from you, or are bigger than a fix:

- Task rows cannot be reordered with the keyboard: it needs a key design.
- Ctrl+Z on Area, project, tag, Planned, Anytime and Someday screens: it needs undo wired into each screen.
- `S` and Delete acting on the task in the details, not the row you clicked: which one should win is your call.
- The three "Alerts" switches in Settings > Notifications: they must be built or removed.
- A task typed on Completed disappears: where it should be filed is your call.
- The quick bar showing task titles while OS11 is locked: the lock lives in the main window, a main-process change of its own.
- Restoring a backup only adds what is missing: by design.
- The older faults in `docs/design-build-later.md` (omnibar, shortcuts, quit, sidebar counts).

## Files

- `src/renderer/styles/tokens.css`, the three window stylesheets (`OmnibarView.module.css`, `FloatingQuickAddModal.module.css`, `MiniTimerView.module.css`)
- `src/shared/utils/okr.ts` (item 3: one line in the goal list state; this is the only file outside the renderer)
- `CustomGroupPickerModal` callers: `ProjectHeader.tsx` and `TaskList.tsx` (item 4)
- `DetailPanel.tsx` (items 5 and 6), `TagPicker.tsx` (item 7), `hooks/useKeyboardShortcuts.ts` (item 8)
- New tests under `tests/unit/`

## How it will be checked

Tests, type check, lint and build; dark pictures of the three windows beside their designs; and in a throwaway copy of the app: a goal with no key results, a new custom group closing its picker, the two reminder presets on a task with and without a due date, Enter on Due date and Priority, one `Esc` on a tag pop-up with the details open, and Enter on a focused button with a task selected.
