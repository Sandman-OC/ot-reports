// The passphrase strength meter. It estimates how many guesses a passphrase
// would take, counting repeated characters, keyboard and alphabet runs and
// common words as the few guesses they are. It runs on the device: a strength
// service would mean sending the passphrase somewhere.
import { MIN_PASSPHRASE_LENGTH } from './crypto.ts';

export type StrengthLevel = 'too-short' | 'weak' | 'fair' | 'strong' | 'very-strong';

export interface Strength {
  level: StrengthLevel;
  /** Estimated bits of guessing work. */
  bits: number;
  /** Whether setup accepts it: the plan's one rule is 12 characters or more. */
  acceptable: boolean;
  advice: string;
}

// Words that guessing lists try first. Matching one costs the attacker a
// few guesses, not one per letter.
const COMMON = [
  'password', 'passphrase', 'letmein', 'welcome', 'qwerty', 'asdf', 'zxcv', 'admin', 'login', 'secret', 'iloveyou', 'monkey',
  'dragon', 'football', 'baseball', 'sunshine', 'princess', 'shadow', 'master', 'summer', 'winter', 'spring', 'autumn',
  'therapy', 'therapist', 'occupational', 'report', 'reports', 'clinic', 'practice', 'australia', 'melbourne', 'sydney', 'abc', 'xyz',
];
const RUNS = ['abcdefghijklmnopqrstuvwxyz', '0123456789', 'qwertyuiopasdfghjklzxcvbnm', '1qaz2wsx3edc4rfv5tgb6yhn7ujm'];

function poolSize(text: string): number {
  let pool = 0;
  if (/[a-z]/.test(text)) pool += 26;
  if (/[A-Z]/.test(text)) pool += 26;
  if (/[0-9]/.test(text)) pool += 10;
  if (/[^a-zA-Z0-9]/.test(text)) pool += 33;
  return Math.max(pool, 10);
}

/** Marks the characters of `text` guessed cheaply: inside a common word, inside a run of three or more, or repeating the one before. */
function guessable(text: string): boolean[] {
  const lower = text.toLowerCase();
  const cheap = new Array<boolean>(lower.length).fill(false);
  for (const word of COMMON) {
    let at = lower.indexOf(word);
    while (at >= 0) {
      for (let i = at; i < at + word.length; i++) cheap[i] = true;
      at = lower.indexOf(word, at + 1);
    }
  }
  for (let i = 1; i < lower.length; i++) {
    if (lower[i] === lower[i - 1]) cheap[i] = true;
  }
  for (const run of RUNS) {
    for (let i = 0; i + 3 <= lower.length; i++) {
      const piece = lower.slice(i, i + 3);
      const reversed = [...piece].reverse().join('');
      if (run.includes(piece) || run.includes(reversed)) for (let j = i + 1; j < i + 3; j++) cheap[j] = true;
    }
  }
  return cheap;
}

// A run of three or more letters is guessed as words from a list of about
// 20,000, not letter by letter: log2(20,000) is about 14.3 bits a word, one
// more when it has capitals. A long run is several words run together
// (correcthorsebatterystaple), counted as one word per WORD_LETTERS letters.
const WORD_BITS = 14.3;
const WORD_LETTERS = 7;
// A guessable character still costs a little: which word, which run.
const GUESSABLE_BITS = 1.5;
const SEPARATOR_BITS = 1;

function estimateBits(text: string): number {
  const cheap = guessable(text);
  const perChar = Math.log2(poolSize(text));
  const charBits = (i: number) => (cheap[i] ? GUESSABLE_BITS : /[\s\-_.]/.test(text[i]!) ? SEPARATOR_BITS : perChar);
  let bits = 0;
  let i = 0;
  while (i < text.length) {
    let j = i;
    while (j < text.length && /[a-zA-Z]/.test(text[j]!)) j++;
    if (j - i >= 3) {
      let letterBits = 0;
      for (let k = i; k < j; k++) letterBits += charBits(k);
      const words = Math.ceil((j - i) / WORD_LETTERS);
      const wordBits = words * WORD_BITS + (/[A-Z]/.test(text.slice(i, j)) ? 1 : 0);
      bits += Math.min(wordBits, letterBits);
      i = j;
      continue;
    }
    bits += charBits(i);
    i++;
  }
  return Math.round(bits);
}

export function passphraseStrength(passphrase: string): Strength {
  const length = [...passphrase].length;
  const bits = estimateBits(passphrase);
  if (length < MIN_PASSPHRASE_LENGTH) {
    return { level: 'too-short', bits, acceptable: false, advice: `Use at least ${MIN_PASSPHRASE_LENGTH} characters (${length} so far).` };
  }
  if (bits < 40) return { level: 'weak', bits, acceptable: true, advice: 'Easy to guess. Add more unrelated words, and avoid repeats and common words.' };
  if (bits < 60) return { level: 'fair', bits, acceptable: true, advice: 'Fair. Another unrelated word would make it much harder to guess.' };
  if (bits < 80) return { level: 'strong', bits, acceptable: true, advice: 'Strong.' };
  return { level: 'very-strong', bits, acceptable: true, advice: 'Very strong.' };
}
