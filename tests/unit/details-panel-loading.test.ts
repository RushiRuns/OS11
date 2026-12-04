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
