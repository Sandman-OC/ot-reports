# OT reports (working name)

An installable web app that saves occupational therapists time writing
reports. The OT enters a client's facts once and templates fill each report;
the OT writes every clinical judgement. Client and practice information stays
on the OT's computer: the app sends nothing over the internet.

The plan, the decisions made on it and the order of the build are in
[docs/PLAN.md](docs/PLAN.md). This first piece is the app's shell: the
project, offline install, the network lock and its tests, and made-up demo
clients. Nothing is stored yet; the encrypted store is the next piece.

## Privacy rules for everyone working on the app

- Use made-up clients only. Never put a real client's details, a real report
  or a practice's own templates or letterhead into the code, tests, issues or
  screenshots. `npm run demo-client` makes invented clients, each marked
  made-up and carrying an invented surname.
- The app may not talk to the network. Do not add analytics, error
  reporting, web fonts, CDNs or any third-party script.

## The network lock

- `public/_headers` holds the Content-Security-Policy the host sends with
  every page (`connect-src 'none'`, so the page can connect nowhere) and
  `Referrer-Policy: no-referrer`. The build copies the policy into
  `index.html` as a meta tag, so it holds even where the headers are not
  sent. The service worker gets a policy of its own that lets it reach only
  the app's own address, to store the app's files.
- `npm run check:network` checks the source and the build output: only the
  service worker (`src/sw-template.js`) may call `fetch`, and nothing may use
  `XMLHttpRequest`, `WebSocket`, `EventSource` or `sendBeacon`. A dependency
  that does fails it too.
- `e2e/network.spec.ts` opens the built app in Chromium and WebKit and fails
  if the browser asks for anything but the app's own files, asks for anything
  at all while the app is used, contacts another address, or trips the
  policy. It also checks that the headers and meta tag match and that the
  browser refuses a connection the page tries to make.

The dev server (`npm run dev`) has no policy, since its live reload needs a
connection and an inline script. Check privacy behaviour on the build.

## Updates

A new version is stored in the background when the OT opens the app online,
and is used only after they press Update. Code that will see client records
never changes without the OT choosing it.

## Working on it

Needs Node 24 or later.

```sh
npm install
npx playwright install chromium webkit   # once, for the journeys and icons
npm run dev          # development server, no network lock
npm run typecheck
npm test             # unit tests (Node's test runner)
npm run test:e2e     # build, network code check, then the journeys
npm run build && npm run serve   # the built app at http://127.0.0.1:4173, with the host's headers
npm run demo-client -- 1 3 2026-12-18   # three made-up clients from seed 1, aged on that date
npm run icons        # redraw the placeholder icons into public/
```

`npm run test:e2e` is the gate for every change: it builds the app, runs the
network code check over the source and the build, and runs every journey in
Chromium and WebKit. Set `E2E_EVIDENCE_DIR` to a folder to save screenshots
of the journeys there.

## Tests

| File | What it checks |
| --- | --- |
| `test/headers.test.ts` | The host's headers: the plan's policy on every page, the service worker's own policy, and how `_headers` rules combine |
| `test/network-apis.test.ts` | The network code check finds each forbidden interface, allows `fetch` in the service worker only, and passes on the source |
| `test/demo-client.test.ts` | Demo clients are made-up, repeatable from their seed, and have ages that agree with their birth dates |
| `e2e/network.spec.ts` | The built app sends nothing and the browser enforces the policy |
| `e2e/update.spec.ts` | The app opens offline, and a new version waits for the Update press |
