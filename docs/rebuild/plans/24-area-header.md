# Plan 24: the top of an area

Follow `AGENTS.md` at the project root.

## Goal

Make the top of an area screen match the other lists: the large title with the area's icon, a line under it that says what the area holds, a thin line under that, the buttons level with it, and the tasks starting where the title starts. In a narrow window the buttons drop under the title instead of leaving the screen.

## Design

Both in `docs/rebuild/designs/24-area-header/`.

| Picture | What it shows |
|---|---|
| `area-light.png` and `area-dark.png` | An area |

Match the **title**, the **line under it** ("5 projects · 9 tasks of its own"), the **thin line**, and where the **tasks start**.

Where the app must differ from the pictures:

- The pictures show the projects as tiles **above** the tasks. **Leave our project cards below the tasks, as they are.** The tiles are new behaviour.
- The pictures have dots beside the search button. **Add no dots. Keep "+ New Project"**, now drawn as a quiet text button instead of a blue one.

Not part of this plan: the project cards, the "Completed" section, the "New task" bar, and the other screens' headers.

## Files you may edit

1. `src/renderer/features/areas/AreaView.tsx`
2. `src/renderer/features/areas/AreaView.module.css`
3. `tests/features/area-view-design.test.tsx` (one line, step 3)
4. `tests/unit/area-header-look.test.ts` (new)

Nothing else. All the tokens used here are already in `tokens.css`.

## Steps

In steps 3 to 5:

- **Replace** and **With**: the first block is code that is in the file now. Put the second block in its place.
- Keep the spaces at the start of each line exactly as shown.
- Change nothing between or around the blocks. If a block is not in the file exactly as written, stop and tell the owner.

### Step 1: take the "before" pictures

```powershell
npm run build
```

```powershell
node scripts/rebuild/shot-screens.cjs p24-before area-personal area-work
```

Expected: two lines starting `saved `, then `4 pictures in docs\rebuild\shots\screens\p24-before`.

A see-through copy of the app runs for a few minutes and closes by itself. Only its tray icon shows. Do not click it. If a line starts `FAILED`, run the command once more and report both results. If it is still running after eight minutes, stop and tell the owner.

### Step 2: create the test

Create `tests/unit/area-header-look.test.ts` with exactly this content. It describes what the header must draw. Do not change it later.

```ts
import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import path from 'node:path';

const read = (file: string): string =>
  readFileSync(path.resolve(process.cwd(), 'src/renderer/features/areas', file), 'utf8');

const css = read('AreaView.module.css');
const tsx = read('AreaView.tsx');

const rule = (selector: string): string => {
  const start = css.indexOf(`${selector} {`);
  return start === -1 ? '' : css.slice(start, css.indexOf('}', start));
};

describe('The top of an area', () => {
  it('says what the area holds under the title, not in a pill', () => {
    expect(tsx).toContain("'tasks'} of its own`}");
    expect(tsx).not.toContain('styles.badge');
  });

  it('has the list header\'s title size and the line under it', () => {
    expect(rule('.title')).toContain('var(--view-title-size)');
    expect(rule('.header')).toContain('border-bottom: 1px solid var(--border-subtle)');
    expect(rule('.container')).toContain('var(--view-padding-x)');
  });

  it('draws "+ New Project" as a quiet button', () => {
    expect(tsx).toContain('variant="ghost"');
    expect(rule('button.newProjectHeaderBtn')).not.toContain('box-shadow');
  });

  it('lets the buttons drop under the title', () => {
    expect(rule('.header')).toContain('flex-wrap: wrap');
  });
});
```

### Step 3: the new words in an old test

The line under the title gets new words on purpose, so one old test must expect them. This is the only change to an old test.

All of this step is in `tests/features/area-view-design.test.tsx`.

Replace:

```tsx
    expect(html).toContain('1 task · 1 project');
```

With:

```tsx
    expect(html).toContain('1 project · 1 task of its own');
```

### Step 4: what the header shows

All of this step is in `src/renderer/features/areas/AreaView.tsx`.

#### 4a: the title and the line under it

Replace:

```tsx
          <div className={styles.titleArea}>
            <span className={styles.icon}>{area.icon || '📁'}</span>
            <h1 className={styles.title}>
              {area.name}
              <span className={styles.badge}>
                {activeLooseTasks.length} {activeLooseTasks.length === 1 ? 'task' : 'tasks'} · {projects.length} {projects.length === 1 ? 'project' : 'projects'}
              </span>
            </h1>
          </div>
```

With:

```tsx
          <div className={styles.titleArea}>
            <h1 className={styles.title}>
              <span className={styles.icon}>{area.icon || '📁'}</span>
              {area.name}
            </h1>
            <span className={styles.subtitle}>
              {`${projects.length} ${projects.length === 1 ? 'project' : 'projects'} · ${activeLooseTasks.length} ${activeLooseTasks.length === 1 ? 'task' : 'tasks'} of its own`}
            </span>
          </div>
```

#### 4b: the quiet button

Replace:

```tsx
              variant="primary"
```

With:

```tsx
              variant="ghost"
```

### Step 5: the styles

All of this step is in `src/renderer/features/areas/AreaView.module.css`.

#### 5a: where everything starts

Replace:

```css
  padding: var(--space-6) var(--space-8);
```

With:

```css
  padding: 0 var(--view-padding-x) var(--space-6);
```

#### 5b: the header

Replace:

```css
.header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  margin-bottom: var(--space-6);
  flex-shrink: 0;
}

.headerControls {
  display: flex;
  align-items: center;
  gap: var(--space-2);
}

button.newProjectHeaderBtn {
  height: 28px;
  padding: 0 var(--space-3);
  font-size: var(--text-xs);
  font-weight: var(--weight-medium);
  border-radius: var(--radius-md);
  letter-spacing: -0.01em;
  white-space: nowrap;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: var(--space-1);
  box-shadow: 0 1px 2px rgba(0, 0, 0, 0.12);
  transition:
    background-color var(--transition-fast),
    box-shadow var(--transition-fast),
    transform var(--transition-fast);
}

button.newProjectHeaderBtn:hover:not(:disabled) {
  background-color: var(--accent-hover);
  box-shadow: 0 2px 6px var(--accent-muted, rgba(27, 136, 255, 0.25));
}

button.newProjectHeaderBtn:active:not(:disabled) {
  background-color: var(--accent-active);
  transform: scale(0.97);
}

.titleArea {
  display: flex;
  align-items: center;
  gap: var(--space-3);
}

.icon {
  font-size: var(--text-2xl);
  line-height: 1;
}

.title {
  margin: 0;
  font-size: var(--text-2xl);
  font-weight: var(--weight-bold);
  color: var(--text-primary);
  letter-spacing: -0.02em;
  display: flex;
  align-items: center;
}

.badge {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  padding: 2px var(--space-2);
  border-radius: var(--radius-full);
  background-color: var(--surface-raised);
  color: var(--text-secondary);
  font-size: var(--text-xs);
  font-weight: var(--weight-medium);
  margin-left: var(--space-3);
  letter-spacing: normal;
}
```

With:

```css
.header {
  display: flex;
  flex-wrap: wrap;
  align-items: flex-end;
  justify-content: space-between;
  gap: var(--space-2) var(--space-4);
  margin: var(--view-header-padding-top) 0 var(--view-header-padding-bottom);
  padding-bottom: var(--view-rule-space);
  border-bottom: 1px solid var(--border-subtle);
  flex-shrink: 0;
}

.headerControls {
  display: flex;
  align-items: center;
  gap: var(--space-1);
  min-width: 0;
  max-width: 100%;
  margin: 0 calc(-1 * var(--space-2)) calc(-1 * var(--view-tools-drop)) auto;
}

button.newProjectHeaderBtn {
  height: var(--view-tool-height);
  padding: 0 var(--space-2);
  border-radius: var(--view-tool-radius);
  font-size: var(--view-sub-size);
  color: var(--text-secondary);
}

button.newProjectHeaderBtn:hover:not(:disabled) {
  border-color: transparent;
  color: var(--text-primary);
}

.titleArea {
  display: flex;
  flex-direction: column;
  gap: var(--view-title-gap);
  min-width: 0;
}

.icon {
  flex-shrink: 0;
  font-size: var(--text-2xl);
  font-weight: var(--weight-regular);
}

.title {
  display: flex;
  align-items: flex-start;
  gap: var(--space-3);
  margin: 0;
  font-size: var(--view-title-size);
  line-height: var(--view-title-leading);
  font-weight: var(--weight-bold);
  letter-spacing: var(--tracking-tight);
  color: var(--text-primary);
  overflow-wrap: anywhere;
}

.subtitle {
  font-size: var(--view-sub-size);
  line-height: var(--view-sub-leading);
  color: var(--text-tertiary);
}
```

#### 5c: where the tasks start

Replace:

```css
  gap: var(--space-2);
  margin-top: var(--space-3);
}
```

With:

```css
  gap: var(--space-2);
}
```

### Step 6: take the "after" pictures

```powershell
npm run build
```

```powershell
node scripts/rebuild/shot-screens.cjs p24-after area-personal area-work
```

Expected: the same lines as step 1, ending `4 pictures in docs\rebuild\shots\screens\p24-after`.

## Common mistakes to avoid

- Moving the project cards above the tasks, or restyling them.
- Adding the three dots from the pictures, or removing "+ New Project".
- Writing the line under the title as several pieces of text. It must be one text, as in the plan.
- Changing any other line of an old test.
- Running `npm run dev` to look at the result. It opens the owner's real tasks. Use only the screenshot script.

## Done when

| Check | Expected |
|---|---|
| `git status --short -uall -- src tests` | Exactly four lines: three files marked `M` and the new test marked `??` |
| `git diff --numstat -- src tests` | `34  47` AreaView.module.css, `5  5` AreaView.tsx, `1  1` area-view-design.test.tsx. Other numbers mean a step was not copied exactly |
| `npm run build` | Finishes without errors |
| `npm test -- --exclude ".claude/**" --exclude "**/node_modules/**"` | All pass: 218 files and 1823 tests. If any test fails, run the command a second time and report the failing test's name and both results. Do not change a test |
| `npm run lint` | The command **ends with an error, and that is expected**: 9 errors and 59 warnings existed before this plan. The numbers must not be higher. Fix none of them |
| The line of that test run that starts `[Bundle Size Test] Initial CSS bundle size` | Copy it into the report |
| Compare `area-personal-light.png` and `area-work-light.png` in `p24-after` with `p24-before` and the design picture | A larger title that starts lower, a grey line of words under it instead of a pill, a thin line under that, a plain "+ New Project" instead of the blue button, and the tasks starting where the title starts. The project cards stay below the tasks |
| Open `area-personal-dark.png` and `area-work-dark.png` in `p24-after` | The same on dark grey; the title, words, thin line and buttons can be seen |
