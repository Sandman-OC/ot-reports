# OT reports (working name)

An installable web app that saves occupational therapists time writing
reports. The OT enters a client's facts once and templates fill each report;
the OT writes every clinical judgement. Client and practice information stays
on the OT's computer: the app sends nothing over the internet.

The plan, the decisions made on it and the order of the build are in
[docs/PLAN.md](docs/PLAN.md). Built so far: the app's shell (offline install,
the network lock and its tests, made-up demo clients), the encrypted
store with its lock and backups, and the time log. Until the client file arrives, the only
clients the app saves are made-up ones.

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

## The encrypted store

Code in `src/vault/`; the scheme is in docs/PLAN.md under Encryption.

- On first run the OT sets a passphrase of 12 characters or more; a meter
  rates it on the device. A random 256-bit data key encrypts every record
  with AES-GCM and a fresh 96-bit IV per write. The data key is stored only
  wrapped: by a key derived from the passphrase (PBKDF2-SHA-256, 600,000
  iterations, random salt) and by a recovery key shown once to print.
- IndexedDB (database `ot-reports`) holds the wrapped keys and, per record,
  an id, a kind, two timestamps and the ciphertext. The id, kind and
  timestamps are bound into each record's GCM check, so changing them, or
  moving a ciphertext to another record, fails the check like changing the
  ciphertext does. A record that fails its check is listed on screen and not
  used; a backup refuses to run while one is present. The OT repairs it by
  restoring a backup that holds it, or deletes it after a confirmation.
- A record belonging to a client has an id that starts with the client's id
  and a colon, so one client's records are found without a readable link.
- In memory the data key is a non-extractable CryptoKey. The app locks after
  10 minutes without use (2 to 60 in Settings) or on Lock now; locking drops
  the key and unmounts every screen that showed decrypted content.
- If the page closes before the OT confirms keeping the recovery key, the
  next unlock makes and shows a new one.
- A backup file is the records sealed again under a new data key, wrapped by
  a backup passphrase with its own salt, and also by a secret derived one way
  (HKDF-SHA-256) from the store's recovery key, so the printed recovery key
  opens every backup if the backup passphrase is lost. The file holds neither
  the recovery key nor anything that gives it. Restore opens and checks the whole
  file before writing, then, by id, adds missing records, replaces older ones
  and replaces any stored copy that fails its check whatever its timestamp,
  and lists the clients it added.
- A recovery key re-issued at unlock says that any key printed before no
  longer works, for unlocking and for backups made from then on. If the
  browser refuses storage, the app says so.
- The OT's name, qualification, registration number, practice name, idle
  time and letterhead logo are records like any other.

## The time log

Code in `src/timelog/`, screen in `src/ui/TimeLog.tsx`. It measures the
plan's estimated saving against the OT's own baseline.

- An entry holds a report type, a date and minutes, and nothing else: no
  client, report id or free text. Entries are records of kind `time` in the
  encrypted store, with ids starting `timelog:`, so deleting a client leaves
  the log as it is.
- Reports written the usual way are typed in by the OT as the baseline.
- A report written in the app records its active writing time:
  `useWritingTime` counts the time between edits inside the report's
  editable area, leaving out any pause over 2 minutes, and saves it every
  15 seconds. The report editor (piece 5) starts each report's entry with
  `startAppEntry` and attaches the hook. The OT can type their own minutes
  over the recorded ones, and go back to the recorded ones.
- The comparison shows the median minutes and count per report type, the
  usual way and with the app, beside the research's estimate of 10-25% less
  (an inference, not a measurement).
- "Save the log as CSV" writes the entries' own fields only, so the file can
  be shared without client details.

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
| `test/vault.test.ts` | Wrong passphrase, recovery key, passphrase change, a fresh IV per write, tamper detection, and backup and restore |
| `test/timelog.test.ts` | Pauses over 2 minutes left out of writing time, the OT's correction kept and undone, baseline entries checked, medians and counts per report type, and the CSV's exact columns |
| `test/strength.test.ts` | The 12-character rule, the strength meter's levels, and the recovery key reading back as typed |
| `e2e/network.spec.ts` | The built app sends nothing and the browser enforces the policy |
| `e2e/update.spec.ts` | The app opens offline, and a new version waits for the Update press |
| `e2e/timelog.spec.ts` | Baseline entry, recorded minutes from a restored backup, a correction, the medians, the CSV with no client details, the log encrypted at rest and kept across a lock |
| `e2e/vault.spec.ts` | First run, wrong passphrase, recovery key, passphrase change, no readable name in the raw store, locking clears the page, idle lock, tamper report with repair by restore and delete, re-issued recovery key, refused storage, backup round trip, delete with confirmation, and the backup reminder |
