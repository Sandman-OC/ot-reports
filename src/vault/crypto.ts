// The encryption scheme (docs/PLAN.md, "Encryption"). A random 256-bit data
// key encrypts every record with AES-GCM and a fresh 96-bit IV per write. The
// data key is stored only wrapped: by a key derived from the OT's passphrase
// (PBKDF2-SHA-256) and by the printed recovery key. In memory the data key is
// a non-extractable CryptoKey; its raw bytes exist only while it is wrapped
// or unwrapped, and are zeroed straight after.

export const PBKDF2_ITERATIONS = 600_000;
export const MIN_PASSPHRASE_LENGTH = 12;

const subtle = globalThis.crypto.subtle;
const encoder = new TextEncoder();
const decoder = new TextDecoder();

/** A failed AES-GCM check: the bytes were changed after they were written, or the key is not the one that wrote them. */
export class IntegrityError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'IntegrityError';
  }
}

export interface Sealed {
  iv: Uint8Array;
  ct: Uint8Array;
}

export function randomBytes(length: number): Uint8Array {
  return globalThis.crypto.getRandomValues(new Uint8Array(length));
}

/** Derives the key that wraps the data key from a passphrase; `salt` is random per store, per backup and per passphrase change. */
export async function deriveWrappingKey(passphrase: string, salt: Uint8Array, iterations = PBKDF2_ITERATIONS): Promise<CryptoKey> {
  const material = await subtle.importKey('raw', encoder.encode(passphrase.normalize('NFC')), 'PBKDF2', false, ['deriveKey']);
  return subtle.deriveKey({ name: 'PBKDF2', hash: 'SHA-256', salt: salt as BufferSource, iterations }, material, { name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt']);
}

/** The recovery key is 256 random bits, so it is used as an AES key directly; stretching adds nothing to full-entropy input. */
export function recoveryWrappingKey(recovery: Uint8Array): Promise<CryptoKey> {
  return subtle.importKey('raw', recovery as BufferSource, { name: 'AES-GCM' }, false, ['encrypt', 'decrypt']);
}

/**
 * The secret that lets the printed recovery key open backups. The store keeps
 * it, sealed under the data key, so a backup made while unlocked can be
 * wrapped for the recovery key without the OT typing it. It is derived one
 * way (HKDF-SHA-256) so that holding it does not give the recovery key, which
 * would also open the store's own wrapped key and reset the passphrase.
 */
export async function backupSecretFromRecovery(recovery: Uint8Array): Promise<Uint8Array> {
  const base = await subtle.importKey('raw', recovery as BufferSource, 'HKDF', false, ['deriveBits']);
  const info = encoder.encode('ot-reports:backup-recovery:v1');
  return new Uint8Array(await subtle.deriveBits({ name: 'HKDF', hash: 'SHA-256', salt: new Uint8Array(32), info }, base, 256));
}

export function importDataKey(raw: Uint8Array): Promise<CryptoKey> {
  return subtle.importKey('raw', raw as BufferSource, { name: 'AES-GCM' }, false, ['encrypt', 'decrypt']);
}

/** Encrypts `plain` with a fresh random 96-bit IV; `aad` binds the ciphertext to where it belongs. */
export async function seal(key: CryptoKey, plain: Uint8Array, aad: string): Promise<Sealed> {
  const iv = randomBytes(12);
  const ct = new Uint8Array(await subtle.encrypt({ name: 'AES-GCM', iv: iv as BufferSource, additionalData: encoder.encode(aad) }, key, plain as BufferSource));
  return { iv, ct };
}

/** Decrypts, or throws IntegrityError when the GCM tag does not match. */
export async function open(key: CryptoKey, sealed: Sealed, aad: string): Promise<Uint8Array> {
  try {
    return new Uint8Array(await subtle.decrypt({ name: 'AES-GCM', iv: sealed.iv as BufferSource, additionalData: encoder.encode(aad) }, key, sealed.ct as BufferSource));
  } catch {
    throw new IntegrityError('the integrity check failed');
  }
}

export async function sealJson(key: CryptoKey, value: unknown, aad: string): Promise<Sealed> {
  return seal(key, encoder.encode(JSON.stringify(value)), aad);
}

export async function openJson<T>(key: CryptoKey, sealed: Sealed, aad: string): Promise<T> {
  return JSON.parse(decoder.decode(await open(key, sealed, aad))) as T;
}

// Crockford's base32: no I, L, O or U, so a printed key reads back without
// confusing 1 with l or 0 with O.
const ALPHABET = '0123456789ABCDEFGHJKMNPQRSTVWXYZ';

/** Writes the recovery key as 52 base32 characters in groups of four, for printing. */
export function formatRecoveryKey(bytes: Uint8Array): string {
  let bits = 0;
  let value = 0;
  let out = '';
  for (const byte of bytes) {
    value = (value << 8) | byte;
    bits += 8;
    while (bits >= 5) {
      out += ALPHABET[(value >>> (bits - 5)) & 31];
      bits -= 5;
    }
    value &= (1 << bits) - 1;
  }
  if (bits > 0) out += ALPHABET[(value << (5 - bits)) & 31];
  return out.match(/.{1,4}/g)!.join('-');
}

/** Reads a typed recovery key back to its 32 bytes, forgiving case, spaces, dashes and look-alike letters; null when it cannot be one. */
export function parseRecoveryKey(text: string): Uint8Array | null {
  const clean = text
    .toUpperCase()
    .replace(/[\s-]/g, '')
    .replace(/[IL]/g, '1')
    .replace(/O/g, '0');
  if (clean.length !== 52) return null;
  const out = new Uint8Array(32);
  let bits = 0;
  let value = 0;
  let i = 0;
  for (const ch of clean) {
    const digit = ALPHABET.indexOf(ch);
    if (digit < 0) return null;
    value = (value << 5) | digit;
    bits += 5;
    if (bits >= 8) {
      if (i < 32) out[i++] = (value >>> (bits - 8)) & 255;
      bits -= 8;
      value &= (1 << bits) - 1;
    }
  }
  return i === 32 ? out : null;
}

export function toBase64(bytes: Uint8Array): string {
  let s = '';
  for (const b of bytes) s += String.fromCharCode(b);
  return btoa(s);
}

export function fromBase64(text: string): Uint8Array {
  const s = atob(text);
  const out = new Uint8Array(s.length);
  for (let i = 0; i < s.length; i++) out[i] = s.charCodeAt(i);
  return out;
}
