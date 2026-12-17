// Made-up clients for building, testing and demonstrating the app. Nobody
// working on the app ever uses a real client's details: every person, school
// and fact here is invented, and every surname comes from SURNAMES, a list of
// invented names no real family is likely to carry, so a demo client is easy
// to recognise wherever it turns up.
// The same seed and date always give the same client, so a test or a bug
// report can name one by its seed.

export interface DemoFact {
  /** Who said or saw it; reports quote facts by their source. */
  source: 'parent' | 'teacher' | 'OT observation' | 'referrer';
  text: string;
}

export interface DemoGoal {
  text: string;
  /** COPM performance rating, 1 to 10, from the first session. */
  performance: number;
  /** COPM satisfaction rating, 1 to 10, from the first session. */
  satisfaction: number;
}

export interface DemoClient {
  /** Always true: the app and its tests show this as "Made-up client". */
  madeUp: true;
  seed: number;
  givenName: string;
  familyName: string;
  pronouns: 'she/her' | 'he/him' | 'they/them';
  /** ISO date, yyyy-mm-dd. */
  dateOfBirth: string;
  /** Whole years on the reference date the client was made for. */
  ageYears: number;
  ageMonths: number;
  school: string;
  schoolYear: string;
  funding: 'NDIS plan-managed' | 'NDIS self-managed' | 'NDIS agency-managed' | 'Private' | 'Medicare CDM plan';
  /** As the family or referrer reported them; the app never diagnoses. */
  diagnosesAsReported: string[];
  referral: { from: string; reason: string };
  facts: DemoFact[];
  goals: DemoGoal[];
}

const GIVEN = {
  'she/her': ['Ava', 'Isla', 'Mia', 'Zara', 'Ruby', 'Leila', 'Nina', 'Hana'],
  'he/him': ['Leo', 'Arlo', 'Kai', 'Theo', 'Omar', 'Felix', 'Ravi', 'Jack'],
  'they/them': ['Sam', 'Rowan', 'Quinn', 'Alex', 'Jordan', 'Ari'],
} as const;

/** Invented surnames, chosen so a demo client cannot be mistaken for a real one. */
export const SURNAMES = ['Testwood', 'Samplewell', 'Demoford', 'Mockridge', 'Placeholm', 'Fictonby', 'Exampleton', 'Madeupsley'] as const;

const SCHOOLS = ['Wattle Creek Primary (made up)', 'Banksia Rise Primary (made up)', 'Ironbark Hill College (made up)'];
const FUNDING: DemoClient['funding'][] = ['NDIS plan-managed', 'NDIS self-managed', 'NDIS agency-managed', 'Private', 'Medicare CDM plan'];
const DIAGNOSES = [[], ['Autism'], ['Developmental coordination disorder'], ['ADHD'], ['Autism', 'ADHD'], ['Global developmental delay']];
const REFERRERS = ['Dr A. Example, GP (made up)', 'Dr B. Sample, paediatrician (made up)', 'Class teacher', 'Parent (self-referral)'];
const REASONS = [
  'Difficulty with handwriting speed and legibility at school.',
  'Trouble with dressing, buttons and shoelaces at home.',
  'Sensory sensitivities affecting mealtimes and grooming.',
  'Fine motor skills for using scissors and cutlery.',
  'Planning and organising school work and routines.',
];
const FACTS: DemoFact[] = [
  { source: 'parent', text: 'Takes about 20 minutes to get dressed with prompting each morning.' },
  { source: 'parent', text: 'Avoids playground equipment and prefers quiet play.' },
  { source: 'parent', text: 'Eats a small range of foods and gags on mixed textures.' },
  { source: 'teacher', text: 'Copies about 6 words a minute from the board.' },
  { source: 'teacher', text: 'Often finishes written tasks after classmates.' },
  { source: 'teacher', text: 'Works well one-to-one and in small groups.' },
  { source: 'OT observation', text: 'Holds the pencil in a four-finger grasp with wrist flexed.' },
  { source: 'OT observation', text: 'Letter sizing varies and words drift above the line.' },
  { source: 'OT observation', text: 'Cut along a straight line within 5 mm, curved lines less accurately.' },
  { source: 'referrer', text: 'Hearing and vision checked within the last year.' },
];
const GOALS = [
  'Write a full sentence that the teacher can read without asking.',
  'Do up school shirt buttons without help.',
  'Tie shoelaces independently before school.',
  'Use a knife and fork to cut soft food at dinner.',
  'Pack the school bag from a picture checklist.',
];

/** A small seeded random number generator (mulberry32): the same seed gives the same sequence. */
function random(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function pick<T>(next: () => number, items: readonly T[]): T {
  return items[Math.floor(next() * items.length)]!;
}

function pickSome<T>(next: () => number, items: readonly T[], count: number): T[] {
  const pool = [...items];
  const out: T[] = [];
  while (out.length < count && pool.length > 0) out.push(pool.splice(Math.floor(next() * pool.length), 1)[0]!);
  return out;
}

const pad = (n: number) => String(n).padStart(2, '0');

/** Australian school year for a school-age child of `years`: Prep at 5, Year 1 at 6. */
function schoolYear(years: number): string {
  return years <= 5 ? 'Prep (Foundation)' : `Year ${years - 5}`;
}

/**
 * Makes the made-up client for `seed`, a school-age child of 5 to 12 on `today` (a yyyy-mm-dd
 * date, the reference date ages are worked out from).
 */
export function makeDemoClient(seed: number, today: string): DemoClient {
  const next = random(seed);
  const pronouns = pick(next, ['she/her', 'he/him', 'they/them'] as const);
  const [ty, tm, td] = today.split('-').map(Number) as [number, number, number];
  const ageDays = Math.floor(5.05 * 365.25 + next() * 7.9 * 365.25);
  const birth = new Date(Date.UTC(ty, tm - 1, td) - ageDays * 86_400_000);
  const dateOfBirth = `${birth.getUTCFullYear()}-${pad(birth.getUTCMonth() + 1)}-${pad(birth.getUTCDate())}`;
  let months = (ty - birth.getUTCFullYear()) * 12 + (tm - 1 - birth.getUTCMonth());
  if (td < birth.getUTCDate()) months--;
  const ageYears = Math.floor(months / 12);
  return {
    madeUp: true,
    seed,
    givenName: pick(next, GIVEN[pronouns]),
    familyName: pick(next, SURNAMES),
    pronouns,
    dateOfBirth,
    ageYears,
    ageMonths: months % 12,
    school: pick(next, SCHOOLS),
    schoolYear: schoolYear(ageYears),
    funding: pick(next, FUNDING),
    diagnosesAsReported: pick(next, DIAGNOSES),
    referral: { from: pick(next, REFERRERS), reason: pick(next, REASONS) },
    facts: pickSome(next, FACTS, 4),
    goals: pickSome(next, GOALS, 2).map((text) => ({ text, performance: 1 + Math.floor(next() * 5), satisfaction: 1 + Math.floor(next() * 5) })),
  };
}
