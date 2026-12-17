// The screens before the store is open: first-run setup, the recovery key
// shown once, unlocking, and unlocking with the recovery key.
import { useState, type FormEvent } from 'react';
import type { Backend } from '../vault/backend.ts';
import { setUpVault, unlockWithPassphrase, unlockWithRecoveryKey, type Unlocked, type Vault } from '../vault/vault.ts';
import { NewPassphrase, newPassphraseValid } from './Passphrase.tsx';

function message(e: unknown): string {
  return e instanceof Error ? e.message : String(e);
}

export function Setup({ backend, onCreated }: { backend: Backend; onCreated: (vault: Vault, recoveryKey: string) => void }) {
  const [passphrase, setPassphrase] = useState('');
  const [confirm, setConfirm] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (!newPassphraseValid(passphrase, confirm)) return;
    setBusy(true);
    setError('');
    try {
      const { vault, recoveryKey } = await setUpVault(backend, passphrase);
      setPassphrase('');
      setConfirm('');
      // Asks the browser not to clear the store when the disk runs low; the
      // answer shows under Settings.
      void navigator.storage?.persist?.();
      onCreated(vault, recoveryKey);
    } catch (err) {
      setError(message(err));
      setBusy(false);
    }
  };
  return (
    <section className="panel" aria-labelledby="setup-heading">
      <h2 id="setup-heading">Set up the encrypted store</h2>
      <p>
        Everything you save in this app is encrypted on this computer with a key that only your passphrase, or the recovery key you print next, can open. Nobody can
        reset a forgotten passphrase.
      </p>
      <p className="muted">Use 12 characters or more. Several unrelated words are easy to remember and hard to guess.</p>
      <form onSubmit={submit}>
        <NewPassphrase value={passphrase} confirm={confirm} onChange={setPassphrase} onConfirmChange={setConfirm} />
        {error && <p className="error">{error}</p>}
        <button type="submit" disabled={busy || !newPassphraseValid(passphrase, confirm)}>
          {busy ? 'Setting up…' : 'Create the encrypted store'}
        </button>
      </form>
      <p className="muted">Moving from another computer? Set up here first, then restore your backup file under Backup.</p>
    </section>
  );
}

/** Shows a recovery key once. The OT confirms keeping it before the app opens. */
export function RecoveryKeyScreen({ recoveryKey, reissued, onDone }: { recoveryKey: string; reissued: boolean; onDone: () => Promise<void> }) {
  const [kept, setKept] = useState(false);
  const [busy, setBusy] = useState(false);
  return (
    <section className="panel recovery" aria-labelledby="recovery-heading">
      <h2 id="recovery-heading">{reissued ? 'Your new recovery key' : 'Your recovery key'}</h2>
      {reissued && (
        <p data-testid="recovery-reissued">
          <strong>This is a new recovery key.</strong> The one shown at setup was never confirmed, so it has been replaced: any recovery key you printed before no
          longer opens your records.
        </p>
      )}
      <p>If you forget your passphrase, this key is the only other way to open your records. It also opens every backup file saved from this store, even after the store is deleted, so keep this printout as long as you keep those backups. The app shows it only now and does not keep it.</p>
      <p className="recovery-key" data-testid="recovery-key">
        {recoveryKey}
      </p>
      <p className="muted">Print it or write it down, and keep it somewhere safe away from this computer. Do not save it in a file or a photo on this computer.</p>
      <div className="row no-print">
        <button type="button" className="secondary" onClick={() => window.print()}>
          Print
        </button>
      </div>
      <label className="check no-print">
        <input type="checkbox" checked={kept} onChange={(e) => setKept(e.target.checked)} /> I have printed or written down the recovery key
      </label>
      <div className="row no-print">
        <button
          type="button"
          disabled={!kept || busy}
          onClick={async () => {
            setBusy(true);
            await onDone();
          }}
        >
          Continue
        </button>
      </div>
    </section>
  );
}

export function Unlock({ backend, notice, onUnlocked, onRecover }: { backend: Backend; notice: string; onUnlocked: (u: Unlocked) => void; onRecover: () => void }) {
  const [passphrase, setPassphrase] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError('');
    try {
      const unlocked = await unlockWithPassphrase(backend, passphrase);
      setPassphrase('');
      onUnlocked(unlocked);
    } catch (err) {
      setPassphrase('');
      setError(message(err));
      setBusy(false);
    }
  };
  return (
    <section className="panel" aria-labelledby="unlock-heading">
      <h2 id="unlock-heading">Locked</h2>
      {notice && (
        <p role="status" data-testid="lock-notice">
          {notice}
        </p>
      )}
      <form onSubmit={submit}>
        <div className="fields">
          <label htmlFor="unlock-passphrase">Passphrase</label>
          <input id="unlock-passphrase" type="password" autoComplete="current-password" spellCheck={false} autoFocus value={passphrase} onChange={(e) => setPassphrase(e.target.value)} />
        </div>
        {error && (
          <p className="error" role="alert">
            {error}
          </p>
        )}
        <div className="row">
          <button type="submit" disabled={busy || !passphrase}>
            {busy ? 'Unlocking…' : 'Unlock'}
          </button>
          <button type="button" className="link" onClick={onRecover}>
            Forgotten your passphrase? Use the recovery key
          </button>
        </div>
      </form>
    </section>
  );
}

export function Recover({ backend, onUnlocked, onCancel }: { backend: Backend; onUnlocked: (u: Unlocked) => void; onCancel: () => void }) {
  const [key, setKey] = useState('');
  const [passphrase, setPassphrase] = useState('');
  const [confirm, setConfirm] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (!newPassphraseValid(passphrase, confirm)) return;
    setBusy(true);
    setError('');
    try {
      const unlocked = await unlockWithRecoveryKey(backend, key, passphrase);
      onUnlocked(unlocked);
    } catch (err) {
      setError(message(err));
      setBusy(false);
    }
  };
  return (
    <section className="panel" aria-labelledby="recover-heading">
      <h2 id="recover-heading">Open with the recovery key</h2>
      <p>Type the recovery key you printed at setup, then choose a new passphrase. The old passphrase stops working.</p>
      <form onSubmit={submit}>
        <div className="fields">
          <label htmlFor="recovery-input">Recovery key</label>
          <input id="recovery-input" className="mono" autoComplete="off" spellCheck={false} value={key} onChange={(e) => setKey(e.target.value)} />
        </div>
        <NewPassphrase value={passphrase} confirm={confirm} onChange={setPassphrase} onConfirmChange={setConfirm} label="New passphrase" />
        {error && (
          <p className="error" role="alert">
            {error}
          </p>
        )}
        <div className="row">
          <button type="submit" disabled={busy || !key || !newPassphraseValid(passphrase, confirm)}>
            {busy ? 'Opening…' : 'Open and set the new passphrase'}
          </button>
          <button type="button" className="secondary" onClick={onCancel}>
            Back
          </button>
        </div>
      </form>
    </section>
  );
}
