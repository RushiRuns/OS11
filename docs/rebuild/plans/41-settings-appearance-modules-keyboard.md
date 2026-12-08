# Plan 41: Settings, the Appearance, Modules and Keyboard tabs

Waiting for the owner's approval. Claude does the coding.

Plan 40 changed the frame and the rows. These three tabs still have their own old parts.

## Designs

In `../designs/screens/settings/` (each also has a dark version):

- [Appearance](../designs/screens/settings/settings-appearance-1340-light.png)
- [Modules](../designs/screens/settings/settings-modules-1340-light.png)
- [Keyboard](../designs/screens/settings/settings-keyboard-1340-light.png)

## What you will see

**Appearance**

- Three small drawings of the app for Light, Dark and Same as system, in place of the emoji cards.
- The eight colours as small dots, and a dashed "+" for your own colour.
- A short two-line font preview.

**Modules**

- Four quiet preset cards.
- One row per module: a line icon, a short name, one line about it, and a switch. No more emoji or "Active" buttons.
- The "Disable Anytime?" box gets a solid background. Today it is see-through and hard to read.

**Keyboard**

- One line per shortcut, grouped under Navigation, Tasks and so on, with small key caps.

## What stays the same

Every theme, colour, module, preset and shortcut, and what each one does. The colour values do not change.

## Choice for you

| Choice | My suggestion |
|---|---|
| The design shows **Edit** only on the row you point at. Today every row has it. | Follow the design. The keyboard can still reach it on every row. |

## Files

- `AppearanceSettings.tsx`, `ModulesPage.tsx`, `KeyboardSettings.tsx`, `DisableModuleImpactDialog.tsx` and their stylesheets, in `src/renderer/features/settings/`
- `src/renderer/styles/tokens.css`
- A new test, and the Settings screens in `scripts/rebuild/shot-screens.cjs`

## How it will be checked

Tests, type check, lint and build; pictures of the three tabs in light and dark; and in a throwaway copy of the app: change the theme and colour, switch a module off and on, apply a preset, and change a shortcut and reset it.
