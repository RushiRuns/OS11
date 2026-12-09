# Plan 65: Timeline notes, grouping and an empty project

Approved by the owner with the suggested choices, 9 December 2026. Built and checked 9 December 2026, committed `1c1ba52`.

## Design

[Timeline](../designs/screens/projects/project-timeline-1340-light.png), [project menu](../designs/screens/projects/project-actions-1340-light.png) and [empty project](../designs/screens/projects/project-empty-1340-light.png). All have dark versions.

## What you will see

- On the timeline, a task dated beyond what is on screen gets a note at that edge, such as "25 Dec →".
- In the project menu, "Group by" opens a side list of choices with a tick, like "Export". The "Group by:" box leaves the header.
- An empty project gets a tick icon and "Choose New task below, or press C, to add the first one." Today it points to an input above, which does not exist.
- "Stalled: no next action" becomes orange text under the title, in place of the pill beside it.
- Changing a date in the table opens the app's own date box, not the Windows one.

## Choices for you

New behaviour, or not drawn.

| Choice | My suggestion |
|---|---|
| Clicking a timeline note. | Slides the timeline to that task. |
| Dates before the left edge. | The same note on the left, such as "← 2 Nov". |
| A stalled project that has a description. | Both on one line: description, a dot, then the stalled words. |
| "Hide empty sections", shown for your own groups. | Moves into the "Group by" side list. |

Lists such as My Day keep their "Group by:" box.

## Files

- `ProjectHeader.tsx`, `ProjectTimelineView.tsx`, `ProjectListView.tsx`, `ProjectTableView.tsx` and their stylesheets, in `src/renderer/features/projects/`
- The tests, and `scripts/rebuild/shot-screens.cjs`

Older tests that expect the "Group by:" box on a project will change.

## How it will be checked

Tests, type check, lint and build; pictures in light and dark; and in a throwaway copy of the app: every grouping choice by mouse and keyboard, your own groups, all four timeline zooms while scrolling, an empty and a stalled project, and changing a date in the table.
