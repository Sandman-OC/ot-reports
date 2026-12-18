// Records a report's active writing time while the OT edits it. The report
// editor (piece 5) wraps its editable area in an element and passes it here
// with the report's time log entry id.
import { useEffect, type RefObject } from 'react';
import type { Vault } from '../vault/vault.ts';
import { ActiveTime, addActiveTime } from './timelog.ts';

// How often counted time is written to the store. Locking drops the key
// before the editor unmounts, so at most this much counted time is lost then.
const SAVE_EVERY_MS = 15_000;

export function useWritingTime(vault: Vault, entryId: string | null, area: RefObject<HTMLElement | null>): void {
  useEffect(() => {
    const el = area.current;
    if (!el || !entryId) return;
    const time = new ActiveTime();
    // 'input' fires for typing, deleting, pasting and dictation into any
    // field inside the area; moving the cursor or scrolling is not editing.
    const onInput = () => time.edit(Date.now());
    let unsaved = 0;
    let saving = Promise.resolve();
    const save = () => {
      unsaved += time.take();
      if (unsaved === 0 || vault.locked) return;
      const ms = unsaved;
      unsaved = 0;
      // A failed write keeps its time for the next save rather than dropping it.
      saving = saving.then(() => addActiveTime(vault, entryId, ms)).catch(() => void (unsaved += ms));
    };
    const onHidden = () => document.visibilityState === 'hidden' && save();
    el.addEventListener('input', onInput);
    document.addEventListener('visibilitychange', onHidden);
    const timer = setInterval(save, SAVE_EVERY_MS);
    return () => {
      el.removeEventListener('input', onInput);
      document.removeEventListener('visibilitychange', onHidden);
      clearInterval(timer);
      save();
    };
  }, [vault, entryId, area]);
}
