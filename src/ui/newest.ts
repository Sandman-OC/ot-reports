/**
 * Runs loads that may overlap and hands on only the newest-started one's
 * result or error. Loads can finish in any order, and an older one finishing
 * last would otherwise put an out-of-date list on screen.
 *
 * Each run resolves only once the newest load started so far has settled, so
 * a caller that saved, ran a load and then acts (opens what it saved) finds
 * its save on screen: every load started after its save holds it.
 */
export function newestOnly(): <T>(load: () => Promise<T>, apply: (value: T) => void, fail: (error: unknown) => void) => Promise<void> {
  let newest: Promise<void> = Promise.resolve();
  return async (load, apply, fail) => {
    const mine: Promise<void> = load().then(
      (value) => {
        if (newest === mine) apply(value);
      },
      (error: unknown) => {
        if (newest === mine) fail(error);
      },
    );
    newest = mine;
    let waiting: Promise<void>;
    do {
      waiting = newest;
      await waiting;
    } while (waiting !== newest);
  };
}
