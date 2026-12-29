// npm run check:branch — what GitHub's CI runs, on this computer. GitHub runs CI only on dev and main (the user's decision,
// Dec 29, 2026: to stay within the free Actions minutes), so a session runs this on a branch before asking the user to merge it.
//
// Like CI, it skips only what the branch can't break, judged on everything it changes against dev (scripts/ci-scope.mjs);
// --all runs everything. The API suites run in 4 parts, each on a free local test database with its schema reset
// (npm run test:api --fresh), so another branch's leftover migration can't fail them. Three jobs run at once, so the computer
// stays usable: CHECK_JOBS changes that. Each job's output is in node_modules/.check-branch.
// Not here: CI's two reports (dependency audit, unused code) and the visual check (npm run check:visual, when pages change).
import { execFileSync, spawn } from 'node:child_process';
import { mkdirSync, openSync, closeSync, readFileSync, readdirSync, rmSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { scopeOf, webFilesReadByApi } from './ci-scope.mjs';

const root = resolve(fileURLToPath(import.meta.url), '..', '..');
const git = (...args) => execFileSync('git', args, { cwd: root, encoding: 'utf8' }).trim();
const minutes = since => `${((Date.now() - since) / 60000).toFixed(1)} min`;

git('fetch', '--no-tags', '--quiet', 'origin', '+refs/heads/dev:refs/remotes/origin/dev');
const dirty = git('status', '--porcelain'), commit = git('rev-parse', '--short', 'HEAD');
if (dirty) { console.error('Commit first: the result has to be about one commit.\n' + dirty); process.exit(2); }
const behind = Number(git('rev-list', '--count', 'HEAD..origin/dev'));
if (behind) { console.error(`dev has ${behind} newer commit(s): merge origin/dev into this branch first, so what is checked is what dev will get.`); process.exit(2); }

const files = git('diff', '--name-only', 'origin/dev...HEAD').split('\n').filter(Boolean);
const tests = join(root, 'apps/api/test');
const scope = process.argv.includes('--all') ? { api: true, web: true, reason: '--all' }
  : scopeOf(files, webFilesReadByApi(readdirSync(tests).filter(f => f.endsWith('.ts')).map(f => readFileSync(join(tests, f), 'utf8'))));
const either = scope.api || scope.web, api = '--workspace=@operations/api', web = '--workspace=@operations/web';
const node = 'node --test scripts/ci-scope.test.mjs scripts/check-migrations.test.mjs';

// The longest first, so the run ends soonest. The web's typecheck and build both write apps/web/.next: one after the other.
const jobs = [
  ...(scope.api ? [1, 2, 3, 4].map(n => ({ name: `api-tests-${n}`, run: [`npm run test:api -- --fresh --shard=${n}/4`], database: true })) : []),
  ...(scope.web ? [{ name: 'web-typecheck-build', run: [`npm run typecheck ${web}`, `npm run build ${web}`] }] : []),
  ...(either ? [{ name: 'lint', run: [`npm run lint ${api}`, ...(scope.web ? [`npm run lint ${web}`] : [])] }] : []),
  ...(either ? [{ name: 'api-typecheck-build', run: [`npm run typecheck ${api}`, ...(scope.api ? [`npm run build ${api}`] : [])] }] : []),
  // The four parts above already run the API's unit tests.
  ...(either ? [{ name: 'unit-tests', run: [`npm test ${web}`, ...(scope.api ? [] : [`npm test ${api}`])] }] : []),
  { name: 'scripts', run: [node, 'npm run check:styles', 'npm run check:migrations'] },
];

const logs = join(root, 'node_modules', '.check-branch');
rmSync(logs, { recursive: true, force: true }); mkdirSync(logs, { recursive: true });
const env = { ...process.env, NEXT_TELEMETRY_DISABLED: '1' }; delete env.TEST_DATABASE_URL;
const started = Date.now(), failed = [], waiting = [...jobs];
console.log(`Checking ${commit}: ${scope.reason}. ${jobs.length} jobs, logs in node_modules/.check-branch.`);

const command = (line, log, options) => new Promise(done => {
  const out = openSync(log, 'a');
  const child = spawn(line, { cwd: root, shell: true, stdio: ['ignore', out, out], env, ...options });
  const end = code => { closeSync(out); done(code ?? 1); };
  child.once('error', () => end(1)); child.once('exit', end);
});
async function run(job) {
  const log = join(logs, `${job.name}.log`), since = Date.now();
  for (const line of job.run) {
    let code = await command(line, log);
    // Another session's tests may hold every database: wait for one, up to 15 minutes.
    for (let tries = 0; code && job.database && tries < 30 && /Every test database is in use/.test(readFileSync(log, 'utf8').slice(-400)); tries++) {
      await new Promise(r => setTimeout(r, 30000)); code = await command(line, log);
    }
    if (code) {
      failed.push(job.name);
      console.log(`FAILED ${job.name} (${minutes(since)}): ${line}\n${readFileSync(log, 'utf8').split('\n').slice(-25).join('\n')}`);
      return;
    }
  }
  console.log(`ok     ${job.name} (${minutes(since)})`);
}
const lane = async () => { while (waiting.length) await run(waiting.shift()); };
await Promise.all(Array.from({ length: Number(process.env.CHECK_JOBS) || 3 }, lane));

if (git('rev-parse', '--short', 'HEAD') !== commit || git('status', '--porcelain')) failed.push('the files changed during the run: run it again');
console.log(failed.length ? `\nNot ready: ${failed.join(', ')}. ${commit}, ${minutes(started)}.` : `\nAll checks passed for ${commit} in ${minutes(started)}.`);
process.exit(failed.length ? 1 : 0);
