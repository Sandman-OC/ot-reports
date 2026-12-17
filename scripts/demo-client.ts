// Prints made-up clients as JSON, for building and testing with invented
// details only. Run with: npm run demo-client -- [first seed] [count] [yyyy-mm-dd]
// e.g. npm run demo-client -- 7 3 2026-12-18
import { makeDemoClient } from '../src/demo/demoClient.ts';

const [seedArg = '1', countArg = '1', today = new Date().toISOString().slice(0, 10)] = process.argv.slice(2);
const first = Number(seedArg);
const count = Number(countArg);
if (!Number.isInteger(first) || !Number.isInteger(count) || count < 1 || !/^\d{4}-\d{2}-\d{2}$/.test(today)) {
  console.error('Usage: npm run demo-client -- [first seed] [count] [yyyy-mm-dd]');
  process.exit(1);
}
const clients = Array.from({ length: count }, (_, i) => makeDemoClient(first + i, today));
console.log(JSON.stringify(count === 1 ? clients[0] : clients, null, 2));
