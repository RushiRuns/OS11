# Plan 46: The New area window and the sidebar's menus

Approved and built by Claude, 8 December 2026. The group menu (`ListGroupContextMenu.tsx`) is not shown anywhere in the app, so it was left alone.

## Design

[New area](../designs/screens/areas-tags/new-area-1340-light.png), [area menu](../designs/screens/areas-tags/area-context-1340-light.png) and [tag menu](../designs/screens/areas-tags/tag-context-1340-light.png). All have dark versions.

## What you will see

- New area: the area's icon, a large name, "An ongoing part of life, with no finish date", one "Colour" row, "Enter to create", "Cancel" and a blue "Create area". Edit area looks the same.
- Right-click menus on areas, tags, lists and groups: drawn icons in place of emoji, and sentence-style words ("Edit area", not "Edit Area").

## Choices for you

None. Only the look changes. The emoji you pick as an area's icon stays.

## Files

- `CreateAreaModal.tsx` and its stylesheet, and `AreaContextMenu.tsx`, in `src/renderer/features/areas/`
- `src/renderer/features/tags/TagContextMenu.tsx`
- `ListContextMenu.tsx` and `ListGroupContextMenu.tsx`, in `src/renderer/features/lists/`
- Their menu stylesheets, if the icons need it
- `src/renderer/styles/tokens.css`, a new test, and `scripts/rebuild/shot-screens.cjs`

## How it will be checked

Tests, type check, lint and build; pictures in light and dark; and in a throwaway copy of the app: create and edit an area, and use every row of the area and tag menus.
