# Plan 72: Quick add, quick bar and mini timer

Approved by the owner with the suggested choices, 9 December 2026. Built and checked 9 December 2026, committed `a6de3bf`.

## Design

[Quick add](../designs/screens/windows/win-quickadd-win-light.png), [quick bar](../designs/screens/windows/win-omnibar-win-light.png), [mini timer](../designs/screens/windows/win-mini-timer-win-light.png) and [idle mini timer](../designs/screens/windows/st-mt-idle-light.png). All have dark versions.

## What you will see

- Quick add is a little taller (about 20 pixels), with the drawn space around the name, notes, buttons and footer.
- The quick bar and the mini timer get a soft shadow.
- A mini timer with nothing running offers Play and ×. "Skip" and the tick are hidden.

## Choices for you

New behaviour, or not drawn.

| Choice | My suggestion |
|---|---|
| A shadow needs a clear edge around the window. A click on that edge does not reach the app behind. | Quick bar: a click on the edge closes it. Mini timer: keep the edge narrow (8 pixels) with a tighter shadow. |
| Play on an idle mini timer does nothing today. | It starts a focus of your usual length, with no task. |

## Files

This plan changes two files of the app's main process, only for window sizes:

- `src/main/window/omnibar-window.ts` and `src/main/window/timer-window.ts`

And:

- `OmnibarView.tsx`, `MiniTimerView.tsx` and their stylesheets; `FloatingQuickAddModal.module.css`; `pomodoroStore.ts` if Play needs it
- `src/renderer/styles/tokens.css`, the tests, and `scripts/rebuild/shot-screens.cjs`

The picture script will also wake the quick windows before it takes pictures. Today its pictures show "0 tasks" and "No tags yet". That is only the script: the windows fill correctly once focused.

## How it will be checked

Tests, type check, lint and build; pictures in light and dark; and in a throwaway copy of the app: the quick bar's height as results change, the mini timer opening and closing under the pointer and keeping its place after a drag, Play and × when idle.
