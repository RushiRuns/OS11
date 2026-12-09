import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { renderToStaticMarkup } from 'react-dom/server';
import { parseTime, formatTime, HALF_HOURS } from '../../src/renderer/components/TimeField/timeText.js';
import { DateField, formatDateField } from '../../src/renderer/components/DateField/DateField.js';
import { TimeField } from '../../src/renderer/components/TimeField/TimeField.js';
import { DatePicker } from '../../src/renderer/components/DatePicker/DatePicker.js';

const read = (path: string) => readFileSync(resolve(__dirname, '../../src/renderer', path), 'utf-8');

describe('A typed time', () => {
  it.each([
    ['9', '09:00'],
    ['930', '09:30'],
    ['9:15 PM', '21:15'],
    ['17:30', '17:30'],
    ['12am', '00:00'],
    ['12 p.m.', '12:00'],
  ])('reads "%s" as %s', (text, time) => {
    expect(parseTime(text)).toBe(time);
  });

  it.each(['', 'soon', '24:00', '9:75', '13pm', '0am'])('does not accept "%s"', (text) => {
    expect(parseTime(text)).toBeNull();
  });

  it('is shown in the 12-hour way, with or without seconds', () => {
    expect(formatTime('00:00')).toBe('12:00 AM');
    expect(formatTime('15:30:00')).toBe('3:30 PM');
    expect(HALF_HOURS).toHaveLength(48);
  });
});

describe("The app's own date and time boxes", () => {
  it('read like "18 Nov 2026" and "9:00 AM"', () => {
    expect(formatDateField('2026-11-18')).toBe('18 Nov 2026');
    expect(renderToStaticMarkup(<DateField value="2026-11-18" label="Reminder date" onChange={() => {}} />))
      .toContain('aria-label="Reminder date: 18 Nov 2026"');
    expect(renderToStaticMarkup(<DateField value="" label="Follow-up date" onChange={() => {}} />))
      .toContain('>No date<');
    expect(renderToStaticMarkup(<TimeField value="09:00" label="Reminder time" onChange={() => {}} />))
      .toContain('>9:00 AM<');
  });

  it("replace the Windows ones in the reminder and follow-up boxes", () => {
    for (const file of ['features/tasks/DetailPanel.tsx', 'features/gtd/WaitingPopover.tsx']) {
      expect(read(file)).not.toMatch(/type="(date|time)"/);
    }
  });

  it('use only values from tokens.css', () => {
    const tokens = read('styles/tokens.css');
    for (const name of read('components/TimeField/TimeField.module.css').match(/var\(--[a-z0-9-]+/g)!) {
      expect(tokens, name).toContain(`${name.slice(4)}:`);
    }
  });
});

describe('The date pop-up', () => {
  const html = renderToStaticMarkup(
    <DatePicker initialDate="2026-11-18" initialTime="15:30:00" initialAllDay={false} hideQuickDays onSelect={() => {}} onClose={() => {}} />
  );

  it("can leave out the three days, as it does from a task's menu", () => {
    expect(html).not.toContain('>Tomorrow<');
    expect(read('features/tasks/TaskContextMenu.tsx')).toContain('hideQuickDays');
  });

  it('shows the time on a line instead of a tick box', () => {
    expect(html).toContain('>3:30 PM<');
    expect(html).not.toContain('type="checkbox"');
  });
});

describe("A task's menu and the Move menu", () => {
  it('fill every priority flag but "none"', () => {
    expect(read('features/tasks/TaskContextMenu.tsx')).toContain('filled={p.val !== 0}');
  });

  it('offer Waiting for, Anytime and Someday for several tasks', () => {
    const bar = read('features/tasks/BulkActionBar.tsx');
    for (const text of ['>Waiting for...<', '>Anytime<', '>Someday<']) {
      expect(bar).toContain(text);
    }
  });
});
