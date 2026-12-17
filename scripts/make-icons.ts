// Renders the placeholder app icon - a page of report lines with a closed
// padlock - into the PNG icons the manifest and iPadOS ask for. The real
// icon comes with the app's name at release.
// Run with: npm run icons (needs Playwright's Chromium installed).
import { chromium } from '@playwright/test';
import { join } from 'node:path';

const out = join(import.meta.dirname, '..', 'public');

const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100" width="100%" height="100%">
  <rect x="22" y="12" width="50" height="66" rx="5" fill="#ffffff" stroke="#1f6f78" stroke-width="4"/>
  <g stroke="#1f6f78" stroke-width="4" stroke-linecap="round">
    <line x1="32" y1="28" x2="62" y2="28"/><line x1="32" y1="40" x2="62" y2="40"/><line x1="32" y1="52" x2="50" y2="52"/>
  </g>
  <path d="M60 66 v-6 a8 8 0 0 1 16 0 v6" fill="none" stroke="#1d2428" stroke-width="4"/>
  <rect x="55" y="65" width="26" height="21" rx="4" fill="#1d2428"/>
  <circle cx="68" cy="75" r="3" fill="#f7f7f4"/>
</svg>`;

// The maskable icon keeps its artwork inside the middle 80%, the safe zone
// Android may crop to any shape; iPadOS rounds the corners itself.
const icons = [
  { file: 'apple-touch-icon.png', size: 180, inset: 0.06 },
  { file: 'icon-192.png', size: 192, inset: 0.06 },
  { file: 'icon-512.png', size: 512, inset: 0.06 },
  { file: 'icon-maskable-512.png', size: 512, inset: 0.16 },
];

const browser = await chromium.launch();
for (const icon of icons) {
  const page = await browser.newPage({ viewport: { width: icon.size, height: icon.size } });
  const pad = icon.size * icon.inset;
  await page.setContent(
    `<body style="margin:0;background:#f7f7f4"><div style="padding:${pad}px;width:${icon.size}px;height:${icon.size}px;box-sizing:border-box">${svg}</div></body>`,
  );
  await page.screenshot({ path: join(out, icon.file) });
  await page.close();
}
await browser.close();
