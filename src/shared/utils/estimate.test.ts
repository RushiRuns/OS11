import { describe, it, expect } from 'vitest';
import { formatEstimate, parseEstimate, sumEstimates, MAX_ESTIMATE_MINUTES } from './estimate.js';

describe('formatEstimate', () => {
  it('writes minutes, hours, and both', () => {
    expect(formatEstimate(45)).toBe('45m');
    expect(formatEstimate(60)).toBe('1h');
    expect(formatEstimate(90)).toBe('1h 30m');
    expect(formatEstimate(125)).toBe('2h 5m');
  });

  it('writes nothing for no estimate', () => {
    expect(formatEstimate(null)).toBe('');
    expect(formatEstimate(undefined)).toBe('');
    expect(formatEstimate(0)).toBe('');
  });
});

describe('parseEstimate', () => {
  it('reads a bare number as minutes', () => {
    expect(parseEstimate('90')).toBe(90);
    expect(parseEstimate(' 15 ')).toBe(15);
  });

  it('reads minutes and hours with units', () => {
    expect(parseEstimate('45m')).toBe(45);
    expect(parseEstimate('45 min')).toBe(45);
    expect(parseEstimate('1h')).toBe(60);
    expect(parseEstimate('2 hours')).toBe(120);
    expect(parseEstimate('1h 30m')).toBe(90);
    expect(parseEstimate('1h30m')).toBe(90);
    expect(parseEstimate('1.5h')).toBe(90);
    expect(parseEstimate('1,5h')).toBe(90);
  });

  it('reads a clock-style 1:30', () => {
    expect(parseEstimate('1:30')).toBe(90);
  });

  it('is not case sensitive', () => {
    expect(parseEstimate('1H 15M')).toBe(75);
  });

  it('refuses what it cannot read, zero, and more than a day', () => {
    expect(parseEstimate('')).toBeNull();
    expect(parseEstimate('abc')).toBeNull();
    expect(parseEstimate('0')).toBeNull();
    expect(parseEstimate('-5')).toBeNull();
    expect(parseEstimate('h')).toBeNull();
    expect(parseEstimate(String(MAX_ESTIMATE_MINUTES + 1))).toBeNull();
    expect(parseEstimate(String(MAX_ESTIMATE_MINUTES))).toBe(MAX_ESTIMATE_MINUTES);
  });
});

describe('sumEstimates', () => {
  it('adds the estimates and ignores tasks without one', () => {
    expect(sumEstimates([{ estimated_minutes: 30 }, { estimated_minutes: null }, {}, { estimated_minutes: 45 }])).toBe(75);
    expect(sumEstimates([])).toBe(0);
  });
});
