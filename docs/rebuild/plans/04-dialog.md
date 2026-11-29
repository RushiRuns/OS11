# Plan 04: dialog

Follow `AGENTS.md` at the project root. This is a styling change only.

## Goal

Make the shared dialog panel, and the small dialog that asks for one line of text, match the new design.

## Design

| Picture | What it shows |
|---|---|
| `docs/rebuild/designs/04-dialog/confirm-dialog-light.png` and `-dark.png` | The panel, the title, the text, and the buttons under a dividing line |
| `docs/rebuild/designs/04-dialog/new-area-dialog-light.png` and `-dark.png` | The same panel, and the close button at the top right |

Match the **panel corners and shadow**, the **dimming behind it**, the **space inside it**, the **title and text sizes**, the **close button**, and, in the dialog that asks for text, the **dividing line and two buttons**. Its main button is blue where the picture's delete button is red.

**Ignore everything else in the pictures.** The width of the dialog, the wording, the large name field, the icon box, the colour row and the "Enter to create" hint belong to later plans. The panel's own background colour stays as it is, so in dark it stays a little lighter than the picture.

Other dialogs (new project, new area, new goal and the rest) get the new panel, title and close button. Their own fields and buttons do not change in this plan. That is correct.

## Files you may edit

1. `src/renderer/styles/tokens.css`
2. `src/renderer/components/primitives/Dialog/Dialog.module.css`
3. `src/renderer/components/PromptDialog/PromptDialog.module.css`

Nothing else.

## Steps

In steps 4 and 5, each **Replace** block is code that is in the file now. Put the **With** block in its place. Change nothing between or around the blocks. If a **Replace** block is not in the file exactly as written, stop and tell the owner.

### Step 1: take the "before" pictures

```powershell
npm run build
```

```powershell
node scripts/rebuild/shot-screens.cjs p04-before new-
```

Expected: three lines starting `saved new-`, then `6 pictures in docs\rebuild\shots\screens\p04-before`.

The app's window and tray icon appear for a minute or two and close by themselves. Do not click them. If the command is still running after five minutes, stop and tell the owner.

### Step 2: add the dialog tokens

In `src/renderer/styles/tokens.css`, find the one line that starts with:

```css
  --menu-nested-indent: 34px;
```

Add these lines directly under it. Change no other line.

```css

  /* Dialogs */
  --dialog-radius: 14px;
  --dialog-padding: 22px;
  --dialog-padding-bottom: 18px;
  --dialog-title-size: 17px;
  --dialog-title-leading: 24px;
  --dialog-title-weight: 650;
  --dialog-text-size: 13.5px;
  --dialog-text-leading: 21px;
  --dialog-close-size: 28px;
  --dialog-close-radius: 7px;
  --dialog-footer-padding-y: 14px;
  --dialog-footer-padding-x: 20px;
  --dialog-button-height: 34px;
  --dialog-button-padding: 14px;
  --dialog-button-radius: 8px;
  --dialog-scrim: rgba(0, 0, 0, 0.28);
  --dialog-shadow: 0 24px 64px -20px rgba(0, 0, 0, 0.32), 0 4px 14px rgba(0, 0, 0, 0.08);
```

### Step 3: add the dark values

The dark colours in `tokens.css` are written twice. There are exactly **two** lines that contain:

```css
--shadow-xl: 0 16px 48px rgba(0, 0, 0, 0.7);
```

Directly under **each** of the two, add these lines, indented the same as that line. Both places must be the same.

```css
--dialog-scrim: rgba(0, 0, 0, 0.52);
--dialog-shadow: 0 24px 64px -16px rgba(0, 0, 0, 0.7), 0 4px 14px rgba(0, 0, 0, 0.35);
```

### Step 4: the shared dialog

All of this step is in `src/renderer/components/primitives/Dialog/Dialog.module.css`.

#### 4a: the dimming

Replace:

```css
  background-color: rgba(0, 0, 0, 0.4);
```

With:

```css
  background-color: var(--dialog-scrim);
```

#### 4b: the panel

Replace:

```css
  border-radius: var(--radius-lg);
  box-shadow: var(--shadow-xl);
```

With:

```css
  border-radius: var(--dialog-radius);
  box-shadow: var(--dialog-shadow);
```

Then replace:

```css
  padding: var(--space-6);
```

With:

```css
  padding: var(--dialog-padding) var(--dialog-padding) var(--dialog-padding-bottom);
```

#### 4c: the title

Replace:

```css
  font-size: var(--text-lg);
  font-weight: var(--weight-bold);
```

With:

```css
  font-size: var(--dialog-title-size);
  line-height: var(--dialog-title-leading);
  font-weight: var(--dialog-title-weight);
```

#### 4d: the text under the title

Replace:

```css
  font-size: var(--text-sm);
  color: var(--text-secondary);
  line-height: var(--leading-relaxed);
```

With:

```css
  font-size: var(--dialog-text-size);
  color: var(--text-secondary);
  line-height: var(--dialog-text-leading);
```

#### 4e: the close button

Replace:

```css
.closeButton {
  position: absolute;
  top: var(--space-4);
  right: var(--space-4);
  background: transparent;
  border: none;
  cursor: pointer;
  color: var(--text-tertiary);
  font-size: var(--text-md);
  padding: var(--space-1);
  border-radius: var(--radius-xs);
  transition: color var(--transition-fast);
}

.closeButton:hover {
  color: var(--text-primary);
}
```

With:

```css
.closeButton {
  position: absolute;
  top: var(--space-5);
  right: var(--space-5);
  display: flex;
  align-items: center;
  justify-content: center;
  width: var(--dialog-close-size);
  height: var(--dialog-close-size);
  background: transparent;
  border: none;
  cursor: pointer;
  color: var(--text-tertiary);
  font-size: var(--text-md);
  border-radius: var(--dialog-close-radius);
  transition: background-color var(--transition-fast), color var(--transition-fast);
}

.closeButton:hover {
  background-color: var(--surface-hover);
  color: var(--text-primary);
}
```

### Step 5: the dialog that asks for text

In `src/renderer/components/PromptDialog/PromptDialog.module.css`, replace everything from the line `.actions {` to the end of the file. That is this block:

Replace:

```css
.actions {
  display: flex;
  justify-content: flex-end;
  gap: var(--space-2);
  margin-top: var(--space-2);
}

.cancelBtn {
  height: 36px;
  padding: 0 var(--space-4);
  background: transparent;
  border: 1px solid var(--border-subtle);
  border-radius: var(--radius-md);
  color: var(--text-secondary);
  font-size: var(--text-sm);
  cursor: pointer;
  transition: background-color var(--transition-fast), color var(--transition-fast);
}

.cancelBtn:hover {
  background-color: var(--surface-hover);
  color: var(--text-primary);
}

.submitBtn {
  height: 36px;
  padding: 0 var(--space-4);
  background-color: var(--accent);
  border: none;
  border-radius: var(--radius-md);
  color: var(--text-on-accent);
  font-size: var(--text-sm);
  font-weight: 500;
  cursor: pointer;
  transition: background-color var(--transition-fast);
}

.submitBtn:hover {
  background-color: var(--accent-hover);
}
```

With:

```css
.actions {
  display: flex;
  justify-content: flex-end;
  gap: var(--space-2);
  margin: var(--space-0-5) calc(-1 * var(--dialog-padding)) calc(-1 * var(--dialog-padding-bottom));
  padding: var(--dialog-footer-padding-y) var(--dialog-footer-padding-x);
  border-top: 1px solid var(--border-subtle);
}

.cancelBtn {
  height: var(--dialog-button-height);
  padding: 0 var(--dialog-button-padding);
  background: transparent;
  border: none;
  border-radius: var(--dialog-button-radius);
  color: var(--text-secondary);
  font-size: var(--dialog-text-size);
  font-weight: var(--weight-medium);
  cursor: pointer;
  transition: background-color var(--transition-fast), color var(--transition-fast);
}

.cancelBtn:hover {
  background-color: var(--surface-hover);
  color: var(--text-primary);
}

.submitBtn {
  height: var(--dialog-button-height);
  padding: 0 var(--dialog-button-padding);
  background-color: var(--accent-active);
  border: none;
  border-radius: var(--dialog-button-radius);
  color: var(--text-on-accent);
  font-size: var(--dialog-text-size);
  font-weight: var(--weight-semibold);
  cursor: pointer;
}
```

### Step 6: take the "after" pictures

```powershell
npm run build
```

```powershell
node scripts/rebuild/shot-screens.cjs p04-after new-
```

Expected: the same lines as step 1, ending `6 pictures in docs\rebuild\shots\screens\p04-after`.

## Common mistakes to avoid

- Changing the dialog's background colour or width.
- Editing the new project, new area, new goal or any other dialog's own stylesheet.
- Editing a `.tsx` file, or replacing the close button's `✕`.
- Changing the text field in the dialog that asks for text.
- Adding the dark values in only one of the two places.
- Changing existing colour tokens.
- Running `npm run dev` to look at the result. It opens the owner's real tasks. Use only the screenshot script.

## Done when

| Check | Expected |
|---|---|
| `git status --short -- src` | Exactly three lines, one for each file above |
| `git diff --numstat -- src` | `19  13` Dialog.module.css, `15  17` PromptDialog.module.css, `23  0` tokens.css. Other numbers mean a step was not copied exactly |
| `git grep -n -e rgba -- src/renderer/components/primitives/Dialog/Dialog.module.css src/renderer/components/PromptDialog/PromptDialog.module.css` | Prints nothing |
| `npm run build` | Finishes without errors |
| `npm test -- --exclude ".claude/**" --exclude "**/node_modules/**"` | All pass: 192 files and 1691 tests. If any test fails, run the command a second time and report the failing test's name and both results. Do not change a test |
| `npm run lint` | The command **ends with an error, and that is expected**: 10 errors and 59 warnings existed before this plan. The numbers must not be higher. Fix none of them |
| Compare `new-area-light.png` in `p04-after` with `p04-before` | The background behind the dialog is lighter, the corners are rounder, the title and the text under it are larger (the text may now wrap onto a second line), and the close button sits slightly lower and further in |
| Compare `new-project-light.png` and `new-goal-light.png` | The same changes. The whole dialog is visible, and nothing is cut off or overlaps the close button |
| Open the three `-dark.png` pictures in `p04-after` | All text is readable and nothing overlaps |
