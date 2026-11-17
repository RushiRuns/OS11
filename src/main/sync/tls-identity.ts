import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { generateCertificate, fingerprintOfCertificate } from './certificate.js';
import type { SecretStore } from './secret-store.js';

/**
 * The server's certificate, made once on the first run of the sync server and kept (SYNC.md section 9). The
 * certificate is public and lives in a file next to the database; its private key lives only in the credential store.
 *
 * A phone has pinned this certificate's fingerprint, so replacing it means every phone has to be paired again. It is
 * therefore replaced only when it cannot be used any more: a missing or damaged half, a key that does not belong to the
 * certificate, or less than 30 days of validity left (the phone ignores expiry, but a replacement is better planned than
 * discovered).
 */

export const TLS_KEY_SECRET = 'tls.key';
export const CERT_FILE = 'sync-tls-cert.pem';
const RENEW_WHEN_LESS_THAN_MS = 30 * 24 * 60 * 60 * 1000;

export interface TlsIdentity {
  certPem: string;
  keyPem: string;
  /** SHA-256 of the certificate, lowercase hex: the `fp` of the pairing QR code. */
  fingerprint: string;
  /** True when this run made a new certificate. */
  created: boolean;
  /** Why an existing certificate was replaced, if it was: phones paired with the old one must pair again. */
  replacedBecause: string | null;
}

export interface TlsIdentityOptions {
  /** The folder for the certificate file (the app's user data folder). */
  directory: string;
  secrets: SecretStore;
  commonName?: string;
  now?: () => Date;
}

function usableProblem(certPem: string | null, keyPem: string | null, now: Date): string | null {
  if (certPem === null && keyPem === null) return null; // first run, nothing to replace
  if (certPem === null) return 'the certificate file is missing';
  if (keyPem === null) return 'the private key is missing from the credential store';
  try {
    const cert = new crypto.X509Certificate(certPem);
    const key = crypto.createPrivateKey(keyPem);
    if (!cert.checkPrivateKey(key)) return 'the private key does not belong to the certificate';
    if (new Date(cert.validTo).getTime() - now.getTime() < RENEW_WHEN_LESS_THAN_MS) return 'the certificate is about to expire';
    return null;
  } catch {
    return 'the certificate or the key could not be read';
  }
}

function writeFileAtomically(file: string, content: string): void {
  const temporary = `${file}.${process.pid}.tmp`;
  fs.writeFileSync(temporary, content, { encoding: 'utf8', mode: 0o644 });
  fs.renameSync(temporary, file);
}

export async function loadOrCreateTlsIdentity(options: TlsIdentityOptions): Promise<TlsIdentity> {
  const now = options.now?.() ?? new Date();
  const file = path.join(options.directory, CERT_FILE);
  const certPem = fs.existsSync(file) ? fs.readFileSync(file, 'utf8') : null;
  // Reading can throw SecretStoreUnavailableError: then nothing is created and nothing is written anywhere else.
  const keyPem = await options.secrets.get(TLS_KEY_SECRET);

  const problem = usableProblem(certPem, keyPem, now);
  if (certPem !== null && keyPem !== null && problem === null) {
    return { certPem, keyPem, fingerprint: fingerprintOfCertificate(certPem), created: false, replacedBecause: null };
  }

  const fresh = await generateCertificate({ commonName: options.commonName, now });
  fs.mkdirSync(options.directory, { recursive: true });
  // The key first: a certificate whose key was never stored would be useless, a stored key without its certificate
  // is detected and replaced on the next run.
  await options.secrets.set(TLS_KEY_SECRET, fresh.keyPem);
  writeFileAtomically(file, fresh.certPem);
  return { certPem: fresh.certPem, keyPem: fresh.keyPem, fingerprint: fresh.fingerprint, created: true, replacedBecause: problem };
}
