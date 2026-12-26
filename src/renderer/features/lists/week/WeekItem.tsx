import React, { useLayoutEffect, useRef, useState } from 'react';
import type { Task } from '@shared/types/task.js';
import { Checkbox } from '../../../components/Checkbox/Checkbox.js';
import { CardGlyph } from '../../tasks/card-glyphs.js';
import { openRepeatTaskMenu } from '../../tasks/RepeatTaskMenu.js';
import { timeRange } from './weekLayout.js';
import styles from './PlannedWeek.module.css';

/** The height of an hour at its smallest, as `--week-hour-height` has it */
const HOUR_PIXELS = 64;
const PRIORITY_NAMES = ['', 'Low', 'Medium', 'High', 'Critical'];

export const percentOfDay = (minutes: number): string => `${(minutes / 1440) * 100}%`;

export interface WeekItemProps {
  task: Task;
  colour?: string;
  /** Said after the title to a screen reader: the day, and the time */
  describe: string;
  selected: boolean;
  dragging: boolean;
  onOpen: (task: Task) => void;
  onToggle: (task: Task) => void;
  onPointerDown: (event: React.PointerEvent<HTMLElement>, task: Task) => void;
}

const fill = (colour?: string): React.CSSProperties =>
  (colour ? { '--week-fill': colour } : {}) as React.CSSProperties;

function itemProps(
  { task, describe, onOpen, onPointerDown }: WeekItemProps
): React.HTMLAttributes<HTMLDivElement> & Record<string, unknown> {
  return {
    role: 'button',
    tabIndex: 0,
    title: task.title,
    'aria-label': `${task.title}, ${describe}`,
    'data-priority': task.priority,
    onPointerDown: (event: React.PointerEvent<HTMLElement>) => onPointerDown(event, task),
    onClick: () => onOpen(task),
    onContextMenu: (event: React.MouseEvent) => openRepeatTaskMenu(event, task),
    onKeyDown: (event: React.KeyboardEvent) => {
      // Keys pressed on the checkbox inside stay its own
      if (event.target !== event.currentTarget) return;
      if (event.key !== 'Enter' && event.key !== ' ') return;
      event.preventDefault();
      onOpen(task);
    },
  };
}

function classes(base: string, { task, selected, dragging }: WeekItemProps): string {
  return [
    base,
    task.is_completed === 1 ? styles.done : '',
    selected ? styles.selected : '',
    dragging ? styles.dragging : '',
  ]
    .filter(Boolean)
    .join(' ');
}

function Check({ task, onToggle }: WeekItemProps): React.ReactElement {
  return (
    <span className={styles.check}>
      <Checkbox
        shape="circle"
        size={14}
        checked={task.is_completed === 1}
        onChange={() => onToggle(task)}
        ariaLabel={`Complete ${task.title}`}
      />
    </span>
  );
}

function Repeat({ task }: { task: Task }): React.ReactElement | null {
  return task.recurrence_rule ? (
    <CardGlyph name="repeat" className={styles.repeat} title="Repeats" />
  ) : null;
}

function Flag({ task }: { task: Task }): React.ReactElement | null {
  return task.priority ? (
    <CardGlyph
      name="flag"
      className={styles.flag}
      title={`${PRIORITY_NAMES[task.priority] ?? ''} priority`}
    />
  ) : null;
}

/** A task with a day and no time, in the all-day row or the overdue strip */
export function WeekChip(props: WeekItemProps & { when?: string }): React.ReactElement {
  const { task, colour, when } = props;
  return (
    <div {...itemProps(props)} className={classes(styles.chip, props)} style={fill(colour)}>
      <Check {...props} />
      <span className={styles.chipTitle}>{task.title}</span>
      <Repeat task={task} />
      <Flag task={task} />
      {when && <span className={styles.when}>{when}</span>}
    </div>
  );
}

export interface BlockPlace {
  start: number;
  length: number;
  column: number;
  columns: number;
}

export function blockStyle({ start, length, column, columns }: BlockPlace): React.CSSProperties {
  const height = Math.max(16, (length / 60) * HOUR_PIXELS - 2);
  const short = height < 40;
  return {
    top: `calc(${percentOfDay(start)} + 1px)`,
    height: `calc(${percentOfDay(Math.min(length, 1440 - start))} - 2px)`,
    left: `calc(${(100 / columns) * column}% + 2px)`,
    width: `calc(${100 / columns}% - 4px)`,
    '--week-lines': short ? 1 : Math.max(1, Math.floor((height - 20) / 16)),
    '--week-lines-narrow': short ? 1 : Math.max(1, Math.floor((height - 6) / 15)),
  } as React.CSSProperties;
}

/** A task with a time, as tall as it takes */
export function WeekBlock(props: WeekItemProps & { place: BlockPlace }): React.ReactElement {
  const { task, colour, place } = props;
  const height = (place.length / 60) * HOUR_PIXELS - 2;
  const size = [height < 40 ? styles.short : '', height < 24 ? styles.tiny : ''].join(' ');

  return (
    <div
      {...itemProps(props)}
      className={`${classes(styles.block, props)} ${size}`}
      style={{ ...blockStyle(place), ...fill(colour) }}
      data-block
    >
      <Check {...props} />
      <span className={styles.text}>
        <span className={styles.name}>
          {task.title}
          <Repeat task={task} />
        </span>
        {height >= 40 && (
          <span className={styles.time}>{timeRange(place.start, place.start + place.length)}</span>
        )}
      </span>
      <Flag task={task} />
      <span className={styles.grip} data-grip aria-hidden="true" />
    </div>
  );
}

/** The name of a task being added: Enter or leaving saves it, Escape or nothing typed does not */
export function DraftName({
  onSave,
  onCancel,
}: {
  onSave: (title: string) => void;
  onCancel: () => void;
}): React.ReactElement {
  const [value, setValue] = useState('');
  const inputRef = useRef<HTMLInputElement>(null);
  const done = useRef(false);

  useLayoutEffect(() => {
    inputRef.current?.focus({ preventScroll: true });
  }, []);

  const finish = (title: string): void => {
    if (done.current) return;
    done.current = true;
    if (title.trim()) onSave(title.trim());
    else onCancel();
  };

  return (
    <input
      ref={inputRef}
      className={styles.input}
      placeholder="New task"
      aria-label="New task name"
      value={value}
      onChange={(event) => setValue(event.target.value)}
      onBlur={() => finish(value)}
      onKeyDown={(event) => {
        if (event.key !== 'Enter' && event.key !== 'Escape') return;
        // Escape here must not also close the details panel
        event.stopPropagation();
        finish(event.key === 'Enter' ? value : '');
      }}
    />
  );
}
