// Offline install and updates (docs/PLAN.md, "Stack"): the app opens with no
// network, and a newer version waits for the OT's Update press, so code that
// sees client records never changes under them.
import { cpSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { builtVersion, evidence, expect, openInstalled, setUpStore, test, unlock } from './site.ts';

test('after one visit the app opens with the network off, with its saved records', async ({ page, context }) => {
  await openInstalled(page);
  await setUpStore(page);
  await page.getByRole('button', { name: 'Make a made-up client' }).click();
  await expect(page.getByRole('article')).toHaveCount(1);
  await context.setOffline(true);
  await page.reload();
  await expect(page.getByRole('heading', { name: 'OT reports' })).toBeVisible();
  await expect(page.getByTestId('offline-status')).toContainText('Works offline');
  await unlock(page);
  await expect(page.getByRole('article')).toHaveCount(1);
});

test('a newer version waits until the OT presses Update', async ({ page, site }, info) => {
  // A second build, as the next deploy would be: the same files with a
  // service worker of a different version.
  const next = info.outputPath('next-build');
  cpSync(join(import.meta.dirname, '..', 'dist'), next, { recursive: true });
  const current = builtVersion();
  const sw = join(next, 'sw.js');
  writeFileSync(sw, readFileSync(sw, 'utf8').replace(`ot-reports-${current}`, 'ot-reports-next-version'));

  await openInstalled(page);
  await expect(page.getByTestId('version')).toContainText(current);

  site.switchTo(next);
  await page.reload();
  const prompt = page.getByRole('status').filter({ hasText: 'A new version is ready' });
  await expect(prompt).toBeVisible();
  await expect(page.getByTestId('version')).toContainText(current);
  await evidence(page, 'update-ready');

  // Reopening is not a press: the running version stays.
  await page.reload();
  await expect(prompt).toBeVisible();
  await expect(page.getByTestId('version')).toContainText(current);

  await prompt.getByRole('button', { name: 'Update' }).click();
  await expect(page.getByTestId('version')).toContainText('next-version');
  await expect(prompt).toHaveCount(0);
});
