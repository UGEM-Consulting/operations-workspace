// Section 92 slice 1: Secure account closes every way into an account, Sign out everywhere, the one function for passwords an
// administrator makes, and the marker that ends the limit on the address where wrong passwords were typed.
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
import { attemptKey, countAttempt, lockKey } from '../src/modules/auth/attempts';
import { lockAdministration } from '../src/modules/auth/administration';
import { passwordChangeKey } from '../src/modules/auth/admin-password';
import { GoogleSignInService, googleLinkKey } from '../src/modules/auth/google-sign-in';
import type { AuthRequest } from '../src/modules/auth/session';
import { AuthModule } from '../src/modules/auth/auth.module';
import { MfaService, codeKeys, enrolKey } from '../src/modules/auth/mfa.service';
import { installSessions } from '../src/modules/auth/session';
import { hashPassword, verifyPassword } from '../src/modules/auth/password';
import { helpIntake } from '../src/modules/updates/help-intake';
import { Role, User, UserStatus } from '../src/modules/users/user.entity';
import { saveSignature } from '../src/modules/documents/saved-signature';
import { png } from './documents.fixtures';
import { completeMfa, enrolForTest, totpCode } from './mfa-helpers';
import { clearTables } from './clear-tables';

type Agent = ReturnType<typeof request.agent>;
type Key = 'admin' | 'admin2' | 'riley';
const integration = process.env.TEST_DATABASE_URL ? describe : describe.skip;
integration('Stolen accounts (section 92, isolated PostgreSQL database only)', () => {
  let app: INestApplication, db: DataSource, closeSessions: () => Promise<void>;
  const password = randomBytes(24).toString('base64url');
  const env = validateEnvironment({ NODE_ENV: 'test', DATABASE_URL: process.env.TEST_DATABASE_URL ?? 'postgresql://localhost/operations_m2_test',
    CORS_ORIGINS: 'http://localhost:3000', WEB_ORIGIN: 'http://localhost:3000', SESSION_SECRET: randomBytes(32).toString('hex'),
    BFF_SHARED_SECRET: randomBytes(32).toString('hex'), SESSION_TTL_SECONDS: 3600, MFA_ENCRYPTION_KEY: randomBytes(32).toString('base64') });
  const headers = { 'x-workspace-key': env.BFF_SHARED_SECRET, origin: env.WEB_ORIGIN, 'x-csrf-protection': '1' };
  const users: Record<Key, User> = {} as never, agents: Record<'admin' | 'admin2', Agent> = {} as never;
  let passwordHash: string;
  const agent = () => request.agent(app.getHttpServer());
  const login = (client: Agent, typed = password, ip = '198.51.100.7') => client.post('/api/auth/login').set({ ...headers, 'x-client-ip': ip }).send({ email: users.riley.email, password: typed });
  const secure = (body: object, by: 'admin' | 'admin2' = 'admin', id = users.riley.id) => agents[by].post(`/api/users/${id}/secure`).set(headers).send(body);
  const signOut = (id = users.riley.id) => agents.admin.post(`/api/users/${id}/sign-out`).set(headers).send({ confirmed: true });
  const reset = (body: object = { confirmed: true }, by: 'admin' | 'admin2' = 'admin') => agents[by].post(`/api/users/${users.riley.id}/mfa/reset`).set(headers).send(body);
  const waysIn = async () => (await agents.admin.get(`/api/users/${users.riley.id}/ways-in`).set(headers).expect(200)).body as { google: string | null; telegram: string | null; twoStep: string | null; signature: boolean; changes: { type: string; at: string }[] };
  const events = () => db.query(`SELECT type, "actorId", metadata FROM staff_security_events WHERE "userId" = $1 AND type = ANY($2) ORDER BY "createdAt"`, [users.riley.id, ['ACCOUNT_SECURED', 'SIGNED_OUT_EVERYWHERE', 'USER_PASSWORD_SET']]);
  const expired = { status: 401, message: 'Your sign-in expired. Sign in again.' };
  // Someone as the guard read them, before something else happened.
  const asRead = (key: Key) => db.getRepository(User).createQueryBuilder('user').addSelect('user.authVersion').where('user.id = :id', { id: users[key].id }).getOneOrFail();
  const count = async (table: string, extra = '') => (await db.query(`SELECT count(*)::int AS n FROM ${table} WHERE "userId" = $1 ${extra}`, [users.riley.id]))[0].n as number;
  const sessions = async () => (await db.query(`SELECT count(*)::int AS n FROM staff_sessions WHERE sess->>'userId' = $1 OR sess->'mfaPending'->>'userId' = $1`, [users.riley.id]))[0].n as number;

  // Every table that can let someone in as a person or keep reaching them, and how the tests fill it. A new staff_ table must be
  // named here or in NOT_A_WAY_IN, or the first test fails: that is when to teach Secure account about it.
  const id = () => users.riley.id;
  const WAYS_IN: Record<string, () => Promise<unknown>> = {
    staff_sessions: () => login(agent()).expect(200),
    staff_trusted_devices: () => db.query(`INSERT INTO staff_trusted_devices ("userId", "tokenHash", "authVersion", label, "expiresAt") SELECT id, md5(random()::text) || md5(random()::text), "authVersion", 'Chrome on Windows', now() + interval '9 days' FROM users WHERE id = $1`, [id()]),
    staff_google_links: () => db.query(`INSERT INTO staff_google_links ("userId", issuer, subject, email) VALUES ($1, 'https://accounts.google.com', $2, 'secure.riley@example.test')`, [id(), randomBytes(8).toString('hex')]),
    staff_telegram_links: () => db.query(`INSERT INTO staff_telegram_links ("userId", "chatId", username, "linkedAt") VALUES ($1, $2, 'fictional', now())`, [id(), String(Date.now())]),
    staff_telegram_link_tokens: () => db.query(`INSERT INTO staff_telegram_link_tokens ("userId", "tokenHash", "expiresAt") VALUES ($1, $2, now() + interval '30 minutes')`, [id(), randomBytes(32).toString('hex')]),
    staff_mfa: () => enrolForTest(db, env.MFA_ENCRYPTION_KEY!, id()),
    staff_mfa_recovery_codes: () => db.query(`INSERT INTO staff_mfa_recovery_codes ("userId", "codeHash") VALUES ($1, 'fictional')`, [id()]),
    staff_mfa_email_codes: () => db.query(`INSERT INTO staff_mfa_email_codes ("userId", purpose, "codeHash", "sentAt", "expiresAt") VALUES ($1, 'login', $2, now(), now() + interval '10 minutes')`, [id(), 'a'.repeat(64)]),
    staff_saved_signatures: () => db.query(`INSERT INTO staff_saved_signatures ("userId", "typedName", "signatureImage", "signatureMethod") VALUES ($1, 'Riley Example', '\\x00', 'DRAWN')`, [id()]),
  };
  const KEPT_IF_REFUSED = ['staff_trusted_devices', 'staff_google_links', 'staff_telegram_links', 'staff_telegram_link_tokens', 'staff_mfa', 'staff_saved_signatures'];
  const NOT_A_WAY_IN = ['staff_security_events', 'staff_security_settings', 'staff_view_access'];
  const left = async () => {
    const found: string[] = [];
    for (const table of Object.keys(WAYS_IN)) if (table === 'staff_sessions' ? await sessions() : await count(table)) found.push(table);
    return found.sort();
  };

  beforeAll(async () => {
    if (!new URL(env.DATABASE_URL).pathname.endsWith('_test')) throw new Error('TEST_DATABASE_URL must name a dedicated database ending in _test');
    db = await new DataSource(databaseOptions(env)).initialize();
    await db.runMigrations();
    await clearTables(db, 'TRUNCATE staff_sessions, login_attempts, users CASCADE');
    passwordHash = await hashPassword(password);
    for (const [key, role, firstName] of [['admin', Role.SYSTEM_ADMIN, 'Morgan'], ['admin2', Role.SYSTEM_ADMIN, 'Sam'], ['riley', Role.DISPATCHER_MANAGER, 'Riley']] as const)
      users[key] = await db.getRepository(User).save({ firstName, lastName: 'Example', email: `secure.${key}@example.test`, role, status: UserStatus.ACTIVE, passwordHash });
    const module = await Test.createTestingModule({ imports: [ConfigModule.forRoot({ isGlobal: true, ignoreEnvFile: true, load: [() => env] }), TypeOrmModule.forRoot(databaseOptions(env)), AuthModule] }).compile();
    app = module.createNestApplication();
    closeSessions = installSessions(app, env);
    configureApp(app, env.CORS_ORIGINS);
    await app.init();
    for (const key of ['admin', 'admin2'] as const) {
      const secret = await enrolForTest(db, env.MFA_ENCRYPTION_KEY!, users[key].id);
      agents[key] = agent();
      await agents[key].post('/api/auth/login').set(headers).send({ email: users[key].email, password }).expect(200);
      expect((await completeMfa(agents[key], headers, db, users[key].id, secret)).status).toBe(200);
    }
  }, 30000);
  beforeEach(async () => {
    await db.query('TRUNCATE login_attempts, staff_security_events');
    for (const table of ['staff_trusted_devices', 'staff_google_links', 'staff_telegram_links', 'staff_telegram_link_tokens', 'staff_mfa', 'staff_mfa_recovery_codes', 'staff_mfa_email_codes', 'staff_saved_signatures'])
      await db.query(`DELETE FROM ${table} WHERE "userId" = $1`, [users.riley.id]);
    await db.query(`DELETE FROM staff_sessions WHERE sess->>'userId' = $1 OR sess->'mfaPending'->>'userId' = $1`, [users.riley.id]);
    await db.query(`UPDATE users SET status = 'ACTIVE', "mustChangePassword" = false, "passwordHash" = $2 WHERE id = $1`, [users.riley.id, passwordHash]);
  });
  afterAll(async () => { if (closeSessions) await closeSessions(); if (app) await app.close(); if (db?.isInitialized) await db.destroy(); });

  it('closes every way in: nothing given to the account before survives', async () => {
    const tables: { name: string }[] = await db.query(`SELECT table_name AS name FROM information_schema.tables WHERE table_schema = current_schema() AND table_name LIKE 'staff\\_%'`);
    expect(tables.map(table => table.name).sort()).toEqual([...Object.keys(WAYS_IN), ...NOT_A_WAY_IN].sort());
    for (const add of Object.values(WAYS_IN)) await add();
    expect(await left()).toEqual(Object.keys(WAYS_IN).sort());
    // Every limit someone in the account can use up, for the person who gets it back.
    const limits = [...Object.values(codeKeys(id())), enrolKey(id()), googleLinkKey(id()), passwordChangeKey(id())];
    for (const key of limits) for (let i = 0; i < 6; i++) await countAttempt(db, key, 900);
    const { body } = await secure({ keep: {} }).expect(200);
    expect(await left()).toEqual([]);
    expect(body).toEqual({ generatedPassword: expect.stringMatching(/^(\w{4}-){3}\w{4}$/), email: users.riley.email, done: { devices: 1, google: true, telegram: true, twoStep: true, signature: true } });
    // The old password stops; the new one works at once, whatever was locked, and must be replaced.
    await login(agent()).expect(401);
    expect(await db.query('SELECT key FROM login_attempts WHERE key = ANY($1)', [limits])).toEqual([]);
    const riley = agent();
    expect((await login(riley, body.generatedPassword).expect(200)).body.stage).toBe('password');
    await riley.post('/api/auth/password').set(headers).send({ currentPassword: body.generatedPassword, newPassword: randomBytes(18).toString('base64url') }).expect(200);
    // One row, with what was closed and nothing else.
    const recorded = await db.query(`SELECT type, "actorId", metadata FROM staff_security_events WHERE "userId" = $1 AND "actorId" = $2`, [users.riley.id, users.admin.id]);
    expect(recorded).toEqual([{ type: 'ACCOUNT_SECURED', actorId: users.admin.id, metadata: { devices: 1, google: true, telegram: true, twoStep: true, signature: true } }]);
  }, 20000);

  it('keeps only what the dialog showed: anything linked or changed since goes too', async () => {
    for (const table of ['staff_google_links', 'staff_telegram_links', 'staff_mfa', 'staff_mfa_recovery_codes']) await WAYS_IN[table]();
    const shown = await waysIn();
    const keep = { google: shown.google, telegram: shown.telegram, twoStep: shown.twoStep };
    expect((await secure({ keep }).expect(200)).body.done).toEqual({ devices: 0, google: false, telegram: false, twoStep: false, signature: false });
    expect(await left()).toEqual(['staff_google_links', 'staff_mfa', 'staff_mfa_recovery_codes', 'staff_telegram_links']);
    // Someone in their session makes new recovery codes, and links Google and Telegram again, after the dialog was read.
    await db.query(`INSERT INTO staff_security_events ("userId", type) VALUES ($1, 'MFA_RECOVERY_CODES_REGENERATED')`, [users.riley.id]);
    await db.query(`UPDATE staff_google_links SET "linkedAt" = now() + interval '1 second' WHERE "userId" = $1`, [users.riley.id]);
    await db.query(`UPDATE staff_telegram_links SET "linkedAt" = now() + interval '1 second' WHERE "userId" = $1`, [users.riley.id]);
    expect((await secure({ keep }).expect(200)).body.done).toMatchObject({ google: true, telegram: true, twoStep: true });
    expect(await left()).toEqual([]);
    // Not there when the dialog opened, so never named as kept.
    await WAYS_IN.staff_mfa();
    expect((await secure({ keep: {} }).expect(200)).body.done.twoStep).toBe(true);
  }, 20000);

  it('drops a new authenticator waiting for its first code even when two-step verification is kept', async () => {
    await WAYS_IN.staff_mfa();
    await db.query(`UPDATE staff_mfa SET "pendingSecretCiphertext" = 'fictional', "pendingCreatedAt" = now() WHERE "userId" = $1`, [users.riley.id]);
    await secure({ keep: { twoStep: (await waysIn()).twoStep } }).expect(200);
    expect(await db.query(`SELECT "pendingSecretCiphertext" AS pending FROM staff_mfa WHERE "userId" = $1`, [users.riley.id])).toEqual([{ pending: null }]);
  });

  it('refuses new recovery codes from a request that began before the account was secured', async () => {
    const secret = await enrolForTest(db, env.MFA_ENCRYPTION_KEY!, users.riley.id);
    await WAYS_IN.staff_mfa_recovery_codes();
    const before = await asRead('riley');
    await secure({ keep: { twoStep: (await waysIn()).twoStep } }).expect(200);
    await expect(app.get(MfaService).regenerateRecoveryCodes(before, totpCode(secret))).rejects.toMatchObject(expired);
    expect(await db.query(`SELECT "codeHash" FROM staff_mfa_recovery_codes WHERE "userId" = $1`, [users.riley.id])).toEqual([{ codeHash: 'fictional' }]);
    // The code counts as used even though the request was refused: the next one mustn't be refused for that.
    await db.query('UPDATE staff_mfa SET "lastUsedStep" = NULL WHERE "userId" = $1', [users.riley.id]);
    // Nor can it turn two-step off, unlink Google with a fresh session, or leave a signature behind.
    await expect(app.get(MfaService).disable(before, totpCode(secret), {} as AuthRequest)).rejects.toMatchObject(expired);
    await WAYS_IN.staff_google_links();
    await expect(app.get(GoogleSignInService).unlinkOwn({ currentUser: before, session: { userId: before.id, authVersion: before.authVersion } } as unknown as AuthRequest)).rejects.toMatchObject(expired);
    await expect(saveSignature(db, before, { signature: `data:image/png;base64,${png(600, 180).toString('base64')}`, typedName: 'Riley Example', signatureMethod: 'DRAWN' } as never)).rejects.toMatchObject(expired);
    expect(await left()).toEqual(['staff_google_links', 'staff_mfa', 'staff_mfa_recovery_codes']);
  }, 20000);

  it('refuses an administrator who was signed out, or stopped being one, while their request waited', async () => {
    const before = await asRead('admin2');
    const locked = () => db.transaction(manager => lockAdministration(manager, before));
    await locked();
    await db.query('UPDATE users SET "authVersion" = "authVersion" + 1 WHERE id = $1', [before.id]);
    try { await expect(locked()).rejects.toMatchObject(expired); } finally { await db.query('UPDATE users SET "authVersion" = "authVersion" - 1 WHERE id = $1', [before.id]); }
    await db.query(`UPDATE users SET role = 'DISPATCHER_MANAGER' WHERE id = $1`, [before.id]);
    try { await expect(locked()).rejects.toMatchObject({ status: 400 }); } finally { await db.query(`UPDATE users SET role = 'SYSTEM_ADMIN' WHERE id = $1`, [before.id]); }
    // The whole way: turned off while waiting for the lock, so no password is made.
    const other = db.createQueryRunner();
    await other.connect(); await other.startTransaction();
    try {
      await other.query('SELECT pg_advisory_xact_lock(42002026)');
      const securing = secure({ keep: {} }, 'admin2').then(response => response);
      for (let waiting = false, tries = 0; !waiting; tries++) { if (tries > 100) throw new Error('The request never waited for the lock'); await new Promise(resolve => setTimeout(resolve, 50)); [{ waiting }] = await db.query(`SELECT EXISTS(SELECT 1 FROM pg_locks WHERE locktype = 'advisory' AND objid = 42002026 AND NOT granted AND database = (SELECT oid FROM pg_database WHERE datname = current_database())) AS waiting`); }
      await other.query(`UPDATE users SET status = 'INACTIVE' WHERE id = $1`, [before.id]);
      await other.commitTransaction();
      expect((await securing)).toMatchObject({ status: 400, body: { message: 'Administrator access changed' } });
    } finally { if (other.isTransactionActive) await other.rollbackTransaction(); await other.release(); await db.query(`UPDATE users SET status = 'ACTIVE' WHERE id = $1`, [before.id]); }
    expect(await db.query('SELECT "passwordHash" FROM users WHERE id = $1', [users.riley.id])).toEqual([{ passwordHash }]);
    expect(await events()).toEqual([]);
  }, 20000);

  it('stops IT’s answers going to the Telegram it disconnected, and leaves requests from a department group', async () => {
    const chat = '900555001', add = (columns: object) => { const row = { status: 'WAITING_IT', askerTelegramId: chat, askerUserId: id(), matchedBy: 'STAFF', ...columns }, keys = Object.keys(row);
      return db.query(`INSERT INTO help_tickets (${keys.map(key => `"${key}"`)}) VALUES (${keys.map((_, i) => '$' + (i + 1))}) RETURNING id`, Object.values(row)).then((rows: { id: string }[]) => rows[0].id); };
    const own = await add({ chatKind: 'PRIVATE', chatId: chat, privateChatId: chat, botMessageId: 5, status: 'WAITING_THEM', waitingSince: new Date() }), team = await add({ chatKind: 'TEAM', chatId: '-100900', privateChatId: chat }),
      closed = await add({ chatKind: 'PRIVATE', chatId: chat, privateChatId: chat, status: 'DONE', closedAt: new Date(), closedHow: 'FIXED' }), group = await add({ chatKind: 'DEPARTMENT', chatId: '-100901' }),
      forwarded = await add({ chatKind: 'PRIVATE', chatId: chat, askerTelegramId: '900555003', askerUserId: null, matchedBy: 'NONE', contactTelegramId: chat, source: 'FORWARD', quiet: true }),
      about = await add({ chatKind: 'PRIVATE', chatId: '900555004', privateChatId: '900555004', contactTelegramId: '900555004', source: 'FORWARD' });
    const all = [own, team, closed, group, forwarded, about];
    // IT answered in the private chat before.
    await db.query(`INSERT INTO help_messages ("ticketId", author, text, "telegramChatId", "telegramMessageId") VALUES ($1, 'IT', 'Fictional answer', $2, 9)`, [own, chat]);
    await db.query('INSERT INTO help_telegram_people ("telegramId", "userId") VALUES (900555002, $1)', [id()]);
    const chats = async () => Object.fromEntries((await db.query('SELECT id, "chatKind", "chatId", "privateChatId", "askerTelegramId" FROM help_tickets WHERE id = ANY($1)', [all])).map((row: { id: string; chatKind: string; chatId: string | null; privateChatId: string | null; askerTelegramId: string | null }) =>
      [row.id, [row.chatKind, row.chatId, row.privateChatId, row.askerTelegramId]]));
    try {
      await db.query(`INSERT INTO staff_telegram_links ("userId", "chatId", username, "linkedAt") VALUES ($1, $2, 'fictional', now())`, [id(), chat]);
      // Kept, nothing about the requests changes.
      const before = await chats();
      await secure({ keep: { telegram: (await waysIn()).telegram } }).expect(200);
      expect(await chats()).toEqual(before);
      await secure({ keep: {} }).expect(200);
      const none = ['NONE', null, null, null];
      expect(await chats()).toEqual({ [own]: none, [team]: none, [closed]: none, [group]: ['DEPARTMENT', '-100901', null, chat], [forwarded]: ['NONE', null, null, '900555003'],
        [about]: ['PRIVATE', '900555004', '900555004', chat] });
      // A reply there to IT's old answer reaches nobody.
      const words = () => db.query(`SELECT count(*)::int AS n FROM help_messages WHERE "ticketId" = ANY($1)`, [all]), had = await words();
      const reply = { message_id: 10, date: 0, chat: { id: Number(chat), type: 'private' }, from: { id: Number(chat), is_bot: false, first_name: 'Riley' }, text: 'I am on a new number', reply_to_message: { message_id: 9, from: { id: 1, is_bot: true, username: 'fictional_bot' } } };
      expect((await helpIntake(db, reply as never, 'fictional_bot')).actions).toEqual([]);
      expect(await words()).toEqual(had);
      expect((await db.query('SELECT status, "waitingSince", "dueAt" FROM help_tickets WHERE id = $1', [own]))[0]).toEqual({ status: 'WAITING_IT', waitingSince: null, dueAt: expect.any(Date) });
      expect(await db.query(`SELECT "ticketId" FROM help_messages WHERE author = 'BOT' AND "ticketId" = ANY($1) ORDER BY "ticketId"`, [all])).toEqual([own, team].sort().map(ticketId => ({ ticketId })));
      expect(await db.query(`SELECT DISTINCT text FROM help_messages WHERE author = 'BOT' AND "ticketId" = ANY($1)`, [all])).toEqual([{ text: expect.stringMatching(/^An administrator disconnected their Telegram, /) }]);
      expect(await db.query('SELECT 1 FROM help_telegram_people WHERE "userId" = $1', [id()])).toEqual([]);
    } finally { await db.query('DELETE FROM help_tickets WHERE id = ANY($1)', [all]); await db.query('DELETE FROM help_telegram_people WHERE "userId" = $1', [id()]); }
  }, 20000);

  it('shows kinds and times of the last 7 days only, from the person’s own events', async () => {
    await WAYS_IN.staff_telegram_links();
    await db.query(`INSERT INTO staff_security_events ("userId", type, "createdAt") VALUES ($1, 'GOOGLE_LINKED', now() - interval '6 days'), ($1, 'MFA_ENROLLED', now() - interval '8 days'), ($1, 'PASSWORD_CHANGED', now())`, [users.riley.id]);
    // More than the page's latest 100 by someone else.
    await db.query(`INSERT INTO staff_security_events ("userId", type) SELECT $1, 'USER_NAME_CHANGED' FROM generate_series(1, 120)`, [users.admin2.id]);
    const shown = await waysIn();
    expect(shown.changes.map(change => change.type)).toEqual(['TELEGRAM_CONNECTED', 'GOOGLE_LINKED']);
    expect(JSON.stringify(shown)).not.toMatch(/fictional|example\.test/);
    expect(shown).toMatchObject({ google: null, twoStep: null, twoStepRecent: false, signature: false });
    // Reset two-step starts ticked only for a change this week, new recovery codes included.
    await WAYS_IN.staff_mfa();
    await db.query(`UPDATE staff_mfa SET "confirmedAt" = now() - interval '8 days' WHERE "userId" = $1`, [users.riley.id]);
    expect(await waysIn()).toMatchObject({ twoStep: expect.any(String), twoStepRecent: false });
    await db.query(`INSERT INTO staff_security_events ("userId", type, "createdAt") VALUES ($1, 'MFA_RECOVERY_CODES_REGENERATED', now() - interval '6 days')`, [users.riley.id]);
    expect(await waysIn()).toMatchObject({ twoStepRecent: true });
  });

  it('shows a lock only while the account is on', async () => {
    const shown = async () => ((await agents.admin.get('/api/security').set(headers).expect(200)).body.people as { id: string; lockedUntil: string | null }[]).find(person => person.id === id())!.lockedUntil;
    await lockKey(db, codeKeys(id()).lock, 900);
    expect(await shown()).toEqual(expect.any(String));
    await db.query(`UPDATE users SET status = 'INACTIVE' WHERE id = $1`, [id()]);
    expect(await shown()).toBeNull();
  });

  it('refuses your own account, an account that is off, a missing body, and anyone but an administrator', async () => {
    expect((await secure({ keep: {} }, 'admin', users.admin.id).expect(400)).body.message).toBe('Use Account security for your own account.');
    await signOut(users.admin.id).expect(400);
    await agents.admin.get(`/api/users/${users.admin.id}/ways-in`).set(headers).expect(400);
    await secure({}).expect(400);
    await secure({ keep: { google: 'yes' } }).expect(400);
    await agents.admin.post(`/api/users/${users.riley.id}/sign-out`).set(headers).send({}).expect(400);
    const riley = agent();
    await login(riley).expect(200);
    for (const path of ['secure', 'sign-out']) await riley.post(`/api/users/${users.admin.id}/${path}`).set(headers).send({ keep: {}, confirmed: true }).expect(403);
    await riley.get(`/api/users/${users.admin.id}/ways-in`).set(headers).expect(403);
    for (const table of KEPT_IF_REFUSED) await WAYS_IN[table]();
    const before = await left();
    await db.query(`UPDATE users SET status = 'INACTIVE' WHERE id = $1`, [users.riley.id]);
    for (const refused of [() => secure({ keep: {} }), () => signOut()]) expect((await refused().expect(409)).body).toMatchObject({ reason: 'ACCOUNT_OFF' });
    // Refused whole: nothing changed or recorded.
    expect(await left()).toEqual(before);
    expect(await db.query(`SELECT "passwordHash", "mustChangePassword" FROM users WHERE id = $1`, [users.riley.id])).toEqual([{ passwordHash, mustChangePassword: false }]);
    expect(await events()).toEqual([]);
  });

  it('won’t silently replace a password another administrator just made, on either page', async () => {
    const reset = (by: 'admin' | 'admin2', body = {}) => agents[by].patch(`/api/users/${users.riley.id}`).set(headers).send({ generatePassword: true, ...body });
    const { generatedPassword } = (await secure({ keep: {} }, 'admin2').expect(200)).body;
    for (const table of KEPT_IF_REFUSED) await WAYS_IN[table]();
    const before = await left();
    const refused = (await secure({ keep: {} }).expect(409)).body;
    expect(await left()).toEqual(before);
    expect(refused).toMatchObject({ reason: 'PASSWORD_JUST_MADE', title: 'Sam Example made a new password', since: expect.any(String), message: 'Ask Sam for it. If you go on, that password stops working.' });
    expect((await reset('admin').expect(409)).body.reason).toBe('PASSWORD_JUST_MADE');
    const [{ hash }] = await db.query(`SELECT "passwordHash" AS hash FROM users WHERE id = $1`, [users.riley.id]);
    expect(await verifyPassword(hash, generatedPassword)).toBe(true);
    // The one who made it may go on (a lost answer), and so may anyone who says so.
    await secure({ keep: {} }, 'admin2').expect(200);
    await reset('admin', { again: true }).expect(200);
    await reset('admin2').expect(409);
    await secure({ keep: {}, again: true }, 'admin2').expect(200);
    // Free again once the person replaced it, or after 10 minutes.
    await db.query(`UPDATE users SET "mustChangePassword" = false WHERE id = $1`, [users.riley.id]);
    await secure({ keep: {} }).expect(200);
    await db.query(`UPDATE staff_security_events SET "createdAt" = now() - interval '11 minutes' WHERE "userId" = $1`, [users.riley.id]);
    await secure({ keep: {} }, 'admin2').expect(200);
    // At the same moment: one makes it, the other is told.
    await db.query(`UPDATE users SET "mustChangePassword" = false WHERE id = $1`, [users.riley.id]);
    const both = await Promise.all([secure({ keep: {} }).then(response => response), secure({ keep: {} }, 'admin2').then(response => response)]);
    expect(both.map(response => response.status).sort()).toEqual([200, 409]);
  }, 30000);

  it('ends the limits where wrong passwords were typed, without keeping an address, for every new password', async () => {
    const wrong = 'not-the-password-here', ip = '198.51.100.20', other = 'nobody.here@example.test';
    const makes: (() => Promise<string>)[] = [
      async () => (await secure({ keep: {} }).expect(200)).body.generatedPassword as string,
      async () => (await agents.admin.patch(`/api/users/${users.riley.id}`).set(headers).send({ generatePassword: true }).expect(200)).body.generatedPassword as string,
      async () => { await WAYS_IN.staff_mfa(); return (await reset().expect(200)).body.generatedPassword as string; }];
    for (const make of makes) {
      await db.query('DELETE FROM login_attempts');
      for (let i = 0; i < 10; i++) await login(agent(), wrong, ip).expect(401);
      for (let i = 0; i < 10; i++) await login(agent(), wrong, '198.51.100.21').expect(401);
      await login(agent(), password, ip).expect(429);
      const made = await make();
      await login(agent(), made, ip).expect(200);
      // Counting starts again from none, and refuses as before.
      for (let i = 0; i < 10; i++) await login(agent(), wrong, ip).expect(401);
      await login(agent(), made, ip).expect(429);
      expect(JSON.stringify(await db.query('SELECT key FROM login_attempts'))).not.toMatch(/198\.51|riley/);
    }
    // An email nobody has answers just the same, before and after a marker.
    const unknown = () => agent().post('/api/auth/login').set({ ...headers, 'x-client-ip': ip }).send({ email: other, password: wrong });
    const known = (await login(agent(), wrong, '198.51.100.22').expect(401)).body;
    for (let i = 0; i < 10; i++) expect((await unknown().expect(401)).body).toEqual(known);
    expect((await unknown().expect(429)).body).toEqual((await login(agent(), wrong, ip).expect(429)).body);
    await db.query(`INSERT INTO login_attempts (key, attempts, "expiresAt") VALUES ($1, 7, now() + interval '5 minutes')`, [attemptKey('login-email-marker', other)]);
    await unknown().expect(401);
  }, 60000);

  // Section 92 slice 3: who is locked out, and Unlock.
  const WRONG = 'not-the-password-here';
  const guess = async (times: number, ip: string) => { for (let i = 0; i < times; i++) await login(agent(), WRONG, ip).expect(401); };
  const shownFor = async (who = id()) => ((await agents.admin2.get('/api/security').set(headers).expect(200)).body.people as { id: string; lockedUntil: string | null; passwords: { count: number; since: string; until: string; locked: boolean } | null }[]).find(person => person.id === who)!;
  const unlock = (body: object = { confirmed: true, codes: false }, who = id()) => agents.admin.post(`/api/users/${who}/mfa/unlock`).set(headers).send(body);
  const kept = (...types: string[]) => db.query(`SELECT type, "actorId", metadata FROM staff_security_events WHERE "userId" = $1 AND type = ANY($2) ORDER BY "createdAt"`, [id(), types]);
  // The row is written after the answer.
  const settled = () => new Promise(resolve => setTimeout(resolve, 150));

  it('shows 10 wrong passwords as many and 20 as a lock, and Unlock lets the right one in where they were typed', async () => {
    await guess(9, '198.51.100.30');
    expect((await shownFor()).passwords).toBeNull();
    await guess(1, '198.51.100.30');
    const many = (await shownFor()).passwords!;
    expect(many).toEqual({ count: 10, since: expect.any(String), until: expect.any(String), locked: false });
    expect(Date.parse(many.until) - Date.parse(many.since)).toBe(15 * 60_000);
    expect(Math.abs(Date.parse(many.since) - Date.now())).toBeLessThan(30_000);
    // Refused where they were typed, not elsewhere; the wait at their desk ends with Unlock.
    await login(agent(), password, '198.51.100.30').expect(429);
    await guess(10, '198.51.100.31');
    expect((await shownFor()).passwords).toMatchObject({ count: 20, locked: true });
    await login(agent(), password, '198.51.100.32').expect(429);
    await unlock().expect(200);
    expect((await shownFor()).passwords).toBeNull();
    for (const ip of ['198.51.100.30', '198.51.100.32']) await login(agent(), password, ip).expect(200);
    expect(await kept('MFA_UNLOCKED')).toEqual([{ type: 'MFA_UNLOCKED', actorId: users.admin.id, metadata: { codes: false, passwords: true } }]);
  }, 30000);

  it('ends both kinds together, keeping the count of code locks', async () => {
    const keys = codeKeys(id());
    for (const key of [keys.failures, keys.lockouts]) await countAttempt(db, key, 900);
    await lockKey(db, keys.lock, 900);
    await guess(1, '198.51.100.33');
    await db.query('UPDATE login_attempts SET attempts = 20 WHERE key = $1', [attemptKey('login-email', users.riley.email)]);
    expect(await shownFor()).toMatchObject({ lockedUntil: expect.any(String), passwords: { count: 20, locked: true } });
    await unlock({ confirmed: true, codes: true }).expect(200);
    expect(await shownFor()).toMatchObject({ lockedUntil: null, passwords: null });
    expect((await db.query('SELECT key FROM login_attempts WHERE key = ANY($1)', [Object.values(keys)])).map((row: { key: string }) => row.key)).toEqual([keys.lockouts]);
    expect(await kept('MFA_UNLOCKED')).toEqual([{ type: 'MFA_UNLOCKED', actorId: users.admin.id, metadata: { codes: true, passwords: true } }]);
  }, 30000);

  it('refuses Unlock when nothing is locked, when a lock after wrong codes came since the page was read, on an account that is off, on your own and without the tick', async () => {
    const nothing = async () => { expect(await kept('MFA_UNLOCKED')).toEqual([]); };
    expect((await unlock().expect(409)).body).toMatchObject({ reason: 'NOTHING_LOCKED', title: 'There is nothing to unlock any more' });
    // Below 10 there is nothing on the page, so nothing to unlock.
    await guess(9, '198.51.100.34');
    await unlock().expect(409);
    await guess(1, '198.51.100.34');
    await unlock({ codes: false }).expect(400);
    await unlock({ confirmed: true, codes: 'no' }).expect(400);
    await lockKey(db, codeKeys(id()).lock, 900);
    expect((await unlock().expect(409)).body).toMatchObject({ reason: 'CODES_LOCKED', title: 'Riley is now locked out after wrong codes too' });
    expect(await shownFor()).toMatchObject({ lockedUntil: expect.any(String), passwords: { count: 10 } });
    await db.query(`UPDATE users SET status = 'INACTIVE' WHERE id = $1`, [id()]);
    expect(await shownFor()).toMatchObject({ lockedUntil: null, passwords: null });
    expect((await unlock().expect(409)).body.reason).toBe('ACCOUNT_OFF');
    await nothing();

    await lockKey(db, attemptKey('login-email', users.admin.email), 900);
    await db.query('UPDATE login_attempts SET attempts = 20 WHERE key = $1', [attemptKey('login-email', users.admin.email)]);
    expect((await shownFor(users.admin.id)).passwords).toMatchObject({ locked: true });
    await unlock({ confirmed: true, codes: false }, users.admin.id).expect(400);
    expect((await shownFor(users.admin.id)).passwords).toMatchObject({ locked: true });

    // Only an administrator, whoever is locked.
    await db.query('TRUNCATE login_attempts');
    await db.query(`UPDATE users SET status = 'ACTIVE' WHERE id = $1`, [id()]);
    const riley = agent();
    await login(riley).expect(200);
    await lockKey(db, codeKeys(users.admin2.id).lock, 900);
    await riley.post(`/api/users/${users.admin2.id}/mfa/unlock`).set(headers).send({ confirmed: true, codes: true }).expect(403);
    expect((await shownFor(users.admin2.id)).lockedUntil).not.toBeNull();
  }, 30000);

  it('refuses Unlock from a page that doesn’t say whether it showed wrong codes', async () => {
    await lockKey(db, codeKeys(id()).lock, 900);
    await unlock({ confirmed: true }).expect(400);
    expect((await shownFor()).lockedUntil).not.toBeNull();
  });

  it('keeps many wrong passwords in the history once a day, and nothing for an email nobody has or an account that is off', async () => {
    const read = () => db.query(`SELECT "userId", "actorId", metadata FROM staff_security_events WHERE type = 'MANY_WRONG_PASSWORDS'`);
    const rows = async () => { await settled(); return read(); };
    // One that must come is waited for, so a slow computer can't fail it.
    const arrived = async (n: number) => { for (let i = 0; i < 100 && (await read()).length < n; i++) await new Promise(resolve => setTimeout(resolve, 50)); return rows(); };
    await guess(9, '198.51.100.35');
    expect(await rows()).toEqual([]);
    await guess(1, '198.51.100.35');
    // Whose, and no more: never where they were typed or how many.
    expect(await arrived(1)).toEqual([{ userId: id(), actorId: null, metadata: {} }]);
    await unlock().expect(200);
    await guess(10, '198.51.100.35');
    expect(await rows()).toHaveLength(1);
    await db.query(`UPDATE staff_security_events SET "createdAt" = now() - interval '25 hours'`);
    await db.query('TRUNCATE login_attempts');
    await guess(10, '198.51.100.35');
    expect(await arrived(2)).toHaveLength(2);
    await db.query('TRUNCATE login_attempts, staff_security_events');
    for (let i = 0; i < 10; i++) await agent().post('/api/auth/login').set({ ...headers, 'x-client-ip': '198.51.100.36' }).send({ email: 'nobody.here@example.test', password: WRONG }).expect(401);
    await db.query(`UPDATE users SET status = 'INACTIVE' WHERE id = $1`, [id()]);
    await guess(10, '198.51.100.37');
    expect(await rows()).toEqual([]);
  }, 60000);

  it('resets two-step verification with a new password, so the old one alone lets nobody in', async () => {
    for (const add of Object.values(WAYS_IN)) await add();
    const limits = [...Object.values(codeKeys(id())), enrolKey(id()), googleLinkKey(id()), passwordChangeKey(id())];
    for (const key of limits) await countAttempt(db, key, 900);
    const { body } = await reset().expect(200);
    expect(body).toEqual({ mfaEnabled: false, generatedPassword: expect.stringMatching(/^(\w{4}-){3}\w{4}$/), email: users.riley.email, done: { devices: 1, twoStep: true, signature: true } });
    // Google and Telegram are theirs still; everything else that let them in is gone.
    expect(await left()).toEqual(['staff_google_links', 'staff_telegram_links']);
    expect(await db.query('SELECT key FROM login_attempts WHERE key = ANY($1)', [limits])).toEqual([]);
    expect(await db.query(`SELECT type, metadata FROM staff_security_events WHERE "userId" = $1 AND "actorId" = $2`, [id(), users.admin.id])).toEqual([{ type: 'MFA_RESET_BY_ADMIN', metadata: { password: true, devices: 1, twoStep: true, signature: true } }]);
    await login(agent()).expect(401);
    expect((await login(agent(), body.generatedPassword).expect(200)).body.stage).toBe('password');
  }, 20000);

  it('makes another password when the first answer was lost, but never over a password they chose', async () => {
    // Nothing to reset: they turned it off themselves meanwhile.
    expect((await reset().expect(409)).body).toMatchObject({ reason: 'NO_TWO_STEP' });
    expect(await db.query('SELECT "passwordHash" FROM users WHERE id = $1', [id()])).toEqual([{ passwordHash }]);
    // The same over a password made another way: only a reset can be asked for again.
    const other = (await agents.admin.patch(`/api/users/${id()}`).set(headers).send({ generatePassword: true }).expect(200)).body.generatedPassword;
    expect((await reset().expect(409)).body.reason).toBe('NO_TWO_STEP');
    await login(agent(), other).expect(200);
    await WAYS_IN.staff_mfa();
    const lost = (await reset().expect(200)).body.generatedPassword;
    const { body } = await reset().expect(200);
    expect(body.done).toEqual({ devices: 0, twoStep: false, signature: false });
    // However long it took to press the button again.
    await db.query(`UPDATE staff_security_events SET "createdAt" = now() - interval '1 hour' WHERE "userId" = $1`, [id()]);
    await login(agent(), lost).expect(401);
    await login(agent(), body.generatedPassword).expect(200);
    const latest = (await reset().expect(200)).body.generatedPassword;
    await login(agent(), latest).expect(200);
    // Another administrator is told whose password it is, and may go on.
    expect((await reset(undefined, 'admin2').expect(409)).body).toMatchObject({ reason: 'PASSWORD_JUST_MADE', title: 'Morgan Example made a new password' });
    await reset({ confirmed: true, again: true }, 'admin2').expect(200);
    expect((await secure({ keep: {} }).expect(409)).body).toMatchObject({ reason: 'PASSWORD_JUST_MADE', title: 'Sam Example made a new password' });
    // Refused before anything goes: their two-step, devices and signature, and the password Sam just made.
    for (const table of KEPT_IF_REFUSED) await WAYS_IN[table]();
    const kept = async () => ({ left: await left(), hash: await db.query('SELECT "passwordHash" FROM users WHERE id = $1', [id()]), resets: await db.query(`SELECT 1 FROM staff_security_events WHERE "userId" = $1 AND type = 'MFA_RESET_BY_ADMIN'`, [id()]) });
    let before = await kept();
    expect((await reset().expect(409)).body.reason).toBe('PASSWORD_JUST_MADE');
    expect(await kept()).toEqual(before);
    // Once they replaced it, Reset again can't take their own password or a new setup away; nor can a first try with nothing to reset.
    await db.query(`UPDATE users SET "mustChangePassword" = false WHERE id = $1`, [id()]);
    expect((await reset({ confirmed: true, again: true }).expect(409)).body).toMatchObject({ reason: 'PASSWORD_REPLACED', title: 'Riley has already chosen their own password' });
    expect(await kept()).toEqual(before);
    await db.query('DELETE FROM staff_mfa WHERE "userId" = $1', [id()]);
    before = await kept();
    expect((await reset({ confirmed: true, again: true }).expect(409)).body.reason).toBe('PASSWORD_REPLACED');
    expect((await reset(undefined, 'admin2').expect(409)).body.reason).toBe('NO_TWO_STEP');
    expect(await kept()).toEqual(before);
  }, 30000);

  it('refuses a reset of your own or of an account that is off, and from a page that can’t show a password', async () => {
    await WAYS_IN.staff_mfa();
    await reset({ confirmed: 'yes' }).expect(400);
    await agents.admin.post(`/api/users/${users.admin.id}/mfa/reset`).set(headers).send({ confirmed: true }).expect(400);
    await db.query(`UPDATE users SET status = 'INACTIVE' WHERE id = $1`, [id()]);
    expect((await reset().expect(409)).body).toMatchObject({ reason: 'ACCOUNT_OFF' });
    expect(await left()).toEqual(['staff_mfa']);
    await db.query(`UPDATE users SET status = 'ACTIVE' WHERE id = $1`, [id()]);
    expect((await reset({}).expect(400)).body.message).toEqual(['Reload the page: a reset now makes a new password too.']);
    expect(await left()).toEqual(['staff_mfa']);
  }, 20000);

  it('keeps which role, and on or off, in the history', async () => {
    const change = (userId: string, body: object) => agents.admin.patch(`/api/users/${userId}`).set(headers).send(body).expect(200);
    const made = (await agents.admin.post('/api/users').set(headers).send({ firstName: 'Casey', lastName: 'Example', email: 'secure.casey@example.test', role: 'IT_SPECIALIST' }).expect(201)).body.id as string;
    // Their first password was made just now too: another administrator is told before replacing it.
    expect((await agents.admin2.post(`/api/users/${made}/secure`).set(headers).send({ keep: {} }).expect(409)).body).toMatchObject({ reason: 'PASSWORD_JUST_MADE' });
    await change(made, { role: 'DISPATCHER_MANAGER' }); await change(made, { status: 'INACTIVE' }); await change(made, { status: 'ACTIVE', firstName: 'Kasey' });
    const kept: { type: string; metadata: Record<string, unknown> }[] = await db.query('SELECT type, metadata FROM staff_security_events WHERE "userId" = $1 ORDER BY "createdAt"', [made]);
    const of = (type: string) => kept.filter(event => event.type === type).map(({ metadata }) => Object.fromEntries(Object.entries(metadata).filter(([key]) => key !== 'fields' && key !== 'sessionsRevoked')));
    expect([of('USER_CREATED'), of('USER_ROLE_CHANGED'), of('USER_STATUS_CHANGED'), of('USER_NAME_CHANGED')]).toEqual([[{ role: 'IT_SPECIALIST' }], [{ from: 'IT_SPECIALIST', to: 'DISPATCHER_MANAGER' }], [{ status: 'INACTIVE' }, { status: 'ACTIVE' }], [{}]]);
    const page = (await agents.admin.get('/api/security').set(headers).expect(200)).body;
    expect(page.events.find((event: { type: string; account: string }) => event.type === 'USER_ROLE_CHANGED' && event.account === 'Kasey Example').metadata).toMatchObject({ from: 'IT_SPECIALIST', to: 'DISPATCHER_MANAGER' });
    await db.query('DELETE FROM users WHERE id = $1', [made]);
  }, 20000);

  it('names the person on rows of their own two-step from before the actor was kept, and nobody on a lock or a reset by the workspace', async () => {
    await db.query(`INSERT INTO staff_security_events ("userId", type) VALUES ($1, 'MFA_ENROLLED'), ($1, 'MFA_RECOVERY_CODE_USED'), ($1, 'MFA_LOCKED_OUT'), ($1, 'MFA_RESET_BY_ADMIN')`, [users.riley.id]);
    const { events: shown } = (await agents.admin.get('/api/security').set(headers).expect(200)).body as { events: { type: string; account: string; actor: string | null }[] };
    const by = (type: string) => { const event = shown.find(row => row.type === type)!; return event.actor === null ? null : event.actor === event.account; };
    expect(['MFA_ENROLLED', 'MFA_RECOVERY_CODE_USED', 'MFA_LOCKED_OUT', 'MFA_RESET_BY_ADMIN'].map(by)).toEqual([true, true, null, null]);
  });

  it('signs out everywhere, devices and unused connect links included, and keeps the rest', async () => {
    const riley = agent();
    await login(riley).expect(200);
    for (const table of ['staff_google_links', 'staff_telegram_links', 'staff_telegram_link_tokens', 'staff_trusted_devices', 'staff_trusted_devices', 'staff_saved_signatures']) await WAYS_IN[table]();
    expect((await signOut().expect(200)).body).toEqual({ devices: 2 });
    await riley.get('/api/auth/me').set(headers).expect(401);
    expect(await left()).toEqual(['staff_google_links', 'staff_saved_signatures', 'staff_telegram_links']);
    await login(agent()).expect(200);
    expect(await events()).toEqual([{ type: 'SIGNED_OUT_EVERYWHERE', actorId: users.admin.id, metadata: { devices: 2 } }]);
  });

  it('waits for the bot when someone opens the connect link at that moment, then removes what it connected', async () => {
    await WAYS_IN.staff_telegram_link_tokens();
    const bot = db.createQueryRunner();
    await bot.connect(); await bot.startTransaction();
    try {
      await bot.query(`UPDATE staff_telegram_link_tokens SET "consumedAt" = now() WHERE "userId" = $1`, [users.riley.id]);
      const securing = secure({ keep: {} }).then(response => response);
      await new Promise(resolve => setTimeout(resolve, 600));
      await bot.query(`INSERT INTO staff_telegram_links ("userId", "chatId", username, "linkedAt") VALUES ($1, '77', 'fictional', now())`, [users.riley.id]);
      await bot.commitTransaction();
      const { status, body } = await securing;
      expect([status, body.done.telegram]).toEqual([200, true]);
    } finally { if (bot.isTransactionActive) await bot.rollbackTransaction(); await bot.release(); }
    expect(await count('staff_telegram_links')).toBe(0);
  }, 20000);
});
