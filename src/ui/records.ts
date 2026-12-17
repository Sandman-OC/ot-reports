// The kinds of record this piece stores, and the OT's settings.
import type { DemoClient } from '../demo/demoClient.ts';

export const DEFAULT_IDLE_MINUTES = 10;
export const MIN_IDLE_MINUTES = 2;
export const MAX_IDLE_MINUTES = 60;
export const BACKUP_REMINDER_DAYS = 7;
export const MAX_LOGO_BYTES = 1024 * 1024;
export const LOGO_TYPES = ['image/png', 'image/jpeg'];

export const SETTINGS_ID = 'settings';
export const LOGO_ID = 'logo';

export interface Settings {
  name: string;
  qualification: string;
  registration: string;
  practice: string;
  idleMinutes: number;
}

export const EMPTY_SETTINGS: Settings = { name: '', qualification: '', registration: '', practice: '', idleMinutes: DEFAULT_IDLE_MINUTES };

export interface Logo {
  type: string;
  /** The image's bytes, base64. */
  data: string;
}

/** Until piece 3 brings the client file, the only clients are made-up ones. */
export type Client = DemoClient;

export function clampIdleMinutes(n: number): number {
  if (!Number.isFinite(n)) return DEFAULT_IDLE_MINUTES;
  return Math.min(MAX_IDLE_MINUTES, Math.max(MIN_IDLE_MINUTES, Math.round(n)));
}

/** The backup reminder's words, or null when none is due: no backup of everything yet, or the last one over seven days ago. */
export function backupReminder(lastFullBackupAt: number | null, hasClients: boolean, now: number): string | null {
  if (lastFullBackupAt === null) return hasClients ? 'You have not saved a backup of everything yet.' : null;
  const age = now - lastFullBackupAt;
  if (age <= BACKUP_REMINDER_DAYS * 86_400_000) return null;
  return `Your last backup of everything was ${Math.floor(age / 86_400_000)} days ago.`;
}
