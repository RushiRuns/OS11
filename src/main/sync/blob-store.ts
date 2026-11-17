import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import type Database from 'better-sqlite3';
import { unwrapDatabase } from './db-handle.js';
import { DEFAULT_MAX_BLOB_MB, isSafeBlobId, safeExtension } from './blob-protocol.js';

/**
 * Where the bytes of attachment files come from and go to on this computer (SYNC.md section 7, "Attachment blobs"). The
 * engine (blob-engine.ts) decides what to ask and answer; this is the disk and the `attachments` table.
 *
 * A file lives at `<attachments folder>/<task id>/<attachment id><extension>`: the path is made from the two ids and the
 * extension only, never from the file name the phone sent, so nothing a phone says can put a file anywhere else.
 */

export interface WantedBlob {
  id: string;
  taskId: string;
  sizeBytes: number;
}

export type ServeResult = { status: 'ok'; sizeBytes: number; sha256: string } | { status: 'missing' | 'too_large' };

export interface BlobStore {
  /** Files of at most this many bytes are transferred. */
  readonly maxBytes: number;
  /** The next attachment whose file is not here and may be asked for (not in `skip`), or null. */
  wanted(skip: ReadonlySet<string>): WantedBlob | null;
  /** What this computer can send of an attachment. */
  describe(attachmentId: string): ServeResult;
  /** `length` bytes of a file this computer can send, from `offset`. */
  read(attachmentId: string, offset: number, length: number): Buffer;
  /** How many bytes of a download are already on disk (0 if none). */
  partialLength(attachmentId: string): number;
  /** Adds bytes to the download; false if `offset` is not where the download ends (nothing is written). */
  append(attachmentId: string, offset: number, data: Buffer): boolean;
  /** Throws away what was downloaded so far. */
  discard(attachmentId: string): void;
  /** Checks size and SHA-256 of the download and, if both are right, moves it into place. False otherwise (nothing changes). */
  finish(attachmentId: string, sizeBytes: number, sha256: string): boolean;
}

interface Row {
  id: string;
  task_id: string;
  filename: string;
  size_bytes: number;
  is_link: number;
  local_path: string | null;
}

export interface FileBlobStoreOptions {
  maxMb?: number;
}

const HASH_BLOCK = 1024 * 1024;

export class FileBlobStore implements BlobStore {
  readonly maxBytes: number;
  private readonly db: Database.Database;
  private readonly hashes = new Map<string, { size: number; mtimeMs: number; sha256: string }>();

  constructor(
    handle: Database.Database,
    private readonly root: string,
    options: FileBlobStoreOptions = {}
  ) {
    this.db = unwrapDatabase(handle);
    this.maxBytes = Math.floor((options.maxMb ?? DEFAULT_MAX_BLOB_MB) * 1024 * 1024);
  }

  private row(id: string): Row | undefined {
    return this.db.prepare('SELECT id, task_id, filename, size_bytes, is_link, local_path FROM attachments WHERE id = ?').get(id) as Row | undefined;
  }

  /** The place a file of this attachment belongs, or null if the ids are not safe to make a path from. */
  targetPath(row: Pick<Row, 'id' | 'task_id' | 'filename'>): string | null {
    if (!isSafeBlobId(row.id) || !isSafeBlobId(row.task_id)) return null;
    return path.join(this.root, row.task_id, `${row.id}${safeExtension(row.filename)}`);
  }

  private hasFile(row: Row): boolean {
    if (!row.local_path) return false;
    try {
      return fs.statSync(row.local_path).isFile();
    } catch {
      return false;
    }
  }

  wanted(skip: ReadonlySet<string>): WantedBlob | null {
    const rows = this.db.prepare('SELECT id, task_id, filename, size_bytes, is_link, local_path FROM attachments WHERE is_link = 0 ORDER BY created_at, id').all() as Row[];
    for (const row of rows) {
      if (skip.has(row.id) || this.hasFile(row)) continue;
      if (this.targetPath(row) === null) continue;
      if (!Number.isFinite(row.size_bytes) || row.size_bytes < 0 || row.size_bytes > this.maxBytes) continue; // "Too large to sync"
      return { id: row.id, taskId: row.task_id, sizeBytes: row.size_bytes };
    }
    return null;
  }

  describe(attachmentId: string): ServeResult {
    const row = this.row(attachmentId);
    if (!row || row.is_link !== 0 || !this.hasFile(row)) return { status: 'missing' };
    const file = row.local_path as string;
    try {
      const stat = fs.statSync(file);
      if (stat.size > this.maxBytes) return { status: 'too_large' };
      const known = this.hashes.get(attachmentId);
      if (known && known.size === stat.size && known.mtimeMs === stat.mtimeMs) return { status: 'ok', sizeBytes: stat.size, sha256: known.sha256 };
      const sha256 = hashFile(file);
      this.hashes.set(attachmentId, { size: stat.size, mtimeMs: stat.mtimeMs, sha256 });
      return { status: 'ok', sizeBytes: stat.size, sha256 };
    } catch {
      return { status: 'missing' };
    }
  }

  read(attachmentId: string, offset: number, length: number): Buffer {
    const row = this.row(attachmentId);
    if (!row || !this.hasFile(row)) throw new Error('No file for this attachment');
    const fd = fs.openSync(row.local_path as string, 'r');
    try {
      const buffer = Buffer.alloc(length);
      const read = fs.readSync(fd, buffer, 0, length, offset);
      return read === length ? buffer : buffer.subarray(0, read);
    } finally {
      fs.closeSync(fd);
    }
  }

  private partPath(attachmentId: string): string | null {
    const row = this.row(attachmentId);
    const target = row ? this.targetPath(row) : null;
    return target === null ? null : `${target}.part`;
  }

  partialLength(attachmentId: string): number {
    const part = this.partPath(attachmentId);
    if (part === null) return 0;
    try {
      return fs.statSync(part).size;
    } catch {
      return 0;
    }
  }

  append(attachmentId: string, offset: number, data: Buffer): boolean {
    const part = this.partPath(attachmentId);
    if (part === null || this.partialLength(attachmentId) !== offset) return false;
    fs.mkdirSync(path.dirname(part), { recursive: true });
    fs.appendFileSync(part, data);
    return true;
  }

  discard(attachmentId: string): void {
    const part = this.partPath(attachmentId);
    if (part === null) return;
    try {
      fs.rmSync(part, { force: true });
    } catch {
      // a file that cannot be removed now is overwritten by the next try
    }
  }

  finish(attachmentId: string, sizeBytes: number, sha256: string): boolean {
    const row = this.row(attachmentId);
    const part = this.partPath(attachmentId);
    const target = row ? this.targetPath(row) : null;
    if (!row || part === null || target === null) return false;
    try {
      if (sizeBytes === 0 && !fs.existsSync(part)) {
        // an empty file has no chunks, so nothing was ever written
        fs.mkdirSync(path.dirname(part), { recursive: true });
        fs.writeFileSync(part, '');
      }
      if (fs.statSync(part).size !== sizeBytes || hashFile(part) !== sha256) return false;
      fs.renameSync(part, target);
    } catch {
      return false;
    }
    // `local_path` is per computer and never synced, so this write is not sent back.
    this.db.prepare('UPDATE attachments SET local_path = ? WHERE id = ?').run(target, attachmentId);
    return true;
  }

  /** Deletes the file of a removed attachment, if it is one of ours (inside the attachments folder). Never throws. */
  removeFile(localPath: string | null | undefined): void {
    if (!localPath) return;
    const relative = path.relative(this.root, localPath);
    if (relative.startsWith('..') || path.isAbsolute(relative)) return; // not ours: it is not touched
    try {
      fs.rmSync(localPath, { force: true });
      fs.rmSync(`${localPath}.part`, { force: true });
    } catch {
      // housekeeping only
    }
  }
}

function hashFile(file: string): string {
  const hash = crypto.createHash('sha256');
  const fd = fs.openSync(file, 'r');
  try {
    const buffer = Buffer.alloc(HASH_BLOCK);
    for (;;) {
      const read = fs.readSync(fd, buffer, 0, HASH_BLOCK, null);
      if (read === 0) break;
      hash.update(buffer.subarray(0, read));
    }
  } finally {
    fs.closeSync(fd);
  }
  return hash.digest('hex');
}
