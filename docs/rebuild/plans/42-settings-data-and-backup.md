# Plan 42: Settings, Data & Backup

Waiting for the owner's approval. Claude does the coding.

The last part of Settings. Privacy, Sync, Notifications and Advanced already look right after plan 40.

## Design

[Data & Backup](../designs/screens/settings/settings-data-backup-1340-light.png), which also has a dark version.

## What you will see

- The five exports as one row of outlined buttons with short names.
- Import: a dashed box with "Select file".
- Backups: outlined buttons, "Back up now" in blue, and a plain table with dates such as "18 Nov 2026, 9:10 AM".

## What stays the same

What is exported, imported, backed up and restored, and where. The questions asked before restoring stay.

## Choice for you

| Choice | My suggestion |
|---|---|
| The design shortens the backup folder to `...\AppData\Roaming\OS11\backups`. | Shorten it, and show the full folder when you point at it. |

## Files

- `DataManagementSettings.tsx` and its stylesheet, in `src/renderer/features/settings/`
- `src/renderer/styles/tokens.css`
- A new test, and the Settings screens in `scripts/rebuild/shot-screens.cjs`

## How it will be checked

Tests, type check, lint and build; pictures in light and dark, empty and with a file chosen; and in a throwaway copy of the app: export, import the exported file, back up, and restore.
