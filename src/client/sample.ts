// The made-up client the built-in templates are shown and tested with. Every
// detail, score and label is invented: the name, birth date and school come
// from the demo client generator, and the band labels are plain words, not
// any publisher's.
import { makeDemoClient } from '../demo/demoClient.ts';
import { fromDemo } from './demo.ts';
import { emptyScoreRow, type ClientFile, type DomainId, type Fact, type ScoreRow } from './model.ts';

/** The demo generator's seed for the sample client: an 8-year-old with a GP referral and NDIS funding. */
export const SAMPLE_SEED = 14;
/** The date the sample reports are written on. */
export const SAMPLE_REPORT_DATE = '2026-12-18';

/**
 * A client file as complete as an OT's would be after an initial assessment
 * and a later review: consent for every receiver, facts from each source,
 * an observation in each area of daily life, scores of each kind, and COPM
 * and GAS goals rated twice.
 */
export function sampleReportClient(): ClientFile {
  const d = makeDemoClient(SAMPLE_SEED, SAMPLE_REPORT_DATE);
  const referral = '2026-10-20';
  const consented = '2026-11-03';
  const assessed = '2026-11-24';
  const reviewed = '2026-12-15';
  const file = fromDemo(d, consented);
  const yes = (date: string) => ({ consent: 'yes' as const, date, notes: '' });
  let n = 0;
  const fact = (source: Fact['source'], text: string, setting: string, domains: DomainId[], date = consented): Fact => ({ id: `sample-fact-${n++}`, text, source, date, setting, domains });
  const obs = (text: string, domain: DomainId) => ({ id: `sample-obs-${n++}`, text, setting: 'Clinic', date: assessed, domain });
  const row = (name: string, values: Partial<ScoreRow>): ScoreRow => ({ ...emptyScoreRow(name), ...values });
  return {
    ...file,
    profile: {
      ...file.profile,
      preferredName: d.givenName,
      referral: { who: d.referral.from, question: 'Planning and organising school work, handwriting and morning routines.', date: referral },
    },
    consent: {
      ...file.consent,
      receivers: { ndia: yes(consented), school: yes(consented), doctor: yes(consented), family: yes(consented) },
    },
    facts: [
      fact('parent', 'Gets dressed with two or three reminders each morning and is proud when he does it alone.', 'Home', ['self-care']),
      fact('parent', 'Loves building with blocks and can spend an hour on a model.', 'Home', ['learning', 'social']),
      fact('parent', 'Finds loud, busy places such as shopping centres hard and covers his ears.', 'Home', ['self-management']),
      fact('teacher', 'Copies about 6 words a minute from the board.', 'School', ['learning'], '2026-11-10'),
      fact('teacher', 'Joins in group games at lunch when an adult starts the game.', 'School', ['social'], '2026-11-10'),
      fact('teacher', 'Uses a visual timetable and checks it without prompting.', 'School', ['self-management'], '2026-11-10'),
      fact('client', 'Writing makes my hand tired and I like typing better.', 'Clinic', ['learning'], assessed),
      fact('record', 'Hearing and vision checked within the last year.', 'Record', ['communication']),
    ],
    observations: [
      obs('Asked for help with words and gestures when a task was unclear.', 'communication'),
      obs('Took turns in a board game with the therapist and named the next player.', 'social'),
      obs('Held the pencil in a four-finger grasp and pressed hard; letter sizes varied.', 'learning'),
      obs('Climbed onto and off the therapy mat and stepped over a low beam without holding on.', 'mobility'),
      obs('Did up three of five large buttons on a practice shirt in two minutes.', 'self-care'),
      obs('Used a picture checklist to pack a bag with one reminder.', 'self-management'),
    ],
    scores: [
      {
        id: 'sample-score-bot',
        toolId: 'bot-3',
        date: assessed,
        rows: [
          row('Fine manual control', { standard: '81', percentile: '10', ciLow: '75', ciHigh: '88', ciLevel: '90', band: 'Below average' }),
          row('Fine motor precision', { scaled: '7' }),
          row('Manual dexterity', { scaled: '9' }),
        ],
      },
      { id: 'sample-score-vmi', toolId: 'beery-vmi-6', date: assessed, rows: [row('Visual-motor integration', { standard: '88', percentile: '21', band: 'Average' })] },
      { id: 'sample-score-sp2', toolId: 'sp-2', date: assessed, rows: [row('Sensitivity', { band: 'More often than most children' })] },
      { id: 'sample-score-brief', toolId: 'brief-2', date: assessed, rows: [row('Plan and organise', { t: '68', percentile: '93' })] },
    ],
    copm: [
      {
        id: 'sample-copm-0',
        text: 'Get dressed for school with one reminder.',
        reviews: [
          { date: assessed, performance: 4, satisfaction: 3 },
          { date: reviewed, performance: 6, satisfaction: 6 },
        ],
      },
      {
        id: 'sample-copm-1',
        text: 'Write a sentence the teacher can read.',
        reviews: [
          { date: assessed, performance: 3, satisfaction: 4 },
          { date: reviewed, performance: 5, satisfaction: 5 },
        ],
      },
    ],
    gas: [
      {
        id: 'sample-gas-0',
        kind: 'GAS',
        text: 'Pack the school bag from a picture checklist.',
        weight: 1,
        levels: {
          '-2': 'An adult does most of the packing.',
          '-1': 'Packs the bag with a reminder for each item.',
          '0': 'Packs the bag with one reminder.',
          '1': 'Packs the bag with no reminder.',
          '2': 'Packs the bag and checks it against the list alone.',
        },
        reviews: [
          { date: assessed, level: -1 },
          { date: reviewed, level: 0 },
        ],
      },
    ],
  };
}
