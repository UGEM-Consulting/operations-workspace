import { randomBytes } from 'node:crypto';
import { NotFoundException } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { Test } from '@nestjs/testing';
import { TypeOrmModule } from '@nestjs/typeorm';
import { DataSource } from 'typeorm';
import { validateEnvironment } from '../src/config/environment';
import { databaseOptions } from '../src/database/options';
import { ItService } from '../src/modules/it/it.service';
import { RingCentralAccount } from '../src/modules/ringcentral/ringcentral.client';
import { RingCentralCompareService, type RcCompareKind } from '../src/modules/ringcentral/ringcentral-compare';
import { RingCentralAccounts } from '../src/modules/ringcentral/ringcentral-accounts';
import { RingCentralModule } from '../src/modules/ringcentral/ringcentral.module';
import { RingCentralReadService } from '../src/modules/ringcentral/ringcentral-read';
import { Role, UserStatus, type User } from '../src/modules/users/user.entity';
import { connectRcAccount, RC_ACCOUNT as HOME, RC_KEY, removeRcAccount } from './rc-account';
import { latestApplied, migrationNames, newestMigration, undoTo } from './migrations';

// Section 85, slice 3: Compared with RingCentral, Mark as known and Use these, in a dedicated *_test database. The copy is
// written directly and the client is stubbed: nothing calls RingCentral. Fictional people, example.test and 555-01xx only.
const integration = process.env.TEST_DATABASE_URL ? describe : describe.skip;

integration('Compared with RingCentral (disposable PostgreSQL)', () => {
  let db: DataSource, sources: RingCentralAccounts, compare: RingCentralCompareService, reads: RingCentralReadService, it_: ItService, close: () => Promise<void>;
  const admin = { id: '', role: Role.SYSTEM_ADMIN } as User, itUser = { id: '', role: Role.IT_SPECIALIST, status: UserStatus.ACTIVE } as User, gm = { id: '', role: Role.GENERAL_MANAGER } as User;

  beforeAll(async () => {
    const env = validateEnvironment({ NODE_ENV: 'test', DATABASE_URL: process.env.TEST_DATABASE_URL, CORS_ORIGINS: 'http://localhost:3000', WEB_ORIGIN: 'http://localhost:3000',
      SESSION_SECRET: randomBytes(32).toString('hex'), BFF_SHARED_SECRET: randomBytes(32).toString('hex'), SESSION_TTL_SECONDS: 3600,
      GOOGLE_WORKSPACE_DOMAIN: 'example.test', GOOGLE_OAUTH_CLIENT_ID: 'fake-client-1234', GOOGLE_OAUTH_CLIENT_SECRET: 'fake-secret-5678', GOOGLE_OIDC_BASE: 'http://127.0.0.1:9',
      RINGCENTRAL_KEYS_ENCRYPTION_KEY: RC_KEY, RINGCENTRAL_API_BASE: 'http://127.0.0.1:9' });
    if (!new URL(env.DATABASE_URL).pathname.endsWith('_test')) throw new Error('Dedicated _test database required');
    db = await new DataSource(databaseOptions(env)).initialize(); await db.runMigrations();
    const module = await Test.createTestingModule({ imports: [ConfigModule.forRoot({ isGlobal: true, ignoreEnvFile: true, load: [() => env] }), TypeOrmModule.forRoot(databaseOptions(env)), RingCentralModule] }).compile();
    const app = module.createNestApplication(); await app.init();
    sources = app.get(RingCentralAccounts); compare = app.get(RingCentralCompareService); reads = app.get(RingCentralReadService); it_ = app.get(ItService, { strict: false });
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
    await db.query(`DELETE FROM member_shared_accounts WHERE "memberId" IN (${ours})`);
    await db.query(`DELETE FROM existing_member_records WHERE "memberId" IN (${ours})`); await db.query(`DELETE FROM dispatch_members WHERE "lastName" = 'Rccmp'`);
    await db.query(`DELETE FROM company_mailboxes WHERE "valueKey" LIKE '55501001%'`);
    for (const table of ['rc_directory_users', 'rc_numbers', 'rc_known']) await db.query(`DELETE FROM ${table}`);
    await connectRcAccount(db, 'Aspen Home', 'example.test');
    await db.query(`UPDATE rc_connections SET "lastReadAt" = now(), "lastGoodReadAt" = now(), "lastReadUsers" = 1, "lastReadNumbers" = 1 WHERE id = $1`, [HOME]);
  };
  afterEach(() => jest.restoreAllMocks());
  afterAll(async () => {
    await clear().catch(() => undefined);
    if (db) await removeRcAccount(db, 'example.test').catch(() => undefined);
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
    await db.query(`INSERT INTO rc_directory_users (id, extension, name, email, status, type, "readAt", "connectionId") VALUES ($1,$2,$3,$4,$5,'User',now(),$6)`, [id, extension, `User ${id}`, email, status, HOME]);
    for (const key of keys) await db.query(`INSERT INTO rc_numbers ("numberKey","usageType","userId","readAt","connectionId") VALUES ($1,'DirectNumber',$2,now(),$3)`, [key, id, HOME]);
  };
  const removal = async (memberId: string, over: { done?: boolean; dueIn?: number } = {}) => (await db.query(`INSERT INTO it_removal_requests ("memberId","managerId","createdBy",profile,"emailAfter","dueOn","completedAt","ringCentralOff") VALUES ($1,$2,$2,'{"ringCentralNumber":"(555) 010-0144"}','SUSPEND',current_date + $3::integer, CASE WHEN $4 THEN now() END, ARRAY['USER','SMS','INBOUND_RECORDING','OUTBOUND_RECORDING']) RETURNING id`,
    [memberId, admin.id, over.dueIn ?? 0, over.done ?? false]))[0].id as string;
  const setup = async (memberId: string, status = 'PENDING') => {
    const id = (await db.query(`INSERT INTO it_onboarding_requests (purpose,"memberId","managerId","requestedBy",profile,"companyEmail") VALUES ('RESTORE',$1,$2,$2,'{}','new.rccmp@example.test') RETURNING id`, [memberId, admin.id]))[0].id as string;
    await db.query(`INSERT INTO it_onboarding_tasks ("requestId",key,status) VALUES ($1,'RINGCENTRAL',$2)`, [id, status]);
    return id;
  };
  /** Only this suite's numbers: the shared test database may hold other suites' people. */
  const rows = async (user = admin) => (await compare.compare(user)).rows.filter(row => row.key.startsWith('55501001'));
  /** Marks as the page does: with the row's own `seen`. */
  const mark = async (user: User, kind: RcCompareKind, key: string, note: string) => compare.markKnown(user, { kind, key, account: HOME, note, seen: (await rows()).find(row => row.key === key)?.seen ?? '0'.repeat(64) });
  const read = async () => reads.read((await sources.one(HOME))!);
  const kinds = async () => Object.fromEntries((await rows()).map(row => [row.key, row.kind]));

  it('is for IT and administrators only, and empty while the checks are off or nothing was read', async () => {
    for (const refused of [gm, { id: gm.id, role: Role.DISPATCHER_MANAGER } as User]) {
      await expect(compare.compare(refused)).rejects.toThrow(NotFoundException);
      await expect(compare.status(refused)).rejects.toThrow(NotFoundException);
      await expect(compare.markKnown(refused, { kind: 'NOBODY_HERE', key: '5550100142', account: HOME, note: 'x', seen: '' })).rejects.toThrow(NotFoundException);
      await expect(compare.unmarkKnown(refused, { kind: 'NOBODY_HERE', key: '5550100142', account: HOME })).rejects.toThrow(NotFoundException);
      await expect(compare.readNow(refused, HOME)).rejects.toThrow(NotFoundException); await expect(compare.readNow(refused, 'all')).rejects.toThrow(NotFoundException);
    }
    await person('Alex');
    expect(await rows()).toHaveLength(1);
    // An administrator opens someone's page; IT asks their manager.
    expect((await compare.compare(admin)).canOpenMember).toBe(true); expect((await compare.compare(itUser)).canOpenMember).toBe(false);
    // Only MCs have RingCentral, and their accounts aren't the emergency administrator's to see.
    expect(await compare.compare({ ...admin, emergency: true } as User)).toMatchObject({ on: false, canChange: false, canOpenMember: false, accounts: [], checksOff: [], rows: [] });
    await db.query(`UPDATE rc_connections SET "lastGoodReadAt" = NULL WHERE id = '${HOME}'`);
    expect(await compare.compare(admin)).toMatchObject({ on: true, rows: [] });
    await db.query(`UPDATE rc_connections SET "checksOn" = false, "lastGoodReadAt" = now() WHERE id = '${HOME}'`);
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
    await rcUser('106', '219', null, 'Enabled', '5550100149');
    await rcUser('107', '901', null, 'Enabled', '5550100190'); await rcUser('108', '902', null, 'Disabled', '5550100191');
    const removalId = await removal(casey);
    expect(await kinds()).toEqual({ 5550100142: 'MATCHING', 5550100143: 'EXT_DIFFERS', 5550100144: 'LEFT_ENABLED', 5550100145: 'DISABLED_WORKING', 5550100146: 'ON_OTHER_USER', 5550100147: 'NOT_IN_RC', 5550100149: 'NOBODY_HERE', 5550100190: 'NOBODY_HERE' });
    const found = new Map((await rows()).map(row => [row.key, row]));
    expect(found.get('5550100144')!.here).toMatchObject({ memberId: casey, name: 'Casey Rccmp', status: 'LEFT', removalId }); expect(found.get('5550100144')!.here!.leftOn).toMatch(/^\d{4}-\d\d-\d\d$/);
    // A last day never known is never shown as a date.
    await db.query(`UPDATE existing_member_records SET "leftDateKnown" = false WHERE "memberId" = $1`, [casey]);
    expect((await rows()).find(row => row.key === '5550100144')!.here!.leftOn).toBeNull();
    // The recorded extension's user has another number: the likely typo is shown.
    expect(found.get('5550100147')).toMatchObject({ extension: '219', extensionHas: '5550100149', rc: null });
    expect(found.get('5550100143')).toMatchObject({ here: { memberId: blake }, rc: { extension: '299', state: 'ENABLED' } });
    expect(found.get('5550100142')!.here!.memberId).toBe(alex);
    expect(await rows()).toHaveLength(8);
  });

  it('a leaver is still enabled after the removal is finished, but not once the user or number is someone else’s', async () => {
    const casey = await person('Casey', { status: 'LEFT', number: '(555) 010-0144', extension: '216' });
    await rcUser('103', '216', 'casey.rccmp@example.test', 'Enabled', '5550100144');
    await removal(casey, { done: true });
    // Finished after the read (section 99): the next read says whether it worked.
    await db.query(`UPDATE rc_directory_users SET "readAt" = now() - interval '1 minute'`); expect(await kinds()).toEqual({});
    await db.query(`UPDATE rc_directory_users SET "readAt" = now() + interval '1 minute'`);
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
    // In a connected account after all, it is compared.
    await rcUser('101', '214', null, 'Enabled', '5550100142');
    expect((await kinds())['5550100142']).toBe('MATCHING');
  });

  it('a company line matches while RingCentral has it, and office staff’s own users aren’t nobody’s', async () => {
    await rcUser('107', '901', null, 'Enabled', '5550100190'); await rcUser('109', '903', 'rccmp.gm@example.test', 'Enabled', '5550100192');
    expect(await kinds()).toEqual({ 5550100190: 'NOBODY_HERE', 5550100192: 'MATCHING' });
    await db.query(`INSERT INTO company_mailboxes (kind,"valueKey","createdBy") VALUES ('NUMBER','5550100190',$1)`, [admin.id]);
    expect(await kinds()).toEqual({ 5550100190: 'MATCHING', 5550100192: 'MATCHING' });
  });

  it('a mark keeps a difference out until RingCentral or the record changes', async () => {
    await rcUser('107', '901', null, 'Enabled', '5550100190');
    await expect(mark(itUser, 'NOBODY_HERE', '5550100190', '   ')).rejects.toThrow('Say why');
    await expect(mark(itUser, 'LEFT_ENABLED', '5550100190', 'Front desk')).rejects.toThrow('changed or went away meanwhile');
    await mark(itUser, 'NOBODY_HERE', '5550100190', ' Front desk ');
    expect((await rows())[0].known).toMatchObject({ note: 'Front desk', by: 'Fictional Staff' });
    expect((await db.query(`SELECT "connectionId" FROM rc_known`))).toEqual([{ connectionId: HOME }]);
    await db.query(`UPDATE rc_directory_users SET extension = '911' WHERE id = '107'`);
    expect((await rows())[0].known).toBeNull();
    await mark(admin, 'NOBODY_HERE', '5550100190', 'Moved to 911');
    expect((await rows())[0].known!.note).toBe('Moved to 911');
    await compare.unmarkKnown(itUser, { kind: 'NOBODY_HERE', key: '5550100190', account: HOME });
    expect((await rows())[0].known).toBeNull();
    // A leaver marked as known isn't counted on IT's home.
    await person('Casey', { status: 'LEFT', number: '(555) 010-0144', extension: '216' }); await rcUser('103', '216', 'casey.rccmp@example.test', 'Enabled', '5550100144');
    const before = (await compare.status(itUser)).leftEnabled;
    await mark(itUser, 'LEFT_ENABLED', '5550100144', 'Kept for voicemail until Friday');
    expect((await compare.status(itUser)).leftEnabled).toBe(before - 1);
  });

  it('a mark also ends when whose user it is, or the record, changes, and a row changed since the page loaded isn’t marked', async () => {
    await rcUser('107', '901', null, 'Enabled', '5550100190'); await mark(itUser, 'NOBODY_HERE', '5550100190', 'Front desk');
    await db.query(`UPDATE rc_directory_users SET email = 'stranger@example.test' WHERE id = '107'`); expect((await rows())[0].known).toBeNull();
    const blake = await person('Blake', { number: '(555) 010-0143', extension: '215' }); await rcUser('102', '299', 'blake.rccmp@example.test', 'Enabled', '5550100143');
    await mark(itUser, 'EXT_DIFFERS', '5550100143', '299 is right');
    const known = async () => (await rows()).find(row => row.key === '5550100143')!;
    expect((await known()).known).not.toBeNull();
    const { seen } = await known();
    await db.query(`UPDATE existing_member_records SET "ringCentralExtension" = '217' WHERE "memberId" = $1`, [blake]);
    expect((await known()).known).toBeNull();
    await expect(compare.markKnown(itUser, { kind: 'EXT_DIFFERS', key: '5550100143', account: HOME, note: 'x', seen })).rejects.toThrow('changed or went away');
    // What is kept names nobody.
    expect((await db.query(`SELECT fingerprint FROM rc_known`)).every((row: { fingerprint: string }) => /^[0-9a-f]{64}$/.test(row.fingerprint))).toBe(true);
  });

  it('a good full read deletes ended marks, so an old one never hides the difference when it comes back', async () => {
    await person('Casey', { status: 'LEFT', number: '(555) 010-0144', extension: '216' });
    let status = 'Enabled';
    jest.spyOn(RingCentralAccount.prototype, 'listUsers').mockImplementation(() => Promise.resolve([{ id: '103', extension: '216', name: 'Casey', email: 'casey.rccmp@example.test', status, type: 'User' }]));
    jest.spyOn(RingCentralAccount.prototype, 'listNumbers').mockResolvedValue([{ numberKey: '5550100144', usageType: 'DirectNumber', userId: '103' }]);
    const marks = async () => (await db.query(`SELECT count(*)::integer AS n FROM rc_known`))[0].n as number;
    await read(); await mark(itUser, 'LEFT_ENABLED', '5550100144', 'Voicemail until Friday');
    await read(); expect(await marks()).toBe(1); expect((await rows())[0].known).not.toBeNull();
    status = 'Disabled'; await read(); expect(await marks()).toBe(0);
    status = 'Enabled'; await read(); expect((await rows())[0]).toMatchObject({ kind: 'LEFT_ENABLED', known: null });
  });

  it('a number handed over to someone here isn’t a leaver’s; one others only use still is, and names them', async () => {
    const casey = await person('Casey', { status: 'LEFT', number: '(555) 010-0144', extension: '216' }), blake = await person('Blake', { number: null, extension: null });
    await rcUser('103', '216', 'casey.rccmp@example.test', 'Enabled', '5550100144');
    await db.query(`INSERT INTO member_shared_accounts ("memberId",kind,value,"createdBy") VALUES ($1,'RINGCENTRAL','(555) 010-0144',$2)`, [blake, admin.id]);
    expect((await rows())[0]).toMatchObject({ kind: 'LEFT_ENABLED', usedBy: ['Blake Rccmp'], here: { memberId: casey } });
    // Gone from RingCentral while Blake is recorded as using it: still shown.
    await db.query(`DELETE FROM rc_numbers`); expect((await rows())[0]).toMatchObject({ kind: 'NOT_IN_RC', usedBy: ['Blake Rccmp'] });
    await db.query(`INSERT INTO rc_numbers ("numberKey","usageType","userId","readAt","connectionId") VALUES ('5550100144','DirectNumber','103',now(),$1)`, [HOME]);
    await db.query(`UPDATE member_shared_accounts SET "handedOverAt" = now() WHERE "memberId" = $1`, [blake]);
    // Still on the leaver's own user: IT moves the number, never disables Blake.
    expect((await rows())[0]).toMatchObject({ kind: 'ON_OTHER_USER', here: { memberId: blake } });
    await db.query(`UPDATE rc_directory_users SET email = 'blake.rccmp@example.test' WHERE id = '103'`); expect(await kinds()).toEqual({ 5550100144: 'MATCHING' });
  });

  it('someone’s own user whose number nobody recorded is theirs, never offered as a company line', async () => {
    const harper = await person('Harper', { number: null, extension: null }); await rcUser('111', '238', 'harper.rccmp@example.test', 'Enabled', '5550100185');
    expect((await rows())[0]).toMatchObject({ kind: 'NOT_RECORDED', here: { memberId: harper } });
    const id = await setup(harper); expect(await kinds()).toEqual({});
    await db.query(`UPDATE it_onboarding_tasks SET status = 'COMPLETED' WHERE "requestId" = $1`, [id]); expect(await kinds()).toEqual({ 5550100185: 'NOT_RECORDED' });
    await db.query(`UPDATE dispatch_members SET status = 'LEFT', "leftAt" = now() WHERE id = $1`, [harper]); expect(await kinds()).toEqual({ 5550100185: 'LEFT_ENABLED' });
    // A second number of a user whose number is recorded is no difference; a leaver's user is listed once.
    await person('Alex'); await rcUser('101', '214', 'alex.rccmp@example.test', 'Enabled', '5550100142', '5550100143');
    expect(await kinds()).toMatchObject({ 5550100142: 'MATCHING', 5550100143: 'MATCHING' });
    await db.query(`UPDATE dispatch_members SET status = 'LEFT', "leftAt" = now() WHERE "firstName" = 'Alex' AND "lastName" = 'Rccmp'`);
    expect(await kinds()).toEqual({ 5550100142: 'LEFT_ENABLED', 5550100185: 'LEFT_ENABLED' });
    // A leaver's number no user has: nobody can use it.
    await person('Casey', { status: 'LEFT', number: '(555) 010-0144' }); expect((await kinds())['5550100144']).toBeUndefined();
  });

  it('follows the register: a company line, one recorded before its holder left, and a number closed when they moved', async () => {
    const line = (key: string) => db.query(`INSERT INTO company_mailboxes (kind,"valueKey","createdBy","createdAt") VALUES ('NUMBER',$1,$2,now() - interval '5 days')`, [key, admin.id]);
    // Nobody's: listed only while RingCentral has it.
    await line('5550100190'); expect(await kinds()).toEqual({});
    await rcUser('107', '901', null, 'Enabled', '5550100190'); expect((await rows())[0]).toMatchObject({ kind: 'MATCHING', companyLine: true });
    // Recorded before Casey left, it says nothing about Casey's user.
    await line('5550100144'); await person('Casey', { status: 'LEFT', number: '(555) 010-0144' }); await rcUser('103', '216', 'casey.rccmp@example.test', 'Enabled', '5550100144');
    expect((await kinds())['5550100144']).toBe('LEFT_ENABLED');
    // Nor once their removal is finished.
    await removal((await db.query(`SELECT id FROM dispatch_members WHERE "firstName" = 'Casey' AND "lastName" = 'Rccmp'`))[0].id, { done: true }); await db.query(`UPDATE rc_directory_users SET "readAt" = now() + interval '1 minute'`); expect((await kinds())['5550100144']).toBe('LEFT_ENABLED');
    await db.query(`UPDATE company_mailboxes SET "createdAt" = now() + interval '1 minute' WHERE "valueKey" = '5550100144'`); expect((await kinds())['5550100144']).toBe('MATCHING');
    // While a removal that lists the number is open, it comes first, whenever the line was recorded.
    await db.query('UPDATE it_removal_requests SET "completedAt" = NULL'); expect((await rows()).find(row => row.key === '5550100144')).toMatchObject({ kind: 'LEFT_ENABLED', companyLine: false });
    await db.query('UPDATE it_removal_requests SET "completedAt" = now()'); expect((await kinds())['5550100144']).toBe('MATCHING');
    const blake = await person('Blake', { number: null }); await rcUser('102', '215', 'blake.earlier@example.test', 'Enabled', '5550100143');
    await db.query(`INSERT INTO member_company_accounts ("memberId","companyName","companyEmail","ringCentralNumber",status,"closedAt","createdBy") VALUES ($1,'Earlier','blake.earlier@example.test','(555) 010-0143','CLOSED',now() - interval '1 day',$2)`, [blake, admin.id]);
    expect((await rows()).find(row => row.key === '5550100143')).toMatchObject({ kind: 'NOBODY_HERE', here: { memberId: blake, name: 'Blake Rccmp' } });
    // The user keeps an email Blake still has: still IT's to turn off, never the manager's to record again.
    await db.query(`UPDATE rc_directory_users SET email = 'blake.rccmp@example.test' WHERE id = '102'`);
    expect((await rows()).find(row => row.key === '5550100143')).toMatchObject({ kind: 'NOBODY_HERE', here: { memberId: blake } });
    // Given to another user since: not Blake's, so it can be recorded as a company line.
    await db.query(`UPDATE rc_directory_users SET email = 'frontdesk@example.test' WHERE id = '102'`);
    expect((await rows()).find(row => row.key === '5550100143')).toMatchObject({ kind: 'NOBODY_HERE', here: null });
    // Also once Blake has left: the closed account says nothing about somebody else's user.
    await db.query(`UPDATE dispatch_members SET status = 'LEFT', "leftAt" = now() WHERE id = $1`, [blake]);
    expect((await rows()).find(row => row.key === '5550100143')).toMatchObject({ kind: 'NOBODY_HERE', here: null });
    await db.query(`UPDATE dispatch_members SET status = 'ACTIVE', "leftAt" = NULL WHERE id = $1`, [blake]);
    // Blake left too: a user not activated yet can still be used, and no removal lists the number.
    await db.query(`UPDATE rc_directory_users SET email = 'blake.earlier@example.test', status = 'NotActivated' WHERE id = '102'`); expect((await kinds())['5550100143']).toBeUndefined();
    await db.query(`UPDATE dispatch_members SET status = 'LEFT', "leftAt" = now() WHERE id = $1`, [blake]);
    expect((await rows()).find(row => row.key === '5550100143')).toMatchObject({ kind: 'LEFT_ENABLED', here: { memberId: blake, removalId: null } });
    // Closed there after the read (section 99): not until the next one.
    await db.query(`UPDATE member_company_accounts SET "closedAt" = now() + interval '1 minute' WHERE "memberId" = $1`, [blake]); expect((await kinds())['5550100143']).toBeUndefined();
    await db.query(`UPDATE member_company_accounts SET "closedAt" = now() - interval '1 day' WHERE "memberId" = $1`, [blake]);
    await db.query(`UPDATE rc_directory_users SET status = 'Disabled' WHERE id = '102'`); expect((await kinds())['5550100143']).toBeUndefined();
  });

  it('a leaver’s own user that is still on is listed once, whatever became of the number recorded for them (section 99)', async () => {
    const casey = await person('Casey', { status: 'LEFT', number: '(555) 010-0144', extension: '216' });
    const own = async () => (await compare.compare(admin)).rows.filter(row => row.here?.memberId === casey), count = async () => (await compare.status(itUser)).leftEnabled;
    // Their number is gone; their user has none.
    await rcUser('62000000103', '216', 'casey.rccmp@example.test'); const before = await count();
    expect(await own()).toEqual([expect.objectContaining({ kind: 'LEFT_ENABLED', ownUser: true, key: '62000000103', number: '5550100144', account: HOME, here: expect.objectContaining({ name: 'Casey Rccmp', status: 'LEFT' }), rc: expect.objectContaining({ extension: '216', state: 'ENABLED' }) })]);
    expect(before).toBeGreaterThanOrEqual(1);
    // A second number recorded for them, and the first now on a user that is off: still one row. A status the workspace doesn't know counts as on.
    await db.query(`INSERT INTO member_company_accounts ("memberId","companyName","ringCentralNumber",status,"createdBy") VALUES ($1,'Earlier','(555) 010-0145','ACTIVE',$2)`, [casey, admin.id]);
    await rcUser('104', '299', null, 'Disabled', '5550100144'); await db.query(`UPDATE rc_directory_users SET status = 'Unassigned' WHERE id = '62000000103'`);
    expect((await own()).filter(row => row.kind === 'LEFT_ENABLED')).toHaveLength(1); expect(await count()).toBe(before);
    // The number moved to Riley, who works here: Riley's own row, and Casey's user is still on.
    await person('Riley', { number: null, extension: null }); await db.query(`UPDATE rc_directory_users SET status = 'Enabled', email = 'riley.rccmp@example.test' WHERE id = '104'`);
    expect((await own()).map(row => [row.kind, row.key]).sort()).toEqual([['LEFT_ENABLED', '62000000103'], ['ON_OTHER_USER', '5550100144']]);
    await db.query(`DELETE FROM rc_numbers`); await db.query(`DELETE FROM member_company_accounts WHERE "memberId" = $1`, [casey]);
    // Marked as known under the user's own key, and only until something changes.
    const [row] = await own(); await compare.markKnown(itUser, { kind: 'LEFT_ENABLED', key: row.key, account: HOME, note: 'Kept for the voicemail.', seen: row.seen });
    expect((await own())[0].known).toMatchObject({ note: 'Kept for the voicemail.' }); expect(await count()).toBe(before - 1);
    await compare.unmarkKnown(itUser, { kind: 'LEFT_ENABLED', key: row.key, account: HOME });
    // With numbers nobody recorded on it, it is listed once by one of them.
    for (const key of ['5550100187', '5550100188']) await db.query(`INSERT INTO rc_numbers ("numberKey","usageType","userId","readAt","connectionId") VALUES ($1,'DirectNumber','62000000103',now(),$2)`, [key, HOME]);
    expect((await own()).map(entry => [entry.kind, entry.key, entry.ownUser])).toEqual([['LEFT_ENABLED', '5550100187', undefined]]);
    await db.query(`DELETE FROM rc_numbers`);
    // IT answered for the number after the read; the next read brings it back.
    const answer = (minutes: number) => db.query(`INSERT INTO account_closures (kind,"valueKey","checkedBy","checkedAt") VALUES ('NUMBER','5550100144',$1,now() + make_interval(mins => $2)) ON CONFLICT (kind,"valueKey") DO UPDATE SET "checkedAt" = EXCLUDED."checkedAt"`, [itUser.id, minutes]);
    try {
      await answer(5); expect(await own()).toEqual([]);
      await db.query(`UPDATE rc_directory_users SET "readAt" = now() + interval '10 minutes'`); expect(await own()).toHaveLength(1);
    } finally { await db.query(`DELETE FROM account_closures WHERE "valueKey" = '5550100144'`); }
    // Off, or their email is someone's here now, or an active staff sign-in: not theirs.
    await db.query(`UPDATE rc_directory_users SET status = 'Disabled' WHERE id = '62000000103'`); expect(await own()).toEqual([]);
    await db.query(`UPDATE rc_directory_users SET status = 'Enabled' WHERE id = '62000000103'`); expect(await own()).toHaveLength(1);
    await db.query(`UPDATE existing_member_records SET "companyEmail" = 'rccmp.it@example.test' WHERE "memberId" = $1`, [casey]); await db.query(`UPDATE rc_directory_users SET email = 'rccmp.it@example.test' WHERE id = '62000000103'`); expect(await own()).toEqual([]);
    await db.query(`UPDATE existing_member_records SET "companyEmail" = 'riley.rccmp@example.test' WHERE "memberId" = $1`, [casey]); await db.query(`UPDATE rc_directory_users SET email = 'riley.rccmp@example.test' WHERE id = '62000000103'`); expect(await own()).toEqual([]);
  });

  it('a leaver’s user is found by numbers nobody recorded too, until IT answers, and never while a company line is on it (section 99)', async () => {
    const casey = await person('Casey', { status: 'LEFT', number: '(555) 010-0144' });
    const own = async () => (await rows()).filter(row => row.here?.memberId === casey).map(row => [row.kind, row.key]);
    const answer = (minutes: number) => db.query(`INSERT INTO account_closures (kind,"valueKey","checkedBy","checkedAt") VALUES ('NUMBER','5550100144',$1,now() + make_interval(mins => $2))`, [itUser.id, minutes]);
    await rcUser('103', '216', 'casey.rccmp@example.test', 'Unassigned', '5550100187');
    // Someone nobody here knows, with a status the workspace doesn't: only a leaver's is listed.
    await rcUser('104', '217', 'nobody.rccmp@example.test', 'Unassigned', '5550100189');
    expect(await kinds()).toEqual({ 5550100187: 'LEFT_ENABLED' }); expect(await own()).toEqual([['LEFT_ENABLED', '5550100187']]);
    try {
      await answer(5); expect(await own()).toEqual([]);
      await db.query(`UPDATE rc_directory_users SET "readAt" = now() + interval '10 minutes'`); expect(await own()).toEqual([['LEFT_ENABLED', '5550100187']]);
    } finally { await db.query(`DELETE FROM account_closures WHERE "valueKey" = '5550100144'`); }
    // Every row, unlike rows(): a user's own row has the user's id as its key.
    const listed = async () => (await compare.compare(admin)).rows.filter(row => ['103', '5550100144', '5550100190'].includes(row.key) || row.here?.memberId === casey).map(row => [row.kind, row.key, row.companyLine]);
    // The recorded number is on the user, and recorded as a company line since they left: one row, the line's.
    await db.query(`UPDATE rc_numbers SET "numberKey" = '5550100144' WHERE "userId" = '103'`); await db.query(`UPDATE rc_directory_users SET status = 'Enabled' WHERE id = '103'`);
    expect(await own()).toEqual([['LEFT_ENABLED', '5550100144']]);
    await db.query(`INSERT INTO company_mailboxes (kind,"valueKey","createdBy","createdAt") VALUES ('NUMBER','5550100144',$1,now() + interval '1 minute')`, [admin.id]);
    expect(await listed()).toEqual([['MATCHING', '5550100144', true]]);
    // Their recorded number is gone, and their old user carries a company line nobody holds: the line's row only, never a second one for the user.
    await db.query(`DELETE FROM company_mailboxes WHERE "valueKey" = '5550100144'`); await db.query(`UPDATE rc_numbers SET "numberKey" = '5550100190' WHERE "userId" = '103'`);
    expect(await own()).toContainEqual(['LEFT_ENABLED', '5550100190']);
    await db.query(`INSERT INTO company_mailboxes (kind,"valueKey","createdBy") VALUES ('NUMBER','5550100190',$1)`, [admin.id]);
    expect(await listed()).toEqual([['MATCHING', '5550100190', true]]);
  });

  it('names the leaver whose user it is when several held the number', async () => {
    const alex = await person('Alex', { status: 'LEFT', number: '(555) 010-0144' }), casey = await person('Casey', { status: 'LEFT', number: '(555) 010-0144' });
    for (const [email, id] of [['casey.rccmp@example.test', casey], ['alex.rccmp@example.test', alex]] as const) {
      await rcUser('103', '216', email, 'Enabled', '5550100144'); expect((await rows())[0]).toMatchObject({ kind: 'LEFT_ENABLED', here: { memberId: id } });
      await db.query(`DELETE FROM rc_numbers`); await db.query(`DELETE FROM rc_directory_users`);
    }
    // Its email says nothing: the one whose account is still open.
    await removal(alex, { done: true }); await rcUser('103', '216', null, 'Enabled', '5550100144'); expect((await rows())[0]).toMatchObject({ here: { memberId: casey } });
  });

  it('a refused JWT keeps the last read on the page and refuses a new one', async () => {
    const listed = jest.spyOn(RingCentralAccount.prototype, 'listUsers'); await rcUser('107', '901', null, 'Enabled', '5550100190');
    await db.query(`UPDATE rc_connections SET "refusedAt" = now(), "refusedCode" = 'RC_TOKEN_400', "lastReadAt" = now() - interval '1 hour' WHERE id = '${HOME}'`);
    expect(await compare.compare(itUser)).toMatchObject({ on: true, refusedCode: 'RC_TOKEN_400', accounts: [{ key: HOME, paused: 'REFUSED' }] }); expect(await rows()).toHaveLength(1);
    await expect(compare.readNow(itUser, HOME)).rejects.toThrow('turned off or paused'); expect(listed).not.toHaveBeenCalled();
  });

  it('the marks go with the copy, 30 days after the last good read', async () => {
    const marks = async () => (await db.query(`SELECT count(*)::integer AS n FROM rc_known`))[0].n as number;
    await rcUser('107', '901', null, 'Enabled', '5550100190'); await mark(itUser, 'NOBODY_HERE', '5550100190', 'Front desk');
    const night = new Date(Date.now() + 29 * 86_400_000); night.setUTCHours(8, 0, 0, 0);
    await reads.tick(night); expect(await marks()).toBe(1);
    await reads.tick(new Date(night.getTime() + 2 * 86_400_000)); expect(await marks()).toBe(0);
  });

  it('Read RingCentral now reads unless one ran within the minute, and says why it couldn’t', async () => {
    const listed = jest.spyOn(RingCentralAccount.prototype, 'listUsers').mockResolvedValue([]); jest.spyOn(RingCentralAccount.prototype, 'listNumbers').mockResolvedValue([]);
    expect(await compare.readNow(itUser, HOME)).toEqual({ read: false, recent: true, users: 1, numbers: 1 }); expect(listed).not.toHaveBeenCalled();
    await db.query(`UPDATE rc_connections SET "lastReadAt" = now() - interval '2 minutes' WHERE id = '${HOME}'`);
    expect(await compare.readNow(itUser, HOME)).toEqual({ read: true, users: 0, numbers: 0 }); expect(listed).toHaveBeenCalledTimes(1);
    await db.query(`UPDATE rc_connections SET "lastReadAt" = now() - interval '2 minutes', "readingUntil" = now() + interval '1 minute' WHERE id = '${HOME}'`);
    expect(await compare.readNow(itUser, HOME)).toMatchObject({ read: false, reading: true });
    await db.query(`UPDATE rc_connections SET "readingUntil" = NULL WHERE id = '${HOME}'`); listed.mockRejectedValue(new Error('with a fictional secret'));
    expect(await compare.readNow(itUser, HOME)).toMatchObject({ read: false, failureCode: 'FAILED' });
    // Pressed again within the minute, it says the read failed, never that one just happened.
    expect(await compare.readNow(itUser, HOME)).toMatchObject({ read: false, failureCode: 'FAILED' }); expect(listed).toHaveBeenCalledTimes(2);
    await db.query(`UPDATE rc_connections SET "checksOn" = false WHERE id = '${HOME}'`);
    await expect(compare.readNow(itUser, HOME)).rejects.toThrow('turned off or paused');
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
    await person('Riley', { number: '555 010 0152', email: 'riley.rccmp@example.test' });
    await expect(save({ assignedRingCentralPhoneNumber: '(555) 010-0152', fromRingCentral: true })).rejects.toThrow('already recorded for Riley Rccmp');
    await db.query(`DELETE FROM existing_member_records WHERE "companyEmail" = 'riley.rccmp@example.test'`);
    await save({ assignedRingCentralPhoneNumber: '(555) 010-0152', fromRingCentral: true });
    expect(await fill(itUser)).toBeUndefined();
  });

  it('ignores the rows and marks of a connection that isn’t there, and one account’s clean-up leaves them (section 89, slice 1a)', async () => {
    const MC = '6f1d2c3b-0000-4000-8000-000000000089';
    await person('Alex');
    await rcUser('101', '214', 'alex.rccmp@example.test', 'Enabled', '5550100142'); await rcUser('107', '901', null, 'Enabled', '5550100190');
    await db.query(`INSERT INTO rc_directory_users (id, extension, name, email, status, type, "readAt", "connectionId") VALUES ('101','999','Mc User',NULL,'Disabled','User',now(),$1), ('201','300','Mc Desk',NULL,'Enabled','User',now(),$1)`, [MC]);
    await db.query(`INSERT INTO rc_numbers ("numberKey","usageType","userId","readAt","connectionId") VALUES ('5550100142','DirectNumber','101',now(),$1), ('5550100180','DirectNumber','201',now(),$1)`, [MC]);
    await db.query(`INSERT INTO rc_known (kind,"valueKey",fingerprint,note,"markedBy","connectionId") VALUES ('NOBODY_HERE','5550100180','x','Fictional desk',$1,$2)`, [admin.id, MC]);
    expect(await kinds()).toEqual({ 5550100142: 'MATCHING', 5550100190: 'NOBODY_HERE' });
    // Marked twice: the second replaces the first.
    await mark(itUser, 'NOBODY_HERE', '5550100190', 'Front desk'); await mark(itUser, 'NOBODY_HERE', '5550100190', 'Front desk, checked');
    expect((await rows()).find(row => row.key === '5550100190')!.known).toMatchObject({ note: 'Front desk, checked' });
    // The clean-up after a read and Not known any more leave the MC's mark.
    await (compare as unknown as { endMarks(source: object): Promise<void> }).endMarks({ id: HOME });
    await compare.unmarkKnown(itUser, { kind: 'NOBODY_HERE', key: '5550100180', account: HOME });
    expect(await db.query(`SELECT "valueKey", "connectionId" FROM rc_known ORDER BY "valueKey"`)).toEqual([{ valueKey: '5550100180', connectionId: MC }, { valueKey: '5550100190', connectionId: HOME }]);
    // The same mark, fingerprint and all, in the MC's account hides nothing here.
    await db.query(`UPDATE rc_known SET "connectionId" = $1 WHERE "valueKey" = '5550100190'`, [MC]);
    expect((await rows()).find(row => row.key === '5550100190')!.known).toBeNull();
  });

  it('two people marking one difference at the same moment both succeed', async () => {
    await rcUser('107', '901', null, 'Enabled', '5550100190');
    const { seen } = (await rows())[0], known = (user: User, note: string) => compare.markKnown(user, { kind: 'NOBODY_HERE', key: '5550100190', account: HOME, note, seen });
    for (let round = 0; round < 8; round++) {
      await db.query(`DELETE FROM rc_known`);
      expect(await Promise.all([known(admin, 'One'), known(itUser, 'Two')])).toEqual([{ marked: true }, { marked: true }]);
      expect((await db.query(`SELECT count(*)::integer AS n FROM rc_known`))[0].n).toBe(1);
    }
  });

  it('keeps one row per number, user and mark in each account', async () => {
    await rcUser('101', '214', null, 'Enabled', '5550100142');
    await expect(rcUser('101', '215', null)).rejects.toThrow('UQ_rc_directory_users_account');
    await expect(db.query(`INSERT INTO rc_numbers ("numberKey","usageType","readAt","connectionId") VALUES ('5550100142','DirectNumber',now(),$1)`, [HOME])).rejects.toThrow('UQ_rc_numbers_account');
  });
  it('shows nothing of rows with no connection, the main company’s from before it was taken out, and the next timer deletes them', async () => {
    await db.query(`INSERT INTO rc_directory_users (id, extension, name, email, status, type, "readAt") VALUES ('107','901','Old Main',NULL,'Enabled','User',now())`);
    await db.query(`INSERT INTO rc_numbers ("numberKey","usageType","userId","readAt") VALUES ('5550100191','DirectNumber','107',now())`);
    await db.query(`INSERT INTO rc_known (kind,"valueKey",fingerprint,note,"markedBy") VALUES ('NOBODY_HERE','5550100191','x','Old main',$1)`, [admin.id]);
    await rcUser('101', '214', null, 'Enabled', '5550100190');
    expect(await kinds()).toEqual({ 5550100190: 'NOBODY_HERE' });
    const night = new Date(); night.setUTCHours(8, 0, 0, 0); await reads.tick(night);
    for (const table of ['rc_directory_users', 'rc_numbers', 'rc_known']) expect(await db.query(`SELECT 1 FROM ${table} WHERE "connectionId" IS NULL`)).toEqual([]);
    expect(await kinds()).toEqual({ 5550100190: 'NOBODY_HERE' });
  });

  describe('Each MC’s own account (section 89, slice 2b)', () => {
    const connected: Record<string, { mc: string; id: string }> = {};
    /** An MC whose RingCentral is connected, its checks on and read a moment ago, with its Google domain. */
    const mcAccount = async (name: 'Lakeside' | 'Ridgeline', over: { read?: boolean; checksOn?: boolean } = {}) => {
      const mc = (await db.query(`INSERT INTO mcs (name, "nameKey") VALUES ($1::varchar, lower($1::varchar)) ON CONFLICT ("nameKey") DO UPDATE SET "archivedAt" = NULL RETURNING id`, [`${name} Rccmp`]))[0].id as string;
      const id = (await db.query(`INSERT INTO rc_connections ("mcId","clientId","secretCiphertext","jwtCiphertext","checksOn","testPassedAt","lastReadAt","lastGoodReadAt","lastReadUsers","lastReadNumbers") VALUES ($1,$2,'x','x',$3,now(),$4,$4,3,3) RETURNING id`,
        [mc, `rccmp-${name}-client`, over.checksOn ?? true, over.read === false ? null : new Date(Date.now() - 2000)]))[0].id as string;
      await db.query(`INSERT INTO google_connections (domain,"mcId","serviceAccount","keyCiphertext") VALUES ($1,$2,$3,'x')`, [`${name.toLowerCase()}.example.test`, mc, `reader@${name.toLowerCase()}.example.test`]);
      return connected[name] = { mc, id };
    };
    const clearMcs = async () => {
      const mcs = `SELECT id FROM mcs WHERE "nameKey" LIKE '% rccmp'`;
      await db.query(`DELETE FROM rc_connections WHERE "mcId" IN (${mcs})`); await db.query(`DELETE FROM google_connections WHERE "mcId" IN (${mcs})`);
      await db.query(`DELETE FROM member_company_accounts WHERE "memberId" IN (SELECT id FROM dispatch_members WHERE "lastName" = 'Rccmp')`);
      await db.query(`DELETE FROM mcs WHERE "nameKey" LIKE '% rccmp'`);
    };
    beforeEach(clearMcs); afterAll(clearMcs);
    const mcUser = async (connection: string, id: string, extension: string, email: string | null, status: string, ...keys: string[]) => {
      await db.query(`INSERT INTO rc_directory_users (id, extension, name, email, status, type, "readAt", "connectionId") VALUES ($1,$2,$3,$4,$5,'User',now(),$6)`, [id, extension, `User ${id}`, email, status, connection]);
      for (const key of keys) await db.query(`INSERT INTO rc_numbers ("numberKey","usageType","userId","readAt","connectionId") VALUES ($1,'DirectNumber',$2,now(),$3)`, [key, id, connection]);
    };
    /** Kind and account of each number, by its key. */
    const placed = async () => Object.fromEntries((await rows()).map(row => [row.key, [row.kind, row.account, row.mcName ?? null]]));
    const one = async (key: string) => (await rows()).find(row => row.key === key)!;
    /** Leaves only the MCs a test connects: nobody's Google Workspace is at the main company's own domain, as in production. */
    const onlyThese = () => removeRcAccount(db, 'example.test');
    const atCompany = (memberId: string, mc: string, number: string, email: string | null = null) => db.query(`INSERT INTO member_company_accounts ("memberId","mcId","companyEmail","ringCentralNumber","createdBy") VALUES ($1,$2,$3,$4,$5)`, [memberId, mc, email, number, admin.id]);
    const marked = async () => (await db.query(`SELECT "valueKey" AS key, "connectionId" AS account FROM rc_known ORDER BY 1, 2`)) as { key: string; account: string | null }[];

    it('compares each number with the account it is in, and names every kind of difference there', async () => {
      const { id } = await mcAccount('Lakeside');
      // The same extension and user ids in both accounts: nothing of one is taken for the other's.
      await person('Alex', { number: '(555) 010-0142', extension: '214' }); await rcUser('101', '214', 'alex.rccmp@example.test', 'Enabled', '5550100142');
      await person('Blake', { number: '(555) 010-0143', extension: '215', email: 'blake@lakeside.example.test' }); await mcUser(id, '101', '299', 'blake@lakeside.example.test', 'Enabled', '5550100143');
      await person('Casey', { status: 'LEFT', number: '(555) 010-0144', extension: '216', email: 'casey@lakeside.example.test' }); await mcUser(id, '103', '216', 'casey@lakeside.example.test', 'Enabled', '5550100144');
      await person('Drew', { number: '(555) 010-0145', extension: '217', email: 'drew@lakeside.example.test' }); await mcUser(id, '104', '217', 'drew@lakeside.example.test', 'Disabled', '5550100145');
      await person('Emery', { number: '(555) 010-0146', extension: '214', email: 'emery@lakeside.example.test' }); await mcUser(id, '105', '214', 'emery@lakeside.example.test', 'Enabled', '5550100148');
      await person('Finley', { number: '(555) 010-0147', extension: '219', email: 'finley@lakeside.example.test' }); await mcUser(id, '106', '219', 'other@lakeside.example.test', 'Enabled', '5550100147');
      await mcUser(id, '107', '100', null, 'Enabled', '5550100190');
      expect(await placed()).toEqual({ 5550100142: ['MATCHING', HOME, null], 5550100143: ['EXT_DIFFERS', id, null], 5550100144: ['LEFT_ENABLED', id, null], 5550100145: ['DISABLED_WORKING', id, null],
        5550100146: ['NOT_IN_RC', id, null], 5550100147: ['ON_OTHER_USER', id, null], 5550100148: ['NOT_RECORDED', id, null], 5550100190: ['NOBODY_HERE', id, null] });
      // The recorded extension is looked up in the same account.
      expect((await one('5550100146')).extensionHas).toBe('5550100148');
      expect((await compare.status(itUser)).leftEnabled).toBeGreaterThanOrEqual(1);
      const page = await compare.compare(itUser);
      expect(page.accounts.map(({ key, mcName, paused, users }) => ({ key, mcName, paused, users }))).toEqual([{ key: HOME, mcName: 'Aspen Home', paused: null, users: 1 }, { key: id, mcName: 'Lakeside Rccmp', paused: 'UNREADABLE', users: 3 }]);
    });

    it('expects a missing number where the person’s account or email says, and calls it missing only in an account that was read', async () => {
      const lake = await mcAccount('Lakeside'), ridge = await mcAccount('Ridgeline', { read: false });
      const alex = await person('Alex', { number: null, extension: null, email: 'alex@lakeside.example.test' }); await atCompany(alex, ridge.mc, '(555) 010-0151', 'alex@ridgeline.example.test');
      await person('Blake', { number: '(555) 010-0152', email: 'blake@lakeside.example.test' });
      await person('Casey', { number: '(555) 010-0153', email: 'casey@example.test' }); await person('Drew', { number: '(555) 010-0154', email: 'drew@elsewhere.test' }); await person('Emery', { number: '(555) 010-0155', email: null });
      expect(await placed()).toEqual({ 5550100151: ['NOT_CHECKED', null, 'Ridgeline Rccmp'], 5550100152: ['NOT_IN_RC', lake.id, null], 5550100153: ['NOT_IN_RC', HOME, null], 5550100154: ['NOT_CHECKED', null, null], 5550100155: ['NOT_CHECKED', null, null] });
      await db.query(`UPDATE rc_connections SET "lastGoodReadAt" = now() WHERE id = $1`, [ridge.id]); expect((await one('5550100151'))).toMatchObject({ kind: 'NOT_IN_RC', account: ridge.id });
      // Their own number isn't expected at the MC of another account of theirs.
      await atCompany((await db.query(`SELECT id FROM dispatch_members WHERE "firstName" = 'Casey' AND "lastName" = 'Rccmp'`))[0].id, ridge.mc, '(555) 010-0157', 'casey@ridgeline.example.test');
      expect(await one('5550100153')).toMatchObject({ kind: 'NOT_IN_RC', account: HOME });
      // As on a checklist: an open account at an MC with their own email names that MC, its Google Workspace connected or not.
      const harper = await person('Harper', { number: '(555) 010-0158', email: 'harper@elsewhere.test' }); await atCompany(harper, ridge.mc, '(555) 010-0159', 'harper@elsewhere.test');
      expect(await one('5550100158')).toMatchObject({ kind: 'NOT_IN_RC', account: ridge.id });
      // Held only through an account at a company typed in, not one of our MCs: that company's, never missing at their own MC.
      const indigo = await person('Indigo', { number: null, extension: null, email: 'indigo@lakeside.example.test' });
      await db.query(`INSERT INTO member_company_accounts ("memberId","companyName","ringCentralNumber","createdBy") VALUES ($1,'Harbor Rccmp','(555) 010-0156',$2)`, [indigo, admin.id]);
      expect(await one('5550100156')).toMatchObject({ kind: 'NOT_CHECKED', reason: 'OTHER_COMPANY', account: null }); expect((await one('5550100156')).mcName ?? null).toBeNull();
      await db.query(`UPDATE rc_connections SET "checksOn" = false WHERE id = $1`, [lake.id]);
      expect(await one('5550100152')).toMatchObject({ kind: 'NOT_CHECKED', reason: 'OTHER_COMPANY', mcName: 'Lakeside Rccmp' });
      expect((await compare.compare(admin)).checksOff).toEqual(['Lakeside Rccmp']);
    });

    it('with nobody’s Google Workspace at the main company’s domain, as production, shows the MCs and says when nobody knows whose a number is', async () => {
      const { id } = await mcAccount('Lakeside'); await onlyThese();
      await person('Alex', { number: '(555) 010-0142' }); await person('Blake', { number: '(555) 010-0143', email: 'blake@lakeside.example.test' }); await mcUser(id, '1', '214', 'blake@lakeside.example.test', 'Enabled', '5550100143');
      await db.query(`INSERT INTO company_mailboxes (kind,"valueKey","createdBy") VALUES ('NUMBER','5550100190',$1)`, [admin.id]);
      expect((await rows()).map(row => [row.key, row.kind, row.reason])).toEqual([['5550100142', 'NOT_CHECKED', 'NO_ACCOUNT'], ['5550100143', 'MATCHING', null]]);
      const page = await compare.compare(admin); expect(page).toMatchObject({ on: true, users: 3 }); expect(page.accounts.map(account => account.key)).toEqual([id]);
      await db.query(`UPDATE rc_connections SET "checksOn" = false`); expect(await compare.compare(admin)).toMatchObject({ on: false, accounts: [], rows: [] });
    });

    it('names a number on someone else’s user, also when both emails are at the main company’s domain, which no MC’s Google Workspace has', async () => {
      const { id } = await mcAccount('Lakeside'); await onlyThese();
      await person('Alex', { number: '(555) 010-0142', extension: '214' }); await mcUser(id, '1', '214', 'someone.else@example.test', 'Enabled', '5550100142');
      // An address outside the company says nothing about whose user it is.
      await person('Blake', { number: '(555) 010-0143', extension: '215' }); await mcUser(id, '2', '215', 'blake@personal.example.org', 'Enabled', '5550100143');
      expect(await placed()).toMatchObject({ 5550100142: ['ON_OTHER_USER', id, null], 5550100143: ['MATCHING', id, null] });
    });

    it('finds whose a missing number is by the email only one MC’s read has', async () => {
      const lake = await mcAccount('Lakeside'), ridge = await mcAccount('Ridgeline');
      await person('Alex', { number: '(555) 010-0142', extension: '214', email: 'alex.rccmp@example.test' }); await mcUser(lake.id, '1', '214', 'alex.rccmp@example.test', 'Enabled', '5550100149');
      const says = () => one('5550100142');
      // The MC whose Google Workspace is at that domain, where there is one, comes first.
      expect(await says()).toMatchObject({ kind: 'NOT_IN_RC', account: HOME });
      await onlyThese();
      expect(await says()).toMatchObject({ kind: 'NOT_IN_RC', account: lake.id, reason: null, extensionHas: '5550100149' });
      // Their account at another company still comes first.
      const alex = (await db.query(`SELECT id FROM dispatch_members WHERE "firstName" = 'Alex' AND "lastName" = 'Rccmp'`))[0].id;
      await atCompany(alex, ridge.mc, '(555) 010-0142'); expect(await says()).toMatchObject({ kind: 'NOT_IN_RC', account: ridge.id });
      await db.query(`DELETE FROM member_company_accounts WHERE "memberId" = $1`, [alex]);
      // In two accounts' reads nobody knows, and one whose checks are off says nothing.
      await mcUser(ridge.id, '1', '300', 'alex.rccmp@example.test', 'Enabled'); expect(await says()).toMatchObject({ kind: 'NOT_CHECKED', reason: 'NO_ACCOUNT', account: null });
      await db.query(`UPDATE rc_connections SET "checksOn" = false WHERE id = $1`, [ridge.id]); expect(await says()).toMatchObject({ kind: 'NOT_IN_RC', account: lake.id });
      // A number held only at a company typed in isn't expected where their own email is.
      await db.query(`INSERT INTO member_company_accounts ("memberId","companyName","ringCentralNumber","createdBy") VALUES ($1,'Harbor Rccmp','(555) 010-0156',$2)`, [alex, admin.id]);
      expect(await one('5550100156')).toMatchObject({ kind: 'NOT_CHECKED', reason: 'OTHER_COMPANY', account: null });
    });

    it('shows a number two accounts hold once, with what each says, until one drops it; a leaver who can still use it comes first', async () => {
      const { id } = await mcAccount('Lakeside');
      await person('Morgan', { number: '(555) 010-0161', extension: '130', email: 'morgan@lakeside.example.test' });
      await mcUser(id, '5', '130', 'morgan@lakeside.example.test', 'Enabled', '5550100161'); await rcUser('5', '260', null, 'Enabled', '5550100161');
      const row = await one('5550100161');
      expect((await rows()).filter(entry => entry.key === '5550100161')).toHaveLength(1);
      expect(row).toMatchObject({ kind: 'TWO_ACCOUNTS', account: HOME, here: { name: 'Morgan Rccmp' }, sides: [{ account: HOME, rc: { extension: '260' } }, { account: id, rc: { extension: '130', state: 'ENABLED' } }] });
      await compare.markKnown(itUser, { kind: 'TWO_ACCOUNTS', key: row.key, account: HOME, seen: row.seen, note: 'Moving this week' }); expect((await one('5550100161')).known!.note).toBe('Moving this week');
      // Either side changing ends the mark.
      await db.query(`UPDATE rc_directory_users SET extension = '131' WHERE id = '5' AND "connectionId" = $1`, [id]); expect((await one('5550100161')).known).toBeNull();
      await db.query(`UPDATE dispatch_members SET status = 'LEFT', "leftAt" = now() WHERE "firstName" = 'Morgan' AND "lastName" = 'Rccmp'`);
      expect((await rows()).filter(entry => entry.key === '5550100161').map(entry => entry.kind)).toEqual(['LEFT_ENABLED', 'LEFT_ENABLED']);
      // Marked in one account, it stays open in the other: Needs you counts what is left.
      await db.query('DELETE FROM rc_known');
      const before = (await compare.status(itUser)).leftEnabled, theirs = async (account: string) => (await rows()).find(entry => entry.key === '5550100161' && entry.account === account);
      await compare.markKnown(itUser, { kind: 'LEFT_ENABLED', key: '5550100161', account: id, seen: (await theirs(id))!.seen, note: 'Their desk phone' });
      expect((await compare.status(itUser)).leftEnabled).toBe(before - 1); expect((await theirs(id))!.known!.note).toBe('Their desk phone'); expect((await theirs(HOME))!.known).toBeNull();
      await compare.markKnown(itUser, { kind: 'LEFT_ENABLED', key: '5550100161', account: HOME, seen: (await theirs(HOME))!.seen, note: 'Being moved' });
      expect(new Set((await marked()).map(entry => entry.account))).toEqual(new Set([id, HOME])); expect((await compare.status(itUser)).leftEnabled).toBe(before - 2);
      // Disabled in one of the two: still enabled only where it is.
      await db.query(`UPDATE rc_directory_users SET status = 'Disabled' WHERE id = '5' AND "connectionId" = '${HOME}'`);
      expect((await rows()).filter(entry => entry.key === '5550100161').map(entry => [entry.kind, entry.account])).toEqual([['LEFT_ENABLED', id]]);
      await db.query(`UPDATE rc_directory_users SET status = 'Enabled' WHERE id = '5' AND "connectionId" = '${HOME}'`);
      await db.query(`UPDATE dispatch_members SET status = 'ACTIVE', "leftAt" = NULL WHERE "firstName" = 'Morgan' AND "lastName" = 'Rccmp'`);
      await db.query(`DELETE FROM rc_numbers WHERE "connectionId" = '${HOME}'`); expect(await one('5550100161')).toMatchObject({ kind: 'EXT_DIFFERS', account: id });
    });

    it('a company line whose former holders left is never missing: no account is known to be its own', async () => {
      const alex = await person('Alex', { status: 'LEFT', number: '(555) 010-0190', email: null }); await db.query(`UPDATE dispatch_members SET "leftAt" = now() - interval '2 days' WHERE id = $1`, [alex]);
      await db.query(`INSERT INTO company_mailboxes (kind,"valueKey","createdBy") VALUES ('NUMBER','5550100190',$1)`, [admin.id]);
      expect(await one('5550100190')).toMatchObject({ kind: 'NOT_CHECKED', reason: 'NO_ACCOUNT', account: null, companyLine: true });
    });

    it('keeps a mark in its own account: another’s same number, Not known any more, clean-up and checks off touch only theirs', async () => {
      const lake = await mcAccount('Lakeside'), ridge = await mcAccount('Ridgeline');
      await mcUser(lake.id, '1', '100', null, 'Enabled', '5550100190'); await mcUser(ridge.id, '1', '100', null, 'Enabled', '5550100191');
      const known = async (key: string, account: string) => compare.markKnown(itUser, { kind: 'NOBODY_HERE', key, account, seen: (await one(key)).seen, note: 'Front desk' });
      await expect(known('5550100190', ridge.id)).rejects.toThrow('changed or went away');
      await known('5550100190', lake.id); await known('5550100191', ridge.id);
      expect(await marked()).toEqual([{ key: '5550100190', account: lake.id }, { key: '5550100191', account: ridge.id }]); expect((await one('5550100190')).known).not.toBeNull();
      await compare.unmarkKnown(itUser, { kind: 'NOBODY_HERE', key: '5550100190', account: ridge.id }); expect(await marked()).toHaveLength(2);
      // Both differences go; the read of one account ends only its own mark.
      await db.query(`UPDATE rc_directory_users SET status = 'Disabled'`);
      await (compare as unknown as { endMarks(source: object): Promise<void> }).endMarks({ id: lake.id }); expect(await marked()).toEqual([{ key: '5550100191', account: ridge.id }]);
      await compare.unmarkKnown(itUser, { kind: 'NOBODY_HERE', key: '5550100191', account: ridge.id }); expect(await marked()).toEqual([]);
    });

    it('leaves no mark when the checks go off, or the connection is removed, while it is being saved', async () => {
      const { id } = await mcAccount('Lakeside'); await mcUser(id, '1', '100', null, 'Enabled', '5550100190');
      const { seen } = await one('5550100190'), connections = RingCentralAccounts.prototype.connections;
      for (const change of [`"checksOn" = false`, `"checksOn" = false, "removedAt" = now(), "secretCiphertext" = NULL, "jwtCiphertext" = NULL`]) {
        // Listed as it was, then changed before the mark is written.
        jest.spyOn(RingCentralAccounts.prototype, 'connections').mockImplementationOnce(async function (this: RingCentralAccounts) { const sources = await connections.call(this); await db.query(`UPDATE rc_connections SET ${change} WHERE id = $1`, [id]); return sources; });
        await expect(compare.markKnown(itUser, { kind: 'NOBODY_HERE', key: '5550100190', account: id, seen, note: 'x' })).rejects.toThrow('changed or went away'); expect(await marked()).toEqual([]);
        await db.query(`UPDATE rc_connections SET "checksOn" = true WHERE id = $1 AND "removedAt" IS NULL`, [id]);
      }
    });

    it('shows the emergency administrator nothing of any MC’s account', async () => {
      const { id } = await mcAccount('Lakeside'); await mcAccount('Ridgeline', { checksOn: false }); await mcUser(id, '77', '130', 'secret@lakeside.example.test', 'Enabled', '5550100161');
      await person('Morgan', { number: '(555) 010-0161', extension: '130' });
      const page = await compare.compare({ ...admin, emergency: true } as User);
      expect(page).toMatchObject({ on: false, accounts: [], checksOff: [], rows: [], users: null, lastReadAt: null });
      expect(await compare.status({ ...admin, emergency: true } as User)).toEqual({ on: false, leftEnabled: 0 });
      expect(JSON.stringify(await compare.compare(admin))).toContain('secret@lakeside.example.test');
    });

    it('Read all now reads every account that may be read, says which were left out, and one that fails stops no other', async () => {
      const lake = await mcAccount('Lakeside'), ridge = await mcAccount('Ridgeline'); await mcAccountPaused(ridge.id);
      const users = [{ id: '1', extension: '100', name: 'Desk', email: null, status: 'Enabled', type: 'User' }], fake = { onlyEmails: [], listUsers: jest.fn().mockResolvedValue(users), listNumbers: jest.fn().mockResolvedValue([{ numberKey: '5550100190', usageType: 'DirectNumber', userId: '1' }]) };
      jest.spyOn(RingCentralAccounts.prototype, 'account').mockImplementation(row => (row.id === HOME ? { onlyEmails: [], listUsers: () => Promise.reject(new Error('down')) } : fake) as never);
      await db.query(`UPDATE rc_connections SET "lastReadAt" = now() - interval '2 minutes' WHERE id = '${HOME}'`); await db.query(`UPDATE rc_connections SET "lastReadAt" = now() - interval '2 minutes' WHERE id = $1`, [lake.id]);
      // A mark whose difference this read ends.
      await db.query(`INSERT INTO rc_known (kind,"valueKey",fingerprint,note,"markedBy","connectionId") VALUES ('NOBODY_HERE','5550100199','x','Fictional',$1,$2)`, [admin.id, lake.id]);
      expect(await compare.readNow(itUser, 'all')).toEqual({ reads: [{ account: HOME, mcName: 'Aspen Home', read: false, failureCode: 'FAILED' }, { account: lake.id, mcName: 'Lakeside Rccmp', read: true },
        { account: ridge.id, mcName: 'Ridgeline Rccmp', read: false, paused: 'REFUSED', refusedCode: 'RC_TOKEN_400' }] });
      expect(await one('5550100190')).toMatchObject({ kind: 'NOBODY_HERE', account: lake.id }); expect(await marked()).toEqual([]);
      // Within the minute, one account's own: the counts of that read.
      expect(await compare.readNow(itUser, lake.id)).toEqual({ read: false, recent: true, users: 1, numbers: 1 }); expect(fake.listUsers).toHaveBeenCalledTimes(1);
      await expect(compare.readNow(itUser, ridge.id)).rejects.toThrow('turned off or paused'); await expect(compare.readNow(itUser, '6f1d2c3b-0000-4000-8000-000000000099')).rejects.toThrow('removed');
      await db.query(`UPDATE rc_connections SET "checksOn" = false`);
      await expect(compare.readNow(itUser, 'all')).rejects.toThrow('every RingCentral account’s checks are off');
    });
    const mcAccountPaused = (id: string) => db.query(`UPDATE rc_connections SET "refusedAt" = now(), "refusedCode" = 'RC_TOKEN_400' WHERE id = $1`, [id]);

    it('refuses to roll back while an MC’s account has a mark, then takes one mark per number again', async () => {
      const name = 'RingCentralMarksPerAccount1793980000000', names = migrationNames(db), put = (account: string | null) => db.query(`INSERT INTO rc_known (kind,"valueKey",fingerprint,note,"markedBy","connectionId") VALUES ('NOBODY_HERE','5550100190','x','Front desk',$1,$2)`, [admin.id, account]);
      await undoTo(db, name); await put(null); await put('6f1d2c3b-0000-4000-8000-000000000089');
      await expect(db.undoLastMigration()).rejects.toThrow('Refusing to roll back');
      await db.query(`DELETE FROM rc_known WHERE "connectionId" IS NOT NULL`);
      const previous = names[names.indexOf(name) - 1]; await undoTo(db, previous); expect(await latestApplied(db)).toBe(previous);
      await expect(put('6f1d2c3b-0000-4000-8000-000000000089')).rejects.toThrow('UQ_rc_known'); expect(await marked()).toHaveLength(1);
      await db.runMigrations(); expect(await latestApplied(db)).toBe(newestMigration(db));
    });
  });

  it('refuses to roll the accounts back while an MC has a row in any table, then rolls back and forward again', async () => {
    const MC = '6f1d2c3b-0000-4000-8000-000000000089', names = migrationNames(db), name = 'RingCentralPerAccount1793940000000';
    await db.query(`DELETE FROM rc_connections`); await undoTo(db, name);
    const oldUser = (extension: string) => db.query(`INSERT INTO rc_directory_users (id, extension, status, type, "readAt") VALUES ('101',$1,'Enabled','User',now())`, [extension]);
    await oldUser('214'); await db.query(`INSERT INTO rc_numbers ("numberKey","usageType","userId","readAt") VALUES ('5550100142','DirectNumber','101',now())`);
    for (const insert of [`INSERT INTO rc_directory_users (id, status, type, "readAt", "connectionId") VALUES ('101','Enabled','User',now(),'${MC}')`, `INSERT INTO rc_numbers ("numberKey","usageType","readAt","connectionId") VALUES ('5550100142','DirectNumber',now(),'${MC}')`,
      `INSERT INTO rc_known (kind,"valueKey",fingerprint,note,"markedBy","connectionId") VALUES ('NOBODY_HERE','5550100190','x','Fictional','${admin.id}','${MC}')`]) {
      await db.query(insert);
      await expect(db.undoLastMigration()).rejects.toThrow('Refusing to roll back');
      for (const table of ['rc_directory_users', 'rc_numbers', 'rc_known']) await db.query(`DELETE FROM ${table} WHERE "connectionId" IS NOT NULL`);
    }
    const previous = names[names.indexOf(name) - 1];
    await undoTo(db, previous); expect(await latestApplied(db)).toBe(previous);
    // The old keys hold again, over the rows that were there.
    await expect(oldUser('215')).rejects.toThrow('rc_directory_users_pkey');
    await db.runMigrations(); expect(await latestApplied(db)).toBe(newestMigration(db));
    expect((await db.query(`SELECT count(*)::integer AS n FROM rc_numbers`))[0].n).toBe(1);
  });

  it('refuses to roll back while a difference is marked, then rolls back and forward again', async () => {
    const names = migrationNames(db), previous = names[names.indexOf('RingCentralKnown1793910000000') - 1];
    await db.query(`DELETE FROM rc_connections`); await db.query(`INSERT INTO rc_known (kind,"valueKey",fingerprint,note,"markedBy") VALUES ('NOBODY_HERE','5550100190','x','Front desk',$1)`, [admin.id]);
    await undoTo(db, 'RingCentralKnown1793910000000');
    await expect(db.undoLastMigration()).rejects.toThrow('Refusing to roll back');
    await db.query(`DELETE FROM rc_known`);
    await undoTo(db, previous); expect(await latestApplied(db)).toBe(previous);
    await db.runMigrations(); expect(await latestApplied(db)).toBe(newestMigration(db));
  });
});
