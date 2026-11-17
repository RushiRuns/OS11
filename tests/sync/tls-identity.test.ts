import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { loadOrCreateTlsIdentity, CERT_FILE, TLS_KEY_SECRET } from '../../src/main/sync/tls-identity.js';
import { generateCertificate } from '../../src/main/sync/certificate.js';
import { MemorySecretStore, KeytarSecretStore, SecretStoreUnavailableError, MAX_SECRET_LENGTH } from '../../src/main/sync/secret-store.js';

describe('The server certificate is made once and kept', () => {
  let dir: string;
  let secrets: MemorySecretStore;

  beforeEach(() => {
    dir = fs.mkdtempSync(path.join(os.tmpdir(), 'os11-tls-'));
    secrets = new MemorySecretStore();
  });
  afterEach(() => fs.rmSync(dir, { recursive: true, force: true }));

  const load = (now?: Date) => loadOrCreateTlsIdentity({ directory: dir, secrets, now: now ? () => now : undefined });

  it('makes a certificate on the first run: the certificate in a file, the key only in the credential store', async () => {
    const first = await load();
    expect(first.created).toBe(true);
    expect(first.replacedBecause).toBeNull();
    expect(first.fingerprint).toMatch(/^[0-9a-f]{64}$/);

    expect(fs.readFileSync(path.join(dir, CERT_FILE), 'utf8')).toBe(first.certPem);
    expect(await secrets.get(TLS_KEY_SECRET)).toBe(first.keyPem);
    // The key is in no file at all.
    for (const name of fs.readdirSync(dir)) {
      expect(fs.readFileSync(path.join(dir, name), 'utf8'), name).not.toContain('PRIVATE KEY');
    }
  });

  it('gives the same certificate, so the same fingerprint, on every later run', async () => {
    const first = await load();
    const second = await load();
    expect(second.created).toBe(false);
    expect(second.fingerprint).toBe(first.fingerprint);
    expect(second.certPem).toBe(first.certPem);
    expect(second.keyPem).toBe(first.keyPem);
  });

  it('leaves no temporary file behind', async () => {
    await load();
    expect(fs.readdirSync(dir)).toEqual([CERT_FILE]);
  });

  describe('replaces it, and says why, only when it cannot be used', () => {
    it('when the key is gone from the credential store', async () => {
      const first = await load();
      await secrets.delete(TLS_KEY_SECRET);
      const next = await load();
      expect(next.created).toBe(true);
      expect(next.replacedBecause).toContain('private key is missing');
      expect(next.fingerprint).not.toBe(first.fingerprint);
    });

    it('when the certificate file is gone', async () => {
      const first = await load();
      fs.rmSync(path.join(dir, CERT_FILE));
      const next = await load();
      expect(next.replacedBecause).toContain('certificate file is missing');
      expect(next.fingerprint).not.toBe(first.fingerprint);
    });

    it('when the certificate file is damaged', async () => {
      await load();
      fs.writeFileSync(path.join(dir, CERT_FILE), 'not a certificate');
      const next = await load();
      expect(next.replacedBecause).toContain('could not be read');
      expect(next.created).toBe(true);
    });

    it('when the key belongs to another certificate', async () => {
      await load();
      await secrets.set(TLS_KEY_SECRET, (await generateCertificate()).keyPem);
      const next = await load();
      expect(next.replacedBecause).toContain('does not belong');
    });

    it('when less than 30 days of validity are left', async () => {
      const first = await load();
      const almostExpired = new Date(first.certPem ? Date.now() + 3650 * 24 * 3600 * 1000 - 10 * 24 * 3600 * 1000 : 0);
      const next = await load(almostExpired);
      expect(next.replacedBecause).toContain('about to expire');
      expect(next.fingerprint).not.toBe(first.fingerprint);
    });

    it('and the new certificate is then kept like any other', async () => {
      await load();
      await secrets.delete(TLS_KEY_SECRET);
      const replaced = await load();
      const again = await load();
      expect(again.created).toBe(false);
      expect(again.fingerprint).toBe(replaced.fingerprint);
    });
  });

  it('writes nothing, anywhere, when the credential store cannot be used', async () => {
    const broken = new KeytarSecretStore('test', async () => {
      throw new Error('no keytar here');
    });
    await expect(loadOrCreateTlsIdentity({ directory: dir, secrets: broken })).rejects.toBeInstanceOf(SecretStoreUnavailableError);
    expect(fs.readdirSync(dir)).toEqual([]); // no certificate, no key, no fallback file
  });
});

describe('The credential store through keytar', () => {
  function fakeKeytar() {
    const entries = new Map<string, string>();
    return {
      entries,
      module: {
        getPassword: async (service: string, account: string) => entries.get(`${service}/${account}`) ?? null,
        setPassword: async (service: string, account: string, password: string) => void entries.set(`${service}/${account}`, password),
        deletePassword: async (service: string, account: string) => entries.delete(`${service}/${account}`),
      },
    };
  }

  it('stores, reads and deletes under its own service name', async () => {
    const fake = fakeKeytar();
    const store = new KeytarSecretStore('OS11 Sync', async () => fake.module);
    await store.set('peer.abc', 'secret-value');
    expect([...fake.entries.keys()]).toEqual(['OS11 Sync/peer.abc']);
    expect(await store.get('peer.abc')).toBe('secret-value');
    expect(await store.get('peer.other')).toBeNull();
    await store.delete('peer.abc');
    expect(await store.get('peer.abc')).toBeNull();
  });

  it('works when the module is delivered as a default export (how an ES import of keytar looks)', async () => {
    const fake = fakeKeytar();
    const store = new KeytarSecretStore('OS11 Sync', async () => ({ default: fake.module }));
    await store.set('k', 'v');
    expect(await store.get('k')).toBe('v');
  });

  it('says so, and does not pretend, when keytar cannot be loaded', async () => {
    const store = new KeytarSecretStore('OS11 Sync', async () => {
      throw new Error('Cannot find module keytar');
    });
    await expect(store.get('k')).rejects.toBeInstanceOf(SecretStoreUnavailableError);
    await expect(store.set('k', 'v')).rejects.toBeInstanceOf(SecretStoreUnavailableError);
  });

  it('refuses a value that the Windows credential store would reject', async () => {
    const store = new KeytarSecretStore('OS11 Sync', async () => fakeKeytar().module);
    await expect(store.set('k', 'x'.repeat(MAX_SECRET_LENGTH + 1))).rejects.toBeInstanceOf(SecretStoreUnavailableError);
    await expect(store.set('k', 'x'.repeat(MAX_SECRET_LENGTH))).resolves.toBeUndefined();
  });
});
