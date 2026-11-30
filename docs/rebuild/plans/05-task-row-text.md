# Plan 05: task row text and spacing

Follow `AGENTS.md` at the project root. This is a styling change only. It is the first of several plans for the task row.

## Goal

Give the task row the new design's spacing, text sizes, quieter second line, darker round checkbox and a dot before an overdue date.

## Design

| Picture | What it shows |
|---|---|
| `docs/rebuild/designs/05-task-row-text/rows-light.png` and `rows-dark.png` | Rows with one and two lines, and subtasks |
| `docs/rebuild/designs/05-task-row-text/overdue-dot.png` | The design guide's note on overdue dates. Its small sample is drawn grey; in the app the dot is red, like the date |

Match the **row height and inner space**, the **space between the checkbox and the text**, the **title size and weight**, the **second line** (size, grey, space between its parts), the **checkbox outline colour** and the **subtask sizes**.

**Ignore everything else in the pictures.** The icons after a title, the "1/3" ring, the flags at the right, hidden tags, hidden notes and the position of the fold arrow belong to later plans. The app keeps its coloured left bar, notes text, tags and times for now. A row with only a title stays 2px taller than in the pictures (4px for a subtask), because of the buttons at its right. After this change the rows will still differ from the pictures in those ways. That is correct.

## Files you may edit

1. `src/renderer/styles/tokens.css`
2. `src/renderer/features/tasks/TaskCard.module.css`
3. `src/renderer/components/Checkbox/Checkbox.module.css`
4. `src/renderer/features/tasks/TaskCard.tsx` (one line, in step 5)

Nothing else.

## Steps

In steps 3 to 5, each **Replace** block is code that is in the file now. Put the **With** block in its place. Change nothing between or around the blocks. If a **Replace** block is not in the file exactly as written, stop and tell the owner.

### Step 1: take the "before" pictures

```powershell
npm run build
```

```powershell
node scripts/rebuild/shot-screens.cjs p05-before my-day project-list planned completed task-detail
```

Expected: nine lines starting `saved `, then `18 pictures in docs\rebuild\shots\screens\p05-before`.

The app's window and tray icon appear for a few minutes and close by themselves. Do not click them. If the command is still running after eight minutes, stop and tell the owner.

### Step 2: add the task row tokens

In `src/renderer/styles/tokens.css`, find the one line that starts with:

```css
  --dialog-shadow: 0 24px 64px -20px
```

Add these lines directly under it. Change no other line.

```css

  /* Task row */
  --task-row-padding-y: 7px;
  --task-row-padding-x: 10px;
  --task-row-gutter: 28px;
  --task-row-column-gap: 12px;
  --task-row-min-height: 36px;
  --task-subrow-min-height: 34px;
  --task-title-size: calc(var(--text-base) + 0.5px);
  --task-subtitle-size: calc(var(--text-base) - 0.5px);
  --task-title-weight: 450;
  --task-title-tracking: -0.005em;
  --task-meta-leading: 17px;
  --task-meta-gap: 6px;
  --task-chevron-top: 9px;
  --task-subrow-chevron-top: 8px;
  --task-select-top: 10px;
  --task-subrow-select-top: 9px;
  --task-overdue-dot-size: 6px;
  --task-overdue-dot-gap: 5px;
```

### Step 3: the row

All of this step is in `src/renderer/features/tasks/TaskCard.module.css`.

#### 3a: row size

Replace:

```css
  gap: 10px;
  padding: 10px 12px 10px 28px;
  margin-left: -12px;
  width: calc(100% + 12px);
  min-height: 40px;
```

With:

```css
  gap: var(--task-row-column-gap);
  padding: var(--task-row-padding-y) var(--task-row-padding-x) var(--task-row-padding-y) var(--task-row-gutter);
  margin-left: -12px;
  width: calc(100% + 12px);
  min-height: var(--task-row-min-height);
```

#### 3b: subtask row size

Replace:

```css
.subtaskRow {
  padding: 8px 12px 8px 28px;
  min-height: 34px;
}
```

With:

```css
.subtaskRow {
  min-height: var(--task-subrow-min-height);
}
```

#### 3c: the fold arrow's height

Replace:

```css
  left: 6px;
  top: 12px;
```

With:

```css
  left: 6px;
  top: var(--task-chevron-top);
```

Then replace:

```css
.subtaskRow .subtaskChevronBtn {
  top: 9px;
}
```

With:

```css
.subtaskRow .subtaskChevronBtn {
  top: var(--task-subrow-chevron-top);
}
```

#### 3d: no space between the lines

Replace:

```css
  flex-direction: column;
  gap: 3px;
  justify-content: flex-start;
```

With:

```css
  flex-direction: column;
  gap: 0;
  justify-content: flex-start;
```

#### 3e: the second line

Replace:

```css
  gap: 4px;
  min-height: 16px;
  line-height: 16px;
  font-size: 12px;
  color: var(--text-secondary);
```

With:

```css
  gap: var(--task-meta-gap);
  min-height: var(--task-meta-leading);
  line-height: var(--task-meta-leading);
  font-size: var(--text-sm);
  color: var(--text-tertiary);
```

Then replace:

```css
.metaDot {
  color: var(--text-tertiary);
  font-size: 12px;
  line-height: 16px;
```

With:

```css
.metaDot {
  color: var(--text-tertiary);
  font-size: var(--text-sm);
  line-height: 16px;
```

#### 3f: the date, and the overdue dot

Replace:

```css
.metaDate {
  display: inline-flex;
  align-items: center;
  color: var(--text-secondary);
  font-size: 12px;
  font-variant-numeric: tabular-nums;
  cursor: default;
  line-height: 16px;
}
```

With:

```css
.metaDate {
  display: inline-flex;
  align-items: center;
  color: var(--text-tertiary);
  font-size: var(--text-sm);
  font-variant-numeric: tabular-nums;
  cursor: default;
  line-height: 16px;
}
```

Then replace:

```css
  font-weight: var(--weight-medium);
}

.tagsGroup {
```

With:

```css
  font-weight: var(--weight-medium);
}

.metaDateOverdue::before {
  content: '';
  width: var(--task-overdue-dot-size);
  height: var(--task-overdue-dot-size);
  margin-right: var(--task-overdue-dot-gap);
  border-radius: var(--radius-full);
  background: currentColor;
}

.tagsGroup {
```

#### 3g: tags

Replace:

```css
.inlineTagPill {
  color: var(--text-secondary);
  font-size: 12px;
```

With:

```css
.inlineTagPill {
  color: var(--text-tertiary);
  font-size: var(--text-sm);
```

Then replace:

```css
.inlineTagMore {
  color: var(--text-tertiary);
  font-size: 12px;
```

With:

```css
.inlineTagMore {
  color: var(--text-tertiary);
  font-size: var(--text-sm);
```

#### 3h: the title

Replace:

```css
.titleText {
  font-size: var(--text-sm);
  line-height: 20px;
```

With:

```css
.titleText {
  font-size: var(--task-title-size);
  font-weight: var(--task-title-weight);
  letter-spacing: var(--task-title-tracking);
  line-height: 20px;
```

Then replace:

```css
.subtaskRow .titleText {
  font-size: 13px;
```

With:

```css
.subtaskRow .titleText {
  font-size: var(--task-subtitle-size);
```

#### 3i: the title while it is being edited

It takes the same text style as the title.

Replace:

```css
  font-family: inherit;
  font-size: var(--text-sm);
  font-weight: inherit;
```

With:

```css
  font-family: inherit;
  font-size: var(--task-title-size);
  font-weight: var(--task-title-weight);
  letter-spacing: var(--task-title-tracking);
```

Then replace:

```css
.subtaskRow .titleInput {
  font-size: 13px;
```

With:

```css
.subtaskRow .titleInput {
  font-size: var(--task-subtitle-size);
```

#### 3j: the multi-select box's height

Replace:

```css
  left: 6px;
  top: 13px;
```

With:

```css
  left: 6px;
  top: var(--task-select-top);
```

Then replace:

```css
.subtaskRow .multiSelectCheckboxWrap {
  top: 10px;
}
```

With:

```css
.subtaskRow .multiSelectCheckboxWrap {
  top: var(--task-subrow-select-top);
}
```

#### 3k: time, project and status on the second line

Replace:

```css
  color: var(--card-time);
  font-size: 12px;
```

With:

```css
  color: var(--card-time);
  font-size: var(--text-sm);
```

Then replace:

```css
.inlineContainerBadge {
  display: inline-flex;
  align-items: center;
  color: var(--text-secondary);
  font-size: 12px;
```

With:

```css
.inlineContainerBadge {
  display: inline-flex;
  align-items: center;
  color: var(--text-tertiary);
  font-size: var(--text-sm);
```

Then replace:

```css
  gap: 3px;
  font-size: 12px;
  cursor: pointer;
```

With:

```css
  gap: 3px;
  font-size: var(--text-sm);
  cursor: pointer;
```

### Step 4: the round checkbox

In `src/renderer/components/Checkbox/Checkbox.module.css`, replace:

```css
.circle {
  border-radius: var(--radius-full);
  border: 1.5px solid var(--card-ring);
}

.circle:hover {
  border-color: var(--text-tertiary);
}
```

With:

```css
.circle {
  border-radius: var(--radius-full);
  border: var(--checkbox-border-width) solid var(--checkbox-border);
}

.circle:hover {
  border-color: var(--accent);
}
```

### Step 5: the subtask checkbox size

In `src/renderer/features/tasks/TaskCard.tsx`, replace this one line (keep its indentation):

```tsx
size={depth > 0 ? 16 : 18}
```

With:

```tsx
size={depth > 0 ? 15 : 18}
```

### Step 6: take the "after" pictures

```powershell
npm run build
```

```powershell
node scripts/rebuild/shot-screens.cjs p05-after my-day project-list planned completed task-detail
```

Expected: the same lines as step 1, ending `18 pictures in docs\rebuild\shots\screens\p05-after`.

## Common mistakes to avoid

- Changing `margin-left: -12px` or the row's `width`. A test requires them, and the priority bar would be cut off.
- Hiding tags or notes, adding flags or moving the fold arrow. Later plans do that.
- Editing a test. `task-card-heights.test.ts` describes older numbers and still passes; leave it.
- Changing colour tokens, or the `!important` that is already in the file.
- Changing the square checkbox.
- Running `npm run dev` to look at the result. It opens the owner's real tasks. Use only the screenshot script.

## Done when

| Check | Expected |
|---|---|
| `git status --short -- src` | Exactly four lines, one for each file above |
| `git diff --numstat -- src` | `2  2` Checkbox.module.css, `41  30` TaskCard.module.css, `1  1` TaskCard.tsx, `20  0` tokens.css. Other numbers mean a step was not copied exactly |
| `npm run build` | Finishes without errors |
| `npm test -- --exclude ".claude/**" --exclude "**/node_modules/**"` | All pass: 192 files and 1691 tests. If any test fails, run the command a second time and report the failing test's name and both results. Do not change a test |
| `npm run lint` | The command **ends with an error, and that is expected**: 10 errors and 59 warnings existed before this plan. The numbers must not be higher. Fix none of them |
| Compare `my-day-light.png` in `p05-after` with `p05-before` | Titles are larger, rows sit a little closer, the second line is lighter grey, the checkbox outlines are darker, and "Yesterday, 5:00 PM" has a red dot before it |
| Compare `project-list-light.png`, `planned-light.png` and `completed-light.png` | The same changes. No title is cut off and no left bar is missing |
| Open `my-day-dark.png`, `task-detail-dark.png` and `my-day-scheduler-dark.png` in `p05-after` | All text is readable, checkboxes line up with their titles and nothing overlaps |
