// The phrase bank: one sentence pattern per kind of client-file entry, in the
// project's own words. A pattern is picked by the kind of entry, and for a
// score line by which kind of score the OT typed, never by a score's value:
// nothing here can turn a score into a recommendation, a diagnosis or
// support hours. The patterns only restate what the OT recorded.
//
// Pattern syntax: {name} is replaced by the entry's value. A part in
// [square brackets] is left out when any placeholder inside it is empty.
//
// The tool descriptions say what each tool is and how it is given, from what
// is publicly known about it, in the project's own words: nothing is taken
// from a manual, a scoring report or a real report, and none holds norms,
// cut-offs or descriptor bands.
import type { ReceiverId } from '../client/model.ts';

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

/** The fields a tool's description (`tool.<tool id>`) can use: the catalogue name and the dates it was given. */
export const TOOL_PHRASE_FIELDS = ['tool', 'date', 'name'] as const;
/** The fields a receiver sentence (`receiver.<receiver id>`, which fills {report.purpose}) can use. */
export const RECEIVER_PHRASE_FIELDS = ['name', 'receiver'] as const;

export type PhraseKey = (typeof PHRASE_KEYS)[number]['id'] | `tool.${string}` | `receiver.${ReceiverId}`;
export type PhraseBank = Record<PhraseKey, string>;

const scoreTail = '[ ({ciLevel}% confidence interval {ciLow} to {ciHigh})][, percentile rank {percentile}][. The publisher\'s label for this score is "{band}"].';

export const DEFAULT_PHRASES: PhraseBank = {
  diagnosis: '{diagnosis}[, as reported by {reportedBy}].',
  'fact.parent': "{name}'s parent reports: {text}",
  'fact.teacher': "{name}'s teacher reports: {text}",
  'fact.client': '{name} says: {text}',
  'fact.observed': 'Observed[ ({setting})]: {text}',
  'fact.record': 'Records show: {text}',
  observation: 'Observed[ on {date}][ ({setting})]: {text}',
  'score.standard': `On the {tool} on {date}, {name}'s {row} standard score was {standard}${scoreTail}`,
  'score.scaled': `On the {tool} on {date}, {name}'s {row} scaled score was {scaled}${scoreTail}`,
  'score.t': `On the {tool} on {date}, {name}'s {row} T-score was {t}${scoreTail}`,
  'score.percentile': `On the {tool} on {date}, {name}'s {row} was at percentile rank {percentile}[. The publisher's label for this score is "{band}"].`,
  'score.band': `On the {tool} on {date}, the publisher's label for {name}'s {row} was "{band}".`,
  copm: 'Goal: {goal}[ On {date}, {name} rated performance {performance} out of 10 and satisfaction {satisfaction} out of 10][, a change of {performanceChange} and {satisfactionChange} since {firstDate}].',
  gas: '{kind} goal: {goal}[ On {date}, {name} was at level {level}][ ({levelText})].',

  'receiver.ndia': "This report is written for the NDIA, with consent, to describe {name}'s functional capacity and progress as assessed by occupational therapy.",
  'receiver.school': "This report is written for {name}'s school, with the family's consent, to describe how {name} manages the tasks of the school day and what helps.",
  'receiver.doctor': 'This letter reports back to the referring doctor, with consent, on the occupational therapy assessment of {name}.',
  'receiver.family': "This report is written for {name} and {name}'s family, to explain what the assessment found and what happens next.",

  ...toolPhrases({
    'pdms-3': ['Peabody Developmental Motor Scales, third edition', 'It is a standardised test of early gross and fine motor skills, given through play-based tasks.'],
    'bayley-4': [
      'Bayley Scales of Infant and Toddler Development, fourth edition, Australian and New Zealand version',
      'It looks at how an infant or toddler is developing in thinking, language and movement, with parent forms on social-emotional and adaptive behaviour.',
    ],
    'mabc-3': ['Movement Assessment Battery for Children, third edition', 'It is a standardised test of manual dexterity, aiming and catching, and balance.'],
    'bot-3': ['Bruininks-Oseretsky Test of Motor Proficiency, third edition', 'It is a standardised test of fine and gross motor skills, such as precision, dexterity, coordination, balance and strength.'],
    'dcdq-07': ['Developmental Coordination Disorder Questionnaire, 2007 revision', "It is a short parent questionnaire comparing the child's coordination in everyday activities with other children of the same age."],
    'beery-vmi-6': [
      'Beery-Buktenica Developmental Test of Visual-Motor Integration, sixth edition',
      'It looks at how well a person copies shapes, which brings seeing and hand movement together; its two extra tests look at each of these on its own.',
    ],
    'dtvp-3': ['Developmental Test of Visual Perception, third edition', 'It measures visual perception, with some tasks that use a pencil and some that need only pointing.'],
    'dash-2': ['Detailed Assessment of Speed of Handwriting, second edition', 'It measures how fast a person writes in copying tasks and in free writing.'],
    'sp-2': ['', 'It is a questionnaire, completed by a caregiver or teacher, about how the child responds to sensory experiences in everyday life.'],
    'spm-2': [
      'Sensory Processing Measure, second edition',
      'It is a set of rating forms, completed by people who know the person in different places such as home and school, about sensory processing, planning of movement and social participation.',
    ],
    easi: ['Evaluation in Ayres Sensory Integration', 'It is an open-access set of hands-on tests of sensory perception, planning of movement and related motor skills.'],
    'vineland-3': [
      'Vineland Adaptive Behavior Scales, third edition',
      'It measures adaptive behaviour, the everyday skills a person uses at home and in the community, through an interview or forms with a parent, carer or teacher.',
    ],
    'abas-3': ['Adaptive Behavior Assessment System, third edition', 'It uses rating forms, completed by a parent, carer, teacher or the person, about everyday adaptive skills.'],
    'pedi-cat': [
      'Pediatric Evaluation of Disability Inventory, computer adaptive test',
      "It is a parent-report measure of a child's everyday activities, mobility, social and cognitive skills, and responsibility for tasks.",
    ],
    'brief-2': [
      'Behavior Rating Inventory of Executive Function, second edition',
      'It uses rating forms from a parent, a teacher or the young person about executive function in everyday life, such as planning, organising, shifting between tasks and managing emotions.',
    ],
    'brief-2a': ['Behavior Rating Inventory of Executive Function, adult version', 'It uses rating forms, from the person and someone who knows them well, about executive function in everyday adult life.'],
    'austoms-ot': [
      'Australian Therapy Outcome Measures for Occupational Therapy',
      "The occupational therapist rates the person's body function, activity, participation, and distress or wellbeing, so change can be tracked over time.",
    ],
  }),
};

/** A tool's description pattern: the catalogue name, its full name, the dates it was given and what it is. */
function toolPhrases(about: Record<string, [fullName: string, what: string]>): Record<`tool.${string}`, string> {
  return Object.fromEntries(Object.entries(about).map(([id, [full, what]]) => [`tool.${id}`, `The {tool}${full ? ` (${full})` : ''} was completed on {date}. ${what}`]));
}

/** A key's pattern: the template's own, or the default for a key added after the template was saved. */
export function patternFor(bank: Partial<PhraseBank>, key: PhraseKey): string {
  return bank[key] ?? DEFAULT_PHRASES[key] ?? '';
}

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
