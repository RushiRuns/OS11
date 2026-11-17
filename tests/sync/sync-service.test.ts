import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import Database from 'better-sqlite3';
import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import type tls from 'node:tls';
import { WebSocket } from 'ws';
import { runMigrations } from '../../src/main/migrations/runner.js';
import { SyncService } from '../../src/main/sync/sync-service.js';
import { MemorySecretStore, SecretStoreUnavailableError } from '../../src/main/sync/secret-store.js';
import { KeytarSecretStore } from '../../src/main/sync/secret-store.js';
import { mac } from '../../src/main/sync/device-auth.js';
import { TLS_KEY_SECRET } from '../../src/main/sync/tls-identity.js';
import type { Frame } from '../../src/main/sync/protocol.js';

const wifi = (): ReturnType<typeof os.networkInterfaces> => ({
  'Wi-Fi': [{ address: '192.168.1.20', family: 'IPv4', internal: false, netmask: '255.255.255.0', mac: '00:00:00:00:00:00', cidr: null }],
});
const offline = (): ReturnType<typeof os.networkInterfaces> => ({});

/** One conversation with the server, the way the phone has it. */
async function talk(port: number, pinned: string | null, send: (ws: WebSocket, receive: () => Promise<Frame>) => Promise<void>) {
  const ws = await new Promise<WebSocket>((resolve, reject) => {
    const socket = new WebSocket(`wss://127.0.0.1:${port}`, { rejectUnauthorized: false });
    socket.once('error', reject);
    socket.once('open', () => {
      if (pinned) {
        const raw = (socket as unknown as { _socket: tls.TLSSocket })._socket.getPeerCertificate().raw;
        if (crypto.createHash('sha256').update(raw).digest('hex') !== pinned) {
          socket.terminate();
          reject(new Error('This is not the paired desktop'));
          return;
        }
      }
      resolve(socket);
    });
  });
  const queue: Frame[] = [];
  const waiting: Array<(f: Frame) => void> = [];
  ws.on('message', (data) => {
    const frame = JSON.parse(data.toString('utf8')) as Frame;
    const w = waiting.shift();
    if (w) w(frame);
    else queue.push(frame);
  });
  const receive = () => (queue.length ? Promise.resolve(queue.shift()!) : new Promise<Frame>((r, j) => { const t = setTimeout(() => j(new Error('no frame')), 2000); waiting.push((f) => { clearTimeout(t); r(f); }); }));
  try {
    await send(ws, receive);
  } finally {
    ws.terminate();
  }
}

describe('SyncService: the server as the Settings page uses it', () => {
  let db: Database.Database;
  let dir: string;
  let secrets: MemorySecretStore;
  let service: SyncService;

  const make = (extra: Partial<ConstructorParameters<typeof SyncService>[0]> = {}) =>
    new SyncService({ db, secrets, directory: dir, host: '127.0.0.1', port: 0, deviceName: "Krishna's PC", interfaces: wifi, ...extra });

  beforeEach(() => {
    db = new Database(':memory:');
    db.pragma('foreign_keys = ON');
    runMigrations(db, path.resolve(__dirname, '../../src/main/migrations'));
    dir = fs.mkdtempSync(path.join(os.tmpdir(), 'os11-sync-service-'));
    secrets = new MemorySecretStore();
    service = make();
  });
  afterEach(async () => {
    await service.stop();
    db.close();
    fs.rmSync(dir, { recursive: true, force: true });
  });

  async function pairWithCode(deviceId: string): Promise<{ secret: string; deviceId: string }> {
    const code = service.pairingCode();
    if (!code.ok) throw new Error('no code');
    let secret = '';
    let desktopId = '';
    await talk(code.payload.port, code.payload.fp, async (ws, receive) => {
      ws.send(JSON.stringify({ t: 'pair', otp: code.payload.otp, deviceId, deviceName: 'Pixel 8' }));
      const answer = await receive();
      secret = answer.deviceSecret as string;
      desktopId = answer.deviceId as string;
    });
    expect(desktopId).toBe(code.payload.dev);
    return { secret, deviceId };
  }

  it('is not running until it is started, and has no pairing code then', () => {
    expect(service.status()).toMatchObject({ running: false, port: null, fingerprint: null, error: null, peers: [] });
    expect(service.pairingCode()).toEqual({ ok: false, reason: 'not_running' });
  });

  it('starts on first run: makes the certificate, listens, and offers a pairing code with the right fingerprint', async () => {
    const status = await service.start();

    expect(status.running).toBe(true);
    expect(status.error).toBeNull();
    expect(status.port).toBeGreaterThan(0);
    expect(status.fingerprint).toMatch(/^[0-9a-f]{64}$/);
    expect(status.advertisedHost?.address).toBe('192.168.1.20');

    const code = service.pairingCode();
    if (!code.ok) throw new Error('expected a code');
    expect(code.payload).toMatchObject({ v: 1, host: '192.168.1.20', port: status.port, fp: status.fingerprint, name: "Krishna's PC" });
    expect(code.payload.dev).toMatch(/^[0-9a-f-]{36}$/); // this desktop's local_identity id
    expect(JSON.parse(code.text)).toEqual(code.payload);
    expect(code.expiresAt).toBeGreaterThan(Date.now());
  });

  it('pairs a phone that scans the code, lists it, and shows a new code afterwards', async () => {
    await service.start();
    const before = service.pairingCode();
    const { secret } = await pairWithCode('phone-1');
    const after = service.pairingCode();

    expect(service.status().peers.map((p) => p.id)).toEqual(['phone-1']);
    expect(before.ok && after.ok && before.payload.otp !== after.payload.otp).toBe(true);
    expect(await secrets.get('peer.phone-1')).toBe(secret);
  });

  it('can be asked for a new code, and the old one stops working', async () => {
    await service.start();
    const first = service.pairingCode();
    const second = service.newPairingCode();
    if (!first.ok || !second.ok) throw new Error('expected codes');
    expect(second.payload.otp).not.toBe(first.payload.otp);

    let answer: Frame | null = null;
    await talk(first.payload.port, first.payload.fp, async (ws, receive) => {
      ws.send(JSON.stringify({ t: 'pair', otp: first.payload.otp, deviceId: 'phone-1', deviceName: 'x' }));
      answer = await receive();
    });
    expect(answer).toMatchObject({ t: 'error', code: 'otp_invalid' });
  });

  it('says there is no code to show when the computer is not on a network, but the server still runs', async () => {
    service = make({ interfaces: offline });
    const status = await service.start();
    expect(status.running).toBe(true);
    expect(status.advertisedHost).toBeNull();
    expect(service.pairingCode()).toEqual({ ok: false, reason: 'no_network' });
  });

  it('tells the page whenever something changed: start, a pairing, a new code, an unpairing, stop', async () => {
    let changes = 0;
    service.onChange(() => (changes += 1));
    await service.start();
    const afterStart = changes;
    expect(afterStart).toBeGreaterThan(0);

    await pairWithCode('phone-1');
    expect(changes).toBeGreaterThan(afterStart);

    const beforeNew = changes;
    service.newPairingCode();
    expect(changes).toBeGreaterThan(beforeNew);

    const beforeUnpair = changes;
    await service.unpair('phone-1');
    expect(changes).toBeGreaterThan(beforeUnpair);

    const beforeStop = changes;
    await service.stop();
    expect(changes).toBeGreaterThan(beforeStop);
  });

  it('keeps going when a listener fails, and stops calling one that unsubscribed', async () => {
    let calls = 0;
    service.onChange(() => {
      throw new Error('broken listener');
    });
    const stop = service.onChange(() => (calls += 1));
    await service.start();
    const seen = calls;
    expect(seen).toBeGreaterThan(0);
    stop();
    service.newPairingCode();
    expect(calls).toBe(seen);
  });

  describe('unpairing', () => {
    it('forgets the phone, closes its connection and refuses it at the next hello', async () => {
      await service.start();
      const { secret } = await pairWithCode('phone-1');
      const port = service.status().port!;
      const fp = service.status().fingerprint!;

      let signedIn: WebSocket | null = null;
      let closedCode = 0;
      await talk(port, fp, async (ws, receive) => {
        signedIn = ws;
        ws.send(JSON.stringify({ t: 'hello', deviceId: 'phone-1', protocolVersion: 1, syncSchemaVersion: 1, cursor: 0 }));
        const challenge = await receive();
        ws.send(JSON.stringify({ t: 'auth', mac: mac(secret, challenge.nonce as string, 'phone-1') }));
        expect((await receive()).t).toBe('hello_ack');
        expect(service.status().connectedPeers).toBe(1);

        const closed = new Promise<number>((resolve) => ws.on('close', (code) => resolve(code)));
        await service.unpair('phone-1');
        closedCode = await closed;
      });
      expect(signedIn).not.toBeNull();
      expect(closedCode).toBe(1008);
      expect(service.status().peers).toEqual([]);
      expect(await secrets.get('peer.phone-1')).toBeNull();

      let answer: Frame | null = null;
      await talk(port, fp, async (ws, receive) => {
        ws.send(JSON.stringify({ t: 'hello', deviceId: 'phone-1', protocolVersion: 1, syncSchemaVersion: 1, cursor: 0 }));
        answer = await receive();
      });
      expect(answer).toMatchObject({ t: 'error', code: 'unknown_peer' });
    });
  });

  describe('restarting the app', () => {
    it('keeps the same certificate and the same paired phone: the phone signs in without pairing again', async () => {
      await service.start();
      const first = service.status().fingerprint!;
      const { secret } = await pairWithCode('phone-1');
      await service.stop();

      const restarted = make();
      try {
        await restarted.start();
        expect(restarted.status().fingerprint).toBe(first);
        expect(restarted.status().certificateReplacedBecause).toBeNull();
        expect(restarted.status().peers.map((p) => p.id)).toEqual(['phone-1']);

        let answer: Frame | null = null;
        await talk(restarted.status().port!, first, async (ws, receive) => {
          ws.send(JSON.stringify({ t: 'hello', deviceId: 'phone-1', protocolVersion: 1, syncSchemaVersion: 1, cursor: 0 }));
          const challenge = await receive();
          ws.send(JSON.stringify({ t: 'auth', mac: mac(secret, challenge.nonce as string, 'phone-1') }));
          answer = await receive();
        });
        expect(answer).toMatchObject({ t: 'hello_ack' });
      } finally {
        await restarted.stop();
      }
    });

    it('says so, and makes a new certificate, when the stored key is gone: phones paired before must pair again', async () => {
      await service.start();
      const first = service.status().fingerprint!;
      await service.stop();
      await secrets.delete(TLS_KEY_SECRET);

      const restarted = make();
      try {
        await restarted.start();
        expect(restarted.status().fingerprint).not.toBe(first);
        expect(restarted.status().certificateReplacedBecause).toContain('private key is missing');
        // A phone that pinned the old certificate is refused before it can send anything.
        await expect(talk(restarted.status().port!, first, async () => undefined)).rejects.toThrow('This is not the paired desktop');
      } finally {
        await restarted.stop();
      }
    });

    it('can be stopped and started again in the same run', async () => {
      await service.start();
      await service.stop();
      expect(service.status().running).toBe(false);
      const again = await service.start();
      expect(again.running).toBe(true);
    });

    it('does not start twice when asked twice at once', async () => {
      const [a, b] = await Promise.all([service.start(), service.start()]);
      expect(a.port).toBe(b.port);
      expect(a.running && b.running).toBe(true);
    });
  });

  describe('when it cannot start', () => {
    it('reports an unusable credential store instead of starting without one, and writes no certificate', async () => {
      const broken = new KeytarSecretStore('OS11 Sync', async () => {
        throw new Error('no keytar');
      });
      service = make({ secrets: broken });
      const status = await service.start();
      expect(status.running).toBe(false);
      expect(status.error).toContain('credential store');
      expect(fs.readdirSync(dir)).toEqual([]);
      expect(service.pairingCode()).toEqual({ ok: false, reason: 'not_running' });
      expect(new SecretStoreUnavailableError('x')).toBeInstanceOf(Error);
    });

    it('reports a port that is already taken, in words', async () => {
      await service.start();
      const taken = service.status().port!;
      const second = make({ port: taken, directory: fs.mkdtempSync(path.join(os.tmpdir(), 'os11-sync-service2-')) });
      try {
        const status = await second.start();
        expect(status.running).toBe(false);
        expect(status.error).toContain('already in use');
      } finally {
        await second.stop();
      }
    });
  });
});
