# Plan 02: square progress mark

Follow `AGENTS.md` at the project root. This adds one small component. Nothing in the app changes on screen.

## Goal

Add a shared `ProgressMark` component: a small square that fills clockwise, as in the new sidebar design.

## Design

| Picture | What it shows |
|---|---|
| `docs/rebuild/designs/02-progress-mark/mark-light.png` | The mark at seven amounts of progress, light theme |
| `docs/rebuild/designs/02-progress-mark/mark-dark.png` | The same, dark theme |

Match the **shape**, the **size** (column "Real size") and the **colour** of the first two mark columns.

**Ignore** the headings, the percentages, the enlarged copies' size and the backgrounds. The column "Selected row" shows a darker colour that a later plan adds. Do not build it.

## Files you may edit

1. `src/renderer/styles/tokens.css`
2. `src/renderer/components/ProgressMark/ProgressMark.module.css` (new)
3. `src/renderer/components/ProgressMark/ProgressMark.tsx` (new)
4. `tests/unit/progress-mark.test.tsx` (new)

Nothing else. Do not use the new component anywhere.

## No screenshots

This plan has no screenshot step, because nothing on screen changes. Do not run the app or any screenshot script.

## Steps

### Step 1: add two tokens

In `src/renderer/styles/tokens.css`, find the one line that starts with:

```css
  --empty-state-text-width: 320px;
```

Add these two lines directly under it. Change no other line.

```css
  --size-progress-mark-width: 18px;
  --size-progress-mark-height: 14px;
```

### Step 2: create the stylesheet

Create `src/renderer/components/ProgressMark/ProgressMark.module.css` with exactly:

```css
.mark {
  flex: none;
  width: var(--size-progress-mark-width);
  height: var(--size-progress-mark-height);
  overflow: visible;
  color: var(--text-secondary);
}
```

### Step 3: create the test

Create `tests/unit/progress-mark.test.tsx` with exactly this content. It describes what your component must do. Do not change it later.

```tsx
import { describe, it, expect } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import { renderToStaticMarkup } from 'react-dom/server';
import { ProgressMark } from '../../src/renderer/components/ProgressMark/ProgressMark.js';

const render = (progress: number): string =>
  renderToStaticMarkup(<ProgressMark progress={progress} />);

const svgTag = (html: string): string => /<svg [^>]*>/.exec(html)?.[0] ?? '';

const fill = (html: string): string | undefined =>
  /<polygon [^>]*points="([^"]*)"/.exec(html)?.[1];

const FULL = '9.00,7.00 9.00,1.00 15.00,1.00 15.00,13.00 3.00,13.00 3.00,1.00 9.00,1.00';

describe('ProgressMark', () => {
  // The shapes drawn on the design canvas.
  it.each([
    [10, '9.00,7.00 9.00,1.00 13.36,1.00'],
    [20, '9.00,7.00 9.00,1.00 15.00,1.00 15.00,5.05'],
    [25, '9.00,7.00 9.00,1.00 15.00,1.00 15.00,7.00'],
    [45, '9.00,7.00 9.00,1.00 15.00,1.00 15.00,13.00 10.95,13.00'],
    [50, '9.00,7.00 9.00,1.00 15.00,1.00 15.00,13.00 9.00,13.00'],
    [60, '9.00,7.00 9.00,1.00 15.00,1.00 15.00,13.00 4.64,13.00'],
  ])('draws %s percent as the design does', (progress, points) => {
    expect(fill(render(progress))).toBe(points);
  });

  it('does not repeat a corner that the fill ends on', () => {
    expect(fill(render(12.5))).toBe('9.00,7.00 9.00,1.00 15.00,1.00');
  });

  it('fills past the third corner', () => {
    expect(fill(render(75))).toBe(
      '9.00,7.00 9.00,1.00 15.00,1.00 15.00,13.00 3.00,13.00 3.00,7.00'
    );
  });

  it('does not round the progress', () => {
    expect(fill(render(12.4))).toBe('9.00,7.00 9.00,1.00 14.93,1.00');
  });

  it.each([100, 130])('fills the whole square at %s', (progress) => {
    expect(fill(render(progress))).toBe(FULL);
  });

  it.each([0, -5, Number.NaN])('draws only the outline at %s', (progress) => {
    const html = render(progress);

    expect(html).not.toContain('<polygon');
    expect(html).not.toContain('<clipPath');
    expect(html).toContain('<rect ');
  });

  it('clips the fill to the rounded square', () => {
    const html = render(50);
    const id = /<clipPath id="([^"]+)"/.exec(html)?.[1];
    const clip = /<clipPath[\s\S]*?<\/clipPath>/.exec(html)?.[0] ?? '';

    expect(id).toBeTruthy();
    expect(html).toContain(`clip-path="url(#${id})"`);
    for (const attribute of ['x="3"', 'y="1"', 'width="12"', 'height="12"', 'rx="1.5"']) {
      expect(clip).toContain(attribute);
    }
  });

  it('gives two marks on one page separate clip paths', () => {
    const html = renderToStaticMarkup(
      <>
        <ProgressMark progress={25} />
        <ProgressMark progress={50} />
      </>
    );
    const ids = [...html.matchAll(/<clipPath id="([^"]+)"/g)].map((match) => match[1]);

    expect(ids).toHaveLength(2);
    expect(ids[0]).not.toBe(ids[1]);
  });

  it('draws the outline over the fill', () => {
    const visible = render(50).replace(/<clipPath[\s\S]*?<\/clipPath>/g, '');
    const outline = /<rect [^>]*>/.exec(visible)?.[0] ?? '';

    expect(visible.indexOf('<polygon')).toBeGreaterThan(-1);
    expect(visible.indexOf('<rect')).toBeGreaterThan(visible.indexOf('<polygon'));
    expect(visible).toMatch(/<polygon [^>]*fill="currentColor"/);
    for (const attribute of [
      'x="3"',
      'y="1"',
      'width="12"',
      'height="12"',
      'rx="1.5"',
      'fill="none"',
      'stroke="currentColor"',
      'stroke-opacity="0.6"',
      'stroke-width="1.2"',
    ]) {
      expect(outline).toContain(attribute);
    }
  });

  it('is hidden from screen readers and takes its size from the stylesheet', () => {
    const tag = svgTag(render(25));

    expect(tag).toContain('viewBox="0 0 18 14"');
    expect(tag).toContain('aria-hidden="true"');
    expect(tag).not.toMatch(/\s(width|height|style)=/);
    expect(tag).not.toContain('undefined');
  });

  it('adds a class it is given', () => {
    const html = renderToStaticMarkup(<ProgressMark progress={25} className="extra" />);

    expect(svgTag(html)).toMatch(/class="[^"]*\bextra\b[^"]*"/);
  });
});

describe('ProgressMark styles', () => {
  const read = (file: string): string => fs.readFileSync(path.resolve(process.cwd(), file), 'utf-8');
  const css = read('src/renderer/components/ProgressMark/ProgressMark.module.css');
  const tokens = read('src/renderer/styles/tokens.css');

  it('uses only tokens that exist, and no colour of its own', () => {
    const used = [...css.matchAll(/var\((--[\w-]+)\)/g)].map((match) => match[1]);

    expect(used.length).toBeGreaterThan(0);
    for (const name of used) expect(tokens).toContain(`${name}:`);
    expect(css).not.toMatch(/#[0-9a-f]{3,8}\b|rgb/i);
  });
});
```

### Step 4: write the component

This is the one file you write yourself: `src/renderer/components/ProgressMark/ProgressMark.tsx`. Follow this description. If the description and the test seem to disagree, stop and tell the owner.

**Exports and props**

- A function named `ProgressMark`, exported by name and as the default, in the same style as `src/renderer/components/EmptyState/EmptyState.tsx`.
- An exported interface `ProgressMarkProps`:
  - `progress: number` (0 to 100)
  - `className?: string`
- It imports `useId` from `react` and `styles` from `./ProgressMark.module.css`.

**What it returns**

The numbers below are drawing coordinates inside the SVG, so they belong in the component, not in `tokens.css`.

One `<svg>` element with:

- `className`: `styles.mark`, plus `className` when one is given
- `viewBox="0 0 18 14"`
- `aria-hidden="true"`
- no `width`, `height` or `style` (the stylesheet sets the size)

Inside it, in this order:

| # | Element | When | Attributes |
|---|---|---|---|
| 1 | `<clipPath>` holding one `<rect>` | progress above 0 | `id` on the clip path. The rect: `x="3" y="1" width="12" height="12" rx="1.5"` |
| 2 | `<polygon>` | progress above 0 | `points`, `fill="currentColor"`, `clipPath` pointing at the clip path above as `url(#id)` |
| 3 | `<rect>`, the outline | always | `x="3" y="1" width="12" height="12" rx="1.5" fill="none" stroke="currentColor" strokeOpacity="0.6" strokeWidth="1.2"` |

The `id` comes from `useId()`. Call `useId()` on every render, not only when the progress is above 0.

**The progress value**

If it is not a number (`NaN`), use 0. Below 0, use 0. Above 100, use 100. Do not round it.

**The points of the filled part**

The fill is a slice that starts at the top and turns clockwise around the centre.

1. `share` is the progress divided by 100. The fill's angle is `share * 360` degrees, where 0 degrees points straight up.
2. The first point is the centre, `9, 7`. The second is the top middle, `9, 1`.
3. Then add, in this order, each corner whose angle is **smaller than** the fill's angle (not equal to it):

   | Corner angle | Point |
   |---|---|
   | 45 | `15, 1` |
   | 135 | `15, 13` |
   | 225 | `3, 13` |
   | 315 | `3, 1` |

4. The last point is where a line from the centre at the fill's angle meets the square's edge:
   - `radians = share * 2 * Math.PI`
   - `dx = Math.sin(radians)`, `dy = -Math.cos(radians)`
   - `reach = 6 / Math.max(Math.abs(dx), Math.abs(dy))`
   - `x = 9 + reach * dx`, `y = 7 + reach * dy`
5. Write every point as `x,y` with two decimals (`toFixed(2)`), and join the points with single spaces. At 25 the result is `9.00,7.00 9.00,1.00 15.00,1.00 15.00,7.00`.

## Common mistakes to avoid

- Putting the mark in the sidebar or any screen. A later plan does that.
- Changing or reusing `ProgressRing` or `ProgressBar`. They stay as they are.
- Drawing it with `conic-gradient`, a circle or a dashed stroke.
- Setting a size or colour in the component (`style`, `width`, a hex value).
- Rounding the progress.
- Using "smaller than or equal to" for the corners. It repeats a point.
- Adding text, a tooltip, `role="progressbar"` or an animation.
- Changing the test to fit the component.
- Running `npm run dev` to look at the result. It opens the owner's real tasks.

## Done when

| Check | Expected |
|---|---|
| `git status --short -uall -- src tests` | Exactly four lines: `tokens.css` marked `M`, and the three new files marked `??` |
| `git diff --numstat -- src` | One line: `2  0` for `tokens.css` |
| `git grep --untracked -n "ProgressMark" -- src` | Every line is from `ProgressMark.tsx` |
| `npm run build` | Finishes without errors |
| `npm test -- --exclude ".claude/**" --exclude "**/node_modules/**"` | All pass: 192 files and 1691 tests. If any test fails, run the command a second time and report the failing test's name and both results. Do not change a test |
| `npm run lint` | The command **ends with an error, and that is expected**: 10 errors and 59 warnings existed before this plan. The numbers must not be higher. Fix none of them |
