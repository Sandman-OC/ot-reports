// The time log (docs/PLAN.md, piece 4): how long reports take to write, the
// usual way and with the app, so the OT can measure the research's estimated
// saving against their own baseline. An entry holds a report type, a date and
// minutes, and nothing else: no client, report or free text, so the log and
// its CSV can be shared without client details.
import type { PlainRecord, Vault } from '../vault/vault.ts';

export const TIME_KIND = 'time';
export const TIME_ID_PREFIX = 'timelog:';

/** The report types chosen for release 1 (docs/PLAN.md, Decisions). */
export const REPORT_TYPES = [
  { id: 'paed', label: 'Paediatric initial assessment' },
  { id: 'ndis-progress', label: 'NDIS progress or plan reassessment' },
  { id: 'school', label: 'School, NCCD or handwriting' },
  { id: 'fca', label: 'NDIS functional capacity assessment' },
  { id: 'at', label: 'NDIA assistive technology or home modification form' },
  { id: 'medicare', label: 'Medicare item 82010 letter' },
] as const;

export type ReportType = (typeof REPORT_TYPES)[number]['id'];

export function reportTypeLabel(id: ReportType): string {
  return REPORT_TYPES.find((t) => t.id === id)!.label;
}

export function isReportType(v: unknown): v is ReportType {
  return REPORT_TYPES.some((t) => t.id === v);
}

/** The research's estimate of the saving once practised: an inference, not a measurement. */
export const ESTIMATE = { lowPercent: 10, highPercent: 25 };

/** A pause in editing longer than this counts as time away, not writing. */
export const IDLE_GAP_MS = 2 * 60_000;

/** A report written the usual way, typed in by the OT. */
export interface UsualEntry {
  way: 'usual';
  reportType: ReportType;
  /** The day it was written, YYYY-MM-DD. */
  date: string;
  minutes: number;
}

/** A report written in the app: its editing time, recorded as the OT writes. */
export interface AppEntry {
  way: 'app';
  reportType: ReportType;
  date: string;
  /** Active editing time the app recorded, in milliseconds. */
  activeMs: number;
  /** The OT's own figure, which replaces the recorded one; null keeps the recorded one. */
  correctedMinutes: number | null;
}

export type TimeEntry = UsualEntry | AppEntry;

export function recordedMinutes(e: AppEntry): number {
  return Math.round(e.activeMs / 60_000);
}

/** The minutes an entry counts for: the OT's correction where there is one. */
export function minutesOf(e: TimeEntry): number {
  if (e.way === 'usual') return e.minutes;
  return e.correctedMinutes ?? recordedMinutes(e);
}

/**
 * Adds up editing time from the moments the OT edits. The time between two
 * edits counts when it is 2 minutes or less; a longer gap is time away from
 * the report (a phone call, a session) and counts for nothing.
 */
export class ActiveTime {
  #last: number | null = null;
  #pending = 0;

  edit(now: number): void {
    if (this.#last !== null) {
      const gap = now - this.#last;
      if (gap > 0 && gap <= IDLE_GAP_MS) this.#pending += gap;
    }
    this.#last = Math.max(now, this.#last ?? now);
  }

  /** The time counted since the last take, which is then cleared. */
  take(): number {
    const ms = this.#pending;
    this.#pending = 0;
    return ms;
  }
}

/** Whole minutes from 0 to 24 hours: anything else is a typing slip. */
export function validMinutes(n: number): boolean {
  return Number.isInteger(n) && n >= 0 && n <= 24 * 60;
}

const DATE = /^\d{4}-\d{2}-\d{2}$/;

export function validEntry(v: unknown): v is TimeEntry {
  if (!v || typeof v !== 'object') return false;
  const e = v as Record<string, unknown>;
  if (!isReportType(e.reportType) || typeof e.date !== 'string' || !DATE.test(e.date)) return false;
  if (e.way === 'usual') return typeof e.minutes === 'number' && validMinutes(e.minutes);
  if (e.way === 'app') return typeof e.activeMs === 'number' && e.activeMs >= 0 && (e.correctedMinutes === null || (typeof e.correctedMinutes === 'number' && validMinutes(e.correctedMinutes)));
  return false;
}

/** The time log's records among all the store's records, newest date first. */
export function timeEntries(records: PlainRecord[]): PlainRecord<TimeEntry>[] {
  return (records.filter((r) => r.kind === TIME_KIND && validEntry(r.value)) as PlainRecord<TimeEntry>[]).sort(
    (a, b) => b.value.date.localeCompare(a.value.date) || b.createdAt - a.createdAt,
  );
}

function newId(): string {
  return `${TIME_ID_PREFIX}${crypto.randomUUID()}`;
}

export async function addUsual(vault: Vault, entry: Omit<UsualEntry, 'way'>): Promise<PlainRecord<UsualEntry>> {
  const value: UsualEntry = { way: 'usual', reportType: entry.reportType, date: entry.date, minutes: entry.minutes };
  if (!validEntry(value)) throw new Error('A report type, a date and whole minutes from 0 to 1440 are needed.');
  return vault.put(newId(), TIME_KIND, value);
}

/** Starts the time entry for a report written in the app. The report keeps its id to add time to it. */
export async function startAppEntry(vault: Vault, reportType: ReportType, date: string): Promise<PlainRecord<AppEntry>> {
  const value: AppEntry = { way: 'app', reportType, date, activeMs: 0, correctedMinutes: null };
  if (!validEntry(value)) throw new Error('A report type and a date are needed.');
  return vault.put(newId(), TIME_KIND, value);
}

/**
 * Adds recorded editing time to a report's entry. It reads the stored entry
 * first, so a correction the OT made meanwhile is kept.
 */
export async function addActiveTime(vault: Vault, id: string, ms: number): Promise<void> {
  const record = await vault.get(id);
  if (!record || !validEntry(record.value) || record.value.way !== 'app') throw new Error('That report has no time log entry.');
  await vault.put(id, TIME_KIND, { ...record.value, activeMs: record.value.activeMs + ms });
}

/** Sets the OT's own minutes for a report written in the app; null goes back to the recorded time. */
export async function correctAppEntry(vault: Vault, record: PlainRecord<AppEntry>, minutes: number | null): Promise<PlainRecord<AppEntry>> {
  if (minutes !== null && !validMinutes(minutes)) throw new Error('Type whole minutes from 0 to 1440.');
  return vault.put(record.id, TIME_KIND, { ...record.value, correctedMinutes: minutes });
}

export function median(values: number[]): number | null {
  if (values.length === 0) return null;
  const s = [...values].sort((a, b) => a - b);
  const mid = s.length >> 1;
  return s.length % 2 ? s[mid]! : (s[mid - 1]! + s[mid]!) / 2;
}

export interface Side {
  count: number;
  median: number | null;
}

export interface Comparison {
  reportType: ReportType;
  usual: Side;
  app: Side;
  /** How much less time the app's median takes, as a percentage of the usual median; negative is more. Null without both sides. */
  lessPercent: number | null;
}

/** Median minutes per report type, the usual way and with the app, for types with any entry. */
export function compare(entries: TimeEntry[]): Comparison[] {
  return REPORT_TYPES.flatMap(({ id }) => {
    const side = (way: TimeEntry['way']): Side => {
      const minutes = entries.filter((e) => e.reportType === id && e.way === way).map(minutesOf);
      return { count: minutes.length, median: median(minutes) };
    };
    const usual = side('usual');
    const app = side('app');
    if (usual.count === 0 && app.count === 0) return [];
    const lessPercent = usual.median !== null && usual.median > 0 && app.median !== null ? ((usual.median - app.median) / usual.median) * 100 : null;
    return [{ reportType: id, usual, app, lessPercent }];
  });
}

const WAY_LABEL = { usual: 'Usual way', app: 'With the app' } as const;

function csvField(s: string): string {
  return /[",\r\n]/.test(s) ? `"${s.replaceAll('"', '""')}"` : s;
}

/**
 * The log as CSV, oldest first. Its columns are the entry's fields and
 * nothing more, so it holds no client details to leak when shared.
 */
export function toCsv(entries: TimeEntry[]): string {
  const rows = [['Way', 'Report type', 'Date', 'Minutes', 'Corrected by the OT']];
  for (const e of [...entries].sort((a, b) => a.date.localeCompare(b.date))) {
    rows.push([WAY_LABEL[e.way], reportTypeLabel(e.reportType), e.date, String(minutesOf(e)), e.way === 'app' && e.correctedMinutes !== null ? 'yes' : 'no']);
  }
  return rows.map((r) => r.map(csvField).join(',')).join('\r\n') + '\r\n';
}
