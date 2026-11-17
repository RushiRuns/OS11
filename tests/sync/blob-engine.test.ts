import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { BlobEngine, type Outgoing } from '../../src/main/sync/blob-engine.js';
import { BLOB_CHUNK_BYTES, BLOB_WINDOW_BYTES, CHUNK_MARKER, decodeChunk, encodeChunk, isSafeBlobId, safeExtension } from '../../src/main/sync/blob-protocol.js';
import { FileBlobStore } from '../../src/main/sync/blob-store.js';
import type { Frame } from '../../src/main/sync/protocol.js';
import { TestDevice, syncUntilQuiet } from './helpers/devices.js';

/**
 * Attachment files (SYNC.md section 7): the chunk frame, the disk side, and two engines talking to each other over a link
 * that can lose, repeat, reorder and corrupt frames, and be cut.
 */

describe('The chunk frame and the safe names', () => {
  it('round-trips a chunk: marker, id length, id, 8-byte offset, data', () => {
    const data = Buffer.from([1, 2, 3, 4, 5]);
    const bytes = encodeChunk('att-1', 4_294_967_296 + 7, data);
    expect(bytes[0]).toBe(CHUNK_MARKER);
    expect(bytes[1]).toBe(5);
    expect(bytes.toString('utf8', 2, 7)).toBe('att-1');
    expect(bytes.readBigUInt64BE(7)).toBe(BigInt(4_294_967_296 + 7));
    expect(decodeChunk(bytes)).toEqual({ attachmentId: 'att-1', offset: 4_294_967_296 + 7, data });
  });

  it('refuses what is not a chunk: another marker, too short, no data, too much data, an id that is not safe', () => {
    const good = encodeChunk('att-1', 0, Buffer.from('x'));
    expect(decodeChunk(Buffer.from([0x02, ...good.subarray(1)]))).toBeNull();
    expect(decodeChunk(good.subarray(0, good.length - 1))).toBeNull(); // no data left
    expect(decodeChunk(good.subarray(0, 5))).toBeNull();
    expect(decodeChunk(Buffer.alloc(0))).toBeNull();
    expect(decodeChunk(encodeChunk('att-1', 0, Buffer.alloc(BLOB_CHUNK_BYTES + 1)))).toBeNull();
    expect(decodeChunk(encodeChunk('../x', 0, Buffer.from('x')))).toBeNull();
    const zero = Buffer.from(good);
    zero[1] = 0;
    expect(decodeChunk(zero)).toBeNull();
  });

  it('only letters, digits, underscore and hyphen may become part of a path, and only a short plain extension is kept', () => {
    expect(isSafeBlobId('3f2a-9b_C')).toBe(true);
    for (const bad of ['', 'a.b', '../x', 'a/b', 'a\\b', 'a b', 'x'.repeat(65), 'tä', null, 5]) expect(isSafeBlobId(bad)).toBe(false);
    expect(safeExtension('photo.JPG')).toBe('.jpg');
    expect(safeExtension('archive.tar.gz')).toBe('.gz');
    expect(safeExtension('../../evil')).toBe('');
    expect(safeExtension('x.a/b')).toBe('');
    expect(safeExtension('x.' + 'a'.repeat(11))).toBe('');
    expect(safeExtension(undefined)).toBe('');
  });
});

interface Side {
  device: TestDevice;
  dir: string;
  store: FileBlobStore;
  engine: BlobEngine;
  received: string[];
  notes: string[];
}

describe('Two computers moving attachment files', () => {
  let computer: Side;
  let phone: Side;
  const cleanup: string[] = [];
  const random = (seed: number) => {
    let x = seed;
    return () => {
      x = (x * 1664525 + 1013904223) % 4294967296;
      return x / 4294967296;
    };
  };

  function makeSide(name: string, options: { maxMb?: number; windowBytes?: number; chunkBytes?: number } = {}): Side {
    const device = new TestDevice(name);
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'os11-blob-'));
    cleanup.push(dir);
    const store = new FileBlobStore(device.raw, dir, { maxMb: options.maxMb });
    const side: Side = { device, dir, store, received: [], notes: [], engine: null as never };
    side.engine = new BlobEngine({ store, ready: () => true, onReceived: (id) => side.received.push(id), note: (m) => side.notes.push(m), windowBytes: options.windowBytes, chunkBytes: options.chunkBytes });
    return side;
  }

  /** A task on both sides, and an attachment row for a file that is on `owner` only. Returns the attachment id. */
  function attach(owner: Side, other: Side, bytes: Buffer, options: { id?: string; filename?: string; claimSize?: number } = {}): { id: string; taskId: string } {
    const taskId = owner.device.tasks.create({ title: 'With a file' }).id;
    owner.device.flush();
    syncUntilQuiet(other.device, owner.device);
    const id = options.id ?? `att-${crypto.randomUUID().slice(0, 8)}`;
    const filename = options.filename ?? `${id}.bin`;
    const file = path.join(owner.dir, taskId, filename.replace(/[^A-Za-z0-9._-]/g, '_'));
    fs.mkdirSync(path.dirname(file), { recursive: true });
    fs.writeFileSync(file, bytes);
    owner.device.db
      .prepare('INSERT INTO attachments (id, task_id, filename, original_name, mime_type, size_bytes, local_path, is_link, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, 0, ?)')
      .run(id, taskId, filename, 'original.bin', 'application/octet-stream', options.claimSize ?? bytes.length, file, new Date().toISOString());
    owner.device.flush();
    syncUntilQuiet(other.device, owner.device);
    return { id, taskId };
  }

  const fileOf = (side: Side, id: string): string | null => {
    const row = side.device.raw.prepare('SELECT local_path FROM attachments WHERE id = ?').get(id) as { local_path: string } | undefined;
    return row && row.local_path ? row.local_path : null;
  };

  interface LinkOptions {
    drop?: number;
    duplicate?: number;
    reorder?: number;
    corruptFirstChunk?: boolean;
    cutAfter?: number;
    seed?: number;
  }
  interface LinkResult {
    delivered: number;
    toComputer: Outgoing[];
    toPhone: Outgoing[];
    idle: boolean;
  }

  /** Runs both engines against each other until both are idle, or the link is cut. */
  function link(a: Side, b: Side, options: LinkOptions = {}): LinkResult {
    const rnd = random(options.seed ?? 1);
    const toA: Outgoing[] = [];
    const toB: Outgoing[] = [];
    const seenByA: Outgoing[] = [];
    const seenByB: Outgoing[] = [];
    let delivered = 0;
    let corrupted = false;
    const copyOf = (item: Outgoing): Outgoing => (Buffer.isBuffer(item) ? Buffer.from(item) : (JSON.parse(JSON.stringify(item)) as Frame));
    const send = (queue: Outgoing[], items: Outgoing[]) => {
      for (const item of items) {
        if (rnd() < (options.drop ?? 0)) continue;
        const out = copyOf(item);
        if (options.corruptFirstChunk && !corrupted && Buffer.isBuffer(out)) {
          out[out.length - 1] ^= 0xff; // one bit of the file flips in transit
          corrupted = true;
        }
        if (rnd() < (options.reorder ?? 0) && queue.length > 0) queue.splice(queue.length - 1, 0, out);
        else queue.push(out);
        if (rnd() < (options.duplicate ?? 0)) queue.push(copyOf(out));
      }
    };
    const deliver = (side: Side, item: Outgoing, reply: Outgoing[]) => {
      delivered++;
      const out = Buffer.isBuffer(item) ? side.engine.receiveChunk(item) : side.engine.receive(item);
      send(reply, out);
    };
    send(toB, a.engine.poll());
    send(toA, b.engine.poll());
    for (let round = 0; round < 3000; round++) {
      let moved = false;
      while (toA.length > 0 || toB.length > 0) {
        if (options.cutAfter !== undefined && delivered >= options.cutAfter) return { delivered, toComputer: seenByA, toPhone: seenByB, idle: false };
        if (toB.length > 0) {
          const item = toB.shift()!;
          seenByB.push(item);
          deliver(b, item, toA);
          moved = true;
        }
        if (toA.length > 0) {
          const item = toA.shift()!;
          seenByA.push(item);
          deliver(a, item, toB);
          moved = true;
        }
      }
      if (a.engine.isIdle() && b.engine.isIdle()) return { delivered, toComputer: seenByA, toPhone: seenByB, idle: true };
      // nothing in flight: the timers fire
      send(toB, a.engine.retry());
      send(toA, b.engine.retry());
      if (!moved && toA.length === 0 && toB.length === 0 && round > 2900) break;
    }
    return { delivered, toComputer: seenByA, toPhone: seenByB, idle: a.engine.isIdle() && b.engine.isIdle() };
  }

  const bytesOf = (n: number, seed = 7): Buffer => {
    const rnd = random(seed);
    const out = Buffer.alloc(n);
    for (let i = 0; i < n; i++) out[i] = Math.floor(rnd() * 256);
    return out;
  };
  const sha = (b: Buffer) => crypto.createHash('sha256').update(b).digest('hex');

  beforeEach(() => {
    computer = makeSide('Computer');
    phone = makeSide('Phone');
  });
  afterEach(() => {
    computer.device.close();
    phone.device.close();
    for (const dir of cleanup.splice(0)) fs.rmSync(dir, { recursive: true, force: true });
  });

  it('a file made on the computer reaches the phone byte for byte, one window per request, and the row points at it', () => {
    const content = bytesOf(Math.floor(2.5 * 1024 * 1024));
    const { id, taskId } = attach(computer, phone, content);
    expect(fileOf(phone, id)).toBeNull(); // the row is there, the file is not

    const result = link(computer, phone);

    expect(result.idle).toBe(true);
    const arrived = fileOf(phone, id)!;
    expect(arrived).toBe(path.join(phone.dir, taskId, `${id}.bin`));
    expect(sha(fs.readFileSync(arrived))).toBe(sha(content));
    expect(phone.received).toEqual([id]);
    const requests = result.toComputer.filter((i): i is Frame => !Buffer.isBuffer(i) && i.t === 'blob_request');
    expect(requests.map((r) => r.offset)).toEqual([0, BLOB_WINDOW_BYTES, 2 * BLOB_WINDOW_BYTES]);
    expect(fs.existsSync(`${arrived}.part`)).toBe(false);
  });

  it('a file made on the phone reaches the computer, and nothing is asked twice once it is there', () => {
    const content = bytesOf(300_000, 11);
    const { id } = attach(phone, computer, content);
    const first = link(computer, phone);
    expect(first.idle).toBe(true);
    expect(sha(fs.readFileSync(fileOf(computer, id)!))).toBe(sha(content));

    const again = link(computer, phone);
    expect(again.delivered).toBe(0); // idle at once: nothing is wanted any more
  });

  it('an empty file arrives too', () => {
    const { id } = attach(computer, phone, Buffer.alloc(0));
    expect(link(computer, phone).idle).toBe(true);
    expect(fs.statSync(fileOf(phone, id)!).size).toBe(0);
  });

  it('several files come one after the other', () => {
    const files = [bytesOf(70_000, 1), bytesOf(5, 2), bytesOf(200_000, 3)];
    const ids = files.map((f) => attach(computer, phone, f).id);
    expect(link(computer, phone).idle).toBe(true);
    ids.forEach((id, i) => expect(sha(fs.readFileSync(fileOf(phone, id)!))).toBe(sha(files[i])));
    expect(phone.received.sort()).toEqual([...ids].sort());
  });

  it('survives a link that loses, repeats and reorders frames: every file arrives whole', () => {
    for (const seed of [1, 2, 3, 4, 5, 6]) {
      const c = makeSide(`C${seed}`);
      const p = makeSide(`P${seed}`);
      const content = bytesOf(250_000 + seed * 1000, seed);
      const owner = attach(c, p, content);
      const result = link(c, p, { drop: 0.15, duplicate: 0.2, reorder: 0.2, seed });
      expect(result.idle, `seed ${seed}`).toBe(true);
      expect(sha(fs.readFileSync(fileOf(p, owner.id)!)), `seed ${seed}`).toBe(sha(content));
      c.device.close();
      p.device.close();
    }
  });

  it('a file changed in transit fails its check, is thrown away, and arrives right on the next try', () => {
    const content = bytesOf(150_000, 9);
    const { id } = attach(computer, phone, content);

    const result = link(computer, phone, { corruptFirstChunk: true });

    expect(result.idle).toBe(true);
    expect(phone.notes.some((n) => n.includes('checksum'))).toBe(true);
    expect(sha(fs.readFileSync(fileOf(phone, id)!))).toBe(sha(content));
    expect(phone.received).toEqual([id]);
  });

  it('a transfer cut in the middle continues from what is on disk, not from the start', () => {
    const content = bytesOf(900_000, 5);
    const { id } = attach(computer, phone, content);
    const cut = link(computer, phone, { cutAfter: 6 }); // the offer, a few chunks
    expect(cut.idle).toBe(false);
    const partial = phone.store.partialLength(id);
    expect(partial).toBeGreaterThan(0);
    expect(partial).toBeLessThan(content.length);
    expect(fileOf(phone, id)).toBeNull();

    // a new connection: a new engine on the same store
    phone.engine = new BlobEngine({ store: phone.store, ready: () => true, onReceived: (x) => phone.received.push(x) });
    computer.engine = new BlobEngine({ store: computer.store, ready: () => true });
    const result = link(computer, phone);

    expect(result.idle).toBe(true);
    const firstRequest = result.toComputer.find((i): i is Frame => !Buffer.isBuffer(i) && i.t === 'blob_request')!;
    expect(firstRequest.offset).toBe(partial);
    expect(sha(fs.readFileSync(fileOf(phone, id)!))).toBe(sha(content));
  });

  it('a file over the limit is neither asked for nor sent, and the engine is idle', () => {
    const small = makeSide('SmallLimit', { maxMb: 1 });
    const other = makeSide('Other', { maxMb: 1 });
    const content = bytesOf(1_200_000, 4);
    const { id } = attach(small, other, content);

    expect(other.store.wanted(new Set())).toBeNull(); // "Too large to sync": not wanted
    expect(link(small, other).delivered).toBe(0);
    // a phone that asks anyway is told
    const answer = small.engine.receive({ t: 'blob_request', attachmentId: id, offset: 0 });
    expect(answer).toEqual([{ t: 'blob_offer', attachmentId: id, status: 'too_large', sizeBytes: 0, sha256: '', offset: 0, length: 0 }]);
    small.device.close();
    other.device.close();
  });

  it('a request for a file this side does not have is answered "missing", and the asker gives up on it for this connection', () => {
    const { id, taskId } = attach(computer, phone, bytesOf(1000));
    fs.rmSync(path.join(computer.dir, taskId), { recursive: true, force: true }); // the file is gone from the sender
    const result = link(computer, phone);

    expect(result.idle).toBe(true);
    expect(fileOf(phone, id)).toBeNull();
    expect(phone.notes.some((n) => n.includes('no file'))).toBe(true);
    // and it does not ask again and again
    expect(link(computer, phone).delivered).toBe(0);
  });

  it('answers a request from the middle of a file, and one beyond the end starts again from the beginning', () => {
    const content = bytesOf(100_000, 8);
    const { id } = attach(computer, phone, content);
    const middle = computer.engine.receive({ t: 'blob_request', attachmentId: id, offset: 70_000 });
    expect(middle[0]).toMatchObject({ t: 'blob_offer', status: 'ok', sizeBytes: 100_000, offset: 70_000, length: 30_000, sha256: sha(content) });
    expect(middle[middle.length - 1]).toMatchObject({ t: 'blob_done', sizeBytes: 100_000, sha256: sha(content) });
    const beyond = computer.engine.receive({ t: 'blob_request', attachmentId: id, offset: 999_999 });
    expect(beyond[0]).toMatchObject({ t: 'blob_offer', status: 'ok', offset: 0, length: 100_000 });
  });

  it('ignores a request with an id that is not safe, an answer nobody asked for, and a chunk out of turn', () => {
    expect(computer.engine.receive({ t: 'blob_request', attachmentId: '../../secret', offset: 0 })).toEqual([]);
    expect(computer.engine.receive({ t: 'blob_offer', attachmentId: 'nobody', status: 'ok', sizeBytes: 1, sha256: 'a'.repeat(64), offset: 0, length: 1 })).toEqual([]);
    expect(computer.engine.receive({ t: 'blob_done', attachmentId: 'nobody', sizeBytes: 1, sha256: 'a'.repeat(64) })).toEqual([]);
    expect(computer.engine.receiveChunk(encodeChunk('nobody', 0, Buffer.from('x')))).toEqual([]);
    expect(computer.engine.receiveChunk(Buffer.from('not a chunk'))).toEqual([]);
    expect(computer.engine.receive({ t: 'something_else' })).toEqual([]);
  });

  it('a row whose ids are not safe to make a path from is never asked for, and a hostile file name decides nothing but the extension', () => {
    // a row as a hostile phone could make it: an id with dots, then a normal id with a file name that tries to leave the folder
    const taskId = computer.device.tasks.create({ title: 'T' }).id;
    computer.device.flush();
    const insert = computer.device.raw.prepare('INSERT INTO attachments (id, task_id, filename, original_name, mime_type, size_bytes, local_path, is_link, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, 0, ?)');
    insert.run('a.b', taskId, 'x.txt', 'x', 'text/plain', 10, '', '2026-01-01T00:00:00.000Z');
    insert.run('att-ok', taskId, '../../../evil.EXE', 'x', 'text/plain', 10, '', '2026-01-02T00:00:00.000Z');

    const wanted = computer.store.wanted(new Set());
    expect(wanted?.id).toBe('att-ok'); // 'a.b' was skipped
    expect(computer.store.targetPath({ id: 'att-ok', task_id: taskId, filename: '../../../evil.EXE' })).toBe(path.join(computer.dir, taskId, 'att-ok.exe'));
    expect(computer.store.targetPath({ id: 'att-ok', task_id: '../..', filename: 'x' })).toBeNull();
  });

  it('removeFile deletes a file inside the attachments folder and never one outside it', () => {
    const inside = path.join(computer.dir, 't', 'a.bin');
    fs.mkdirSync(path.dirname(inside), { recursive: true });
    fs.writeFileSync(inside, 'x');
    const outside = path.join(os.tmpdir(), `os11-outside-${crypto.randomUUID()}.txt`);
    fs.writeFileSync(outside, 'keep me');
    computer.store.removeFile(inside);
    computer.store.removeFile(outside);
    computer.store.removeFile('');
    computer.store.removeFile(path.join(computer.dir, '..', path.basename(outside)));
    expect(fs.existsSync(inside)).toBe(false);
    expect(fs.existsSync(outside)).toBe(true);
    fs.rmSync(outside);
  });
});
