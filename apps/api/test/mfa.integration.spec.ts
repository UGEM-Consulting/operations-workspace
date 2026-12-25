import { randomBytes } from 'node:crypto';
import { INestApplication, Logger } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { Test } from '@nestjs/testing';
import { TypeOrmModule } from '@nestjs/typeorm';
import request from 'supertest';
import { DataSource } from 'typeorm';
import { validateEnvironment } from '../src/config/environment';
import { databaseOptions } from '../src/database/options';
import { configureApp } from '../src/common/configure-app';
import { AuthModule } from '../src/modules/auth/auth.module';
import { installSessions } from '../src/modules/auth/session';
import { SecretBox } from '../src/modules/auth/mfa-crypto';
import { hashPassword } from '../src/modules/auth/password';
import { Role, User, UserStatus } from '../src/modules/users/user.entity';
import { StaffMfa1792720000000 } from '../src/database/migrations/1792720000000-StaffMfa';
import { attemptKey, lockKey } from '../src/modules/auth/attempts';
import { enrolForTest, ownCode, totpCode } from './mfa-helpers';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { deviceCookieName } from '../src/modules/auth/trusted-devices';
import { clearTables } from './clear-tables';

type Agent = ReturnType<typeof request.agent>;
const integration = process.env.TEST_DATABASE_URL ? describe : describe.skip;
integration('Staff two-step verification (isolated PostgreSQL database only)', () => {
  let app: INestApplication;
  let db: DataSource;
  let closeSessions: () => Promise<void>;
  const password = randomBytes(24).toString('base64url');
  const env = validateEnvironment({ NODE_ENV: 'test', DATABASE_URL: process.env.TEST_DATABASE_URL ?? 'postgresql://localhost/operations_m2_test',
    CORS_ORIGINS: 'http://localhost:3000', WEB_ORIGIN: 'http://localhost:3000', SESSION_SECRET: randomBytes(32).toString('hex'),
    BFF_SHARED_SECRET: randomBytes(32).toString('hex'), SESSION_TTL_SECONDS: 3600, MFA_ENCRYPTION_KEY: randomBytes(32).toString('base64') });
  const headers = { 'x-workspace-key': env.BFF_SHARED_SECRET, origin: env.WEB_ORIGIN, 'x-csrf-protection': '1' };
  const users: Record<'admin' | 'admin2' | 'manager' | 'it', User> = {} as never;
  const agent = (): Agent => request.agent(app.getHttpServer());
  const login = (client: Agent, user: User) => client.post('/api/auth/login').set(headers).send({ email: user.email, password });
  const verify = (client: Agent, code: string) => client.post('/api/auth/mfa/verify').set(headers).send({ code });
  const events = async (userId: string) => (await db.query(`SELECT type, "actorId", metadata FROM staff_security_events WHERE "userId" = $1 ORDER BY "createdAt"`, [userId])) as { type: string; actorId: string | null; metadata: Record<string, unknown> }[];
  const clearReplay = (userId: string) => db.query(`UPDATE staff_mfa SET "lastUsedStep" = NULL WHERE "userId" = $1`, [userId]);
  /** Enrols through the real API from a forced or voluntary enrolment session. */
  async function enrolViaApi(client: Agent) {
    const setup = await client.post('/api/auth/mfa/enrolment').set(headers).send({}).expect(200);
    const secret = (setup.body.manualKey as string).replace(/\s/g, '');
    const confirmed = await client.post('/api/auth/mfa/enrolment/confirm').set(headers).send({ code: totpCode(secret) }).expect(200);
    return { setup: setup.body, secret, recoveryCodes: confirmed.body.recoveryCodes as string[], confirmed };
  }

  beforeAll(async () => {
    // Explicit opt-in and a dedicated database name prevent accidental use of application data.
    if (!new URL(env.DATABASE_URL).pathname.endsWith('_test')) throw new Error('TEST_DATABASE_URL must name a dedicated database ending in _test');
    db = await new DataSource(databaseOptions(env)).initialize();
    await db.runMigrations();
    await clearTables(db, 'TRUNCATE staff_sessions, login_attempts, users CASCADE');
    const passwordHash = await hashPassword(password);
    for (const [key, role] of [['admin', Role.SYSTEM_ADMIN], ['admin2', Role.SYSTEM_ADMIN], ['manager', Role.DISPATCHER_MANAGER], ['it', Role.IT_SPECIALIST]] as const) {
      users[key] = await db.getRepository(User).save({ firstName: 'Fictional', lastName: 'Staff', email: `mfa.${key}@example.test`, role, status: UserStatus.ACTIVE, passwordHash });
    }
    const module = await Test.createTestingModule({ imports: [ConfigModule.forRoot({ isGlobal: true, ignoreEnvFile: true, load: [() => env] }), TypeOrmModule.forRoot(databaseOptions(env)), AuthModule] }).compile();
    app = module.createNestApplication();
    closeSessions = installSessions(app, env);
    configureApp(app, env.CORS_ORIGINS);
    await app.init();
  }, 30000);
  beforeEach(async () => {
    await db.query('TRUNCATE login_attempts, staff_security_events, staff_mfa, staff_mfa_recovery_codes');
    await db.query(`UPDATE staff_security_settings SET "mfaRequiredFor" = 'ADMINS'`);
  });
  afterAll(async () => { if (closeSessions) await closeSessions(); if (app) await app.close(); if (db?.isInitialized) await db.destroy(); });

  it('forces administrator enrolment before any staff access and stores only ciphertext and hashes', async () => {
    const client = agent();
    expect((await login(client, users.admin).expect(200)).body).toEqual({ mfa: 'enrol', landingPage: '/login/mfa-setup' });
    for (const path of ['/api/auth/me', '/api/users', '/api/auth/mfa', '/api/access/dashboard']) await client.get(path).set(headers).expect(401);
    await verify(client, '123456').expect(401);
    const setup = await client.post('/api/auth/mfa/enrolment').set(headers).send({}).expect(200);
    expect(setup.body.qrCode).toMatch(/^data:image\/svg\+xml;base64,/);
    expect(setup.body.uri).toMatch(/^otpauth:\/\/totp\/UGEM%20Workspace:mfa\.admin%40example\.test\?/);
    const secret = (setup.body.manualKey as string).replace(/\s/g, '');
    await client.post('/api/auth/mfa/enrolment/confirm').set(headers).send({ code: totpCode(secret, 5) }).expect(401);
    await client.get('/api/auth/me').set(headers).expect(401);
    const confirmed = await client.post('/api/auth/mfa/enrolment/confirm').set(headers).send({ code: totpCode(secret) }).expect(200);
    expect(confirmed.body.user.role).toBe(Role.SYSTEM_ADMIN);
    expect(confirmed.body.recoveryCodes).toHaveLength(10);
    expect(new Set(confirmed.body.recoveryCodes).size).toBe(10);
    await client.get('/api/auth/me').set(headers).expect(200);
    const [stored] = await db.query(`SELECT "secretCiphertext", "confirmedAt" FROM staff_mfa WHERE "userId" = $1`, [users.admin.id]);
    expect(stored.confirmedAt).not.toBeNull();
    expect(stored.secretCiphertext).toMatch(/^v1:/);
    expect(stored.secretCiphertext).not.toContain(secret);
    const codes: { codeHash: string }[] = await db.query(`SELECT "codeHash" FROM staff_mfa_recovery_codes WHERE "userId" = $1`, [users.admin.id]);
    expect(codes).toHaveLength(10);
    for (const { codeHash } of codes) expect(codeHash).toMatch(/^\$argon2id\$/);
    const audit = await events(users.admin.id);
    expect(audit).toEqual([{ type: 'MFA_ENROLLED', actorId: users.admin.id, metadata: { recoveryCodes: 10, method: 'TOTP' } }]);
    expect(JSON.stringify(audit)).not.toContain(secret);
    await client.post('/api/auth/mfa/enrolment').set(headers).send({}).expect(409);
  });

  it('signs in with a code, rejects wrong and replayed codes, and grants nothing while pending', async () => {
    const secret = await enrolForTest(db, env.MFA_ENCRYPTION_KEY!, users.admin.id);
    const pending = agent();
    expect((await login(pending, users.admin).expect(200)).body).toEqual({ mfa: 'verify', landingPage: '/login/mfa' });
    await pending.get('/api/auth/me').set(headers).expect(401);
    await pending.post('/api/auth/mfa/enrolment').set(headers).send({}).expect(401);
    await verify(pending, totpCode(secret, 3)).expect(401);
    await verify(pending, '<code>').expect(400);
    await pending.post('/api/auth/mfa/verify').set(headers).send({ code: totpCode(secret), extra: true }).expect(400);
    const code = totpCode(secret);
    const signedIn = await verify(pending, code).expect(200);
    expect(signedIn.body.user.id).toBe(users.admin.id);
    await pending.get('/api/auth/me').set(headers).expect(200);
    // The same code cannot complete another sign-in, even in a new session.
    const replay = agent();
    await login(replay, users.admin).expect(200);
    await verify(replay, code).expect(401);
    await replay.get('/api/auth/me').set(headers).expect(401);
    // A completed session cannot use the verify step again.
    await verify(pending, totpCode(secret, 1)).expect(401);
  });

  it('accepts each recovery code once and records only metadata', async () => {
    const client = agent();
    await login(client, users.admin).expect(200);
    const { recoveryCodes, secret } = await enrolViaApi(client);
    const recovery = agent();
    await login(recovery, users.admin).expect(200);
    const used = await verify(recovery, recoveryCodes[0].toLowerCase().replace('-', ' ')).expect(200);
    expect(used.body.recoveryCodesRemaining).toBe(9);
    await recovery.get('/api/auth/me').set(headers).expect(200);
    const again = agent();
    await login(again, users.admin).expect(200);
    await verify(again, recoveryCodes[0]).expect(401);
    const audit = await events(users.admin.id);
    expect(audit.map(event => event.type)).toEqual(['MFA_ENROLLED', 'MFA_RECOVERY_CODE_USED']);
    expect(audit[1]).toMatchObject({ actorId: users.admin.id, metadata: { remaining: 9 } });
    expect(JSON.stringify(audit)).not.toContain(recoveryCodes[0]);
    // Regenerating requires a current authenticator code (not a recovery code) and replaces all codes.
    await recovery.post('/api/auth/mfa/recovery-codes').set(headers).send({ code: recoveryCodes[1] }).expect(401);
    await clearReplay(users.admin.id);
    const regenerated = await recovery.post('/api/auth/mfa/recovery-codes').set(headers).send({ code: totpCode(secret) }).expect(200);
    expect(regenerated.body.recoveryCodes).toHaveLength(10);
    const old = agent();
    await login(old, users.admin).expect(200);
    await verify(old, recoveryCodes[1]).expect(401);
  }, 30000);

  it('takes a recovery code once when the stored authenticator secret can’t be opened, and refuses any other code as usual (REL-3)', async () => {
    const client = agent();
    await login(client, users.admin).expect(200);
    const { recoveryCodes, secret } = await enrolViaApi(client);
    const wrong = async (code: string) => { const other = agent(); await login(other, users.admin).expect(200); const answer = await verify(other, code).expect(401); await other.get('/api/auth/me').set(headers).expect(401); return answer.body; };
    const usual = await wrong('ZZZZZ-ZZZZZ');
    await db.query('TRUNCATE login_attempts');
    // The key was lost and replaced: the secret is sealed under one this server no longer has.
    await db.query(`UPDATE staff_mfa SET "secretCiphertext" = $2 WHERE "userId" = $1`, [users.admin.id, new SecretBox(randomBytes(32).toString('base64')).seal(secret, users.admin.id)]);
    const logged = jest.spyOn(Logger, 'error').mockImplementation(() => undefined);
    // The right authenticator code can't be checked, and a wrong recovery code is wrong: the same refusal as ever, never a server error.
    expect([await wrong(totpCode(secret)), await wrong('ZZZZZ-ZZZZZ')]).toEqual([usual, usual]);
    // The log says what to fix, never who or which code.
    expect(logged.mock.calls.map(call => String(call[0]))).toEqual(Array(2).fill(expect.stringContaining('check MFA_ENCRYPTION_KEY')));
    expect(JSON.stringify(logged.mock.calls)).not.toMatch(new RegExp([users.admin.id, users.admin.email, secret].join('|')));
    const recovery = agent();
    await login(recovery, users.admin).expect(200);
    expect((await verify(recovery, recoveryCodes[0]).expect(200)).body.recoveryCodesRemaining).toBe(9);
    await recovery.get('/api/auth/me').set(headers).expect(200);
    await wrong(recoveryCodes[0]);
    // Signed in, they set up a new authenticator under the key the server has now, and its codes work.
    const started = await recovery.post('/api/auth/mfa/replacement').set(headers).send({}).expect(200), fresh = (started.body.manualKey as string).replace(/\s/g, '');
    await recovery.post('/api/auth/mfa/replacement/confirm').set(headers).send({ code: totpCode(fresh), replacementId: started.body.replacementId }).expect(200);
    await clearReplay(users.admin.id);
    const later = agent();
    await login(later, users.admin).expect(200);
    await verify(later, totpCode(fresh)).expect(200);
    logged.mockRestore();
  }, 30000);

  it('still locks out after five wrong codes when the secret can’t be opened, even for a right recovery code (REL-3)', async () => {
    const client = agent();
    await login(client, users.admin).expect(200);
    const { recoveryCodes, secret } = await enrolViaApi(client);
    await db.query(`UPDATE staff_mfa SET "secretCiphertext" = $2 WHERE "userId" = $1`, [users.admin.id, new SecretBox(randomBytes(32).toString('base64')).seal(secret, users.admin.id)]);
    const logged = jest.spyOn(Logger, 'error').mockImplementation(() => undefined);
    const guesser = agent();
    await login(guesser, users.admin).expect(200);
    for (let i = 0; i < 5; i++) await verify(guesser, '000000');
    const locked = agent();
    await login(locked, users.admin);
    await verify(locked, recoveryCodes[0]).expect(429);
    expect((await db.query(`SELECT count(*)::int AS used FROM staff_mfa_recovery_codes WHERE "userId" = $1 AND "usedAt" IS NOT NULL`, [users.admin.id]))[0].used).toBe(0);
    logged.mockRestore();
  }, 30000);

  it('locks out after five wrong codes across sessions, even for a correct code', async () => {
    const secret = await enrolForTest(db, env.MFA_ENCRYPTION_KEY!, users.admin.id);
    const first = agent();
    await login(first, users.admin).expect(200);
    // Codes five steps ahead are outside the ±1 step drift window.
    for (let attempt = 0; attempt < 5; attempt++) await verify(first, totpCode(secret, 5 + attempt)).expect(401);
    const client = agent();
    await login(client, users.admin).expect(200);
    await verify(client, totpCode(secret)).expect(429);
    await verify(client, totpCode(secret)).expect(429);
    await client.get('/api/auth/me').set(headers).expect(401);
    expect((await events(users.admin.id)).map(event => event.type)).toEqual(['MFA_LOCKED_OUT']);
  });

  it('lengthens a repeated lockout to one hour, never longer', async () => {
    const secret = await enrolForTest(db, env.MFA_ENCRYPTION_KEY!, users.admin.id);
    const client = agent();
    await login(client, users.admin).expect(200);
    const endLock = () => db.query(`UPDATE login_attempts SET "expiresAt" = now() - interval '1 second' WHERE key = $1`, [attemptKey('mfa-lock', users.admin.id)]);
    for (const label of ['15 minutes', '1 hour', '1 hour']) {
      for (let attempt = 0; attempt < 5; attempt++) await verify(client, totpCode(secret, 10)).expect(401);
      expect((await verify(client, totpCode(secret, 10)).expect(429)).body.message).toBe(`Too many incorrect codes. Try again in ${label}.`);
      // While locked, even a correct code is refused without extending the lock.
      expect((await verify(client, totpCode(secret)).expect(429)).body.message).toBe('Too many incorrect codes. Try again later.');
      await endLock();
    }
    const lockouts = (await events(users.admin.id)).filter(event => event.type === 'MFA_LOCKED_OUT').map(event => event.metadata);
    expect(lockouts).toEqual([900, 3600, 3600].map((lockoutSeconds, index) => ({ lockoutSeconds, lockoutsInSeries: index + 1 })));
    // Once the lock ends, the correct code works again.
    await verify(client, totpCode(secret)).expect(200);
  }, 30000);

  it('ends existing sessions when a user enrols, and makes old unverified sessions re-authenticate', async () => {
    const before = agent();
    await login(before, users.manager).expect(200);
    await before.get('/api/auth/me').set(headers).expect(200);
    const enrolling = agent();
    await login(enrolling, users.manager).expect(200);
    const { confirmed } = await enrolViaApi(enrolling);
    expect(confirmed.body.user.id).toBe(users.manager.id);
    await before.get('/api/auth/me').set(headers).expect(401);
    await enrolling.get('/api/auth/me').set(headers).expect(200);
    const status = await enrolling.get('/api/auth/mfa').set(headers).expect(200);
    expect(status.body).toMatchObject({ enabled: true, required: false, policy: 'ADMINS', recoveryCodesRemaining: 10 });
    // A session from before MFA existed (no verification flag) no longer works once the user is enrolled.
    const legacy = agent();
    await login(legacy, users.it).expect(200);
    await enrolForTest(db, env.MFA_ENCRYPTION_KEY!, users.it.id);
    await legacy.get('/api/auth/me').set(headers).expect(401);
  });

  it('lets optional roles turn MFA off with a code, but never administrators', async () => {
    const admin = agent();
    await login(admin, users.admin).expect(200);
    const adminEnrolment = await enrolViaApi(admin);
    await clearReplay(users.admin.id);
    await admin.post('/api/auth/mfa/disable').set(headers).send({ code: totpCode(adminEnrolment.secret) }).expect(400);
    const manager = agent();
    await login(manager, users.manager).expect(200);
    const { secret } = await enrolViaApi(manager);
    const other = agent();
    await login(other, users.manager).expect(200);
    await clearReplay(users.manager.id);
    await verify(other, totpCode(secret)).expect(200);
    await manager.post('/api/auth/mfa/disable').set(headers).send({ code: totpCode(secret, 5) }).expect(401);
    await clearReplay(users.manager.id);
    await manager.post('/api/auth/mfa/disable').set(headers).send({ code: totpCode(secret) }).expect(200);
    await manager.get('/api/auth/me').set(headers).expect(200);
    await other.get('/api/auth/me').set(headers).expect(401);
    expect((await login(agent(), users.manager).expect(200)).body.user.id).toBe(users.manager.id);
    expect((await events(users.manager.id)).map(({ type, actorId }) => [type, actorId])).toEqual([['MFA_ENROLLED', users.manager.id], ['MFA_DISABLED', users.manager.id]]);
  }, 20000); // Many password hashes and sign-ins: slower than the default 5 seconds on a busy machine.

  it('lets administrators reset another user without seeing secrets, revoking that user’s sessions', async () => {
    const adminSecret = await enrolForTest(db, env.MFA_ENCRYPTION_KEY!, users.admin.id);
    const admin = agent();
    await login(admin, users.admin).expect(200);
    await verify(admin, totpCode(adminSecret)).expect(200);
    const target = agent();
    await login(target, users.admin2).expect(200);
    const { secret } = await enrolViaApi(target);
    const list = await admin.get('/api/users').set(headers).expect(200);
    expect(list.body.find((user: { id: string }) => user.id === users.admin2.id).mfaEnabled).toBe(true);
    expect(JSON.stringify(list.body)).not.toMatch(/secret|codeHash|ciphertext/i);
    expect(JSON.stringify(list.body)).not.toContain(secret);
    const manager = agent();
    await login(manager, users.manager).expect(200);
    await manager.post(`/api/users/${users.admin2.id}/mfa/reset`).set(headers).send({}).expect(403);
    await admin.post(`/api/users/${users.admin.id}/mfa/reset`).set(headers).send({}).expect(400);
    await admin.post(`/api/users/${users.admin2.id}/mfa/reset`).set({ ...headers, origin: 'https://attacker.example' }).send({}).expect(403);
    const reset = await admin.post(`/api/users/${users.admin2.id}/mfa/reset`).set(headers).send({ confirmed: true, code: await ownCode(db, users.admin.id, adminSecret) }).expect(200);
    expect(reset.body).toMatchObject({ mfaEnabled: false, done: { twoStep: true } });
    await target.get('/api/auth/me').set(headers).expect(401);
    expect(await db.query(`SELECT 1 FROM staff_mfa WHERE "userId" = $1 UNION ALL SELECT 1 FROM staff_mfa_recovery_codes WHERE "userId" = $1`, [users.admin2.id])).toEqual([]);
    expect((await events(users.admin2.id)).map(({ type, actorId }) => ({ type, actorId }))).toEqual([{ type: 'MFA_ENROLLED', actorId: users.admin2.id }, { type: 'MFA_RESET_BY_ADMIN', actorId: users.admin.id }]);
    // The reset also ends any lock from earlier wrong codes.
    expect(await db.query(`SELECT 1 FROM login_attempts WHERE key = ANY($1)`, [['mfa', 'mfa-lock', 'mfa-lockouts'].map(scope => attemptKey(scope, users.admin2.id))])).toEqual([]);
    // The reset administrator chooses a password with the new one, then must enrol again; the admin count is unchanged.
    await login(agent(), users.admin2).expect(401);
    const back = agent();
    expect((await back.post('/api/auth/login').set(headers).send({ email: users.admin2.email, password: reset.body.generatedPassword }).expect(200)).body.stage).toBe('password');
    expect((await back.post('/api/auth/password').set(headers).send({ currentPassword: reset.body.generatedPassword, newPassword: randomBytes(18).toString('base64url') }).expect(200)).body.mfa).toBe('enrol');
    expect((await admin.post(`/api/users/${users.admin2.id}/mfa/reset`).set(headers).send({ confirmed: true }).expect(409)).body.reason).toBe('NO_TWO_STEP');
    expect(await db.getRepository(User).countBy({ role: Role.SYSTEM_ADMIN, status: UserStatus.ACTIVE })).toBe(2);
  });

  it('raises the requirement to all staff, ending unverified sessions', async () => {
    const adminSecret = await enrolForTest(db, env.MFA_ENCRYPTION_KEY!, users.admin.id);
    const admin = agent();
    await login(admin, users.admin).expect(200);
    await verify(admin, totpCode(adminSecret)).expect(200);
    const it = agent();
    await login(it, users.it).expect(200);
    await it.get('/api/auth/me').set(headers).expect(200);
    await it.patch('/api/settings/security').set(headers).send({ mfaRequiredFor: 'ALL_STAFF' }).expect(403);
    await admin.patch('/api/settings/security').set(headers).send({ mfaRequiredFor: 'NOBODY' }).expect(400);
    await admin.patch('/api/settings/security').set(headers).send({ mfaRequiredFor: 'ALL_STAFF' }).expect(200);
    expect((await admin.get('/api/settings/security').set(headers).expect(200)).body).toEqual({ mfaRequiredFor: 'ALL_STAFF' });
    await admin.get('/api/auth/me').set(headers).expect(200);
    await it.get('/api/auth/me').set(headers).expect(401);
    expect((await login(agent(), users.it).expect(200)).body.mfa).toBe('enrol');
    expect((await events(users.admin.id)).map(event => [event.type, event.metadata])).toEqual([['MFA_POLICY_CHANGED', { from: 'ADMINS', to: 'ALL_STAFF' }]]);
  });

  it('expires pending sign-ins and only admits each pending stage on its own routes', async () => {
    await enrolForTest(db, env.MFA_ENCRYPTION_KEY!, users.admin.id);
    const client = agent();
    await login(client, users.admin).expect(200);
    await client.post('/api/auth/mfa/enrolment/confirm').set(headers).send({ code: '123456' }).expect(401);
    await db.query(`UPDATE staff_sessions SET sess = jsonb_set(sess::jsonb, '{mfaPending,expiresAt}', '1'::jsonb)::json WHERE sess->'mfaPending'->>'userId' = $1`, [users.admin.id]);
    await verify(client, '123456').expect(401);
    await client.post('/api/auth/logout').set(headers).send({}).expect(204);
  });

  it('sets up a new authenticator, confirmed with a current or recovery code, keeping the old one until the new one works', async () => {
    const client = agent();
    await login(client, users.admin).expect(200);
    const { secret, recoveryCodes } = await enrolViaApi(client);
    const other = agent();
    await login(other, users.admin).expect(200);
    await clearReplay(users.admin.id);
    await verify(other, totpCode(secret)).expect(200);
    // Starting needs a code: from the current authenticator, or a recovery code (used up).
    await client.post('/api/auth/mfa/replacement').set(headers).send({}).expect(400);
    await client.post('/api/auth/mfa/replacement').set(headers).send({ code: '000000' }).expect(401);
    const first = await client.post('/api/auth/mfa/replacement').set(headers).send({ code: recoveryCodes[0] }).expect(200);
    // Started again (another tab, a reload): the first QR code is refused as replaced, before its code is checked or counted.
    const started = await client.post('/api/auth/mfa/replacement').set(headers).send({ code: recoveryCodes[2] }).expect(200);
    expect(started.body.qrCode).toMatch(/^data:image\/svg\+xml;base64,/);
    expect(started.body.replacementId).not.toBe(first.body.replacementId);
    const replaced = (first.body.manualKey as string).replace(/\s/g, '');
    for (let attempt = 0; attempt < 6; attempt++)
      await client.post('/api/auth/mfa/replacement/confirm').set(headers).send({ code: totpCode(replaced), replacementId: first.body.replacementId }).expect(409);
    const fresh = (started.body.manualKey as string).replace(/\s/g, '');
    expect(fresh).not.toBe(secret);
    const confirm = (code: string) => client.post('/api/auth/mfa/replacement/confirm').set(headers).send({ code, replacementId: started.body.replacementId });
    // Until the new one is confirmed, the old one still signs in; its codes don't confirm the new one.
    await clearReplay(users.admin.id);
    const meanwhile = agent();
    await login(meanwhile, users.admin).expect(200);
    await verify(meanwhile, totpCode(secret)).expect(200);
    await confirm(totpCode(secret)).expect(401);
    await confirm(totpCode(fresh)).expect(200);
    // This session continues; the others end.
    await client.get('/api/auth/me').set(headers).expect(200);
    await other.get('/api/auth/me').set(headers).expect(401);
    await meanwhile.get('/api/auth/me').set(headers).expect(401);
    // Only the new one works now; recovery codes stay.
    await clearReplay(users.admin.id);
    const later = agent();
    await login(later, users.admin).expect(200);
    await verify(later, totpCode(secret)).expect(401);
    await verify(later, recoveryCodes[1]).expect(200);
    await confirm(totpCode(fresh)).expect(409);
    const audit = await events(users.admin.id);
    expect(audit.find(event => event.type === 'MFA_AUTHENTICATOR_REPLACED')?.actorId).toBe(users.admin.id);
    expect(JSON.stringify(audit)).not.toContain(fresh);
  }, 30000);

  it('lets someone who signed in with a recovery code start a new authenticator once without another code', async () => {
    const client = agent();
    await login(client, users.admin).expect(200);
    const { recoveryCodes } = await enrolViaApi(client);
    const lost = agent();
    await login(lost, users.admin).expect(200);
    await verify(lost, recoveryCodes[0]).expect(200);
    await lost.post('/api/auth/mfa/replacement').set(headers).send({}).expect(200);
    // The shortcut works once; another start needs a code.
    await lost.post('/api/auth/mfa/replacement').set(headers).send({}).expect(400);
    // A session that signed in with the authenticator never has the shortcut.
    await client.post('/api/auth/mfa/replacement').set(headers).send({}).expect(400);
  }, 30000);

  it('says two-step verification isn’t on, and spends no recovery code once setups are limited', async () => {
    const plain = agent();
    await login(plain, users.manager).expect(200);
    expect((await plain.post('/api/auth/mfa/replacement').set(headers).send({ code: '123456' }).expect(400)).body.message).toMatch(/isn’t on/);
    const client = agent();
    await login(client, users.admin).expect(200);
    const { recoveryCodes } = await enrolViaApi(client);
    // Past the setup limit, the refusal comes before the code check: the recovery code still signs in afterwards.
    await db.query(`INSERT INTO login_attempts (key, attempts, "expiresAt") VALUES ($1, 50, now() + interval '1 hour') ON CONFLICT (key) DO UPDATE SET attempts = 50, "expiresAt" = EXCLUDED."expiresAt"`,
      [attemptKey('mfa-enrol', users.admin.id)]);
    await client.post('/api/auth/mfa/replacement').set(headers).send({ code: recoveryCodes[0] }).expect(429);
    const later = agent();
    await login(later, users.admin).expect(200);
    await verify(later, recoveryCodes[0]).expect(200);
  }, 30000);

  it('refuses to roll back the migration while secrets or security events exist', async () => {
    await enrolForTest(db, env.MFA_ENCRYPTION_KEY!, users.admin.id);
    const runner = db.createQueryRunner();
    try { await expect(new StaffMfa1792720000000().down(runner)).rejects.toThrow('Cannot discard'); } finally { await runner.release(); }
    expect(await db.query(`SELECT 1 FROM staff_mfa`)).toHaveLength(1);
  });
  describe('devices that skip the code (section 38)', () => {
    const cookieOf = (response: { headers: Record<string, unknown> }) => ([] as string[]).concat((response.headers['set-cookie'] as string[] | undefined) ?? []).find(value => value.startsWith('operations.device='));
    const devices = async (userId: string) => (await db.query(`SELECT "tokenHash", "authVersion", label FROM staff_trusted_devices WHERE "userId" = $1`, [userId])) as { tokenHash: string; authVersion: number; label: string }[];
    const signedIn = async (user: User) => {
      const secret = await enrolForTest(db, env.MFA_ENCRYPTION_KEY!, user.id), client = agent();
      await login(client, user).expect(200); await verify(client, totpCode(secret)).expect(200);
      return { client, secret };
    };
    beforeEach(() => db.query('TRUNCATE staff_trusted_devices'));
    async function trusted(user: User) {
      const secret = await enrolForTest(db, env.MFA_ENCRYPTION_KEY!, user.id);
      const client = agent();
      await login(client, user).expect(200);
      expect((await client.post('/api/auth/mfa/challenge').set(headers).send({}).expect(200)).body).toEqual({ method: 'TOTP', trustDevice: true, trustDays: 30 });
      const verified = await client.post('/api/auth/mfa/verify').set({ ...headers, 'x-client-user-agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) Chrome/130.0 Safari/537.36' }).send({ code: totpCode(secret), trustDevice: true }).expect(200);
      const cookie = cookieOf(verified);
      expect(cookie).toMatch(/^operations\.device=[A-Za-z0-9_-]{43}; Max-Age=2592000; Path=\/; Expires=.+; HttpOnly; SameSite=Lax$/);
      return { client, secret, token: cookie!.split(';')[0].split('=')[1] };
    }

    it('skips the code on a trusted device for 30 days, storing only a hash, and still asks everywhere else', async () => {
      const { client, token } = await trusted(users.manager);
      const [row] = await devices(users.manager.id);
      expect(row).toEqual({ tokenHash: expect.stringMatching(/^[0-9a-f]{64}$/), authVersion: expect.any(Number), label: 'Chrome on Windows' });
      expect(row.tokenHash).not.toContain(token);
      // The same browser signs in with the password alone, into a full session.
      expect((await login(client, users.manager).expect(200)).body.mfa).toBeUndefined();
      await client.get('/api/auth/me').set(headers).expect(200);
      // Another browser, or the cookie on another account, still asks for the code.
      expect((await login(agent(), users.manager).expect(200)).body.mfa).toBe('verify');
      await enrolForTest(db, env.MFA_ENCRYPTION_KEY!, users.it.id);
      const other = await request(app.getHttpServer()).post('/api/auth/login').set({ ...headers, cookie: `operations.device=${token}` }).send({ email: users.it.email, password }).expect(200);
      expect(other.body.mfa).toBe('verify');
      const listed = await client.get('/api/auth/mfa/devices').set(headers).expect(200);
      expect(listed.body).toEqual({ available: true, administrator: false, days: 30, items: [{ id: expect.any(String), label: 'Chrome on Windows', createdAt: expect.any(String), lastUsedAt: expect.any(String), expiresAt: expect.any(String), current: true }] });
      expect((await events(users.manager.id)).map(event => event.type)).toContain('TRUSTED_DEVICE_ADDED');
    });

    it('never trusts a device for an administrator or after a recovery code', async () => {
      const secret = await enrolForTest(db, env.MFA_ENCRYPTION_KEY!, users.admin.id);
      const client = agent();
      await login(client, users.admin).expect(200);
      expect((await client.post('/api/auth/mfa/challenge').set(headers).send({}).expect(200)).body).toEqual({ method: 'TOTP', trustDevice: false, trustDays: 30 });
      expect(cookieOf(await client.post('/api/auth/mfa/verify').set(headers).send({ code: totpCode(secret), trustDevice: true }).expect(200))).toBeUndefined();
      expect(await devices(users.admin.id)).toEqual([]);
      expect((await client.get('/api/auth/mfa/devices').set(headers).expect(200)).body).toEqual({ available: false, administrator: true, days: 30, items: [] });
      // A device trusted while they were a manager stops skipping the code once they're an administrator.
      const { client: manager } = await trusted(users.manager);
      await db.query(`UPDATE users SET role = 'SYSTEM_ADMIN' WHERE id = $1`, [users.manager.id]);
      try { expect((await login(manager, users.manager).expect(200)).body.mfa).toBe('verify'); }
      finally { await db.query(`UPDATE users SET role = 'DISPATCHER_MANAGER' WHERE id = $1`, [users.manager.id]); }
      await db.query('TRUNCATE staff_trusted_devices');
      const { client: recovering, secret: managerSecret } = await signedIn(users.manager);
      await clearReplay(users.manager.id);
      const codes = (await recovering.post('/api/auth/mfa/recovery-codes').set(headers).send({ code: totpCode(managerSecret) }).expect(200)).body.recoveryCodes as string[];
      await login(recovering, users.manager).expect(200);
      expect(cookieOf(await recovering.post('/api/auth/mfa/verify').set(headers).send({ code: codes[0], trustDevice: true }).expect(200))).toBeUndefined();
      expect(await devices(users.manager.id)).toEqual([]);
    });

    it('forgets devices one at a time or all at once without signing anyone out', async () => {
      const first = await trusted(users.manager);
      await clearReplay(users.manager.id);
      const second = await trusted(users.manager);
      expect(await devices(users.manager.id)).toHaveLength(2);
      const listed = (await first.client.get('/api/auth/mfa/devices').set(headers).expect(200)).body.items as { id: string; current: boolean }[];
      const mine = listed.find(item => item.current)!;
      const forgotten = await first.client.post(`/api/auth/mfa/devices/${mine.id}/forget`).set(headers).send({}).expect(200);
      expect(forgotten.body).toEqual({ forgotten: 1 });
      expect(cookieOf(forgotten)).toMatch(/^operations\.device=; /);
      await first.client.post(`/api/auth/mfa/devices/${mine.id}/forget`).set(headers).send({}).expect(404);
      await first.client.get('/api/auth/me').set(headers).expect(200);
      expect((await login(first.client, users.manager).expect(200)).body.mfa).toBe('verify');
      expect((await login(second.client, users.manager).expect(200)).body.mfa).toBeUndefined();
      expect((await second.client.post('/api/auth/mfa/devices/forget-all').set(headers).send({}).expect(200)).body).toEqual({ forgotten: 1 });
      await second.client.get('/api/auth/me').set(headers).expect(200);
      expect((await login(second.client, users.manager).expect(200)).body.mfa).toBe('verify');
      expect((await events(users.manager.id)).filter(event => event.type === 'TRUSTED_DEVICE_FORGOTTEN').map(event => event.metadata)).toEqual([{ all: false, count: 1 }, { all: true, count: 1 }]);
      // Someone else's device can't be forgotten by its ID.
      await clearReplay(users.manager.id);
      await trusted(users.manager);
      const [other] = await db.query(`SELECT id FROM staff_trusted_devices WHERE "userId" = $1`, [users.manager.id]);
      const { client: it } = await signedIn(users.it);
      await it.post(`/api/auth/mfa/devices/${other.id}/forget`).set(headers).send({}).expect(404);
      expect(await devices(users.manager.id)).toHaveLength(1);
    });


    it('records each sign-in that skipped the code, kept after the device is forgotten', async () => {
      const { client } = await trusted(users.manager);
      await login(client, users.manager).expect(200);
      await client.post('/api/auth/mfa/devices/forget-all').set(headers).send({}).expect(200);
      expect((await events(users.manager.id)).map(event => event.type)).toEqual(['TRUSTED_DEVICE_ADDED', 'TRUSTED_DEVICE_USED', 'TRUSTED_DEVICE_FORGOTTEN']);
    });

    it('forgets the earlier person’s device when a second person trusts the same browser', async () => {
      const { client, token } = await trusted(users.manager);
      const itSecret = await enrolForTest(db, env.MFA_ENCRYPTION_KEY!, users.it.id);
      await login(client, users.it).expect(200);
      expect(cookieOf(await client.post('/api/auth/mfa/verify').set(headers).send({ code: totpCode(itSecret), trustDevice: true }).expect(200))).toBeDefined();
      expect(await devices(users.manager.id)).toEqual([]);
      expect(await devices(users.it.id)).toHaveLength(1);
      expect((await events(users.manager.id)).at(-1)).toEqual({ type: 'TRUSTED_DEVICE_FORGOTTEN', actorId: users.it.id, metadata: { all: false, count: 1, replacedOther: true } });
      // The manager’s earlier cookie no longer skips their code.
      expect((await request(app.getHttpServer()).post('/api/auth/login').set({ ...headers, cookie: `operations.device=${token}` }).send({ email: users.manager.email, password }).expect(200)).body.mfa).toBe('verify');
    });

    it('keeps another person’s device cookie when forgetting all devices on a shared browser', async () => {
      const { client } = await trusted(users.manager);
      const itSecret = await enrolForTest(db, env.MFA_ENCRYPTION_KEY!, users.it.id);
      await login(client, users.it).expect(200);
      await client.post('/api/auth/mfa/verify').set(headers).send({ code: totpCode(itSecret) }).expect(200);
      expect(cookieOf(await client.post('/api/auth/mfa/devices/forget-all').set(headers).send({}).expect(200))).toBeUndefined();
      expect(await devices(users.manager.id)).toHaveLength(1);
      expect((await login(client, users.manager).expect(200)).body.mfa).toBeUndefined();
    });

    it('asks for the code when checking a trusted device fails', async () => {
      const { client } = await trusted(users.manager);
      await db.query('ALTER TABLE staff_trusted_devices RENAME TO staff_trusted_devices_away');
      const logged = jest.spyOn(Logger, 'error').mockImplementation(() => undefined);
      try {
        expect((await login(client, users.manager).expect(200)).body.mfa).toBe('verify');
        expect(logged.mock.calls.map(call => call[0])).toContain('Checking a trusted device failed: 42P01');
      } finally { logged.mockRestore(); await db.query('ALTER TABLE staff_trusted_devices_away RENAME TO staff_trusted_devices'); }
      expect((await events(users.manager.id)).map(event => event.type)).not.toContain('TRUSTED_DEVICE_USED');
    });

    it('keeps the sign-in when trusting the device fails, and leaves no cookie', async () => {
      const secret = await enrolForTest(db, env.MFA_ENCRYPTION_KEY!, users.manager.id), client = agent();
      await login(client, users.manager).expect(200);
      await db.query('ALTER TABLE staff_trusted_devices RENAME TO staff_trusted_devices_away');
      const logged = jest.spyOn(Logger, 'error').mockImplementation(() => undefined);
      try {
        const verified = await client.post('/api/auth/mfa/verify').set(headers).send({ code: totpCode(secret), trustDevice: true }).expect(200);
        expect(cookieOf(verified)).toBeUndefined();
        // Only a PostgreSQL error code reaches the log: here a missing table, as during a deploy.
        expect(logged.mock.calls.map(call => call[0])).toContain('Trusting a device failed: 42P01');
      } finally { logged.mockRestore(); await db.query('ALTER TABLE staff_trusted_devices_away RENAME TO staff_trusted_devices'); }
      await client.get('/api/auth/me').set(headers).expect(200);
      expect((await login(client, users.manager).expect(200)).body.mfa).toBe('verify');
    });

    it('asks for a code on a trusted device while wrong codes have the account locked', async () => {
      const { client } = await trusted(users.manager);
      await lockKey(db, attemptKey('mfa-lock', users.manager.id), 900);
      try {
        expect((await login(client, users.manager).expect(200)).body.mfa).toBe('verify');
        await verify(client, '000000').expect(429);
      } finally { await db.query('TRUNCATE login_attempts'); }
      expect((await login(client, users.manager).expect(200)).body.mfa).toBeUndefined();
    });

    it('uses the device cookie name the web forwards', async () => {
      const web = readFileSync(join(__dirname, '../../web/src/lib/session-cookie.ts'), 'utf8');
      const named = web.match(/deviceCookieName[^\n]*\? '([^']+)' : '([^']+)'/);
      expect(named?.slice(1)).toEqual([deviceCookieName(true), deviceCookieName(false)]);
    });

    it('forgets every device when their sessions are revoked, and ignores a device from before an authVersion change', async () => {
      const { client } = await trusted(users.manager);
      await db.query(`UPDATE users SET "authVersion" = "authVersion" + 1 WHERE id = $1`, [users.manager.id]);
      expect((await login(client, users.manager).expect(200)).body.mfa).toBe('verify');
      await client.get('/api/auth/mfa/devices').set(headers).expect(401);
      await db.query('TRUNCATE staff_trusted_devices');
      await clearReplay(users.manager.id);
      const fresh = await trusted(users.manager);
      // An administrator's reset revokes their sessions, which deletes their devices too.
      const { client: admin } = await signedIn(users.admin);
      await admin.post(`/api/users/${users.manager.id}/mfa/reset`).set(headers).send({ confirmed: true }).expect(200);
      expect(await devices(users.manager.id)).toEqual([]);
      // The password is theirs again, as after they replaced the one the reset made.
      await db.query(`UPDATE users SET "passwordHash" = $2, "mustChangePassword" = false WHERE id = $1`, [users.manager.id, await hashPassword(password)]);
      // The reset turned two-step verification off; set up again, the device they trusted before still asks for a code.
      await enrolForTest(db, env.MFA_ENCRYPTION_KEY!, users.manager.id);
      expect((await login(fresh.client, users.manager).expect(200)).body.mfa).toBe('verify');
    });
  });
});

