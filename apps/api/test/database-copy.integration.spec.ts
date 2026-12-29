import { randomBytes } from 'node:crypto';
import { copyFileSync, existsSync, readdirSync, readFileSync } from 'node:fs';
import { rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { delimiter, join } from 'node:path';
import { Readable } from 'node:stream';
import { text } from 'node:stream/consumers';
import { DataSource } from 'typeorm';
import { copySettings, type CopySettings } from '../src/backup/copy-settings';
import { type CopyParts, nightlyCopy, type RunTool, runTool } from '../src/backup/database-copy';
import { validateEnvironment } from '../src/config/environment';
import { databaseOptions } from '../src/database/options';

const KEYS = ['q', 'p'].map(letter => `age1pq1${letter.repeat(1952)}`).join(',');
const WINDOWS = 'C:/Program Files/PostgreSQL';
/** The real pg_dump and pg_restore: on the PATH in CI, and where PostgreSQL installs them on a Windows computer. */
const tools = process.platform === 'win32' && existsSync(WINDOWS) ? readdirSync(WINDOWS).map(version => join(WINDOWS, version, 'bin')) : [];
const PATH = [...tools, process.env.PATH].join(delimiter);

const integration = process.env.TEST_DATABASE_URL ? describe : describe.skip;
integration('the nightly copy with real PostgreSQL tools (section 97)', () => {
  const kept = join(tmpdir(), `copy-test-${randomBytes(6).toString('hex')}.dump`), password = randomBytes(16).toString('hex');
  let db: DataSource, settings: CopySettings, sent: string[], said: string[], userId: string, limited = false, real = false;
  // age isn't on every computer, so locking is a plain copy here; the image's own check in CI and the trial on staging prove the real one.
  const run: RunTool = (command, args, env, onOutput) => {
    if (command !== 'age') return runTool(command, args, { ...env, PATH }, onOutput);
    copyFileSync(args.at(-1)!, args[args.indexOf('--output') + 1]);
    return Promise.resolve({ ok: true, said: '' });
  };
  const parts = (over: Partial<CopyParts> = {}): CopyParts => ({ run, now: () => new Date(), add: async (file, name) => { copyFileSync(file, kept); sent.push(name.split('/')[0]); }, ...over });
  const night = (over: Partial<CopyParts> = {}) => nightlyCopy(settings, parts(over), words => said.push(words));
  const line = async () => (await db.query(`SELECT runs, "lastOkAt" IS NOT NULL AS ok, "lastFailedAt" IS NOT NULL AS failed, "failureCode" FROM job_runs WHERE job = 'DATABASE_COPY'`))[0];

  beforeAll(async () => {
    const env = validateEnvironment({ NODE_ENV: 'test', DATABASE_URL: process.env.TEST_DATABASE_URL, CORS_ORIGINS: 'http://localhost:3000',
      WEB_ORIGIN: 'http://localhost:3000', SESSION_SECRET: randomBytes(32).toString('hex'), BFF_SHARED_SECRET: randomBytes(32).toString('hex'), SESSION_TTL_SECONDS: 3600 });
    const url = new URL(env.DATABASE_URL);
    if (!url.pathname.endsWith('_test')) throw new Error('Dedicated _test database required');
    db = await new DataSource(databaseOptions(env)).initialize(); await db.runMigrations();
    // The job's own sign-in, made exactly as the setup steps make it. A computer's test sign-in may not be allowed to make one: the copying is then tested with that sign-in, and CI, which must be able to, tests the limits.
    limited = (await db.query('SELECT rolsuper OR rolcreaterole AS can FROM pg_roles WHERE rolname = current_user'))[0].can;
    if (process.env.CI && !limited) throw new Error('CI must be able to make the job’s sign-in');
    if (limited) {
      // Twice: it is run again after a restore.
      for (let i = 0; i < 2; i++) await db.query(readFileSync(join(__dirname, '../src/backup/job-sign-in.sql'), 'utf8'));
      await db.query(`ALTER ROLE workspace_backup PASSWORD '${password}'`);
      url.username = 'workspace_backup'; url.password = password;
    } else console.warn('The job’s limited sign-in is tested in CI only: this test sign-in can’t create roles.');
    settings = copySettings({ DATABASE_URL: url.toString(), BACKUP_PUBLIC_KEYS: KEYS, BACKUP_BUCKET: 'copies-example', BACKUP_CREDENTIALS_BASE64: Buffer.from(JSON.stringify({ type: 'service_account', client_email: 'copier@example.test', private_key: '-----BEGIN PRIVATE KEY-----\nfictional\n-----END PRIVATE KEY-----\n' })).toString('base64') });
    real = (await runTool('pg_dump', ['--version'], { PATH, SystemRoot: process.env.SystemRoot })).ok && (await runTool('pg_restore', ['--version'], { PATH, SystemRoot: process.env.SystemRoot })).ok;
    if (process.env.CI && !real) throw new Error('CI must have pg_dump and pg_restore');
    if (!real) console.warn('SKIPPED here: copying with the real tools. pg_dump can’t run on this computer; CI runs these tests.');
    userId = (await db.query(`INSERT INTO users (email, "passwordHash", "firstName", "lastName", role) VALUES ('copied-97@example.test', 'fictional', 'Copied', 'Person', 'IT_SPECIALIST') RETURNING id`))[0].id;
    await db.query(`INSERT INTO staff_sessions (sid, sess, expire) VALUES ('session-97-left-out', '{}', now() + interval '1 hour')`);
  }, 60000);
  beforeEach(async () => { sent = []; said = []; await db.query(`DELETE FROM job_runs WHERE job = 'DATABASE_COPY'`); });
  afterAll(async () => {
    await rm(kept, { force: true });
    if (!db?.isInitialized) return;
    await db.query(`DELETE FROM staff_sessions WHERE sid = 'session-97-left-out'`); await db.query('DELETE FROM users WHERE id = $1', [userId]);
    await db.query(`DELETE FROM job_runs WHERE job = 'DATABASE_COPY'`);
    if (limited) { await db.query('DROP OWNED BY workspace_backup'); await db.query('DROP ROLE workspace_backup'); }
    await db.destroy();
  });

  it('copies everything but the sign-in sessions with its own limited sign-in, and records the run', async () => {
    if (!real) return;
    await expect(night()).resolves.toBe(true);
    expect([sent, await line()]).toEqual([['nightly', 'monthly'], { runs: 1, ok: true, failed: false, failureCode: null }]);
    let script = '';
    expect((await runTool('pg_restore', ['--file=-', kept], { PATH, SystemRoot: process.env.SystemRoot }, async output => { script = await text(output); })).ok).toBe(true);
    expect(script).toContain('copied-97@example.test'); expect(script).not.toContain('session-97-left-out');
    expect(script).toContain('CREATE TABLE public.staff_sessions'); expect(script).toContain('CREATE TABLE public.migrations');
    expect(said.join()).not.toContain('example.test');
    // The same month: only the nightly copy.
    await expect(night()).resolves.toBe(true); expect(sent).toEqual(['nightly', 'monthly', 'nightly']);
  }, 60000);
  it('records why it failed and ends with an error, so Render emails', async () => {
    if (!real) return;
    await expect(night({ add: () => Promise.reject(Object.assign(new Error(), { code: 403 })) })).resolves.toBe(false);
    expect(await line()).toEqual({ runs: 1, ok: false, failed: true, failureCode: 'DB_COPY_REFUSED' });
  }, 60000);
  // With tools that only pretend, so every computer checks what is recorded.
  describe('what it records', () => {
    const STAFF = 'COPY public.users (id) FROM stdin;\n1\n\\.\n';
    const pretend = (fail?: string, script = STAFF): RunTool => async (command, args, _env, onOutput) => {
      if (command === 'pg_dump') await writeFile(args.find(arg => arg.startsWith('--file='))!.slice(7), 'unlocked');
      if (command === 'age') await writeFile(args[args.indexOf('--output') + 1], 'locked');
      if (onOutput) await onOutput(Readable.from([script]));
      return { ok: command !== fail, said: '' };
    };
    const refuse = (where: string): CopyParts['add'] => async (_file, name) => { if (name.startsWith(where)) throw Object.assign(new Error(), { code: 503 }); sent.push(name.split('/')[0]); };
    it.each<[string, Partial<CopyParts>, Partial<CopySettings>]>([
      ['DB_COPY_FAILED', { run: pretend('pg_dump') }, {}], ['DB_COPY_EMPTY', { run: pretend(undefined, '') }, {}],
      ['DB_COPY_UNLOCKED', { run: pretend() }, { publicKeys: null }], ['DB_COPY_REFUSED', { run: pretend(), add: refuse('nightly/') }, {}],
    ])('records %s, sends nothing, and works again the next night', async (failureCode, over, keys) => {
      await expect(nightlyCopy({ ...settings, ...keys }, parts(over), words => said.push(words))).resolves.toBe(false);
      expect([sent, await line()]).toEqual([[], { runs: 1, ok: false, failed: true, failureCode }]);
      await expect(night({ run: pretend() })).resolves.toBe(true);
      expect(await line()).toMatchObject({ runs: 2, ok: true });
    });
    it('tries the month’s copy again the next night when only that one was refused', async () => {
      await expect(night({ run: pretend(), add: refuse('monthly/') })).resolves.toBe(false);
      expect([sent, await line()]).toEqual([['nightly'], { runs: 1, ok: false, failed: true, failureCode: 'DB_COPY_REFUSED' }]);
      await expect(night({ run: pretend() })).resolves.toBe(true);
      expect(sent).toEqual(['nightly', 'nightly', 'monthly']);
    });
  });
  it('gives up on a table a deploy is changing instead of holding it up', async () => {
    if (!real) return;
    const deploy = db.createQueryRunner(); await deploy.connect(); await deploy.startTransaction();
    try {
      await deploy.query('LOCK TABLE claims IN ACCESS EXCLUSIVE MODE');
      const quick: RunTool = (command, args, env, onOutput) => run(command, args.map(arg => arg.startsWith('--lock-wait') ? '--lock-wait-timeout=500' : arg), env, onOutput);
      await expect(night({ run: quick })).resolves.toBe(false);
    } finally { await deploy.rollbackTransaction(); await deploy.release(); }
    expect((await line()).failureCode).toBe('DB_COPY_FAILED'); expect(said.join()).toContain('A table was being changed');
  }, 60000);
  it('can read tables that later versions add', async () => {
    if (!limited) return;
    await db.query('CREATE TABLE zz_later_97 (id integer GENERATED ALWAYS AS IDENTITY)');
    try {
      const may = `SELECT has_table_privilege('workspace_backup', 'zz_later_97', 'SELECT') AS read, has_sequence_privilege('workspace_backup', 'zz_later_97_id_seq', 'SELECT') AS counter, has_table_privilege('workspace_backup', 'zz_later_97', 'INSERT') AS write`;
      expect(await db.query(may)).toEqual([{ read: true, counter: true, write: false }]);
    } finally { await db.query('DROP TABLE zz_later_97'); }
  });
  it('can’t change anything but the job lines of System health', async () => {
    if (!limited) return;
    const own = await new DataSource({ type: 'postgres', host: settings.database.host, port: Number(settings.database.port), username: 'workspace_backup', password, database: settings.database.name }).initialize();
    try { for (const sql of [`UPDATE users SET role = 'SYSTEM_ADMIN'`, 'DELETE FROM job_runs', 'CREATE TABLE extra (id integer)', 'TRUNCATE claims CASCADE']) await expect(own.query(sql)).rejects.toMatchObject({ code: '42501' }); }
    finally { await own.destroy(); }
  });
  it('says so when it can’t reach the database, or can’t write its line', async () => {
    const wrong = { ...settings, database: { ...settings.database, password: 'wrong' } };
    await expect(nightlyCopy(wrong, parts(), words => said.push(words))).resolves.toBe(false);
    expect(said).toEqual(['The job can’t reach the database, or can’t read its own line there. Nothing was copied.']);
    if (!limited || !real) return;
    await db.query('REVOKE INSERT, UPDATE ON job_runs FROM workspace_backup');
    try { await expect(night()).resolves.toBe(false); } finally { await db.query('GRANT INSERT, UPDATE ON job_runs TO workspace_backup'); }
    expect(said.at(-1)).toBe('The job couldn’t write its line on System health.');
  }, 60000);
});
