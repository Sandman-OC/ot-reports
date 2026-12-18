// Made-up client files, from the demo client generator. Every detail is
// invented (src/demo/demoClient.ts); this only lays a demo client out as a
// client file, so the app and its tests work with made-up clients only.
import { makeDemoClient, type DemoClient } from '../demo/demoClient.ts';
import { emptyConsent, newClientFile, type ClientFile, type DomainId, type Fact, type Funding } from './model.ts';

/** The NDIS domains each made-up fact belongs to, by its text. */
const FACT_DOMAINS: Record<string, DomainId[]> = {
  'Takes about 20 minutes to get dressed with prompting each morning.': ['self-care'],
  'Avoids playground equipment and prefers quiet play.': ['social', 'mobility'],
  'Eats a small range of foods and gags on mixed textures.': ['self-care'],
  'Copies about 6 words a minute from the board.': ['learning'],
  'Often finishes written tasks after classmates.': ['learning'],
  'Works well one-to-one and in small groups.': ['social', 'learning'],
  'Holds the pencil in a four-finger grasp with wrist flexed.': ['learning'],
  'Letter sizing varies and words drift above the line.': ['learning'],
  'Cut along a straight line within 5 mm, curved lines less accurately.': ['learning'],
  'Hearing and vision checked within the last year.': ['communication'],
};

function funding(f: DemoClient['funding']): Funding {
  if (f.startsWith('NDIS')) return 'ndis';
  if (f.startsWith('Medicare')) return 'medicare';
  return 'private';
}

/** Lays a made-up client out as a client file; `date` dates its facts, observations, consent and first goal ratings. */
export function fromDemo(d: DemoClient, date: string): ClientFile {
  const file = newClientFile(d.givenName, d.familyName, d.dateOfBirth);
  let n = 0;
  const id = () => `demo-${d.seed}-${n++}`;
  const consent = emptyConsent();
  return {
    ...file,
    madeUp: true,
    seed: d.seed,
    profile: {
      ...file.profile,
      pronouns: d.pronouns,
      school: d.school,
      schoolYear: d.schoolYear,
      funding: [funding(d.funding)],
      diagnoses: d.diagnosesAsReported.map((text) => ({ text, reportedBy: 'Parent' })),
      referral: { who: d.referral.from, question: d.referral.reason, date },
    },
    consent: {
      ...consent,
      responsibility: 'both-parents',
      responsibilityNotes: 'Both parents (made up).',
      consentDate: date,
      consentScope: 'Assessment and report (made up).',
      consentGivenBy: 'Parent (made up)',
      assent: 'yes',
      assentDate: date,
      receivers: { ...consent.receivers, family: { consent: 'yes', date, notes: '' } },
    },
    facts: d.facts
      .filter((f) => f.source !== 'OT observation')
      .map((f): Fact => ({ id: id(), text: f.text, source: f.source === 'referrer' ? 'record' : (f.source as 'parent' | 'teacher'), date, setting: f.source === 'teacher' ? 'School' : 'Home', domains: FACT_DOMAINS[f.text] ?? [] })),
    observations: d.facts
      .filter((f) => f.source === 'OT observation')
      .map((f) => ({ id: id(), text: f.text, setting: 'Clinic', date, domain: FACT_DOMAINS[f.text]?.[0] ?? '' })),
    copm: d.goals.map((g) => ({ id: id(), text: g.text, reviews: date ? [{ date, performance: g.performance, satisfaction: g.satisfaction }] : [] })),
  };
}

export function demoClientFile(seed: number, today: string): ClientFile {
  return fromDemo(makeDemoClient(seed, today), today);
}

/**
 * Reads a stored client record. Stores made before the client file hold
 * made-up clients in the demo generator's own shape; those open as client
 * files with undated facts.
 */
export function readClientFile(value: unknown): ClientFile {
  const v = value as Partial<ClientFile> & Partial<DemoClient>;
  if (v.version === 1) return v as ClientFile;
  return fromDemo(v as DemoClient, '');
}
