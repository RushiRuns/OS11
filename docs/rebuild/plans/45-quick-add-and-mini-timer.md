# Plan 45: Quick add and the mini timer

Waiting for the owner's approval. Claude does the coding. Built after plan 44, which makes new tasks appear on the open screen at once.

## Design

Quick add: [empty](../designs/screens/windows/win-quickadd-win-light.png), [typing](../designs/screens/windows/win-quickadd-typed-win-light.png), [due date](../designs/screens/windows/st-qa-date-light.png) and [tags](../designs/screens/windows/st-qa-tags-light.png).

Mini timer: [small](../designs/screens/windows/win-mini-timer-win-light.png), [pointer over it](../designs/screens/windows/st-mt-hover-light.png), [paused](../designs/screens/windows/st-mt-paused-light.png) and [break](../designs/screens/windows/st-mt-break-light.png). All have dark versions.

## Quick add: what you will see

- A round tick, a large "New task", "Notes", and four outlined buttons that show what you chose.
- A "Keep open for another" switch, "Cancel" and a blue "Save".
- The tasks added since you opened it, listed underneath. No emoji.

## Mini timer: what you will see

- The drawn tomato that fills, the time, and a round pause button. A cup during breaks.
- The task name with Skip, Done and Close.

## Choices for you

| Choice | My suggestion |
|---|---|
| The date button sets only "today". The design offers Today, Tomorrow, Next week and a date. Add them? | Yes. |
| The priority button steps through P1 to P4. Show a menu with Low, Medium, High and Critical? | Yes. |
| Make the mini timer a small pill that grows when you point at it? | Yes. Skip, Done and Close then show only while you point at it. |

## Files

- `FloatingQuickAddModal.tsx` and its stylesheet, in `src/renderer/features/quickadd/`
- `MiniTimerView.tsx` and its stylesheet, in `src/renderer/features/pomodoro/`
- For the pill only: `src/main/window/timer-window.ts`, `src/main/ipc/pomodoro-handlers.ts` and `src/shared/ipc-channels.ts`
- `src/renderer/styles/tokens.css`, a new test, and `scripts/rebuild/shot-screens.cjs`

## How it will be checked

Tests, type check, lint and build; pictures in light and dark; and in a throwaway copy of the app: add tasks with a date, tag, star and priority, and use every mini timer button.
