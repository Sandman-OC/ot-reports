// Pages that show no client details, so they open whether the store is locked
// or not: the privacy check, the install guide and the privacy facts sheet.
import { useState, type ReactNode } from 'react';
import { APP_NAME, RELEASE } from '../release.ts';
import { detect, type Browser, type Device } from './device.ts';

const here = () => detect(navigator.userAgent, navigator.maxTouchPoints ?? 0);

const DEVICE_NAME: Record<Device, string> = { windows: 'a Windows computer', mac: 'a Mac', ipad: 'an iPad', other: 'a device this guide does not cover' };
const BROWSER_NAME: Record<Browser, string> = { chrome: 'Chrome', edge: 'Edge', safari: 'Safari', other: 'a browser this guide does not cover' };

function Path({ children }: { children: ReactNode }) {
  return <span className="path">{children}</span>;
}

interface Exit {
  id: string;
  title: string;
  why: string;
  steps: { who: string; for: (Device | Browser)[]; text: ReactNode }[];
}

// Each hidden exit is a way client details can leave the computer without the
// app sending anything: the browser, an extension or the system does it.
export const EXITS: Exit[] = [
  {
    id: 'spell-check',
    title: 'Enhanced or cloud spell check is off',
    why: "Chrome's enhanced spell check sends what you type to Google, and Edge's Microsoft Editor sends it to Microsoft. Basic spell check works on the computer.",
    steps: [
      {
        who: 'Chrome',
        for: ['chrome'],
        text: (
          <>
            Open <Path>Settings › Languages</Path> (or type <code>chrome://settings/languages</code> in the address bar). Under Spell check, choose <strong>Basic spell check</strong>.
            Leave Help me write and Gemini off for this app.
          </>
        ),
      },
      {
        who: 'Edge',
        for: ['edge'],
        text: (
          <>
            Open <Path>Settings › Languages</Path> (<code>edge://settings/languages</code>). Under Writing assistance, choose <strong>Basic</strong>, not Microsoft Editor, and turn
            off <strong>Use text prediction</strong>. Do not use Copilot or Compose on client text.
          </>
        ),
      },
      { who: 'Safari', for: ['safari'], text: <>Safari uses the system's spell check, which works on the device. Nothing to change.</> },
    ],
  },
  {
    id: 'extensions',
    title: 'A browser profile with no writing or grammar extensions',
    why: 'An extension that checks grammar, rewrites, translates, summarises or records the screen can read every page, including client details, and send them to its maker.',
    steps: [
      {
        who: 'Chrome or Edge',
        for: ['chrome', 'edge'],
        text: (
          <>
            Make a profile for report writing: click your profile picture beside the address bar, then <strong>Add</strong> (Chrome) or <strong>Add profile</strong> (Edge). In that profile
            open <code>chrome://extensions</code> or <code>edge://extensions</code> and check the list is empty, or holds only extensions your practice approved. Install and open
            the app from that profile only.
          </>
        ),
      },
      {
        who: 'Safari',
        for: ['safari'],
        text: (
          <>
            Open <Path>Safari › Settings › Extensions</Path> (on an iPad, <Path>Settings › Apps › Safari › Extensions</Path>) and turn off any writing, grammar, translation or AI extension.
          </>
        ),
      },
    ],
  },
  {
    id: 'dictation',
    title: 'No dictation of client details unless it runs on the device',
    why: 'Voice typing often sends your voice to a speech service on the internet. The app has no voice input of its own; this is about the system and browser.',
    steps: [
      {
        who: 'Windows',
        for: ['windows'],
        text: (
          <>
            Voice typing (<kbd>Windows</kbd> + <kbd>H</kbd>) can use Microsoft's online speech recognition. Check <Path>Settings › Privacy &amp; security › Speech</Path>: unless
            Online speech recognition is off and voice typing still works, do not dictate client details.
          </>
        ),
      },
      {
        who: 'Mac',
        for: ['mac'],
        text: (
          <>
            Open <Path>System Settings › Keyboard › Dictation</Path> and read About Dictation &amp; Privacy. Dictate client details only if it says your speech is processed on your Mac
            for your language.
          </>
        ),
      },
      {
        who: 'iPad',
        for: ['ipad'],
        text: (
          <>
            Open <Path>Settings › General › Keyboard</Path> and read About Dictation &amp; Privacy under Enable Dictation. Dictate client details only if it says your speech is processed on
            the iPad for your language.
          </>
        ),
      },
    ],
  },
  {
    id: 'saving',
    title: 'Exports and backups are saved only where the practice approves',
    why: 'A saved report or backup is a file like any other. Desktop, Documents and Downloads are often copied to OneDrive, iCloud or Google Drive without asking.',
    steps: [
      {
        who: 'Chrome or Edge',
        for: ['chrome', 'edge'],
        text: (
          <>
            In <Path>Settings › Downloads</Path>, turn on <strong>Ask where to save each file before downloading</strong>, so you choose the folder each time.
          </>
        ),
      },
      {
        who: 'Safari on a Mac',
        for: ['mac'],
        text: (
          <>
            In <Path>Safari › Settings › General</Path>, set File download location to <strong>Ask for each download</strong>. Check whether{' '}
            <Path>System Settings › your name › iCloud › Drive</Path> copies Desktop &amp; Documents.
          </>
        ),
      },
      {
        who: 'Windows',
        for: ['windows'],
        text: (
          <>
            Check whether OneDrive backs up Desktop, Documents or Pictures: click the OneDrive cloud icon, then <Path>Settings › Sync and back up › Manage back up</Path>.
          </>
        ),
      },
      {
        who: 'iPad',
        for: ['ipad'],
        text: <>When the iPad asks where to save, pick the location your practice approved, not iCloud Drive unless it is approved.</>,
      },
      { who: 'Everywhere', for: [], text: <>Keep backups only on storage your practice approves, and put signed reports in the practice's record system.</> },
    ],
  },
  {
    id: 'screen',
    title: 'Screen-capture features are off or leave the app out',
    why: 'Features that save pictures of the screen, or read it to help you, keep or send whatever client details were showing.',
    steps: [
      {
        who: 'Windows',
        for: ['windows'],
        text: (
          <>
            On a Copilot+ PC open <Path>Settings › Privacy &amp; security › Recall &amp; snapshots</Path>. Turn off <strong>Save snapshots</strong>, or add this app under Filter lists
            (the app to Apps to filter, and this address to Websites to filter). Do not use Click to Do or Copilot Vision on the app's window.
          </>
        ),
      },
      {
        who: 'Mac or iPad',
        for: ['mac', 'ipad'],
        text: <>Do not record or share the app's window, and keep screenshots of it out of iCloud and Photos.</>,
      },
      { who: 'Everywhere', for: [], text: <>Close the app, or lock it, before sharing your screen in a meeting.</> },
    ],
  },
  {
    id: 'writing-tools',
    title: 'System writing tools are off for the app',
    why: 'AI writing tools built into the system can send selected text to a server. The app itself has no AI and asks the browser not to offer writing suggestions.',
    steps: [
      {
        who: 'Mac or iPad',
        for: ['mac', 'ipad'],
        text: (
          <>
            Apple Intelligence's Writing Tools can use Apple's servers, and its ChatGPT extension sends text to OpenAI. In <Path>Settings › Apple Intelligence &amp; Siri</Path>, turn off
            the ChatGPT extension, and do not use Writing Tools on client text.
          </>
        ),
      },
      {
        who: 'Windows',
        for: ['windows'],
        text: <>Do not use Copilot, Rewrite or any other AI writing feature on text from the app.</>,
      },
    ],
  },
];

function matches(step: Exit['steps'][number], device: Device, browser: Browser) {
  return step.for.length === 0 || step.for.includes(device) || step.for.includes(browser);
}

export function PrivacyCheck() {
  const [{ device, browser }] = useState(here);
  const [done, setDone] = useState<Set<string>>(new Set());
  const [all, setAll] = useState(false);
  const toggle = (id: string) =>
    setDone((d) => {
      const next = new Set(d);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  return (
    <section className="panel guide" aria-labelledby="privacy-check-heading">
      <h2 id="privacy-check-heading">Privacy check</h2>
      <p>
        {APP_NAME} sends nothing over the internet, but the browser, its extensions and the computer itself can. Go through each check on every computer or iPad you use for
        reports, before real client details go in, and again after a big system or browser update.
      </p>
      <p className="muted" data-testid="detected">
        This looks like {BROWSER_NAME[browser]} on {DEVICE_NAME[device]}. The steps for it are shown first.{' '}
        <button type="button" className="link" onClick={() => setAll((a) => !a)}>
          {all ? 'Show only those steps' : 'Show the steps for every device'}
        </button>
      </p>
      <p role="status" data-testid="check-count">
        {done.size} of {EXITS.length} checked. Ticks are not saved.
      </p>
      <ol className="exit-list">
        {EXITS.map((exit) => {
          const steps = all ? exit.steps : exit.steps.filter((s) => matches(s, device, browser));
          return (
            <li key={exit.id} className={done.has(exit.id) ? 'done' : undefined}>
              <h3>{exit.title}</h3>
              <p className="muted">{exit.why}</p>
              {steps.length > 0 ? (
                <dl>
                  {steps.map((s) => (
                    <div key={s.who}>
                      <dt>{s.who}</dt>
                      <dd>{s.text}</dd>
                    </div>
                  ))}
                </dl>
              ) : (
                <p>Nothing to change on this device.</p>
              )}
              <label className="tick">
                <input type="checkbox" checked={done.has(exit.id)} onChange={() => toggle(exit.id)} /> Checked on this device
              </label>
            </li>
          );
        })}
      </ol>
    </section>
  );
}

export function InstallGuide() {
  const [{ device }] = useState(here);
  const address = location.origin;
  const order: Device[] = device === 'mac' ? ['mac', 'windows', 'ipad'] : device === 'ipad' ? ['ipad', 'windows', 'mac'] : ['windows', 'mac', 'ipad'];
  const parts: Record<Exclude<Device, 'other'>, ReactNode> = {
    windows: (
      <article key="windows" className="install">
        <h3>Windows computer: Chrome or Edge</h3>
        <ol>
          <li>
            Open <span className="path">{address}</span> in Chrome or Edge, in the browser profile you keep for reports (see the privacy check).
          </li>
          <li>
            Chrome: click the install icon at the right of the address bar, or the <strong>⋮</strong> menu, then <Path>Cast, save and share › Install page as app</Path>. Edge: the{' '}
            <strong>⋯</strong> menu, then <Path>Apps › Install this site as an app</Path>.
          </li>
          <li>Press Install. The app opens in its own window and is in the Start menu; pin it to the taskbar if you like.</li>
        </ol>
      </article>
    ),
    mac: (
      <article key="mac" className="install">
        <h3>Mac: Safari, Chrome or Edge</h3>
        <ol>
          <li>
            Open <span className="path">{address}</span>.
          </li>
          <li>
            Safari: <Path>File › Add to Dock</Path>, then Add. Chrome or Edge: install as on Windows, above.
          </li>
          <li>Open the app from the Dock or Launchpad from now on.</li>
        </ol>
      </article>
    ),
    ipad: (
      <article key="ipad" className="install">
        <h3>iPad: Safari</h3>
        <ol>
          <li>
            Open <span className="path">{address}</span> in Safari.
          </li>
          <li>
            Tap the Share button, then <strong>Add to Home Screen</strong>, then Add.
          </li>
          <li>
            Open the app from its Home Screen icon and set it up there. <mark>The Home Screen app keeps its records apart from Safari's tabs</mark>, so records made in a Safari tab do
            not appear in it.
          </li>
        </ol>
      </article>
    ),
  };
  return (
    <section className="panel guide" aria-labelledby="install-heading">
      <h2 id="install-heading">Install {APP_NAME}</h2>
      <p>
        Installing keeps the app on this device, so it opens without the internet and in its own window. It needs a current Chrome, Edge or Safari. Your records stay in this
        browser on this device: they do not move to another device, and another browser or browser profile on the same computer starts empty.
      </p>
      {order.map((d) => parts[d as Exclude<Device, 'other'>])}
      <article className="install">
        <h3>Then, on every device</h3>
        <ol>
          <li>Go through the privacy check.</li>
          <li>Set a passphrase of 12 characters or more. Print the recovery key and keep it where your practice keeps confidential papers.</li>
          <li>Try it with a made-up client (Make a made-up client) before any real client.</li>
          <li>Get your practice's approval, with the privacy facts sheet, before entering real client details.</li>
          <li>Save a backup each week to storage your practice approves. To move to another device, restore that backup there.</li>
        </ol>
        <p className="muted">
          Do not clear this site's data, browsing data or cookies for this address, and do not use a private window: either removes the records. When a new version is ready the app
          shows an Update button and changes only when you press it.
        </p>
      </article>
    </section>
  );
}

export function PrivacyFacts() {
  const address = location.origin;
  return (
    <article className="facts-sheet" aria-labelledby="facts-heading">
      <div className="no-print facts-actions">
        <button type="button" onClick={() => window.print()}>
          Print or save as PDF
        </button>
        <span className="muted">One page, for the practice manager or privacy officer.</span>
      </div>
      <h2 id="facts-heading">
        {APP_NAME}: privacy facts for the practice
      </h2>
      <p className="sheet-sub">
        Version {RELEASE}. Report writing for occupational therapists. Free, with no account. Address: {address}
      </p>
      <dl className="sheet">
        <dt>What it stores</dt>
        <dd>
          Client files the OT types in (profile, consent, facts, observations, scores, goals), draft and signed reports, the OT's report templates and letterhead, the OT's name
          and registration for sign-off, and a time log of minutes per report type.
        </dd>
        <dt>Where</dt>
        <dd>
          Only in the browser's storage on the OT's own device, under this app's address. The website serves the app's files and holds no client or practice information. Nothing
          syncs between devices.
        </dd>
        <dt>How it is encrypted</dt>
        <dd>
          Every record is encrypted with AES-GCM (256-bit) before it is stored. The key is kept only wrapped by the OT's passphrase (12 characters or more, PBKDF2-SHA-256, 600,000
          rounds) and by a printed recovery key. The app locks after 10 minutes without use (the OT can set 2 to 60) and clears client details from the screen. Backup files are
          encrypted the same way.
        </dd>
        <dt>Nothing is sent</dt>
        <dd>
          The app sends nothing over the internet: no analytics, error reports, accounts or fonts, and the website's own error reporting to its host is turned off. A Content-Security-Policy with <code>connect-src 'none'</code> makes the browser
          refuse any connection from the page, and an automated test in Chromium and WebKit fails any version that requests anything while in use. Once installed it works offline.
        </dd>
        <dt>No AI</dt>
        <dd>
          No AI or language model writes, reads or checks anything. Templates fill fixed sentences from what the OT typed, and the OT writes every interpretation, recommendation and
          support-hours figure.
        </dd>
        <dt>How information leaves</dt>
        <dd>
          Only when the OT chooses: a signed report saved as Word or PDF or copied into the practice's software, or an encrypted backup file. The OT saves these only to storage the
          practice approves. The app's privacy check walks the OT through browser and system features that could send text elsewhere (cloud spell check, extensions, dictation,
          synced folders, screen capture, AI writing tools).
        </dd>
        <dt>How to delete</dt>
        <dd>
          Deleting a client removes their file and reports from the device. Settings › Delete everything removes all records and keys. Clearing the browser's site data for this
          address also removes everything. Backup files and exported reports are separate files and are deleted separately.
        </dd>
        <dt>Retention</dt>
        <dd>
          The app keeps a client's facts and goals for the next report until the OT deletes the client. It is a writing tool, not the clinical record: signed reports go into the
          practice's record system, which carries the legal retention period (in Victoria, until the later of age 25 or 7 years after the last service, as commonly cited).
        </dd>
        <dt>Updates</dt>
        <dd>A new version runs only after the OT presses Update, so the code that sees client records never changes on its own. The source code is public.</dd>
      </dl>
    </article>
  );
}
