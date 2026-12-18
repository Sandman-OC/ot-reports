// Reports: make one from a template and a client's file, edit any sentence,
// write the OT's own sections beside the entries relevant to them, run the
// checks, sign, and export the signed version. Each report is one encrypted
// record of kind 'report' under its client's id.
import { useEffect, useMemo, useRef, useState, type FormEvent, type KeyboardEvent } from 'react';
import { createPortal } from 'react-dom';
import { fullName, type ClientFile } from '../client/model.ts';
import { blockers, checkReport, type Problem } from '../report/checks.ts';
import { layout, plainText, richTextHtml, visibleColumns, type Layout } from '../report/export.ts';
import {
  currentContent,
  entries,
  fillReport,
  isEdited,
  newVersion,
  refillReport,
  relevantEntries,
  REPORT_KIND,
  reportId,
  reportTitle,
  type FilledSection,
  type FilledTable,
  type Report,
  type ReportContent,
  type Sentence,
} from '../report/report.ts';
import { exportFileName, signReport, SignOffError } from '../report/signoff.ts';
import type { Template } from '../report/template.ts';
import { longDate } from '../report/text.ts';
import { reportTypeLabel, startAppEntry } from '../timelog/timelog.ts';
import { useWritingTime } from '../timelog/useWritingTime.ts';
import { fromBase64 } from '../vault/crypto.ts';
import type { PlainRecord, Vault } from '../vault/vault.ts';
import { localDate, saveBlob } from './files.ts';
import type { Client, Logo, Settings } from './records.ts';

interface Shared {
  vault: Vault;
  clients: PlainRecord<Client>[];
  settings: Settings;
  logo: Logo | null;
  reload: () => Promise<void>;
}

const statusOf = (r: Report) => (r.draft ? (r.signed.length ? `Draft of version ${r.signed.length + 1}` : 'Draft') : `Signed, version ${r.signed.length}`);

export function Reports({ reports, templates, ...shared }: Shared & { reports: PlainRecord<Report>[]; templates: PlainRecord<Template>[] }) {
  const { vault, clients, settings, reload } = shared;
  const [openId, setOpenId] = useState<string | null>(null);
  const [clientId, setClientId] = useState('');
  const [templateId, setTemplateId] = useState('');
  const [date, setDate] = useState(localDate());
  const [confirming, setConfirming] = useState<string | null>(null);
  const [error, setError] = useState('');
  const open = reports.find((r) => r.id === openId);
  const openClient = open && clients.find((c) => c.id === open.value.clientId);
  if (open && openClient) return <ReportEditor key={open.id} record={open} client={openClient.value} {...shared} onClose={() => (setOpenId(null), void reload())} />;

  const create = async (e: FormEvent) => {
    e.preventDefault();
    setError('');
    const client = clients.find((c) => c.id === clientId);
    const template = templates.find((t) => t.id === templateId);
    if (!client || !template) return setError('Choose a client and a template.');
    try {
      const time = await startAppEntry(vault, template.value.reportType, date);
      const report: Report = {
        version: 1,
        clientId: client.id,
        template: structuredClone(template.value),
        date,
        timeEntryId: time.id,
        draft: fillReport(template.value, client.value, { date, settings }),
        signed: [],
      };
      const id = reportId(client.id);
      await vault.put(id, REPORT_KIND, report);
      await reload();
      setOpenId(id);
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    }
  };

  const nameOf = (id: string) => {
    const c = clients.find((x) => x.id === id);
    return c ? fullName(c.value.profile) : 'Unknown client';
  };

  return (
    <section className="panel" aria-labelledby="reports-heading">
      <h2 id="reports-heading">Reports</h2>
      <p className="muted">A report is filled from a template and one client's file. You write the sections that need your judgement, check it, sign it, then save it as Word or PDF or copy it.</p>
      {templates.length === 0 ? (
        <p>Make a template below first.</p>
      ) : (
        <form onSubmit={create} aria-label="New report">
          <div className="fields">
            <label htmlFor="report-client">Client</label>
            <select id="report-client" value={clientId} onChange={(e) => setClientId(e.target.value)} required>
              <option value="">Choose a client</option>
              {clients.map((c) => (
                <option key={c.id} value={c.id}>
                  {fullName(c.value.profile)}
                </option>
              ))}
            </select>
            <label htmlFor="report-template">Template</label>
            <select id="report-template" value={templateId} onChange={(e) => setTemplateId(e.target.value)} required>
              <option value="">Choose a template</option>
              {templates.map((t) => (
                <option key={t.id} value={t.id}>
                  {t.value.name}
                </option>
              ))}
            </select>
            <label htmlFor="report-date">Report date</label>
            <input id="report-date" type="date" value={date} onChange={(e) => setDate(e.target.value)} required />
          </div>
          {error && (
            <p className="error" role="alert">
              {error}
            </p>
          )}
          <button type="submit">Start the report</button>
        </form>
      )}
      {reports.length > 0 && (
        <ul className="report-list">
          {reports.map((r) => {
            const label = `${nameOf(r.value.clientId)}: ${r.value.template.name}`;
            return (
              <li key={r.id}>
                <span>
                  <strong>{label}</strong>{' '}
                  <span className="muted">
                    {reportTypeLabel(r.value.template.reportType)}, {longDate(r.value.date)}. {statusOf(r.value)}.
                  </span>
                </span>
                {confirming === r.id ? (
                  <span className="row" role="group" aria-label="Confirm deleting this report">
                    <span>Delete this report and its signed versions from this computer? Exported files are not changed.</span>
                    <button
                      type="button"
                      className="danger"
                      onClick={async () => {
                        await vault.deleteRecord(r.id);
                        setConfirming(null);
                        await reload();
                      }}
                    >
                      Delete report
                    </button>
                    <button type="button" className="secondary" onClick={() => setConfirming(null)}>
                      Cancel
                    </button>
                  </span>
                ) : (
                  <span className="row">
                    <button type="button" onClick={() => setOpenId(r.id)} aria-label={`Open ${label}`}>
                      Open
                    </button>
                    <button type="button" className="secondary" onClick={() => setConfirming(r.id)} aria-label={`Delete ${label}`}>
                      Delete…
                    </button>
                  </span>
                )}
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}

function ReportEditor({ record, client, vault, settings, logo, onClose }: Shared & { record: PlainRecord<Report>; client: ClientFile; onClose: () => void }) {
  const [report, setReport] = useState(record.value);
  const [status, setStatus] = useState('');
  const [error, setError] = useState('');
  const writes = useRef(Promise.resolve());
  const latest = useRef(report);
  const save = (next: Report, what: string) => {
    latest.current = next;
    setReport(next);
    setError('');
    writes.current = writes.current.then(async () => {
      try {
        await vault.put(record.id, REPORT_KIND, latest.current);
        setStatus(`${what} Saved.`);
      } catch (e) {
        setError(`Not saved: ${e instanceof Error ? e.message : String(e)}`);
      }
    });
  };
  const setDraft = (draft: ReportContent, what: string) => save({ ...latest.current, draft }, what);

  const area = useRef<HTMLDivElement>(null);
  useWritingTime(vault, report.draft ? report.timeEntryId : null, area);

  const name = fullName(client.profile);
  const draft = report.draft;
  const problems = useMemo(() => (draft ? checkReport({ content: draft, template: report.template, file: client, date: report.date, settings }) : []), [draft, report.template, report.date, client, settings]);
  const stopping = draft ? blockers(problems, draft.confirmed, settings) : [];
  const all = useMemo(() => entries(client), [client]);

  return (
    <section className="panel report-editor" aria-labelledby="report-heading">
      <div className="file-head">
        <div>
          <h2 id="report-heading">
            {reportTitle(report)}: {name}
          </h2>
          <p className="muted">
            {report.template.name}. {statusOf(report)}.
          </p>
        </div>
        <button type="button" className="secondary" onClick={onClose}>
          Close report
        </button>
      </div>
      {client.madeUp && <span className="tag">Made-up client</span>}
      <p className="save-status" role="status" data-testid="report-status">
        {status}
      </p>
      {error && (
        <p className="error" role="alert">
          {error}
        </p>
      )}
      {draft ? (
        <>
          <div className="row report-tools">
            <label htmlFor="report-date-edit">Report date</label>
            <input id="report-date-edit" type="date" value={report.date} onChange={(e) => e.target.value && save({ ...latest.current, date: e.target.value }, 'Report date.')} />
            <button
              type="button"
              className="secondary"
              onClick={() => setDraft(refillReport(latest.current.draft!, report.template, client, { date: report.date, settings }), 'Filled again from the client file; your edits are kept.')}
            >
              Fill again from the client file
            </button>
          </div>
          <div className="report-body" ref={area}>
            {draft.sections.map((s) => (
              <DraftSection key={s.id} section={s} all={all} onChange={(next, what) => setDraft({ ...latest.current.draft!, sections: latest.current.draft!.sections.map((x) => (x.id === s.id ? next : x)) }, what)} />
            ))}
          </div>
          <ChecksPanel
            problems={problems}
            confirmed={draft.confirmed}
            stopping={stopping}
            onConfirm={(id, yes) => setDraft({ ...latest.current.draft!, confirmed: yes ? [...latest.current.draft!.confirmed, id] : latest.current.draft!.confirmed.filter((x) => x !== id) }, yes ? 'Confirmed.' : 'Confirmation taken back.')}
          />
          <section className="signoff" aria-labelledby="signoff-heading">
            <h3 id="signoff-heading">Sign-off</h3>
            <p>
              Signing adds {settings.name || 'your name'}, {settings.qualification || 'your qualification'}, registration number {settings.registration || '(not set)'} and today's date, and
              locks this version. A later change starts a new version.
            </p>
            <button
              type="button"
              disabled={stopping.length > 0}
              onClick={() => {
                try {
                  save(signReport(latest.current, client, settings, localDate()), `Version ${latest.current.signed.length + 1} signed and locked.`);
                } catch (e) {
                  setError(e instanceof SignOffError ? e.message : String(e));
                }
              }}
            >
              Sign and lock this version
            </button>
          </section>
        </>
      ) : (
        <SignedView report={report} client={client} logo={logo} onNewVersion={() => save(newVersion(latest.current), `Version ${latest.current.signed.length + 1} started from the signed one.`)} />
      )}
    </section>
  );
}

function DraftSection({ section, all, onChange }: { section: FilledSection; all: ReturnType<typeof entries>; onChange: (s: FilledSection, what: string) => void }) {
  return (
    <section className={`report-section${section.familySummary ? ' family-summary' : ''}`} aria-label={section.title}>
      <h3>{section.title}</h3>
      {section.kind === 'text' &&
        (section.paragraphs.length === 0 ? (
          <p className="muted">The client file has nothing for this section.</p>
        ) : (
          section.paragraphs.map((p, pi) => (
            <p key={pi}>
              {p.map((s, si) => (
                <SentenceView
                  key={s.key}
                  sentence={s}
                  onChange={(text, what) => onChange({ ...section, paragraphs: section.paragraphs.map((q, qi) => (qi === pi ? q.map((x, xi) => (xi === si ? { ...x, text } : x)) : q)) }, what)}
                />
              ))}
            </p>
          ))
        ))}
      {section.kind === 'table' && <ReportTable table={section.table} />}
      {section.kind === 'ot' && <OtSectionView section={section} all={all} onChange={onChange} />}
    </section>
  );
}

function SentenceView({ sentence, onChange }: { sentence: Sentence; onChange: (text: string, what: string) => void }) {
  const [editing, setEditing] = useState(false);
  const [text, setText] = useState(sentence.text);
  const edited = isEdited(sentence);
  const commit = () => {
    setEditing(false);
    const next = text.trim().replace(/\s+/g, ' ');
    if (next !== sentence.text) onChange(next, next ? 'Sentence edited.' : 'Sentence taken out.');
  };
  if (editing)
    return (
      <textarea
        className="sentence-input"
        aria-label="Edit sentence"
        autoFocus
        spellCheck
        autoComplete="off"
        rows={Math.max(2, Math.ceil(text.length / 80))}
        value={text}
        onChange={(e) => setText(e.target.value)}
        onBlur={commit}
        onKeyDown={(e) => {
          if (e.key === 'Enter' && !e.shiftKey) (e.preventDefault(), commit());
          if (e.key === 'Escape') (setText(sentence.text), setEditing(false));
        }}
      />
    );
  const start = () => (setText(sentence.text), setEditing(true));
  const onKey = (e: KeyboardEvent) => (e.key === 'Enter' || e.key === ' ') && (e.preventDefault(), start());
  return (
    <>
      {edited ? (
        <mark className="sentence edited" tabIndex={0} role="button" title="Edited by you. Click to edit again." onClick={start} onKeyDown={onKey} data-testid="edited-sentence">
          {sentence.text || <em>Sentence taken out</em>}
          <span className="edited-label">Edited</span>
        </mark>
      ) : (
        <span className="sentence" tabIndex={0} role="button" title="Click to edit this sentence" onClick={start} onKeyDown={onKey}>
          {sentence.text}
        </span>
      )}
      {edited && (
        <button type="button" className="link undo" onClick={() => onChange(sentence.generated, 'Edit undone.')} aria-label={`Undo edit: ${sentence.generated}`}>
          Undo edit
        </button>
      )}{' '}
    </>
  );
}

function OtSectionView({ section, all, onChange }: { section: Extract<FilledSection, { kind: 'ot' }>; all: ReturnType<typeof entries>; onChange: (s: FilledSection, what: string) => void }) {
  const [text, setText] = useState(section.text);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const current = useRef(section);
  current.current = section;
  const flush = (value: string) => {
    if (timer.current) clearTimeout(timer.current);
    timer.current = null;
    if (value !== current.current.text) onChange({ ...current.current, text: value }, `${section.title}.`);
  };
  useEffect(() => () => void (timer.current && clearTimeout(timer.current)), []);
  const relevant = relevantEntries(section, all);
  const id = `ot-${section.id}`;
  return (
    <div className="ot-section">
      <div>
        {section.prompt && (
          <p className="muted" id={`${id}-prompt`}>
            {section.prompt}
          </p>
        )}
        <label htmlFor={id} className="visually-hidden">
          {section.title}
        </label>
        <textarea
          id={id}
          rows={6}
          spellCheck
          autoComplete="off"
          aria-describedby={section.prompt ? `${id}-prompt` : undefined}
          className={text.trim() ? '' : 'empty'}
          value={text}
          onChange={(e) => {
            const v = e.target.value;
            setText(v);
            if (timer.current) clearTimeout(timer.current);
            timer.current = setTimeout(() => flush(v), 800);
          }}
          onBlur={() => flush(text)}
        />
      </div>
      <aside aria-label={`Client-file entries for ${section.title}`}>
        <h4>From the client file</h4>
        {relevant.length === 0 ? (
          <p className="muted">Nothing in the client file matches this section.</p>
        ) : (
          <ul className="relevant">
            {relevant.map((e) => (
              <li key={e.ref}>
                <label>
                  <input
                    type="checkbox"
                    checked={section.used.includes(e.ref)}
                    onChange={(ev) => onChange({ ...current.current, text, used: ev.target.checked ? [...section.used, e.ref] : section.used.filter((x) => x !== e.ref) }, 'Entry marked.')}
                  />{' '}
                  {e.label}
                </label>
              </li>
            ))}
          </ul>
        )}
        <p className="muted small">Tick an entry once this section uses it.</p>
      </aside>
    </div>
  );
}

function ReportTable({ table }: { table: FilledTable }) {
  if (table.rows.length === 0) return <p className="muted">The client file has nothing for this table.</p>;
  const cols = visibleColumns(table);
  return (
    <div className="table-scroll">
      <table className="report-table">
        <thead>
          <tr>
            {cols.map((i) => (
              <th key={i} scope="col">
                {table.head[i]}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {table.rows.map((r, ri) => (
            <tr key={ri}>
              {cols.map((i) => (
                <td key={i}>{r.cells[i]}</td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function ChecksPanel({ problems, confirmed, stopping, onConfirm }: { problems: Problem[]; confirmed: string[]; stopping: Problem[]; onConfirm: (id: string, yes: boolean) => void }) {
  const blocking = problems.filter((p) => p.blocking);
  const warnings = problems.filter((p) => !p.blocking && p.kind !== 'unused');
  const unused = problems.filter((p) => p.kind === 'unused');
  const signer = stopping.find((p) => p.kind === 'signer');
  return (
    <section className="checks-panel" aria-labelledby="checks-heading" data-testid="checks">
      <h3 id="checks-heading">Checks before sign-off</h3>
      <p role="status" data-testid="checks-summary">
        {stopping.length === 0 ? 'Nothing stops sign-off.' : `${stopping.length} ${stopping.length === 1 ? 'problem stops' : 'problems stop'} sign-off.`}
      </p>
      {(blocking.length > 0 || signer) && (
        <ul className="problems">
          {blocking.map((p) => {
            const isConfirmed = p.confirmable && confirmed.includes(p.id);
            return (
              <li key={p.id} className={isConfirmed ? 'confirmed' : 'blocking'} data-kind={p.kind}>
                {p.sectionTitle && <strong>{p.sectionTitle}: </strong>}
                {p.message}
                {p.confirmable && (
                  <button type="button" className="secondary small" onClick={() => onConfirm(p.id, !isConfirmed)}>
                    {isConfirmed ? 'Take back' : 'This is mine: confirm'}
                  </button>
                )}
              </li>
            );
          })}
          {signer && (
            <li className="blocking" data-kind="signer">
              {signer.message}
            </li>
          )}
        </ul>
      )}
      {warnings.length > 0 && (
        <>
          <h4>To look at</h4>
          <ul className="problems">
            {warnings.map((p) => (
              <li key={p.id} className="to-look" data-kind={p.kind}>
                {p.sectionTitle && <strong>{p.sectionTitle}: </strong>}
                {p.message}
              </li>
            ))}
          </ul>
        </>
      )}
      {unused.length > 0 && (
        <details className="unused" open>
          <summary>
            {unused.length} client-file {unused.length === 1 ? 'entry is' : 'entries are'} not used
          </summary>
          <ul data-testid="unused">
            {unused.map((p) => (
              <li key={p.id}>{p.message.replace(/^Not used in this report: /, '')}</li>
            ))}
          </ul>
        </details>
      )}
    </section>
  );
}

function useLogoUrl(logo: Logo | null): string | null {
  const url = useMemo(() => (logo ? URL.createObjectURL(new Blob([fromBase64(logo.data) as BlobPart], { type: logo.type })) : null), [logo]);
  useEffect(() => () => void (url && URL.revokeObjectURL(url)), [url]);
  return url;
}

/**
 * Puts the report on the clipboard as rich text, with a plain-text twin. The
 * copy command runs first and at once, inside the OT's press: Safari allows a
 * copy only there, and the asynchronous clipboard is the fallback for a
 * browser that refuses the command.
 */
async function copyRichText(html: string, text: string): Promise<void> {
  let wrote = false;
  const onCopy = (e: ClipboardEvent) => {
    if (!e.clipboardData) return;
    e.clipboardData.setData('text/html', html);
    e.clipboardData.setData('text/plain', text);
    e.preventDefault();
    wrote = true;
  };
  document.addEventListener('copy', onCopy);
  try {
    document.execCommand('copy');
  } finally {
    document.removeEventListener('copy', onCopy);
  }
  if (wrote) return;
  if (typeof ClipboardItem === 'undefined' || !navigator.clipboard?.write) throw new Error('This browser did not allow copying.');
  await navigator.clipboard.write([new ClipboardItem({ 'text/html': new Blob([html], { type: 'text/html' }), 'text/plain': new Blob([text], { type: 'text/plain' }) })]);
}

function SignedView({ report, client, logo, onNewVersion }: { report: Report; client: ClientFile; logo: Logo | null; onNewVersion: () => void }) {
  const [shown, setShown] = useState(report.signed.length);
  const version = report.signed[shown - 1]!;
  const l = useMemo(() => layout(report, version, client), [report, version, client]);
  const [fileName, setFileName] = useState(() => exportFileName(client, reportTypeLabel(report.template.reportType), version.date, version.number));
  useEffect(() => setFileName(exportFileName(client, reportTypeLabel(report.template.reportType), version.date, version.number)), [client, report.template.reportType, version]);
  const [note, setNote] = useState('');
  const [problem, setProblem] = useState('');
  const logoUrl = useLogoUrl(l.logo ? logo : null);

  const run = async (what: () => Promise<string>) => {
    setNote('');
    setProblem('');
    try {
      setNote(await what());
    } catch (e) {
      setProblem(e instanceof Error ? e.message : String(e));
    }
  };

  return (
    <>
      <p className="locked" data-testid="locked">
        Version {version.number}, signed on {longDate(version.signedOn)} by {version.signer.name}. It is locked: start a new version to change it.
      </p>
      {report.signed.length > 1 && (
        <div className="row">
          <label htmlFor="version-shown">Version shown</label>
          <select id="version-shown" value={shown} onChange={(e) => setShown(Number(e.target.value))}>
            {report.signed.map((v) => (
              <option key={v.number} value={v.number}>
                Version {v.number}, signed {longDate(v.signedOn)}
              </option>
            ))}
          </select>
        </div>
      )}
      <section className="exports" aria-labelledby="exports-heading">
        <h3 id="exports-heading">Save or copy</h3>
        <p className="muted">Save files only to storage your practice approves. The file name holds the client's initials, the report type and the date.</p>
        <div className="fields">
          <label htmlFor="export-name">File name</label>
          <input id="export-name" autoComplete="off" spellCheck={false} value={fileName} onChange={(e) => setFileName(e.target.value)} />
        </div>
        <div className="row">
          <button
            type="button"
            onClick={() =>
              run(async () => {
                const { docxBlob, imageSize } = await import('../report/docx.ts');
                let image = null;
                if (l.logo && logo) {
                  const data = fromBase64(logo.data);
                  const size = imageSize(data);
                  if (!size) throw new Error('The logo in Settings could not be read. Choose it again, or turn the logo off in the template.');
                  image = { ...size, data };
                }
                saveBlob(`${fileName}.docx`, await docxBlob(l, image));
                return `Saved ${fileName}.docx.`;
              })
            }
          >
            Save as Word (DOCX)
          </button>
          <button
            type="button"
            onClick={() =>
              run(async () => {
                const before = document.title;
                // The browser offers the page's title as the PDF's file name.
                document.title = fileName;
                window.addEventListener('afterprint', () => (document.title = before), { once: true });
                window.print();
                return 'Choose Save as PDF in the print window.';
              })
            }
          >
            Print or save as PDF
          </button>
          <button
            type="button"
            onClick={() =>
              run(async () => {
                await copyRichText(richTextHtml(l), plainText(l));
                return 'Copied. Paste it into your practice software.';
              })
            }
          >
            Copy for practice software
          </button>
        </div>
        {note && (
          <p role="status" data-testid="export-status">
            {note}
          </p>
        )}
        {problem && (
          <p className="error" role="alert">
            {problem}
          </p>
        )}
      </section>
      <ReportDocument layout={l} logoUrl={logoUrl} className="signed-report" />
      {createPortal(<ReportDocument layout={l} logoUrl={logoUrl} className="print-report" />, document.body)}
      {shown === report.signed.length && (
        <button type="button" className="secondary" onClick={onNewVersion}>
          Start version {report.signed.length + 1}
        </button>
      )}
    </>
  );
}

/** The signed report as a document: on screen, and in the print stylesheet as the only thing printed. */
function ReportDocument({ layout: l, logoUrl, className }: { layout: Layout; logoUrl: string | null; className: string }) {
  return (
    <article className={className} aria-label={className === 'print-report' ? undefined : 'Signed report'} aria-hidden={className === 'print-report' ? true : undefined}>
      {(l.letterhead.length > 0 || logoUrl) && (
        <header className="letterhead">
          {logoUrl && <img src={logoUrl} alt="" className="letterhead-logo" />}
          <div>
            {l.letterhead.map((line, i) => (
              <p key={i} className={i === 0 ? 'letterhead-name' : ''}>
                {line}
              </p>
            ))}
          </div>
        </header>
      )}
      <h1>{l.title}</h1>
      <p className="subtitle">{l.subtitle}</p>
      {l.sections.map((s, i) => (
        <section key={i}>
          <h2>{s.title}</h2>
          {s.paragraphs.map((p, j) => (
            <p key={j}>{p}</p>
          ))}
          {s.table && <ReportTable table={s.table} />}
        </section>
      ))}
      <section>
        <h2>Sign-off</h2>
        {l.signature.map((line, i) => (
          <p key={i}>{line}</p>
        ))}
      </section>
    </article>
  );
}

