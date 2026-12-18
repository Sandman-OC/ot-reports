// The built-in templates in the browser (docs/PLAN.md, piece 6): an OT makes
// a template from the built-in NDIS progress template, starts a report from
// the made-up sample client's file, and finds the NDIA's headings, the tool
// descriptions and the receiver wording filled in, with nothing missing: only
// the sections the OT writes stand between the report and sign-off.
import { writeFileSync } from 'node:fs';
import { sampleReportClient, SAMPLE_REPORT_DATE } from '../src/client/sample.ts';
import { builtInTemplate } from '../src/report/library.ts';
import { setUpVault } from '../src/vault/vault.ts';
import { MemoryBackend } from '../test/memory-backend.ts';
import { expect, openInstalled, restore, setUpStore, test } from './site.ts';

const BACKUP_PASSPHRASE = 'harbour pencil thistle eighty';

async function backupWithSampleClient(): Promise<string> {
  const { vault } = await setUpVault(new MemoryBackend(), 'quiet ladder saffron ninety');
  await vault.put('c_made-up-sample', 'client', sampleReportClient());
  const path = test.info().outputPath('sample.otbackup');
  writeFileSync(path, await vault.exportBackup(BACKUP_PASSPHRASE));
  return path;
}

test('an OT makes a template from the built-in NDIS progress template and fills it from a client file', async ({ page }) => {
  await openInstalled(page);
  await setUpStore(page);
  await restore(page, await backupWithSampleClient(), BACKUP_PASSPHRASE);
  await expect(page.getByTestId('restore-result')).toContainText('Added 1 client: Omar Demoford.');

  const newTemplate = page.getByRole('form', { name: 'New template' });
  await newTemplate.getByLabel('Template name').fill('NDIS progress');
  await newTemplate.getByLabel('Report type').selectOption({ label: 'NDIS progress or plan reassessment' });
  await expect(newTemplate.getByLabel('Goes to')).toHaveValue('ndia');
  await expect(newTemplate.getByLabel('Start from')).toHaveValue('built-in');
  await newTemplate.getByRole('button', { name: 'Make a template' }).click();
  const built = builtInTemplate('ndis-progress', '');
  await expect(page.getByRole('form', { name: 'Template' }).getByRole('listitem', { name: /^Section \d+: / })).toHaveCount(built.sections.length);
  await page.getByRole('button', { name: 'Close template' }).click();

  const newReport = page.getByRole('form', { name: 'New report' });
  await newReport.getByLabel('Client').selectOption({ label: 'Omar Demoford' });
  await newReport.getByLabel('Template').selectOption({ label: 'NDIS progress' });
  await newReport.getByLabel('Report date').fill(SAMPLE_REPORT_DATE);
  await newReport.getByRole('button', { name: 'Start the report' }).click();
  await expect(page.getByRole('heading', { name: 'NDIS progress or plan reassessment: Omar Demoford' })).toBeVisible();

  for (const heading of ['Service details', 'Functional capacity at the start of the plan period', 'Progress towards goals', 'Barriers, challenges and risks', 'Recommendations for the next plan period'])
    await expect(page.getByRole('region', { name: heading, exact: true })).toBeVisible();
  await expect(page.getByRole('region', { name: 'Reason for referral' })).toContainText("This report is written for the NDIA, with consent, to describe Omar's functional capacity and progress");
  await expect(page.getByRole('region', { name: 'Assessments used' })).toContainText('The BOT-3 (Bruininks-Oseretsky Test of Motor Proficiency, third edition) was completed on 24 November 2026.');

  // Nothing is missing: the only problems are the empty sections the OT writes,
  // and the OT's own sign-off details, not entered in this journey.
  const otSections = built.sections.filter((s) => s.kind === 'ot').length;
  const checks = page.getByTestId('checks');
  await expect(checks.getByTestId('checks-summary')).toHaveText(`${otSections + 1} problems stop sign-off.`);
  await expect(checks.locator('li[data-kind="empty-ot"]')).toHaveCount(otSections);
  await expect(checks.locator('li.blocking')).toHaveCount(otSections + 1);
  await expect(checks.locator('li[data-kind="signer"]')).toHaveCount(1);
  // The filled report is longer than WebKit can photograph whole, so the evidence is the page as it opens.
  if (process.env.E2E_EVIDENCE_DIR) await page.screenshot({ path: `${process.env.E2E_EVIDENCE_DIR}/${test.info().project.name}-built-in-ndis-progress.png` });
});
