// The built-in templates and phrase banks (docs/PLAN.md, piece 6), filled
// with the made-up sample client. The plan's two tests: every placeholder
// resolves for the made-up client, and no template holds a
// score-to-recommendation rule. The rest pin what the plan asks of the
// templates: the NDIA's progress headings, the NCCD evidence statements, a
// description for each of the 17 tools, and identity-first wording.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { sampleReportClient, SAMPLE_REPORT_DATE } from '../src/client/sample.ts';
import { TOOLS } from '../src/client/tools.ts';
import { checkReport, IDENTITY_PATTERNS } from '../src/report/checks.ts';
import { BUILT_IN, builtInTemplate } from '../src/report/library.ts';
import { DEFAULT_PHRASES } from '../src/report/phrases.ts';
import { fillReport, MISSING_PREFIX, paragraphsOf, PLACEHOLDERS, placeholderValues, type ReportContent } from '../src/report/report.ts';
import { starterTemplate } from '../src/report/starter.ts';
import type { Template } from '../src/report/template.ts';
import type { Settings } from '../src/ui/records.ts';

const SETTINGS: Settings = { name: 'Alex Example', qualification: 'BOccThy', registration: 'OCC-EXAMPLE', practice: 'Riverbend Kids OT (made up)', idleMinutes: 10 };
const ctx = { date: SAMPLE_REPORT_DATE, settings: SETTINGS };
const templates = () => BUILT_IN.map((b) => builtInTemplate(b.type, SETTINGS.practice));
const text = (c: ReportContent) => c.sections.map((s) => `${s.title}\n${paragraphsOf(s).join('\n')}${s.kind === 'table' ? `\n${s.table.rows.map((r) => r.cells.join('|')).join('\n')}` : ''}`).join('\n\n');
const titles = (t: Template) => t.sections.map((s) => s.title);

test('there is a built-in template for each of the six report types chosen for release 1', () => {
  assert.deepEqual(
    BUILT_IN.map((b) => b.type),
    ['paed', 'ndis-progress', 'school', 'fca', 'at', 'medicare'],
  );
});

test('every placeholder in every built-in template resolves for the made-up sample client', () => {
  const file = sampleReportClient();
  for (const t of templates()) {
    const values = placeholderValues(file, t, ctx);
    for (const s of t.sections) {
      if (s.kind !== 'fixed') continue;
      for (const [, name] of s.text.matchAll(/\{([\w.]+)\}/g)) {
        assert.ok(PLACEHOLDERS.some((p) => p.id === name), `${t.name} / ${s.title}: {${name}} is not a placeholder`);
        assert.notEqual(values[name!]!.trim(), '', `${t.name} / ${s.title}: {${name}} is empty for the sample client`);
      }
    }
    const filled = fillReport(t, file, ctx);
    assert.ok(!text(filled).includes(MISSING_PREFIX), t.name);
    assert.deepEqual(
      checkReport({ content: filled, template: t, file, date: SAMPLE_REPORT_DATE, settings: SETTINGS }).filter((p) => p.kind !== 'empty-ot' && p.kind !== 'unused'),
      [],
      `${t.name}: nothing but the OT's own sections stands between the filled template and sign-off`,
    );
  }
});

test('no built-in template holds a score-to-recommendation rule: changing every score changes only the scores', () => {
  // A rule would write different words, or fill the OT's sections, for a different score.
  const low = sampleReportClient();
  const high = sampleReportClient();
  for (const s of high.scores)
    for (const r of s.rows) {
      for (const k of ['standard', 'scaled', 't', 'percentile', 'ciLow', 'ciHigh'] as const) if (r[k]) r[k] = String(Number(r[k]) + 37);
      if (r.band) r.band = 'Another label';
    }
  const typed = (f: typeof low) => [...new Set(f.scores.flatMap((s) => s.rows.flatMap((r) => [r.standard, r.scaled, r.t, r.percentile, r.ciLow, r.ciHigh, r.band].filter(Boolean))))];
  // Typed values are masked only where a score is written: in a sentence written
  // from a score entry and in a score table's cells. Every other sentence must
  // match word for word.
  const neutral = (c: ReportContent, f: typeof low) => {
    const values = typed(f);
    const mask = (s: string) => values.reduce((out, v) => out.replace(new RegExp(`(?<![\\w.])${v.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}(?![\\w])`, 'g'), '<score>'), s);
    return c.sections.map((s) => {
      if (s.kind === 'text') return s.paragraphs.map((p) => p.map((x) => (x.refs.some((r) => r.startsWith('score:')) ? mask(x.text) : x.text)));
      if (s.kind === 'table') return s.table.rows.map((r) => r.cells.map((cell) => (r.refs.some((x) => x.startsWith('score:')) ? mask(cell) : cell)));
      return s;
    });
  };
  for (const t of templates()) {
    const a = fillReport(t, low, ctx);
    const b = fillReport(t, high, ctx);
    assert.notEqual(text(a), text(b), `${t.name}: the scores themselves appear`);
    assert.deepEqual(neutral(a, low), neutral(b, high), t.name);
    for (const s of [...a.sections, ...b.sections]) if (s.kind === 'ot') assert.equal(s.text, '', `${t.name} / ${s.title} starts empty`);
    for (const s of t.sections) if (/recommend|support|adjustment|plan and|hours/i.test(s.title)) assert.equal(s.kind, 'ot', `${t.name} / ${s.title} is the OT's to write`);
  }
});

test("the NDIS progress template has the NDIA's plan reassessment headings", () => {
  const t = builtInTemplate('ndis-progress', SETTINGS.practice);
  for (const heading of [
    'Service details',
    'Functional capacity at the start of the plan period',
    'Progress towards goals',
    'Barriers, challenges and risks',
    'Informal, community and mainstream supports',
    'Recommendations for the next plan period',
  ])
    assert.ok(titles(t).includes(heading), heading);
  assert.equal(t.receiver, 'ndia');
});

test("the school template states the NCCD evidence: the OT's qualification, the assessment date and the functional impact", () => {
  const t = builtInTemplate('school', SETTINGS.practice);
  const c = fillReport(t, sampleReportClient(), ctx);
  const evidence = paragraphsOf(c.sections.find((s) => s.title === 'Evidence for the school (NCCD)')!).join(' ');
  assert.match(evidence, /carried out by Alex Example, BOccThy, an occupational therapist \(registration number OCC-EXAMPLE\)/);
  assert.match(evidence, /was assessed on 24 November 2026\./);
  assert.equal(t.sections.find((s) => s.title === 'Functional impact at school')?.kind, 'ot');
});

test('every one of the 17 tools has a description, and a recorded tool is described once with its dates', () => {
  assert.equal(TOOLS.length, 17);
  for (const tool of TOOLS) assert.match(DEFAULT_PHRASES[`tool.${tool.id}`] ?? '', /^The \{tool\}.* was completed on \{date\}\. \S/, tool.id);
  const c = fillReport(builtInTemplate('paed', SETTINGS.practice), sampleReportClient(), ctx);
  const used = paragraphsOf(c.sections.find((s) => s.title === 'Assessments used')!).join(' ');
  assert.equal(used.match(/The BOT-3 \(Bruininks-Oseretsky Test of Motor Proficiency, third edition\) was completed on 24 November 2026\./g)?.length, 1);
  assert.match(used, /The Sensory Profile 2 was completed on 24 November 2026\./);
});

test("a score sentence quotes the publisher's label exactly as the OT typed it", () => {
  const c = fillReport(builtInTemplate('paed', SETTINGS.practice), sampleReportClient(), ctx);
  const results = paragraphsOf(c.sections.find((s) => s.title === 'Standardised assessment results')!).join(' ');
  assert.match(results, /the publisher's label for Omar's Sensitivity was "More often than most children"\./);
  assert.match(results, /Omar's Fine manual control standard score was 81 \(90% confidence interval 75 to 88\), percentile rank 10\. The publisher's label for this score is "Below average"\./);
});

test('each template says who the report is for, in the receiver wording', () => {
  for (const t of templates()) {
    const c = fillReport(t, sampleReportClient(), ctx);
    assert.ok(text(c).includes(DEFAULT_PHRASES[`receiver.${t.receiver}`].replaceAll('{name}', 'Omar')), t.name);
  }
});

test('built-in wording is identity-first: no fixed text, prompt or phrase uses a person-first phrase', () => {
  const words = [...Object.values(DEFAULT_PHRASES), ...templates().flatMap((t) => t.sections.flatMap((s) => [s.title, s.kind === 'fixed' ? s.text : '', s.kind === 'ot' ? s.prompt : '']))];
  for (const w of words) for (const re of IDENTITY_PATTERNS['person-first']) assert.doesNotMatch(w, re);
});

test('a template saved before the tool descriptions existed still describes its tools, from the default bank', () => {
  const t = starterTemplate('Old template', 'paed', 'family', SETTINGS.practice);
  t.phrases = Object.fromEntries(Object.entries(t.phrases).filter(([k]) => !k.startsWith('tool.') && !k.startsWith('receiver.'))) as Template['phrases'];
  t.sections.push({ id: 's_tools', kind: 'phrases', title: 'Assessments used', source: 'tools', sources: [], domains: [] });
  const c = fillReport(t, sampleReportClient(), ctx);
  assert.match(paragraphsOf(c.sections.at(-1)!).join(' '), /^The BOT-3 \(Bruininks-Oseretsky/);
});
