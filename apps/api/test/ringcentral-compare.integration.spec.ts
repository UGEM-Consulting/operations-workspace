import { randomBytes } from 'node:crypto';
import { NotFoundException } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { Test } from '@nestjs/testing';
import { TypeOrmModule } from '@nestjs/typeorm';
import { DataSource } from 'typeorm';
import { validateEnvironment } from '../src/config/environment';
import { databaseOptions } from '../src/database/options';
import { ItService } from '../src/modules/it/it.service';
import { RingCentralClient } from '../src/modules/ringcentral/ringcentral.client';
import { RingCentralCompareService } from '../src/modules/ringcentral/ringcentral-compare';
import { RingCentralModule } from '../src/modules/ringcentral/ringcentral.module';
import { RingCentralReadService } from '../src/modules/ringcentral/ringcentral-read';
import { RingCentralService } from '../src/modules/ringcentral/ringcentral.service';
import { Role, UserStatus, type User } from '../src/modules/users/user.entity';
import { latestApplied, migrationNames, newestMigration, undoTo } from './migrations';

// Section 85, slice 3: Compared with RingCentral, Mark as known and Use these, in a dedicated *_test database. The copy is
// written directly and the client is stubbed: nothing calls RingCentral. Fictional people, example.test and 555-01xx only.
const integration = process.env.TEST_DATABASE_URL ? describe : describe.skip;
const JWT = `e30.${Buffer.from(JSON.stringify({ exp: Date.UTC(2027, 2, 22) / 1000 })).toString('base64url')}.c2ln`;

integration('Compared with RingCentral (disposable PostgreSQL)', () => {
  let db: DataSource, compare: RingCentralCompareService, reads: RingCentralReadService, settings: RingCentralService, client: RingCentralClient, it_: ItService, close: () => Promise<void>;
  const admin = { id: '', role: Role.SYSTEM_ADMIN } as User, itUser = { id: '', role: Role.IT_SPECIALIST, status: UserStatus.ACTIVE } as User, gm = { id: '', role: Role.GENERAL_MANAGER } as User;

  beforeAll(async () => {
    const env = validateEnvironment({ NODE_ENV: 'test', DATABASE_URL: process.env.TEST_DATABASE_URL, CORS_ORIGINS: 'http://localhost:3000', WEB_ORIGIN: 'http://localhost:3000',
      SESSION_SECRET: randomBytes(32).toString('hex'), BFF_SHARED_SECRET: randomBytes(32).toString('hex'), SESSION_TTL_SECONDS: 3600,
      GOOGLE_WORKSPACE_DOMAIN: 'example.test', GOOGLE_OAUTH_CLIENT_ID: 'fake-client-1234', GOOGLE_OAUTH_CLIENT_SECRET: 'fake-secret-5678', GOOGLE_OIDC_BASE: 'http://127.0.0.1:9',
      RINGCENTRAL_CLIENT_ID: 'fictional-client-1234', RINGCENTRAL_CLIENT_SECRET: 'fictional-secret-5678', RINGCENTRAL_JWT: JWT, RINGCENTRAL_API_BASE: 'http://127.0.0.1:9' });
    if (!new URL(env.DATABASE_URL).pathname.endsWith('_test')) throw new Error('Dedicated _test database required');
    db = await new DataSource(databaseOptions(env)).initialize(); await db.runMigrations();
    const module = await Test.createTestingModule({ imports: [ConfigModule.forRoot({ isGlobal: true, ignoreEnvFile: true, load: [() => env] }), TypeOrmModule.forRoot(databaseOptions(env)), RingCentralModule] }).compile();
    const app = module.createNestApplication(); await app.init();
    compare = app.get(RingCentralCompareService); reads = app.get(RingCentralReadService); settings = app.get(RingCentralService); client = app.get(RingCentralClient); it_ = app.get(ItService, { strict: false });
    close = async () => { await app.close(); };
    const staff = async (email: string, role: string) => (await db.query(`SELECT id FROM users WHERE lower(email) = $1`, [email]))[0]?.id
      ?? (await db.query(`INSERT INTO users ("firstName","lastName",email,role,status,"passwordHash") VALUES ('Fictional','Staff',$1,$2,'ACTIVE','x') RETURNING id`, [email, role]))[0].id;
    admin.id = await staff('rccmp.admin@example.test', 'SYSTEM_ADMIN'); itUser.id = await staff('rccmp.it@example.test', 'IT_SPECIALIST'); gm.id = await staff('rccmp.gm@example.test', 'GENERAL_MANAGER');
    await db.query(`UPDATE users SET status = 'ACTIVE' WHERE email LIKE 'rccmp.%@example.test'`);
  }, 60000);
  const clear = async () => {
    const ours = `SELECT id FROM dispatch_members WHERE "lastName" = 'Rccmp'`;
    for (const kind of ['onboarding', 'removal']) await db.query(`DELETE FROM it_${kind}_tasks WHERE "requestId" IN (SELECT id FROM it_${kind}_requests WHERE "memberId" IN (${ours}))`);
    await db.query(`DELETE FROM it_onboarding_activity WHERE "requestId" IN (SELECT id FROM it_onboarding_requests WHERE "memberId" IN (${ours}))`);
    await db.query(`DELETE FROM it_onboarding_requests WHERE "memberId" IN (${ours})`); await db.query(`DELETE FROM it_removal_requests WHERE "memberId" IN (${ours})`);
    await db.query(`DELETE FROM existing_member_records WHERE "memberId" IN (${ours})`); await db.query(`DELETE FROM dispatch_members WHERE "lastName" = 'Rccmp'`);
    await db.query(`DELETE FROM company_mailboxes WHERE "valueKey" LIKE '55501001%'`);
    for (const table of ['rc_directory_users', 'rc_numbers', 'rc_known']) await db.query(`DELETE FROM ${table}`);
    await db.query(`UPDATE rc_settings SET "checksOn" = true, version = 1, "readingUntil" = NULL, "testPassedAt" = now(), "refusedAt" = NULL, "refusedCode" = NULL, "lastFailureCode" = NULL, "lastReadAt" = now(), "lastGoodReadAt" = now(), "lastReadUsers" = 1, "lastReadNumbers" = 1 WHERE id = 1`);
  };
  afterEach(() => jest.restoreAllMocks());
  afterAll(async () => {
    await clear().catch(() => undefined);
    await db?.query(`UPDATE rc_settings SET "checksOn" = false, "testPassedAt" = NULL, "lastReadAt" = NULL, "lastGoodReadAt" = NULL, "lastReadUsers" = NULL, "lastReadNumbers" = NULL WHERE id = 1`).catch(() => undefined);
    await db?.query(`UPDATE users SET status = 'INACTIVE' WHERE email LIKE 'rccmp.%@example.test'`).catch(() => undefined);
    await close?.(); await db?.destroy();
  });
  beforeEach(async () => { await clear(); await db.query(`DELETE FROM login_attempts`); });
  /** Someone with a record: their number, extension and company email. */
  const person = async (first: string, over: { status?: string; number?: string | null; extension?: string | null; email?: string | null } = {}) => {
    const { status = 'ACTIVE', number = '(555) 010-0142', extension = '214', email = `${first.toLowerCase()}.rccmp@example.test` } = over;
    const id = (await db.query(`INSERT INTO dispatch_members ("firstName","lastName",status,position,"joinedAt","leftAt") VALUES ($1,'Rccmp',$2::varchar,'DISPATCHER',now() - interval '90 days', CASE WHEN $2::varchar = 'LEFT' THEN now() END) RETURNING id`, [first, status]))[0].id as string;
    await db.query(`INSERT INTO existing_member_records ("memberId","addedBy","companyEmail","ringCentralNumber","ringCentralExtension") VALUES ($1,$2,$3,$4,$5)`, [id, admin.id, email, number, extension]);
    return id;
  };
  /** A RingCentral user in the stored copy, with its numbers' keys. */
  const rcUser = async (id: string, extension: string, email: string | null, status = 'Enabled', ...keys: string[]) => {
    await db.query(`INSERT INTO rc_directory_users (id, extension, name, email, status, type, "readAt") VALUES ($1,$2,$3,$4,$5,'User',now())`, [id, extension, `User ${id}`, email, status]);
    for (const key of keys) await db.query(`INSERT INTO rc_numbers ("numberKey","usageType","userId","readAt") VALUES ($1,'DirectNumber',$2,now())`, [key, id]);
  };
  const removal = async (memberId: string, over: { done?: boolean; dueIn?: number } = {}) => (await db.query(`INSERT INTO it_removal_requests ("memberId","managerId","createdBy",profile,"emailAfter","dueOn","completedAt") VALUES ($1,$2,$2,'{}','SUSPEND',current_date + $3::integer, CASE WHEN $4 THEN now() END) RETURNING id`,
    [memberId, admin.id, over.dueIn ?? 0, over.done ?? false]))[0].id as string;
  const setup = async (memberId: string, status = 'PENDING') => {
    const id = (await db.query(`INSERT INTO it_onboarding_requests (purpose,"memberId","managerId","requestedBy",profile,"companyEmail") VALUES ('RESTORE',$1,$2,$2,'{}','new.rccmp@example.test') RETURNING id`, [memberId, admin.id]))[0].id as string;
    await db.query(`INSERT INTO it_onboarding_tasks ("requestId",key,status) VALUES ($1,'RINGCENTRAL',$2)`, [id, status]);
    return id;
  };
  /** Only this suite's numbers: the shared test database may hold other suites' people. */
  const rows = async (user = admin) => (await compare.compare(user)).rows.filter(row => row.key.startsWith('55501001'));
  const kinds = async () => Object.fromEntries((await rows()).map(row => [row.key, row.kind]));

  it('is for IT and administrators only, and empty while the checks are off or nothing was read', async () => {
    for (const refused of [gm, { id: gm.id, role: Role.DISPATCHER_MANAGER } as User]) {
      await expect(compare.compare(refused)).rejects.toThrow(NotFoundException);
      await expect(compare.status(refused)).rejects.toThrow(NotFoundException);
      await expect(compare.markKnown(refused, { kind: 'NOBODY_HERE', key: '5550100142', note: 'x' })).rejects.toThrow(NotFoundException);
      await expect(compare.unmarkKnown(refused, { kind: 'NOBODY_HERE', key: '5550100142' })).rejects.toThrow(NotFoundException);
      expect(() => compare.readNow(refused)).toThrow(NotFoundException);
    }
    await person('Alex');
    expect(await rows()).toHaveLength(1);
    // An administrator opens someone's page; IT asks their manager.
    expect((await compare.compare(admin)).canOpenMember).toBe(true); expect((await compare.compare(itUser)).canOpenMember).toBe(false);
    await db.query(`UPDATE rc_settings SET "lastGoodReadAt" = NULL WHERE id = 1`);
    expect(await compare.compare(admin)).toMatchObject({ on: true, rows: [] });
    await db.query(`UPDATE rc_settings SET "checksOn" = false, "lastGoodReadAt" = now() WHERE id = 1`);
    expect(await compare.compare(admin)).toMatchObject({ on: false, rows: [] });
    expect(await compare.status(itUser)).toEqual({ on: false, leftEnabled: 0 });
  });

  it('names each difference once', async () => {
    const alex = await person('Alex'), blake = await person('Blake', { number: '(555) 010-0143', extension: '215' }), casey = await person('Casey', { status: 'LEFT', number: '(555) 010-0144', extension: '216' });
    await person('Drew', { number: '(555) 010-0145', extension: '217' }); await person('Emery', { number: '(555) 010-0146', extension: '218' });
    await person('Finley', { number: '(555) 010-0147', extension: '219' });
    await rcUser('101', '214', 'alex.rccmp@example.test', 'Enabled', '5550100142');
    await rcUser('102', '299', 'blake.rccmp@example.test', 'Enabled', '5550100143');
    await rcUser('103', '216', 'casey.rccmp@example.test', 'Enabled', '5550100144');
    await rcUser('104', '217', 'drew.rccmp@example.test', 'Disabled', '5550100145');
    await rcUser('105', '218', 'someone.else@example.test', 'Enabled', '5550100146');
    await rcUser('106', '219', 'finley.rccmp@example.test', 'Enabled', '5550100149');
    await rcUser('107', '901', null, 'Enabled', '5550100190'); await rcUser('108', '902', null, 'Disabled', '5550100191');
    const removalId = await removal(casey);
    expect(await kinds()).toEqual({ 5550100142: 'MATCHING', 5550100143: 'EXT_DIFFERS', 5550100144: 'LEFT_ENABLED', 5550100145: 'DISABLED_WORKING', 5550100146: 'ON_OTHER_USER', 5550100147: 'NOT_IN_RC', 5550100149: 'NOBODY_HERE', 5550100190: 'NOBODY_HERE' });
    const found = new Map((await rows()).map(row => [row.key, row]));
    expect(found.get('5550100144')!.here).toMatchObject({ memberId: casey, name: 'Casey Rccmp', status: 'LEFT', removalId }); expect(found.get('5550100144')!.here!.leftOn).toMatch(/^\d{4}-\d\d-\d\d$/);
    // The recorded extension's user has another number: the likely typo is shown.
    expect(found.get('5550100147')).toMatchObject({ extension: '219', extensionHas: '5550100149', rc: null });
    expect(found.get('5550100143')).toMatchObject({ here: { memberId: blake }, rc: { extension: '299', state: 'ENABLED' } });
    expect(found.get('5550100142')!.here!.memberId).toBe(alex);
    // Nothing the web shows carries the mark's fingerprint.
    expect(JSON.stringify(found.get('5550100144'))).not.toContain('fingerprint');
  });

  it('a leaver is still enabled after the removal is finished, but not once the user or number is someone else’s', async () => {
    const casey = await person('Casey', { status: 'LEFT', number: '(555) 010-0144', extension: '216' });
    await rcUser('103', '216', 'casey.rccmp@example.test', 'Enabled', '5550100144');
    await removal(casey, { done: true });
    expect(await kinds()).toEqual({ 5550100144: 'LEFT_ENABLED' });
    expect((await compare.status(itUser)).leftEnabled).toBeGreaterThanOrEqual(1);
    // A user not activated yet can still be used; a disabled one is finished and leaves the page.
    await db.query(`UPDATE rc_directory_users SET status = 'NotActivated' WHERE id = '103'`); expect(await kinds()).toEqual({ 5550100144: 'LEFT_ENABLED' });
    await db.query(`UPDATE rc_directory_users SET status = 'Disabled' WHERE id = '103'`); expect(await kinds()).toEqual({});
    // Now a staff member's user, then a working dispatcher's who has no record of the number yet.
    await db.query(`UPDATE rc_directory_users SET status = 'Enabled', email = 'rccmp.it@example.test' WHERE id = '103'`);
    expect((await rows())[0]).toMatchObject({ kind: 'MATCHING', here: { userId: itUser.id } });
    await person('Gray', { number: null, extension: null });
    await db.query(`UPDATE rc_directory_users SET email = 'gray.rccmp@example.test' WHERE id = '103'`); expect(await kinds()).toEqual({ 5550100144: 'ON_OTHER_USER' });
    // Recorded for them, it is theirs.
    await db.query(`UPDATE existing_member_records SET "ringCentralNumber" = '+1 555 010 0144', "ringCentralExtension" = '216' WHERE "companyEmail" = 'gray.rccmp@example.test'`);
    expect(await kinds()).toEqual({ 5550100144: 'MATCHING' });
  });

  it('says nothing is wrong while IT is still doing the work', async () => {
    const alex = await person('Alex'), id = await setup(alex);
    expect(await kinds()).toEqual({});
    await db.query(`UPDATE it_onboarding_tasks SET status = 'COMPLETED' WHERE "requestId" = $1`, [id]);
    expect(await kinds()).toEqual({ 5550100142: 'NOT_IN_RC' });
    // Disabled on or after a removal's day is the removal's own work; before that day it is a difference.
    const drew = await person('Drew', { number: '(555) 010-0145', extension: '217' });
    await rcUser('104', '217', 'drew.rccmp@example.test', 'Disabled', '5550100145');
    const later = await removal(drew, { dueIn: 9 });
    expect((await kinds())['5550100145']).toBe('DISABLED_WORKING');
    await db.query(`UPDATE it_removal_requests SET "dueOn" = current_date - 1 WHERE id = $1`, [later]);
    expect((await kinds())['5550100145']).toBeUndefined();
  });

  it('never calls a number missing when the person may be another company’s', async () => {
    await person('Alex', { email: 'alex@other-carrier.test' }); await person('Blake', { number: '(555) 010-0143', email: null });
    expect((await rows()).map(row => [row.kind, row.reason])).toEqual([['NOT_CHECKED', 'OTHER_COMPANY'], ['NOT_CHECKED', 'NO_EMAIL']]);
    // In the main account after all, it is compared.
    await rcUser('101', '214', null, 'Enabled', '5550100142');
    expect((await kinds())['5550100142']).toBe('MATCHING');
  });

  it('a company line matches while RingCentral has it, and office staff’s own users aren’t nobody’s', async () => {
    await rcUser('107', '901', null, 'Enabled', '5550100190'); await rcUser('109', '903', 'rccmp.gm@example.test', 'Enabled', '5550100192');
    expect(await kinds()).toEqual({ 5550100190: 'NOBODY_HERE', 5550100192: 'MATCHING' });
    await db.query(`INSERT INTO company_mailboxes (kind,"valueKey","createdBy") VALUES ('NUMBER','5550100190',$1)`, [admin.id]);
    expect(await kinds()).toEqual({ 5550100192: 'MATCHING' });
  });

  it('a mark keeps a difference out until RingCentral or the record changes', async () => {
    await rcUser('107', '901', null, 'Enabled', '5550100190');
    await expect(compare.markKnown(itUser, { kind: 'NOBODY_HERE', key: '5550100190', note: '   ' })).rejects.toThrow('Say why');
    await expect(compare.markKnown(itUser, { kind: 'LEFT_ENABLED', key: '5550100190', note: 'Front desk' })).rejects.toThrow('isn’t there any more');
    await compare.markKnown(itUser, { kind: 'NOBODY_HERE', key: '5550100190', note: ' Front desk ' });
    expect((await rows())[0].known).toMatchObject({ note: 'Front desk', by: 'Fictional Staff' });
    expect((await settings.settings(admin)).marks).toBe(1);
    await db.query(`UPDATE rc_directory_users SET extension = '911' WHERE id = '107'`);
    expect((await rows())[0].known).toBeNull();
    await compare.markKnown(admin, { kind: 'NOBODY_HERE', key: '5550100190', note: 'Moved to 911' });
    expect((await rows())[0].known!.note).toBe('Moved to 911');
    await compare.unmarkKnown(itUser, { kind: 'NOBODY_HERE', key: '5550100190' });
    expect((await rows())[0].known).toBeNull();
    // A leaver marked as known isn't counted on IT's home.
    await person('Casey', { status: 'LEFT', number: '(555) 010-0144', extension: '216' }); await rcUser('103', '216', 'casey.rccmp@example.test', 'Enabled', '5550100144');
    const before = (await compare.status(itUser)).leftEnabled;
    await compare.markKnown(itUser, { kind: 'LEFT_ENABLED', key: '5550100144', note: 'Kept for voicemail until Friday' });
    expect((await compare.status(itUser)).leftEnabled).toBe(before - 1);
  });

  it('the marks go with the copy: when the checks go off, and 30 days after the last good read', async () => {
    const marks = async () => (await db.query(`SELECT count(*)::integer AS n FROM rc_known`))[0].n as number;
    const mark = async () => { await rcUser('107', '901', null, 'Enabled', '5550100190'); await compare.markKnown(itUser, { kind: 'NOBODY_HERE', key: '5550100190', note: 'Front desk' }); };
    await mark(); await settings.update(admin, { version: 1, checksOn: false });
    expect(await marks()).toBe(0);
    await db.query(`UPDATE rc_settings SET "checksOn" = true, "lastReadAt" = now(), "lastGoodReadAt" = now() WHERE id = 1`); await mark();
    const night = new Date(Date.now() + 29 * 86_400_000); night.setUTCHours(8, 0, 0, 0);
    await reads.tick(night); expect(await marks()).toBe(1);
    await reads.tick(new Date(night.getTime() + 2 * 86_400_000)); expect(await marks()).toBe(0);
  });

  it('Read RingCentral now reads unless one ran within the minute, and says why it couldn’t', async () => {
    const listed = jest.spyOn(client, 'listUsers').mockResolvedValue([]); jest.spyOn(client, 'listNumbers').mockResolvedValue([]);
    expect(await compare.readNow(itUser)).toEqual({ read: false, recent: true }); expect(listed).not.toHaveBeenCalled();
    await db.query(`UPDATE rc_settings SET "lastReadAt" = now() - interval '2 minutes' WHERE id = 1`);
    expect(await compare.readNow(itUser)).toEqual({ read: true }); expect(listed).toHaveBeenCalledTimes(1);
    await db.query(`UPDATE rc_settings SET "lastReadAt" = now() - interval '2 minutes', "readingUntil" = now() + interval '1 minute' WHERE id = 1`);
    expect(await compare.readNow(itUser)).toEqual({ read: false, reading: true });
    await db.query(`UPDATE rc_settings SET "readingUntil" = NULL WHERE id = 1`); listed.mockRejectedValue(new Error('with a fictional secret'));
    expect(await compare.readNow(itUser)).toEqual({ read: false, failureCode: 'FAILED' });
    await db.query(`UPDATE rc_settings SET "checksOn" = false WHERE id = 1`);
    await expect(compare.readNow(itUser)).rejects.toThrow('RingCentral checks are off');
  });

  it('Use these offers the number of the user with their company email, to IT only, and refuses one recorded for someone else', async () => {
    const id = await setup(await person('New', { number: null, extension: null, email: null }));
    await rcUser('110', '220', 'new.rccmp@example.test', 'Enabled', '5550100151', '5550100152');
    const fill = async (user: User) => (await reads.forChecklist(user, 'setup', id)).lines.RINGCENTRAL?.fill;
    expect(await fill(itUser)).toEqual({ number: '5550100151', extension: '220', others: ['5550100152'] });
    expect(await fill(gm)).toBeUndefined(); expect(await fill({ ...admin, emergency: true } as User)).toBeUndefined();
    await db.query(`UPDATE rc_directory_users SET status = 'Disabled' WHERE id = '110'`); expect(await fill(itUser)).toBeUndefined();
    await db.query(`UPDATE rc_directory_users SET status = 'Enabled' WHERE id = '110'`);
    await person('Jordan', { number: '555 010 0151' });
    const save = (over: object) => it_.contact(itUser, id, { version: 0, workPhoneVerified: false, assignedRingCentralPhoneNumber: '(555) 010-0151', ringCentralExtension: '220', ...over } as never);
    await expect(save({ fromRingCentral: true })).rejects.toThrow('already recorded for Jordan Rccmp');
    expect((await db.query(`SELECT "assignedRingCentralPhoneNumber" AS n, version FROM it_onboarding_requests WHERE id = $1`, [id]))[0]).toEqual({ n: null, version: 0 });
    await save({ assignedRingCentralPhoneNumber: '(555) 010-0152', fromRingCentral: true });
    expect(await fill(itUser)).toBeUndefined();
  });

  it('refuses to roll back while a difference is marked, then rolls back and forward again', async () => {
    const names = migrationNames(db), previous = names[names.indexOf('RingCentralKnown1793910000000') - 1];
    await db.query(`INSERT INTO rc_known (kind,"valueKey",fingerprint,note,"markedBy") VALUES ('NOBODY_HERE','5550100190','x','Front desk',$1)`, [admin.id]);
    await undoTo(db, 'RingCentralKnown1793910000000');
    await expect(db.undoLastMigration()).rejects.toThrow('Refusing to roll back');
    await db.query(`DELETE FROM rc_known`);
    await undoTo(db, previous); expect(await latestApplied(db)).toBe(previous);
    await db.runMigrations(); expect(await latestApplied(db)).toBe(newestMigration(db));
  });
});
