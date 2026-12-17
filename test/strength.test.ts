// The passphrase rule and strength meter (piece 2: "12 or more characters,
// strength meter"), and the printed recovery key reading back as typed.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { passphraseStrength } from '../src/vault/strength.ts';
import { formatRecoveryKey, parseRecoveryKey } from '../src/vault/crypto.ts';

test('under 12 characters is refused, and 12 is accepted', () => {
  assert.deepEqual([passphraseStrength('Xk9!mQ2#vL7').level, passphraseStrength('Xk9!mQ2#vL7').acceptable], ['too-short', false]);
  assert.equal(passphraseStrength('Xk9!mQ2#vL7$').acceptable, true);
});

test('repeats, runs and common words read as weak however long', () => {
  for (const p of ['aaaaaaaaaaaaaaaa', 'password1234', 'abcdefghijklmnop', 'qwertyuiop123456']) assert.equal(passphraseStrength(p).level, 'weak', p);
});

test('each unrelated word adds strength: three are fair, four strong, six very strong', () => {
  assert.equal(passphraseStrength('kettle orchard violin').level, 'fair');
  assert.equal(passphraseStrength('kettle orchard violin seventeen').level, 'strong');
  assert.equal(passphraseStrength('kettle orchard violin seventeen marble tundra').level, 'very-strong');
});

test('twelve random characters of every kind read as strong', () => {
  assert.equal(passphraseStrength('Xk9!mQ2#vL7$').level, 'strong');
});

test('a recovery key is 52 characters in groups of four and reads back from lower case and look-alikes', () => {
  const bytes = Uint8Array.from({ length: 32 }, (_, i) => (i * 37 + 11) & 255);
  const printed = formatRecoveryKey(bytes);
  assert.match(printed, /^([0-9A-HJKMNP-TV-Z]{4}-){12}[0-9A-HJKMNP-TV-Z]{4}$/);
  assert.deepEqual(parseRecoveryKey(printed), bytes);
  const sloppy = printed.toLowerCase().replaceAll('-', ' ').replaceAll('1', 'l').replaceAll('0', 'o');
  assert.deepEqual(parseRecoveryKey(sloppy), bytes);
  assert.equal(parseRecoveryKey(printed.slice(0, -1)), null);
  assert.equal(parseRecoveryKey(printed.slice(0, -1) + 'U'), null);
});

test('several words run together, or a long string of random letters, are not rated weak', () => {
  // The setup screen advises several words; written without spaces they are still several words.
  assert.equal(passphraseStrength('correcthorsebatterystaple').level, 'fair');
  assert.equal(passphraseStrength('MyDogLovesWalkingInTheRain').level, 'fair');
  assert.equal(passphraseStrength('qhzkvwmtrpxjgnbdlfcs').level, 'fair');
});
