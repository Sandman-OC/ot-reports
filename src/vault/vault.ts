// The encrypted store: setup, unlock, records, passphrase change, backup and
// restore. While locked nothing here holds a key; an unlocked Vault holds the
// data key as a non-extractable CryptoKey and nothing else secret.
import type { Backend, KeyMeta, StoredRecord } from './backend.ts';
import {
  backupSecretFromRecovery,
  deriveWrappingKey,
  formatRecoveryKey,
  fromBase64,
  importDataKey,
  IntegrityError,
  MIN_PASSPHRASE_LENGTH,
  open,
  openJson,
  parseRecoveryKey,
  PBKDF2_ITERATIONS,
  randomBytes,
  recoveryWrappingKey,
  seal,
  sealJson,
  toBase64,
  type Sealed,
} from './crypto.ts';

const PASSPHRASE_AAD = 'ot-reports:data-key:v1:passphrase';
const RECOVERY_AAD = 'ot-reports:data-key:v1:recovery';
const BACKUP_KEY_AAD = 'ot-reports:backup-key:v1';
const BACKUP_RECOVERY_AAD = 'ot-reports:backup-key:v1:recovery';
const RECOVERY_BACKUP_SECRET_AAD = 'ot-reports:recovery-backup-secret:v1';

/**
 * Every clear field of a record is bound into its GCM check, so changing an
 * id, kind or timestamp, or moving a ciphertext to another record, fails the
 * check like changing the ciphertext does.
 */
function recordAad(r: Pick<StoredRecord, 'id' | 'kind' | 'createdAt' | 'updatedAt'>): string {
  return `ot-reports:record:v1:${JSON.stringify([r.id, r.kind, r.createdAt, r.updatedAt])}`;
}

export class WrongPassphraseError extends Error {
  constructor(what = 'That passphrase does not open this store.') {
    super(what);
    this.name = 'WrongPassphraseError';
  }
}

/** A record whose GCM check failed: changed outside the app, or damaged. */
export class TamperedRecordError extends Error {
  readonly id: string;
  readonly kind: string;
  constructor(id: string, kind: string) {
    super(`Record ${id} (${kind}) failed its integrity check. It was changed outside the app or damaged, so it was not opened.`);
    this.name = 'TamperedRecordError';
    this.id = id;
    this.kind = kind;
  }
}

export class BackupError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'BackupError';
  }
}

export interface PlainRecord<T = unknown> {
  id: string;
  kind: string;
  createdAt: number;
  updatedAt: number;
  value: T;
}

export interface OpenResult {
  records: PlainRecord[];
  /** Records whose integrity check failed. Reported to the OT, never silently dropped. */
  tampered: TamperedRecordError[];
}

export interface RestoreSummary {
  added: PlainRecord[];
  updated: PlainRecord[];
  /** Records here that failed their integrity check, replaced by the backup's copy. */
  repaired: PlainRecord[];
  /** Records already here, intact, and as new or newer than the backup's copy. */
  unchanged: number;
}

/** One client's records: the client record itself and every record under its id. */
export function belongsTo(clientId: string, recordId: string): boolean {
  return recordId === clientId || recordId.startsWith(`${clientId}:`);
}

function assertPassphrase(passphrase: string) {
  if ([...passphrase].length < MIN_PASSPHRASE_LENGTH) throw new Error(`A passphrase needs at least ${MIN_PASSPHRASE_LENGTH} characters.`);
}

async function wrapWithPassphrase(raw: Uint8Array, passphrase: string): Promise<Pick<KeyMeta, 'kdf' | 'byPassphrase'>> {
  const salt = randomBytes(16);
  const kek = await deriveWrappingKey(passphrase, salt, PBKDF2_ITERATIONS);
  return { kdf: { salt, iterations: PBKDF2_ITERATIONS }, byPassphrase: await seal(kek, raw, PASSPHRASE_AAD) };
}

async function unwrap(kek: CryptoKey, sealed: Sealed, aad: string, error: () => Error): Promise<Uint8Array> {
  try {
    return await open(kek, sealed, aad);
  } catch (e) {
    if (e instanceof IntegrityError) throw error();
    throw e;
  }
}

/** Wraps the data key for a recovery key, and keeps that key's backup secret sealed under the data key. */
async function wrapForRecovery(recovery: Uint8Array, raw: Uint8Array): Promise<Pick<KeyMeta, 'byRecovery' | 'recoveryBackup'>> {
  const secret = await backupSecretFromRecovery(recovery);
  try {
    return {
      byRecovery: await seal(await recoveryWrappingKey(recovery), raw, RECOVERY_AAD),
      recoveryBackup: await seal(await importDataKey(raw), secret, RECOVERY_BACKUP_SECRET_AAD),
    };
  } finally {
    secret.fill(0);
  }
}

export type VaultState = 'new' | 'locked';

export async function vaultState(backend: Backend): Promise<VaultState> {
  return (await backend.getMeta()) ? 'locked' : 'new';
}

export interface Unlocked {
  vault: Vault;
  /** Set when the store had no confirmed recovery key: a new one, to show the OT once. */
  newRecoveryKey: string | null;
}

/** Makes a new store. Returns the open vault and the recovery key to show once. */
export async function setUpVault(backend: Backend, passphrase: string, now = Date.now()): Promise<{ vault: Vault; recoveryKey: string }> {
  assertPassphrase(passphrase);
  if (await backend.getMeta()) throw new Error('This computer already has a store. Unlock it, or delete it first.');
  const raw = randomBytes(32);
  const recovery = randomBytes(32);
  try {
    const meta: KeyMeta = {
      version: 1,
      ...(await wrapWithPassphrase(raw, passphrase)),
      ...(await wrapForRecovery(recovery, raw)),
      recoveryConfirmed: false,
      createdAt: now,
      lastFullBackupAt: null,
    };
    await backend.putMeta(meta);
    return { vault: new Vault(backend, await importDataKey(raw)), recoveryKey: formatRecoveryKey(recovery) };
  } finally {
    raw.fill(0);
    recovery.fill(0);
  }
}

async function finishUnlock(backend: Backend, meta: KeyMeta, raw: Uint8Array): Promise<Unlocked> {
  try {
    let newRecoveryKey: string | null = null;
    if (!meta.recoveryConfirmed) {
      // The recovery key shown at setup was never confirmed (the page closed
      // first); it is not stored, so make a new one to show.
      const recovery = randomBytes(32);
      await backend.putMeta({ ...meta, ...(await wrapForRecovery(recovery, raw)) });
      newRecoveryKey = formatRecoveryKey(recovery);
      recovery.fill(0);
    }
    return { vault: new Vault(backend, await importDataKey(raw)), newRecoveryKey };
  } finally {
    raw.fill(0);
  }
}

export async function unlockWithPassphrase(backend: Backend, passphrase: string): Promise<Unlocked> {
  const meta = await backend.getMeta();
  if (!meta) throw new Error('There is no store on this computer yet.');
  const kek = await deriveWrappingKey(passphrase, meta.kdf.salt, meta.kdf.iterations);
  const raw = await unwrap(kek, meta.byPassphrase, PASSPHRASE_AAD, () => new WrongPassphraseError());
  return finishUnlock(backend, meta, raw);
}

/**
 * Opens the store with the printed recovery key and at once sets a new
 * passphrase, since the OT reaching for the recovery key has lost the old one.
 */
export async function unlockWithRecoveryKey(backend: Backend, recoveryText: string, newPassphrase: string): Promise<Unlocked> {
  assertPassphrase(newPassphrase);
  const meta = await backend.getMeta();
  if (!meta) throw new Error('There is no store on this computer yet.');
  const recovery = parseRecoveryKey(recoveryText);
  const wrong = () => new WrongPassphraseError('That recovery key does not open this store.');
  if (!recovery) throw wrong();
  const raw = await unwrap(await recoveryWrappingKey(recovery), meta.byRecovery, RECOVERY_AAD, wrong);
  recovery.fill(0);
  const rewrapped: KeyMeta = { ...meta, ...(await wrapWithPassphrase(raw, newPassphrase)), recoveryConfirmed: true };
  await backend.putMeta(rewrapped);
  return finishUnlock(backend, rewrapped, raw);
}

// The backup file: its own random data key, wrapped twice - by a key derived
// from the backup passphrase with its own salt, and by the store's recovery
// key's backup secret, so the printed recovery key also opens it - then every
// record sealed again under that key with the same per-record binding as the
// store.
interface BackupFile {
  format: 'ot-reports-backup';
  version: 1;
  createdAt: number;
  scope: 'everything' | 'client';
  kdf: { salt: string; iterations: number };
  key: { iv: string; ct: string };
  keyByRecovery: { iv: string; ct: string };
  records: { id: string; kind: string; createdAt: number; updatedAt: number; iv: string; ct: string }[];
}

export class Vault {
  readonly backend: Backend;
  #key: CryptoKey | null;

  constructor(backend: Backend, key: CryptoKey) {
    this.backend = backend;
    this.#key = key;
  }

  get locked(): boolean {
    return this.#key === null;
  }

  /** Drops the data key. This Vault can do nothing more; unlocking makes a new one. */
  lock(): void {
    this.#key = null;
  }

  #dataKey(): CryptoKey {
    if (!this.#key) throw new Error('The store is locked.');
    return this.#key;
  }

  async #seal(id: string, kind: string, value: unknown, createdAt: number, updatedAt: number): Promise<StoredRecord> {
    const head = { id, kind, createdAt, updatedAt };
    return { ...head, ...(await sealJson(this.#dataKey(), value, recordAad(head))) };
  }

  async #open(r: StoredRecord): Promise<PlainRecord> {
    try {
      return { id: r.id, kind: r.kind, createdAt: r.createdAt, updatedAt: r.updatedAt, value: await openJson(this.#dataKey(), r, recordAad(r)) };
    } catch (e) {
      if (e instanceof IntegrityError) throw new TamperedRecordError(r.id, r.kind);
      throw e;
    }
  }

  async #opens(r: StoredRecord): Promise<boolean> {
    try {
      await open(this.#dataKey(), r, recordAad(r));
      return true;
    } catch (e) {
      if (e instanceof IntegrityError) return false;
      throw e;
    }
  }

  /** Opens every record. A record failing its check is listed in `tampered` and its content is never returned. */
  async openAll(): Promise<OpenResult> {
    const records: PlainRecord[] = [];
    const tampered: TamperedRecordError[] = [];
    for (const r of await this.backend.all()) {
      try {
        records.push(await this.#open(r));
      } catch (e) {
        if (e instanceof TamperedRecordError) tampered.push(e);
        else throw e;
      }
    }
    return { records, tampered };
  }

  /** Opens one record, or null when there is none with that id. A record failing its check throws TamperedRecordError. */
  async get<T = unknown>(id: string): Promise<PlainRecord<T> | null> {
    const stored = (await this.backend.all()).find((r) => r.id === id);
    return stored ? ((await this.#open(stored)) as PlainRecord<T>) : null;
  }

  /** Writes a record, sealed with a fresh IV. Keeps its first createdAt. */
  async put<T>(id: string, kind: string, value: T, now = Date.now()): Promise<PlainRecord<T>> {
    const existing = (await this.backend.all()).find((r) => r.id === id);
    const createdAt = existing?.createdAt ?? now;
    await this.backend.putAll([await this.#seal(id, kind, value, createdAt, now)]);
    return { id, kind, createdAt, updatedAt: now, value };
  }

  async deleteRecord(id: string): Promise<void> {
    this.#dataKey();
    await this.backend.delete([id]);
  }

  async deleteClient(clientId: string): Promise<void> {
    this.#dataKey();
    await this.backend.delete((await this.backend.all()).filter((r) => belongsTo(clientId, r.id)).map((r) => r.id));
  }

  async deleteEverything(): Promise<void> {
    this.#dataKey();
    await this.backend.destroy();
    this.lock();
  }

  /** Re-wraps the data key under a new passphrase with a new salt. The data, and the recovery key, stay as they are. */
  async changePassphrase(current: string, next: string): Promise<void> {
    this.#dataKey();
    assertPassphrase(next);
    const meta = (await this.backend.getMeta())!;
    const kek = await deriveWrappingKey(current, meta.kdf.salt, meta.kdf.iterations);
    const raw = await unwrap(kek, meta.byPassphrase, PASSPHRASE_AAD, () => new WrongPassphraseError('Your current passphrase is not right.'));
    try {
      await this.backend.putMeta({ ...meta, ...(await wrapWithPassphrase(raw, next)) });
    } finally {
      raw.fill(0);
    }
  }

  async meta(): Promise<KeyMeta> {
    this.#dataKey();
    return (await this.backend.getMeta())!;
  }

  async confirmRecoveryKey(): Promise<void> {
    await this.backend.putMeta({ ...(await this.meta()), recoveryConfirmed: true });
  }

  /**
   * Writes a backup of everything, or of one client, as the text of a file.
   * A record failing its integrity check stops the backup, rather than
   * leaving a backup that silently lacks it.
   */
  async exportBackup(passphrase: string, clientId: string | null = null, now = Date.now()): Promise<string> {
    assertPassphrase(passphrase);
    const stored = (await this.backend.all()).filter((r) => clientId === null || belongsTo(clientId, r.id));
    if (clientId !== null && stored.length === 0) throw new BackupError('That client is not in the store.');
    const raw = randomBytes(32);
    const salt = randomBytes(16);
    try {
      const backupKey = await importDataKey(raw);
      const kek = await deriveWrappingKey(passphrase, salt, PBKDF2_ITERATIONS);
      const wrapped = await seal(kek, raw, BACKUP_KEY_AAD);
      const secret = await open(this.#dataKey(), (await this.meta()).recoveryBackup, RECOVERY_BACKUP_SECRET_AAD);
      const byRecovery = await seal(await importDataKey(secret), raw, BACKUP_RECOVERY_AAD);
      secret.fill(0);
      const records: BackupFile['records'] = [];
      for (const r of stored) {
        const plain = await open(this.#dataKey(), r, recordAad(r)).catch((e) => {
          throw e instanceof IntegrityError ? new TamperedRecordError(r.id, r.kind) : e;
        });
        const sealed = await seal(backupKey, plain, recordAad(r));
        plain.fill(0);
        records.push({ id: r.id, kind: r.kind, createdAt: r.createdAt, updatedAt: r.updatedAt, iv: toBase64(sealed.iv), ct: toBase64(sealed.ct) });
      }
      const file: BackupFile = {
        format: 'ot-reports-backup',
        version: 1,
        createdAt: now,
        scope: clientId === null ? 'everything' : 'client',
        kdf: { salt: toBase64(salt), iterations: PBKDF2_ITERATIONS },
        key: { iv: toBase64(wrapped.iv), ct: toBase64(wrapped.ct) },
        keyByRecovery: { iv: toBase64(byRecovery.iv), ct: toBase64(byRecovery.ct) },
        records,
      };
      if (clientId === null) await this.backend.putMeta({ ...(await this.meta()), lastFullBackupAt: now });
      return JSON.stringify(file);
    } finally {
      raw.fill(0);
    }
  }

  /**
   * Unwraps a backup's key with what the OT typed: the printed recovery key of
   * the store that made it, or the backup passphrase. Text that reads as a
   * recovery key is tried as one first, which costs no key stretching.
   */
  async #openBackupKey(file: BackupFile, typed: string): Promise<Uint8Array> {
    const wrong = () => new WrongPassphraseError('That passphrase or recovery key does not open this backup.');
    const recovery = parseRecoveryKey(typed);
    if (recovery && file.keyByRecovery) {
      const secret = await backupSecretFromRecovery(recovery);
      recovery.fill(0);
      try {
        return await open(await importDataKey(secret), { iv: fromBase64(file.keyByRecovery.iv), ct: fromBase64(file.keyByRecovery.ct) }, BACKUP_RECOVERY_AAD);
      } catch (e) {
        if (!(e instanceof IntegrityError)) throw e;
      } finally {
        secret.fill(0);
      }
    }
    const kek = await deriveWrappingKey(typed, fromBase64(file.kdf.salt), file.kdf.iterations);
    return unwrap(kek, { iv: fromBase64(file.key.iv), ct: fromBase64(file.key.ct) }, BACKUP_KEY_AAD, wrong);
  }

  /**
   * Merges a backup into the store by record id: a record not here is added,
   * one here but older than the backup's, or failing its integrity check, is
   * replaced, and the rest stay. The
   * whole backup is opened and checked before anything is written, so a
   * wrong passphrase or a changed file writes nothing.
   */
  async restoreBackup(text: string, secret: string): Promise<RestoreSummary> {
    this.#dataKey();
    let file: BackupFile;
    try {
      file = JSON.parse(text) as BackupFile;
    } catch {
      throw new BackupError('That file is not a backup from this app.');
    }
    if (file?.format !== 'ot-reports-backup' || file.version !== 1 || !Array.isArray(file.records)) throw new BackupError('That file is not a backup from this app.');
    // The iteration count comes from the file; a changed one is caught by the
    // key's GCM check, but an absurd one would hang the app first.
    if (!Number.isInteger(file.kdf?.iterations) || file.kdf.iterations < 100_000 || file.kdf.iterations > 10_000_000) {
      throw new BackupError('That backup file is damaged.');
    }
    const raw = await this.#openBackupKey(file, secret);
    const backupKey = await importDataKey(raw);
    raw.fill(0);

    const incoming: PlainRecord[] = [];
    for (const r of file.records) {
      try {
        incoming.push({ ...r, value: await openJson(backupKey, { iv: fromBase64(r.iv), ct: fromBase64(r.ct) }, recordAad(r)) });
      } catch (e) {
        if (e instanceof IntegrityError) throw new BackupError(`The backup's record ${r.id} (${r.kind}) failed its integrity check: the file was changed or damaged. Nothing was restored.`);
        throw e;
      }
    }

    const here = new Map((await this.backend.all()).map((r) => [r.id, r]));
    const summary: RestoreSummary = { added: [], updated: [], repaired: [], unchanged: 0 };
    const writes: StoredRecord[] = [];
    for (const r of incoming) {
      const existing = here.get(r.id);
      // A stored copy that fails its check counts as missing, whatever its
      // clear timestamp says: restoring is how the OT repairs it.
      const damaged = existing ? !(await this.#opens(existing)) : false;
      if (existing && !damaged && existing.updatedAt >= r.updatedAt) {
        summary.unchanged++;
        continue;
      }
      writes.push(await this.#seal(r.id, r.kind, r.value, r.createdAt, r.updatedAt));
      (damaged ? summary.repaired : existing ? summary.updated : summary.added).push(r);
    }
    await this.backend.putAll(writes);
    return summary;
  }
}
