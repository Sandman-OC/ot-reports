import { expect, test as base, type Page } from '@playwright/test';
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { serve, type Site } from '../scripts/serve.ts';

export const DIST = join(import.meta.dirname, '..', 'dist');

/** The paths a browser may ask the app's host for: the built files, and / for the page. */
export function builtPaths(dist = DIST): Set<string> {
  const files = readdirSync(dist, { recursive: true, encoding: 'utf8' }).map((f) => `/${f.replaceAll('\\', '/')}`);
  return new Set(['/', ...files.filter((f) => !f.split('/').some((part) => part.startsWith('_')))]);
}

/** The running version, as the build's service worker names it. */
export function builtVersion(dist = DIST): string {
  const match = /const CACHE = 'ot-reports-([^']+)'/.exec(readFileSync(join(dist, 'sw.js'), 'utf8'));
  if (!match) throw new Error('no version in dist/sw.js; build first');
  return match[1]!;
}

export interface Served extends Site {
  /** Every path the browser asked the server for, in order. */
  seen: string[];
}

/** Starts a server of its own for one test, on a free port, logging each request. */
export async function startSite(root = DIST): Promise<Served> {
  const seen: string[] = [];
  const site = await serve(root, 0, (path) => seen.push(path));
  return Object.assign(site, { seen });
}

/**
 * Each test gets a fresh server on a free port: a service worker and its
 * stored files belong to an address, so nothing carries from one test to
 * the next.
 */
export const test = base.extend<{ site: Served }>({
  site: async ({}, use) => {
    const site = await startSite();
    await use(site);
    await new Promise((r) => site.server.close(r));
  },
  baseURL: async ({ site }, use) => use(site.url),
});

export { expect };

/** Opens the app and waits until it is stored for offline use and running from its service worker. */
export async function openInstalled(page: Page): Promise<void> {
  await page.goto('/');
  await expect(page.getByTestId('offline-status')).toContainText('Works offline');
  await expect(page.getByTestId('version')).toBeVisible();
}

/** Waits until the page has drawn what it last did, two animation frames on. */
export async function settled(page: Page): Promise<void> {
  await page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))));
}

/** Saves a screenshot to the evidence folder when E2E_EVIDENCE_DIR is set. */
export async function evidence(page: Page, name: string): Promise<void> {
  const dir = process.env.E2E_EVIDENCE_DIR;
  if (!dir) return;
  await settled(page);
  // In WebKit, Playwright's screenshot adds an inline style to the page, which
  // the network lock's style-src refuses: read policy violations before this.
  await page.screenshot({ path: join(dir, `${test.info().project.name}-${name}.png`), fullPage: true });
}

/** The passphrase the journeys set up the store with. */
export const PASSPHRASE = 'kettle orchard violin seventeen';

/** Sets up the store on the first-run screen and continues past the recovery key; returns the recovery key shown. */
export async function setUpStore(page: Page, passphrase = PASSPHRASE): Promise<string> {
  await page.getByLabel('Passphrase', { exact: true }).fill(passphrase);
  await page.getByLabel('Type it again').fill(passphrase);
  await page.getByRole('button', { name: 'Create the encrypted store' }).click();
  const recoveryKey = (await page.getByTestId('recovery-key').textContent())!.trim();
  await page.getByLabel('I have printed or written down the recovery key').check();
  await page.getByRole('button', { name: 'Continue' }).click();
  await expect(page.getByRole('button', { name: 'Lock now' })).toBeVisible();
  await opened(page);
  return recoveryKey;
}

/** Unlocks the locked store with a passphrase and waits for the open store. */
export async function unlock(page: Page, passphrase = PASSPHRASE): Promise<void> {
  await page.getByLabel('Passphrase', { exact: true }).fill(passphrase);
  await page.getByRole('button', { name: 'Unlock' }).click();
  await expect(page.getByRole('button', { name: 'Lock now' })).toBeVisible();
  await opened(page);
}

/** Waits until the open store has read its records: the store's sections show once they are loaded. */
export async function opened(page: Page): Promise<void> {
  await expect(page.getByRole('heading', { name: 'Clients', exact: true })).toBeVisible();
}

/** Saves a backup from the Backup panel and returns where the downloaded file was kept. */
export async function saveBackup(page: Page, scope: string, passphrase: string): Promise<string> {
  const form = page.getByRole('form', { name: 'Save a backup' });
  await form.getByLabel('What to back up').selectOption({ label: scope });
  await form.getByLabel('Backup passphrase', { exact: true }).fill(passphrase);
  await form.getByLabel('Type it again').fill(passphrase);
  const download = page.waitForEvent('download');
  await form.getByRole('button', { name: 'Save backup file' }).click();
  const file = await download;
  expect(file.suggestedFilename()).toMatch(/^ot-reports-(client-)?backup-\d{4}-\d{2}-\d{2}\.otbackup$/);
  const path = test.info().outputPath(`${Date.now()}-${file.suggestedFilename()}`);
  await file.saveAs(path);
  return path;
}

/** Restores a backup file with its passphrase, or the store's recovery key, from the Backup panel. */
export async function restore(page: Page, path: string, secret: string) {
  const form = page.getByRole('form', { name: 'Restore a backup' });
  await form.getByLabel('Backup file').setInputFiles(path);
  await form.getByLabel('Backup passphrase or recovery key').fill(secret);
  await form.getByRole('button', { name: 'Restore' }).click();
}

/**
 * Every byte IndexedDB holds for the app, as text: strings as they are and
 * byte arrays read both as UTF-8 and one character per byte, so readable
 * text in any field shows up.
 */
export async function rawStore(page: Page): Promise<string> {
  return page.evaluate(async () => {
    const db = await new Promise<IDBDatabase>((resolve, reject) => {
      const req = indexedDB.open('ot-reports');
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error);
    });
    const out: string[] = [];
    const walk = (v: unknown): void => {
      if (v instanceof Uint8Array || v instanceof ArrayBuffer) {
        const bytes = v instanceof ArrayBuffer ? new Uint8Array(v) : v;
        out.push(new TextDecoder().decode(bytes), String.fromCharCode(...bytes));
      } else if (Array.isArray(v)) v.forEach(walk);
      else if (v && typeof v === 'object') for (const [k, x] of Object.entries(v)) (out.push(k), walk(x));
      else out.push(String(v));
    };
    for (const name of Array.from(db.objectStoreNames)) {
      const tx = db.transaction(name);
      const store = tx.objectStore(name);
      const [keys, values] = await Promise.all(
        [store.getAllKeys(), store.getAll()].map((r) => new Promise<unknown[]>((resolve) => (r.onsuccess = () => resolve(r.result as unknown[])))),
      );
      out.push(name);
      walk(keys);
      walk(values);
    }
    db.close();
    return out.join('\n');
  });
}

export async function storedRecords(page: Page): Promise<{ id: string; kind: string }[]> {
  return page.evaluate(
    () =>
      new Promise((resolve, reject) => {
        const req = indexedDB.open('ot-reports');
        req.onsuccess = () => {
          const get = req.result.transaction('records').objectStore('records').getAll();
          get.onsuccess = () => {
            resolve(get.result.map((r: { id: string; kind: string }) => ({ id: r.id, kind: r.kind })));
            req.result.close();
          };
        };
        req.onerror = () => reject(req.error);
      }),
  );
}

export function expectNoneOf(text: string, secrets: string[], where: string) {
  for (const s of secrets) expect(text.includes(s), `${where} holds "${s}"`).toBe(false);
}
