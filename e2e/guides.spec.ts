// The release's pages for the OT and the practice (docs/PLAN.md, piece 7): the
// privacy check walks through each hidden exit, the install guide covers a
// computer and an iPad, the privacy facts sheet prints on one page, and the
// version is shown. None of them shows client details, so they open while the
// store is locked, and reading them sends nothing.
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { RELEASE } from '../src/release.ts';
import { evidence, expect, openInstalled, setUpStore, test } from './site.ts';

const page$ = (name: string) => ({ name, exact: true });

test('the privacy check, install guide and facts sheet open from any screen and send nothing', async ({ page, site, browserName }) => {
  await openInstalled(page);
  const loaded = site.seen.length;
  await expect(page.getByTestId('version')).toContainText(`Version: ${RELEASE} (build `);

  // The hidden exits the plan names, one check each.
  await page.getByRole('button', page$('Privacy check')).click();
  const checks = page.getByRole('region', { name: 'Privacy check' });
  await expect(checks.getByRole('heading', { level: 3 })).toHaveText([
    'Enhanced or cloud spell check is off',
    'A browser profile with no writing or grammar extensions',
    'No dictation of client details unless it runs on the device',
    'Exports and backups are saved only where the practice approves',
    'Screen-capture features are off or leave the app out',
    'System writing tools are off for the app',
  ]);
  // Playwright's desktop browsers describe themselves as Chrome on Windows and Safari on a Mac.
  await expect(checks.getByTestId('detected')).toContainText(browserName === 'chromium' ? 'Chrome on a Windows computer' : 'Safari on a Mac');
  await checks.getByRole('checkbox', { name: 'Checked on this device' }).first().check();
  await expect(checks.getByTestId('check-count')).toHaveText('1 of 6 checked. Ticks are not saved.');
  await checks.getByRole('button', { name: 'Show the steps for every device' }).click();
  await expect(checks.getByText('Online speech recognition')).toBeVisible();
  await expect(checks.getByText('Recall & snapshots')).toBeVisible();
  await evidence(page, 'privacy-check');

  await page.getByRole('button', page$('Install')).click();
  const install = page.getByRole('region', { name: /^Install / });
  await expect(install.getByRole('heading', { level: 3 })).toHaveText(
    browserName === 'chromium'
      ? ['Windows computer: Chrome or Edge', 'Mac: Safari, Chrome or Edge', 'iPad: Safari', 'Then, on every device']
      : ['Mac: Safari, Chrome or Edge', 'Windows computer: Chrome or Edge', 'iPad: Safari', 'Then, on every device'],
  );
  await expect(install).toContainText(`Open ${site.url}`);
  await evidence(page, 'install-guide');

  await page.getByRole('button', page$('Privacy facts')).click();
  const sheet = page.getByRole('article', { name: /privacy facts for the practice/ });
  await expect(sheet.locator('dt')).toHaveText(['What it stores', 'Where', 'How it is encrypted', 'Nothing is sent', 'No AI', 'How information leaves', 'How to delete', 'Retention', 'Updates']);
  await expect(sheet).toContainText(`Version ${RELEASE}.`);
  await evidence(page, 'privacy-facts');
  if (browserName === 'chromium') {
    // Printed on A4, the sheet is one page and holds nothing else of the app.
    const path = test.info().outputPath('facts.pdf');
    await page.pdf({ path, format: 'A4' });
    const pdf = readFileSync(path, 'latin1');
    expect(pdf.match(/\/Type\s*\/Page[^s]/g), 'the facts sheet prints on one page').toHaveLength(1);
    if (process.env.E2E_EVIDENCE_DIR) await page.pdf({ path: join(process.env.E2E_EVIDENCE_DIR, 'privacy-facts.pdf'), format: 'A4' });
  }

  // The store's screens come back where they were.
  await page.getByRole('button', page$('Reports')).click();
  await setUpStore(page);
  await page.getByRole('button', page$('Privacy check')).click();
  await expect(page.getByRole('heading', { name: 'Clients', exact: true })).toBeHidden();
  await page.getByRole('button', page$('Reports')).click();
  await expect(page.getByRole('heading', { name: 'Clients', exact: true })).toBeVisible();

  expect(site.seen.slice(loaded), 'reading the guides asks the host for nothing').toEqual([]);
});
