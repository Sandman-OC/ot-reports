// The time log (docs/PLAN.md, piece 4): active writing minutes recorded
// automatically, leaving out pauses over 2 minutes, and correctable by the
// OT; medians per report type before and with the app, with counts; and a
// CSV of the log with no client details.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  ActiveTime,
  addActiveTime,
  addUsual,
  compare,
  correctAppEntry,
  minutesOf,
  startAppEntry,
  timeEntries,
  toCsv,
  type AppEntry,
  type TimeEntry,
} from '../src/timelog/timelog.ts';
import { setUpVault } from '../src/vault/vault.ts';
import { MemoryBackend } from './memory-backend.ts';

const MIN = 60_000;
const SEC = 1_000;

/** Edits every `every` ms from `start` for `length` ms, as steady typing does. */
function typing(start: number, length: number, every = 4 * SEC): number[] {
  const out: number[] = [];
  for (let t = start; t <= start + length; t += every) out.push(t);
  return out;
}

test('editing time counts, and a pause over 2 minutes does not', () => {
  const time = new ActiveTime();
  // 10 minutes of typing, a 6-minute phone call, then 3 more minutes.
  for (const t of [...typing(0, 10 * MIN), ...typing(16 * MIN, 3 * MIN)]) time.edit(t);
  assert.equal(time.take(), 13 * MIN);
  assert.equal(time.take(), 0, 'taking clears what was counted');
});

test('a pause of exactly 2 minutes counts as writing; one second more does not', () => {
  const time = new ActiveTime();
  for (const t of [0, 2 * MIN, 4 * MIN + 1 * SEC]) time.edit(t);
  assert.equal(time.take(), 2 * MIN);
});

async function openStore() {
  const { vault } = await setUpVault(new MemoryBackend(), 'kettle orchard violin seventeen');
  return vault;
}

test("the OT's correction replaces the recorded minutes, survives more recorded time, and can be undone", async () => {
  const vault = await openStore();
  const entry = await startAppEntry(vault, 'fca', '2026-12-18');
  await addActiveTime(vault, entry.id, 95 * MIN);
  await correctAppEntry(vault, (await vault.get<AppEntry>(entry.id))!, 120);
  await addActiveTime(vault, entry.id, 5 * MIN);
  const corrected = (await vault.get<AppEntry>(entry.id))!;
  assert.equal(corrected.value.activeMs, 100 * MIN);
  assert.equal(minutesOf(corrected.value), 120);
  await correctAppEntry(vault, corrected, null);
  assert.equal(minutesOf((await vault.get<AppEntry>(entry.id))!.value), 100);
});

test('baseline entries need a report type, a date and whole minutes', async () => {
  const vault = await openStore();
  await assert.rejects(addUsual(vault, { reportType: 'paed', date: '2026-12-18', minutes: 90.5 }));
  await assert.rejects(addUsual(vault, { reportType: 'letter' as 'paed', date: '2026-12-18', minutes: 90 }));
  await assert.rejects(addUsual(vault, { reportType: 'paed', date: '18/12/2026', minutes: 90 }));
  await addUsual(vault, { reportType: 'paed', date: '2026-12-18', minutes: 90 });
  const { records } = await vault.openAll();
  assert.deepEqual(
    timeEntries(records).map((r) => r.value),
    [{ way: 'usual', reportType: 'paed', date: '2026-12-18', minutes: 90 }],
  );
});

const usual = (reportType: TimeEntry['reportType'], minutes: number): TimeEntry => ({ way: 'usual', reportType, date: '2026-11-02', minutes });
const app = (reportType: TimeEntry['reportType'], activeMinutes: number, correctedMinutes: number | null = null): TimeEntry => ({
  way: 'app',
  reportType,
  date: '2026-12-14',
  activeMs: activeMinutes * MIN,
  correctedMinutes,
});

test('the comparison gives each report type with entries its median and count on each side, in the list order', () => {
  const rows = compare([
    usual('fca', 420),
    usual('fca', 380),
    usual('fca', 450),
    app('fca', 300),
    app('fca', 340, 360),
    usual('paed', 150),
    usual('paed', 120),
    app('medicare', 40),
  ]);
  assert.deepEqual(rows, [
    { reportType: 'paed', usual: { count: 2, median: 135 }, app: { count: 0, median: null }, lessPercent: null },
    // Usual: 380, 420, 450 -> 420. App: 300 and the corrected 360 -> 330. (420 - 330) / 420.
    { reportType: 'fca', usual: { count: 3, median: 420 }, app: { count: 2, median: 330 }, lessPercent: (90 / 420) * 100 },
    { reportType: 'medicare', usual: { count: 0, median: null }, app: { count: 1, median: 40 }, lessPercent: null },
  ]);
});

test('the CSV holds only way, report type, date and minutes', () => {
  const csv = toCsv([app('school', 101), usual('school', 150), app('fca', 300, 330)]);
  assert.equal(
    csv,
    [
      'Way,Report type,Date,Minutes,Corrected by the OT',
      'Usual way,"School, NCCD or handwriting",2026-11-02,150,no',
      'With the app,"School, NCCD or handwriting",2026-12-14,101,no',
      'With the app,NDIS functional capacity assessment,2026-12-14,330,yes',
      '',
    ].join('\r\n'),
  );
});
