// Words and dates as a report writes them.

const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];

/** yyyy-mm-dd as "20 November 2026", the way Australian reports write a date; anything else as it is. */
export function longDate(iso: string): string {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso);
  if (!m) return iso;
  return `${Number(m[3])} ${MONTHS[Number(m[2]) - 1]} ${m[1]}`;
}

export const MONTH_NAMES = MONTHS;

/** An age as words: "8 years 4 months". */
export function ageWords(age: { years: number; months: number } | null): string {
  if (!age) return '';
  const y = `${age.years} year${age.years === 1 ? '' : 's'}`;
  return age.months ? `${y} ${age.months} month${age.months === 1 ? '' : 's'}` : y;
}

// Words ending in a full stop that do not end a sentence: titles, a single
// initial (B. Sample), and Latin short forms.
const NOT_AN_END = /(?:^|\s)(?:Dr|Mr|Mrs|Ms|Mx|Prof|St|e\.g|i\.e|etc|vs|approx|[A-Z])\.$/;

/**
 * Splits a paragraph into sentences at a full stop, question or exclamation
 * mark followed by a space and a capital, digit or opening quote. A title or
 * a single initial before the stop does not end a sentence.
 */
export function splitSentences(paragraph: string): string[] {
  const text = paragraph.trim();
  if (!text) return [];
  const out: string[] = [];
  let start = 0;
  const re = /[.!?]["')\]]?\s+(?=[A-Z0-9"'(])/g;
  for (const m of text.matchAll(re)) {
    const end = m.index + m[0].trimEnd().length;
    const piece = text.slice(start, end);
    if (NOT_AN_END.test(piece)) continue;
    out.push(piece.trim());
    start = m.index + m[0].length;
  }
  const rest = text.slice(start).trim();
  if (rest) out.push(rest);
  return out;
}

/** Words in a sentence, as a reader counts them. */
export function wordCount(sentence: string): number {
  return sentence.split(/\s+/).filter((w) => /[\p{L}\p{N}]/u.test(w)).length;
}

/** Initials from a given and family name, for file names: "RP". */
export function initials(given: string, family: string): string {
  return [given, family]
    .map((n) => n.trim().match(/\p{L}/u)?.[0]?.toUpperCase() ?? '')
    .join('');
}
