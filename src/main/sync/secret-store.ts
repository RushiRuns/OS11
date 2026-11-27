/**
 * Where the sync secrets live: the private key of the TLS certificate and the device secret of every paired phone.
 * They are kept in the operating system's credential store (Windows Credential Manager, macOS Keychain, libsecret) and
 * nowhere else: never in the database, never in a file, never in a log (ADR-0011 item 5).
 *
 * If the credential store cannot be used, sync does not start. There is deliberately no fallback to a file.
 */
export interface SecretStore {
  get(key: string): Promise<string | null>;
  set(key: string, value: string): Promise<void>;
  delete(key: string): Promise<void>;
}

export class SecretStoreUnavailableError extends Error {
  constructor(message: string, options?: { cause?: unknown }) {
    super(message, options);
    this.name = 'SecretStoreUnavailableError';
  }
}

/** For tests, and for nothing else: it keeps secrets in memory and forgets them when the process ends. */
export class MemorySecretStore implements SecretStore {
  private readonly values = new Map<string, string>();

  async get(key: string): Promise<string | null> {
    return this.values.get(key) ?? null;
  }

  async set(key: string, value: string): Promise<void> {
    this.values.set(key, value);
  }

  async delete(key: string): Promise<void> {
    this.values.delete(key);
  }

  keys(): string[] {
    return [...this.values.keys()];
  }
}

interface KeytarLike {
  getPassword(service: string, account: string): Promise<string | null>;
  setPassword(service: string, account: string, password: string): Promise<void>;
  deletePassword(service: string, account: string): Promise<boolean>;
}

/**
 * Windows keeps at most 2,560 bytes per credential and fails with an unhelpful error beyond that. Measured with keytar
 * 7.9.0 on Windows 11: 64, 241, 1,200, 1,500 and 2,000 characters all round trip. Everything this app stores (a
 * 64-character device secret, a TLS key of about 1,700 characters as PEM) is under the limit set here.
 */
export const MAX_SECRET_LENGTH = 2000;

/** The credential store through `keytar`, which the app lock already uses. */
export class KeytarSecretStore implements SecretStore {
  private module: KeytarLike | null = null;

  /** `service` has no default on purpose: the installed app and a run from source use different names. */
  constructor(
    private readonly service: string,
    private readonly load: () => Promise<unknown> = () => import('keytar')
  ) {}

  private async keytar(): Promise<KeytarLike> {
    if (this.module) return this.module;
    try {
      const loaded = (await this.load()) as KeytarLike & { default?: KeytarLike };
      const candidate = loaded.default && typeof loaded.default.getPassword === 'function' ? loaded.default : loaded;
      if (typeof candidate.getPassword !== 'function') throw new Error('keytar has no getPassword');
      this.module = candidate;
      return candidate;
    } catch (err) {
      throw new SecretStoreUnavailableError('The operating system credential store is not available, so sync cannot keep its secrets safely.', { cause: err });
    }
  }

  async get(key: string): Promise<string | null> {
    return (await this.keytar()).getPassword(this.service, key);
  }

  async set(key: string, value: string): Promise<void> {
    if (value.length > MAX_SECRET_LENGTH) {
      throw new SecretStoreUnavailableError(`A secret of ${value.length} characters does not fit the credential store (limit ${MAX_SECRET_LENGTH}).`);
    }
    await (await this.keytar()).setPassword(this.service, key, value);
  }

  async delete(key: string): Promise<void> {
    await (await this.keytar()).deletePassword(this.service, key);
  }
}
