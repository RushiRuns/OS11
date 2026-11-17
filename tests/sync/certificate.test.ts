import { describe, it, expect, beforeAll } from 'vitest';
import crypto from 'node:crypto';
import https from 'node:https';
import tls from 'node:tls';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import type { AddressInfo } from 'node:net';
import { execFileSync } from 'node:child_process';
import { generateCertificate, fingerprintOfCertificate, derToPem, type GeneratedCertificate } from '../../src/main/sync/certificate.js';

describe('The self-signed certificate (SYNC.md section 9)', () => {
  let cert: GeneratedCertificate;

  beforeAll(async () => {
    cert = await generateCertificate();
  });

  describe('as a certificate', () => {
    it('is parsed by Node as a self-signed, valid, server-only certificate for localhost', () => {
      const x = new crypto.X509Certificate(cert.certPem);
      expect(x.subject).toContain('CN=OS11 Desktop');
      expect(x.subject).toContain('O=OS11');
      expect(x.issuer).toBe(x.subject); // self-signed
      expect(x.ca).toBe(false);
      expect(x.verify(x.publicKey)).toBe(true); // the signature is the certificate's own key
      expect(x.subjectAltName).toBe('DNS:localhost');
      expect(x.checkHost('localhost')).toBe('localhost');
      expect(x.checkHost('example.com')).toBeUndefined();
      expect(x.keyUsage).toEqual(['1.3.6.1.5.5.7.3.1']); // serverAuth
      expect(x.publicKey.asymmetricKeyType).toBe('rsa');
      expect(x.publicKey.asymmetricKeyDetails?.modulusLength).toBe(2048);
    });

    it('is valid from a day ago for ten years', () => {
      const x = new crypto.X509Certificate(cert.certPem);
      const now = Date.now();
      expect(new Date(x.validFrom).getTime()).toBeLessThan(now);
      expect(new Date(x.validFrom).getTime()).toBeGreaterThan(now - 2 * 24 * 3600 * 1000);
      const years = (new Date(x.validTo).getTime() - now) / (365.25 * 24 * 3600 * 1000);
      expect(years).toBeGreaterThan(9.9);
      expect(years).toBeLessThan(10.1);
      expect(cert.notAfter.getTime()).toBe(new Date(x.validTo).getTime());
    });

    it('has a positive random serial number and a fresh key every time', async () => {
      const a = new crypto.X509Certificate(cert.certPem);
      const b = await generateCertificate();
      const c = new crypto.X509Certificate(b.certPem);
      expect(a.serialNumber).not.toBe(c.serialNumber);
      expect(BigInt('0x' + a.serialNumber)).toBeGreaterThan(0n);
      expect(a.serialNumber.length).toBeLessThanOrEqual(32);
      expect(b.fingerprint).not.toBe(cert.fingerprint);
      expect(b.keyPem).not.toBe(cert.keyPem);
    });

    it('takes a name, extra host names and a validity from the options', async () => {
      const x = new crypto.X509Certificate((await generateCertificate({ commonName: 'My PC', dnsNames: ['my-pc.local'], validDays: 30 })).certPem);
      expect(x.subject).toContain('CN=My PC');
      expect(x.subjectAltName).toBe('DNS:localhost, DNS:my-pc.local');
      expect(x.checkHost('my-pc.local')).toBe('my-pc.local');
      const days = (new Date(x.validTo).getTime() - Date.now()) / (24 * 3600 * 1000);
      expect(days).toBeGreaterThan(29);
      expect(days).toBeLessThan(31);
    });

    it('uses a time encoding that matches the year (UTCTime before 2050, GeneralizedTime from 2050)', async () => {
      const far = new crypto.X509Certificate((await generateCertificate({ now: new Date('2045-01-01T00:00:00Z'), validDays: 3650 })).certPem);
      expect(new Date(far.validTo).getUTCFullYear()).toBe(2054);
      expect(new Date(far.validFrom).getUTCFullYear()).toBe(2044);
    });

    it('survives names that need long-form DER lengths', async () => {
      const longName = 'x'.repeat(300);
      const x = new crypto.X509Certificate((await generateCertificate({ commonName: longName })).certPem);
      expect(x.subject).toContain(longName);
      expect(x.verify(x.publicKey)).toBe(true);
    });
  });

  describe('the fingerprint', () => {
    it('is the SHA-256 of the DER encoding, lowercase hex without colons (what the QR code carries)', () => {
      const x = new crypto.X509Certificate(cert.certPem);
      expect(cert.fingerprint).toMatch(/^[0-9a-f]{64}$/);
      expect(cert.fingerprint).toBe(crypto.createHash('sha256').update(x.raw).digest('hex'));
      expect(cert.fingerprint).toBe(x.fingerprint256.replace(/:/g, '').toLowerCase());
      expect(fingerprintOfCertificate(cert.certPem)).toBe(cert.fingerprint);
    });

    it('changes if a single byte of the certificate changes', () => {
      const der = Buffer.from(new crypto.X509Certificate(cert.certPem).raw);
      der[40] ^= 1;
      expect(crypto.createHash('sha256').update(der).digest('hex')).not.toBe(cert.fingerprint);
    });
  });

  describe('the private key', () => {
    it('is a PKCS#8 key that belongs to the certificate, and is small enough for the credential store', () => {
      expect(cert.keyPem).toContain('BEGIN PRIVATE KEY');
      const key = crypto.createPrivateKey(cert.keyPem);
      const x = new crypto.X509Certificate(cert.certPem);
      expect(x.checkPrivateKey(key)).toBe(true);
      expect(cert.keyPem.length).toBeGreaterThan(1500);
      expect(cert.keyPem.length).toBeLessThan(2000); // inside what the Windows credential store takes (see secret-store.ts)
      expect(cert.certPem).not.toContain('PRIVATE');
    });
  });

  describe('in a real TLS connection', () => {
    function serve(c: GeneratedCertificate): Promise<{ port: number; close: () => Promise<void> }> {
      return new Promise((resolve) => {
        const server = https.createServer({ key: c.keyPem, cert: c.certPem, minVersion: 'TLSv1.2' }, (_req, res) => res.end('ok'));
        server.listen(0, '127.0.0.1', () =>
          resolve({
            port: (server.address() as AddressInfo).port,
            close: () => new Promise<void>((r) => server.close(() => r())),
          })
        );
      });
    }

    /**
     * What the phone does: no authority, no host name, only "is this exactly the pinned certificate", and a mismatch
     * ends the connection. (Node ignores checkServerIdentity when rejectUnauthorized is false, so the pin is checked
     * right after the handshake, before the caller can send anything.)
     */
    function connectPinned(port: number, pinnedFingerprint: string, extra: tls.ConnectionOptions = {}): Promise<tls.TLSSocket> {
      return new Promise((resolve, reject) => {
        const socket = tls.connect({ host: '127.0.0.1', port, rejectUnauthorized: false, minVersion: 'TLSv1.2', ...extra });
        socket.once('secureConnect', () => {
          const actual = crypto.createHash('sha256').update(socket.getPeerCertificate().raw).digest('hex');
          if (actual === pinnedFingerprint) {
            resolve(socket);
          } else {
            socket.destroy();
            reject(new Error('This is not the paired desktop'));
          }
        });
        socket.once('error', reject);
      });
    }

    it('is accepted by a client that pins its fingerprint, on TLS 1.3 and on TLS 1.2', async () => {
      const server = await serve(cert);
      try {
        const modern = await connectPinned(server.port, cert.fingerprint);
        expect(modern.getProtocol()).toBe('TLSv1.3');
        modern.destroy();
        const older = await connectPinned(server.port, cert.fingerprint, { maxVersion: 'TLSv1.2' });
        expect(older.getProtocol()).toBe('TLSv1.2');
        expect(older.getCipher().name).toContain('RSA');
        older.destroy();
      } finally {
        await server.close();
      }
    });

    it('is refused by a client that pinned another certificate, before anything is sent', async () => {
      const server = await serve(cert);
      try {
        const other = await generateCertificate();
        await expect(connectPinned(server.port, other.fingerprint)).rejects.toThrow('This is not the paired desktop');
      } finally {
        await server.close();
      }
    });

    it('is not accepted by a client that trusts nothing', async () => {
      const server = await serve(cert);
      try {
        await new Promise<void>((resolve, reject) => {
          const s = tls.connect({ host: '127.0.0.1', servername: 'localhost', port: server.port });
          s.once('secureConnect', () => reject(new Error('it connected')));
          s.once('error', (e) => {
            expect(String(e.message)).toMatch(/self.signed|unable to verify/i);
            resolve();
          });
        });
      } finally {
        await server.close();
      }
    });
  });

  describe('checked by OpenSSL, when it is installed', () => {
    function findOpenSsl(): string | null {
      for (const exe of ['openssl', 'C:\\Program Files\\Git\\usr\\bin\\openssl.exe', 'C:\\Program Files\\Git\\mingw64\\bin\\openssl.exe']) {
        try {
          execFileSync(exe, ['version'], { stdio: 'ignore' });
          return exe;
        } catch {
          // try the next one
        }
      }
      return null;
    }

    it('reads the same certificate and verifies its signature', () => {
      const openssl = findOpenSsl();
      if (!openssl) return; // nothing to compare with on this computer
      const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'os11-cert-'));
      try {
        const file = path.join(dir, 'cert.pem');
        fs.writeFileSync(file, cert.certPem);
        const text = execFileSync(openssl, ['x509', '-in', file, '-noout', '-text']).toString();
        expect(text).toContain('sha256WithRSAEncryption');
        expect(text).toContain('DNS:localhost');
        expect(text).toContain('CA:FALSE');
        expect(text).toContain('Digital Signature');
        expect(text).toContain('Key Encipherment');
        expect(text).toMatch(/2048 bit/);
        expect(text).toContain('TLS Web Server Authentication');
        const verdict = execFileSync(openssl, ['verify', '-CAfile', file, '-partial_chain', file]).toString();
        expect(verdict).toContain('OK');
        const hash = execFileSync(openssl, ['x509', '-in', file, '-noout', '-fingerprint', '-sha256']).toString();
        expect(hash.split('=')[1].trim().replace(/:/g, '').toLowerCase()).toBe(cert.fingerprint);
      } finally {
        fs.rmSync(dir, { recursive: true, force: true });
      }
    });
  });

  it('writes PEM with 64-character lines', () => {
    const lines = derToPem(crypto.randomBytes(300), 'TEST').split('\n');
    expect(lines[0]).toBe('-----BEGIN TEST-----');
    const body = lines.slice(1, -2);
    expect(body.slice(0, -1).every((l) => l.length === 64)).toBe(true);
    expect(body.at(-1)!.length).toBeLessThanOrEqual(64);
    expect(lines.at(-2)).toBe('-----END TEST-----');
    expect(lines.at(-1)).toBe('');
  });
});
