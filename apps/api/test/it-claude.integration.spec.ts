import { randomBytes, randomUUID } from 'node:crypto';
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
import { codeKeys } from '../src/modules/auth/mfa.service';
import { loginEmailKey } from '../src/modules/auth/login-limits';
import { User, Role, UserStatus } from '../src/modules/users/user.entity';
import { ItModule } from '../src/modules/it/it.module';
import { InsuranceModule } from '../src/modules/insurance/insurance.module';
import { EmailService } from '../src/modules/email/email.service';
import { completeMfa, enrolForTest } from './mfa-helpers';
import { latestApplied, migrationNames, undoTo } from './migrations';
import { clearTables } from './clear-tables';
type Agent = ReturnType<typeof request.agent>;
type Key = 'admin' | 'it' | 'gm' | 'manager';
const integration = process.env.TEST_DATABASE_URL ? describe : describe.skip;
// Names that are no English word, so masking them never touches the rest of a sentence.
const NAME: Record<Key, [string, string]> = { admin: ['Fictional', 'Okafor'], it: ['Zebulon', 'Vance'], gm: ['Fictional', 'Brandt'], manager: ['Odalys', 'Lindqvist'] };

// Section 76 slice 5 (section 68 parts 1 and 2): the morning plan and the note and vendor drafts. Claude is a local fake that
// records exactly what it was sent; every person is fictional.
integration('Morning plan and drafts (disposable PostgreSQL)', () => {
  let app: INestApplication, db: DataSource, closeSessions: () => Promise<void>, claude: Server;
  let env: ReturnType<typeof validateEnvironment>, headers: Record<string, string>;
  /** What the fake answers: an object (as JSON), text, an HTTP error status, or made from what it was sent. */
  let claudeAnswer: object | string | number | ((content: string) => object) = '';
  const claudeAsked: { system: string; content: string }[] = [];
  const password = randomBytes(24).toString('base64url');
  const users: Record<Key, User> = {} as never, agents: Record<Key, Agent> = {} as never;
  const email = { enabled: false, staffCodesEnabled: false, onModuleInit: () => undefined, onApplicationShutdown: async () => undefined,
    sendVerificationCode: async () => true, sendStatusUpdate: async () => true as const, runInBackground: () => undefined };
  const reset = async () => {
    await db.query(`UPDATE claude_usage SET "guidesDrafted" = 0, "plansWritten" = 0, "notesDrafted" = 0`);
    await db.query(`UPDATE claude_settings SET "guidesOn" = false, "planOn" = false, "draftsOn" = false, "itAdminLimit" = 200, "itAdminVersion" = 1`);
    for (const table of ['it_onboarding_tasks', 'it_removal_tasks']) await db.query(`DELETE FROM ${table} WHERE "requestId" IN (SELECT id FROM ${table === 'it_onboarding_tasks' ? 'it_onboarding_requests' : 'it_removal_requests'} WHERE "memberId" IN (SELECT id FROM dispatch_members WHERE "lastName" = 'Pellwright'))`);
    await db.query(`DELETE FROM it_onboarding_requests WHERE "memberId" IN (SELECT id FROM dispatch_members WHERE "lastName" = 'Pellwright')`);
    await db.query(`DELETE FROM it_removal_requests WHERE "memberId" IN (SELECT id FROM dispatch_members WHERE "lastName" = 'Pellwright')`);
    await db.query(`DELETE FROM dispatch_members WHERE "lastName" = 'Pellwright'`);
  };
  const counts = async () => (await db.query(`SELECT COALESCE(sum("plansWritten"), 0)::integer AS plans, COALESCE(sum("notesDrafted"), 0)::integer AS drafts FROM claude_usage`))[0];
  const plan = (key: Key) => agents[key].post('/api/it/morning-plan').set(headers).send({});
  /** Ysolde Pellwright's setup and Xiomara Pellwright's removal (with her RingCentral number on its profile): the people the drafts are about. */
  const ids = { setup: '', removal: '' };
  async function checklists() {
    const [staying] = await db.query(`INSERT INTO dispatch_members ("firstName","lastName",status,position,"joinedAt") VALUES ('Ysolde','Pellwright','ACTIVE','SUPPORT',now()) RETURNING id`);
    const [left] = await db.query(`INSERT INTO dispatch_members ("firstName","lastName",status,position,"joinedAt","leftAt") VALUES ('Xiomara','Pellwright','LEFT','DISPATCHER',now(),now()) RETURNING id`);
    const [setup] = await db.query(`INSERT INTO it_onboarding_requests (purpose, "memberId", "managerId", "requestedBy", profile) VALUES ('SUPPORT', $1, $2, $2, $3) RETURNING id`,
      [staying.id, users.admin.id, JSON.stringify({ preferredAmericanFirstName: 'Ysolde', preferredAmericanLastName: 'Pellwright', proposedDisplayName: 'Ysolde Pellwright' })]);
    const [removal] = await db.query(`INSERT INTO it_removal_requests ("memberId", "managerId", "createdBy", profile, "emailAfter", "emailAction", "dueOn") VALUES ($1, $2, $2, $3, 'SUSPEND', 'ARCHIVE', current_date) RETURNING id`,
      [left.id, users.admin.id, JSON.stringify({ displayName: 'Xiomara Pellwright', companyEmail: 'xiomara.p@example.test', ringCentralNumber: '555-0142', mcName: 'Northwind', teamName: null, setUpAt: null })]);
    Object.assign(ids, { setup: setup.id, removal: removal.id });
  }
  const draft = (key: Key, body: object) => agents[key].post('/api/it/drafts').set(headers).send({ kind: 'NOTE', checklist: 'SETUP', requestId: ids.setup, stepKey: 'RINGCENTRAL', ...body });
  /** The IT specialist and the manager are locked out after wrong codes: two rows of Needs you that name people (administrators see them). */
  const lockOut = async () => {
    for (const key of ['it', 'manager'] as const) await db.query(`INSERT INTO login_attempts (key, attempts, "expiresAt") VALUES ($1, 5, now() + interval '20 minutes')`, [codeKeys(users[key].id).lock]);
  };

  beforeAll(async () => {
    claude = createServer((req, res) => { let body = ''; req.on('data', chunk => { body += chunk; }); req.on('end', () => {
      const input = JSON.parse(body || '{}');
      claudeAsked.push({ system: String(input.system ?? ''), content: String(input.messages?.[0]?.content ?? '') });
      const answer = typeof claudeAnswer === 'function' ? claudeAnswer(String(input.messages?.[0]?.content ?? '')) : claudeAnswer;
      res.writeHead(typeof answer === 'number' ? answer : 200, { 'content-type': 'application/json' });
      res.end(JSON.stringify(typeof answer === 'number' ? { type: 'error', error: { type: 'api_error', message: 'fake' } }
        : { id: 'msg_fake', type: 'message', role: 'assistant', model: input.model, content: [{ type: 'text', text: typeof answer === 'string' ? answer : JSON.stringify(answer) }], stop_reason: 'end_turn', stop_sequence: null, usage: { input_tokens: 2000, output_tokens: 500 } }));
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
    claudeAsked.length = 0; claudeAnswer = '';
    await clearTables(db, 'TRUNCATE users, staff_sessions, login_attempts CASCADE');
    await reset();
    const passwordHash = await hashPassword(password);
    for (const [key, role] of [['admin', Role.SYSTEM_ADMIN], ['it', Role.IT_SPECIALIST], ['gm', Role.GENERAL_MANAGER], ['manager', Role.DISPATCHER_MANAGER]] as const) {
      users[key] = await db.getRepository(User).save({ firstName: NAME[key][0], lastName: NAME[key][1], email: `itclaude.${key}@example.test`, role, status: UserStatus.ACTIVE, passwordHash });
      agents[key] = request.agent(app.getHttpServer());
      const secret = key === 'admin' || key === 'gm' ? await enrolForTest(db, env.MFA_ENCRYPTION_KEY!, users[key].id) : null;
      await agents[key].post('/api/auth/login').set(headers).send({ email: users[key].email, password }).expect(200);
      if (secret) expect((await completeMfa(agents[key], headers, db, users[key].id, secret)).status).toBe(200);
    }
    await checklists();
  });
  afterAll(async () => {
    if (closeSessions) await closeSessions(); if (app) await app.close();
    // Leaves nothing behind that would stop the migrations' rollback in other suites.
    if (db?.isInitialized) { await clearTables(db, 'TRUNCATE users, staff_sessions, login_attempts CASCADE'); await reset(); await db.query('DELETE FROM claude_usage'); await db.destroy(); }
    await new Promise<void>(resolve => claude.close(() => resolve()));
  });

  it('is off to start, only for IT and administrators, and says on Needs you and the checklists whether it is on', async () => {
    await plan('admin').expect(409);
    await draft('it', { text: 'rc support stuck' }).expect(409);
    expect(claudeAsked).toEqual([]);
    expect((await agents.it.get('/api/it/tasks/needs-you').set(headers).expect(200)).body.planOn).toBe(false);
    await plan('gm').expect(403);
    await draft('manager', { text: 'rc support stuck' }).expect(403);
    // Only administrators switch them; leaving them out (an older web) keeps them as they are.
    await agents.it.patch('/api/claude-settings/it-admin').set(headers).send({ version: 1, guidesOn: false, limit: 200, planOn: true, draftsOn: true }).expect(403);
    await agents.admin.patch('/api/claude-settings/it-admin').set(headers).send({ version: 1, guidesOn: false, limit: 200, planOn: true, draftsOn: true }).expect(200);
    await agents.admin.patch('/api/claude-settings/it-admin').set(headers).send({ version: 2, guidesOn: true, limit: 150 }).expect(200);
    expect((await agents.admin.get('/api/claude-settings').set(headers).expect(200)).body.itAdmin).toMatchObject({ guidesOn: true, planOn: true, draftsOn: true, limit: 150, plansWritten: 0, notesDrafted: 0, costPerPlan: 0.02, costPerNote: 0.01 });
    expect((await agents.it.get('/api/it/tasks/needs-you').set(headers).expect(200)).body.planOn).toBe(true);
  });

  it('plans Needs you with people as Person 1, 2…, puts the names back, and shows nothing for an answer out of shape', async () => {
    await db.query(`UPDATE claude_settings SET "planOn" = true`);
    await lockOut();
    // A lock after 20 wrong passwords is never sent (section 92).
    await db.query(`INSERT INTO login_attempts (key, attempts, "expiresAt") VALUES ($1, 20, now() + interval '9 minutes')`, [loginEmailKey(users.admin.email)]);
    // Claude orders every row it was sent, last first; a lockout's reason names its Person N, as Claude would.
    const rowsOf = (content: string) => content.split('\n').filter(line => /^\d+\. /.test(line));
    claudeAnswer = content => ({ order: rowsOf(content).map((line, i) => ({ row: i + 1, reason: /Person \d+/.exec(line) ? `${/Person \d+/.exec(line)![0]} can’t work: call them, then unlock.` : 'Later.' })).reverse() });
    const answer = (await plan('admin').expect(200)).body;
    const sent: string = claudeAsked[0].content;
    expect(sent).toBe(answer.sent);
    expect(sent).toMatch(/^Today is .+ US Eastern\. Order these rows for one person doing IT:\n/);
    expect(rowsOf(sent).filter(line => /^\d+\. Locked out after wrong codes · Person \d+ · lock ends \d{1,2}:\d{2}\s[AP]M$/.test(line))).toHaveLength(2);
    expect(sent).not.toMatch(/wrong passwords/i);
    expect(sent.match(/Locked out/g)).toHaveLength(2);
    for (const secret of ['Zebulon', 'Vance', 'Odalys', 'Lindqvist', 'example.test']) expect(sent).not.toContain(secret);
    // The page's own keys, in Claude's order (here every row, last first), with the names put back here.
    expect(answer.plan).toHaveLength(rowsOf(sent).length);
    const reason = (key: string) => answer.plan.find((item: { key: string }) => item.key === key)?.reason;
    expect(reason(`lock-${users.it.id}`)).toBe('Zebulon Vance can’t work: call them, then unlock.');
    expect(reason(`lock-${users.manager.id}`)).toBe('Odalys Lindqvist can’t work: call them, then unlock.');
    // The real cost from the usage the API returned: 2,000 tokens in and 500 out at Opus 5.5’s prices.
    expect(answer.cost).toBe(0.018);
    expect(await counts()).toEqual({ plans: 1, drafts: 0 });
    // A row missing, repeated or invented, or Claude failing: no plan, and the use is given back.
    const rows = rowsOf(sent).length;
    for (const bad of [{ order: [{ row: 1, reason: 'Only one.' }] }, { order: Array.from({ length: rows }, () => ({ row: 1, reason: 'Same.' })) },
      { order: Array.from({ length: rows }, (_, i) => ({ row: i + 2, reason: 'Shifted.' })) }, 500]) {
      claudeAnswer = bad;
      expect((await plan('admin').expect(503)).body.message).toMatch(/Needs you is already in order/);
    }
    expect(await counts()).toEqual({ plans: 1, drafts: 0 });
  });

  it('drafts a note or a vendor message from masked, numbered text and puts each value back', async () => {
    await db.query(`UPDATE claude_settings SET "draftsOn" = true`);
    // Ysolde is the person this setup is for (her names come from the checklist), Odalys a staff member, ext 214 a short extension.
    const typed = 'rc support stuck, case 48213, Ysolde says call back 469 555 0142 or ysolde.p@example.test wed, gave her ext 214; Odalys knows';
    claudeAnswer = { text: 'Waiting on support (case [number 2]). [name 1] asked us to call back at [number 3] or [email 1]; ext [number 1] given. [name 2] knows.' };
    const note = (await draft('it', { text: typed }).expect(200)).body;
    const sent: string = claudeAsked[0].content;
    expect(sent).toBe(note.sent);
    expect(sent).toBe('Step: RingCentral (setting up a new staff member)\nWhat IT typed: rc support stuck, case [number 2], [name 1] says call back [number 3] or [email 1] wed, gave her ext [number 1]; [name 2] knows');
    expect(claudeAsked[0].system).toMatch(/tidy a note/);
    expect(note).toEqual({ draft: 'Waiting on support (case 48213). Ysolde asked us to call back at 469 555 0142 or ysolde.p@example.test; ext 214 given. Odalys knows.', sent, cost: 0.018 });
    // A vendor message, on a removal step: its own prompt; the person's own number is masked as a whole; a mark Claude changed stays as written.
    claudeAnswer = { text: 'Hello, please unlock the extension range for case [number 2] and [number 9]. Thank you.' };
    const vendor = (await draft('admin', { kind: 'VENDOR', checklist: 'REMOVAL', requestId: ids.removal, stepKey: 'RINGCENTRAL', text: 'case 48213 range locked, still on 555-0142' }).expect(200)).body;
    expect(claudeAsked[1].system).toMatch(/to a vendor/);
    expect(claudeAsked[1].content).toBe('Step: RingCentral (removing someone who left)\nWhat IT typed: case [number 2] range locked, still on [number 1]');
    expect(vendor.draft).toBe('Hello, please unlock the extension range for case 48213 and [number 9]. Thank you.');
    expect(await counts()).toEqual({ plans: 0, drafts: 2 });
    // A step or checklist that doesn't exist, too little text, only spaces, or Claude failing: refused, nothing counted for the failure.
    await draft('it', { stepKey: 'NOPE', text: 'rc support stuck' }).expect(404);
    await draft('it', { requestId: randomUUID(), text: 'rc support stuck' }).expect(404);
    await draft('it', { checklist: 'REMOVAL', text: 'rc support stuck' }).expect(404);
    await draft('it', { text: 'ok' }).expect(400);
    await draft('it', { text: '     ' }).expect(400);
    claudeAnswer = 500;
    await draft('it', { text: 'rc support stuck' }).expect(503);
    expect(await counts()).toEqual({ plans: 0, drafts: 2 });
  });

  it('shares the IT and admin limit with guide drafts', async () => {
    await db.query(`UPDATE claude_settings SET "planOn" = true, "draftsOn" = true, "itAdminLimit" = 2`);
    await db.query(`INSERT INTO claude_usage (month, "guidesDrafted") VALUES (date_trunc('month', (now() AT TIME ZONE 'America/New_York'))::date, 1)
      ON CONFLICT (month) DO UPDATE SET "guidesDrafted" = 1`);
    claudeAnswer = { text: 'A tidy note.' };
    await draft('it', { text: 'rc support stuck' }).expect(200);
    expect((await draft('it', { text: 'rc support stuck' }).expect(409)).body.message).toMatch(/IT and admin uses of Claude are used/);
    await lockOut();
    expect((await plan('admin').expect(409)).body.message).toMatch(/IT and admin uses of Claude are used/);
    expect(claudeAsked).toHaveLength(1);
  });

  it('refuses a rollback once a plan was written, a draft made or a switch turned on', async () => {
    const latest = await latestApplied(db), names = migrationNames(db), previous = names[names.indexOf('ItAdminDrafts1793770000000') - 1];
    try {
      await db.query(`UPDATE claude_settings SET "draftsOn" = true`);
      await expect(undoTo(db, previous)).rejects.toThrow('Claude wrote a morning plan or a draft, or one was turned on');
      await db.query(`UPDATE claude_settings SET "draftsOn" = false`);
      await db.query(`INSERT INTO claude_usage (month, "plansWritten") VALUES ('2026-01-01', 1)`);
      await expect(undoTo(db, previous)).rejects.toThrow('Claude wrote a morning plan or a draft, or one was turned on');
      await db.query(`DELETE FROM claude_usage WHERE month = '2026-01-01'`);
      await undoTo(db, previous);
      expect(await latestApplied(db)).toBe(previous);
    } finally { await db.runMigrations(); expect(await latestApplied(db)).toBe(latest); }
  });
});
