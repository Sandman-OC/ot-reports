// The encrypted store in the browser (docs/PLAN.md, "Encryption", piece 2):
// OTs cannot let client or practice information leave their control, so on
// disk it is ciphertext only, the screen is cleared when the app locks, and a
// changed record is reported rather than used.
import { readFileSync } from 'node:fs';
import type { Page } from '@playwright/test';
import { SURNAMES } from '../src/demo/demoClient.ts';
import { evidence, expect, expectNoneOf, opened, openInstalled, PASSPHRASE, rawStore, restore, saveBackup, settled, setUpStore, storedRecords, test, unlock } from './site.ts';

/** Made-up practice details, saved in Settings. */
const OT = { name: 'Pat Example', qualification: 'BOccThy (made up)', registration: 'OCC0000000001', practice: 'Wattle Example Therapy' };

/** The names of the made-up clients on screen, as their cards are labelled. */
async function clientNames(page: Page): Promise<string[]> {
  return page.getByRole('article').evaluateAll((cards) => cards.map((c) => c.getAttribute('aria-label')!));
}

async function makeClients(page: Page, count: number): Promise<string[]> {
  for (let i = 0; i < count; i++) await page.getByRole('button', { name: 'Make a made-up client' }).click();
  await expect(page.getByRole('article')).toHaveCount(count);
  return clientNames(page);
}

async function saveSettings(page: Page) {
  await page.getByLabel('Your name').fill(OT.name);
  await page.getByLabel('Qualification').fill(OT.qualification);
  await page.getByLabel('Registration number').fill(OT.registration);
  await page.getByLabel('Practice name').fill(OT.practice);
  await page.getByRole('button', { name: 'Save settings' }).click();
  await expect(page.getByRole('status').filter({ hasText: 'Settings saved.' })).toBeVisible();
}

/** Everything the page shows or holds in its fields, for checking nothing decrypted is left. */
async function pageText(page: Page): Promise<string> {
  return page.evaluate(() => [document.documentElement.outerHTML, document.body.innerText, ...Array.from(document.querySelectorAll('input'), (i) => i.value)].join('\n'));
}

test('first run: a short passphrase is refused, the meter rates it, and the recovery key is shown once', async ({ page }) => {
  await openInstalled(page);
  await expect(page.getByRole('heading', { name: 'Set up the encrypted store' })).toBeVisible();
  const create = page.getByRole('button', { name: 'Create the encrypted store' });

  await page.getByLabel('Passphrase', { exact: true }).fill('short pass');
  await page.getByLabel('Type it again').fill('short pass');
  await expect(page.getByTestId('strength')).toHaveAttribute('data-level', 'too-short');
  await expect(page.getByTestId('strength')).toContainText('Use at least 12 characters (10 so far).');
  await expect(create).toBeDisabled();

  await page.getByLabel('Passphrase', { exact: true }).fill('password1234');
  await page.getByLabel('Type it again').fill('password1234');
  await expect(page.getByTestId('strength')).toHaveAttribute('data-level', 'weak');

  await page.getByLabel('Passphrase', { exact: true }).fill(PASSPHRASE);
  await expect(page.getByText('The two passphrases are not the same.')).toBeVisible();
  await expect(create).toBeDisabled();
  await page.getByLabel('Type it again').fill(PASSPHRASE);
  await expect(page.getByTestId('strength')).toHaveAttribute('data-level', 'strong');
  await evidence(page, 'setup');
  await create.click();

  const key = page.getByTestId('recovery-key');
  await expect(key).toHaveText(/^([0-9A-Z]{4}-){12}[0-9A-Z]{4}$/);
  await expect(page.getByRole('button', { name: 'Print' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Continue' })).toBeDisabled();
  await evidence(page, 'recovery-key');
  const shown = (await key.textContent())!;
  await page.getByLabel('I have printed or written down the recovery key').check();
  await page.getByRole('button', { name: 'Continue' }).click();
  await expect(page.getByRole('button', { name: 'Lock now' })).toBeVisible();
  expectNoneOf(await rawStore(page), [shown, shown.replaceAll('-', '')], 'the raw store');

  // The browser was asked to keep the store; the answer is shown.
  await expect(page.getByTestId('persisted')).toContainText(/keeps the store|may clear the store/);

  // Once confirmed, the recovery key is not shown again.
  await page.getByRole('button', { name: 'Lock now' }).click();
  await unlock(page);
  await expect(page.getByTestId('recovery-key')).toHaveCount(0);
});

test('a wrong passphrase opens nothing; the right one opens the saved clients', async ({ page }) => {
  await openInstalled(page);
  await setUpStore(page);
  const names = await makeClients(page, 2);
  await page.reload();
  await page.getByLabel('Passphrase', { exact: true }).fill('kettle orchard violin seventeeN');
  await page.getByRole('button', { name: 'Unlock' }).click();
  await expect(page.getByRole('alert')).toHaveText('That passphrase does not open this store.');
  await expect(page.getByLabel('Passphrase', { exact: true }), 'the wrong passphrase is cleared').toHaveValue('');
  expectNoneOf(await pageText(page), names, 'the page after a wrong passphrase');
  await evidence(page, 'wrong-passphrase');
  await unlock(page);
  expect((await clientNames(page)).sort()).toEqual([...names].sort());
});

test('the recovery key opens the store and sets a new passphrase, and the old one stops working', async ({ page }) => {
  await openInstalled(page);
  const recoveryKey = await setUpStore(page);
  const names = await makeClients(page, 1);
  await page.getByRole('button', { name: 'Lock now' }).click();
  await page.getByRole('button', { name: 'Forgotten your passphrase? Use the recovery key' }).click();

  const newPassphrase = 'lantern copper meadow ninety';
  await page.getByLabel('New passphrase', { exact: true }).fill(newPassphrase);
  await page.getByLabel('Type it again').fill(newPassphrase);
  // A well-formed key that is not this store's.
  const wrong = (recoveryKey[0] === 'A' ? 'B' : 'A') + recoveryKey.slice(1);
  await page.getByRole('textbox', { name: 'Recovery key' }).fill(wrong);
  await page.getByRole('button', { name: 'Open and set the new passphrase' }).click();
  await expect(page.getByRole('alert')).toHaveText('That recovery key does not open this store.');

  // Typed from paper: lower case, spaces for dashes.
  await page.getByRole('textbox', { name: 'Recovery key' }).fill(recoveryKey.toLowerCase().replaceAll('-', ' '));
  await page.getByRole('button', { name: 'Open and set the new passphrase' }).click();
  await opened(page);
  expect(await clientNames(page)).toEqual(names);

  await page.getByRole('button', { name: 'Lock now' }).click();
  await page.getByLabel('Passphrase', { exact: true }).fill(PASSPHRASE);
  await page.getByRole('button', { name: 'Unlock' }).click();
  await expect(page.getByRole('alert')).toHaveText('That passphrase does not open this store.');
  await unlock(page, newPassphrase);
  expect(await clientNames(page)).toEqual(names);
});

test('changing the passphrase in Settings: the new one opens the store and the old one does not', async ({ page }) => {
  await openInstalled(page);
  await setUpStore(page);
  const form = page.getByRole('form', { name: 'Change passphrase' });
  await form.getByLabel('Current passphrase').fill('not my passphrase at all');
  await form.getByLabel('New passphrase', { exact: true }).fill('lantern copper meadow ninety');
  await form.getByLabel('Type it again').fill('lantern copper meadow ninety');
  await form.getByRole('button', { name: 'Change passphrase' }).click();
  await expect(form.getByRole('alert')).toHaveText('Your current passphrase is not right.');
  await form.getByLabel('Current passphrase').fill(PASSPHRASE);
  await form.getByRole('button', { name: 'Change passphrase' }).click();
  await expect(form.getByRole('status')).toContainText('Passphrase changed.');
  await page.getByRole('button', { name: 'Lock now' }).click();
  await page.getByLabel('Passphrase', { exact: true }).fill(PASSPHRASE);
  await page.getByRole('button', { name: 'Unlock' }).click();
  await expect(page.getByRole('alert')).toHaveText('That passphrase does not open this store.');
  await unlock(page, 'lantern copper meadow ninety');
});

test('the raw IndexedDB store holds no readable client name or settings value', async ({ page }) => {
  await openInstalled(page);
  await setUpStore(page);
  const names = await makeClients(page, 3);
  await saveSettings(page);
  await page.getByLabel(/Choose a logo/).setInputFiles('public/icon-192.png');
  await expect(page.getByRole('img', { name: 'Your letterhead logo' })).toBeVisible();

  const raw = await rawStore(page);
  const testInfo = test.info();
  await testInfo.attach('raw-store.txt', { body: raw, contentType: 'text/plain' });
  // The ids, kinds and timestamps are in the clear, as the plan allows.
  expect((await storedRecords(page)).map((r) => r.kind).sort()).toEqual(['client', 'client', 'client', 'logo', 'settings']);
  const givenAndFamily = names.flatMap((n) => n.split(' '));
  expectNoneOf(raw, [...names, ...givenAndFamily, ...SURNAMES, ...Object.values(OT), PASSPHRASE, 'Made-up', 'made up', 'PNG'], 'the raw store');
});

/** What the page script of the overlapping-saves journey shares with the journey. */
interface Holds {
  hold?: Promise<void>;
  release?: () => void;
  held?: boolean;
  metaReads?: number;
}

// Each save reloads the store, and two reloads close together can finish in
// either order; the page must end on the newer one. This holds the first
// save's reload until the second's is on screen: the order that once left
// WebKit's Lock now journey listing one client of two.
test('two quick saves both stay listed when the first save reloads last', async ({ page }) => {
  await page.addInitScript(() => {
    const w = window as unknown as Holds;
    const decrypt = SubtleCrypto.prototype.decrypt;
    SubtleCrypto.prototype.decrypt = async function (...args: Parameters<SubtleCrypto['decrypt']>) {
      const hold = w.hold;
      if (hold) {
        w.hold = undefined;
        w.held = true;
        await hold;
      }
      return decrypt.apply(this, args);
    };
    // A reload's last read is the key metadata. The count goes up in a timer
    // because the reload's steps after the read are promise callbacks, which
    // run before it: by then the reload has handed its list to the page.
    const get = IDBObjectStore.prototype.get;
    IDBObjectStore.prototype.get = function (...args: Parameters<IDBObjectStore['get']>) {
      const request = get.apply(this, args);
      if (this.name === 'meta') request.addEventListener('success', () => setTimeout(() => (w.metaReads = (w.metaReads ?? 0) + 1)));
      return request;
    };
  });
  await openInstalled(page);
  await setUpStore(page);
  await page.evaluate(() => {
    const w = window as unknown as Holds;
    w.hold = new Promise((resolve) => (w.release = resolve));
  });
  const make = page.getByRole('button', { name: 'Make a made-up client' });
  await make.click();
  await page.waitForFunction(() => (window as unknown as Holds).held === true);
  await make.click();
  await expect(page.getByRole('article')).toHaveCount(2);

  await settled(page);
  const reads = await page.evaluate(() => {
    const w = window as unknown as Holds;
    w.release!();
    return w.metaReads ?? 0;
  });
  await page.waitForFunction((n) => ((window as unknown as Holds).metaReads ?? 0) > n, reads);
  await settled(page);
  await evidence(page, 'two-quick-saves');
  await expect(page.getByRole('article')).toHaveCount(2);
  expect((await storedRecords(page)).filter((r) => r.kind === 'client')).toHaveLength(2);
});

test('Lock now clears every decrypted detail from the page', async ({ page }) => {
  await openInstalled(page);
  await setUpStore(page);
  const names = await makeClients(page, 2);
  await saveSettings(page);
  await page.getByLabel(/Choose a logo/).setInputFiles('public/icon-192.png');
  await expect(page.getByRole('img', { name: 'Your letterhead logo' })).toBeVisible();
  const before = await pageText(page);
  for (const s of [...names, OT.name, OT.practice]) expect(before).toContain(s);

  await page.getByRole('button', { name: 'Lock now' }).click();
  await expect(page.getByRole('heading', { name: 'Locked' })).toBeVisible();
  await expect(page.getByTestId('lock-notice')).toHaveText('Locked.');
  expectNoneOf(await pageText(page), [...names, ...Object.values(OT)], 'the locked page');
  await expect(page.locator('img'), 'the logo is gone').toHaveCount(0);
  await evidence(page, 'locked');
});

test('the app locks itself after the chosen idle time and clears the page', async ({ page }) => {
  await page.clock.install();
  await openInstalled(page);
  await setUpStore(page);
  const names = await makeClients(page, 1);
  await page.getByLabel(/Lock after this many minutes/).fill('2');
  await page.getByRole('button', { name: 'Save settings' }).click();
  await expect(page.getByRole('status').filter({ hasText: 'Settings saved.' })).toBeVisible();

  // Just under two minutes without use: still open.
  await page.clock.runFor(110_000);
  await expect(page.getByRole('article')).toHaveCount(1);
  // Using the app restarts the count.
  await page.mouse.move(10, 10);
  await page.mouse.move(20, 20);
  await page.clock.runFor(110_000);
  await expect(page.getByRole('article')).toHaveCount(1);
  await page.clock.runFor(15_000);
  await expect(page.getByTestId('lock-notice')).toHaveText('Locked after 2 minutes without use.');
  expectNoneOf(await pageText(page), names, 'the page locked when idle');

  // The setting is kept, and the browser refuses a value outside 2 to 60.
  await unlock(page);
  const idle = page.getByLabel(/Lock after this many minutes/);
  await expect(idle).toHaveValue('2');
  for (const [value, valid] of [['61', false], ['1', false], ['60', true]] as const) {
    await idle.fill(value);
    // Validity says nothing until the field holds what was typed. In WebKit the
    // check once read 61 as accepted, which only a field still holding another
    // value can do; this names that value, and waits out a field that settles.
    await expect(idle).toHaveValue(value);
    expect(await idle.evaluate((i: HTMLInputElement) => i.checkValidity()), value).toBe(valid);
  }
});

/** Flips one bit of a stored record's ciphertext, as damage or a change outside the app would. */
async function damage(page: Page, id: string) {
  await page.evaluate(
    (id) =>
      new Promise<void>((resolve, reject) => {
        const req = indexedDB.open('ot-reports');
        req.onsuccess = () => {
          const store = req.result.transaction('records', 'readwrite').objectStore('records');
          const get = store.get(id);
          get.onsuccess = () => {
            const record = get.result;
            record.ct[3] ^= 0x01;
            store.put(record).onsuccess = () => {
              req.result.close();
              resolve();
            };
          };
        };
        req.onerror = () => reject(req.error);
      }),
    id,
  );
}

/** The seed line each client card shows; seeds are random to a million, so they tell made-up clients apart where names may repeat. */
async function clientSeeds(page: Page): Promise<string[]> {
  return page.getByRole('article').locator('.seed').allTextContents();
}

test('a record changed on disk is reported and not shown; restoring a backup repairs it, or the OT deletes it', async ({ page }) => {
  await openInstalled(page);
  await setUpStore(page);
  await makeClients(page, 2);
  const backup = await saveBackup(page, 'Everything: all clients and settings', 'backup passphrase 2026');
  const target = (await storedRecords(page)).find((r) => r.kind === 'client')!;
  const seeds = await clientSeeds(page);

  await page.reload();
  await damage(page, target.id);
  await unlock(page);
  const panel = page.getByRole('alert').filter({ hasText: 'Some records could not be opened' });
  await expect(panel).toContainText(`Record ${target.id} (client) failed its integrity check.`);
  await expect(page.getByRole('article')).toHaveCount(1);
  const [kept] = await clientSeeds(page);
  const hidden = seeds.find((s) => s !== kept)!;
  expect(seeds).toContain(kept);
  expect(await pageText(page), 'the damaged client is not shown').not.toContain(hidden);
  expect((await storedRecords(page)).map((r) => r.id), 'the damaged record is not silently dropped').toContain(target.id);
  await evidence(page, 'tampered');

  // A backup will not silently leave the damaged record out.
  const form = page.getByRole('form', { name: 'Save a backup' });
  await form.getByLabel('Backup passphrase', { exact: true }).fill('backup passphrase 2026');
  await form.getByLabel('Type it again').fill('backup passphrase 2026');
  await form.getByRole('button', { name: 'Save backup file' }).click();
  await expect(form.getByRole('alert')).toContainText('failed its integrity check');

  // Restoring the earlier backup replaces the damaged copy.
  await restore(page, backup, 'backup passphrase 2026');
  await expect(page.getByTestId('restore-result')).toHaveText("Added no clients. Replaced 1 damaged record with the backup's copy. 1 record was already here and kept as it is.");
  await expect(panel).toHaveCount(0);
  expect((await clientSeeds(page)).sort()).toEqual([...seeds].sort());

  // Damaged again, the OT can delete it after confirming.
  await page.reload();
  await damage(page, target.id);
  await unlock(page);
  await panel.getByRole('button', { name: 'Delete…' }).click();
  await expect(panel).toContainText('Delete this client and all their records from this computer?');
  await panel.getByRole('button', { name: 'Cancel' }).click();
  expect((await storedRecords(page)).map((r) => r.id)).toContain(target.id);
  await panel.getByRole('button', { name: 'Delete…' }).click();
  await panel.getByRole('button', { name: 'Delete damaged record' }).click();
  await expect(panel).toHaveCount(0);
  expect((await storedRecords(page)).map((r) => r.id)).not.toContain(target.id);
  await expect(page.getByRole('article')).toHaveCount(1);
});

test('a recovery key never confirmed is replaced at the next unlock, and the screen says the old one no longer works', async ({ page }) => {
  await openInstalled(page);
  await page.getByLabel('Passphrase', { exact: true }).fill(PASSPHRASE);
  await page.getByLabel('Type it again').fill(PASSPHRASE);
  await page.getByRole('button', { name: 'Create the encrypted store' }).click();
  const first = (await page.getByTestId('recovery-key').textContent())!;
  await expect(page.getByTestId('recovery-reissued')).toHaveCount(0);
  // The page closes before the OT confirms keeping the key.
  await page.reload();
  await page.getByLabel('Passphrase', { exact: true }).fill(PASSPHRASE);
  await page.getByRole('button', { name: 'Unlock' }).click();
  await expect(page.getByRole('heading', { name: 'Your new recovery key' })).toBeVisible();
  await expect(page.getByTestId('recovery-reissued')).toContainText('any recovery key you printed before no longer opens your records');
  await expect(page.getByTestId('recovery-key')).not.toHaveText(first);
  await evidence(page, 'recovery-key-reissued');
});

test('when the browser refuses storage, the app says so instead of showing a blank screen', async ({ page }) => {
  await page.addInitScript(() => {
    indexedDB.open = () => {
      throw new DOMException('The user denied permission to access the database.', 'SecurityError');
    };
  });
  await openInstalled(page);
  await expect(page.getByRole('alert')).toContainText('This browser will not let the app keep records here');
  await expect(page.getByRole('heading', { name: 'Set up the encrypted store' })).toHaveCount(0);
  await evidence(page, 'storage-refused');
});

test('backup round trip: everything and one client, restored with what was added named', async ({ page }) => {
  await openInstalled(page);
  const recoveryKey = await setUpStore(page);
  const names = await makeClients(page, 3);
  await saveSettings(page);

  const everything = await saveBackup(page, 'Everything: all clients and settings', 'backup passphrase 2026');
  const one = await saveBackup(page, `One client: ${names[0]}`, 'one client backup phrase');
  expectNoneOf(readFileSync(everything, 'utf8') + readFileSync(one, 'utf8'), [...names, ...SURNAMES, ...Object.values(OT)], 'a backup file');

  // Delete the first client with its confirmation, restore its own backup.
  // Made-up names can repeat, so the card is picked by place, not by name.
  const card = page.getByRole('article').first();
  expect(await card.getAttribute('aria-label')).toBe(names[0]);
  await card.getByRole('button', { name: 'Delete…' }).click();
  await card.getByRole('button', { name: 'Cancel' }).click();
  await expect(page.getByRole('article')).toHaveCount(3);
  await card.getByRole('button', { name: 'Delete…' }).click();
  await card.getByRole('button', { name: `Delete ${names[0]}` }).click();
  await expect(page.getByRole('article')).toHaveCount(2);
  expect((await storedRecords(page)).filter((r) => r.kind === 'client')).toHaveLength(2);

  await restore(page, one, 'not the backup passphrase');
  await expect(page.getByRole('form', { name: 'Restore a backup' }).getByRole('alert')).toHaveText('That passphrase or recovery key does not open this backup.');
  await expect(page.getByRole('article')).toHaveCount(2);
  await restore(page, one, 'one client backup phrase');
  await expect(page.getByTestId('restore-result')).toHaveText(`Added 1 client: ${names[0]}.`);
  await expect(page.getByRole('article')).toHaveCount(3);

  // Delete everything, set up again, and restore the whole backup with the old store's printed recovery key:
  // the backup passphrase is treated as lost here.
  await page.getByRole('button', { name: 'Delete everything…' }).click();
  const confirmAll = page.getByRole('button', { name: 'Delete everything', exact: true });
  await expect(confirmAll).toBeDisabled();
  await page.getByLabel('Type delete to confirm').fill('delete');
  await confirmAll.click();
  await expect(page.getByRole('heading', { name: 'Set up the encrypted store' })).toBeVisible();
  expectNoneOf(await pageText(page), names, 'the page after deleting everything');
  const newRecoveryKey = await setUpStore(page, 'a brand new store passphrase');
  await expect(page.getByRole('article')).toHaveCount(0);
  await restore(page, everything, newRecoveryKey);
  await expect(page.getByRole('form', { name: 'Restore a backup' }).getByRole('alert')).toHaveText('That passphrase or recovery key does not open this backup.');
  await expect(page.getByRole('article')).toHaveCount(0);
  await restore(page, everything, recoveryKey.toLowerCase());
  const result = page.getByTestId('restore-result');
  await expect(result).toContainText('Added 3 clients:');
  for (const n of names) await expect(result).toContainText(n);
  await expect(result).toContainText('Added 1 other record');
  await evidence(page, 'restored');
  expect((await clientNames(page)).sort()).toEqual([...names].sort());
  await expect(page.getByLabel('Your name')).toHaveValue(OT.name);

  // The same file again adds nothing.
  await restore(page, everything, 'backup passphrase 2026');
  await expect(result).toHaveText('Added no clients. 4 records were already here and kept as they are.');
});

test('the backup reminder shows when there is no backup, goes after one, and returns after 7 days', async ({ page }) => {
  await page.clock.install();
  await openInstalled(page);
  await setUpStore(page);
  await expect(page.getByTestId('backup-reminder')).toHaveCount(0);
  await makeClients(page, 1);
  await expect(page.getByTestId('backup-reminder')).toHaveText('You have not saved a backup of everything yet. Back up now');
  await saveBackup(page, 'Everything: all clients and settings', 'backup passphrase 2026');
  await expect(page.getByTestId('backup-reminder')).toHaveCount(0);

  // Six days on: no reminder yet. The idle lock has locked the app meanwhile.
  await page.clock.fastForward(6 * 86_400_000);
  await unlock(page);
  await expect(page.getByTestId('backup-reminder')).toHaveCount(0);
  await page.clock.fastForward(2 * 86_400_000);
  await unlock(page);
  await expect(page.getByTestId('backup-reminder')).toHaveText('Your last backup of everything was 8 days ago. Back up now');
  await evidence(page, 'backup-reminder');
});
