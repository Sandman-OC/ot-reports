// The network lock (docs/PLAN.md, "Network lock"): OTs cannot let client
// information leave their computer, so the app may load only its own files
// and send nothing once they have loaded.
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import type { Page } from '@playwright/test';
import { headersFor, parseHeaders } from '../scripts/headers.ts';
import { builtPaths, DIST, evidence, expect, openInstalled, restore, saveBackup, settled, setUpStore, test, unlock } from './site.ts';

/**
 * Collects the Content-Security-Policy violations the open page reports: each
 * is an attempt the policy stopped before it left. A page's list starts empty
 * at each load, so read it before a reload. The browser reports a violation
 * in a task after the attempt, so the read waits for two frames first.
 */
async function recordViolations(page: Page): Promise<() => Promise<string[]>> {
  await page.addInitScript(() => {
    const seen: string[] = [];
    Object.assign(window, { __violations: seen });
    document.addEventListener('securitypolicyviolation', (e) => seen.push(`${e.effectiveDirective} ${e.blockedURI}`));
  });
  return async () => {
    await settled(page);
    return page.evaluate(() => (window as unknown as { __violations: string[] }).__violations);
  };
}

test('the app loads only its own files and sends nothing while it is used', async ({ page, context, site }) => {
  const elsewhere: string[] = [];
  context.on('request', (r) => {
    if (new URL(r.url()).origin !== new URL(site.url).origin) elsewhere.push(r.url());
  });
  const violations = await recordViolations(page);

  await openInstalled(page);
  const allowed = builtPaths();
  expect(site.seen.filter((p) => !allowed.has(p)), 'only built files are asked for').toEqual([]);
  const loaded = site.seen.length;

  // Using the app after it has loaded sends nothing at all: setting up the
  // encrypted store, saving clients and settings, saving and restoring a
  // backup, locking and unlocking.
  await setUpStore(page);
  await page.getByLabel('Your name').fill('Pat Example (made up)');
  await page.getByRole('button', { name: 'Save settings' }).click();
  await expect(page.getByRole('status').filter({ hasText: 'Settings saved.' })).toBeVisible();
  for (let i = 0; i < 3; i++) await page.getByRole('button', { name: 'Make a made-up client' }).click();
  await expect(page.getByRole('article')).toHaveCount(3);
  const backup = await saveBackup(page, 'Everything: all clients and settings', 'backup passphrase 2026');
  await restore(page, backup, 'backup passphrase 2026');
  await expect(page.getByTestId('restore-result')).toHaveText('Added no clients. 4 records were already here and kept as they are.');
  await page.getByRole('button', { name: 'Lock now' }).click();
  await unlock(page);
  await expect(page.getByRole('article')).toHaveCount(3);
  await settled(page);
  expect(site.seen.slice(loaded), 'nothing is asked for while the app is used').toEqual([]);
  expect(await violations(), 'nothing tried to break the policy while the app was used').toEqual([]);
  await evidence(page, 'demo-clients');

  // Opening it again runs from the stored copy; the browser may only recheck
  // the service worker for a newer version.
  await page.reload();
  await expect(page.getByTestId('offline-status')).toContainText('Works offline');
  await expect(page.getByRole('heading', { name: 'Locked' }), 'a reopened app starts locked').toBeVisible();
  await expect(page.getByRole('article')).toHaveCount(0);
  expect(site.seen.slice(loaded).filter((p) => p !== '/sw.js'), 'a reopened app runs from its stored copy').toEqual([]);

  expect(elsewhere, 'no request goes to another address').toEqual([]);
  expect(await violations(), 'nothing tried to break the policy after reopening').toEqual([]);
});

test('the host sends the network lock, the page repeats it, and the browser refuses a connection', async ({ page, site }) => {
  const rules = parseHeaders(readFileSync(join(DIST, '_headers'), 'utf8'));
  const policy = headersFor(rules, '/').get('content-security-policy')!;
  const violations = await recordViolations(page);

  const response = await page.goto('/');
  const headers = response!.headers();
  expect(headers['content-security-policy']).toBe(policy);
  expect(policy).toContain("connect-src 'none'");
  expect(headers['referrer-policy']).toBe('no-referrer');
  const meta = await page.locator('meta[http-equiv="Content-Security-Policy"]').getAttribute('content');
  // A meta tag cannot carry frame-ancestors; the rest must match the header.
  expect(meta).toBe(
    policy
      .split('; ')
      .filter((d) => !d.startsWith('frame-ancestors'))
      .join('; '),
  );
  await expect(page.getByTestId('offline-status')).toContainText('Works offline');

  const before = site.seen.length;
  const attempts = await page.evaluate(() =>
    Promise.all(
      ['/manifest.webmanifest', 'https://example.invalid/collect'].map((url) =>
        fetch(url).then(
          () => 'sent',
          () => 'refused',
        ),
      ),
    ),
  );
  expect(attempts).toEqual(['refused', 'refused']);
  await settled(page);
  expect(site.seen.slice(before), 'the refused requests never reached the host').toEqual([]);
  // The header's policy and the meta tag's each report every attempt.
  const reported = (await violations()).map((v) => v.split(' '));
  expect(new Set(reported.map(([directive]) => directive))).toEqual(new Set(['connect-src']));
  expect(new Set(reported.map(([, blocked]) => new URL(blocked!).host))).toEqual(new Set([new URL(site.url).host, 'example.invalid']));
});
