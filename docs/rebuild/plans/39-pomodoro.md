# Plan 39: the Pomodoro screen

Waiting for the owner's approval. Claude does the coding.

## Designs

In `../designs/screens/pomodoro/` (each also has a dark version):

- [The screen](../designs/screens/pomodoro/pomodoro-1340-light.png)
- [Running](../designs/screens/pomodoro/st-pomodoro-running-light.png)
- [Choosing a task](../designs/screens/pomodoro/st-pomodoro-choose-light.png)
- [Timer settings](../designs/screens/pomodoro/st-pomodoro-settings-light.png)

## What you will see

- The title "Pomodoro" with one grey line: "3 intervals · 75 minutes of focus today". The two boxes of numbers at the bottom go.
- Three icon buttons at the right: focus mode, mini window, timer settings.
- A tomato that fills as time passes, in place of the coloured ring. The time is large under it.
- Four small tomatoes for the cycle, with "Interval 4 of 4 · long break next".
- One task box, then a blue "Start focus". While running: "Pause", "Skip", "Reset".
- Timer settings as a small pop-up under its button.
- No emoji.

## What stays the same

- The timer itself, what gets saved, and the shortcuts.
- The choices in each timer setting.
- Dragging a task onto the timer.

## Choices for you

| Choice | My suggestion |
|---|---|
| The task box opens a list with a search field, today's My Day tasks and their estimates. Today it is a plain drop-down of every unfinished task. | Build it. Searching finds any unfinished task, not only My Day ones. |
| The design has no word for the break screens. | Show "Short break" or "Long break" above the tomato, where "Focus" is. |
| The design says "Start breaks automatically", but the setting also starts the next focus. | Say "Start breaks and focus automatically". |

## Not in this plan

The mini timer window and focus mode.

## Files

- `src/renderer/features/pomodoro/PomodoroView.tsx` and its stylesheet
- New small files in the same folder for the tomato and the task list
- `src/renderer/styles/tokens.css`
- A new test, and the Pomodoro screens in `scripts/rebuild/shot-screens.cjs`

## How it will be checked

Tests, type check, lint and build; pictures in light and dark; and in a throwaway copy of the app: start, pause, skip, reset, choose and remove a task, and change each setting.
