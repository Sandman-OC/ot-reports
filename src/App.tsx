import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from 'react';
import { offline } from './offline.ts';
import type { Backend } from './vault/backend.ts';
import { IdbBackend } from './vault/idb.ts';
import { vaultState, type Unlocked, type Vault } from './vault/vault.ts';
import { RecoveryKeyScreen, Recover, Setup, Unlock } from './ui/Entry.tsx';
import { Workspace } from './ui/Workspace.tsx';
import { DEFAULT_IDLE_MINUTES } from './ui/records.ts';
import { InstallGuide, PrivacyCheck, PrivacyFacts } from './ui/Guides.tsx';
import { APP_NAME, RELEASE } from './release.ts';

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
          <strong>Records:</strong> kept only on this computer, encrypted. Locking clears them from the screen.
        </li>
        <li data-testid="version">
          <strong>Version:</strong> {RELEASE}
          {s.version && <span className="muted-inline"> (build {s.version})</span>}
        </li>
      </ul>
      {s.updateReady ? (
        <div className="update" role="status">
          <p>A new version is ready. It is used only once you press Update.</p>
          <button type="button" onClick={offline.update}>
            Update
          </button>
        </div>
      ) : (
        s.offline === 'ready' && (
          <p className="muted" data-testid="no-update">
            No new version is waiting. The app looks for one each time it opens with the internet on, and an Update button appears here when there is one.
          </p>
        )
      )}
    </section>
  );
}

type Screen =
  | { name: 'loading' }
  | { name: 'unavailable' }
  | { name: 'setup' }
  /** reissued: the key replaces one shown before that was never confirmed. */
  | { name: 'recovery-key'; vault: Vault; recoveryKey: string; reissued: boolean }
  | { name: 'locked'; notice: string }
  | { name: 'recover' }
  | { name: 'open'; vault: Vault };

const PAGES = [
  { id: 'app', label: 'Reports' },
  { id: 'privacy', label: 'Privacy check' },
  { id: 'install', label: 'Install' },
  { id: 'facts', label: 'Privacy facts' },
] as const;
type Page = (typeof PAGES)[number]['id'];

// What counts as using the app, for the idle lock.
const ACTIVITY = ['pointerdown', 'pointermove', 'keydown', 'wheel', 'touchstart', 'scroll'] as const;
// How often the idle lock looks at the clock. Timers in a hidden tab can run
// late, so it compares times rather than trusting one long timer, and looks
// again whenever the tab is shown.
const IDLE_CHECK_MS = 5_000;

/** Locks the open store after `minutes` without use. */
function useIdleLock(active: boolean, minutes: number, lock: (notice: string) => void) {
  const last = useRef(Date.now());
  useEffect(() => {
    if (!active) return;
    last.current = Date.now();
    const touch = () => void (last.current = Date.now());
    const check = () => {
      if (Date.now() - last.current >= minutes * 60_000) lock(`Locked after ${minutes} minutes without use.`);
    };
    for (const e of ACTIVITY) window.addEventListener(e, touch, { passive: true, capture: true });
    document.addEventListener('visibilitychange', check);
    const timer = setInterval(check, IDLE_CHECK_MS);
    return () => {
      for (const e of ACTIVITY) window.removeEventListener(e, touch, { capture: true });
      document.removeEventListener('visibilitychange', check);
      clearInterval(timer);
    };
  }, [active, minutes, lock]);
}

const defaultBackend: Backend = new IdbBackend();

export function App({ backend = defaultBackend }: { backend?: Backend }) {
  const [screen, setScreen] = useState<Screen>({ name: 'loading' });
  const [idleMinutes, setIdleMinutes] = useState(DEFAULT_IDLE_MINUTES);
  const [page, setPage] = useState<Page>('app');

  useEffect(() => {
    vaultState(backend).then(
      (s) => setScreen(s === 'new' ? { name: 'setup' } : { name: 'locked', notice: '' }),
      () => setScreen({ name: 'unavailable' }),
    );
  }, [backend]);

  const vault = screen.name === 'open' || screen.name === 'recovery-key' ? screen.vault : null;
  const lock = useCallback(
    (notice: string) => {
      // Dropping the key and the open screen together: the Workspace that held
      // decrypted records unmounts, so none of them stays in the page.
      vault?.lock();
      setScreen({ name: 'locked', notice });
    },
    [vault],
  );
  useIdleLock(screen.name === 'open', idleMinutes, lock);

  const unlocked = ({ vault, newRecoveryKey }: Unlocked) =>
    setScreen(newRecoveryKey ? { name: 'recovery-key', vault, recoveryKey: newRecoveryKey, reissued: true } : { name: 'open', vault });

  return (
    <main>
      <header className="app-header">
        <div>
          <h1>{APP_NAME}</h1>
          <p className="muted">Report writing for occupational therapists.</p>
        </div>
        {screen.name === 'open' && (
          <button type="button" className="secondary" onClick={() => lock('Locked.')}>
            Lock now
          </button>
        )}
      </header>
      <nav className="pages" aria-label="Pages">
        {PAGES.map((p) => (
          <button key={p.id} type="button" className="toggle" aria-pressed={page === p.id} onClick={() => setPage(p.id)}>
            {p.label}
          </button>
        ))}
      </nav>
      {page === 'privacy' && <PrivacyCheck />}
      {page === 'install' && <InstallGuide />}
      {page === 'facts' && <PrivacyFacts />}
      {/* Hidden, not unmounted: an open client file or draft keeps its place while a guide is read. */}
      <div className="app-body" hidden={page !== 'app'}>
      {screen.name === 'unavailable' && (
        <section className="panel problem" role="alert" aria-labelledby="unavailable-heading">
          <h2 id="unavailable-heading">This browser will not let the app keep records here</h2>
          <p>
            The app could not open its store. This happens when the browser blocks site data for this address, in some private windows, or when the disk is full. Allow site
            data for this app, or use a normal window, then reload the page.
          </p>
        </section>
      )}
      {screen.name === 'setup' && <Setup backend={backend} onCreated={(vault, recoveryKey) => setScreen({ name: 'recovery-key', vault, recoveryKey, reissued: false })} />}
      {screen.name === 'recovery-key' && (
        <RecoveryKeyScreen
          recoveryKey={screen.recoveryKey}
          reissued={screen.reissued}
          onDone={async () => {
            await screen.vault.confirmRecoveryKey();
            setScreen({ name: 'open', vault: screen.vault });
          }}
        />
      )}
      {screen.name === 'locked' && <Unlock backend={backend} notice={screen.notice} onUnlocked={unlocked} onRecover={() => setScreen({ name: 'recover' })} />}
      {screen.name === 'recover' && <Recover backend={backend} onUnlocked={unlocked} onCancel={() => setScreen({ name: 'locked', notice: '' })} />}
      {screen.name === 'open' && <Workspace vault={screen.vault} onIdleMinutes={setIdleMinutes} onDeletedEverything={() => setScreen({ name: 'setup' })} />}
      </div>
      <OfflineStatus />
    </main>
  );
}
