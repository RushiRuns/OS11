import crypto from 'node:crypto';
import { promisify } from 'node:util';

/**
 * The self-signed TLS certificate of the sync server (SYNC.md section 9, "Security").
 *
 * The phone does not trust any authority. The pairing QR code carries the SHA-256 fingerprint of this certificate and
 * the phone accepts exactly that certificate, so the certificate only has to be a well-formed X.509 v3 certificate that
 * a TLS stack will present and accept. Node can sign and parse certificates but has no function to build one, so this
 * writes the (small, fixed) DER structure by hand: no new package and no `openssl` program, which most computers do
 * not have. The result is checked by Node's own parser, by a real TLS handshake and, where it is installed, by OpenSSL
 * (tests/sync/certificate.test.ts).
 *
 * Key: RSA 2048 with SHA-256, the same kind of certificate the Android repository's mock desktop uses, which the phone's
 * pinned TLS client was built and tested against (including on a real phone). The private key is about 1,700 characters
 * as PEM, which the operating system's credential store takes (checked on Windows with keytar: 2,000 characters round
 * trip; Windows' own limit is 2,560 bytes).
 */

export interface GeneratedCertificate {
  /** The certificate, PEM. Public: it is shown to every client that connects. */
  certPem: string;
  /** The private key, PEM (PKCS#8). Secret: keep it in the credential store, never in a file or a log. */
  keyPem: string;
  /** SHA-256 of the certificate's DER encoding, lowercase hex without colons: the `fp` of the pairing QR code. */
  fingerprint: string;
  notBefore: Date;
  notAfter: Date;
}

export interface CertificateOptions {
  commonName?: string;
  organization?: string;
  /** Host names the certificate is valid for. `localhost` is always included. */
  dnsNames?: string[];
  /** How long it is valid. Default: ten years (the phone ignores expiry; it pins the certificate itself). */
  validDays?: number;
  /** For tests. */
  now?: Date;
}

// --- DER, just enough for a certificate ------------------------------------------------------------------------

const TAG = {
  BOOLEAN: 0x01,
  INTEGER: 0x02,
  BIT_STRING: 0x03,
  OCTET_STRING: 0x04,
  OID: 0x06,
  NULL: 0x05,
  UTF8_STRING: 0x0c,
  UTC_TIME: 0x17,
  GENERALIZED_TIME: 0x18,
  SEQUENCE: 0x30,
  SET: 0x31,
  EXPLICIT_0: 0xa0, // [0] version
  EXPLICIT_3: 0xa3, // [3] extensions
  DNS_NAME: 0x82, // [2] dNSName inside subjectAltName
} as const;

function lengthBytes(n: number): Buffer {
  if (n < 0x80) return Buffer.from([n]);
  const bytes: number[] = [];
  for (let x = n; x > 0; x = Math.floor(x / 256)) bytes.unshift(x % 256);
  return Buffer.from([0x80 | bytes.length, ...bytes]);
}

function tlv(tag: number, ...parts: Buffer[]): Buffer {
  const body = Buffer.concat(parts);
  return Buffer.concat([Buffer.from([tag]), lengthBytes(body.length), body]);
}

function oid(dotted: string): Buffer {
  const arcs = dotted.split('.').map(Number);
  const bytes: number[] = [arcs[0] * 40 + arcs[1]];
  for (const arc of arcs.slice(2)) {
    const chunk: number[] = [arc & 0x7f];
    for (let x = Math.floor(arc / 128); x > 0; x = Math.floor(x / 128)) chunk.unshift((x & 0x7f) | 0x80);
    bytes.push(...chunk);
  }
  return tlv(TAG.OID, Buffer.from(bytes));
}

/** A non-negative INTEGER from big-endian bytes: no redundant leading zero, and one if the top bit is set. */
function positiveInteger(bytes: Buffer): Buffer {
  let start = 0;
  while (start < bytes.length - 1 && bytes[start] === 0) start += 1;
  const trimmed = bytes.subarray(start);
  return tlv(TAG.INTEGER, trimmed[0] & 0x80 ? Buffer.concat([Buffer.from([0]), trimmed]) : trimmed);
}

const pad2 = (n: number) => String(n).padStart(2, '0');

/** UTCTime up to the year 2049, GeneralizedTime after (RFC 5280, section 4.1.2.5). */
function time(date: Date): Buffer {
  const y = date.getUTCFullYear();
  const rest = `${pad2(date.getUTCMonth() + 1)}${pad2(date.getUTCDate())}${pad2(date.getUTCHours())}${pad2(date.getUTCMinutes())}${pad2(date.getUTCSeconds())}Z`;
  return y < 2050
    ? tlv(TAG.UTC_TIME, Buffer.from(`${pad2(y % 100)}${rest}`, 'ascii'))
    : tlv(TAG.GENERALIZED_TIME, Buffer.from(`${String(y).padStart(4, '0')}${rest}`, 'ascii'));
}

function nameAttribute(attributeOid: string, value: string): Buffer {
  return tlv(TAG.SET, tlv(TAG.SEQUENCE, oid(attributeOid), tlv(TAG.UTF8_STRING, Buffer.from(value, 'utf8'))));
}

function extension(extensionOid: string, critical: boolean, value: Buffer): Buffer {
  return tlv(TAG.SEQUENCE, oid(extensionOid), ...(critical ? [tlv(TAG.BOOLEAN, Buffer.from([0xff]))] : []), tlv(TAG.OCTET_STRING, value));
}

/** The content of the subjectPublicKey BIT STRING of a SubjectPublicKeyInfo, for the key identifier. */
function publicKeyBits(spki: Buffer): Buffer {
  const read = (buf: Buffer, at: number) => {
    let length = buf[at + 1];
    let header = 2;
    if (length & 0x80) {
      const n = length & 0x7f;
      length = 0;
      for (let i = 0; i < n; i++) length = length * 256 + buf[at + 2 + i];
      header = 2 + n;
    }
    return { tag: buf[at], start: at + header, end: at + header + length };
  };
  const outer = read(spki, 0);
  const algorithm = read(spki, outer.start);
  const bits = read(spki, algorithm.end);
  if (bits.tag !== TAG.BIT_STRING) throw new Error('Unexpected public key encoding');
  return spki.subarray(bits.start + 1, bits.end); // skip the "unused bits" byte
}

const OID = {
  commonName: '2.5.4.3',
  organizationName: '2.5.4.10',
  sha256WithRsaEncryption: '1.2.840.113549.1.1.11',
  subjectKeyIdentifier: '2.5.29.14',
  keyUsage: '2.5.29.15',
  subjectAltName: '2.5.29.17',
  basicConstraints: '2.5.29.19',
  extendedKeyUsage: '2.5.29.37',
  serverAuth: '1.3.6.1.5.5.7.3.1',
};

export function derToPem(der: Buffer, label: string): string {
  const lines = der.toString('base64').match(/.{1,64}/g) ?? [];
  return `-----BEGIN ${label}-----\n${lines.join('\n')}\n-----END ${label}-----\n`;
}

/** The fingerprint the pairing QR code carries: SHA-256 of the DER encoding, lowercase hex, no colons. */
export function fingerprintOfCertificate(certPem: string): string {
  return crypto.createHash('sha256').update(new crypto.X509Certificate(certPem).raw).digest('hex');
}

const generateKeyPair = promisify(crypto.generateKeyPair);

/** Makes a new key and a certificate for it. RSA key generation takes a moment, so this does not block the app. */
export async function generateCertificate(options: CertificateOptions = {}): Promise<GeneratedCertificate> {
  const now = options.now ?? new Date();
  const commonName = options.commonName ?? 'OS11 Desktop';
  const organization = options.organization ?? 'OS11';
  const dnsNames = [...new Set(['localhost', ...(options.dnsNames ?? [])])];
  // A day back, so a phone whose clock is a little behind still sees it as valid.
  const notBefore = new Date(Math.floor((now.getTime() - 24 * 60 * 60 * 1000) / 1000) * 1000);
  const notAfter = new Date(Math.floor((now.getTime() + (options.validDays ?? 3650) * 24 * 60 * 60 * 1000) / 1000) * 1000);

  const { publicKey, privateKey } = await generateKeyPair('rsa', { modulusLength: 2048, publicExponent: 0x10001 });
  const spki = publicKey.export({ type: 'spki', format: 'der' });

  const serial = crypto.randomBytes(16);
  serial[0] &= 0x7f; // positive
  if (serial[0] === 0) serial[0] = 1;

  const algorithm = tlv(TAG.SEQUENCE, oid(OID.sha256WithRsaEncryption), tlv(TAG.NULL)); // RSA names its (empty) parameters
  const subject = tlv(TAG.SEQUENCE, nameAttribute(OID.organizationName, organization), nameAttribute(OID.commonName, commonName));

  const extensions = tlv(
    TAG.EXPLICIT_3,
    tlv(
      TAG.SEQUENCE,
      // Not a certificate authority.
      extension(OID.basicConstraints, true, tlv(TAG.SEQUENCE)),
      // digitalSignature and keyEncipherment: what a TLS server key is for. 5 of the 8 bits of the byte are unused.
      extension(OID.keyUsage, true, tlv(TAG.BIT_STRING, Buffer.from([0x05, 0xa0]))),
      extension(OID.extendedKeyUsage, false, tlv(TAG.SEQUENCE, oid(OID.serverAuth))),
      extension(OID.subjectAltName, false, tlv(TAG.SEQUENCE, ...dnsNames.map((n) => tlv(TAG.DNS_NAME, Buffer.from(n, 'ascii'))))),
      extension(OID.subjectKeyIdentifier, false, tlv(TAG.OCTET_STRING, crypto.createHash('sha1').update(publicKeyBits(spki)).digest()))
    )
  );

  const tbs = tlv(
    TAG.SEQUENCE,
    tlv(TAG.EXPLICIT_0, tlv(TAG.INTEGER, Buffer.from([2]))), // version 3
    positiveInteger(serial),
    algorithm,
    subject, // issuer: self-signed
    tlv(TAG.SEQUENCE, time(notBefore), time(notAfter)),
    subject,
    spki,
    extensions
  );

  const signature = crypto.sign('sha256', tbs, privateKey); // RSA PKCS#1 v1.5 with SHA-256
  const certificate = tlv(TAG.SEQUENCE, tbs, algorithm, tlv(TAG.BIT_STRING, Buffer.from([0]), signature));

  return {
    certPem: derToPem(certificate, 'CERTIFICATE'),
    keyPem: privateKey.export({ type: 'pkcs8', format: 'pem' }) as string,
    fingerprint: crypto.createHash('sha256').update(certificate).digest('hex'),
    notBefore,
    notAfter,
  };
}
