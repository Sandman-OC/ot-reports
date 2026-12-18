// The DOCX export: a signed report with the practice's letterhead in the page
// header. Loaded only when the OT saves one, since the docx package is most
// of the app's code.
import { BorderStyle, Document, Header, HeadingLevel, ImageRun, Packer, Paragraph, Table, TableCell, TableRow, TextRun, WidthType } from 'docx';
import { visibleColumns, type Layout } from './export.ts';

export interface LogoImage {
  type: 'png' | 'jpg';
  data: Uint8Array;
  width: number;
  height: number;
}

/**
 * A PNG's or JPEG's size in pixels, read from its header, or null when the
 * bytes are neither. Read from the bytes rather than by decoding, so a
 * signed report's export does not depend on the browser's image decoder.
 */
export function imageSize(data: Uint8Array): { type: 'png' | 'jpg'; width: number; height: number } | null {
  const view = new DataView(data.buffer, data.byteOffset, data.byteLength);
  if (data.length >= 24 && view.getUint32(0) === 0x89504e47 && view.getUint32(12) === 0x49484452) {
    return { type: 'png', width: view.getUint32(16), height: view.getUint32(20) };
  }
  if (data.length >= 4 && view.getUint16(0) === 0xffd8) {
    let i = 2;
    while (i + 9 < data.length) {
      if (data[i] !== 0xff) return null;
      const marker = data[i + 1]!;
      const length = view.getUint16(i + 2);
      // Start-of-frame markers (C0 to CF, less C4, C8 and CC) hold the size.
      if (marker >= 0xc0 && marker <= 0xcf && marker !== 0xc4 && marker !== 0xc8 && marker !== 0xcc) {
        return { type: 'jpg', height: view.getUint16(i + 5), width: view.getUint16(i + 7) };
      }
      i += 2 + length;
    }
  }
  return null;
}

/** The logo's height on the page, in pixels at 96 to the inch. */
const LOGO_HEIGHT = 56;

export function docxDocument(l: Layout, logo: LogoImage | null): Document {
  const headerChildren: Paragraph[] = [];
  if (l.logo && logo) {
    const width = Math.round((logo.width / logo.height) * LOGO_HEIGHT);
    headerChildren.push(new Paragraph({ children: [new ImageRun({ type: logo.type, data: logo.data, transformation: { width, height: LOGO_HEIGHT }, altText: { name: 'Logo', description: 'Practice logo', title: 'Logo' } })] }));
  }
  l.letterhead.forEach((line, i) => headerChildren.push(new Paragraph({ children: [new TextRun({ text: line, bold: i === 0, size: i === 0 ? 24 : 18 })] })));

  const body: (Paragraph | Table)[] = [new Paragraph({ text: l.title, heading: HeadingLevel.TITLE }), new Paragraph({ text: l.subtitle })];
  for (const s of l.sections) {
    body.push(new Paragraph({ text: s.title, heading: HeadingLevel.HEADING_1 }));
    for (const p of s.paragraphs) body.push(new Paragraph({ text: p }));
    if (s.table && s.table.rows.length) {
      const cols = visibleColumns(s.table);
      const border = { style: BorderStyle.SINGLE, size: 4, color: '999999' };
      const cell = (text: string, bold = false) =>
        new TableCell({ borders: { top: border, bottom: border, left: border, right: border }, children: [new Paragraph({ children: [new TextRun({ text, bold })] })] });
      body.push(
        new Table({
          width: { size: 100, type: WidthType.PERCENTAGE },
          rows: [new TableRow({ tableHeader: true, children: cols.map((i) => cell(s.table!.head[i]!, true)) }), ...s.table.rows.map((r) => new TableRow({ children: cols.map((i) => cell(r.cells[i] ?? '')) }))],
        }),
      );
    }
  }
  body.push(new Paragraph({ text: 'Sign-off', heading: HeadingLevel.HEADING_1 }));
  for (const line of l.signature) body.push(new Paragraph({ text: line }));

  return new Document({
    creator: '',
    title: l.title,
    description: '',
    sections: [{ headers: headerChildren.length ? { default: new Header({ children: headerChildren }) } : undefined, children: body }],
    styles: { default: { document: { run: { font: 'Calibri', size: 22 } } } },
  });
}

export async function docxBlob(l: Layout, logo: LogoImage | null): Promise<Blob> {
  return Packer.toBlob(docxDocument(l, logo));
}

