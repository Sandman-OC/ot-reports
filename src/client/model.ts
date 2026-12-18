// The client file: everything the OT records about one client, kept as one
// encrypted record of kind 'client'. One record per client keeps a client's
// file whole: a restore or a damaged record moves or loses the file
// together, never half of it.
//
// The app records what the OT types. It never turns a score into a band, a
// recommendation, a diagnosis or support hours.
import { toolById, type Tool } from './tools.ts';

/** The six activity domains of section 24 of the NDIS Act, with the key that tags each. */
export const DOMAINS = [
  { id: 'communication', label: 'Communication', key: '1' },
  { id: 'social', label: 'Social interaction', key: '2' },
  { id: 'learning', label: 'Learning', key: '3' },
  { id: 'mobility', label: 'Mobility', key: '4' },
  { id: 'self-care', label: 'Self-care', key: '5' },
  { id: 'self-management', label: 'Self-management', key: '6' },
] as const;
export type DomainId = (typeof DOMAINS)[number]['id'];

export const SOURCES = [
  { id: 'parent', label: 'Parent', key: 'p' },
  { id: 'teacher', label: 'Teacher', key: 't' },
  { id: 'client', label: 'Client', key: 'c' },
  { id: 'observed', label: 'Observed', key: 'o' },
  { id: 'record', label: 'Record', key: 'r' },
] as const;
export type Source = (typeof SOURCES)[number]['id'];

export const FUNDING = [
  { id: 'ndis', label: 'NDIS' },
  { id: 'medicare', label: 'Medicare' },
  { id: 'school', label: 'School' },
  { id: 'private', label: 'Private' },
  { id: 'injury', label: 'Injury scheme' },
] as const;
export type Funding = (typeof FUNDING)[number]['id'];

export const IDENTITY_LANGUAGE = [
  { id: 'identity-first', label: 'Identity-first (for example, autistic child)' },
  { id: 'person-first', label: 'Person-first (for example, child with autism)' },
  { id: 'own-words', label: "The client's or family's own words" },
] as const;
export type IdentityLanguage = (typeof IDENTITY_LANGUAGE)[number]['id'];

export const RESPONSIBILITY = [
  { id: 'both-parents', label: 'Both parents' },
  { id: 'one-parent', label: 'One parent' },
  { id: 'court-orders', label: 'Court orders' },
  { id: 'out-of-home-care', label: 'Out-of-home care' },
  { id: 'adult', label: 'Not applicable: the client is an adult' },
] as const;
export type Responsibility = (typeof RESPONSIBILITY)[number]['id'];

export const RECEIVERS = [
  { id: 'ndia', label: 'NDIA' },
  { id: 'school', label: 'School' },
  { id: 'doctor', label: 'Doctor' },
  { id: 'family', label: 'Family' },
] as const;
export type ReceiverId = (typeof RECEIVERS)[number]['id'];

export type Answer = '' | 'yes' | 'no';

export interface Profile {
  givenName: string;
  preferredName: string;
  familyName: string;
  /** yyyy-mm-dd */
  dateOfBirth: string;
  pronouns: string;
  identityLanguage: IdentityLanguage;
  /** The words to use, when identityLanguage is own-words. */
  identityLanguageNote: string;
  school: string;
  schoolYear: string;
  funding: Funding[];
  diagnoses: { text: string; reportedBy: string }[];
  referral: { who: string; question: string; date: string };
}

export interface ConsentRegister {
  responsibility: Responsibility | '';
  /** Who holds parental responsibility, and any orders or care arrangement, as recorded. */
  responsibilityNotes: string;
  consentDate: string;
  consentScope: string;
  consentGivenBy: string;
  /** The child's assent. */
  assent: Answer;
  assentDate: string;
  assentNotes: string;
  /** A 15 to 17 year old's own consent. */
  ownConsent: Answer;
  ownConsentDate: string;
  /** The date the client consented in their own right after turning 18. */
  reconsentAt18Date: string;
  supporterRole: '' | 'decision-supporter' | 'nominee';
  supporterName: string;
  supporterNotes: string;
  receivers: Record<ReceiverId, { consent: Answer; date: string; notes: string }>;
}

export interface Fact {
  id: string;
  text: string;
  source: Source;
  date: string;
  setting: string;
  domains: DomainId[];
}

export interface Observation {
  id: string;
  text: string;
  setting: string;
  date: string;
  domain: DomainId | '';
}

/** One line of a tool's results, as the OT types them from the publisher's scoring. Every value is text, kept as typed. */
export interface ScoreRow {
  /** The composite, index or subtest name. */
  name: string;
  standard: string;
  scaled: string;
  t: string;
  percentile: string;
  ciLow: string;
  ciHigh: string;
  /** The confidence level, such as 90 or 95. */
  ciLevel: string;
  /** The publisher's band label, exactly as printed. */
  band: string;
}

export interface ScoreEntry {
  id: string;
  toolId: string;
  date: string;
  rows: ScoreRow[];
}

export interface CopmGoal {
  id: string;
  text: string;
  reviews: { date: string; performance: number; satisfaction: number }[];
}

export type GasLevel = -2 | -1 | 0 | 1 | 2;
export const GAS_LEVELS: readonly GasLevel[] = [-2, -1, 0, 1, 2];

export interface GasGoal {
  id: string;
  kind: 'GAS' | 'GAS-Light';
  text: string;
  /** 1 unless the OT weights goals. */
  weight: number;
  /** The OT's description of each level, keyed '-2' to '2'. */
  levels: Record<string, string>;
  reviews: { date: string; level: GasLevel }[];
}

export interface ClientFile {
  version: 1;
  /** Set on made-up clients, which the app labels as such. */
  madeUp?: true;
  seed?: number;
  profile: Profile;
  consent: ConsentRegister;
  facts: Fact[];
  observations: Observation[];
  scores: ScoreEntry[];
  copm: CopmGoal[];
  gas: GasGoal[];
}

export function emptyConsent(): ConsentRegister {
  const receiver = () => ({ consent: '' as Answer, date: '', notes: '' });
  return {
    responsibility: '',
    responsibilityNotes: '',
    consentDate: '',
    consentScope: '',
    consentGivenBy: '',
    assent: '',
    assentDate: '',
    assentNotes: '',
    ownConsent: '',
    ownConsentDate: '',
    reconsentAt18Date: '',
    supporterRole: '',
    supporterName: '',
    supporterNotes: '',
    receivers: { ndia: receiver(), school: receiver(), doctor: receiver(), family: receiver() },
  };
}

export function newClientFile(givenName: string, familyName: string, dateOfBirth: string): ClientFile {
  return {
    version: 1,
    profile: {
      givenName,
      preferredName: '',
      familyName,
      dateOfBirth,
      pronouns: '',
      identityLanguage: 'identity-first',
      identityLanguageNote: '',
      school: '',
      schoolYear: '',
      funding: [],
      diagnoses: [],
      referral: { who: '', question: '', date: '' },
    },
    consent: emptyConsent(),
    facts: [],
    observations: [],
    scores: [],
    copm: [],
    gas: [],
  };
}

export const emptyScoreRow = (name = ''): ScoreRow => ({ name, standard: '', scaled: '', t: '', percentile: '', ciLow: '', ciHigh: '', ciLevel: '', band: '' });

export const fullName = (p: Profile) => `${p.givenName} ${p.familyName}`.trim();

const DATE = /^(\d{4})-(\d{2})-(\d{2})$/;

/** Age in completed years and months on a date, or null when either date is missing or the date is before birth. */
export function ageAt(dateOfBirth: string, on: string): { years: number; months: number } | null {
  const b = DATE.exec(dateOfBirth);
  const d = DATE.exec(on);
  if (!b || !d) return null;
  let months = (Number(d[1]) - Number(b[1])) * 12 + (Number(d[2]) - Number(b[2]));
  if (Number(d[3]) < Number(b[3])) months--;
  if (months < 0) return null;
  return { years: Math.floor(months / 12), months: months % 12 };
}

/** Age written the way test manuals write it: years;months. */
export function formatAge(age: { years: number; months: number } | null): string {
  return age ? `${age.years};${age.months}` : '';
}

const monthsToAge = (m: number) => `${Math.floor(m / 12)};${m % 12}`;

/** A warning when the client's age on an assessment date is outside the tool's age range; null when inside or unknown. */
export function ageWarning(tool: Tool | undefined, dateOfBirth: string, date: string): string | null {
  const age = ageAt(dateOfBirth, date);
  if (!tool || !age) return null;
  const months = age.years * 12 + age.months;
  if (months >= tool.minMonths && (tool.maxMonths === null || months <= tool.maxMonths)) return null;
  const range = tool.maxMonths === null ? `${monthsToAge(tool.minMonths)} and up` : `${monthsToAge(tool.minMonths)} to ${monthsToAge(tool.maxMonths)}`;
  return `Age ${formatAge(age)} on ${date} is outside the ${tool.name} age range (${range}).`;
}

/** Every date the client was assessed on (scores and observations), oldest first, with their age then. */
export function assessmentAges(file: ClientFile): { date: string; age: string }[] {
  const dates = new Set([...file.scores.map((s) => s.date), ...file.observations.map((o) => o.date)].filter((d) => DATE.test(d)));
  return [...dates].sort().map((date) => ({ date, age: formatAge(ageAt(file.profile.dateOfBirth, date)) }));
}

/**
 * Splits a pasted list into one fact per line: bullets and numbering are
 * dropped, as are blank lines. A fact is never split inside a line, since a
 * sentence may hold its own full stops.
 */
export function splitPastedList(text: string): string[] {
  return text
    .split(/\r?\n/)
    // A hyphen, asterisk or number counts as a bullet only before a space, so
    // "-2 on GAS" and "3.5 hours" keep their numbers; Word's bullet signs
    // often arrive with no space after them.
    .map((line) => line.replace(/^\s*(?:[•‣◦·▪]\s*|[-*–—]\s+|\(?\d{1,3}[.)]\s+)/, '').trim())
    .filter((line) => line.length > 0);
}

/** A goal's COPM change from its first rating to its latest; null with fewer than two ratings. */
export function copmChange(goal: CopmGoal): { performance: number; satisfaction: number } | null {
  const reviews = [...goal.reviews].sort((a, b) => a.date.localeCompare(b.date));
  if (reviews.length < 2) return null;
  const first = reviews[0]!;
  const last = reviews.at(-1)!;
  return { performance: last.performance - first.performance, satisfaction: last.satisfaction - first.satisfaction };
}

/** The correlation between goal scores the GAS T-score formula assumes (Kiresuk and Sherman). */
export const GAS_RHO = 0.3;

/**
 * The GAS T-score for the goals rated on one date (Kiresuk and Sherman):
 * 50 + 10·Σwx / √((1 − ρ)·Σw² + ρ·(Σw)²), with ρ = 0.3. Null when no goal
 * was rated on that date.
 */
export function gasTScore(goals: GasGoal[], date: string): number | null {
  let wx = 0;
  let w2 = 0;
  let w = 0;
  for (const g of goals) {
    const review = g.reviews.find((r) => r.date === date);
    if (!review) continue;
    const weight = g.weight > 0 ? g.weight : 1;
    wx += weight * review.level;
    w2 += weight * weight;
    w += weight;
  }
  if (w === 0) return null;
  return 50 + (10 * wx) / Math.sqrt((1 - GAS_RHO) * w2 + GAS_RHO * w * w);
}

/** Every date any GAS goal was rated on, oldest first, with the T-score for that date. */
export function gasTScores(goals: GasGoal[]): { date: string; t: number; goals: number }[] {
  const dates = [...new Set(goals.flatMap((g) => g.reviews.map((r) => r.date)))].sort();
  return dates.map((date) => ({ date, t: gasTScore(goals, date)!, goals: goals.filter((g) => g.reviews.some((r) => r.date === date)).length }));
}

/** What the consent register is missing for this client on `today`, in the OT's words to act on. */
export function consentNotices(file: ClientFile, today: string): string[] {
  const c = file.consent;
  const age = ageAt(file.profile.dateOfBirth, today);
  const out: string[] = [];
  if (!c.consentDate) out.push('No consent date is recorded.');
  if (age && age.years < 18 && !c.responsibility) out.push('Record who holds parental responsibility.');
  if (age && age.years < 18 && c.assent === '') out.push("Record the child's assent.");
  if (age && age.years >= 15 && age.years <= 17 && c.ownConsent === '') out.push('The client is 15 to 17: record their own consent.');
  if (age && age.years >= 18) {
    const [by, bm, bd] = file.profile.dateOfBirth.split('-');
    const eighteenth = `${Number(by) + 18}-${bm}-${bd}`;
    if (!c.reconsentAt18Date || c.reconsentAt18Date < eighteenth) out.push(`The client turned 18 on ${eighteenth}: record their own consent since then.`);
  }
  return out;
}

const NUMBER = /^[<>]?\s?\d+(\.\d+)?$/;

/** Typing mistakes in a score row: values that are not numbers, a percentile over 100, or a confidence interval upside down. */
export function scoreRowProblems(row: ScoreRow): string[] {
  const out: string[] = [];
  const fields: [keyof ScoreRow, string][] = [
    ['standard', 'Standard score'],
    ['scaled', 'Scaled score'],
    ['t', 'T-score'],
    ['percentile', 'Percentile'],
    ['ciLow', 'Confidence interval low'],
    ['ciHigh', 'Confidence interval high'],
    ['ciLevel', 'Confidence level'],
  ];
  for (const [key, label] of fields) if (row[key].trim() && !NUMBER.test(row[key].trim())) out.push(`${label} "${row[key]}" is not a number.`);
  const pct = parseFloat(row.percentile.replace(/^[<>]\s?/, ''));
  if (NUMBER.test(row.percentile.trim()) && pct > 100) out.push('A percentile cannot be over 100.');
  const lo = parseFloat(row.ciLow);
  const hi = parseFloat(row.ciHigh);
  if (Number.isFinite(lo) && Number.isFinite(hi) && lo > hi) out.push('The confidence interval runs from high to low.');
  return out;
}

export const toolFor = (entry: ScoreEntry) => toolById(entry.toolId);
