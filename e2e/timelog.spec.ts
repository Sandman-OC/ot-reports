// The time log in the browser (docs/PLAN.md, piece 4): the OT's baseline of
// reports written the usual way, reports written in the app with their
// recorded minutes and the OT's corrections, the comparison of medians beside
// the research's estimate, and a CSV with no client details. Kept encrypted.
import { readFileSync, writeFileSync } from 'node:fs';
import type { Page } from '@playwright/test';
import { ActiveTime, addActiveTime, startAppEntry, type ReportType } from '../src/timelog/timelog.ts';
import { setUpVault } from '../src/vault/vault.ts';
import { MemoryBackend } from '../test/memory-backend.ts';
import { evidence, expect, expectNoneOf, openInstalled, rawStore, restore, setUpStore, test, unlock } from './site.ts';

const MIN = 60_000;
const BACKUP_PASSPHRASE = 'harbour pencil thistle eighty';

/**
 * A backup holding reports written in the app on another computer: each
 * report's minutes come from the recorder fed an editing session, typing
 * every 5 seconds in stretches with a 10-minute break between them.
 */
async function backupWithAppReports(reports: { reportType: ReportType; date: string; stretches: number[] }[]): Promise<string> {
  const { vault } = await setUpVault(new MemoryBackend(), 'quiet ladder saffron ninety');
  for (const r of reports) {
    const entry = await startAppEntry(vault, r.reportType, r.date);
    const time = new ActiveTime();
    let t = 0;
    for (const minutes of r.stretches) {
      for (const end = t + minutes * MIN; t <= end; t += 5_000) time.edit(t);
      t += 10 * MIN;
    }
    await addActiveTime(vault, entry.id, time.take());
  }
  const path = test.info().outputPath('app-reports.otbackup');
  writeFileSync(path, await vault.exportBackup(BACKUP_PASSPHRASE));
  return path;
}

async function addUsual(page: Page, type: string, date: string, minutes: number) {
  const form = page.getByRole('form', { name: 'Add a report written the usual way' });
  await form.getByLabel('Report type').selectOption({ label: type });
  await form.getByLabel('Date written').fill(date);
  await form.getByLabel('Minutes spent writing').fill(String(minutes));
  await form.getByRole('button', { name: 'Add to the baseline' }).click();
  await expect(form.getByRole('status')).toHaveText(`Added ${type}, ${minutes} min.`);
}

/** The comparison table as its rows of cell text. */
async function comparison(page: Page): Promise<string[][]> {
  return page
    .getByRole('table', { name: 'Median minutes per report type' })
    .locator('tbody tr')
    .evaluateAll((rows) => rows.map((r) => Array.from(r.children, (c) => (c as HTMLElement).innerText.trim())));
}

const FCA = 'NDIS functional capacity assessment';
const PAED = 'Paediatric initial assessment';

test('baseline, recorded minutes and a correction give the medians, and the CSV holds no client details', async ({ page }) => {
  await openInstalled(page);
  await setUpStore(page);
  await page.getByRole('button', { name: 'Make a made-up client' }).click();
  const client = (await page.getByRole('article').getAttribute('aria-label'))!;

  await expect(page.getByText('Nothing to compare yet.')).toBeVisible();
  await expect(page.getByText('Research estimate: 10–25% less')).toBeVisible();
  await evidence(page, 'timelog-empty');

  await addUsual(page, FCA, '2026-11-02', 420);
  await addUsual(page, FCA, '2026-11-09', 380);
  await addUsual(page, FCA, '2026-11-16', 450);
  await addUsual(page, PAED, '2026-11-04', 150);
  await addUsual(page, PAED, '2026-11-11', 120);
  // A typing slip is refused rather than stored.
  const form = page.getByRole('form', { name: 'Add a report written the usual way' });
  await form.getByLabel('Report type').selectOption({ label: PAED });
  await form.getByLabel('Minutes spent writing').fill('2 hours');
  await form.getByRole('button', { name: 'Add to the baseline' }).click();
  await expect(form.getByRole('alert')).toHaveText('Type whole minutes, from 0 to 1440.');
  await expect(page.getByRole('list', { name: 'Reports written the usual way' }).getByRole('listitem')).toHaveCount(5);
  expect(await comparison(page)).toEqual([
    [PAED, '135 min (2 reports)', '–', 'Needs both'],
    [FCA, '420 min (3 reports)', '–', 'Needs both'],
  ]);

  // FCAs of 150 + 150 and 170 + 170 editing minutes, and a paediatric report of 110.
  await restore(
    page,
    await backupWithAppReports([
      { reportType: 'fca', date: '2026-12-07', stretches: [150, 150] },
      { reportType: 'fca', date: '2026-12-14', stretches: [170, 170] },
      { reportType: 'paed', date: '2026-12-10', stretches: [60, 50] },
    ]),
    BACKUP_PASSPHRASE,
  );
  await expect(page.getByTestId('restore-result')).toContainText('Added 3 other records (settings, time log entries');
  const appList = page.getByRole('list', { name: 'Reports written in the app' });
  await expect(appList.getByRole('listitem')).toHaveCount(3);
  await expect(appList.getByRole('listitem', { name: `2026-12-07 · ${FCA} · 300 min` })).toContainText('(recorded)');
  expect(await comparison(page)).toEqual([
    // 135 -> 110 is 18.5% less; 420 -> (300 + 340) / 2 = 320 is 23.8% less.
    [PAED, '135 min (2 reports)', '110 min (1 report)', '19% less'],
    [FCA, '420 min (3 reports)', '320 min (2 reports)', '24% less'],
  ]);

  // The OT knows the first FCA took longer than the app saw.
  const first = appList.getByRole('listitem', { name: `2026-12-07 · ${FCA} · 300 min` });
  await first.getByRole('button', { name: 'Correct…' }).click();
  await first.getByRole('textbox', { name: 'Minutes', exact: true }).fill('360');
  await first.getByRole('button', { name: 'Save minutes' }).click();
  const corrected = appList.getByRole('listitem', { name: `2026-12-07 · ${FCA} · 360 min` });
  await expect(corrected).toContainText('(your figure; the app recorded 300 min)');
  // 420 -> (340 + 360) / 2 = 350 is 16.7% less.
  await expect(page.getByRole('table', { name: 'Median minutes per report type' })).toContainText('350 min (2 reports)');
  expect((await comparison(page))[1]).toEqual([FCA, '420 min (3 reports)', '350 min (2 reports)', '17% less']);
  await evidence(page, 'timelog');

  const download = page.waitForEvent('download');
  await page.getByRole('button', { name: 'Save the log as CSV' }).click();
  const file = await download;
  expect(file.suggestedFilename()).toMatch(/^ot-reports-time-log-\d{4}-\d{2}-\d{2}\.csv$/);
  const csvPath = test.info().outputPath('time-log.csv');
  await file.saveAs(csvPath);
  const csv = readFileSync(csvPath, 'utf8');
  expect(csv.split('\r\n')).toEqual([
    'Way,Report type,Date,Minutes,Corrected by the OT',
    `Usual way,${FCA},2026-11-02,420,no`,
    `Usual way,${PAED},2026-11-04,150,no`,
    `Usual way,${FCA},2026-11-09,380,no`,
    `Usual way,${PAED},2026-11-11,120,no`,
    `Usual way,${FCA},2026-11-16,450,no`,
    `With the app,${FCA},2026-12-07,360,yes`,
    `With the app,${PAED},2026-12-10,110,no`,
    `With the app,${FCA},2026-12-14,340,no`,
    '',
  ]);
  expectNoneOf(csv, [client, ...client.split(' ')], 'the CSV');

  // Kept encrypted: the raw store reads as none of it, and it is all there after unlocking.
  expectNoneOf(await rawStore(page), [FCA, 'fca', 'usual', 'reportType', 'minutes', '2026-11-02'], 'the raw store');
  await page.getByRole('button', { name: 'Lock now' }).click();
  await expect(page.getByRole('heading', { name: 'Time log' })).toHaveCount(0);
  await unlock(page);
  expect((await comparison(page))[1]).toEqual([FCA, '420 min (3 reports)', '350 min (2 reports)', '17% less']);

  // Back to the recorded time, then a baseline entry deleted.
  await appList.getByRole('listitem', { name: `2026-12-07 · ${FCA} · 360 min` }).getByRole('button', { name: 'Use the recorded time' }).click();
  await expect(appList.getByRole('listitem', { name: `2026-12-07 · ${FCA} · 300 min` })).toContainText('(recorded)');
  const usual = page.getByRole('list', { name: 'Reports written the usual way' });
  const slow = usual.getByRole('listitem', { name: `2026-11-16 · ${FCA} · 450 min` });
  await slow.getByRole('button', { name: 'Delete…' }).click();
  await slow.getByRole('button', { name: 'Delete entry' }).click();
  await expect(usual.getByRole('listitem')).toHaveCount(4);
  // 380 and 420 -> 400; 400 -> 320 is 20% less.
  await expect(page.getByRole('table', { name: 'Median minutes per report type' })).toContainText('400 min (2 reports)');
  expect((await comparison(page))[1]).toEqual([FCA, '400 min (2 reports)', '320 min (2 reports)', '20% less']);
});
