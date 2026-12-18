// The checks a report passes before it is signed and exported. A blocking
// problem stops sign-off until the OT fixes the text, or, where the problem
// can be the OT's own judgement (a number of sessions, a sibling's age, a
// review date), confirms it. A warning does not stop sign-off.
import { ageAt, copmChange, gasTScores, type ClientFile, type IdentityLanguage } from '../client/model.ts';
import { TOOLS } from '../client/tools.ts';
import type { Settings } from '../ui/records.ts';
import { DEFAULT_PHRASES, literalText } from './phrases.ts';
import { entries, MISSING_PREFIX, paragraphsOf, receiverLabel, type FilledSection, type ReportContent } from './report.ts';
import type { Template } from './template.ts';
import { MONTH_NAMES, splitSentences, wordCount } from './text.ts';

export const FAMILY_SUMMARY_MAX_WORDS = 25;

export type ProblemKind = 'number' | 'test-name' | 'unused' | 'empty-ot' | 'consent' | 'date' | 'age' | 'identity' | 'long-sentence' | 'placeholder' | 'signer';

export interface Problem {
  /** Stable while the text it is about stays the same, so a confirmation sticks to it. */
  id: string;
  kind: ProblemKind;
  /** Blocking problems stop sign-off unless confirmed; warnings never do. */
  blocking: boolean;
  /** Whether the OT may confirm it as their own, rather than change the text. */
  confirmable: boolean;
  message: string;
  sectionId?: string;
  sectionTitle?: string;
}

export interface CheckInput {
  content: ReportContent;
  template: Template;
  file: ClientFile;
  date: string;
  settings: Settings;
}

const DATE = /^(\d{4})-(\d{2})-(\d{2})$/;

/** A number as a value, so "07" and "7", or "45.0" and "45", count as the same. */
const norm = (n: string) => String(Number(n));
const numbersIn = (s: string) => [...s.matchAll(/\d+(?:\.\d+)?/g)].map((m) => norm(m[0]));

/** Other ways a report may name a tool, beside its catalogue name. */
const TOOL_ALIASES: Record<string, string[]> = {
  'bayley-4': ['Bayley-4', 'Bayley'],
  'mabc-3': ['MABC-3', 'Movement ABC'],
  'beery-vmi-6': ['Beery VMI', 'Beery-VMI', 'VMI-6', 'Beery'],
  'sp-2': ['Sensory Profile', 'SP-2', 'SP2'],
  'spm-2': ['SPM'],
  'vineland-3': ['Vineland'],
  'pedi-cat': ['PEDI'],
  'austoms-ot': ['AusTOMs'],
  'bot-3': ['BOT'],
  'pdms-3': ['PDMS'],
  'dtvp-3': ['DTVP'],
  'dash-2': ['DASH'],
  'abas-3': ['ABAS'],
};

interface NamedTool {
  id: string;
  name: string;
  patterns: RegExp[];
  /** Whether the client's file holds an entry for it. */
  inFile: (f: ClientFile) => boolean;
}

const escape = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
// A name counts only as a whole word, and a short form only where no edition
// number or letter follows it: BRIEF2 is not BRIEF2A, BOT is not BOT-3's "BOT-3".
const nameRe = (n: string) => new RegExp(`(?<![\\p{L}\\p{N}])${escape(n)}(?![\\p{L}\\p{N}]|-\\d)`, 'giu');

export const NAMED_TOOLS: NamedTool[] = [
  ...TOOLS.map((t) => ({ id: t.id, name: t.name, patterns: [t.name, ...(TOOL_ALIASES[t.id] ?? [])].map(nameRe), inFile: (f: ClientFile) => f.scores.some((s) => s.toolId === t.id) })),
  { id: 'copm', name: 'COPM', patterns: [nameRe('COPM'), nameRe('Canadian Occupational Performance Measure')], inFile: (f) => f.copm.length > 0 },
  { id: 'gas', name: 'GAS', patterns: [/(?<![\p{L}\p{N}])GAS(?![\p{L}\p{N}])/gu, /Goal Attainment Scaling/giu], inFile: (f) => f.gas.length > 0 },
];

/** Every number the client's file, the OT's settings and the report's date can account for. */
export function traceableNumbers(file: ClientFile, settings: Settings, date: string, template: Template): Set<string> {
  const out = new Set<string>();
  const add = (s: string | number | undefined | null) => s !== undefined && s !== null && numbersIn(String(s)).forEach((n) => out.add(n));
  const p = file.profile;
  const dates: string[] = [date, p.dateOfBirth, p.referral.date, file.consent.consentDate, file.consent.assentDate, file.consent.ownConsentDate, file.consent.reconsentAt18Date];
  for (const v of [p.givenName, p.preferredName, p.familyName, p.pronouns, p.school, p.schoolYear, p.identityLanguageNote, p.referral.who, p.referral.question]) add(v);
  for (const d of p.diagnoses) (add(d.text), add(d.reportedBy));
  const c = file.consent;
  for (const v of [c.responsibilityNotes, c.consentScope, c.consentGivenBy, c.assentNotes, c.supporterName, c.supporterNotes]) add(v);
  for (const r of Object.values(c.receivers)) (dates.push(r.date), add(r.notes));
  for (const f of file.facts) (add(f.text), add(f.setting), dates.push(f.date));
  for (const o of file.observations) (add(o.text), add(o.setting), dates.push(o.date));
  for (const s of file.scores) {
    dates.push(s.date);
    for (const r of s.rows) for (const v of Object.values(r)) add(v);
  }
  for (const g of file.copm) {
    add(g.text);
    for (const r of g.reviews) (dates.push(r.date), add(r.performance), add(r.satisfaction));
    const ch = copmChange(g);
    if (ch) (add(Math.abs(ch.performance)), add(Math.abs(ch.satisfaction)));
  }
  for (const g of file.gas) {
    add(g.text);
    add(g.weight);
    for (const v of Object.values(g.levels)) add(v);
    for (const r of g.reviews) (dates.push(r.date), add(Math.abs(r.level)));
    const levels = [...g.reviews].sort((a, b) => a.date.localeCompare(b.date));
    if (levels.length > 1) add(Math.abs(levels.at(-1)!.level - levels[0]!.level));
  }
  const ts = gasTScores(file.gas);
  for (const t of ts) add(t.t.toFixed(1));
  if (ts.length > 1) add(Math.abs(Number((ts.at(-1)!.t - ts[0]!.t).toFixed(1))));
  for (const d of dates) {
    const m = DATE.exec(d);
    if (!m) continue;
    add(d);
    const age = ageAt(p.dateOfBirth, d);
    if (age) (add(age.years), add(age.months));
  }
  for (const v of [settings.name, settings.qualification, settings.registration, settings.practice]) add(v);
  // The template's own words: a scale's "out of 10", "section 24".
  for (const s of template.sections) if (s.kind === 'fixed') add(literalText(s.text));
  // A template saved before a phrase key existed writes that key from the default bank.
  for (const pattern of [...Object.values(template.phrases), ...Object.values(DEFAULT_PHRASES)]) add(literalText(pattern));
  return out;
}

const PERSON_WORDS = 'child|children|person|people|adult|adults|young person|young people|student|students|boy|girl|teen|teenager|individual|man|woman';

/** Phrases written identity-first, and person-first, for the conditions the check knows. */
export const IDENTITY_PATTERNS = {
  'identity-first': [new RegExp(`\\b(?:autistic|disabled|dyspraxic|dyslexic) (?:${PERSON_WORDS})\\b`, 'gi')],
  'person-first': [
    new RegExp(`\\b(?:${PERSON_WORDS}) (?:with|who has|who have) (?:autism|ASD|a disability|disabilities|dyspraxia|dyslexia)\\b`, 'gi'),
    /\b(?:has|have) autism\b/gi,
  ],
} as const;

function identityProblems(text: string, preference: IdentityLanguage, note: string): string[] {
  const wrong =
    preference === 'identity-first'
      ? IDENTITY_PATTERNS['person-first']
      : preference === 'person-first'
        ? IDENTITY_PATTERNS['identity-first']
        : [...IDENTITY_PATTERNS['identity-first'], ...IDENTITY_PATTERNS['person-first']];
  const found: string[] = [];
  for (const re of wrong) for (const m of text.matchAll(re)) if (!(preference === 'own-words' && note.toLowerCase().includes(m[0].toLowerCase()))) found.push(m[0]);
  return found;
}

const MONTH_RE = MONTH_NAMES.join('|');

/** Dates written in a sentence, as yyyy-mm-dd: "3 March 2026", "2026-03-03" or "3/3/2026". */
export function datesIn(text: string): { written: string; iso: string }[] {
  const out: { written: string; iso: string }[] = [];
  const pad = (n: number | string) => String(n).padStart(2, '0');
  for (const m of text.matchAll(new RegExp(`\\b(\\d{1,2}) (${MONTH_RE}) (\\d{4})\\b`, 'g'))) out.push({ written: m[0], iso: `${m[3]}-${pad(MONTH_NAMES.indexOf(m[2]!) + 1)}-${pad(m[1]!)}` });
  for (const m of text.matchAll(/\b(\d{4})-(\d{2})-(\d{2})\b/g)) out.push({ written: m[0], iso: m[0] });
  for (const m of text.matchAll(/\b(\d{1,2})\/(\d{1,2})\/(\d{4})\b/g)) out.push({ written: m[0], iso: `${m[3]}-${pad(m[2]!)}-${pad(m[1]!)}` });
  return out;
}

/** Ages written in a sentence: "8;4", "8 years 4 months", "8 years and 4 months", "8 years", "8-year-old", "aged 8". */
export function agesIn(text: string): { written: string; years: number; months: number | null }[] {
  const out: { written: string; years: number; months: number | null }[] = [];
  let rest = text;
  const take = (re: RegExp, months: boolean) => {
    rest = rest.replace(re, (whole: string, y: string, m?: string) => {
      out.push({ written: whole, years: Number(y), months: months ? Number(m) : null });
      return ' '.repeat(whole.length);
    });
  };
  take(/\b(\d{1,2});(\d{1,2})\b/g, true);
  take(/\b(\d{1,2}) years?,? (?:and )?(\d{1,2}) months?\b/g, true);
  take(/\b(\d{1,2})[- ]years?[- ]old\b/g, false);
  take(/\baged (\d{1,2})\b/g, false);
  take(/\b(\d{1,2}) years? of age\b/g, false);
  return out;
}

/** Every sentence of a section's text the checks read; tables are written from entries and are not read. */
function sentencesOf(section: FilledSection): string[] {
  return paragraphsOf(section).flatMap(splitSentences);
}

const short = (s: string) => (s.length > 70 ? `${s.slice(0, 67)}…` : s);

export function checkReport({ content, template, file, date, settings }: CheckInput): Problem[] {
  const problems: Problem[] = [];
  const at = (s: FilledSection) => ({ sectionId: s.id, sectionTitle: s.title });
  const numbers = traceableNumbers(file, settings, date, template);
  const dob = file.profile.dateOfBirth;

  // The ages a report may give: the client's age on the report date and on
  // every date recorded in the file.
  const fileDates = [date, ...file.facts.map((f) => f.date), ...file.observations.map((o) => o.date), ...file.scores.map((s) => s.date), ...file.copm.flatMap((g) => g.reviews.map((r) => r.date)), ...file.gas.flatMap((g) => g.reviews.map((r) => r.date))].filter((d) => DATE.test(d));
  const ages = fileDates.map((d) => ageAt(dob, d)).filter((a) => a !== null);

  for (const section of content.sections) {
    if (section.kind === 'ot' && !section.text.trim()) {
      problems.push({ id: `empty-ot:${section.id}`, kind: 'empty-ot', blocking: true, confirmable: false, message: `"${section.title}" is for you to write, and it is empty.`, ...at(section) });
    }
    for (const sentence of sentencesOf(section)) {
      if (sentence.includes(MISSING_PREFIX)) {
        problems.push({ id: `placeholder:${section.id}:${sentence}`, kind: 'placeholder', blocking: true, confirmable: false, message: `The client file does not hold something this sentence needs: "${short(sentence)}"`, ...at(section) });
      }
      // Tool names first: their edition numbers are part of the name, not numbers to trace.
      let rest = sentence;
      for (const tool of NAMED_TOOLS) {
        let named = false;
        for (const re of tool.patterns) {
          rest = rest.replace(re, (m) => ((named = true), ' '.repeat(m.length)));
        }
        if (named && !tool.inFile(file)) {
          problems.push({ id: `test-name:${section.id}:${tool.id}:${sentence}`, kind: 'test-name', blocking: true, confirmable: true, message: `${tool.name} is named, but the client file has no ${tool.name} entry: "${short(sentence)}"`, ...at(section) });
        }
      }
      for (const n of new Set(numbersIn(rest))) {
        if (!numbers.has(n)) {
          problems.push({ id: `number:${section.id}:${n}:${sentence}`, kind: 'number', blocking: true, confirmable: true, message: `The number ${n} does not match any entry in the client file: "${short(sentence)}"`, ...at(section) });
        }
      }
      for (const d of datesIn(sentence)) {
        if (d.iso > date) problems.push({ id: `date:${section.id}:${d.iso}:${sentence}`, kind: 'date', blocking: true, confirmable: true, message: `${d.written} is after the report's date: "${short(sentence)}"`, ...at(section) });
        else if (DATE.test(dob) && d.iso < dob) problems.push({ id: `date:${section.id}:${d.iso}:${sentence}`, kind: 'date', blocking: true, confirmable: true, message: `${d.written} is before the client's date of birth: "${short(sentence)}"`, ...at(section) });
      }
      for (const a of agesIn(sentence)) {
        const fits = ages.some((x) => x.years === a.years && (a.months === null || x.months === a.months));
        if (!fits) problems.push({ id: `age:${section.id}:${a.written}:${sentence}`, kind: 'age', blocking: true, confirmable: true, message: `The age ${a.written} does not match the client's age on the report date or on any date in the file: "${short(sentence)}"`, ...at(section) });
      }
      for (const phrase of identityProblems(sentence, file.profile.identityLanguage, file.profile.identityLanguageNote)) {
        const wanted = file.profile.identityLanguage === 'own-words' ? `the words in the client file (${file.profile.identityLanguageNote || 'none recorded'})` : file.profile.identityLanguage.replace('-', ' ') + ' language';
        problems.push({ id: `identity:${section.id}:${phrase}:${sentence}`, kind: 'identity', blocking: true, confirmable: false, message: `"${phrase}" does not follow the client's preference for ${wanted}.`, ...at(section) });
      }
      if (section.familySummary && wordCount(sentence) > FAMILY_SUMMARY_MAX_WORDS) {
        problems.push({ id: `long:${section.id}:${sentence}`, kind: 'long-sentence', blocking: false, confirmable: false, message: `This family summary sentence has ${wordCount(sentence)} words; keep it to ${FAMILY_SUMMARY_MAX_WORDS} or fewer: "${short(sentence)}"`, ...at(section) });
      }
    }
  }

  // Assessment dates after the report's date: the report cannot describe them yet.
  for (const s of file.scores) if (DATE.test(s.date) && s.date > date) problems.push({ id: `date:score:${s.id}`, kind: 'date', blocking: true, confirmable: false, message: `A score entry is dated ${s.date}, after the report's date ${date}.` });
  if (DATE.test(dob) && date < dob) problems.push({ id: 'date:report-before-birth', kind: 'date', blocking: true, confirmable: false, message: "The report's date is before the client's date of birth." });

  const receiver = file.consent.receivers[template.receiver];
  if (receiver?.consent !== 'yes' || !receiver.date) {
    problems.push({
      id: `consent:${template.receiver}`,
      kind: 'consent',
      blocking: true,
      confirmable: false,
      message: `No consent to send to ${receiverLabel(template.receiver)} is recorded. Record it, with its date, in the client's consent register.`,
    });
  }

  const used = usedRefs(content);
  for (const e of entries(file)) {
    if (!used.has(e.ref)) problems.push({ id: `unused:${e.ref}`, kind: 'unused', blocking: false, confirmable: false, message: `Not used in this report: ${short(e.label)}` });
  }
  return problems;
}

/** The entries the report uses: in a sentence still in it, a table row, or ticked beside an OT-written section. */
export function usedRefs(content: ReportContent): Set<string> {
  const used = new Set<string>();
  for (const s of content.sections) {
    if (s.kind === 'text') for (const p of s.paragraphs) for (const x of p) if (x.text.trim()) x.refs.forEach((r) => used.add(r));
    if (s.kind === 'table') for (const r of s.table.rows) r.refs.forEach((x) => used.add(x));
    if (s.kind === 'ot') s.used.forEach((r) => used.add(r));
  }
  return used;
}

/** What stands between the report and sign-off: blocking problems not confirmed, and the OT's sign-off details. */
export function blockers(problems: Problem[], confirmed: string[], settings: Settings): Problem[] {
  const out = problems.filter((p) => p.blocking && !(p.confirmable && confirmed.includes(p.id)));
  const missingDetails = (['name', 'qualification', 'registration'] as const).filter((k) => !settings[k].trim());
  if (missingDetails.length) {
    const words = { name: 'your name', qualification: 'your qualification', registration: 'your registration number' };
    out.push({ id: 'signer', kind: 'signer', blocking: true, confirmable: false, message: `Sign-off needs ${missingDetails.map((k) => words[k]).join(', ')}: add them in Settings.` });
  }
  return out;
}

