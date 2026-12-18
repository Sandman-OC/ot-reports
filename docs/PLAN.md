# Plan: an OT report-writing app

This is the accepted plan for the app, with the decisions made on it. Each
piece of the build follows it; a change of plan is recorded here.

## The ask

Occupational therapists (OTs) spend a large share of their week writing
reports. The app should save them writing time. OTs must not share client
information, or their practice's business information, with anyone outside
the practice, so the app must keep both on the OT's own computer.

## The idea

The OT enters a client's facts once. Fixed templates fill each report from
them, one report per receiver. The OT still writes every clinical judgement.

What a report is made of, and who writes it:

| Part of a report | Share | Written by |
| --- | --- | --- |
| Fixed text: identifiers, consent, test descriptions, sign-off | 25-30% | the template |
| From the client file: background, views by source, score sentences, observations, goal table | 30-40% | the template |
| Interpretation, strengths, impressions, recommendations and support hours | 30-45% | the OT |

Estimated saving: 10-25% of writing time once practised, about 0.5-1.5 hours
per NDIS functional capacity assessment, and slower for the first few weeks.
This is the research's estimate, not a measurement; the time log (piece 4)
measures it against the OT's own baseline.

Before export the app checks that every number and test name traces to an
entry in the client file.

## Decisions

| Question | Decision |
| --- | --- |
| Which report types get templates in release 1 | All six: paediatric initial assessment; NDIS progress or plan reassessment; school, NCCD or handwriting; NDIS functional capacity assessment (FCA); NDIA assistive technology or home modification form; Medicare item 82010 letter to the referring doctor. (The proposal was the first three.) |
| What the app keeps after a report is signed | The client's facts and goals, for the next report, until the client is closed. |
| AI in release 1 | None. Decide from 4 to 6 weeks of time logs. |
| Where the code lives | github.com/Sandman-OC/quietpen (first published as ot-reports), public once its first private copy was checked; renamed to the app's name at release. Each piece is reviewed and merged on the developer's computer, then `scripts/publish-github.sh` publishes main: it sets every commit to the GitHub account's no-reply address, scans for private details and client identifiers, and pushes without force. GitHub Actions runs the type check, unit tests and journeys on each push; the local gate decides each merge. |
| Careful review | Pieces 1 (this setup), 2 (encrypted store) and 8 (AI, if ever built) each get an independent review before they merge. |

Report-type notes from the research: writing times come from fee schedules
(paediatric initial 1.5-3 h, NDIS progress 1-3 h, school 1.5-3 h, NDIS FCA
6-8 h, AT or home modification form 3-6 h, Medicare 82010 letter 0.5-1.5 h).
Adult FCAs move to NDIA assessors from April 2027. The AT and home
modification forms are the least templated: 16-18 page NDIA forms.

## Assumptions

- The app is for OTs in general. Its first user writes paediatric reports in
  Victoria, Australia.
- Reports are written on a Windows or Mac computer in a current Chrome, Edge
  or Safari. The app also works on an iPad.
- Signed reports go into the practice's own record system or Word, so the app
  exports DOCX, PDF and copy-and-paste text.
- One OT per install. No sharing between colleagues and no syncing between
  devices in release 1; an encrypted backup file moves data.
- Free, with no accounts and no payments.
- Everyone building the app works with made-up clients only, never real
  client information or a practice's real templates.
- The app ships no test norms, conversion tables, descriptor tables or test
  question text. The OT scores in the publisher's tool and types the results.
- The app never turns scores into recommendations, diagnoses or support
  hours. That keeps it a documentation tool, outside medical-device rules and
  automated-decision disclosure.
- Victoria's Health Records Act applies beside the Privacy Act. The practice's
  record system carries the legal retention duty: until the later of age 25
  or 7 years after the last service (from secondary sources; the Act's current
  text was not checked).
- The app is named Quietpen, chosen at release from three names. "OT reports"
  was its working name and stays the id of its store and backup format.

## Stack

TypeScript, React 19 and Vite 8 (the same stack as Letterway). An installable
offline web app: manifest, icons, and a build-time service worker that waits
for the OT's Update press before switching versions. IndexedDB for storage,
WebCrypto for encryption, the docx package (version 9, MIT) for Word files,
the browser's print for PDF. Node's test runner for logic; Playwright in
Chromium and WebKit for journeys. Hosting on Cloudflare Pages, free, HTTPS.
Runtime code is only React, react-dom and docx with its two small
dependencies; system fonts; no CDNs.

## Privacy design

How client information stays private:

- The static host serves the app's files and holds no client data.
- On the OT's computer, the installed app works offline. Client files, the
  practice's templates and letterhead, and the time log live in an encrypted
  store; nothing is kept in plain text.
- The network is blocked: no requests, analytics or AI. A test on every
  change proves nothing is sent.
- Data leaves only when the OT exports a signed report (DOCX or PDF, into the
  practice's record system) or an encrypted backup (to storage the practice
  approves).

### Encryption

A random 256-bit data key encrypts every record with AES-GCM and a fresh
96-bit IV per write. The data key is wrapped by a key derived from the OT's
passphrase (PBKDF2-SHA-256, 600,000 iterations, random salt), and separately
by a recovery key shown once at setup to print. IndexedDB holds only
ciphertext plus record ids, kinds and timestamps. The key lives only in
memory. The app locks after 10 minutes idle (adjustable 2-60) or on Lock now,
and clears the screen when it locks. Persistent storage is requested on first
run.
A backup file uses the same scheme under its own data key and salt, wrapped
by a backup passphrase and by a secret derived one way from the recovery key,
so the printed recovery key also opens every backup.

### Network lock

A Content-Security-Policy sent by the host and repeated in a meta tag:

```
default-src 'self'; script-src 'self'; style-src 'self'; img-src 'self' blob: data:; font-src 'self'; connect-src 'none'; object-src 'none'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'
```

plus `Referrer-Policy: no-referrer`. Only the service worker fetches, and
only the app's own files. Two tests guard it: an end-to-end journey that
fails if any request leaves after the app's files load or goes to another
origin, and a code check that nothing but the service worker calls fetch,
and nothing uses XMLHttpRequest, WebSocket, EventSource or sendBeacon.

### Hidden exits

A privacy check screen walks the OT through each one:

- keep Chrome's or Edge's enhanced spell check off (when on, it sends typed
  text to Google or Microsoft);
- use a browser profile with no writing or grammar extensions;
- use no browser or system dictation for client details unless it runs on the
  device (Chrome's speech recognition uses a server by default);
- save exports and backups only to storage the practice approves;
- keep screen-capture features such as Windows Recall off, or excluding the
  app;
- keep system writing tools off for the app.

Basic spell check stays on, since it runs on the device.

### Business information

The practice's templates, letterhead and own wording are created inside the
app, stored encrypted, and never written into the app's code or repository.
The app's built-in templates come only from public sources and our own
wording.

## The build: eight pieces

The build is separate pieces, not one change. The network lock and the
encrypted store get their own review before any piece stores client facts.
Pieces whose needs are met run at the same time.

1. **App shell and network lock** (careful review). New repository and
   project, scaffold, offline install, the Content-Security-Policy, both
   network tests, a made-up demo client generator, CI once the code is on
   GitHub, and this plan.
2. **Encrypted store, lock and backup** (careful review; needs 1). Passphrase
   setup with a strength meter, recovery key, auto-lock, passphrase change,
   encrypted backup and restore of everything or one client, a reminder when
   the last backup is over 7 days old, delete one client or everything. The
   OT's name, qualification, registration number, practice name and
   letterhead logo, all encrypted. Tests cover the wrong passphrase, the
   recovery key, tampering, the backup round trip, and the raw store holding
   no readable client name.
3. **Client file** (needs 2). Profile: names, date of birth with age at each
   assessment, pronouns, identity-language preference (identity-first by
   default), school and year, funding, diagnoses as reported, referral.
   Consent register: parental responsibility (both parents, one, court
   orders, out-of-home care), the child's assent, a 15-17-year-old's own
   consent, re-consent at 18, an adult's decision supporter, and consent per
   receiver. Intake facts and observations with source, date, setting and
   NDIS section 24 domain. Scores: the research's 17 tools with edition and
   age range only; the OT types derived scores, confidence intervals and the
   publisher's band label as printed; a warning when age is outside a tool's
   range. Goals: COPM 1-10 with change, GAS and GAS-Light -2 to +2 with the
   GAS T-score. Keyboard-first entry and pasting a list of facts to tag.
   As built: the 17 tools are the guide's table less its two goal tools
   (COPM and GAS, under Goals), with BRIEF2 and BRIEF2A apart for their age
   ranges; a range written in whole years runs to the last month of its final
   year. A client's whole file is one encrypted record.
4. **Time log** (needs 2). Active writing minutes per report, recorded
   automatically and correctable. Baseline entries for reports written the
   usual way. Median minutes per report type before and with the app. A CSV
   export with no client details.
5. **Report engine** (needs 3 and 4). Templates as sections: fixed text with
   placeholders, sentences from phrase-bank patterns, tables, and OT-written
   sections shown beside their relevant facts. Phrase banks never map scores
   to recommendations or hours. A template editor for the OT's own sections,
   wording and letterhead. Checks before export: every number and test name
   traced to an entry, unused entries listed, no empty OT section, consent
   recorded for the receiver, dates and ages agree, the identity-language
   preference applied, long sentences flagged in the family summary. Sign-off
   locks the version. Exports: DOCX with letterhead, PDF, rich-text copy. File
   names default to initials, report type and date.
   As built: the app's code holds one starter template and the default
   phrase bank in our own words; the OT copies the starter to make each
   template. Exports are of signed versions only. A number, test name, age or
   date the checks cannot trace can be confirmed by the OT as their own (a
   number of sessions, a review date); an empty OT section, missing consent,
   a placeholder the file cannot fill and identity language that does not
   follow the preference cannot. The identity-language check knows autism,
   disability, dyspraxia and dyslexia.
6. **Templates** (needs 5). The six report types above, in the research's
   section order: identifying details and consent, a one-page family summary,
   referral, background, views by source, assessments and conditions,
   observations, results by area of daily life, interpretation, strengths,
   impressions, recommendations, goals, sign-off, score appendix and glossary.
   NDIS progress adds the NDIA's headings; school adds the NCCD evidence
   statements. Phrase banks in our own words: a description of each tool,
   score sentences per score kind, receiver wording, strengths-based wording.
   Each template is filled with a made-up client as DOCX and PDF for the OT's
   wording check.
   As built: one built-in template per report type in `src/report/library.ts`;
   a new template starts from it or from the short starter. Results by area
   of daily life are the OT's observations under the six NDIS section 24
   areas, after the score sentences. The Medicare 82010 template is a short
   letter to the referring doctor, without the family summary, glossary or
   score appendix. The phrase bank adds a description per tool and a
   sentence per receiver (`{report.purpose}`). `npm run samples` makes the
   filled DOCX and PDF samples through the built app's own exports, with the
   OT's sections holding their prompts.
7. **Release** (needs 6). A name chosen from three; Cloudflare Pages hosting
   with the headers checked on the live address; an install guide for a
   computer and an iPad; the privacy check screen; a one-page privacy facts
   sheet for the practice; the version with an Update button; a final
   made-up-client run in Chromium and WebKit, and the network test against
   the live address.
   As built: named Quietpen and hosted at quietpen.pages.dev by uploading the
   build with Wrangler; `_headers` also turns off Cloudflare's Network Error
   Logging. The privacy check, install guide and facts sheet are pages of the
   app. `e2e/release.spec.ts` writes, signs and saves every report type for
   the made-up client, and `e2e/live.spec.ts` checks the headers and the
   network silence; both run against the live address with `LIVE_URL`.
8. **AI drafting** (not built: release 1 has no AI). Would be built only if
   the time logs justify it: Chrome's built-in on-device model drafting
   background and observation paragraphs only, off by default, with each
   client's consent recorded first, AI-made text labelled until the OT
   accepts each sentence, and unsupported names or numbers flagged.

Steps only the OT can take:

- Log writing minutes for reports written the usual way, for 4 to 6 weeks
  from the start, as the baseline.
- Check the wording of every report template, after piece 6.
- Install the app and do a first run with a made-up client, after piece 7.
- Get the practice's approval before entering real client information, after
  piece 7.

Not in release 1: reading scores from publisher PDFs (fragile, and
publishers' terms are unclear), session audio, syncing devices, sharing with
colleagues, more report types, and links to practice software.

## Risks

- The browser can lose its storage if site data is cleared. Covered by
  encrypted backups, the backup reminder and the record living in the
  practice's system.
- A forgotten passphrase locks the data for good, apart from the printed
  recovery key.
- Every update is new code that sees client data. Covered by three runtime
  packages, pinned versions, the network lock, and updates only on the OT's
  press.
- Template wording could be clinically wrong. The OT's wording check comes
  before any real use.
- The 10-25% saving is an estimate; no study has timed template-built OT
  reports. The time log measures it against the baseline.
- Chrome's on-device Prompt API: one report says it reached the web in Chrome
  148, while Chrome's own page lists extensions only. It needs 16 GB of memory
  and 22 GB free. This matters only if AI is ever added.

Sources: the research guide behind this plan, Google's Chrome spell check
help, MDN on Web Speech recognition, Chrome's built-in AI page, and the npm
registry entry for docx.
