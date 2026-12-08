import { describe, it, expect } from 'vitest';
import fs from 'fs';
import path from 'path';

const read = (file: string) => fs.readFileSync(path.resolve(__dirname, '../..', file), 'utf-8');
const folder = 'src/renderer/features';
const menus = [
  `${folder}/areas/AreaContextMenu.tsx`,
  `${folder}/tags/TagContextMenu.tsx`,
  `${folder}/lists/ListContextMenu.tsx`,
];

describe('New area window and sidebar menus (plan 46)', () => {
  const tokens = read('src/renderer/styles/tokens.css');
  const modal = read(`${folder}/areas/CreateAreaModal.tsx`);

  it('draws the menu icons instead of using emoji', () => {
    for (const file of menus) {
      const source = read(file);
      expect(source, file).not.toMatch(/\p{Extended_Pictographic}/u);
      expect(source, file).toContain('<ProjectMenuIcon');
    }
  });

  it('keeps emoji only as the icon you choose for an area', () => {
    expect(modal.replace(/'📁'/g, '')).not.toMatch(/\p{Extended_Pictographic}/u);
  });

  it('takes every colour from a token that exists', () => {
    for (const file of [
      `${folder}/areas/CreateAreaModal.module.css`,
      `${folder}/lists/ListContextMenu.module.css`,
    ]) {
      const css = read(file);
      expect(css).not.toMatch(/#[0-9a-fA-F]{3,8}\b|rgba?\(/);
      for (const [, name] of css.matchAll(/var\((--[a-z0-9-]+)/g)) {
        expect(tokens, name).toContain(`${name}:`);
      }
    }
  });

  it('writes in sentence style', () => {
    const words = [modal, ...menus.map(read)].join('\n');
    expect(words).not.toMatch(/Edit Area|New Area|Create Area|Delete Area|Edit Tag|Delete Tag|Developer Tools|Delete List/);
  });

  it('says what an area is', () => {
    expect(modal).toContain('An ongoing part of life, with no finish date');
  });
});
