# Plan 40: Settings, the frame and the rows

Waiting for the owner's approval. Claude does the coding.

Settings has nine tabs. This plan does what they share, so all nine change at once. Parts that only one tab has come in later plans.

## Designs

In `../designs/screens/settings/` (each also has a dark version):

- [General](../designs/screens/settings/settings-general-1340-light.png)
- [Appearance](../designs/screens/settings/settings-appearance-1340-light.png)

## What you will see

- A list of the nine tabs on the left, with line icons in place of emoji.
- On the right, the tab's name large, one grey line under it, and a thin line.
- Small headings for each group, and one quiet row per setting: name and explanation at the left, control at the right.
- On/off settings as switches, and drop-downs in one style.

## What stays the same

Every setting, what it does and where it is saved. No setting is added, removed or moved to another tab, even where the design shows a different set.

## Choice for you

| Choice | My suggestion |
|---|---|
| The design shows Settings as a **window over your work** with a close button. Today it replaces the screen. | Build the window, as designed. `Esc` or the close button takes you back to where you were. |

If you say no, Settings stays a full page with the new look.

## Not in this plan

The theme and colour pickers, the keyboard shortcut list, the module cards, and the special parts of Data & Backup, Privacy and Sync.

## Files

- `src/renderer/features/settings/SettingsView.tsx` and its stylesheet
- The tab files in the same folder, only where a heading or a switch has to change
- `src/renderer/App.tsx`, only for the window
- `src/renderer/styles/tokens.css`
- A new test, and the Settings screens in `scripts/rebuild/shot-screens.cjs`

## How it will be checked

Tests, type check, lint and build; pictures of all nine tabs in light and dark; and in a throwaway copy of the app: open and close Settings, switch tabs, and change a switch and a drop-down and see that they stay after a restart.
