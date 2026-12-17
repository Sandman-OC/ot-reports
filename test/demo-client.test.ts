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
    // Birthday not yet reached this month means one month fewer.
    const months = (2026 - by) * 12 + (12 - bm) - (18 < bd ? 1 : 0);
    assert.deepEqual([c.ageYears, c.ageMonths], [Math.floor(months / 12), months % 12], `${seed}: born ${c.dateOfBirth}`);
    assert.ok(c.ageYears >= 5 && c.ageYears <= 12, `${seed}: school age, not ${c.ageYears}`);
  }
});

test('a child born on 18 December 2018 is 8 years 0 months on 18 December 2026', () => {
  const seed = [...Array(5000).keys()].find((s) => makeDemoClient(s, TODAY).dateOfBirth === '2018-12-18');
  assert.ok(seed !== undefined, 'some seed gives that birthday');
  const c = makeDemoClient(seed, TODAY);
  assert.deepEqual([c.ageYears, c.ageMonths, c.schoolYear], [8, 0, 'Year 3']);
});
