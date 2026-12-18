// One client's file: profile, consent register, intake facts, observations,
// scores and goals. Entry is keyboard-first: Enter saves a line and leaves the
// cursor ready for the next; a pasted list becomes one fact per line, tagged
// with single keys. Every change is saved at once as the client's encrypted
// record.
//
// Every field that takes client details sets autoComplete="off": a browser's
// form autofill keeps what was typed in its own profile, outside the
// encrypted store, and may sync it.
import { useEffect, useId, useRef, useState, type FormEvent, type KeyboardEvent, type ReactNode } from 'react';
import {
  ageAt,
  ageWarning,
  assessmentAges,
  consentNotices,
  copmChange,
  DOMAINS,
  emptyScoreRow,
  formatAge,
  FUNDING,
  fullName,
  GAS_LEVELS,
  gasTScores,
  IDENTITY_LANGUAGE,
  RECEIVERS,
  RESPONSIBILITY,
  scoreRowProblems,
  SOURCES,
  splitPastedList,
  type Answer,
  type ClientFile,
  type ConsentRegister,
  type DomainId,
  type Fact,
  type GasGoal,
  type GasLevel,
  type Profile,
  type ScoreEntry,
  type ScoreRow,
  type Source,
} from '../client/model.ts';
import { toolById, TOOLS } from '../client/tools.ts';
import type { Vault } from '../vault/vault.ts';
import { localDate } from './files.ts';

const newId = () => crypto.randomUUID().slice(0, 13);
const domainLabel = (id: DomainId | '') => DOMAINS.find((d) => d.id === id)?.label ?? 'No domain';
const sourceLabel = (id: Source) => SOURCES.find((s) => s.id === id)?.label ?? id;
const signed = (n: number) => (n > 0 ? `+${n}` : String(n));

/** A labelled text input that browsers do not autofill or remember. */
function Text({ label, value, onChange, type = 'text', ...rest }: { label: string; value: string; onChange: (v: string) => void; type?: string; required?: boolean; autoFocus?: boolean }) {
  const id = useId();
  return (
    <>
      <label htmlFor={id}>{label}</label>
      <input id={id} type={type} autoComplete="off" value={value} onChange={(e) => onChange(e.target.value)} {...rest} />
    </>
  );
}

function Choice<T extends string>({ label, value, options, onChange }: { label: string; value: T; options: readonly { id: T; label: string }[]; onChange: (v: T) => void }) {
  const id = useId();
  return (
    <>
      <label htmlFor={id}>{label}</label>
      <select id={id} value={value} onChange={(e) => onChange(e.target.value as T)}>
        {options.map((o) => (
          <option key={o.id} value={o.id}>
            {o.label}
          </option>
        ))}
      </select>
    </>
  );
}

const ANSWERS: { id: Answer; label: string }[] = [
  { id: '', label: 'Not recorded' },
  { id: 'yes', label: 'Yes' },
  { id: 'no', label: 'No' },
];

/** The domain tags, each a toggle button showing the key that also toggles it. */
function DomainToggles({ value, onChange, label }: { value: DomainId[]; onChange: (v: DomainId[]) => void; label: string }) {
  return (
    <div className="toggles" role="group" aria-label={label}>
      {DOMAINS.map((d) => (
        <button
          key={d.id}
          type="button"
          className="toggle"
          aria-pressed={value.includes(d.id)}
          onClick={() => onChange(value.includes(d.id) ? value.filter((x) => x !== d.id) : [...value, d.id])}
        >
          <kbd>{d.key}</kbd> {d.label}
        </button>
      ))}
    </div>
  );
}

const toggle = (list: DomainId[], id: DomainId) => (list.includes(id) ? list.filter((x) => x !== id) : [...list, id]);

/** The tagging keys on a focused fact: 1 to 6 toggle a domain, a source's letter sets the source, arrows move. True when the key was used. */
function tagKey(e: KeyboardEvent, fact: Pick<Fact, 'domains' | 'source'>, set: (f: Pick<Fact, 'domains' | 'source'>) => void): boolean {
  if (e.ctrlKey || e.metaKey || e.altKey) return false;
  const domain = DOMAINS.find((d) => d.key === e.key);
  if (domain) return set({ ...fact, domains: toggle(fact.domains, domain.id) }), true;
  const source = SOURCES.find((s) => s.key === e.key.toLowerCase());
  if (source) return set({ ...fact, source: source.id }), true;
  if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
    const row = e.currentTarget as HTMLElement;
    const next = (e.key === 'ArrowDown' ? row.nextElementSibling : row.previousElementSibling) as HTMLElement | null;
    next?.focus();
    return true;
  }
  return false;
}

export function ClientFileView({ id, initial, vault, onSaved, onClose }: { id: string; initial: ClientFile; vault: Vault; onSaved: () => void; onClose: () => void }) {
  const [file, setFile] = useState(initial);
  const [status, setStatus] = useState('');
  const [error, setError] = useState('');
  // Writes go one after another, so a quick second change cannot land before the first.
  const writes = useRef(Promise.resolve());
  const latest = useRef(file);
  const save = (change: (f: ClientFile) => ClientFile, what: string) => {
    const next = change(latest.current);
    latest.current = next;
    setFile(next);
    setError('');
    writes.current = writes.current.then(async () => {
      try {
        await vault.put(id, 'client', next);
        setStatus(`${what} Saved.`);
        onSaved();
      } catch (e) {
        setError(`Not saved: ${e instanceof Error ? e.message : String(e)}`);
      }
    });
    return writes.current;
  };
  const today = localDate();
  const p = file.profile;
  return (
    <section className="panel client-file" aria-labelledby="file-heading">
      <div className="file-head">
        <div>
          <h2 id="file-heading">{fullName(p)}</h2>
          <p className="muted">
            {p.preferredName && <>Known as {p.preferredName}. </>}
            {p.dateOfBirth && <>Born {p.dateOfBirth}, age {formatAge(ageAt(p.dateOfBirth, today))} today. </>}
            {file.madeUp && <span className="tag">Made-up client</span>}
          </p>
        </div>
        <button type="button" className="secondary" onClick={onClose}>
          Back to clients
        </button>
      </div>
      <nav className="file-nav" aria-label="Parts of the client file">
        <a href="#file-profile">Profile</a> <a href="#file-consent">Consent</a> <a href="#file-facts">Intake facts</a> <a href="#file-observations">Observations</a>{' '}
        <a href="#file-scores">Scores</a> <a href="#file-goals">Goals</a>
      </nav>
      <p className="save-status" role="status" data-testid="save-status">
        {status}
      </p>
      {error && (
        <p className="error" role="alert">
          {error}
        </p>
      )}
      <ProfileForm file={file} save={save} />
      <ConsentForm file={file} save={save} />
      <Facts file={file} save={save} />
      <Observations file={file} save={save} />
      <Scores file={file} save={save} />
      <Goals file={file} save={save} />
    </section>
  );
}

type Save = (change: (f: ClientFile) => ClientFile, what: string) => Promise<void>;

function Part({ id, title, children }: { id: string; title: string; children: ReactNode }) {
  return (
    <section className="file-part" id={id} aria-labelledby={`${id}-heading`}>
      <h3 id={`${id}-heading`}>{title}</h3>
      {children}
    </section>
  );
}

function ProfileForm({ file, save }: { file: ClientFile; save: Save }) {
  const [p, setP] = useState<Profile>(file.profile);
  const set = <K extends keyof Profile>(k: K) => (v: Profile[K]) => setP((x) => ({ ...x, [k]: v }));
  const submit = (e: FormEvent) => {
    e.preventDefault();
    const clean = { ...p, diagnoses: p.diagnoses.filter((d) => d.text.trim()) };
    setP(clean);
    void save((f) => ({ ...f, profile: clean }), 'Profile.');
  };
  const ages = assessmentAges(file);
  return (
    <Part id="file-profile" title="Profile">
      <form onSubmit={submit} aria-label="Profile">
        <div className="fields">
          <Text label="Given name" value={p.givenName} onChange={set('givenName')} required />
          <Text label="Preferred name" value={p.preferredName} onChange={set('preferredName')} />
          <Text label="Family name" value={p.familyName} onChange={set('familyName')} required />
          <Text label="Date of birth" type="date" value={p.dateOfBirth} onChange={set('dateOfBirth')} required />
          <Text label="Pronouns" value={p.pronouns} onChange={set('pronouns')} />
          <Choice label="Identity language" value={p.identityLanguage} options={IDENTITY_LANGUAGE} onChange={set('identityLanguage')} />
          {p.identityLanguage === 'own-words' && <Text label="Their words" value={p.identityLanguageNote} onChange={set('identityLanguageNote')} />}
          <Text label="School" value={p.school} onChange={set('school')} />
          <Text label="School year" value={p.schoolYear} onChange={set('schoolYear')} />
        </div>
        <fieldset className="inline">
          <legend>Funding</legend>
          {FUNDING.map((f) => (
            <label key={f.id}>
              <input
                type="checkbox"
                checked={p.funding.includes(f.id)}
                onChange={() => set('funding')(p.funding.includes(f.id) ? p.funding.filter((x) => x !== f.id) : [...p.funding, f.id])}
              />{' '}
              {f.label}
            </label>
          ))}
        </fieldset>
        <fieldset>
          <legend>Diagnoses as reported</legend>
          {p.diagnoses.map((d, i) => (
            <div className="fields" key={i}>
              <Text label={`Diagnosis ${i + 1}`} value={d.text} onChange={(v) => set('diagnoses')(p.diagnoses.map((x, j) => (j === i ? { ...x, text: v } : x)))} />
              <Text label={`Who reported diagnosis ${i + 1}`} value={d.reportedBy} onChange={(v) => set('diagnoses')(p.diagnoses.map((x, j) => (j === i ? { ...x, reportedBy: v } : x)))} />
            </div>
          ))}
          <button type="button" className="secondary" onClick={() => set('diagnoses')([...p.diagnoses, { text: '', reportedBy: '' }])}>
            Add a diagnosis
          </button>
        </fieldset>
        <fieldset>
          <legend>Referral</legend>
          <div className="fields">
            <Text label="Referred by" value={p.referral.who} onChange={(v) => set('referral')({ ...p.referral, who: v })} />
            <Text label="Referral question" value={p.referral.question} onChange={(v) => set('referral')({ ...p.referral, question: v })} />
            <Text label="Referral date" type="date" value={p.referral.date} onChange={(v) => set('referral')({ ...p.referral, date: v })} />
          </div>
        </fieldset>
        <button type="submit">Save profile</button>
      </form>
      <h4>Age at each assessment</h4>
      {ages.length === 0 ? (
        <p className="muted">No assessment dates yet. Scores and observations add them.</p>
      ) : (
        <ul data-testid="assessment-ages">
          {ages.map((a) => (
            <li key={a.date}>
              {a.date}: {a.age || 'before the date of birth'}
            </li>
          ))}
        </ul>
      )}
    </Part>
  );
}

function ConsentForm({ file, save }: { file: ClientFile; save: Save }) {
  const [c, setC] = useState<ConsentRegister>(file.consent);
  const set = <K extends keyof ConsentRegister>(k: K) => (v: ConsentRegister[K]) => setC((x) => ({ ...x, [k]: v }));
  const notices = consentNotices({ ...file, consent: c }, localDate());
  const age = ageAt(file.profile.dateOfBirth, localDate());
  const adult = age !== null && age.years >= 18;
  return (
    <Part id="file-consent" title="Consent register">
      {notices.length > 0 && (
        <ul className="notices" data-testid="consent-notices">
          {notices.map((n) => (
            <li key={n}>{n}</li>
          ))}
        </ul>
      )}
      <form
        aria-label="Consent register"
        onSubmit={(e) => {
          e.preventDefault();
          void save((f) => ({ ...f, consent: c }), 'Consent register.');
        }}
      >
        <div className="fields">
          <Choice label="Parental responsibility" value={c.responsibility} options={[{ id: '', label: 'Not recorded' }, ...RESPONSIBILITY]} onChange={set('responsibility')} />
          <Text label="Who holds it, and any orders" value={c.responsibilityNotes} onChange={set('responsibilityNotes')} />
          <Text label="Consent date" type="date" value={c.consentDate} onChange={set('consentDate')} />
          <Text label="Consent scope" value={c.consentScope} onChange={set('consentScope')} />
          <Text label="Consent given by" value={c.consentGivenBy} onChange={set('consentGivenBy')} />
          <Choice label="Child's assent" value={c.assent} options={ANSWERS} onChange={set('assent')} />
          <Text label="Assent date" type="date" value={c.assentDate} onChange={set('assentDate')} />
          <Text label="How assent was sought" value={c.assentNotes} onChange={set('assentNotes')} />
          <Choice label="Own consent (15 to 17)" value={c.ownConsent} options={ANSWERS} onChange={set('ownConsent')} />
          <Text label="Own consent date" type="date" value={c.ownConsentDate} onChange={set('ownConsentDate')} />
          <Text label="Re-consent at 18: date" type="date" value={c.reconsentAt18Date} onChange={set('reconsentAt18Date')} />
          <Choice
            label={adult ? 'Decision supporter or nominee' : 'Decision supporter or nominee (adults)'}
            value={c.supporterRole}
            options={[
              { id: '', label: 'None recorded' },
              { id: 'decision-supporter', label: 'Decision supporter' },
              { id: 'nominee', label: 'Nominee' },
            ]}
            onChange={set('supporterRole')}
          />
          <Text label="Supporter or nominee name" value={c.supporterName} onChange={set('supporterName')} />
          <Text label="Supporter notes" value={c.supporterNotes} onChange={set('supporterNotes')} />
        </div>
        <table className="grid" aria-label="Consent for each receiver">
          <thead>
            <tr>
              <th scope="col">Receiver</th>
              <th scope="col">Consent to send</th>
              <th scope="col">Date</th>
              <th scope="col">Notes</th>
            </tr>
          </thead>
          <tbody>
            {RECEIVERS.map((r) => {
              const v = c.receivers[r.id];
              const put = (patch: Partial<typeof v>) => set('receivers')({ ...c.receivers, [r.id]: { ...v, ...patch } });
              return (
                <tr key={r.id}>
                  <th scope="row">{r.label}</th>
                  <td>
                    <select aria-label={`Consent to send to ${r.label}`} value={v.consent} onChange={(e) => put({ consent: e.target.value as Answer })}>
                      {ANSWERS.map((a) => (
                        <option key={a.id} value={a.id}>
                          {a.label}
                        </option>
                      ))}
                    </select>
                  </td>
                  <td>
                    <input type="date" aria-label={`${r.label} consent date`} autoComplete="off" value={v.date} onChange={(e) => put({ date: e.target.value })} />
                  </td>
                  <td>
                    <input aria-label={`${r.label} consent notes`} autoComplete="off" value={v.notes} onChange={(e) => put({ notes: e.target.value })} />
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
        <button type="submit">Save consent register</button>
      </form>
    </Part>
  );
}

/** Where, when and from whom the next facts come: kept between entries, as an intake runs source by source. */
interface FactDefaults {
  source: Source;
  date: string;
  setting: string;
}

function DefaultsFields({ d, set, prefix }: { d: FactDefaults; set: (d: FactDefaults) => void; prefix: string }) {
  return (
    <>
      <Choice label={`${prefix}source`} value={d.source} options={SOURCES.map((s) => ({ id: s.id, label: `${s.label} (${s.key})` }))} onChange={(source) => set({ ...d, source })} />
      <Text label={`${prefix}date`} type="date" value={d.date} onChange={(date) => set({ ...d, date })} />
      <Text label={`${prefix}setting`} value={d.setting} onChange={(setting) => set({ ...d, setting })} />
    </>
  );
}

function Facts({ file, save }: { file: ClientFile; save: Save }) {
  const [d, setD] = useState<FactDefaults>({ source: 'parent', date: localDate(), setting: '' });
  const [text, setText] = useState('');
  const [domains, setDomains] = useState<DomainId[]>([]);
  const [pasted, setPasted] = useState('');
  const [review, setReview] = useState<Fact[] | null>(null);
  const [editing, setEditing] = useState<string | null>(null);
  const textRef = useRef<HTMLInputElement>(null);
  const firstReviewRow = useRef<HTMLLIElement>(null);
  useEffect(() => firstReviewRow.current?.focus(), [review === null]);

  const add = (e: FormEvent) => {
    e.preventDefault();
    if (!text.trim()) return;
    const fact: Fact = { id: newId(), text: text.trim(), ...d, domains };
    void save((f) => ({ ...f, facts: [...f.facts, fact] }), 'Fact added.');
    setText('');
    setDomains([]);
    textRef.current?.focus();
  };
  const setFact = (id: string, patch: Partial<Fact>, what = 'Fact changed.') => save((f) => ({ ...f, facts: f.facts.map((x) => (x.id === id ? { ...x, ...patch } : x)) }), what);

  return (
    <Part id="file-facts" title="Intake facts">
      <form onSubmit={add} aria-label="Add a fact">
        <div className="fields">
          <DefaultsFields d={d} set={setD} prefix="Fact " />
          <label htmlFor="fact-text">Fact</label>
          <input
            id="fact-text"
            ref={textRef}
            autoComplete="off"
            value={text}
            onChange={(e) => setText(e.target.value)}
            onKeyDown={(e) => {
              // Alt and a number toggles a domain without leaving the text: Alt
              // changes the character a number key types on a Mac, so the
              // physical key is read.
              const n = /^Digit([1-6])$/.exec(e.code);
              if (e.altKey && n) {
                e.preventDefault();
                setDomains((x) => toggle(x, DOMAINS[Number(n[1]) - 1]!.id));
              }
            }}
          />
        </div>
        <DomainToggles value={domains} onChange={setDomains} label="Domains for the new fact" />
        <p className="muted">Enter adds the fact and keeps the source, date and setting for the next. Alt and 1 to 6 toggle a domain while typing.</p>
        <button type="submit">Add fact</button>
      </form>

      <details className="paste" open={review !== null || undefined}>
        <summary>Paste a list of facts</summary>
        {review === null ? (
          <form
            aria-label="Paste a list of facts"
            onSubmit={(e) => {
              e.preventDefault();
              const lines = splitPastedList(pasted);
              if (lines.length) setReview(lines.map((t) => ({ id: newId(), text: t, ...d, domains: [] })));
            }}
          >
            <label htmlFor="paste-text">One fact per line. Bullets and numbers are dropped. Each fact takes the source, date and setting above; change them per fact next.</label>
            <textarea id="paste-text" rows={6} autoComplete="off" value={pasted} onChange={(e) => setPasted(e.target.value)} />
            <button type="submit" disabled={!pasted.trim()}>
              Split into facts
            </button>
          </form>
        ) : (
          <div>
            <p className="muted" id="tag-help">
              Tag each fact: <kbd>1</kbd> to <kbd>6</kbd> toggle a domain, {SOURCES.map((s) => `${s.key} ${s.label.toLowerCase()}`).join(', ')} set the source, arrows move, Delete drops a line.
            </p>
            <ol className="tag-list" aria-label="Facts to add" aria-describedby="tag-help">
              {review.map((f, i) => (
                <li
                  key={f.id}
                  ref={i === 0 ? firstReviewRow : undefined}
                  tabIndex={0}
                  aria-label={`${f.text}. Source ${sourceLabel(f.source)}. ${f.domains.length ? f.domains.map(domainLabel).join(', ') : 'No domain'}.`}
                  onKeyDown={(e) => {
                    if (e.target !== e.currentTarget) return;
                    if (e.key === 'Delete' || e.key === 'Backspace') {
                      e.preventDefault();
                      const row = e.currentTarget;
                      ((row.nextElementSibling ?? row.previousElementSibling) as HTMLElement | null)?.focus();
                      setReview(review.filter((x) => x.id !== f.id));
                      return;
                    }
                    if (tagKey(e, f, (t) => setReview(review.map((x) => (x.id === f.id ? { ...x, ...t } : x))))) e.preventDefault();
                  }}
                >
                  <span className="fact-text">{f.text}</span>
                  <span className="source">{sourceLabel(f.source)}</span>
                  {f.domains.map((x) => (
                    <span key={x} className="tag">
                      {domainLabel(x)}
                    </span>
                  ))}
                </li>
              ))}
            </ol>
            <div className="row">
              <button
                type="button"
                onClick={() => {
                  const facts = review;
                  void save((f) => ({ ...f, facts: [...f.facts, ...facts] }), `${facts.length} facts added.`);
                  setReview(null);
                  setPasted('');
                }}
                disabled={review.length === 0}
              >
                Add {review.length} fact{review.length === 1 ? '' : 's'}
              </button>
              <button type="button" className="secondary" onClick={() => setReview(null)}>
                Back to the pasted text
              </button>
            </div>
          </div>
        )}
      </details>

      {file.facts.length === 0 ? (
        <p className="muted">No facts yet.</p>
      ) : (
        <>
          <p className="muted">Select a fact to tag it with the same keys, or press Enter on it to edit it.</p>
          <ul className="fact-list" aria-label="Intake facts">
            {file.facts.map((f) =>
              editing === f.id ? (
                <li key={f.id}>
                  <FactEditor
                    fact={f}
                    onSave={(next) => {
                      void setFact(f.id, next);
                      setEditing(null);
                    }}
                    onCancel={() => setEditing(null)}
                    onDelete={() => {
                      void save((x) => ({ ...x, facts: x.facts.filter((y) => y.id !== f.id) }), 'Fact deleted.');
                      setEditing(null);
                    }}
                  />
                </li>
              ) : (
                <li
                  key={f.id}
                  tabIndex={0}
                  aria-label={`${f.text}. Source ${sourceLabel(f.source)}. ${f.domains.length ? f.domains.map(domainLabel).join(', ') : 'No domain'}.`}
                  onKeyDown={(e) => {
                    if (e.target !== e.currentTarget) return;
                    if (e.key === 'Enter') return setEditing(f.id);
                    if (tagKey(e, f, (t) => void setFact(f.id, t, 'Fact tagged.'))) e.preventDefault();
                  }}
                >
                  <span className="fact-text">{f.text}</span>
                  <span className="source">{sourceLabel(f.source)}</span>
                  <span className="muted">
                    {f.date}
                    {f.setting && `, ${f.setting}`}
                  </span>
                  {f.domains.map((x) => (
                    <span key={x} className="tag">
                      {domainLabel(x)}
                    </span>
                  ))}
                  <button type="button" className="link" onClick={() => setEditing(f.id)}>
                    Edit
                  </button>
                </li>
              ),
            )}
          </ul>
        </>
      )}
    </Part>
  );
}

function FactEditor({ fact, onSave, onCancel, onDelete }: { fact: Fact; onSave: (f: Fact) => void; onCancel: () => void; onDelete: () => void }) {
  const [f, setF] = useState(fact);
  return (
    <form
      aria-label="Edit fact"
      onSubmit={(e) => {
        e.preventDefault();
        onSave(f);
      }}
      onKeyDown={(e) => e.key === 'Escape' && onCancel()}
    >
      <div className="fields">
        <Text label="Fact text" value={f.text} onChange={(text) => setF({ ...f, text })} autoFocus />
        <DefaultsFields d={f} set={(d) => setF({ ...f, ...d })} prefix="Fact " />
      </div>
      <DomainToggles value={f.domains} onChange={(domains) => setF({ ...f, domains })} label="Domains for this fact" />
      <div className="row">
        <button type="submit">Save fact</button>
        <button type="button" className="secondary" onClick={onCancel}>
          Cancel
        </button>
        <button type="button" className="secondary" onClick={onDelete}>
          Delete fact
        </button>
      </div>
    </form>
  );
}

function Observations({ file, save }: { file: ClientFile; save: Save }) {
  const [text, setText] = useState('');
  const [setting, setSetting] = useState('Clinic');
  const [date, setDate] = useState(localDate());
  const [domain, setDomain] = useState<DomainId | ''>('');
  const textRef = useRef<HTMLInputElement>(null);
  return (
    <Part id="file-observations" title="Observations">
      <form
        aria-label="Add an observation"
        onSubmit={(e) => {
          e.preventDefault();
          if (!text.trim()) return;
          const o = { id: newId(), text: text.trim(), setting, date, domain };
          void save((f) => ({ ...f, observations: [...f.observations, o] }), 'Observation added.');
          setText('');
          textRef.current?.focus();
        }}
      >
        <div className="fields">
          <Text label="Observation setting" value={setting} onChange={setSetting} />
          <Text label="Observation date" type="date" value={date} onChange={setDate} />
          <Choice label="Observation domain" value={domain} options={[{ id: '', label: 'No domain' }, ...DOMAINS.map((d) => ({ id: d.id, label: `${d.label} (${d.key})` }))]} onChange={setDomain} />
          <label htmlFor="observation-text">Observation</label>
          <input
            id="observation-text"
            ref={textRef}
            autoComplete="off"
            value={text}
            onChange={(e) => setText(e.target.value)}
            onKeyDown={(e) => {
              const n = /^Digit([1-6])$/.exec(e.code);
              if (e.altKey && n) {
                e.preventDefault();
                const id = DOMAINS[Number(n[1]) - 1]!.id;
                setDomain((x) => (x === id ? '' : id));
              }
            }}
          />
        </div>
        <button type="submit">Add observation</button>
      </form>
      {file.observations.length > 0 && (
        <ul className="fact-list" aria-label="Observations">
          {file.observations.map((o) => (
            <li key={o.id}>
              <span className="fact-text">{o.text}</span>
              <span className="muted">
                {o.date}, {o.setting || 'no setting'}
              </span>
              {o.domain && <span className="tag">{domainLabel(o.domain)}</span>}
              <button type="button" className="link" onClick={() => void save((f) => ({ ...f, observations: f.observations.filter((x) => x.id !== o.id) }), 'Observation deleted.')}>
                Delete
              </button>
            </li>
          ))}
        </ul>
      )}
    </Part>
  );
}

const SCORE_COLUMNS: { key: keyof ScoreRow; label: string; width?: string }[] = [
  { key: 'name', label: 'Composite or subtest' },
  { key: 'standard', label: 'Standard', width: '5rem' },
  { key: 'scaled', label: 'Scaled', width: '4.5rem' },
  { key: 't', label: 'T', width: '4.5rem' },
  { key: 'percentile', label: 'Percentile', width: '5.5rem' },
  { key: 'ciLow', label: 'CI low', width: '4.5rem' },
  { key: 'ciHigh', label: 'CI high', width: '4.5rem' },
  { key: 'ciLevel', label: 'CI %', width: '4rem' },
  { key: 'band', label: 'Band label as printed' },
];

function Scores({ file, save }: { file: ClientFile; save: Save }) {
  const [draft, setDraft] = useState<ScoreEntry | null>(null);
  return (
    <Part id="file-scores" title="Scores">
      <p className="muted">
        Type the scores from the publisher's scoring and the band label exactly as the publisher prints it. The app holds each tool's edition and age range only: no norms
        or descriptors.
      </p>
      {file.scores.map((s) => (
        <ScoreView key={s.id} entry={s} dob={file.profile.dateOfBirth} onEdit={() => setDraft(s)} onDelete={() => void save((f) => ({ ...f, scores: f.scores.filter((x) => x.id !== s.id) }), 'Scores deleted.')} />
      ))}
      {draft ? (
        <ScoreEditor
          entry={draft}
          dob={file.profile.dateOfBirth}
          onCancel={() => setDraft(null)}
          onSave={(entry) => {
            void save((f) => ({ ...f, scores: f.scores.some((x) => x.id === entry.id) ? f.scores.map((x) => (x.id === entry.id ? entry : x)) : [...f.scores, entry] }), 'Scores saved.');
            setDraft(null);
          }}
        />
      ) : (
        <button type="button" onClick={() => setDraft({ id: newId(), toolId: '', date: localDate(), rows: [emptyScoreRow()] })}>
          Add scores from a tool
        </button>
      )}
    </Part>
  );
}

function ScoreView({ entry, dob, onEdit, onDelete }: { entry: ScoreEntry; dob: string; onEdit: () => void; onDelete: () => void }) {
  const tool = toolById(entry.toolId);
  const warning = ageWarning(tool, dob, entry.date);
  return (
    <article className="score" aria-label={`${tool?.name ?? entry.toolId} on ${entry.date}`}>
      <h4>
        {tool?.name} <span className="muted">({tool?.edition})</span>, {entry.date}, age {formatAge(ageAt(dob, entry.date))}
      </h4>
      {warning && (
        <p className="warning" role="note">
          {warning}
        </p>
      )}
      <table className="grid">
        <thead>
          <tr>
            {SCORE_COLUMNS.map((c) => (
              <th key={c.key} scope="col">
                {c.label}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {entry.rows.map((r, i) => (
            <tr key={i}>
              {SCORE_COLUMNS.map((c) => (
                <td key={c.key}>{r[c.key]}</td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
      <div className="row">
        <button type="button" className="secondary" onClick={onEdit}>
          Edit scores
        </button>
        <button type="button" className="secondary" onClick={onDelete}>
          Delete scores
        </button>
      </div>
    </article>
  );
}

function ScoreEditor({ entry, dob, onSave, onCancel }: { entry: ScoreEntry; dob: string; onSave: (e: ScoreEntry) => void; onCancel: () => void }) {
  const [e, setE] = useState(entry);
  const tool = toolById(e.toolId);
  const warning = ageWarning(tool, dob, e.date);
  const problems = e.rows.flatMap((r, i) => scoreRowProblems(r).map((p) => `Line ${i + 1}: ${p}`));
  const lastRowName = useRef<HTMLInputElement>(null);
  const [added, setAdded] = useState(0);
  useEffect(() => void (added && lastRowName.current?.focus()), [added]);
  const setRow = (i: number, patch: Partial<ScoreRow>) => setE({ ...e, rows: e.rows.map((r, j) => (j === i ? { ...r, ...patch } : r)) });
  return (
    <form
      className="score-editor"
      aria-label="Scores from a tool"
      onSubmit={(ev) => {
        ev.preventDefault();
        if (!tool || problems.length) return;
        onSave({ ...e, rows: e.rows.filter((r) => SCORE_COLUMNS.some((c) => r[c.key].trim())).map((r) => ({ ...r, band: r.band.trim() })) });
      }}
      onKeyDown={(ev) => ev.key === 'Escape' && onCancel()}
    >
      <div className="fields">
        <label htmlFor="score-tool">Tool</label>
        <select id="score-tool" value={e.toolId} onChange={(ev) => setE({ ...e, toolId: ev.target.value })} autoFocus required>
          <option value="">Choose a tool</option>
          {TOOLS.map((t) => (
            <option key={t.id} value={t.id}>
              {t.name}, {t.edition.toLowerCase()} ({t.ages})
            </option>
          ))}
        </select>
        <Text label="Assessment date" type="date" value={e.date} onChange={(date) => setE({ ...e, date })} required />
      </div>
      {tool && (
        <p className="muted" data-testid="tool-facts">
          {tool.name}: {tool.edition}. Ages {tool.ages}. Age on this date: {formatAge(ageAt(dob, e.date)) || 'unknown'}.
        </p>
      )}
      {warning && (
        <p className="warning" role="alert">
          {warning}
        </p>
      )}
      <table className="grid entry">
        <thead>
          <tr>
            {SCORE_COLUMNS.map((c) => (
              <th key={c.key} scope="col">
                {c.label}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {e.rows.map((r, i) => (
            <tr key={i}>
              {SCORE_COLUMNS.map((c) => (
                <td key={c.key} className={c.width ? 'num' : undefined}>
                  <input
                    ref={c.key === 'name' && i === e.rows.length - 1 ? lastRowName : undefined}
                    aria-label={`${c.label}, line ${i + 1}`}
                    autoComplete="off"
                    inputMode={c.width ? 'decimal' : undefined}
                    value={r[c.key]}
                    onChange={(ev) => setRow(i, { [c.key]: ev.target.value })}
                  />
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
      {problems.length > 0 && (
        <ul className="error" role="alert">
          {problems.map((p) => (
            <li key={p}>{p}</li>
          ))}
        </ul>
      )}
      <div className="row">
        <button
          type="button"
          className="secondary"
          onClick={() => {
            setE({ ...e, rows: [...e.rows, emptyScoreRow()] });
            setAdded((n) => n + 1);
          }}
        >
          Add a subtest line
        </button>
        <button type="submit" disabled={!tool || problems.length > 0}>
          Save scores
        </button>
        <button type="button" className="secondary" onClick={onCancel}>
          Cancel
        </button>
      </div>
    </form>
  );
}

function Goals({ file, save }: { file: ClientFile; save: Save }) {
  return (
    <Part id="file-goals" title="Goals">
      <Copm file={file} save={save} />
      <Gas file={file} save={save} />
    </Part>
  );
}

function Copm({ file, save }: { file: ClientFile; save: Save }) {
  const [text, setText] = useState('');
  return (
    <div>
      <h4>COPM</h4>
      <p className="muted">Performance and satisfaction from 1 to 10 at each review. Change is the latest rating less the first.</p>
      {file.copm.map((g) => {
        const change = copmChange(g);
        return (
          <article key={g.id} className="goal" aria-label={`COPM goal: ${g.text}`}>
            <p className="goal-text">{g.text}</p>
            <table className="grid">
              <thead>
                <tr>
                  <th scope="col">Date</th>
                  <th scope="col">Performance</th>
                  <th scope="col">Satisfaction</th>
                </tr>
              </thead>
              <tbody>
                {[...g.reviews]
                  .sort((a, b) => a.date.localeCompare(b.date))
                  .map((r) => (
                    <tr key={r.date}>
                      <td>{r.date}</td>
                      <td>{r.performance}</td>
                      <td>{r.satisfaction}</td>
                    </tr>
                  ))}
                {change && (
                  <tr className="change" data-testid="copm-change">
                    <th scope="row">Change</th>
                    <td>{signed(change.performance)}</td>
                    <td>{signed(change.satisfaction)}</td>
                  </tr>
                )}
              </tbody>
            </table>
            <CopmRating
              onAdd={(r) =>
                save(
                  (f) => ({ ...f, copm: f.copm.map((x) => (x.id === g.id ? { ...x, reviews: [...x.reviews.filter((y) => y.date !== r.date), r] } : x)) }),
                  'COPM rating saved.',
                )
              }
            />
            <button type="button" className="link" onClick={() => void save((f) => ({ ...f, copm: f.copm.filter((x) => x.id !== g.id) }), 'COPM goal deleted.')}>
              Delete goal
            </button>
          </article>
        );
      })}
      <form
        aria-label="Add a COPM goal"
        onSubmit={(e) => {
          e.preventDefault();
          if (!text.trim()) return;
          const goal = { id: newId(), text: text.trim(), reviews: [] };
          void save((f) => ({ ...f, copm: [...f.copm, goal] }), 'COPM goal added.');
          setText('');
        }}
      >
        <div className="fields">
          <Text label="New COPM goal" value={text} onChange={setText} />
        </div>
        <button type="submit">Add COPM goal</button>
      </form>
    </div>
  );
}

function CopmRating({ onAdd }: { onAdd: (r: { date: string; performance: number; satisfaction: number }) => Promise<void> }) {
  const [date, setDate] = useState(localDate());
  const [performance, setPerformance] = useState('');
  const [satisfaction, setSatisfaction] = useState('');
  return (
    <form
      className="inline-form"
      aria-label="Add a COPM rating"
      onSubmit={(e) => {
        e.preventDefault();
        void onAdd({ date, performance: Number(performance), satisfaction: Number(satisfaction) });
        setPerformance('');
        setSatisfaction('');
      }}
    >
      <label>
        Rating date <input type="date" value={date} onChange={(e) => setDate(e.target.value)} required />
      </label>
      <label>
        Performance (1 to 10) <input type="number" min={1} max={10} step={1} value={performance} onChange={(e) => setPerformance(e.target.value)} required />
      </label>
      <label>
        Satisfaction (1 to 10) <input type="number" min={1} max={10} step={1} value={satisfaction} onChange={(e) => setSatisfaction(e.target.value)} required />
      </label>
      <button type="submit" className="secondary">
        Add rating
      </button>
    </form>
  );
}

const levelText = (l: GasLevel) => (l > 0 ? `+${l}` : String(l));

function Gas({ file, save }: { file: ClientFile; save: Save }) {
  const [draft, setDraft] = useState<GasGoal | null>(null);
  const scores = gasTScores(file.gas);
  return (
    <div>
      <h4>GAS and GAS-Light</h4>
      <p className="muted">Levels from −2 to +2 with your description of each. The T-score combines every goal rated on a date (mean 50, SD 10).</p>
      {file.gas.map((g) => (
        <article key={g.id} className="goal" aria-label={`${g.kind} goal: ${g.text}`}>
          <p className="goal-text">
            <span className="tag">{g.kind}</span> {g.text} {g.weight !== 1 && <span className="muted">(weight {g.weight})</span>}
          </p>
          <table className="grid">
            <tbody>
              {[...GAS_LEVELS].reverse().map((l) => (
                <tr key={l}>
                  <th scope="row">{levelText(l)}</th>
                  <td>{g.levels[String(l)]}</td>
                  <td>
                    {g.reviews
                      .filter((r) => r.level === l)
                      .map((r) => r.date)
                      .sort()
                      .join(', ')}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
          <GasRating
            onAdd={(r) => save((f) => ({ ...f, gas: f.gas.map((x) => (x.id === g.id ? { ...x, reviews: [...x.reviews.filter((y) => y.date !== r.date), r] } : x)) }), 'GAS rating saved.')}
          />
          <button type="button" className="link" onClick={() => void save((f) => ({ ...f, gas: f.gas.filter((x) => x.id !== g.id) }), 'GAS goal deleted.')}>
            Delete goal
          </button>
        </article>
      ))}
      {scores.length > 0 && (
        <table className="grid" aria-label="GAS T-scores" data-testid="gas-t">
          <thead>
            <tr>
              <th scope="col">Date</th>
              <th scope="col">Goals rated</th>
              <th scope="col">GAS T-score</th>
            </tr>
          </thead>
          <tbody>
            {scores.map((s) => (
              <tr key={s.date}>
                <td>{s.date}</td>
                <td>{s.goals}</td>
                <td>{s.t.toFixed(1)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
      {draft ? (
        <form
          aria-label="Add a GAS goal"
          onSubmit={(e) => {
            e.preventDefault();
            const goal = draft;
            void save((f) => ({ ...f, gas: [...f.gas, goal] }), 'GAS goal added.');
            setDraft(null);
          }}
          onKeyDown={(e) => e.key === 'Escape' && setDraft(null)}
        >
          <div className="fields">
            <Choice
              label="Kind"
              value={draft.kind}
              options={[
                { id: 'GAS', label: 'GAS' },
                { id: 'GAS-Light', label: 'GAS-Light' },
              ]}
              onChange={(kind) => setDraft({ ...draft, kind })}
            />
            <Text label="Goal" value={draft.text} onChange={(text) => setDraft({ ...draft, text })} required autoFocus />
            <Text label="Weight" type="number" value={String(draft.weight)} onChange={(v) => setDraft({ ...draft, weight: Math.max(1, Math.round(Number(v)) || 1) })} />
            {[...GAS_LEVELS].reverse().map((l) => (
              <Text key={l} label={`Level ${levelText(l)}`} value={draft.levels[String(l)] ?? ''} onChange={(v) => setDraft({ ...draft, levels: { ...draft.levels, [String(l)]: v } })} />
            ))}
          </div>
          <div className="row">
            <button type="submit">Save GAS goal</button>
            <button type="button" className="secondary" onClick={() => setDraft(null)}>
              Cancel
            </button>
          </div>
        </form>
      ) : (
        <button type="button" onClick={() => setDraft({ id: newId(), kind: 'GAS', text: '', weight: 1, levels: {}, reviews: [] })}>
          Add a GAS goal
        </button>
      )}
    </div>
  );
}

function GasRating({ onAdd }: { onAdd: (r: { date: string; level: GasLevel }) => Promise<void> }) {
  const [date, setDate] = useState(localDate());
  const [level, setLevel] = useState('');
  const levelId = useId();
  return (
    <form
      className="inline-form"
      aria-label="Add a GAS rating"
      onSubmit={(e) => {
        e.preventDefault();
        void onAdd({ date, level: Number(level) as GasLevel });
        setLevel('');
      }}
    >
      <label>
        Rating date <input type="date" value={date} onChange={(e) => setDate(e.target.value)} required />
      </label>
      <label htmlFor={levelId}>Level reached</label>
      <select id={levelId} value={level} onChange={(e) => setLevel(e.target.value)} required>
        <option value="">Level</option>
        {[...GAS_LEVELS].reverse().map((l) => (
          <option key={l} value={l}>
            {levelText(l)}
          </option>
        ))}
      </select>
      <button type="submit" className="secondary">
        Add rating
      </button>
    </form>
  );
}
