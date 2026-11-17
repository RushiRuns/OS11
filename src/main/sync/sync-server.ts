import https from 'node:https';
import type { IncomingMessage } from 'node:http';
import { WebSocketServer, WebSocket } from 'ws';
import { ServerAuthGate, type SessionFactory } from './auth-gate.js';
import { handshakeSessionFactory } from './handshake-session.js';
import type { PairingToken } from './pairing-token.js';
import type { PeerRegistry } from './peers.js';
import { CLOSE, DEFAULT_PORT, MAX_FRAME_BYTES, errorFrame, parseFrame, type Frame, type SyncLogger } from './protocol.js';

/**
 * The sync server: `wss://` only, with the self-signed certificate. There is no cleartext listener and no fallback:
 * a plain `ws://` or `http://` connection to this port gets no protocol at all, and a client that pins another
 * certificate never gets as far as sending a frame (SYNC.md section 9, "Security").
 *
 * This file is the connection: TLS, the WebSocket, limits and liveness. What a frame means is decided by the
 * `ServerAuthGate` in front of the session (auth-gate.ts).
 */

export interface SyncServerOptions {
  identity: { certPem: string; keyPem: string };
  registry: PeerRegistry;
  pairingToken: PairingToken;
  /** This desktop: `local_identity.id` and the name shown on the phone. */
  desktop: { deviceId: string; name: string };
  /** The session that takes over after authentication. Defaults to the handshake alone. */
  sessionFactory?: SessionFactory;
  /** Where to listen. Default: every IPv4 address of this computer (it has to be reachable from the Wi-Fi). */
  host?: string;
  /** Default 7411; 0 lets the operating system choose (tests). */
  port?: number;
  log?: SyncLogger;
  limits?: {
    /** Connections that have not yet proved who they are; a stranger cannot hold more than this many open. */
    maxUnauthenticated?: number;
    /** How long a connection may stay without being accepted. */
    handshakeTimeoutMs?: number;
    /** How often a silent connection is pinged; one that does not answer by the next round is dropped. */
    pingIntervalMs?: number;
    /** How often an unanswered batch is sent again (the phone does the same, SYNC.md section 10). */
    retryEveryMs?: number;
    maxFrameBytes?: number;
  };
}

export class SyncServerStartError extends Error {
  constructor(message: string, readonly code?: string) {
    super(message);
    this.name = 'SyncServerStartError';
  }
}

interface Connection {
  ws: WebSocket;
  gate: ServerAuthGate;
  alive: boolean;
  /** Everything that touches the session (frames, timers) runs one after the other through this. */
  queue: Promise<void>;
}

export class SyncServer {
  private httpsServer: https.Server | null = null;
  private wss: WebSocketServer | null = null;
  private heartbeat: NodeJS.Timeout | null = null;
  private retryTimer: NodeJS.Timeout | null = null;
  private readonly connections = new Set<Connection>();
  private unauthenticated = 0;
  private boundPort: number | null = null;

  constructor(private readonly options: SyncServerOptions) {}

  /** The port this server listens on, once started. */
  get port(): number | null {
    return this.boundPort;
  }

  get listening(): boolean {
    return this.httpsServer !== null && this.boundPort !== null;
  }

  /** How many phones are connected and past the challenge. */
  get authenticatedCount(): number {
    return [...this.connections].filter((c) => c.gate.authenticated).length;
  }

  /** The ids of the phones that are connected and past the challenge. */
  get authenticatedDeviceIds(): string[] {
    const ids = new Set<string>();
    for (const c of this.connections) {
      const id = c.gate.authenticated ? c.gate.deviceId : null;
      if (id) ids.add(id);
    }
    return [...ids];
  }

  async start(): Promise<{ host: string; port: number }> {
    if (this.httpsServer) throw new SyncServerStartError('The sync server is already running');
    const host = this.options.host ?? '0.0.0.0';
    const log = this.options.log ?? (() => undefined);
    const limits = this.options.limits ?? {};

    const server = https.createServer(
      {
        key: this.options.identity.keyPem,
        cert: this.options.identity.certPem,
        minVersion: 'TLSv1.2',
        // A connection that starts TLS and then stops talking is dropped, not kept.
        handshakeTimeout: 10_000,
      },
      (_request, response) => {
        // Not a WebSocket upgrade: nothing to see here.
        response.writeHead(426, { 'Content-Type': 'text/plain', Connection: 'close' });
        response.end('Upgrade Required');
      }
    );
    server.on('tlsClientError', (err) => log({ event: 'tls_error', message: err.message }));
    server.on('clientError', (_err, socket) => socket.destroy());
    server.on('error', (err) => log({ event: 'error', message: err.message }));

    const wss = new WebSocketServer({ server, maxPayload: limits.maxFrameBytes ?? MAX_FRAME_BYTES, perMessageDeflate: false });
    wss.on('connection', (ws, request) => this.onConnection(ws, request));
    wss.on('error', (err) => log({ event: 'error', message: err.message }));

    await new Promise<void>((resolve, reject) => {
      const failed = (err: NodeJS.ErrnoException) => {
        reject(
          new SyncServerStartError(
            err.code === 'EADDRINUSE'
              ? `Port ${this.options.port ?? DEFAULT_PORT} is already in use by another program`
              : `The sync server could not start: ${err.message}`,
            err.code
          )
        );
      };
      server.once('error', failed);
      server.listen(this.options.port ?? DEFAULT_PORT, host, () => {
        server.off('error', failed);
        resolve();
      });
    }).catch((err) => {
      wss.close();
      server.close();
      throw err;
    });

    this.httpsServer = server;
    this.wss = wss;
    this.boundPort = (server.address() as { port: number }).port;
    this.heartbeat = setInterval(() => this.checkAlive(), limits.pingIntervalMs ?? 30_000);
    this.heartbeat.unref();
    this.retryTimer = setInterval(() => this.eachSession((gate) => gate.retrySession()), limits.retryEveryMs ?? 5_000);
    this.retryTimer.unref();
    log({ event: 'listening', host, port: this.boundPort });
    return { host, port: this.boundPort };
  }

  async stop(): Promise<void> {
    if (this.heartbeat) clearInterval(this.heartbeat);
    this.heartbeat = null;
    if (this.retryTimer) clearInterval(this.retryTimer);
    this.retryTimer = null;
    const server = this.httpsServer;
    const wss = this.wss;
    this.httpsServer = null;
    this.wss = null;
    this.boundPort = null;
    for (const c of this.connections) c.ws.terminate();
    this.connections.clear();
    this.unauthenticated = 0;
    if (wss) await new Promise<void>((resolve) => wss.close(() => resolve()));
    if (server) {
      await new Promise<void>((resolve) => {
        server.close(() => resolve());
        server.closeAllConnections?.();
      });
    }
  }

  /** Tells every connected phone's session that something new is in the outbox: send it. */
  pollSessions(): void {
    this.eachSession((gate) => gate.pollSession());
  }

  private eachSession(step: (gate: ServerAuthGate) => Promise<void>): void {
    for (const c of this.connections) {
      if (!c.gate.authenticated) continue;
      c.queue = c.queue.then(() => step(c.gate)).catch((err) => this.options.log?.({ event: 'error', message: `A session step failed: ${err instanceof Error ? err.message : String(err)}` }));
    }
  }

  /** Closes the open connections of a phone (when it is unpaired). Returns how many. */
  kick(deviceId: string): number {
    let closed = 0;
    for (const c of this.connections) {
      if (c.gate.deviceId === deviceId) {
        c.ws.close(CLOSE.POLICY, 'unpaired');
        closed += 1;
      }
    }
    return closed;
  }

  // --- one connection ---------------------------------------------------------------------------------------------

  private onConnection(ws: WebSocket, request: IncomingMessage): void {
    const log = this.options.log ?? (() => undefined);
    const limits = this.options.limits ?? {};

    if (this.unauthenticated >= (limits.maxUnauthenticated ?? 8)) {
      // Too many strangers at the door: refuse without reading a byte.
      ws.close(CLOSE.TRY_LATER, 'busy');
      return;
    }
    this.unauthenticated += 1;
    let counted = true;
    const release = () => {
      if (counted) {
        counted = false;
        this.unauthenticated -= 1;
      }
    };

    log({ event: 'connection', remote: request.socket.remoteAddress ?? 'unknown' });

    const sendFrame = (frame: Frame) => {
      if (ws.readyState === WebSocket.OPEN) ws.send(JSON.stringify(frame));
    };
    const sendBinary = (data: Buffer) => {
      if (ws.readyState === WebSocket.OPEN) ws.send(data, { binary: true });
    };
    const close = (code: number, reason: string) => {
      if (ws.readyState === WebSocket.OPEN || ws.readyState === WebSocket.CONNECTING) ws.close(code, reason);
    };

    const gate = new ServerAuthGate({
      send: sendFrame,
      sendBinary,
      close,
      secretFor: (id) => this.options.registry.secretFor(id),
      pair: (id, name) => this.options.registry.pair(id, name),
      consumePairingToken: (candidate) => this.options.pairingToken.consume(candidate),
      desktop: this.options.desktop,
      createSession:
        this.options.sessionFactory ?? handshakeSessionFactory({ registry: this.options.registry, desktopDeviceId: this.options.desktop.deviceId, log }),
      log,
    });
    const connection: Connection = { ws, gate, alive: true, queue: Promise.resolve() };
    this.connections.add(connection);

    const timer = setTimeout(() => gate.timeOut(), limits.handshakeTimeoutMs ?? 15_000);
    timer.unref();

    // Frames are handled one at a time, in the order they came, even though some steps (pairing) wait for the
    // credential store. Timers of the session go through the same queue.
    ws.on('message', (data, isBinary) => {
      connection.queue = connection.queue
        .then(async () => {
          if (gate.finished) return;
          const bytes = Buffer.isBuffer(data) ? data : Buffer.concat(data as Buffer[]);
          if (isBinary) {
            // a chunk of an attachment file: only from a phone that has proved who it is (the gate refuses any other)
            await gate.receiveBinary(bytes);
            return;
          }
          const text = bytes.toString('utf8');
          const frame = parseFrame(text);
          if (frame === null) {
            sendFrame(errorFrame('bad_frame', 'Frame not understood'));
            close(CLOSE.POLICY, 'bad_frame');
            return;
          }
          await gate.receive(frame);
          if (gate.authenticated) {
            clearTimeout(timer);
            release();
            this.replaceOlderConnections(connection);
          }
        })
        .catch((err) => {
          log({ event: 'error', message: `A frame could not be handled: ${err instanceof Error ? err.message : String(err)}` });
          close(CLOSE.INTERNAL, 'internal error');
        });
    });
    ws.on('pong', () => {
      connection.alive = true;
    });
    ws.on('error', (err) => log({ event: 'error', message: err.message }));
    ws.on('close', () => {
      clearTimeout(timer);
      release();
      const id = gate.deviceId ?? undefined;
      const wasAuthenticated = gate.authenticated;
      gate.onTransportClosed();
      this.connections.delete(connection);
      if (wasAuthenticated) log({ event: 'session_end', deviceId: id });
    });
  }

  /** A phone that connects again has dropped its old connection; do not keep two sessions with one phone. */
  private replaceOlderConnections(current: Connection): void {
    const id = current.gate.deviceId;
    if (id === null) return;
    for (const other of this.connections) {
      if (other !== current && other.gate.deviceId === id && other.gate.authenticated) other.ws.close(CLOSE.NORMAL, 'replaced');
    }
  }

  private checkAlive(): void {
    for (const c of this.connections) {
      if (!c.alive) {
        c.ws.terminate();
        continue;
      }
      c.alive = false;
      try {
        c.ws.ping();
      } catch {
        c.ws.terminate();
      }
    }
  }
}
