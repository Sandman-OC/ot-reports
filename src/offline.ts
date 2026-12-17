// Offline install and updates. The build's service worker (sw-template.js)
// stores the app so it opens with no network. A newer version, found when the
// browser rechecks sw.js on opening the app, waits until the OT presses
// Update: code that will see client records changes only when they choose.

export interface OfflineState {
  /** 'unsupported' where the browser or address cannot run a service worker. */
  offline: 'unsupported' | 'not-yet' | 'ready';
  /** The running version: a hash of the build's files. */
  version: string | null;
  updateReady: boolean;
}

let state: OfflineState = { offline: 'not-yet', version: null, updateReady: false };
const listeners = new Set<() => void>();
let registration: ServiceWorkerRegistration | null = null;

function set(change: Partial<OfflineState>) {
  state = { ...state, ...change };
  for (const l of listeners) l();
}

export const offline = {
  get: () => state,
  subscribe(listener: () => void) {
    listeners.add(listener);
    return () => listeners.delete(listener);
  },
  /** Switches to the waiting version; the page reloads once it takes over. */
  update() {
    registration?.waiting?.postMessage('update');
  },
};

function watchForWaiting(reg: ServiceWorkerRegistration) {
  // A waiting worker while another controls the page is a new version; on
  // the very first visit the one worker installs and activates straight away.
  const check = () => set({ updateReady: Boolean(reg.waiting && navigator.serviceWorker.controller) });
  check();
  reg.addEventListener('updatefound', () => {
    reg.installing?.addEventListener('statechange', check);
  });
}

export async function startOffline(): Promise<void> {
  // Service workers need a secure address: https, or localhost.
  if (!('serviceWorker' in navigator) || !window.isSecureContext) return set({ offline: 'unsupported' });
  if (!import.meta.env.PROD) return;
  const sw = navigator.serviceWorker;
  sw.addEventListener('message', (event: MessageEvent<{ version?: string }>) => {
    if (event.data?.version) set({ version: event.data.version });
  });
  let controlled = Boolean(sw.controller);
  sw.addEventListener('controllerchange', () => {
    // The first worker claims the page on the first visit, which needs no
    // reload; any later change is the OT's Update press.
    if (!controlled) {
      controlled = true;
      sw.controller?.postMessage('version');
      return;
    }
    location.reload();
  });
  registration = await sw.register('/sw.js');
  watchForWaiting(registration);
  await sw.ready;
  set({ offline: 'ready' });
  sw.controller?.postMessage('version');
}
