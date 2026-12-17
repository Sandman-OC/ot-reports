import { useState, useSyncExternalStore } from 'react';
import { makeDemoClient, type DemoClient } from './demo/demoClient.ts';
import { offline } from './offline.ts';

function localDate(d = new Date()): string {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

function OfflineStatus() {
  const s = useSyncExternalStore(offline.subscribe, offline.get);
  const text = { unsupported: 'Cannot work offline at this address', 'not-yet': 'Getting ready to work offline…', ready: 'Works offline' }[s.offline];
  return (
    <section className="panel" aria-labelledby="status-heading">
      <h2 id="status-heading">This computer</h2>
      <ul className="facts">
        <li>
          <strong>Network:</strong> blocked. The app sends nothing over the internet.
        </li>
        <li data-testid="offline-status">
          <strong>Offline:</strong> {text}
        </li>
        <li>
          <strong>Client records:</strong> none are saved yet. The encrypted store comes in the next piece.
        </li>
        {s.version && (
          <li data-testid="version">
            <strong>Version:</strong> {s.version}
          </li>
        )}
      </ul>
      {s.updateReady && (
        <div className="update" role="status">
          <p>A new version is ready. It is used only once you press Update.</p>
          <button type="button" onClick={offline.update}>
            Update
          </button>
        </div>
      )}
    </section>
  );
}

function ClientCard({ client }: { client: DemoClient }) {
  return (
    <article className="client" aria-label={`${client.givenName} ${client.familyName}`}>
      <header>
        <h3>
          {client.givenName} {client.familyName}
        </h3>
        <span className="tag">Made-up client</span>
      </header>
      <dl>
        <dt>Born</dt>
        <dd>
          {client.dateOfBirth} (age {client.ageYears} years {client.ageMonths} months)
        </dd>
        <dt>Pronouns</dt>
        <dd>{client.pronouns}</dd>
        <dt>School</dt>
        <dd>
          {client.school}, {client.schoolYear}
        </dd>
        <dt>Funding</dt>
        <dd>{client.funding}</dd>
        <dt>Diagnoses as reported</dt>
        <dd>{client.diagnosesAsReported.length ? client.diagnosesAsReported.join(', ') : 'None reported'}</dd>
        <dt>Referral</dt>
        <dd>
          {client.referral.from}: {client.referral.reason}
        </dd>
      </dl>
      <h4>Facts</h4>
      <ul>
        {client.facts.map((f) => (
          <li key={f.text}>
            <span className="source">{f.source}</span> {f.text}
          </li>
        ))}
      </ul>
      <h4>Goals (COPM performance / satisfaction)</h4>
      <ul>
        {client.goals.map((g) => (
          <li key={g.text}>
            {g.text} ({g.performance} / {g.satisfaction})
          </li>
        ))}
      </ul>
      <p className="seed">Seed {client.seed}</p>
    </article>
  );
}

export function App() {
  const [clients, setClients] = useState<DemoClient[]>([]);
  const addDemo = () => setClients((c) => [makeDemoClient(c.length + 1, localDate()), ...c]);
  return (
    <main>
      <header className="app-header">
        <h1>OT reports</h1>
        <p className="muted">Working name. Report writing for occupational therapists.</p>
      </header>
      <OfflineStatus />
      <section className="panel" aria-labelledby="demo-heading">
        <h2 id="demo-heading">Made-up clients</h2>
        <p className="muted">For trying the app. Every detail is invented, and nothing is saved: they are gone when the app closes.</p>
        <button type="button" onClick={addDemo}>
          Make a made-up client
        </button>
        <div className="clients">
          {clients.map((c) => (
            <ClientCard key={c.seed} client={c} />
          ))}
        </div>
      </section>
    </main>
  );
}
