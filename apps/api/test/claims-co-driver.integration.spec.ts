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
import { completeMfa, enrolForTest } from './mfa-helpers';
import { latestApplied, migrationNames, undoTo } from './migrations';
import { clearTables } from './clear-tables';
type Agent = ReturnType<typeof request.agent>;
type Key = 'admin' | 'claims' | 'gm' | 'it';
const integration = process.env.TEST_DATABASE_URL ? describe : describe.skip;
const SURNAME: Record<Key, string> = { admin: 'Okafor', claims: 'Brookfield', gm: 'Brandt', it: 'Vance' };
/** What the fake Claude answers by default: our truck, every field it may fill, the load number as the mark it was sent. */
const FILLED = { answer: 'Our truck, backing into a fixed object.', steps: ['Ask the driver for a photo of the pole.'],
  fill: { kind: 'OWN_EQUIPMENT', location: 'Love’s fuel stop, Amarillo TX', description: 'Backed into a pole at a fuel stop; the trailer light is broken.', loadNumber: '[number 1]', brokerContact: '' } };

// Section 80 slice 1: Co-driver for claims. Claude is a local fake that records exactly what it was sent; everyone is fictional.
integration('Co-driver for claims (disposable PostgreSQL)', () => {
  let app: INestApplication, db: DataSource, closeSessions: () => Promise<void>, claude: Server;
  let env: ReturnType<typeof validateEnvironment>, headers: Record<string, string>;
  let claudeAnswer: object = FILLED;
  const claudeAsked: string[] = [];
  const password = randomBytes(24).toString('base64url');
  const users: Record<Key, User> = {} as never, agents: Record<Key, Agent> = {} as never;
  const email = { enabled: false, staffCodesEnabled: false, onModuleInit: () => undefined, onApplicationShutdown: async () => undefined,
    sendVerificationCode: async () => true, sendStatusUpdate: async () => true as const, runInBackground: () => undefined };
  const reset = async () => {
    await clearTables(db, 'TRUNCATE claims, claim_reports, claim_chats, co_driver_uses CASCADE');
    await db.query(`DELETE FROM mcs WHERE "nameKey" = 'claims co-driver freight'`);
    await db.query(`UPDATE claude_usage SET "claimsCoDriver" = 0, "claimsCoDriverFailed" = 0, "coDriver" = 0, "coDriverFailed" = 0`);
    await db.query(`UPDATE claude_settings SET "claimsCoDriverOn" = false, "claimsCoDriverLimit" = 400, "claimsCoDriverDaily" = 60, "claimsCoDriverVersion" = 1, "coDriverOn" = false`);
  };
  const turnOn = () => db.query(`UPDATE claude_settings SET "claimsCoDriverOn" = true`);
  const ask = (key: Key, body: object) => agents[key].post('/api/claims-co-driver/ask').set(headers).send({ history: [], ...body });
  /** A driver's group and its report in Russian: our truck backed into a pole, with the load number, a phone, a plate and the driver's name. */
  async function report(status = 'WAITING' as string, texts = ['/claim Задел столб задом на заправке Love’s в Амарилло. Груз 447655 в порядке, звони 555-0142, Aidar Saliev, plate TX 7KR 221']) {
    const [mc] = await db.query(`INSERT INTO mcs (name, "nameKey") VALUES ('Claims Co-driver Freight', 'claims co-driver freight') RETURNING id`);
    const [chat] = await db.query(`INSERT INTO claim_chats ("chatId", title, enabled, purpose, "driverName", "truckNumber", "mcId") VALUES ('-1009', 'Truck 412 · Aidar Saliev', true, 'DRIVER', 'Aidar Saliev', '412', $1) RETURNING id`, [mc.id]);
    let claimId: string | null = null;
    if (status === 'CLAIMED') [{ id: claimId }] = await db.query(`INSERT INTO claims (kind, "mcId", description, source, "createdBy") VALUES ('CARGO', $1, 'Earlier claim', 'MANUAL', $2) RETURNING id`, [mc.id, users.claims.id]);
    // TAPPED: marked Not a claim by a tap in the group, which the manager can still take.
    const [row] = await db.query(`INSERT INTO claim_reports ("chatId", how, status, "claimId", "senderName", "driverName", "truckNumber", "mcId", reason, answer) VALUES ($1, 'COMMAND', $2, $3, 'Aidar Saliev', 'Aidar Saliev', '412', $4, $5, $6) RETURNING id, number`,
      [chat.id, status === 'TAPPED' ? 'NOT_A_CLAIM' : status, claimId, mc.id, status === 'NOT_A_CLAIM' || status === 'TAPPED' ? 'Just a scratch' : null, status === 'TAPPED' ? 'NOT_A_CLAIM' : null]);
    for (const [i, text] of texts.entries()) await db.query(`INSERT INTO claim_report_messages ("reportId", "telegramMessageId", text, "senderName", "sentAt") VALUES ($1, $2, $3, $4, now() + make_interval(secs => $5))`, [row.id, 100 + i, text, i === 1 ? 'Nurlan Abdyrakhmanov' : 'Aidar Saliev', i]);
    return { id: row.id as string, mcId: mc.id as string };
  }

  beforeAll(async () => {
    claude = createServer((req, res) => { let body = ''; req.on('data', chunk => { body += chunk; }); req.on('end', () => {
      const input = JSON.parse(body || '{}');
      claudeAsked.push(String(input.messages?.[0]?.content ?? ''));
      res.writeHead(200, { 'content-type': 'application/json' });
      res.end(JSON.stringify({ id: 'msg_fake', type: 'message', role: 'assistant', model: input.model, content: [{ type: 'text', text: JSON.stringify(claudeAnswer) }], stop_reason: 'end_turn', stop_sequence: null, usage: { input_tokens: 5000, output_tokens: 1000 } }));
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
    claudeAsked.length = 0; claudeAnswer = FILLED;
    await clearTables(db, 'TRUNCATE users, staff_sessions, login_attempts CASCADE');
    await reset();
    const passwordHash = await hashPassword(password);
    for (const [key, role] of [['admin', Role.SYSTEM_ADMIN], ['claims', Role.INSURANCE_CLAIMS_MANAGER], ['gm', Role.GENERAL_MANAGER], ['it', Role.IT_SPECIALIST]] as const) {
      users[key] = await db.getRepository(User).save({ firstName: 'Fictional', lastName: SURNAME[key], email: `claimscodriver.${key}@example.test`, role, status: UserStatus.ACTIVE, passwordHash });
      agents[key] = request.agent(app.getHttpServer());
      const secret = key !== 'it' ? await enrolForTest(db, env.MFA_ENCRYPTION_KEY!, users[key].id) : null;
      await agents[key].post('/api/auth/login').set(headers).send({ email: users[key].email, password }).expect(200);
      if (secret) expect((await completeMfa(agents[key], headers, db, users[key].id, secret)).status).toBe(200);
    }
  });
  afterAll(async () => {
    if (closeSessions) await closeSessions(); if (app) await app.close();
    // Leaves nothing behind that would stop the migrations' rollback in other suites.
    if (db?.isInitialized) { await clearTables(db, 'TRUNCATE users, staff_sessions, login_attempts CASCADE'); await reset(); await db.query('DELETE FROM claude_usage'); await db.destroy(); }
    await new Promise<void>(resolve => claude.close(() => resolve()));
  });

  it('shows only to the claims manager and everyday administrators while it is on; the GM, IT and the emergency administrator are refused', async () => {
    expect((await agents.claims.get('/api/auth/me').set(headers).expect(200)).body.claimsCoDriver).toBe(false);
    await agents.claims.get('/api/claims-co-driver').set(headers).expect(409);
    await turnOn();
    expect((await agents.claims.get('/api/auth/me').set(headers).expect(200)).body.claimsCoDriver).toBe(true);
    expect((await agents.admin.get('/api/auth/me').set(headers).expect(200)).body.claimsCoDriver).toBe(true);
    expect((await agents.gm.get('/api/auth/me').set(headers).expect(200)).body.claimsCoDriver).toBe(false);
    expect((await agents.claims.get('/api/claims-co-driver').set(headers).expect(200)).body).toMatchObject({ connected: true, usedToday: 0, daily: 60, monthFull: false, perConversation: 10, canSettings: false, report: null });
    await agents.gm.get('/api/claims-co-driver').set(headers).expect(403);
    await agents.it.get('/api/claims-co-driver').set(headers).expect(403);
    await ask('gm', { question: 'Hello?' }).expect(403);
    await db.query('UPDATE users SET emergency = true WHERE id = $1', [users.admin.id]);
    try { await agents.admin.get('/api/claims-co-driver').set(headers).expect(403); } finally { await db.query('UPDATE users SET emergency = false WHERE id = $1', [users.admin.id]); }
    expect(claudeAsked).toEqual([]);
  });

  it('reads a report masked with numbered marks, fills only the fixed list with the values put back, and shows a cost only to administrators', async () => {
    await turnOn();
    const { id } = await report();
    expect((await agents.claims.get(`/api/claims-co-driver?reportId=${id}`).set(headers).expect(200)).body.report).toMatchObject({ id, number: expect.stringMatching(/^R-\d{4}$/), status: 'WAITING', hasWords: true });
    const answer = (await ask('claims', { question: 'Fill in the form', reportId: id }).expect(200)).body;
    const sent = claudeAsked[0];
    expect(answer.sent).toBe(sent);
    expect(sent).toContain('- the driver (or someone the bot doesn’t know)');
    expect(sent).toContain('Груз [number 1] в порядке, звони [number 2], [name 1], plate [code 1]');
    for (const secret of ['Aidar', 'Saliev', '447655', '555-0142', '7KR', 'Truck 412']) expect(sent).not.toContain(secret);
    // The manager never sees a cost; the fields come back with the workspace's values, the load number with its words.
    expect(answer).not.toHaveProperty('cost');
    expect(answer.fill).toEqual([{ field: 'kind', value: 'OWN_EQUIPMENT' }, { field: 'location', value: 'Love’s fuel stop, Amarillo TX' },
      { field: 'description', value: 'Backed into a pole at a fuel stop; the trailer light is broken.' },
      { field: 'loadNumber', value: '447655', from: expect.stringContaining('Груз 447655 в порядке') }]);
    expect(await db.query(`SELECT kind, page, "reportId", outcome, prepared FROM co_driver_uses`)).toEqual([{ kind: 'CLAIMS', page: 'NEW_CLAIM', reportId: id, outcome: 'ANSWERED', prepared: false }]);
    // Counted against claims' own limit; IT's Co-driver is untouched.
    expect((await agents.admin.get('/api/claude-settings').set(headers).expect(200)).body).toMatchObject({ claimsCoDriver: { on: true, used: 1, failed: 0 }, coDriver: { used: 0 } });
    // An administrator sees the cost.
    expect((await ask('admin', { question: 'And again?', reportId: id }).expect(200)).body.cost).toBe(0.04);
    // An invented mark or a field outside the list never reaches the form.
    claudeAnswer = { answer: 'ok', steps: [], fill: { kind: 'CLOSED', location: 'near [name 9]', description: '', loadNumber: 'load [number 1]', brokerContact: '', amountClaimed: '20000' } };
    expect((await ask('claims', { question: 'Fill it', reportId: id }).expect(200)).body.fill).toEqual([]);
  });

  it('refuses before sending: a report already handled or without words, a password, a full conversation, and the limits', async () => {
    await turnOn();
    const taken = await report('CLAIMED');
    const refused = (await ask('claims', { question: 'Fill in the form', reportId: taken.id }).expect(409)).body;
    expect(refused).toMatchObject({ reason: 'IN_CLAIM', message: expect.stringMatching(/is already in C-\d{4}/) });
    await clearTables(db, 'TRUNCATE claims, claim_reports, claim_chats CASCADE'); await db.query(`DELETE FROM mcs WHERE "nameKey" = 'claims co-driver freight'`);
    const photos = await report('WAITING', ['']);
    expect((await agents.claims.get(`/api/claims-co-driver?reportId=${photos.id}`).set(headers).expect(200)).body.report.hasWords).toBe(false);
    expect((await ask('claims', { question: 'Fill in the form', reportId: photos.id }).expect(409)).body.reason).toBe('NO_WORDS');
    await ask('claims', { question: 'my password: Xy7!pq9Lm' }).expect(400);
    const full = Array.from({ length: 10 }, () => ({ question: 'q', answer: 'a' }));
    await ask('claims', { question: 'One more?', history: full }).expect(400);
    expect(claudeAsked).toEqual([]);
    expect(await db.query(`SELECT count(*)::int AS n FROM co_driver_uses`)).toEqual([{ n: 0 }]);
    // The daily limit, then the month's.
    await db.query(`UPDATE claude_settings SET "claimsCoDriverDaily" = 1`);
    await ask('claims', { question: 'What does a cargo claim need?' }).expect(200);
    expect((await ask('claims', { question: 'And another?' }).expect(409)).body.message).toMatch(/You’ve asked today’s 1/);
    await db.query(`UPDATE claude_settings SET "claimsCoDriverDaily" = 60, "claimsCoDriverLimit" = 1`);
    expect((await ask('claims', { question: 'And another?' }).expect(409)).body.message).toMatch(/This month’s 1 claims questions are used/);
    expect(claudeAsked).toHaveLength(1);
  });

  it('marks a new claim’s CREATED event with the fields Co-driver filled, only from your own answer about that report', async () => {
    await turnOn();
    const { id, mcId } = await report();
    const { useId } = (await ask('claims', { question: 'Fill in the form', reportId: id }).expect(200)).body;
    const claim = { kind: 'CARGO', mcId, description: 'Backed into a pole at a fuel stop; the trailer light is broken.', location: 'Love’s fuel stop, Amarillo TX', loadNumber: '447655', reportId: id };
    // Someone else's answer, a field outside the list, or an edit: refused, and nothing is created.
    await agents.admin.post('/api/claims').set(headers).send({ ...claim, coDriver: { useId, fields: ['location'] } }).expect(400);
    await agents.claims.post('/api/claims').set(headers).send({ ...claim, coDriver: { useId, fields: ['amountClaimed'] } }).expect(400);
    expect(await db.query(`SELECT count(*)::int AS n FROM claims`)).toEqual([{ n: 0 }]);
    const made = (await agents.claims.post('/api/claims').set(headers).send({ ...claim, coDriver: { useId, fields: ['location', 'description', 'loadNumber'] } }).expect(201)).body;
    const [event] = await db.query(`SELECT "fromCoDriver", metadata FROM claim_events WHERE "claimId" = $1 AND event = 'CREATED'`, [made.id]);
    expect(event).toEqual({ fromCoDriver: true, metadata: { kind: 'CARGO', source: 'TELEGRAM', coDriver: { fields: ['location', 'description', 'loadNumber'], checkedBy: 'Fictional Brookfield' } } });
    expect(await db.query(`SELECT prepared, "claimId" FROM co_driver_uses WHERE id = $1`, [useId])).toEqual([{ prepared: true, claimId: made.id }]);
    await agents.claims.patch(`/api/claims/${made.id}`).set(headers).send({ version: made.version, location: 'Dock', coDriver: { useId, fields: ['location'] } }).expect(400);
  });

  it('masks a sender the workspace doesn’t know word by word, keeps masking the report’s names with its chip removed, and takes a report marked Not a claim by a tap', async () => {
    await turnOn();
    const { id } = await report('TAPPED', ['/claim Задел столб, груз 447655', 'Nurlan here, Нурлан тоже видел']);
    await ask('claims', { question: 'Fill in the form', reportId: id }).expect(200);
    for (const secret of ['Nurlan', 'Нурлан', 'Abdyrakhmanov']) expect(claudeAsked[0]).not.toContain(secret);
    // The chip removed: no messages are read, but the earlier answer (shown with real names) is masked with the report's names.
    claudeAsked.length = 0;
    const named = (await ask('claims', { question: 'What should I ask Aidar?', namesFrom: id, history: [{ question: 'Who wrote?', answer: 'Aidar Saliev and Nurlan wrote it.' }] }).expect(200)).body;
    expect(named.read).toEqual(['your question']);
    for (const secret of ['Aidar', 'Saliev', 'Nurlan', 'Задел']) expect(claudeAsked[0]).not.toContain(secret);
    expect(claudeAsked[0]).toContain('Your earlier answer 1: [name 1] and [name 2] wrote it.');
  });

  it('keeps claims questions off IT’s limits, takes Useful only on your own claims answer, and saves its settings with their own version', async () => {
    await turnOn();
    await db.query(`UPDATE claude_settings SET "coDriverOn" = true`);
    const { useId } = (await ask('admin', { question: 'What does a cargo claim need?' }).expect(200)).body;
    expect((await agents.admin.get('/api/co-driver').set(headers).expect(200)).body.usedToday).toBe(0);
    expect((await agents.admin.get('/api/claims-co-driver').set(headers).expect(200)).body.usedToday).toBe(1);
    // IT's Useful never marks a claims answer; another person can't mark yours.
    await agents.admin.post(`/api/co-driver/uses/${useId}/useful`).set(headers).send({ useful: true }).expect(404);
    await agents.claims.post(`/api/claims-co-driver/uses/${useId}/useful`).set(headers).send({ useful: true }).expect(404);
    expect((await agents.admin.post(`/api/claims-co-driver/uses/${useId}/useful`).set(headers).send({ useful: true }).expect(200)).body).toEqual({ useful: true });
    // Settings: administrators only, with their own version.
    const change = { version: 1, on: true, limit: 500, daily: 30 };
    await agents.claims.patch('/api/claude-settings/claims-co-driver').set(headers).send(change).expect(403);
    expect((await agents.admin.patch('/api/claude-settings/claims-co-driver').set(headers).send(change).expect(200)).body).toEqual({ version: 2 });
    await agents.admin.patch('/api/claude-settings/claims-co-driver').set(headers).send(change).expect(409);
    expect((await agents.admin.get('/api/claude-settings').set(headers).expect(200)).body.claimsCoDriver).toMatchObject({ limit: 500, daily: 30, version: 2, useful: 1 });
  });

  /** Slice 2: an open cargo claim with a driver, a dispatcher, a broker's contact, a note naming the driver, and its own report from Telegram. */
  async function claimWithReport() {
    const { id: reportId, mcId } = await report('WAITING', ['/claim пломба сорвана, груз 447120, звони 555-0142']);
    const [claim] = await db.query(`INSERT INTO claims (kind, "mcId", description, location, "driverName", "dispatcherName", broker, "brokerContact", "loadNumber", "amountClaimed", status,
      "receivedOn", source, "createdBy") VALUES ('CARGO', $1, 'Seal broken at delivery; Aidar Saliev says 4 pallets refused.', 'Joliet, IL', 'Aidar Saliev', 'Corwin Hale',
      'Summit Logistics', 'Ana Reyes ana@example.test', '447120', 8450, 'OPEN', '2026-12-14', 'TELEGRAM', $2) RETURNING id, number, version`, [mcId, users.claims.id]);
    await db.query(`UPDATE claim_reports SET status = 'CLAIMED', "claimId" = $2 WHERE id = $1`, [reportId, claim.id]);
    await db.query(`INSERT INTO claim_events ("claimId", event, note, "actorId") VALUES ($1, 'NOTE', 'Called Aidar Saliev, he will send the seal photo', $2)`, [claim.id, users.claims.id]);
    return claim as { id: string; number: number; version: number };
  }

  it('reads an open claim as labelled values with names as marks and the due dates counted here, and prepares only details with what each had', async () => {
    await turnOn();
    const claim = await claimWithReport();
    expect((await agents.claims.get(`/api/claims-co-driver?claimId=${claim.id}`).set(headers).expect(200)).body.claim).toMatchObject({ id: claim.id, held: false, open: true });
    claudeAnswer = { answer: 'Acknowledge by 2027-01-13.', steps: [], fill: { kind: 'AUTO_LIABILITY', location: 'Receiver’s dock, Joliet IL', description: 'Seal cut at delivery; [name 1] reported 4 pallets refused.', loadNumber: '[number 1]', brokerContact: '' } };
    const answer = (await ask('claims', { question: 'Fill in details', claimId: claim.id }).expect(200)).body;
    const sent = claudeAsked[0];
    expect(sent).toContain('Due under 49 CFR 370 (counted by the workspace; quote these, never count dates yourself): acknowledge in writing by 2027-01-13 · pay, decline or make an offer by 2027-04-13');
    expect(sent).toContain('broker Summit Logistics');
    expect(sent).toContain('Insurer’s claim number: no · adjuster: no');
    for (const secret of ['Aidar', 'Saliev', 'Corwin', 'Hale', 'Ana Reyes', 'ana@example.test', '447120', '555-0142']) expect(sent).not.toContain(secret);
    expect(sent).toMatch(/Timeline \d{4}-\d{2}-\d{2}: note: Called \[name 1\]/);
    expect(answer.claim).toEqual({ id: claim.id, number: expect.stringMatching(/^C-\d{4}$/), version: claim.version });
    // Never the kind; each field with what the claim had; the load number put back.
    expect(answer.fill).toEqual([{ field: 'location', value: 'Receiver’s dock, Joliet IL', was: 'Joliet, IL' },
      { field: 'description', value: 'Seal cut at delivery; Aidar Saliev reported 4 pallets refused.', was: 'Seal broken at delivery; Aidar Saliev says 4 pallets refused.' },
      { field: 'loadNumber', value: '447120', from: expect.stringContaining('447120'), was: '447120' }]);
    expect(await db.query(`SELECT page, "claimId" FROM co_driver_uses`)).toEqual([{ page: 'CLAIM', claimId: claim.id }]);
    // Edit details saves the marks: only the listed fields that changed, never the kind; someone else's answer is refused.
    const patch = { version: claim.version, location: 'Receiver’s dock, Joliet IL', description: 'Seal cut at delivery; Aidar Saliev reported 4 pallets refused.' };
    await agents.claims.patch(`/api/claims/${claim.id}`).set(headers).send({ ...patch, coDriver: { useId: answer.useId, fields: ['kind'] } }).expect(400);
    await agents.admin.patch(`/api/claims/${claim.id}`).set(headers).send({ ...patch, coDriver: { useId: answer.useId, fields: ['location'] } }).expect(400);
    await agents.claims.patch(`/api/claims/${claim.id}`).set(headers).send({ ...patch, coDriver: { useId: answer.useId, fields: ['location', 'loadNumber'] } }).expect(200);
    const [event] = await db.query(`SELECT "fromCoDriver", metadata FROM claim_events WHERE "claimId" = $1 AND event = 'UPDATED'`, [claim.id]);
    expect(event).toEqual({ fromCoDriver: true, metadata: { fields: ['location', 'description'], coDriver: { fields: ['location'], checkedBy: 'Fictional Brookfield' } } });
  });

  it('never reads a claim in suit or on hold, refuses a conversation about a claim put on hold since, and saves a note only from your own answer', async () => {
    await turnOn();
    const claim = await claimWithReport();
    const { useId } = (await ask('claims', { question: 'Where does it stand?', claimId: claim.id }).expect(200)).body;
    // Save as a note: yours only, the version must match, and it goes on the timeline marked.
    await agents.admin.post('/api/claims-co-driver/note').set(headers).send({ useId, claimId: claim.id, version: claim.version, text: 'Ask the broker for the invoice.' }).expect(404);
    await agents.claims.post('/api/claims-co-driver/note').set(headers).send({ useId, claimId: claim.id, version: claim.version + 5, text: 'Ask the broker for the invoice.' }).expect(409);
    expect((await agents.claims.post('/api/claims-co-driver/note').set(headers).send({ useId, claimId: claim.id, version: claim.version, text: 'Ask the broker for the invoice.' }).expect(200)).body).toEqual({ version: claim.version + 1 });
    expect(await db.query(`SELECT note, "fromCoDriver", metadata FROM claim_events WHERE "claimId" = $1 AND "fromCoDriver"`, [claim.id])).toEqual([{ note: 'Ask the broker for the invoice.', fromCoDriver: true, metadata: { coDriver: { checkedBy: 'Fictional Brookfield' } } }]);
    // Put on hold: nothing is read or counted, with the chip or as the conversation's claim; a note is refused too.
    await db.query(`UPDATE claims SET "holdAt" = now(), "holdReason" = 'Suit filed' WHERE id = $1`, [claim.id]);
    claudeAsked.length = 0;
    expect((await agents.claims.get(`/api/claims-co-driver?claimId=${claim.id}`).set(headers).expect(200)).body.claim).toMatchObject({ held: true });
    expect((await ask('claims', { question: 'Where does it stand?', claimId: claim.id }).expect(409)).body).toMatchObject({ reason: 'ON_HOLD', message: expect.stringMatching(/Co-driver doesn’t read it/) });
    expect((await ask('claims', { question: 'And now?', claimFrom: claim.id, history: [{ question: 'Where does it stand?', answer: 'Open 5 days.' }] }).expect(409)).body.message).toMatch(/was put on hold since this conversation began/);
    await agents.claims.post('/api/claims-co-driver/note').set(headers).send({ useId, claimId: claim.id, version: claim.version + 1, text: 'More.' }).expect(409);
    expect(claudeAsked).toEqual([]);
    expect(await db.query(`SELECT count(*)::int AS n FROM co_driver_uses`)).toEqual([{ n: 1 }]);
    // General questions still work with the chip removed and no claim named.
    await ask('claims', { question: 'What does a reserve mean?' }).expect(200);
  });

  it('refuses a claim in suit, two pages at once, and a held claim named as the conversation’s; never fills a closed claim; masks short claim numbers; trims a long timeline', async () => {
    await turnOn();
    const claim = await claimWithReport();
    await ask('claims', { question: 'Hi', claimId: claim.id, reportId: claim.id }).expect(400);
    // The claim's own short load number and its insurer's claim number go only as marks.
    await db.query(`UPDATE claims SET "loadNumber" = '88', "insurerClaimNumber" = 'PR-55', description = 'Load 88 refused; insurer claim PR-55 opened.' WHERE id = $1`, [claim.id]);
    await ask('claims', { question: 'Where does it stand?', claimId: claim.id }).expect(200);
    expect(claudeAsked[0]).toContain('What happened: Load [number 1] refused; insurer claim [code 1] opened.');
    // A long timeline: its oldest entries are left out, and What Claude read says so.
    for (let i = 0; i < 120; i++) await db.query(`INSERT INTO claim_events ("claimId", event, note, "createdAt") VALUES ($1, 'NOTE', $2, now() - make_interval(days => $3))`, [claim.id, 'Long note. '.repeat(90), 200 - i]);
    claudeAsked.length = 0;
    const long = (await ask('claims', { question: 'Where does it stand?', claimId: claim.id }).expect(200)).body;
    expect(long.read.join(' ')).toMatch(/not the \d+ oldest timeline entries \(too long\)/);
    expect(claudeAsked[0].length).toBeLessThanOrEqual(30_000);
    // A closed claim is answered, but nothing is prepared for it.
    await db.query(`UPDATE claims SET status = 'CLOSED' WHERE id = $1`, [claim.id]);
    claudeAnswer = { answer: 'Closed.', steps: [], fill: { kind: '', location: 'Dock', description: '', loadNumber: '', brokerContact: '' } };
    expect((await ask('claims', { question: 'Fill in details', claimId: claim.id }).expect(200)).body.fill).toEqual([]);
    // In suit: never read; a held claim named as the conversation's is refused even with another claim on the page.
    await db.query(`UPDATE claims SET status = 'IN_SUIT' WHERE id = $1`, [claim.id]);
    claudeAsked.length = 0;
    expect((await ask('claims', { question: 'Where does it stand?', claimId: claim.id }).expect(409)).body.message).toMatch(/is in suit: Co-driver doesn’t read it/);
    const [other] = await db.query(`INSERT INTO claims (kind, description, source, "createdBy") VALUES ('CARGO', 'Another claim', 'MANUAL', $1) RETURNING id`, [users.claims.id]);
    expect((await ask('claims', { question: 'And now?', claimId: other.id, claimFrom: claim.id }).expect(409)).body.message).toMatch(/was put on hold since this conversation began/);
    expect(claudeAsked).toEqual([]);
  });

  it('saves a note only from an answer asked on the claim’s own page', async () => {
    await turnOn();
    const { id: reportId, mcId } = await report();
    const { useId } = (await ask('claims', { question: 'Fill in the form', reportId }).expect(200)).body;
    const made = (await agents.claims.post('/api/claims').set(headers).send({ kind: 'CARGO', mcId, description: 'Seal broken.', reportId }).expect(201)).body;
    await db.query(`UPDATE co_driver_uses SET "claimId" = $2 WHERE id = $1`, [useId, made.id]);
    await agents.claims.post('/api/claims-co-driver/note').set(headers).send({ useId, claimId: made.id, version: made.version, text: 'From New claim.' }).expect(404);
  });

  it('its migration rolls back only before a claims question, setting or change from Co-driver', async () => {
    const latest = await latestApplied(db), names = migrationNames(db), previous = names[names.indexOf('ClaimsCoDriver1793790000000') - 1];
    await clearTables(db, 'TRUNCATE users, staff_sessions, login_attempts CASCADE'); await reset();
    try {
      await db.query(`UPDATE claude_settings SET "claimsCoDriverVersion" = 2`);
      await expect(undoTo(db, previous)).rejects.toThrow('Co-driver for claims was used or set up');
      await db.query(`UPDATE claude_settings SET "claimsCoDriverVersion" = 1`);
      await undoTo(db, previous);
      expect(await latestApplied(db)).toBe(previous);
    } finally { await db.runMigrations(); expect(await latestApplied(db)).toBe(latest); }
  });
});
