import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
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
import { installSessions } from '../src/modules/auth/session';
import { hashPassword } from '../src/modules/auth/password';
import { User, Role, UserStatus } from '../src/modules/users/user.entity';
import { InsuranceModule } from '../src/modules/insurance/insurance.module';
import { EmailService } from '../src/modules/email/email.service';
import { hashtagReport, keywordIn, readCommand, readDriverGroup } from '../src/modules/updates/claim-intake';
import { passingFailure } from '../src/modules/updates/updates.service';
import { completeMfa, enrolForTest } from './mfa-helpers';
import { jpeg } from './documents.fixtures';
import { PDFDocument } from 'pdf-lib';
const integration = process.env.TEST_DATABASE_URL ? describe : describe.skip;

describe('reading claim reports from group messages', () => {
  it('reads commands, hashtags, keywords and driver group names', () => {
    expect(readCommand('/claim 2 pallets crushed')).toEqual({ report: null, rest: '2 pallets crushed' });
    expect(readCommand('/claim@ugem_bot R-0031', 'ugem_bot')).toEqual({ report: 31, rest: '' });
    // Only a number written in full names a report: R12 may be a truck.
    expect(readCommand('/claim R12 tire blew out')).toEqual({ report: null, rest: 'R12 tire blew out' });
    // An update is ever skipped only for an error that will always fail, never for a passing one.
    expect([passingFailure({ code: '40P01' }), passingFailure({ code: '40001' }), passingFailure({ code: '57014' }), passingFailure({ code: '08006' }), passingFailure({ code: '53300' }),
      passingFailure({ code: 'ECONNRESET' }), passingFailure(new Error('Connection terminated unexpectedly'))]).toEqual([true, true, true, true, true, true, true]);
    // Anything else is permanent once the tries and time are used up: a constraint, bad data, a trigger's RAISE, an aborted
    // transaction, or a plain error from our own code.
    expect([passingFailure({ code: '23505' }), passingFailure({ code: '22P02' }), passingFailure({ code: 'P0001' }), passingFailure({ code: '25P02' }), passingFailure(new Error('x')), passingFailure(new TypeError('x'))])
      .toEqual([false, false, false, false, false, false]);
    expect(readCommand('/claim #R-0007 more photos')).toEqual({ report: 7, rest: 'more photos' });
    // A /claim meant for another bot in the group isn't ours.
    expect(readCommand('/claim@OtherBot hello', 'ugem_bot')).toBeNull();
    expect(readCommand('/claimed it')).toBeNull();
    expect(readCommand('please /claim')).toBeNull();
    expect(hashtagReport('more photos #R-0031')).toBe(31);
    // Ordinary chat such as a dock number isn't a report number.
    expect(hashtagReport('parked at dock #R12')).toBeNull();
    expect(keywordIn('Rear bumper DAMAGE after backing', ['damage'])).toBe('damage');
    expect(keywordIn('undamaged, all good', ['damage'])).toBeNull();
    expect(keywordIn('It was a wet  load again', ['wet load'])).toBe('wet load');
    expect(readDriverGroup('Truck 112 · Sam Rivera', 'Truck <number> · <driver>')).toEqual({ truckNumber: '112', driverName: 'Sam Rivera' });
    expect(readDriverGroup('Truck 207 - Jo Kim', 'Truck <number> · <driver>')).toEqual({ truckNumber: '207', driverName: 'Jo Kim' });
    expect(readDriverGroup('Weekend chat', 'Truck <number> · <driver>')).toBeNull();
    // A "|" in the pattern is a separator like the others.
    expect(readDriverGroup('Truck 112 | Sam Rivera', 'Truck <number> | <driver>')).toEqual({ truckNumber: '112', driverName: 'Sam Rivera' });
    expect(readDriverGroup('Sam Rivera (Truck 112)', 'Truck <number> | <driver>')).toBeNull();
  });
});

// Section 50 part 5: claim reports from Telegram groups. A fake Bot API on localhost; fictional people and messages only.
integration('Claims from Telegram (disposable PostgreSQL)', () => {
  let app: INestApplication, db: DataSource, closeSessions: () => Promise<void>, telegram: Server, manager: User, agent: ReturnType<typeof request.agent>;
  let env: ReturnType<typeof validateEnvironment>, headers: Record<string, string>, nextUpdate = 900000, messageId = 1;
  const botToken = `12345678:${randomBytes(24).toString("base64url")}`, password = randomBytes(24).toString('base64url');
  const storage = mkdtempSync(join(tmpdir(), 'claim-reports-'));
  const updates: Record<string, unknown>[] = [], sent: { chat_id: string; text: string; thread?: number }[] = [];
  const photoBytes = jpeg();
  let pdfBytes = Buffer.alloc(0);
  const email = { enabled: false, runInBackground: (work: () => Promise<unknown>) => { void work(); } } as unknown as EmailService;
  const driverGroup = { id: -2001, type: 'supergroup', title: 'Truck 112 · Sam Rivera' }, otherGroup = { id: -2002, type: 'supergroup', title: 'Weekend chat' };
  const sam = { id: 501, first_name: 'Sam', last_name: 'Rivera', username: 'samrivera' }, riley = { id: 502, first_name: 'Riley', last_name: 'Santos' };
  const post = (chat: object, fields: Record<string, unknown>, from: object = sam) => { const message = { message_id: messageId++, date: Math.floor(Date.now() / 1000), chat, from, ...fields }; updates.push({ update_id: nextUpdate++, message }); return message; };
  const added = (chat: object) => updates.push({ update_id: nextUpdate++, my_chat_member: { chat, new_chat_member: { status: 'member' } } });
  const photo = (unique: string) => [{ file_id: `small-${unique}`, file_unique_id: `s-${unique}`, width: 90, height: 90 }, { file_id: `large-${unique}`, file_unique_id: unique, width: 1280, height: 960 }];
  const read = async () => (await agent.post('/api/claim-reports/refresh').set(headers).send({}).expect(200)).body;

  beforeAll(async () => {
    const blank = await PDFDocument.create(); blank.addPage([612, 792]); blank.addPage([612, 792]); pdfBytes = Buffer.from(await blank.save());
    telegram = createServer((req, res) => { let body = ''; req.on('data', chunk => { body += chunk; }); req.on('end', () => {
      const reply = (status: number, data: unknown) => { res.writeHead(status, { 'content-type': 'application/json' }); res.end(JSON.stringify(data)); };
      if (req.url?.startsWith(`/file/bot${botToken}/`)) { const pdf = req.url.includes('doc-'); res.writeHead(200, { 'content-type': pdf ? 'application/pdf' : 'image/jpeg' }); return res.end(pdf ? pdfBytes : photoBytes); }
      if (req.url?.split('/')[1] !== `bot${botToken}`) return reply(401, { ok: false });
      const input = JSON.parse(body || '{}'), method = req.url?.split('/').pop();
      if (method === 'getUpdates') return reply(200, { ok: true, result: updates.filter(update => (update.update_id as number) >= input.offset).slice(0, input.limit ?? 100) });
      if (method === 'sendMessage') { sent.push({ chat_id: String(input.chat_id), text: input.text, thread: input.message_thread_id }); return reply(200, { ok: true, result: {} }); }
      if (method === 'getFile') return reply(200, { ok: true, result: { file_id: input.file_id, file_path: `photos/${input.file_id}.jpg`, file_size: String(input.file_id).startsWith('doc-') ? pdfBytes.length : photoBytes.length } });
      reply(404, { ok: false }); }); });
    await new Promise<void>(resolve => telegram.listen(0, '127.0.0.1', resolve));
    env = validateEnvironment({ NODE_ENV: 'test', DATABASE_URL: process.env.TEST_DATABASE_URL ?? 'postgresql://localhost/operations_m2_test', CORS_ORIGINS: 'http://localhost:3000',
      WEB_ORIGIN: 'http://localhost:3000', SESSION_SECRET: randomBytes(32).toString('hex'), BFF_SHARED_SECRET: randomBytes(32).toString('hex'), SESSION_TTL_SECONDS: 3600, MFA_ENCRYPTION_KEY: randomBytes(32).toString('base64'),
      STORAGE_DRIVER: 'local', STORAGE_LOCAL_DIR: storage,
      TELEGRAM_DELIVERY: 'bot', TELEGRAM_BOT_TOKEN: botToken, TELEGRAM_BOT_USERNAME: 'ugem_claims_bot', TELEGRAM_API_BASE: `http://127.0.0.1:${(telegram.address() as AddressInfo).port}` });
    headers = { 'x-workspace-key': env.BFF_SHARED_SECRET, origin: env.WEB_ORIGIN, 'x-csrf-protection': '1' };
    if (!new URL(env.DATABASE_URL).pathname.endsWith('_test')) throw new Error('Dedicated _test database required');
    db = await new DataSource(databaseOptions(env)).initialize(); await db.runMigrations();
    const module = await Test.createTestingModule({ imports: [ConfigModule.forRoot({ isGlobal: true, ignoreEnvFile: true, load: [() => env] }), TypeOrmModule.forRoot(databaseOptions(env)), AuthModule, InsuranceModule] })
      .overrideProvider(EmailService).useValue(email).compile();
    app = module.createNestApplication(); closeSessions = installSessions(app, env); configureApp(app, env.CORS_ORIGINS); await app.init();
  }, 30000);
  beforeEach(async () => {
    await db.query('TRUNCATE users, staff_sessions, login_attempts, staff_mfa, claims, claim_chats, notification_deliveries, drivers, dispatch_members, telegram_groups CASCADE');
    await db.query(`UPDATE claim_settings SET keywords = ARRAY['damage','wet load']::varchar(40)[], "keywordsOn" = true, "autoDriverGroups" = true, "driverPattern" = 'Truck <number> · <driver>', version = 1`);
    await db.query(`UPDATE telegram_poll_state SET "updateOffset" = $1`, [nextUpdate]);
    updates.length = 0; sent.length = 0;
    manager = await db.getRepository(User).save({ firstName: 'Dana', lastName: 'Claims', email: 'dana.claims@example.test', role: Role.INSURANCE_CLAIMS_MANAGER, status: UserStatus.ACTIVE, passwordHash: await hashPassword(password) });
    const secret = await enrolForTest(db, env.MFA_ENCRYPTION_KEY!, manager.id);
    agent = request.agent(app.getHttpServer());
    const login = await agent.post('/api/auth/login').set(headers).send({ email: manager.email, password }).expect(200);
    if (login.body.mfa) expect((await completeMfa(agent, headers, db, manager.id, secret)).status).toBe(200);
  });
  afterAll(async () => {
    if (closeSessions) await closeSessions(); if (app) await app.close(); telegram?.close();
    if (db?.isInitialized) { await db.query('TRUNCATE users, claims, claim_chats, notification_deliveries, drivers, dispatch_members CASCADE'); await db.query(`UPDATE claim_settings SET version = 1`); await db.destroy(); }
    rmSync(storage, { recursive: true, force: true });
  });

  it('keeps only claim reports from groups turned on, dropping every other message at once', async () => {
    added(driverGroup); added(otherGroup);
    post(otherGroup, { text: 'Rear bumper damage, see you Monday' });
    post(otherGroup, { text: '/claim bumper damage' });
    post(driverGroup, { text: 'running 20 min late' });
    post(driverGroup, { caption: '/claim 2 pallets crushed at the receiver', photo: photo('p1'), media_group_id: 'album-1' });
    post(driverGroup, { photo: photo('p2'), media_group_id: 'album-1' });
    const bol = post(driverGroup, { photo: photo('p3'), caption: 'BOL' });
    post(driverGroup, { text: `/claim R-PLACEHOLDER`, reply_to_message: bol }, riley);
    post(driverGroup, { text: 'Hardware box missing at delivery #claim' });
    post(driverGroup, { text: 'Rear bumper DAMAGE after backing at the yard' });
    post(driverGroup, { text: '/claim' });
    post({ id: 501, type: 'private' }, { text: '/claim' });
    // The reply names the first report's number, which is known only once it exists.
    const counts = await (async () => { const [{ last_value: last, is_called: called }] = await db.query(`SELECT last_value, is_called FROM claim_reports_number_seq`);
      const next = Number(called ? last : last - 1) + 1; (updates.find(update => (update.message as { text?: string })?.text === '/claim R-PLACEHOLDER')!.message as { text: string }).text = `/claim R-${String(next).padStart(4, '0')}`;
      return read(); })();
    expect(counts).toEqual({ waiting: 2, possible: 1, done: 0 });
    // Nothing from the plain chat or from the group that's off was kept.
    const texts = (await db.query(`SELECT text FROM claim_report_messages ORDER BY "sentAt", "createdAt"`)).map((row: { text: string }) => row.text);
    expect(texts).not.toContain('running 20 min late');
    expect(texts).not.toContain('Rear bumper damage, see you Monday');
    const groups = await db.query(`SELECT title, enabled, purpose, "driverName", "truckNumber", "confirmedAt" FROM claim_chats ORDER BY title`);
    expect(groups).toEqual([{ title: 'Truck 112 · Sam Rivera', enabled: true, purpose: 'DRIVER', driverName: 'Sam Rivera', truckNumber: '112', confirmedAt: null },
      { title: 'Weekend chat', enabled: false, purpose: null, driverName: null, truckNumber: null, confirmedAt: null }]);
    const replies = sent.map(message => `${message.chat_id}: ${message.text}`);
    expect(replies).toEqual(expect.arrayContaining([expect.stringContaining('-2002: This group isn’t set up for claim reports'), expect.stringMatching(/^-2001: Saved for the claims team as report R-\d{4}\. To add more/),
      expect.stringMatching(/^-2001: Added to R-\d{4} \(3 messages, 3 files\)\.$/), expect.stringMatching(/^-2001: Saved for the claims team as report R-\d{4}\.$/),
      expect.stringContaining('-2001: Add what happened after /claim'), expect.stringContaining('501: Claim reports come from your truck or team group')]));
    expect(replies.some(reply => reply.includes('DAMAGE'))).toBe(false);
    // The manager hasn't connected Telegram: their alerts are recorded as not connected, and only for /claim and #claim.
    expect((await db.query(`SELECT status, "failureCode" FROM notification_deliveries WHERE kind = 'CLAIM_REPORT'`))).toEqual([{ status: 'SKIPPED', failureCode: 'NOT_CONNECTED' }, { status: 'SKIPPED', failureCode: 'NOT_CONNECTED' }]);
  });

  it('keeps PDFs sent in the group, names a dispatcher by their recorded Telegram, and links a driver everywhere at once', async () => {
    added(driverGroup);
    // A dispatcher here now whose record has their Telegram username; another one who left with the same name doesn't count.
    const [jo] = await db.query(`INSERT INTO dispatch_members ("firstName", "lastName", position, status, "joinedAt") VALUES ('Jo', 'Kim', 'DISPATCHER', 'ACTIVE', now()) RETURNING id`);
    await db.query(`INSERT INTO existing_member_records ("memberId", "addedBy", telegram) VALUES ($1, $2, 'https://t.me/Jo_Dispatch/')`, [jo.id, manager.id]);
    const dispatcher = { id: 503, first_name: 'Jo', username: 'jo_dispatch' };
    post(driverGroup, { caption: '/claim Receiver noted shortage on the BOL', document: { file_id: 'doc-bol', file_unique_id: 'bol-1', mime_type: 'application/pdf', file_name: 'BOL 4471.pdf' } }, dispatcher);
    post(driverGroup, { caption: '#claim spreadsheet and a big scan', document: { file_id: 'sheet-1', file_unique_id: 'xls-1', mime_type: 'application/vnd.ms-excel', file_name: 'loads.xls' } });
    post(driverGroup, { caption: `#R-PLACEHOLDER`, document: { file_id: 'doc-big', file_unique_id: 'big-1', mime_type: 'application/pdf', file_name: 'Scan.pdf', file_size: 5_000_000 } });
    const [{ last_value: last, is_called: called }] = await db.query(`SELECT last_value, is_called FROM claim_reports_number_seq`);
    (updates.at(-1)!.message as { caption: string }).caption = `#R-${String(Number(called ? last : last - 1) + 2).padStart(4, '0')}`;
    await read();
    const items = (await agent.get('/api/claim-reports').set(headers).expect(200)).body.items as { id: string; senderDispatcher: string | null; senderMemberId: string | null; photos: string[]; pdfs: { id: string; name: string }[] }[];
    const fromJo = items.find(item => item.senderMemberId)!, other = items.find(item => !item.senderMemberId)!;
    expect(fromJo).toMatchObject({ senderDispatcher: 'Jo Kim', photos: [], pdfs: [{ id: expect.any(String), name: 'BOL 4471.pdf' }] });
    // A file that isn't a PDF, or a PDF too large to open here, is dropped; only the words are kept.
    expect(other).toMatchObject({ senderDispatcher: null, photos: [], pdfs: [] });
    await agent.get(`/api/claim-reports/${fromJo.id}/photos/${fromJo.pdfs[0].id}`).set(headers).expect(200).expect('content-type', 'application/pdf');
    const claim = (await agent.post('/api/claims').set(headers).send({ kind: 'CARGO', description: 'Shortage', driverName: 'Sam Rivera', truckNumber: '112', reportId: fromJo.id }).expect(201)).body;
    const detail = (await agent.get(`/api/claims/${claim.id}`).set(headers).expect(200)).body;
    expect(detail.files).toEqual([expect.objectContaining({ source: 'TELEGRAM', contentType: 'application/pdf', name: 'BOL 4471.pdf', pageCount: 2 })]);
    // Safety adds Sam: linking him on one claim links his other claim and his truck group in the same step.
    const second = (await agent.post('/api/claims').set(headers).send({ kind: 'OWN_EQUIPMENT', description: 'Mirror', driverName: ' sam  RIVERA ' }).expect(201)).body;
    const [driver] = await db.query(`INSERT INTO drivers ("firstName", "lastName", phone, "phoneKey", email, "driverType", status) VALUES ('Sam', 'Rivera', '202 555 0188', '2025550188', 'sam.rivera@example.test', 'COMPANY', 'LEAD') RETURNING id`);
    const offered = (await agent.get(`/api/claims/${claim.id}`).set(headers).expect(200)).body;
    expect(offered.suggestions).toMatchObject({ drivers: [{ id: driver.id }], sameName: { claims: 1, groups: 1 } });
    const linked = (await agent.post(`/api/claims/${claim.id}/link`).set(headers).send({ version: offered.claim.version, driverId: driver.id, everywhere: true }).expect(200)).body;
    expect(linked).toMatchObject({ claims: 1, groups: 1 });
    expect((await db.query(`SELECT "driverId" FROM claims WHERE id = $1`, [second.id]))[0].driverId).toBe(driver.id);
    expect((await db.query(`SELECT "driverId" FROM claim_chats WHERE purpose = 'DRIVER'`))[0].driverId).toBe(driver.id);
    // The truck goes to another driver: the group's link to Sam's record goes too; the same name (in other capitals) keeps it.
    const [group] = await db.query(`SELECT id, version FROM claim_chats WHERE purpose = 'DRIVER'`);
    await agent.patch(`/api/claim-reports/groups/${group.id}`).set(headers).send({ version: group.version, enabled: true, purpose: 'DRIVER', driverName: 'SAM rivera', truckNumber: '112' }).expect(200);
    expect((await db.query(`SELECT "driverId" FROM claim_chats WHERE id = $1`, [group.id]))[0].driverId).toBe(driver.id);
    await agent.patch(`/api/claim-reports/groups/${group.id}`).set(headers).send({ version: group.version + 1, enabled: true, purpose: 'DRIVER', driverName: 'Alex Moore', truckNumber: '112' }).expect(200);
    expect((await db.query(`SELECT "driverId" FROM claim_chats WHERE id = $1`, [group.id]))[0].driverId).toBeNull();
  });

  it('starts a claim from a report with its photos, and marks a possible claim as not one', async () => {
    added(driverGroup);
    post(driverGroup, { caption: '/claim Wet load, receiver refused 4 pallets', photo: photo('w1') });
    post(driverGroup, { text: 'the wet load got worse' });
    await read();
    const waiting = (await agent.get('/api/claim-reports').set(headers).expect(200)).body;
    expect(waiting.items).toHaveLength(1);
    const report = waiting.items[0];
    expect(report).toMatchObject({ driverName: 'Sam Rivera', truckNumber: '112', senderName: 'Sam Rivera', groupTitle: 'Truck 112 · Sam Rivera' });
    await agent.get(`/api/claim-reports/${report.id}/photos/${report.photos[0]}`).set(headers).expect(200).expect('content-type', 'image/jpeg');
    const start = (await agent.get(`/api/claim-reports/${report.id}/start`).set(headers).expect(200)).body;
    expect(start).toMatchObject({ driverName: 'Sam Rivera', truckNumber: '112', description: 'Wet load, receiver refused 4 pallets' });
    const claim = (await agent.post('/api/claims').set(headers).send({ kind: 'CARGO', description: start.description, driverName: start.driverName, truckNumber: start.truckNumber, reportId: report.id }).expect(201)).body;
    const detail = (await agent.get(`/api/claims/${claim.id}`).set(headers).expect(200)).body;
    expect(detail.claim.source).toBe('TELEGRAM');
    expect(detail.files).toEqual([expect.objectContaining({ source: 'TELEGRAM', contentType: 'image/jpeg' })]);
    expect(detail.evidence[0]).toMatchObject({ item: 'PHOTOS', state: 'HAVE' });
    // A report already taken takes nothing more.
    post(driverGroup, { text: `#R-${String(report.number).padStart(4, '0')} one more photo` });
    await read();
    expect(sent.at(-1)!.text).toContain('isn’t open any more');
    const possible = (await agent.get('/api/claim-reports?tab=POSSIBLE').set(headers).expect(200)).body.items[0];
    await agent.post(`/api/claim-reports/${possible.id}/not-a-claim`).set(headers).send({ version: possible.version }).expect(400);
    await agent.post(`/api/claim-reports/${possible.id}/not-a-claim`).set(headers).send({ version: possible.version, reason: 'Talking about an old load' }).expect(200);
    expect((await agent.get('/api/claim-reports?tab=DONE').set(headers).expect(200)).body.items.map((item: { status: string }) => item.status).sort()).toEqual(['CLAIMED', 'NOT_A_CLAIM']);
  });

  it('reads /claim in a topic as a command, not as a reply to the topic’s first message', async () => {
    added(driverGroup);
    const topic = post(driverGroup, { forum_topic_created: { name: 'Damage' } }, riley);
    post(driverGroup, { text: '/claim hit a pole at the fuel stop', is_topic_message: true, message_thread_id: topic.message_id, reply_to_message: topic });
    await read();
    const report = (await agent.get('/api/claim-reports').set(headers).expect(200)).body.items[0];
    expect(report).toMatchObject({ how: 'COMMAND', senderName: 'Sam Rivera' });
    expect(report.messages.map((message: { text: string }) => message.text)).toEqual(['hit a pole at the fuel stop']);
    // The reply with the report number goes to that topic, where the driver will see it.
    expect(sent.at(-1)).toMatchObject({ chat_id: String(driverGroup.id), thread: topic.message_id, text: expect.stringContaining(report.numberLabel) });
    // /claim with only a report number says how to add to it, and starts nothing.
    post(driverGroup, { text: `/claim ${report.numberLabel}` });
    await read();
    expect(sent.at(-1)!.text).toBe(`To add to ${report.numberLabel}, reply /claim ${report.numberLabel} to the message or photo, or send #${report.numberLabel} with what to add.`);
    expect((await db.query(`SELECT count(*)::int AS n FROM claim_reports`))[0].n).toBe(1);
    // A number that isn't open in this group says so, instead of explaining how to add to it.
    post(driverGroup, { text: '/claim R-9999' });
    await read();
    expect(sent.at(-1)!.text).toBe('R-9999 isn’t open any more. Reply /claim to start a new report.');
  });

  it('adds to a report only from its own group, keeps a reply’s own words, and never adds to a closed claim', async () => {
    const jo = { id: -2003, type: 'supergroup', title: 'Truck 207 · Jo Kim' };
    added(driverGroup); added(jo);
    const note = post(driverGroup, { text: 'Mirror cracked on the left side' });
    post(driverGroup, { text: '/claim the dock post did it', reply_to_message: note }, riley);
    await read();
    const report = (await agent.get('/api/claim-reports').set(headers).expect(200)).body.items[0];
    expect(report.messages.map((message: { text: string }) => message.text)).toEqual(['Mirror cracked on the left side', 'the dock post did it']);
    const label = `R-${String(report.number).padStart(4, '0')}`;
    // Another group naming this report's number is turned away, and nothing of it is kept.
    post(jo, { text: `#${label} bumper photo`, photo: photo('jo1') }, { id: 503, first_name: 'Jo', last_name: 'Kim' });
    await read();
    expect(sent.at(-1)).toEqual({ chat_id: '-2003', text: `${label} isn’t open any more. Reply /claim to start a new report.` });
    expect(Number((await db.query(`SELECT count(*) FROM claim_report_photos WHERE "reportId" = $1`, [report.id]))[0].count)).toBe(0);
    // A claim closed meanwhile takes no report.
    const claim = (await agent.post('/api/claims').set(headers).send({ kind: 'OWN_EQUIPMENT', description: 'Mirror' }).expect(201)).body;
    await db.query(`UPDATE claims SET status = 'CLOSED' WHERE id = $1`, [claim.id]);
    await agent.post(`/api/claim-reports/${report.id}/add`).set(headers).send({ version: report.version, claimId: claim.id }).expect(409);
    await db.query(`UPDATE claims SET status = 'OPEN' WHERE id = $1`, [claim.id]);
    await agent.post(`/api/claim-reports/${report.id}/add`).set(headers).send({ version: report.version, claimId: claim.id }).expect(200);
    // Started from a report, a claim answers with the version it has afterwards, so the next edit works.
    post(driverGroup, { text: '#claim trailer door dented' });
    await read();
    const next = (await agent.get('/api/claim-reports').set(headers).expect(200)).body.items[0];
    const started = (await agent.post('/api/claims').set(headers).send({ kind: 'OWN_EQUIPMENT', description: 'Trailer door', reportId: next.id }).expect(201)).body;
    await agent.patch(`/api/claims/${started.id}`).set(headers).send({ version: started.version, location: 'Yard' }).expect(200);
  });

  it('keeps a group through a Telegram upgrade, stores words without the command, and counts photos only as files', async () => {
    const small = { id: -3001, type: 'group', title: 'Truck 61 · Kai Lund' }, upgraded = { id: -1003001, type: 'supergroup', title: 'Truck 61 · Kai Lund' };
    added(small);
    post(small, { text: '/claim trailer hit at the dock' });
    await read();
    const [before] = await db.query(`SELECT id FROM claim_chats WHERE "chatId" = '-3001'`);
    // Telegram upgrades the group: the old chat names the new id, the new one the old.
    post(small, { migrate_to_chat_id: upgraded.id });
    post(upgraded, { migrate_from_chat_id: small.id });
    const report = (await agent.get('/api/claim-reports').set(headers).expect(200)).body.items[0];
    const label = `R-${String(report.number).padStart(4, '0')}`;
    post(upgraded, { text: `/claim ${label} the dock post bent too` });
    await read();
    expect(await db.query(`SELECT id, "chatId", enabled, "driverName" FROM claim_chats`)).toEqual([{ id: before.id, chatId: '-1003001', enabled: true, driverName: 'Kai Lund' }]);
    expect((await db.query(`SELECT text FROM claim_report_messages WHERE "reportId" = $1 ORDER BY "sentAt", "createdAt"`, [report.id])).map((row: { text: string }) => row.text))
      .toEqual(['trailer hit at the dock', 'the dock post bent too']);
    // A report with no photos gives the claim none: photos are still needed.
    const claim = (await agent.post('/api/claims').set(headers).send({ kind: 'CARGO', description: 'Trailer hit at the dock', reportId: report.id }).expect(201)).body;
    const detail = (await agent.get(`/api/claims/${claim.id}`).set(headers).expect(200)).body;
    expect(detail.evidence[0]).toEqual({ item: 'PHOTOS', state: 'NEEDED', files: 0 });
  });

  it('takes an anonymous admin’s /claim, and moves a group’s settings when a report came in under its new id first', async () => {
    const small = { id: -4001, type: 'group', title: 'Truck 75 · Lee Park' }, upgraded = { id: -1004001, type: 'supergroup', title: 'Truck 75 · Lee Park' };
    added(small);
    await read();
    const [old] = await db.query(`SELECT id, version FROM claim_chats WHERE "chatId" = '-4001'`);
    await agent.patch(`/api/claim-reports/groups/${old.id}`).set(headers).send({ version: old.version, enabled: true, purpose: 'DRIVER', driverName: 'Lee Park', truckNumber: '75' }).expect(200);
    // A report still waiting from before the upgrade.
    post(small, { text: '/claim trailer light out' });
    await read();
    const [{ number: earlier }] = await db.query(`SELECT number FROM claim_reports ORDER BY number DESC LIMIT 1`);
    // The new id's first message arrives before the upgrade notice: it is recorded as a new group, and turns itself on by its name.
    post(upgraded, { text: '/claim door seal torn' }, { id: 777, is_bot: true, username: 'GroupAnonymousBot', first_name: 'Group' });
    // A linked IT group in the same chat (fictional) follows the upgrade too.
    await db.query(`INSERT INTO telegram_groups ("chatId", title, purpose, "linkedBy") VALUES ($1, 'IT', 'IT', $2)`, [String(small.id), manager.id]);
    // Telegram sends the upgrade in both groups; the second must not undo the first.
    post(upgraded, { migrate_from_chat_id: small.id });
    post(small, { migrate_to_chat_id: upgraded.id });
    await read();
    expect((await db.query(`SELECT "chatId" FROM telegram_groups`))).toEqual([{ chatId: String(upgraded.id) }]);
    const groups = await db.query(`SELECT "chatId", enabled, "driverName", "truckNumber", "confirmedAt" IS NOT NULL AS confirmed, "leftAt" IS NOT NULL AS "left" FROM claim_chats ORDER BY "chatId"`);
    expect(groups).toEqual([{ chatId: '-1004001', enabled: true, driverName: 'Lee Park', truckNumber: '75', confirmed: true, left: false },
      { chatId: '-4001', enabled: false, driverName: 'Lee Park', truckNumber: '75', confirmed: true, left: true }]);
    expect(sent.at(-1)!.text).toMatch(/^Saved for the claims team as report R-\d{4}\./);
    // The waiting report moved with the group, so it still takes more from the new id.
    post(upgraded, { text: `#R-${String(earlier).padStart(4, '0')} the bulb is out too` });
    await read();
    expect(sent.at(-1)!.text).toMatch(/^Added to R-\d{4} \(2 messages/);
  });

  it('keeps the settings the manager confirmed last when a group is upgraded, and says so when Check now can’t read', async () => {
    const small = { id: -5001, type: 'group', title: 'Truck 90 · Ray Park' }, upgraded = { id: -1005001, type: 'supergroup', title: 'Truck 90 · Ray Park' };
    added(small); await read();
    const [old] = await db.query(`SELECT id, version FROM claim_chats WHERE "chatId" = '-5001'`);
    await agent.patch(`/api/claim-reports/groups/${old.id}`).set(headers).send({ version: old.version, enabled: true, purpose: 'DRIVER', driverName: 'Ray Park', truckNumber: '90' }).expect(200);
    // The new id shows up first, and the manager sets it up for the driver who drives that truck now.
    added(upgraded); await read();
    const [fresh] = await db.query(`SELECT id, version FROM claim_chats WHERE "chatId" = '-1005001'`);
    await agent.patch(`/api/claim-reports/groups/${fresh.id}`).set(headers).send({ version: fresh.version, enabled: true, purpose: 'DRIVER', driverName: 'Noor Diaz', truckNumber: '90' }).expect(200);
    post(upgraded, { migrate_from_chat_id: small.id });
    post(small, { migrate_to_chat_id: upgraded.id });
    await read();
    expect(await db.query(`SELECT "chatId", "driverName", enabled, "leftAt" IS NOT NULL AS "left" FROM claim_chats WHERE "chatId" IN ('-5001', '-1005001') ORDER BY "chatId"`)).toEqual([
      { chatId: '-1005001', driverName: 'Noor Diaz', enabled: true, left: false }, { chatId: '-5001', driverName: 'Ray Park', enabled: false, left: true }]);
    // Another check holding the read: Check now says so instead of reporting a read.
    const holder = db.createQueryRunner(); await holder.connect();
    await holder.query('SELECT pg_advisory_lock(42002031)');
    try { expect((await agent.post('/api/claim-reports/refresh').set(headers).send({}).expect(503)).body.message).toContain('Another check is still reading'); }
    finally { await holder.query('SELECT pg_advisory_unlock(42002031)'); await holder.release(); }
  }, 60000);

  it('finds out by itself when the token was replaced before this version, with no bot recorded yet', async () => {
    // Production on Dec 4, 2026: the new bot's token went live on the older version, so the stored position is the old bot's
    // and nothing says so. The migration leaves the bot unrecorded; the first check sees an unread update far below the
    // position and starts over, instead of skipping the new bot's messages.
    expect((await db.query('SELECT name FROM migrations ORDER BY id DESC LIMIT 1'))[0].name).toBe('TelegramPollBot1793470000000');
    await db.undoLastMigration(); await db.runMigrations();
    expect(await db.query(`SELECT "botId" FROM telegram_poll_state`)).toEqual([{ botId: null }]);
    added(driverGroup); await read();
    await db.query(`UPDATE telegram_poll_state SET "botId" = NULL, "updateOffset" = $1`, [nextUpdate + 1_000_000]);
    updates.length = 0; // The new bot has only its own messages, numbered far below the old bot's position.
    post(driverGroup, { text: '/claim sent to the new bot (fictional)' });
    await read();
    expect((await db.query(`SELECT count(*)::int AS n FROM claim_reports`))[0].n).toBe(1);
    const [state] = await db.query(`SELECT "botId", "updateOffset" FROM telegram_poll_state`);
    expect(state.botId).toBe(botToken.split(':')[0]);
    expect(Number(state.updateOffset)).toBe(nextUpdate);
  });

  it('reads a new bot from the start after the token is replaced, and keeps the position of the same bot', async () => {
    added(driverGroup);
    // The first check after deploy records the bot that is running; the position is that bot's, so it stays.
    await db.query(`UPDATE telegram_poll_state SET "botId" = NULL, "updateOffset" = $1`, [nextUpdate]);
    post(driverGroup, { text: '/claim first message (fictional)' });
    await read();
    expect(await db.query(`SELECT "botId" FROM telegram_poll_state`)).toEqual([{ botId: botToken.split(':')[0] }]);
    expect((await db.query(`SELECT count(*)::int AS n FROM claim_reports`))[0].n).toBe(1);
    // The position belonged to another bot, far past this bot's numbers: without starting over, this message would be skipped.
    updates.length = 0; // A new bot has none of the old bot's messages.
    await db.query(`UPDATE telegram_poll_state SET "botId" = '99999999', "updateOffset" = $1`, [nextUpdate + 1_000_000]);
    post(driverGroup, { text: '/claim after the swap (fictional)' });
    await read();
    expect((await db.query(`SELECT count(*)::int AS n FROM claim_reports`))[0].n).toBe(2);
    const [state] = await db.query(`SELECT "botId", "updateOffset" FROM telegram_poll_state`);
    expect(state.botId).toBe(botToken.split(':')[0]);
    expect(Number(state.updateOffset)).toBe(nextUpdate);
  });

  it('confirms whose group it is and keeps the keyword list', async () => {
    added(driverGroup);
    await read();
    const page = (await agent.get('/api/claim-reports/groups').set(headers).expect(200)).body;
    const group = page.chats[0];
    await agent.patch(`/api/claim-reports/groups/${group.id}`).set(headers).send({ version: group.version, enabled: true }).expect(400);
    await agent.patch(`/api/claim-reports/groups/${group.id}`).set(headers).send({ version: group.version, enabled: true, purpose: 'DRIVER', driverName: 'Sam Rivera', truckNumber: '118' }).expect(200);
    expect((await db.query(`SELECT "truckNumber", "confirmedAt" IS NOT NULL AS confirmed FROM claim_chats`))[0]).toEqual({ truckNumber: '118', confirmed: true });
    await agent.patch('/api/claim-reports/settings').set(headers).send({ version: page.settings.version, keywords: ['Dent', ' dent ', 'crash'], keywordsOn: false, autoDriverGroups: true, driverPattern: 'Truck' }).expect(400);
    await agent.patch('/api/claim-reports/settings').set(headers).send({ version: page.settings.version, keywords: ['Dent', ' dent ', 'crash'], keywordsOn: false, autoDriverGroups: true, driverPattern: 'Truck <number> · <driver>' }).expect(200);
    expect((await db.query(`SELECT keywords, "keywordsOn" FROM claim_settings`))[0]).toEqual({ keywords: ['dent', 'crash'], keywordsOn: false });
    // With keywords off, a keyword in a group turned on is dropped too.
    post(driverGroup, { text: 'small dent on the trailer door' });
    await read();
    expect(Number((await db.query(`SELECT count(*) FROM claim_reports`))[0].count)).toBe(0);
  });
});
