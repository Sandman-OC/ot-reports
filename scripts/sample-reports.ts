// Makes a sample of each built-in template, filled with the made-up sample
// client and signed by a made-up OT, as a Word file and a PDF, for an OT to
// check the templates' wording. The files come out of the built app's own
// exports: the signed reports are restored from a backup into the app in
// Chromium, which saves each as DOCX and prints each to PDF.
//
// The OT-written sections hold their prompt in square brackets, since the
// crew writes no clinical judgement. Run after a build:
//   npm run build && npm run samples -- <folder>
import { mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { chromium } from '@playwright/test';
import { sampleReportClient, SAMPLE_REPORT_DATE } from '../src/client/sample.ts';
import { blockers, checkReport } from '../src/report/checks.ts';
import { BUILT_IN, builtInTemplate } from '../src/report/library.ts';
import { fillReport, REPORT_KIND, reportId, type Report } from '../src/report/report.ts';
import { exportFileName, signReport } from '../src/report/signoff.ts';
import { reportTypeLabel } from '../src/timelog/timelog.ts';
import type { Settings } from '../src/ui/records.ts';
import { setUpVault } from '../src/vault/vault.ts';
import { MemoryBackend } from '../test/memory-backend.ts';
import { serve } from './serve.ts';

const OUT = resolve(process.argv[2] ?? 'samples');
const DIST = join(import.meta.dirname, '..', 'dist');
const SETTINGS: Settings = { name: 'Alex Example (made up)', qualification: 'Bachelor of Occupational Therapy', registration: 'OCC-EXAMPLE', practice: 'Riverbend Kids OT (made up)', idleMinutes: 10 };
const LETTERHEAD = `${SETTINGS.practice}\nExample Street, Exampleton`;
const CLIENT_ID = 'c_sample-omar';
const PASSPHRASE = 'sample orchard violin seventeen';
const BACKUP_PASSPHRASE = 'sample harbour pencil eighty';

/** A built-in template filled for the sample client, its OT sections holding their prompts, signed. */
function signedSample(type: (typeof BUILT_IN)[number]['type']): Report {
  const file = sampleReportClient();
  const template = { ...builtInTemplate(type, SETTINGS.practice), letterhead: { lines: LETTERHEAD, logo: false } };
  const draft = fillReport(template, file, { date: SAMPLE_REPORT_DATE, settings: SETTINGS });
  for (const s of draft.sections) if (s.kind === 'ot') s.text = `[For the OT to write: ${s.prompt}]`;
  const problems = checkReport({ content: draft, template, file, date: SAMPLE_REPORT_DATE, settings: SETTINGS });
  draft.confirmed = problems.filter((p) => p.blocking && p.confirmable).map((p) => p.id);
  const report: Report = { version: 1, clientId: CLIENT_ID, template, date: SAMPLE_REPORT_DATE, timeEntryId: null, draft, signed: [] };
  const left = blockers(problems, draft.confirmed, SETTINGS);
  if (left.length) throw new Error(`${template.name} cannot be signed: ${left.map((p) => p.message).join(' ')}`);
  return signReport(report, file, SETTINGS, SAMPLE_REPORT_DATE);
}

async function backup(): Promise<{ path: string; reports: Report[] }> {
  const { vault } = await setUpVault(new MemoryBackend(), PASSPHRASE);
  await vault.put(CLIENT_ID, 'client', sampleReportClient());
  const reports = BUILT_IN.map((b) => signedSample(b.type));
  for (const r of reports) await vault.put(reportId(CLIENT_ID), REPORT_KIND, r);
  const path = join(OUT, 'samples.otbackup');
  writeFileSync(path, await vault.exportBackup(BACKUP_PASSPHRASE));
  return { path, reports };
}

mkdirSync(OUT, { recursive: true });
const { path, reports } = await backup();
const site = await serve(DIST, 0);
const browser = await chromium.launch();
try {
  const page = await (await browser.newContext({ acceptDownloads: true })).newPage();
  await page.goto(site.url);
  await page.getByLabel('Passphrase', { exact: true }).fill(PASSPHRASE);
  await page.getByLabel('Type it again').fill(PASSPHRASE);
  await page.getByRole('button', { name: 'Create the encrypted store' }).click();
  await page.getByLabel('I have printed or written down the recovery key').check();
  await page.getByRole('button', { name: 'Continue' }).click();
  const form = page.getByRole('form', { name: 'Restore a backup' });
  await form.getByLabel('Backup file').setInputFiles(path);
  await form.getByLabel('Backup passphrase or recovery key').fill(BACKUP_PASSPHRASE);
  await form.getByRole('button', { name: 'Restore' }).click();
  await page.getByTestId('restore-result').waitFor();
  rmSync(path);
  const client = sampleReportClient();
  for (const r of reports) {
    const name = exportFileName(client, reportTypeLabel(r.template.reportType), r.date);
    await page.getByRole('button', { name: `Open ${client.profile.givenName} ${client.profile.familyName}: ${r.template.name}`, exact: true }).click();
    await page.getByRole('article', { name: 'Signed report' }).waitFor();
    const download = page.waitForEvent('download');
    await page.getByRole('button', { name: 'Save as Word (DOCX)' }).click();
    await (await download).saveAs(join(OUT, `${name}.docx`));
    await page.pdf({ path: join(OUT, `${name}.pdf`), format: 'A4', margin: { top: '15mm', bottom: '15mm', left: '15mm', right: '15mm' } });
    await page.getByRole('button', { name: 'Close report' }).click();
    console.log(`${name}.docx and .pdf`);
  }
} finally {
  await browser.close();
  await new Promise((r) => site.server.close(r));
}
