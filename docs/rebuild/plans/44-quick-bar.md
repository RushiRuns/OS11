# Plan 44: The quick bar, one box

Waiting for the owner's approval. Claude does the coding.

## Design

[Open](../designs/screens/windows/win-omnibar-win-light.png), [searching](../designs/screens/windows/win-omnibar-typed-win-light.png), [adding a task](../designs/screens/windows/st-ob-add-light.png), [opening a list](../designs/screens/windows/st-ob-lists-light.png) and [starting a focus](../designs/screens/windows/st-ob-focus-light.png), each with a dark version.

## What is wrong today

Tried in a throwaway copy of the app:

| You do this | What happens |
|---|---|
| Add `Ring the dentist #health @Work tomorrow` | The tag and the area are lost |
| Add a task while the Inbox is on screen | It appears only after you switch screens |
| Choose a list under "Open List" | Nothing happens, the bar just closes |
| Choose a found task under "Search Tasks" | The same |

## What you will see

- One box in place of the four tabs, with no emoji.
- Before typing: "Start a 25 minute focus" (your focus length), then My Day, Inbox and Planned.
- While typing: matching tasks and lists, then "Create task" and the focus choices.
- Arrows to move, Enter to choose, Esc to close.

## What changes in behaviour

- A new task keeps its `#tag`, `@area` and `/project`, as the "New task" bar does.
- It appears on the open screen at once.
- Choosing a task or list brings the main window up there.

## Choices for you

| Choice | My suggestion |
|---|---|
| One box in place of the four tabs? | Yes. |
| Choosing a task or list brings up the main window there? | Yes. |
| Underline dates and tags inside the box while you type, as drawn? | No. The line under "Create task" shows what was understood. |

## Files

- `OmnibarView.tsx` and its stylesheet, in `src/renderer/features/omnibar/`
- `src/main/ipc/app-handlers.ts`, `src/main/ipc/task-handlers.ts`, `src/shared/ipc-channels.ts` and `src/renderer/App.tsx`, so the main window hears about new tasks and what to open
- `src/renderer/stores/pomodoroStore.ts` and `src/main/ipc/pomodoro-handlers.ts`, to start a focus on a chosen task
- `src/renderer/styles/tokens.css`, a new test, and `scripts/rebuild/shot-screens.cjs`

## How it will be checked

Tests, type check, lint and build; pictures of every state in light and dark; and in a throwaway copy of the app: add, search, open a task and a list, and start a focus.
