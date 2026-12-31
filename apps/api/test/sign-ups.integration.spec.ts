import { createHash, randomBytes, randomUUID } from 'node:crypto';
import { INestApplication } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { Test } from '@nestjs/testing';
import { TypeOrmModule } from '@nestjs/typeorm';
import request from 'supertest';
import { DataSource } from 'typeorm';
import { configureApp } from '../src/common/configure-app';
import { validateEnvironment } from '../src/config/environment';
import { databaseOptions } from '../src/database/options';
import { AuthModule } from '../src/modules/auth/auth.module';
import { hashPassword, verifyPassword } from '../src/modules/auth/password';
import { installSessions } from '../src/modules/auth/session';
import { knownNames } from '../src/modules/it/co-driver';
import { RetentionModule } from '../src/modules/retention/retention.module';
import { RetentionService } from '../src/modules/retention/retention.service';
import { clearSignUps } from '../src/modules/users/sign-up-rows';
import { ALL_SENDS, LINK_SENDS, OPENS, SENDS } from '../src/modules/users/sign-ups.service';
import { BY_HAND_ROLES, Role, SIGN_UP_ROLES, User, UserStatus } from '../src/modules/users/user.entity';
import { clearTables } from './clear-tables';
import { completeMfa, enrolForTest, ownCode } from './mfa-helpers';
import { latestApplied, migrationNames, undoTo } from './migrations';
type Agent = ReturnType<typeof request.agent>;
type Key = 'admin' | 'sam' | 'manager';
type Row = Record<string, unknown>;
const integration = process.env.TEST_DATABASE_URL ? describe : describe.skip;
const sha = (value: string) => createHash('sha256').update(value).digest('hex');
/** The secret in a shared link. */
const secretOf = (url: string) => url.split('#')[1];

// Section 104 slice 1a (approved Dec 31, 2026): a sign-up link for new staff. Fictional people only.
integration('Sign-up links for staff (disposable PostgreSQL)', () => {
  let app: INestApplication, db: DataSource, closeSessions: () => Promise<void>, passwordHash: string, address = 0;
  const password = randomBytes(24).toString('base64url'), users = {} as Record<Key, User>, agents = {} as Record<Key, Agent>, secrets = {} as Record<Key, string>;
  const ROLES: Record<Key, Role> = { admin: Role.SYSTEM_ADMIN, sam: Role.SYSTEM_ADMIN, manager: Role.DISPATCHER_MANAGER };
  const env = validateEnvironment({ NODE_ENV: 'test', DATABASE_URL: process.env.TEST_DATABASE_URL ?? 'postgresql://localhost/operations_m2_test', CORS_ORIGINS: 'http://localhost:3000', WEB_ORIGIN: 'http://localhost:3000,http://second.localhost:3000',
    SESSION_SECRET: randomBytes(32).toString('hex'), BFF_SHARED_SECRET: randomBytes(32).toString('hex'), SESSION_TTL_SECONDS: 3600, MFA_ENCRYPTION_KEY: randomBytes(32).toString('base64') });
  const headers = { 'x-workspace-key': env.BFF_SHARED_SECRET, origin: 'http://localhost:3000', 'x-csrf-protection': '1' };
  /** Someone without a sign-in, from an address of their own unless told otherwise. */
  const visit = (path: 'open' | 'send', body: Row, from = `203.0.113.${++address % 250}`) => request(app.getHttpServer()).post(`/api/sign-up/${path}`).set({ ...headers, 'x-client-ip': from }).send(body);
  const casey = (token: string, over: Row = {}): Row => ({ token, firstName: 'Casey', lastName: 'Nguyen', email: 'casey.nguyen@example.test', password: 'made up words here', code: 'K7M4QX', ...over });
  const share = async (over: Row = {}, key: Key = 'admin') => (await agents[key].post('/api/users/sign-ups').set(headers).send({ role: Role.DISPATCHER_MANAGER, ...over }).expect(201)).body as { id: string; url: string; expiresAt: string };
  const cancel = (id: string, key: Key = 'admin') => agents[key].post(`/api/users/sign-ups/${id}/cancel`).set(headers).send({});
  const row = async (id: string) => (await db.query('SELECT * FROM staff_sign_ups WHERE id = $1', [id]))[0] as Row;
  const events = async () => (await db.query(`SELECT type, "userId", "actorId", metadata FROM staff_security_events WHERE type LIKE 'SIGN_UP%' ORDER BY "createdAt", type`)) as Row[];
  /** A link shared and used, moved back in time by some days. */
  const past = (id: string, days: number) => db.query(`UPDATE staff_sign_ups SET "createdAt" = "createdAt" - $2 * interval '1 day', "expiresAt" = "expiresAt" - $2 * interval '1 day', "usedAt" = "usedAt" - $2 * interval '1 day', "endedAt" = "endedAt" - $2 * interval '1 day' WHERE id = $1`, [id, days]);
  const TYPED = { firstName: null, lastName: null, email: null, passwordHash: null, codeHash: null, note: null };

  beforeAll(async () => {
    if (!new URL(env.DATABASE_URL).pathname.endsWith('_test')) throw new Error('Dedicated _test database required');
    db = await new DataSource(databaseOptions(env)).initialize(); await db.runMigrations();
    const module = await Test.createTestingModule({ imports: [ConfigModule.forRoot({ isGlobal: true, ignoreEnvFile: true, load: [() => env] }), TypeOrmModule.forRoot(databaseOptions(env)), AuthModule, RetentionModule] }).compile();
    app = module.createNestApplication(); closeSessions = installSessions(app, env); configureApp(app, env.CORS_ORIGINS);
    // Listening, so two people can ask at the same moment.
    await app.listen(0, '127.0.0.1');
    passwordHash = await hashPassword(password);
  }, 30000);
  beforeEach(async () => {
    await clearTables(db, 'TRUNCATE users, staff_sessions, login_attempts, staff_mfa, staff_sign_ups, notification_deliveries CASCADE');
    for (const key of Object.keys(ROLES) as Key[]) {
      users[key] = await db.getRepository(User).save({ firstName: key[0].toUpperCase() + key.slice(1), lastName: 'Example', email: `signs.${key}@example.test`, role: ROLES[key], status: UserStatus.ACTIVE, passwordHash });
      secrets[key] = await enrolForTest(db, env.MFA_ENCRYPTION_KEY!, users[key].id);
      agents[key] = request.agent(app.getHttpServer());
      await agents[key].post('/api/auth/login').set(headers).send({ email: users[key].email, password }).expect(200);
      expect((await completeMfa(agents[key], headers, db, users[key].id, secrets[key])).status).toBe(200);
    }
  }, 30000);
  afterAll(async () => { if (closeSessions) await closeSessions(); if (app) await app.close(); if (db?.isInitialized) { await clearTables(db, 'TRUNCATE users, staff_sign_ups CASCADE'); await db.destroy(); } });

  it('puts every role on one side: a link can be for it, or it is added by hand', async () => {
    expect([...SIGN_UP_ROLES, ...BY_HAND_ROLES].sort()).toEqual(Object.values(Role).sort());
    for (const role of BY_HAND_ROLES) await agents.admin.post('/api/users/sign-ups').set(headers).send({ role }).expect(400);
    expect(await events()).toEqual([]); expect(await db.query('SELECT id FROM staff_sign_ups')).toEqual([]);
    for (const role of SIGN_UP_ROLES) await share({ role });
  });
  it('is shared and cancelled by administrators only, the emergency one too', async () => {
    const { id } = await share();
    await agents.manager.post('/api/users/sign-ups').set(headers).send({ role: Role.DISPATCHER_MANAGER }).expect(403);
    await cancel(id, 'manager').expect(403); expect((await row(id)).ended).toBeNull();
    await request(app.getHttpServer()).post('/api/users/sign-ups').set(headers).send({ role: Role.DISPATCHER_MANAGER }).expect(401);
    await db.query('UPDATE users SET emergency = true WHERE id = $1', [users.sam.id]);
    await cancel((await share({}, 'sam')).id, 'sam').expect(200);
  });
  it('answers the link once, on the first web address, and keeps only its hash, for 7 days', async () => {
    const { id, url, expiresAt } = await share({ note: '  Starts   Monday ' }), secret = secretOf(url), kept = await row(id);
    expect(url).toMatch(/^http:\/\/localhost:3000\/sign-up#[a-f0-9]{64}$/);
    expect(kept).toMatchObject({ tokenHash: sha(secret), role: 'DISPATCHER_MANAGER', note: 'Starts Monday', createdBy: users.admin.id, usedAt: null, ended: null });
    expect(JSON.stringify(kept)).not.toContain(secret);
    expect(Math.round((new Date(expiresAt).getTime() - Date.now()) / 3_600_000)).toBe(7 * 24);
    expect(await events()).toEqual([{ type: 'SIGN_UP_LINK_SHARED', userId: users.admin.id, actorId: users.admin.id, metadata: { role: 'DISPATCHER_MANAGER' } }]);
  });
  it('shows only the role when it is opened, and opening uses nothing up', async () => {
    const token = secretOf((await share({ note: 'Private words' })).url);
    for (let i = 0; i < 3; i++) expect((await visit('open', { token }).expect(200)).body).toEqual({ state: 'OPEN', role: 'DISPATCHER_MANAGER' });
  });
  it('gives expired, cancelled, declined and unknown links one answer', async () => {
    const gone = async (token: string) => { for (const call of [visit('open', { token }), visit('send', casey(token))]) expect((await call.expect(410)).body).toMatchObject({ reason: 'LINK_ENDED', message: 'This link doesn’t work any more. Ask the person who sent it for a new one.' }); };
    await gone(randomBytes(32).toString('hex'));
    const late = await share(); await past(late.id, 7.01); await gone(secretOf(late.url));
    const cancelled = await share(); await cancel(cancelled.id).expect(200); await gone(secretOf(cancelled.url));
    const declined = await share(); await db.query(`UPDATE staff_sign_ups SET ended = 'DECLINED', "endedAt" = now() WHERE id = $1`, [declined.id]); await gone(secretOf(declined.url));
    const undecided = await share(); await visit('send', casey(secretOf(undecided.url))).expect(200); await past(undecided.id, 14.01); await gone(secretOf(undecided.url));
    // An approved one says so, whoever opens it, and takes nothing more.
    const approved = await share(); await db.query(`UPDATE staff_sign_ups SET ended = 'APPROVED', "endedAt" = now() WHERE id = $1`, [approved.id]);
    expect((await visit('open', { token: secretOf(approved.url) }).expect(200)).body).toEqual({ state: 'APPROVED' });
    expect((await visit('send', casey(secretOf(approved.url))).expect(409)).body.reason).toBe('LINK_USED');
  }, 20000);
  it('saves one sign-up, with hashes of the password and code, and makes no account and no session', async () => {
    const { id, url } = await share(), token = secretOf(url), people = await db.getRepository(User).count();
    const answer = await visit('send', casey(token, { firstName: '  Casey ', email: ' Casey.Nguyen@Example.test ', code: 'k7m 4qx' })).expect(200);
    expect(answer.body).toEqual({ state: 'WAITING' }); expect(answer.headers['set-cookie']).toBeUndefined();
    const kept = await row(id);
    expect(kept).toMatchObject({ firstName: 'Casey', lastName: 'Nguyen', email: 'casey.nguyen@example.test', wrongCodes: 0, ended: null });
    expect(await verifyPassword(kept.passwordHash as string, 'made up words here')).toBe(true); expect(await verifyPassword(kept.codeHash as string, 'K7M4QX')).toBe(true);
    expect(JSON.stringify(kept)).not.toMatch(/made up words|K7M/i);
    expect(await db.getRepository(User).count()).toBe(people);
    await request(app.getHttpServer()).post('/api/auth/login').set(headers).send({ email: 'casey.nguyen@example.test', password: 'made up words here' }).expect(401);
    expect((await visit('open', { token }).expect(200)).body).toEqual({ state: 'WAITING' });
    // Still so after the link's own 7 days.
    await past(id, 8); expect((await visit('open', { token }).expect(200)).body).toEqual({ state: 'WAITING' });
  });
  it('says nothing about an email that already has an account, and leaves that account alone', async () => {
    const { url } = await share(), before = await db.query('SELECT * FROM users WHERE id = $1', [users.manager.id]);
    expect((await visit('send', casey(secretOf(url), { email: users.manager.email })).expect(200)).body).toEqual({ state: 'WAITING' });
    expect(await db.query('SELECT * FROM users WHERE id = $1', [users.manager.id])).toEqual(before);
  });
  it('answers the same details sent again as sent, and anyone else that the link was used', async () => {
    const { id, url } = await share(), token = secretOf(url);
    await visit('send', casey(token)).expect(200); const first = await row(id);
    expect((await visit('send', casey(token)).expect(200)).body).toEqual({ state: 'WAITING' });
    expect((await visit('send', casey(token, { firstName: 'Jamie', code: 'ABCDEF' })).expect(409)).body).toMatchObject({ reason: 'LINK_USED', message: 'Someone already signed up with this link. What you just typed wasn’t sent.' });
    expect(await row(id)).toEqual(first);
  });
  it('lets one of two people who press Send together through', async () => {
    const { id, url } = await share(), token = secretOf(url);
    const answers = await Promise.all([visit('send', casey(token)), visit('send', casey(token, { firstName: 'Jamie', code: 'ABCDEF' }))]);
    expect(answers.map(one => one.status).sort()).toEqual([200, 409]);
    expect((await row(id)).firstName).toBe(answers[0].status === 200 ? 'Casey' : 'Jamie');
    // The same person's two presses are both answered as sent.
    const again = secretOf((await share()).url);
    expect((await Promise.all([visit('send', casey(again)), visit('send', casey(again))])).map(one => one.status)).toEqual([200, 200]);
  });
  it('refuses what is missing or wrong without using the link up', async () => {
    const { id, url } = await share(), token = secretOf(url);
    for (const over of [{ password: 'too short' }, { password: 'x'.repeat(129) }, { firstName: '  ' }, { lastName: '' }, { email: 'casey' }, { code: 'K7M4Q' }, { code: 'K7M4Q0' }, { role: 'SYSTEM_ADMIN' }, { token: 'abc' }]) await visit('send', casey(token, over)).expect(400);
    await visit('open', { token: `${token}0` }).expect(400);
    expect((await row(id)).usedAt).toBeNull();
    // The checks of every other route: the page's origin, the CSRF header and the web server's secret.
    for (const over of [{ origin: 'https://elsewhere.example' }, { 'x-csrf-protection': '' }, { 'x-workspace-key': 'wrong' }])
      expect([401, 403]).toContain((await request(app.getHttpServer()).post('/api/sign-up/open').set({ ...headers, ...over }).send({ token })).status);
  });
  it('keeps limits of its own: for an address, for a link and in all', async () => {
    const { id, url } = await share(), token = secretOf(url);
    await visit('send', casey(token)).expect(200);
    for (let i = 1; i < LINK_SENDS; i++) await visit('send', casey(token)).expect(200);
    expect((await visit('send', casey(token)).expect(429)).body).toMatchObject({ reason: 'TOO_MANY', message: 'Too many tries. Try again in 15 minutes.' });
    // Unknown links: only the address's own limit, and nobody else's minute.
    const minute = async () => (await db.query('SELECT attempts FROM login_attempts WHERE key = $1', [sha('sign-up:all')]))[0]?.attempts ?? 0, before = await minute();
    for (let i = 0; i < SENDS; i++) await visit('send', casey(randomBytes(32).toString('hex')), '198.51.100.7').expect(410);
    await visit('send', casey(randomBytes(32).toString('hex')), '198.51.100.7').expect(429);
    expect(await minute()).toBe(before);
    await db.query('UPDATE login_attempts SET attempts = $2 WHERE key = $1', [sha('sign-up:open:198.51.100.7'), OPENS]);
    await visit('open', { token }, '198.51.100.7').expect(200);
    await db.query('UPDATE login_attempts SET attempts = $2 WHERE key = $1', [sha('sign-up:open:198.51.100.7'), OPENS]);
    await visit('open', { token }, '198.51.100.7').expect(429);
    const other = await share(); await db.query('UPDATE login_attempts SET attempts = $2 WHERE key = $1', [sha('sign-up:all'), ALL_SENDS]);
    expect((await visit('send', casey(secretOf(other.url))).expect(429)).body.message).toMatch(/in a minute/);
    expect((await row(other.id)).usedAt).toBeNull(); expect((await row(id)).usedAt).not.toBeNull();
    // Never the staff sign-in's.
    await agents.admin.post('/api/auth/login').set({ ...headers, 'x-client-ip': '198.51.100.7' }).send({ email: users.admin.email, password }).expect(200);
  }, 30000);
  it('cancels a link nobody used, and says who was faster', async () => {
    const { id } = await share({ note: 'Starts Monday' });
    await cancel(id, 'sam').expect(200);
    expect(await row(id)).toMatchObject({ ended: 'CANCELLED', endedBy: users.sam.id, note: null });
    expect((await events()).filter(one => one.type === 'SIGN_UP_LINK_CANCELLED')).toEqual([{ type: 'SIGN_UP_LINK_CANCELLED', userId: users.sam.id, actorId: users.sam.id, metadata: { role: 'DISPATCHER_MANAGER' } }]);
    expect((await cancel(id).expect(409)).body.reason).toBe('ALREADY_ENDED');
    expect((await cancel(randomUUID()).expect(404)).body.reason).toBe('NO_LINK');
    const used = await share(); await visit('send', casey(secretOf(used.url))).expect(200);
    expect((await cancel(used.id).expect(409)).body).toMatchObject({ reason: 'JUST_USED', title: 'Someone has just signed up with it' });
    expect(await row(used.id)).toMatchObject({ ended: null, firstName: 'Casey' });
  });
  it('lets either the cancel or the send through when both come together', async () => {
    for (let i = 0; i < 3; i++) {
      const { id, url } = await share(), [ended, sent] = await Promise.all([cancel(id), visit('send', casey(secretOf(url)))]), kept = await row(id);
      expect([[200, 410], [409, 200]]).toContainEqual([ended.status, sent.status]);
      expect(kept).toMatchObject(sent.status === 200 ? { ended: null, firstName: 'Casey' } : { ended: 'CANCELLED', firstName: null });
    }
  });
  it.each([['turned off', { status: 'INACTIVE' }], ['given another role', { role: Role.IT_SPECIALIST }], ['secured', null]] as const)('ends the unused links of an administrator who is %s, never the sign-ups already sent', async (_name, change) => {
    const unused = await share({ note: 'Starts Monday' }, 'sam'), used = await share({}, 'sam'), mine = await share();
    await visit('send', casey(secretOf(used.url))).expect(200);
    const code = await ownCode(db, users.admin.id, secrets.admin);
    if (change) await agents.admin.patch(`/api/users/${users.sam.id}`).set(headers).send({ ...change, code }).expect(200);
    else await agents.admin.post(`/api/users/${users.sam.id}/secure`).set(headers).send({ keep: {}, code }).expect(res => { if (![200, 201].includes(res.status)) throw new Error(String(res.status)); });
    expect(await row(unused.id)).toMatchObject({ ended: 'CANCELLED', endedBy: users.admin.id, note: null });
    expect(await row(used.id)).toMatchObject({ ended: null, firstName: 'Casey' }); expect((await row(mine.id)).ended).toBeNull();
    expect((await events()).filter(one => one.type === 'SIGN_UP_LINK_CANCELLED')).toHaveLength(1);
  });
  it('keeps their links when only a name changes', async () => {
    const { id } = await share({}, 'sam');
    await agents.admin.patch(`/api/users/${users.sam.id}`).set(headers).send({ firstName: 'Samuel' }).expect(200);
    expect((await row(id)).ended).toBeNull();
  });
  it('deletes what was typed on its day and the row 14 days later, with deleting off', async () => {
    const open = await share(), unused = await share({ note: 'Starts Monday' }), waiting = await share(), undecided = await share(), old = await share();
    for (const one of [waiting, undecided]) await visit('send', casey(secretOf(one.url))).expect(200);
    await past(unused.id, 7.01); await past(waiting.id, 13.9); await past(undecided.id, 14.01); await past(old.id, 21.01);
    expect((await db.query('SELECT deleting FROM retention_settings'))[0]?.deleting ?? false).toBe(false);
    await app.get(RetentionService).tick();
    expect(await row(open.id)).toMatchObject({ ended: null }); expect(await row(waiting.id)).toMatchObject({ ended: null, firstName: 'Casey' });
    const ended = await row(undecided.id);
    expect(await row(unused.id)).toMatchObject({ ended: 'EXPIRED', ...TYPED }); expect(ended).toMatchObject({ ended: 'EXPIRED', ...TYPED });
    // It ended on its day, not when the clean-up came by.
    expect(new Date(ended.endedAt as string).getTime() - new Date(ended.usedAt as string).getTime()).toBe(14 * 86_400_000);
    expect(await row(old.id)).toBeUndefined();
    await past(unused.id, 14); await clearSignUps(db); expect(await row(unused.id)).toBeUndefined(); expect(await row(undecided.id)).toBeDefined();
  });
  it('hides the names of people waiting from Claude, one typed in small letters too, until it is decided', async () => {
    const { id, url } = await share(); await visit('send', casey(secretOf(url), { firstName: 'quillon', lastName: 'van Aldertree' })).expect(200);
    await visit('send', casey(secretOf((await share()).url), { firstName: 'марат', lastName: 'Осмонов' })).expect(200);
    expect((await knownNames(db)).people.map(name => name.toLowerCase())).toEqual(expect.arrayContaining(['quillon', 'aldertree', 'марат', 'осмонов']));
    expect((await knownNames(db)).people).toContain('Quillon');
    await db.query(`UPDATE staff_sign_ups SET ended = 'DECLINED', "endedAt" = now(), "firstName" = NULL, "lastName" = NULL, email = NULL, "passwordHash" = NULL, "codeHash" = NULL WHERE id = $1`, [id]);
    expect((await knownNames(db)).people).not.toContain('Quillon');
  });
  it('can’t keep what was typed once a link has ended, whatever wrote it', async () => {
    const { id, url } = await share({ note: 'Starts Monday' }); await visit('send', casey(secretOf(url))).expect(200);
    await expect(db.query(`UPDATE staff_sign_ups SET ended = 'DECLINED', "endedAt" = now(), note = NULL WHERE id = $1`, [id])).rejects.toThrow('staff_sign_ups_typed_check');
  });
  it('rolls back only once no link is kept', async () => {
    const names = migrationNames(db), mine = 'StaffSignUps1794110000000', previous = names[names.indexOf(mine) - 1];
    await share();
    try {
      await undoTo(db, mine); await expect(db.undoLastMigration()).rejects.toThrow('Refusing to roll back'); expect(await latestApplied(db)).toBe(mine);
      await db.query('DELETE FROM staff_sign_ups'); await undoTo(db, previous); expect(await latestApplied(db)).toBe(previous);
    } finally { await db.runMigrations(); }
    await share();
  }, 30000);
});
