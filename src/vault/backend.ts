// What the vault keeps on disk. Every field outside `iv` and `ct` is in the
// clear, so only ids, kinds and timestamps may go there: the plan's rule for
// what IndexedDB may hold.
import type { Sealed } from './crypto.ts';

export interface StoredRecord extends Sealed {
  /**
   * A random id. A record that belongs to a client has an id starting with
   * that client's id and a colon, so one client's records are found without
   * keeping a readable link.
   */
  id: string;
  kind: string;
  /** Milliseconds since 1970. */
  createdAt: number;
  updatedAt: number;
}

/** The store's keys: the data key twice wrapped, and nothing that opens it on its own. */
export interface KeyMeta {
  version: 1;
  /** PBKDF2 salt and iterations for the passphrase's wrapping key; a new salt with every passphrase change. */
  kdf: { salt: Uint8Array; iterations: number };
  byPassphrase: Sealed;
  byRecovery: Sealed;
  /** The recovery key's backup secret (crypto.ts, backupSecretFromRecovery), sealed under the data key: every backup is also wrapped for it. */
  recoveryBackup: Sealed;
  /** False until the OT confirms they kept the recovery key; while false, the next unlock makes and shows a new one. */
  recoveryConfirmed: boolean;
  createdAt: number;
  /** When the OT last saved a backup of everything; drives the backup reminder. */
  lastFullBackupAt: number | null;
}

export interface Backend {
  getMeta(): Promise<KeyMeta | undefined>;
  putMeta(meta: KeyMeta): Promise<void>;
  all(): Promise<StoredRecord[]>;
  /** Writes every record, or none of them. */
  putAll(records: StoredRecord[]): Promise<void>;
  delete(ids: string[]): Promise<void>;
  /** Removes the whole store: records and keys. */
  destroy(): Promise<void>;
}
