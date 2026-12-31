import { randomBytes, randomUUID } from 'node:crypto';
import { existsSync, mkdtempSync, readdirSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { INestApplication } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { Test } from '@nestjs/testing';
import { TypeOrmModule } from '@nestjs/typeorm';
import { PDFDocument } from 'pdf-lib';
import request from 'supertest';
import { DataSource } from 'typeorm';
import { configureApp } from '../src/common/configure-app';
import { validateEnvironment } from '../src/config/environment';
import { databaseOptions } from '../src/database/options';
import { attemptKey } from '../src/modules/auth/attempts';
import { AuthModule } from '../src/modules/auth/auth.module';
import { hashPassword } from '../src/modules/auth/password';
import { installSessions } from '../src/modules/auth/session';
import { LoadRecoveryModule } from '../src/modules/load-recovery/load-recovery.module';
import { ScanSweeper } from '../src/modules/safety/scan-sweeper';
import { StorageService } from '../src/modules/storage/storage.service';
import { Role, User, UserStatus } from '../src/modules/users/user.entity';
import { clearTables } from './clear-tables';
import { jpeg } from './documents.fixtures';
import { completeMfa, enrolForTest } from './mfa-helpers';
import { latestApplied, migrationNames, newestMigration, undoTo } from './migrations';
type Key = 'riley' | 'robin' | 'gm' | 'admin' | 'emergency' | 'manager' | 'safety' | 'lead' | 'claims';
type Row = Record<string, unknown>;
const integration = process.env.TEST_DATABASE_URL ? describe : describe.skip;
const DAY = 24 * 3600_000;

// Section 98 slice 6. Fictional people, companies and numbers only.
integration('Receipts of a load recovery (disposable PostgreSQL)', () => {
  let app: INestApplication, db: DataSource, closeSessions: () => Promise<void>, headers: Record<string, string>, mcId: string, pdf: string;
  const folder = mkdtempSync(join(tmpdir(), 'receipts-')), password = randomBytes(24).toString('base64url'), agents = {} as Record<Key, ReturnType<typeof request.agent>>, users = {} as Record<Key, User>;
  const PEOPLE: Record<Key, [Role, string]> = { riley: [Role.RECOVERY_MANAGER, 'Riley Stone'], robin: [Role.RECOVERY_MANAGER, 'Robin Vale'], gm: [Role.GENERAL_MANAGER, 'Gale Marsh'], admin: [Role.SYSTEM_ADMIN, 'Alex Reed'], emergency: [Role.SYSTEM_ADMIN, 'Emery Spare'],
    manager: [Role.DISPATCHER_MANAGER, 'Avery Quinn'], safety: [Role.SAFETY_MANAGER, 'Morgan Hale'], lead: [Role.TEAM_LEAD, 'Lee Ford'], claims: [Role.INSURANCE_CLAIMS_MANAGER, 'Drew Sutton'] };
  const send = async (path: string, body: Row, status = 200, key: Key = 'riley', method: 'post' | 'patch' = 'post') => { const answer = await agents[key][method](`/api/load-recoveries${path}`).set(headers).send(body); expect({ status: answer.status, message: answer.status === status ? null : answer.body.message }).toEqual({ status, message: null }); return answer.body; };
  const get = async (id: string, key: Key = 'riley') => (await agents[key].get(`/api/load-recoveries/${id}`).set(headers).expect(200)).body;
  const open = (id: string, receipt: string, how: 'file' | 'download', status = 200, key: Key = 'riley') => agents[key].get(`/api/load-recoveries/${id}/receipts/${receipt}/${how}`).set(headers).expect(status);
  const version = async (id: string) => (await get(id)).recovery.version as number;
  const edit = async (id: string, costs: Row[]) => send(`/${id}/amounts`, { version: await version(id), price: '5000', wholeMiles: '1000', milesDriven: '500', drivers: [], costs, choices: [], broker: { answer: 'NOT_ASKED' } }, 200, 'riley', 'patch');
  const TOW = { kind: 'TOW', amount: '600', who: 'FIRST' }, OTHER = { kind: 'OTHER', name: 'Fictional forklift', amount: '90', who: 'FIRST' };
  /** A recovery being found a driver, with a tow and an Other cost. */
  async function made() {
    const { id } = await send('', { driverName: 'Sam Rivera', truckNumber: '112', truckType: 'SEMI', mcId, problem: 'TRUCK', loadNumber: '448812', stoppedAt: 'Lincoln, NE', origin: 'Denver, CO', deliversTo: 'Chicago, IL' }, 201);
    await edit(id, [TOW, OTHER]);
    const [tow, other] = (await get(id)).money.costs;
    return { id: id as string, tow: tow.id as string, other: other.id as string };
  }
  const add = (id: string, cost: string, status = 200, body: Row = { file: pdf }, key: Key = 'riley') => send(`/${id}/costs/${cost}/receipts`, body, status, key);
  const items = async (id: string, key: Key = 'riley') => (await get(id, key)).receipts.items as (Row & { id: string })[];
  const file = (id: string, receipt: string) => join(folder, 'load-recoveries', id, 'receipts', `${receipt}.pdf`);
  const stored = (id: string) => existsSync(join(folder, 'load-recoveries', id, 'receipts')) ? readdirSync(join(folder, 'load-recoveries', id, 'receipts')).length : 0;
  const approve = async (id: string, key: Key = 'riley') => send(`/${id}/approve`, { version: await version(id) }, 200, key);
  /** Its load wasn't delivered, so the amounts can be approved: the company gets what the broker still pays. */
  async function settled(id: string) {
    await send(`/${id}/not-delivered`, { version: await version(id), reason: 'The broker cancelled it.' });
    const page = await get(id);
    await send(`/${id}/amounts`, { version: page.recovery.version, price: '5000', wholeMiles: '1000', milesDriven: '500', drivers: [], costs: page.money.costs.map((cost: Row) => ({ id: cost.id, kind: cost.kind, name: cost.name, amount: String(Number(cost.amountCents) / 100), who: cost.who, reason: cost.reason })),
      choices: [{ about: 'NOBODY_DROVE', who: 'COMPANY', reason: 'Company keeps it' }], broker: { answer: 'NOT_ASKED' } }, 200, 'riley', 'patch');
  }

  const uses = async (what: string, key: Key) => (await db.query('SELECT attempts FROM login_attempts WHERE key = $1', [attemptKey('applicant', `${what}:${users[key].id}`)]))[0]?.attempts ?? 0;
  const limit = (what: string, key: Key, attempts: number) => db.query(`INSERT INTO login_attempts (key, attempts, "expiresAt") VALUES ($1, $2, now() + interval '1 hour') ON CONFLICT (key) DO UPDATE SET attempts = $2`, [attemptKey('applicant', `${what}:${users[key].id}`), attempts]);

  beforeAll(async () => {
    const env = validateEnvironment({ NODE_ENV: 'test', DATABASE_URL: process.env.TEST_DATABASE_URL ?? 'postgresql://localhost/operations_m2_test', CORS_ORIGINS: 'http://localhost:3000', WEB_ORIGIN: 'http://localhost:3000',
      SESSION_SECRET: randomBytes(32).toString('hex'), BFF_SHARED_SECRET: randomBytes(32).toString('hex'), SESSION_TTL_SECONDS: 3600, MFA_ENCRYPTION_KEY: randomBytes(32).toString('base64'), STORAGE_DRIVER: 'local', STORAGE_LOCAL_DIR: folder });
    headers = { 'x-workspace-key': env.BFF_SHARED_SECRET, origin: env.WEB_ORIGIN, 'x-csrf-protection': '1' };
    if (!new URL(env.DATABASE_URL).pathname.endsWith('_test')) throw new Error('Dedicated _test database required');
    db = await new DataSource(databaseOptions(env)).initialize(); await db.runMigrations();
    const module = await Test.createTestingModule({ imports: [ConfigModule.forRoot({ isGlobal: true, ignoreEnvFile: true, load: [() => env] }), TypeOrmModule.forRoot(databaseOptions(env)), AuthModule, LoadRecoveryModule] }).compile();
    app = module.createNestApplication(); closeSessions = installSessions(app, env); configureApp(app, env.CORS_ORIGINS); await app.init();
    await clearTables(db, 'TRUNCATE users, staff_sessions, login_attempts, staff_mfa, mcs, load_recoveries CASCADE');
    const passwordHash = await hashPassword(password);
    for (const key of Object.keys(PEOPLE) as Key[]) {
      const [role, name] = PEOPLE[key], [firstName, lastName] = name.split(' ');
      users[key] = await db.getRepository(User).save({ firstName, lastName, email: `lrr.${key}@example.test`, role, status: UserStatus.ACTIVE, emergency: key === 'emergency', passwordHash });
      const secret = await enrolForTest(db, env.MFA_ENCRYPTION_KEY!, users[key].id);
      agents[key] = request.agent(app.getHttpServer());
      await agents[key].post('/api/auth/login').set(headers).send({ email: users[key].email, password }).expect(200);
      expect((await completeMfa(agents[key], headers, db, users[key].id, secret)).status).toBe(200);
    }
    [{ id: mcId }] = await db.query(`INSERT INTO mcs (name, "nameKey") VALUES ('Northwind Freight', 'northwind freight') RETURNING id`);
    const paper = await PDFDocument.create(); paper.addPage([300, 300]); paper.addPage([300, 300]); pdf = Buffer.from(await paper.save()).toString('base64');
  }, 60000);
  afterEach(() => { jest.restoreAllMocks(); });
  afterAll(async () => {
    if (closeSessions) await closeSessions(); if (app) await app.close();
    if (db?.isInitialized) { await clearTables(db, 'TRUNCATE load_recoveries, mcs, users CASCADE'); await db.destroy(); }
    rmSync(folder, { recursive: true, force: true });
  });

  it('adds a PDF or photos to a saved cost, numbered for each kind of cost, in its own folder, and moves the version', async () => {
    const { id, tow, other } = await made(), was = await version(id);
    expect(await add(id, tow)).toEqual({ id, version: was + 1 });
    await add(id, tow, 200, { pages: [jpeg().toString('base64'), jpeg().toString('base64')] }); await add(id, other, 200, { file: pdf }, 'gm');
    const page = await get(id);
    expect(page.receipts).toMatchObject({ most: 5, storage: true, takes: true });
    expect(page.receipts.items.map((one: Row) => [one.costId, one.cost, one.number, one.pages, one.by, one.clearedAt, one.someoneElse])).toEqual([[tow, 'TOW', 1, 2, 'Riley Stone', null, false], [tow, 'TOW', 2, 2, 'Riley Stone', null, false], [other, 'OTHER', 1, 2, 'Gale Marsh', null, false]]);
    // The history names the kind of cost, never an Other cost's name.
    expect(page.events.slice(0, 2).map((event: Row) => [event.kind, event.by, event.body, (event.metadata as Row).cost, (event.metadata as Row).number])).toEqual([['RECEIPT_ADDED', 'Gale Marsh', null, 'OTHER', 1], ['RECEIPT_ADDED', 'Riley Stone', null, 'TOW', 2]]);
    expect(JSON.stringify(page.events)).not.toContain('forklift'); expect(stored(id)).toBe(3);
    const photos = readFileSync(file(id, page.receipts.items[1].id)); expect(photos.subarray(0, 5).toString()).toBe('%PDF-'); expect(photos.includes('Exif')).toBe(false);
  });

  it('takes a receipt larger than the usual request', async () => {
    const { id, tow } = await made(), large = await PDFDocument.create(); large.addPage(); await large.attach(randomBytes(400_000), 'fictional.bin');
    await add(id, tow, 200, { file: Buffer.from(await large.save()).toString('base64') });
  });

  it('opens and downloads it, records who did, and never names an Other cost', async () => {
    const { id, tow, other } = await made(); await add(id, tow); await add(id, other); const [first, second] = await items(id);
    const seen = await open(id, first.id, 'file'), saved = await open(id, second.id, 'download', 200, 'gm');
    expect([seen.headers['content-type'], seen.headers['content-disposition'], seen.headers['cache-control'], seen.headers['x-content-type-options']]).toEqual(['application/pdf', 'inline; filename="tow-receipt-1.pdf"', 'no-store, private', 'nosniff']);
    expect(saved.headers['content-disposition']).toBe('attachment; filename="other-receipt-1.pdf"');
    expect(await db.query(`SELECT "receiptId", "actorId", how FROM load_recovery_receipt_opens WHERE "receiptId" IN ($1, $2) ORDER BY "createdAt"`, [first.id, second.id])).toEqual([{ receiptId: first.id, actorId: users.riley.id, how: 'VIEWED' }, { receiptId: second.id, actorId: users.gm.id, how: 'DOWNLOADED' }]);
    // Only through its own recovery.
    const elsewhere = await made(); await open(elsewhere.id, first.id, 'file', 404); await open(id, randomUUID(), 'file', 404);
  });

  it('keeps receipts from Dispatch, team leads, Safety, claims and the emergency administrator, in the page and by address', async () => {
    const { id, tow } = await made(); await add(id, tow); const [{ id: receipt }] = await items(id);
    for (const key of ['manager', 'safety', 'lead', 'claims', 'emergency'] as Key[]) {
      await open(id, receipt, 'file', 403, key); await open(id, receipt, 'download', 403, key); await add(id, tow, 403, { file: pdf }, key); await send(`/${id}/receipts/${receipt}/clear`, { reason: 'No' }, 403, key);
    }
    // An everyday administrator can do all of it.
    await open(id, receipt, 'file', 200, 'admin'); await add(id, tow, 200, { file: pdf }, 'admin'); const [, second] = await items(id, 'admin'); await send(`/${id}/receipts/${second.id}/clear`, { reason: 'Wrong receipt' }, 200, 'admin');
    for (const key of ['manager', 'safety'] as Key[]) { const page = await get(id, key); expect(page.receipts).toBeUndefined(); expect(JSON.stringify(page)).not.toMatch(/receipt/i); }
    expect(await db.query(`SELECT "actorId" FROM load_recovery_receipt_opens WHERE "receiptId" = $1`, [receipt])).toEqual([{ actorId: users.admin.id }]); expect(stored(id)).toBe(1);
  });

  it('refuses a sixth receipt, also when two are added at once, and has room again after one is cleared', async () => {
    const { id, tow } = await made(); for (let n = 0; n < 4; n++) await add(id, tow);
    const both = await Promise.all([1, 2].map(() => agents.riley.post(`/api/load-recoveries/${id}/costs/${tow}/receipts`).set(headers).send({ file: pdf })));
    expect(both.map(answer => answer.status).sort()).toEqual([200, 409]); expect(both.find(answer => answer.status === 409)!.body.message).toBe('This cost already has 5 receipts, the most it can have.'); expect(stored(id)).toBe(5);
    await send(`/${id}/receipts/${(await items(id))[1].id}/clear`, { reason: 'Shows a card number' });
    await add(id, tow); expect((await items(id)).map(one => [one.number, !!one.clearedAt])).toEqual([[1, false], [2, true], [3, false], [4, false], [5, false], [6, false]]);
  });

  it('refuses anything but one PDF or photos, and stores nothing', async () => {
    const { id, tow } = await made(), was = await version(id);
    for (const body of [{}, { file: pdf, pages: [jpeg().toString('base64')] }, { pages: [] }, { file: Buffer.from('not a pdf').toString('base64') }, { pages: Array(5).fill(jpeg().toString('base64')) }, { file: pdf, name: 'Fictional' }]) await add(id, tow, 400, body);
    expect([stored(id), await version(id)]).toEqual([0, was]);
  });

  it('refuses a removed cost, another recovery’s cost, and a recovery whose amounts are approved', async () => {
    const { id, tow, other } = await made(), elsewhere = await made();
    await add(id, elsewhere.tow, 409); await add(randomUUID(), tow, 404);
    await edit(id, [{ ...OTHER, id: other }]); expect((await add(id, tow, 409)).message).toContain('This cost was removed');
    await settled(id); await add(id, other); await approve(id);
    expect((await add(id, other, 409)).message).toBe('These amounts were approved. To add a receipt, choose Reopen the amounts first.'); expect((await get(id)).receipts.takes).toBe(false); expect(stored(id)).toBe(1);
  });

  it('keeps a removed cost’s receipts, to open and to clear', async () => {
    const { id, tow, other } = await made(); await add(id, tow); await edit(id, [{ ...OTHER, id: other }]);
    const [one] = await items(id); expect(one).toMatchObject({ costId: tow, cost: 'TOW', clearedAt: null }); await open(id, one.id, 'file');
    await send(`/${id}/receipts/${one.id}/clear`, { reason: 'Wrong receipt' }); expect(stored(id)).toBe(0);
  });

  it('clears one for good: the file, what is known of it and every way to open it; the history says who and why', async () => {
    const { id, tow } = await made(); await add(id, tow); const [{ id: receipt }] = await items(id), was = await version(id);
    await send(`/${id}/receipts/${receipt}/clear`, {}, 400); await send(`/${id}/receipts/${receipt}/clear`, { reason: 'SSN 219-09-9999' }, 400); expect(stored(id)).toBe(1);
    expect(await send(`/${id}/receipts/${receipt}/clear`, { reason: 'Shows a card number' }, 200, 'gm')).toEqual({ id, version: was + 1 });
    expect(stored(id)).toBe(0); await open(id, receipt, 'file', 404); await open(id, receipt, 'download', 404);
    const page = await get(id); expect(page.receipts.items).toMatchObject([{ number: 1, pages: null, clearedBy: 'Gale Marsh' }]);
    expect(page.events[0]).toMatchObject({ kind: 'RECEIPT_CLEARED', by: 'Gale Marsh', body: 'Shows a card number', metadata: { cost: 'TOW', number: 1 } });
    expect((await send(`/${id}/receipts/${receipt}/clear`, { reason: 'Again' }, 409)).message).toBe('This receipt was already cleared.');
    expect(await db.query(`SELECT "pageCount", "byteSize", sha256 FROM load_recovery_receipts WHERE id = $1`, [receipt])).toEqual([{ pageCount: null, byteSize: null, sha256: null }]);
    await send(`/${id}/receipts/${randomUUID()}/clear`, { reason: 'None' }, 404);
  });

  it('keeps an approval’s receipts with it, and lets only someone else clear one, after which the approval says who, why and what it was', async () => {
    const { id, tow } = await made(); await add(id, tow); await add(id, tow); await settled(id);
    const [gone, kept] = await items(id); await send(`/${id}/receipts/${gone.id}/clear`, { reason: 'Wrong receipt' });
    await approve(id);
    const page = await get(id); expect(page.approvals[0].costs.map((cost: Row) => cost.receipts)).toEqual([[kept.id], []]); expect(JSON.stringify(page)).not.toContain('sha256');
    expect(page.receipts.items.map((one: Row) => one.someoneElse)).toEqual([false, true]); expect((await items(id, 'robin'))[1].someoneElse).toBe(false);
    expect((await send(`/${id}/receipts/${kept.id}/clear`, { reason: 'Names a relative' }, 409)).message).toContain('ask another recovery manager'); expect(stored(id)).toBe(1);
    const before = page.approvals[0].amounts; await send(`/${id}/receipts/${kept.id}/clear`, { reason: 'Names a relative' }, 200, 'robin'); expect(stored(id)).toBe(0);
    const [{ content }] = await db.query(`SELECT content FROM load_recovery_approvals WHERE "recoveryId" = $1`, [id]);
    expect(content.costs[0].receipts).toEqual([{ id: kept.id, number: 2, pages: 2, bytes: expect.any(Number), sha256: expect.stringMatching(/^[0-9a-f]{64}$/), addedBy: users.riley.id, cleared: { by: users.robin.id, at: expect.any(String), why: 'Names a relative' } }]);
    expect((await get(id)).approvals[0].amounts).toEqual(before); expect((await get(id)).recovery.status).toBe('FINISHED');
  });

  it('lets someone who can also run load recoveries approve their own team’s load, but not clear what their approval names', async () => {
    const { id, tow } = await made(); await add(id, tow); const [{ id: receipt }] = await items(id);
    const [{ id: member }] = await db.query(`INSERT INTO dispatch_members ("firstName", "lastName", status, "joinedAt", "accountUserId") VALUES ('Lee', 'Ford', 'ACTIVE', now(), $1) RETURNING id`, [users.lead.id]);
    const [{ id: team }] = await db.query(`INSERT INTO teams (name, "nameKey", "mcId", "leadMemberId") VALUES ('Red team', 'red team', $1, $2) RETURNING id`, [mcId, member]);
    await db.query(`INSERT INTO member_assignments ("memberId", "mcId", "teamId", "startedAt") VALUES ($1, $2, $3, now())`, [member, mcId, team]);
    await db.query('UPDATE load_recoveries SET "dispatcherId" = $1 WHERE id = $2', [member, id]); await settled(id);
    await send(`/${id}/approve`, { version: await version(id) }, 403, 'lead');
    await db.query('UPDATE users SET "runsLoadRecoveries" = true WHERE id = $1', [users.lead.id]);
    await approve(id, 'lead'); expect((await get(id)).recovery.status).toBe('FINISHED');
    expect((await send(`/${id}/receipts/${receipt}/clear`, { reason: 'Names a relative' }, 409, 'lead')).message).toContain('ask another recovery manager'); expect(stored(id)).toBe(1);
    await send(`/${id}/receipts/${receipt}/clear`, { reason: 'Names a relative' }); expect(stored(id)).toBe(0);
    await db.query('UPDATE users SET "runsLoadRecoveries" = false WHERE id = $1', [users.lead.id]); await db.query('UPDATE teams SET "leadMemberId" = NULL WHERE id = $1', [team]);
  });

  it('stores nothing and says why without file storage, while the rest works, and takes the file back when saving fails', async () => {
    const { id, tow } = await made(); await add(id, tow);
    const off = jest.spyOn(StorageService.prototype, 'enabled', 'get').mockReturnValue(false);
    expect((await add(id, tow, 503)).message).toBe('Receipts can’t be added yet: file storage isn’t set up. Ask an administrator.'); expect((await get(id)).receipts.storage).toBe(false); off.mockRestore();
    // Someone removes the cost while its receipt is being stored.
    const put = StorageService.prototype.put; jest.spyOn(StorageService.prototype, 'put').mockImplementation(async function (this: StorageService, ...args) { await put.apply(this, args); await db.query(`UPDATE load_recovery_costs SET "removedAt" = now() WHERE id = $1`, [tow]); });
    await add(id, tow, 409); expect(stored(id)).toBe(1);
  });

  it('leaves the file sweeper what a receipt names, and gives it a cleared one whose file stayed', async () => {
    const { id, tow } = await made(); await add(id, tow); await add(id, tow); const [first, second] = await items(id);
    jest.spyOn(StorageService.prototype, 'remove').mockResolvedValueOnce(undefined); await send(`/${id}/receipts/${first.id}/clear`, { reason: 'Wrong receipt' }); expect(existsSync(file(id, first.id))).toBe(true);
    const sweeper = new ScanSweeper(db, app.get(StorageService, { strict: false })); await sweeper.sweep(Date.now() + 2 * DAY);
    expect([existsSync(file(id, first.id)), existsSync(file(id, second.id))]).toEqual([false, true]);
  });

  it('keeps nothing when storage fails, and records no open of a file that never came', async () => {
    const { id, tow } = await made(); await add(id, tow); const was = await version(id), [{ id: receipt }] = await items(id);
    jest.spyOn(StorageService.prototype, 'put').mockRejectedValueOnce(new Error('storage is down')); await add(id, tow, 500);
    expect([await version(id), (await items(id)).length, (await get(id)).events.filter((event: Row) => event.kind === 'RECEIPT_ADDED').length]).toEqual([was, 1, 1]);
    jest.spyOn(StorageService.prototype, 'get').mockRejectedValueOnce(new Error('storage is down')); await open(id, receipt, 'file', 500);
    expect(await db.query('SELECT 1 FROM load_recovery_receipt_opens WHERE "receiptId" = $1', [receipt])).toHaveLength(0); await open(id, receipt, 'file');
  });

  it('keeps the file when the receipt was saved but the answer to that was lost', async () => {
    const { id, tow } = await made(), source = app.get(DataSource), real = source.transaction.bind(source) as (work: unknown) => Promise<unknown>;
    jest.spyOn(source, 'transaction').mockImplementationOnce((async (work: unknown) => { await real(work); throw new Error('connection lost'); }) as never);
    await add(id, tow, 500); const [one] = await items(id); expect(stored(id)).toBe(1); await open(id, one.id, 'file');
  });

  it('limits each person’s adds and opens, and counts no refusal for a full cost', async () => {
    const { id, tow } = await made(); for (let n = 0; n < 5; n++) await add(id, tow, 200, { file: pdf }, 'robin');
    await limit('recovery-receipt', 'riley', 7); await add(id, tow, 409); expect(await uses('recovery-receipt', 'riley')).toBe(7);
    const [one] = await items(id); await send(`/${id}/receipts/${one.id}/clear`, { reason: 'Wrong receipt' }); const was = await version(id), [, two] = await items(id);
    await limit('recovery-receipt', 'riley', 120); await add(id, tow, 429); expect([stored(id), await version(id)]).toEqual([4, was]); await add(id, tow, 200, { file: pdf }, 'robin');
    await limit('recovery-receipt-view', 'riley', 120); await open(id, two.id, 'file', 429); await open(id, two.id, 'download', 429); await open(id, two.id, 'file', 200, 'robin');
    expect(await db.query('SELECT "actorId" FROM load_recovery_receipt_opens WHERE "receiptId" = $1', [two.id])).toEqual([{ actorId: users.robin.id }]);
    for (const what of ['recovery-receipt', 'recovery-receipt-view']) await limit(what, 'riley', 0);
  });

  it('after Reopen takes more, still refuses the one who approved, and marks a clear in every approval that holds it', async () => {
    const { id, tow } = await made(); await add(id, tow); await settled(id); await approve(id); const [first] = await items(id);
    await send(`/${id}/reopen`, { version: await version(id), reason: 'Late bill' }); expect((await get(id)).receipts.takes).toBe(true); await add(id, tow);
    await send(`/${id}/receipts/${first.id}/clear`, { reason: 'Wrong receipt' }, 409); expect(stored(id)).toBe(2);
    await approve(id, 'robin'); await send(`/${id}/receipts/${first.id}/clear`, { reason: 'Wrong receipt' }, 409); await send(`/${id}/receipts/${first.id}/clear`, { reason: 'Wrong receipt' }, 200, 'gm'); expect(stored(id)).toBe(1);
    const rows: { content: { costs: { receipts: Row[] }[] } }[] = await db.query('SELECT content FROM load_recovery_approvals WHERE "recoveryId" = $1 ORDER BY number', [id]);
    expect(rows.map(row => row.content.costs[0].receipts.map(one => [one.number, (one.cleared as Row | undefined)?.by ?? null]))).toEqual([[[1, users.gm.id]], [[1, users.gm.id], [2, null]]]);
  });

  it('once not needed takes none, but still clears a removed cost’s', async () => {
    const { id, tow } = await made(); await add(id, tow); await edit(id, []); await send(`/${id}/not-needed`, { version: await version(id), reason: 'Fixed on the road' });
    expect((await add(id, tow, 409)).message).toBe('This load recovery was marked as not needed.'); const [one] = await items(id); await send(`/${id}/receipts/${one.id}/clear`, { reason: 'Shows a card number' }); expect(stored(id)).toBe(0);
  });

  it('keeps a receipt’s name when its cost becomes another kind, and gives two costs of a kind different names', async () => {
    const { id, tow, other } = await made(); await add(id, tow); await edit(id, [{ ...TOW, id: tow, kind: 'REPAIR' }, { ...OTHER, id: other }, TOW]);
    const second = (await get(id)).money.costs.find((cost: Row) => cost.kind === 'TOW'); await add(id, second.id); await add(id, tow);
    const all = await items(id); expect(all.map(one => `${one.cost} ${one.number}`).sort()).toEqual(['REPAIR 1', 'TOW 1', 'TOW 2']);
    const old = all.find(one => one.cost === 'TOW' && one.number === 1)!; expect(old.costId).toBe(tow); expect((await open(id, old.id, 'file')).headers['content-disposition']).toBe('inline; filename="tow-receipt-1.pdf"');
    await send(`/${id}/receipts/${old.id}/clear`, { reason: 'Wrong receipt' }); expect((await get(id)).events[0].metadata).toMatchObject({ cost: 'TOW', number: 1 });
  });

  it('refuses to roll slice 6 back while a receipt was ever added, then rolls back and forward again', async () => {
    const names = migrationNames(db), mine = 'LoadRecoveryReceipts1794080000000', previous = names[names.indexOf(mine) - 1], refuses = () => expect(db.undoLastMigration()).rejects.toThrow('Refusing to roll back');
    await clearTables(db, 'TRUNCATE load_recoveries CASCADE');
    const { id, tow } = await made(); await undoTo(db, mine); await db.query('DELETE FROM load_recovery_events');
    await expect(db.query(`INSERT INTO load_recovery_receipts (id, "recoveryId", "costId", cost, number) VALUES ($1, $2, $3, 'TOW', 1)`, [randomUUID(), id, tow])).rejects.toThrow('violates check constraint');
    await db.query(`INSERT INTO load_recovery_receipts (id, "recoveryId", "costId", cost, number, "clearedAt") VALUES ($1, $2, $3, 'TOW', 1, now())`, [randomUUID(), id, tow]); await refuses(); await db.query('DELETE FROM load_recovery_receipts');
    for (const kind of ['RECEIPT_ADDED', 'RECEIPT_CLEARED']) { await db.query(`INSERT INTO load_recovery_events ("recoveryId", kind) VALUES ($1, $2)`, [id, kind]); await refuses(); await db.query('DELETE FROM load_recovery_events'); }
    await undoTo(db, previous); expect(await latestApplied(db)).toBe(previous);
    await db.runMigrations(); expect(await latestApplied(db)).toBe(newestMigration(db));
  }, 30000);
});
