// A Backend held in memory, for testing the vault under Node, which has no
// IndexedDB. Values are copied in and out with structuredClone, as IndexedDB
// does, so a test changing bytes it read cannot reach the store by accident.
// The end-to-end journeys test the real IndexedDB backend.
import type { Backend, KeyMeta, StoredRecord } from '../src/vault/backend.ts';

export class MemoryBackend implements Backend {
  meta: KeyMeta | undefined;
  records = new Map<string, StoredRecord>();

  async getMeta() {
    return structuredClone(this.meta);
  }
  async putMeta(meta: KeyMeta) {
    this.meta = structuredClone(meta);
  }
  async all() {
    return [...this.records.values()].map((r) => structuredClone(r));
  }
  async putAll(records: StoredRecord[]) {
    for (const r of records) this.records.set(r.id, structuredClone(r));
  }
  async delete(ids: string[]) {
    for (const id of ids) this.records.delete(id);
  }
  async destroy() {
    this.meta = undefined;
    this.records.clear();
  }
}
