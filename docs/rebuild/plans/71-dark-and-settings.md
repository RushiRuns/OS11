# Plan 71: Dark switches and windows, and small Settings differences

Approved by the owner with the suggested choices, 9 December 2026. Built and checked 9 December 2026, committed `a0e8866`.

## Design

Dark: [General](../designs/screens/settings/settings-general-1340-dark.png), [Appearance](../designs/screens/settings/settings-appearance-1340-dark.png) and [delete box](../designs/screens/goal-details/st-goal-delete-dark.png). Light: [General](../designs/screens/settings/settings-general-1340-light.png) and [Advanced](../designs/screens/settings/settings-advanced-1340-light.png).

## What you will see

In dark only:

- A switch that is on is a deeper blue with a white knob. A switch that is off has a white knob too. Today the knobs are dark.
- This applies to every switch: Settings, key result window, Pomodoro and Quick add.
- Windows are a shade darker (Settings, New goal, check-in, delete boxes, command palette and the like). The list on the left of Settings is darker too. Menus stay as they are.

Light and dark:

- Settings drop-downs get the thin arrow from the design.
- "All Tasks" and "Completed" lose the line "Show it in the sidebar".
- "Text size", "Task style" and "Sidebar position" lose their second line.
- Advanced puts "·" between Chromium and Node.js.

## Choices for you

| Choice | My suggestion |
|---|---|
| The list that drops down from a Settings box. | Keep the Windows list. Only the closed box changes. |
| The design says "Sync with phone"; the app says "Sync with your phone". | Keep the app's words. |

## Files

- `src/renderer/styles/tokens.css`
- The stylesheets of the four switches and of the windows above
- `GeneralSettings.tsx`, `AppearanceSettings.tsx`, `AdvancedSettings.tsx` and `SettingsView.module.css`, in `src/renderer/features/settings/`
- The tests, and `scripts/rebuild/shot-screens.cjs`

## How it will be checked

Tests, type check, lint and build; every window above pictured in light and dark; window and switch colours measured against the design pictures; a chosen accent colour tried on the switches.
