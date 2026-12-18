// The time log screen: the comparison, reports written in the app with their
// recorded minutes, the baseline of reports written the usual way, and the
// CSV export. It shows report types, dates and minutes only.
import { useState, type FormEvent } from 'react';
import {
  addUsual,
  compare,
  correctAppEntry,
  ESTIMATE,
  IDLE_GAP_MS,
  minutesOf,
  recordedMinutes,
  REPORT_TYPES,
  reportTypeLabel,
  toCsv,
  validMinutes,
  type AppEntry,
  type ReportType,
  type TimeEntry,
} from '../timelog/timelog.ts';
import type { PlainRecord, Vault } from '../vault/vault.ts';
import { localDate, saveFile } from './files.ts';

/** A minute count: a median can fall halfway between two whole minutes. */
function mins(n: number): string {
  return `${Number.isInteger(n) ? n : n.toFixed(1)} min`;
}

function difference(lessPercent: number | null): string {
  if (lessPercent === null) return 'Needs both';
  const p = Math.round(Math.abs(lessPercent));
  if (p === 0) return 'About the same';
  return lessPercent > 0 ? `${p}% less` : `${p}% more`;
}

/** Whole minutes typed into a field, or null when it is not a valid count. */
function typedMinutes(text: string): number | null {
  if (!/^\d+$/.test(text.trim())) return null;
  const n = Number(text);
  return validMinutes(n) ? n : null;
}

export function TimeLog({ vault, entries, reload }: { vault: Vault; entries: PlainRecord<TimeEntry>[]; reload: () => Promise<void> }) {
  const rows = compare(entries.map((e) => e.value));
  const app = entries.filter((e) => e.value.way === 'app') as PlainRecord<AppEntry>[];
  const usual = entries.filter((e) => e.value.way === 'usual');
  return (
    <section className="panel" aria-labelledby="timelog-heading">
      <h2 id="timelog-heading">Time log</h2>
      <p className="muted">
        How long reports take to write, the usual way and with the app. It holds report types, dates and minutes only, never client details, so you can share it.
      </p>

      <h3>Before and with the app</h3>
      {rows.length === 0 ? (
        <p className="muted">Nothing to compare yet. Add reports written the usual way below.</p>
      ) : (
        <table className="compare" aria-label="Median minutes per report type">
          <thead>
            <tr>
              <th scope="col">Report type</th>
              <th scope="col">Usual way</th>
              <th scope="col">With the app</th>
              <th scope="col">Difference</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((r) => (
              <tr key={r.reportType}>
                <th scope="row">{reportTypeLabel(r.reportType)}</th>
                <td>{r.usual.median === null ? '–' : `${mins(r.usual.median)} (${r.usual.count} report${r.usual.count === 1 ? '' : 's'})`}</td>
                <td>{r.app.median === null ? '–' : `${mins(r.app.median)} (${r.app.count} report${r.app.count === 1 ? '' : 's'})`}</td>
                <td>{difference(r.lessPercent)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
      <p className="estimate">
        <strong>
          Research estimate: {ESTIMATE.lowPercent}–{ESTIMATE.highPercent}% less
        </strong>{' '}
        writing time once practised, slower for the first few weeks. It is the research's inference, not a measurement; your own log is the
        measurement. Times are medians, so one unusually long report moves them little; with under 5 reports on a side they can still move a lot.
      </p>
      <button type="button" className="secondary" disabled={entries.length === 0} onClick={() => saveFile(`ot-reports-time-log-${localDate()}.csv`, toCsv(entries.map((e) => e.value)), 'text/csv')}>
        Save the log as CSV
      </button>

      <h3>Reports written in the app</h3>
      <p className="muted">
        The app records each report's active writing time: time spent editing it, leaving out any pause over {IDLE_GAP_MS / 60_000} minutes. If a figure is wrong, type
        your own.
      </p>
      {app.length === 0 ? (
        <p className="muted">None yet. Reports written in the app appear here once the report editor arrives.</p>
      ) : (
        <ul className="entries" aria-label="Reports written in the app">
          {app.map((e) => (
            <AppRow key={e.id} record={e} vault={vault} reload={reload} />
          ))}
        </ul>
      )}

      <h3>Reports written the usual way</h3>
      <p className="muted">Your baseline: for each report you write without the app, its type, the day and the minutes spent writing it.</p>
      <AddUsual vault={vault} reload={reload} />
      {usual.length > 0 && (
        <ul className="entries" aria-label="Reports written the usual way">
          {usual.map((e) => (
            <UsualRow key={e.id} record={e} vault={vault} reload={reload} />
          ))}
        </ul>
      )}
    </section>
  );
}

function AddUsual({ vault, reload }: { vault: Vault; reload: () => Promise<void> }) {
  const [reportType, setReportType] = useState('');
  const [date, setDate] = useState(localDate());
  const [minutes, setMinutes] = useState('');
  const [error, setError] = useState('');
  const [note, setNote] = useState('');
  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setNote('');
    const n = typedMinutes(minutes);
    if (n === null) return setError('Type whole minutes, from 0 to 1440.');
    if (date > localDate()) return setError('That date is in the future.');
    try {
      await addUsual(vault, { reportType: reportType as ReportType, date, minutes: n });
    } catch (err) {
      return setError(err instanceof Error ? err.message : String(err));
    }
    setError('');
    setMinutes('');
    setNote(`Added ${reportTypeLabel(reportType as ReportType)}, ${n} min.`);
    await reload();
  };
  return (
    <form onSubmit={submit} aria-label="Add a report written the usual way">
      <div className="fields">
        <label htmlFor="usual-type">Report type</label>
        <select id="usual-type" required value={reportType} onChange={(e) => setReportType(e.target.value)}>
          <option value="">Choose</option>
          {REPORT_TYPES.map((t) => (
            <option key={t.id} value={t.id}>
              {t.label}
            </option>
          ))}
        </select>
        <label htmlFor="usual-date">Date written</label>
        <input id="usual-date" type="date" required max={localDate()} value={date} onChange={(e) => setDate(e.target.value)} />
        <label htmlFor="usual-minutes">Minutes spent writing</label>
        <input id="usual-minutes" inputMode="numeric" required autoComplete="off" value={minutes} onChange={(e) => setMinutes(e.target.value)} />
      </div>
      {error && (
        <p className="error" role="alert">
          {error}
        </p>
      )}
      {note && <p role="status">{note}</p>}
      <button type="submit" disabled={!reportType || !date || !minutes}>
        Add to the baseline
      </button>
    </form>
  );
}

function DeleteEntry({ id, vault, reload }: { id: string; vault: Vault; reload: () => Promise<void> }) {
  const [confirming, setConfirming] = useState(false);
  return confirming ? (
    <span className="row inline-confirm">
      <button
        type="button"
        className="danger"
        onClick={async () => {
          await vault.deleteRecord(id);
          await reload();
        }}
      >
        Delete entry
      </button>
      <button type="button" className="secondary" onClick={() => setConfirming(false)}>
        Cancel
      </button>
    </span>
  ) : (
    <button type="button" className="link" onClick={() => setConfirming(true)}>
      Delete…
    </button>
  );
}

function UsualRow({ record, vault, reload }: { record: PlainRecord<TimeEntry>; vault: Vault; reload: () => Promise<void> }) {
  const e = record.value;
  const text = `${e.date} · ${reportTypeLabel(e.reportType)} · ${mins(minutesOf(e))}`;
  return (
    <li aria-label={text}>
      <span>{text}</span>
      <DeleteEntry id={record.id} vault={vault} reload={reload} />
    </li>
  );
}

function AppRow({ record, vault, reload }: { record: PlainRecord<AppEntry>; vault: Vault; reload: () => Promise<void> }) {
  const e = record.value;
  const [editing, setEditing] = useState(false);
  const [typed, setTyped] = useState(String(minutesOf(e)));
  const [error, setError] = useState('');
  const text = `${e.date} · ${reportTypeLabel(e.reportType)} · ${mins(minutesOf(e))}`;
  const set = async (minutes: number | null) => {
    await correctAppEntry(vault, record, minutes);
    setEditing(false);
    setError('');
    await reload();
  };
  return (
    <li aria-label={text}>
      <span>
        {text}{' '}
        <span className="muted-inline">{e.correctedMinutes === null ? '(recorded)' : `(your figure; the app recorded ${mins(recordedMinutes(e))})`}</span>
      </span>
      {editing ? (
        <form
          className="row"
          aria-label="Correct the minutes"
          onSubmit={async (ev) => {
            ev.preventDefault();
            const n = typedMinutes(typed);
            if (n === null) return setError('Type whole minutes, from 0 to 1440.');
            await set(n);
          }}
        >
          <label htmlFor={`fix-${record.id}`}>Minutes</label>
          <input id={`fix-${record.id}`} className="minutes" inputMode="numeric" autoComplete="off" value={typed} onChange={(ev) => setTyped(ev.target.value)} />
          <button type="submit">Save minutes</button>
          <button type="button" className="secondary" onClick={() => setEditing(false)}>
            Cancel
          </button>
          {error && (
            <span className="error" role="alert">
              {error}
            </span>
          )}
        </form>
      ) : (
        <span className="row">
          <button type="button" className="link" onClick={() => setEditing(true)}>
            Correct…
          </button>
          {e.correctedMinutes !== null && (
            <button type="button" className="link" onClick={() => void set(null)}>
              Use the recorded time
            </button>
          )}
          <DeleteEntry id={record.id} vault={vault} reload={reload} />
        </span>
      )}
    </li>
  );
}
