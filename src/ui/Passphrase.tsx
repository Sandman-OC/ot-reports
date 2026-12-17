import { useId } from 'react';
import { passphraseStrength } from '../vault/strength.ts';

const LABEL = { 'too-short': 'Too short', weak: 'Weak', fair: 'Fair', strong: 'Strong', 'very-strong': 'Very strong' } as const;
const VALUE = { 'too-short': 0, weak: 1, fair: 2, strong: 3, 'very-strong': 4 } as const;

/** A new passphrase typed twice, with the strength meter. `valid` is true when it is long enough and both copies match. */
export function NewPassphrase({
  value,
  confirm,
  onChange,
  onConfirmChange,
  label = 'Passphrase',
}: {
  value: string;
  confirm: string;
  onChange: (v: string) => void;
  onConfirmChange: (v: string) => void;
  label?: string;
}) {
  const id = useId();
  const s = passphraseStrength(value);
  const mismatch = confirm.length > 0 && confirm !== value;
  return (
    <div className="fields">
      <label htmlFor={`${id}-p`}>{label}</label>
      <input id={`${id}-p`} type="password" autoComplete="new-password" spellCheck={false} value={value} onChange={(e) => onChange(e.target.value)} aria-describedby={`${id}-s`} />
      <div className="strength" id={`${id}-s`} data-testid="strength" data-level={s.level}>
        <meter min={0} max={4} low={2} high={3} optimum={4} value={VALUE[s.level]} aria-label="Passphrase strength" />
        {value ? (
          <span>
            <strong>{LABEL[s.level]}.</strong> {s.level === 'too-short' || s.level === 'weak' || s.level === 'fair' ? s.advice : ''}
          </span>
        ) : (
          <span className="muted">At least 12 characters.</span>
        )}
      </div>
      <label htmlFor={`${id}-c`}>Type it again</label>
      <input id={`${id}-c`} type="password" autoComplete="new-password" spellCheck={false} value={confirm} onChange={(e) => onConfirmChange(e.target.value)} />
      {mismatch && <p className="error">The two passphrases are not the same.</p>}
    </div>
  );
}

export function newPassphraseValid(value: string, confirm: string): boolean {
  return passphraseStrength(value).acceptable && value === confirm;
}
