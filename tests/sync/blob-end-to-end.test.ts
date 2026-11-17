import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { WebSocket } from 'ws';
import { BlobEngine } from '../../src/main/sync/blob-engine.js';
import { FileBlobStore } from '../../src/main/sync/blob-store.js';
import { MemorySecretStore } from '../../src/main/sync/secret-store.js';
import { SyncService } from '../../src/main/sync/sync-service.js';
import { TestDevice } from './helpers/devices.js';
import { PhoneConnection, pairPhone as pairWithService, until } from './helpers/phone.js';

/**
 * Attachment files over the real thing: a `SyncService` on a real port with a real certificate (the desktop), and a second
 * complete database behind a secure WebSocket client that runs the phone's side of the file transfer.
 */

const wifi = (): ReturnType<typeof os.networkInterfaces> => ({
  'Wi-Fi': [{ address: '192.168.1.20', family: 'IPv4', internal: false, netmask: '255.255.255.0', mac: '00:00:00:00:00:00', cidr: null }],
});
const sha = (b: Buffer) => crypto.createHash('sha256').update(b).digest('hex');

describe('Attachment files travel over the real connection, both ways', () => {
  let desktop: TestDevice;
  let phone: TestDevice;
  let dir: string;
  let desktopFiles: string;
  let phoneFiles: string;
  let service: SyncService;
  let connection: PhoneConnection | null;
  let secret = '';
  const received: string[] = [];

  async function connect(): Promise<PhoneConnection> {
    const status = service.status();
    const phoneStore = new FileBlobStore(phone.raw, phoneFiles);
    const engine = new BlobEngine({ store: phoneStore, ready: () => true, onReceived: (id) => received.push(id) });
    connection = new PhoneConnection(phone, desktop.id, status.port!, status.fingerprint!, secret, engine);
    await connection.open();
    return connection;
  }

  /** A task on both sides and an attachment row for a file that exists on `owner` only. */
  function attach(owner: TestDevice, ownerFiles: string, content: Buffer): { id: string; taskId: string } {
    const taskId = owner.tasks.create({ title: 'With a file' }).id;
    owner.flush();
    const id = `att-${crypto.randomUUID().slice(0, 8)}`;
    const file = path.join(ownerFiles, taskId, `${id}.pdf`);
    fs.mkdirSync(path.dirname(file), { recursive: true });
    fs.writeFileSync(file, content);
    owner.db
      .prepare('INSERT INTO attachments (id, task_id, filename, original_name, mime_type, size_bytes, local_path, is_link, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, 0, ?)')
      .run(id, taskId, `${id}.pdf`, 'Report.pdf', 'application/pdf', content.length, file, new Date().toISOString());
    owner.flush();
    return { id, taskId };
  }

  const localPath = (device: TestDevice, id: string): string => (device.raw.prepare('SELECT local_path AS p FROM attachments WHERE id = ?').get(id) as { p: string } | undefined)?.p ?? '';

  beforeEach(async () => {
    desktop = new TestDevice('Desktop');
    phone = new TestDevice('Pixel 8');
    dir = fs.mkdtempSync(path.join(os.tmpdir(), 'os11-blob-e2e-'));
    desktopFiles = path.join(dir, 'desktop-attachments');
    phoneFiles = path.join(dir, 'phone-attachments');
    connection = null;
    received.length = 0;
    service = new SyncService({
      db: desktop.raw,
      secrets: new MemorySecretStore(),
      directory: dir,
      host: '127.0.0.1',
      port: 0,
      deviceName: 'Desktop',
      interfaces: wifi,
      pushDelayMs: 40,
      attachmentsDir: desktopFiles,
    });
    await service.start();
    secret = await pairWithService(service, phone, desktop);
  });

  afterEach(async () => {
    connection?.close();
    await service.stop();
    desktop.close();
    phone.close();
    fs.rmSync(dir, { recursive: true, force: true });
  });

  it('a file attached on the computer reaches the phone, and one attached on the phone reaches the computer', async () => {
    const big = crypto.randomBytes(1_700_000);
    const small = crypto.randomBytes(40_000);
    const fromComputer = attach(desktop, desktopFiles, big);
    const fromPhone = attach(phone, phoneFiles, small);
    const arrivedOnDesktop: string[] = [];
    service.onBlobReceived((_peer, id) => arrivedOnDesktop.push(id));

    await connect();

    await until('the phone has the computer\'s file', () => localPath(phone, fromComputer.id) !== '', 15_000);
    await until('the computer has the phone\'s file', () => localPath(desktop, fromPhone.id) !== '', 15_000);
    expect(sha(fs.readFileSync(localPath(phone, fromComputer.id)))).toBe(sha(big));
    expect(sha(fs.readFileSync(localPath(desktop, fromPhone.id)))).toBe(sha(small));
    expect(localPath(phone, fromComputer.id)).toBe(path.join(phoneFiles, fromComputer.taskId, `${fromComputer.id}.pdf`));
    expect(localPath(desktop, fromPhone.id)).toBe(path.join(desktopFiles, fromPhone.taskId, `${fromPhone.id}.pdf`));
    expect(received).toEqual([fromComputer.id]);
    expect(arrivedOnDesktop).toEqual([fromPhone.id]);
    expect(connection!.binaryReceived).toBeGreaterThan(20); // 1.7 MB in 64 KB chunks
    expect(connection!.refusedWith).toBeUndefined();
    // what arrived is not a change to send back: the computer's outbox has no attachment entry for a path
    expect(desktop.dirty()).toBe(0);
  });

  it('an attachment the phone deleted takes its file with it on the computer, and so does a deleted task', async () => {
    const a = attach(desktop, desktopFiles, crypto.randomBytes(3000));
    const b = attach(desktop, desktopFiles, crypto.randomBytes(3000));
    const fileA = localPath(desktop, a.id);
    const fileB = localPath(desktop, b.id);
    await connect();
    await until('the phone has both rows', () => !!phone.raw.prepare('SELECT 1 FROM attachments WHERE id = ?').get(b.id) && !!phone.raw.prepare('SELECT 1 FROM attachments WHERE id = ?').get(a.id));
    expect(fs.existsSync(fileA)).toBe(true);

    phone.db.prepare('DELETE FROM attachments WHERE id = ?').run(a.id);
    phone.flush();
    await until('the row is gone on the computer', () => !desktop.raw.prepare('SELECT 1 FROM attachments WHERE id = ?').get(a.id));
    expect(fs.existsSync(fileA)).toBe(false);
    expect(fs.existsSync(fileB)).toBe(true); // the other attachment is untouched

    phone.tasks.permanentDelete(b.taskId);
    phone.flush();
    await until('the task is gone on the computer', () => !desktop.raw.prepare('SELECT 1 FROM tasks WHERE id = ?').get(b.taskId));
    expect(fs.existsSync(fileB)).toBe(false);
  });

  it('a link attachment has no file and is never asked for', async () => {
    const taskId = desktop.tasks.create({ title: 'With a link' }).id;
    desktop.flush();
    desktop.db
      .prepare("INSERT INTO attachments (id, task_id, filename, original_name, mime_type, size_bytes, local_path, is_link, created_at) VALUES ('att-link', ?, 'Docs', 'Docs', 'text/uri-list', 0, 'https://example.com/docs', 1, ?)")
      .run(taskId, new Date().toISOString());
    desktop.flush();

    const c = await connect();
    await until('the row arrived', () => (phone.raw.prepare("SELECT 1 FROM attachments WHERE id = 'att-link'").get() ? true : false));
    await new Promise((r) => setTimeout(r, 300));

    expect(c.received.filter((f) => f.t === 'blob_offer')).toEqual([]);
    expect(phone.raw.prepare("SELECT local_path AS p FROM attachments WHERE id = 'att-link'").get()).toEqual({ p: 'https://example.com/docs' });
  });

  it('a binary frame before the phone has proved who it is is refused and closes the connection', async () => {
    const { port } = service.status();
    const ws = await new Promise<WebSocket>((resolve, reject) => {
      const socket = new WebSocket(`wss://127.0.0.1:${port}`, { rejectUnauthorized: false });
      socket.once('open', () => resolve(socket));
      socket.once('error', reject);
    });
    const closed = new Promise<number>((resolve) => ws.once('close', (code) => resolve(code)));
    const messages: string[] = [];
    ws.on('message', (data) => messages.push(data.toString()));
    ws.send(Buffer.from([1, 3, 97, 98, 99, 0, 0, 0, 0, 0, 0, 0, 0, 9]), { binary: true });

    expect(await closed).toBe(1008);
    expect(messages.join('')).toContain('auth_required');
  });

  it('a file the phone no longer has is answered "missing" and the sync carries on', async () => {
    const content = crypto.randomBytes(5000);
    const gone = attach(phone, phoneFiles, content);
    const other = attach(phone, phoneFiles, crypto.randomBytes(2000));
    fs.rmSync(path.join(phoneFiles, gone.taskId), { recursive: true, force: true });

    await connect();
    await until('the computer has the other file', () => localPath(desktop, other.id) !== '', 15_000);

    expect(localPath(desktop, gone.id)).toBe('');
    expect(connection!.refusedWith).toBeUndefined();
  });
});
