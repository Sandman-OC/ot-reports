// The network lock's policy, as the accepted plan (docs/PLAN.md, "Network
// lock") states it, sent by the host for every page of the app.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { headersFor, parseHeaders } from '../scripts/headers.ts';

const PLAN_POLICY =
  "default-src 'self'; script-src 'self'; style-src 'self'; img-src 'self' blob: data:; font-src 'self'; connect-src 'none'; object-src 'none'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'";

const rules = parseHeaders(readFileSync(join(import.meta.dirname, '..', 'public', '_headers'), 'utf8'));

test('every page and built file is sent with the plan policy and no referrer', () => {
  for (const path of ['/', '/index.html', '/assets/index-abc123.js', '/manifest.webmanifest', '/clients/7']) {
    const headers = headersFor(rules, path);
    assert.equal(headers.get('content-security-policy'), PLAN_POLICY, path);
    assert.equal(headers.get('referrer-policy'), 'no-referrer', path);
  }
});

test("the service worker's own policy lets it reach only the app's address", () => {
  const headers = headersFor(rules, '/sw.js');
  assert.equal(headers.get('content-security-policy'), "default-src 'none'; connect-src 'self'");
  assert.equal(headers.get('referrer-policy'), 'no-referrer');
});

// Cloudflare's documented behaviour, which the local server copies so the
// journeys see the headers the host sends.
test('a detach removes only what earlier rules set, and a repeated header is joined with a comma', () => {
  const sample = parseHeaders(['/*', '  X-Robots-Tag: noindex', '/a/*', '  X-Robots-Tag: nosnippet', '/b', '  ! X-Robots-Tag', '/*', '  ! Cache-Control', '/*', '  Cache-Control: no-store'].join('\n'));
  assert.equal(headersFor(sample, '/a/x').get('x-robots-tag'), 'noindex, nosnippet');
  assert.equal(headersFor(sample, '/b').has('x-robots-tag'), false);
  assert.equal(headersFor(sample, '/c').get('cache-control'), 'no-store');
});
