# Plan 16: make room in the startup stylesheet

Follow `AGENTS.md` at the project root.

## Goal

Load the task details panel, with its styles, just after the app has started instead of as part of it. The stylesheet that loads first is nearly at the size a test allows, and later plans need room.

**Nothing on screen changes.** The panel must look and work exactly as before.

## Design

There is no design picture. The "before" pictures are the goal: the "after" pictures must look the same.

## Files you may edit

1. `src/renderer/App.tsx`
2. `tests/unit/details-panel-loading.test.ts` (new)

Nothing else. Do not change `DetailPanel.tsx`, any stylesheet, `vite.config.ts` or an existing test.

## Steps

In step 3:

- **Replace** and **With**: the first block is code that is in the file now. Put the second block in its place.
- Keep the spaces at the start of each line exactly as shown.
- Change nothing between or around the blocks. If a block is not in the file exactly as written, stop and tell the owner.

### Step 1: take the "before" pictures

```powershell
npm run build
```

```powershell
node scripts/rebuild/shot-screens.cjs p16-before detail my-day
```

Expected: lines starting `saved `, then a last line ending `pictures in docs\rebuild\shots\screens\p16-before`. Note the number of pictures it prints.

A see-through copy of the app runs for a few minutes and closes by itself. Only its tray icon shows. Do not click it. If a line starts `FAILED`, run the command once more and report both results. If it is still running after eight minutes, stop and tell the owner.

### Step 2: create the test

Create `tests/unit/details-panel-loading.test.ts` with exactly this content. It describes how the panel must be loaded. Do not change it later.

```tsx
import { describe, it, expect } from 'vitest';
import { readFileSync, readdirSync } from 'node:fs';
import path from 'node:path';

const root = path.resolve(process.cwd(), 'src/renderer');

const sources = (dir: string): string[] =>
  readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) return sources(full);
    return /\.tsx?$/.test(entry.name) ? [full] : [];
  });

/** The files that import this part in a way that makes it load together with them. */
const importers = (name: string): string[] =>
  sources(root)
    .filter((file) =>
      new RegExp(`^import(?! type)[^;]*?from '[^']*/${name}(\\.js)?';`, 'm').test(
        readFileSync(file, 'utf8')
      )
    )
    .map((file) => path.relative(root, file).split(path.sep).join('/'));

describe('The task details panel is not part of the start of the app', () => {
  const app = readFileSync(path.join(root, 'App.tsx'), 'utf8');

  it('is loaded by the app on its own', () => {
    expect(importers('DetailPanel')).toEqual([]);
    expect(app).toContain("const DetailPanel = lazy(() => import('./features/tasks/DetailPanel.js'));");
    expect(app).toMatch(/<Suspense fallback=\{null\}>\s*<DetailPanel/);
  });

  it('keeps the parts that only it shows with it', () => {
    expect(importers('RecurrencePicker')).toEqual(['features/tasks/DetailPanel.tsx']);
    expect(importers('AttachmentStrip')).toEqual(['features/tasks/DetailPanel.tsx']);
  });

  it('is fetched once the window is up, so that it opens without a wait', () => {
    expect(app).toMatch(
      /if \(isOmnibar \|\| isMiniTimer \|\| isQuickAddModal\) return;\s*void import\('\.\/features\/tasks\/DetailPanel\.js'\);/
    );
  });
});
```

### Step 3: load the panel on its own

All of this step is in `src/renderer/App.tsx`.

#### 3a: remove the old import

Replace:

```tsx
import { TaskList } from './features/tasks/TaskList.js';
import { DetailPanel } from './features/tasks/DetailPanel.js';
```

With:

```tsx
import { TaskList } from './features/tasks/TaskList.js';
```

#### 3b: load it when it is needed

Replace:

```tsx
const Dashboard = lazy(() => import('./features/dashboard/Dashboard.js'));
```

With:

```tsx
const DetailPanel = lazy(() => import('./features/tasks/DetailPanel.js'));
const Dashboard = lazy(() => import('./features/dashboard/Dashboard.js'));
```

#### 3c: fetch it once the window is up

Replace:

```tsx
    void import('./features/lists/scheduler/TimeBlockDragOverlay.js').then((module) =>
      setTimeBlockPreview(() => module.TimeBlockDragOverlay)
    );
  }, [rightSlotActive]);
```

With:

```tsx
    void import('./features/lists/scheduler/TimeBlockDragOverlay.js').then((module) =>
      setTimeBlockPreview(() => module.TimeBlockDragOverlay)
    );
  }, [rightSlotActive]);

  // Fetched once the window is up, so that opening a task's details for the first time has no wait.
  // The small windows never show the panel.
  useEffect(() => {
    if (isOmnibar || isMiniTimer || isQuickAddModal) return;
    void import('./features/tasks/DetailPanel.js');
  }, [isOmnibar, isMiniTimer, isQuickAddModal]);
```

#### 3d: wait for it where it is shown

Replace:

```tsx
                    <DetailPanel
                      task={liveSelectedTask}
                      onClose={closeDetail}
                    />
```

With:

```tsx
                    <Suspense fallback={null}>
                      <DetailPanel
                        task={liveSelectedTask}
                        onClose={closeDetail}
                      />
                    </Suspense>
```

### Step 4: take the "after" pictures

```powershell
npm run build
```

```powershell
node scripts/rebuild/shot-screens.cjs p16-after detail my-day
```

Expected: the same lines as step 1, with the same number of pictures, ending `p16-after`.

## Common mistakes to avoid

- Changing anything about how the panel looks. This plan only changes when it loads.
- Leaving the old `import { DetailPanel }` line in. Then nothing is gained.
- Moving other parts of the app to load later. Only the details panel.
- Putting the new `useEffect` after the lines that begin `if (isOmnibar)`. It must stay where step 3c puts it.
- Editing the size test or its limit.
- Running `npm run dev` to look at the result. It opens the owner's real tasks. Use only the screenshot script.

## Done when

| Check | Expected |
|---|---|
| `git status --short -uall -- src tests` | Exactly two lines: `App.tsx` marked `M` and the new test marked `??` |
| `git diff --numstat -- src` | `14  5` App.tsx. Other numbers mean a step was not copied exactly |
| `npm run build` | Finishes without errors. Its list of files includes a `DetailPanel` stylesheet |
| `npm test -- --exclude ".claude/**" --exclude "**/node_modules/**"` | All pass: 208 files and 1786 tests. If any test fails, run the command a second time and report the failing test's name and both results. Do not change a test |
| The line of that test run that starts `[Bundle Size Test] Initial CSS bundle size` | Copy it into the report. It must say `(30779 bytes)` |
| `npm run lint` | The command **ends with an error, and that is expected**: 9 errors and 59 warnings existed before this plan. The numbers must not be higher. Fix none of them |
| Compare `task-detail-light.png` and `task-detail-dark.png` in `p16-after` with `p16-before` | The panel on the right looks the same: title, rows, subtasks, notes and the bottom line. The small shape before each tag's name is picked at random on every run, so it may differ |
| Open `my-day-light.png` in `p16-after` | The same as in `p16-before` |
