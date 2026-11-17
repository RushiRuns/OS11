import { describe, it, expect, beforeAll, beforeEach, afterEach } from 'vitest';
import Database from 'better-sqlite3';
import crypto from 'node:crypto';
import https from 'node:https';
import net from 'node:net';
import tls from 'node:tls';
import path from 'node:path';
import { WebSocket } from 'ws';
import { runMigrations } from '../../src/main/migrations/runner.js';
import { generateCertificate, type GeneratedCertificate } from '../../src/main/sync/certificate.js';
import { mac } from '../../src/main/sync/device-auth.js';
import { PairingToken, PAIRING_TOKEN_TTL_MS } from '../../src/main/sync/pairing-token.js';
import { PeerRegistry } from '../../src/main/sync/peers.js';
import { MemorySecretStore, type SecretStore } from '../../src/main/sync/secret-store.js';
import { SyncServer, SyncServerStartError, type SyncServerOptions } from '../../src/main/sync/sync-server.js';
import type { Frame, SyncLogEvent } from '../../src/main/sync/protocol.js';
import type { SessionFactory } from '../../src/main/sync/auth-gate.js';

const DESKTOP = { deviceId: 'desktop-7c1f0a52-0000-4000-8000-000000000001', name: "Krishna's PC" };

/** A stand-in for the phone: connects over TLS, pins the certificate like the phone does, speaks frames. */
class Phone {
  readonly frames: Frame[] = [];
  private waiting: Array<(f: Frame) => void> = [];
  readonly closed: Promise<{ code: number; reason: string }>;

  private constructor(readonly ws: WebSocket) {
    this.closed = new Promise((resolve) => ws.on('close', (code, reason) => resolve({ code, reason: reason.toString('utf8') })));
    ws.on('error', () => undefined);
    ws.on('message', (data, isBinary) => {
      if (isBinary) return;
      const frame = JSON.parse(data.toString('utf8')) as Frame;
      const waiter = this.waiting.shift();
      if (waiter) waiter(frame);
      else this.frames.push(frame);
    });
  }

  /** Connects like the phone: no authority, no host name check, only "is this exactly the pinned certificate". */
  static connect(port: number, pinnedFingerprint: string | null): Promise<Phone> {
    return new Promise((resolve, reject) => {
      const ws = new WebSocket(`wss://127.0.0.1:${port}`, { rejectUnauthorized: false, handshakeTimeout: 3000 });
      ws.once('error', reject);
      ws.once('open', () => {
        if (pinnedFingerprint !== null) {
          const socket = (ws as unknown as { _socket: tls.TLSSocket })._socket;
          const actual = crypto.createHash('sha256').update(socket.getPeerCertificate().raw).digest('hex');
          if (actual !== pinnedFingerprint) {
            ws.terminate();
            reject(new Error('This is not the paired desktop'));
            return;
          }
        }
        resolve(new Phone(ws));
      });
    });
  }

  send(frame: Frame): void {
    this.ws.send(JSON.stringify(frame));
  }

  sendRaw(data: string | Buffer, binary = false): void {
    this.ws.send(data, { binary });
  }

  next(timeoutMs = 2000): Promise<Frame> {
    const queued = this.frames.shift();
    if (queued) return Promise.resolve(queued);
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => reject(new Error('No frame arrived in time')), timeoutMs);
      this.waiting.push((f) => {
        clearTimeout(timer);
        resolve(f);
      });
    });
  }

  /** The server stays silent: nothing arrives for this long. */
  async expectSilence(ms = 150): Promise<void> {
    await expect(this.next(ms)).rejects.toThrow('No frame arrived');
  }

  close(): void {
    this.ws.terminate();
  }
}

describe('The sync server (SYNC.md sections 8 and 9)', () => {
  let cert: GeneratedCertificate;
  let db: Database.Database;
  let store: MemorySecretStore;
  let registry: PeerRegistry;
  let clock: { now: number };
  let token: PairingToken;
  let events: SyncLogEvent[];
  let server: SyncServer;
  let port: number;
  const phones: Phone[] = [];

  beforeAll(async () => {
    cert = await generateCertificate();
  });

  async function startServer(extra: Partial<SyncServerOptions> = {}, secrets: SecretStore = store) {
    registry = new PeerRegistry(db, secrets);
    server = new SyncServer({
      identity: cert,
      registry,
      pairingToken: token,
      desktop: DESKTOP,
      host: '127.0.0.1',
      port: 0,
      log: (e) => events.push(e),
      ...extra,
    });
    port = (await server.start()).port;
  }

  beforeEach(async () => {
    db = new Database(':memory:');
    db.pragma('foreign_keys = ON');
    runMigrations(db, path.resolve(__dirname, '../../src/main/migrations'));
    store = new MemorySecretStore();
    clock = { now: 1_800_000_000_000 };
    token = new PairingToken({ now: () => clock.now });
    events = [];
    await startServer();
  });

  afterEach(async () => {
    for (const p of phones.splice(0)) p.close();
    await server.stop();
    db.close();
  });

  async function connect(pin: string | null = cert.fingerprint): Promise<Phone> {
    const phone = await Phone.connect(port, pin);
    phones.push(phone);
    return phone;
  }

  /** What the phone does with the QR code: connect, send the token, receive the secret. */
  async function pair(deviceId: string, name = 'Pixel 8', otp = token.value): Promise<{ answer: Frame; phone: Phone }> {
    const phone = await connect();
    phone.send({ t: 'pair', otp, deviceId, deviceName: name });
    return { answer: await phone.next(), phone };
  }

  /** hello, challenge, auth. Returns the phone and what the server said after `auth`. */
  async function signIn(deviceId: string, secret: string, hello: Record<string, unknown> = {}) {
    const phone = await connect();
    phone.send({ t: 'hello', deviceId, protocolVersion: 1, syncSchemaVersion: 1, cursor: 0, ...hello });
    const challenge = await phone.next();
    expect(challenge.t).toBe('challenge');
    phone.send({ t: 'auth', mac: mac(secret, challenge.nonce as string, deviceId) });
    return { phone, challenge, answer: await phone.next() };
  }

  async function pairedPhone(deviceId = 'phone-1') {
    const { answer } = await pair(deviceId);
    return answer.deviceSecret as string;
  }

  describe('pairing with the QR code', () => {
    it('gives the phone this desktop\'s id and name and a 64-character device secret, then ends the connection', async () => {
      const { answer, phone } = await pair('phone-1', 'Pixel 8');

      expect(answer.t).toBe('pair_ok');
      expect(answer.deviceId).toBe(DESKTOP.deviceId); // must equal `dev` in the QR code
      expect(answer.deviceName).toBe("Krishna's PC");
      expect(answer.deviceSecret).toMatch(/^[0-9a-f]{64}$/);
      expect((await phone.closed).code).toBe(1000);
    });

    it('records the phone, keeps its secret only in the credential store, and uses a new token for the next code', async () => {
      const first = token.value;
      const secret = await pairedPhone('phone-1');

      expect(registry.list().map((p) => ({ id: p.id, name: p.name }))).toEqual([{ id: 'phone-1', name: 'Pixel 8' }]);
      expect(registry.secretFor('phone-1')).toBe(secret);
      expect(await store.get('peer.phone-1')).toBe(secret);
      expect(token.value).not.toBe(first);
      expect(JSON.stringify(db.prepare('SELECT * FROM devices').all())).not.toContain(secret);
    });

    it('works once: the same code on a second connection is refused as otp_invalid', async () => {
      const otp = token.value;
      await pair('phone-1', 'A', otp);
      const { answer, phone } = await pair('phone-2', 'B', otp);
      expect(answer).toMatchObject({ t: 'error', code: 'otp_invalid' });
      expect((await phone.closed).code).toBe(1008);
      expect(registry.isPaired('phone-2')).toBe(false);
    });

    it('is refused as otp_expired after five minutes', async () => {
      const otp = token.value;
      clock.now += PAIRING_TOKEN_TTL_MS + 1;
      const { answer } = await pair('phone-1', 'A', otp);
      expect(answer).toMatchObject({ t: 'error', code: 'otp_expired' });
      expect(registry.list()).toEqual([]);
    });

    it('is refused as otp_invalid for a code nobody made', async () => {
      const { answer } = await pair('phone-1', 'A', 'not-the-token');
      expect(answer).toMatchObject({ t: 'error', code: 'otp_invalid' });
      expect(registry.list()).toEqual([]);
    });

    it('lets only one of two phones that scan the same code at the same moment in', async () => {
      const otp = token.value;
      const [a, b] = await Promise.all([connect(), connect()]);
      a.send({ t: 'pair', otp, deviceId: 'phone-a', deviceName: 'A' });
      b.send({ t: 'pair', otp, deviceId: 'phone-b', deviceName: 'B' });
      const answers = await Promise.all([a.next(), b.next()]);
      expect(answers.map((x) => x.t).sort()).toEqual(['error', 'pair_ok']);
      expect(registry.list()).toHaveLength(1);
    });

    it('refuses a pairing without a token or with an unusable device id as bad_frame', async () => {
      for (const frame of [
        { t: 'pair', deviceId: 'phone-1', deviceName: 'A' },
        { t: 'pair', otp: token.value, deviceName: 'A' },
        { t: 'pair', otp: token.value, deviceId: 'a|b', deviceName: 'A' },
        { t: 'pair', otp: 42, deviceId: 'phone-1' },
      ]) {
        const phone = await connect();
        phone.send(frame as Frame);
        expect(await phone.next()).toMatchObject({ t: 'error', code: 'bad_frame' });
      }
      expect(registry.list()).toEqual([]);
    });

    it('is only possible as the first thing a connection does', async () => {
      const phone = await connect();
      phone.send({ t: 'hello', deviceId: 'phone-1', protocolVersion: 1, syncSchemaVersion: 1, cursor: 0 });
      // phone-1 is not paired, so this is refused already
      expect(await phone.next()).toMatchObject({ t: 'error', code: 'unknown_peer' });

      const secret = await pairedPhone('phone-2');
      const second = await connect();
      second.send({ t: 'hello', deviceId: 'phone-2', protocolVersion: 1, syncSchemaVersion: 1, cursor: 0 });
      await second.next(); // challenge
      second.send({ t: 'pair', otp: token.value, deviceId: 'phone-9', deviceName: 'x' });
      expect(await second.next()).toMatchObject({ t: 'error', code: 'auth_required' });
      expect(registry.isPaired('phone-9')).toBe(false);
      expect(secret).toBeTruthy();
    });

    it('closes without a secret when the credential store fails, and tells the log without naming any secret', async () => {
      await server.stop();
      const broken: SecretStore = {
        get: async () => null,
        set: async () => {
          throw new Error('credential store is locked');
        },
        delete: async () => undefined,
      };
      await startServer({}, broken);
      const phone = await connect();
      phone.send({ t: 'pair', otp: token.value, deviceId: 'phone-1', deviceName: 'A' });
      expect((await phone.closed).code).toBe(1011);
      expect(registry.list()).toEqual([]);
      expect(events.some((e) => e.event === 'error' && e.message.includes('Pairing failed'))).toBe(true);
    });
  });

  describe('challenge and answer', () => {
    it('sends a fresh 32-byte nonce after hello, accepts the right answer and replies with hello_ack', async () => {
      const secret = await pairedPhone('phone-1');
      db.prepare('UPDATE sync_peer_state SET last_received_seq = 17 WHERE peer_device_id = ?').run('phone-1');

      const { challenge, answer } = await signIn('phone-1', secret, { cursor: 5 });

      expect(challenge.nonce).toMatch(/^[0-9a-f]{64}$/);
      expect(answer).toEqual({ t: 'hello_ack', deviceId: DESKTOP.deviceId, protocolVersion: 1, syncSchemaVersion: 1, cursor: 17 });
      expect(registry.list()[0].lastConnected).not.toBeNull();
      expect(server.authenticatedCount).toBe(1);
    });

    it('uses a different nonce for every connection', async () => {
      const secret = await pairedPhone('phone-1');
      const a = await signIn('phone-1', secret);
      const b = await signIn('phone-1', secret);
      expect(a.challenge.nonce).not.toBe(b.challenge.nonce);
    });

    it('sends the same challenge again for a repeated hello before the answer', async () => {
      const secret = await pairedPhone('phone-1');
      const phone = await connect();
      const hello = { t: 'hello', deviceId: 'phone-1', protocolVersion: 1, syncSchemaVersion: 1, cursor: 0 };
      phone.send(hello);
      const first = await phone.next();
      phone.send(hello);
      const second = await phone.next();
      expect(second).toEqual(first);
      phone.send({ t: 'auth', mac: mac(secret, first.nonce as string, 'phone-1') });
      expect((await phone.next()).t).toBe('hello_ack');
    });

    it('accepts a repeated correct answer (the hello_ack was lost) and answers again', async () => {
      const secret = await pairedPhone('phone-1');
      const { phone, challenge, answer } = await signIn('phone-1', secret);
      expect(answer.t).toBe('hello_ack');
      phone.send({ t: 'auth', mac: mac(secret, challenge.nonce as string, 'phone-1') });
      expect((await phone.next()).t).toBe('hello_ack');
    });

    it('refuses a wrong answer with auth_failed and closes, but does not lock the phone out', async () => {
      const secret = await pairedPhone('phone-1');
      const phone = await connect();
      phone.send({ t: 'hello', deviceId: 'phone-1', protocolVersion: 1, syncSchemaVersion: 1, cursor: 0 });
      const challenge = await phone.next();
      phone.send({ t: 'auth', mac: mac('00'.repeat(32), challenge.nonce as string, 'phone-1') });
      expect(await phone.next()).toMatchObject({ t: 'error', code: 'auth_failed' });
      expect((await phone.closed).code).toBe(1008);

      expect((await signIn('phone-1', secret)).answer.t).toBe('hello_ack');
    });

    it('refuses an answer made for another phone id, a missing answer and a malformed one', async () => {
      const secret = await pairedPhone('phone-1');
      for (const makeAuth of [
        (nonce: string) => ({ t: 'auth', mac: mac(secret, nonce, 'phone-2') }),
        (_nonce: string) => ({ t: 'auth' }),
        (_nonce: string) => ({ t: 'auth', mac: 'not hex' }),
        (_nonce: string) => ({ t: 'auth', mac: 12345 }),
      ]) {
        const phone = await connect();
        phone.send({ t: 'hello', deviceId: 'phone-1', protocolVersion: 1, syncSchemaVersion: 1, cursor: 0 });
        const challenge = await phone.next();
        phone.send(makeAuth(challenge.nonce as string) as Frame);
        expect(await phone.next()).toMatchObject({ t: 'error', code: 'auth_failed' });
      }
    });

    it('refuses a phone it does not know with unknown_peer, whatever it sends as an id', async () => {
      await pairedPhone('phone-1');
      for (const deviceId of ['phone-2', '', 'a|b', 'x'.repeat(500), null, 7]) {
        const phone = await connect();
        phone.send({ t: 'hello', deviceId, protocolVersion: 1, syncSchemaVersion: 1, cursor: 0 } as Frame);
        expect(await phone.next(), String(deviceId)).toMatchObject({ t: 'error', code: 'unknown_peer' });
        expect((await phone.closed).code).toBe(1008);
      }
    });

    it('refuses an answer sent before any challenge with auth_required', async () => {
      const phone = await connect();
      phone.send({ t: 'auth', mac: 'aa'.repeat(32) });
      expect(await phone.next()).toMatchObject({ t: 'error', code: 'auth_required' });
    });

    it('does nothing for any other frame before the answer is right (auth_required), but still answers ping', async () => {
      const secret = await pairedPhone('phone-1');
      const phone = await connect();
      phone.send({ t: 'ping' });
      expect((await phone.next()).t).toBe('pong');
      phone.send({ t: 'hello', deviceId: 'phone-1', protocolVersion: 1, syncSchemaVersion: 1, cursor: 0 });
      await phone.next(); // challenge
      phone.send({ t: 'ping' });
      expect((await phone.next()).t).toBe('pong');
      phone.send({ t: 'changes', batchId: 'b1', fromSeq: 1, toSeq: 1, items: [] });
      expect(await phone.next()).toMatchObject({ t: 'error', code: 'auth_required' });
      expect((await phone.closed).code).toBe(1008);
      expect(secret).toBeTruthy();
    });

    it('does not tell a phone that it speaks the wrong version until the answer is right', async () => {
      const secret = await pairedPhone('phone-1');
      const phone = await connect();
      phone.send({ t: 'hello', deviceId: 'phone-1', protocolVersion: 9, syncSchemaVersion: 9, cursor: 0 });
      const challenge = await phone.next();
      phone.send({ t: 'auth', mac: mac('00'.repeat(32), challenge.nonce as string, 'phone-1') });
      expect(await phone.next()).toMatchObject({ t: 'error', code: 'auth_failed' });
      expect(secret).toBeTruthy();
    });

    it('refuses a different protocol or synced-data version after the answer with version_mismatch', async () => {
      const secret = await pairedPhone('phone-1');
      for (const hello of [{ protocolVersion: 2 }, { syncSchemaVersion: 2 }, { protocolVersion: '1' }]) {
        const { answer, phone } = await signIn('phone-1', secret, hello);
        expect(answer).toMatchObject({ t: 'error', code: 'version_mismatch' });
        expect((await phone.closed).code).toBe(1008);
      }
    });
  });

  describe('after the answer is right', () => {
    it('hands every later frame to the session, and nothing before', async () => {
      await server.stop();
      const seen: Frame[] = [];
      let closedCount = 0;
      const sessionFactory: SessionFactory = (peer) => ({
        onHello: () => peer.send({ t: 'hello_ack', cursor: 0 }),
        onFrame: (f) => void seen.push(f),
        onClose: () => void (closedCount += 1),
      });
      await startServer({ sessionFactory });
      const secret = await pairedPhone('phone-1');

      const early = await connect();
      early.send({ t: 'changes', batchId: 'early', items: [] });
      await early.next(); // auth_required
      expect(seen).toEqual([]);

      const { phone, answer } = await signIn('phone-1', secret);
      expect(answer.t).toBe('hello_ack');
      phone.send({ t: 'changes', batchId: 'b1', fromSeq: 1, toSeq: 1, items: [] });
      phone.send({ t: 'ack', batchId: 'b0', upToSeq: 3 });
      await new Promise((r) => setTimeout(r, 100));
      expect(seen.map((f) => f.t)).toEqual(['changes', 'ack']);

      phone.send({ t: 'bye' });
      expect((await phone.closed).code).toBe(1000);
      expect(closedCount).toBe(1);
    });

    it('ends the connection for bye and for an error frame', async () => {
      const secret = await pairedPhone('phone-1');
      for (const end of [{ t: 'bye' }, { t: 'error', code: 'x', message: 'y' }]) {
        const { phone } = await signIn('phone-1', secret);
        phone.send(end);
        expect((await phone.closed).code).toBe(1000);
      }
    });

    it('closes the connections of a phone that is unpaired, and does not let it back in', async () => {
      const secret = await pairedPhone('phone-1');
      const { phone } = await signIn('phone-1', secret);

      await registry.unpair('phone-1');
      expect(server.kick('phone-1')).toBe(1);
      expect(await phone.closed).toMatchObject({ code: 1008, reason: 'unpaired' });

      const again = await connect();
      again.send({ t: 'hello', deviceId: 'phone-1', protocolVersion: 1, syncSchemaVersion: 1, cursor: 0 });
      expect(await again.next()).toMatchObject({ t: 'error', code: 'unknown_peer' });
    });
  });

  describe('bad input', () => {
    it('closes on text that is not a frame: not JSON, not an object, no t', async () => {
      for (const text of ['not json', '[1,2,3]', '42', '{"x":1}', '{"t":7}', '{"t":""}', '"hello"']) {
        const phone = await connect();
        phone.sendRaw(text);
        expect(await phone.next(), text).toMatchObject({ t: 'error', code: 'bad_frame' });
        expect((await phone.closed).code, text).toBe(1008);
      }
    });

    it('closes on a frame bigger than the limit (code 1009)', async () => {
      await server.stop();
      await startServer({ limits: { maxFrameBytes: 2000 } });
      const phone = await connect();
      phone.sendRaw(JSON.stringify({ t: 'ping', filler: 'x'.repeat(5000) }));
      expect((await phone.closed).code).toBe(1009);
    });

    it('refuses a binary frame from a phone that has not proved who it is (chunks of files are for paired phones only)', async () => {
      const phone = await connect();
      phone.sendRaw(Buffer.from([1, 2, 3]), true);
      expect(await phone.next()).toMatchObject({ t: 'error', code: 'auth_required' });
      expect((await phone.closed).code).toBe(1008);
    });

    it('survives a stream of garbage and still serves the next phone', async () => {
      for (let i = 0; i < 20; i++) {
        const phone = await connect();
        phone.sendRaw(crypto.randomBytes(64).toString('latin1'));
        phone.close();
      }
      const secret = await pairedPhone('phone-1');
      expect((await signIn('phone-1', secret)).answer.t).toBe('hello_ack');
    });
  });

  describe('limits on strangers', () => {
    it('drops a connection that stays silent, telling it why', async () => {
      await server.stop();
      await startServer({ limits: { handshakeTimeoutMs: 150 } });
      const phone = await connect();
      expect(await phone.next(2000)).toMatchObject({ t: 'error', code: 'auth_required' });
      expect((await phone.closed).code).toBe(1008);
    });

    it('does not time out a phone that has been accepted', async () => {
      await server.stop();
      await startServer({ limits: { handshakeTimeoutMs: 150 } });
      const secret = await pairedPhone('phone-1');
      const { phone } = await signIn('phone-1', secret);
      await new Promise((r) => setTimeout(r, 400));
      phone.send({ t: 'ping' });
      expect((await phone.next()).t).toBe('pong');
    });

    it('turns away new connections, without reading them, while too many strangers are waiting', async () => {
      await server.stop();
      await startServer({ limits: { maxUnauthenticated: 2, handshakeTimeoutMs: 5000 } });
      const a = await connect();
      const b = await connect();
      const c = await connect();
      expect(await c.closed).toMatchObject({ code: 1013, reason: 'busy' });

      a.close();
      await a.closed;
      await new Promise((r) => setTimeout(r, 100));
      const d = await connect();
      d.send({ t: 'ping' });
      expect((await d.next()).t).toBe('pong');
      expect(b.ws.readyState).toBe(WebSocket.OPEN);
    });

    it('does not count an accepted phone against the strangers', async () => {
      await server.stop();
      await startServer({ limits: { maxUnauthenticated: 1, handshakeTimeoutMs: 5000 } });
      const secret = await pairedPhone('phone-1');
      const { phone } = await signIn('phone-1', secret);
      const stranger = await connect();
      stranger.send({ t: 'ping' });
      expect((await stranger.next()).t).toBe('pong');
      expect(phone.ws.readyState).toBe(WebSocket.OPEN);
    });

    it('drops a connection that does not answer the server\'s ping', async () => {
      await server.stop();
      await startServer({ limits: { pingIntervalMs: 80 } });
      const secret = await pairedPhone('phone-1');
      const { phone } = await signIn('phone-1', secret);
      // A phone that goes silent: it stops answering pings (a real one answers automatically).
      (phone.ws as unknown as { pong: () => void }).pong = () => undefined;
      (phone.ws as unknown as { _receiver: { removeAllListeners: (e: string) => void } })._receiver.removeAllListeners('ping');
      const result = await Promise.race([phone.closed, new Promise((r) => setTimeout(() => r('still open'), 1500))]);
      expect(result).not.toBe('still open');
    });
  });

  describe('transport security', () => {
    it('is refused by a client that pinned a different certificate, before it can send anything', async () => {
      const other = await generateCertificate();
      await expect(Phone.connect(port, other.fingerprint)).rejects.toThrow('This is not the paired desktop');
      expect(events.some((e) => e.event === 'authenticated' || e.event === 'paired')).toBe(false);
    });

    it('speaks no cleartext: ws:// gets no WebSocket and plain bytes get no HTTP answer', async () => {
      await expect(
        new Promise((resolve, reject) => {
          const ws = new WebSocket(`ws://127.0.0.1:${port}`);
          ws.once('open', () => resolve('opened'));
          ws.once('error', reject);
        })
      ).rejects.toBeDefined();

      const received = await new Promise<string>((resolve) => {
        const socket = net.connect(port, '127.0.0.1', () =>
          socket.write('GET / HTTP/1.1\r\nHost: x\r\nConnection: Upgrade\r\nUpgrade: websocket\r\nSec-WebSocket-Version: 13\r\nSec-WebSocket-Key: dGhlIHNhbXBsZSBub25jZQ==\r\n\r\n')
        );
        let text = '';
        socket.on('data', (d) => (text += d.toString('latin1')));
        socket.on('close', () => resolve(text));
        socket.on('error', () => resolve(text));
        setTimeout(() => {
          socket.destroy();
          resolve(text);
        }, 1500);
      });
      expect(received).not.toContain('101');
      expect(received).not.toContain('HTTP/1.1');
    });

    it('answers a plain HTTPS request with "upgrade required" and nothing else', async () => {
      const response = await new Promise<{ status: number; body: string }>((resolve, reject) => {
        https
          .get({ host: '127.0.0.1', port, path: '/anything', rejectUnauthorized: false }, (res) => {
            let body = '';
            res.on('data', (d) => (body += d));
            res.on('end', () => resolve({ status: res.statusCode ?? 0, body }));
          })
          .on('error', reject);
      });
      expect(response).toEqual({ status: 426, body: 'Upgrade Required' });
    });

    it('refuses TLS older than 1.2', async () => {
      await expect(
        new Promise((resolve, reject) => {
          const s = tls.connect({ host: '127.0.0.1', port, rejectUnauthorized: false, maxVersion: 'TLSv1.1', minVersion: 'TLSv1' });
          s.once('secureConnect', () => resolve('connected'));
          s.once('error', reject);
        })
      ).rejects.toBeDefined();
    });

    it('offers the certificate it was given, and no other', async () => {
      const seen = await new Promise<string>((resolve, reject) => {
        const s = tls.connect({ host: '127.0.0.1', port, rejectUnauthorized: false }, () => {
          resolve(crypto.createHash('sha256').update(s.getPeerCertificate().raw).digest('hex'));
          s.destroy();
        });
        s.once('error', reject);
      });
      expect(seen).toBe(cert.fingerprint);
    });
  });

  describe('secrets stay secret', () => {
    it('never writes a token, a device secret, a nonce, an answer or the private key to the log', async () => {
      const otp = token.value;
      const { answer } = await pair('phone-1', 'Pixel 8', otp);
      const secret = answer.deviceSecret as string;
      const { challenge } = await signIn('phone-1', secret);
      const answerMac = mac(secret, challenge.nonce as string, 'phone-1');
      // plus some refusals, which log too
      const bad = await connect();
      bad.send({ t: 'hello', deviceId: 'nobody', protocolVersion: 1, syncSchemaVersion: 1, cursor: 0 });
      await bad.next();
      const wrong = await connect();
      wrong.send({ t: 'pair', otp: 'wrong-code-1234', deviceId: 'x', deviceName: 'y' });
      await wrong.next();
      await new Promise((r) => setTimeout(r, 50));

      const log = JSON.stringify(events);
      expect(events.some((e) => e.event === 'paired')).toBe(true);
      expect(events.some((e) => e.event === 'authenticated')).toBe(true);
      expect(events.some((e) => e.event === 'refused')).toBe(true);
      for (const secretText of [otp, secret, challenge.nonce as string, answerMac, 'wrong-code-1234', 'PRIVATE KEY', cert.keyPem.slice(40, 120)]) {
        expect(log).not.toContain(secretText);
      }
    });
  });

  describe('starting and stopping', () => {
    it('reports the port it listens on, and stops listening', async () => {
      expect(server.listening).toBe(true);
      expect(server.port).toBe(port);
      await server.stop();
      expect(server.listening).toBe(false);
      await expect(Phone.connect(port, cert.fingerprint)).rejects.toBeDefined();
    });

    it('closes the connections that are open when it stops', async () => {
      const phone = await connect();
      await server.stop();
      const result = await Promise.race([phone.closed, new Promise((r) => setTimeout(() => r('still open'), 1000))]);
      expect(result).not.toBe('still open');
    });

    it('says plainly when the port is taken by another program', async () => {
      const second = new SyncServer({ identity: cert, registry, pairingToken: token, desktop: DESKTOP, host: '127.0.0.1', port });
      await expect(second.start()).rejects.toThrow(SyncServerStartError);
      await expect(second.start()).rejects.toThrow(/already in use/);
      expect(second.listening).toBe(false);
    });

    it('refuses to start twice', async () => {
      await expect(server.start()).rejects.toThrow('already running');
    });
  });
});
