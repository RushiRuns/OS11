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
