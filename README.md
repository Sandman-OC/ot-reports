# Quietpen

An installable web app that saves occupational therapists (OTs) time writing
reports. The OT enters a client's facts once and templates fill each report;
the OT writes every clinical judgement. Client and practice information stays
on the OT's computer: the app sends nothing over the internet.

It runs at <https://quietpen.pages.dev>; the app's Install page says how to
install it on a Windows computer, a Mac or an iPad.

> **Before real client information:** an OT checks the wording of the report
> templates, and the practice approves the app with its privacy facts sheet.
> Every client in the app's tests and these pictures is made up.

## About the project

### What it does and for whom

OTs spend a large share of their week writing reports: NDIS functional
capacity assessments, progress reports, school and paediatric assessments,
and letters to referring doctors. Much of each report repeats facts the OT
already recorded. The app keeps those facts in one client file and fills
fixed report templates from them, leaving interpretation, recommendations and
support hours to the OT. Its first user writes paediatric reports in
Victoria, Australia; it is built for OTs in general. The research behind it
estimates 10-25% less writing time once practised, and the app's own time
log measures that against each OT's baseline.

### Privacy design

OTs may not share client information, or their practice's business
information, outside the practice, so the app is built to keep both on the
OT's computer:

- **No network.** A Content-Security-Policy with `connect-src 'none'`, sent
  by the host and repeated in the page, stops the page connecting anywhere.
  Only the service worker fetches, and only the app's own files. A code check
  and a browser journey in Chromium and WebKit fail any change that sends
  something.
- **Encrypted at rest.** Every record is encrypted with AES-GCM under a
  random data key, which is stored only wrapped by the OT's passphrase
  (PBKDF2-SHA-256, 600,000 iterations) and by a printed recovery key.
  The browser's storage holds the wrapped keys and, per record, the
  ciphertext with its id, kind and timestamps only.
- **Locks itself.** After 10 minutes idle, or on Lock now, the key is dropped
  and every screen that showed client details is cleared.
- **Data leaves only by the OT's hand:** an exported report, or an encrypted
  backup file.
- **Updates wait.** A new version runs only after the OT presses Update, so
  code that sees client records never changes on its own.

### Screens

All four pictures come from the built app with made-up details.

![First run: the OT sets a passphrase of 12 characters or more, rated by a strength meter, to create the encrypted store](docs/pictures/setup.png)

![The privacy check: each way client details could leave through the browser or the computer, with the steps for this device and a tick for each](docs/pictures/privacy-check.png)

![A made-up client's intake facts: each fact with its source, date, setting and NDIS domain tags, entered from the keyboard](docs/pictures/client.png)

![The time log: minutes per report written the usual way, the medians per report type, and the research's estimate beside them](docs/pictures/time-log.png)

### Stack

TypeScript, React 19 and Vite 8, as an installable offline web app with a
service worker. IndexedDB for storage and WebCrypto for encryption. The
only other runtime package is docx 9.17.0 (MIT) for Word files, with its two
small dependencies, fflate and nanoid; it loads only when the OT saves a Word
file. Node's test runner for logic and Playwright
for journeys. The same stack as
[Letterway](https://github.com/Sandman-OC/letterway), a handwriting tracing
app for children and their OT.

### How it is tested

- Unit tests (Node's test runner) cover the encryption, backups, the
  passphrase rules, the host's headers, the network code check, the demo
  clients, the time log's sums and the client file's ages, tool ranges,
  pasted lists, COPM change and GAS T-score, the report engine's filling,
  checks, sign-off, file names and exports, and which of two overlapping
  reloads of the open store reaches the page.
- Browser journeys (Playwright, in Chromium and WebKit, against the built
  app) cover the network lock, offline use and updates, the encrypted store
  from first run to tamper reports and restores, the time log, filling
  in a client file from the keyboard, and making a template and writing,
  signing and exporting a report.
- `npm run test:e2e` builds the app, runs the network code check and every
  journey; it gates each change. GitHub Actions runs the type check, unit
  tests and journeys on each push to main.

### Build status

The build is eight pieces; the plan is in [docs/PLAN.md](docs/PLAN.md).

| Piece | Status |
| --- | --- |
| 1. App shell and network lock | Built |
| 2. Encrypted store, lock and backup | Built |
| 3. Client file: profile, consent, facts, scores and goals | Built |
| 4. Time log | Built |
| 5. Report engine and exports | Built |
| 6. The six report templates | Built; wording not yet checked by an OT |
| 7. Release: name, hosting, install guide and privacy pages | Built |
| 8. AI drafting | Not in release 1 |


## Privacy rules for everyone working on the app

- Use made-up clients only. Never put a real client's details, a real report
  or a practice's own templates or letterhead into the code, tests, issues or
  screenshots. `npm run demo-client` makes invented clients, each marked
  made-up and carrying an invented surname.
- Made-up identifiers must not look real. An NDIS participant number,
  Medicare card number, Australian mobile number or AHPRA registration in
  the shapes `scripts/publish-github.sh` scans for stops every later publish,
  since each publish scans the whole history. Check a branch with
  `scripts/publish-github.sh --dry-run <branch>` before it merges.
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

## The client file

Code in `src/client/` and `src/ui/ClientFile.tsx`.

- One encrypted record of kind `client` holds a client's whole file, so a
  restore or a damaged record moves or loses the file together. Stores made
  before the client file hold made-up clients in the demo generator's shape;
  they open as client files.
- Profile: names, preferred name, date of birth with age today and at each
  assessment date (years;months), pronouns, identity-language preference
  (identity-first unless changed), school and year, funding, diagnoses as
  reported and by whom, and the referral.
- Consent register: parental responsibility, consent date, scope and giver,
  the child's assent, a 15 to 17 year old's own consent, re-consent at 18,
  an adult's decision supporter or nominee, and consent for the NDIA, school,
  doctor and family. It lists what the client's age still needs.
- Intake facts (source, date, setting, NDIS section 24 domains) and
  observations (setting, date, domain). Enter adds a fact and keeps the
  source, date and setting; Alt and 1 to 6 toggles a domain while typing. A
  pasted list becomes one fact per line; on each line 1 to 6 toggle a
  domain, p, t, c, o and r set the source, arrows move and Delete drops it.
  The same keys tag a saved fact; Enter edits it.
- Scores: `src/client/tools.ts` lists the research guide's 17 score tools
  with name, edition and age range only. The OT types standard, scaled, T
  and percentile scores, the confidence interval and the publisher's band
  label as printed, and adds subtest lines. A tool used outside the client's
  age range gets a warning. No norms, conversion or descriptor tables, or
  test questions are in the app.
- Goals: COPM performance and satisfaction 1 to 10 per review with the change
  from the first rating; GAS and GAS-Light goals with the OT's description of
  each level from -2 to +2, and the GAS T-score per rating date (Kiresuk and
  Sherman, rho 0.3, weights 1 unless the OT sets them).
- Client fields turn off the browser's form autofill, which would otherwise
  keep typed names in the browser profile outside the encrypted store.

## Reports and templates

Code in `src/report/`, screens in `src/ui/Reports.tsx` and
`src/ui/Templates.tsx`.

- A template is a name, a report type, a receiver, a letterhead and a list of
  sections. A section is fixed text with `{placeholders}` filled from the
  client file; sentences written from client-file entries through the phrase
  bank; a table of scores or goals; or a section the OT writes, shown empty
  beside the client-file entries relevant to it, each with a box to tick once
  used.
- Templates are records of kind `template` in the encrypted store. The app's
  code holds only its built-in templates, a short starter and the default
  phrase bank, all in the project's own words; the OT's templates, letterhead
  and wording never enter the code.
- Built-in templates (`src/report/library.ts`), one per report type: a new
  template starts from the one for its report type, or from the short
  starter. Their structure comes from public sources only (AOTA's
  documentation elements, the NDIA's public guidance on plan reassessment
  reports and assistive technology evidence, the NCCD's evidence rules and
  the research guide's section order); nothing is copied from a manual, a
  publisher's report, a real report or a practice's template. Each has
  identifying details and consent, a family summary, the referral,
  background, views by source, the assessments used and testing conditions,
  results by area of daily life, interpretation, strengths, impressions,
  recommendations, goals, a score appendix and a glossary, with sign-off
  added at export. The NDIS progress template adds the NDIA's headings
  (service details, functional capacity at the start, progress towards
  goals, barriers and risks, other supports, detailed recommendations); the
  school template adds the NCCD evidence statement (who assessed, their
  qualification, the assessment dates) and a functional impact section; the
  functional capacity assessment goes area by area; the assistive
  technology template follows the NDIA's evidence list (options trialled,
  best value, effect on other supports, training, risks, cost); the Medicare
  item 82010 template is a short letter to the referring doctor.
  Interpretation, impressions, strengths and recommendations are always
  sections the OT writes.
- The phrase bank also holds a description of each of the 17 tools (its
  full name, the dates given and what it measures), written once per tool
  used, and one sentence per receiver saying who the report is for, which
  fills `{report.purpose}`. A template saved before a phrase existed uses the
  default for it.
- The phrase bank has one pattern per kind of entry. A score sentence's
  pattern is chosen by which kind of score was typed (standard, scaled, T,
  percentile or the publisher's label), never by its value, and no pattern
  turns a score into a recommendation, a diagnosis or support hours.
- The template editor renames, reorders, adds and removes sections, edits
  fixed text and section settings, and sets the letterhead lines and whether
  the logo from Settings shows.
- A report is one record of kind `report` under its client's id, so it is
  deleted and backed up with the client. It keeps a copy of its template.
  Every sentence can be edited; an edited one is highlighted and marked
  Edited, with Undo edit. "Fill again from the client file" brings in new
  entries and keeps the OT's edits and writing.
- Checks before sign-off: every number and test name in the text traces to
  an entry in the client file; unused entries are listed; no OT-written
  section is empty; consent to send to the receiver is recorded with its
  date; ages and dates agree with the client's date of birth, the file's
  dates and the report date; the identity-language preference is followed
  (for autism, disability, dyspraxia and dyslexia); every placeholder had a
  value; and family summary sentences over 25 words are flagged. A number,
  test name, age or date the OT means (a number of sessions, a review date)
  can be confirmed as theirs; the rest need the text or the client file
  changed. Unused entries and long sentences do not stop sign-off.
- Signing adds the OT's name, qualification, registration number and the
  day, and locks that version. A change after that starts a new version; the
  signed ones stay as they were.
- Exports, of a signed version only: DOCX with the letterhead and logo in the
  page header; PDF through the browser's print, where a print stylesheet
  prints the report alone; and a rich-text copy (HTML with a plain-text twin,
  without the letterhead) for pasting into practice software. File names
  default to the client's initials, the report type and the date, such as
  `RP-paediatric-initial-assessment-2026-12-18`, and the print window offers
  the same name for the PDF.
- Each report starts a time log entry, and its active writing minutes go to
  it while the OT edits the draft.

## Updates

A new version is stored in the background when the OT opens the app online,
and is used only after they press Update. Code that will see client records
never changes without the OT choosing it. The app shows its release number
(`src/release.ts`, kept equal to `package.json`'s version) beside the build's
hash, and says when no new version is waiting.

## Privacy check, install guide and privacy facts

Code in `src/ui/Guides.tsx`. These pages show no client details, so they open
from the page buttons under the app's name whether the store is locked or
not; an open client file or draft keeps its place while one is read.

- **Privacy check:** the ways client details can leave without the app
  sending them, one check each: enhanced or cloud spell check (Chrome, Edge),
  a browser profile with no writing or grammar extensions, dictation that
  does not run on the device, exports and backups saved outside storage the
  practice approves (synced Desktop, Documents and Downloads folders),
  screen capture (Windows Recall, Click to Do, screen sharing) and system
  writing tools (Apple Intelligence's ChatGPT extension, Copilot). Steps for
  the device and browser the page detects come first. Ticks are not saved.
- **Install:** Chrome or Edge on Windows, Safari, Chrome or Edge on a Mac,
  and Safari on an iPad, where the Home Screen app keeps records apart from
  Safari's tabs; then the first-run steps.
- **Privacy facts:** a sheet for the practice that prints on one A4 page:
  what is stored and where, the encryption, that nothing is sent, no AI, how
  information leaves, how to delete, retention and updates.
- The page sets `writingsuggestions="false"`, asking browsers not to offer
  their own writing suggestions.

## Hosting

Cloudflare Pages project `quietpen`, free, at <https://quietpen.pages.dev>.
Cloudflare builds nothing: the built `dist/` folder is uploaded from the
developer's computer after a merge to main.

```sh
npm run build
npx wrangler@4.175.0 pages deploy dist --project-name quietpen --branch main
LIVE_URL=https://quietpen.pages.dev npx playwright test e2e/live.spec.ts e2e/release.spec.ts
```

The last line checks the live address: the headers from `_headers` on the
page, the service worker and the built files, the deployed `sw.js` equal to
the local build's, nothing requested while the app is used, and every report
type written, signed and saved there. Wrangler releases after 4.175 send new
projects to Cloudflare Workers rather than Pages, so the version is pinned.

Cloudflare adds Network Error Logging headers to a site that sends none,
which would have browsers report failed loads to Cloudflare. `_headers` sends
`NEL: {"max_age":0}` and removes `Report-To`, so browsers keep no such policy.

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
npm run build && npm run samples -- samples   # each built-in template filled for the made-up sample client, as DOCX and PDF
npm run icons        # redraw the placeholder icons into public/
```

`npm run test:e2e` is the gate for every change: it builds the app, runs the
network code check over the source and the build, and runs every journey in
Chromium and WebKit. Set `E2E_EVIDENCE_DIR` to a folder to save screenshots
of the journeys there.

A failed journey keeps a Playwright trace in `test-results/` (or in
`E2E_OUTPUT_DIR` when set): the page before and after each step, the console
and the requests. Open it with `npx playwright show-trace <path to trace.zip>`.
Journeys that pass keep nothing. Traces hold whatever the journey showed,
which is made-up data only.

## Publishing to GitHub

Work is reviewed and merged on the developer's computer; GitHub gets a copy
of main. After each merge, from Git Bash inside the repository:

```sh
scripts/publish-github.sh --dry-run   # rewrite and scan only
scripts/publish-github.sh             # rewrite, scan, then push main
```

The script copies main into a throwaway repository, sets every commit's
author and committer to the GitHub account's no-reply address, and checks
that the files are unchanged. It then scans every commit and message for
other identities, database, environment and key files, token shapes, the
local authors' email addresses, Australian client identifiers (NDIS
participant, Medicare card and mobile numbers, AHPRA registrations) and the
private values in `.git/info/publish-deny`, a file kept only on the
developer's computer. It pushes only if the scan is clean, and never with
force. The header of the script lists its settings.

## Tests

| File | What it checks |
| --- | --- |
| `test/headers.test.ts` | The host's headers: the plan's policy on every page, the service worker's own policy, and how `_headers` rules combine |
| `test/network-apis.test.ts` | The network code check finds each forbidden interface, allows `fetch` in the service worker only, and passes on the source |
| `test/demo-client.test.ts` | Demo clients are made-up, repeatable from their seed, and have ages that agree with their birth dates |
| `test/vault.test.ts` | Wrong passphrase, recovery key, passphrase change, a fresh IV per write, tamper detection, and backup and restore |
| `test/timelog.test.ts` | Pauses over 2 minutes left out of writing time, the OT's correction kept and undone, baseline entries checked, medians and counts per report type, and the CSV's exact columns |
| `test/client.test.ts` | Age in years;months, the 17-tool catalogue and its age warning, splitting a pasted list, COPM change, the GAS T-score, consent register notices, score typing checks, and made-up clients as client files |
| `test/report.test.ts` | Placeholders and phrase sentences filled from the file, score sentences the same whatever the value, sentence splitting, filling again keeping edits, every check before sign-off, sign-off locking a version, file names, and the DOCX and rich-text exports |
| `test/templates.test.ts` | Every built-in template's placeholders resolve for the made-up sample client; changing every score changes only the scores (no score-to-recommendation rule); the NDIA progress headings; the NCCD evidence statement; a description for each of the 17 tools; the publisher's label quoted as typed; the receiver wording; identity-first wording; older templates fall back to the default phrases |
| `test/release.test.ts` | The release number shown is the package version, and the device and browser are read from real browser descriptions, an iPad included |
| `test/strength.test.ts` | The 12-character rule, the strength meter's levels, and the recovery key reading back as typed |
| `test/newest.test.ts` | Of reloads that overlap, only the newest started reaches the page: an older one's list or error never replaces it, and a reload overtaken by a newer one finishes only once that one is shown |
| `e2e/network.spec.ts` | The built app sends nothing and the browser enforces the policy |
| `e2e/update.spec.ts` | The app opens offline, and a new version waits for the Update press |
| `e2e/timelog.spec.ts` | Baseline entry, recorded minutes from a restored backup, a correction, the medians, the CSV with no client details, the log encrypted at rest and kept across a lock |
| `e2e/client-file.spec.ts` | An OT fills in a client file from the keyboard (profile, consent, typed and pasted facts tagged by key, an observation, scores with the age warning, COPM change, GAS T-score); nothing typed is readable in the raw store, nothing is requested, and it all opens after a lock |
| `e2e/report.spec.ts` | An OT makes and changes a template, fills a report from a made-up client's file, edits a sentence and sees it marked, writes their sections, clears the checks, signs, saves a DOCX with the letterhead, prints to PDF, copies rich text; the minutes reach the time log, nothing is readable in the raw store and nothing is requested |
| `e2e/templates.spec.ts` | An OT makes a template from the built-in NDIS progress template and fills it from the made-up sample client: the NDIA headings, tool descriptions and receiver wording appear, and only the OT's own sections stop sign-off |
| `e2e/guides.spec.ts` | The privacy check lists the six hidden exits with the detected device's steps first, the install guide shows the app's address, the facts sheet prints on one A4 page, the version is shown, the pages open while locked, and reading them asks for nothing |
| `e2e/release.spec.ts` | With the made-up sample client, a report of each of the six types is written, signed and saved as DOCX from its built-in template, requesting nothing but the app's own files; runs against the live address too with `LIVE_URL` |
| `e2e/live.spec.ts` | Only with `LIVE_URL`: the live address sends the headers in `_headers` and no error-reporting headers, serves this build, and the app there requests nothing while used and refuses connections |
| `e2e/vault.spec.ts` | First run, wrong passphrase, recovery key, passphrase change, no readable name in the raw store, two quick saves both listed when the first one's reload finishes last, locking clears the page, idle lock, tamper report with repair by restore and delete, re-issued recovery key, refused storage, backup round trip, delete with confirmation, and the backup reminder |
