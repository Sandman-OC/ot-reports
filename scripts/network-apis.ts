// The code half of the network lock: only the service worker may fetch, and
// nothing may use the browser's other ways of sending data. The policy in
// public/_headers already refuses these at run time; this check stops them
// reaching the code at all, including through a dependency in the build.

/** The browser interfaces that send or receive data over the network. */
export const NETWORK_APIS = ['fetch', 'XMLHttpRequest', 'WebSocket', 'EventSource', 'sendBeacon'] as const;

/** The one file allowed to call fetch: the service worker storing the app's own files. */
export const SERVICE_WORKER_FILES = ['src/sw-template.js', 'dist/sw.js'];

export interface NetworkUse {
  file: string;
  line: number;
  api: (typeof NETWORK_APIS)[number];
  text: string;
}

const PATTERNS: [NetworkUse['api'], RegExp][] = [
  // fetch as a call or a reference (globalThis.fetch, const f = fetch),
  // but not a word inside another name such as prefetch or fetchPriority.
  ['fetch', /(?<![\w$])fetch(?![\w$])/g],
  ['XMLHttpRequest', /XMLHttpRequest/g],
  ['WebSocket', /WebSocket/g],
  ['EventSource', /EventSource/g],
  ['sendBeacon', /sendBeacon/g],
];

/** Blanks out comments so prose about fetch is not a use of it; strings stay, since code can name an API in one. */
function withoutComments(source: string): string {
  return source.replace(/\/\*[\s\S]*?\*\//g, (m) => m.replace(/[^\n]/g, ' ')).replace(/(^|[^:\\'"`])\/\/[^\n]*/g, (m, lead: string) => lead + ' '.repeat(m.length - lead.length));
}

/**
 * Every use of a network interface in one file's text. Built files are read
 * whole: a minified line holds the entire bundle, and a "//" inside one of
 * its strings would blank the rest of it.
 */
export function findNetworkUses(file: string, source: string, built = false): NetworkUse[] {
  const code = built ? source : withoutComments(source);
  const lines = code.split('\n');
  const uses: NetworkUse[] = [];
  lines.forEach((text, i) => {
    for (const [api, re] of PATTERNS) {
      for (const _ of text.matchAll(re)) uses.push({ file, line: i + 1, api, text: text.trim().slice(0, 160) });
    }
  });
  return uses;
}

/** The uses the network lock forbids: everything outside the service worker, and anything but fetch inside it. */
export function forbiddenUses(file: string, source: string): NetworkUse[] {
  const normalised = file.replaceAll('\\', '/');
  const isWorker = SERVICE_WORKER_FILES.some((f) => normalised.endsWith(f));
  return findNetworkUses(normalised, source, /(^|\/)dist\//.test(normalised)).filter((u) => !(isWorker && u.api === 'fetch'));
}
