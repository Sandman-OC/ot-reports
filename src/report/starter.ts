// The starter template: a general report in the project's own words, which
// the OT copies to make a template of their own. The OT's copy, and every
// change they make to it, is kept only in the encrypted store.
import type { ReceiverId } from '../client/model.ts';
import type { ReportType } from '../timelog/timelog.ts';
import { DEFAULT_PHRASES } from './phrases.ts';
import { newSectionId, type Section, type Template } from './template.ts';

function starterSections(): Section[] {
  const id = newSectionId;
  return [
    {
      id: id(),
      kind: 'fixed',
      title: 'Identifying details',
      text: [
        'Name: {client.name}',
        'Date of birth: {client.dateOfBirth}',
        'Age on the report date: {client.age}',
        'Report date: {report.date}',
        'Referred by: {referral.who}',
        'Consent to send this report to {report.receiver} was given on {consent.receiverDate}.',
      ].join('\n'),
    },
    {
      id: id(),
      kind: 'ot',
      title: 'Summary for the family',
      familySummary: true,
      prompt: 'A short summary in plain words for the family: what was looked at, what was found and what happens next.',
      show: ['facts', 'observations', 'goals'],
      domains: [],
    },
    { id: id(), kind: 'fixed', title: 'Reason for referral', text: '{client.preferredName} was referred by {referral.who} on {referral.date}. The question asked was: {referral.question}' },
    { id: id(), kind: 'phrases', title: 'Background', source: 'diagnoses', sources: [], domains: [] },
    { id: id(), kind: 'phrases', title: 'Views of the family, school and client', source: 'facts', sources: ['parent', 'teacher', 'client', 'record'], domains: [] },
    { id: id(), kind: 'phrases', title: 'Observations', source: 'observations', sources: [], domains: [] },
    { id: id(), kind: 'phrases', title: 'Assessment results', source: 'scores', sources: [], domains: [] },
    { id: id(), kind: 'table', title: 'Score summary', table: 'scores' },
    {
      id: id(),
      kind: 'ot',
      title: 'Interpretation',
      prompt: 'What the results and observations mean for daily life, in your words.',
      show: ['scores', 'observations', 'facts'],
      domains: [],
    },
    { id: id(), kind: 'table', title: 'Goals', table: 'goals' },
    {
      id: id(),
      kind: 'ot',
      title: 'Recommendations',
      prompt: 'Your recommendations, and any supports and hours, in your words.',
      show: ['goals', 'facts'],
      domains: [],
    },
  ];
}

/** A new template from the starter, for the OT to rename and change. */
export function starterTemplate(name: string, reportType: ReportType, receiver: ReceiverId, practice: string): Template {
  return {
    version: 1,
    name,
    reportType,
    receiver,
    letterhead: { lines: practice, logo: true },
    phrases: { ...DEFAULT_PHRASES },
    sections: starterSections(),
  };
}
