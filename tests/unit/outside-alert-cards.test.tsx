import { describe, it, expect } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';

import { SingleCard } from '../../src/renderer/features/alerts/SingleCard.js';
import { PileCard } from '../../src/renderer/features/alerts/PileCard.js';
import { heading, openWord, rowDetail } from '../../src/renderer/features/alerts/alertText.js';
import type { AlertKind, OutsideAlert } from '../../src/shared/types/OutsideAlert.js';

const alert = (kind: AlertKind, more: Partial<OutsideAlert> = {}): OutsideAlert => ({
  id: `${kind}-1`,
  kind,
  taskId: kind === 'focus' ? null : 't1',
  title: 'Go for a 30 minute walk',
  time: '5:30 PM',
  ...more,
});

const none = () => {};

describe('Design C: one alert', () => {
  it('shows everything from the start: whose it is, Close, the task and the three snooze choices', () => {
    const html = renderToStaticMarkup(
      <SingleCard alert={alert('reminder', { place: 'Personal', tags: [{ name: 'health' }] })} act={none} />
    );
    for (const words of [
      'OS11 · Reminder',
      'aria-label="Close"',
      'aria-label="Complete"',
      'Go for a 30 minute walk',
      '15 min',
      '1 hour',
      'Tomorrow',
      '5:30 PM',
      'Personal',
      'health',
    ]) {
      expect(html).toContain(words);
    }
  });

  it('offers a break, not a tick, after a focus interval', () => {
    const html = renderToStaticMarkup(
      <SingleCard alert={alert('focus', { canStart: true, note: '25 minutes on Pairing' })} act={none} />
    );
    expect(html).toContain('Start break');
    expect(html).not.toContain('aria-label="Complete"');
    expect(html).not.toContain('Tomorrow');
  });

  it('says what was chosen, with Undo, in place of the choices', () => {
    const html = renderToStaticMarkup(<SingleCard alert={alert('reminder', { done: 'snoozed_1h' })} act={none} />);
    expect(html).toContain('Snoozed for 1 hour');
    expect(html).toContain('Undo');
    expect(html).not.toContain('Tomorrow');
    // The task stays, so the card keeps its size
    expect(html).toContain('Go for a 30 minute walk');
  });
});

describe('Design D: several alerts', () => {
  it('names them by their kind', () => {
    expect(heading([alert('reminder'), alert('reminder')])).toBe('2 reminders are due');
    expect(heading([alert('repeat'), alert('repeat')])).toBe('2 repeating tasks are due');
    expect(heading([alert('followup'), alert('followup')])).toBe('2 follow-ups are due');
    expect(heading([alert('focus'), alert('focus')])).toBe('2 focus sessions finished');
    expect(heading([alert('reminder'), alert('focus')])).toBe('2 things need you');
    expect(openWord([alert('followup')])).toBe('Open Waiting For');
    expect(openWord([alert('reminder'), alert('repeat')])).toBe('See all');
  });

  it('says what each row is when the kinds are mixed', () => {
    expect(rowDetail(alert('reminder'), true)).toEqual(['Reminder', '5:30 PM']);
    expect(rowDetail(alert('followup', { waitingOn: 'Airline support' }), true)).toEqual(['Follow up', 'Airline support']);
    expect(rowDetail(alert('repeat', { repeats: 'Repeats every day' }), false)).toEqual(['5:30 PM', 'Repeats every day']);
  });

  it('lists a row each, with Snooze all', () => {
    const html = renderToStaticMarkup(
      <PileCard alerts={[alert('reminder'), alert('reminder', { id: 'two', title: 'Call the bank' })]} act={none} />
    );
    expect(html).toContain('2 reminders are due');
    expect(html).toContain('Call the bank');
    expect(html).toContain('Snooze all 1 hour');
    expect(html).toContain('Open My Day');
  });

  it('puts the tags after the time, and does not show a snoozed row as ticked off', () => {
    const html = renderToStaticMarkup(
      <PileCard
        alerts={[
          alert('reminder', { place: 'Personal', tags: [{ name: 'errands' }] }),
          alert('reminder', { id: 'two', done: 'snoozed_1h' }),
        ]}
        act={none}
      />
    );
    expect(html).toContain('errands');
    expect(html).not.toContain('Personal');
    expect(html).toContain('data-done="snoozed"');
    expect(html).toContain('aria-pressed="false"');
    expect(html).not.toContain('data-done="completed"');
  });
});
