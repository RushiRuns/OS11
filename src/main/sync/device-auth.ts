import crypto from 'node:crypto';

/**
 * The challenge-response of SYNC.md section 9, identical to the Android `DeviceAuth.kt`. After pairing the secret never
 * travels again: the server sends a fresh random nonce and the phone answers
 * `HMAC-SHA256(device_secret, nonce_bytes || utf8(phone_device_id))`. Nonce, secret and answer are lowercase hex on the
 * wire. `tests/sync/vectors/auth_vectors.json` (a copy of the Android file) holds cases both sides must pass.
 */

export const SECRET_BYTES = 32;
export const NONCE_BYTES = 32;

/** True for a non-empty, even-length string of hex digits (either case). */
export function isHex(text: unknown): text is string {
  return typeof text === 'string' && text.length > 0 && text.length % 2 === 0 && /^[0-9a-fA-F]+$/.test(text);
}

/** The answer to a challenge, as lowercase hex. A malformed secret or nonce is a programming error and throws. */
export function mac(secretHex: string, nonceHex: string, clientDeviceId: string): string {
  if (!isHex(secretHex)) throw new Error('The device secret is not hex');
  if (!isHex(nonceHex)) throw new Error('The nonce is not hex');
  return crypto
    .createHmac('sha256', Buffer.from(secretHex, 'hex'))
    .update(Buffer.from(nonceHex, 'hex'))
    .update(Buffer.from(clientDeviceId, 'utf8'))
    .digest('hex');
}

/**
 * True when `answerHex` is the right answer. Compares in constant time. A malformed secret, nonce or answer is simply
 * wrong (never an exception): this runs on whatever a stranger on the Wi-Fi sends. An upper-case answer is accepted, as
 * on Android.
 */
export function verify(secretHex: string, nonceHex: string, clientDeviceId: string, answerHex: unknown): boolean {
  if (!isHex(secretHex) || !isHex(nonceHex) || !isHex(answerHex)) return false;
  const expected = Buffer.from(mac(secretHex, nonceHex, clientDeviceId), 'hex');
  const given = Buffer.from(answerHex, 'hex');
  return given.length === expected.length && crypto.timingSafeEqual(given, expected);
}

/** A fresh nonce for one connection: 32 random bytes as 64 hex characters. */
export function newNonce(): string {
  return crypto.randomBytes(NONCE_BYTES).toString('hex');
}

/** A new device secret: 32 random bytes as 64 hex characters. */
export function newSecret(): string {
  return crypto.randomBytes(SECRET_BYTES).toString('hex');
}
