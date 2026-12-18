// The open store reloads after every save, and two saves close together start
// loads that overlap. The page must end on the newest load's list, and a
// caller that saved and waits for its reload must find its save on screen
// (Make a made-up client twice in quick succession once listed one client of two).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { newestOnly } from '../src/ui/newest.ts';

function deferred<T>() {
  let resolve!: (value: T) => void;
  let reject!: (error: unknown) => void;
  const promise = new Promise<T>((res, rej) => ((resolve = res), (reject = rej)));
  return { promise, resolve, reject };
}

/** Lets every pending promise callback run. */
const drained = () => new Promise((r) => setImmediate(r));

test('a load that finishes after a newer one does not replace its list', async () => {
  const run = newestOnly();
  const shown: string[][] = [];
  const errors: unknown[] = [];
  const first = deferred<string[]>();
  const second = deferred<string[]>();
  const firstRun = run(() => first.promise, (list) => shown.push(list), (e) => errors.push(e));
  const secondRun = run(() => second.promise, (list) => shown.push(list), (e) => errors.push(e));
  second.resolve(['Ruby Example', 'Omar Example']);
  await secondRun;
  first.resolve(['Ruby Example']);
  await firstRun;
  assert.deepEqual(shown, [['Ruby Example', 'Omar Example']]);
  assert.deepEqual(errors, []);
});

test('a run overtaken by a newer load resolves only once that load is shown', async () => {
  const run = newestOnly();
  const shown: string[][] = [];
  const errors: unknown[] = [];
  const first = deferred<string[]>();
  const second = deferred<string[]>();
  let firstDone = false;
  const firstRun = run(() => first.promise, (list) => shown.push(list), (e) => errors.push(e)).then(() => (firstDone = true));
  void run(() => second.promise, (list) => shown.push(list), (e) => errors.push(e));
  first.resolve(['Ruby Example']);
  await drained();
  assert.equal(firstDone, false, 'the first run waits for the newer load');
  assert.deepEqual(shown, []);
  second.resolve(['Ruby Example', 'Omar Example']);
  await firstRun;
  assert.deepEqual(shown, [['Ruby Example', 'Omar Example']]);
  assert.deepEqual(errors, []);
});

test("an older load's error does not replace the newer load's list", async () => {
  const run = newestOnly();
  const shown: string[][] = [];
  const errors: unknown[] = [];
  const first = deferred<string[]>();
  const second = deferred<string[]>();
  const firstRun = run(() => first.promise, (list) => shown.push(list), (e) => errors.push(e));
  const secondRun = run(() => second.promise, (list) => shown.push(list), (e) => errors.push(e));
  second.resolve(['Ruby Example', 'Omar Example']);
  await secondRun;
  first.reject(new DOMException('Internal error opening backing store for indexedDB.open.', 'UnknownError'));
  await firstRun;
  assert.deepEqual(shown, [['Ruby Example', 'Omar Example']]);
  assert.deepEqual(errors, []);
});
