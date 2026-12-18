// The report engine in the browser (docs/PLAN.md, piece 5): the OT makes a
// template and changes it, fills a report from a client's file, edits a
// sentence and sees it marked, writes their own sections beside the entries
// relevant to them, clears the checks, signs, and exports the locked version
// as DOCX, PDF through print and rich text. The writing minutes reach the
// time log; nothing is readable in the raw store and nothing leaves the page.
// The client and practice are made up.
import { readFileSync, writeFileSync } from 'node:fs';
import { strFromU8, unzipSync } from 'fflate';
import type { Page } from '@playwright/test';
import { emptyConsent, emptyScoreRow, newClientFile } from '../src/client/model.ts';
import { setUpVault } from '../src/vault/vault.ts';
import { MemoryBackend } from '../test/memory-backend.ts';
import { builtPaths, evidence, expect, expectNoneOf, openInstalled, rawStore, restore, setUpStore, test, unlock } from './site.ts';

const BACKUP_PASSPHRASE = 'harbour pencil thistle eighty';
const PRACTICE = 'Riverbend Kids OT (made up)';
const ADDRESS = 'Example Street, Exampleton';

/** A backup holding one made-up client's file, as an OT would have filled it in after an assessment. */
async function backupWithClient(): Promise<string> {
  const f = newClientFile('Rowan', 'Placeholm', '2018-08-03');
  f.madeUp = true;
  f.profile.preferredName = 'Rowie';
  f.profile.diagnoses = [{ text: 'Developmental coordination disorder', reportedBy: 'paediatrician' }];
  f.profile.referral = { who: 'Dr B. Sample (made up)', question: 'Handwriting speed and dressing.', date: '2026-11-02' };
  const consent = emptyConsent();
  f.consent = { ...consent, responsibility: 'both-parents', consentDate: '2026-11-10', assent: 'yes', receivers: { ...consent.receivers, family: { consent: 'yes', date: '2026-11-10', notes: '' } } };
  f.facts = [
    { id: 'f1', text: 'Takes about 20 minutes to get dressed with prompting each morning.', source: 'parent', date: '2026-11-10', setting: 'Home', domains: ['self-care'] },
    { id: 'f2', text: 'Copies about 6 words a minute from the board.', source: 'teacher', date: '2026-11-12', setting: 'School', domains: ['learning'] },
  ];
  f.observations = [{ id: 'o1', text: 'Held the pencil in a four-finger grasp.', setting: 'Clinic', date: '2026-12-01', domain: 'learning' }];
  f.scores = [{ id: 'sc1', toolId: 'bot-3', date: '2026-12-01', rows: [{ ...emptyScoreRow('Fine manual control'), standard: '78', percentile: '7', ciLow: '72', ciHigh: '86', ciLevel: '90', band: 'Below average' }] }];
  f.copm = [{ id: 'g1', text: 'Get dressed for school in 10 minutes', reviews: [{ date: '2026-12-01', performance: 3, satisfaction: 2 }] }];
  const { vault } = await setUpVault(new MemoryBackend(), 'quiet ladder saffron ninety');
  await vault.put('c_made-up-rowan', 'client', f);
  const path = test.info().outputPath('client.otbackup');
  writeFileSync(path, await vault.exportBackup(BACKUP_PASSPHRASE));
  return path;
}

/** A 2 by 1 pixel PNG, standing in for a practice logo. */
const LOGO = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAIAAAABCAIAAAB7QOjdAAAAD0lEQVR4nGOQz684cecZAAnCA5HZIBn9AAAAAElFTkSuQmCC', 'base64');

const OT_TEXT = {
  summary: 'Rowie is working hard on dressing and handwriting, and the plan below will help Rowie get ready for school faster and with less help from everyone at home each day.',
  interpretation: 'Fine motor results agree with the Beery VMI and with what the family sees at home.',
  strengths: 'Rowie is keen, kind and keeps trying.',
  recommendations: 'Practise buttons for 15 minutes after school.',
};

const sections = (page: Page) => page.locator('.report-body > section').evaluateAll((s) => s.map((x) => x.getAttribute('aria-label')));
const checks = (page: Page) => page.getByTestId('checks');

test('an OT makes a template, writes a report from a client file, signs it and exports it', async ({ page, site, browserName }) => {
  await openInstalled(page);
  await setUpStore(page);
  const loaded = site.seen.length;

  // The OT's details and logo, for sign-off and the letterhead.
  const settings = page.getByRole('form', { name: 'Your details' });
  await settings.getByLabel('Your name').fill('Alex Example');
  await settings.getByLabel('Qualification').fill('BOccThy');
  await settings.getByLabel('Registration number').fill('OCC-EXAMPLE');
  await settings.getByLabel('Practice name').fill(PRACTICE);
  await settings.getByRole('button', { name: 'Save settings' }).click();
  await expect(settings.getByRole('status')).toHaveText('Settings saved.');
  await page.getByLabel('Choose a logo (PNG or JPEG, under 1 MB)').setInputFiles({ name: 'logo.png', mimeType: 'image/png', buffer: LOGO });
  await expect(page.getByRole('img', { name: 'Your letterhead logo' })).toBeVisible();

  await restore(page, await backupWithClient(), BACKUP_PASSPHRASE);
  await expect(page.getByTestId('restore-result')).toContainText('Added 1 client: Rowan Placeholm.');

  // A template from the short starter, then changed: a section renamed, one
  // moved, one removed, one added, fixed text edited and the letterhead set.
  const newTemplate = page.getByRole('form', { name: 'New template' });
  await newTemplate.getByLabel('Template name').fill('Family assessment report');
  await newTemplate.getByLabel('Report type').selectOption({ label: 'Paediatric initial assessment' });
  await newTemplate.getByLabel('Start from').selectOption({ label: 'A short starter to build your own' });
  await newTemplate.getByLabel('Goes to').selectOption({ label: 'Family' });
  await newTemplate.getByRole('button', { name: 'Make a template' }).click();
  const editor = page.getByRole('form', { name: 'Template' });
  await expect(editor.getByLabel('Letterhead lines')).toHaveValue(PRACTICE);
  await editor.getByLabel('Letterhead lines').fill(`${PRACTICE}\n${ADDRESS}`);
  const section = (title: string) => editor.getByRole('listitem', { name: new RegExp(`^Section \\d+: ${title}$`) });
  await section('Observations').getByLabel('Section title').fill('What I saw in clinic');
  await editor.getByRole('button', { name: 'Move Reason for referral up' }).click();
  await editor.getByRole('button', { name: 'Remove Background' }).click();
  await section('Reason for referral').getByLabel('Fixed text').fill('{client.preferredName} was referred by {referral.who} on {referral.date}. The family asked: {referral.question}');
  await editor.getByLabel('New section').selectOption({ label: 'Written by the OT' });
  await editor.getByRole('button', { name: 'Add section' }).click();
  await section('New section').getByLabel('What to write').fill("The client's strengths, in your words.");
  await section('New section').getByLabel('Section title').fill('Strengths');
  await expect(editor.getByTestId('template-status')).toHaveText('Not saved yet.');
  await evidence(page, 'template-editor');
  await editor.getByRole('button', { name: 'Save template' }).click();
  await expect(editor.getByTestId('template-status')).toHaveText('Template saved.');
  await page.getByRole('button', { name: 'Close template' }).click();
  await expect(page.getByText('Paediatric initial assessment, for Family, 11 sections')).toBeVisible();

  // The clock runs under the test's hand from here, so the writing time is known.
  await page.clock.install();

  const newReport = page.getByRole('form', { name: 'New report' });
  await newReport.getByLabel('Client').selectOption({ label: 'Rowan Placeholm' });
  await newReport.getByLabel('Template').selectOption({ label: 'Family assessment report' });
  await newReport.getByLabel('Report date').fill('2026-12-18');
  await newReport.getByRole('button', { name: 'Start the report' }).click();
  await expect(page.getByRole('heading', { name: 'Paediatric initial assessment: Rowan Placeholm' })).toBeVisible();
  expect(await sections(page)).toEqual([
    'Identifying details',
    'Reason for referral',
    'Summary for the family',
    'Views of the family, school and client',
    'What I saw in clinic',
    'Assessment results',
    'Score summary',
    'Interpretation',
    'Goals',
    'Recommendations',
    'Strengths',
  ]);
  await expect(page.getByRole('region', { name: 'Reason for referral' })).toHaveText(
    'Reason for referralRowie was referred by Dr B. Sample (made up) on 2 November 2026. The family asked: Handwriting speed and dressing.',
  );
  // Read as the problems' kinds, so a failure names the problem that was not expected.
  await expect.poll(() => checks(page).locator('li.blocking').evaluateAll((li) => li.map((x) => `${x.getAttribute('data-kind')}: ${x.textContent}`))).toEqual([
    expect.stringMatching(/^empty-ot: Summary for the family/),
    expect.stringMatching(/^empty-ot: Interpretation/),
    expect.stringMatching(/^empty-ot: Recommendations/),
    expect.stringMatching(/^empty-ot: Strengths/),
  ]);
  await expect(checks(page).getByTestId('checks-summary')).toHaveText('4 problems stop sign-off.');
  await evidence(page, 'report-filled');

  // Any sentence can be edited, and an edited one is marked.
  const parent = "Rowie's parent reports: Takes about 20 minutes to get dressed with prompting each morning.";
  await page.getByRole('button', { name: parent }).click();
  const box = page.getByRole('textbox', { name: 'Edit sentence' });
  await box.fill('Rowie takes about 20 minutes to get dressed each morning, with prompts from a parent.');
  await page.clock.fastForward(100_000);
  await box.press('Enter');
  await expect(page.getByTestId('report-status')).toHaveText('Sentence edited. Saved.');
  const edited = page.getByTestId('edited-sentence');
  await expect(edited).toHaveCount(1);
  await expect(edited).toContainText('Rowie takes about 20 minutes to get dressed each morning, with prompts from a parent.Edited');
  await expect(page.getByRole('button', { name: `Undo edit: ${parent}` })).toBeVisible();

  // The OT writes their own sections beside the entries relevant to each.
  const ot = (title: string) => page.getByRole('region', { name: title });
  const write = async (title: string, text: string) => {
    await ot(title).getByRole('textbox', { name: title }).fill(text);
    await page.clock.fastForward(100_000);
  };
  await expect(ot('Interpretation').getByRole('complementary', { name: 'Client-file entries for Interpretation' })).toContainText('BOT-3 Fine manual control: 78 (2026-12-01)');
  await write('Summary for the family', OT_TEXT.summary);
  await write('Interpretation', OT_TEXT.interpretation);
  await write('Recommendations', OT_TEXT.recommendations);
  await write('Strengths', OT_TEXT.strengths);
  await ot('Strengths').getByRole('textbox', { name: 'Strengths' }).blur();
  await ot('Interpretation').getByRole('checkbox', { name: 'Observed: Held the pencil in a four-finger grasp.' }).check();

  // What the checks find: a test with no entry, a number with none, a long family summary sentence and an unused entry.
  await expect(checks(page).getByTestId('checks-summary')).toHaveText('2 problems stop sign-off.');
  await expect(checks(page).locator('li[data-kind="test-name"]')).toContainText('Beery VMI-6 is named, but the client file has no Beery VMI-6 entry');
  await expect(checks(page).locator('li[data-kind="number"]')).toContainText('The number 15 does not match any entry in the client file');
  await expect(checks(page).locator('li[data-kind="long-sentence"]')).toContainText('This family summary sentence has 30 words');
  await expect(checks(page).getByTestId('unused')).toHaveText('Diagnosis: Developmental coordination disorder');
  await expect(page.getByRole('button', { name: 'Sign and lock this version' })).toBeDisabled();
  await evidence(page, 'report-checks');

  // The OT fixes the test name and confirms the number as their own.
  await write('Interpretation', 'Fine motor results agree with what the family sees at home.');
  await checks(page).locator('li[data-kind="number"]').getByRole('button', { name: 'This is mine: confirm' }).click();
  await expect(checks(page).getByTestId('checks-summary')).toHaveText('Nothing stops sign-off.');
  await page.getByRole('button', { name: 'Sign and lock this version' }).click();
  await expect(page.getByTestId('report-status')).toHaveText('Version 1 signed and locked. Saved.');
  await expect(page.getByTestId('locked')).toContainText('Version 1, signed on');
  await expect(page.getByTestId('locked')).toContainText('by Alex Example. It is locked');
  await expect(page.getByRole('button', { name: 'Edit sentence' })).toHaveCount(0);
  const signed = page.getByRole('article', { name: 'Signed report' });
  await expect(signed).toContainText(PRACTICE);
  await expect(signed).toContainText('Registration number: OCC-EXAMPLE');
  await expect(signed).toContainText('Rowie takes about 20 minutes to get dressed each morning, with prompts from a parent.');
  await evidence(page, 'report-signed');

  // DOCX with the letterhead, named from initials, report type and date.
  await expect(page.getByLabel('File name')).toHaveValue('RP-paediatric-initial-assessment-2026-12-18');
  const download = page.waitForEvent('download');
  await page.getByRole('button', { name: 'Save as Word (DOCX)' }).click();
  const file = await download;
  expect(file.suggestedFilename()).toBe('RP-paediatric-initial-assessment-2026-12-18.docx');
  const docxPath = test.info().outputPath('report.docx');
  await file.saveAs(docxPath);
  const zip = unzipSync(new Uint8Array(readFileSync(docxPath)));
  const header = strFromU8(zip[Object.keys(zip).find((n) => /^word\/header\d+\.xml$/.test(n))!]!);
  expect(header).toContain(PRACTICE);
  expect(header).toContain(ADDRESS);
  expect(Object.keys(zip).some((n) => n.startsWith('word/media/')), 'the logo is in the DOCX').toBe(true);
  const doc = strFromU8(zip['word/document.xml']!);
  for (const words of ['Rowie takes about 20 minutes to get dressed each morning', OT_TEXT.strengths, 'Alex Example, BOccThy', 'Registration number: OCC-EXAMPLE', 'Below average']) expect(doc).toContain(words);
  if (process.env.E2E_EVIDENCE_DIR) writeFileSync(`${process.env.E2E_EVIDENCE_DIR}/${test.info().project.name}-report.docx`, readFileSync(docxPath));

  // PDF: the browser's print, titled with the file name, printing the report alone.
  await page.evaluate(() => {
    window.print = () => void ((window as unknown as { printedAs: string }).printedAs = document.title);
  });
  await page.getByRole('button', { name: 'Print or save as PDF' }).click();
  expect(await page.evaluate(() => (window as unknown as { printedAs: string }).printedAs)).toBe('RP-paediatric-initial-assessment-2026-12-18');
  await page.emulateMedia({ media: 'print' });
  await expect(page.locator('#root')).toBeHidden();
  await expect(page.locator('.print-report')).toBeVisible();
  await expect(page.locator('.print-report')).toContainText(OT_TEXT.recommendations);
  if (browserName === 'chromium' && process.env.E2E_EVIDENCE_DIR) await page.pdf({ path: `${process.env.E2E_EVIDENCE_DIR}/report.pdf`, format: 'A4' });
  await evidence(page, 'report-print');
  await page.emulateMedia({ media: 'screen' });

  // Rich text for pasting into practice software: what the copy put on the clipboard, read as the copy happens.
  await page.evaluate(() => {
    window.addEventListener('copy', (e) => void ((window as unknown as { copied: string }).copied = e.clipboardData!.getData('text/html')));
  });
  await page.getByRole('button', { name: 'Copy for practice software' }).click();
  await expect(page.getByTestId('export-status')).toHaveText('Copied. Paste it into your practice software.');
  const html = await page.evaluate(() => (window as unknown as { copied: string }).copied);
  expect(html).toContain('<h2>Strengths</h2>');
  expect(html).toContain(`<p>${OT_TEXT.strengths}</p>`);
  expect(html).toContain('<td>78</td>');

  // The writing minutes went to the time log: five edits 100 seconds apart.
  await page.getByRole('button', { name: 'Close report' }).click();
  await expect(page.getByText('Paediatric initial assessment, 18 December 2026. Signed, version 1.')).toBeVisible();
  await expect(page.getByRole('list', { name: 'Reports written in the app' }).getByRole('listitem', { name: '2026-12-18 · Paediatric initial assessment · 8 min' })).toContainText('(recorded)');

  // Nothing the OT wrote or the template holds is readable in the raw store, and nothing left the page.
  expectNoneOf(await rawStore(page), [PRACTICE, ADDRESS, 'Family assessment report', 'What I saw in clinic', OT_TEXT.strengths, 'Rowie takes about 20 minutes', 'Placeholm'], 'the raw store');
  const allowed = builtPaths();
  expect(site.seen.slice(loaded).filter((p) => !allowed.has(p))).toEqual([]);

  // After a lock, the signed report is still there and still locked.
  await page.getByRole('button', { name: 'Lock now' }).click();
  await unlock(page);
  await page.getByRole('button', { name: 'Open Rowan Placeholm: Family assessment report' }).click();
  await expect(page.getByTestId('locked')).toContainText('Version 1');
  await page.getByRole('button', { name: 'Start version 2' }).click();
  await expect(page.getByRole('button', { name: 'Sign and lock this version' })).toBeVisible();
  await expect(page.getByText('Draft of version 2.')).toBeVisible();
});
