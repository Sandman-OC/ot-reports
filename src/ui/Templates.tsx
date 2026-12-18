// The OT's report templates: make one from a built-in template or the
// starter, then rename, reorder, add and remove sections, edit fixed text and
// set the letterhead. Each template is a record of kind 'template' in the
// encrypted store.
import { useId, useState, type FormEvent } from 'react';
import { DOMAINS, RECEIVERS, SOURCES, type DomainId, type ReceiverId, type Source } from '../client/model.ts';
import { REPORT_TYPES, type ReportType } from '../timelog/timelog.ts';
import { PLACEHOLDERS } from '../report/report.ts';
import { builtInFor, builtInTemplate } from '../report/library.ts';
import { starterTemplate } from '../report/starter.ts';
import {
  blankSection,
  ENTRY_KINDS,
  moveSection,
  PHRASE_SOURCES,
  SECTION_KINDS,
  TABLE_KINDS,
  TEMPLATE_ID_PREFIX,
  TEMPLATE_KIND,
  type EntryKind,
  type PhraseSource,
  type Section,
  type SectionKind,
  type TableKind,
  type Template,
} from '../report/template.ts';
import type { PlainRecord, Vault } from '../vault/vault.ts';
import type { Settings } from './records.ts';

const kindLabel = (k: SectionKind) => SECTION_KINDS.find((x) => x.id === k)!.label;
const typeLabel = (t: ReportType) => REPORT_TYPES.find((x) => x.id === t)!.label;
const receiverLabel = (r: ReceiverId) => RECEIVERS.find((x) => x.id === r)!.label;

function Checks<T extends string>({ label, options, value, onChange }: { label: string; options: readonly { id: T; label: string }[]; value: T[]; onChange: (v: T[]) => void }) {
  return (
    <fieldset className="checks">
      <legend>{label}</legend>
      {options.map((o) => (
        <label key={o.id}>
          <input type="checkbox" checked={value.includes(o.id)} onChange={() => onChange(value.includes(o.id) ? value.filter((x) => x !== o.id) : [...value, o.id])} /> {o.label}
        </label>
      ))}
    </fieldset>
  );
}

export function Templates({ vault, templates, settings, reload }: { vault: Vault; templates: PlainRecord<Template>[]; settings: Settings; reload: () => Promise<void> }) {
  const [openId, setOpenId] = useState<string | null>(null);
  const [name, setName] = useState('');
  const [reportType, setReportType] = useState<ReportType>('paed');
  const [receiver, setReceiver] = useState<ReceiverId>(builtInFor('paed').receiver);
  const [from, setFrom] = useState<'built-in' | 'starter'>('built-in');
  const [confirming, setConfirming] = useState<string | null>(null);
  const open = templates.find((t) => t.id === openId);
  if (open) return <TemplateEditor key={open.id} record={open} vault={vault} onSaved={reload} onClose={() => setOpenId(null)} />;

  const create = async (e: FormEvent) => {
    e.preventDefault();
    const id = `${TEMPLATE_ID_PREFIX}${crypto.randomUUID()}`;
    const template = from === 'built-in' ? builtInTemplate(reportType, settings.practice, name.trim(), receiver) : starterTemplate(name.trim(), reportType, receiver, settings.practice);
    await vault.put(id, TEMPLATE_KIND, template);
    setName('');
    await reload();
    setOpenId(id);
  };

  return (
    <section className="panel" aria-labelledby="templates-heading">
      <h2 id="templates-heading">Report templates</h2>
      <p className="muted">Your templates and letterhead are saved encrypted on this computer, like client files. A new template starts from the app's built-in template for its report type, or from a short starter, and you then change it. The built-in templates are written from public guidance in the app's own words; check their wording before using them with real clients.</p>
      <form onSubmit={create} aria-label="New template">
        <div className="fields">
          <label htmlFor="template-name">Template name</label>
          <input id="template-name" autoComplete="off" value={name} onChange={(e) => setName(e.target.value)} required />
          <label htmlFor="template-type">Report type</label>
          <select
            id="template-type"
            value={reportType}
            onChange={(e) => {
              const type = e.target.value as ReportType;
              setReportType(type);
              setReceiver(builtInFor(type).receiver);
            }}
          >
            {REPORT_TYPES.map((t) => (
              <option key={t.id} value={t.id}>
                {t.label}
              </option>
            ))}
          </select>
          <label htmlFor="template-from">Start from</label>
          <select id="template-from" value={from} onChange={(e) => setFrom(e.target.value as 'built-in' | 'starter')}>
            <option value="built-in">The built-in template for this report type</option>
            <option value="starter">A short starter to build your own</option>
          </select>
          <label htmlFor="template-receiver">Goes to</label>
          <select id="template-receiver" value={receiver} onChange={(e) => setReceiver(e.target.value as ReceiverId)}>
            {RECEIVERS.map((r) => (
              <option key={r.id} value={r.id}>
                {r.label}
              </option>
            ))}
          </select>
        </div>
        <button type="submit">Make a template</button>
      </form>
      {templates.length > 0 && (
        <ul className="template-list">
          {templates.map((t) => (
            <li key={t.id}>
              <span>
                <strong>{t.value.name}</strong> <span className="muted">
                  {typeLabel(t.value.reportType)}, for {receiverLabel(t.value.receiver)}, {t.value.sections.length} sections
                </span>
              </span>
              {confirming === t.id ? (
                <span className="row" role="group" aria-label={`Confirm deleting ${t.value.name}`}>
                  <span>Delete this template? Reports made from it keep their own copy.</span>
                  <button
                    type="button"
                    className="danger"
                    onClick={async () => {
                      await vault.deleteRecord(t.id);
                      setConfirming(null);
                      await reload();
                    }}
                  >
                    Delete template
                  </button>
                  <button type="button" className="secondary" onClick={() => setConfirming(null)}>
                    Cancel
                  </button>
                </span>
              ) : (
                <span className="row">
                  <button type="button" onClick={() => setOpenId(t.id)} aria-label={`Edit ${t.value.name}`}>
                    Edit
                  </button>
                  <button type="button" className="secondary" onClick={() => setConfirming(t.id)} aria-label={`Delete ${t.value.name}`}>
                    Delete…
                  </button>
                </span>
              )}
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

function TemplateEditor({ record, vault, onSaved, onClose }: { record: PlainRecord<Template>; vault: Vault; onSaved: () => Promise<void>; onClose: () => void }) {
  const [t, setT] = useState<Template>(record.value);
  const [status, setStatus] = useState('');
  const [addKind, setAddKind] = useState<SectionKind>('fixed');
  const set = (change: Partial<Template>) => {
    setT({ ...t, ...change });
    setStatus('Not saved yet.');
  };
  const setSection = (i: number, s: Section) => set({ sections: t.sections.map((x, j) => (j === i ? s : x)) });

  const save = async (e: FormEvent) => {
    e.preventDefault();
    await vault.put(record.id, TEMPLATE_KIND, t);
    setStatus('Template saved.');
    await onSaved();
  };

  return (
    <section className="panel template-editor" aria-labelledby="template-editor-heading">
      <div className="file-head">
        <h2 id="template-editor-heading">Template: {t.name || 'untitled'}</h2>
        <button type="button" className="secondary" onClick={onClose}>
          Close template
        </button>
      </div>
      <form onSubmit={save} aria-label="Template">
        <div className="fields">
          <label htmlFor="t-name">Template name</label>
          <input id="t-name" autoComplete="off" value={t.name} onChange={(e) => set({ name: e.target.value })} required />
          <label htmlFor="t-type">Report type</label>
          <select id="t-type" value={t.reportType} onChange={(e) => set({ reportType: e.target.value as ReportType })}>
            {REPORT_TYPES.map((x) => (
              <option key={x.id} value={x.id}>
                {x.label}
              </option>
            ))}
          </select>
          <label htmlFor="t-receiver">Goes to</label>
          <select id="t-receiver" value={t.receiver} onChange={(e) => set({ receiver: e.target.value as ReceiverId })}>
            {RECEIVERS.map((x) => (
              <option key={x.id} value={x.id}>
                {x.label}
              </option>
            ))}
          </select>
        </div>

        <h3>Letterhead</h3>
        <p className="muted">The practice name, address and phone, one per line.</p>
        <div className="fields">
          <label htmlFor="t-letterhead">Letterhead lines</label>
          <textarea id="t-letterhead" rows={4} autoComplete="off" value={t.letterhead.lines} onChange={(e) => set({ letterhead: { ...t.letterhead, lines: e.target.value } })} />
        </div>
        <label className="inline">
          <input type="checkbox" checked={t.letterhead.logo} onChange={(e) => set({ letterhead: { ...t.letterhead, logo: e.target.checked } })} /> Show the logo from Settings
        </label>

        <h3>Sections</h3>
        <ol className="section-list">
          {t.sections.map((s, i) => (
            <li key={s.id} className="section-edit" aria-label={`Section ${i + 1}: ${s.title}`}>
              <div className="section-edit-head">
                <span className="tag">{kindLabel(s.kind)}</span>
                <span className="row">
                  <button type="button" className="secondary" disabled={i === 0} onClick={() => set({ sections: moveSection(t.sections, i, -1) })} aria-label={`Move ${s.title} up`}>
                    Up
                  </button>
                  <button type="button" className="secondary" disabled={i === t.sections.length - 1} onClick={() => set({ sections: moveSection(t.sections, i, 1) })} aria-label={`Move ${s.title} down`}>
                    Down
                  </button>
                  <button type="button" className="secondary" onClick={() => set({ sections: t.sections.filter((_, j) => j !== i) })} aria-label={`Remove ${s.title}`}>
                    Remove
                  </button>
                </span>
              </div>
              <SectionFields section={s} onChange={(x) => setSection(i, x)} />
            </li>
          ))}
        </ol>
        <div className="row">
          <label htmlFor="t-add-kind">New section</label>
          <select id="t-add-kind" value={addKind} onChange={(e) => setAddKind(e.target.value as SectionKind)}>
            {SECTION_KINDS.map((k) => (
              <option key={k.id} value={k.id}>
                {k.label}
              </option>
            ))}
          </select>
          <button type="button" className="secondary" onClick={() => set({ sections: [...t.sections, blankSection(addKind)] })}>
            Add section
          </button>
        </div>
        {status && (
          <p role="status" data-testid="template-status">
            {status}
          </p>
        )}
        <button type="submit">Save template</button>
      </form>
    </section>
  );
}

function SectionFields({ section: s, onChange }: { section: Section; onChange: (s: Section) => void }) {
  const id = useId();
  return (
    <div className="fields">
      <label htmlFor={`${id}-title`}>Section title</label>
      <input id={`${id}-title`} autoComplete="off" value={s.title} onChange={(e) => onChange({ ...s, title: e.target.value })} />
      {s.kind === 'fixed' && (
        <>
          <label htmlFor={`${id}-text`}>Fixed text</label>
          <textarea id={`${id}-text`} rows={6} autoComplete="off" value={s.text} onChange={(e) => onChange({ ...s, text: e.target.value })} />
          <details className="placeholders">
            <summary>Placeholders</summary>
            <ul>
              {PLACEHOLDERS.map((p) => (
                <li key={p.id}>
                  <code>{`{${p.id}}`}</code> {p.label}
                </li>
              ))}
            </ul>
          </details>
        </>
      )}
      {s.kind === 'phrases' && (
        <>
          <label htmlFor={`${id}-source`}>Write a sentence for each</label>
          <select id={`${id}-source`} value={s.source} onChange={(e) => onChange({ ...s, source: e.target.value as PhraseSource })}>
            {PHRASE_SOURCES.map((x) => (
              <option key={x.id} value={x.id}>
                {x.label}
              </option>
            ))}
          </select>
          {s.source === 'facts' && <Checks<Source> label="From these sources (none ticked: all)" options={SOURCES} value={s.sources} onChange={(v) => onChange({ ...s, sources: v })} />}
          {(s.source === 'facts' || s.source === 'observations') && (
            <Checks<DomainId> label="In these NDIS domains (none ticked: all)" options={DOMAINS} value={s.domains} onChange={(v) => onChange({ ...s, domains: v })} />
          )}
        </>
      )}
      {s.kind === 'table' && (
        <>
          <label htmlFor={`${id}-table`}>Table of</label>
          <select id={`${id}-table`} value={s.table} onChange={(e) => onChange({ ...s, table: e.target.value as TableKind })}>
            {TABLE_KINDS.map((x) => (
              <option key={x.id} value={x.id}>
                {x.label}
              </option>
            ))}
          </select>
        </>
      )}
      {s.kind === 'ot' && (
        <>
          <label htmlFor={`${id}-prompt`}>What to write</label>
          <textarea id={`${id}-prompt`} rows={2} autoComplete="off" value={s.prompt} onChange={(e) => onChange({ ...s, prompt: e.target.value })} />
          <Checks<EntryKind> label="Show these client-file entries beside it" options={ENTRY_KINDS} value={s.show} onChange={(v) => onChange({ ...s, show: v })} />
          <Checks<DomainId> label="Facts and observations in these NDIS domains (none ticked: all)" options={DOMAINS} value={s.domains} onChange={(v) => onChange({ ...s, domains: v })} />
        </>
      )}
      <label className="inline span">
        <input type="checkbox" checked={!!s.familySummary} onChange={(e) => onChange({ ...s, familySummary: e.target.checked })} /> Family summary: flag sentences over 25 words
      </label>
    </div>
  );
}
