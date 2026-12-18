// A report: a template filled from one client's file, which the OT edits,
// checks and signs. A report is one encrypted record of kind 'report' whose
// id starts with its client's id, so it is deleted and backed up with the
// client. It keeps a copy of the template it was made from, so later edits to
// the template do not change it.
import { ageAt, assessmentAges, copmChange, DOMAINS, FUNDING, gasTScores, RECEIVERS, SOURCES, type ClientFile, type DomainId, type ReceiverId, type ScoreRow } from '../client/model.ts';
import { toolById } from '../client/tools.ts';
import { reportTypeLabel, type ReportType } from '../timelog/timelog.ts';
import type { Settings } from '../ui/records.ts';
import { fillPattern, patternFor, withStop, type PhraseBank, type PhraseKey } from './phrases.ts';
import type { EntryKind, FixedSection, OtSection, PhraseSection, Section, TableSection, Template } from './template.ts';
import { ageWords, longDate, splitSentences } from './text.ts';

export const REPORT_KIND = 'report';

export const reportId = (clientId: string) => `${clientId}:report:${crypto.randomUUID()}`;

/** One sentence of a filled section. `generated` is what the template wrote; the OT's edit replaces `text`. An empty text is a sentence the OT took out. */
export interface Sentence {
  key: string;
  text: string;
  generated: string;
  /** The client-file entries it was written from. */
  refs: string[];
}

export interface FilledTable {
  head: string[];
  rows: { cells: string[]; refs: string[] }[];
}

interface FilledBase {
  id: string;
  title: string;
  familySummary: boolean;
}

export type FilledSection =
  | (FilledBase & { kind: 'text'; paragraphs: Sentence[][] })
  | (FilledBase & { kind: 'table'; table: FilledTable })
  | (FilledBase & { kind: 'ot'; prompt: string; show: EntryKind[]; domains: DomainId[]; text: string; used: string[] });

export interface ReportContent {
  sections: FilledSection[];
  /** Check results the OT confirmed as their own (checks.ts, Problem.id). */
  confirmed: string[];
}

export interface Signer {
  name: string;
  qualification: string;
  registration: string;
}

/** A signed, locked version of a report. */
export interface SignedVersion {
  number: number;
  /** The report's date. */
  date: string;
  /** The day the OT signed it. */
  signedOn: string;
  signer: Signer;
  content: ReportContent;
}

export interface Report {
  version: 1;
  clientId: string;
  template: Template;
  /** The report's date, yyyy-mm-dd. */
  date: string;
  /** This report's entry in the time log. */
  timeEntryId: string | null;
  /** The version being written; null once the latest is signed. */
  draft: ReportContent | null;
  signed: SignedVersion[];
}

export interface FillContext {
  /** The report's date. */
  date: string;
  settings: Settings;
}

export const MISSING_PREFIX = '[not recorded: ';
const missing = (what: string) => `${MISSING_PREFIX}${what}]`;

/** A client-file entry a report can use, with the reference sentences carry. */
export interface Entry {
  ref: string;
  kind: EntryKind | 'diagnoses';
  label: string;
  domains: DomainId[];
}

const domainLabel = (id: string) => DOMAINS.find((d) => d.id === id)?.label ?? '';
const sourceLabel = (id: string) => SOURCES.find((s) => s.id === id)?.label ?? id;
const signedNumber = (n: number) => (n > 0 ? `+${n}` : String(n));
const scoreValue = (row: ScoreRow) => row.standard || row.scaled || row.t || row.percentile || row.band;

/** Every entry in a client's file a report can use, in the file's order. */
export function entries(file: ClientFile): Entry[] {
  const out: Entry[] = [];
  file.profile.diagnoses.forEach((d, i) => d.text.trim() && out.push({ ref: `diagnosis:${i}`, kind: 'diagnoses', label: `Diagnosis: ${d.text}`, domains: [] }));
  for (const f of file.facts) out.push({ ref: `fact:${f.id}`, kind: 'facts', label: `${sourceLabel(f.source)}: ${f.text}`, domains: f.domains });
  for (const o of file.observations) out.push({ ref: `obs:${o.id}`, kind: 'observations', label: `Observed: ${o.text}`, domains: o.domain ? [o.domain] : [] });
  for (const s of file.scores) {
    const tool = toolById(s.toolId)?.name ?? s.toolId;
    s.rows.forEach((row, i) => scoreValue(row) && out.push({ ref: `score:${s.id}:${i}`, kind: 'scores', label: `${tool} ${row.name || 'score'}: ${scoreValue(row)} (${s.date})`, domains: [] }));
  }
  for (const g of file.copm) out.push({ ref: `copm:${g.id}`, kind: 'goals', label: `COPM goal: ${g.text}`, domains: [] });
  for (const g of file.gas) out.push({ ref: `gas:${g.id}`, kind: 'goals', label: `${g.kind} goal: ${g.text}`, domains: [] });
  return out;
}

/** The placeholders fixed text can use, with what each is called when it has no value. */
export const PLACEHOLDERS = [
  { id: 'client.name', label: 'Full name' },
  { id: 'client.givenName', label: 'Given name' },
  { id: 'client.preferredName', label: 'Preferred name (or given name)' },
  { id: 'client.familyName', label: 'Family name' },
  { id: 'client.dateOfBirth', label: 'Date of birth' },
  { id: 'client.age', label: 'Age on the report date' },
  { id: 'client.pronouns', label: 'Pronouns' },
  { id: 'client.school', label: 'School' },
  { id: 'client.schoolYear', label: 'School year' },
  { id: 'client.diagnoses', label: 'Diagnoses as reported' },
  { id: 'client.funding', label: 'Funding' },
  { id: 'referral.who', label: 'Referred by' },
  { id: 'referral.question', label: 'Referral question' },
  { id: 'referral.date', label: 'Referral date' },
  { id: 'consent.date', label: 'Consent date' },
  { id: 'consent.givenBy', label: 'Consent given by' },
  { id: 'consent.receiverDate', label: "Date of consent to send to this report's receiver" },
  { id: 'assessment.dates', label: 'Assessment dates (scores and observations)' },
  { id: 'report.date', label: 'Report date' },
  { id: 'report.type', label: 'Report type' },
  { id: 'report.receiver', label: 'Receiver' },
  { id: 'report.purpose', label: "Who the report is for, from the phrase bank's receiver sentence" },
  { id: 'ot.name', label: 'Your name' },
  { id: 'ot.qualification', label: 'Your qualification' },
  { id: 'ot.registration', label: 'Your registration number' },
  { id: 'practice.name', label: 'Practice name' },
] as const;

export const receiverLabel = (id: ReceiverId) => RECEIVERS.find((r) => r.id === id)?.label ?? id;

/** The value of every placeholder for one client and report; empty when the file does not hold it. */
export function placeholderValues(file: ClientFile, template: Pick<Template, 'reportType' | 'receiver'> & { phrases?: Partial<PhraseBank> }, ctx: FillContext): Record<string, string> {
  const p = file.profile;
  const name = p.preferredName || p.givenName;
  const receiver = receiverLabel(template.receiver);
  return {
    'client.name': `${p.givenName} ${p.familyName}`.trim(),
    'client.givenName': p.givenName,
    'client.preferredName': p.preferredName || p.givenName,
    'client.familyName': p.familyName,
    'client.dateOfBirth': longDate(p.dateOfBirth),
    'client.age': ageWords(ageAt(p.dateOfBirth, ctx.date)),
    'client.pronouns': p.pronouns,
    'client.school': p.school,
    'client.schoolYear': p.schoolYear,
    'client.diagnoses': p.diagnoses
      .filter((d) => d.text.trim())
      .map((d) => (d.reportedBy ? `${d.text} (as reported by ${d.reportedBy})` : d.text))
      .join('; '),
    'client.funding': p.funding.map((f) => FUNDING.find((x) => x.id === f)?.label ?? f).join(', '),
    'referral.who': p.referral.who,
    'referral.question': p.referral.question,
    'referral.date': longDate(p.referral.date),
    'consent.date': longDate(file.consent.consentDate),
    'consent.givenBy': file.consent.consentGivenBy,
    'consent.receiverDate': file.consent.receivers[template.receiver]?.consent === 'yes' ? longDate(file.consent.receivers[template.receiver].date) : '',
    'assessment.dates': listWords(assessmentAges(file).filter((a) => a.date <= ctx.date).map((a) => longDate(a.date))),
    'report.date': longDate(ctx.date),
    'report.type': reportTypeLabel(template.reportType),
    'report.receiver': receiver,
    'report.purpose': fillPattern(patternFor(template.phrases ?? {}, `receiver.${template.receiver}`), { name, receiver }, () => ''),
    'ot.name': ctx.settings.name,
    'ot.qualification': ctx.settings.qualification,
    'ot.registration': ctx.settings.registration,
    'practice.name': ctx.settings.practice,
  };
}

const placeholderLabel = (id: string) => PLACEHOLDERS.find((p) => p.id === id)?.label ?? id;

function fillFixed(section: FixedSection, values: Record<string, string>): Sentence[][] {
  const filled = fillPattern(section.text, values, (name) => missing(placeholderLabel(name)));
  return filled
    .split(/\r?\n/)
    .filter((line) => line.trim())
    .map((line, p) => splitSentences(line).map((text, s) => ({ key: `${section.id}:${p}.${s}`, text, generated: text, refs: [] })));
}

function phrase(bank: PhraseBank, key: PhraseKey, values: Record<string, string>): string {
  return fillPattern(patternFor(bank, key), values, (name) => missing(name));
}

/** The sentences a phrase section writes: one per entry, each its own paragraph-free line in one paragraph. */
function fillPhrases(section: PhraseSection, file: ClientFile, bank: PhraseBank): Sentence[][] {
  const name = file.profile.preferredName || file.profile.givenName;
  const out: Sentence[] = [];
  const add = (ref: string, text: string) => out.push({ key: `${section.id}:${ref}`, text, generated: text, refs: [ref] });
  const inDomains = (domains: DomainId[]) => section.domains.length === 0 || domains.some((d) => section.domains.includes(d));
  switch (section.source) {
    case 'diagnoses':
      file.profile.diagnoses.forEach((d, i) => d.text.trim() && add(`diagnosis:${i}`, phrase(bank, 'diagnosis', { diagnosis: d.text, reportedBy: d.reportedBy, name })));
      break;
    case 'facts':
      for (const f of file.facts) {
        if (section.sources.length && !section.sources.includes(f.source)) continue;
        if (!inDomains(f.domains)) continue;
        add(`fact:${f.id}`, phrase(bank, `fact.${f.source}`, { text: withStop(f.text), date: longDate(f.date), setting: f.setting, name }));
      }
      break;
    case 'observations':
      for (const o of file.observations) {
        if (!inDomains(o.domain ? [o.domain] : [])) continue;
        add(`obs:${o.id}`, phrase(bank, 'observation', { text: withStop(o.text), date: longDate(o.date), setting: o.setting, domain: domainLabel(o.domain), name }));
      }
      break;
    case 'scores':
      for (const s of file.scores) {
        const tool = toolById(s.toolId)?.name ?? s.toolId;
        s.rows.forEach((row, i) => {
          // Which pattern is picked depends on which kind of score was typed, never on its value.
          const key: PhraseKey | null = row.standard ? 'score.standard' : row.scaled ? 'score.scaled' : row.t ? 'score.t' : row.percentile ? 'score.percentile' : row.band ? 'score.band' : null;
          if (!key) return;
          add(
            `score:${s.id}:${i}`,
            phrase(bank, key, {
              tool,
              row: row.name || 'total',
              date: longDate(s.date),
              age: ageWords(ageAt(file.profile.dateOfBirth, s.date)),
              standard: row.standard,
              scaled: row.scaled,
              t: row.t,
              percentile: row.percentile,
              ciLow: row.ciLow,
              ciHigh: row.ciHigh,
              ciLevel: row.ciLevel,
              band: row.band,
              name,
            }),
          );
        });
      }
      break;
    case 'tools': {
      // One description per tool, in the order the file first records it, with every date it was given.
      const dates = new Map<string, string[]>();
      for (const s of file.scores) dates.set(s.toolId, [...(dates.get(s.toolId) ?? []), s.date]);
      for (const [toolId, on] of dates) {
        const tool = toolById(toolId);
        if (!tool) continue;
        const text = phrase(bank, `tool.${toolId}`, { tool: tool.name, date: listWords([...new Set(on)].sort().map(longDate)), name });
        out.push({ key: `${section.id}:tool:${toolId}`, text, generated: text, refs: [] });
      }
      break;
    }
    case 'copm':
      for (const g of file.copm) {
        const reviews = [...g.reviews].sort((a, b) => a.date.localeCompare(b.date));
        const last = reviews.at(-1);
        const change = copmChange(g);
        add(
          `copm:${g.id}`,
          phrase(bank, 'copm', {
            goal: withStop(g.text),
            date: last ? longDate(last.date) : '',
            performance: last ? String(last.performance) : '',
            satisfaction: last ? String(last.satisfaction) : '',
            firstDate: change ? longDate(reviews[0]!.date) : '',
            performanceChange: change ? signedNumber(change.performance) : '',
            satisfactionChange: change ? signedNumber(change.satisfaction) : '',
            name,
          }),
        );
      }
      break;
    case 'gas':
      for (const g of file.gas) {
        const last = [...g.reviews].sort((a, b) => a.date.localeCompare(b.date)).at(-1);
        add(
          `gas:${g.id}`,
          phrase(bank, 'gas', {
            goal: withStop(g.text),
            kind: g.kind,
            date: last ? longDate(last.date) : '',
            level: last ? signedNumber(last.level) : '',
            levelText: last ? (g.levels[String(last.level)] ?? '') : '',
            name,
          }),
        );
      }
      break;
  }
  return out.length ? [out] : [];
}

/** "a", "a and b", "a, b and c". */
export function listWords(items: string[]): string {
  return items.length < 2 ? (items[0] ?? '') : `${items.slice(0, -1).join(', ')} and ${items.at(-1)}`;
}

const ci = (row: ScoreRow) => (row.ciLow && row.ciHigh ? `${row.ciLow} to ${row.ciHigh}${row.ciLevel ? ` (${row.ciLevel}%)` : ''}` : '');

function fillTable(section: TableSection, file: ClientFile): FilledTable {
  if (section.table === 'scores') {
    const rows: FilledTable['rows'] = [];
    for (const s of file.scores) {
      const tool = toolById(s.toolId)?.name ?? s.toolId;
      const age = ageWords(ageAt(file.profile.dateOfBirth, s.date));
      s.rows.forEach((row, i) => {
        if (!scoreValue(row)) return;
        rows.push({ cells: [tool, longDate(s.date), age, row.name || 'Total', row.standard, row.scaled, row.t, row.percentile, ci(row), row.band], refs: [`score:${s.id}:${i}`] });
      });
    }
    return { head: ['Assessment', 'Date', 'Age', 'Score', 'Standard', 'Scaled', 'T', 'Percentile', 'Confidence interval', "Publisher's label"], rows };
  }
  const rows: FilledTable['rows'] = [];
  for (const g of file.copm) {
    const reviews = [...g.reviews].sort((a, b) => a.date.localeCompare(b.date));
    const rating = (r: (typeof reviews)[number] | undefined) => (r ? `Performance ${r.performance}, satisfaction ${r.satisfaction} (${longDate(r.date)})` : '');
    const change = copmChange(g);
    rows.push({
      cells: [g.text, 'COPM', rating(reviews[0]), reviews.length > 1 ? rating(reviews.at(-1)) : '', change ? `Performance ${signedNumber(change.performance)}, satisfaction ${signedNumber(change.satisfaction)}` : ''],
      refs: [`copm:${g.id}`],
    });
  }
  for (const g of file.gas) {
    const reviews = [...g.reviews].sort((a, b) => a.date.localeCompare(b.date));
    const rating = (r: (typeof reviews)[number] | undefined) => (r ? `Level ${signedNumber(r.level)} (${longDate(r.date)})` : '');
    const first = reviews[0];
    const last = reviews.at(-1);
    rows.push({ cells: [g.text, g.kind, rating(first), reviews.length > 1 ? rating(last) : '', first && last && reviews.length > 1 ? signedNumber(last.level - first.level) : ''], refs: [`gas:${g.id}`] });
  }
  const ts = gasTScores(file.gas);
  if (ts.length) {
    const t = (x: (typeof ts)[number]) => `${x.t.toFixed(1)} (${longDate(x.date)})`;
    const first = ts[0]!;
    const last = ts.at(-1)!;
    rows.push({
      cells: ['All GAS goals', 'GAS T-score', t(first), ts.length > 1 ? t(last) : '', ts.length > 1 ? signedNumber(Number((last.t - first.t).toFixed(1))) : ''],
      refs: file.gas.map((g) => `gas:${g.id}`),
    });
  }
  return { head: ['Goal', 'Measure', 'First rating', 'Latest rating', 'Change'], rows };
}

function fillSection(section: Section, file: ClientFile, template: Template, values: Record<string, string>): FilledSection {
  const base = { id: section.id, title: section.title, familySummary: !!section.familySummary };
  switch (section.kind) {
    case 'fixed':
      return { ...base, kind: 'text', paragraphs: fillFixed(section, values) };
    case 'phrases':
      return { ...base, kind: 'text', paragraphs: fillPhrases(section, file, template.phrases) };
    case 'table':
      return { ...base, kind: 'table', table: fillTable(section, file) };
    case 'ot':
      return { ...base, kind: 'ot', prompt: section.prompt, show: section.show, domains: section.domains, text: '', used: [] };
  }
}

/** Fills every section of a template from a client's file. OT-written sections start empty. */
export function fillReport(template: Template, file: ClientFile, ctx: FillContext): ReportContent {
  const values = placeholderValues(file, template, ctx);
  return { sections: template.sections.map((s) => fillSection(s, file, template, values)), confirmed: [] };
}

/**
 * Fills the template again from the client file as it is now, keeping the
 * OT's work: a sentence the OT edited or took out keeps their text when the
 * template writes a sentence with the same key, and OT-written sections keep
 * their text and ticks.
 */
export function refillReport(current: ReportContent, template: Template, file: ClientFile, ctx: FillContext): ReportContent {
  const fresh = fillReport(template, file, ctx);
  const edited = new Map<string, string>();
  const ot = new Map<string, Extract<FilledSection, { kind: 'ot' }>>();
  for (const s of current.sections) {
    if (s.kind === 'text') for (const p of s.paragraphs) for (const x of p) if (x.text !== x.generated) edited.set(x.key, x.text);
    if (s.kind === 'ot') ot.set(s.id, s);
  }
  return {
    confirmed: current.confirmed,
    sections: fresh.sections.map((s) => {
      if (s.kind === 'text') return { ...s, paragraphs: s.paragraphs.map((p) => p.map((x) => (edited.has(x.key) ? { ...x, text: edited.get(x.key)! } : x))) };
      if (s.kind === 'ot') {
        const was = ot.get(s.id);
        return was ? { ...s, text: was.text, used: was.used } : s;
      }
      return s;
    }),
  };
}

export const isEdited = (s: Sentence) => s.text !== s.generated;

/** A section's text as paragraphs of plain text, as the reader sees it: taken-out sentences left out. */
export function paragraphsOf(section: FilledSection): string[] {
  if (section.kind === 'text') return section.paragraphs.map((p) => p.map((s) => s.text.trim()).filter(Boolean).join(' ')).filter(Boolean);
  if (section.kind === 'ot')
    return section.text
      .split(/\r?\n/)
      .map((l) => l.trim())
      .filter(Boolean);
  return [];
}

/** The section in the template a filled section came from. */
export function templateSection(template: Template, id: string): Section | undefined {
  return template.sections.find((s) => s.id === id);
}

/** The entries shown beside an OT-written section. */
export function relevantEntries(section: Pick<OtSection, 'show' | 'domains'>, all: Entry[]): Entry[] {
  return all.filter((e) => {
    if (e.kind === 'diagnoses') return false;
    if (!section.show.includes(e.kind)) return false;
    if ((e.kind === 'facts' || e.kind === 'observations') && section.domains.length) return e.domains.some((d) => section.domains.includes(d));
    return true;
  });
}

/** The latest version: the draft while there is one, else the last signed version. */
export function currentContent(report: Report): ReportContent {
  return report.draft ?? report.signed.at(-1)!.content;
}

/** Starts a new draft from the last signed version; the signed one stays as it was. */
export function newVersion(report: Report): Report {
  if (report.draft) return report;
  const last = report.signed.at(-1)!;
  return { ...report, draft: structuredClone(last.content) };
}

export function reportTitle(report: Pick<Report, 'template'>): string {
  return reportTypeLabel(report.template.reportType as ReportType);
}
