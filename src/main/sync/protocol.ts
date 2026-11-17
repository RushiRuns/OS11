/**
 * Numbers and names both devices must agree on (SYNC.md sections 8 and 9; Android `SyncFrame.kt`, `SyncProtocol`).
 */

/** The shape of the frames and the session. A different value on the other side refuses the session. */
export const PROTOCOL_VERSION = 1;

/**
 * Bumps only when synced fields, entities or merge groups change (src/main/sync/synced-fields.ts, merge-groups.ts).
 * A different value on the other side refuses the session ("Update OS11 on both devices").
 */
export const SYNC_SCHEMA_VERSION = 1;

export const MAX_BATCH_ITEMS = 200;
export const MAX_BATCH_BYTES = 256 * 1024;

/** A text frame over this is a broken or hostile peer (Android closes at 1,000,000 characters, SYNC.md section 9). */
export const MAX_FRAME_BYTES = 1024 * 1024;

export const DEFAULT_PORT = 7411;

/** The codes of an `error` frame (SYNC.md section 9), plus `bad_frame` for a frame that is not part of the protocol. */
export type ErrorCode =
  | 'otp_invalid'
  | 'otp_expired'
  | 'unknown_peer'
  | 'auth_required'
  | 'auth_failed'
  | 'version_mismatch'
  | 'bad_frame'
  /** The phone's clock is more than a day ahead: nothing of this batch was applied (SYNC.md section 4). */
  | 'clock_skew'
  /** The answer of a side that cannot send a full snapshot (a build from before it existed). */
  | 'resync_unsupported';

/** WebSocket close codes this server uses. */
export const CLOSE = {
  NORMAL: 1000,
  UNSUPPORTED: 1003,
  POLICY: 1008, // a refusal: the error frame says why
  TOO_BIG: 1009,
  INTERNAL: 1011,
  TRY_LATER: 1013,
} as const;

/** One text frame: a JSON object with a string `t`. Everything else about it is checked where it is used. */
export interface Frame {
  t: string;
  [field: string]: unknown;
}

/** Parses a text frame. Returns null for anything that is not a JSON object with a string `t`. */
export function parseFrame(text: string): Frame | null {
  let value: unknown;
  try {
    value = JSON.parse(text);
  } catch {
    return null;
  }
  if (typeof value !== 'object' || value === null || Array.isArray(value)) return null;
  const t = (value as { t?: unknown }).t;
  if (typeof t !== 'string' || t.length === 0) return null;
  return value as Frame;
}

export function errorFrame(code: ErrorCode, message: string): Frame {
  return { t: 'error', code, message };
}

/** What the sync server tells its owner about, never including a secret, a token, a nonce or an answer. */
export type SyncLogEvent =
  | { event: 'listening'; host: string; port: number }
  | { event: 'connection'; remote: string }
  | { event: 'paired'; deviceId: string; deviceName: string }
  | { event: 'authenticated'; deviceId: string }
  | { event: 'refused'; code: ErrorCode; deviceId?: string }
  | { event: 'session_end'; deviceId?: string }
  | { event: 'applied'; deviceId: string; applied: number; ignored: number; parked: number; rejected: number }
  | { event: 'note'; deviceId?: string; message: string }
  | { event: 'outbox_pruned'; deleted: number; prunedThrough: number }
  | { event: 'advertising'; name: string; port: number }
  | { event: 'advertise_failed'; message: string }
  | { event: 'tls_error'; message: string }
  | { event: 'error'; message: string };

export type SyncLogger = (event: SyncLogEvent) => void;
