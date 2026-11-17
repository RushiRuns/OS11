import { itemSize, itemToWire, parseIncomingItem, type SyncItem } from './change-codec.js';
import type { LeftOutItem, SyncPeerStore } from './peer-store.js';
import { MAX_BATCH_BYTES, MAX_BATCH_ITEMS, PROTOCOL_VERSION, SYNC_SCHEMA_VERSION, errorFrame, type Frame } from './protocol.js';

/**
 * One session with one paired phone as a pure state machine (SYNC.md section 8): frames in, frames out, no clock, no
 * socket. A port of the Android `SyncSession`, so the two sides behave the same: a transport feeds it `receive` and sends
 * what it returns; a timer calls `retry` while something is unanswered; `poll` is called after a local write. That keeps
 * it deterministic, so tests can drop, duplicate and reorder frames and cut sessions mid-batch.
 *
 * Flow: `start` sends `hello` (the side that connects); the other side answers `hello_ack`; both begin sending their
 * outbox from the other's cursor in batches of at most 200 items and 256 KB, one batch in flight at a time. A batch is
 * applied, then acknowledged; the sender moves on only on the acknowledgement. An old or repeated batch is acknowledged
 * again and applied never (the cursor filters it), so duplicates and replays are harmless. A dropped session resumes from
 * the cursors.
 *
 * Own outbox entries only are sent: with two devices nothing needs relaying.
 */

export type SessionState = 'new' | 'handshaking' | 'syncing' | 'refused' | 'closed';

export interface SessionOptions {
  protocolVersion?: number;
  syncSchemaVersion?: number;
  maxBatchItems?: number;
  maxBatchBytes?: number;
  /** Told when something odd but survivable happens (a malformed item, a cursor that is ahead of the outbox). */
  note?: (message: string) => void;
}

export class SyncSession {
  state: SessionState = 'new';
  private ackedUpTo = 0;
  private inFlight: Frame | null = null;
  private readonly protocolVersion: number;
  private readonly syncSchemaVersion: number;
  private readonly maxItems: number;
  private readonly maxBytes: number;

  constructor(
    private readonly store: SyncPeerStore,
    readonly peerId: string,
    private readonly options: SessionOptions = {}
  ) {
    this.protocolVersion = options.protocolVersion ?? PROTOCOL_VERSION;
    this.syncSchemaVersion = options.syncSchemaVersion ?? SYNC_SCHEMA_VERSION;
    this.maxItems = options.maxBatchItems ?? MAX_BATCH_ITEMS;
    this.maxBytes = options.maxBatchBytes ?? MAX_BATCH_BYTES;
  }

  get finished(): boolean {
    return this.state === 'refused' || this.state === 'closed';
  }

  /** True when the handshake is done, nothing waits for an acknowledgement and the own outbox has nothing more to send. */
  isIdle(): boolean {
    return this.state === 'syncing' && this.inFlight === null && this.store.outboxAfter(this.ackedUpTo, 1).length === 0;
  }

  /** The connecting side's first frames. */
  start(): Frame[] {
    this.state = 'handshaking';
    return [this.hello()];
  }

  /** Called by a timer while an answer is overdue: sends the unanswered frame again. */
  retry(): Frame[] {
    if (this.state === 'handshaking') return [this.hello()];
    if (this.state === 'syncing') return this.inFlight ? [this.inFlight] : this.nextBatch();
    return [];
  }

  /** Called after a local write (or any time): sends the next batch if none is in flight. */
  poll(): Frame[] {
    return this.state === 'syncing' ? this.nextBatch() : [];
  }

  receive(frame: Frame): Frame[] {
    switch (frame.t) {
      case 'hello':
        return this.onHello(frame);
      case 'hello_ack':
        return this.onHelloAck(frame);
      case 'changes':
        return this.state === 'syncing' ? this.onChanges(frame) : [];
      case 'ack':
        return this.state === 'syncing' ? this.onAck(frame) : [];
      case 'ping':
        return [{ t: 'pong' }];
      case 'resync_request':
        return this.onResyncRequest(frame);
      case 'error':
        return this.close('refused');
      case 'bye':
        return this.close('closed');
      default:
        // pong, and anything this build does not know (pairing and the challenge belong to the gate in front of the session)
        return [];
    }
  }

  private hello(): Frame {
    return { t: 'hello', deviceId: this.store.deviceId, protocolVersion: this.protocolVersion, syncSchemaVersion: this.syncSchemaVersion, cursor: this.store.cursorFrom(this.peerId) };
  }

  private refusal(code: 'unknown_peer' | 'version_mismatch' | 'bad_frame', message: string): Frame[] {
    this.state = 'refused';
    this.inFlight = null;
    return [errorFrame(code, message)];
  }

  private close(to: 'refused' | 'closed'): Frame[] {
    this.state = to;
    this.inFlight = null;
    return [];
  }

  /** Identity and version check shared by hello and hello_ack; null when the peer is acceptable. */
  private check(deviceId: unknown, protocol: unknown, schema: unknown): Frame[] | null {
    if (deviceId !== this.peerId) return this.refusal('unknown_peer', `This session is with ${this.peerId}`);
    if (protocol !== this.protocolVersion || schema !== this.syncSchemaVersion) return this.refusal('version_mismatch', 'Update OS11 on both devices');
    return null;
  }

  private onHello(hello: Frame): Frame[] {
    const refused = this.check(hello.deviceId, hello.protocolVersion, hello.syncSchemaVersion);
    if (refused) return refused;
    const cursor = typeof hello.cursor === 'number' && Number.isSafeInteger(hello.cursor) && hello.cursor >= 0 ? hello.cursor : 0;
    // A repeated hello (the answer was lost) is answered again without moving the send position backwards.
    if (this.state !== 'syncing') {
      this.ackedUpTo = cursor;
      this.checkCursor(cursor);
    }
    this.state = 'syncing';
    const ack: Frame = { t: 'hello_ack', deviceId: this.store.deviceId, protocolVersion: this.protocolVersion, syncSchemaVersion: this.syncSchemaVersion, cursor: this.store.cursorFrom(this.peerId) };
    return [ack, ...(this.inFlight ? [this.inFlight] : this.nextBatch())];
  }

  private onHelloAck(ack: Frame): Frame[] {
    if (this.state !== 'handshaking') return [];
    const refused = this.check(ack.deviceId, ack.protocolVersion, ack.syncSchemaVersion);
    if (refused) return refused;
    this.ackedUpTo = typeof ack.cursor === 'number' && Number.isSafeInteger(ack.cursor) && ack.cursor >= 0 ? ack.cursor : 0;
    this.state = 'syncing';
    this.checkCursor(this.ackedUpTo);
    return this.nextBatch();
  }

  /** What the peer says it has applied is compared with what the outbox still holds; a snapshot is queued if they do not fit. */
  private checkCursor(cursor: number): void {
    const done = this.store.ensureOutboxCovers?.(this.peerId, cursor);
    if (done) this.options.note?.(done);
  }

  /** The peer asked for everything: queue a snapshot and send it as ordinary batches. */
  private onResyncRequest(frame: Frame): Frame[] {
    if (this.state !== 'syncing') return [];
    if (!this.store.resyncFor) return [errorFrame('resync_unsupported', 'This side cannot send a full snapshot')];
    const reason = typeof frame.reason === 'string' ? frame.reason.slice(0, 100) : '';
    // the snapshot is queued whether or not anyone listens to the note (an optional call would skip its argument too)
    const done = this.store.resyncFor(this.peerId, reason);
    this.options.note?.(done);
    return this.nextBatch();
  }

  private onChanges(batch: Frame): Frame[] {
    if (typeof batch.batchId !== 'string' || batch.batchId.length === 0 || batch.batchId.length > 200 || !Array.isArray(batch.items)) {
      return this.refusal('bad_frame', 'A batch needs an id and items');
    }
    const cursor = this.store.cursorFrom(this.peerId);
    const valid: SyncItem[] = [];
    const leftOut: LeftOutItem[] = [];
    for (const raw of batch.items as unknown[]) {
      const parsed = parseIncomingItem(raw);
      if (parsed.ok) valid.push(parsed.item);
      else {
        this.options.note?.(`An item of batch ${batch.batchId} was left out: ${parsed.reason}`);
        // one that came before (its seq is at or below the cursor) was dealt with already: a repeated batch changes nothing
        if (parsed.seq === null || parsed.seq > cursor) leftOut.push({ seq: parsed.seq, reason: parsed.reason, raw });
      }
    }
    const fresh = valid.filter((item) => item.seq > cursor).sort((a, b) => a.seq - b.seq);
    const seqs = [...valid.map((v) => v.seq), ...leftOut.map((l) => l.seq).filter((s): s is number => s !== null)];
    const toSeq = typeof batch.toSeq === 'number' && Number.isSafeInteger(batch.toSeq) && batch.toSeq >= 0 ? batch.toSeq : seqs.length > 0 ? Math.max(...seqs) : cursor;
    if (fresh.length > 0 || (leftOut.length > 0 && toSeq > cursor)) {
      this.store.applyFromPeer(this.peerId, fresh, Math.max(toSeq, fresh.length > 0 ? fresh[fresh.length - 1].seq : 0), leftOut);
    }
    // An old or repeated batch is acknowledged again and applied never.
    return [{ t: 'ack', batchId: batch.batchId, upToSeq: toSeq }];
  }

  private onAck(ack: Frame): Frame[] {
    const sent = this.inFlight;
    if (!sent || sent.batchId !== ack.batchId) return []; // an acknowledgement of an older batch
    this.ackedUpTo = Math.max(this.ackedUpTo, sent.toSeq as number);
    this.store.recordAcked(this.peerId, this.ackedUpTo);
    this.inFlight = null;
    return this.nextBatch();
  }

  private nextBatch(): Frame[] {
    if (this.state !== 'syncing' || this.inFlight !== null) return [];
    const candidates = this.store.outboxAfter(this.ackedUpTo, this.maxItems);
    if (candidates.length === 0) return [];
    const items: SyncItem[] = [];
    let bytes = 0;
    for (const item of candidates) {
      bytes += itemSize(item);
      if (items.length > 0 && bytes > this.maxBytes) break;
      items.push(item);
    }
    const first = items[0].seq;
    const last = items[items.length - 1].seq;
    const batch: Frame = { t: 'changes', batchId: `${this.store.deviceId}-${first}-${last}`, fromSeq: first, toSeq: last, items: items.map(itemToWire) };
    this.inFlight = batch;
    return [batch];
  }
}
