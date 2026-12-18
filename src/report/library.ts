// The app's built-in templates, one per report type, which the OT copies to
// make templates of their own. Their structure comes from public sources
// only: AOTA's documentation elements, the NDIA's public guidance on plan
// reassessment reports and assistive technology evidence, the NCCD's
// evidence rules, and the research guide's section order. Every word is the
// project's own; nothing is taken from a manual, a publisher's report, a
// real report or a practice's template.
//
// Judgement stays with the OT: interpretation, impressions, strengths and
// recommendations are sections the OT writes. No section turns a score into
// a recommendation, a diagnosis or support hours, and no fixed text names a
// score value.
//
// Wording is strengths-based, and identity-first wherever a template speaks
// of a person and a condition (the client file's preference is checked in
// the OT's text before sign-off).
import { DOMAINS, type DomainId, type ReceiverId } from '../client/model.ts';
import type { ReportType } from '../timelog/timelog.ts';
import { DEFAULT_PHRASES } from './phrases.ts';
import { newSectionId, type EntryKind, type Section, type Template } from './template.ts';

export interface BuiltIn {
  type: ReportType;
  name: string;
  /** Who this report type usually goes to; the OT can change it. */
  receiver: ReceiverId;
  sections: () => Section[];
}

type Ot = { title: string; prompt: string; show?: EntryKind[]; domains?: DomainId[]; familySummary?: boolean };

const fixed = (title: string, ...lines: string[]): Section => ({ id: newSectionId(), kind: 'fixed', title, text: lines.join('\n') });
const ot = ({ title, prompt, show = ['facts', 'observations'], domains = [], familySummary }: Ot): Section => ({
  id: newSectionId(),
  kind: 'ot',
  title,
  prompt,
  show,
  domains,
  ...(familySummary ? { familySummary } : {}),
});
const facts = (title: string, sources: ('parent' | 'teacher' | 'client' | 'observed' | 'record')[], domains: DomainId[] = []): Section => ({ id: newSectionId(), kind: 'phrases', title, source: 'facts', sources, domains });
const phrases = (title: string, source: 'diagnoses' | 'observations' | 'tools' | 'scores' | 'copm' | 'gas', domains: DomainId[] = []): Section => ({ id: newSectionId(), kind: 'phrases', title, source, sources: [], domains });
const table = (title: string, which: 'scores' | 'goals'): Section => ({ id: newSectionId(), kind: 'table', title, table: which });

// Shared sections. A part in [square brackets] is left out when the client file has nothing for it.

const identifying = () =>
  fixed(
    'Identifying details and consent',
    'Name: {client.name}',
    '[Preferred name: {client.preferredName}]',
    'Date of birth: {client.dateOfBirth}',
    'Age on the report date: {client.age}',
    '[Pronouns: {client.pronouns}]',
    '[School: {client.school}][, {client.schoolYear}]',
    '[Funding: {client.funding}]',
    'Referred by: {referral.who}, on {referral.date}',
    'Assessment dates: {assessment.dates}',
    'Report date: {report.date}',
    'Consent for this assessment was given by {consent.givenBy} on {consent.date}.',
    'Report for: {report.receiver}',
    'Consent to send it was given on {consent.receiverDate}.',
  );

const familySummary = (who: string) =>
  ot({
    title: `Summary for ${who}`,
    familySummary: true,
    prompt: `One page in plain words for ${who}: what was looked at, what is going well, what is hard right now, and what happens next. Keep each sentence short.`,
    show: ['facts', 'observations', 'goals'],
  });

const referral = () => fixed('Reason for referral', '{client.preferredName} was referred by {referral.who} on {referral.date}. The referral asked: {referral.question}', '{report.purpose}');

const background = () => [phrases('Background', 'diagnoses'), facts('History from records', ['record'])];

const viewsBySource = () => [
  ot({
    title: 'Occupational profile',
    prompt: "What matters to the client: daily routines, roles, interests, what they want and need to do, and what gets in the way. Lead with strengths and use the client's own words where you can.",
    show: ['facts'],
  }),
  facts('What the family told us', ['parent']),
  facts('What school told us', ['teacher']),
  facts('In their own words', ['client']),
];

const assessments = () => [
  phrases('Assessments used', 'tools'),
  ot({
    title: 'Testing conditions',
    prompt: 'Where and when the assessment took place, who was there, how the client engaged, any breaks or changes to standard administration, and how far the results can be relied on.',
    show: ['observations', 'scores'],
  }),
];

/**
 * Results by area of daily life: the scores, then the OT's observations under
 * the six areas the NDIS Act names (section 24), one section per area. An area
 * with nothing observed is left out of the report; an observation with no area
 * is listed as unused before sign-off.
 */
const resultsByArea = (lead: string) => [phrases('Standardised assessment results', 'scores'), ...DOMAINS.map((d) => phrases(`${lead}: ${d.label.toLowerCase()}`, 'observations', [d.id]))];

const interpretation = () =>
  ot({
    title: 'Interpretation',
    prompt: "What the results and observations mean for the client's daily life, in your words, linked back to the referral question.",
    show: ['scores', 'observations', 'facts'],
  });

const strengths = () =>
  ot({
    title: 'Strengths',
    prompt: 'What the client does well and enjoys, and what helps them: people, places, interests and skills to build on.',
    show: ['facts', 'observations'],
  });

const impressions = () =>
  ot({
    title: 'Impressions',
    prompt: 'Your overall clinical impression, in your words.',
    show: ['scores', 'observations', 'facts'],
  });

const goals = (title = 'Goals') => [phrases(title, 'copm'), phrases(`${title}: Goal Attainment Scaling`, 'gas'), table(`${title}: ratings`, 'goals')];

const appendix = () => [table('Appendix: score tables', 'scores'), glossary()];

const glossary = () =>
  fixed(
    'Glossary',
    'Occupational therapy: support for the everyday things a person wants and needs to do, such as self-care, learning, play and work.',
    'Standardised assessment: a test given and scored the same way each time, so a result can be compared with others of the same age.',
    "Standard score, scaled score and T-score: ways of placing a result against the test's comparison group of the same age. Each test sets its own average and spread.",
    "Percentile rank: the percentage of the test's comparison group of the same age who scored at or below this result.",
    'Confidence interval: the range the true score is likely to fall in, since every test result has some error.',
    "Publisher's label: the words the test's publisher gives a range of scores, written here exactly as the publisher's scoring printed them.",
    'COPM (Canadian Occupational Performance Measure): the client or family choose the activities that matter most, then rate performance and satisfaction from 1 to 10.',
    'GAS (Goal Attainment Scaling): each goal has five levels written in advance, from -2 to +2, where 0 is the expected outcome.',
  );

// The report types.

function paediatric(): Section[] {
  return [
    identifying(),
    familySummary('the family'),
    referral(),
    ...background(),
    ...viewsBySource(),
    ...assessments(),
    ...resultsByArea('Observed in daily life'),
    interpretation(),
    strengths(),
    impressions(),
    ot({
      title: 'Recommendations',
      prompt: 'Your recommendations, in your words: therapy, strategies for home and school, equipment, and referrals, with how often and for how long where the family needs to plan.',
      show: ['goals', 'facts'],
    }),
    ...goals(),
    ...appendix(),
  ];
}

/** The NDIA's public guidance on plan reassessment reports: service details, functional capacity then and now, progress towards goals, barriers and risks, other supports, and detailed recommendations. */
function ndisProgress(): Section[] {
  return [
    identifying(),
    familySummary('the participant and family'),
    referral(),
    ot({
      title: 'Service details',
      prompt: 'The type of service provided, the therapy approach, how often and for how long it was delivered in this plan period, the goals worked on, and the outcome it was meant to achieve.',
      show: ['goals'],
    }),
    ...background(),
    ...viewsBySource(),
    ot({
      title: 'Functional capacity at the start of the plan period',
      prompt: "The participant's functional capacity when this plan period began, and the measures used to show it.",
      show: ['scores', 'facts'],
    }),
    ...assessments(),
    ...resultsByArea('Functional capacity now'),
    ...goals('Goals and measures'),
    ot({
      title: 'Progress towards goals',
      prompt: 'For each goal: the therapies tried, the progress made, and the measures above that show it. Say why any outcome was not reached.',
      show: ['goals', 'scores'],
    }),
    ot({
      title: 'Barriers, challenges and risks',
      prompt: "Any barriers, challenges or risks to the participant's progress during the plan period, and how each was addressed.",
      show: ['facts', 'observations'],
    }),
    interpretation(),
    strengths(),
    impressions(),
    ot({
      title: 'Informal, community and mainstream supports',
      prompt: 'Informal, community and mainstream supports that could help, and any you have already recommended or referred to.',
      show: ['facts'],
    }),
    ot({
      title: 'Recommendations for the next plan period',
      prompt:
        'Each recommended support with its type, how often, for how long and the expected outcome, linked to the participant\'s goals; why it is within your scope; how it fits other supports; and the risk if it is not provided. The NDIA asks for this detail to decide what is "reasonable and necessary".',
      show: ['goals', 'scores', 'facts'],
    }),
    ...appendix(),
  ];
}

/** The NCCD's evidence rules: who assessed, when, the functional need and its impact on access to and participation in education, and the adjustments in place. */
function school(): Section[] {
  return [
    identifying(),
    familySummary('the family'),
    referral(),
    fixed(
      'Evidence for the school (NCCD)',
      'This assessment was carried out by {ot.name}, {ot.qualification}, an occupational therapist[ (registration number {ot.registration})].',
      '{client.preferredName} was assessed on {assessment.dates}.',
      "The functional impact at school, described below, is the occupational therapist's assessment. Decisions about adjustments and the NCCD are the school's, made with the family.",
    ),
    ...background(),
    ...viewsBySource(),
    ...assessments(),
    ...resultsByArea('Observed'),
    ot({
      title: 'Functional impact at school',
      prompt: 'How the student\'s difficulties affect access to and participation in learning on the same basis as other students: which tasks, how often, and what helps now.',
      show: ['facts', 'observations', 'scores'],
      domains: ['learning', 'social', 'self-management', 'communication'],
    }),
    ot({
      title: 'Handwriting and written work',
      prompt: 'Pencil grasp, letter formation, sizing, spacing, speed and endurance, and how written work compares with the class, from observation and any handwriting measures.',
      show: ['observations', 'scores', 'facts'],
      domains: ['learning'],
    }),
    interpretation(),
    strengths(),
    impressions(),
    ot({
      title: 'Adjustments and strategies for school',
      prompt: 'Adjustments already in place and how well they work, and the classroom strategies and adjustments you suggest, for the school to consider with the family.',
      show: ['facts', 'goals'],
    }),
    ...goals(),
    ...appendix(),
  ];
}

/** Functional capacity across the six areas of daily life the NDIS Act names (section 24), each with what was reported, what was observed, and the OT's account of its impact. */
function fca(): Section[] {
  return [
    identifying(),
    familySummary('the participant and family'),
    referral(),
    ...background(),
    ot({
      title: 'Occupational profile',
      prompt: "The person's living situation, daily routines, roles and interests, what matters to them, and the informal supports around them. Lead with strengths.",
      show: ['facts'],
    }),
    ...assessments(),
    phrases('Standardised assessment results', 'scores'),
    ...DOMAINS.flatMap((d) => [
      facts(`${d.label}: what was reported and seen`, ['parent', 'teacher', 'client', 'record', 'observed'], [d.id]),
      phrases(`${d.label}: observed in assessment`, 'observations', [d.id]),
      ot({
        title: `${d.label}: functional impact`,
        prompt: `What the person does in ${d.label.toLowerCase()}, what is hard, and how often and how much help they have now, in your words.`,
        show: ['facts', 'observations'],
        domains: [d.id],
      }),
    ]),
    interpretation(),
    strengths(),
    impressions(),
    ot({
      title: 'Recommendations',
      prompt: 'Each recommended support with its type, how often, for how long and the expected outcome, linked to the functional impact above and the person\'s goals.',
      show: ['goals', 'facts'],
    }),
    ...goals(),
    ...appendix(),
  ];
}

/** The NDIA's public guidance on assistive technology and home modification evidence: the need and goals, the options trialled, why the item is best value, its effect on other supports, training, risks and cost. */
function at(): Section[] {
  return [
    identifying(),
    familySummary('the participant'),
    referral(),
    ...background(),
    ...viewsBySource(),
    ...assessments(),
    ...resultsByArea('Function'),
    ...goals("The participant's goals"),
    ot({
      title: 'Current equipment, home and environment',
      prompt: 'The equipment and home set-up the participant uses now, and what works and does not.',
      show: ['facts', 'observations'],
    }),
    ot({
      title: 'Options trialled and considered',
      prompt: 'Each item or modification trialled or considered, where it was trialled, and what was found.',
      show: ['observations'],
    }),
    ot({
      title: 'Recommended item or modification',
      prompt: 'What the participant needs, with make, model or specification, and why it is the best value of the options above.',
      show: ['facts', 'observations'],
    }),
    ot({
      title: 'How it helps with goals',
      prompt: "How the item or modification helps with the participant's disability-related needs and their plan goals.",
      show: ['goals', 'facts'],
    }),
    ot({ title: 'Effect on other supports', prompt: 'How the item or modification changes other supports, such as support worker time or other equipment.', show: ['facts'] }),
    ot({ title: 'Training and set-up', prompt: 'The training the participant and the people who help them need, and who will provide it.', show: ['facts'] }),
    ot({ title: 'Risks and how they are managed', prompt: 'Risks in using the item or modification, and how they will be kept low.', show: ['observations', 'facts'] }),
    ot({ title: 'Cost and quotes', prompt: 'The quoted cost and supplier for each item, and any maintenance or review needed.', show: [] }),
    strengths(),
    ...appendix(),
  ];
}

/** A letter back to the referring doctor after a Medicare-funded assessment: short, with the findings, plan and goals. */
function medicare(): Section[] {
  return [
    identifying(),
    fixed(
      'Letter',
      'To {referral.who}',
      'Thank you for referring {client.preferredName}. {report.purpose}',
      'The referral asked: {referral.question}',
    ),
    ...background(),
    phrases('Assessments used', 'tools'),
    phrases('Results', 'scores'),
    ot({ title: 'Key findings', prompt: 'The main findings, in a few sentences for the doctor.', show: ['scores', 'observations', 'facts'] }),
    strengths(),
    ot({ title: 'Plan and recommendations', prompt: 'The therapy plan, how many sessions and how often, and any referrals or matters for the doctor.', show: ['goals', 'facts'] }),
    ...goals('Goals'),
    fixed('Closing', 'Please contact me if you would like to discuss {client.preferredName}. Full score tables are available on request.', 'Yours sincerely,'),
  ];
}

export const BUILT_IN: readonly BuiltIn[] = [
  { type: 'paed', name: 'Paediatric initial assessment', receiver: 'family', sections: paediatric },
  { type: 'ndis-progress', name: 'NDIS progress or plan reassessment', receiver: 'ndia', sections: ndisProgress },
  { type: 'school', name: 'School, NCCD or handwriting', receiver: 'school', sections: school },
  { type: 'fca', name: 'NDIS functional capacity assessment', receiver: 'ndia', sections: fca },
  { type: 'at', name: 'NDIA assistive technology or home modification', receiver: 'ndia', sections: at },
  { type: 'medicare', name: 'Medicare item 82010 letter to the referring doctor', receiver: 'doctor', sections: medicare },
];

export function builtInFor(type: ReportType): BuiltIn {
  return BUILT_IN.find((b) => b.type === type)!;
}

/** A new template from the built-in one for a report type, for the OT to rename and change. */
export function builtInTemplate(type: ReportType, practice: string, name = builtInFor(type).name, receiver = builtInFor(type).receiver): Template {
  return {
    version: 1,
    name,
    reportType: type,
    receiver,
    letterhead: { lines: practice, logo: true },
    phrases: { ...DEFAULT_PHRASES },
    sections: builtInFor(type).sections(),
  };
}
