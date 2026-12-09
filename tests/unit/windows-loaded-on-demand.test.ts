import { readFileSync } from 'node:fs';
import path from 'node:path';
import { describe, it, expect } from 'vitest';

const root = path.resolve(__dirname, '../../src/renderer');
const read = (file: string) => readFileSync(path.join(root, file), 'utf8').replace(/\r\n/g, '\n');

describe('Screens that load when opened', () => {
  it('keeps the small windows and Focus mode out of the start', () => {
    const app = read('App.tsx');
    for (const name of ['OmnibarView', 'MiniTimerView', 'FloatingQuickAddModal', 'FocusModeView']) {
      expect(app).toContain(`const ${name} = lazy(`);
      expect(app).not.toContain(`import { ${name} }`);
    }
  });

  // Their stylesheets load late, so a page-wide rule in one of them would reach only that window
  it('sets the page-wide rules in the shared stylesheet', () => {
    const tokens = read('styles/tokens.css');
    expect(tokens).toMatch(/\nhtml \{[^}]*background: transparent;/);
    expect(tokens).toMatch(/html,\nbody,\n#root \{\s*overflow: hidden;/);
    for (const file of ['features/omnibar/OmnibarView.module.css', 'features/quickadd/FloatingQuickAddModal.module.css']) {
      expect(read(file)).not.toContain(':global(');
    }
  });
});
