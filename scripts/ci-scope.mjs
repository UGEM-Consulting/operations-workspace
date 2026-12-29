// Which checks a feature branch needs. npm run check:branch (scripts/check-branch.mjs) uses it on this computer. GitHub runs CI
// only on dev and main since Dec 29, 2026 (.github/workflows/ci.yml, job "scope"), where the answer is always everything; there it
// prints it to GITHUB_OUTPUT and the run's summary.
//
// The rule is "skip only what the change can't break", never "check only the newest commit":
//   - dev, main, pull requests, tags and anything unexpected run everything. dev and main deploy (Render waits for every
//     check), so they are never trimmed.
//   - A feature branch is judged on everything it changes against dev (git diff origin/dev...HEAD, its own commits since
//     it left dev), not on the last push: a docs commit on top of API work still runs the API suites.
//   - Each changed file says what it needs. apps/api → API checks and integration suites; apps/web → web checks;
//     docs and .claude (text only) → nothing beyond the always-on quick checks. The two apps test each
//     other's files (the API suites import the web's BFF policy and application schema; a web test reads a Safety
//     entity), so CI runs both apps' typecheck, lint and unit tests whenever either app changed, and a web file an API
//     suite reads (found by scanning apps/api/test) counts as an API change, integration suites included. Anything else — root
//     config, the lockfile, scripts, CI itself, packages, render.yaml, docs/**/*.json (tests read those baselines and
//     snapshots) and any path this file doesn't know — runs everything.
//   - If dev can't be found or the branch changes nothing, run everything.
import { execFileSync } from 'node:child_process';
import { appendFileSync, readdirSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

/** What one changed file needs: 'none', 'api', 'web' or 'all'. */
export function needOf(file) {
  if (/^docs\/.*\.json$/.test(file)) return 'all';
  if (/^(docs|\.claude)\//.test(file)) return 'none';
  if (/^[^/]+\.md$/.test(file)) return 'none';
  if (file.startsWith('apps/api/')) return 'api';
  if (file.startsWith('apps/web/')) return 'web';
  return 'all';
}

/** Web files the API suites import or read, as paths without extension ('apps/web/src/lib/bff-policy'). */
export function webFilesReadByApi(sources) {
  const refs = new Set();
  for (const text of sources) {
    for (const m of text.matchAll(/(?:apps\/|\.\.\/)web\/(src\/[\w./-]*\w)/g)) {
      refs.add('apps/web/' + m[1].replace(/\.(tsx?|mjs|js)$/, ''));
    }
  }
  return [...refs];
}

function readsFile(refs, file) {
  return refs.some((r) => file === r || file.startsWith(r + '.'));
}

/** The scope for a list of changed files; webReadByApi from webFilesReadByApi. */
export function scopeOf(files, webReadByApi = []) {
  if (files.length === 0) return { api: true, web: true, all: true, reason: 'no changes against dev found' };
  const needs = new Map(files.map((f) => [f, needOf(f)]));
  const forAll = [...needs].filter(([, n]) => n === 'all').map(([f]) => f);
  if (forAll.length > 0) {
    const shown = forAll.slice(0, 5).join(', ') + (forAll.length > 5 ? ` and ${forAll.length - 5} more` : '');
    return { api: true, web: true, all: true, reason: `shared files changed: ${shown}` };
  }
  const crossed = files.filter((f) => needs.get(f) === 'web' && readsFile(webReadByApi, f));
  const api = [...needs.values()].includes('api') || crossed.length > 0;
  const web = [...needs.values()].includes('web');
  const parts = [[...needs.values()].includes('api') && 'apps/api', web && 'apps/web'].filter(Boolean);
  const also = crossed.length ? ` (${crossed.join(', ')} is read by the API suites)` : '';
  return { api, web, all: false, reason: parts.length ? `changed: ${parts.join(' and ')}${also}` : 'docs only' };
}

function git(...args) {
  return execFileSync('git', args, { encoding: 'utf8' }).trim();
}

function decide() {
  const ref = process.env.GITHUB_REF ?? '';
  const event = process.env.GITHUB_EVENT_NAME ?? '';
  if (event !== 'push' || !ref.startsWith('refs/heads/')) return { api: true, web: true, all: true, reason: `${event || 'local'} run` };
  if (ref === 'refs/heads/dev' || ref === 'refs/heads/main') return { api: true, web: true, all: true, reason: `${ref.slice(11)} deploys` };
  try {
    git('fetch', '--no-tags', '--quiet', 'origin', '+refs/heads/dev:refs/remotes/origin/dev');
    const files = git('diff', '--name-only', 'origin/dev...HEAD').split('\n').filter(Boolean);
    const dir = 'apps/api/test';
    const sources = readdirSync(dir).filter((f) => f.endsWith('.ts')).map((f) => readFileSync(`${dir}/${f}`, 'utf8'));
    return scopeOf(files, webFilesReadByApi(sources));
  } catch {
    return { api: true, web: true, all: true, reason: 'could not compare with dev' };
  }
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  const s = decide();
  const lines = [`api=${s.api}`, `web=${s.web}`, `all=${s.all}`];
  console.log(`${lines.join(' ')} (${s.reason})`);
  if (process.env.GITHUB_OUTPUT) appendFileSync(process.env.GITHUB_OUTPUT, lines.join('\n') + '\n');
  if (process.env.GITHUB_STEP_SUMMARY) {
    const ran = (on) => (on ? 'runs' : 'skipped: this branch does not touch it');
    appendFileSync(
      process.env.GITHUB_STEP_SUMMARY,
      `### What this run checks\n${s.reason}\n\n` +
        `- Both apps' typecheck, lint and unit tests: ${ran(s.api || s.web)}\n` +
        `- API build and integration suites: ${ran(s.api)}\n` +
        `- Web build: ${ran(s.web)}\n` +
        `- Unused-code report: ${ran(s.api || s.web)}\n` +
        `- Dependency audit: ${ran(s.all)}\n` +
        `- Style and migration checks: runs (always)\n`,
    );
  }
}
