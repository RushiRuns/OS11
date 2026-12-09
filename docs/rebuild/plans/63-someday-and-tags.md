# Plan 63: Someday and the tag screen

Approved by the owner with the suggested choices, 9 December 2026. Built and checked 9 December 2026, committed `224d2ff`.

## Design

[Someday](../designs/screens/lists/someday-1340-light.png), [its Projects tab](../designs/screens/lists/view-someday-projects-light.png), [a tag](../designs/screens/areas-tags/tag-1340-light.png) and [an empty tag](../designs/screens/areas-tags/tag-empty-1340-light.png). All have dark versions.

## What you will see

- On Someday, "Tasks" and "Projects" become two quiet tabs under the title.
- The counts beside the Someday title and on its tabs go away.
- The empty Someday tabs get line icons in place of the box and folder emoji.
- A tag's screen gets a three dots button beside search.

The empty tag screen already matches.

## Choices for you

New behaviour, or not drawn.

| Choice | My suggestion |
|---|---|
| What is in a tag's three dots? | "Edit tag" and "Delete tag". "Developer tools" stays in the sidebar's right-click menu only. |
| How should a parked project look? The design shows none. | A plain row: icon, name, when last reviewed, and a quiet "Make active" button in place of the blue "Unpark (Make Active)". |
| Clicking a parked project does nothing today. | It opens the project. |

## Files

- `SomedayView.tsx` and its stylesheet, in `src/renderer/features/gtd/`
- `TagView.tsx` and its stylesheet, `TagContextMenu.tsx`, in `src/renderer/features/tags/`
- The tests, and `scripts/rebuild/shot-screens.cjs`

## How it will be checked

Tests, type check, lint and build; pictures in light and dark; and in a throwaway copy of the app: both tabs empty and filled, searching on Someday, making a parked project active, renaming and deleting a tag from its screen, and narrow windows.
