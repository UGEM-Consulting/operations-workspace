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
import { User, Role, UserStatus } from '../src/modules/users/user.entity';
import { ItModule } from '../src/modules/it/it.module';
import { InsuranceModule } from '../src/modules/insurance/insurance.module';
import { EmailService } from '../src/modules/email/email.service';
import { completeMfa, enrolForTest } from './mfa-helpers';
import { latestApplied, migrationNames, undoTo } from './migrations';
import { clearTables } from './clear-tables';
type Agent = ReturnType<typeof request.agent>;
type Key = 'admin' | 'it' | 'gm' | 'manager' | 'safety' | 'claims';
const integration = process.env.TEST_DATABASE_URL ? describe : describe.skip;
// Surnames that are no English word, so masking them never touches the rest of a sentence.
const SURNAME: Record<Key, string> = { admin: 'Okafor', it: 'Vance', gm: 'Brandt', manager: 'Lindqvist', safety: 'Marchetti', claims: 'Oyelaran' };
const ANSWER = { guide: 1, answer: 'Reset it from Google’s sign-in page.', steps: ['Open accounts.google.com and press Forgot password.', 'Enter the code Google sends to your recovery phone.'] };
/** Five guides for staff, fictional company text; the first two share no word with the others. */
const GUIDES = [
  { title: 'Reset my Google password', body: 'Open accounts.google.com, press Forgot password, and enter the code Google sends to your recovery phone. Never share the code.' },
  { title: 'RingCentral on my phone', body: 'Install RingCentral from the App Store or Google Play, press Sign in with Google and use your company email. Allow the microphone.' },
  { title: 'Sign in to DAT', body: 'Open dat.com, press Sign in, and use the load board email IT gave you. Ask IT if it says the seat is in use.' },
  { title: 'Set up email on my phone', body: 'Add a Google account in your phone’s settings with your company email, then turn on Mail.' },
  { title: 'Connect Telegram to the workspace', body: 'Open your profile in the workspace, press Connect Telegram and follow the bot.' },
];

// Section 81 slice 6: Co-driver for staff, "Ask IT how". Claude is a local fake that records what it was sent; every person is fictional.
integration('Co-driver for staff (disposable PostgreSQL)', () => {
  let app: INestApplication, db: DataSource, closeSessions: () => Promise<void>, claude: Server;
  let env: ReturnType<typeof validateEnvironment>, headers: Record<string, string>;
  let claudeAnswer: object | number = ANSWER, claudeWait = 0;
  const claudeAsked: string[] = [], claudeSystems: string[] = [];
  const password = randomBytes(24).toString('base64url');
  const users: Record<Key, User> = {} as never, agents: Record<Key, Agent> = {} as never;
  const email = { enabled: false, staffCodesEnabled: false, onModuleInit: () => undefined, onApplicationShutdown: async () => undefined,
    sendVerificationCode: async () => true, sendStatusUpdate: async () => true as const, runInBackground: () => undefined };
  const reset = async () => {
    await db.query(`DELETE FROM co_driver_uses`);
    await db.query(`DELETE FROM it_guides`);
    await db.query(`DELETE FROM co_driver_staff_gaps`);
    await db.query(`UPDATE claude_usage SET "staffCoDriver" = 0, "staffCoDriverFailed" = 0`);
    await db.query(`UPDATE claude_settings SET "staffCoDriverOn" = false, "staffCoDriverLimit" = 200, "staffCoDriverDaily" = 10, "staffCoDriverVersion" = 1`);
  };
  const staffUsed = async () => (await db.query(`SELECT COALESCE(sum("staffCoDriver"), 0)::integer AS used, COALESCE(sum("staffCoDriverFailed"), 0)::integer AS failed FROM claude_usage`))[0];
  const ask = (key: Key, body: object) => agents[key].post('/api/co-driver/staff/ask').set(headers).send({ history: [], ...body });
  const send = (key: Key, body: object) => agents[key].post('/api/co-driver/staff/send').set(headers).send({ key: randomUUID(), ...body });
  /** IT writes and checks guides for staff, as the page does. */
  async function writeGuides(count = GUIDES.length) {
    const made: string[] = [];
    for (const guide of GUIDES.slice(0, count)) {
      const saved = (await agents.it.patch('/api/it/guides').set(headers).send({ checklist: 'STAFF', stepKey: '', title: guide.title, body: guide.body, fromClaude: false }).expect(200)).body;
      await agents.it.post('/api/it/guides/check').set(headers).send({ checklist: 'STAFF', stepKey: saved.stepKey, version: saved.version }).expect(200);
      made.push(saved.stepKey);
    }
    return made;
  }
  async function turnOn(status = 200) {
    const settings = (await agents.admin.get('/api/claude-settings').set(headers).expect(200)).body.staffCoDriver;
    return agents.admin.patch('/api/claude-settings/staff-co-driver').set(headers).send({ version: settings.version, on: true, limit: settings.limit, daily: settings.daily }).expect(status);
  }

  beforeAll(async () => {
    claude = createServer((req, res) => { let body = ''; req.on('data', chunk => { body += chunk; }); req.on('end', () => void (async () => {
      const input = JSON.parse(body || '{}');
      claudeAsked.push(String(input.messages?.[0]?.content ?? ''));
      claudeSystems.push(String(input.system ?? ''));
      if (claudeWait) await new Promise(resolve => setTimeout(resolve, claudeWait));
      if (res.destroyed) return;
      res.writeHead(typeof claudeAnswer === 'number' ? claudeAnswer : 200, { 'content-type': 'application/json' });
      res.end(JSON.stringify(typeof claudeAnswer === 'number' ? { type: 'error', error: { type: 'api_error', message: 'fake' } }
        : { id: 'msg_fake', type: 'message', role: 'assistant', model: input.model, content: [{ type: 'text', text: JSON.stringify(claudeAnswer) }], stop_reason: 'end_turn', stop_sequence: null,
          usage: { input_tokens: 3000, output_tokens: 500 } }));
    })()); });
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
    claudeAsked.length = 0; claudeSystems.length = 0; claudeAnswer = ANSWER; claudeWait = 0;
    await clearTables(db, 'TRUNCATE users, staff_sessions, login_attempts, help_tickets CASCADE');
    await reset();
    const passwordHash = await hashPassword(password);
    for (const [key, role] of [['admin', Role.SYSTEM_ADMIN], ['it', Role.IT_SPECIALIST], ['gm', Role.GENERAL_MANAGER], ['manager', Role.DISPATCHER_MANAGER],
      ['safety', Role.SAFETY_STAFF], ['claims', Role.INSURANCE_CLAIMS_MANAGER]] as const) {
      users[key] = await db.getRepository(User).save({ firstName: 'Fictional', lastName: SURNAME[key], email: `staffcodriver.${key}@example.test`, role, status: UserStatus.ACTIVE, passwordHash });
      agents[key] = request.agent(app.getHttpServer());
      const secret = key === 'admin' || key === 'gm' || key === 'claims' ? await enrolForTest(db, env.MFA_ENCRYPTION_KEY!, users[key].id) : null;
      await agents[key].post('/api/auth/login').set(headers).send({ email: users[key].email, password }).expect(200);
      if (secret) expect((await completeMfa(agents[key], headers, db, users[key].id, secret)).status).toBe(200);
    }
  });
  afterAll(async () => {
    if (closeSessions) await closeSessions(); if (app) await app.close();
    // Leaves nothing behind that would stop the migrations' rollback in other suites.
    if (db?.isInitialized) { await clearTables(db, 'TRUNCATE users, staff_sessions, login_attempts, help_tickets CASCADE'); await reset(); await db.query('DELETE FROM claude_usage'); await db.destroy(); }
    await new Promise<void>(resolve => claude.close(() => resolve()));
  });

  it('turns on only with 5 checked guides for staff, and shows only to staff roles while on', async () => {
    const me = async (key: Key) => (await agents[key].get('/api/auth/me').set(headers).expect(200)).body.staffCoDriver;
    expect(await me('manager')).toBe(false);
    await agents.manager.get('/api/co-driver/staff').set(headers).expect(409);
    // Under 5 checked guides it can't be turned on; the message says how many there are.
    await writeGuides(2);
    expect((await turnOn(400)).body.message).toBe('Write at least 5 guides for staff first: 2 of 5 checked.');
    await db.query(`DELETE FROM it_guides`);
    const keys = await writeGuides();
    await turnOn(200);
    for (const key of ['manager', 'safety'] as const) expect(await me(key)).toBe(true);
    // IT and administrators have IT's Co-driver, the claims manager has claims', the GM has none: never two buttons.
    for (const key of ['it', 'admin', 'gm', 'claims'] as const) {
      expect(await me(key)).toBe(false);
      await agents[key].get('/api/co-driver/staff').set(headers).expect(403);
      await ask(key, { question: 'How do I reset my Google password?' }).expect(403);
      await send(key, { question: 'How do I reset my Google password?' }).expect(403);
    }
    expect((await agents.manager.get('/api/co-driver/staff').set(headers).expect(200)).body).toEqual({ connected: true, usedToday: 0, daily: 10, monthFull: false, perConversation: 10, telegram: false });
    // A guide edited since (unchecked again) leaves 4: the button goes and questions are refused as off, though the switch stays on.
    const [one] = (await agents.it.get('/api/it/guides').set(headers).expect(200)).body.staff.filter((item: { stepKey: string }) => item.stepKey === keys[4]);
    await agents.it.patch('/api/it/guides').set(headers).send({ checklist: 'STAFF', stepKey: keys[4], version: one.guide.version, title: one.label, body: `${GUIDES[4].body} Then press Done.`, fromClaude: false }).expect(200);
    expect(await me('manager')).toBe(false);
    expect((await ask('manager', { question: 'How do I reset my Google password?' }).expect(409)).body).toMatchObject({ reason: 'OFF' });
    // Send to IT asks no Claude: a guide edited meanwhile never stops someone's request reaching IT. Turned off, it is refused and makes nothing.
    await send('manager', { question: 'How do I reset my Google password?' }).expect(200);
    await db.query(`UPDATE claude_settings SET "staffCoDriverOn" = false`);
    expect((await send('manager', { question: 'How do I reset my Google password?' }).expect(409)).body).toMatchObject({ reason: 'OFF' });
    expect(await db.query(`SELECT count(*)::integer AS n FROM help_tickets`)).toEqual([{ n: 1 }]);
    expect(claudeAsked).toEqual([]);
  });

  it('keeps guides for staff apart: a slug of the title, checked only without a mark, written by IT and never drafted', async () => {
    const save = (body: object) => agents.it.patch('/api/it/guides').set(headers).send({ checklist: 'STAFF', stepKey: '', fromClaude: false, ...body });
    const first = (await save({ title: 'Reset my Google password!', body: 'Press Forgot password.' }).expect(200)).body;
    expect(first.stepKey).toBe('reset-my-google-password');
    expect((await save({ title: 'Reset my Google password', body: 'Another one.' }).expect(200)).body.stepKey).toBe('reset-my-google-password-2');
    // A Cyrillic title has no Latin letters for its slug.
    expect((await save({ title: 'Почта на телефоне', body: 'Добавьте аккаунт Google в настройках.' }).expect(200)).body.stepKey).toBe('guide');
    await save({ title: '', body: 'No title.' }).expect(400);
    await save({ title: 'Claude wrote it', body: 'Words.', fromClaude: true }).expect(400);
    await save({ title: 'Shared login', body: 'The password is Hunter22!' }).expect(400);
    await agents.it.post('/api/it/guides/draft').set(headers).send({ checklist: 'STAFF', stepKey: first.stepKey }).expect(400);
    // A guide kept with a mark is refused a check until it is replaced.
    const marked = (await save({ title: 'Call IT', body: 'Ask [the person] at the front desk.' }).expect(200)).body;
    expect((await agents.it.post('/api/it/guides/check').set(headers).send({ checklist: 'STAFF', stepKey: marked.stepKey, version: marked.version }).expect(400)).body.message).toContain('Replace [the person] first');
    // An old version is refused; empty words remove it.
    await agents.it.patch('/api/it/guides').set(headers).send({ checklist: 'STAFF', stepKey: first.stepKey, version: first.version + 5, title: 'x', body: 'y', fromClaude: false }).expect(409);
    expect((await agents.it.patch('/api/it/guides').set(headers).send({ checklist: 'STAFF', stepKey: first.stepKey, version: first.version, title: '', body: '', fromClaude: false }).expect(200)).body.removed).toBe(true);
    const list = (await agents.gm.get('/api/it/guides').set(headers).expect(200)).body;
    expect(list.staff.map((item: { label: string }) => item.label).sort()).toEqual(['Call IT', 'Reset my Google password', 'Почта на телефоне']);
    expect(list.staffChecked).toBe(0);
    // Staff never read IT's guides page; the GM reads it but never writes.
    await agents.manager.get('/api/it/guides').set(headers).expect(403);
    await agents.gm.patch('/api/it/guides').set(headers).send({ checklist: 'STAFF', stepKey: '', title: 'GM', body: 'Words.', fromClaude: false }).expect(403);
  });

  it('sends nothing for a question no guide covers, counts its topic only, and never counts it as a question', async () => {
    await writeGuides(); await turnOn(200);
    for (const question of ['how do I order a new laptop charger?', 'как поменять монитор?', 'where is the fuel card policy?'])
      expect((await ask('manager', { question }).expect(200)).body).toEqual({ outcome: 'NO_GUIDE', usedToday: 0, daily: 10 });
    expect(claudeAsked).toEqual([]);
    expect(await staffUsed()).toEqual({ used: 0, failed: 0 });
    expect(await db.query(`SELECT count(*)::integer AS n FROM co_driver_uses`)).toEqual([{ n: 0 }]);
    // IT sees what to write next as counts per topic, never the words or who asked.
    const gaps = (await agents.it.get('/api/it/guides').set(headers).expect(200)).body.staffGaps;
    expect(gaps).toEqual([{ topic: 'DEVICE', label: 'Computer or phone', count: 2 }, { topic: 'OTHER', label: 'Something else', count: 1 }]);
    expect(JSON.stringify(await db.query(`SELECT * FROM co_driver_staff_gaps`))).not.toMatch(/charger|монитор|fuel/);
  });

  it('answers only from the matching guides, masked, with no record, role or page, and never a cost', async () => {
    await writeGuides(); await turnOn(200);
    const history = [{ question: 'I am Fictional Lindqvist, does Okafor know?', answer: 'From IT’s guide “Sign in to DAT”: Open dat.com.' }];
    const body = (await ask('manager', { question: 'Lindqvist here: how do I reset my Google password? write me at lindqvist@example.test', history }).expect(200)).body;
    // Their own sign-in email is masked as a whole value, wherever it is written.
    expect(claudeAsked[0]).not.toContain('staffcodriver.manager@example.test');
    expect(body).toEqual({ outcome: 'ANSWERED', useId: expect.any(String), answer: { guide: 'Reset my Google password', text: ANSWER.answer, steps: ANSWER.steps }, usedToday: 1, daily: 10 });
    const [sent] = claudeAsked;
    // Their own name is [the person], other staff are [name], the email is masked; the earlier turn goes too.
    expect(sent).toContain('Question: [the person] here: how do I reset my Google password? write me at [email]');
    expect(sent).toContain('They asked: I am [the person] [the person], does [name] know?');
    // IT's checked guides go as written: company text for everyone, so its steps read right in the answer.
    expect(sent).toContain(`Guides:\nGuide 1 “Reset my Google password”:\n${GUIDES[0].body}`);
    // Only guides that match go; who asks, their role and the page never do.
    expect(sent).not.toContain('Connect Telegram to the workspace');
    expect(sent).not.toMatch(/Lindqvist|Okafor|DISPATCHER|manager|Dispatch/i);
    expect(claudeSystems[0]).toContain('Answer only from the IT guides below');
    expect(await staffUsed()).toEqual({ used: 1, failed: 0 });
    expect((await db.query(`SELECT kind, page, outcome, cost::float FROM co_driver_uses`))).toEqual([{ kind: 'STAFF', page: 'NONE', outcome: 'ANSWERED', cost: 0.022 }]);
    // Russian finds the RingCentral guide by its topic.
    claudeAsked.length = 0;
    await ask('safety', { question: 'как настроить RingCentral на новом телефоне?' }).expect(200);
    expect(claudeAsked[0]).toContain('Guide 1 “RingCentral on my phone”');
    // An extension after "ext", a phone, an @username and their own email written in a question never go as written.
    claudeAsked.length = 0;
    await ask('safety', { question: 'RingCentral on my phone: ext 318 rings, 555-0142 doesn’t, ask @fict_user or staffcodriver.safety@example.test' }).expect(200);
    expect(claudeAsked[0]).not.toMatch(/318|0142|@fict_user|staffcodriver\.safety/);
    // Useful on your own answer; Not useful with one of the three staff reasons, never a note; someone else's is not found.
    await agents.manager.post(`/api/co-driver/staff/uses/${body.useId}/useful`).set(headers).send({ useful: false, reason: 'WRONG' }).expect(200);
    await agents.manager.post(`/api/co-driver/staff/uses/${body.useId}/useful`).set(headers).send({ useful: false, reason: 'UNSAFE' }).expect(400);
    await agents.manager.post(`/api/co-driver/staff/uses/${body.useId}/useful`).set(headers).send({ useful: false, note: 'Wrong guide' }).expect(400);
    await agents.safety.post(`/api/co-driver/staff/uses/${body.useId}/useful`).set(headers).send({ useful: true }).expect(404);
  });

  it('counts a question the guides don’t cover, and a failed one, without showing an answer', async () => {
    await writeGuides(); await turnOn(200);
    claudeAnswer = { guide: 0, answer: '', steps: [] };
    expect((await ask('manager', { question: 'How do I share my Google password with a coworker?' }).expect(200)).body).toMatchObject({ outcome: 'NOT_COVERED', usedToday: 1 });
    // A guide number that wasn't sent is read as none: an answer only ever shows under a guide that went.
    claudeAnswer = { guide: 7, answer: 'Made up.', steps: ['Made up.'] };
    expect((await ask('manager', { question: 'How do I reset my Google password?' }).expect(200)).body).toMatchObject({ outcome: 'NOT_COVERED', usedToday: 2 });
    claudeAnswer = 500;
    expect((await ask('manager', { question: 'How do I reset my Google password?' }).expect(200)).body).toMatchObject({ outcome: 'ERROR', usedToday: 3 });
    expect(await staffUsed()).toEqual({ used: 3, failed: 1 });
    expect((await db.query(`SELECT outcome FROM co_driver_uses ORDER BY "createdAt"`)).map((row: { outcome: string }) => row.outcome)).toEqual(['UNCOVERED', 'UNCOVERED', 'ERROR']);
  });

  it('gives a question back when Stop closes it before Claude answered', async () => {
    await writeGuides(); await turnOn();
    claudeWait = 1500;
    await expect(agents.manager.post('/api/co-driver/staff/ask').set(headers).send({ question: 'How do I reset my Google password?', history: [] }).timeout(300)).rejects.toThrow();
    for (let waited = 0; waited < 5000 && !(await db.query(`SELECT 1 FROM co_driver_uses WHERE outcome IS NOT NULL`)).length; waited += 100) await new Promise(resolve => setTimeout(resolve, 100));
    expect(await db.query(`SELECT outcome FROM co_driver_uses`)).toEqual([{ outcome: 'STOPPED' }]);
    expect(await staffUsed()).toEqual({ used: 0, failed: 0 });
    expect((await agents.manager.get('/api/co-driver/staff').set(headers).expect(200)).body.usedToday).toBe(0);
  });

  it('refuses a password and the limits before anything is sent', async () => {
    await writeGuides(); await turnOn(200);
    expect((await ask('manager', { question: 'My Google password is Hunter22! and it fails' }).expect(400)).body.message).toContain('password or code');
    await ask('manager', { question: 'How do I reset my Google password?', history: [{ question: 'hi', answer: 'code: 448812' }] }).expect(400);
    await db.query(`UPDATE claude_settings SET "staffCoDriverDaily" = 1`);
    await ask('manager', { question: 'How do I reset my Google password?' }).expect(200);
    const daily = (await ask('manager', { question: 'How do I reset my Google password?' }).expect(409)).body;
    expect(daily).toMatchObject({ reason: 'DAILY', message: 'You’ve asked today’s 1. Send it to IT instead, or ask tomorrow.' });
    await db.query(`UPDATE claude_settings SET "staffCoDriverDaily" = 10, "staffCoDriverLimit" = 1`);
    expect((await ask('safety', { question: 'How do I reset my Google password?' }).expect(409)).body).toMatchObject({ reason: 'MONTH' });
    expect(claudeAsked).toHaveLength(1);
    expect(await staffUsed()).toEqual({ used: 1, failed: 0 });
  });

  it('sends a question to IT as the person’s own request: private chat with Telegram, the answer as their own words, once per key', async () => {
    await writeGuides(); await turnOn(200);
    const key = randomUUID();
    const first = (await send('manager', { key, question: 'How do I reset my Google password?', answer: 'From IT’s guide “Reset my Google password”: press Forgot password.' }).expect(200)).body;
    expect(first).toEqual({ number: expect.stringMatching(/^H-\d{4}$/), at: expect.any(String), telegram: false, already: false });
    const [ticket] = await db.query(`SELECT id, status, source, "chatKind", quiet, "askerUserId", "matchedBy", "dueAt" IS NOT NULL AS due, "requestKey" FROM help_tickets`);
    expect(ticket).toMatchObject({ status: 'WAITING_IT', source: 'CODRIVER', chatKind: 'NONE', quiet: true, askerUserId: users.manager.id, matchedBy: 'STAFF', due: true, requestKey: key });
    expect(await db.query(`SELECT author, "userId", text FROM help_messages WHERE "ticketId" = $1 ORDER BY "createdAt"`, [ticket.id])).toEqual([
      { author: 'ASKER', userId: null, text: 'How do I reset my Google password?' },
      { author: 'ASKER', userId: null, text: 'From my Co-driver chat: From IT’s guide “Reset my Google password”: press Forgot password.' }]);
    // The same answer sent again finds the request already made; another person's key is refused.
    expect((await send('manager', { key, question: 'How do I reset my Google password?' }).expect(200)).body).toEqual({ ...first, already: true });
    await send('safety', { key, question: 'How do I reset my Google password?' }).expect(409);
    expect(await db.query(`SELECT count(*)::integer AS n FROM help_tickets`)).toEqual([{ n: 1 }]);
    // Two presses at once with one key make one request, and both say which.
    const twice = randomUUID();
    const [a, b] = await Promise.all([send('manager', { key: twice, question: 'How do I set up email on my phone?' }), send('manager', { key: twice, question: 'How do I set up email on my phone?' })]);
    expect([a.status, b.status]).toEqual([200, 200]);
    expect(a.body.number).toBe(b.body.number);
    expect(await db.query(`SELECT count(*)::integer AS n FROM help_tickets`)).toEqual([{ n: 2 }]);
    await db.query(`DELETE FROM help_tickets WHERE "requestKey" = $1`, [twice]);
    // IT reads it as any request.
    expect((await agents.it.get(`/api/it/help/${ticket.id}`).set(headers).expect(200)).body.ticket).toMatchObject({ source: 'CODRIVER', chatKind: 'NONE', staffEmail: 'staffcodriver.manager@example.test' });
    // With Telegram linked it is their private chat with the help bot, so IT's replies go there.
    await db.query(`INSERT INTO staff_telegram_links ("userId", "chatId") VALUES ($1, '7700123')`, [users.safety.id]);
    expect((await send('safety', { question: 'How do I set up RingCentral on my phone?' }).expect(200)).body.telegram).toBe(true);
    expect(await db.query(`SELECT "chatKind", "chatId", "privateChatId", "askerTelegramId"::text AS asker, quiet FROM help_tickets WHERE "askerUserId" = $1`, [users.safety.id]))
      .toEqual([{ chatKind: 'PRIVATE', chatId: '7700123', privateChatId: '7700123', asker: '7700123', quiet: false }]);
    // A password is never sent to IT this way either, and nothing is made.
    await send('manager', { question: 'My password is Hunter22!' }).expect(400);
    expect(await db.query(`SELECT count(*)::integer AS n FROM help_tickets`)).toEqual([{ n: 2 }]);
    expect(claudeAsked).toEqual([]);
  });

  it('keeps its own settings: administrators only, with a version', async () => {
    const settings = (await agents.admin.get('/api/claude-settings').set(headers).expect(200)).body.staffCoDriver;
    expect(settings).toMatchObject({ on: false, limit: 200, daily: 10, version: 1, checkedGuides: 0, needed: 5, used: 0 });
    // Limits change while off; an old version is refused; IT can't change it.
    await agents.admin.patch('/api/claude-settings/staff-co-driver').set(headers).send({ version: 1, on: false, limit: 150, daily: 5 }).expect(200);
    await agents.admin.patch('/api/claude-settings/staff-co-driver').set(headers).send({ version: 1, on: false, limit: 150, daily: 5 }).expect(409);
    await agents.it.patch('/api/claude-settings/staff-co-driver').set(headers).send({ version: 2, on: false, limit: 150, daily: 5 }).expect(403);
    expect((await agents.admin.get('/api/claude-settings').set(headers).expect(200)).body.staffCoDriver).toMatchObject({ limit: 150, daily: 5, version: 2 });
  });

  it('refuses the slice 6 rollback once Co-driver for staff was set up or used', async () => {
    const latest = await latestApplied(db), names = migrationNames(db), previous = names[names.indexOf('StaffCoDriver1793880000000') - 1];
    try {
      await writeGuides(1);
      await expect(undoTo(db, previous)).rejects.toThrow('Co-driver for staff was set up or used');
      await db.query(`DELETE FROM it_guides`);
      await db.query(`INSERT INTO co_driver_staff_gaps (month, topic, count) VALUES ('2026-12-01', 'OTHER', 1)`);
      await expect(undoTo(db, previous)).rejects.toThrow('Co-driver for staff was set up or used');
      await db.query(`DELETE FROM co_driver_staff_gaps`);
      await undoTo(db, previous);
      expect(await latestApplied(db)).toBe(previous);
    } finally { await db.runMigrations(); expect(await latestApplied(db)).toBe(latest); }
  });
});
