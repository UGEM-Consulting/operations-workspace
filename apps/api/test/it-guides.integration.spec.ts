import { randomBytes } from 'node:crypto';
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
import { User, Role, UserStatus } from '../src/modules/users/user.entity';
import { ItModule } from '../src/modules/it/it.module';
import { InsuranceModule } from '../src/modules/insurance/insurance.module';
import { checkedGuides } from '../src/modules/it/guides';
import { EmailService } from '../src/modules/email/email.service';
import { completeMfa, enrolForTest } from './mfa-helpers';
import { latestApplied, undoTo } from './migrations';
import { contract, count, expectOneOfTwoWins, expectRefusalSpendsNothing, expectStaleVersion } from './contracts';
import { clearTables } from './clear-tables';
type Agent = ReturnType<typeof request.agent>;
type Key = 'admin' | 'it' | 'gm' | 'manager';
const integration = process.env.TEST_DATABASE_URL ? describe : describe.skip;

// Section 76 slice 1 (with section 68 part 3): IT guides, Claude's draft of one, and the IT and admin and Co-driver settings.
// Claude is a local fake; every person is fictional.
integration('IT guides and the Co-driver settings (disposable PostgreSQL)', () => {
  let app: INestApplication, db: DataSource, closeSessions: () => Promise<void>, claude: Server;
  let env: ReturnType<typeof validateEnvironment>, headers: Record<string, string>;
  let claudeAnswer: object | number = { text: '1. Admin console › Users › the user › More options › Archive user.\n2. Back here: mark Completed.' };
  const claudeAsked: string[] = [];
  const password = randomBytes(24).toString('base64url');
  const users: Record<Key, User> = {} as never, agents: Record<Key, Agent> = {} as never;
  const email = { enabled: false, staffCodesEnabled: false, onModuleInit: () => undefined, onApplicationShutdown: async () => undefined,
    sendVerificationCode: async () => true, sendStatusUpdate: async () => true as const, runInBackground: () => undefined };
  const reset = async () => {
    await db.query('DELETE FROM it_guides');
    await db.query(`UPDATE claude_usage SET "guidesDrafted" = 0`);
    await db.query(`UPDATE claude_settings SET "guidesOn" = false, "itAdminLimit" = 200, "itAdminVersion" = 1, "coDriverOn" = false, "coDriverImages" = false, "coDriverLimit" = 300, "coDriverDaily" = 40, "coDriverVersion" = 1`);
  };
  const removalStep = { checklist: 'REMOVAL', stepKey: 'GOOGLE_WORKSPACE', choice: 'ARCHIVE' };

  beforeAll(async () => {
    claude = createServer((req, res) => { let body = ''; req.on('data', chunk => { body += chunk; }); req.on('end', () => {
      const input = JSON.parse(body || '{}');
      claudeAsked.push(String(input.messages?.[0]?.content ?? ''));
      res.writeHead(typeof claudeAnswer === 'number' ? claudeAnswer : 200, { 'content-type': 'application/json' });
      res.end(JSON.stringify(typeof claudeAnswer === 'number' ? { type: 'error', error: { type: 'api_error', message: 'fake' } }
        : { id: 'msg_fake', type: 'message', role: 'assistant', model: input.model, content: [{ type: 'text', text: JSON.stringify(claudeAnswer) }], stop_reason: 'end_turn', stop_sequence: null, usage: { input_tokens: 10, output_tokens: 10 } }));
    }); });
    await new Promise<void>(resolve => claude.listen(0, '127.0.0.1', resolve));
    env = validateEnvironment({ NODE_ENV: 'test', DATABASE_URL: process.env.TEST_DATABASE_URL ?? 'postgresql://localhost/operations_m2_test', CORS_ORIGINS: 'http://localhost:3000',
      WEB_ORIGIN: 'http://localhost:3000', SESSION_SECRET: randomBytes(32).toString('hex'), BFF_SHARED_SECRET: randomBytes(32).toString('hex'), SESSION_TTL_SECONDS: 3600, MFA_ENCRYPTION_KEY: randomBytes(32).toString('base64'),
      ANTHROPIC_API_KEY: 'test-key-for-the-fake-claude-api', ANTHROPIC_API_BASE: `http://127.0.0.1:${(claude.address() as AddressInfo).port}` });
    headers = { 'x-workspace-key': env.BFF_SHARED_SECRET, origin: env.WEB_ORIGIN, 'x-csrf-protection': '1' };
    if (!new URL(env.DATABASE_URL).pathname.endsWith('_test')) throw new Error('Dedicated _test database required');
    db = await new DataSource(databaseOptions(env)).initialize(); await db.runMigrations();
    const module = await Test.createTestingModule({ imports: [ConfigModule.forRoot({ isGlobal: true, ignoreEnvFile: true, load: [() => env] }), TypeOrmModule.forRoot(databaseOptions(env)), AuthModule, ItModule, InsuranceModule] })
      .overrideProvider(EmailService).useValue(email).compile();
    app = module.createNestApplication(); closeSessions = installSessions(app, env); configureApp(app, env.CORS_ORIGINS); await app.init();
  }, 30000);
  beforeEach(async () => {
    claudeAsked.length = 0; claudeAnswer = { text: '1. Admin console › Users › the user › More options › Archive user.\n2. Back here: mark Completed.' };
    await clearTables(db, 'TRUNCATE users, staff_sessions, login_attempts CASCADE');
    await reset();
    const passwordHash = await hashPassword(password);
    for (const [key, role] of [['admin', Role.SYSTEM_ADMIN], ['it', Role.IT_SPECIALIST], ['gm', Role.GENERAL_MANAGER], ['manager', Role.DISPATCHER_MANAGER]] as const) {
      users[key] = await db.getRepository(User).save({ firstName: 'Fictional', lastName: key, email: `guides.${key}@example.test`, role, status: UserStatus.ACTIVE, passwordHash });
      agents[key] = request.agent(app.getHttpServer());
      const secret = key === 'admin' || key === 'gm' ? await enrolForTest(db, env.MFA_ENCRYPTION_KEY!, users[key].id) : null;
      await agents[key].post('/api/auth/login').set(headers).send({ email: users[key].email, password }).expect(200);
      if (secret) expect((await completeMfa(agents[key], headers, db, users[key].id, secret)).status).toBe(200);
    }
  });
  afterAll(async () => {
    if (closeSessions) await closeSessions(); if (app) await app.close();
    // Leaves nothing behind that would stop the migration's rollback in other suites.
    if (db?.isInitialized) { await reset(); await clearTables(db, 'TRUNCATE users, staff_sessions, login_attempts CASCADE'); /* Any month's usage row stops the Claude migration's rollback in later suites (retire-demo-database). */ await db.query('DELETE FROM claude_usage'); await db.destroy(); }
    await new Promise<void>(resolve => claude.close(() => resolve()));
  });

  it('lists every setup and removal step, the removal email step once per manager’s choice; the GM reads, others are refused', async () => {
    const list = (await agents.it.get('/api/it/guides').set(headers).expect(200)).body;
    expect(list).toMatchObject({ canEdit: true, draftOn: false });
    expect(list.items.filter((step: { checklist: string }) => step.checklist === 'SETUP')).toHaveLength(7);
    expect(list.items.filter((step: { stepKey: string; checklist: string }) => step.checklist === 'REMOVAL' && step.stepKey === 'GOOGLE_WORKSPACE').map((step: { choice: string }) => step.choice)).toEqual(['ARCHIVE', 'SUSPEND', 'DELETE']);
    expect(list.items.every((step: { guide: unknown }) => step.guide === null)).toBe(true);
    expect((await agents.gm.get('/api/it/guides').set(headers).expect(200)).body.canEdit).toBe(false);
    await agents.manager.get('/api/it/guides').set(headers).expect(403);
    await agents.gm.patch('/api/it/guides').set(headers).send({ ...removalStep, body: 'x', fromClaude: false }).expect(403);
    await agents.it.patch('/api/it/guides').set(headers).send({ checklist: 'SETUP', stepKey: 'GOOGLE_WORKSPACE', choice: 'ARCHIVE', body: 'x', fromClaude: false }).expect(404);
  });

  it('saves a guide unchecked, shows it on checklists only once checked, and unchecks it when it changes', async () => {
    const saved = (await agents.it.patch('/api/it/guides').set(headers).send({ ...removalStep, body: '  1. Archive.\n2. Mark Completed.  ', fromClaude: false }).expect(200)).body;
    expect(saved).toEqual({ removed: false, version: 1 });
    expect((await checkedGuides(db, 'REMOVAL'))('GOOGLE_WORKSPACE', 'ARCHIVE')).toBeNull();
    // A second writer who opened the step before it had a guide doesn't overwrite it.
    await agents.admin.patch('/api/it/guides').set(headers).send({ ...removalStep, body: 'Other words', fromClaude: false }).expect(409);
    await agents.it.post('/api/it/guides/check').set(headers).send({ ...removalStep, version: 2 }).expect(409);
    // The emergency administrator never checks a guide: the guard refuses it (the file checks it may run are named), and so does the service.
    await db.query('UPDATE users SET emergency = true WHERE id = $1', [users.admin.id]);
    try { await agents.admin.post('/api/it/guides/check').set(headers).send({ ...removalStep, version: 1 }).expect(403); }
    finally { await db.query('UPDATE users SET emergency = false WHERE id = $1', [users.admin.id]); }
    expect((await agents.admin.post('/api/it/guides/check').set(headers).send({ ...removalStep, version: 1 }).expect(200)).body).toEqual({ version: 2 });
    const shown = (await checkedGuides(db, 'REMOVAL'))('GOOGLE_WORKSPACE', 'ARCHIVE');
    expect(shown).toMatchObject({ body: '1. Archive.\n2. Mark Completed.', checkedByName: 'Fictional admin' });
    // Only the manager's choice it was written for: Delete has none.
    expect((await checkedGuides(db, 'REMOVAL'))('GOOGLE_WORKSPACE', 'DELETE')).toBeNull();
    await agents.it.patch('/api/it/guides').set(headers).send({ ...removalStep, version: 2, body: '1. Archive the user.', fromClaude: false }).expect(200);
    expect((await checkedGuides(db, 'REMOVAL'))('GOOGLE_WORKSPACE', 'ARCHIVE')).toBeNull();
    const step = (await agents.it.get('/api/it/guides').set(headers).expect(200)).body.items.find((item: { choice: string }) => item.choice === 'ARCHIVE');
    expect(step.guide).toMatchObject({ body: '1. Archive the user.', checked: false, version: 3, updatedByName: 'Fictional it' });
    // Empty removes it.
    expect((await agents.it.patch('/api/it/guides').set(headers).send({ ...removalStep, version: 3, body: '   ', fromClaude: false }).expect(200)).body).toEqual({ removed: true });
    expect(await db.query('SELECT count(*)::integer AS n FROM it_guides')).toEqual([{ n: 0 }]);
  });

  it('keeps a guide for each kind of help request apart from the steps, refuses to check one with a mark left, and never drafts one', async () => {
    const list = (await agents.it.get('/api/it/guides').set(headers).expect(200)).body;
    // Apart from items, so an older page (Setup and Removal only) reads the list as before.
    expect(list.items.every((step: { checklist: string }) => step.checklist !== 'HELP')).toBe(true);
    expect(list.help.map((step: { stepKey: string; label: string }) => [step.stepKey, step.label])).toEqual([['EMAIL', 'Email'], ['RINGCENTRAL', 'RingCentral'], ['LOAD_BOARD', 'Load board'],
      ['DEVICE', 'Computer or phone'], ['SIGN_IN', 'Sign-in or password'], ['OTHER', 'Something else']]);
    const kind = { checklist: 'HELP', stepKey: 'LOAD_BOARD', choice: '' };
    // Kept from a Co-driver answer: a mark for a name it never saw stays until IT replaces it, and the guide can't be checked meanwhile.
    expect((await agents.it.patch('/api/it/guides').set(headers).send({ ...kind, body: '1. Sign the seat out everywhere; [the person] signs in on one computer.', fromClaude: true }).expect(200)).body).toEqual({ removed: false, version: 1 });
    expect((await agents.it.post('/api/it/guides/check').set(headers).send({ ...kind, version: 1 }).expect(400)).body.message).toBe('Replace [the person] first: a guide is never checked with a mark in it.');
    await agents.it.patch('/api/it/guides').set(headers).send({ ...kind, version: 1, body: '1. Sign the seat out everywhere; they sign in on one computer.', fromClaude: true }).expect(200);
    expect((await agents.it.post('/api/it/guides/check').set(headers).send({ ...kind, version: 2 }).expect(200)).body).toEqual({ version: 3 });
    expect((await agents.it.get('/api/it/guides').set(headers).expect(200)).body.help[2].guide).toMatchObject({ checked: true, fromClaude: true });
    // Claude drafts checklist steps only; a kind that doesn't exist has no guide.
    await db.query(`UPDATE claude_settings SET "guidesOn" = true`);
    expect((await agents.it.post('/api/it/guides/draft').set(headers).send(kind).expect(400)).body.message).toMatch(/checklist steps/);
    await agents.it.patch('/api/it/guides').set(headers).send({ checklist: 'HELP', stepKey: 'FAX', body: 'x', fromClaude: false }).expect(404);
    // A kind's guide never shows on a checklist, even where its key is a step's too (RINGCENTRAL).
    await agents.it.patch('/api/it/guides').set(headers).send({ checklist: 'HELP', stepKey: 'RINGCENTRAL', choice: '', body: 'For RingCentral requests.', fromClaude: false }).expect(200);
    await agents.it.post('/api/it/guides/check').set(headers).send({ checklist: 'HELP', stepKey: 'RINGCENTRAL', version: 1 }).expect(200);
    expect((await agents.it.get('/api/it/guides').set(headers).expect(200)).body.items.find((step: { checklist: string; stepKey: string }) => step.checklist === 'SETUP' && step.stepKey === 'RINGCENTRAL').guide).toBeNull();
    // What a setup's checklist page reads: no guide for its RingCentral step.
    expect((await checkedGuides(db, 'SETUP'))('RINGCENTRAL', '')).toBeNull();
  });

  // Versions, concurrency and refusals (review log check 2; helpers in contracts.ts).
  contract('IT guide: two first saves of the same step at once keep one and refuse the other', async () => {
    const step = { checklist: 'SETUP', stepKey: 'SMS' };
    const won = await expectOneOfTwoWins([
      () => agents.it.patch('/api/it/guides').set(headers).send({ ...step, body: 'From IT', fromClaude: false }),
      () => agents.admin.patch('/api/it/guides').set(headers).send({ ...step, body: 'From the administrator', fromClaude: false }),
    ], () => count(db, `SELECT count(*) FROM it_guides WHERE "stepKey" = 'SMS'`));
    expect(await db.query(`SELECT body, version FROM it_guides WHERE "stepKey" = 'SMS'`)).toEqual([{ body: won === 0 ? 'From IT' : 'From the administrator', version: 1 }]);
  });

  contract('IT guide: a save, a check or a remove from an older version is refused and changes nothing', async () => {
    await agents.it.patch('/api/it/guides').set(headers).send({ ...removalStep, body: '1. Archive.', fromClaude: false }).expect(200);
    await agents.it.patch('/api/it/guides').set(headers).send({ ...removalStep, version: 1, body: '1. Archive the user.', fromClaude: false }).expect(200);
    const guides = () => db.query('SELECT * FROM it_guides');
    await expectStaleVersion(() => agents.admin.patch('/api/it/guides').set(headers).send({ ...removalStep, version: 1, body: 'From an older tab', fromClaude: false }), guides);
    await expectStaleVersion(() => agents.admin.post('/api/it/guides/check').set(headers).send({ ...removalStep, version: 1 }), guides);
    await expectStaleVersion(() => agents.admin.patch('/api/it/guides').set(headers).send({ ...removalStep, version: 1, body: ' ', fromClaude: false }), guides);
  });

  contract('Claude settings: the IT and admin card and the Co-driver card refuse an older version and change nothing', async () => {
    const settings = () => db.query('SELECT * FROM claude_settings');
    await agents.admin.patch('/api/claude-settings/it-admin').set(headers).send({ version: 1, guidesOn: true, limit: 5 }).expect(200);
    await expectStaleVersion(() => agents.admin.patch('/api/claude-settings/it-admin').set(headers).send({ version: 1, guidesOn: false, limit: 9 }), settings);
    await agents.admin.patch('/api/claude-settings/co-driver').set(headers).send({ version: 1, on: true, images: false, limit: 300, daily: 40 }).expect(200);
    await expectStaleVersion(() => agents.admin.patch('/api/claude-settings/co-driver').set(headers).send({ version: 1, on: false, images: true, limit: 10, daily: 2 }), settings);
  });

  contract('IT guide draft: refused when off, at the limit or for another role before Claude is asked or a use is counted', async () => {
    const spent = { claudeCalls: async () => claudeAsked.length, uses: () => db.query('SELECT month, "guidesDrafted" FROM claude_usage ORDER BY month'), guides: () => count(db, 'SELECT count(*) FROM it_guides') };
    await expectRefusalSpendsNothing(() => agents.it.post('/api/it/guides/draft').set(headers).send(removalStep), 409, spent);
    await db.query(`UPDATE claude_settings SET "guidesOn" = true, "itAdminLimit" = 1`);
    await agents.it.post('/api/it/guides/draft').set(headers).send(removalStep).expect(200);
    await expectRefusalSpendsNothing(() => agents.it.post('/api/it/guides/draft').set(headers).send({ checklist: 'SETUP', stepKey: 'SMS' }), 409, spent);
    await expectRefusalSpendsNothing(() => agents.manager.post('/api/it/guides/draft').set(headers).send(removalStep), 403, spent);
  });

  it('drafts with Claude from the step’s words only, under the IT and admin limit, and gives a failed draft back', async () => {
    await agents.it.post('/api/it/guides/draft').set(headers).send(removalStep).expect(409);
    expect(claudeAsked).toEqual([]);
    // Only an administrator turns it on, with its own version.
    await agents.it.patch('/api/claude-settings/it-admin').set(headers).send({ version: 1, guidesOn: true, limit: 2 }).expect(403);
    expect((await agents.admin.patch('/api/claude-settings/it-admin').set(headers).send({ version: 1, guidesOn: true, limit: 2 }).expect(200)).body).toEqual({ version: 2 });
    await agents.admin.patch('/api/claude-settings/it-admin').set(headers).send({ version: 1, guidesOn: true, limit: 2 }).expect(409);
    const draft = (await agents.it.post('/api/it/guides/draft').set(headers).send(removalStep).expect(200)).body;
    expect(draft).toMatchObject({ text: '1. Admin console › Users › the user › More options › Archive user.\n2. Back here: mark Completed.', shortened: false });
    expect(draft.sent).toBe(claudeAsked[0]);
    expect(claudeAsked[0]).toContain('Step: Google Workspace');
    expect(claudeAsked[0]).toContain('The manager\'s choice: Archive the account');
    expect(claudeAsked[0]).not.toMatch(/Fictional|example\.test/);
    // Nothing is saved by drafting.
    expect(await db.query('SELECT count(*)::integer AS n FROM it_guides')).toEqual([{ n: 0 }]);
    // A draft Claude couldn't make gives its use back.
    claudeAnswer = 500;
    await agents.it.post('/api/it/guides/draft').set(headers).send({ checklist: 'SETUP', stepKey: 'RINGCENTRAL' }).expect(503);
    claudeAnswer = { text: '1. Do it.' };
    await agents.it.post('/api/it/guides/draft').set(headers).send({ checklist: 'SETUP', stepKey: 'RINGCENTRAL' }).expect(200);
    const settings = (await agents.admin.get('/api/claude-settings').set(headers).expect(200)).body;
    expect(settings.itAdmin).toMatchObject({ guidesOn: true, limit: 2, guidesDrafted: 2, version: 2 });
    // The limit is reached: no call to Claude.
    claudeAsked.length = 0;
    await agents.it.post('/api/it/guides/draft').set(headers).send({ checklist: 'SETUP', stepKey: 'SMS' }).expect(409);
    expect(claudeAsked).toEqual([]);
  });

  it('keeps Co-driver’s switches and limits, off to start, saved apart with their own version', async () => {
    const before = (await agents.admin.get('/api/claude-settings').set(headers).expect(200)).body;
    expect(before.coDriver).toMatchObject({ on: false, images: false, limit: 300, daily: 40, version: 1, used: 0 });
    await agents.it.patch('/api/claude-settings/co-driver').set(headers).send({ version: 1, on: true, images: false, limit: 300, daily: 40 }).expect(403);
    await agents.admin.patch('/api/claude-settings/co-driver').set(headers).send({ version: 1, on: true, images: true, limit: 300, daily: 1001 }).expect(400);
    expect((await agents.admin.patch('/api/claude-settings/co-driver').set(headers).send({ version: 1, on: true, images: true, limit: 250, daily: 30 }).expect(200)).body).toEqual({ version: 2 });
    // The other Claude cards' versions don't move, so their saves never go stale because of this one.
    const after = (await agents.admin.get('/api/claude-settings').set(headers).expect(200)).body;
    expect(after).toMatchObject({ version: before.version, coDriver: { on: true, images: true, limit: 250, daily: 30, version: 2 }, itAdmin: { version: 1 } });
    await agents.admin.patch('/api/claude-settings/co-driver').set(headers).send({ version: 1, on: false, images: false, limit: 300, daily: 40 }).expect(409);
  });

  it('refuses a rollback once a guide was written or a setting changed', async () => {
    const latest = await latestApplied(db);
    try {
      await agents.it.patch('/api/it/guides').set(headers).send({ ...removalStep, body: '1. Archive.', fromClaude: false }).expect(200);
      await expect(undoTo(db, 'DeleteNowFollowUps1793700000000')).rejects.toThrow('an IT guide was written');
      await db.query('DELETE FROM it_guides');
      await db.query(`UPDATE claude_usage SET "guidesDrafted" = 1 WHERE month = (SELECT max(month) FROM claude_usage)`);
      await db.query(`INSERT INTO claude_usage (month, "guidesDrafted") SELECT date '2026-01-01', 1 WHERE NOT EXISTS (SELECT 1 FROM claude_usage)`);
      await expect(undoTo(db, 'DeleteNowFollowUps1793700000000')).rejects.toThrow('Claude drafted an IT guide');
      await db.query(`UPDATE claude_usage SET "guidesDrafted" = 0`);
      await db.query(`UPDATE claude_settings SET "coDriverVersion" = 2`);
      await expect(undoTo(db, 'DeleteNowFollowUps1793700000000')).rejects.toThrow('settings were changed');
      await reset();
      await undoTo(db, 'DeleteNowFollowUps1793700000000');
      expect(await latestApplied(db)).toBe('DeleteNowFollowUps1793700000000');
    } finally { await db.runMigrations(); expect(await latestApplied(db)).toBe(latest); }
  });
});
