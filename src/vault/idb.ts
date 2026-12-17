// The vault's IndexedDB backend: database "ot-reports" with a "meta" store
// holding the wrapped keys and a "records" store holding sealed records.
import type { Backend, KeyMeta, StoredRecord } from './backend.ts';

export const DB_NAME = 'ot-reports';
const VERSION = 1;

function request<T>(req: IDBRequest<T>): Promise<T> {
  return new Promise((resolve, reject) => {
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

function done(tx: IDBTransaction): Promise<void> {
  return new Promise((resolve, reject) => {
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
    tx.onabort = () => reject(tx.error ?? new Error('the write was abandoned'));
  });
}

function openDb(): Promise<IDBDatabase> {
  const req = indexedDB.open(DB_NAME, VERSION);
  req.onupgradeneeded = () => {
    const db = req.result;
    if (!db.objectStoreNames.contains('meta')) db.createObjectStore('meta');
    if (!db.objectStoreNames.contains('records')) db.createObjectStore('records', { keyPath: 'id' });
  };
  return request(req).then((db) => {
    // Lets "Delete everything" in one tab go ahead while another holds the database open.
    db.onversionchange = () => db.close();
    return db;
  });
}

export class IdbBackend implements Backend {
  #db: Promise<IDBDatabase> | null = null;

  #open(): Promise<IDBDatabase> {
    // A failed open is not kept: the next call tries again.
    this.#db ??= openDb().catch((e: unknown) => {
      this.#db = null;
      throw e;
    });
    return this.#db;
  }

  async getMeta(): Promise<KeyMeta | undefined> {
    const db = await this.#open();
    return request(db.transaction('meta').objectStore('meta').get('keys') as IDBRequest<KeyMeta | undefined>);
  }

  async putMeta(meta: KeyMeta): Promise<void> {
    const db = await this.#open();
    const tx = db.transaction('meta', 'readwrite');
    tx.objectStore('meta').put(meta, 'keys');
    await done(tx);
  }

  async all(): Promise<StoredRecord[]> {
    const db = await this.#open();
    return request(db.transaction('records').objectStore('records').getAll() as IDBRequest<StoredRecord[]>);
  }

  async putAll(records: StoredRecord[]): Promise<void> {
    const db = await this.#open();
    const tx = db.transaction('records', 'readwrite');
    const store = tx.objectStore('records');
    for (const r of records) store.put(r);
    await done(tx);
  }

  async delete(ids: string[]): Promise<void> {
    const db = await this.#open();
    const tx = db.transaction('records', 'readwrite');
    const store = tx.objectStore('records');
    for (const id of ids) store.delete(id);
    await done(tx);
  }

  async destroy(): Promise<void> {
    const db = await this.#open();
    db.close();
    this.#db = null;
    await new Promise<void>((resolve, reject) => {
      const req = indexedDB.deleteDatabase(DB_NAME);
      req.onsuccess = () => resolve();
      req.onerror = () => reject(req.error);
      // Another tab holding the database open delays the delete until it closes.
      req.onblocked = () => reject(new Error('Close the app in your other tabs or windows, then try again.'));
    });
  }
}
