// Runs the API tests against a local *_test database no other run is using, so parallel sessions never break each other.
// Usage (from the repository root, in any worktree):
//   npm run test:api                         every suite
//   npm run test:api -- claims-workflow      suites whose path matches
//   npm run test:api -- --fresh dispatch     reset that database's public schema first (the 1600-column fix)
// The pool is TEST_DATABASE_POOL (comma-separated database names), else the local *_test databases below. Credentials come
// from TEST_DATABASE_URL or the main folder's apps/api/.env; nothing secret is printed.
import { execFileSync, spawn } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, join, resolve } from 'node:path';

const POOL = ['operations_test', 'operations_dev_test', 'operations_safety_test', 'operations_updates_test', 'operations_equipment_test', 'operations_demo_test'];
const LOCK = 42002099; // held by this runner for the whole run, one per test database
const root = resolve(dirname(new URL(import.meta.url).pathname.replace(/^\/(\w:)/, '$1')), '..');
const api = join(root, 'apps', 'api');
const require = createRequire(join(api, 'package.json'));
const { Client } = require('pg');

function baseUrl() {
  if (process.env.TEST_DATABASE_URL) return process.env.TEST_DATABASE_URL;
  const mainRoot = resolve(execFileSync('git', ['rev-parse', '--git-common-dir'], { cwd: root, encoding: 'utf8' }).trim(), '..');
  for (const file of [join(api, '.env'), join(resolve(root, mainRoot), 'apps', 'api', '.env')]) {
    if (!existsSync(file)) continue;
    const line = readFileSync(file, 'utf8').split(/\r?\n/).find(l => l.startsWith('DATABASE_URL='));
    if (line) return line.slice('DATABASE_URL='.length).trim();
  }
  throw new Error('No database settings: set TEST_DATABASE_URL or run npm run setup:local in the main folder.');
}

const args = process.argv.slice(2);
const fresh = args.includes('--fresh');
const jestArgs = args.filter(a => a !== '--fresh');
const pool = (process.env.TEST_DATABASE_POOL?.split(',').map(s => s.trim()).filter(Boolean)) ?? POOL;
const base = new URL(baseUrl());
if (!['localhost', '127.0.0.1', '::1', '[::1]'].includes(base.hostname)) throw new Error('The test runner only uses a local PostgreSQL.');

let held, url;
for (const name of pool) {
  if (!name.endsWith('_test')) continue;
  const candidate = new URL(base); candidate.pathname = `/${name}`;
  const client = new Client({ connectionString: candidate.toString() });
  try {
    await client.connect();
    const [{ locked }] = (await client.query('SELECT pg_try_advisory_lock($1) AS locked', [LOCK])).rows;
    if (locked) { held = client; url = candidate; break; }
  } catch { /* missing or unreachable: try the next one */ }
  await client.end().catch(() => {});
}
if (!held) { console.error(`Every test database is in use (${pool.join(', ')}). Try again when another run finishes.`); process.exit(1); }

const database = url.pathname.slice(1);
if (fresh) { await held.query('DROP SCHEMA public CASCADE; CREATE SCHEMA public'); console.log(`Reset the public schema of ${database}.`); }
console.log(`API tests on ${database}`);
const jest = spawn(process.execPath, [require.resolve('jest/bin/jest'), '--runInBand', '--forceExit', ...jestArgs], {
  cwd: api, stdio: 'inherit', env: { ...process.env, TEST_DATABASE_URL: url.toString() },
});
const stop = signal => jest.kill(signal);
process.on('SIGINT', stop); process.on('SIGTERM', stop);
jest.on('exit', async code => { await held.end().catch(() => {}); process.exit(code ?? 1); });
