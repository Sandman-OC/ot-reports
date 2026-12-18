// The phrase bank: one sentence pattern per kind of client-file entry, in the
// project's own words. A pattern is picked by the kind of entry, and for a
// score line by which kind of score the OT typed, never by a score's value:
// nothing here can turn a score into a recommendation, a diagnosis or
// support hours. The patterns only restate what the OT recorded.
//
// Pattern syntax: {name} is replaced by the entry's value. A part in
// [square brackets] is left out when any placeholder inside it is empty.

export const PHRASE_KEYS = [
  { id: 'diagnosis', label: 'A diagnosis as reported', fields: ['diagnosis', 'reportedBy', 'name'] },
  { id: 'fact.parent', label: 'A fact from a parent', fields: ['text', 'date', 'setting', 'name'] },
  { id: 'fact.teacher', label: 'A fact from a teacher', fields: ['text', 'date', 'setting', 'name'] },
  { id: 'fact.client', label: 'A fact from the client', fields: ['text', 'date', 'setting', 'name'] },
  { id: 'fact.observed', label: 'A fact the OT observed', fields: ['text', 'date', 'setting', 'name'] },
  { id: 'fact.record', label: 'A fact from records', fields: ['text', 'date', 'setting', 'name'] },
  { id: 'observation', label: 'An observation', fields: ['text', 'date', 'setting', 'domain', 'name'] },
  { id: 'score.standard', label: 'A standard score', fields: ['tool', 'row', 'date', 'age', 'standard', 'percentile', 'ciLow', 'ciHigh', 'ciLevel', 'band', 'name'] },
  { id: 'score.scaled', label: 'A scaled score', fields: ['tool', 'row', 'date', 'age', 'scaled', 'percentile', 'ciLow', 'ciHigh', 'ciLevel', 'band', 'name'] },
  { id: 'score.t', label: 'A T-score', fields: ['tool', 'row', 'date', 'age', 't', 'percentile', 'ciLow', 'ciHigh', 'ciLevel', 'band', 'name'] },
  { id: 'score.percentile', label: 'A percentile alone', fields: ['tool', 'row', 'date', 'age', 'percentile', 'band', 'name'] },
  { id: 'score.band', label: "The publisher's label alone", fields: ['tool', 'row', 'date', 'age', 'band', 'name'] },
  { id: 'copm', label: 'A COPM goal', fields: ['goal', 'date', 'performance', 'satisfaction', 'firstDate', 'performanceChange', 'satisfactionChange', 'name'] },
  { id: 'gas', label: 'A GAS goal', fields: ['goal', 'kind', 'date', 'level', 'levelText', 'name'] },
] as const;

export type PhraseKey = (typeof PHRASE_KEYS)[number]['id'];
export type PhraseBank = Record<PhraseKey, string>;

const scoreTail = '[ ({ciLevel}% confidence interval {ciLow} to {ciHigh})][, percentile rank {percentile}][. The publisher\'s label for this score is "{band}"].';

export const DEFAULT_PHRASES: PhraseBank = {
  diagnosis: '{diagnosis}[, as reported by {reportedBy}].',
  'fact.parent': "{name}'s parent reports: {text}",
  'fact.teacher': "{name}'s teacher reports: {text}",
  'fact.client': '{name} says: {text}',
  'fact.observed': 'Observed[ at {setting}]: {text}',
  'fact.record': 'Records show: {text}',
  observation: 'Observed[ at {setting}][ on {date}]: {text}',
  'score.standard': `On the {tool} on {date}, {name}'s {row} standard score was {standard}${scoreTail}`,
  'score.scaled': `On the {tool} on {date}, {name}'s {row} scaled score was {scaled}${scoreTail}`,
  'score.t': `On the {tool} on {date}, {name}'s {row} T-score was {t}${scoreTail}`,
  'score.percentile': `On the {tool} on {date}, {name}'s {row} was at percentile rank {percentile}[. The publisher's label for this score is "{band}"].`,
  'score.band': `On the {tool} on {date}, the publisher's label for {name}'s {row} was "{band}".`,
  copm: 'Goal: {goal}[ On {date}, {name} rated performance {performance} out of 10 and satisfaction {satisfaction} out of 10][, a change of {performanceChange} and {satisfactionChange} since {firstDate}].',
  gas: '{kind} goal: {goal}[ On {date}, {name} was at level {level}][ ({levelText})].',
};

/** Ends a goal's text with a full stop, so the pattern after it reads as a new sentence. */
export const withStop = (s: string) => (/[.!?]$/.test(s.trim()) || !s.trim() ? s.trim() : `${s.trim()}.`);

/**
 * Fills a pattern. Optional [parts] whose placeholders are all filled stay,
 * without their brackets; the rest go. A placeholder outside any optional
 * part that has no value is written as `missing(name)`, which the caller
 * makes visible and the checks flag.
 */
export function fillPattern(pattern: string, values: Record<string, string>, missing: (name: string) => string): string {
  const has = (name: string) => (values[name] ?? '').trim() !== '';
  const optional = pattern.replace(/\[([^\]]*)\]/g, (_, inner: string) => {
    const names = [...inner.matchAll(/\{([\w.]+)\}/g)].map((m) => m[1]!);
    return names.every(has) ? inner : '';
  });
  return optional.replace(/\{([\w.]+)\}/g, (_, name: string) => (has(name) ? values[name]!.trim() : missing(name)));
}

/** A pattern's own words with its placeholders taken out: the template's literal text. */
export function literalText(pattern: string): string {
  return pattern.replace(/\{[\w.]+\}/g, ' ').replace(/[[\]]/g, ' ');
}
