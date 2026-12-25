import { randomUUID } from 'node:crypto';
import { Logger } from '@nestjs/common';
import { DataSource } from 'typeorm';
import { databaseOptions } from '../src/database/options';
import { trackJob } from '../src/modules/health/job-runs';
import { LEFTOVER_SCAN_AGE_MS, MAX_WITHOUT_ROW, NO_ROW_AGE_MS, ScanSweeper } from '../src/modules/safety/scan-sweeper';
import { clearTables } from './clear-tables';

const integration = process.env.TEST_DATABASE_URL ? describe : describe.skip;
const HOUR = 3600_000, DAY = 24 * HOUR;
type File = { key: string; storedAt: Date };

// REL-2 (the full review, Dec 24, 2026): on an empty, older or wrong database every real file has no row. Fictional data only.
integration('Clearing leftover files (disposable PostgreSQL)', () => {
  let db: DataSource, driverId: string;
  const files = new Map<string, File>(), removed: string[] = [];
  const storage = { enabled: true, list: async (prefix: string) => [...files.values()].filter(file => file.key.startsWith(prefix)),
    remove: async (key: string) => { files.delete(key); removed.push(key); } };
  const store = (key: string, ageMs: number) => { files.set(key, { key, storedAt: new Date(Date.now() - ageMs) }); return key; };
  const scanKey = (id: string) => `drivers/${driverId}/documents/license/${id}.pdf`;
  /** A scan with its row: a verified one, kept even once replaced (one driver has many), or one replaced before anyone verified it, whose file may go. */
  async function scan(ageMs: number, unverified = false) {
    const id = randomUUID();
    await db.query(`INSERT INTO driver_documents (id, "driverId", kind, "pageCount", sha256, "byteSize", "createdAt", "replacedAt", "verifiedAt") VALUES ($1, $2, 'LICENSE', 1, repeat('a', 64), 100, now() - interval '30 days', now(), CASE WHEN $3 THEN NULL ELSE now() END)`, [id, driverId, unverified]);
    return store(scanKey(id), ageMs);
  }
  /** Files from every kind of folder, as a real bucket holds them. */
  const realFiles = (count: number, ageMs = 90 * DAY) => Array.from({ length: count }, (_, i) => store([() => scanKey(randomUUID()), () => `claims/${randomUUID()}/photos/${randomUUID()}.jpg`,
    () => `company-documents/mcs/${randomUUID()}/w9/${randomUUID()}.pdf`, () => `units/${randomUUID()}/registration/${randomUUID()}.pdf`][i % 4](), ageMs));
  /** One run as the timer makes it, with what System health then reads. */
  async function run() {
    removed.length = 0;
    const count = await trackJob(db, 'SCAN_SWEEPER', () => new ScanSweeper(db, storage as never).sweep());
    const [job] = await db.query(`SELECT "failureCode", "lastFailedAt" IS NOT NULL AND ("lastOkAt" IS NULL OR "lastFailedAt" > "lastOkAt") AS failing FROM job_runs WHERE job = 'SCAN_SWEEPER'`);
    return { count, failing: job.failing as boolean, code: job.failing ? job.failureCode as string : null };
  }
  const STOPPED = { count: 0, failing: true, code: 'FILES_WITHOUT_RECORDS' };

  beforeAll(async () => {
    const url = process.env.TEST_DATABASE_URL!;
    if (!new URL(url).pathname.endsWith('_test')) throw new Error('Dedicated _test database required');
    db = await new DataSource(databaseOptions({ DATABASE_URL: url } as never)).initialize(); await db.runMigrations();
  }, 60000);
  beforeEach(async () => {
    files.clear(); removed.length = 0;
    jest.restoreAllMocks();
    await clearTables(db, 'TRUNCATE drivers CASCADE');
    await db.query(`DELETE FROM job_runs WHERE job = 'SCAN_SWEEPER'`);
    [{ id: driverId }] = await db.query(`INSERT INTO drivers ("firstName", "lastName", phone, "phoneKey", "driverType") VALUES ('Casey', 'Example', '202 555 0133', '2025550133', 'COMPANY') RETURNING id`);
  });
  afterAll(async () => { if (db?.isInitialized) { await clearTables(db, 'TRUNCATE drivers CASCADE'); await db.query(`DELETE FROM job_runs WHERE job = 'SCAN_SWEEPER'`); await db.destroy(); } });

  it.each([1, 18, 600])('removes nothing on an empty database holding none of %i stored files, and says so in System health', async count => {
    realFiles(count);
    const logged = jest.spyOn(Logger.prototype, 'error').mockImplementation(() => undefined);
    expect(await run()).toEqual(STOPPED);
    expect([files.size, removed]).toEqual([count, []]);
    // The log has counts only: a file's key names a driver.
    expect(logged).toHaveBeenCalledTimes(1);
    expect(String(logged.mock.calls[0][0])).toContain(`${count} stored files have no record in this database, 0 have one`);
    expect(String(logged.mock.calls[0][0])).not.toMatch(/[0-9a-f]{8}-/);
  });

  it('removes nothing on an empty database whose files are all recent, and shows it the next day, not after two weeks', async () => {
    realFiles(5, 25 * HOUR);
    expect(await run()).toEqual(STOPPED);
  });

  it('removes nothing, not even a replaced scan, on an older database that lost more files’ records than an upload ever leaves', async () => {
    for (let i = 0; i < 30; i++) await scan(60 * DAY);
    await scan(60 * DAY, true);
    realFiles(MAX_WITHOUT_ROW + 1, 3 * DAY);
    const before = files.size;
    expect(await run()).toEqual(STOPPED);
    expect(files.size).toBe(before);
  });

  it('removes nothing when more files have no record than have one, however few there are, and works when as many do', async () => {
    for (let i = 0; i < 3; i++) await scan(60 * DAY);
    const lost = realFiles(4);
    expect(await run()).toEqual(STOPPED);
    files.delete(lost[0]);
    expect(await run()).toEqual({ count: 3, failing: false, code: null });
  });

  it('keeps the few files stored since an older backup for two weeks, too few to stop the clean-up', async () => {
    for (let i = 0; i < 10; i++) await scan(60 * DAY);
    const lost = realFiles(4, NO_ROW_AGE_MS - HOUR);
    const warned = jest.spyOn(Logger.prototype, 'warn').mockImplementation(() => undefined);
    expect(await run()).toEqual({ count: 0, failing: false, code: null });
    expect(lost.every(key => files.has(key))).toBe(true);
    // They show in the log while they wait, by folder and never by key.
    expect(String(warned.mock.calls[0][0])).toContain('Stored files with no record in this database: 4 (drivers/ 1, units/ 1, company-documents/mcs/ 1, claims/ 1)');
    expect(String(warned.mock.calls[0][0])).not.toMatch(/[0-9a-f]{8}-/);
  });

  it('clears a few real leftovers: a replaced scan after a day, a file no row names after two weeks, never a recorded one', async () => {
    const current = [await scan(60 * DAY), await scan(60 * DAY), await scan(60 * DAY)];
    const replaced = await scan(LEFTOVER_SCAN_AGE_MS + HOUR, true), justReplaced = await scan(LEFTOVER_SCAN_AGE_MS - HOUR, true);
    const [orphan] = realFiles(1, NO_ROW_AGE_MS + HOUR), [recent] = realFiles(1, 2 * DAY), signed = store(`drivers/${driverId}/signed/background-disclosure-v1.pdf`, 90 * DAY);
    expect(await run()).toEqual({ count: 2, failing: false, code: null });
    expect([...removed].sort()).toEqual([orphan, replaced].sort());
    expect([...current, justReplaced, recent, signed].every(key => files.has(key))).toBe(true);
  });

  it('counts exactly 20 files without a record as a clean-up and 21 as a wrong database', async () => {
    for (let i = 0; i < 25; i++) await scan(60 * DAY);
    realFiles(MAX_WITHOUT_ROW);
    expect((await run()).count).toBe(MAX_WITHOUT_ROW);
    realFiles(MAX_WITHOUT_ROW + 1);
    expect(await run()).toEqual(STOPPED);
    // Once the right database is back (here: the files have records again), the next run works and System health stops showing it.
    for (const key of [...files.keys()].filter(key => !key.startsWith(`drivers/${driverId}/`))) files.delete(key);
    for (const key of [...files.keys()]) await db.query(`INSERT INTO driver_documents (id, "driverId", kind, "pageCount", sha256, "byteSize", "createdAt", "replacedAt") VALUES ($1, $2, 'LICENSE', 1, repeat('a', 64), 100, now(), now()) ON CONFLICT DO NOTHING`, [key.slice(-40, -4), driverId]);
    expect(await run()).toMatchObject({ failing: false });
  });

  it('removes nothing when a folder can’t be read, even leftovers of the folders before it', async () => {
    await scan(60 * DAY); await scan(60 * DAY); await scan(60 * DAY, true);
    const list = storage.list;
    jest.spyOn(storage, 'list').mockImplementation(async prefix => { if (prefix === 'truck-owners/') throw new Error('storage'); return list(prefix); });
    jest.spyOn(Logger.prototype, 'error').mockImplementation(() => undefined);
    expect(await run()).toEqual({ count: 0, failing: true, code: 'FAILED' });
    expect(removed).toEqual([]);
  });
});
