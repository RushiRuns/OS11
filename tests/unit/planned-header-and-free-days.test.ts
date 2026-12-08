import { describe, it, expect } from 'vitest';
import fs from 'fs';
import path from 'path';
import { schedulerCollisionDetection } from '../../src/renderer/features/lists/scheduler/schedulerCollision.js';
import { withEmptyDays } from '../../src/renderer/features/lists/withEmptyDays.js';
import type { PlannedGroup } from '../../src/renderer/hooks/usePlannedGroups.js';

const read = (file: string) =>
  fs.readFileSync(path.resolve(__dirname, '../..', file), 'utf-8').replace(/\r\n/g, '\n');
const lists = 'src/renderer/features/lists';

const group = (kind: PlannedGroup['kind'], dateISO?: string): PlannedGroup => ({
  key: kind,
  kind,
  label: kind,
  dateISO,
  taskIds: ['a'],
});

describe('The Planned screen (plan 52)', () => {
  // Wednesday 18 November 2026: the week ends on Sunday the 22nd
  const today = '2026-11-18';

  it('adds the free days from today to the end of the week, in order', () => {
    const groups = withEmptyDays(
      [
        group('overdue', '2026-11-16'),
        group('this-week', '2026-11-20'),
        group('next-week'),
      ],
      today
    );
    expect(groups.map((g) => g.dateISO ?? g.kind)).toEqual([
      '2026-11-16',
      '2026-11-18',
      '2026-11-19',
      '2026-11-20',
      '2026-11-21',
      '2026-11-22',
      'next-week',
    ]);
    expect(groups[1]).toMatchObject({ kind: 'today', taskIds: [], targetDropDateISO: today });
    expect(groups[2].kind).toBe('tomorrow');
    expect(groups[3].taskIds).toEqual(['a']);
    expect(groups[4]).toMatchObject({ key: 'this-week:2026-11-21', taskIds: [] });
  });

  it('shows tomorrow even when it starts a new week', () => {
    const groups = withEmptyDays([group('next-week')], '2026-11-22');
    expect(groups.map((g) => g.dateISO ?? g.kind)).toEqual(['2026-11-22', '2026-11-23', 'next-week']);
  });

  it('adds nothing when nothing is planned', () => {
    expect(withEmptyDays([], today)).toEqual([]);
  });

  it('opens the calendar from the header, and remembers it', () => {
    const view = read(`${lists}/PlannedView.tsx`);
    expect(view).toContain('state.visibleMap?.[CALENDAR_ID] ?? false');
    expect(view).toContain('disabled={isDetailOpen}');
    expect(view).toContain('{isCalendarOpen && (');
  });

  it('takes colours and sizes from tokens that exist', () => {
    const tokens = read('src/renderer/styles/tokens.css');
    for (const file of ['PlannedView.module.css', 'PlannedDateGroup.module.css']) {
      for (const [, name] of read(`${lists}/${file}`).matchAll(/var\((--[a-z0-9-]+)\)/g)) {
        expect(tokens, `${file} ${name}`).toContain(`${name}:`);
      }
    }
  });
});

describe('Dropping a task on Planned (plan 52)', () => {
  const box = (left: number, top: number, width: number, height: number) => ({
    left,
    top,
    width,
    height,
    right: left + width,
    bottom: top + height,
  });
  const target = (id: string) => ({ id, data: { current: { type: 'planned-group' } } });

  it('picks the day on the line the pointer is on, not a nearer centre on another line', () => {
    // A free day's row-wide box, and the next day's number in the left margin, below it
    const rects = new Map([
      ['free-day', box(382, 458, 920, 35)],
      ['next-day-number', box(282, 513, 96, 44)],
    ]);
    const [hit] = schedulerCollisionDetection({
      active: { id: 'task', data: { current: {} } },
      collisionRect: box(190, 450, 420, 40),
      droppableContainers: [target('free-day'), target('next-day-number')],
      droppableRects: rects,
      pointerCoordinates: { x: 400, y: 485 },
    } as never);
    expect(hit.id).toBe('free-day');
  });
});
