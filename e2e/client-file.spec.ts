// The client file (docs/PLAN.md, piece 3), as an OT fills it in: profile,
// consent register, intake facts typed and pasted then tagged from the
// keyboard, observations, scores with the age warning, COPM change and the
// GAS T-score; then all of it opening again after a lock, with nothing
// readable in the raw store and no request leaving the page. The client is
// made up.
import type { Page } from '@playwright/test';
import { builtPaths, evidence, expect, openInstalled, setUpStore, test, unlock } from './site.ts';

const CLIENT = { given: 'Rowan', family: 'Placeholm', dob: '2014-03-09' };

/** Typed details that must never appear in the raw store; each long enough that random ciphertext does not hold it by chance. */
const TYPED = [
  CLIENT.given,
  CLIENT.family,
  'Rowie',
  'Ironbark Hill College (made up)',
  'Dr B. Sample (made up)',
  'Copies notes slowly from the board',
  'Needs reminders to start homework',
  'Packs the bag from a checklist',
  'Below average',
  'Tie shoelaces before school',
  'Ties with one loop and a reminder',
];

async function rawStore(page: Page): Promise<string> {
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
      const store = db.transaction(name).objectStore(name);
      const values = await new Promise<unknown[]>((resolve) => {
        const r = store.getAll();
        r.onsuccess = () => resolve(r.result);
      });
      walk(values);
    }
    db.close();
    return out.join('\n');
  });
}

const status = (page: Page) => page.getByTestId('save-status');

test('an OT fills in a client file from the keyboard, and it all opens again after a lock', async ({ page, site }) => {
  await openInstalled(page);
  await setUpStore(page);
  const loaded = site.seen.length;

  // A new client from three fields; the file opens.
  await page.getByLabel('Given name', { exact: true }).fill(CLIENT.given);
  await page.getByLabel('Family name', { exact: true }).fill(CLIENT.family);
  await page.getByLabel('Date of birth', { exact: true }).fill(CLIENT.dob);
  await page.getByLabel('Date of birth', { exact: true }).press('Enter');
  await expect(page.getByRole('heading', { name: `${CLIENT.given} ${CLIENT.family}`, level: 2 })).toBeVisible();

  // Profile. Identity-first language is the default.
  const profile = page.getByRole('form', { name: 'Profile' });
  await expect(profile.getByLabel('Identity language', { exact: true })).toHaveValue('identity-first');
  await profile.getByLabel('Preferred name', { exact: true }).fill('Rowie');
  await profile.getByLabel('Pronouns', { exact: true }).fill('they/them');
  await profile.getByRole('textbox', { name: 'School', exact: true }).fill('Ironbark Hill College (made up)');
  await profile.getByLabel('School year', { exact: true }).fill('Year 7');
  await profile.getByRole('checkbox', { name: 'NDIS' }).check();
  await profile.getByRole('checkbox', { name: 'School' }).check();
  await profile.getByRole('button', { name: 'Add a diagnosis' }).click();
  await profile.getByLabel('Diagnosis 1', { exact: true }).fill('Developmental coordination disorder');
  await profile.getByLabel('Who reported diagnosis 1', { exact: true }).fill('Paediatrician, as the parent reports');
  await profile.getByLabel('Referred by', { exact: true }).fill('Dr B. Sample (made up)');
  await profile.getByLabel('Referral question', { exact: true }).fill('Handwriting speed for secondary school');
  await profile.getByLabel('Referral date', { exact: true }).fill('2026-11-20');
  await profile.getByRole('button', { name: 'Save profile' }).click();
  await expect(status(page)).toHaveText('Profile. Saved.');

  // Consent register: it asks for what a 12-year-old's file needs.
  const notices = page.getByTestId('consent-notices');
  await expect(notices).toContainText('Record who holds parental responsibility.');
  await expect(notices).toContainText("Record the child's assent.");
  const consent = page.getByRole('form', { name: 'Consent register' });
  await consent.getByLabel('Parental responsibility', { exact: true }).selectOption('court-orders');
  await consent.getByLabel('Who holds it, and any orders', { exact: true }).fill('Parent A under a parenting order (made up)');
  await consent.getByLabel('Consent date', { exact: true }).fill('2026-11-25');
  await consent.getByLabel('Consent scope', { exact: true }).fill('Assessment and report to the NDIA and school');
  await consent.getByLabel("Child's assent").selectOption('yes');
  await consent.getByLabel('Consent to send to NDIA', { exact: true }).selectOption('yes');
  await consent.getByLabel('Consent to send to School', { exact: true }).selectOption('yes');
  await consent.getByLabel('Consent to send to Doctor', { exact: true }).selectOption('no');
  await consent.getByRole('button', { name: 'Save consent register' }).click();
  await expect(status(page)).toHaveText('Consent register. Saved.');
  await expect(notices).toHaveCount(0);

  // Intake facts from the keyboard: Enter adds a fact and keeps the cursor
  // in the box; Alt and a number tags a domain while typing.
  const add = page.getByRole('form', { name: 'Add a fact' });
  await add.getByLabel('Fact source', { exact: true }).selectOption('teacher');
  await add.getByLabel('Fact setting', { exact: true }).fill('School');
  const box = add.getByLabel('Fact', { exact: true });
  await box.fill('Copies notes slowly from the board');
  await box.press('Alt+Digit3');
  await expect(add.getByRole('button', { name: '3 Learning' })).toHaveAttribute('aria-pressed', 'true');
  await box.press('Enter');
  await expect(box).toHaveValue('');
  await expect(box).toBeFocused();
  await expect(add.getByRole('button', { name: '3 Learning' }), 'tags clear for the next fact').toHaveAttribute('aria-pressed', 'false');
  await page.keyboard.type('Needs reminders to start homework');
  await page.keyboard.press('Alt+Digit6');
  await page.keyboard.press('Enter');
  const facts = page.getByRole('list', { name: 'Intake facts' });
  await expect(facts.getByRole('listitem')).toHaveCount(2);
  await expect(facts.getByRole('listitem').first()).toHaveAccessibleName('Copies notes slowly from the board. Source Teacher. Learning.');
  await expect(facts.getByRole('listitem').nth(1)).toHaveAccessibleName('Needs reminders to start homework. Source Teacher. Self-management.');

  // A pasted list becomes one fact per line, tagged with single keys.
  await page.getByText('Paste a list of facts').click();
  await page.getByLabel(/One fact per line/).fill('• Packs the bag from a checklist\n- Gets dressed in about 20 minutes\n\n3. A line to drop\n');
  await page.getByRole('button', { name: 'Split into facts' }).click();
  const review = page.getByRole('list', { name: 'Facts to add' });
  await expect(review.getByRole('listitem')).toHaveCount(3);
  await expect(review.getByRole('listitem').first()).toBeFocused();
  await page.keyboard.press('6');
  await page.keyboard.press('p');
  await page.keyboard.press('ArrowDown');
  await page.keyboard.press('5');
  await page.keyboard.press('p');
  await page.keyboard.press('ArrowDown');
  await page.keyboard.press('Delete');
  await expect(review.getByRole('listitem')).toHaveCount(2);
  await expect(review.getByRole('listitem').first()).toHaveAccessibleName('Packs the bag from a checklist. Source Parent. Self-management.');
  await expect(review.getByRole('listitem').nth(1)).toHaveAccessibleName('Gets dressed in about 20 minutes. Source Parent. Self-care.');
  await evidence(page, 'client-file-paste-tagging');
  await page.getByRole('button', { name: 'Add 2 facts' }).click();
  await expect(status(page)).toHaveText('2 facts added. Saved.');
  await expect(facts.getByRole('listitem')).toHaveCount(4);

  // A saved fact is tagged again from the keyboard.
  await facts.getByRole('listitem').first().focus();
  await page.keyboard.press('2');
  await expect(facts.getByRole('listitem').first()).toHaveAccessibleName('Copies notes slowly from the board. Source Teacher. Learning, Social interaction.');
  await expect(status(page)).toHaveText('Fact tagged. Saved.');

  // An observation with its domain set from the keyboard.
  const obs = page.getByRole('form', { name: 'Add an observation' });
  await obs.getByLabel('Observation date', { exact: true }).fill('2026-12-01');
  await obs.getByLabel('Observation', { exact: true }).fill('Ties with one loop and a reminder');
  await obs.getByLabel('Observation', { exact: true }).press('Alt+Digit5');
  await expect(obs.getByLabel('Observation domain', { exact: true })).toHaveValue('self-care');
  await obs.getByLabel('Observation', { exact: true }).press('Enter');
  await expect(page.getByRole('list', { name: 'Observations' }).getByRole('listitem')).toHaveCount(1);

  // Scores: the OT types what the publisher's scoring gave, the band label as printed.
  await page.getByRole('button', { name: 'Add scores from a tool' }).click();
  const scores = page.getByRole('form', { name: 'Scores from a tool' });
  await scores.getByLabel('Tool', { exact: true }).selectOption('bot-3');
  await scores.getByLabel('Assessment date', { exact: true }).fill('2026-12-01');
  await expect(scores.getByTestId('tool-facts')).toHaveText('BOT-3: Third edition. Ages 4;0 to 25;11. Age on this date: 12;8.');
  await expect(scores.getByRole('alert')).toHaveCount(0);
  await scores.getByLabel('Composite or subtest, line 1', { exact: true }).fill('Total motor composite');
  await scores.getByLabel('Standard, line 1', { exact: true }).fill('78');
  await scores.getByLabel('Percentile, line 1', { exact: true }).fill('7x');
  await expect(scores.getByRole('alert')).toHaveText('Line 1: Percentile "7x" is not a number.');
  await expect(scores.getByRole('button', { name: 'Save scores' })).toBeDisabled();
  await scores.getByLabel('Percentile, line 1', { exact: true }).fill('7');
  await scores.getByLabel('CI low, line 1', { exact: true }).fill('72');
  await scores.getByLabel('CI high, line 1', { exact: true }).fill('86');
  await scores.getByLabel('CI %, line 1', { exact: true }).fill('90');
  await scores.getByLabel('Band label as printed, line 1', { exact: true }).fill('Below average');
  await scores.getByRole('button', { name: 'Add a subtest line' }).click();
  await expect(scores.getByLabel('Composite or subtest, line 2', { exact: true })).toBeFocused();
  await page.keyboard.type('Fine manual control');
  await scores.getByLabel('Scaled, line 2', { exact: true }).fill('6');
  await evidence(page, 'client-file-score-entry');
  await scores.getByRole('button', { name: 'Save scores' }).click();
  const bot = page.getByRole('article', { name: 'BOT-3 on 2026-12-01' });
  await expect(bot).toContainText('age 12;8');
  await expect(bot.getByRole('row')).toHaveCount(3);
  await expect(bot.getByRole('row').nth(1)).toHaveText('Total motor composite78772869' + '0Below average');

  // A tool outside the client's age range is allowed, with a warning.
  await page.getByRole('button', { name: 'Add scores from a tool' }).click();
  await scores.getByLabel('Tool', { exact: true }).selectOption('pdms-3');
  await scores.getByLabel('Assessment date', { exact: true }).fill('2026-12-01');
  await expect(scores.getByRole('alert')).toHaveText('Age 12;8 on 2026-12-01 is outside the PDMS-3 age range (0;0 to 5;11).');
  await scores.getByLabel('Composite or subtest, line 1', { exact: true }).fill('Fine motor index');
  await scores.getByLabel('Standard, line 1', { exact: true }).fill('70');
  await scores.getByRole('button', { name: 'Save scores' }).click();
  await expect(page.getByRole('article', { name: 'PDMS-3 on 2026-12-01' }).getByRole('note')).toHaveText('Age 12;8 on 2026-12-01 is outside the PDMS-3 age range (0;0 to 5;11).');
  await expect(page.getByTestId('assessment-ages')).toHaveText('2026-12-01: 12;8');

  // COPM: two ratings and the change between them.
  const copm = page.getByRole('form', { name: 'Add a COPM goal' });
  await copm.getByLabel('New COPM goal', { exact: true }).fill('Tie shoelaces before school');
  await copm.getByLabel('New COPM goal', { exact: true }).press('Enter');
  const goal = page.getByRole('article', { name: 'COPM goal: Tie shoelaces before school' });
  for (const [date, perf, sat] of [
    ['2026-12-01', '3', '2'],
    ['2027-03-01', '6', '7'],
  ]) {
    const rate = goal.getByRole('form', { name: 'Add a COPM rating' });
    await rate.getByLabel('Rating date', { exact: true }).fill(date!);
    await rate.getByLabel('Performance (1 to 10)', { exact: true }).fill(perf!);
    await rate.getByLabel('Satisfaction (1 to 10)', { exact: true }).fill(sat!);
    await rate.getByLabel('Satisfaction (1 to 10)', { exact: true }).press('Enter');
    await expect(status(page)).toHaveText('COPM rating saved. Saved.');
  }
  await expect(goal.getByTestId('copm-change')).toHaveText('Change+3+5');

  // GAS: two goals with the OT's level descriptions, rated on one date.
  for (const text of ['Packs the bag on their own', 'Starts homework within five minutes']) {
    await page.getByRole('button', { name: 'Add a GAS goal' }).click();
    const form = page.getByRole('form', { name: 'Add a GAS goal' });
    await form.getByLabel('Goal', { exact: true }).fill(text);
    for (const [level, words] of [
      ['-2', 'Needs full help'],
      ['-1', 'Needs two prompts'],
      ['0', 'Needs one prompt'],
      ['+1', 'No prompt, some days'],
      ['+2', 'No prompt, every day'],
    ]) await form.getByLabel(`Level ${level}`, { exact: true }).fill(words!);
    await form.getByRole('button', { name: 'Save GAS goal' }).click();
    const card = page.getByRole('article', { name: `GAS goal: ${text}` });
    const rate = card.getByRole('form', { name: 'Add a GAS rating' });
    await rate.getByLabel('Rating date', { exact: true }).fill('2027-03-01');
    await rate.getByLabel('Level reached', { exact: true }).selectOption('1');
    await rate.getByRole('button', { name: 'Add rating' }).click();
    await expect(status(page)).toHaveText('GAS rating saved. Saved.');
  }
  // 50 + 10·2 / √(0.7·2 + 0.3·4) = 62.4
  await expect(page.getByTestId('gas-t').getByRole('row').nth(1)).toHaveText('2027-03-01262.4');
  await evidence(page, 'client-file');

  // Nothing typed is readable in the raw store, and the page asked for nothing after loading.
  const raw = await rawStore(page);
  for (const s of TYPED) expect(raw.includes(s), `the raw store holds "${s}"`).toBe(false);
  const allowed = builtPaths();
  expect(site.seen.slice(loaded).filter((p) => !allowed.has(p))).toEqual([]);

  // Locked and opened again, the file is all there.
  await page.getByRole('button', { name: 'Lock now' }).click();
  await expect(page.getByText('Copies notes slowly from the board')).toHaveCount(0);
  await unlock(page);
  const card = page.getByRole('article', { name: `${CLIENT.given} ${CLIENT.family}` });
  await expect(card).toContainText('4 facts, 1 observations, 2 score entries, 3 goals');
  await card.getByRole('button', { name: 'Open file' }).click();
  await expect(page.getByRole('form', { name: 'Profile' }).getByLabel('Preferred name', { exact: true })).toHaveValue('Rowie');
  await expect(page.getByRole('form', { name: 'Consent register' }).getByLabel('Parental responsibility', { exact: true })).toHaveValue('court-orders');
  await expect(facts.getByRole('listitem')).toHaveCount(4);
  await expect(page.getByRole('article', { name: 'BOT-3 on 2026-12-01' })).toContainText('Below average');
  await expect(goal.getByTestId('copm-change')).toHaveText('Change+3+5');
  await expect(page.getByTestId('gas-t')).toContainText('62.4');
});

test('a made-up client opens as a full client file labelled made-up', async ({ page }) => {
  await openInstalled(page);
  await setUpStore(page);
  await page.getByRole('button', { name: 'Make a made-up client' }).click();
  const card = page.getByRole('article').first();
  await expect(card).toContainText('Made-up client');
  await card.getByRole('button', { name: 'Open file' }).click();
  await expect(page.getByRole('heading', { level: 2 }).first()).toBeVisible();
  await expect(page.locator('.client-file')).toContainText('Made-up client');
  expect(await page.getByRole('list', { name: 'Intake facts' }).getByRole('listitem').count()).toBeGreaterThan(0);
  await expect(page.getByRole('form', { name: 'Consent register' }).getByLabel('Parental responsibility', { exact: true })).toHaveValue('both-parents');
  await evidence(page, 'made-up-client-file');
  await page.getByRole('button', { name: 'Back to clients' }).click();
  await expect(page.getByRole('heading', { name: 'Clients', exact: true })).toBeVisible();
});
