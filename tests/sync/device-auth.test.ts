import { describe, it, expect } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import { mac, verify, isHex, newNonce, newSecret } from '../../src/main/sync/device-auth.js';

/**
 * `vectors/auth_vectors.json` is a byte-for-byte copy of the Android repository's
 * `domain/src/test/resources/vectors/sync/auth_vectors.json` (never edit it here): the phone and the desktop must both
 * produce these answers.
 */
interface AuthVector {
  id: string;
  secretHex: string;
  nonceHex: string;
  deviceId: string;
  macHex: string;
}
const vectors = (JSON.parse(fs.readFileSync(path.resolve(__dirname, 'vectors/auth_vectors.json'), 'utf8')) as { cases: AuthVector[] }).cases;

describe('Shared vectors: challenge-response (auth_vectors.json)', () => {
  it('has the cases of the contract', () => {
    expect(vectors.length).toBeGreaterThanOrEqual(5);
  });

  for (const v of vectors) {
    it(`${v.id}: gives the same answer as the phone, and accepts it`, () => {
      expect(mac(v.secretHex, v.nonceHex, v.deviceId)).toBe(v.macHex);
      expect(verify(v.secretHex, v.nonceHex, v.deviceId, v.macHex)).toBe(true);
    });

    it(`${v.id}: accepts the answer in upper case (as the phone does) but nothing near it`, () => {
      expect(verify(v.secretHex, v.nonceHex, v.deviceId, v.macHex.toUpperCase())).toBe(true);
      const flipped = (v.macHex[0] === '0' ? '1' : '0') + v.macHex.slice(1);
      expect(verify(v.secretHex, v.nonceHex, v.deviceId, flipped)).toBe(false);
      expect(verify(v.secretHex, v.nonceHex, v.deviceId, v.macHex.slice(0, -2))).toBe(false);
      expect(verify(v.secretHex, v.nonceHex, v.deviceId, v.macHex + '00')).toBe(false);
      expect(verify(v.secretHex, v.nonceHex, v.deviceId + 'x', v.macHex)).toBe(false);
    });
  }
});

describe('Challenge-response rules (SYNC.md section 9)', () => {
  const secret = '7f'.repeat(32);
  const nonce = 'deadbeef';

  it('depends on the secret, the nonce and the phone device id, each', () => {
    const base = mac(secret, nonce, 'dev');
    expect(mac('7e'.repeat(32), nonce, 'dev')).not.toBe(base);
    expect(mac(secret, 'deadbeee', 'dev')).not.toBe(base);
    expect(mac(secret, nonce, 'dev2')).not.toBe(base);
  });

  it('is 64 lower-case hex characters', () => {
    expect(mac(secret, nonce, 'dev')).toMatch(/^[0-9a-f]{64}$/);
  });

  it('treats a malformed answer, nonce or secret as wrong, never as an error', () => {
    const good = mac(secret, nonce, 'dev');
    for (const bad of ['', 'zz', 'abc', good.slice(0, 63), `${good}0`, null, undefined, 42, {}]) {
      expect(verify(secret, nonce, 'dev', bad), String(bad)).toBe(false);
    }
    expect(verify(secret, 'not hex', 'dev', good)).toBe(false);
    expect(verify(secret, '', 'dev', good)).toBe(false);
    expect(verify('not hex', nonce, 'dev', good)).toBe(false);
    expect(verify('', nonce, 'dev', good)).toBe(false);
  });

  it('refuses to make an answer from malformed input (that is a bug, not a stranger)', () => {
    expect(() => mac('xyz', nonce, 'dev')).toThrow();
    expect(() => mac(secret, 'xyz', 'dev')).toThrow();
  });

  it('knows hex when it sees it', () => {
    expect(isHex('00ff')).toBe(true);
    expect(isHex('00FF')).toBe(true);
    expect(isHex('')).toBe(false);
    expect(isHex('abc')).toBe(false);
    expect(isHex('xy')).toBe(false);
    expect(isHex(5)).toBe(false);
  });

  it('makes 32 random bytes as 64 hex characters for a nonce and for a secret, never twice the same', () => {
    const nonces = new Set(Array.from({ length: 50 }, newNonce));
    const secrets = new Set(Array.from({ length: 50 }, newSecret));
    expect(nonces.size).toBe(50);
    expect(secrets.size).toBe(50);
    for (const v of [...nonces, ...secrets]) expect(v).toMatch(/^[0-9a-f]{64}$/);
  });
});
