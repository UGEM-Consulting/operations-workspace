import { createHash, createSign, generateKeyPairSync, randomBytes, type KeyObject } from 'node:crypto';
import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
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
import { installSessions } from '../src/modules/auth/session';
import { hashPassword } from '../src/modules/auth/password';
import { Role, User, UserStatus } from '../src/modules/users/user.entity';
import { enrolForTest, totpCode } from './mfa-helpers';

// Section 71 part 1, Sign in with Google (the user asked to build it Dec 10, 2026), against a local fake of Google's token
// endpoint and signing keys, in a dedicated *_test database. Fictional people and emails only.
type Agent = ReturnType<typeof request.agent>;
const integration = process.env.TEST_DATABASE_URL ? describe : describe.skip;
integration('Sign in with Google (disposable PostgreSQL)', () => {
  let app: INestApplication, db: DataSource, server: Server, closeSessions: () => Promise<void>, base = '';
  const password = randomBytes(24).toString('base64url');
  const clientId = 'fake-client-1234.apps.example.test';
  const keys = { good: generateKeyPairSync('rsa', { modulusLength: 2048 }), other: generateKeyPairSync('rsa', { modulusLength: 2048 }) };
  /** What the fake Google says about the next sign-in: who, and anything to change in the ID token. */
  /** The fake Google's key service is down (before the API cached the keys). */
  let certsDown = false;
  let next: { sub: string; email: string; claims?: Record<string, unknown>; signWith?: KeyObject } = { sub: '1', email: '' };
  /** The authorize URL's PKCE challenge and nonce, keyed by the code the fake hands out. */
  const issued = new Map<string, { challenge: string; nonce: string; redirect: string }>();
  const users: Record<'admin' | 'manager' | 'it' | 'off', User> = {} as never;
  let env: ReturnType<typeof validateEnvironment>, headers: Record<string, string> = {}, adminSecret = '';
  const agent = (): Agent => request.agent(app.getHttpServer());
  const login = (client: Agent, user: User) => client.post('/api/auth/login').set(headers).send({ email: user.email, password });

  const jwt = (claims: Record<string, unknown>, key: KeyObject) => {
    const part = (value: object) => Buffer.from(JSON.stringify(value)).toString('base64url');
    const unsigned = `${part({ alg: 'RS256', kid: 'k1', typ: 'JWT' })}.${part(claims)}`;
    return `${unsigned}.${createSign('RSA-SHA256').update(unsigned).sign(key, 'base64url')}`;
  };
  /** Starts (sign-in or link), "visits Google" and comes back with a code, as the browser would. */
  async function viaGoogle(client: Agent, start: Promise<request.Response>, who: typeof next, status = 200) {
    const { url } = (await start).body as { url: string };
    const query = new URL(url).searchParams;
    expect(query.get('hd')).toBe('example.test');
    expect(query.get('code_challenge_method')).toBe('S256');
    const code = randomBytes(12).toString('hex');
    issued.set(code, { challenge: query.get('code_challenge')!, nonce: query.get('nonce')!, redirect: query.get('redirect_uri')! });
    next = who;
    return client.post('/api/auth/google/callback').set(headers).send({ code, state: query.get('state') }).expect(status);
  }
  const signIn = (client: Agent, who: typeof next, status = 200) => viaGoogle(client, client.post('/api/auth/google/start').set(headers).send({}), who, status);
  const events = async (userId: string) => (await db.query(`SELECT type, metadata FROM staff_security_events WHERE "userId" = $1 AND type LIKE 'GOOGLE_%' ORDER BY "createdAt"`, [userId])) as { type: string; metadata: Record<string, unknown> }[];

  beforeAll(async () => {
    server = createServer((req, res) => {
      const url = new URL(req.url ?? '/', 'http://fake');
      const send = (status: number, body: unknown) => { res.writeHead(status, { 'content-type': 'application/json' }); res.end(JSON.stringify(body)); };
      if (url.pathname === '/certs' && certsDown) return send(503, {});
      if (url.pathname === '/certs') return send(200, { keys: [{ ...keys.good.publicKey.export({ format: 'jwk' }), kid: 'k1', alg: 'RS256', use: 'sig' }] });
      if (url.pathname !== '/token' || req.method !== 'POST') return send(404, {});
      let body = '';
      req.on('data', chunk => { body += chunk; });
      req.on('end', () => {
        const form = new URLSearchParams(body), code = form.get('code') ?? '', found = issued.get(code);
        issued.delete(code);
        // The fake checks PKCE and the client as Google does: a code works once, with its verifier and our secret.
        if (!found || createHash('sha256').update(form.get('code_verifier') ?? '').digest('base64url') !== found.challenge
          || form.get('client_id') !== clientId || form.get('client_secret') !== 'fake-secret-5678' || form.get('redirect_uri') !== found.redirect) return send(400, { error: 'invalid_grant' });
        const now = Math.floor(Date.now() / 1000);
        send(200, { access_token: 'unused', id_token: jwt({ iss: base, aud: clientId, sub: next.sub, email: next.email, email_verified: true, hd: 'example.test',
          nonce: found.nonce, iat: now, exp: now + 300, ...next.claims }, next.signWith ?? keys.good.privateKey) });
      });
    });
    await new Promise<void>(done => server.listen(0, '127.0.0.1', done));
    base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
    env = validateEnvironment({ NODE_ENV: 'test', DATABASE_URL: process.env.TEST_DATABASE_URL, CORS_ORIGINS: 'http://localhost:3000,http://localhost:3001', WEB_ORIGIN: 'http://localhost:3000,http://localhost:3001',
      SESSION_SECRET: randomBytes(32).toString('hex'), BFF_SHARED_SECRET: randomBytes(32).toString('hex'), SESSION_TTL_SECONDS: 3600, MFA_ENCRYPTION_KEY: randomBytes(32).toString('base64'),
      GOOGLE_OAUTH_CLIENT_ID: clientId, GOOGLE_OAUTH_CLIENT_SECRET: 'fake-secret-5678', GOOGLE_WORKSPACE_DOMAIN: 'example.test', GOOGLE_OIDC_BASE: base });
    headers = { 'x-workspace-key': env.BFF_SHARED_SECRET, origin: 'http://localhost:3000', 'x-csrf-protection': '1' };
    if (!new URL(env.DATABASE_URL).pathname.endsWith('_test')) throw new Error('Dedicated _test database required');
    db = await new DataSource(databaseOptions(env)).initialize(); await db.runMigrations();
    await db.query('TRUNCATE staff_sessions, login_attempts, users CASCADE');
    const passwordHash = await hashPassword(password);
    for (const [key, role, status] of [['admin', Role.SYSTEM_ADMIN, UserStatus.ACTIVE], ['manager', Role.DISPATCHER_MANAGER, UserStatus.ACTIVE], ['it', Role.IT_SPECIALIST, UserStatus.ACTIVE], ['off', Role.IT_SPECIALIST, UserStatus.INACTIVE]] as const) {
      users[key] = await db.getRepository(User).save({ firstName: 'Fictional', lastName: 'Staff', email: `google.${key}@example.test`, role, status, passwordHash });
    }
    const module = await Test.createTestingModule({ imports: [ConfigModule.forRoot({ isGlobal: true, ignoreEnvFile: true, load: [() => env] }), TypeOrmModule.forRoot(databaseOptions(env)), AuthModule] }).compile();
    app = module.createNestApplication();
    closeSessions = installSessions(app, env);
    configureApp(app, env.CORS_ORIGINS);
    await app.init();
  }, 60000);
  beforeEach(async () => { await db.query('TRUNCATE login_attempts'); });
  afterAll(async () => {
    await db?.query(`UPDATE google_settings SET "signInOn" = false WHERE id = 1`).catch(() => undefined);
    await db?.query('DELETE FROM staff_google_links').catch(() => undefined);
    if (closeSessions) await closeSessions(); if (app) await app.close(); if (db?.isInitialized) await db.destroy(); await new Promise(done => server?.close(done));
  });

  it('is offered only once an administrator turns it on', async () => {
    await db.query(`UPDATE google_settings SET "signInOn" = false WHERE id = 1`);
    expect((await agent().get('/api/auth/google/available').set(headers).expect(200)).body).toEqual({ available: false, domain: null });
    await agent().post('/api/auth/google/start').set(headers).send({}).expect(404);
    await db.query(`UPDATE google_settings SET "signInOn" = true WHERE id = 1`);
    expect((await agent().get('/api/auth/google/available').set(headers).expect(200)).body).toEqual({ available: true, domain: 'example.test' });
  });

  it('says Google couldn’t be reached when its keys can’t be fetched, not that the token was bad', async () => {
    certsDown = true;
    try { expect((await signIn(agent(), { sub: 'sub-manager', email: users.manager.email }, 503)).body.message).toMatch('couldn’t be reached'); }
    finally { certsDown = false; }
  });

  it('never signs in a Google account nobody linked, and never creates an account', async () => {
    const result = await signIn(agent(), { sub: 'sub-manager', email: users.manager.email }, 403);
    expect(result.body.reason).toBe('NOT_LINKED');
    expect(await events(users.manager.id)).toEqual([{ type: 'GOOGLE_SIGN_IN_REFUSED', metadata: { reason: 'NOT_LINKED' } }]);
    expect(Number((await db.query(`SELECT count(*) FROM users`))[0].count)).toBe(4);
  });

  it('links only after the password, only to the Google account with the same email, and ends other sessions', async () => {
    const other = agent();
    await login(other, users.manager).expect(200);
    const client = agent();
    await login(client, users.manager).expect(200);
    await client.post('/api/auth/google/link').set(headers).send({ password: 'wrong-password' }).expect(401);
    // A colleague's Google account is refused.
    const wrong = await viaGoogle(client, client.post('/api/auth/google/link').set(headers).send({ password }).expect(200), { sub: 'sub-it', email: users.it.email }, 403);
    expect(wrong.body.reason).toBe('EMAIL_DIFFERS');
    expect((await viaGoogle(client, client.post('/api/auth/google/link').set(headers).send({ password }).expect(200), { sub: 'sub-manager', email: users.manager.email }, 200)).body)
      .toEqual({ linked: true, landingPage: '/account/security?google=linked' });
    expect(await db.query(`SELECT issuer, subject, email FROM staff_google_links WHERE "userId" = $1`, [users.manager.id])).toEqual([{ issuer: base, subject: 'sub-manager', email: users.manager.email }]);
    // This session continues; the other one ended.
    await client.get('/api/auth/me').set(headers).expect(200);
    await other.get('/api/auth/me').set(headers).expect(401);
    expect((await client.get('/api/auth/google').set(headers).expect(200)).body).toMatchObject({ available: true, linked: { email: users.manager.email, emailDiffers: false } });
    expect((await events(users.manager.id)).map(event => event.type)).toEqual(['GOOGLE_SIGN_IN_REFUSED', 'GOOGLE_SIGN_IN_REFUSED', 'GOOGLE_LINKED']);
  });

  it('refuses a link when the session’s account needs a password change or a second step since it started', async () => {
    await db.query(`DELETE FROM staff_google_links WHERE "userId" = $1`, [users.it.id]);
    const client = agent();
    await login(client, users.it).expect(200);
    const who = { sub: 'sub-it', email: users.it.email };
    // A password change required while they were at Google (set directly, as an older instance might).
    const started = client.post('/api/auth/google/link').set(headers).send({ password }).expect(200);
    const { url } = (await started).body as { url: string };
    await db.query(`UPDATE users SET "mustChangePassword" = true WHERE id = $1`, [users.it.id]);
    await viaGoogle(client, Promise.resolve({ body: { url } } as request.Response), who, 401);
    await db.query(`UPDATE users SET "mustChangePassword" = false WHERE id = $1`, [users.it.id]);
    // Two-step verification required for everyone while they were at Google.
    const again = agent();
    await login(again, users.it).expect(200);
    const second = (await again.post('/api/auth/google/link').set(headers).send({ password }).expect(200)).body as { url: string };
    await db.query(`INSERT INTO staff_security_settings (id, "mfaRequiredFor") VALUES (1, 'ALL_STAFF') ON CONFLICT (id) DO UPDATE SET "mfaRequiredFor" = 'ALL_STAFF'`);
    try { await viaGoogle(again, Promise.resolve({ body: second } as request.Response), who, 401); }
    finally { await db.query(`UPDATE staff_security_settings SET "mfaRequiredFor" = 'ADMINS'`); }
    expect(await db.query(`SELECT 1 FROM staff_google_links WHERE "userId" = $1`, [users.it.id])).toEqual([]);
  });

  it('offers linking at the end of setting up an account, without asking for the password and code again', async () => {
    // An administrator added them: their first sign-in changes the temporary password.
    const fresh = await db.getRepository(User).save({ firstName: 'Fictional', lastName: 'Newhire', email: 'google.newhire@example.test', role: Role.DISPATCHER_MANAGER,
      status: UserStatus.ACTIVE, passwordHash: await hashPassword(password), mustChangePassword: true });
    const client = agent();
    expect((await login(client, fresh).expect(200)).body.landingPage).toBe('/login/password');
    const newPassword = randomBytes(24).toString('base64url');
    expect((await client.post('/api/auth/password').set(headers).send({ currentPassword: password, newPassword }).expect(200)).body.landingPage).toBe('/login/link-google');
    expect((await client.get('/api/auth/google/setup').set(headers).expect(200)).body).toMatchObject({ state: 'OFFER', email: fresh.email, twoStep: false, landingPage: expect.any(String) });
    // Straight to Google; the rules of linking are unchanged (only their own Google account).
    const wrong = await viaGoogle(client, client.post('/api/auth/google/link').set(headers).send({}).expect(200), { sub: 'sub-newhire-other', email: users.it.email }, 403);
    expect(wrong.body.reason).toBe('EMAIL_DIFFERS');
    expect((await viaGoogle(client, client.post('/api/auth/google/link').set(headers).send({}).expect(200), { sub: 'sub-newhire', email: fresh.email }, 200)).body)
      .toEqual({ linked: true, landingPage: '/login/link-google?linked=1' });
    expect((await client.get('/api/auth/google/setup').set(headers).expect(200)).body.state).toBe('LINKED');
    // A session that didn't just set up an account still needs the password, and isn't offered the step.
    const other = agent();
    await login(other, users.it).expect(200);
    expect((await other.post('/api/auth/google/link').set(headers).send({}).expect(400)).body.reason).toBe('SETUP_TIME_ENDED');
    expect((await other.get('/api/auth/google/setup').set(headers).expect(200)).body.state).toBe('NONE');
    // Someone linked long ago never sees the setup step's Google linked.
    const linkedBefore = agent();
    await login(linkedBefore, users.manager).expect(200);
    expect((await linkedBefore.get('/api/auth/google/setup').set(headers).expect(200)).body.state).toBe('NONE');
    // An email at another MC's Google domain can never be linked here, so it is neither offered at setup nor in Account security.
    const elsewhere = await db.getRepository(User).save({ firstName: 'Fictional', lastName: 'Elsewhere', email: 'google.elsewhere@lakeside.example.test', role: Role.DISPATCHER_MANAGER,
      status: UserStatus.ACTIVE, passwordHash: await hashPassword(password), mustChangePassword: true });
    const outside = agent();
    await login(outside, elsewhere).expect(200);
    expect((await outside.post('/api/auth/password').set(headers).send({ currentPassword: password, newPassword }).expect(200)).body.landingPage).not.toBe('/login/link-google');
    expect((await outside.get('/api/auth/google/setup').set(headers).expect(200)).body.state).toBe('NONE');
    expect((await outside.get('/api/auth/google').set(headers).expect(200)).body.available).toBe(false);
    // With Sign in with Google off, setting up an account goes straight to their landing page.
    await db.query(`UPDATE google_settings SET "signInOn" = false WHERE id = 1`);
    try {
      const later = await db.getRepository(User).save({ firstName: 'Fictional', lastName: 'Later', email: 'google.later@example.test', role: Role.DISPATCHER_MANAGER,
        status: UserStatus.ACTIVE, passwordHash: await hashPassword(password), mustChangePassword: true });
      const third = agent();
      await login(third, later).expect(200);
      expect((await third.post('/api/auth/password').set(headers).send({ currentPassword: password, newPassword }).expect(200)).body.landingPage).not.toBe('/login/link-google');
    } finally { await db.query(`UPDATE google_settings SET "signInOn" = true WHERE id = 1`); }
    await db.query(`DELETE FROM staff_google_links WHERE "userId" = $1`, [fresh.id]);
  });

  it('never treats a later, ordinary sign-in as setting up an account', async () => {
    // A new hire changes the forced password, reaches the code step and closes the tab.
    const hire = await db.getRepository(User).save({ firstName: 'Fictional', lastName: 'Leftatcode', email: 'google.leftatcode@example.test', role: Role.DISPATCHER_MANAGER,
      status: UserStatus.ACTIVE, passwordHash: await hashPassword(password), mustChangePassword: true });
    const secret = await enrolForTest(db, env.MFA_ENCRYPTION_KEY!, hire.id);
    const client = agent();
    await login(client, hire).expect(200);
    const newPassword = randomBytes(24).toString('base64url');
    expect((await client.post('/api/auth/password').set(headers).send({ currentPassword: password, newPassword }).expect(200)).body.landingPage).toBe('/login/mfa');
    // Later, in the same browser, an ordinary sign-in: after the code it goes to their landing page, with no shortcut.
    await client.post('/api/auth/login').set(headers).send({ email: hire.email, password: newPassword }).expect(200);
    expect((await client.post('/api/auth/mfa/verify').set(headers).send({ code: totpCode(secret) }).expect(200)).body.landingPage).not.toBe('/login/link-google');
    expect((await client.get('/api/auth/google/setup').set(headers).expect(200)).body.state).toBe('NONE');
    expect((await client.post('/api/auth/google/link').set(headers).send({}).expect(400)).body.reason).toBe('SETUP_TIME_ENDED');
  });

  it('signs a linked account in with the same next steps as a password', async () => {
    const client = agent();
    expect((await signIn(client, { sub: 'sub-manager', email: users.manager.email }, 200)).body).toMatchObject({ landingPage: expect.any(String), user: { email: users.manager.email } });
    await client.get('/api/auth/me').set(headers).expect(200);
    expect((await db.query(`SELECT "lastSignInAt" FROM staff_google_links WHERE "userId" = $1`, [users.manager.id]))[0].lastSignInAt).not.toBeNull();
    // An administrator still enters their authenticator code after Google.
    const secret = adminSecret = await enrolForTest(db, env.MFA_ENCRYPTION_KEY!, users.admin.id);
    await db.query(`INSERT INTO staff_google_links ("userId", issuer, subject, email) VALUES ($1, $2, 'sub-admin', $3)`, [users.admin.id, base, users.admin.email]);
    const admin = agent();
    expect((await signIn(admin, { sub: 'sub-admin', email: users.admin.email }, 200)).body).toEqual({ mfa: 'verify', landingPage: '/login/mfa' });
    await admin.get('/api/auth/me').set(headers).expect(401);
    // Last used waits for the code: a sign-in stopped there was never one.
    const lastUsed = async () => (await db.query(`SELECT "lastSignInAt" FROM staff_google_links WHERE "userId" = $1`, [users.admin.id]))[0].lastSignInAt;
    expect(await lastUsed()).toBeNull();
    await admin.post('/api/auth/mfa/verify').set(headers).send({ code: totpCode(secret) }).expect(200);
    await admin.get('/api/auth/me').set(headers).expect(200);
    expect(await lastUsed()).not.toBeNull();
  });

  it('checks Google’s answer: signature, domain, verified email, nonce, audience, and one use of each attempt', async () => {
    const who = { sub: 'sub-manager', email: users.manager.email };
    expect((await signIn(agent(), { ...who, signWith: keys.other.privateKey }, 400)).body.message).toMatch('didn’t work');
    expect((await signIn(agent(), { ...who, claims: { hd: 'elsewhere.test' } }, 403)).body.reason).toBe('OTHER_DOMAIN');
    expect((await signIn(agent(), { ...who, claims: { email_verified: false } }, 403)).body.reason).toBe('EMAIL_NOT_VERIFIED');
    await signIn(agent(), { ...who, claims: { nonce: 'someone-elses' } }, 400);
    await signIn(agent(), { ...who, claims: { aud: 'another-client' } }, 400);
    // Our audience, but handed out to another client of the same Google project.
    await signIn(agent(), { ...who, claims: { azp: 'another-client' } }, 400);
    await signIn(agent(), { ...who, claims: { aud: [clientId, 'another-client'] } }, 400);
    await signIn(agent(), { ...who, claims: { exp: Math.floor(Date.now() / 1000) - 3600 } }, 400);
    // A state that isn't this session's, and the same attempt twice.
    const client = agent();
    const { url } = (await client.post('/api/auth/google/start').set(headers).send({}).expect(200)).body as { url: string };
    await client.post('/api/auth/google/callback').set(headers).send({ code: 'x1', state: 'not-the-state' }).expect(400);
    await client.post('/api/auth/google/callback').set(headers).send({ code: 'x1', state: new URL(url).searchParams.get('state') }).expect(400);
  });

  it('returns to the web address the sign-in started on, and counts only finished Google sign-ins', async () => {
    // Started on the second web address: Google is asked to send the browser back there, and the code exchange uses it too.
    const second = agent();
    const { url } = (await second.post('/api/auth/google/start').set({ ...headers, origin: 'http://localhost:3001' }).send({}).expect(200)).body as { url: string };
    expect(new URL(url).searchParams.get('redirect_uri')).toBe('http://localhost:3001/login/google');
    // An unfinished Google sign-in (stopped at the administrator's code) never marks a password sign-in that follows in that browser.
    const browser = agent();
    expect((await signIn(browser, { sub: 'sub-admin', email: users.admin.email }, 200)).body).toEqual({ mfa: 'verify', landingPage: '/login/mfa' });
    await db.query(`UPDATE staff_google_links SET "lastSignInAt" = NULL`);
    const managerUsed = async () => (await db.query(`SELECT "lastSignInAt" FROM staff_google_links WHERE "userId" = $1`, [users.manager.id]))[0].lastSignInAt;
    await login(browser, users.manager).expect(200);
    await browser.get('/api/auth/me').set(headers).expect(200);
    expect(await managerUsed()).toBeNull();
    // Someone else signed in in this browser: a Google sign-in starts afresh and counts.
    await signIn(browser, { sub: 'sub-manager', email: users.manager.email }, 200);
    expect(await managerUsed()).not.toBeNull();
  });

  it('refuses a Google account whose email no longer matches, and removes its link so they link again', async () => {
    // IT renamed the Google user (for a new hire keeping the mailbox) while the workspace account it was linked to stays.
    await db.query(`INSERT INTO staff_google_links ("userId", issuer, subject, email) VALUES ($1, $2, 'sub-renamed', $3)`, [users.it.id, base, users.it.email]);
    const client = agent();
    expect((await signIn(client, { sub: 'sub-renamed', email: 'new.hire@example.test' }, 403)).body.reason).toBe('EMAIL_CHANGED');
    await client.get('/api/auth/me').set(headers).expect(401);
    expect(await db.query(`SELECT 1 FROM staff_google_links WHERE "userId" = $1`, [users.it.id])).toEqual([]);
    expect((await events(users.it.id)).map(event => [event.type, event.metadata])).toEqual([['GOOGLE_SIGN_IN_REFUSED', { reason: 'EMAIL_CHANGED' }], ['GOOGLE_UNLINKED', { reason: 'google-email-changed' }]]);
    // Nothing is linked any more, so the next try is simply not linked.
    expect((await signIn(agent(), { sub: 'sub-renamed', email: 'new.hire@example.test' }, 403)).body.reason).toBe('NOT_LINKED');
    await db.query(`DELETE FROM staff_security_events WHERE "userId" = $1 AND type LIKE 'GOOGLE_%'`, [users.it.id]);
  });

  it('refuses an account that was turned off', async () => {
    await db.query(`INSERT INTO staff_google_links ("userId", issuer, subject, email) VALUES ($1, $2, 'sub-off', $3)`, [users.off.id, base, users.off.email]);
    expect((await signIn(agent(), { sub: 'sub-off', email: users.off.email }, 403)).body.reason).toBe('INACTIVE');
  });

  it('unlinks their own account or, for an administrator, someone else’s, ending their sessions', async () => {
    const own = agent();
    await signIn(own, { sub: 'sub-manager', email: users.manager.email }, 200);
    expect((await own.post('/api/auth/google/unlink').set(headers).send({}).expect(200)).body).toEqual({ linked: false });
    await own.get('/api/auth/me').set(headers).expect(200);
    expect((await signIn(agent(), { sub: 'sub-manager', email: users.manager.email }, 403)).body.reason).toBe('NOT_LINKED');
    await db.query(`INSERT INTO staff_google_links ("userId", issuer, subject, email) VALUES ($1, $2, 'sub-it', $3)`, [users.it.id, base, users.it.email]);
    const it = agent();
    await login(it, users.it).expect(200);
    await it.get('/api/auth/me').set(headers).expect(200);
    const admin = agent();
    await login(admin, users.admin).expect(200);
    await db.query(`UPDATE staff_mfa SET "lastUsedStep" = NULL WHERE "userId" = $1`, [users.admin.id]);
    await admin.post('/api/auth/mfa/verify').set(headers).send({ code: totpCode(adminSecret) }).expect(200);
    // Only administrators, never for their own account (Account security does that), and the person's sessions end.
    await it.post(`/api/users/${users.it.id}/google/unlink`).set(headers).send({}).expect(403);
    await admin.post(`/api/users/${users.admin.id}/google/unlink`).set(headers).send({}).expect(400);
    await admin.post(`/api/users/${users.it.id}/google/unlink`).set(headers).send({}).expect(200);
    await it.get('/api/auth/me').set(headers).expect(401);
    expect((await events(users.it.id)).map(event => event.type)).toEqual(['GOOGLE_UNLINKED']);
    // A new email is someone else's account: the Google link made under the old one goes with the change.
    await db.query(`INSERT INTO staff_google_links ("userId", issuer, subject, email) VALUES ($1, $2, 'sub-it-3', $3)`, [users.it.id, base, users.it.email]);
    await admin.patch(`/api/users/${users.it.id}`).set(headers).send({ email: 'google.reused@example.test' }).expect(200);
    expect(await db.query(`SELECT 1 FROM staff_google_links WHERE "userId" = $1`, [users.it.id])).toEqual([]);
    expect((await events(users.it.id)).map(event => [event.type, event.metadata])).toEqual([['GOOGLE_UNLINKED', {}], ['GOOGLE_UNLINKED', { reason: 'email-changed' }]]);
    await db.query(`UPDATE users SET email = $2 WHERE id = $1`, [users.it.id, users.it.email]);
    await db.query(`DELETE FROM staff_google_links WHERE "userId" = $1`, [users.admin.id]);
  });

  it('refuses a rollback while anyone is linked or sign-in is on', async () => {
    await db.query(`INSERT INTO staff_google_links ("userId", issuer, subject, email) VALUES ($1, $2, 'sub-it-2', $3) ON CONFLICT DO NOTHING`, [users.it.id, base, users.it.email]);
    await db.undoLastMigration(); // HelpKeywords, with nothing recorded
    await db.undoLastMigration(); // GoogleActions, with nothing recorded
    await db.undoLastMigration(); // ClaimsWorkflow (section 56), with nothing recorded here
    await db.undoLastMigration(); // HelpEverywhere (section 73), with nothing recorded
    await expect(db.undoLastMigration()).rejects.toThrow('Refusing to roll back');
    await db.query(`DELETE FROM staff_google_links`);
    await db.query(`UPDATE google_settings SET "signInOn" = false WHERE id = 1`);
    await db.undoLastMigration();
    expect((await db.query(`SELECT to_regclass('staff_google_links') AS t`))[0].t).toBeNull();
    await db.runMigrations();
  });
});
