import { BLOB_CHUNK_BYTES, BLOB_WINDOW_BYTES, decodeChunk, encodeChunk, isSafeBlobId, type Chunk } from './blob-protocol.js';
import type { BlobStore } from './blob-store.js';
import type { Frame } from './protocol.js';

/**
 * Attachment files over the sync connection, one connection at a time (SYNC.md section 7, "Attachment blobs"). Frames in,
 * frames out, no clock and no socket, like the session next to it. Both roles live here: this computer asks for the
 * files it is missing (`blob_request`), and answers the phone's requests.
 *
 * Asking: one download at a time, started when the session has nothing else to say (`ready`). The first request gives the
 * offset to start from (the length of what an interrupted transfer left). The answer is an offer (size, SHA-256 of the
 * whole file, and how many bytes follow), then the bytes in chunks. After each window of at most 1 MiB the next request
 * goes out; after the last chunk the sender says `blob_done` and the file is checked and moved into place.
 *
 * Answering: stateless. A request is answered with an offer and one window of chunks; the file is read from disk each time.
 */

export type Outgoing = Frame | Buffer;

export interface BlobEngineOptions {
  store: BlobStore;
  /** True when the changes of both sides are exchanged and the session has nothing else to send. */
  ready: () => boolean;
  /** A file arrived and was checked. */
  onReceived?: (attachmentId: string) => void;
  /** Something worth a line in the log (a check that failed, a file the phone does not have). */
  note?: (message: string) => void;
  windowBytes?: number;
  chunkBytes?: number;
}

interface Active {
  id: string;
  /** Bytes on disk, which is also where the next chunk must start. */
  received: number;
  /** Set by the offer. */
  sizeBytes: number | null;
  sha256: string | null;
  /** Where the current window ends. */
  windowEnd: number;
  /** True once the offer for the current request has arrived. */
  offered: boolean;
  progressed: boolean;
}

const MAX_ATTEMPTS = 3;
const SHA256 = /^[0-9a-f]{64}$/;
const isCount = (n: unknown): n is number => typeof n === 'number' && Number.isSafeInteger(n) && n >= 0;

export class BlobEngine {
  private active: Active | null = null;
  /** Failures per attachment on this connection; one that failed 3 times is left until the next connection. */
  private readonly attempts = new Map<string, number>();
  private readonly window: number;
  private readonly chunk: number;

  constructor(private readonly options: BlobEngineOptions) {
    this.window = options.windowBytes ?? BLOB_WINDOW_BYTES;
    this.chunk = options.chunkBytes ?? BLOB_CHUNK_BYTES;
  }

  private skipped(): Set<string> {
    return new Set([...this.attempts].filter(([, n]) => n >= MAX_ATTEMPTS).map(([id]) => id));
  }

  /** True when nothing is being downloaded and nothing is waiting to be. */
  isIdle(): boolean {
    return this.active === null && this.options.store.wanted(this.skipped()) === null;
  }

  /** Starts the next download if none is running and the session is ready for it. */
  poll(): Outgoing[] {
    if (this.active !== null || !this.options.ready()) return [];
    const next = this.options.store.wanted(this.skipped());
    if (next === null) return [];
    const received = this.options.store.partialLength(next.id);
    this.active = { id: next.id, received, sizeBytes: null, sha256: null, windowEnd: received, offered: false, progressed: true };
    return [{ t: 'blob_request', attachmentId: next.id, offset: received }];
  }

  /** Called by the timer: asks again if the download made no progress since the last call. */
  retry(): Outgoing[] {
    const a = this.active;
    if (a === null) return this.poll();
    if (a.progressed) {
      a.progressed = false;
      return [];
    }
    a.offered = false;
    return [{ t: 'blob_request', attachmentId: a.id, offset: a.received }];
  }

  receive(frame: Frame): Outgoing[] {
    switch (frame.t) {
      case 'blob_request':
        return this.onRequest(frame);
      case 'blob_offer':
        return this.onOffer(frame);
      case 'blob_done':
        return this.onDone(frame);
      default:
        return [];
    }
  }

  /** A binary frame. One that is not a well-formed chunk of the running download is ignored. */
  receiveChunk(data: Buffer): Outgoing[] {
    const chunk = decodeChunk(data);
    return chunk === null ? [] : this.onChunk(chunk);
  }

  // --- answering ---------------------------------------------------------------------------------------------------

  private onRequest(frame: Frame): Outgoing[] {
    const id = frame.attachmentId;
    if (!isSafeBlobId(id)) return [];
    const offer = (status: 'missing' | 'too_large'): Frame => ({ t: 'blob_offer', attachmentId: id, status, sizeBytes: 0, sha256: '', offset: 0, length: 0 });
    const store = this.options.store;
    try {
      const info = store.describe(id);
      if (info.status !== 'ok') return [offer(info.status)];
      // An offset beyond the end means the receiver's partial file belongs to something else: start again from the beginning.
      const start = isCount(frame.offset) && frame.offset <= info.sizeBytes ? frame.offset : 0;
      const length = Math.min(this.window, info.sizeBytes - start);
      const out: Outgoing[] = [{ t: 'blob_offer', attachmentId: id, status: 'ok', sizeBytes: info.sizeBytes, sha256: info.sha256, offset: start, length }];
      for (let position = start; position < start + length; position += this.chunk) {
        const size = Math.min(this.chunk, start + length - position);
        const bytes = store.read(id, position, size);
        if (bytes.length !== size) return [offer('missing')]; // the file changed under us
        out.push(encodeChunk(id, position, bytes));
      }
      if (start + length === info.sizeBytes) out.push({ t: 'blob_done', attachmentId: id, sizeBytes: info.sizeBytes, sha256: info.sha256 });
      return out;
    } catch {
      return [offer('missing')];
    }
  }

  // --- asking ------------------------------------------------------------------------------------------------------

  private fail(id: string, why: string, giveUp = false): void {
    this.attempts.set(id, giveUp ? MAX_ATTEMPTS : (this.attempts.get(id) ?? 0) + 1);
    this.options.note?.(`Attachment ${id}: ${why}`);
    if (this.active?.id === id) this.active = null;
  }

  private onOffer(frame: Frame): Outgoing[] {
    const a = this.active;
    if (a === null || frame.attachmentId !== a.id) return [];
    if (frame.status === 'missing' || frame.status === 'too_large') {
      this.fail(a.id, frame.status === 'missing' ? 'the phone has no file for it' : 'the phone says it is too large', true);
      return this.poll();
    }
    const { sizeBytes, sha256, offset, length } = frame;
    if (frame.status !== 'ok' || !isCount(sizeBytes) || !isCount(offset) || !isCount(length) || typeof sha256 !== 'string' || !SHA256.test(sha256)) {
      this.fail(a.id, 'an offer that cannot be read');
      return this.poll();
    }
    if (sizeBytes > this.options.store.maxBytes) {
      this.fail(a.id, 'larger than the limit', true);
      return this.poll();
    }
    if (offset !== a.received) {
      if (offset !== 0) return []; // not what was asked for: the timer asks again
      this.options.store.discard(a.id); // the sender starts over
      a.received = 0;
    }
    if (offset + length > sizeBytes || (a.sha256 !== null && a.sha256 !== sha256)) {
      this.options.store.discard(a.id);
      this.fail(a.id, 'the file changed while it was being sent');
      return this.poll();
    }
    a.sizeBytes = sizeBytes;
    a.sha256 = sha256;
    a.windowEnd = offset + length;
    a.offered = true;
    a.progressed = true;
    return [];
  }

  private onChunk(chunk: Chunk): Outgoing[] {
    const a = this.active;
    if (a === null || chunk.attachmentId !== a.id || !a.offered || chunk.offset !== a.received || a.sizeBytes === null) return [];
    if (chunk.offset + chunk.data.length > Math.min(a.windowEnd, a.sizeBytes)) return []; // more than was offered
    if (!this.options.store.append(a.id, chunk.offset, chunk.data)) {
      this.options.store.discard(a.id);
      this.fail(a.id, 'a chunk could not be written');
      return this.poll();
    }
    a.received += chunk.data.length;
    a.progressed = true;
    if (a.received >= a.windowEnd && a.received < a.sizeBytes) {
      a.offered = false;
      return [{ t: 'blob_request', attachmentId: a.id, offset: a.received }];
    }
    return [];
  }

  private onDone(frame: Frame): Outgoing[] {
    const a = this.active;
    if (a === null || frame.attachmentId !== a.id) return [];
    const { sizeBytes, sha256 } = frame;
    if (!isCount(sizeBytes) || typeof sha256 !== 'string' || !SHA256.test(sha256)) {
      this.fail(a.id, 'a done that cannot be read');
      return this.poll();
    }
    if (a.received !== sizeBytes) {
      // a chunk was lost: ask again from where the file ends
      a.offered = false;
      return [{ t: 'blob_request', attachmentId: a.id, offset: a.received }];
    }
    const id = a.id;
    if (a.sha256 !== null && a.sha256 !== sha256) {
      this.options.store.discard(id);
      this.fail(id, 'the file changed while it was being sent');
      return this.poll();
    }
    if (!this.options.store.finish(id, sizeBytes, sha256)) {
      this.options.store.discard(id);
      this.fail(id, 'the file did not match its checksum and was thrown away');
      return this.poll();
    }
    this.active = null;
    this.attempts.delete(id);
    this.options.onReceived?.(id);
    return this.poll();
  }
}
