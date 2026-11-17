import { newNonce as randomNonce, verify } from './device-auth.js';
import { isAcceptableDeviceId, cleanDeviceName } from './peers.js';
import type { PairingVerdict } from './pairing-token.js';
import { CLOSE, errorFrame, type ErrorCode, type Frame, type SyncLogger } from './protocol.js';

/**
 * What the server does with the frames of one connection before the phone has proved who it is, and the rules for
 * proving it. A port of the Android reference `ServerAuthGate` (domain/.../AuthGates.kt) and of the pairing step of the
 * mock desktop, as SYNC.md section 9 states them:
 *  - the server sends `challenge` after the first `hello` and processes nothing but `hello`, `auth`, `ping`, `bye`,
 *    `error` (and `pair`, first) until a correct `auth`;
 *  - a repeated `hello` before that gets the same `challenge` again;
 *  - a correct `auth` is accepted again if it repeats (the `hello_ack` was lost) and answered again;
 *  - a wrong `auth` gets `auth_failed` and the connection is closed;
 *  - a `pair` token works once and expires after five minutes;
 *  - the secret is compared in constant time.
 * The server is authenticated by the pinned certificate, not by this.
 *
 * One gate per connection, frames fed in order. After a correct `auth` everything goes to the session.
 */

/** What takes over after a correct `auth` (the sync session; before that there is nothing to take over). */
export interface SessionHandler {
  /** The phone's first `hello`, handed over once its `auth` was right; again if the same `auth` is repeated. */
  onHello(hello: Frame): void | Promise<void>;
  /** Every other frame once authenticated. */
  onFrame(frame: Frame): void | Promise<void>;
  /** A binary frame (a chunk of an attachment file) once authenticated. */
  onBinary?(data: Buffer): void | Promise<void>;
  /** The connection is gone. */
  onClose(): void;
  /** Called after a local write: send what is new. */
  poll?(): void | Promise<void>;
  /** Called by a timer while an answer is overdue: send the unanswered frame again. */
  retry?(): void | Promise<void>;
}

export interface SessionPeer {
  deviceId: string;
  send(frame: Frame): void;
  /** One binary frame (a chunk of an attachment file). */
  sendBinary(data: Buffer): void;
  close(code: number, reason: string): void;
}

export type SessionFactory = (peer: SessionPeer) => SessionHandler;

export interface GateContext {
  send(frame: Frame): void;
  sendBinary(data: Buffer): void;
  close(code: number, reason: string): void;
  /** The device secret of a paired phone (hex), or null if it is not paired. */
  secretFor(deviceId: string): string | null;
  /** Pairs a phone and returns its new device secret. */
  pair(deviceId: string, deviceName: string): Promise<string>;
  consumePairingToken(candidate: unknown): PairingVerdict;
  desktop: { deviceId: string; name: string };
  createSession: SessionFactory;
  log: SyncLogger;
  newNonce?: () => string;
}

type Stage = 'new' | 'challenged' | 'open' | 'closed';

export class ServerAuthGate {
  private stage: Stage = 'new';
  private hello: Frame | null = null;
  private secret: string | null = null;
  private nonce = '';
  private session: SessionHandler | null = null;
  private peerId: string | null = null;

  constructor(private readonly ctx: GateContext) {}

  /** True once the phone answered the challenge correctly. */
  get authenticated(): boolean {
    return this.stage === 'open';
  }

  /** The phone's device id once its `hello` was accepted (before that, null). */
  get deviceId(): string | null {
    return this.peerId;
  }

  get finished(): boolean {
    return this.stage === 'closed';
  }

  async receive(frame: Frame): Promise<void> {
    if (this.stage === 'closed') return;
    switch (frame.t) {
      case 'ping':
        this.ctx.send({ t: 'pong' });
        return;
      case 'pong':
        return;
      case 'bye':
      case 'error':
        this.end(CLOSE.NORMAL, frame.t);
        return;
      case 'pair':
        await this.onPair(frame);
        return;
      case 'hello':
        if (this.stage === 'new') this.onFirstHello(frame);
        else if (this.stage === 'challenged') this.ctx.send({ t: 'challenge', nonce: this.nonce }); // the challenge was lost: same nonce
        else await this.session?.onFrame(frame);
        return;
      case 'auth':
        await this.onAuth(frame);
        return;
      default:
        if (this.stage === 'open') await this.session?.onFrame(frame);
        else this.refuse('auth_required', 'Answer the challenge before sending anything else');
    }
  }

  /** A binary frame: only a phone that has proved who it is may send one. Returns false if it was refused. */
  async receiveBinary(data: Buffer): Promise<boolean> {
    if (this.stage === 'closed') return false;
    if (this.stage !== 'open') {
      this.refuse('auth_required', 'Answer the challenge before sending anything else');
      return false;
    }
    await this.session?.onBinary?.(data);
    return true;
  }

  /** After a local write: lets the session send what is new. Does nothing before the phone is accepted. */
  async pollSession(): Promise<void> {
    if (this.stage === 'open') await this.session?.poll?.();
  }

  /** While an answer is overdue: lets the session send the unanswered frame again. */
  async retrySession(): Promise<void> {
    if (this.stage === 'open') await this.session?.retry?.();
  }

  /** The connection went away (any reason). */
  onTransportClosed(): void {
    if (this.stage === 'open') this.session?.onClose();
    this.stage = 'closed';
    this.secret = null;
  }

  /** The phone did not get through in time: tell it, and close. */
  timeOut(): void {
    if (this.stage !== 'open' && this.stage !== 'closed') this.refuse('auth_required', 'Too slow: nothing was accepted in time');
  }

  // --- first pairing ---------------------------------------------------------------------------------------------

  private async onPair(frame: Frame): Promise<void> {
    if (this.stage !== 'new') {
      this.refuse('auth_required', 'Pairing is the first thing a connection does');
      return;
    }
    const { otp, deviceId, deviceName } = frame as { otp?: unknown; deviceId?: unknown; deviceName?: unknown };
    if (typeof otp !== 'string' || otp.length === 0 || !isAcceptableDeviceId(deviceId)) {
      this.refuse('bad_frame', 'Pairing needs a token and a device id');
      return;
    }
    const verdict = this.ctx.consumePairingToken(otp);
    if (verdict !== 'ok') {
      this.refuse(verdict === 'expired' ? 'otp_expired' : 'otp_invalid', 'Unknown, used or expired token');
      return;
    }
    const name = cleanDeviceName(deviceName);
    let secret: string;
    try {
      secret = await this.ctx.pair(deviceId, name);
    } catch (err) {
      this.ctx.log({ event: 'error', message: `Pairing failed: ${err instanceof Error ? err.message : String(err)}` });
      this.end(CLOSE.INTERNAL, 'pairing failed');
      return;
    }
    this.ctx.log({ event: 'paired', deviceId, deviceName: name });
    this.ctx.send({ t: 'pair_ok', deviceId: this.ctx.desktop.deviceId, deviceName: this.ctx.desktop.name, deviceSecret: secret });
    this.end(CLOSE.NORMAL, 'paired');
  }

  // --- challenge and answer ---------------------------------------------------------------------------------------

  private onFirstHello(hello: Frame): void {
    const deviceId = hello.deviceId;
    const secret = isAcceptableDeviceId(deviceId) ? this.ctx.secretFor(deviceId) : null;
    if (secret === null || !isAcceptableDeviceId(deviceId)) {
      this.refuse('unknown_peer', 'This device is not paired');
      return;
    }
    this.hello = hello;
    this.peerId = deviceId;
    this.secret = secret;
    this.nonce = (this.ctx.newNonce ?? randomNonce)();
    this.stage = 'challenged';
    this.ctx.send({ t: 'challenge', nonce: this.nonce });
  }

  /** Also valid once open: a phone that never got the `hello_ack` sends the same `auth` again and gets it again. */
  private async onAuth(auth: Frame): Promise<void> {
    if (this.stage === 'new' || this.hello === null || this.secret === null || this.peerId === null) {
      this.refuse('auth_required', 'No challenge was sent');
      return;
    }
    if (!verify(this.secret, this.nonce, this.peerId, auth.mac)) {
      this.refuse('auth_failed', 'Wrong answer');
      return;
    }
    if (this.stage !== 'open') {
      this.stage = 'open';
      this.session = this.ctx.createSession({
        deviceId: this.peerId,
        send: (f) => this.ctx.send(f),
        sendBinary: (d) => this.ctx.sendBinary(d),
        close: (code, reason) => this.end(code, reason),
      });
      this.ctx.log({ event: 'authenticated', deviceId: this.peerId });
    }
    await this.session?.onHello(this.hello);
  }

  // --- ending -----------------------------------------------------------------------------------------------------

  private refuse(code: ErrorCode, message: string): void {
    if (this.stage === 'closed') return;
    this.ctx.send(errorFrame(code, message));
    this.ctx.log({ event: 'refused', code, ...(this.peerId ? { deviceId: this.peerId } : {}) });
    this.end(CLOSE.POLICY, code);
  }

  private end(code: number, reason: string): void {
    if (this.stage === 'closed') return;
    const wasOpen = this.stage === 'open';
    this.stage = 'closed';
    this.secret = null;
    if (wasOpen) this.session?.onClose();
    this.ctx.close(code, reason);
  }
}
