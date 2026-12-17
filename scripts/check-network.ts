// Runs the network-lock code check over folders of source or build output.
// Run with: npm run check:network (after npm run build, to include dist).
// Exits 1 and names each file, line and interface when it finds a forbidden use.
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join, relative } from 'node:path';
import { forbiddenUses, type NetworkUse } from './network-apis.ts';

const CODE = /\.(ts|tsx|js|mjs|cjs|jsx|html)$/;

function* files(dir: string): Generator<string> {
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const path = join(dir, entry.name);
    if (entry.isDirectory()) yield* files(path);
    else if (CODE.test(entry.name)) yield path;
  }
}

function checkFolders(folders: string[], root = process.cwd()): NetworkUse[] {
  const found: NetworkUse[] = [];
  for (const folder of folders) {
    const dir = join(root, folder);
    if (!existsSync(dir)) throw new Error(`no folder ${folder} to check; build first for dist`);
    for (const file of files(dir)) found.push(...forbiddenUses(relative(root, file), readFileSync(file, 'utf8')));
  }
  return found;
}

const folders = process.argv.slice(2);
const found = checkFolders(folders.length ? folders : ['src']);
for (const u of found) console.error(`${u.file}:${u.line} uses ${u.api}: ${u.text}`);
if (found.length) {
  console.error(`Network lock: ${found.length} forbidden network use(s). Only the service worker may fetch.`);
  process.exit(1);
}
console.log(`Network lock: no forbidden network use in ${folders.join(', ') || 'src'}.`);
