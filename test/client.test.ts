// The client file (docs/PLAN.md, piece 3): age at each assessment in
// years;months, the tool catalogue's age warning, holding only edition and
// age range per tool, splitting a pasted list into facts, COPM change, the
// GAS T-score, what the consent register still needs, and score typing
// checks. Clients here are made up.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { demoClientFile, readClientFile } from '../src/client/demo.ts';
import {
  ageAt,
  ageWarning,
  consentNotices,
  copmChange,
  emptyScoreRow,
  formatAge,
  gasTScore,
  newClientFile,
  scoreRowProblems,
  splitPastedList,
  type GasGoal,
  type GasLevel,
} from '../src/client/model.ts';
import { toolById, TOOLS } from '../src/client/tools.ts';
import { makeDemoClient } from '../src/demo/demoClient.ts';

test('age is in completed years and months, written years;months', () => {
  assert.equal(formatAge(ageAt('2018-12-18', '2026-12-17')), '7;11');
  assert.equal(formatAge(ageAt('2018-12-18', '2026-12-18')), '8;0');
  assert.equal(formatAge(ageAt('2019-01-31', '2019-02-28')), '0;0');
  assert.equal(formatAge(ageAt('2016-02-29', '2027-03-01')), '11;0');
  assert.equal(ageAt('2018-12-18', '2018-12-17'), null, 'a date before birth has no age');
});

test("the catalogue holds the research guide's 17 score tools, each with edition and age range and nothing else", () => {
  assert.equal(TOOLS.length, 17);
  assert.equal(new Set(TOOLS.map((t) => t.id)).size, 17);
  for (const t of TOOLS) assert.deepEqual(Object.keys(t).sort(), ['ages', 'edition', 'id', 'maxMonths', 'minMonths', 'name'], t.name);
});

test("a warning names the tool's range when the client's age on the assessment date is outside it", () => {
  const bot = toolById('bot-3');
  assert.equal(ageWarning(bot, '2022-01-10', '2026-01-09'), 'Age 3;11 on 2026-01-09 is outside the BOT-3 age range (4;0 to 25;11).');
  assert.equal(ageWarning(bot, '2022-01-10', '2026-01-10'), null);
  assert.equal(ageWarning(bot, '2000-06-01', '2026-05-31'), null, '25;11 is the last month in range');
  assert.equal(ageWarning(bot, '2000-06-01', '2026-06-01'), 'Age 26;0 on 2026-06-01 is outside the BOT-3 age range (4;0 to 25;11).');
  assert.equal(ageWarning(toolById('brief-2a'), '1970-01-01', '2026-12-18'), null, 'an open-ended range has no upper limit');
  assert.equal(ageWarning(toolById('brief-2a'), '2010-01-01', '2026-12-18'), 'Age 16;11 on 2026-12-18 is outside the BRIEF2A age range (18;0 and up).');
});

test('a pasted list becomes one fact per line, with bullets and numbering dropped and numbers inside facts kept', () => {
  const pasted = [
    '• Takes about 20 minutes to get dressed with prompting.',
    '',
    '- Avoids playground equipment.',
    '2. Copies about 6 words a minute from the board.',
    '3.5 hours of screen time on school days.',
    '-2 on last term’s GAS goal, as the teacher reports.',
    '   ',
  ].join('\r\n');
  assert.deepEqual(splitPastedList(pasted), [
    'Takes about 20 minutes to get dressed with prompting.',
    'Avoids playground equipment.',
    'Copies about 6 words a minute from the board.',
    '3.5 hours of screen time on school days.',
    '-2 on last term’s GAS goal, as the teacher reports.',
  ]);
});

test('COPM change is the latest rating less the first, whatever order the ratings were typed in', () => {
  const goal = {
    id: 'g',
    text: 'Do up school shirt buttons without help.',
    reviews: [
      { date: '2027-03-01', performance: 6, satisfaction: 7 },
      { date: '2026-12-18', performance: 3, satisfaction: 2 },
      { date: '2027-01-20', performance: 4, satisfaction: 4 },
    ],
  };
  assert.deepEqual(copmChange(goal), { performance: 3, satisfaction: 5 });
  assert.equal(copmChange({ ...goal, reviews: goal.reviews.slice(0, 1) }), null);
});

const gas = (id: string, ratings: [string, GasLevel][], weight = 1): GasGoal => ({ id, kind: 'GAS', text: id, weight, levels: {}, reviews: ratings.map(([date, level]) => ({ date, level })) });

test('the GAS T-score follows Kiresuk and Sherman with rho 0.3, over the goals rated on each date', () => {
  const goals = [gas('a', [['2026-12-18', -1], ['2027-03-01', 1]]), gas('b', [['2026-12-18', -1], ['2027-03-01', 1]]), gas('c', [['2026-12-18', -2]])];
  // 50 + 10·2 / √(0.7·2 + 0.3·4) = 50 + 20 / √2.6
  assert.equal(gasTScore(goals, '2027-03-01')!.toFixed(2), '62.40');
  // 50 + 10·(−4) / √(0.7·3 + 0.3·9) = 50 − 40 / √4.8
  assert.equal(gasTScore(goals, '2026-12-18')!.toFixed(2), '31.74');
  assert.equal(gasTScore([gas('a', [['2027-03-01', 0]]), gas('b', [['2027-03-01', 0]])], '2027-03-01'), 50);
  // Weights 2 and 1 at +1 and 0: 50 + 10·2 / √(0.7·5 + 0.3·9)
  assert.equal(gasTScore([gas('a', [['2027-03-01', 1]], 2), gas('b', [['2027-03-01', 0]])], '2027-03-01')!.toFixed(2), '58.03');
  assert.equal(gasTScore(goals, '2027-06-01'), null);
});

test('the consent register asks for what the client’s age needs', () => {
  const fifteen = newClientFile('Rowan', 'Testwood', '2011-06-01');
  assert.deepEqual(consentNotices(fifteen, '2026-12-18'), [
    'No consent date is recorded.',
    'Record who holds parental responsibility.',
    "Record the child's assent.",
    'The client is 15 to 17: record their own consent.',
  ]);
  const nineteen = newClientFile('Quinn', 'Demoford', '2007-03-04');
  nineteen.consent.consentDate = '2024-02-01';
  assert.deepEqual(consentNotices(nineteen, '2026-12-18'), ['The client turned 18 on 2025-03-04: record their own consent since then.']);
  nineteen.consent.reconsentAt18Date = '2025-03-10';
  assert.deepEqual(consentNotices(nineteen, '2026-12-18'), []);
});

test('score typing checks catch letters, a percentile over 100 and an upside-down interval, and accept "<1"', () => {
  assert.deepEqual(scoreRowProblems({ ...emptyScoreRow('Total motor composite'), standard: '85', percentile: '<1', ciLow: '79', ciHigh: '92', ciLevel: '90', band: 'Below average' }), []);
  assert.deepEqual(scoreRowProblems({ ...emptyScoreRow('Fine manual control'), scaled: '7a', percentile: '160', ciLow: '92', ciHigh: '79' }), [
    'Scaled score "7a" is not a number.',
    'A percentile cannot be over 100.',
    'The confidence interval runs from high to low.',
  ]);
});

test('a made-up client lays out as a client file, and one stored before the client file still opens', () => {
  const demo = makeDemoClient(7, '2026-12-18');
  const file = demoClientFile(7, '2026-12-18');
  assert.equal(file.madeUp, true);
  assert.equal(file.profile.familyName, demo.familyName);
  const observed = demo.facts.filter((f) => f.source === 'OT observation').map((f) => f.text);
  assert.deepEqual(file.observations.map((o) => o.text), observed);
  assert.equal(file.facts.length + file.observations.length, demo.facts.length);

  const old = readClientFile(demo);
  assert.equal(old.profile.dateOfBirth, demo.dateOfBirth);
  assert.equal(old.madeUp, true);
  assert.deepEqual(old.copm.map((g) => g.text), demo.goals.map((g) => g.text));
  assert.deepEqual(readClientFile(file), file);
});
