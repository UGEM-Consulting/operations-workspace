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
import { EmailService } from '../src/modules/email/email.service';
import { TelegramClient } from '../src/modules/updates/telegram.client';
import { completeMfa, enrolForTest } from './mfa-helpers';
import { latestApplied, migrationNames, undoTo } from './migrations';
import { contract, count, expectRefusalKeeps, expectRefusalSpendsNothing, expectStaleVersion } from './contracts';
import { clearTables } from './clear-tables';
type Agent = ReturnType<typeof request.agent>;
type Key = 'admin' | 'it' | 'gm' | 'manager';
const integration = process.env.TEST_DATABASE_URL ? describe : describe.skip;
// Surnames that are no English word, so masking them never touches the rest of a sentence.
const SURNAME: Record<Key, string> = { admin: 'Okafor', it: 'Vance', gm: 'Brandt', manager: 'Lindqvist' };
const LOCKED = { answer: '', causes: [{ text: 'Their RingCentral sign-in is locked after too many tries.', sure: 'MOST_LIKELY' }], steps: ['RingCentral Admin › Users › the user › Security: Unlock.'], look: ['RingCentral Admin › Users'], similar: ['A', 'Z'] };
/** A tiny JPEG with an EXIF block (stripped before Claude sees it): SOI, APP1, SOF0 (2 x 2), SOS, two bytes of data, EOI. */
const jpeg = (marker: string) => Buffer.concat([Buffer.from([0xff, 0xd8, 0xff, 0xe1, 0x00, 0x82]), Buffer.from('Exif\0\0' + marker.padEnd(122, '.')),
  Buffer.from([0xff, 0xc0, 0x00, 0x0b, 0x08, 0x00, 0x02, 0x00, 0x02, 0x01, 0x01, 0x11, 0x00, 0xff, 0xda, 0x00, 0x08, 0x01, 0x01, 0x00, 0x00, 0x3f, 0x00, 0x12, 0x34, 0xff, 0xd9])]);
const HOW_TO = { answer: 'From our checked guide: remove them from the seat.', causes: [], steps: ['DAT › Users › the person › Remove from seat.'], look: [], similar: [] };

// Section 76 slice 2: the Co-driver chat. Claude is a local fake that records exactly what it was sent; every person is fictional.
integration('Co-driver (disposable PostgreSQL)', () => {
  let app: INestApplication, db: DataSource, closeSessions: () => Promise<void>, claude: Server;
  let env: ReturnType<typeof validateEnvironment>, headers: Record<string, string>;
  let claudeAnswer: object | number = LOCKED, beforeAnswer: (() => Promise<void>) | null = null;
  /** What the fake says each answer used: 5,000 tokens in and 1,000 out cost $0.04 at Opus 5.5's prices; null sends no usage (the estimate is kept then). */
  let claudeUsage: object | null = { input_tokens: 5000, output_tokens: 1000 }, claudeStop = 'end_turn';
  /** Section 81 slice 1: holds a streamed answer after its first `at` characters until released (to press Stop mid-answer). */
  let claudeHold: { at: number; reached: () => void; released: Promise<void> } | null = null;
  const claudeAsked: string[] = [];
  /** Section 81 slice 3: the effort each question was sent at. */
  const claudeEfforts: string[] = [];
  /** Slice 3: what came before the words, as the fake received it: each label and image (decoded). */
  const claudePictures: (string | Buffer)[][] = [];
  const password = randomBytes(24).toString('base64url');
  const users: Record<Key, User> = {} as never, agents: Record<Key, Agent> = {} as never;
  const email = { enabled: false, staffCodesEnabled: false, onModuleInit: () => undefined, onApplicationShutdown: async () => undefined,
    sendVerificationCode: async () => true, sendStatusUpdate: async () => true as const, runInBackground: () => undefined };
  const reset = async () => {
    await db.query('DELETE FROM co_driver_uses');
    await db.query(`DELETE FROM teams WHERE "nameKey" = 'stage red'`);
    await db.query(`DELETE FROM it_removal_activity WHERE "requestId" IN (SELECT id FROM it_removal_requests WHERE "memberId" IN (SELECT id FROM dispatch_members WHERE "lastName" = 'Quartzfield'))`);
    await db.query(`DELETE FROM it_removal_tasks WHERE "requestId" IN (SELECT id FROM it_removal_requests WHERE "memberId" IN (SELECT id FROM dispatch_members WHERE "lastName" = 'Quartzfield'))`);
    await db.query(`DELETE FROM it_removal_requests WHERE "memberId" IN (SELECT id FROM dispatch_members WHERE "lastName" = 'Quartzfield')`);
    await db.query(`DELETE FROM it_onboarding_tasks WHERE "requestId" IN (SELECT id FROM it_onboarding_requests WHERE "memberId" IN (SELECT id FROM dispatch_members WHERE "lastName" = 'Quartzfield'))`);
    await db.query(`DELETE FROM it_onboarding_requests WHERE "memberId" IN (SELECT id FROM dispatch_members WHERE "lastName" = 'Quartzfield')`);
    await db.query(`DELETE FROM dispatch_members WHERE "lastName" = 'Quartzfield'`);
    await db.query(`DELETE FROM mcs WHERE "nameKey" = 'co-driver test freight'`);
    await db.query('DELETE FROM it_guides');
    await db.query(`UPDATE claude_usage SET "coDriver" = 0, "coDriverFailed" = 0`);
    await db.query(`UPDATE claude_settings SET "coDriverOn" = false, "coDriverImages" = false, "coDriverLimit" = 300, "coDriverDaily" = 40, "coDriverVersion" = 1`);
  };
  const turnOn = () => db.query(`UPDATE claude_settings SET "coDriverOn" = true`);
  const used = async () => (await db.query(`SELECT COALESCE(sum("coDriver"), 0)::integer AS used, COALESCE(sum("coDriverFailed"), 0)::integer AS failed FROM claude_usage`))[0];
  const ask = (key: Key, body: object) => agents[key].post('/api/co-driver/ask').set(headers).send({ history: [], ...body });
  /** A RingCentral ticket from the manager (a staff asker), with a hidden password, an IT note naming them, and one closed ticket like it. */
  async function tickets() {
    const [open] = await db.query(`INSERT INTO help_tickets (status, kind, "chatId", "chatKind", "askerTelegramId", "askerUserId", "askerName", "askerUsername", "matchedBy", source, "createdAt")
      VALUES ('WAITING_IT', 'RINGCENTRAL', '-100', 'TEAM', 901, $1, 'Jordan Lee', 'jordanlee', 'STAFF', 'GROUP', now() - interval '25 minutes') RETURNING id, number`, [users.manager.id]);
    await db.query(`INSERT INTO help_messages ("ticketId", author, text, "createdAt") VALUES ($1, 'ASKER', 'jordan here: rc app says too many attempts, cc @bakyt_k and Nurlan, write to jordan.lee@example.test or 555-0142 0199', now() - interval '25 minutes')`, [open.id]);
    await db.query(`INSERT INTO help_messages ("ticketId", author, hidden, "createdAt") VALUES ($1, 'ASKER', 'PASSWORD', now() - interval '24 minutes')`, [open.id]);
    await db.query(`INSERT INTO help_messages ("ticketId", author, "userId", text, "createdAt") VALUES ($1, 'NOTE', $2, 'Called Jordan and Okafor at 9:30, confirmed it was them. Riley had it too.', now() - interval '20 minutes')`, [open.id, users.it.id]);
    // The bot's own line names the team a message came from: a team name is never sent.
    const [mc] = await db.query(`INSERT INTO mcs (name, "nameKey") VALUES ('Co-driver Test Freight', 'co-driver test freight') RETURNING id`);
    await db.query(`INSERT INTO teams (name, "nameKey", "mcId") VALUES ('Stage Red', 'stage red', $1)`, [mc.id]);
    await db.query(`INSERT INTO help_messages ("ticketId", author, text, "createdAt") VALUES ($1, 'BOT', 'Created by IT from a message in Stage Red (team group).', now() - interval '19 minutes')`, [open.id]);
    const [done] = await db.query(`INSERT INTO help_tickets (status, "closedHow", "closedAt", kind, "chatId", "chatKind", "askerTelegramId", "askerName", "matchedBy", source)
      VALUES ('DONE', 'FIXED', now() - interval '3 days', 'RINGCENTRAL', '-100', 'TEAM', 902, 'Riley Shaw', 'NONE', 'GROUP') RETURNING id, number`);
    await db.query(`INSERT INTO help_messages ("ticketId", author, text) VALUES ($1, 'ASKER', 'riley: ringcentral says too many attempts'), ($1, 'IT', 'Unlocked it in Admin, Riley.')`, [done.id]);
    // A dispatcher with no sign-in, named in the ticket: masked like staff.
    await db.query(`INSERT INTO help_tickets (status, "closedHow", "closedAt", kind, "chatId", "chatKind", "askerTelegramId", "askerName", "matchedBy", source)
      VALUES ('CLOSED', 'NOTHING', now() - interval '200 days', 'OTHER', '-100', 'TEAM', 903, 'Nurlan Asanov', 'NONE', 'GROUP')`);
    return { open, done };
  }

  beforeAll(async () => {
    claude = createServer((req, res) => { let body = ''; req.on('data', chunk => { body += chunk; }); req.on('end', () => void (async () => {
      const input = JSON.parse(body || '{}');
      const content = input.messages?.[0]?.content ?? '';
      const blocks: { type: string; text?: string; source?: { media_type: string; data: string } }[] = Array.isArray(content) ? content : [];
      claudeAsked.push(Array.isArray(content) ? String(blocks.at(-1)?.text ?? '') : String(content));
      claudeEfforts.push(String(input.output_config?.effort ?? ''));
      claudePictures.push(blocks.slice(0, -1).map(block => block.type === 'image' ? Buffer.from(block.source!.data, 'base64') : String(block.text)));
      if (beforeAnswer) await beforeAnswer();
      if (res.destroyed) return;
      // Section 81 slice 1: a streamed question gets server-sent events, its answer written 24 characters at a time. With claudeHold set,
      // it writes the first `at` characters, says so, and waits (for a Stop) before the rest.
      if (input.stream === true && typeof claudeAnswer !== 'number') {
        const text = JSON.stringify(claudeAnswer), event = (data: object) => res.write(`event: ${(data as { type: string }).type}\ndata: ${JSON.stringify(data)}\n\n`);
        res.writeHead(200, { 'content-type': 'text/event-stream' });
        event({ type: 'message_start', message: { id: 'msg_fake', type: 'message', role: 'assistant', model: input.model, content: [], stop_reason: null, stop_sequence: null, usage: { input_tokens: 5000, output_tokens: 1 } } });
        event({ type: 'content_block_start', index: 0, content_block: { type: 'text', text: '' } });
        for (let at = 0; at < text.length; at += 24) {
          if (claudeHold && at >= claudeHold.at) { claudeHold.reached(); await claudeHold.released; if (res.destroyed) return; }
          event({ type: 'content_block_delta', index: 0, delta: { type: 'text_delta', text: text.slice(at, at + 24) } });
        }
        event({ type: 'content_block_stop', index: 0 });
        event({ type: 'message_delta', delta: { stop_reason: claudeStop, stop_sequence: null }, usage: { output_tokens: 1000 } });
        event({ type: 'message_stop' });
        res.end();
        return;
      }
      res.writeHead(typeof claudeAnswer === 'number' ? claudeAnswer : 200, { 'content-type': 'application/json' });
      res.end(JSON.stringify(typeof claudeAnswer === 'number' ? { type: 'error', error: { type: 'api_error', message: 'fake' } }
        : { id: 'msg_fake', type: 'message', role: 'assistant', model: input.model, content: [{ type: 'text', text: JSON.stringify(claudeAnswer) }], stop_reason: claudeStop, stop_sequence: null, ...(claudeUsage ? { usage: claudeUsage } : {}) }));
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
    claudeAsked.length = 0; claudeEfforts.length = 0; claudePictures.length = 0; claudeAnswer = LOCKED; beforeAnswer = null; claudeUsage = { input_tokens: 5000, output_tokens: 1000 }; claudeStop = 'end_turn'; claudeHold = null;
    jest.restoreAllMocks();
    await clearTables(db, 'TRUNCATE users, staff_sessions, login_attempts, help_tickets CASCADE');
    await reset();
    // Section 81 slice 3: Quick again for each test (not in reset, which also runs while a rollback test has walked the schema back).
    await db.query(`UPDATE claude_settings SET "coDriverEffort" = 'LOW', "coDriverReplies" = false`);
    // A Google read another suite left behind would change the account states line ("not checked here").
    await db.query(`DELETE FROM google_directory_users`);
    const passwordHash = await hashPassword(password);
    for (const [key, role] of [['admin', Role.SYSTEM_ADMIN], ['it', Role.IT_SPECIALIST], ['gm', Role.GENERAL_MANAGER], ['manager', Role.DISPATCHER_MANAGER]] as const) {
      users[key] = await db.getRepository(User).save({ firstName: 'Fictional', lastName: SURNAME[key], email: `codriver.${key}@example.test`, role, status: UserStatus.ACTIVE, passwordHash });
      agents[key] = request.agent(app.getHttpServer());
      const secret = key === 'admin' || key === 'gm' ? await enrolForTest(db, env.MFA_ENCRYPTION_KEY!, users[key].id) : null;
      await agents[key].post('/api/auth/login').set(headers).send({ email: users[key].email, password }).expect(200);
      if (secret) expect((await completeMfa(agents[key], headers, db, users[key].id, secret)).status).toBe(200);
    }
  });
  afterAll(async () => {
    if (closeSessions) await closeSessions(); if (app) await app.close();
    // Leaves nothing behind that would stop the migrations' rollback in other suites.
    if (db?.isInitialized) { await clearTables(db, 'TRUNCATE users, staff_sessions, login_attempts, help_tickets CASCADE'); await reset(); /* Any month's usage row stops the Claude migration's rollback in later suites (retire-demo-database). */ await db.query('DELETE FROM claude_usage'); await db.destroy(); }
    await new Promise<void>(resolve => claude.close(() => resolve()));
  });

  it('shows only to IT and everyday administrators while it is on; everyone else is refused', async () => {
    expect((await agents.it.get('/api/auth/me').set(headers).expect(200)).body.coDriver).toBe(false);
    await agents.it.get('/api/co-driver').set(headers).expect(409);
    await ask('it', { question: 'How do I free a DAT seat?' }).expect(409);
    expect(claudeAsked).toEqual([]);
    await turnOn();
    expect((await agents.it.get('/api/auth/me').set(headers).expect(200)).body.coDriver).toBe(true);
    expect((await agents.admin.get('/api/auth/me').set(headers).expect(200)).body.coDriver).toBe(true);
    expect((await agents.gm.get('/api/auth/me').set(headers).expect(200)).body.coDriver).toBe(false);
    expect((await agents.it.get('/api/co-driver').set(headers).expect(200)).body).toMatchObject({ connected: true, usedToday: 0, daily: 40, monthFull: false, perConversation: 10, canSettings: false, ticket: null });
    await agents.gm.get('/api/co-driver').set(headers).expect(403);
    await agents.manager.get('/api/co-driver').set(headers).expect(403);
    await ask('gm', { question: 'Hello?' }).expect(403);
    // The emergency administrator has no Co-driver.
    await db.query('UPDATE users SET emergency = true WHERE id = $1', [users.admin.id]);
    try { await agents.admin.get('/api/co-driver').set(headers).expect(403); } finally { await db.query('UPDATE users SET emergency = false WHERE id = $1', [users.admin.id]); }
    expect(claudeAsked).toEqual([]);
  });

  it('answers a question with no page from the checked guides only, records the use, and takes Useful on your own answer', async () => {
    await turnOn();
    await db.query(`INSERT INTO it_guides (checklist, "stepKey", body, "checkedAt", "checkedBy") VALUES ('REMOVAL', 'BUSINESS_SOFTWARE', 'End the DAT seat. Ask Fictional Okafor.', now(), $1)`, [users.admin.id]);
    await db.query(`INSERT INTO it_guides (checklist, "stepKey", body) VALUES ('SETUP', 'RINGCENTRAL', 'An unchecked draft about DAT seats')`);
    claudeAnswer = HOW_TO;
    const answer = (await ask('it', { question: 'How do I free a DAT seat when someone leaves?' }).expect(200)).body;
    // The real cost, from the usage the API returned.
    expect(answer).toMatchObject({ outcome: 'ANSWERED', answer: HOW_TO, similar: [], changed: false, checkWho: false, usedToday: 1, daily: 40, cost: 0.04 });
    expect(answer.sent).toBe(claudeAsked[0]);
    expect(answer.sent).toContain('Our checked guide “Removal · Business software”: End the DAT seat. Ask [name] [name].');
    expect(answer.sent).not.toContain('unchecked draft');
    expect(answer.sent).toMatch(/Question: How do I free a DAT seat when someone leaves\?$/);
    expect(await db.query(`SELECT page, "ticketId", outcome, useful, cost::float AS cost FROM co_driver_uses`)).toEqual([{ page: 'NONE', ticketId: null, outcome: 'ANSWERED', useful: null, cost: 0.04 }]);
    expect(await used()).toEqual({ used: 1, failed: 0 });
    expect((await agents.it.post(`/api/co-driver/uses/${answer.useId}/useful`).set(headers).send({ useful: true }).expect(200)).body).toEqual({ useful: true, reason: null, note: null });
    await agents.admin.post(`/api/co-driver/uses/${answer.useId}/useful`).set(headers).send({ useful: false }).expect(404);
    expect((await agents.admin.get('/api/claude-settings').set(headers).expect(200)).body.coDriver).toMatchObject({ on: true, used: 1, failed: 0, useful: 1, notUseful: 0, cost: 0.04 });
    // The conversation's earlier turns go along, masked; the 11th question is refused before anything is sent.
    claudeAsked.length = 0;
    await ask('it', { question: 'And for Truckstop?', history: [{ question: 'Email codriver.gm@example.test?', answer: 'Ask Fictional Brandt.' }] }).expect(200);
    expect(claudeAsked[0]).toContain('Earlier question 1: Email [email]?\nYour earlier answer 1: Ask [name] [name].');
    // A password in an earlier turn is refused too.
    await ask('it', { question: 'And now?', history: [{ question: 'my password: Xy7!pq9Lm', answer: 'ok' }] }).expect(400);
    const full = Array.from({ length: 10 }, () => ({ question: 'q', answer: 'a' }));
    expect((await ask('it', { question: 'One more?', history: full }).expect(400)).body.message).toBe('Start a new conversation to ask more.');
  });

  it('reads the ticket on the page masked: senders as roles, names replaced, no hidden password, account states and similar closed tickets as letters', async () => {
    await turnOn();
    const { open, done } = await tickets();
    const state = (await agents.it.get(`/api/co-driver?ticketId=${open.id}`).set(headers).expect(200)).body;
    expect(state.ticket).toMatchObject({ id: open.id, number: `H-${String(open.number).padStart(4, '0')}`, about: 'RingCentral', closed: false });
    const answer = (await ask('it', { question: 'What might be wrong with Jordan?', ticketId: open.id }).expect(200)).body;
    const sent: string = answer.sent;
    expect(sent).toBe(claudeAsked[0]);
    expect(sent).toMatch(/^Ticket about: RingCentral · open 25 minutes · not urgent\nGroup: a team group\n/);
    expect(sent).toContain('The person who asked (');
    expect(sent).toContain('[the person] here: rc app says too many attempts, cc [name] and [name], write to [email] or');
    expect(sent).toContain('IT note (');
    expect(sent).toContain('Called [the person] and [name] at 9:30, confirmed it was them. [name] had it too.');
    expect(sent).toContain('The bot (');
    expect(sent).toContain('Created by IT from a message in [group] (team group).');
    expect(sent).toContain('Accounts of the person who asked: Google: not checked here');
    expect(sent).toContain('Similar closed tickets:\nA (');
    expect(sent).toContain('): [the person]: ringcentral says too many attempts · IT closed it: Fixed: Unlocked it in Admin, [the person].');
    expect(sent).toContain('Question: What might be wrong with [the person]?');
    expect(sent).not.toMatch(/Jordan|jordan|Riley|Fictional|Okafor|Nurlan|bakyt|riley|example\.test|0142|0199|Stage Red/);
    expect(sent.match(/The person who asked/g)).toHaveLength(1);
    // The workspace links only the letters it sent (Z is invented), and adds Check who it is first above an unlock.
    expect(answer).toMatchObject({ outcome: 'ANSWERED', checkWho: true, changed: false, similar: [{ id: done.id, number: `H-${String(done.number).padStart(4, '0')}` }] });
    expect(answer.similar).toHaveLength(1);
    expect(await db.query(`SELECT page, "ticketId" FROM co_driver_uses`)).toEqual([{ page: 'TICKET', ticketId: open.id }]);
    // A message arriving while Claude answers: the answer shows, saying the ticket changed.
    beforeAnswer = async () => { await db.query(`UPDATE help_tickets SET version = version + 1 WHERE id = $1`, [open.id]); };
    expect((await ask('it', { question: 'Steps to fix it', ticketId: open.id }).expect(200)).body.changed).toBe(true);
    await ask('it', { question: 'Anything?', ticketId: '00000000-0000-4000-8000-000000000000' }).expect(404);
  });

  it('hides drivers’, applicants’ and driver groups’ names in any status, in Cyrillic and with case endings too (AIC-1)', async () => {
    await turnOn();
    await clearTables(db, 'TRUNCATE drivers, dispatcher_applications, claim_chats CASCADE');
    await db.query(`INSERT INTO drivers ("firstName", "lastName", phone, "phoneKey", "driverType", status, "closedAt", "statusReason") VALUES ('Ruslan', 'Kadyrov', '202 555 0134', '2025550134', 'COMPANY', 'LEAD', NULL, NULL), ('Mark', 'Zholdoshev', '202 555 0135', '2025550135', 'COMPANY', 'REJECTED', now(), 'Fictional')`);
    await db.query(`INSERT INTO claim_chats ("chatId", title, enabled, purpose, "driverName", "truckNumber") VALUES ('-1012', 'Truck 415 · Bermet Osmonova', true, 'DRIVER', 'Bermet Osmonova', '415'),
      ('-1013', 'Truck 9 · no email since last week', true, 'DRIVER', 'no email since last week', '9')`); // a stranger can title a group with ordinary words
    const [invitation] = await db.query(`INSERT INTO invitations ("managerId", "tokenHash", "telegramRequired", "expiresAt") VALUES ($1, repeat('c', 64), false, now() + interval '7 days') RETURNING id`, [users.manager.id]);
    await db.query(`INSERT INTO dispatcher_applications ("invitationId", "assignedManagerId", status, fields, "applicantAccessUntil") VALUES ($1, $2, 'DRAFT', $3, now() + interval '7 days')`,
      [invitation.id, users.manager.id, JSON.stringify({ firstName: 'Aizada', lastName: 'Toktosunova', preferredAmericanFirstName: 'Tessaly', preferredAmericanLastName: 'Brookmire', telegram: 'https://t.me/aizada_t9', jobTitle: 'Dispatcher' })]);
    // Legal names kept apart from the name used: an added-by-hand record, a corrected detail and a driver's own application.
    const [byHand] = await db.query(`INSERT INTO dispatch_members ("firstName", "lastName", "joinedAt", "correctedDetails") VALUES ('Kyle', 'Brown', now(), $1) RETURNING id`, [JSON.stringify({ legalLastName: 'Sydykbaeva', telegram: 'sydyk_88x' })]);
    await db.query(`INSERT INTO existing_member_records ("memberId", "addedBy", "legalFirstName", "legalLastName", telegram) VALUES ($1, $2, 'Nurzhigit', 'Asanbekov', '@kylebee_77')`, [byHand.id, users.admin.id]);
    await db.query(`INSERT INTO driver_applications ("driverId", fields) SELECT id, $1 FROM drivers WHERE "firstName" = 'Mark'`, [JSON.stringify({ legalFirstName: 'Markus', legalMiddleName: 'Temirlan', legalLastName: 'Zholdoshev', otherNames: 'Kerimbaeva, None' })]);
    // Answers that aren't names, typed in the same boxes: their ordinary words stay readable everywhere.
    await db.query(`INSERT INTO driver_applications ("driverId", fields) SELECT id, $1 FROM drivers WHERE "firstName" = 'Ruslan'`, [JSON.stringify({ legalMiddleName: 'No middle name', otherNames: 'I HAVE NO OTHER NAMES' })]);
    const { open } = await tickets();
    await db.query(`INSERT INTO help_messages ("ticketId", author, text) VALUES ($1, 'ASKER', 'Nurzhigit Asanbekov, Sydykbaeva, kylebee_77, sydyk_88x, aizada_t9, Kerimbaeva and Markus Temirlan can’t open email. None of them now. I have no email since last week, no other name, ext 204')`, [open.id]);
    await db.query(`INSERT INTO help_messages ("ticketId", author, text) VALUES ($1, 'ASKER', 'driver Ruslan Kadyrov needs a new SIM, ruslan is on the road; Руслану Кадырову нужна сим-карта, у Айзады тоже. Mark it as urgent, please mark it')`, [open.id]);
    const sent: string = (await ask('it', { question: 'What do I do for Kadyrov, Zholdoshev, Бермет, Tessaly Brookmire and Toktosunova as a dispatcher?', ticketId: open.id }).expect(200)).body.sent;
    expect(sent).toBe(claudeAsked[0]);
    expect(sent).not.toMatch(/ruslan|kadyrov|zholdoshev|bermet|osmonova|aizada|toktosunova|tessaly|brookmire|руслан|кадыров|айзад|бермет|nurzhigit|asanbekov|sydykbaeva|markus|temirlan|kylebee|sydyk_|aizada_|kerimbaeva|204/i);
    expect(sent).toContain('None of them now. I have no email since last week, no other name, ext [number]');
    // What the question is about stays readable: an everyday word that is also a driver's name is hidden only when capitalised.
    expect(sent).toContain('driver [name] [name] needs a new SIM, [name] is on the road');
    expect(sent).toContain('please mark it');
    expect(sent).toContain('as a dispatcher?');
    await clearTables(db, 'TRUNCATE drivers, dispatcher_applications, invitations, claim_chats CASCADE');
  });

  it('reads the checked guide for the ticket’s kind of request first, never an unchecked one, and says it can save guides', async () => {
    await turnOn();
    const { open } = await tickets();
    expect((await agents.it.get(`/api/co-driver?ticketId=${open.id}`).set(headers).expect(200)).body).toMatchObject({ can: { guides: true }, ticket: { kind: 'RINGCENTRAL', about: 'RingCentral' } });
    await db.query(`INSERT INTO it_guides (checklist, "stepKey", body, "checkedAt", "checkedBy") VALUES ('HELP', 'RINGCENTRAL', 'Unlock in RingCentral Admin, then Sign in with Google.', now(), $1),
      ('SETUP', 'RINGCENTRAL', 'Create the user in the Dispatch site.', now(), $1)`, [users.admin.id]);
    await db.query(`INSERT INTO it_guides (checklist, "stepKey", body) VALUES ('HELP', 'EMAIL', 'An unchecked email guide')`);
    const sent: string = (await ask('it', { question: 'What might be wrong?', ticketId: open.id }).expect(200)).body.sent;
    const help = sent.indexOf('Our checked guide “Help requests · RingCentral”: Unlock in RingCentral Admin'), step = sent.indexOf('Our checked guide “Setup · RingCentral”');
    expect(help).toBeGreaterThan(-1);
    expect(sent.split('Unlock in RingCentral Admin').length).toBe(2);
    expect(step).toBeGreaterThan(help);
    expect(sent).not.toContain('unchecked email guide');
    // A question with no page never reads a kind's guide.
    const alone: string = (await ask('it', { question: 'How do I set up RingCentral on a phone?' }).expect(200)).body.sent;
    expect(alone).toContain('Create the user in the Dispatch site.');
    expect(alone).not.toContain('Unlock in RingCentral Admin');
  });

  it('keeps the question on a long ticket, masks Cyrillic spellings, ranks similar tickets by their words, and keeps the estimate without usage', async () => {
    await turnOn();
    const { open, done } = await tickets();
    // A newer closed ticket of the same kind about something else: by date it would come first, by its words it comes after.
    const [other] = await db.query(`INSERT INTO help_tickets (status, "closedHow", "closedAt", kind, "chatId", "chatKind", "askerTelegramId", "askerName", "matchedBy", source)
      VALUES ('DONE', 'FIXED', now() - interval '1 day', 'RINGCENTRAL', '-100', 'TEAM', 904, 'Quinby Hale', 'NONE', 'GROUP') RETURNING id`);
    await db.query(`INSERT INTO help_messages ("ticketId", author, text) VALUES ($1, 'ASKER', 'new headset for the desk phone please'), ($1, 'IT', 'Ordered one.')`, [other.id]);
    // Many long messages, then the asker's name in Cyrillic with a case ending: the oldest messages are left out, the newest kept.
    await db.query(`INSERT INTO help_messages ("ticketId", author, text, "createdAt") VALUES ($1, 'OTHER', 'Джордану не приходит код, Нурлан тоже ждёт', now() - interval '5 minutes')`, [open.id]);
    for (let i = 0; i < 8; i++) await db.query(`INSERT INTO help_messages ("ticketId", author, text, "createdAt") VALUES ($1, 'OTHER', $2, now() - interval '17 minutes' + make_interval(secs => $3))`,
      [open.id, `long log ${i} `.padEnd(4000, 'x'), i]);
    claudeAnswer = { ...LOCKED, similar: ['A', 'B'] };
    const history = Array.from({ length: 3 }, (_, i) => ({ question: `Earlier ${i}?`, answer: 'y'.repeat(8000) }));
    const answer = (await ask('it', { question: 'So what now for Jordan?', ticketId: open.id, history }).expect(200)).body;
    const sent: string = answer.sent;
    expect(sent).toBe(claudeAsked[0]);
    expect(sent.length).toBeLessThanOrEqual(30_000);
    expect(sent).toMatch(/\n\nQuestion: So what now for \[the person\]\?$/);
    expect(sent).toMatch(/^Ticket about: RingCentral · open 25 minutes · not urgent\nGroup: a team group\n\[\d+ earlier messages? left out\]\n/);
    expect(sent).toContain('[3 earlier questions and their answers left out]');
    expect(answer.read).toEqual(expect.arrayContaining(['not the 3 earliest questions of this conversation (too long)', expect.stringMatching(/^not the \d+ oldest messages? \(too long\)$/)]));
    expect(sent).toContain('long log 7');
    expect(sent).not.toMatch(/Джордан|Нурлан|Jordan/);
    // Ranked by words: the ticket about too many attempts is A, the newer one about a headset B.
    expect(sent).toMatch(/Similar closed tickets:\nA \([^)]+\): \[the person\]: ringcentral says too many attempts[^\n]*\nB \([^)]+\): new headset/);
    expect(answer.similar.map((row: { id: string }) => row.id)).toEqual([done.id, other.id]);
    expect(answer.cost).toBe(0.04);
    // No usage back from the API: the estimate is recorded, as before.
    claudeUsage = null;
    try {
      const plain = (await ask('it', { question: 'And the app?', ticketId: open.id }).expect(200)).body;
      expect(plain.cost).toBe(0.05);
      expect((await db.query(`SELECT cost::float AS cost FROM co_driver_uses WHERE id = $1`, [plain.useId]))[0].cost).toBe(0.05);
    } finally { claudeUsage = { input_tokens: 5000, output_tokens: 1000 }; }
    // An earlier turn naming someone in Cyrillic is masked too.
    claudeAsked.length = 0;
    await ask('it', { question: 'Again?', history: [{ question: 'Джордану писали?', answer: 'Да, Джордан ответил.' }] }).expect(200);
    expect(claudeAsked[0]).toContain('Earlier question 1: [name] писали?\nYour earlier answer 1: Да, [name] ответил.');
    // A refused answer was billed: its real cost is kept with the failure.
    claudeStop = 'refusal';
    const refused = (await ask('it', { question: 'Why?' }).expect(200)).body;
    expect(refused.outcome).toBe('REFUSED');
    expect((await db.query(`SELECT outcome, cost::float AS cost FROM co_driver_uses WHERE id = $1`, [refused.useId]))[0]).toEqual({ outcome: 'REFUSED', cost: 0.04 });
  });

  it('streams an answer part by part, keeps one stopped mid-answer as PARTIAL, takes reasons for Not useful and counts them for How Co-driver did', async () => {
    await turnOn();
    const lines = (text: string) => text.trim().split('\n').map(line => JSON.parse(line) as Record<string, unknown> & { type: string });
    const asText = (res: NodeJS.ReadableStream, done: (error: Error | null, body: string) => void) => { let data = ''; res.on('data', (chunk: Buffer) => { data += chunk.toString(); }); res.on('end', () => done(null, data)); };
    expect((await agents.it.get('/api/co-driver').set(headers).expect(200)).body.can).toMatchObject({ stream: true, reasons: true });
    // Streamed: start (the use and exactly what was sent), each complete part, then the whole answer as a plain question returns it.
    const streamed = await ask('it', { question: 'What might be wrong?', stream: true }).buffer(true).parse(asText as never).expect(200);
    expect(streamed.headers['content-type']).toMatch(/^application\/x-ndjson/);
    const events = lines(streamed.body as string);
    expect(events[0]).toMatchObject({ type: 'start', useId: expect.any(String), sent: claudeAsked[0] });
    const parts = events.filter(event => event.type === 'part');
    expect(parts.length).toBeGreaterThanOrEqual(2);
    expect(parts[0]).toMatchObject({ answer: { causes: [{ sure: 'MOST_LIKELY' }], steps: [] }, checkWho: false });
    // Check who it is first comes with the part whose step unlocks, not only with the finished answer.
    expect(parts.find(part => (part.answer as { steps: string[] }).steps.length)).toMatchObject({ checkWho: true });
    const done = events.at(-1)!;
    expect(done).toMatchObject({ type: 'done', outcome: 'ANSWERED', useId: events[0].useId, answer: LOCKED, sent: claudeAsked[0], cost: 0.04 });
    expect(await db.query(`SELECT outcome, cost::float AS cost FROM co_driver_uses WHERE id = $1`, [done.useId])).toEqual([{ outcome: 'ANSWERED', cost: 0.04 }]);
    // A refusal before anything is sent answers as usual, not as lines.
    expect((await ask('it', { question: 'tried password: Xy7!pq9Lm', stream: true }).expect(400)).body.message).toBe('This looks like a password. Remove it first; nothing was sent.');

    // Not useful: a reason on one tap, a note after, both kept and never sent; Useful clears them.
    const useful = (body: object) => agents.it.post(`/api/co-driver/uses/${done.useId as string}/useful`).set(headers).send(body);
    expect((await useful({ useful: false, reason: 'DIDNT_FIX' }).expect(200)).body).toEqual({ useful: false, reason: 'DIDNT_FIX', note: null });
    expect((await useful({ useful: false, note: 'Unlock didn’t help, the lock was on the phone app.' }).expect(200)).body).toEqual({ useful: false, reason: 'DIDNT_FIX', note: 'Unlock didn’t help, the lock was on the phone app.' });
    await useful({ useful: false, reason: 'MAYBE' }).expect(400);
    // An empty note removes it; the reason stays.
    expect((await useful({ useful: false, note: '' }).expect(200)).body).toEqual({ useful: false, reason: 'DIDNT_FIX', note: null });
    await useful({ useful: false, note: 'Unlock didn’t help, the lock was on the phone app.' }).expect(200);
    await useful({ useful: true, reason: 'WRONG' }).expect(400);
    expect((await useful({ useful: false, note: 'my password: Xy7!pq9Lm' }).expect(400)).body.message).toMatch(/password/);
    const results = (await agents.admin.get('/api/claude-settings/co-driver-results').set(headers).expect(200)).body;
    expect(results).toMatchObject({ questions: 1, partial: 0, useful: 0, notUseful: 1, reasons: { DIDNT_FIX: 1 }, notes: [{ page: 'No page', reason: 'DIDNT_FIX', note: 'Unlock didn’t help, the lock was on the phone app.' }] });
    expect(results.pages).toEqual(expect.arrayContaining([{ page: 'NONE', questions: 1, useful: 0, marked: 1 }]));
    await agents.it.get('/api/claude-settings/co-driver-results').set(headers).expect(403);
    expect((await useful({ useful: true }).expect(200)).body).toEqual({ useful: true, reason: null, note: null });
    expect(claudeAsked.join('\n')).not.toContain('phone app');

    // Stop after the first cause showed: PARTIAL, which counts as used (not given back, not failed).
    const before = await used();
    let reached!: () => void, release!: () => void;
    const held = new Promise<void>(resolve => { reached = resolve; });
    claudeHold = { at: JSON.stringify(LOCKED).indexOf('],"steps"') + 3, reached, released: new Promise<void>(resolve => { release = resolve; }) };
    const pending = ask('it', { question: 'And now?', stream: true });
    const finished = pending.then(() => undefined, () => undefined);
    try {
      await held;
      await new Promise(resolve => setTimeout(resolve, 400));
      pending.abort();
      await finished;
      let outcome: string | null = null;
      for (let i = 0; i < 50 && outcome !== 'PARTIAL'; i++) { await new Promise(resolve => setTimeout(resolve, 100)); outcome = (await db.query(`SELECT outcome FROM co_driver_uses ORDER BY "createdAt" DESC LIMIT 1`))[0]?.outcome ?? null; }
      expect(outcome).toBe('PARTIAL');
    } finally { release(); }
    expect(await used()).toEqual({ used: before.used + 1, failed: before.failed });
  });

  it('refuses before sending: a password, the daily and monthly limits; a failure counts, a Stop gives the use back', async () => {
    await turnOn();
    expect((await ask('it', { question: 'tried password: Xy7!pq9Lm still locked' }).expect(400)).body.message).toBe('This looks like a password. Remove it first; nothing was sent.');
    expect(claudeAsked).toEqual([]);
    // Claude fails: Couldn't answer, counted as a failed use.
    claudeAnswer = 500;
    expect((await ask('it', { question: 'Why is Google slow?' }).expect(200)).body).toMatchObject({ outcome: 'ERROR', usedToday: 1 });
    expect(await used()).toEqual({ used: 1, failed: 1 });
    // The person's day: 1 question.
    await db.query(`UPDATE claude_settings SET "coDriverDaily" = 1`);
    claudeAsked.length = 0; claudeAnswer = HOW_TO;
    expect((await ask('it', { question: 'Again?' }).expect(409)).body.message).toBe('You’ve asked today’s 1. It resets at midnight US Eastern. Nothing was sent.');
    // The month: 1 question, used already (another person is refused too).
    await db.query(`UPDATE claude_settings SET "coDriverDaily" = 40, "coDriverLimit" = 1`);
    expect((await ask('admin', { question: 'Again?' }).expect(409)).body.message).toBe('This month’s 1 Co-driver questions are used. Ask an administrator to raise the limit in Settings › Claude. Nothing was sent.');
    expect((await agents.admin.get('/api/co-driver').set(headers).expect(200)).body).toMatchObject({ monthFull: true, canSettings: true });
    expect(claudeAsked).toEqual([]);
    expect(await db.query(`SELECT outcome, count(*)::integer AS n FROM co_driver_uses GROUP BY outcome ORDER BY outcome`)).toEqual([{ outcome: 'ERROR', n: 1 }, { outcome: 'LIMIT', n: 2 }]);
    // Stop: the request closes before Claude answers, so the use comes back and the row says STOPPED.
    await db.query(`UPDATE claude_settings SET "coDriverLimit" = 300`);
    beforeAnswer = () => new Promise(resolve => setTimeout(resolve, 1500));
    await expect(ask('admin', { question: 'Slow one?' }).timeout(300)).rejects.toThrow();
    let stopped: { outcome: string }[] = [];
    for (let i = 0; i < 40 && !stopped.length; i++) { await new Promise(resolve => setTimeout(resolve, 100)); stopped = await db.query(`SELECT outcome FROM co_driver_uses WHERE outcome = 'STOPPED'`); }
    expect(stopped).toEqual([{ outcome: 'STOPPED' }]);
    expect(await used()).toEqual({ used: 1, failed: 1 });
  });

  it('saves an answer as an internal note marked as from the Co-driver, on the ticket’s current version only', async () => {
    await turnOn();
    const { open } = await tickets();
    const { useId } = (await ask('it', { question: 'What might be wrong?', ticketId: open.id }).expect(200)).body;
    claudeAsked.length = 0;
    const before = (await agents.it.get(`/api/it/help/${open.id}`).set(headers).expect(200)).body;
    const version = before.ticket.version;
    const note = (body: object) => ({ useId, ticketId: open.id, version, ...body });
    await agents.gm.post('/api/co-driver/note').set(headers).send(note({ text: 'Unlock in RingCentral Admin.' })).expect(403);
    // Only your own answer about this ticket: not another person's, not made up.
    await agents.admin.post('/api/co-driver/note').set(headers).send(note({ text: 'Unlock in RingCentral Admin.' })).expect(404);
    await agents.it.post('/api/co-driver/note').set(headers).send(note({ useId: '00000000-0000-4000-8000-000000000000', text: 'x' })).expect(404);
    await agents.it.post('/api/co-driver/note').set(headers).send(note({ version: version + 1, text: 'Unlock in RingCentral Admin.' })).expect(409);
    expect((await agents.it.post('/api/co-driver/note').set(headers).send(note({ text: '  Unlock in RingCentral Admin.  ' })).expect(200)).body).toEqual({ version: version + 1 });
    const after = (await agents.it.get(`/api/it/help/${open.id}`).set(headers).expect(200)).body;
    expect(after.messages.at(-1)).toMatchObject({ author: 'NOTE', text: 'Unlock in RingCentral Admin.', fromCoDriver: true, byName: 'Fictional Vance' });
    // With Co-driver off, nothing more is saved as from it.
    await db.query(`UPDATE claude_settings SET "coDriverOn" = false`);
    await agents.it.post('/api/co-driver/note').set(headers).send(note({ version: version + 1, text: 'Again' })).expect(409);
    // Nothing goes to Telegram and Claude isn't asked.
    expect(claudeAsked).toEqual([]);
  });

  // Versions, concurrency and refusals (review log check 2; helpers in contracts.ts).
  contract('Co-driver note: saving on an older version of the ticket is refused and adds nothing', async () => {
    await turnOn();
    const { open } = await tickets();
    const { useId } = (await ask('it', { question: 'What might be wrong?', ticketId: open.id }).expect(200)).body;
    const { version } = (await agents.it.get(`/api/it/help/${open.id}`).set(headers).expect(200)).body.ticket;
    await agents.it.post('/api/co-driver/note').set(headers).send({ useId, ticketId: open.id, version, text: 'First note.' }).expect(200);
    await expectStaleVersion(() => agents.it.post('/api/co-driver/note').set(headers).send({ useId, ticketId: open.id, version, text: 'From an older tab.' }),
      async () => [await db.query(`SELECT version, "updatedAt" FROM help_tickets WHERE id = $1`, [open.id]), await db.query(`SELECT author, text FROM help_messages WHERE "ticketId" = $1 ORDER BY "createdAt", id`, [open.id])]);
  });

  contract('Co-driver question: a refusal before sending asks Claude nothing and counts no use; a limit refusal keeps its own row', async () => {
    await turnOn();
    claudeAnswer = HOW_TO;
    const spent = { claudeCalls: async () => claudeAsked.length, usage: used };
    // A password in the question: refused before anything, not even a use row.
    await expectRefusalSpendsNothing(() => ask('it', { question: 'tried password: Xy7!pq9Lm still locked' }), 400, { ...spent, uses: () => count(db, 'SELECT count(*) FROM co_driver_uses') });
    // Another role: refused before anything.
    await expectRefusalSpendsNothing(() => ask('manager', { question: 'How do I free a DAT seat?' }), 403, { ...spent, uses: () => count(db, 'SELECT count(*) FROM co_driver_uses') });
    // The day's limit: Claude isn't asked and no use is counted, but the refusal is recorded as LIMIT (How Co-driver did counts it), committed with the 409.
    await db.query(`UPDATE claude_settings SET "coDriverDaily" = 1`);
    await ask('it', { question: 'How do I free a DAT seat?' }).expect(200);
    await expectRefusalSpendsNothing(() => ask('it', { question: 'Again?' }), 409, spent);
    await expectRefusalKeeps(() => ask('it', { question: 'And again?' }), 409, () => count(db, `SELECT count(*) FROM co_driver_uses WHERE outcome = 'LIMIT'`));
  });

  it('sends a ticked screenshot and a pasted picture only while Screenshots is on, never one next to a hidden password', async () => {
    const { open } = await tickets();
    // One screenshot sent before the hidden password (offered) and one 2 minutes after it (never offered).
    const [early] = await db.query(`INSERT INTO help_messages ("ticketId", author, "createdAt") VALUES ($1, 'ASKER', now() - interval '25 minutes') RETURNING id`, [open.id]);
    const [late] = await db.query(`INSERT INTO help_messages ("ticketId", author, "createdAt") VALUES ($1, 'ASKER', now() - interval '22 minutes') RETURNING id`, [open.id]);
    const [shown] = await db.query(`INSERT INTO help_files ("ticketId", "messageId", "fileId", "contentType", "byteSize") VALUES ($1, $2, 'tg-early', 'image/jpeg', 300) RETURNING id`, [open.id, early.id]);
    const [next] = await db.query(`INSERT INTO help_files ("ticketId", "messageId", "fileId", "contentType", "byteSize") VALUES ($1, $2, 'tg-late', 'image/jpeg', 300) RETURNING id`, [open.id, late.id]);
    const download = jest.spyOn(app.get(TelegramClient), 'downloadFile').mockImplementation(async fileId => jpeg(`telegram ${fileId}`));
    const pasted = jpeg('pasted').toString('base64');
    await turnOn();
    // Screenshots off: none listed, and a picture is refused before anything is sent or counted.
    expect((await agents.it.get(`/api/co-driver?ticketId=${open.id}`).set(headers).expect(200)).body).toMatchObject({ images: false, ticket: { screenshots: [] } });
    expect((await ask('it', { question: 'What is on it?', pasted }).expect(400)).body.message).toMatch(/Only a JPEG or PNG up to 5 MB, and only while Screenshots is on/);
    expect((await ask('it', { question: 'What is on it?', ticketId: open.id, screenshots: [shown.id] }).expect(400)).body.message).toMatch(/only while Screenshots is on/);
    await db.query(`UPDATE claude_settings SET "coDriverImages" = true`);
    const panel = (await agents.it.get(`/api/co-driver?ticketId=${open.id}`).set(headers).expect(200)).body;
    expect(panel.images).toBe(true);
    expect(panel.ticket.screenshots).toEqual([expect.objectContaining({ id: shown.id, offered: true, why: null }), expect.objectContaining({ id: next.id, offered: false, why: 'HIDDEN' })]);
    // Refused before sending: the one next to the hidden password, one with no ticket, a picture that isn't a JPEG.
    await ask('it', { question: 'What is on it?', ticketId: open.id, screenshots: [next.id] }).expect(400);
    await ask('it', { question: 'What is on it?', screenshots: [shown.id] }).expect(400);
    await ask('it', { question: 'What is on it?', pasted: Buffer.from('\x89PNG\r\n\x1a\n'.padEnd(200, 'x')).toString('base64') }).expect(400);
    expect(download).not.toHaveBeenCalled();
    // Telegram won't send it: nothing counts.
    download.mockRejectedValueOnce(new Error('telegram down'));
    expect((await ask('it', { question: 'What is on it?', ticketId: open.id, screenshots: [shown.id] }).expect(503)).body.message).toMatch(/Telegram didn’t send the screenshot/);
    expect(claudeAsked).toEqual([]);
    expect(await used()).toEqual({ used: 0, failed: 0 });

    const answer = (await ask('it', { question: 'What is on it?', ticketId: open.id, screenshots: [shown.id], pasted }).expect(200)).body;
    expect(download).toHaveBeenLastCalledWith('tg-early', expect.any(Number));
    // Claude gets each picture before the words, labelled, cleaned of its EXIF block.
    expect(claudePictures[0]).toHaveLength(4);
    expect(claudePictures[0][0]).toMatch(/^Screenshot 1 \(from the ticket, sent .+\):$/);
    expect(claudePictures[0][2]).toBe('Screenshot 2 (pasted by IT):');
    for (const image of [claudePictures[0][1], claudePictures[0][3]] as Buffer[]) { expect(image.subarray(0, 2)).toEqual(Buffer.from([0xff, 0xd8])); expect(image.includes('Exif')).toBe(false); }
    expect(answer.sent).toBe(claudeAsked[0]);
    expect(answer.sent).toMatch(/The person who asked \(.+\): \[screenshot 1\]/);
    expect(answer.sent).toMatch(/\[screenshot 1: from the ticket, sent .+, image, 1 KB\]\n\[screenshot 2: pasted by you, not kept, image, 1 KB\]$/);
    expect(answer.read).toEqual(expect.arrayContaining(['1 screenshot', 'the pasted picture (not kept)']));
    // Pictures are counted in the input tokens the API reports: the real cost, not $0.05 and $0.01 a picture.
    expect(answer.cost).toBe(0.04);
    expect(await db.query(`SELECT "screenshotsTicked", "screenshotsPasted", outcome FROM co_driver_uses WHERE id = $1`, [answer.useId])).toEqual([{ screenshotsTicked: 1, screenshotsPasted: 1, outcome: 'ANSWERED' }]);
    // A question with no picture sends words only.
    await ask('it', { question: 'And now?', ticketId: open.id }).expect(200);
    expect(claudePictures[1]).toEqual([]);
  });

  it('reads a removal step without naming the person, with the manager’s choice and other open tasks as kinds; saves a note in its activity', async () => {
    // Section 76 slice 4. Fictional people: Zebulon Quartzfield left; Odalys Quartzfield is being set up as a support.
    const [left] = await db.query(`INSERT INTO dispatch_members ("firstName","lastName",status,position,"joinedAt","leftAt") VALUES ('Zebulon','Quartzfield','LEFT','DISPATCHER',now(),now()) RETURNING id`);
    const [staying] = await db.query(`INSERT INTO dispatch_members ("firstName","lastName",status,position,"joinedAt") VALUES ('Odalys','Quartzfield','ACTIVE','SUPPORT',now()) RETURNING id`);
    const [removal] = await db.query(`INSERT INTO it_removal_requests ("memberId", "managerId", "createdBy", profile, "emailAfter", "emailAction", "dueOn") VALUES ($1, $2, $2, $3, 'SUSPEND', 'ARCHIVE', current_date) RETURNING id`,
      [left.id, users.admin.id, JSON.stringify({ displayName: 'Zebulon Quartzfield', companyEmail: 'zebulon.q@example.test', ringCentralNumber: '555-0142', mcName: 'Northwind', teamName: null, setUpAt: null })]);
    await db.query(`INSERT INTO it_removal_tasks ("requestId", key) VALUES ($1, 'GOOGLE_WORKSPACE')`, [removal.id]);
    await db.query(`INSERT INTO it_removal_tasks ("requestId", key, status, notes) VALUES ($1, 'RINGCENTRAL', 'BLOCKED', 'Zebulon still signed in on 555-0142 0199, ext 104 won''t free')`, [removal.id]);
    const [setup] = await db.query(`INSERT INTO it_onboarding_requests (purpose, "memberId", "managerId", "requestedBy", profile) VALUES ('SUPPORT', $1, $2, $2, $3) RETURNING id`,
      [staying.id, users.admin.id, JSON.stringify({ preferredAmericanFirstName: 'Odalys', preferredAmericanLastName: 'Quartzfield', proposedDisplayName: 'Odalys Quartzfield' })]);
    await db.query(`INSERT INTO it_onboarding_tasks ("requestId", key) VALUES ($1, 'RINGCENTRAL')`, [setup.id]);
    await turnOn();
    const panel = (await agents.it.get(`/api/co-driver?removalId=${removal.id}`).set(headers).expect(200)).body;
    expect(panel.step).toMatchObject({ kind: 'REMOVAL', id: removal.id, title: 'Removal', closed: false });
    expect(panel.step.steps.map((step: { key: string; status: string }) => `${step.key}:${step.status}`)).toEqual(['GOOGLE_WORKSPACE:PENDING', 'RINGCENTRAL:BLOCKED']);
    // One page at a time, and a step with its checklist.
    await ask('it', { question: 'Why?', ticketId: setup.id, removalId: removal.id, stepKey: 'RINGCENTRAL' }).expect(400);
    await ask('it', { question: 'Why?', removalId: removal.id }).expect(400);
    await ask('it', { question: 'Why?', removalId: removal.id, stepKey: 'SMS' }).expect(400);
    expect(claudeAsked).toEqual([]);

    const answer = (await ask('it', { question: 'Why won’t Zebulon’s extension free up?', removalId: removal.id, stepKey: 'RINGCENTRAL' }).expect(200)).body;
    const sent: string = answer.sent;
    expect(sent).toBe(claudeAsked[0]);
    expect(sent).toContain('Checklist: Removal (the accounts of someone who left)');
    expect(sent).toContain('Status: blocked');
    expect(sent).toMatch(/IT's notes on this step: \[the person\] still signed in on .+, ext \[number\] won't free/);
    expect(sent).toContain('The checklist’s other steps: Google Workspace (not started)'.replace('’', "'"));
    expect(sent).toMatch(/Other open IT tasks \(kinds only\): Setup · RingCentral 1 open/);
    expect(sent).toContain('Question: Why won’t [the person]’s extension free up?');
    for (const secret of ['Zebulon', 'Quartzfield', 'Odalys', '0142', '0199', '104', 'example.test', 'Northwind']) expect(sent).not.toContain(secret);
    expect(answer.read).toEqual(['the step', 'other open tasks as kinds']);
    // No Check who it is first on a checklist step: nobody is asking, and on a removal the person has left.
    expect(answer.checkWho).toBe(false);
    expect(await db.query(`SELECT page, "removalId", "stepKey", "ticketId" FROM co_driver_uses WHERE id = $1`, [answer.useId])).toEqual([{ page: 'STEP', removalId: removal.id, stepKey: 'RINGCENTRAL', ticketId: null }]);
    // The email step names the manager's choice.
    claudeAnswer = HOW_TO;
    const choice = (await ask('it', { question: 'How do I do this?', removalId: removal.id, stepKey: 'GOOGLE_WORKSPACE' }).expect(200)).body;
    expect(choice.sent).toContain("The manager's choice for it: Archive the account");

    // Save as a note on the step: only from your own answer about that step; kept in the removal's activity.
    await agents.admin.post('/api/co-driver/note').set(headers).send({ useId: answer.useId, removalId: removal.id, stepKey: 'RINGCENTRAL', text: 'Mine?' }).expect(404);
    await agents.it.post('/api/co-driver/note').set(headers).send({ useId: answer.useId, removalId: removal.id, stepKey: 'GOOGLE_WORKSPACE', text: 'Wrong step' }).expect(404);
    await agents.it.post('/api/co-driver/note').set(headers).send({ useId: answer.useId, removalId: removal.id, stepKey: 'RINGCENTRAL', text: 'Free ext 1042 in RingCentral Admin.' }).expect(200);
    expect(await db.query(`SELECT event, metadata FROM it_removal_activity WHERE "requestId" = $1`, [removal.id])).toEqual([{ event: 'CO_DRIVER_NOTE',
      metadata: { key: 'RINGCENTRAL', text: 'Free ext 1042 in RingCentral Admin.', checkedBy: `Fictional ${SURNAME.it}` } }]);
  });

  it('finds patterns in the last 7 days’ requests as numbered tickets without names, linking only the numbers it sent', async () => {
    const { open, done } = await tickets();
    await turnOn();
    expect((await agents.it.get('/api/co-driver?helpList=1').set(headers).expect(200)).body.helpList).toEqual({ requests: 3 });
    claudeAnswer = { answer: '', patterns: [{ title: 'RingCentral sign-in locked', sure: 'LIKELY', text: 'Two requests about too many attempts.', tickets: [1, 2, 99] },
      { title: 'Only one ticket', sure: 'POSSIBLE', text: 'Dropped: fewer than 2 real tickets.', tickets: [3, 77] }] };
    // With Screenshots on, a picture still can't go with patterns.
    await db.query(`UPDATE claude_settings SET "coDriverImages" = true`);
    expect((await ask('it', { question: 'Any patterns this week?', helpList: true, pasted: jpeg('pasted').toString('base64') }).expect(400)).body.message).toMatch(/can’t go with patterns/);
    // A request naming its asker in Cyrillic, sent as one of the requests, masked; a usage unlike the estimate's $0.04.
    await db.query(`UPDATE help_messages SET text = 'Джордану не приходит код: ' || text WHERE "ticketId" = $1 AND author = 'ASKER'`, [open.id]);
    claudeUsage = { input_tokens: 3000, output_tokens: 500 };
    const answer = (await ask('it', { question: 'Any patterns this week?', helpList: true }).expect(200)).body;
    expect(answer.sent).toBe(claudeAsked[0]);
    expect(answer.sent).toMatch(/^Help requests of the last 7 days, newest first \(3; now is .+ US Eastern\):\nTicket 1: /);
    expect(answer.sent).toContain('[the person] не приходит код');
    for (const secret of ['Jordan', 'jordanlee', 'Riley', 'Nurlan', 'Stage Red', '@bakyt_k', 'example.test', 'Джордан']) expect(answer.sent).not.toContain(secret);
    expect(answer.patterns).toHaveLength(1);
    // Ticket 99 was never sent: dropped. The two real ones link to tickets of the last 7 days.
    expect(answer.patterns[0]).toMatchObject({ title: 'RingCentral sign-in locked', sure: 'LIKELY' });
    const linked: { id: string; number: string }[] = answer.patterns[0].tickets;
    expect(linked).toHaveLength(2);
    const recent: { id: string }[] = await db.query(`SELECT id FROM help_tickets WHERE "createdAt" > now() - interval '7 days'`);
    for (const ticket of linked) { expect(recent.map(row => row.id)).toContain(ticket.id); expect(ticket.number).toMatch(/^H-\d{4}$/); }
    expect([open.id, done.id]).toEqual(expect.arrayContaining(linked.map(ticket => ticket.id).filter(id => id === open.id || id === done.id)));
    expect(answer.read).toEqual(['3 requests without names']);
    // 3,000 tokens in and 500 out: $0.022, not the $0.04 estimate.
    expect(answer.cost).toBe(0.022);
    expect(await db.query(`SELECT page FROM co_driver_uses WHERE id = $1`, [answer.useId])).toEqual([{ page: 'HELP_LIST' }]);
    // A patterns answer is never saved as a note.
    await agents.it.post('/api/co-driver/note').set(headers).send({ useId: answer.useId, ticketId: open.id, version: 1, text: 'x' }).expect(404);
  });

  it('thinks as Settings says, asks again more carefully as one more question, and counts the Thinking test on first answers only', async () => {
    await turnOn();
    const { open } = await tickets();
    expect((await agents.it.get('/api/co-driver').set(headers).expect(200)).body.can).toMatchObject({ careful: true });
    // Quick (as before), then Ask again, more carefully on the same ticket: Careful, whatever Thinking says, and one more question.
    await ask('it', { question: 'What might be wrong?', ticketId: open.id }).expect(200);
    const again = (await ask('it', { question: 'What might be wrong?', ticketId: open.id, again: true }).expect(200)).body;
    expect(claudeEfforts).toEqual(['low', 'medium']);
    expect(again.usedToday).toBe(2);
    // Thinking set to Careful by an administrator; an older page that leaves it out keeps it.
    const settings = (await agents.admin.get('/api/claude-settings').set(headers).expect(200)).body.coDriver;
    expect(settings).toMatchObject({ effort: 'LOW', thinking: true });
    await agents.it.patch('/api/claude-settings/co-driver').set(headers).send({ version: settings.version, on: true, images: false, limit: 300, daily: 40, effort: 'MEDIUM' }).expect(403);
    await agents.admin.patch('/api/claude-settings/co-driver').set(headers).send({ version: settings.version, on: true, images: false, limit: 300, daily: 40, effort: 'HIGH' }).expect(400);
    const { version } = (await agents.admin.patch('/api/claude-settings/co-driver').set(headers).send({ version: settings.version, on: true, images: false, limit: 300, daily: 40, effort: 'MEDIUM' }).expect(200)).body;
    await agents.admin.patch('/api/claude-settings/co-driver').set(headers).send({ version, on: true, images: false, limit: 300, daily: 40 }).expect(200);
    expect((await agents.admin.get('/api/claude-settings').set(headers).expect(200)).body.coDriver.effort).toBe('MEDIUM');
    // At Careful, asking again would ask the same way: not offered.
    expect((await agents.it.get('/api/co-driver').set(headers).expect(200)).body.can.careful).toBe(false);
    const careful = (await ask('it', { question: 'How do I unlock RingCentral?' }).expect(200)).body;
    expect(claudeEfforts.at(-1)).toBe('medium');
    await agents.it.post(`/api/co-driver/uses/${careful.useId}/useful`).set(headers).send({ useful: true }).expect(200);
    await agents.it.post(`/api/co-driver/uses/${again.useId}/useful`).set(headers).send({ useful: true }).expect(200);
    const thinking = (await agents.admin.get('/api/claude-settings/co-driver-results').set(headers).expect(200)).body.thinking;
    expect(thinking.map((row: { effort: string; again: boolean; questions: number; useful: number }) => [row.effort, row.again, row.questions, row.useful]))
      .toEqual([['LOW', false, 1, 0], ['MEDIUM', false, 1, 1], ['MEDIUM', true, 1, 1]]);
  });

  it('refuses the slice 3 rollback of section 81 once a question was asked carefully', async () => {
    const latest = await latestApplied(db), names = migrationNames(db), previous = names[names.indexOf('CoDriverEffort1793820000000') - 1];
    try {
      await turnOn();
      await ask('it', { question: 'How do I unlock RingCentral?', again: true }).expect(200);
      await expect(undoTo(db, previous)).rejects.toThrow('Co-driver was asked to think carefully');
      await db.query('DELETE FROM co_driver_uses');
      await undoTo(db, previous);
      expect(await latestApplied(db)).toBe(previous);
    } finally { await db.runMigrations(); expect(await latestApplied(db)).toBe(latest); }
  });

  it('sends 2-step and the last sign-in with the Google state, and when the read was taken, never the address (section 81 slice 4)', async () => {
    await turnOn();
    const { open } = await tickets();
    try {
      // A read from before slice 4 (no 2-step stored): the state alone, as before.
      await db.query(`INSERT INTO google_directory_users ("googleId", "primaryEmail", suspended, archived, "readAt") VALUES ('g-81-4', 'codriver.manager@example.test', true, false, '2026-12-18T11:00:00Z')`);
      expect((await ask('it', { question: 'Why can’t they get into email?', ticketId: open.id }).expect(200)).body.sent).toContain('Accounts of the person who asked: Google Suspended\n');
      // Read again: suspended, 2-step off, last signed in Dec 12 at 4:10 PM Eastern, read this morning at 6.
      await db.query(`UPDATE google_directory_users SET "twoStepOn" = false, "lastLoginAt" = '2026-12-12T21:10:00Z' WHERE "googleId" = 'g-81-4'`);
      const sent: string = (await ask('it', { question: 'Why can’t they get into email?', ticketId: open.id }).expect(200)).body.sent;
      expect(sent).toContain('Accounts of the person who asked: Google Suspended · 2-step off · last sign-in Dec 12, 4:10 PM (read Dec 18, 6:00 AM)');
      expect(sent).not.toContain('codriver.manager@example.test');
      // Never signed in, 2-step on.
      await db.query(`UPDATE google_directory_users SET "twoStepOn" = true, "lastLoginAt" = NULL, suspended = false WHERE "googleId" = 'g-81-4'`);
      expect((await ask('it', { question: 'Why can’t they get into email?', ticketId: open.id }).expect(200)).body.sent).toContain('Google Active · 2-step on · never signed in (read Dec 18, 6:00 AM)');
    } finally { await db.query(`DELETE FROM google_directory_users WHERE "googleId" = 'g-81-4'`); }
  });

  it('drafts a reply in the person’s language from the answer, their messages and IT’s notes, masked and put back, never sent (section 81 slice 5)', async () => {
    await turnOn();
    const { open, done } = await tickets();
    const reply = (body: object) => agents.it.post('/api/co-driver/reply').set(headers).send({ ticketId: open.id, answer: 'Unlock RingCentral for [the person], then ask them to sign in.', ...body });
    // Off to start: not offered, and refused.
    expect((await agents.it.get('/api/co-driver').set(headers).expect(200)).body.can).toMatchObject({ drafts: false });
    expect((await reply({}).expect(409)).body.message).toBe('Reply drafts are off. An administrator turns them on in Settings › Claude.');
    await db.query(`UPDATE claude_settings SET "coDriverReplies" = true`);
    expect((await agents.it.get('/api/co-driver').set(headers).expect(200)).body.can).toMatchObject({ drafts: true });
    // Claude keeps the marks it was given; the workspace puts them back here.
    claudeAnswer = { text: 'Hi, I’m checking RingCentral now. I’ll write to [email 1] when it works.' };
    const draft = (await reply({}).expect(200)).body;
    expect(draft).toMatchObject({ language: 'en', group: true, usedToday: 1 });
    expect(draft.draft).toBe('Hi, I’m checking RingCentral now. I’ll write to jordan.lee@example.test when it works.');
    const sent: string = draft.sent;
    expect(sent).toBe(claudeAsked.at(-1));
    expect(sent).toContain('Reply in: English\nWhere: a group chat, where others can read it\nThe person’s last messages:\nThe person who asked: ');
    expect(sent).toContain('[email 1]');
    expect(sent).toContain('IT note: Called');
    expect(sent).toContain('Co-driver’s answer to IT:\nUnlock RingCentral for [the person], then ask them to sign in.');
    for (const secret of ['jordan', 'lee@example.test', '555-0142', '0199', '@bakyt_k', 'nurlan', 'okafor', 'riley']) expect(sent.toLowerCase()).not.toContain(secret);
    // The answer comes from the page and is masked again: real values in it never reach Claude, and come back in the draft.
    claudeAnswer = { text: 'I’ll call [number 1] now.' };
    const fromPage = (await reply({ answer: 'Call Jordan Lee at 555-0142 or jordan.lee@example.test.' }).expect(200)).body;
    for (const secret of ['jordan', '555-0142', 'lee@example.test']) expect(claudeAsked.at(-1)!.toLowerCase()).not.toContain(secret);
    expect(fromPage.draft).toContain('555-0142');
    expect(fromPage.draft).not.toContain('[number');
    // Their last message in Russian (a declined name too): the draft is in Russian, and the name never goes.
    await db.query(`INSERT INTO help_messages ("ticketId", author, text) VALUES ($1, 'ASKER', 'Это Джордана, почта не работает')`, [open.id]);
    claudeAnswer = { text: 'Я сейчас проверяю.' };
    expect((await reply({}).expect(200)).body).toMatchObject({ language: 'ru' });
    expect(claudeAsked.at(-1)).toContain('Reply in: Russian');
    expect(claudeAsked.at(-1)).not.toContain('Джордан');
    // Kept as a question that drafted, never the words.
    expect(await db.query(`SELECT outcome, "replyDraft", page FROM co_driver_uses WHERE id = $1`, [draft.useId])).toEqual([{ outcome: 'ANSWERED', replyDraft: true, page: 'TICKET' }]);
    // Rewrite in English: one more question, and Claude is asked for English.
    expect((await reply({ language: 'en' }).expect(200)).body).toMatchObject({ language: 'en', usedToday: 4 });
    expect(claudeAsked.at(-1)).toContain('Reply in: English');
    // A closed request, and one whose answers are notes, have nobody to reply to.
    expect((await agents.it.post('/api/co-driver/reply').set(headers).send({ ticketId: done.id, answer: 'x' }).expect(409)).body.message).toBe('This request is closed: there is no reply to draft.');
    await db.query(`UPDATE help_tickets SET quiet = true WHERE id = $1`, [open.id]);
    await reply({}).expect(409);
    await db.query(`UPDATE help_tickets SET quiet = false WHERE id = $1`, [open.id]);
    // Never the emergency administrator, the GM or a manager; never a password in the answer sent back.
    await agents.gm.post('/api/co-driver/reply').set(headers).send({ ticketId: open.id, answer: 'x' }).expect(403);
    await reply({ answer: 'Her password is Hunter22!' }).expect(400);
    // A failed draft shows nothing and gives the month's use back; the day counts it, as it counts a failed question.
    claudeAnswer = 500;
    await reply({}).expect(503);
    expect(await db.query(`SELECT "coDriverFailed" AS failed FROM claude_usage`)).toEqual([{ failed: 1 }]);
  });

  it('never offers a draft with a leftover mark, a password, a note-only detail or account words in a group, and refuses before anything counts (section 81 slice 5)', async () => {
    await turnOn();
    const { open, done } = await tickets();
    await db.query(`UPDATE claude_settings SET "coDriverReplies" = true`);
    // The panel offers Draft a reply only where it can work.
    expect((await agents.it.get(`/api/co-driver?ticketId=${open.id}`).set(headers).expect(200)).body.ticket).toMatchObject({ replyable: true });
    expect((await agents.it.get(`/api/co-driver?ticketId=${done.id}`).set(headers).expect(200)).body.ticket).toMatchObject({ replyable: false });
    const reply = (body: object = {}) => agents.it.post('/api/co-driver/reply').set(headers).send({ ticketId: open.id, answer: 'Check RingCentral for [the person].', ...body });
    await db.query(`INSERT INTO help_messages ("ticketId", author, "userId", text) VALUES ($1, 'NOTE', $2, 'Their own email is jordan.home@example.test')`, [open.id, users.it.id]);
    for (const [text, refusal] of [['Hi [the person], I’m checking it.', 'still held a hidden name'], ['Your new password is Hunter22!', 'password or code'],
      ['I’ll write to [email 2] when it’s fixed.', 'hasn’t seen'], ['Your Google account was suspended; I’m fixing it.', 'account details']] as const) {
      claudeAnswer = { text };
      expect((await reply().expect(503)).body.message).toContain(refusal);
    }
    // Refused after Claude answered: they count as tried (failed), never as drafts.
    expect(await db.query(`SELECT count(*)::integer AS n FROM co_driver_uses WHERE "replyDraft" AND outcome = 'REFUSED'`)).toEqual([{ n: 4 }]);
    expect((await agents.admin.get('/api/claude-settings').set(headers).expect(200)).body.coDriver).toMatchObject({ repliesDrafted: 0 });
    // The general words the prompt asks for pass in a group: blocked, sign in again (English and Russian).
    for (const text of ['Your account is blocked, I’m fixing it.', 'Ваш аккаунт заблокирован, я исправляю.', 'Try signing in again in a minute.']) {
      claudeAnswer = { text };
      expect((await reply().expect(200)).body.draft).toBe(text);
    }
    // A short value only a note holds is refused even when it sits inside a longer number they wrote (12 in 2012).
    await db.query(`INSERT INTO help_messages ("ticketId", author, text) VALUES ($1, 'ASKER', 'Broken since 2012 honestly')`, [open.id]);
    await db.query(`INSERT INTO help_messages ("ticketId", author, "userId", text) VALUES ($1, 'NOTE', $2, 'Her desk phone is ext 12')`, [open.id, users.it.id]);
    claudeAnswer = { text: 'I’m checking it.' };
    const sentNow: string = (await reply().expect(200)).body.sent;
    const ext = /ext (\[number \d+\])/.exec(sentNow)![1];
    claudeAnswer = { text: `I’ll call you on ext ${ext}.` };
    expect((await reply().expect(503)).body.message).toContain('hasn’t seen');
    // Refused before anything is sent or counted: a password in the answer, no message from them, too long, past the day's limit.
    const asked = claudeAsked.length, before = await used();
    await reply({ answer: 'Her password is Hunter22!' }).expect(400);
    const [quietless] = await db.query(`INSERT INTO help_tickets (status, kind, "chatId", "chatKind", "askerTelegramId", "askerName", "matchedBy", source) VALUES ('WAITING_IT', 'EMAIL', '-100', 'TEAM', 903, 'Sam Rivers', 'NONE', 'GROUP') RETURNING id`);
    expect((await agents.it.post('/api/co-driver/reply').set(headers).send({ ticketId: quietless.id, answer: 'x' }).expect(409)).body.message).toContain('haven’t written anything');
    await db.query(`INSERT INTO help_messages ("ticketId", author, "userId", text) VALUES ($1, 'NOTE', $2, $3)`, [open.id, users.it.id, 'long note '.repeat(1300)]);
    await reply().expect(400);
    await db.query(`DELETE FROM help_messages WHERE text LIKE 'long note %'`);
    await db.query(`UPDATE claude_settings SET "coDriverDaily" = 9`);
    expect((await reply().expect(409)).body.message).toContain('A draft counts as a question');
    expect(claudeAsked.length).toBe(asked);
    expect(await used()).toEqual(before);
  });

  it('turns Reply drafts on and off in Settings, keeping it when an older page leaves it out (section 81 slice 5)', async () => {
    await turnOn();
    const settings = (await agents.admin.get('/api/claude-settings').set(headers).expect(200)).body.coDriver;
    expect(settings).toMatchObject({ replies: false, repliesDrafted: 0 });
    const save = (agent: 'admin' | 'it', version: number, more: object) => agents[agent].patch('/api/claude-settings/co-driver').set(headers).send({ version, on: true, images: false, limit: 300, daily: 40, ...more });
    await save('it', settings.version, { replies: true }).expect(403);
    const { version } = (await save('admin', settings.version, { replies: true }).expect(200)).body;
    expect((await agents.it.get('/api/co-driver').set(headers).expect(200)).body.can).toMatchObject({ drafts: true });
    await save('admin', version, {}).expect(200);
    expect((await agents.admin.get('/api/claude-settings').set(headers).expect(200)).body.coDriver.replies).toBe(true);
    // One drafted, one that failed: only the drafted one counts in Settings.
    const { open } = await tickets();
    claudeAnswer = { text: 'I’m checking it now.' };
    await agents.it.post('/api/co-driver/reply').set(headers).send({ ticketId: open.id, answer: 'Check it.' }).expect(200);
    claudeAnswer = 500;
    await agents.it.post('/api/co-driver/reply').set(headers).send({ ticketId: open.id, answer: 'Check it.' }).expect(503);
    expect((await agents.admin.get('/api/claude-settings').set(headers).expect(200)).body.coDriver.repliesDrafted).toBe(1);
    await db.query(`UPDATE claude_settings SET "coDriverReplies" = false`);
  });

  it('refuses the slice 5 rollback of section 81 once a reply was drafted', async () => {
    const latest = await latestApplied(db), names = migrationNames(db), previous = names[names.indexOf('CoDriverReplies1793860000000') - 1];
    try {
      await turnOn();
      const { open } = await tickets();
      await db.query(`UPDATE claude_settings SET "coDriverReplies" = true`);
      claudeAnswer = { text: 'I’m checking it now.' };
      await agents.it.post('/api/co-driver/reply').set(headers).send({ ticketId: open.id, answer: 'Check RingCentral.' }).expect(200);
      await expect(undoTo(db, previous)).rejects.toThrow('Co-driver drafted a reply');
      await db.query(`DELETE FROM co_driver_uses`);
      await db.query(`UPDATE claude_settings SET "coDriverReplies" = false`);
      await undoTo(db, previous);
      expect(await latestApplied(db)).toBe(previous);
    } finally { await db.runMigrations(); expect(await latestApplied(db)).toBe(latest); }
  });

  it('refuses the slice 4 rollback once a question read a step or the Help list', async () => {
    const latest = await latestApplied(db), names = migrationNames(db), previous = names[names.indexOf('CoDriverSteps1793760000000') - 1];
    try {
      await tickets();
      await turnOn();
      claudeAnswer = { answer: 'Nothing repeats.', patterns: [] };
      await ask('it', { question: 'Any patterns this week?', helpList: true }).expect(200);
      await expect(undoTo(db, previous)).rejects.toThrow('Co-driver read a checklist step or the Help list');
      await db.query('DELETE FROM co_driver_uses');
      await undoTo(db, previous);
      expect(await latestApplied(db)).toBe(previous);
    } finally { await db.runMigrations(); expect(await latestApplied(db)).toBe(latest); }
  });

  it('refuses a rollback once a question was recorded or a note saved from an answer', async () => {
    const latest = await latestApplied(db), names = migrationNames(db), previous = names[names.indexOf('CoDriverUses1793730000000') - 1];
    try {
      await turnOn();
      claudeAnswer = HOW_TO;
      await ask('it', { question: 'How do I free a DAT seat?' }).expect(200);
      await expect(undoTo(db, previous)).rejects.toThrow('a Co-driver question was recorded');
      await reset();
      const { open } = await tickets();
      await db.query(`INSERT INTO help_messages ("ticketId", author, text, "fromCoDriver") VALUES ($1, 'NOTE', 'Saved', true)`, [open.id]);
      await expect(undoTo(db, previous)).rejects.toThrow('a note was saved from a Co-driver answer');
      await clearTables(db, 'TRUNCATE help_tickets CASCADE');
      await undoTo(db, previous);
      expect(await latestApplied(db)).toBe(previous);
    } finally { await db.runMigrations(); expect(await latestApplied(db)).toBe(latest); }
  });
});
