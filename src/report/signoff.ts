// Signing a report, and the name its exports take.
import type { Settings } from '../ui/records.ts';
import { blockers, checkReport, type Problem } from './checks.ts';
import type { ClientFile } from '../client/model.ts';
import type { Report, SignedVersion } from './report.ts';
import { initials } from './text.ts';

export class SignOffError extends Error {
  readonly problems: Problem[];
  constructor(problems: Problem[]) {
    super(`The report cannot be signed yet: ${problems.map((p) => p.message).join(' ')}`);
    this.name = 'SignOffError';
    this.problems = problems;
  }
}

/**
 * Signs the draft: adds the OT's name, qualification, registration number
 * and the day, and keeps that version locked. The report has no draft after
 * it; a later change starts a new version.
 */
export function signReport(report: Report, file: ClientFile, settings: Settings, today: string): Report {
  if (!report.draft) throw new Error('This version is already signed.');
  const problems = checkReport({ content: report.draft, template: report.template, file, date: report.date, settings });
  const stopping = blockers(problems, report.draft.confirmed, settings);
  if (stopping.length) throw new SignOffError(stopping);
  const version: SignedVersion = {
    number: report.signed.length + 1,
    date: report.date,
    signedOn: today,
    signer: { name: settings.name.trim(), qualification: settings.qualification.trim(), registration: settings.registration.trim() },
    content: structuredClone(report.draft),
  };
  return { ...report, draft: null, signed: [...report.signed, version] };
}

const slug = (s: string) =>
  s
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '');

/** The default name for an exported report, without its extension: initials, report type and date, as "RP-paediatric-initial-assessment-2026-12-18". */
export function exportFileName(file: ClientFile, reportTypeLabel: string, date: string, version = 1): string {
  const parts = [initials(file.profile.givenName, file.profile.familyName), slug(reportTypeLabel), date];
  if (version > 1) parts.push(`v${version}`);
  return parts.filter(Boolean).join('-');
}
