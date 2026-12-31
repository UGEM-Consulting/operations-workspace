// Visual check (review panel, proposed check 4; built 2026-12-18 at the user's word). Opens the live demo (fictional
// records only) and visits every page in each role's menu, and one page of each kind they link to (a record, a tab), at
// 1366 and 390px, in headless Chrome or Edge through the DevTools protocol, with no new dependency. A page fails when it:
//   - scrolls sideways (the page is wider than the screen);
//   - throws or logs an error in the browser;
//   - reads something the demo has no record for (the demo router logs it when DEMO_REPORT_MISSING=1);
//   - has more than one main (primary) button in its page header or in one card;
//   - has a visible button, link or input with no accessible name;
//   - is a 404, or lands on Access denied (a menu page, or any link a role's pages show it);
//   - doesn't open an IT task in its window from IT tasks (section 95), or the window has one of the problems above;
//   - never answers, though the server was given time to come back and the page was asked for again.
// Each role is asked about one link of every kind it is shown (the same link can open for an administrator and be refused to
// an IT specialist), and every record linked to is asked for once by some role (up to LINKS_PER_KIND of a kind on staging),
// since one bad row among good ones is easy to miss. Asking reads the page's HTML in the role's session, without drawing it.
// Like the style check it is a ratchet: problems already in docs/workflow/visual-baseline.json are tolerated, a new one
// fails. Fix one, then lower the baseline with --update; never raise it to let a new problem in.
//   node scripts/check-visual.mjs            check against the baseline (starts the demo on DEMO_PORT, default the first free port from 3199)
//   node scripts/check-visual.mjs --update   write the current problems as the baseline
//   CHROME_PATH=… the browser; VISUAL_OUT=dir for screenshots of failing pages (default .visual-check/);
//   VISUAL_ROLES=SYSTEM_ADMIN,… only those roles (a quick check; never with --update);
//   VISUAL_WORKERS=4 pages checked at once (default one per processor, at most 4); VISUAL_WIDTHS=1366,390 (1920 found nothing 1366 didn't in the first runs).
//   node scripts/check-visual.mjs --target staging [--update]
//     the same checks on staging (docs/staging.md), signed in as each role's staging test account from the git-ignored
//     .env.staging-accounts (with STAGE_VERCEL_BYPASS), against docs/workflow/visual-baseline-staging.json. It only opens
//     pages, never clicks or saves. Staging pages can show real staff details, so it takes no screenshots unless
//     VISUAL_SCREENSHOTS=1, and those stay on this computer: never upload or commit them. A role whose account can't
//     sign in from a script (an emailed code, or a setup step) is skipped and named.
// Speed: the demo is a development server (its records are never in a build), so each page compiles on its first visit.
// DEMO_FOR_CHECK=1 has it compile with Turbopack and keep every page: with webpack it filled the memory of GitHub's machine for a
// private repository (2 processors, 8 GB), restarted 3 times in a run and took 1,664s instead of 455s (Dec 25, 2026).
// The check asks for every page at once first so they compile together, then checks them in parallel tabs, each tab its
// own browser context with its own role, and moves on as soon as a page has had no network request for 300ms.
import { spawn, execSync } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync, readdirSync } from 'node:fs';
import { createServer } from 'node:net';
import { availableParallelism, totalmem } from 'node:os';
import { join, resolve } from 'node:path';

const root = resolve(new URL('..', import.meta.url).pathname.replace(/^\/(\w:)/, '$1'));
const targetAt = process.argv.indexOf('--target');
const STAGING = targetAt > 0 && process.argv[targetAt + 1] === 'staging';
const baselineFile = join(root, 'docs', 'workflow', STAGING ? 'visual-baseline-staging.json' : 'visual-baseline.json');
// The staging test accounts: the git-ignored file at the repository root (a worktree reads the main folder's).
function stagingAccounts() {
  let common = root; try { common = resolve(root, execSync('git rev-parse --git-common-dir', { cwd: root, encoding: 'utf8' }).trim(), '..'); } catch { /* not a worktree */ }
  const file = [process.env.STAGE_ACCOUNTS_FILE, join(root, '.env.staging-accounts'), join(common, '.env.staging-accounts')].find(f => f && existsSync(f));
  if (!file) throw new Error('No .env.staging-accounts: the staging check needs the staging test accounts.');
  return Object.fromEntries(readFileSync(file, 'utf8').split(/\r?\n/).filter(l => /^[A-Z0-9_]+=/.test(l)).map(l => [l.slice(0, l.indexOf('=')), l.slice(l.indexOf('=') + 1).trim()]));
}
const accounts = STAGING ? stagingAccounts() : {};
// Which staging account plays each demo role.
const STAGE_ACCOUNT = { SYSTEM_ADMIN: 'SYSTEM_ADMIN', GENERAL_MANAGER: 'GENERAL_MANAGER', DISPATCHER_MANAGER: 'DISPATCH_MANAGER', IT_SPECIALIST: 'IT_SPECIALIST',
  SAFETY_MANAGER: 'SAFETY_MANAGER', SAFETY_STAFF: 'SAFETY_STAFF1', TEAM_LEAD: 'TEAM_LEAD', INSURANCE_CLAIMS_MANAGER: 'CLAIMS_MANAGER', RECOVERY_MANAGER: 'RECOVERY_MANAGER' };
const screenshots = !STAGING || process.env.VISUAL_SCREENSHOTS === '1';
const out = process.env.VISUAL_OUT ?? join(root, '.visual-check');
const update = process.argv.includes('--update');
// A port nobody else is using: two sessions' runs on one computer would otherwise read each other's demo.
const portFree = port => new Promise(done => { const probe = createServer(); probe.once('error', () => done(false)); probe.listen(port, () => probe.close(() => done(true))); });
async function demoPort() {
  if (process.env.DEMO_PORT) { if (await portFree(Number(process.env.DEMO_PORT))) return process.env.DEMO_PORT; console.error(`Port ${process.env.DEMO_PORT} (DEMO_PORT) is in use. Choose another, or leave DEMO_PORT out.`); process.exit(2); }
  for (let port = 3199; port < 3239; port++) if (await portFree(port)) return String(port);
  console.error('No free port from 3199 to 3238 for the demo.'); process.exit(2);
}
const port = STAGING ? null : await demoPort(), base = STAGING ? accounts.STAGE_URL.replace(/\/$/, '') : `http://localhost:${port}`;
const WIDTHS = (process.env.VISUAL_WIDTHS ?? '1366,390').split(',').map(Number);
// More tabs than processors only makes each page slower (GitHub's machine for a private repository has 2 processors and 8 GB).
const WORKERS = Number(process.env.VISUAL_WORKERS ?? Math.min(4, availableParallelism()));
const LINKED_MAX = 25; // linked pages per role, so a run stays short
const LINKS_PER_KIND = STAGING ? 30 : Infinity; // links of one kind asked for; the demo's records are few
// Pages no link reaches (a tab that keeps its state in the URL, a view opened by a button), checked as the first role.
// Add a page here when a slice adds one.
const EXTRA = ['/it/guides?tab=help'];
const COOKIE = 'workspace-demo-role';
const NOBODY = 'ffffffff-ffff-4fff-8fff-ffffffffffff'; // a record that never exists, to test that a 404 is recognised
const started = Date.now();
const sleep = ms => new Promise(r => setTimeout(r, ms));

function browserPath() {
  if (process.env.CHROME_PATH) return process.env.CHROME_PATH;
  const candidates = ['C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe', 'C:/Program Files/Google/Chrome/Application/chrome.exe',
    '/usr/bin/google-chrome', '/usr/bin/google-chrome-stable', '/usr/bin/chromium', '/usr/bin/chromium-browser',
    '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome'];
  const found = candidates.find(existsSync);
  if (found) return found;
  try { return execSync('command -v google-chrome || command -v chromium', { encoding: 'utf8' }).trim(); } catch { throw new Error('No Chrome or Edge found: set CHROME_PATH.'); }
}

// The roles the demo's switcher offers, read from the file the banner uses (so a new role is checked too).
const roles = [...readFileSync(join(root, 'apps/web/src/lib/demo-roles.ts'), 'utf8').matchAll(/\{ role: '(\w+)', label: '/g)].map(m => m[1])
  .filter(role => !process.env.VISUAL_ROLES || process.env.VISUAL_ROLES.split(',').includes(role)); // VISUAL_ROLES=A,B checks only those;
// A page's kind: ids and numbers become :id and :n, and only a tab or view in the query counts, so each kind is opened once
// and a record's id never makes a known problem look new.
const kind = href => { const u = new URL(href, base); const tab = u.searchParams.get('tab') ?? u.searchParams.get('view');
  return u.pathname.replace(/[0-9a-f]{8}-[0-9a-f-]{27,}/gi, ':id').replace(/\/\d+(?=\/|$)/g, '/:n') + (tab ? `?tab=${tab}` : ''); };

// 1. The demo server, with missing records logged (a read has no page attached, so it is reported by what was read).
let browser;
rmSync(out, { recursive: true, force: true, maxRetries: 10, retryDelay: 300 }); mkdirSync(out, { recursive: true });
const server = STAGING ? null : spawn(process.execPath, [join(root, 'scripts/web-demo.cjs')], { env: { ...process.env, DEMO_PORT: port, DEMO_REPORT_MISSING: '1', DEMO_FOR_CHECK: '1' }, stdio: ['ignore', 'pipe', 'pipe'], detached: process.platform !== 'win32' });
const missing = new Set();
// Next's development server restarts itself when its memory is nearly full; what was being asked for then gets no answer.
let restarts = 0, ended = false, lastLines = [];
// Its own restarts happen inside it. When it ends for good (another run took the port first), whoever answers on the port isn't ours.
if (server) { server.on('exit', () => { ended = true; console.error(`The demo ended, so the check can't go on. Run it again.\n  ${lastLines.join('\n  ')}`); stop(2); });
  for (const stream of [server.stdout, server.stderr]) stream.on('data', chunk => { restarts += String(chunk).split('memory threshold, restarting').length - 1; lastLines = [...lastLines, ...String(chunk).split('\n').filter(line => line.trim())].slice(-8); }); }
if (server) for (const stream of [server.stdout, server.stderr]) stream.on('data', chunk => { for (const line of String(chunk).split('\n')) if (line.includes('[demo-missing] GET ') && !line.includes(NOBODY)) missing.add(kind('/' + line.slice(line.indexOf('[demo-missing] GET ') + 19).trim())); });
// The demo server and the browser each start child processes: end the whole tree, or a leftover holds the port and the folder.
const killTree = child => { if (!child?.pid) return; try { if (process.platform === 'win32') execSync(`taskkill /pid ${child.pid} /T /F`, { stdio: 'ignore' }); else process.kill(-child.pid, 'SIGKILL'); } catch { try { child.kill('SIGKILL'); } catch { /* already gone */ } } };
const stop = code => { killTree(server); killTree(browser); process.exit(code); };
process.on('uncaughtException', error => { console.error(error); stop(2); });
// A run cut short still says what it had found.
const problems = {};
const soFar = () => { for (const key of Object.keys(problems).sort()) console.log(`Found before stopping: ${key}\n       ${problems[key].slice(0, 4).join('\n       ')}`); };
process.on('SIGINT', () => { soFar(); stop(130); }); process.on('SIGTERM', () => { soFar(); stop(143); });
/** Waits until the demo answers (up to 2 minutes): false when it doesn't. Staging is somebody else's server, never waited for. */
async function answering() {
  if (STAGING) return true;
  for (const until = Date.now() + 120000; Date.now() < until && !ended; await sleep(500)) try { if ((await fetch(`${base}/login`, { signal: AbortSignal.timeout(60000) })).ok) return true; } catch { /* starting, or starting again */ }
  return false;
}
if (server && !(await answering())) { console.error(`The demo did not start.\n  ${lastLines.join('\n  ')}`); stop(2); }
if (server) console.log(`Demo on port ${port}, ${WORKERS} tabs, ${availableParallelism()} processors, ${Math.round(totalmem() / 2 ** 30)} GB of memory.`);

// Ask for pages at once so the development server compiles them together (the answers are thrown away).
const warm = (paths, role) => STAGING ? null : Promise.all(paths.map(path => fetch(base + path, { headers: { cookie: `${COOKIE}=${role}` }, redirect: 'manual', signal: AbortSignal.timeout(90000) }).then(r => r.arrayBuffer()).catch(() => null)));

// 2. The browser, one pipe, one tab per worker, each in its own context (its own cookie, so its own role).
// A pipe, not a WebSocket: in long runs Node's WebSocket dropped (code 1006) while the browser was still running, and the check
// then waited for answers that could never come. A pipe needs no port either.
browser = spawn(browserPath(), ['--headless=new', '--disable-gpu', '--no-sandbox', '--hide-scrollbars', '--remote-debugging-pipe', `--user-data-dir=${join(out, '.profile')}`, 'about:blank'], { stdio: ['ignore', 'ignore', 'ignore', 'pipe', 'pipe'], detached: process.platform !== 'win32' });
const [toBrowser, fromBrowser] = [browser.stdio[3], browser.stdio[4]];
const browserEnded = () => { console.error('The browser closed before the check ended. Run it again.'); stop(2); };
browser.on('error', browserEnded); toBrowser.on('error', browserEnded); fromBrowser.on('close', browserEnded);
let nextId = 0; const waiting = new Map(); const tabs = new Map();
// Each message ends with a zero byte, and may arrive in parts.
let parts = [];
fromBrowser.on('data', chunk => {
  for (let end; (end = chunk.indexOf(0)) >= 0; chunk = chunk.subarray(end + 1)) { const whole = Buffer.concat([...parts, chunk.subarray(0, end)]).toString('utf8'); parts = []; received(JSON.parse(whole)); }
  if (chunk.length) parts.push(chunk);
});
function received(m) {
  if (m.id && waiting.has(m.id)) { waiting.get(m.id)(m); waiting.delete(m.id); return; }
  const tab = m.sessionId && tabs.get(m.sessionId);
  if (!tab) return;
  if (m.method === 'Network.requestWillBeSent') { tab.inflight.add(m.params.requestId); tab.lastNet = Date.now(); }
  if (m.method === 'Network.loadingFinished' || m.method === 'Network.loadingFailed') { tab.inflight.delete(m.params.requestId); tab.lastNet = Date.now(); }
  // The browser's own Leave site? (a step that failed with something typed) would hold the tab for good.
  if (m.method === 'Page.javascriptDialogOpening') void tab.send('Page.handleJavaScriptDialog', { accept: true });
  if (m.method === 'Runtime.exceptionThrown') tab.errors.push(m.params.exceptionDetails.exception?.description?.split('\n')[0] ?? m.params.exceptionDetails.text);
  if (m.method === 'Runtime.consoleAPICalled' && m.params.type === 'error') tab.errors.push(m.params.args.map(a => a.value ?? a.description ?? '').join(' ').split('\n')[0]);
}
// The browser sometimes never answers a call made while a page is being replaced: without a limit the whole run waited for it.
const lost = {};
const call = (method, params = {}, sessionId, seconds = 15) => new Promise(r => { const n = ++nextId;
  const late = setTimeout(() => { waiting.delete(n); lost[method] = (lost[method] ?? 0) + 1; r({}); }, seconds * 1000);
  waiting.set(n, answer => { clearTimeout(late); r(answer); }); toBrowser.write(JSON.stringify({ id: n, method, params, ...(sessionId ? { sessionId } : {}) }) + '\0'); });
if (!(await call('Browser.getVersion', {}, undefined, 30)).result) { console.error('The browser did not start.'); stop(2); }

async function newTab() {
  const { result: { browserContextId } } = await call('Target.createBrowserContext');
  const { result: { targetId } } = await call('Target.createTarget', { url: 'about:blank', browserContextId });
  const { result: { sessionId } } = await call('Target.attachToTarget', { targetId, flatten: true });
  const tab = { sessionId, inflight: new Set(), lastNet: 0, errors: [], role: null };
  tabs.set(sessionId, tab);
  tab.send = (method, params, seconds) => call(method, params, sessionId, seconds);
  tab.js = async (expr, seconds) => (await tab.send('Runtime.evaluate', { expression: expr, awaitPromise: true, returnByValue: true }, seconds)).result?.result?.value;
  await tab.send('Runtime.enable'); await tab.send('Network.enable'); await tab.send('Page.enable');
  // Scrollbars that take no room, as on phones and Macs: a desktop scrollbar (14px on Linux) would make every page that is
  // exactly the screen wide look 14px too wide.
  await tab.send('Emulation.setScrollbarsHidden', { hidden: true });
  return tab;
}
async function playRole(tab, role) { if (!STAGING && tab.role !== role) { await tab.send('Network.setCookie', { name: COOKIE, value: role, url: base }); tab.role = role; } }
// The browser's own "can't be reached" page has a heading too, so the address is asked as well.
const DRAWN = `location.origin === ${JSON.stringify(new URL(base).origin)} && document.readyState === 'complete' && !!document.querySelector('h1')`;
/** Opens a page and waits until it is drawn and quiet: false when it never was. */
async function open(tab, role, path, width) {
  await playRole(tab, role);
  await tab.send('Emulation.setDeviceMetricsOverride', { width, height: width < 768 ? 844 : 1000, deviceScaleFactor: 1, mobile: width < 768 });
  tab.errors = []; tab.inflight.clear(); tab.lastNet = Date.now();
  // Answered once the new page begins. Until then the tab still shows the page before it, which must not be measured in its place.
  const went = await tab.send('Page.navigate', { url: base + path }, 90);
  if (!went.result || went.result.errorText) { await tab.send('Page.stopLoading'); return false; }
  const deadline = Date.now() + 90000;
  let drawn = false;
  while (Date.now() < deadline && !(drawn = !!(await tab.js(DRAWN))) && !(await tab.js(`location.protocol === 'chrome-error:'`))) await sleep(150);
  if (!drawn) return false;
  // Quiet: nothing loading for 300ms (at most 10s more), so late cards and their errors are in.
  const quiet = Date.now() + 10000;
  while (Date.now() < quiet && (tab.inflight.size > 0 || Date.now() - tab.lastNet < 300)) await sleep(100);
  return true;
}

// What the page shows, measured in the page itself.
const MEASURE = `(() => {
  const visible = el => { const r = el.getBoundingClientRect(); const s = getComputedStyle(el); return r.width > 0 && r.height > 0 && s.visibility !== 'hidden' && !el.closest('[hidden],[aria-hidden="true"],[inert],dialog:not([open])'); };
  const named = el => {
    if ((el.getAttribute('aria-label') || '').trim() || (el.getAttribute('title') || '').trim()) return true;
    const by = el.getAttribute('aria-labelledby'); if (by && by.split(/\\s+/).some(id => document.getElementById(id)?.textContent.trim())) return true;
    if (el.labels && [...el.labels].some(l => l.textContent.trim())) return true;
    if (el.closest('label')?.textContent.trim()) return true;
    if (el.matches('input[type=submit],input[type=button]') && el.value) return true;
    if (el.matches('input,select,textarea')) return false;
    return !!(el.textContent.trim() || [...el.querySelectorAll('img[alt],svg[aria-label]')].some(i => (i.getAttribute('alt') || i.getAttribute('aria-label') || '').trim()));
  };
  // An IT task's window (section 95) or an open dialog is over the page, which is inert behind it.
  const inWindow = document.querySelector('[data-task-window]') || document.querySelector('dialog[open]'), scope = inWindow || document.querySelector('main') || document.body;
  const unnamed = [...scope.querySelectorAll('button,a[href],input:not([type=hidden]),select,textarea,[role=button],[role=tab],[role=checkbox],[role=switch],[role=combobox]')]
    .filter(el => visible(el) && !named(el)).map(el => el.outerHTML.replace(/\\s+/g, ' ').slice(0, 90));
  const primary = el => el.matches('[data-slot=button]') && el.classList.contains('bg-primary') && visible(el);
  const crowded = [];
  const h1 = scope.querySelector('h1'), header = h1 && h1.closest('[class*="justify-between"]');
  if (header) { const n = [...header.querySelectorAll('[data-slot=button]')].filter(primary).length; if (n > 1) crowded.push('page header: ' + n); }
  for (const card of scope.querySelectorAll('[data-slot=card]')) {
    const own = [...card.querySelectorAll('[data-slot=button]')].filter(b => primary(b) && b.closest('[data-slot=card]') === card && !b.closest('table'));
    if (own.length > 1) crowded.push((card.querySelector('h2,h3')?.textContent.trim().slice(0, 40) || 'a card') + ': ' + own.length);
  }
  const links = [...document.querySelectorAll('main a[href^="/"]')].map(a => a.getAttribute('href'));
  // What makes the page wider, named by tag, classes and text, so the problem says what to fix: the element past the
  // screen's edge that sticks out furthest past its own parent (a grid column grown by a long word, a row that can't wrap).
  // The right-most element isn't it: once the layout has widened, on a phone that is the top bar's last control.
  // Inside it, the element holding the longest unbroken word (tag, classes and its length, not the word): usually the cause.
  const edge = document.documentElement.clientWidth;
  const label = el => el.tagName.toLowerCase() + '.' + String(el.className).split(/\\s+/).filter(Boolean).slice(0, 4).join('.');
  let cause = null, widest = null;
  for (const el of document.body.querySelectorAll('*')) {
    const r = el.getBoundingClientRect(), parent = el.parentElement?.getBoundingClientRect();
    if (!r.width || r.right <= edge + 1) continue;
    if (!widest || r.right > widest.right) widest = { right: r.right, el };
    const past = parent ? r.right - parent.right : 0;
    if (past > 1 && (!cause || past > cause.past)) cause = { past, el };
  }
  const found = cause?.el ?? widest?.el;
  let line = null;
  if (found) for (const el of found.querySelectorAll('*')) { if (el.children.length) continue;
    const word = Math.max(0, ...el.textContent.split(/\\s+/).map(w => w.length)); if (word > (line?.word ?? 0)) line = { el, word }; }
  const culprit = found ? label(found) + ' "' + found.textContent.trim().slice(0, 40) + '"' + (cause ? ' (' + Math.round(cause.past) + 'px past its parent)' : '')
    + (line && line.word > 30 ? ', longest word: ' + line.word + ' characters in ' + label(line.el) : '') : '';
  const inner = inWindow ? Math.max(0, ...[...inWindow.querySelectorAll('.overflow-y-auto')].map(el => el.scrollWidth - el.clientWidth)) : 0;
  return { overflow: Math.max(inner, document.documentElement.scrollWidth - document.documentElement.clientWidth), unnamed, crowded, links, culprit };
})()`;

const add = (key, detail) => { (problems[key] ??= []).push(detail); };
// A page that isn't there, or that this person may not open. A page behind a loading state answers 200 and says so in its
// HTML, so the status alone isn't enough. Refused is counted per role, a 404 once per kind of page.
const REFUSED = ['/access-denied', '/view/no-access'];
const DEAD = `${JSON.stringify(REFUSED)}.includes(location.pathname) ? 'denied' : document.querySelector('.next-error-h1')?.textContent.trim() === '404' || performance.getEntriesByType('navigation')[0]?.responseStatus === 404 ? 'missing' : 'ok'`;
const addDead = (dead, role, path, from) => add(dead === 'denied' ? `access denied: ${kind(path)} (${role})` : `404: ${kind(path)}`, `${role}: ${path}${from ? ` linked from ${from}` : ''}`);
// A page that crashed after it began to answer says 200 too: React leaves the error's code in the HTML, a number, where Next.js's
// own (a 404, a redirect, a part drawn only in the browser) begin with words.
const CRASHED = '([$]RX[(]"[^"]*","|<template data-dgst="|data-next-error-digest=")[0-9]';
let neverOpened = 0;
const unread = []; // links that gave no answer twice on staging, so weren't checked (in the demo that is a problem)
/** Asks for links in the role's session, as many at a time as there are tabs (one on staging), twice when needed: 'missing', 'denied', 'broken' (a server error), 'unread' (no answer, or signed out) or null (fine). */
async function probe(tab, role, paths, seconds = 30, tries = 2) {
  // Asked from a page of this site: from the browser's own error page every request is refused.
  if (!(await tab.js(DRAWN))) { await answering(); await open(tab, role, '/login', WIDTHS[0]); }
  await playRole(tab, role);
  return await tab.js(`(async () => {
    const paths = ${JSON.stringify(paths)}, answers = paths.map(() => 'unread'); let next = 0;
    const ask = async path => {
      const r = await fetch(path, { headers: { accept: 'text/html' }, signal: AbortSignal.timeout(${seconds * 1000}) }), html = await r.text();
      if (${JSON.stringify(REFUSED)}.includes(new URL(r.url).pathname) || ${JSON.stringify(REFUSED)}.some(to => html.includes('NEXT_REDIRECT;replace;' + to))) return 'denied';
      if (r.status === 404 || html.includes('NEXT_HTTP_ERROR_FALLBACK;404')) return 'missing';
      if (r.status >= 500 || new RegExp(${JSON.stringify(CRASHED)}).test(html)) return 'broken';
      return new URL(r.url).pathname.startsWith('/login') ? 'unread' : null;
    };
    await Promise.all(${JSON.stringify(STAGING ? [0] : Array.from({ length: WORKERS }, (_, i) => i))}.map(async () => { while (next < paths.length) { const at = next++;
      for (let tried = 0; tried < ${tries} && ['unread', 'broken'].includes(answers[at]); tried++) try { answers[at] = await ask(paths[at]); } catch { /* asked once more */ } } }));
    return answers;
  })()`, tries * seconds * paths.length + 15) ?? paths.map(() => 'unread');
}
let loads = 0;
// Runs jobs on the tabs, each tab taking the next job as soon as it is free.
// On staging each tab is one role's signed-in account, so it takes only that role's jobs.
async function runAll(pool, jobs, work) {
  const left = [...jobs];
  await Promise.all(pool.map(async tab => {
    for (;;) {
      const at = left.findIndex(job => !STAGING || (typeof job === 'string' ? job : job.role) === tab.role);
      if (at < 0) return;
      const [job] = left.splice(at, 1);
      await work(tab, job);
    }
  }));
}
// Staging: signs a role's account in through the real login page (an authenticator code from its stored secret).
async function signIn(tab, role) {
  const key = STAGE_ACCOUNT[role], email = accounts[`STAGE_${key}_EMAIL`], password = accounts[`STAGE_${key}_PASSWORD`], secret = accounts[`STAGE_${key}_TOTP_SECRET`];
  if (!email || !password) return 'no staging account';
  // Sets a field as typing would (React reads the input event); typed keys would only reach the one tab that has focus.
  const type = (selector, text) => tab.js(`(() => { const el = document.querySelector(${JSON.stringify(selector)}); Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(el, ${JSON.stringify(text)}); el.dispatchEvent(new Event('input', { bubbles: true })); })()`);
  const path = async () => new URL(await tab.js('location.href')).pathname;
  // The staging access key goes only with the sign-in page, which answers with a cookie of staging's own. These headers go with every
  // request a page makes, and a load recovery's page asks OpenFreeMap for its map, so they are taken off before any other page opens.
  const bypass = headers => tab.send('Network.setExtraHTTPHeaders', { headers });
  if (accounts.STAGE_VERCEL_BYPASS) await bypass({ 'x-vercel-protection-bypass': accounts.STAGE_VERCEL_BYPASS, 'x-vercel-set-bypass-cookie': 'true' });
  await tab.send('Page.navigate', { url: `${base}/login` });
  for (let t = 0; t < 60000 && !(await tab.js(`!!document.querySelector('input[name=password]')`)); t += 250) await sleep(250);
  await bypass({});
  await type('input[name=email]', email); await type('input[name=password]', password);
  await tab.js(`document.querySelector('button[type=submit]').click()`);
  // Staging's API may be waking up (the BFF allows 90 seconds).
  for (let t = 0; t < 90000 && (await path()) === '/login'; t += 250) await sleep(250);
  if ((await path()) === '/login/mfa') {
    if (!secret) return 'needs an emailed code';
    const { TOTP } = await import('otpauth');
    const code = new TOTP({ secret, digits: 6, period: 30 }).generate();
    for (let t = 0; t < 15000 && !(await tab.js(`!!document.querySelector('input[name=code]')`)); t += 250) await sleep(250);
    await type('input[name=code]', code);
    await tab.js(`document.querySelector('button[type=submit]').click()`);
    for (let t = 0; t < 90000 && (await path()).startsWith('/login'); t += 250) await sleep(250);
  }
  const now = await path();
  if (!now.startsWith('/login')) return null;
  // The login page says why (a wrong password, a locked account): pass its words on.
  const said = await tab.js(`[...document.querySelectorAll('[role=alert]')].map(e => e.textContent.trim()).filter(Boolean).join(' ').slice(0, 120)`);
  return `stopped at ${now}${said ? `: ${said}` : ''}`;
}
const CSV = 'first_name,last_name,position,mc,team,job_title,started_on,company_email,ringcentral_number,personal_email,personal_phone,supports,nda_signed_on,sop_signed_on\nCasey,Example,Dispatcher,Northwind Frieght,,,,,,,,,,\nRiley,Example,Dispatcher,Northwind Freight,,,soon,,,,,,,\nAvery,Example,Dispatcher,Northwind Freight,,,,,,,,,,';
const TEXT = `document.querySelector('dialog[open] textarea')`, WEEKLY = 'Weekly check-in moves to Thursday.';
/** The page's own reads and saves whose address matches answer 503 until it is taken off. */
const refuse = (address, method = '') => `(() => { window.__fetch ??= window.fetch; window.fetch = (url, options) => ${address}.test(String(url)) && (options?.method ?? 'GET').includes('${method}') ? Promise.resolve(new Response('{"message":"x"}', { status: 503, headers: { 'content-type': 'application/json' } })) : window.__fetch(url, options); })()`, REFUSE = refuse('/announcements/'), ALLOW = `(() => { if (window.__fetch) window.fetch = window.__fetch; })()`;
/** The focus is on a refusal, not on a title. */
const ON_REFUSAL = `(document.activeElement?.matches('dialog[open] [tabindex="-1"], [data-task-window] [tabindex="-1"]') && document.activeElement.tagName !== 'H2')`;
const ANNOUNCE = { name: 'New announcement', button: 'New announcement', ready: `!!${TEXT}`, fill: { js: `${TEXT}.focus()`, text: WEEKLY }, filled: `${TEXT}?.value === '${WEEKLY}'` };
const FORMS = {
  '/dispatch/announcements': { role: 'DISPATCHER_MANAGER', ...ANNOUNCE,
    async before({ until, press }) {
      await press('Send to 0 groups', WINDOW);
      if (!(await until(`${WINDOW}.innerText.includes('Choose at least one team.') && document.activeElement?.type === 'checkbox'`))) return 'no team chosen must be said, with the focus on the teams';
    },
    async after({ until, press, esc, closed, asks, inView }, tab) {
      await tab.js(`${WINDOW}.querySelector('input[type=checkbox]:not([disabled])').click()`);
      await tab.js(REFUSE); await press('Send to 1 group', WINDOW);
      const refused = await until(ON_REFUSAL), seen = refused && await tab.js(inView(await tab.js('document.activeElement.innerText')));
      if (!seen || !(await tab.js(ANNOUNCE.filled))) { await tab.js(ALLOW); return 'a refused send must say why on screen and keep the text'; }
      await esc(); await until(asks); await press('Discard changes', WINDOW); await until(closed);
      await press('New announcement');
      const said = await until(`!!${WINDOW}?.querySelector('[role=alert]')?.innerText.includes('couldn’t be loaded')`);
      await tab.js(ALLOW); await press('Try again', WINDOW);
      if (!said || !(await until(ANNOUNCE.ready))) return 'teams that couldn’t be loaded must be said, and Try again must load them';
      await esc(); await until(closed);
      // From a team's page, that team is already ticked.
      const team = await tab.js(`fetch('/dispatch/teams').then(page => page.text()).then(text => text.match(/\\/dispatch\\/teams\\/[0-9a-f-]{36}/)?.[0])`);
      if (!team || !(await open(tab, 'DISPATCHER_MANAGER', team, tab.width ?? 1366)) || !(await until(`[...document.querySelectorAll('main button')].some(b => b.textContent.trim() === 'Send announcement')`))) return 'the team’s page has no Send announcement';
      await press('Send announcement');
      if (!(await until(`${WINDOW}?.querySelectorAll('input[type=checkbox]:checked').length === 1 && ${WINDOW}.innerText.includes('Send to 1 group') && ${WINDOW}.querySelector('input[type=checkbox]:checked').closest('label').innerText.includes(document.querySelector('main h1').textContent)`))) return 'from a team’s page, that team must be ticked';
    } },
  '/team/announcements': { role: 'TEAM_LEAD', ...ANNOUNCE,
    async before(_, tab) { if (!(await tab.js(`!${WINDOW}.querySelector('input[type=checkbox]') && /Send to (?!\\d)/.test(${WINDOW}.innerText)`))) return 'a lead of one team chooses nothing, and the button names the team'; } },
  '/dispatch/dispatchers': { role: 'DISPATCHER_MANAGER', name: 'Add existing dispatchers', button: 'Add', item: 'Upload a file', ready: `!!document.querySelector('dialog[open] input[type=file]')`,
    fill: { js: `(() => { const input = document.querySelector('dialog[open] input[type=file]'), files = new DataTransfer(); files.items.add(new File([${JSON.stringify(CSV)}], 'example.csv', { type: 'text/csv' })); input.files = files.files; input.dispatchEvent(new Event('change', { bubbles: true })); })()` },
    filled: `!!document.querySelector('dialog[open]')?.innerText.includes('Choose what these mean')`,
    async before({ until }, tab) {
      // The computer's file window closed with nothing chosen sends a cancel from the field: the form stays.
      await tab.js(`${WINDOW}.querySelector('input[type=file]').dispatchEvent(new Event('cancel', { bubbles: true }))`); await sleep(300);
      if (!(await until(`!!${WINDOW}`, 300))) return 'choosing no file closed the window';
    },
    async after({ until, press, esc, closed, inView, openIt }, tab, measure) {
      const count = `document.querySelectorAll('dialog[open]').length`;
      await tab.js(`(() => { const s = ${WINDOW}.querySelector('select'); s.focus(); Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, 'value').set.call(s, 'Northwind Freight'); s.dispatchEvent(new Event('change', { bubbles: true })); })()`);
      if (!(await until(`${WINDOW}.innerText.includes('Add 2 people') && ${WINDOW}.contains(document.activeElement)`))) return 'a choice must fix its rows and keep the focus in the window';
      await press('Upload a different file', WINDOW);
      if (!(await until(`${count} === 2 && ${WINDOW}.innerText.includes('The choices you made here are lost')`))) return 'Upload a different file must ask once a choice was made';
      await esc(); await until(`${count} === 1`);
      await press('Add 2 people', WINDOW);
      if (!(await until(`${count} === 2`))) return 'Add 2 people must ask first';
      await tab.js(refuse('/existing/', 'POST')); await press('Add them', WINDOW);
      const said = await until(`${count} === 1 && ${ON_REFUSAL}`) && await tab.js(inView(await tab.js('document.activeElement.innerText')));
      await tab.js(ALLOW);
      if (!said || !(await tab.js(`${WINDOW}.innerText.includes('Add 2 people')`))) return 'a refused add must say why on screen and keep the rows';
      await press('Add 2 people', WINDOW); await until(`${count} === 2`);
      await press('Add them', WINDOW);
      if (!(await until(`${count} === 1 && ${WINDOW}.innerText.includes('Added 2 people') && ${WINDOW}.innerText.includes('isn’t a date')`))) return 'the last step must say who was added and which rows were left out';
      await sleep(300); await measure('added');
      await esc();
      if (!(await until(closed))) return 'closing after people were added must not ask';
      await tab.js(refuse('/existing/'));
      const lists = await openIt(`!!${WINDOW}?.querySelector('[role=alert]')?.innerText.includes('couldn’t be loaded')`);
      await tab.js(ALLOW); await press('Try again', WINDOW);
      if (!lists || !(await until(`!!${WINDOW}?.querySelector('input[type=file]')`))) return 'lists that couldn’t be loaded must be said, and Try again must load them';
    } },
};
async function check(tab, { role, path, width }) {
  // A page that never drew has nothing to measure, which must not read as nothing wrong: once more, then it is a problem.
  const measured = async () => { if (!(await open(tab, role, path, width))) return null; const m = await tab.js(MEASURE), dead = await tab.js(DEAD); return m && dead ? { m, dead } : null; };
  const seenPage = await measured() ?? ((await answering()) ? await measured() : null);
  if (!seenPage) {
    add(`no answer: ${kind(path)}`, `${role} @${width}: ${path} never opened${tab.errors.length ? ` (${tab.errors[0].slice(0, 160)})` : ''}`);
    // Each takes minutes: say which pages before a time limit ends the run without a word.
    if (++neverOpened >= 4) { soFar(); console.error('4 pages never opened, so the check stopped early.'); stop(1); }
    return [];
  }
  const { m, dead } = seenPage;
  loads++;
  const k = kind(path); let failed = await report(tab, role, k, width, dead === 'ok' ? m : null);
  if (dead !== 'ok') {
    addDead(dead, role, path);
    const shot = screenshots ? await tab.send('Page.captureScreenshot', { format: 'png' }) : {};
    if (shot.result) writeFileSync(join(out, `${role}_${k}_${width}`.replace(/[^\w@-]+/g, '_') + '.png'), Buffer.from(shot.result.data, 'base64'));
    return [];
  }
  if (path === '/it/tasks') failed = await checkWindow(tab, role, width) || failed;
  if (path === '/load-recovery' && role === 'RECOVERY_MANAGER' && !STAGING) failed = await checkAmounts(tab, role, width) || failed;
  if (path === '/insurance/claims' && role === 'INSURANCE_CLAIMS_MANAGER' && !STAGING) failed = await checkClaim(tab, role, width) || failed;
  if (FORMS[path]?.role === role && !STAGING) failed = await checkForm(tab, role, width, path, FORMS[path]) || failed;
  if (failed) {
    const shot = screenshots ? await tab.send('Page.captureScreenshot', { format: 'png' }) : {};
    if (shot.result) writeFileSync(join(out, `${role}_${k}_${width}`.replace(/[^\w@-]+/g, '_') + '.png'), Buffer.from(shot.result.data, 'base64'));
  }
  return m.links;
}
/** Adds what is wrong with what the tab shows: true when anything is. */
async function report(tab, role, k, width, m) {
  if (!m) return false;
  let failed = false;
  // Count sideways scroll only when it is still there a moment later: something shown for an instant (a loading
  // placeholder, the development overlay) isn't what a person sees.
  if (m.overflow > 1) { await sleep(800); const again = await tab.js(MEASURE); if (again) { m.overflow = again.overflow; m.culprit = again.culprit; } }
  if (m.overflow > 1) { add(`sideways: ${k} @${width}`, `${role}: ${m.overflow}px, widest: ${m.culprit}`); failed = true; }
  for (const error of new Set(tab.errors)) { add(`error: ${k}`, `${role} @${width}: ${error.slice(0, 160)}`); failed = true; }
  for (const item of m.crowded) { add(`two main buttons: ${k} (${item.split(':')[0]})`, `${role} @${width}: ${item}`); failed = true; }
  for (const item of new Set(m.unnamed)) { add(`no accessible name: ${k} ${item.slice(0, 60)}`, `${role} @${width}`); failed = true; }
  return failed;
}
// The kinds with a window are its route folders, so a kind added there is checked too.
const WINDOW_KINDS = readdirSync(new URL('../apps/web/src/app/(workspace)/it/tasks/@task/(window)/', import.meta.url)).filter(name => name.startsWith('(.)')).map(name => name.slice(3));
/** Section 95: from IT tasks, opens one task of each kind that has a window, measures it and closes it with Esc. True when anything is wrong. */
async function checkWindow(tab, role, width) {
  let failed = false;
  const until = async (what, ms) => { for (let t = 0; t < ms; t += 150) { if (await tab.js(what)) return true; await sleep(150); } return tab.js(what); };
  for (const kindOf of WINDOW_KINDS) {
    // A setup is /it/tasks/<id>, the others /it/tasks/<kind>/<id>.
    const path = kindOf === '[id]' ? '' : `${kindOf}/`;
    const link = `[...document.querySelectorAll('main a[href^="/it/tasks/${path}"]')].find(a => /^[0-9a-f-]{36}$/.test(a.getAttribute('href').slice(${'/it/tasks/'.length + path.length})) && a.checkVisibility())`, k = `/it/tasks window: ${kindOf}`;
    const wrong = what => { add(`task window: ${kindOf}`, `${role} @${width}: ${what}`); failed = true; };
    let href = await tab.js(`${link}?.getAttribute('href') ?? ''`);
    // A phone's board shows one column at a time, so a kind not in it is opened from the list of every task.
    if (!href && await open(tab, role, '/it/tasks?layout=list&view=all', width)) href = await tab.js(`${link}?.getAttribute('href') ?? ''`);
    // Staging can have none; the demo always has one of each.
    if (!href) { if (STAGING) console.log(`Not opened: no ${kindOf === '[id]' ? 'setup' : kindOf} task for ${role} @${width}.`); else wrong('no task of this kind to open on IT tasks'); continue; }
    tab.errors = [];
    const before = await tab.js('location.href');
    await tab.js(`${link}.click()`);
    // data-task: a task's own title, not Loading, a failed load or "This task isn't here".
    if (!(await until(`!!document.querySelector('[data-task-window] #task-window-title[data-task]') && document.querySelector('main').inert`, 45000))) { wrong("a task clicked on IT tasks didn't open over it"); return true; }
    await sleep(500);
    failed = await report(tab, role, k, width, await tab.js(MEASURE)) || failed;
    const esc = async () => { for (const type of ['keyDown', 'keyUp']) await tab.send('Input.dispatchKeyEvent', { type, key: 'Escape', code: 'Escape', windowsVirtualKeyCode: 27 }); };
    // A typed answer is asked about once and kept on Cancel; OK, below, closes the window.
    const box = `document.querySelector('[data-task-window] textarea')`;
    if (kindOf === 'help' && !STAGING && await tab.js(`!!${box}`)) {
      await tab.js(`(() => { window.__asked = 0; window.__leave = false; window.confirm = () => { window.__asked++; return window.__leave; }; ${box}.focus(); })()`);
      await tab.send('Input.insertText', { text: 'Half an answer' }); await sleep(200);
      await esc(); await sleep(800);
      if (!(await tab.js(`window.__asked === 1 && ${box}?.value === 'Half an answer'`))) wrong('Esc with a typed answer must ask once, and Cancel keep it');
      await tab.js('window.__leave = true');
    }
    await esc();
    if (!(await until(`!document.querySelector('[data-task-window]') && !document.querySelector('main').inert && location.href === ${JSON.stringify(before)}`, 10000))) { wrong("Esc didn't close the window back to the list"); return true; }
    if (!(await until(`document.activeElement?.getAttribute('href') === ${JSON.stringify(href)}`, 3000))) wrong("after closing, the focus isn't on the task it came from");
  }
  return failed;
}

/** What every form window's check needs (section 100). asksOnce: Esc asks, a second Esc changes nothing, Keep editing keeps what was
 * entered (kept), Discard changes closes it and gives the focus back to its button. Answers what went wrong, or nothing. */
const DIALOG = `[...document.querySelectorAll('dialog[open]')].at(-1)`, WINDOW = DIALOG;
function formSteps(tab, WINDOW = DIALOG, closed = `!${WINDOW} && document.body.style.overflow !== 'hidden'`) {
  const until = async (what, ms = 8000) => { for (let t = 0; t < ms; t += 150) { if (await tab.js(what)) return true; await sleep(150); } return !!(await tab.js(what)); };
  const press = async (label, root = 'document') => tab.js(`(() => { const b = [...${root}.querySelectorAll('button,[role=menuitem]')].find(b => b.textContent.trim() === ${JSON.stringify(label)} && !b.disabled && b.checkVisibility()); b?.focus(); b?.click(); return !!b; })()`);
  const esc = async () => { for (const type of ['keyDown', 'keyUp']) await tab.send('Input.dispatchKeyEvent', { type, key: 'Escape', code: 'Escape', windowsVirtualKeyCode: 27 }); await sleep(250); };
  const asks = `!!${WINDOW}?.innerText.includes('Discard unsaved changes?')`;
  /** On screen, whole, inside the window. */
  const inView = words => `(() => { const e = [...${WINDOW}.querySelectorAll('[role=alert],p,div')].filter(e => e.innerText?.includes(${JSON.stringify(words)})).at(-1), b = e?.getBoundingClientRect(); return !!b && b.top >= 0 && b.bottom <= innerHeight && e.contains(document.elementFromPoint(b.x + 4, b.y + b.height / 2)); })()`;
  async function asksOnce(kept, opener) {
    await esc();
    if (!(await until(asks))) return 'Esc didn’t ask before closing';
    // The browser lets a page stop only one Esc per click or typed key: a second one must not close the window behind our back.
    await esc();
    if (!(await tab.js(asks))) return 'a second Esc closed the window without an answer';
    await press('Keep editing', WINDOW);
    if (!(await until(`!(${asks}) && (${kept})`))) return 'Keep editing must keep what was entered';
    await esc(); await until(asks); await press('Discard changes', WINDOW);
    if (!(await until(closed))) return 'Discard changes didn’t close the window and let the page scroll';
    if (!(await until(`document.activeElement?.textContent.trim() === ${JSON.stringify(opener)}`))) return `after closing, the focus isn’t on ${opener}`;
  }
  return { until, press, esc, closed, asks, inView, asksOnce };
}

/** Section 100: Edit amounts, a form in a wide Dialog, on a load whose amounts wait for approval. Opened from what is missing, it
 * starts on that field; opened from its button it is measured, asks once about typed text, keeps it, and gives the focus back. */
async function checkAmounts(tab, role, width) {
  let failed = false;
  const { until, press, esc, closed, asksOnce } = formSteps(tab), wrong = what => { add('form window: Edit amounts', `${role} @${width}: ${what}`); failed = true; };
  const PRICE = `${WINDOW}?.querySelector('[name=price]')`;
  // The demo's LR-0020: delivered short, with nobody chosen for what the broker still pays.
  if (!(await open(tab, role, '/load-recovery/00000000-0000-4000-8000-004000000020', width))) { wrong('the demo’s load recovery didn’t open'); return true; }
  const missing = `[...document.querySelectorAll('main h3')].find(h => h.textContent === 'Add these before you approve')?.parentElement.querySelector('button')`;
  if (!(await until(`!!${missing} && !${missing}.disabled`, 15000))) { wrong('nothing is listed under Add these before you approve'); return true; }
  await tab.js(`(() => { const b = ${missing}; b.focus(); b.click(); })()`);
  if (!(await until(`document.activeElement?.id.startsWith('amounts-') && ${WINDOW}?.contains(document.activeElement)`))) wrong('a missing amount didn’t open the window on its field');
  await esc();
  if (!(await until(closed))) { wrong('Esc didn’t close the window'); return true; }
  tab.errors = [];
  if (!(await press('Edit amounts')) || !(await until(`!!${PRICE}`))) { wrong('Edit amounts didn’t open its window'); return true; }
  await sleep(500);
  failed = await report(tab, role, 'Edit amounts window', width, await tab.js(MEASURE)) || failed;
  await tab.js(`${PRICE}.focus()`); await tab.send('Input.insertText', { text: '9' }); await sleep(200);
  const typed = await tab.js(`${PRICE}.value`);
  const problem = await asksOnce(`document.activeElement === ${PRICE} && ${PRICE}?.value === ${JSON.stringify(typed)}`, 'Edit amounts');
  if (problem) wrong(problem);
  return failed;
}

/** Section 100: New claim, in the large window IT tasks use, with a footer. It opens over Claims with its filters kept, asks once about
 * what was typed, and starts the claim; from a report it goes back to that report's own link; opened by its address, closing goes to
 * the page behind it. Co-driver's button never covers the footer. */
async function checkClaim(tab, role, width) {
  let failed = false;
  const CLAIM = `document.querySelector('[data-task-window]')`, FORM = `${CLAIM}?.querySelector('#claim-form')`, WHERE = `${CLAIM}?.querySelector('[name=location]')`;
  const { until, press, esc, closed, asks, inView, asksOnce } = formSteps(tab, CLAIM, `!document.querySelector('[data-task-window]') && !document.querySelector('main').inert`);
  const wrong = what => { add('form window: New claim', `${role} @${width}: ${what}`); failed = true; };
  const follow = href => tab.js(`(() => { const a = [...document.querySelectorAll('main a')].find(a => a.getAttribute('href') === ${JSON.stringify(href)}); a?.focus(); a?.click(); return !!a; })()`);
  const at = href => `location.pathname + location.search === ${JSON.stringify(href)}`, focused = href => `document.activeElement?.getAttribute('href') === ${JSON.stringify(href)}`;
  const NEW = '/insurance/claims/new', LIST = '/insurance/claims?status=CLOSED';
  if (!(await open(tab, role, LIST, width)) || !(await follow(NEW)) || !(await until(`!!${FORM}`, 20000))) { wrong('New claim didn’t open over Claims'); return true; }
  await sleep(500);
  failed = await report(tab, role, 'New claim window', width, await tab.js(MEASURE)) || failed;
  if (!(await tab.js(`(() => { const c = document.querySelector('[data-chat-button]')?.getBoundingClientRect(), f = ${CLAIM}.querySelector('button[form=claim-form]').getBoundingClientRect(); return !!c && (c.bottom <= f.top || c.left >= f.right); })()`))) wrong('Co-driver’s button covers Start claim');
  await press('Start claim', CLAIM);
  if (!(await until(`document.activeElement?.name === 'mcId'`))) wrong('starting without an MC must go to that field');
  await tab.js(`${WHERE}.focus()`); await tab.send('Input.insertText', { text: 'Tulsa, OK' }); await sleep(200);
  const problem = await asksOnce(`document.activeElement === ${WHERE} && ${WHERE}.value === 'Tulsa, OK'`, 'New claim');
  if (problem) { wrong(problem); return true; }
  if (!(await until(at(LIST)))) wrong('closing must keep the list’s filters');
  // Back, with typed text and Co-driver open: on a phone the chat would hide the question, so it closes first.
  await follow(NEW); await until(`!!${FORM}`);
  await tab.js(`${WHERE}.focus()`); await tab.send('Input.insertText', { text: 'Tulsa, OK' }); await sleep(200);
  const CHAT = "document.querySelector('[data-chat-open]')", chat = async () => { await tab.js("document.querySelector('[data-chat-button]').click()"); return until(`!!${CHAT}`); };
  if (!(await chat())) wrong('Co-driver didn’t open beside the form');
  if (width >= 1280 && !(await until(`${CLAIM}.querySelector('[role=dialog]').getBoundingClientRect().right <= ${CHAT}?.getBoundingClientRect().left`, 2000))) wrong('the open Co-driver covers the form');
  await esc();
  if (!(await until(`!${CHAT} && !!${FORM} && !(${asks}) && document.activeElement?.matches('[data-chat-button]')`))) wrong('Esc must close Co-driver first and nothing else');
  await chat(); await tab.js('setTimeout(() => history.back(), 0)');
  if (!(await until(`${asks} && ${at(NEW)} && document.activeElement?.textContent === 'Keep editing' && (() => { const b = document.activeElement.getBoundingClientRect(); return document.elementFromPoint(b.x + b.width / 2, b.y + b.height / 2) === document.activeElement; })()`))) wrong('Back with typed text must ask, in sight');
  await press('Discard changes', CLAIM);
  if (!(await until(`${closed} && ${at(LIST)}`))) { wrong('Discard changes after Back must go back once, to the list'); return true; }
  await tab.js(`${CHAT}?.querySelector('[title=Close]').click()`);
  // Started: the claim takes the form's place, so Back goes to the list. A refused one says why and keeps the text.
  await follow(NEW); await until(`!!${FORM}`);
  await tab.js(`(() => { const s = ${CLAIM}.querySelector('[name=mcId]'); Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, 'value').set.call(s, [...s.options].find(o => o.value).value); s.dispatchEvent(new Event('change', { bubbles: true })); ${CLAIM}.querySelector('[name=description]').focus(); })()`);
  await tab.send('Input.insertText', { text: 'Two pallets damaged.' }); await sleep(200);
  await tab.js(refuse('/\\/claims$/', 'POST')); await press('Start claim', CLAIM);
  const said = await until(ON_REFUSAL) && await tab.js(inView(await tab.js('document.activeElement.innerText')));
  await tab.js(ALLOW);
  if (!said || !(await tab.js(`${CLAIM}?.querySelector('[name=description]')?.value === 'Two pallets damaged.'`))) wrong('a refused claim must say why on screen and keep the text');
  await press('Start claim', CLAIM);
  if (!(await until(`${closed} && /claims\\/[0-9a-f-]{36}$/.test(location.pathname)`, 20000))) { wrong('Start claim didn’t open the claim'); return true; }
  await sleep(600); await tab.js('window.__left = performance.now(); setTimeout(() => history.back(), 0)');
  if (!(await until(`${at(LIST)} && ${closed}`))) wrong('Back from the new claim must go to the list, not to an empty form');
  if (!(await until(`performance.getEntriesByType('resource').some(e => e.startTime > window.__left && e.name.includes('/insurance/claims') && e.name.includes('_rsc'))`))) wrong('after a claim is started, Back must read the list again');
  // From a report, then the same address opened directly.
  const REPORTS = '/insurance/claims/reports';
  const last = await open(tab, role, REPORTS, width) && await until(`!!document.querySelector('main a[href*="/new?report="]')`) && await tab.js(`[...document.querySelectorAll('main a[href*="/new?report="]')].at(-1).getAttribute('href')`);
  if (!last || !(await follow(last)) || !(await until(`!!${FORM}`, 20000))) { wrong('Start a claim didn’t open over From Telegram'); return true; }
  if (!(await tab.js(`${CLAIM}.querySelector('[name=description]').value.length > 10 && !!${CLAIM}.querySelector('[name=driverName]').value`))) wrong('from a report, the form must start with its words and driver');
  await esc();
  if (!(await until(`${closed} && ${focused(last)}`))) wrong('closing must go back to the same report’s Start a claim');
  for (const [address, behind] of [[NEW, '/insurance/claims'], [last, REPORTS]]) {
    const heading = behind === REPORTS ? 'From Telegram' : 'Claims';
    if (!(await open(tab, role, address, width)) || !(await until(`!!${FORM}`, 20000))) { wrong(`${address} opened directly shows no form`); continue; }
    await sleep(400);
    // Drawn apart from the window, so on a busy computer it can come later.
    if (!(await until(`document.querySelector('main h1')?.textContent === '${heading}'`, 20000))) wrong(`${heading} must be the page behind when opened directly`);
    await esc();
    if (!(await until(`${closed} && ${at(behind)}`, 20000))) wrong(`opened directly, closing must go to ${behind}`);
  }
  // A report someone took has only Close; one that is gone starts an empty form.
  const handled = last.replace(/[0-9a-f]{12}$/, '003000000030');
  if (!(await open(tab, role, handled, width)) || !(await until(`${CLAIM}?.innerText.includes('already handled')`, 20000)) || await tab.js(`!!${FORM} || !!${CLAIM}.querySelector('button[type=submit]') || ![...${CLAIM}.querySelectorAll('button')].some(b => b.textContent === 'Close')`)) wrong('a handled report must say so, with only Close');
  if (!(await open(tab, role, `${NEW}?report=${NOBODY}`, width)) || !(await until(`!!${FORM} && ${CLAIM}.innerText.includes('isn’t here any more')`, 20000))) wrong('a report that is gone must say so and start empty');
  return failed;
}

/** Section 100: a form that opens in a wide Dialog over its list. It is opened from its button, measured, filled in and measured again;
 * Esc then asks once, a second Esc changes nothing, and after Discard the focus is back on the button. */
async function checkForm(tab, role, width, path, { name, button, item = button, ready, fill, filled, before, after }) {
  tab.width = width;
  let failed = false;
  const steps = formSteps(tab), { until, press, asksOnce } = steps;
  const wrong = what => { add(`form window: ${name}`, `${role} @${width}: ${what}`); failed = true; };
  if (!(await open(tab, role, path, width))) { wrong('the list didn’t open'); return true; }
  // On a phone the button may be one item of the list's Add menu, which opens on a real press or a key, not on a scripted click.
  const direct = await until(`[...document.querySelectorAll('main button')].some(b => b.textContent.trim() === ${JSON.stringify(item)} && b.checkVisibility())`, 3000), opener = direct ? item : button;
  const openIt = async (shows = ready) => {
    if (!(await press(opener))) return false;
    if (!direct) { for (const type of ['keyDown', 'keyUp']) await tab.send('Input.dispatchKeyEvent', { type, key: 'Enter', code: 'Enter', windowsVirtualKeyCode: 13, text: '\r' }); await sleep(400); await press(item); }
    return until(shows);
  };
  if (!(await openIt())) { wrong('it didn’t open'); return true; }
  await sleep(400);
  failed = await report(tab, role, `${name} window`, width, await tab.js(MEASURE)) || failed;
  const fillIt = async () => { await tab.js(fill.js); if (fill.text) await tab.send('Input.insertText', { text: fill.text }); return until(filled); };
  if (before) { const problem = await before(steps, tab); if (problem) wrong(problem); }
  if (!(await fillIt())) { wrong('it couldn’t be filled in'); return true; }
  await sleep(400);
  failed = await report(tab, role, `${name} window, filled in`, width, await tab.js(MEASURE)) || failed;
  const problem = await asksOnce(filled, opener);
  if (problem) { wrong(problem); return true; }
  if (after) {
    if (!(await openIt()) || !(await fillIt())) { wrong('it didn’t open and fill in a second time'); return true; }
    const next = await after({ ...steps, openIt }, tab, async state => { failed = await report(tab, role, `${name} window, ${state}`, width, await tab.js(MEASURE)) || failed; });
    if (next) wrong(next);
  }
  return failed;
}

// 3. Each role's landing page and menu (one tab per role at a time), then every menu page, then one linked page of each kind.
let pool = await Promise.all(Array.from({ length: STAGING ? roles.length : WORKERS }, newTab));
const skipped = [];
if (STAGING) {
  // One tab per role, signed in; a role that can't sign in from a script is left out and named.
  const outcomes = [];
  for (const [i, tab] of pool.entries()) { tab.role = roles[i]; let why = await signIn(tab, roles[i]); if (why?.startsWith('stopped')) why = await signIn(tab, roles[i]); outcomes.push([tab, why]); } // one at a time, as a person would
  for (const [tab, why] of outcomes) if (why) skipped.push(`${tab.role} (${why})`);
  pool = outcomes.filter(([, why]) => !why).map(([tab]) => tab);
  roles.splice(0, roles.length, ...pool.map(tab => tab.role));
  if (skipped.length) console.log(`Not signed in, so not checked: ${skipped.join(', ')}`);
  if (!pool.length) { console.error('No staging account could sign in.'); stop(2); }
}
const menus = {};
await runAll(pool, roles, async (tab, role) => {
  let landing, menu;
  for (let tries = 0; tries < 2 && !menu?.length; tries++) {
    if (!(await open(tab, role, '/', WIDTHS[0]))) continue;
    landing = await tab.js('location.pathname');
    menu = await tab.js(`[...document.querySelectorAll('nav[aria-label="Main navigation"] a[href^="/"]')].map(a => a.getAttribute('href'))`);
  }
  // Without its menu none of a role's pages would be opened, which must not read as nothing wrong.
  if (!landing || !menu?.length) { console.error(`${role}'s menu could not be read, so its pages can't be checked.`); stop(2); }
  menus[role] = [...new Set([landing, ...menu])].filter(p => !p.startsWith('/api/') && !(STAGING && /logout|sign-out|notifications/.test(p)));
});
const seen = new Set(roles.flatMap(role => menus[role].map(kind)));
await Promise.all(roles.map(role => warm(menus[role], role)));
console.log(`Menus read and pages compiled in ${Math.round((Date.now() - started) / 1000)}s.`);

const found = {}; // links per role and menu page, read back in menu order so every run picks the same linked pages
const menuJobs = roles.flatMap(role => menus[role].flatMap(path => WIDTHS.map(width => ({ role, path, width }))));
await runAll(pool, menuJobs, async (tab, job) => { const links = await check(tab, job); if (job.width === WIDTHS[0]) found[`${job.role} ${job.path}`] = links ?? []; });

const linked = Object.fromEntries(roles.map(role => [role, []]));
for (const role of roles) {
  const extra = role === roles[0] ? EXTRA : [];
  for (const href of [...extra, ...menus[role].flatMap(path => found[`${role} ${path}`] ?? [])]) {
    const k = kind(href);
    if (href.startsWith('/api/') || (STAGING && /logout|sign-out|notifications/.test(href)) || seen.has(k) || linked[role].length >= LINKED_MAX + extra.length) continue;
    seen.add(k); linked[role].push(href);
  }
}
console.log(`Menu pages checked at ${Math.round((Date.now() - started) / 1000)}s.`);
await Promise.all(roles.map(role => warm(linked[role], role)));
const linkedJobs = roles.flatMap(role => linked[role].flatMap(path => WIDTHS.map(width => ({ role, path, width }))));
await runAll(pool, linkedJobs, async (tab, job) => { const links = await check(tab, job); if (job.width === WIDTHS[0]) found[`${job.role} ${job.path}`] = links ?? []; });

console.log(`Linked pages checked at ${Math.round((Date.now() - started) / 1000)}s.`);

// Every link each role was shown, except the pages just opened as that role. First, that a dead page is still recognised: a
// Next.js update could change its words, and this check would then find nothing without saying so.
for (const [wanted, path, role] of [['missing', `/it/tasks/${NOBODY}`, roles.find(role => menus[role].includes('/it/tasks'))], ['denied', '/settings', roles.find(role => !menus[role].includes('/settings'))]]) {
  if (!role) continue;
  const tab = STAGING ? pool.find(tab => tab.role === role) : pool[0];
  const asked = (await probe(tab, role, [path]))[0]; await open(tab, role, path, WIDTHS[0]);
  const drawn = await tab.js(DEAD);
  if (asked !== wanted || drawn !== wanted) { soFar();
    console.error(asked === 'unread' || asked === 'broken' ? `${path} gave ${asked === 'broken' ? 'a server error' : 'no answer'} twice, so the links can't be checked. Run it again.` : `The check no longer recognises a ${wanted} page (${path}: asked ${asked}, opened ${drawn}). Update DEAD and probe in scripts/check-visual.mjs.`); stop(2); }
}
const probeJobs = [], askedPaths = new Set(), perKind = {}; let asked = 0;
for (const role of roles) {
  const place = href => { const u = new URL(href, base); const tab = u.searchParams.get('tab') ?? u.searchParams.get('view'); return u.pathname + (tab ? `?${u.searchParams.has('tab') ? 'tab' : 'view'}=${tab}` : ''); };
  const opened = [...menus[role], ...linked[role]].map(place), kinds = new Set(opened.map(kind)), links = [];
  opened.forEach(path => askedPaths.add(path));
  for (const from of [...menus[role], ...linked[role]]) for (const href of found[`${role} ${from}`] ?? []) {
    const path = place(href), k = kind(path);
    if (path.startsWith('/api/') || (STAGING && /logout|sign-out|notifications/.test(path)) || (kinds.has(k) && (askedPaths.has(path) || (perKind[k] ?? 0) >= LINKS_PER_KIND))) continue;
    askedPaths.add(path); kinds.add(k); perKind[k] = (perKind[k] ?? 0) + 1; links.push({ path, from });
  }
  asked += links.length;
  for (let i = 0; i < links.length; i += 8) probeJobs.push({ role, links: links.slice(i, i + 8) });
}
const beforeLinks = Date.now();
// Staging's small server answers a page in about a second, but 8 roles asking for 4 each pushed every page past the web's 10
// second limit, so working pages looked broken (and could slow it for staff testing there). There, one link at a time across all roles.
let turn = Promise.resolve();
const inTurn = ask => { if (!STAGING) return ask(); const mine = turn.then(ask); turn = mine.catch(() => {}); return mine; };
const again = [];
const sort = (role, links, answers) => links.forEach(({ path, from }, i) => { if (answers[i] === 'broken') add(`server error: ${kind(path)}`, `${role}: ${path} linked from ${from}`);
    else if (answers[i] === 'unread') { if (STAGING) unread.push(`${role} ${path}`); else add(`no answer: ${kind(path)}`, `${role}: ${path} linked from ${from}`); } else if (answers[i]) addDead(answers[i], role, path, from); });
await runAll(pool, probeJobs, async (tab, { role, links }) => {
  const answers = await inTurn(() => probe(tab, role, links.map(link => link.path)));
  const silent = i => !STAGING && ['unread', 'broken'].includes(answers[i]);
  again.push(...links.filter((_, i) => silent(i)).map(link => ({ role, link, first: answers[links.indexOf(link)] })));
  sort(role, links.filter((_, i) => !silent(i)), answers.filter((_, i) => !silent(i)));
});
// A slow or restarting demo isn't a broken link: what gave no answer is asked for again, one at a time and with longer to
// answer. A link that is really broken still fails here. After 5 of them the demo itself is in trouble: the rest keep their first answer.
let failedAgain = 0; const recovered = [];
for (const { role, link, first } of again) {
  const answers = failedAgain < 5 && await answering() ? await probe(pool[0], role, [link.path], 90, 1) : [first];
  if (['unread', 'broken'].includes(answers[0])) failedAgain++; else recovered.push(`${role} ${link.path} (${first === 'broken' ? 'a server error' : 'no answer'} at first)`);
  sort(role, [link], answers);
}
if (again.length) console.log(`${again.length} links gave no answer or an error at first and were asked for again: ${failedAgain} still do.${recovered.length ? `\n  Fine the second time: ${recovered.slice(0, 10).join('\n  ')}` : ''}`);
console.log(`${asked} more links asked for in ${Math.round((Date.now() - beforeLinks) / 1000)}s.`);
if (unread.length) console.log(`Not checked, no answer twice: ${unread.length} links\n  ${unread.slice(0, 10).join('\n  ')}`);
if (Object.keys(lost).length) console.log(`The browser never answered: ${Object.entries(lost).map(([method, n]) => `${method} (${n})`).join(', ')}.`);
if (restarts) console.log(`The demo restarted ${restarts} times because its memory was nearly full.`);
for (const read of missing) add(`no demo record: ${read}`, 'read by a page during the run');
for (const role of roles) console.log(`${role}: ${menus[role].length} menu pages, ${linked[role].length} linked pages`);

// 4. Compare with the baseline (a ratchet, as check-styles.mjs).
const keys = Object.keys(problems).sort();
const took = `${loads} page loads in ${Math.round((Date.now() - started) / 1000)}s`;
if (update) {
  const before = new Set(existsSync(baselineFile) ? JSON.parse(readFileSync(baselineFile, 'utf8')).known : []), added = keys.filter(key => !before.has(key));
  if (added.length) console.log(`Added to the baseline, so tolerated from now on:\n  ${added.join('\n  ')}`);
  writeFileSync(baselineFile, JSON.stringify({ note: 'Known visual problems (scripts/check-visual.mjs). Fix one, then run it with --update to lower this list; never add to it to let a new problem in.', known: keys }, null, 2) + '\n');
  console.log(`Baseline written: ${keys.length} known problems (${took}).`);
  stop(0);
}
const known = new Set(existsSync(baselineFile) ? JSON.parse(readFileSync(baselineFile, 'utf8')).known : []);
const fresh = keys.filter(key => !known.has(key)), gone = [...known].filter(key => !problems[key]);
console.log(`\n${took}: ${keys.length} problems, ${known.size} in the baseline.`);
for (const key of fresh) console.log(`NEW  ${key}\n       ${problems[key].slice(0, 4).join('\n       ')}`);
if (gone.length) console.log(`\nFixed since the baseline (lower it with --update):\n  ${gone.join('\n  ')}`);
if (fresh.length && screenshots) console.log(`\nScreenshots of failing pages: ${out}`);
stop(fresh.length ? 1 : 0);
