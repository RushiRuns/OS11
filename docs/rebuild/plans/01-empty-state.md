# Plan 01: quieter empty state

Follow `AGENTS.md` at the project root. This is a styling change only.

## Goal

Make the shared empty state (the title and sentence shown when a list has nothing in it) match the new design.

## Design

| Picture | What it shows |
|---|---|
| `docs/rebuild/designs/01-empty-state/goals-empty-light.png` and `-dark.png` | No goals yet |
| `docs/rebuild/designs/01-empty-state/goals-search-empty-light.png` and `-dark.png` | A search with no matches |

Look **only** at the text block in the middle: size of the title, size and spacing of the sentence under it.

**Ignore everything else in the pictures.** The sidebar, header, tabs, bottom "New goal" line, icons, colours, font and the height at which the block sits all belong to later plans. After this change the app will still look different from the pictures in those ways. That is correct.

## Files you may edit

1. `src/renderer/styles/tokens.css`
2. `src/renderer/components/EmptyState/EmptyState.module.css`

Nothing else. Do not edit `EmptyState.tsx` or any screen that uses it.

## Steps

### Step 1: take the "before" pictures

```powershell
npm run build
```

```powershell
node scripts/rebuild/shot-empty.cjs before
```

Expected: four lines starting `saved docs/rebuild/shots/before/`.

The app window appears for a few seconds and closes by itself. Do not click it. If the command is still running after two minutes, stop and tell the owner.

### Step 2: add two tokens

In `src/renderer/styles/tokens.css`, find the one line that starts with:

```css
  --size-icon: 16px;
```

Add these two lines directly under it. Change no other line.

```css
  --size-empty-icon: 26px;
  --empty-state-text-width: 320px;
```

### Step 3: replace the stylesheet

Replace the whole content of `src/renderer/components/EmptyState/EmptyState.module.css` with:

```css
.emptyState {
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  text-align: center;
  padding: var(--space-12) var(--space-6);
  max-width: 420px;
  margin: 0 auto;
  user-select: none;
}

.iconWrapper {
  display: flex;
  align-items: center;
  justify-content: center;
  margin-bottom: var(--space-3);
  font-size: var(--size-empty-icon);
  line-height: var(--leading-none);
  color: var(--text-secondary);
}

.iconWrapper svg {
  width: var(--size-empty-icon);
  height: var(--size-empty-icon);
}

.title {
  margin: 0 0 var(--space-2) 0;
  font-family: var(--font-body);
  font-size: var(--text-md);
  font-weight: var(--weight-semibold);
  color: var(--text-primary);
}

.description {
  max-width: var(--empty-state-text-width);
  margin: 0;
  font-family: var(--font-body);
  font-size: var(--text-base);
  line-height: var(--leading-normal);
  color: var(--text-secondary);
}

.actionWrapper {
  display: flex;
  align-items: center;
  gap: var(--space-3);
  margin-top: var(--space-4);
}
```

### Step 4: take the "after" pictures

```powershell
npm run build
```

```powershell
node scripts/rebuild/shot-empty.cjs after
```

## Common mistakes to avoid

- Removing the "New goal" button, or adding an icon to the Goals screen. Both need `GoalsView.tsx`, which this plan does not allow.
- Changing colour tokens or fonts to look more like the picture.
- Using `--text-tertiary` for the sentence. It is too faint to read today.
- Editing the other empty states that have their own CSS (tags, command palette, notifications and others).
- Giving an empty state an icon. No screen passes one today, so the icon rules in step 3 change nothing you can see. That is expected.
- Running `npm run dev` to look at the result. It opens the owner's real tasks. Use only the screenshot script.

## Done when

| Check | Expected |
|---|---|
| `git status --short -- src` | Exactly two lines, one for each file above |
| `git diff --numstat -- src` | `15  12` for `EmptyState.module.css` and `2  0` for `tokens.css`. Other numbers mean a step was not copied exactly |
| `npm run build` | Finishes without errors |
| `npm test -- --exclude ".claude/**" --exclude "**/node_modules/**"` | All pass. On 27 November 2026 this was 187 files and 1639 tests. One test has failed once and passed on the next runs, so if any test fails, run the command a second time and report the failing test's name and both results. Do not change a test |
| `npm run lint` | The command **ends with an error, and that is expected**: 10 errors and 59 warnings existed before this plan. The numbers must not be higher. Fix none of them |
| Open `docs/rebuild/shots/after/goals-empty-light.png` and compare with `before` | The title is slightly smaller; the sentence is narrower and wraps onto two lines; the gap between the sentence and the "New goal" button is smaller |
| Open the other three `after` pictures | Text is readable in light and dark, and nothing overlaps |
