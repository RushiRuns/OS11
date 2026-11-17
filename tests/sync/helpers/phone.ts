import crypto from 'node:crypto';
import type tls from 'node:tls';
import { WebSocket } from 'ws';
import { mac } from '../../../src/main/sync/device-auth.js';
import type { Frame } from '../../../src/main/sync/protocol.js';
import type { SyncService } from '../../../src/main/sync/sync-service.js';
import { SyncSession } from '../../../src/main/sync/sync-session.js';
import type { TestDevice } from './devices.js';

/** Waits for a condition, checking often; throws with a name for it if it does not come true in time. */
export const until = async (what: string, check: () => boolean, ms = 6000): Promise<void> => {
  const start = Date.now();
  while (!check()) {
    if (Date.now() - start > ms) throw new Error(`Gave up waiting for: ${what}`);
    await new Promise((r) => setTimeout(r, 20));
  }
};

/** The phone's side of one connection: pins the certificate, answers the challenge, and runs the session on its data. */
export class PhoneConnection {
  private ws!: WebSocket;
  private session!: SyncSession;
  private timer: ReturnType<typeof setInterval> | null = null;
  readonly received: Frame[] = [];
  closeCode: number | null = null;

  constructor(
    private readonly phone: TestDevice,
    private readonly desktopId: string,
    private readonly port: number,
    private readonly fingerprint: string,
    private readonly secret: string
  ) {}

  async open(): Promise<void> {
    this.ws = await new Promise<WebSocket>((resolve, reject) => {
      const socket = new WebSocket(`wss://127.0.0.1:${this.port}`, { rejectUnauthorized: false });
      socket.once('error', reject);
      socket.once('open', () => {
        const raw = (socket as unknown as { _socket: tls.TLSSocket })._socket.getPeerCertificate().raw;
        if (crypto.createHash('sha256').update(raw).digest('hex') !== this.fingerprint) {
          socket.terminate();
          reject(new Error('This is not the paired desktop'));
          return;
        }
        resolve(socket);
      });
    });
    this.session = new SyncSession(this.phone.store, this.desktopId);
    const send = (frames: Frame[]) => {
      for (const frame of frames) if (this.ws.readyState === WebSocket.OPEN) this.ws.send(JSON.stringify(frame));
    };
    this.ws.on('message', (data) => {
      const frame = JSON.parse(data.toString('utf8')) as Frame;
      this.received.push(frame);
      if (frame.t === 'challenge') this.ws.send(JSON.stringify({ t: 'auth', mac: mac(this.secret, frame.nonce as string, this.phone.id) }));
      else send(this.session.receive(frame));
    });
    this.ws.on('close', (code) => {
      this.closeCode = code;
      if (this.timer) clearInterval(this.timer);
    });
    send(this.session.start());
    // what the phone's timers do: look for new local changes, and send again what was not answered
    let quiet = 0;
    this.timer = setInterval(() => {
      const frames = this.session.poll();
      if (frames.length > 0) {
        quiet = 0;
        send(frames);
      } else if (++quiet % 25 === 0 && !this.session.isIdle()) send(this.session.retry());
    }, 20);
  }

  /** Sends a frame of the phone's own making (a `resync_request`, a blob request) on the open connection. */
  sendFrame(frame: Frame): void {
    this.ws.send(JSON.stringify(frame));
  }

  close(): void {
    if (this.timer) clearInterval(this.timer);
    this.ws?.terminate();
  }

  get refusedWith(): string | undefined {
    return this.received.find((f) => f.t === 'error')?.code as string | undefined;
  }
}


/**
 * The phone scans the QR code: connects, pins the certificate, pairs with the one-time token, and remembers the desktop
 * (keeping its cursors under the desktop's id). Returns the device secret the phone would keep.
 */
export async function pairPhone(service: SyncService, phone: TestDevice, desktop: TestDevice): Promise<string> {
  const code = service.pairingCode();
  if (!code.ok) throw new Error('no code');
  const ws = await new Promise<WebSocket>((resolve, reject) => {
    const socket = new WebSocket(`wss://127.0.0.1:${code.payload.port}`, { rejectUnauthorized: false });
    socket.once('error', reject);
    socket.once('open', () => {
      const raw = (socket as unknown as { _socket: tls.TLSSocket })._socket.getPeerCertificate().raw;
      if (crypto.createHash('sha256').update(raw).digest('hex') !== code.payload.fp) {
        socket.terminate();
        reject(new Error('This is not the paired desktop'));
        return;
      }
      resolve(socket);
    });
  });
  const answer = await new Promise<Frame>((resolve) => {
    ws.on('message', (data) => resolve(JSON.parse(data.toString('utf8')) as Frame)); // the first answer settles it
    ws.send(JSON.stringify({ t: 'pair', otp: code.payload.otp, deviceId: phone.id, deviceName: phone.name }));
  });
  ws.terminate();
  phone.pairWith(desktop);
  return answer.deviceSecret as string;
}
