// The network lock's code check (docs/PLAN.md, "Network lock"): nothing but
// the service worker calls fetch, and nothing uses XMLHttpRequest,
// WebSocket, EventSource or sendBeacon.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { join, relative } from 'node:path';
import { forbiddenUses } from '../scripts/network-apis.ts';

const root = join(import.meta.dirname, '..');

test("the app's source uses no network interface outside the service worker", () => {
  const files = readdirSync(join(root, 'src'), { recursive: true, encoding: 'utf8' }).filter((f) => /\.(ts|tsx|js)$/.test(f));
  assert.ok(files.includes('sw-template.js'), 'the service worker is among the files checked');
  const found = files.flatMap((f) => forbiddenUses(relative(root, join(root, 'src', f)), readFileSync(join(root, 'src', f), 'utf8')));
  assert.deepEqual(found, []);
});

test('each network interface is found in app code, by name and line', () => {
  const source = [
    "const a = await fetch('/x');",
    'const b = new XMLHttpRequest();',
    "const c = new WebSocket('wss://example.invalid');",
    "const d = new EventSource('/events');",
    "navigator.sendBeacon('/log', 'x');",
    'const e = globalThis.fetch;',
  ].join('\n');
  const found = forbiddenUses('src/reports/send.ts', source);
  assert.deepEqual(
    found.map((u) => [u.api, u.line]),
    [
      ['fetch', 1],
      ['XMLHttpRequest', 2],
      ['WebSocket', 3],
      ['EventSource', 4],
      ['sendBeacon', 5],
      ['fetch', 6],
    ],
  );
});

test('the service worker may fetch, but may not use the other interfaces', () => {
  const source = "event.respondWith(fetch(request));\nnavigator.sendBeacon('/x');";
  assert.deepEqual(
    forbiddenUses('src/sw-template.js', source).map((u) => u.api),
    ['sendBeacon'],
  );
  assert.deepEqual(forbiddenUses('dist/sw.js', 'fetch(r)'), []);
});

test('words that only contain fetch, and comments about it, are not uses', () => {
  const source = ["link.rel = 'prefetch';", 'img.fetchPriority = "high";', '// never call fetch here', '/* XMLHttpRequest is banned */'].join('\n');
  assert.deepEqual(forbiddenUses('src/ui/x.ts', source), []);
});

test('built files are read whole, so a "//" in a minified string hides nothing after it', () => {
  const minified = 'var u="https://example.invalid//x";var p=1;fetch(u)';
  assert.deepEqual(
    forbiddenUses('dist/assets/index-abc.js', minified).map((u) => u.api),
    ['fetch'],
  );
});
