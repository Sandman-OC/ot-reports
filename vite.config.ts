import { defineConfig, type Plugin } from 'vite';
import react from '@vitejs/plugin-react';
import { createHash } from 'node:crypto';
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { headersFor, parseHeaders } from './scripts/headers.ts';

const publicDir = join(import.meta.dirname, 'public');

/**
 * Writes sw.js into the build: a service worker that stores every file of
 * this build on install and answers from that store, so the app opens with
 * no network. Its cache name is a hash of every built file and of the host's
 * headers, so any change to the build is a new worker, which waits until the
 * OT presses Update.
 */
function offlineServiceWorker(): Plugin {
  return {
    name: 'offline-service-worker',
    apply: 'build',
    // Vite writes index.html in its own generateBundle, which runs before a
    // normal plugin's; 'post' runs this after it, so the page is hashed too.
    enforce: 'post',
    generateBundle(_options, bundle) {
      const files = new Map<string, string | Uint8Array>();
      const hashOnly = new Map<string, string | Uint8Array>();
      // The host never serves files named with a leading underscore
      // (_headers), so storing them would fail the whole install; they are
      // hashed, since the stored page answers with the headers it was stored with.
      for (const name of readdirSync(publicDir)) {
        (name.startsWith('_') ? hashOnly : files).set(name, readFileSync(join(publicDir, name)));
      }
      for (const [name, item] of Object.entries(bundle)) {
        // The page is stored once, as '/': the host redirects /index.html to /.
        (name === 'index.html' ? hashOnly : files).set(name, item.type === 'chunk' ? item.code : item.source);
      }
      if (!hashOnly.has('index.html')) throw new Error('index.html is not in the bundle yet; the worker would miss page changes');
      const urls = ['/', ...[...files.keys()].sort().map((f) => `/${f}`)];
      const all = new Map([...files, ...hashOnly]);
      const hash = createHash('sha256');
      for (const name of [...all.keys()].sort()) hash.update(name).update(all.get(name)!);
      const version = hash.digest('hex').slice(0, 12);
      const source = readFileSync(join(import.meta.dirname, 'src', 'sw-template.js'), 'utf8')
        .replace('__VERSION__', version)
        .replace('__URLS__', JSON.stringify(urls));
      this.emitFile({ type: 'asset', fileName: 'sw.js', source });
    },
  };
}

/**
 * Copies the page's Content-Security-Policy from public/_headers into the
 * built index.html, so the network lock holds even where the host's headers
 * are missing (a local preview, a saved copy). Only the build gets it: the
 * dev server's live reload needs a connection and an inline script.
 */
function networkLockMeta(): Plugin {
  return {
    name: 'network-lock-meta',
    apply: 'build',
    transformIndexHtml() {
      const policy = headersFor(parseHeaders(readFileSync(join(publicDir, '_headers'), 'utf8')), '/').get('content-security-policy');
      if (!policy) throw new Error('public/_headers sets no Content-Security-Policy for /');
      // Browsers ignore frame-ancestors in a meta tag and warn about it, so
      // the host's header alone carries it.
      const content = policy
        .split(';')
        .map((d) => d.trim())
        .filter((d) => d && !d.startsWith('frame-ancestors'))
        .join('; ');
      return [{ tag: 'meta', attrs: { 'http-equiv': 'Content-Security-Policy', content }, injectTo: 'head-prepend' }];
    },
  };
}

export default defineConfig({
  plugins: [react(), offlineServiceWorker(), networkLockMeta()],
  build: {
    outDir: 'dist',
    emptyOutDir: true,
    // Vite's module preload polyfill fetches scripts from the page, which
    // the network lock forbids; every browser the app supports preloads
    // modules natively.
    modulePreload: { polyfill: false },
  },
});
