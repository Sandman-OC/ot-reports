// The encrypted store (docs/PLAN.md, "Encryption", piece 2). Its stated
// tests: a wrong passphrase, recovery-key unlock, tamper detection reported
// and never ignored, and the backup round trip; plus the plan's fresh IV per
// write and a passphrase change that re-wraps the key.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { makeDemoClient } from '../src/demo/demoClient.ts';
import {
  BackupError,
  belongsTo,
  setUpVault,
  TamperedRecordError,
  unlockWithPassphrase,
  unlockWithRecoveryKey,
  vaultState,
  WrongPassphraseError,
} from '../src/vault/vault.ts';
import { MemoryBackend } from './memory-backend.ts';

const TODAY = '2026-12-18';
const PASSPHRASE = 'kettle orchard violin seventeen';
const ava = makeDemoClient(1, TODAY);
const leo = makeDemoClient(2, TODAY);

/** A store set up as the OT would: recovery key confirmed, then two made-up clients saved. */
async function storeWithTwoClients({ confirmRecovery = true } = {}) {
  const backend = new MemoryBackend();
  const { vault, recoveryKey } = await setUpVault(backend, PASSPHRASE, 1_000);
  if (confirmRecovery) await vault.confirmRecoveryKey();
  await vault.put('c1', 'client', ava, 2_000);
  await vault.put('c1:goal-a', 'goal', { text: ava.goals[0]!.text }, 2_100);
  await vault.put('c2', 'client', leo, 3_000);
  return { backend, vault, recoveryKey };
}

test('a new computer has no store; setup makes one that opens with its passphrase', async () => {
  const backend = new MemoryBackend();
  assert.equal(await vaultState(backend), 'new');
  await setUpVault(backend, PASSPHRASE);
  assert.equal(await vaultState(backend), 'locked');
  await assert.rejects(setUpVault(backend, PASSPHRASE), /already has a store/);
});

test('setup refuses a passphrase under 12 characters', async () => {
  await assert.rejects(setUpVault(new MemoryBackend(), 'eleven char'), /at least 12/);
});

test('a wrong passphrase opens nothing; the right one opens every record', async () => {
  const { backend } = await storeWithTwoClients();
  await assert.rejects(unlockWithPassphrase(backend, 'kettle orchard violin seventeeN'), WrongPassphraseError);
  const { vault } = await unlockWithPassphrase(backend, PASSPHRASE);
  const { records, tampered } = await vault.openAll();
  assert.deepEqual(tampered, []);
  assert.deepEqual(records.find((r) => r.id === 'c1')?.value, ava);
  assert.deepEqual(records.find((r) => r.id === 'c2')?.value, leo);
});

test('the recovery key opens the store and sets a new passphrase; the old passphrase stops working', async () => {
  const { backend, recoveryKey } = await storeWithTwoClients();
  const next = 'lantern copper meadow ninety';
  // Typed in lower case with spaces, as a person copies it from paper.
  const typed = recoveryKey.toLowerCase().replaceAll('-', ' ');
  const { vault } = await unlockWithRecoveryKey(backend, typed, next);
  assert.deepEqual((await vault.openAll()).records.find((r) => r.id === 'c1')?.value, ava);
  await assert.rejects(unlockWithPassphrase(backend, PASSPHRASE), WrongPassphraseError);
  await unlockWithPassphrase(backend, next);
});

test('a wrong recovery key opens nothing and changes nothing', async () => {
  const { backend, recoveryKey } = await storeWithTwoClients();
  const before = structuredClone(backend.meta);
  // One character changed: a well-formed key that is not this store's.
  const wrong = (recoveryKey[0] === 'A' ? 'B' : 'A') + recoveryKey.slice(1);
  await assert.rejects(unlockWithRecoveryKey(backend, wrong, 'lantern copper meadow ninety'), /recovery key does not open/);
  await assert.rejects(unlockWithRecoveryKey(backend, 'not a key', 'lantern copper meadow ninety'), /recovery key does not open/);
  assert.deepEqual(backend.meta, before);
});

test('changing the passphrase re-wraps the key: the new one opens, the old one does not, the recovery key still does', async () => {
  const { backend, vault, recoveryKey } = await storeWithTwoClients();
  const saltBefore = backend.meta!.kdf.salt;
  await assert.rejects(vault.changePassphrase('not my passphrase at all', 'lantern copper meadow ninety'), /current passphrase is not right/);
  await vault.changePassphrase(PASSPHRASE, 'lantern copper meadow ninety');
  assert.notDeepEqual(backend.meta!.kdf.salt, saltBefore);
  await assert.rejects(unlockWithPassphrase(backend, PASSPHRASE), WrongPassphraseError);
  const reopened = await unlockWithPassphrase(backend, 'lantern copper meadow ninety');
  assert.deepEqual((await reopened.vault.openAll()).records.find((r) => r.id === 'c2')?.value, leo);
  await unlockWithRecoveryKey(backend, recoveryKey, 'another long passphrase');
});

test('every write uses a fresh 96-bit IV, so the same content never gives the same ciphertext', async () => {
  const { backend, vault } = await storeWithTwoClients();
  const first = backend.records.get('c1')!;
  await vault.put('c1', 'client', ava, 4_000);
  const second = backend.records.get('c1')!;
  assert.equal(second.iv.length, 12);
  assert.notDeepEqual(second.iv, first.iv);
  assert.notDeepEqual(second.ct, first.ct);
  assert.equal(second.createdAt, 2_000, 'a rewrite keeps the first creation time');
});

test('a changed ciphertext is reported by id and kind, its content is not returned, and the rest still open', async () => {
  const { backend, vault } = await storeWithTwoClients();
  backend.records.get('c1')!.ct[5]! ^= 0x01;
  const { records, tampered } = await vault.openAll();
  assert.deepEqual(
    tampered.map((t) => [t.id, t.kind]),
    [['c1', 'client']],
  );
  assert.ok(tampered[0] instanceof TamperedRecordError);
  assert.deepEqual(
    records.map((r) => r.id),
    ['c1:goal-a', 'c2'],
  );
});

test('moving a ciphertext to another record, or changing a clear timestamp, fails the check too', async () => {
  const { backend, vault } = await storeWithTwoClients();
  const c1 = backend.records.get('c1')!;
  const c2 = backend.records.get('c2')!;
  backend.records.set('c2', { ...c2, iv: c1.iv, ct: c1.ct });
  backend.records.get('c1:goal-a')!.updatedAt += 1;
  const { tampered } = await vault.openAll();
  assert.deepEqual(tampered.map((t) => t.id).sort(), ['c1:goal-a', 'c2']);
});

test('a backup of everything restores into a new store and says what it added', async () => {
  const { vault } = await storeWithTwoClients();
  const file = await vault.exportBackup('backup passphrase 2026', null, 5_000);
  assert.equal((await vault.meta()).lastFullBackupAt, 5_000);

  const other = new MemoryBackend();
  const { vault: fresh } = await setUpVault(other, 'a different store passphrase');
  const summary = await fresh.restoreBackup(file, 'backup passphrase 2026');
  assert.deepEqual(summary.added.map((r) => r.id).sort(), ['c1', 'c1:goal-a', 'c2']);
  assert.deepEqual([summary.updated, summary.repaired], [[], []]);
  assert.deepEqual((await fresh.openAll()).records.find((r) => r.id === 'c1')?.value, ava);

  // Restoring the same file again adds nothing.
  const again = await fresh.restoreBackup(file, 'backup passphrase 2026');
  assert.deepEqual([again.added.length, again.updated.length, again.unchanged], [0, 0, 3]);
});

test('restore replaces a record only with a newer copy, and adds a deleted one back', async () => {
  const { vault } = await storeWithTwoClients();
  const file = await vault.exportBackup('backup passphrase 2026', null, 5_000);
  await vault.put('c2', 'client', { ...leo, school: 'Changed after the backup' }, 6_000);
  await vault.deleteClient('c1');
  const summary = await vault.restoreBackup(file, 'backup passphrase 2026');
  assert.deepEqual(summary.added.map((r) => r.id).sort(), ['c1', 'c1:goal-a']);
  assert.equal(summary.unchanged, 1);
  const c2 = (await vault.openAll()).records.find((r) => r.id === 'c2')!;
  assert.equal((c2.value as typeof leo).school, 'Changed after the backup');
});

test("one client's backup holds that client's records only", async () => {
  const { vault } = await storeWithTwoClients();
  const file = await vault.exportBackup('backup passphrase 2026', 'c1', 5_000);
  assert.equal((await vault.meta()).lastFullBackupAt, null, "one client's backup is not a backup of everything");
  const other = new MemoryBackend();
  const { vault: fresh } = await setUpVault(other, 'a different store passphrase');
  const summary = await fresh.restoreBackup(file, 'backup passphrase 2026');
  assert.deepEqual(summary.added.map((r) => r.id).sort(), ['c1', 'c1:goal-a']);
});

test('a backup file holds no readable client detail', async () => {
  const { vault } = await storeWithTwoClients();
  const file = await vault.exportBackup('backup passphrase 2026');
  for (const text of [ava.givenName, ava.familyName, leo.familyName, ava.school, ava.goals[0]!.text]) assert.ok(!file.includes(text), text);
});

test('a wrong backup passphrase, or a changed backup file, restores nothing', async () => {
  const { vault, backend } = await storeWithTwoClients();
  const file = await vault.exportBackup('backup passphrase 2026');
  await vault.deleteClient('c2');
  const before = await backend.all();
  await assert.rejects(vault.restoreBackup(file, 'not the backup passphrase'), /does not open this backup/);

  const parsed = JSON.parse(file);
  const last = parsed.records.at(-1);
  // Flip one bit of the last record's ciphertext, so earlier records open first.
  const bytes = Uint8Array.from(atob(last.ct), (c) => c.charCodeAt(0));
  bytes[0]! ^= 0x80;
  last.ct = btoa(String.fromCharCode(...bytes));
  await assert.rejects(vault.restoreBackup(JSON.stringify(parsed), 'backup passphrase 2026'), BackupError);
  assert.deepEqual(await backend.all(), before);
  await assert.rejects(vault.restoreBackup('{"hello":1}', 'backup passphrase 2026'), /not a backup from this app/);
});

// The captain's ruling on the review: the printed recovery key also opens every backup, for when the backup passphrase is lost.
test("the store's printed recovery key opens its backups in a new store; another store's key does not", async () => {
  const { vault, recoveryKey } = await storeWithTwoClients();
  const file = await vault.exportBackup('backup passphrase 2026', null, 5_000);
  const compact = recoveryKey.replaceAll('-', '');
  assert.ok(!file.includes(recoveryKey) && !file.includes(compact), 'the backup file does not hold the recovery key');

  const { vault: fresh, recoveryKey: freshKey } = await setUpVault(new MemoryBackend(), 'a different store passphrase');
  await assert.rejects(fresh.restoreBackup(file, freshKey), /passphrase or recovery key does not open this backup/);
  assert.deepEqual((await fresh.openAll()).records, []);
  // Typed in lower case, as a person may copy it from paper.
  const summary = await fresh.restoreBackup(file, recoveryKey.toLowerCase());
  assert.deepEqual(summary.added.map((r) => r.id).sort(), ['c1', 'c1:goal-a', 'c2']);
  assert.deepEqual((await fresh.openAll()).records.find((r) => r.id === 'c1')?.value, ava);
});

test('after the recovery key is re-issued, new backups open with the new key and not the old one', async () => {
  const { backend, recoveryKey } = await storeWithTwoClients({ confirmRecovery: false });
  const { vault, newRecoveryKey } = await unlockWithPassphrase(backend, PASSPHRASE);
  const file = await vault.exportBackup('backup passphrase 2026');
  const { vault: fresh } = await setUpVault(new MemoryBackend(), 'a different store passphrase');
  await assert.rejects(fresh.restoreBackup(file, recoveryKey), /does not open this backup/);
  assert.equal((await fresh.restoreBackup(file, newRecoveryKey!)).added.length, 3);
});

test('unlocking with the recovery key keeps it opening backups made before and after', async () => {
  const { backend, vault, recoveryKey } = await storeWithTwoClients();
  const before = await vault.exportBackup('backup passphrase 2026');
  const { vault: reopened } = await unlockWithRecoveryKey(backend, recoveryKey, 'lantern copper meadow ninety');
  const after = await reopened.exportBackup('backup passphrase 2027');
  for (const file of [before, after]) {
    const { vault: fresh } = await setUpVault(new MemoryBackend(), 'a different store passphrase');
    assert.equal((await fresh.restoreBackup(file, recoveryKey)).added.length, 3);
  }
});

test('a backup stops at a record that fails its check, rather than leaving it out', async () => {
  const { vault, backend } = await storeWithTwoClients();
  backend.records.get('c2')!.ct[0]! ^= 0x01;
  await assert.rejects(vault.exportBackup('backup passphrase 2026'), TamperedRecordError);
});

test('when the setup recovery key was never confirmed, the next unlock makes a new one and the old one stops working', async () => {
  const { backend, recoveryKey } = await storeWithTwoClients({ confirmRecovery: false });
  const first = await unlockWithPassphrase(backend, PASSPHRASE);
  assert.ok(first.newRecoveryKey);
  assert.notEqual(first.newRecoveryKey, recoveryKey);
  await first.vault.confirmRecoveryKey();
  assert.equal((await unlockWithPassphrase(backend, PASSPHRASE)).newRecoveryKey, null);
  await assert.rejects(unlockWithRecoveryKey(backend, recoveryKey, 'lantern copper meadow ninety'), /recovery key does not open/);
  await unlockWithRecoveryKey(backend, first.newRecoveryKey, 'lantern copper meadow ninety');
});

test('a locked vault refuses to read or write', async () => {
  const { vault } = await storeWithTwoClients();
  vault.lock();
  await assert.rejects(vault.openAll(), /locked/);
  await assert.rejects(vault.put('c3', 'client', ava), /locked/);
});

test("a client's records are its own id and ids under it, not another id that starts the same", () => {
  assert.ok(belongsTo('c1', 'c1'));
  assert.ok(belongsTo('c1', 'c1:goal-a'));
  assert.ok(!belongsTo('c1', 'c12'));
});

test('delete everything removes the keys and records', async () => {
  const { vault, backend } = await storeWithTwoClients();
  await vault.deleteEverything();
  assert.equal(await vaultState(backend), 'new');
  assert.equal(backend.records.size, 0);
  assert.ok(vault.locked);
});

test('restoring a backup replaces a stored record that fails its check, even when the stored copy looks newer', async () => {
  const { vault, backend } = await storeWithTwoClients();
  const file = await vault.exportBackup('backup passphrase 2026', null, 5_000);
  // Damaged after the backup; its clear timestamp still matches the backup's copy.
  backend.records.get('c1')!.ct[2]! ^= 0x01;
  assert.deepEqual(
    (await vault.openAll()).tampered.map((t) => t.id),
    ['c1'],
  );
  const summary = await vault.restoreBackup(file, 'backup passphrase 2026');
  assert.deepEqual(
    summary.repaired.map((r) => r.id),
    ['c1'],
  );
  assert.deepEqual([summary.added.length, summary.updated.length, summary.unchanged], [0, 0, 2]);
  const { records, tampered } = await vault.openAll();
  assert.deepEqual(tampered, []);
  assert.deepEqual(records.find((r) => r.id === 'c1')?.value, ava);
});
