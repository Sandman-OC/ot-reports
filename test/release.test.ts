// The release number the app shows (docs/PLAN.md, piece 7: the version shown
// with an Update button), and which device's steps the privacy check and
// install guide open with.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { RELEASE } from '../src/release.ts';
import { detect } from '../src/ui/device.ts';

test('the version the app shows is the package version', () => {
  const pkg = JSON.parse(readFileSync(join(import.meta.dirname, '..', 'package.json'), 'utf8')) as { version: string };
  assert.equal(RELEASE, pkg.version);
});

// Browser descriptions as each browser sends them.
const UA = {
  chromeWindows: 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/143.0.0.0 Safari/537.36',
  edgeWindows: 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/143.0.0.0 Safari/537.36 Edg/143.0.0.0',
  chromeMac: 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/143.0.0.0 Safari/537.36',
  safariMacOrIpad: 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/26.1 Safari/605.1.15',
};

test('the device and browser are read from the browser description', () => {
  assert.deepEqual(detect(UA.chromeWindows, 0), { device: 'windows', browser: 'chrome' });
  assert.deepEqual(detect(UA.edgeWindows, 10), { device: 'windows', browser: 'edge' });
  assert.deepEqual(detect(UA.chromeMac, 0), { device: 'mac', browser: 'chrome' });
  assert.deepEqual(detect(UA.safariMacOrIpad, 0), { device: 'mac', browser: 'safari' });
  // An iPad's Safari sends a Mac's description; its touch points give it away.
  assert.deepEqual(detect(UA.safariMacOrIpad, 5), { device: 'ipad', browser: 'safari' });
});
