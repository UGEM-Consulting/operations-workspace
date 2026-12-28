import { existsSync } from 'node:fs';
import { readFile } from 'node:fs/promises';
import { dirname } from 'node:path';
import { Readable } from 'node:stream';
import { copySettings, toolEnvironment } from '../src/backup/copy-settings';
import { copyDatabase, copyNames, hasStaffAccounts, hintFor, type RunTool, runTool } from '../src/backup/database-copy';

const KEY_A = `age1${'q'.repeat(58)}`, KEY_B = `age1${'p'.repeat(58)}`;
const google = (key: object) => Buffer.from(JSON.stringify(key)).toString('base64');
const ENV = { DATABASE_URL: 'postgresql://copier:p%40ss@dpg-fictional-a/operations', BACKUP_PUBLIC_KEYS: `${KEY_A}, ${KEY_B}`, BACKUP_BUCKET: 'copies-example',
  BACKUP_CREDENTIALS_BASE64: google({ type: 'service_account', client_email: 'copier@example.test', private_key: '-----BEGIN PRIVATE KEY-----\nfictional\n-----END PRIVATE KEY-----\n' }) };
const NOW = new Date('2026-12-28T08:04:00Z'), YESTERDAY = new Date('2026-12-27T08:04:00Z');
const STAFF = 'COPY public.users (id, email) FROM stdin;\n1\tone@example.test\n\\.\n';

describe('the nightly copy’s settings (section 97)', () => {
  it('takes the database address apart, so its password is never on a command line', () => {
    const settings = copySettings(ENV);
    expect(settings).toMatchObject({ database: { host: 'dpg-fictional-a', port: '5432', user: 'copier', password: 'p@ss', name: 'operations', ssl: false }, publicKeys: [KEY_A, KEY_B], bucket: 'copies-example' });
    expect(toolEnvironment(settings, { PATH: '/bin', BACKUP_CREDENTIALS_BASE64: 'x' })).toEqual({ PATH: '/bin', SystemRoot: undefined, PGHOST: 'dpg-fictional-a', PGPORT: '5432', PGUSER: 'copier', PGPASSWORD: 'p@ss', PGDATABASE: 'operations', PGCONNECT_TIMEOUT: '30', PGSSLMODE: 'prefer' });
  });
  it('checks the certificate of a database outside Render’s network, and refuses one without it', () => {
    const DATABASE_URL = 'postgresql://copier:x@db.example.test/operations';
    expect(() => copySettings({ ...ENV, DATABASE_URL })).toThrow('DATABASE_SSL=true');
    expect(toolEnvironment(copySettings({ ...ENV, DATABASE_URL, DATABASE_SSL: 'true' }))).toMatchObject({ PGSSLMODE: 'verify-full', PGSSLROOTCERT: 'system' });
    expect(() => copySettings({ ...ENV, DATABASE_URL: `${ENV.DATABASE_URL}?sslmode=disable` })).toThrow('Remove ssl');
  });
  it.each([['DATABASE_URL', ''], ['DATABASE_URL', 'not an address with s3cret'], ['BACKUP_BUCKET', ' '], ['BACKUP_CREDENTIALS_BASE64', 's3cret'], ['BACKUP_CREDENTIALS_BASE64', google({ client_email: 's3cret' })]])('names a wrong %s and never shows it', (name, value) => {
    let words = '';
    try { copySettings({ ...ENV, [name]: value }); } catch (error) { words = (error as Error).message; }
    expect(words).toContain(name); expect(words).not.toContain('s3cret');
  });
  it.each(['', KEY_A, `${KEY_A},${KEY_A}`, `${KEY_A},${KEY_B},${KEY_B}`, `${KEY_A},AGE-SECRET-KEY-1ABC`])('needs two different public keys (%#)', keys => {
    expect(copySettings({ ...ENV, BACKUP_PUBLIC_KEYS: keys }).publicKeys).toBeNull();
  });
});

describe('the nightly copy (section 97)', () => {
  let calls: { command: string; args: string[]; env: NodeJS.ProcessEnv }[], sent: string[], folder: string;
  /** Tools that work, except the ones named. */
  const tools = (fail: Record<string, string> = {}, script = STAFF): RunTool => async (command, args, env, onOutput) => {
    calls.push({ command, args, env });
    if (command === 'pg_dump') folder = dirname(args.find(arg => arg.startsWith('--file='))!.slice(7));
    if (onOutput) await onOutput(Readable.from([script]));
    return command in fail ? { ok: false, said: fail[command] } : { ok: true, said: '' };
  };
  const copy = (run: RunTool, lastOkAt: Date | null = YESTERDAY, keys = ENV.BACKUP_PUBLIC_KEYS, add = async (_file: string, name: string) => { sent.push(name); }) =>
    copyDatabase(copySettings({ ...ENV, BACKUP_PUBLIC_KEYS: keys }), lastOkAt, { run, add, now: () => NOW });
  beforeEach(() => { calls = []; sent = []; folder = ''; });

  it('copies, reads back, locks for both people, then sends', async () => {
    await expect(copy(tools())).resolves.toEqual(['nightly/2026-12-28-0304-eastern.dump.age']);
    expect(calls.map(call => call.command)).toEqual(['pg_dump', 'pg_restore', 'age']);
    expect(calls[0].args.filter(arg => arg.startsWith('--exclude'))).toEqual(['staff', 'applicant', 'driver'].map(who => `--exclude-table-data=public.${who}_sessions`));
    expect(calls[2].args.filter((_, i, all) => all[i - 1] === '--recipient')).toEqual([KEY_A, KEY_B]);
    // Only the copying needs the database; no tool sees its password as an argument, or the Google key at all.
    expect(calls.map(call => call.env.PGPASSWORD)).toEqual(['p@ss', undefined, undefined]);
    expect(JSON.stringify(calls.map(call => call.args))).not.toContain('p@ss');
    expect(JSON.stringify(calls)).not.toContain('BACKUP_CREDENTIALS');
    expect(existsSync(folder)).toBe(false);
  });
  it.each([
    ['the database can’t be copied', { pg_dump: 'aborting because of server version mismatch' }, STAFF, 'DB_COPY_FAILED', ['pg_dump']],
    ['the copy can’t be read back', { pg_restore: 'corrupt' }, STAFF, 'DB_COPY_EMPTY', ['pg_dump', 'pg_restore']],
    ['it has no staff accounts', {}, 'COPY public.users (id, email) FROM stdin;\n\\.\n', 'DB_COPY_EMPTY', ['pg_dump', 'pg_restore']],
    ['it can’t be locked', { age: 'bad recipient' }, STAFF, 'DB_COPY_UNLOCKED', ['pg_dump', 'pg_restore', 'age']],
  ])('sends nothing and leaves nothing behind when %s', async (_, fail, script, code, ran) => {
    await expect(copy(tools(fail as Record<string, string>, script))).rejects.toMatchObject({ code });
    expect(calls.map(call => call.command)).toEqual(ran); expect(sent).toEqual([]); expect(existsSync(folder)).toBe(false);
  });
  it('copies nothing without two different public keys', async () => {
    await expect(copy(tools(), YESTERDAY, KEY_A)).rejects.toMatchObject({ code: 'DB_COPY_UNLOCKED' });
    expect(calls).toEqual([]);
  });
  it('says Google refused it, with the answer’s number only', async () => {
    const refused = Object.assign(new Error('copier@example.test may not write'), { code: 403 });
    const failure = await copy(tools(), YESTERDAY, undefined, () => Promise.reject(refused)).catch((error: unknown) => error);
    expect(failure).toMatchObject({ code: 'DB_COPY_REFUSED', hint: 'Its answer was 403.' });
    expect(existsSync(folder)).toBe(false);
  });
  it('keeps the first good copy of each month in New York as that month’s', () => {
    const at = (iso: string) => new Date(iso);
    expect(copyNames(at('2027-01-01T08:04:00Z'), at('2026-12-31T08:04:00Z'))).toEqual(['nightly/2027-01-01-0304-eastern.dump.age', 'monthly/2027-01-01-0304-eastern.dump.age']);
    expect(copyNames(at('2027-01-02T08:04:00Z'), at('2027-01-01T08:04:00Z'))).toHaveLength(1);
    // The 1st failed, so the 2nd is the month's. 4 AM in London on the 1st is still the 31st in New York.
    expect(copyNames(at('2027-01-02T08:04:00Z'), at('2026-12-31T08:04:00Z'))).toHaveLength(2);
    expect(copyNames(at('2027-01-01T04:00:00Z'), at('2026-12-30T08:04:00Z'))).toEqual(['nightly/2026-12-31-2300-eastern.dump.age']);
    expect(copyNames(NOW, null)).toHaveLength(2);
  });
  it('isn’t fooled by a record whose text looks like the staff table', async () => {
    const note = 'COPY public.notes (text) FROM stdin;\nCOPY public.users (id) FROM stdin;\n1\tone\n\\.\n';
    await expect(hasStaffAccounts(Readable.from([note]))).resolves.toBe(false);
    await expect(hasStaffAccounts(Readable.from([note + STAFF]))).resolves.toBe(true);
  });
  it('sorts what a tool says into fixed advice and never repeats it', () => {
    expect(hintFor('pg_dump: error: permission denied for table driver_tests')).toMatch(/grants/);
    expect(hintFor('something about one@example.test')).toBeUndefined();
  });
  it('says a missing tool is missing', async () => {
    const { ok, said } = await runTool('no-such-tool-97', [], { PATH: process.env.PATH });
    expect([ok, hintFor(said)]).toEqual([false, 'A tool is missing from the job’s image, or may not run there.']);
  });
  it('is built into an image with every tool it runs', async () => {
    const image = await readFile(`${__dirname}/../backup.Dockerfile`, 'utf8');
    expect(image).toMatch(/postgresql-client-\$\{PG_MAJOR\}/); expect(image).toMatch(/ age /); expect(image).toContain('dist/backup/database-copy.js');
  });
});
