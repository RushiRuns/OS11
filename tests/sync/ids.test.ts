import { describe, it, expect } from 'vitest';
import crypto from 'node:crypto';
import {
  OS11_NAMESPACE,
  DEFAULT_WORKSPACE_ID,
  DEFAULT_AREA_ID,
  recurringOccurrenceId,
} from '../../src/main/sync/ids.js';

/**
 * RFC 4122 section 4.3, written out the way the Android app does it (`DeterministicIds.uuidv5`): SHA-1 over the 16
 * namespace bytes and the UTF-8 name, then the version and variant bits. Independent of the `uuid` package, so the
 * tests below catch a difference between the two.
 */
function referenceUuidV5(namespace: string, name: string): string {
  const ns = Buffer.from(namespace.replace(/-/g, ''), 'hex');
  const raw = crypto.createHash('sha1').update(ns).update(Buffer.from(name, 'utf8')).digest().subarray(0, 16);
  raw[6] = (raw[6] & 0x0f) | 0x50;
  raw[8] = (raw[8] & 0x3f) | 0x80;
  const hex = raw.toString('hex');
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20, 32)}`;
}

describe('Sync ids: constants shared with the Android app', () => {
  it('uses the namespace and the two default ids that the Android app uses', () => {
    expect(OS11_NAMESPACE).toBe('6ba7b810-9dad-11d1-80b4-00c04fd430c8');
    expect(DEFAULT_WORKSPACE_ID).toBe('ws_default');
    expect(DEFAULT_AREA_ID).toBe('area_default');
  });
});

describe('Sync ids: recurringOccurrenceId', () => {
  it('matches the reference algorithm and a published UUIDv5 vector', () => {
    // Published example (Python docs): uuid5(NAMESPACE_DNS, 'python.org').
    expect(referenceUuidV5(OS11_NAMESPACE, 'python.org')).toBe('886313e1-3b8a-5372-9b90-0c9aee199e5d');

    for (const [task, date] of [
      ['task-1', '2026-10-15'],
      ['task-123', '2026-10-15'],
      ['task-123', '2026-10-16'],
      ['0f3c8a52-7d41-4b0e-9a55-2d7c1e8b6a90', '2027-02-28'],
      ['tâche-ünïcode-任务', '2026-12-31'],
    ] as const) {
      expect(recurringOccurrenceId(task, date), `${task} ${date}`).toBe(
        referenceUuidV5(OS11_NAMESPACE, `occurrence:${task}:${date}`)
      );
    }
  });

  it('gives fixed ids for known inputs', () => {
    // Literal values, so a change to the algorithm cannot hide behind the reference function above. They were computed
    // with this repository's reference function, NOT run through the Android code: compare them with the Android app's
    // DeterministicIds.recurringOccurrenceId before the first real sync (the inputs are the Android tests' own).
    expect(recurringOccurrenceId('task-1', '2026-10-15')).toBe('d0304c89-b0b5-5536-b961-79bba384c4df');
    expect(recurringOccurrenceId('task-123', '2026-10-15')).toBe('95336a29-9362-55ab-a151-900c8a0ac660');
    expect(recurringOccurrenceId('task-rec', '2026-10-12')).toBe('1a1b854f-29ca-53c3-93d5-4153f42a8133');
  });

  it('is a version 5, variant 1 UUID', () => {
    expect(recurringOccurrenceId('task-1', '2026-10-15')).toMatch(
      /^[0-9a-f]{8}-[0-9a-f]{4}-5[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/
    );
  });

  it('is the same every time for the same task and date, and different for another task or date', () => {
    const a = recurringOccurrenceId('task-100', '2026-10-25');
    expect(recurringOccurrenceId('task-100', '2026-10-25')).toBe(a);
    expect(recurringOccurrenceId('task-100', '2026-10-26')).not.toBe(a);
    expect(recurringOccurrenceId('task-101', '2026-10-25')).not.toBe(a);
  });

  it('refuses an empty task id or a date that is not YYYY-MM-DD, instead of making a different id on each device', () => {
    expect(() => recurringOccurrenceId('', '2026-10-15')).toThrow(/id of the completed task/);
    expect(() => recurringOccurrenceId('task-1', '2026-10-15T09:00:00.000Z')).toThrow(/YYYY-MM-DD/);
    expect(() => recurringOccurrenceId('task-1', '15/10/2026')).toThrow(/YYYY-MM-DD/);
    expect(() => recurringOccurrenceId('task-1', '')).toThrow(/YYYY-MM-DD/);
  });
});
