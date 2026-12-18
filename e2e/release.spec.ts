// The release run (docs/PLAN.md, piece 7): with the made-up sample client, an
// OT writes, signs and saves a report of every report type chosen for release
// 1, from the built-in template for each, and nothing leaves the browser while
// they do. It runs against the local build in the gate, and against the live
// address when LIVE_URL names it.
import { writeFileSync } from 'node:fs';
import { sampleReportClient, SAMPLE_REPORT_DATE } from '../src/client/sample.ts';
import { BUILT_IN, builtInTemplate } from '../src/report/library.ts';
import { EMPTY_SETTINGS, SETTINGS_ID, type Settings } from '../src/ui/records.ts';
import { setUpVault } from '../src/vault/vault.ts';
import { MemoryBackend } from '../test/memory-backend.ts';
import { builtPaths, expect, openInstalled, restore, setUpStore, test } from './site.ts';

const LIVE = process.env.LIVE_URL;
if (LIVE) test.use({ baseURL: LIVE });

const BACKUP_PASSPHRASE = 'harbour pencil thistle eighty';

/**
 * A backup holding the made-up sample client and the OT's sign-off details.
 * The settings form has its own journey (report.spec.ts); this run brings the
 * details in with the client so it covers the reports alone.
 */
async function backupWithSampleClient(): Promise<string> {
  const { vault } = await setUpVault(new MemoryBackend(), 'quiet ladder saffron ninety');
  await vault.put('c_made-up-sample', 'client', sampleReportClient());
  await vault.put(SETTINGS_ID, 'settings', { ...EMPTY_SETTINGS, name: 'Alex Example', qualification: 'BOccThy', registration: 'OCC-EXAMPLE' } satisfies Settings);
  const path = test.info().outputPath('sample.otbackup');
  writeFileSync(path, await vault.exportBackup(BACKUP_PASSPHRASE));
  return path;
}

for (const built of BUILT_IN) {
  test(`an OT writes, signs and saves a ${built.name} report for the made-up client`, async ({ page, context, baseURL }) => {
    const requests: string[] = [];
    context.on('request', (r) => requests.push(r.url()));
    await openInstalled(page);
    const loaded = requests.length;
    expect(
      requests.filter((u) => new URL(u).origin !== new URL(baseURL!).origin),
      'the app loads nothing from another address',
    ).toEqual([]);

    await setUpStore(page);
    await restore(page, await backupWithSampleClient(), BACKUP_PASSPHRASE);
    await expect(page.getByTestId('restore-result')).toContainText('Added 1 client: Omar Demoford.');
    await expect(page.getByRole('form', { name: 'Your details' }).getByLabel('Your name')).toHaveValue('Alex Example');

    const newTemplate = page.getByRole('form', { name: 'New template' });
    await newTemplate.getByLabel('Template name').fill(built.name);
    await newTemplate.getByLabel('Report type').selectOption(built.type);
    await expect(newTemplate.getByLabel('Start from')).toHaveValue('built-in');
    await newTemplate.getByRole('button', { name: 'Make a template' }).click();
    await page.getByRole('button', { name: 'Close template' }).click();

    const newReport = page.getByRole('form', { name: 'New report' });
    await newReport.getByLabel('Client').selectOption({ label: 'Omar Demoford' });
    await newReport.getByLabel('Template').selectOption({ label: built.name });
    await newReport.getByLabel('Report date').fill(SAMPLE_REPORT_DATE);
    await newReport.getByRole('button', { name: 'Start the report' }).click();

    // The OT writes each of their own sections; nothing else stops sign-off.
    const template = builtInTemplate(built.type, '');
    for (const s of template.sections.filter((s) => s.kind === 'ot')) {
      await page
        .getByRole('region', { name: s.title, exact: true })
        .getByRole('textbox', { name: s.title, exact: true })
        .fill(`Written by the OT for the made-up client: ${s.title.toLowerCase()}.`);
    }
    // Read as the problems' kinds and words, so a failure names what still stops sign-off.
    const checks = page.getByTestId('checks');
    await expect.poll(() => checks.locator('li.blocking').evaluateAll((li) => li.map((x) => `${x.getAttribute('data-kind')}: ${x.textContent}`))).toEqual([]);
    await expect(checks.getByTestId('checks-summary')).toHaveText('Nothing stops sign-off.');
    await page.getByRole('button', { name: 'Sign and lock this version' }).click();
    await expect(page.getByTestId('report-status')).toHaveText('Version 1 signed and locked. Saved.');
    await expect(page.getByRole('article', { name: 'Signed report' })).toContainText('Registration number: OCC-EXAMPLE');

    const download = page.waitForEvent('download');
    await page.getByRole('button', { name: 'Save as Word (DOCX)' }).click();
    const file = await download;
    expect(file.suggestedFilename()).toMatch(new RegExp(`^OD-.+-${SAMPLE_REPORT_DATE}\\.docx$`));
    if (process.env.E2E_EVIDENCE_DIR) await file.saveAs(`${process.env.E2E_EVIDENCE_DIR}/${test.info().project.name}-${file.suggestedFilename()}`);

    // The Word file's code loads on the first save, from the app's own stored files.
    const own = new URL(baseURL!).origin;
    const allowed = builtPaths();
    expect(
      requests.slice(loaded).filter((u) => new URL(u).origin !== own || !allowed.has(new URL(u).pathname)),
      "nothing but the app's own files is requested while the report is written, signed and saved",
    ).toEqual([]);
  });
}
