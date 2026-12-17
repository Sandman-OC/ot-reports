// Serves a build folder the way the static host does: each file with the
// headers its _headers file names, and index.html for any path with no file
// (Cloudflare Pages' behaviour when a site has no 404.html). The end-to-end
// journeys run against this server so they test the headers the host sends.
// Run with: npm run serve (after npm run build).
import { createServer, type Server } from 'node:http';
import { existsSync, readFileSync, statSync } from 'node:fs';
import { extname, join, normalize, sep } from 'node:path';
import { pathToFileURL } from 'node:url';
import { headersFor, parseHeaders } from './headers.ts';

const TYPES: Record<string, string> = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json',
  '.webmanifest': 'application/manifest+json',
  '.png': 'image/png',
  '.svg': 'image/svg+xml',
  '.ico': 'image/x-icon',
  '.txt': 'text/plain; charset=utf-8',
};

export interface Site {
  server: Server;
  url: string;
  /** Serves another build folder from now on, as a new deploy would. */
  switchTo(root: string): void;
}

/** Starts serving `root` on `port` (0 picks a free one); `seen` hears each path asked for. */
export function serve(root: string, port: number, seen: (path: string) => void = () => {}): Promise<Site> {
  let current = root;
  const server = createServer((req, res) => {
    const path = decodeURIComponent(new URL(req.url ?? '/', 'http://localhost').pathname);
    seen(path);
    if (req.method !== 'GET' && req.method !== 'HEAD') {
      res.writeHead(405).end();
      return;
    }
    const rules = parseHeaders(readFileSync(join(current, '_headers'), 'utf8'));
    let file = normalize(join(current, path === '/' ? 'index.html' : path));
    const inside = file.startsWith(normalize(current) + sep);
    if (!inside || path.split('/').some((part) => part.startsWith('_')) || !existsSync(file) || !statSync(file).isFile()) {
      file = join(current, 'index.html');
    }
    const headers = Object.fromEntries(headersFor(rules, path));
    res.writeHead(200, { ...headers, 'content-type': TYPES[extname(file)] ?? 'application/octet-stream' });
    res.end(req.method === 'HEAD' ? undefined : readFileSync(file));
  });
  return new Promise((resolve) => {
    server.listen(port, '127.0.0.1', () => {
      const address = server.address();
      const actual = typeof address === 'object' && address ? address.port : port;
      resolve({ server, url: `http://127.0.0.1:${actual}`, switchTo: (root) => void (current = root) });
    });
  });
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) {
  const root = process.argv[2] ?? 'dist';
  const port = Number(process.env.PORT ?? 4173);
  const site = await serve(root, port);
  console.log(`Serving ${root} at ${site.url}`);
}
