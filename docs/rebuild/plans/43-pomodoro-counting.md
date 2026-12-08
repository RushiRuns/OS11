# Plan 43: Pomodoro, count correctly and remember settings

Waiting for the owner's approval. Claude does the coding. Built before plans 41 and 42.

## What is wrong today

Measured in a throwaway copy of the app, with the clock sped up:

| You do this | What happens |
|---|---|
| Finish one focus interval | Its task gets **2** tomatoes |
| Press Skip or Reset, even at once | Counted as a finished interval |
| Press Reset during a break | Its minutes count as focus |
| Start the next interval yourself | It is missing from today's total |
| Restart the app | Timer settings go back to the defaults |
| "Start Pomodoro" in the quick bar | Nothing happens |

## After the fix

- One finished focus interval gives 1 tomato, 1 interval and its minutes.
- Skip and Reset count nothing, and no longer show "Interval Completed!".
- Breaks never count as focus.
- Every interval you start is counted, whether it started by itself or not.
- Timer settings are kept after a restart. The three lengths and the number of intervals are also shared with your phone when sync is on.

The screen looks the same.

## Choices for you

| Choice | My suggestion |
|---|---|
| Should the minutes of an interval you stop early still count? This includes finishing the task from the mini timer. | No. Only intervals that run to the end count. |
| Your past numbers already contain the extra counts. Correct them? | No. The app cannot tell them apart reliably. Only new intervals will be right. |
| Also make "Start Pomodoro" in the quick bar work? | Yes. It starts a focus interval of the minutes you type, or your focus length. |

## Not in this plan

The three "Alerts" switches in Settings > Notifications, which save nothing.

## Files

- `src/renderer/stores/pomodoroStore.ts`
- `src/main/repositories/PomodoroRepository.ts`, so that today's total counts focus only
- `src/shared/types/settings.ts` and `src/main/services/settings/SettingsService.ts`, to save "start automatically" and the sound
- `src/renderer/features/omnibar/OmnibarView.tsx` and `src/main/ipc/pomodoro-handlers.ts`, for the quick bar
- A new test. No existing test changes.

## How it will be checked

Tests, type check, lint and build; and in a throwaway copy of the app with the clock sped up: finish, skip and reset intervals and read the counts, change the settings and restart, and start a timer from the quick bar.
