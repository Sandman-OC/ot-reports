// A signed version laid out for export, and the rich-text export built from
// it (HTML with a plain-text twin) for pasting into practice software. DOCX
// is in docx.ts; PDF goes through the browser's print of the same layout
// (ui/Reports.tsx, ReportDocument).
import type { ClientFile } from '../client/model.ts';
import { reportTypeLabel } from '../timelog/timelog.ts';
import { paragraphsOf, receiverLabel, type FilledTable, type Report, type SignedVersion } from './report.ts';
import { longDate } from './text.ts';

export interface Layout {
  /** The practice's letterhead lines. */
  letterhead: string[];
  /** Whether the letterhead shows the logo, when there is one. */
  logo: boolean;
  title: string;
  /** Who it is about and for, under the title. */
  subtitle: string;
  sections: { title: string; paragraphs: string[]; table: FilledTable | null }[];
  signature: string[];
}

export function layout(report: Report, version: SignedVersion, file: ClientFile): Layout {
  const p = file.profile;
  return {
    letterhead: report.template.letterhead.lines
      .split(/\r?\n/)
      .map((l) => l.trim())
      .filter(Boolean),
    logo: report.template.letterhead.logo,
    title: reportTypeLabel(report.template.reportType),
    subtitle: `${p.givenName} ${p.familyName}`.trim() + ` · For ${receiverLabel(report.template.receiver)} · ${longDate(version.date)}${version.number > 1 ? ` · Version ${version.number}` : ''}`,
    sections: version.content.sections
      .map((s) => ({ title: s.title, paragraphs: paragraphsOf(s), table: s.kind === 'table' ? s.table : null }))
      .filter((s) => s.paragraphs.length || (s.table && s.table.rows.length)),
    signature: [
      `${version.signer.name}, ${version.signer.qualification}`,
      `Registration number: ${version.signer.registration}`,
      `Signed on ${longDate(version.signedOn)}`,
    ],
  };
}

/** Cells as plain table text: a table with only the columns some row fills. */
export function visibleColumns(table: FilledTable): number[] {
  return table.head.map((_, i) => i).filter((i) => table.rows.some((r) => (r.cells[i] ?? '').trim()));
}

const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

/**
 * The report as HTML for the clipboard. Practice software keeps headings,
 * paragraphs and tables from pasted HTML; the letterhead is left out, since
 * the record it is pasted into carries the practice's own.
 */
export function richTextHtml(l: Layout): string {
  const out = [`<h1>${esc(l.title)}</h1>`, `<p>${esc(l.subtitle)}</p>`];
  for (const s of l.sections) {
    out.push(`<h2>${esc(s.title)}</h2>`);
    for (const p of s.paragraphs) out.push(`<p>${esc(p)}</p>`);
    if (s.table && s.table.rows.length) {
      const cols = visibleColumns(s.table);
      out.push(
        '<table border="1" cellpadding="4" cellspacing="0">',
        `<tr>${cols.map((i) => `<th>${esc(s.table!.head[i]!)}</th>`).join('')}</tr>`,
        ...s.table.rows.map((r) => `<tr>${cols.map((i) => `<td>${esc(r.cells[i] ?? '')}</td>`).join('')}</tr>`),
        '</table>',
      );
    }
  }
  out.push('<h2>Sign-off</h2>', ...l.signature.map((line) => `<p>${esc(line)}</p>`));
  return out.join('\n');
}

/** The same report as plain text, for software that takes no formatting. */
export function plainText(l: Layout): string {
  const out = [l.title, l.subtitle, ''];
  for (const s of l.sections) {
    out.push(s.title, ...s.paragraphs);
    if (s.table && s.table.rows.length) {
      const cols = visibleColumns(s.table);
      out.push(cols.map((i) => s.table!.head[i]).join('\t'), ...s.table.rows.map((r) => cols.map((i) => r.cells[i] ?? '').join('\t')));
    }
    out.push('');
  }
  out.push('Sign-off', ...l.signature);
  return out.join('\n');
}
