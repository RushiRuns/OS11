/**
 * The numbers and the one binary frame of attachment file transfer (SYNC.md section 7, "Attachment blobs", and section 9).
 * Android has the same in `BlobFrames.kt`; both read the same text.
 */

/** One chunk of a file on the wire. */
export const BLOB_CHUNK_BYTES = 64 * 1024;
/** What the sender sends for one request before it waits for the next one: the flow control. */
export const BLOB_WINDOW_BYTES = 1024 * 1024;
/** The default of `sync_attachment_max_mb`: a larger file is not transferred. */
export const DEFAULT_MAX_BLOB_MB = 25;

/** First byte of a chunk frame. A binary frame that starts with anything else is ignored. */
export const CHUNK_MARKER = 0x01;

/** Ids of tasks and attachments that may become part of a path: letters, digits, `_` and `-`, up to 64. */
const SAFE_ID = /^[A-Za-z0-9_-]{1,64}$/;

export function isSafeBlobId(id: unknown): id is string {
  return typeof id === 'string' && SAFE_ID.test(id);
}

export const isBlobFrameType = (t: string): boolean => t === 'blob_request' || t === 'blob_offer' || t === 'blob_done';

/** `[A-Za-z0-9]{1,10}` after the last dot of a file name, lower case, with the dot; '' when there is none. */
export function safeExtension(filename: unknown): string {
  if (typeof filename !== 'string') return '';
  const match = /\.([A-Za-z0-9]{1,10})$/.exec(filename);
  return match ? `.${match[1].toLowerCase()}` : '';
}

export interface Chunk {
  attachmentId: string;
  offset: number;
  data: Buffer;
}

/** byte 0 = 0x01, byte 1 = n (id length), n id bytes, 8 bytes offset big-endian, then 1 to 65,536 bytes of data. */
export function encodeChunk(attachmentId: string, offset: number, data: Uint8Array): Buffer {
  const id = Buffer.from(attachmentId, 'utf8');
  const out = Buffer.alloc(2 + id.length + 8 + data.length);
  out[0] = CHUNK_MARKER;
  out[1] = id.length;
  id.copy(out, 2);
  out.writeBigUInt64BE(BigInt(offset), 2 + id.length);
  Buffer.from(data.buffer, data.byteOffset, data.byteLength).copy(out, 2 + id.length + 8);
  return out;
}

/** The chunk in a binary frame, or null for anything that is not a well-formed chunk (it is ignored). */
export function decodeChunk(frame: Buffer): Chunk | null {
  if (frame.length < 2 + 1 + 8 + 1 || frame[0] !== CHUNK_MARKER) return null;
  const n = frame[1];
  if (n < 1 || frame.length < 2 + n + 8 + 1) return null;
  const attachmentId = frame.toString('utf8', 2, 2 + n);
  if (!isSafeBlobId(attachmentId)) return null;
  const offset = frame.readBigUInt64BE(2 + n);
  if (offset > BigInt(Number.MAX_SAFE_INTEGER)) return null;
  const data = frame.subarray(2 + n + 8);
  if (data.length < 1 || data.length > BLOB_CHUNK_BYTES) return null;
  return { attachmentId, offset: Number(offset), data };
}
