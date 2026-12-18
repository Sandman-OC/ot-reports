// The network lock on the live address (docs/PLAN.md, piece 7): the host sends
// the headers public/_headers names, and the app, opened there, loads only its
// own files and sends nothing while it is used. The host's own logs are out of
// reach, so the browser's record of every request is the evidence. Runs only
// when LIVE_URL names the address, after the build in dist/ was deployed there:
//   LIVE_URL=https://name.pages.dev npx playwright test e2e/live.spec.ts
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { expect, test } from '@playwright/test';
import { headersFor, parseHeaders } from '../scripts/headers.ts';
import { builtPaths, DIST, openInstalled, restore, saveBackup, settled, setUpStore, unlock } from './site.ts';

const LIVE = process.env.LIVE_URL;
test.skip(!LIVE, 'LIVE_URL is not set');
test.use({ baseURL: LIVE });

test('the live address sends the headers in _headers for the page, the service worker and the built files', async ({ request }) => {
  const rules = parseHeaders(readFileSync(join(DIST, '_headers'), 'utf8'));
  const asset = [...builtPaths()].find((p) => p.startsWith('/assets/') && p.endsWith('.js'))!;
  for (const path of ['/', '/sw.js', asset, '/manifest.webmanifest']) {
    const response = await request.get(path);
    expect(response.status(), path).toBe(200);
    const got = response.headers();
    for (const [name, value] of headersFor(rules, path)) expect(got[name], `${name} on ${path}`).toBe(value);
    // The host's own error reporting is turned off: no Report-To, and NEL as _headers sets it.
    expect(got['report-to'], `report-to on ${path}`).toBeUndefined();
    expect(got['nel'], `nel on ${path}`).toBe('{"max_age":0}');
  }
  // The deployed page is this build's page.
  expect(await (await request.get('/sw.js')).text()).toBe(readFileSync(join(DIST, 'sw.js'), 'utf8'));
});

test('on the live address the app loads only its own files and sends nothing while it is used', async ({ page, context }) => {
  const requests: string[] = [];
  context.on('request', (r) => requests.push(r.url()));
  await page.addInitScript(() => {
    const seen: string[] = [];
    Object.assign(window, { __violations: seen });
    document.addEventListener('securitypolicyviolation', (e) => seen.push(`${e.effectiveDirective} ${e.blockedURI}`));
  });
  const violations = async () => (await settled(page), page.evaluate(() => (window as unknown as { __violations: string[] }).__violations));

  await openInstalled(page);
  const own = new URL(LIVE!).origin;
  const allowed = builtPaths();
  expect(requests.filter((u) => new URL(u).origin !== own || !allowed.has(new URL(u).pathname)), 'only built files from the live address').toEqual([]);
  const loaded = requests.length;

  await setUpStore(page);
  await page.getByLabel('Your name').fill('Pat Example (made up)');
  await page.getByRole('button', { name: 'Save settings' }).click();
  await expect(page.getByRole('status').filter({ hasText: 'Settings saved.' })).toBeVisible();
  for (let i = 0; i < 3; i++) await page.getByRole('button', { name: 'Make a made-up client' }).click();
  await expect(page.getByRole('article')).toHaveCount(3);
  const backup = await saveBackup(page, 'Everything: all clients and settings', 'backup passphrase 2026');
  await restore(page, backup, 'backup passphrase 2026');
  await expect(page.getByTestId('restore-result')).toHaveText('Added no clients. 4 records were already here and kept as they are.');
  for (const name of ['Privacy check', 'Install', 'Privacy facts', 'Reports']) await page.getByRole('button', { name, exact: true }).click();
  await page.getByRole('button', { name: 'Lock now' }).click();
  await unlock(page);
  await expect(page.getByRole('article')).toHaveCount(3);
  await settled(page);
  expect(requests.slice(loaded), 'nothing is requested while the app is used').toEqual([]);
  expect(await violations(), 'nothing tried to break the policy').toEqual([]);

  // The browser refuses a connection the page tries to make, to the app's own address or another.
  const attempts = await page.evaluate(() =>
    Promise.all(['/manifest.webmanifest', 'https://example.invalid/collect'].map((url) => fetch(url).then(() => 'sent', () => 'refused'))),
  );
  expect(attempts).toEqual(['refused', 'refused']);
  expect(requests.slice(loaded), 'the refused requests never left the browser').toEqual([]);

  // Opened again, it asks only for its own files (the service worker answers
  // them from its store; the browser's record cannot tell which reached the host).
  const before = requests.length;
  await page.reload();
  await expect(page.getByTestId('offline-status')).toContainText('Works offline');
  expect(requests.slice(before).filter((u) => new URL(u).origin !== own || !allowed.has(new URL(u).pathname)), 'a reopened app asks only for its own files').toEqual([]);
  expect(await violations(), 'nothing tried to break the policy after reopening').toEqual([]);
});
