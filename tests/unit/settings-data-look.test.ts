import { describe, it, expect } from 'vitest';
import fs from 'fs';
import path from 'path';

const read = (file: string) => fs.readFileSync(path.resolve(__dirname, '../..', file), 'utf-8');
const folder = 'src/renderer/features/settings';

describe('Settings: Data & Backup (plan 42)', () => {
  const tab = read(`${folder}/DataManagementSettings.tsx`);
  const css = read(`${folder}/DataManagementSettings.module.css`);
  const tokens = read('src/renderer/styles/tokens.css');

  it('takes every colour from a token that exists', () => {
    expect(css).not.toMatch(/#[0-9a-fA-F]{3,8}\b|rgba?\(/);
    for (const [, name] of css.matchAll(/var\((--[a-z0-9-]+)/g)) {
      expect(tokens, name).toContain(`${name}:`);
    }
  });

  it('offers the five exports by their short names', () => {
    for (const label of ['JSON (full)', 'CSV', 'Markdown', 'Attachments (ZIP)', 'Print / PDF']) {
      expect(tab).toContain(`label: '${label}'`);
    }
  });

  it('shortens a deep backup folder and keeps the full one in the tooltip', () => {
    expect(tab).toContain('shortFolder(backupSettings.backupFolder)');
    expect(tab).toContain('title={backupSettings.backupFolder || undefined}');
  });

  it('asks before restoring', () => {
    expect(tab).toContain("confirm('Restoring will import records from the backup archive. Proceed?')");
  });
});
