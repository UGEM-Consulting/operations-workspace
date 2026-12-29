import { Storage } from '@google-cloud/storage';
import { type ChildProcess, spawn } from 'node:child_process';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createInterface } from 'node:readline';
import type { Readable } from 'node:stream';
import { Client } from 'pg';
import { recordRun } from '../modules/health/job-runs';
import { copySettings, CopySettingsError, type CopySettings, toolEnvironment } from './copy-settings';

/**
 * Section 97: the nightly copy of the database, run by its own small Render job (apps/api/backup.Dockerfile), never by the API.
 * It copies the database to a temporary folder, reads the copy back, locks it for two people's keys and adds it to a bucket
 * outside Render. It says how it went on System health (job_runs) with fixed codes, and ends with an error so that Render
 * emails. Nothing it prints holds a name, a record, an address or a key.
 */
export const COPY_FAILURES = {
  DB_COPY_FAILED: 'The database couldn’t be copied.',
  DB_COPY_EMPTY: 'The copy came out empty or damaged. It wasn’t sent.',
  DB_COPY_UNLOCKED: 'The copy can’t be locked. Nothing was sent.',
  DB_COPY_REFUSED: 'Google Cloud refused the copy.',
} as const;
export class CopyError extends Error {
  constructor(readonly code: keyof typeof COPY_FAILURES, readonly hint?: string) { super(COPY_FAILURES[code]); }
}

/** The rows of these tables are left out: everyone signs in again after a restore. The tables themselves are in the copy. */
export const LEFT_OUT = ['staff_sessions', 'applicant_sessions', 'driver_sessions'];
/** The copy gives up when it has to wait this long for a table, so a deploy that changes tables isn't held up for long. */
const LOCK_WAIT_MS = 30_000;
/** A run that takes longer than this is stuck. */
const LONGEST_MS = 2 * 3600_000;

/** Runs one tool. onOutput reads what it prints; what it says on stderr is only sorted into HINTS, never printed. */
export type RunTool = (command: string, args: string[], env: NodeJS.ProcessEnv, onOutput?: (output: Readable) => Promise<void>) => Promise<{ ok: boolean; said: string }>;
export const runTool: RunTool = async (command, args, env, onOutput) => {
  let child: ChildProcess;
  // A tool the system refuses to start is thrown at once instead of being reported.
  try { child = spawn(command, args, { env, stdio: ['ignore', onOutput ? 'pipe' : 'ignore', 'pipe'], windowsHide: true }); } catch { return { ok: false, said: 'tool not found' }; }
  let said = '';
  child.stderr!.setEncoding('utf8').on('data', (text: string) => { if (said.length < 20_000) said += text; });
  const ended = new Promise<boolean>(done => { child.once('error', () => { said += 'tool not found'; done(false); }); child.once('close', code => done(code === 0)); });
  if (onOutput) {
    try { await onOutput(child.stdout!); } catch { child.kill(); await ended; return { ok: false, said }; }
  }
  return { ok: await ended, said };
};

const HINTS: [RegExp, string][] = [
  [/server version mismatch/i, 'The job’s PostgreSQL tools are older than the database. Raise PG_MAJOR in apps/api/backup.Dockerfile.'],
  [/permission denied/i, 'The job’s database sign-in may not read every table. Do part 3, step 1 of docs/backups/setup.md again.'],
  // pg_dump's --lock-wait-timeout sets statement_timeout, and only while it takes its locks.
  [/lock timeout|canceling statement due to (lock|statement) timeout/i, 'A table was being changed, probably by a deploy. Run the job again.'],
  [/no space left/i, 'The job’s disk is full.'],
  [/password authentication failed/i, 'The database refused the job’s sign-in.'],
  [/could not connect|connection to server|timeout expired/i, 'The connection to the database failed.'],
  [/tool not found/i, 'A tool is missing from the job’s image, or may not run there.'],
];
export const hintFor = (said: string) => HINTS.find(([words]) => words.test(said))?.[1];

/** Reads a restored script and says whether the staff accounts' table holds any row. Every line is read, so a damaged copy shows. */
export async function hasStaffAccounts(script: Readable): Promise<boolean> {
  let table: string | null = null, found = false;
  for await (const line of createInterface({ input: script, crlfDelay: Infinity })) {
    if (table === null) { const copy = /^COPY public\.(\w+) \(.* FROM stdin;$/.exec(line); if (copy) table = copy[1]; continue; }
    if (line === '\\.') table = null; else if (table === 'users') found = true;
  }
  return found;
}

const eastern = (at: Date) => Object.fromEntries(new Intl.DateTimeFormat('en-US', { timeZone: 'America/New_York', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' })
  .formatToParts(at).map(part => [part.type, part.value]));
/**
 * Where a copy goes. Google deletes nightly/ after 35 days and monthly/ after 190 (the bucket's own rules). A month's first good
 * copy is kept as that month's, so a month whose first night failed still gets one.
 */
export function copyNames(now: Date, lastOkAt: Date | null): string[] {
  const at = eastern(now), before = lastOkAt && eastern(lastOkAt);
  const name = `${at.year}-${at.month}-${at.day}-${at.hour}${at.minute}-eastern.dump.age`;
  return [`nightly/${name}`, ...(before && before.year === at.year && before.month === at.month ? [] : [`monthly/${name}`])];
}

export interface CopyParts {
  run: RunTool;
  /** Adds one file under a new name. It must never replace one. */
  add: (file: string, name: string) => Promise<void>;
  now: () => Date;
}

/** Copies, checks, locks and sends. The unlocked copy is on the job's own disk only, and goes in every case. */
export async function copyDatabase(settings: CopySettings, lastOkAt: Date | null, parts: CopyParts): Promise<string[]> {
  if (!settings.publicKeys) throw new CopyError('DB_COPY_UNLOCKED', 'BACKUP_PUBLIC_KEYS needs two different public keys that start with age1pq1, with a comma between them.');
  const folder = await mkdtemp(join(tmpdir(), 'copy-')), plain = join(folder, 'copy.dump'), locked = join(folder, 'copy.dump.age');
  const env = toolEnvironment(settings), names = copyNames(parts.now(), lastOkAt);
  try {
    const dump = await parts.run('pg_dump', ['--format=custom', `--file=${plain}`, `--lock-wait-timeout=${LOCK_WAIT_MS}`, '--no-password', ...LEFT_OUT.map(table => `--exclude-table-data=public.${table}`)], env);
    if (!dump.ok) throw new CopyError('DB_COPY_FAILED', hintFor(dump.said));
    let staff = false;
    // Without a database's address: it only turns the file back into text, which is read here and kept nowhere.
    const read = await parts.run('pg_restore', ['--file=-', plain], { PATH: env.PATH, SystemRoot: env.SystemRoot }, async output => { staff = await hasStaffAccounts(output); });
    if (!read.ok || !staff) throw new CopyError('DB_COPY_EMPTY', read.ok ? 'It has no staff accounts.' : hintFor(read.said));
    const lock = await parts.run('age', ['--encrypt', '--recipient', settings.publicKeys[0], '--recipient', settings.publicKeys[1], '--output', locked, plain], { PATH: env.PATH, SystemRoot: env.SystemRoot });
    if (!lock.ok) throw new CopyError('DB_COPY_UNLOCKED', hintFor(lock.said));
    await rm(plain, { force: true });
    for (const name of names) {
      try { await parts.add(locked, name); } catch (error) {
        const status = Number((error as { code?: unknown } | null)?.code);
        throw new CopyError('DB_COPY_REFUSED', status >= 400 && status < 600 ? `Its answer was ${status}.` : undefined);
      }
    }
    return names;
  } finally { await rm(folder, { recursive: true, force: true }); }
}

/** The job's Google key may only add files (Storage Object Creator), so nothing here reads, lists or replaces one. */
function adder({ bucket, credentials }: CopySettings): CopyParts['add'] {
  const storage = new Storage({ credentials: { client_email: credentials.client_email, private_key: credentials.private_key }, projectId: credentials.project_id });
  return async (file, destination) => {
    await storage.bucket(bucket).upload(file, { destination, resumable: true, validation: 'crc32c', preconditionOpts: { ifGenerationMatch: 0 }, metadata: { contentType: 'application/octet-stream' } });
  };
}

async function withDatabase<T>({ database: db }: CopySettings, work: (client: Client) => Promise<T>): Promise<T> {
  const client = new Client({ host: db.host, port: Number(db.port), user: db.user, password: db.password, database: db.name, ssl: db.ssl ? { rejectUnauthorized: true } : false, connectionTimeoutMillis: 30_000, statement_timeout: 30_000 });
  client.on('error', () => undefined);
  await client.connect();
  try { return await work(client); } finally { await client.end().catch(() => undefined); }
}
/** The job's own line: how many runs it has recorded and its last good one. */
async function line(client: Client): Promise<{ runs: number; lastOkAt: Date | null }> {
  const [row] = (await client.query<{ runs: number; lastOkAt: Date | null }>(`SELECT runs, "lastOkAt" FROM job_runs WHERE job = 'DATABASE_COPY'`)).rows;
  return row ?? { runs: 0, lastOkAt: null };
}

/** One night's run. Returns whether all of it worked, its line on System health included. */
export async function nightlyCopy(settings: CopySettings, parts: CopyParts, say: (words: string) => void): Promise<boolean> {
  let lastOkAt: Date | null;
  try { ({ lastOkAt } = await withDatabase(settings, line)); } catch { say('The job can’t reach the database, or can’t read its own line there. Nothing was copied.'); return false; }
  let failure: CopyError | undefined;
  try { say(`The copy was sent: ${(await copyDatabase(settings, lastOkAt, parts)).join(', ')}`); } catch (error) {
    failure = error instanceof CopyError ? error : new CopyError('DB_COPY_FAILED');
    say([failure.message, failure.hint].filter(Boolean).join(' '));
  }
  // recordRun never throws, so the count says whether it was written: without its line nobody would see a later failure.
  const recorded = await withDatabase(settings, async client => {
    const before = await line(client);
    await recordRun({ query: async <T>(sql: string, values?: unknown[]) => (await client.query(sql, values)).rows as T }, 'DATABASE_COPY', failure);
    return (await line(client)).runs > before.runs;
  }).catch(() => false);
  if (!recorded) say('The job couldn’t write its line on System health.');
  return !failure && recorded;
}

async function main() {
  const stuck = setTimeout(() => { console.error('The copy took over 2 hours and was stopped.'); process.exit(1); }, LONGEST_MS);
  try {
    const settings = copySettings(process.env);
    if (!await nightlyCopy(settings, { run: runTool, add: adder(settings), now: () => new Date() }, words => console.log(words))) process.exitCode = 1;
  } catch (error) {
    console.error(error instanceof CopySettingsError ? error.message : 'The nightly copy stopped. Details are left out on purpose.');
    process.exitCode = 1;
  } finally { clearTimeout(stuck); }
}
if (require.main === module) void main();
