// The open store: clients and their files, reports and templates, the time log, backup and restore, and settings. All of
// it is state of this component, so locking (which unmounts it) leaves no
// decrypted content in the page.
import { useCallback, useEffect, useMemo, useState, type FormEvent } from 'react';
import { demoClientFile, readClientFile } from '../client/demo.ts';
import { ageAt, formatAge, FUNDING, fullName as profileName, newClientFile } from '../client/model.ts';
import { ClientFileView } from './ClientFile.tsx';
import { fromBase64, toBase64 } from '../vault/crypto.ts';
import type { KeyMeta } from '../vault/backend.ts';
import { BackupError, TamperedRecordError, WrongPassphraseError, type PlainRecord, type RestoreSummary, type Vault } from '../vault/vault.ts';
import { NewPassphrase, newPassphraseValid } from './Passphrase.tsx';
import { localDate, saveFile } from './files.ts';
import { newestOnly } from './newest.ts';
import { TimeLog } from './TimeLog.tsx';
import { Reports } from './Reports.tsx';
import { Templates } from './Templates.tsx';
import { REPORT_KIND, type Report } from '../report/report.ts';
import { TEMPLATE_KIND, type Template } from '../report/template.ts';
import { timeEntries, type TimeEntry } from '../timelog/timelog.ts';
import {
  backupReminder,
  clampIdleMinutes,
  EMPTY_SETTINGS,
  LOGO_ID,
  LOGO_TYPES,
  MAX_IDLE_MINUTES,
  MAX_LOGO_BYTES,
  MIN_IDLE_MINUTES,
  SETTINGS_ID,
  type Client,
  type Logo,
  type Settings,
} from './records.ts';

function message(e: unknown): string {
  if (e instanceof WrongPassphraseError || e instanceof BackupError || e instanceof TamperedRecordError) return e.message;
  return e instanceof Error ? e.message : String(e);
}

const fullName = (c: Client) => profileName(c.profile);
const count = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;

interface Loaded {
  clients: PlainRecord<Client>[];
  settings: Settings;
  logo: Logo | null;
  times: PlainRecord<TimeEntry>[];
  templates: PlainRecord<Template>[];
  reports: PlainRecord<Report>[];
  tampered: TamperedRecordError[];
  meta: KeyMeta;
}

async function load(vault: Vault): Promise<Loaded> {
  const { records, tampered } = await vault.openAll();
  const settings = records.find((r) => r.id === SETTINGS_ID)?.value as Settings | undefined;
  return {
    clients: records
      .filter((r) => r.kind === 'client')
      .sort((a, b) => b.createdAt - a.createdAt)
      .map((r) => ({ ...r, value: readClientFile(r.value) })),
    settings: { ...EMPTY_SETTINGS, ...settings },
    logo: (records.find((r) => r.id === LOGO_ID)?.value as Logo | undefined) ?? null,
    times: timeEntries(records),
    templates: (records.filter((r) => r.kind === TEMPLATE_KIND) as PlainRecord<Template>[]).sort((a, b) => a.value.name.localeCompare(b.value.name)),
    reports: (records.filter((r) => r.kind === REPORT_KIND) as PlainRecord<Report>[]).sort((a, b) => b.value.date.localeCompare(a.value.date) || b.createdAt - a.createdAt),
    tampered,
    meta: await vault.meta(),
  };
}

export function Workspace({ vault, onIdleMinutes, onDeletedEverything }: { vault: Vault; onIdleMinutes: (n: number) => void; onDeletedEverything: () => void }) {
  const [data, setData] = useState<Loaded | null>(null);
  const [error, setError] = useState('');
  // Counts restores: the client list and the settings form start again from the stored records after one, as a restore may replace them.
  const [restores, setRestores] = useState(0);
  // Saves close together, such as two quick presses of Make a made-up client, start loads that overlap; only the newest reaches the page.
  const [newest] = useState(newestOnly);
  const reload = useCallback(
    () =>
      newest(
        () => load(vault),
        (loaded) => {
          setData(loaded);
          onIdleMinutes(loaded.settings.idleMinutes);
        },
        (e) => setError(message(e)),
      ),
    [newest, vault, onIdleMinutes],
  );
  useEffect(() => void reload(), [reload]);

  if (error) return <p className="error panel">{error}</p>;
  if (!data) return <p className="panel">Opening…</p>;
  const reminder = backupReminder(data.meta.lastFullBackupAt, data.clients.length > 0, Date.now());
  return (
    <>
      {data.tampered.length > 0 && (
        <section className="panel problem" role="alert" aria-labelledby="tamper-heading">
          <h2 id="tamper-heading">Some records could not be opened</h2>
          <p>
            These records failed their integrity check: they were changed outside the app, or the disk damaged them. The app has not shown or used them. Restoring a backup
            that holds them replaces them; otherwise delete them. A backup of everything cannot be saved until they are restored or deleted.
          </p>
          <ul>
            {data.tampered.map((t) => (
              <DamagedRecord key={t.id} record={t} vault={vault} reload={reload} />
            ))}
          </ul>
        </section>
      )}
      {reminder && (
        <p className="reminder" role="status" data-testid="backup-reminder">
          {reminder} <a href="#backup-heading">Back up now</a>
        </p>
      )}
      {/* A restore may replace an open file's record; starting the list again closes the file, so its form cannot save over the restored copy. */}
      <Clients key={`clients-${restores}`} vault={vault} clients={data.clients} reload={reload} />
      <Reports key={`reports-${restores}`} vault={vault} clients={data.clients} reports={data.reports} templates={data.templates} settings={data.settings} logo={data.logo} reload={reload} />
      <Templates key={`templates-${restores}`} vault={vault} templates={data.templates} settings={data.settings} reload={reload} />
      <TimeLog vault={vault} entries={data.times} reload={reload} />
      <Backup vault={vault} clients={data.clients} reload={reload} onRestored={() => setRestores((n) => n + 1)} />
      <SettingsPanel key={`settings-${restores}`} vault={vault} data={data} reload={reload} onDeletedEverything={onDeletedEverything} />
    </>
  );
}

function Clients({ vault, clients, reload }: { vault: Vault; clients: PlainRecord<Client>[]; reload: () => Promise<void> }) {
  const [openId, setOpenId] = useState<string | null>(null);
  const [given, setGiven] = useState('');
  const [family, setFamily] = useState('');
  const [dob, setDob] = useState('');
  const open = clients.find((c) => c.id === openId);
  if (open) return <ClientFileView key={open.id} id={open.id} initial={open.value} vault={vault} onSaved={() => void reload()} onClose={() => setOpenId(null)} />;

  const makeUp = async () => {
    // A random seed, not the next number: a second press can come before the
    // list reloads, and would make the same client again.
    const seed = crypto.getRandomValues(new Uint32Array(1))[0]! % 1_000_000;
    await vault.put(`c_${crypto.randomUUID()}`, 'client', demoClientFile(seed, localDate()));
    await reload();
  };
  const create = async (e: FormEvent) => {
    e.preventDefault();
    const id = `c_${crypto.randomUUID()}`;
    await vault.put(id, 'client', newClientFile(given.trim(), family.trim(), dob));
    setGiven('');
    setFamily('');
    setDob('');
    await reload();
    setOpenId(id);
  };
  return (
    <section className="panel" aria-labelledby="clients-heading">
      <h2 id="clients-heading">Clients</h2>
      <p className="muted">Each client's file is saved encrypted on this computer.</p>
      <form onSubmit={create} aria-label="New client">
        <div className="fields">
          <label htmlFor="new-given">Given name</label>
          <input id="new-given" autoComplete="off" value={given} onChange={(e) => setGiven(e.target.value)} required />
          <label htmlFor="new-family">Family name</label>
          <input id="new-family" autoComplete="off" value={family} onChange={(e) => setFamily(e.target.value)} required />
          <label htmlFor="new-dob">Date of birth</label>
          <input id="new-dob" type="date" autoComplete="off" value={dob} onChange={(e) => setDob(e.target.value)} required />
        </div>
        <div className="row">
          <button type="submit">Add client</button>
          <button type="button" className="secondary" onClick={makeUp}>
            Make a made-up client
          </button>
        </div>
      </form>
      <div className="clients">
        {clients.map((c) => (
          <ClientCard key={c.id} record={c} vault={vault} reload={reload} onOpen={() => setOpenId(c.id)} />
        ))}
      </div>
    </section>
  );
}

function ClientCard({ record, vault, reload, onOpen }: { record: PlainRecord<Client>; vault: Vault; reload: () => Promise<void>; onOpen: () => void }) {
  const client = record.value;
  const p = client.profile;
  const [confirming, setConfirming] = useState(false);
  const funding = p.funding.map((f) => FUNDING.find((x) => x.id === f)?.label ?? f).join(', ');
  return (
    <article className="client" aria-label={fullName(client)}>
      <header>
        <h3>{fullName(client)}</h3>
        {client.madeUp && <span className="tag">Made-up client</span>}
      </header>
      <dl>
        <dt>Born</dt>
        <dd>
          {p.dateOfBirth} (age {formatAge(ageAt(p.dateOfBirth, localDate()))})
        </dd>
        {p.pronouns && (
          <>
            <dt>Pronouns</dt>
            <dd>{p.pronouns}</dd>
          </>
        )}
        {p.school && (
          <>
            <dt>School</dt>
            <dd>
              {p.school}
              {p.schoolYear && `, ${p.schoolYear}`}
            </dd>
          </>
        )}
        {funding && (
          <>
            <dt>Funding</dt>
            <dd>{funding}</dd>
          </>
        )}
        <dt>In the file</dt>
        <dd>
          {[
            count(client.facts.length, 'fact'),
            count(client.observations.length, 'observation'),
            count(client.scores.length, 'score entry', 'score entries'),
            count(client.copm.length + client.gas.length, 'goal'),
          ].join(', ')}
        </dd>
      </dl>
      {client.seed !== undefined && <p className="seed">Seed {client.seed}</p>}
      {confirming ? (
        <div className="confirm" role="group" aria-label="Confirm deleting this client">
          <p>Delete {fullName(client)} and all their records from this computer? This cannot be undone. Backup files are not changed.</p>
          <div className="row">
            <button
              type="button"
              className="danger"
              onClick={async () => {
                await vault.deleteClient(record.id);
                await reload();
              }}
            >
              Delete {fullName(client)}
            </button>
            <button type="button" className="secondary" onClick={() => setConfirming(false)}>
              Cancel
            </button>
          </div>
        </div>
      ) : (
        <div className="row">
          <button type="button" onClick={onOpen}>
            Open file
          </button>
          <button type="button" className="secondary" onClick={() => setConfirming(true)}>
            Delete…
          </button>
        </div>
      )}
    </article>
  );
}

function DamagedRecord({ record, vault, reload }: { record: TamperedRecordError; vault: Vault; reload: () => Promise<void> }) {
  const [confirming, setConfirming] = useState(false);
  // A damaged client record takes the client's other records with it: without it they belong to no client the app can show.
  const what = record.kind === 'client' ? 'this client and all their records' : 'this record';
  return (
    <li>
      {record.message}
      {confirming ? (
        <div className="confirm" role="group" aria-label="Confirm deleting a damaged record">
          <p>Delete {what} from this computer? This cannot be undone. Backup files are not changed.</p>
          <div className="row">
            <button
              type="button"
              className="danger"
              onClick={async () => {
                await (record.kind === 'client' ? vault.deleteClient(record.id) : vault.deleteRecord(record.id));
                await reload();
              }}
            >
              Delete damaged record
            </button>
            <button type="button" className="secondary" onClick={() => setConfirming(false)}>
              Cancel
            </button>
          </div>
        </div>
      ) : (
        <div className="row">
          <button type="button" className="secondary" onClick={() => setConfirming(true)}>
            Delete…
          </button>
        </div>
      )}
    </li>
  );
}

function describeRestore(s: RestoreSummary): string {
  const added = s.added.filter((r) => r.kind === 'client').map((r) => fullName(readClientFile(r.value)));
  const otherAdded = s.added.length - added.length;
  const parts = [added.length ? `Added ${added.length} client${added.length === 1 ? '' : 's'}: ${added.join(', ')}.` : 'Added no clients.'];
  if (otherAdded) parts.push(`Added ${otherAdded} other record${otherAdded === 1 ? '' : 's'} (settings, time log entries, templates, or a client's reports and details).`);
  if (s.repaired.length) parts.push(`Replaced ${s.repaired.length} damaged record${s.repaired.length === 1 ? '' : 's'} with the backup's copy.`);
  if (s.updated.length) parts.push(`Replaced ${s.updated.length} record${s.updated.length === 1 ? '' : 's'} with the backup's newer copy.`);
  if (s.unchanged) parts.push(s.unchanged === 1 ? '1 record was already here and kept as it is.' : `${s.unchanged} records were already here and kept as they are.`);
  return parts.join(' ');
}

function Backup({ vault, clients, reload, onRestored }: { vault: Vault; clients: PlainRecord<Client>[]; reload: () => Promise<void>; onRestored: () => void }) {
  const [scope, setScope] = useState('everything');
  const [passphrase, setPassphrase] = useState('');
  const [confirm, setConfirm] = useState('');
  const [busy, setBusy] = useState(false);
  const [saved, setSaved] = useState('');
  const [saveError, setSaveError] = useState('');
  const [file, setFile] = useState<File | null>(null);
  const [restorePassphrase, setRestorePassphrase] = useState('');
  const [restored, setRestored] = useState('');
  const [restoreError, setRestoreError] = useState('');

  const save = async (e: FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setSaved('');
    setSaveError('');
    try {
      const clientId = scope === 'everything' ? null : scope;
      const text = await vault.exportBackup(passphrase, clientId);
      // The file name carries no client name: it may sit in a downloads folder or a synced drive.
      saveFile(`ot-reports-${clientId ? 'client-' : ''}backup-${localDate()}.otbackup`, text);
      setPassphrase('');
      setConfirm('');
      setSaved(`Saved a backup of ${clientId ? 'one client' : 'everything'}. It opens with the backup passphrase you chose or with this store's printed recovery key: keep both somewhere apart from the file.`);
      await reload();
    } catch (err) {
      setSaveError(message(err));
    }
    setBusy(false);
  };

  const restore = async (e: FormEvent) => {
    e.preventDefault();
    if (!file) return;
    setBusy(true);
    setRestored('');
    setRestoreError('');
    try {
      const summary = await vault.restoreBackup(await file.text(), restorePassphrase);
      setRestorePassphrase('');
      // The list reloads before the summary shows, so what it names is on screen.
      await reload();
      onRestored();
      setRestored(describeRestore(summary));
    } catch (err) {
      setRestoreError(message(err));
    }
    setBusy(false);
  };

  return (
    <section className="panel" aria-labelledby="backup-heading">
      <h2 id="backup-heading">Backup</h2>
      <p className="muted">
        A backup is one encrypted file. Save it only to storage your practice approves. It opens with the backup passphrase you choose here, or, if that passphrase is lost, with the recovery key printed for the store that saved it.
      </p>
      <form onSubmit={save} aria-label="Save a backup">
        <div className="fields">
          <label htmlFor="backup-scope">What to back up</label>
          <select id="backup-scope" value={scope} onChange={(e) => setScope(e.target.value)}>
            <option value="everything">Everything: all clients and settings</option>
            {clients.map((c) => (
              <option key={c.id} value={c.id}>
                One client: {fullName(c.value)}
              </option>
            ))}
          </select>
        </div>
        <NewPassphrase value={passphrase} confirm={confirm} onChange={setPassphrase} onConfirmChange={setConfirm} label="Backup passphrase" />
        {saveError && (
          <p className="error" role="alert">
            {saveError}
          </p>
        )}
        {saved && <p role="status">{saved}</p>}
        <button type="submit" disabled={busy || !newPassphraseValid(passphrase, confirm)}>
          Save backup file
        </button>
      </form>
      <h3>Restore</h3>
      <p className="muted">Restoring adds what is missing here and replaces only records the backup holds a newer copy of. Nothing here is deleted.</p>
      <form onSubmit={restore} aria-label="Restore a backup">
        <div className="fields">
          <label htmlFor="restore-file">Backup file</label>
          <input id="restore-file" type="file" accept=".otbackup,application/json" onChange={(e) => setFile(e.target.files?.[0] ?? null)} />
          <label htmlFor="restore-passphrase">Backup passphrase or recovery key</label>
          <input id="restore-passphrase" type="password" autoComplete="off" spellCheck={false} value={restorePassphrase} onChange={(e) => setRestorePassphrase(e.target.value)} />
        </div>
        {restoreError && (
          <p className="error" role="alert">
            {restoreError}
          </p>
        )}
        {restored && (
          <p role="status" data-testid="restore-result">
            {restored}
          </p>
        )}
        <button type="submit" disabled={busy || !file || !restorePassphrase}>
          Restore
        </button>
      </form>
    </section>
  );
}

function SettingsPanel({ vault, data, reload, onDeletedEverything }: { vault: Vault; data: Loaded; reload: () => Promise<void>; onDeletedEverything: () => void }) {
  const [form, setForm] = useState<Settings>(data.settings);
  const [note, setNote] = useState('');
  const [logoError, setLogoError] = useState('');
  const [persisted, setPersisted] = useState<boolean | null>(null);
  useEffect(() => {
    void navigator.storage?.persisted?.().then(setPersisted);
  }, []);
  const logoUrl = useMemo(() => (data.logo ? URL.createObjectURL(new Blob([fromBase64(data.logo.data) as BlobPart], { type: data.logo.type })) : null), [data.logo]);
  useEffect(() => () => void (logoUrl && URL.revokeObjectURL(logoUrl)), [logoUrl]);

  const field = (key: Exclude<keyof Settings, 'idleMinutes'>, label: string) => (
    <>
      <label htmlFor={`settings-${key}`}>{label}</label>
      <input id={`settings-${key}`} value={form[key]} onChange={(e) => setForm({ ...form, [key]: e.target.value })} />
    </>
  );

  const save = async (e: FormEvent) => {
    e.preventDefault();
    const next = { ...form, idleMinutes: clampIdleMinutes(form.idleMinutes) };
    await vault.put(SETTINGS_ID, 'settings', next);
    setForm(next);
    setNote('Settings saved.');
    await reload();
  };

  const chooseLogo = async (fileList: FileList | null) => {
    setLogoError('');
    const file = fileList?.[0];
    if (!file) return;
    if (!LOGO_TYPES.includes(file.type)) return setLogoError('Choose a PNG or JPEG image.');
    if (file.size > MAX_LOGO_BYTES) return setLogoError('Choose an image under 1 MB.');
    await vault.put(LOGO_ID, 'logo', { type: file.type, data: toBase64(new Uint8Array(await file.arrayBuffer())) } satisfies Logo);
    await reload();
  };

  return (
    <section className="panel" aria-labelledby="settings-heading">
      <h2 id="settings-heading">Settings</h2>
      <p className="muted">Your details go on report sign-offs. They are encrypted like everything else.</p>
      <form onSubmit={save} aria-label="Your details">
        <div className="fields">
          {field('name', 'Your name')}
          {field('qualification', 'Qualification')}
          {field('registration', 'Registration number')}
          {field('practice', 'Practice name')}
          <label htmlFor="settings-idle">Lock after this many minutes without use ({MIN_IDLE_MINUTES} to {MAX_IDLE_MINUTES})</label>
          <input
            id="settings-idle"
            type="number"
            min={MIN_IDLE_MINUTES}
            max={MAX_IDLE_MINUTES}
            value={form.idleMinutes}
            onChange={(e) => setForm({ ...form, idleMinutes: Number(e.target.value) })}
          />
        </div>
        {note && <p role="status">{note}</p>}
        <button type="submit">Save settings</button>
      </form>

      <h3>Letterhead logo</h3>
      {logoUrl ? <img className="logo" src={logoUrl} alt="Your letterhead logo" /> : <p className="muted">No logo yet.</p>}
      <div className="fields">
        <label htmlFor="logo-file">Choose a logo (PNG or JPEG, under 1 MB)</label>
        <input id="logo-file" type="file" accept={LOGO_TYPES.join(',')} onChange={(e) => void chooseLogo(e.target.files)} />
      </div>
      {logoError && <p className="error">{logoError}</p>}
      {data.logo && (
        <button
          type="button"
          className="secondary"
          onClick={async () => {
            await vault.deleteRecord(LOGO_ID);
            await reload();
          }}
        >
          Remove logo
        </button>
      )}

      <h3>Storage</h3>
      <p data-testid="persisted">
        {persisted === null
          ? 'This browser cannot say whether it keeps the store.'
          : persisted
            ? 'The browser keeps the store when the disk runs low.'
            : 'The browser may clear the store if the disk runs low. Keep backups up to date.'}
      </p>

      <ChangePassphrase vault={vault} />
      <DeleteEverything vault={vault} onDeleted={onDeletedEverything} />
    </section>
  );
}

function ChangePassphrase({ vault }: { vault: Vault }) {
  const [current, setCurrent] = useState('');
  const [next, setNext] = useState('');
  const [confirm, setConfirm] = useState('');
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<{ ok: boolean; text: string } | null>(null);
  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setResult(null);
    try {
      await vault.changePassphrase(current, next);
      setResult({ ok: true, text: 'Passphrase changed. Use the new one from now on; your recovery key still works.' });
      setNext('');
      setConfirm('');
    } catch (err) {
      setResult({ ok: false, text: message(err) });
    }
    setCurrent('');
    setBusy(false);
  };
  return (
    <form onSubmit={submit} aria-label="Change passphrase">
      <h3>Change passphrase</h3>
      <div className="fields">
        <label htmlFor="current-passphrase">Current passphrase</label>
        <input id="current-passphrase" type="password" autoComplete="current-password" spellCheck={false} value={current} onChange={(e) => setCurrent(e.target.value)} />
      </div>
      <NewPassphrase value={next} confirm={confirm} onChange={setNext} onConfirmChange={setConfirm} label="New passphrase" />
      {result && (
        <p className={result.ok ? '' : 'error'} role={result.ok ? 'status' : 'alert'}>
          {result.text}
        </p>
      )}
      <button type="submit" disabled={busy || !current || !newPassphraseValid(next, confirm)}>
        {busy ? 'Changing…' : 'Change passphrase'}
      </button>
    </form>
  );
}

function DeleteEverything({ vault, onDeleted }: { vault: Vault; onDeleted: () => void }) {
  const [open, setOpen] = useState(false);
  const [typed, setTyped] = useState('');
  const [error, setError] = useState('');
  return (
    <div className="danger-zone">
      <h3>Delete everything</h3>
      {!open ? (
        <button type="button" className="secondary" onClick={() => setOpen(true)}>
          Delete everything…
        </button>
      ) : (
        <div className="confirm" role="group" aria-label="Confirm deleting everything">
          <p>
            This deletes every client, your settings, your logo and the keys from this computer. It cannot be undone, and your recovery key will no longer open anything here. Backup files are
            not changed: they still open with their backup passphrase or with this store's printed recovery key, so keep that printout.
          </p>
          <label htmlFor="delete-confirm">Type delete to confirm</label>
          <input id="delete-confirm" autoComplete="off" value={typed} onChange={(e) => setTyped(e.target.value)} />
          {error && <p className="error">{error}</p>}
          <div className="row">
            <button
              type="button"
              className="danger"
              disabled={typed.trim().toLowerCase() !== 'delete'}
              onClick={async () => {
                try {
                  await vault.deleteEverything();
                  onDeleted();
                } catch (err) {
                  setError(message(err));
                }
              }}
            >
              Delete everything
            </button>
            <button type="button" className="secondary" onClick={() => setOpen(false)}>
              Cancel
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
