import { defineConfig, devices } from '@playwright/test';

// Journeys run against the built app (npm run test:e2e builds it first),
// served by scripts/serve.ts with the headers the host sends; e2e/site.ts
// starts that server. The OT writes reports on a Windows or Mac computer in
// Chrome, Edge or Safari, so each journey runs in Chromium and in WebKit.
export default defineConfig({
  testDir: 'e2e',
  outputDir: process.env.E2E_OUTPUT_DIR ?? 'test-results',
  workers: 1,
  reporter: 'list',
  timeout: 60_000,
  use: {
    locale: 'en-AU',
    timezoneId: 'Australia/Sydney',
    // Some failures happen once in many runs and will not repeat on demand, so
    // a failed journey keeps its trace (page snapshots before and after each
    // step) in outputDir; passing journeys keep nothing.
    trace: 'retain-on-failure',
  },
  projects: [
    { name: 'desktop-chromium', use: { ...devices['Desktop Chrome'] } },
    { name: 'desktop-webkit', use: { ...devices['Desktop Safari'] } },
  ],
});
