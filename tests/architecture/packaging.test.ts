import { describe, it, expect } from 'vitest';
import fs from 'fs';
import path from 'path';

const root = path.resolve(__dirname, '../..');

describe('Installer contents', () => {
  // The packaged app reads its migrations from <resources>/migrations (resolveMigrationsDir).
  // Without them an installed OS11 cannot create its database, or upgrade it later.
  it('copies the database migrations to where the packaged app looks for them', () => {
    const { build } = JSON.parse(fs.readFileSync(path.join(root, 'package.json'), 'utf8'));
    const entry = (build.extraResources ?? []).find(
      (r: { to?: string }) => r.to === 'migrations'
    );

    expect(entry).toEqual({ from: 'src/main/migrations', to: 'migrations', filter: ['*.sql'] });
    expect(fs.readdirSync(path.join(root, entry.from)).some((f) => f.endsWith('.sql'))).toBe(true);
  });
});
