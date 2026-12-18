// A report template: a list of sections, each of one kind. The OT's
// templates are records of kind 'template' in the encrypted store; the app's
// code holds only the built-in templates (library.ts), the short starter
// (starter.ts) and the default phrase bank (phrases.ts), all in the
// project's own words.
import type { DomainId, ReceiverId, Source } from '../client/model.ts';
import type { ReportType } from '../timelog/timelog.ts';
import type { PhraseBank } from './phrases.ts';

export const TEMPLATE_KIND = 'template';
export const TEMPLATE_ID_PREFIX = 'template:';

/** What a phrase section writes a sentence for, one sentence per entry. */
export const PHRASE_SOURCES = [
  { id: 'diagnoses', label: 'Diagnoses as reported' },
  { id: 'facts', label: 'Intake facts' },
  { id: 'observations', label: 'Observations' },
  { id: 'tools', label: 'Assessment tools used (a description of each)' },
  { id: 'scores', label: 'Scores' },
  { id: 'copm', label: 'COPM goals' },
  { id: 'gas', label: 'GAS goals' },
] as const;
export type PhraseSource = (typeof PHRASE_SOURCES)[number]['id'];

export const TABLE_KINDS = [
  { id: 'scores', label: 'Scores' },
  { id: 'goals', label: 'Goals' },
] as const;
export type TableKind = (typeof TABLE_KINDS)[number]['id'];

/** The client-file entries an OT-written section can show beside it. */
export const ENTRY_KINDS = [
  { id: 'facts', label: 'Intake facts' },
  { id: 'observations', label: 'Observations' },
  { id: 'scores', label: 'Scores' },
  { id: 'goals', label: 'Goals' },
] as const;
export type EntryKind = (typeof ENTRY_KINDS)[number]['id'];

export const SECTION_KINDS = [
  { id: 'fixed', label: 'Fixed text' },
  { id: 'phrases', label: 'Sentences from the client file' },
  { id: 'table', label: 'Table' },
  { id: 'ot', label: 'Written by the OT' },
] as const;
export type SectionKind = (typeof SECTION_KINDS)[number]['id'];

interface SectionBase {
  id: string;
  title: string;
  /** The family summary: its sentences over 25 words are flagged before export. */
  familySummary?: boolean;
}

/** Text the template writes, with {placeholders} filled from the client file. */
export interface FixedSection extends SectionBase {
  kind: 'fixed';
  text: string;
}

/** One sentence per client-file entry, from the phrase bank. Empty filters take every entry. */
export interface PhraseSection extends SectionBase {
  kind: 'phrases';
  source: PhraseSource;
  /** Facts only: which sources. */
  sources: Source[];
  /** Facts and observations only: which NDIS domains. */
  domains: DomainId[];
}

export interface TableSection extends SectionBase {
  kind: 'table';
  table: TableKind;
}

/** A section the OT writes, shown empty beside the client-file entries relevant to it. */
export interface OtSection extends SectionBase {
  kind: 'ot';
  /** What the OT is asked to write, shown above the empty box. */
  prompt: string;
  /** Which entries to show beside it. */
  show: EntryKind[];
  /** Facts and observations shown: those in these domains, or every one when empty. */
  domains: DomainId[];
}

export type Section = FixedSection | PhraseSection | TableSection | OtSection;

export interface Letterhead {
  /** The practice's lines at the top of each page: name, address, phone. */
  lines: string;
  /** Whether the logo from Settings goes beside them. */
  logo: boolean;
}

export interface Template {
  version: 1;
  name: string;
  reportType: ReportType;
  /** Who the report goes to; consent for this receiver is checked before export. */
  receiver: ReceiverId;
  letterhead: Letterhead;
  phrases: PhraseBank;
  sections: Section[];
}

export const newSectionId = () => `s_${crypto.randomUUID().slice(0, 8)}`;

/** A new section of a kind, with nothing in it yet. */
export function blankSection(kind: SectionKind): Section {
  const id = newSectionId();
  switch (kind) {
    case 'fixed':
      return { id, kind, title: 'New section', text: '' };
    case 'phrases':
      return { id, kind, title: 'New section', source: 'facts', sources: [], domains: [] };
    case 'table':
      return { id, kind, title: 'New table', table: 'scores' };
    case 'ot':
      return { id, kind, title: 'New section', prompt: '', show: ['facts', 'observations'], domains: [] };
  }
}

/** Moves the section at `from` by one place up (-1) or down (+1); out of range leaves the list as it is. */
export function moveSection(sections: Section[], from: number, by: -1 | 1): Section[] {
  const to = from + by;
  if (from < 0 || from >= sections.length || to < 0 || to >= sections.length) return sections;
  const next = [...sections];
  [next[from], next[to]] = [next[to]!, next[from]!];
  return next;
}
