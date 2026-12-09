import { describe, it, expect } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import { MilestonesBox, milestoneWhen } from '../../src/renderer/features/projects/MilestonesBox.js';

const milestone = (title: string, due_date: string, is_completed = 0) => ({
  id: title,
  project_id: 'p1',
  title,
  due_date,
  is_completed,
  sort_order: 0,
  created_at: '',
});

describe('A milestone date, in words', () => {
  it('says how far off it is', () => {
    expect(milestoneWhen('2026-12-21', '2026-12-09')).toEqual({ date: '21 Dec', away: 'in 12 days', past: false });
    expect(milestoneWhen('2026-12-10', '2026-12-09').away).toBe('tomorrow');
    expect(milestoneWhen('2026-12-09', '2026-12-09')).toMatchObject({ away: 'today', past: false });
    expect(milestoneWhen('2026-12-06', '2026-12-09')).toEqual({ date: '6 Dec', away: '3 days ago', past: true });
  });

  it('adds the year when it is not this one', () => {
    expect(milestoneWhen('2027-01-02', '2026-12-31')).toMatchObject({ date: '2 Jan 2027', away: 'in 2 days' });
  });
});

describe('The box above a project', () => {
  const render = (items: ReturnType<typeof milestone>[]) =>
    renderToStaticMarkup(<MilestonesBox milestones={items} onOpen={() => {}} />);

  it('is not there without an open milestone', () => {
    expect(render([])).toBe('');
    expect(render([milestone('Done', '2026-12-01', 1)])).toBe('');
  });

  it('shows the three soonest, then how many more', () => {
    const html = render([
      milestone('Fifth', '2027-05-01'),
      milestone('Second', '2027-02-01'),
      milestone('First', '2027-01-01'),
      milestone('Reached', '2026-01-01', 1),
      milestone('Third', '2027-03-01'),
      milestone('Fourth', '2027-04-01'),
    ]);
    expect(html).not.toContain('Reached');
    expect(html).not.toContain('Fourth');
    expect(html.indexOf('First')).toBeLessThan(html.indexOf('Second'));
    expect(html.indexOf('Second')).toBeLessThan(html.indexOf('Third'));
    expect(html).toContain('2 more');
  });
});
