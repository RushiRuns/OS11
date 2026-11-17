/**
 * The part of the `ws` package (8.18.0) that the sync server and its tests use. `ws` ships no types and `@types/ws` is
 * not installed (a new dependency needs the owner's approval, see DEPENDENCIES.md), so this declares exactly what is
 * used. If a new member is needed, add it here.
 */
declare module 'ws' {
  import type { IncomingMessage, Server as HttpServer } from 'node:http';
  import type { Server as HttpsServer } from 'node:https';
  import type { EventEmitter } from 'node:events';
  import type { Duplex } from 'node:stream';

  export type RawData = Buffer | ArrayBuffer | Buffer[];

  export class WebSocket extends EventEmitter {
    static readonly CONNECTING: 0;
    static readonly OPEN: 1;
    static readonly CLOSING: 2;
    static readonly CLOSED: 3;
    readonly readyState: number;
    readonly bufferedAmount: number;

    constructor(address: string, options?: ClientOptions);

    send(data: string | Buffer, callback?: (err?: Error) => void): void;
    send(data: string | Buffer, options: { binary?: boolean }, callback?: (err?: Error) => void): void;
    close(code?: number, reason?: string): void;
    terminate(): void;
    ping(data?: unknown, mask?: boolean, callback?: (err: Error) => void): void;

    on(event: 'message', listener: (data: RawData, isBinary: boolean) => void): this;
    on(event: 'close', listener: (code: number, reason: Buffer) => void): this;
    on(event: 'error', listener: (err: Error) => void): this;
    on(event: 'open', listener: () => void): this;
    on(event: 'pong' | 'ping', listener: (data: Buffer) => void): this;
    on(event: 'unexpected-response', listener: (request: unknown, response: IncomingMessage) => void): this;
    once(event: 'open', listener: () => void): this;
    once(event: 'close', listener: (code: number, reason: Buffer) => void): this;
    once(event: 'error', listener: (err: Error) => void): this;
  }

  export interface ClientOptions {
    /** Whether the TLS certificate chain is checked against the system's authorities. A pinned client sets false. */
    rejectUnauthorized?: boolean;
    /** Replaces the host name check; a pinned client compares the certificate's fingerprint here instead. */
    checkServerIdentity?: (host: string, cert: { raw: Buffer }) => Error | undefined;
    handshakeTimeout?: number;
    maxPayload?: number;
    minVersion?: string;
    ca?: string | Buffer | Array<string | Buffer>;
    [key: string]: unknown;
  }

  export interface ServerOptions {
    server?: HttpServer | HttpsServer;
    port?: number;
    host?: string;
    noServer?: boolean;
    /** Largest message accepted, in bytes; a bigger one closes the connection with code 1009. */
    maxPayload?: number;
    clientTracking?: boolean;
    perMessageDeflate?: boolean | object;
    path?: string;
    verifyClient?: (info: { origin: string; secure: boolean; req: IncomingMessage }) => boolean;
  }

  export class WebSocketServer extends EventEmitter {
    readonly clients: Set<WebSocket>;
    constructor(options: ServerOptions, callback?: () => void);
    close(callback?: (err?: Error) => void): void;
    handleUpgrade(request: IncomingMessage, socket: Duplex, head: Buffer, callback: (ws: WebSocket, request: IncomingMessage) => void): void;
    on(event: 'connection', listener: (socket: WebSocket, request: IncomingMessage) => void): this;
    on(event: 'error', listener: (err: Error) => void): this;
    on(event: 'close' | 'listening', listener: () => void): this;
  }

  export default WebSocket;
}
