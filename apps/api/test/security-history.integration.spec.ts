// Section 94 slice 1: GET security/history, every security event a page at a time, by tab, by name or for one person.
import { randomBytes } from 'node:crypto';
import { INestApplication } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { Test } from '@nestjs/testing';
import { TypeOrmModule } from '@nestjs/typeorm';
import request from 'supertest';
import { DataSource } from 'typeorm';
import { validateEnvironment } from '../src/config/environment';
import { databaseOptions } from '../src/database/options';
import { configureApp } from '../src/common/configure-app';
import { AuthModule } from '../src/modules/auth/auth.module';
import { SecurityEventType } from '../src/modules/auth/mfa.entity';
import { hashPassword } from '../src/modules/auth/password';
import { HISTORY_KINDS } from '../src/modules/auth/security-history';
import { installSessions } from '../src/modules/auth/session';
import { Role, User, UserStatus } from '../src/modules/users/user.entity';
import { completeMfa, enrolForTest } from './mfa-helpers';
import { clearTables } from './clear-tables';

interface Event { id: string; type: string; account: string | null; actor: string | null; self: boolean; metadata: Record<string, unknown> }
interface Page { events: Event[]; total: number; page: number; pageCount: number; pageSize: number; person: { firstName: string; workedAs: string | null } | null }
type Key = 'admin' | 'riley' | 'namesake' | 'sam';
const integration = process.env.TEST_DATABASE_URL ? describe : describe.skip;
integration('Security history (section 94, isolated PostgreSQL database only)', () => {
  let app: INestApplication, db: DataSource, closeSessions: () => Promise<void>, admin: ReturnType<typeof request.agent>;
  const password = randomBytes(24).toString('base64url');
  const env = validateEnvironment({ NODE_ENV: 'test', DATABASE_URL: process.env.TEST_DATABASE_URL ?? 'postgresql://localhost/operations_m2_test',
    CORS_ORIGINS: 'http://localhost:3000', WEB_ORIGIN: 'http://localhost:3000', SESSION_SECRET: randomBytes(32).toString('hex'),
    BFF_SHARED_SECRET: randomBytes(32).toString('hex'), SESSION_TTL_SECONDS: 3600, MFA_ENCRYPTION_KEY: randomBytes(32).toString('base64') });
  const headers = { 'x-workspace-key': env.BFF_SHARED_SECRET, origin: env.WEB_ORIGIN, 'x-csrf-protection': '1' };
  const users: Record<Key, User> = {} as never;
  const read = async (query: Record<string, string> = {}) => (await admin.get('/api/security/history').query(query).set(headers).expect(200)).body as Page;
  const add = (type: string, user: Key, actor: Key | null = null, metadata: object = {}, minutesAgo = 0) =>
    db.query(`INSERT INTO staff_security_events ("userId", "actorId", type, metadata, "createdAt") VALUES ($1, $2, $3, $4, now() - $5 * interval '1 minute')`, [users[user].id, actor && users[actor].id, type, JSON.stringify(metadata), minutesAgo]);

  beforeAll(async () => {
    if (!new URL(env.DATABASE_URL).pathname.endsWith('_test')) throw new Error('TEST_DATABASE_URL must name a dedicated database ending in _test');
    db = await new DataSource(databaseOptions(env)).initialize();
    await db.runMigrations();
    await clearTables(db, 'TRUNCATE staff_sessions, login_attempts, users CASCADE');
    const passwordHash = await hashPassword(password);
    for (const [key, role, firstName, lastName] of [['admin', Role.SYSTEM_ADMIN, 'Morgan', 'Ellis'], ['riley', Role.IT_SPECIALIST, 'Riley', 'Stone'], ['namesake', Role.DISPATCHER_MANAGER, 'Riley', 'Stone'], ['sam', Role.SYSTEM_ADMIN, 'Sam', 'Reed']] as const)
      users[key] = await db.getRepository(User).save({ firstName, lastName, email: `history.${key}@example.test`, role, status: UserStatus.ACTIVE, passwordHash });
    const module = await Test.createTestingModule({ imports: [ConfigModule.forRoot({ isGlobal: true, ignoreEnvFile: true, load: [() => env] }), TypeOrmModule.forRoot(databaseOptions(env)), AuthModule] }).compile();
    app = module.createNestApplication();
    closeSessions = installSessions(app, env);
    configureApp(app, env.CORS_ORIGINS);
    await app.init();
    const secret = await enrolForTest(db, env.MFA_ENCRYPTION_KEY!, users.admin.id);
    admin = request.agent(app.getHttpServer());
    await admin.post('/api/auth/login').set(headers).send({ email: users.admin.email, password }).expect(200);
    expect((await completeMfa(admin, headers, db, users.admin.id, secret)).status).toBe(200);
  }, 30000);
  beforeEach(() => db.query('TRUNCATE staff_security_events'));
  afterAll(async () => { if (closeSessions) await closeSessions(); if (app) await app.close(); if (db?.isInitialized) await db.destroy(); });

  it('pages through events of one moment without skipping or repeating one, and shows the last page past the end', async () => {
    await db.query(`INSERT INTO staff_security_events ("userId", type, "createdAt") SELECT $1, 'PASSWORD_CHANGED', '2026-03-03T10:00:00Z' FROM generate_series(1, 120)`, [users.riley.id]);
    const pages = [await read(), await read({ page: '2' }), await read({ page: '3' })];
    expect(pages.map(page => [page.page, page.events.length, page.total, page.pageCount, page.pageSize])).toEqual([[1, 50, 120, 3, 50], [2, 50, 120, 3, 50], [3, 20, 120, 3, 50]]);
    // By id within one moment, across the pages' edges too.
    const ids = pages.flatMap(page => page.events.map(event => event.id));
    expect(new Set(ids).size).toBe(120);
    expect(ids).toEqual([...ids].sort().reverse());
    const past = await read({ page: '99' });
    expect([past.page, past.events]).toEqual([3, pages[2].events]);
    await db.query('TRUNCATE staff_security_events');
    expect(await read({ page: '4' })).toEqual({ events: [], total: 0, page: 1, pageCount: 1, pageSize: 50, person: null });
  });

  it('puts every kind on one tab, newest first, and leaves out sign-ins on trusted devices until asked', async () => {
    const kinds = Object.values(SecurityEventType);
    for (const [index, type] of kinds.entries()) await add(type, 'riley', null, {}, index);
    const typesOf = async (query: Record<string, string>) => (await read(query)).events.map(event => event.type);
    expect(await typesOf({ devices: 'true' })).toEqual(kinds);
    expect(await typesOf({})).toEqual(kinds.filter(kind => kind !== SecurityEventType.TRUSTED_DEVICE_USED));
    for (const tab of ['ACCOUNTS', 'WAYS_IN', 'SIGN_INS', 'SETTINGS']) expect(await typesOf({ tab, devices: 'true' })).toEqual(kinds.filter(kind => HISTORY_KINDS[kind].tab === tab));
    expect(await typesOf({ tab: 'SIGN_INS' })).not.toContain('TRUSTED_DEVICE_USED');
    // A kind written by a newer version: under All only.
    await add('SOMETHING_NEWER', 'riley', null, { secret: 'x' });
    expect((await read()).events[0]).toMatchObject({ type: 'SOMETHING_NEWER', metadata: {} });
  });

  it('finds a name as the account or as the one who did it, and one person never mixes with a namesake', async () => {
    await add('USER_EMAIL_CHANGED', 'riley', 'admin', {}, 4); await add('PASSWORD_CHANGED', 'namesake', 'namesake', {}, 3); await add('USER_NAME_CHANGED', 'namesake', 'riley', {}, 2); await add('MFA_LOCKED_OUT', 'sam', null, {}, 1);
    const found = async (query: Record<string, string>) => (await read(query)).events.map(event => event.type);
    expect(await found({ search: ' riley  STONE ' })).toEqual(['USER_NAME_CHANGED', 'PASSWORD_CHANGED', 'USER_EMAIL_CHANGED']);
    expect(await found({ search: 'ellis' })).toEqual(['USER_EMAIL_CHANGED']);
    expect(await found({ search: '%' })).toEqual([]);
    expect(await found({ person: users.riley.id })).toEqual(['USER_NAME_CHANGED', 'USER_EMAIL_CHANGED']);
    expect(await found({ person: users.riley.id, tab: 'WAYS_IN' })).toEqual([]);
    const { person, events } = await read({ person: users.namesake.id });
    expect(person).toEqual({ id: users.namesake.id, firstName: 'Riley', lastName: 'Stone', role: 'DISPATCHER_MANAGER', workedAs: null });
    expect(events.map(event => [event.account, event.actor, event.self])).toEqual([['Riley Stone', 'Riley Stone', false], ['Riley Stone', 'Riley Stone', true]]);
  });

  it('counts and pages a tab, a name and one person together', async () => {
    await db.query(`INSERT INTO staff_security_events ("userId", type) SELECT $1, 'PASSWORD_CHANGED' FROM generate_series(1, 60)`, [users.riley.id]);
    await add('PASSWORD_CHANGED', 'namesake'); await add('USER_ROLE_CHANGED', 'riley', 'admin'); await add('PASSWORD_CHANGED', 'sam');
    const second = await read({ tab: 'WAYS_IN', search: 'stone', person: users.riley.id, page: '2' });
    expect([second.total, second.page, second.events.length]).toEqual([60, 2, 10]);
    expect(new Set(second.events.map(event => event.type))).toEqual(new Set(['PASSWORD_CHANGED']));
  });

  it('says who is or has been an administrator or IT specialist, and counts an old role nobody can know as an administrator’s', async () => {
    const workedAs = async (person: Key) => (await read({ person: users[person].id })).person!.workedAs;
    const created = (role: string) => add('USER_CREATED', 'namesake', 'admin', { role }, 90);
    const moved = (minutesAgo: number, from?: string, to?: string) => add('USER_ROLE_CHANGED', 'namesake', 'admin', { fields: ['role'], ...(from ? { from, to } : {}) }, minutesAgo);
    const reset = () => db.query('TRUNCATE staff_security_events');
    // Never anything else: a new account, and a role change that names both roles.
    expect([await workedAs('admin'), await workedAs('riley'), await workedAs('namesake')]).toEqual(['SYSTEM_ADMIN', 'IT_SPECIALIST', null]);
    await created('TEAM_LEAD'); await moved(80, 'TEAM_LEAD', 'DISPATCHER_MANAGER');
    // A team lead's new team, twice, is not a new role.
    await add('USER_ROLE_CHANGED', 'namesake', 'admin', { fields: ['memberId'] }, 85);
    await add('USER_ROLE_CHANGED', 'namesake', 'admin', { fields: ['memberId'] }, 84);
    // Someone else's change, made by them, is not theirs.
    await add('USER_ROLE_CHANGED', 'riley', 'namesake', { fields: ['role'], from: 'SYSTEM_ADMIN', to: 'IT_SPECIALIST' }, 70);
    expect(await workedAs('namesake')).toBeNull();
    expect(await workedAs('riley')).toBe('SYSTEM_ADMIN');
    await reset(); await created('DISPATCHER_MANAGER'); await moved(80, 'DISPATCHER_MANAGER', 'IT_SPECIALIST'); await moved(70, 'IT_SPECIALIST', 'DISPATCHER_MANAGER');
    expect(await workedAs('namesake')).toBe('IT_SPECIALIST');
    await moved(60, 'DISPATCHER_MANAGER', 'SYSTEM_ADMIN'); await moved(50, 'SYSTEM_ADMIN', 'DISPATCHER_MANAGER');
    expect(await workedAs('namesake')).toBe('SYSTEM_ADMIN');
    // From before the roles were kept: one change is known from the new account's role, a second one isn't.
    await reset(); await created('IT_SPECIALIST'); await moved(80);
    expect(await workedAs('namesake')).toBe('IT_SPECIALIST');
    await moved(70);
    expect(await workedAs('namesake')).toBe('SYSTEM_ADMIN');
    // An account with no record of being added, and one old change.
    await reset(); await moved(80);
    expect(await workedAs('namesake')).toBe('SYSTEM_ADMIN');
  });

  it('refuses a person or a tab that isn’t one, and everyone but administrators', async () => {
    expect((await admin.get('/api/security/history').query({ person: '00000000-0000-4000-8000-000000000999' }).set(headers).expect(400)).body).toMatchObject({ reason: 'NO_PERSON' });
    for (const query of [{ person: 'riley' }, { tab: 'EVERYTHING' }, { page: '0' }, { devices: 'maybe' }, { search: 'x'.repeat(101) }]) await admin.get('/api/security/history').query(query).set(headers).expect(400);
    const it = request.agent(app.getHttpServer());
    await it.post('/api/auth/login').set(headers).send({ email: users.riley.email, password }).expect(200);
    await it.get('/api/security/history').set(headers).expect(403);
  });

  it('sends only the details picked for a kind, on the old route too, and names an MC instead of its ids', async () => {
    const [{ id: mcId }] = await db.query(`INSERT INTO mcs (name, "nameKey") VALUES ('History Freight', 'history freight') RETURNING id`) as { id: string }[];
    const [{ name }] = await db.query('SELECT name FROM mcs WHERE id = $1', [mcId]) as { name: string }[];
    await add('RC_CREDENTIALS_REPLACED', 'admin', 'admin', { connectionId: mcId, mcId, clientId: 'fictional-client' }, 5);
    await add('RC_CONNECTION_CHANGED', 'admin', 'admin', { connectionId: mcId, mcId, fields: ['checksOn'], checksOn: false }, 4);
    await add('GOOGLE_GROUP_CHANGED', 'riley', 'admin', { action: 'GROUP_ADD', step: 'X', result: 'FAILED', code: '403', reason: 'forbidden', requestId: 'google-1', from: 'COMPARE', domain: 'mc.example.test', someoneElse: false }, 3);
    await add('GOOGLE_CONNECTION_REMOVED', 'admin', 'admin', { connectionId: mcId, domain: 'mc.example.test', readings: 9, known: 1, links: 3 }, 2);
    await add('USER_EMAIL_CHANGED', 'riley', 'admin', { fields: ['email'], sessionsRevoked: true, reason: 'typed' }, 1);
    const picked = [{}, { domain: 'mc.example.test', links: 3 }, { action: 'GROUP_ADD', result: 'FAILED', domain: 'mc.example.test', someoneElse: false }, { fields: ['checksOn'], checksOn: false, mc: name }, { mc: name }];
    expect((await read()).events.map(event => event.metadata)).toEqual(picked);
    const old = (await admin.get('/api/security').set(headers).expect(200)).body as { events: Event[] };
    expect(old.events.map(event => event.metadata)).toEqual(picked);
    await db.query('DELETE FROM mcs WHERE id = $1', [mcId]);
  });
});
