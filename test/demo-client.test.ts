// The made-up demo client generator (docs/PLAN.md, piece 1): the app is
// built and tested with invented clients only, named by a seed.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { makeDemoClient, SURNAMES } from '../src/demo/demoClient.ts';

const TODAY = '2026-12-18';

test('the same seed and date give the same client, so a seed names one', () => {
  assert.deepEqual(makeDemoClient(42, TODAY), makeDemoClient(42, TODAY));
  assert.notDeepEqual(makeDemoClient(42, TODAY), makeDemoClient(43, TODAY));
});

test('every client is marked made-up and carries an invented surname', () => {
  for (let seed = 1; seed <= 200; seed++) {
    const c = makeDemoClient(seed, TODAY);
    assert.equal(c.madeUp, true);
    assert.ok((SURNAMES as readonly string[]).includes(c.familyName), `${seed}: ${c.familyName}`);
  }
});

test("a client's age agrees with their date of birth on the reference date", () => {
  for (let seed = 1; seed <= 200; seed++) {
    const c = makeDemoClient(seed, TODAY);
    const [by, bm, bd] = c.dateOfBirth.split('-').map(Number) as [number, number, number];
    // The stated age is right when the birth date moved on by that many years
    // and months has come by the reference date, and one month more has not.
    const after = (months: number): [number, number, number] => [by + Math.floor((bm - 1 + months) / 12), ((bm - 1 + months) % 12) + 1, bd];
    const reached = ([y, m, d]: [number, number, number]) => y * 10_000 + m * 100 + d <= 2026_12_18;
    const months = c.ageYears * 12 + c.ageMonths;
    assert.ok(reached(after(months)) && !reached(after(months + 1)), `${seed}: born ${c.dateOfBirth}, said to be ${c.ageYears}y ${c.ageMonths}m`);
    assert.ok(c.ageYears >= 5 && c.ageYears <= 12, `${seed}: school age, not ${c.ageYears}`);
  }
});

test('a child born on 18 December 2018 is 8 years 0 months on 18 December 2026', () => {
  const seed = [...Array(5000).keys()].find((s) => makeDemoClient(s, TODAY).dateOfBirth === '2018-12-18');
  assert.ok(seed !== undefined, 'some seed gives that birthday');
  const c = makeDemoClient(seed, TODAY);
  assert.deepEqual([c.ageYears, c.ageMonths, c.schoolYear], [8, 0, 'Year 3']);
});
