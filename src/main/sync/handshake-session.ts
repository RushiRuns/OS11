import type { SessionFactory } from './auth-gate.js';
import type { PeerRegistry } from './peers.js';
import { CLOSE, PROTOCOL_VERSION, SYNC_SCHEMA_VERSION, errorFrame, type Frame, type SyncLogger } from './protocol.js';

/**
 * The part of a session that follows authentication and is needed by the connection itself: refuse a phone that speaks
 * another version of the protocol or of the synced data (`version_mismatch`, "Update OS11 on both devices"; neither side
 * writes anything), otherwise answer with `hello_ack` carrying this desktop's id, the versions, and the highest outbox
 * number of the phone's that this desktop has applied.
 *
 * Changes, acknowledgements and batches are the sync session proper and replace this factory's `onFrame`.
 */
export function handshakeSessionFactory(deps: {
  registry: Pick<PeerRegistry, 'cursors' | 'touch'>;
  desktopDeviceId: string;
  log?: SyncLogger;
}): SessionFactory {
  return (peer) => {
    const onHello = (hello: Frame) => {
      if (hello.protocolVersion !== PROTOCOL_VERSION || hello.syncSchemaVersion !== SYNC_SCHEMA_VERSION) {
        peer.send(errorFrame('version_mismatch', 'Update OS11 on both devices'));
        deps.log?.({ event: 'refused', code: 'version_mismatch', deviceId: peer.deviceId });
        peer.close(CLOSE.POLICY, 'version_mismatch');
        return;
      }
      deps.registry.touch(peer.deviceId);
      peer.send({
        t: 'hello_ack',
        deviceId: deps.desktopDeviceId,
        protocolVersion: PROTOCOL_VERSION,
        syncSchemaVersion: SYNC_SCHEMA_VERSION,
        cursor: deps.registry.cursors(peer.deviceId).lastReceivedSeq,
      });
    };
    return {
      onHello,
      onFrame: (frame) => {
        if (frame.t === 'hello') onHello(frame);
      },
      onClose: () => undefined,
    };
  };
}
