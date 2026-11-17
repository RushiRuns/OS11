import { describe, it, expect } from 'vitest';
import { PairingToken, PAIRING_TOKEN_TTL_MS, MAX_WRONG_GUESSES } from '../../src/main/sync/pairing-token.js';

function tokenWithClock(options: { maxWrongGuesses?: number; onRotate?: () => void } = {}) {
  const time = { now: 1_000_000 };
  const token = new PairingToken({ now: () => time.now, ...options });
  return { token, time };
}

describe('The one-time pairing token (SYNC.md section 9)', () => {
  it('lasts five minutes', () => {
    expect(PAIRING_TOKEN_TTL_MS).toBe(5 * 60 * 1000);
    const { token, time } = tokenWithClock();
    expect(token.expiresAt).toBe(time.now + 5 * 60 * 1000);
  });

  it('is 16 URL-safe characters of randomness, and a new one each time', () => {
    const values = new Set(Array.from({ length: 30 }, () => tokenWithClock().token.value));
    expect(values.size).toBe(30);
    for (const v of values) expect(v).toMatch(/^[A-Za-z0-9_-]{16}$/);
  });

  it('is accepted once: using it replaces it, so the same QR code cannot pair a second phone', () => {
    const { token } = tokenWithClock();
    const value = token.value;
    expect(token.consume(value)).toBe('ok');
    expect(token.consume(value)).toBe('invalid');
    expect(token.value).not.toBe(value);
  });

  it('is accepted right up to its last moment', () => {
    const { token, time } = tokenWithClock();
    const value = token.value;
    time.now += PAIRING_TOKEN_TTL_MS;
    expect(token.consume(value)).toBe('ok');
  });

  it('is "expired", not "invalid", a moment after, so the phone can tell the user to show a new code', () => {
    const { token, time } = tokenWithClock();
    const value = token.value;
    time.now += PAIRING_TOKEN_TTL_MS + 1;
    expect(token.consume(value)).toBe('expired');
    expect(token.consume(value)).toBe('invalid'); // and an expired token is used up as well
  });

  it('is still called "expired" after the screen has already shown a new code', () => {
    const { token, time } = tokenWithClock();
    const old = token.value;
    time.now += PAIRING_TOKEN_TTL_MS + 1;
    const fresh = token.value; // the screen asks for the current code: a new one is made
    expect(fresh).not.toBe(old);
    expect(token.consume(old)).toBe('expired');
    expect(token.consume(fresh)).toBe('ok');
  });

  it('tells the screen whenever a new code is made', () => {
    let rotations = 0;
    const { token, time } = tokenWithClock({ onRotate: () => (rotations += 1) });
    token.consume(token.value); // used
    expect(rotations).toBe(1);
    time.now += PAIRING_TOKEN_TTL_MS + 1;
    void token.value; // ran out
    expect(rotations).toBe(2);
    token.rotate(); // the user asked for a new one
    expect(rotations).toBe(3);
  });

  it('stops working when the user asks for a new code', () => {
    const { token } = tokenWithClock();
    const old = token.value;
    token.rotate();
    expect(token.consume(old)).toBe('invalid');
  });

  it('is invalid for anything else, of any shape', () => {
    const { token } = tokenWithClock();
    for (const bad of ['', 'x', token.value + 'x', token.value.slice(1), 'A'.repeat(500), null, undefined, 7, {}, [token.value]]) {
      expect(token.consume(bad as never), String(bad)).toBe('invalid');
    }
  });

  it('is replaced after too many wrong guesses in a row, so guessing never gets far', () => {
    const { token } = tokenWithClock();
    const real = token.value;
    for (let i = 0; i < MAX_WRONG_GUESSES - 1; i++) expect(token.consume(`guess${i}`)).toBe('invalid');
    expect(token.value).toBe(real); // not yet
    token.consume('one more');
    expect(token.value).not.toBe(real);
    expect(token.consume(real)).toBe('invalid'); // the real one no longer works either
  });

  it('counts only a run of wrong guesses: a new code starts the count again', () => {
    const { token } = tokenWithClock({ maxWrongGuesses: 3 });
    token.consume('a');
    token.consume('b');
    token.rotate();
    token.consume('c');
    token.consume('d');
    const value = token.value;
    expect(token.consume(value)).toBe('ok');
  });
});
