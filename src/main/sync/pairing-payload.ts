import { PROTOCOL_VERSION } from './protocol.js';

/**
 * What the pairing QR code carries (SYNC.md section 9, "Pairing (QR)"): where the desktop is, the fingerprint of its
 * certificate (which the phone pins), the one-time token and the desktop's id. The phone reads it with
 * `PairingPayloads.parse` and refuses anything that does not fit (too long, not JSON, wrong version, bad host or port,
 * a fingerprint that is not 64 hex characters, an empty token or device id).
 */
export interface PairingPayload {
  v: number;
  host: string;
  port: number;
  /** SHA-256 of the certificate's DER encoding, lowercase hex. */
  fp: string;
  /** The one-time token. Single use, five minutes. */
  otp: string;
  /** This desktop's device id: the phone checks that the desktop that answers is this one. */
  dev: string;
  /** The desktop's name, shown on the phone. */
  name: string;
}

/** The phone reads at most this much text from a code. */
export const MAX_PAYLOAD_TEXT = 2048;
const MAX_NAME = 80;

export function buildPairingPayload(input: { host: string; port: number; fingerprint: string; otp: string; deviceId: string; name: string }): PairingPayload {
  return {
    v: PROTOCOL_VERSION,
    host: input.host,
    port: input.port,
    fp: input.fingerprint.replace(/:/g, '').toLowerCase(),
    otp: input.otp,
    dev: input.deviceId,
    name: input.name.trim().slice(0, MAX_NAME),
  };
}

/** The text that goes into the QR code. */
export function encodePairingPayload(payload: PairingPayload): string {
  return JSON.stringify({ v: payload.v, host: payload.host, port: payload.port, fp: payload.fp, otp: payload.otp, dev: payload.dev, name: payload.name });
}
