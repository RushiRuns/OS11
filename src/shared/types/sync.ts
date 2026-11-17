/**
 * What the Settings > Sync page knows about syncing with the phone. Built in the main process from `SyncService.status()`
 * (src/main/sync/sync-service.ts); nothing secret is in it: no device secret, no pairing token, no private key.
 */

export interface SyncPeerView {
  /** The phone's device id. */
  id: string;
  name: string;
  /** ISO time the phone was paired. */
  pairedAt: string;
  /** ISO time of the last batch exchanged with it, either way; null if none yet. */
  lastSyncedAt: string | null;
  /** Connected right now. */
  connected: boolean;
  /** Set when the phone's clock is more than a day ahead, so its changes were refused. Words for the user. */
  clockWarning: string | null;
  /** "Apply anyway" was chosen and holds until the phone disconnects. */
  applyingAnyway: boolean;
}

export interface SyncUiState {
  /** The owner's choice (the setting `sync_enabled`). Off until they turn it on. */
  enabled: boolean;
  /** Listening for phones now. */
  running: boolean;
  /** Turning on or off is in progress. */
  busy: boolean;
  /** Where phones reach this computer, as `address:port`; null without a network. */
  address: string | null;
  /** This computer is not on a network, so there is nothing to scan yet. */
  noNetwork: boolean;
  /** Why sync could not start, in words; null when it is fine or off. */
  error: string | null;
  /** The first characters of the certificate fingerprint, for the owner to compare with the phone. */
  fingerprintShort: string | null;
  /** Why a new certificate was made although there was one: phones paired before must pair again. */
  certificateReplacedBecause: string | null;
  discovery: { state: 'off' | 'announcing' | 'failed'; name: string | null; error: string | null };
  peers: SyncPeerView[];
  /** Changes from a phone that wait for a row that has not arrived yet. */
  waitingChanges: number;
  /** Changes from a phone that this computer refused; they are kept in the conflict log. */
  rejectedChanges: number;
}

export type SyncPairingView =
  | {
      ok: true;
      /** The QR code as an SVG image (black on white, with its quiet border). */
      svg: string;
      /** When it stops working, in ms since 1970. */
      expiresAt: number;
      /** What is in it, for typing by hand if scanning is not possible: `address:port`. */
      address: string;
    }
  | { ok: false; reason: 'not_running' | 'no_network' };
