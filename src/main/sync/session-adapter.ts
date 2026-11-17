import type { SessionFactory } from './auth-gate.js';
import { BlobEngine, type Outgoing } from './blob-engine.js';
import { isBlobFrameType } from './blob-protocol.js';
import type { BlobStore } from './blob-store.js';
import { ClockSkewError } from './hlc.js';
import type { SyncPeerStore } from './peer-store.js';
import type { PeerRegistry } from './peers.js';
import { CLOSE, errorFrame, type Frame, type SyncLogger } from './protocol.js';
import { SyncSession, type SessionOptions } from './sync-session.js';

/**
 * Plugs the session state machine into the server: what the gate hands over after a correct answer goes into the
 * session, what the session returns is sent, and a session that refuses (version, identity, a bad frame, a clock that is
 * a day ahead) closes the connection after telling the phone why.
 */
export interface SessionDeps {
  store: SyncPeerStore;
  registry: Pick<PeerRegistry, 'touch'>;
  log?: SyncLogger;
  options?: SessionOptions;
  /** The phone's clock is more than a day ahead; nothing of its batch was applied. */
  onClockSkew?: (peerId: string, error: ClockSkewError) => void;
  /** A batch from the phone was applied (or recognised as already applied) and acknowledged. */
  onBatchAcknowledged?: (peerId: string) => void;
  /** Attachment files: where they are read from and written to. Not set: files are not transferred. */
  blobStore?: BlobStore;
  /** A file from the phone arrived and was checked. */
  onBlobReceived?: (peerId: string, attachmentId: string) => void;
}

export function createSyncSessionFactory(deps: SessionDeps): SessionFactory {
  return (peer) => {
    const session = new SyncSession(deps.store, peer.deviceId, {
      ...deps.options,
      note: (message) => {
        deps.log?.({ event: 'note', deviceId: peer.deviceId, message });
        deps.options?.note?.(message);
      },
    });
    let touched = false;
    const blobs = deps.blobStore
      ? new BlobEngine({
          store: deps.blobStore,
          // files follow the changes: when nothing waits for an answer and the outbox is empty
          ready: () => session.state === 'syncing' && session.isIdle(),
          onReceived: (attachmentId) => deps.onBlobReceived?.(peer.deviceId, attachmentId),
          note: (message) => deps.log?.({ event: 'note', deviceId: peer.deviceId, message }),
        })
      : null;

    const sendOutgoing = (outgoing: Outgoing[]): void => {
      for (const item of outgoing) {
        if (Buffer.isBuffer(item)) peer.sendBinary(item);
        else peer.send(item);
      }
    };
    /** Runs a step of the file transfer; whatever goes wrong in it must not end the sync of the changes. */
    const runBlobs = (step: (engine: BlobEngine) => Outgoing[]): void => {
      if (blobs === null) return;
      try {
        sendOutgoing(step(blobs));
      } catch (err) {
        deps.log?.({ event: 'error', message: `A file transfer step failed: ${err instanceof Error ? err.message : String(err)}` });
      }
    };

    const run = (step: () => Frame[]): void => {
      let frames: Frame[];
      try {
        frames = step();
      } catch (err) {
        if (err instanceof ClockSkewError) {
          peer.send(errorFrame('clock_skew', "The phone's clock is more than a day ahead of this computer's. Nothing was applied: check the date and time on both."));
          deps.log?.({ event: 'refused', code: 'clock_skew', deviceId: peer.deviceId });
          deps.onClockSkew?.(peer.deviceId, err);
          peer.close(CLOSE.POLICY, 'clock_skew');
          return;
        }
        deps.log?.({ event: 'error', message: `A session step failed: ${err instanceof Error ? err.message : String(err)}` });
        peer.close(CLOSE.INTERNAL, 'internal error');
        return;
      }
      for (const frame of frames) {
        peer.send(frame);
        if (frame.t === 'ack') deps.onBatchAcknowledged?.(peer.deviceId);
      }
      if (session.state === 'refused') {
        const code = frames.find((f) => f.t === 'error')?.code;
        if (typeof code === 'string') deps.log?.({ event: 'refused', code: code as never, deviceId: peer.deviceId });
        peer.close(CLOSE.POLICY, typeof code === 'string' ? code : 'refused');
      }
    };

    return {
      onHello: (hello) => {
        run(() => session.receive(hello));
        if (!touched && session.state === 'syncing') {
          touched = true;
          deps.registry.touch(peer.deviceId);
        }
      },
      onFrame: (frame) => {
        if (isBlobFrameType(frame.t)) runBlobs((engine) => engine.receive(frame));
        else run(() => session.receive(frame));
        runBlobs((engine) => engine.poll());
      },
      onBinary: (data) => runBlobs((engine) => engine.receiveChunk(data)),
      poll: () => {
        run(() => session.poll());
        runBlobs((engine) => engine.poll());
      },
      retry: () => {
        run(() => session.retry());
        runBlobs((engine) => engine.retry());
      },
      onClose: () => undefined,
    };
  };
}
