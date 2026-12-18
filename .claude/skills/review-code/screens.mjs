// Screenshots of live-demo pages for the review panel's page reviewers (design gate part 2), with headless Edge.
// The demo holds fictional records only. Each page is taken at 1920, 1366 and 390 (390 as a phone), with a fresh
// session per page so a panel left open elsewhere doesn't cover it, and the page's sideways overflow is printed.
//   node .claude/skills/review-code/screens.mjs <out-dir> <base-url> <ROLE> /path/one /path/two …
//   e.g. node .claude/skills/review-code/screens.mjs %TEMP%/shots http://localhost:3100 IT_SPECIALIST /it/guides "/it/guides?tab=help"
// Dialogs and panels need clicks: take those in the browser pane, or copy this file and add the clicks after go().
import { spawn } from 'node:child_process';
import { mkdirSync, rmSync, writeFileSync } from 'node:fs';
const [out, base, role, ...paths] = process.argv.slice(2);
if (!out || !base || !role || !paths.length) { console.error('usage: screens.mjs <out-dir> <base-url> <ROLE> <path>…'); process.exit(2); }
mkdirSync(out, { recursive: true });
const EDGE = process.env.EDGE_PATH ?? 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe';
const port = 9300 + Math.floor(Math.random() * 600), profile = `${out}/.profile`;
const edge = spawn(EDGE, ['--headless=new', '--disable-gpu', `--remote-debugging-port=${port}`, `--user-data-dir=${profile}`, 'about:blank'], { stdio: 'ignore' });
const sleep = ms => new Promise(r => setTimeout(r, ms));
let targets;
for (let i = 0; i < 60 && !targets; i++) { try { targets = await (await fetch(`http://127.0.0.1:${port}/json`)).json(); } catch { await sleep(250); } }
const ws = new WebSocket(targets.find(t => t.type === 'page').webSocketDebuggerUrl);
await new Promise(r => ws.addEventListener('open', r));
let id = 0; const waiting = new Map();
ws.addEventListener('message', e => { const m = JSON.parse(e.data); if (waiting.has(m.id)) { waiting.get(m.id)(m); waiting.delete(m.id); } });
const send = (method, params = {}) => new Promise(r => { const n = ++id; waiting.set(n, r); ws.send(JSON.stringify({ id: n, method, params })); });
const js = async expr => (await send('Runtime.evaluate', { expression: expr, awaitPromise: true, returnByValue: true })).result?.result?.value;
const size = (width, height) => send('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: 1, mobile: width < 768 });
await send('Network.enable');
await send('Network.setCookie', { name: 'workspace-demo-role', value: role, url: base });
let failed = 0;
for (const path of paths) for (const width of [1920, 1366, 390]) {
  await size(width, width === 390 ? 844 : 1000);
  await send('Page.navigate', { url: base + path });
  for (let t = 0; t < 30000 && !(await js(`document.readyState === 'complete' && !!document.querySelector('main h1')`)); t += 250) await sleep(250);
  await js('sessionStorage.clear(); true'); await send('Page.reload'); await sleep(2500);
  await size(width, Math.min((await js('document.documentElement.scrollHeight')) || 1000, 4000)); await sleep(400);
  const name = `${path.replace(/^\//, '').replace(/[^\w-]+/g, '_') || 'home'}-${width}.png`;
  writeFileSync(`${out}/${name}`, Buffer.from((await send('Page.captureScreenshot', { format: 'png' })).result.data, 'base64'));
  const over = await js('document.documentElement.scrollWidth - document.documentElement.clientWidth');
  if (over > 0) failed++;
  console.log(`${name}  sideways overflow: ${over}px${over > 0 ? '  <- check' : ''}`);
}
ws.close(); edge.kill(); await sleep(500); rmSync(profile, { recursive: true, force: true });
process.exitCode = failed ? 1 : 0;
