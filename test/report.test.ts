// The report engine (docs/PLAN.md, piece 5): templates as sections filled
// from the client file, phrase banks that only restate entries, the OT's
// edits kept and marked, the checks before export, sign-off locking a
// version, the default file name, and the DOCX and rich-text exports. The
// client is made up.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Packer } from 'docx';
import { strFromU8, unzipSync } from 'fflate';
import { emptyConsent, emptyScoreRow, newClientFile, type ClientFile } from '../src/client/model.ts';
import { blockers, checkReport, FAMILY_SUMMARY_MAX_WORDS, usedRefs, type Problem } from '../src/report/checks.ts';
import { docxDocument, imageSize } from '../src/report/docx.ts';
import { layout, plainText, richTextHtml } from '../src/report/export.ts';
import { DEFAULT_PHRASES, fillPattern, literalText } from '../src/report/phrases.ts';
import { fillReport, isEdited, MISSING_PREFIX, newVersion, paragraphsOf, refillReport, type FilledSection, type Report, type ReportContent } from '../src/report/report.ts';
import { exportFileName, signReport, SignOffError } from '../src/report/signoff.ts';
import { starterTemplate } from '../src/report/starter.ts';
import { moveSection, type Section, type Template } from '../src/report/template.ts';
import { splitSentences, wordCount } from '../src/report/text.ts';
import type { Settings } from '../src/ui/records.ts';

const DATE = '2026-12-18';
const SETTINGS: Settings = { name: 'Alex Example', qualification: 'BOccThy', registration: 'OCC-EXAMPLE', practice: 'Riverbend Kids OT (made up)', idleMinutes: 10 };

/** A made-up 8-year-old's file, as an OT would fill it in after an assessment. */
function client(): ClientFile {
  const f = newClientFile('Rowan', 'Placeholm', '2018-08-03');
  f.madeUp = true;
  f.profile.preferredName = 'Rowie';
  f.profile.school = 'Ironbark Hill Primary (made up)';
  f.profile.schoolYear = 'Year 3';
  f.profile.diagnoses = [{ text: 'Developmental coordination disorder', reportedBy: 'paediatrician' }];
  f.profile.referral = { who: 'Dr B. Sample (made up)', question: 'Handwriting speed and dressing.', date: '2026-11-02' };
  const consent = emptyConsent();
  f.consent = { ...consent, responsibility: 'both-parents', consentDate: '2026-11-10', consentGivenBy: 'Parent', assent: 'yes', receivers: { ...consent.receivers, family: { consent: 'yes', date: '2026-11-10', notes: '' } } };
  f.facts = [
    { id: 'f1', text: 'Takes about 20 minutes to get dressed with prompting each morning', source: 'parent', date: '2026-11-10', setting: 'Home', domains: ['self-care'] },
    { id: 'f2', text: 'Copies about 6 words a minute from the board.', source: 'teacher', date: '2026-11-12', setting: 'School', domains: ['learning'] },
  ];
  f.observations = [{ id: 'o1', text: 'Held the pencil in a four-finger grasp.', setting: 'Clinic', date: '2026-12-01', domain: 'learning' }];
  f.scores = [
    {
      id: 'sc1',
      toolId: 'bot-3',
      date: '2026-12-01',
      rows: [
        { ...emptyScoreRow('Fine manual control'), standard: '78', percentile: '7', ciLow: '72', ciHigh: '86', ciLevel: '90', band: 'Below average' },
        { ...emptyScoreRow('Manual dexterity'), scaled: '6' },
      ],
    },
  ];
  f.copm = [{ id: 'g1', text: 'Get dressed for school in 10 minutes', reviews: [{ date: '2026-12-01', performance: 3, satisfaction: 2 }] }];
  return f;
}

function template(): Template {
  return starterTemplate('Family report', 'paed', 'family', SETTINGS.practice);
}

const section = (c: ReportContent, title: string) => c.sections.find((s) => s.title === title)!;
const text = (s: FilledSection) => paragraphsOf(s).join(' ');
const check = (content: ReportContent, file = client(), t = template()) => checkReport({ content, template: t, file, date: DATE, settings: SETTINGS });
const kinds = (ps: Problem[]) => ps.map((p) => p.kind);

/** Writes something in every OT-written section, so a test sees only what it is about. */
function written(c: ReportContent, words = 'Rowie dresses with prompts.'): ReportContent {
  return { ...c, sections: c.sections.map((s) => (s.kind === 'ot' ? { ...s, text: words } : s)) };
}

/** Replaces the text of the OT-written section with this title. */
function withOt(c: ReportContent, title: string, words: string): ReportContent {
  return { ...c, sections: c.sections.map((s) => (s.kind === 'ot' && s.title === title ? { ...s, text: words } : s)) };
}

test('fixed text fills its placeholders from the client file', () => {
  const c = fillReport(template(), client(), { date: DATE, settings: SETTINGS });
  const details = paragraphsOf(section(c, 'Identifying details'));
  assert.deepEqual(details, [
    'Name: Rowan Placeholm',
    'Date of birth: 3 August 2018',
    'Age on the report date: 8 years 4 months',
    'Report date: 18 December 2026',
    'Referred by: Dr B. Sample (made up)',
    'Consent to send this report to Family was given on 10 November 2026.',
  ]);
  assert.equal(text(section(c, 'Reason for referral')), 'Rowie was referred by Dr B. Sample (made up) on 2 November 2026. The question asked was: Handwriting speed and dressing.');
});

test('a placeholder the client file cannot fill is marked in the text and stops sign-off until the OT edits it', () => {
  const f = client();
  f.profile.referral.date = '';
  const c = written(fillReport(template(), f, { date: DATE, settings: SETTINGS }));
  assert.match(text(section(c, 'Reason for referral')), /on \[not recorded: Referral date\]\./);
  const problems = check(c, f);
  assert.deepEqual(kinds(blockers(problems, [], SETTINGS)), ['placeholder']);
});

test('phrase sentences restate each entry; optional parts with nothing to fill are left out', () => {
  const c = fillReport(template(), client(), { date: DATE, settings: SETTINGS });
  assert.deepEqual(section(c, 'Views of the family, school and client').kind === 'text' && (section(c, 'Views of the family, school and client') as { paragraphs: { text: string }[][] }).paragraphs[0]!.map((s) => s.text), [
    "Rowie's parent reports: Takes about 20 minutes to get dressed with prompting each morning.",
    "Rowie's teacher reports: Copies about 6 words a minute from the board.",
  ]);
  assert.equal(
    text(section(c, 'Assessment results')),
    'On the BOT-3 on 1 December 2026, Rowie\'s Fine manual control standard score was 78 (90% confidence interval 72 to 86), percentile rank 7. The publisher\'s label for this score is "Below average". ' +
      "On the BOT-3 on 1 December 2026, Rowie's Manual dexterity scaled score was 6.",
  );
  assert.equal(fillPattern('A[ (b {x})] c[ d {y}].', { x: '', y: '2' }, (n) => `?${n}`), 'A c d 2.');
});

test('a score sentence is the same words whatever the score: phrase banks never turn a value into a judgement', () => {
  // The intent: phrase banks never map scores to recommendations, diagnoses or support hours.
  const sentence = (standard: string) => {
    const f = client();
    f.scores[0]!.rows = [{ ...emptyScoreRow('Total'), standard }];
    return text(section(fillReport(template(), f, { date: DATE, settings: SETTINGS }), 'Assessment results'));
  };
  const low = sentence('40');
  const high = sentence('140');
  assert.equal(low.replace('40', 'N'), high.replace('140', 'N'));
  for (const pattern of Object.values(DEFAULT_PHRASES)) assert.doesNotMatch(literalText(pattern), /recommend|hours|diagnos|support|funding|needs/i, pattern);
});

test('a sentence ends at a stop before a capital, but not after a title or an initial', () => {
  assert.deepEqual(splitSentences('Referred by Dr B. Sample on Monday. Rowie came with a parent! Was it 6 words? Yes.'), [
    'Referred by Dr B. Sample on Monday.',
    'Rowie came with a parent!',
    'Was it 6 words?',
    'Yes.',
  ]);
  assert.equal(wordCount('Rowie, aged 8, writes 6 words a minute.'), 8);
});

test("filling again from the client file keeps the OT's edits and writing, and adds what is new", () => {
  const f = client();
  const t = template();
  let c = fillReport(t, f, { date: DATE, settings: SETTINGS });
  const views = section(c, 'Views of the family, school and client');
  assert.equal(views.kind, 'text');
  const edited = { ...views, paragraphs: [[{ ...views.paragraphs[0]![0]!, text: 'Rowie takes about 20 minutes to dress, with prompts.' }, ...views.paragraphs[0]!.slice(1)]] };
  c = withOt({ ...c, sections: c.sections.map((s) => (s.id === views.id ? edited : s)) }, 'Interpretation', 'Fine motor skills limit dressing speed.');
  f.facts.push({ id: 'f3', text: 'Prefers quiet play at lunch.', source: 'teacher', date: '2026-11-12', setting: 'School', domains: ['social'] });
  const again = refillReport(c, t, f, { date: DATE, settings: SETTINGS });
  const s = section(again, 'Views of the family, school and client');
  assert.equal(s.kind, 'text');
  assert.deepEqual(
    s.paragraphs[0]!.map((x) => [x.text, isEdited(x)]),
    [
      ['Rowie takes about 20 minutes to dress, with prompts.', true],
      ["Rowie's teacher reports: Copies about 6 words a minute from the board.", false],
      ["Rowie's teacher reports: Prefers quiet play at lunch.", false],
    ],
  );
  assert.equal(text(section(again, 'Interpretation')), 'Fine motor skills limit dressing speed.');
});

test('a number with no entry behind it stops sign-off until the OT changes it or confirms it as theirs', () => {
  const c = withOt(written(fillReport(template(), client(), { date: DATE, settings: SETTINGS })), 'Recommendations', 'Rowie would benefit from 15 sessions of OT this term.');
  const problems = check(c);
  const number = problems.filter((p) => p.kind === 'number');
  assert.equal(number.length, 1);
  assert.match(number[0]!.message, /^The number 15 does not match any entry/);
  assert.deepEqual(blockers(problems, [], SETTINGS), number);
  assert.deepEqual(blockers(problems, [number[0]!.id], SETTINGS), [], 'confirmed as the OT’s own');
  // Every number the template wrote from the file traces: the standard score, interval, percentile, dates and age.
  assert.deepEqual(kinds(check(written(fillReport(template(), client(), { date: DATE, settings: SETTINGS })))).filter((k) => k === 'number'), []);
});

test('a test named in the text with no entry in the client file is flagged; one with an entry is not', () => {
  const c = withOt(written(fillReport(template(), client(), { date: DATE, settings: SETTINGS })), 'Interpretation', 'BOT-3 results agree with the Beery VMI and the COPM.');
  const names = check(c).filter((p) => p.kind === 'test-name');
  assert.deepEqual(
    names.map((p) => p.message.split(' is named')[0]),
    ['Beery VMI-6'],
  );
  assert.equal(
    check(c).some((p) => p.kind === 'number'),
    false,
    'edition numbers inside test names are not numbers to trace',
  );
});

test('entries no sentence, table or ticked box uses are listed', () => {
  const t = template();
  t.sections = t.sections.filter((s) => s.kind !== 'table' && s.title !== 'Assessment results');
  let c = written(fillReport(t, client(), { date: DATE, settings: SETTINGS }));
  const unused = () => check(c, client(), t).filter((p) => p.kind === 'unused').map((p) => p.message);
  assert.deepEqual(unused(), ['Not used in this report: BOT-3 Fine manual control: 78 (2026-12-01)', 'Not used in this report: BOT-3 Manual dexterity: 6 (2026-12-01)', 'Not used in this report: COPM goal: Get dressed for school in 10 minutes']);
  c = { ...c, sections: c.sections.map((s) => (s.kind === 'ot' && s.title === 'Interpretation' ? { ...s, used: ['score:sc1:0', 'score:sc1:1'] } : s)) };
  assert.deepEqual(unused(), ['Not used in this report: COPM goal: Get dressed for school in 10 minutes']);
  assert.equal(check(c, client(), t).find((p) => p.kind === 'unused')!.blocking, false);
  // Taking a sentence out makes its entry unused.
  const views = c.sections.find((s) => s.title === 'Views of the family, school and client')!;
  assert.ok(views.kind === 'text');
  c = { ...c, sections: c.sections.map((s) => (s === views ? { ...views, paragraphs: [views.paragraphs[0]!.map((x) => (x.refs[0] === 'fact:f1' ? { ...x, text: '' } : x))] } : s)) };
  assert.equal(usedRefs(c).has('fact:f1'), false);
});

test('an empty OT-written section stops sign-off and cannot be confirmed away', () => {
  const c = fillReport(template(), client(), { date: DATE, settings: SETTINGS });
  const empty = check(c).filter((p) => p.kind === 'empty-ot');
  assert.deepEqual(
    empty.map((p) => p.sectionTitle),
    ['Summary for the family', 'Interpretation', 'Recommendations'],
  );
  assert.ok(empty.every((p) => p.blocking && !p.confirmable));
});

test('the receiver must have consent recorded, with its date', () => {
  const t = starterTemplate('School report', 'school', 'school', SETTINGS.practice);
  const c = written(fillReport(t, client(), { date: DATE, settings: SETTINGS }));
  // The made-up file has consent for the family only.
  const stopping = blockers(check(c, client(), t), [], SETTINGS);
  assert.deepEqual(
    stopping.map((p) => p.kind),
    ['placeholder', 'consent'],
    'the consent sentence has no date to fill, and the register has no consent',
  );
  assert.equal(stopping[1]!.message, "No consent to send to School is recorded. Record it, with its date, in the client's consent register.");
  const f = client();
  f.consent.receivers.school = { consent: 'yes', date: '2026-11-10', notes: '' };
  assert.deepEqual(blockers(check(written(fillReport(t, f, { date: DATE, settings: SETTINGS })), f, t), [], SETTINGS), []);
});

test("an age or date that disagrees with the file's dates is flagged", () => {
  const base = written(fillReport(template(), client(), { date: DATE, settings: SETTINGS }));
  const flagged = (words: string) => check(withOt(base, 'Interpretation', words)).filter((p) => p.kind === 'age' || p.kind === 'date').map((p) => p.kind);
  // Rowan was born on 3 August 2018: 8;3 on 1 December 2026 and 8;4 on the report date.
  assert.deepEqual(flagged('Rowie, aged 8, was assessed at 8;3.'), []);
  assert.deepEqual(flagged('Rowie was 8 years 4 months old on the report date.'), []);
  assert.deepEqual(flagged('Rowie, aged 9, writes slowly.'), ['age']);
  assert.deepEqual(flagged('At 7;11 Rowie wrote slowly.'), ['age']);
  assert.deepEqual(flagged('Rowie was seen on 20 December 2026.'), ['date']);
  assert.deepEqual(flagged('Rowie was seen on 1 August 2018.'), ['date']);
  const f = client();
  f.scores[0]!.date = '2026-12-20';
  assert.ok(check(base, f).some((p) => p.kind === 'date' && p.message.includes('after the report')));
});

test("the client's identity-language preference is checked in every sentence", () => {
  const base = written(fillReport(template(), client(), { date: DATE, settings: SETTINGS }));
  const c = withOt(base, 'Interpretation', 'As a child with autism, Rowie likes routine. Rowie is an autistic child who likes trains.');
  const identity = (pref: ClientFile['profile']['identityLanguage'], note = '') => {
    const f = client();
    f.profile.identityLanguage = pref;
    f.profile.identityLanguageNote = note;
    return check(c, f)
      .filter((p) => p.kind === 'identity')
      .map((p) => p.message.split('"')[1]);
  };
  assert.deepEqual(identity('identity-first'), ['child with autism']);
  assert.deepEqual(identity('person-first'), ['autistic child']);
  assert.deepEqual(identity('own-words', 'autistic child'), ['child with autism']);
});

test('family summary sentences over 25 words are flagged, without stopping sign-off', () => {
  const words = (n: number) => Array.from({ length: n }, (_, i) => (i === 0 ? 'Rowie' : 'well')).join(' ') + '.';
  const c = withOt(written(fillReport(template(), client(), { date: DATE, settings: SETTINGS })), 'Summary for the family', `${words(FAMILY_SUMMARY_MAX_WORDS)} ${words(FAMILY_SUMMARY_MAX_WORDS + 1)}`);
  const long = check(c).filter((p) => p.kind === 'long-sentence');
  assert.equal(long.length, 1);
  assert.match(long[0]!.message, /has 26 words/);
  assert.equal(long[0]!.blocking, false);
  // The same sentence in a section that is not the family summary is not flagged.
  assert.equal(check(withOt(c, 'Interpretation', words(40))).filter((p) => p.kind === 'long-sentence').length, 1);
});

function draftReport(): Report {
  const t = template();
  return { version: 1, clientId: 'c_1', template: t, date: DATE, timeEntryId: null, draft: written(fillReport(t, client(), { date: DATE, settings: SETTINGS })), signed: [] };
}

test("sign-off adds the OT's name, qualification, registration number and date, and locks that version", () => {
  const r = draftReport();
  assert.throws(() => signReport(r, client(), { ...SETTINGS, registration: '' }, DATE), (e: unknown) => e instanceof SignOffError && e.problems.some((p) => p.kind === 'signer'));
  const signed = signReport(r, client(), SETTINGS, '2026-12-19');
  assert.equal(signed.draft, null);
  assert.deepEqual(signed.signed[0]!.signer, { name: 'Alex Example', qualification: 'BOccThy', registration: 'OCC-EXAMPLE' });
  assert.equal(signed.signed[0]!.signedOn, '2026-12-19');
  assert.throws(() => signReport(signed, client(), SETTINGS, DATE), /already signed/);
  // A new version is a copy: changing it leaves the signed one as it was.
  const next = newVersion(signed);
  const ot = next.draft!.sections.find((s) => s.kind === 'ot')!;
  assert.ok(ot.kind === 'ot');
  ot.text = 'Changed after signing.';
  assert.equal(text(signed.signed[0]!.content.sections.find((s) => s.id === ot.id)!), 'Rowie dresses with prompts.');
  assert.equal(signReport(next, client(), SETTINGS, DATE).signed.length, 2);
});

test('a report with an unresolved problem cannot be signed', () => {
  const r = draftReport();
  r.draft = withOt(r.draft!, 'Recommendations', '');
  assert.throws(() => signReport(r, client(), SETTINGS, DATE), (e: unknown) => e instanceof SignOffError && e.problems.map((p) => p.kind).join() === 'empty-ot');
});

test('export file names default to initials, report type and date', () => {
  assert.equal(exportFileName(client(), 'Paediatric initial assessment', DATE), 'RP-paediatric-initial-assessment-2026-12-18');
  assert.equal(exportFileName(client(), 'Medicare item 82010 letter', DATE, 2), 'RP-medicare-item-82010-letter-2026-12-18-v2');
});

/** A 2 by 1 pixel PNG, standing in for a practice logo. */
const PNG = Uint8Array.from(Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAIAAAABCAIAAAB7QOjdAAAAD0lEQVR4nGOQz684cecZAAnCA5HZIBn9AAAAAElFTkSuQmCC', 'base64'));

/** A 3 by 2 pixel JPEG as a browser's canvas writes one, with its colour profile before the frame header. */
const JPEG = Uint8Array.from(Buffer.from('/9j/4AAQSkZJRgABAQAAAQABAAD/4gHYSUNDX1BST0ZJTEUAAQEAAAHIAAAAAAQwAABtbnRyUkdCIFhZWiAH4AABAAEAAAAAAABhY3NwAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAQAA9tYAAQAAAADTLQAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAlkZXNjAAAA8AAAACRyWFlaAAABFAAAABRnWFlaAAABKAAAABRiWFlaAAABPAAAABR3dHB0AAABUAAAABRyVFJDAAABZAAAAChnVFJDAAABZAAAAChiVFJDAAABZAAAAChjcHJ0AAABjAAAADxtbHVjAAAAAAAAAAEAAAAMZW5VUwAAAAgAAAAcAHMAUgBHAEJYWVogAAAAAAAAb6IAADj1AAADkFhZWiAAAAAAAABimQAAt4UAABjaWFlaIAAAAAAAACSgAAAPhAAAts9YWVogAAAAAAAA9tYAAQAAAADTLXBhcmEAAAAAAAQAAAACZmYAAPKnAAANWQAAE9AAAApbAAAAAAAAAABtbHVjAAAAAAAAAAEAAAAMZW5VUwAAACAAAAAcAEcAbwBvAGcAbABlACAASQBuAGMALgAgADIAMAAxADb/2wBDAAYEBQYFBAYGBQYHBwYIChAKCgkJChQODwwQFxQYGBcUFhYaHSUfGhsjHBYWICwgIyYnKSopGR8tMC0oMCUoKSj/2wBDAQcHBwoIChMKChMoGhYaKCgoKCgoKCgoKCgoKCgoKCgoKCgoKCgoKCgoKCgoKCgoKCgoKCgoKCgoKCgoKCgoKCj/wAARCAACAAMDASIAAhEBAxEB/8QAFQABAQAAAAAAAAAAAAAAAAAAAAb/xAAUEAEAAAAAAAAAAAAAAAAAAAAA/8QAFQEBAQAAAAAAAAAAAAAAAAAABQb/xAAUEQEAAAAAAAAAAAAAAAAAAAAA/9oADAMBAAIRAxEAPwCKAKpB/9k=', 'base64'));

test("the logo's size is read from its PNG or JPEG header, and anything else is refused", () => {
  assert.deepEqual(imageSize(PNG), { type: 'png', width: 2, height: 1 });
  assert.deepEqual(imageSize(JPEG), { type: 'jpg', width: 3, height: 2 });
  assert.equal(imageSize(new TextEncoder().encode('not an image at all, just text')), null);
});

test('the DOCX holds the letterhead and logo in its page header, then the signed report and sign-off', async () => {
  const r = draftReport();
  r.template.letterhead = { lines: 'Riverbend Kids OT (made up)\n1 Example Street, Exampleton', logo: true };
  const signed = signReport(r, client(), SETTINGS, DATE);
  const l = layout(signed, signed.signed[0]!, client());
  const files = unzipSync(new Uint8Array(await Packer.toBuffer(docxDocument(l, { type: 'png', data: PNG, width: 2, height: 1 }))));
  const xml = (name: string) => strFromU8(files[name]!);
  const header = Object.keys(files).find((n) => /^word\/header\d+\.xml$/.test(n))!;
  assert.match(xml(header), /Riverbend Kids OT \(made up\)/);
  assert.match(xml(header), /1 Example Street, Exampleton/);
  assert.ok(Object.keys(files).some((n) => n.startsWith('word/media/')), 'the logo is in the file');
  const doc = xml('word/document.xml');
  for (const words of ['Paediatric initial assessment', 'Identifying details', 'Fine manual control', 'Rowie dresses with prompts.', 'Alex Example, BOccThy', 'Registration number: OCC-EXAMPLE', 'Signed on 18 December 2026']) {
    assert.ok(doc.includes(words), words);
  }
  assert.ok(doc.indexOf('Identifying details') < doc.indexOf('Recommendations'), 'sections keep the template order');
});

test('the rich-text copy keeps headings, paragraphs and tables, escapes the text, and has a plain-text twin', () => {
  const r = draftReport();
  r.draft = withOt(r.draft!, 'Recommendations', 'Practise buttons <5 min> daily & review.');
  const signed = signReport({ ...r, draft: { ...r.draft!, confirmed: check(r.draft!).filter((p) => p.confirmable).map((p) => p.id) } }, client(), SETTINGS, DATE);
  const l = layout(signed, signed.signed[0]!, client());
  const html = richTextHtml(l);
  assert.match(html, /^<h1>Paediatric initial assessment<\/h1>/);
  assert.match(html, /<h2>Recommendations<\/h2>\n<p>Practise buttons &lt;5 min&gt; daily &amp; review.<\/p>/);
  assert.match(html, /<th>Standard<\/th>.*<td>78<\/td>/s);
  assert.doesNotMatch(html, /<th>T<\/th>/, 'columns no row fills are left out');
  assert.doesNotMatch(html, /Riverbend/, 'the letterhead stays out of a paste into the practice record');
  const plain = plainText(l);
  assert.match(plain, /Practise buttons <5 min> daily & review\./);
  assert.match(plain, /Assessment\tDate\tAge\tScore\tStandard\tScaled\tPercentile\tConfidence interval\tPublisher's label/);
});

test('sections move up and down by one place, and stay put at the ends', () => {
  const s = template().sections;
  const titles = (x: Section[]) => x.map((y) => y.title).slice(0, 3);
  assert.deepEqual(titles(moveSection(s, 1, -1)), ['Summary for the family', 'Identifying details', 'Reason for referral']);
  assert.deepEqual(titles(moveSection(s, 0, 1)), ['Summary for the family', 'Identifying details', 'Reason for referral']);
  assert.equal(moveSection(s, 0, -1), s);
  assert.equal(moveSection(s, s.length - 1, 1), s);
});

test('the starter fills with nothing missing for a complete made-up file', () => {
  const c = fillReport(template(), client(), { date: DATE, settings: SETTINGS });
  for (const s of c.sections) assert.ok(!text(s).includes(MISSING_PREFIX), s.title);
});
