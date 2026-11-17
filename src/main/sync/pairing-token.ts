import crypto from 'node:crypto';

/**
 * The one-time pairing token that the QR code carries (SYNC.md section 9, "Pairing (QR)"): single use, valid for five
 * minutes. Whoever can see the QR code while it is shown can pair a phone, so the token is short-lived, used once, and
 * replaced by a new one the moment it is used, runs out, or is being guessed.
 */

export const PAIRING_TOKEN_TTL_MS = 5 * 60 * 1000;
/** After this many wrong guesses in a row the token is replaced: guessing a 96-bit token is hopeless, but there is no reason to allow it. */
export const MAX_WRONG_GUESSES = 10;

export type PairingVerdict = 'ok' | 'invalid' | 'expired';

export interface PairingTokenOptions {
  now?: () => number;
  ttlMs?: number;
  maxWrongGuesses?: number;
  /** Called whenever a new token replaces the old one, so the screen can show a new QR code. */
  onRotate?: (token: PairingToken) => void;
}

function sameText(a: string, b: string): boolean {
  const left = Buffer.from(a, 'utf8');
  const right = Buffer.from(b, 'utf8');
  return left.length === right.length && crypto.timingSafeEqual(left, right);
}

export class PairingToken {
  private readonly now: () => number;
  private readonly ttlMs: number;
  private readonly maxWrongGuesses: number;
  private readonly onRotate?: (token: PairingToken) => void;
  private current = '';
  private expiry = 0;
  private wrongGuesses = 0;
  /** The last token that simply ran out: still answered with "expired", not "invalid", so the phone can say so. */
  private lapsed: string | null = null;

  constructor(options: PairingTokenOptions = {}) {
    this.now = options.now ?? Date.now;
    this.ttlMs = options.ttlMs ?? PAIRING_TOKEN_TTL_MS;
    this.maxWrongGuesses = options.maxWrongGuesses ?? MAX_WRONG_GUESSES;
    this.onRotate = options.onRotate;
    this.issue();
  }

  /** The token to put in the QR code now. A token that has run out is replaced first. */
  get value(): string {
    this.replaceIfLapsed();
    return this.current;
  }

  /** When the token in `value` stops working, in ms since 1970. */
  get expiresAt(): number {
    this.replaceIfLapsed();
    return this.expiry;
  }

  /** A new token now (for example when the user asks for a new QR code). The old one stops working at once. */
  rotate(): void {
    this.lapsed = null;
    this.issue();
    this.onRotate?.(this);
  }

  /** Checks a token a phone sent. A correct token works once, whatever the answer: it is replaced either way. */
  consume(candidate: unknown): PairingVerdict {
    if (typeof candidate !== 'string' || candidate.length === 0 || candidate.length > 200) return this.wrongGuess();

    if (sameText(candidate, this.current)) {
      const late = this.now() > this.expiry;
      this.rotate();
      return late ? 'expired' : 'ok';
    }
    if (this.lapsed !== null && sameText(candidate, this.lapsed)) return 'expired';
    return this.wrongGuess();
  }

  private wrongGuess(): PairingVerdict {
    this.wrongGuesses += 1;
    if (this.wrongGuesses >= this.maxWrongGuesses) this.rotate();
    return 'invalid';
  }

  private replaceIfLapsed(): void {
    if (this.now() > this.expiry) {
      const old = this.current;
      this.issue();
      this.lapsed = old;
      this.onRotate?.(this);
    }
  }

  private issue(): void {
    this.current = crypto.randomBytes(12).toString('base64url');
    this.expiry = this.now() + this.ttlMs;
    this.wrongGuesses = 0;
  }
}
