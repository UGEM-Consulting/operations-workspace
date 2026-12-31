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
import { OnboardingModule } from '../src/modules/onboarding/onboarding.module';
import { ItModule } from '../src/modules/it/it.module';
import { SystemHealthModule, SystemHealthService } from '../src/modules/health/system-health';
import { EmailService } from '../src/modules/email/email.service';
import { Notifications1792800000000 } from '../src/database/migrations/1792800000000-Notifications';
import { clearTables } from './clear-tables';
type Agent = ReturnType<typeof request.agent>;
const integration = process.env.TEST_DATABASE_URL ? describe : describe.skip;
integration('New-hire and staff notifications (disposable PostgreSQL)', () => {
  let app: INestApplication, db: DataSource, closeSessions: () => Promise<void>, telegram: Server;
  let env: ReturnType<typeof validateEnvironment>, headers: Record<string, string>;
  const password = randomBytes(24).toString('base64url'), botToken = `12345678:${randomBytes(24).toString('base64url')}`;
  // A local fake of the Telegram Bot API and a captured mailbox; background work is awaited by settle().
  const updates: { update_id: number; message: unknown }[] = [], messages: { chat_id: string; text: string }[] = [];
  const codes: { code: string }[] = [], emails: { to: string; subject: string; text: string }[] = [], tasks: Promise<void>[] = [];
  const email = { enabled: true, staffCodesEnabled: false, onModuleInit: () => undefined, onApplicationShutdown: async () => undefined,
    sendVerificationCode: async (_to: string, code: string) => { codes.push({ code }); return true; },
    sendStatusUpdate: async (to: string, content: { subject: string; text: string }) => { emails.push({ to, subject: content.subject, text: content.text }); return true as const; },
    runInBackground: (task: () => Promise<void>) => { tasks.push(task()); } };
  const settle = async () => { while (tasks.length) await Promise.all(tasks.splice(0)); };
  const users: Record<'manager' | 'it' | 'it2', User> = {} as never;
  const agents: Record<'manager' | 'it' | 'it2', Agent> = {} as never;
  const answers = { firstName: 'Fictional', lastName: 'Applicant', personalPhoneNumber: '+1 202 555 0123', preferredAmericanFirstName: 'Alex', preferredAmericanLastName: 'Demo',
    telegram: 'fictional_demo', mcName: 'Not listed', teamLead: 'Not listed', jobTitle: 'Dispatcher' };
  let nextUpdate = 500, telegramDown = false;
  const send = (text: string, chat: number) => updates.push({ update_id: nextUpdate++, message: { text, chat: { id: chat, type: 'private' }, from: { username: `fictional_${chat}` } } });
  async function connectStaff(key: 'manager' | 'it' | 'it2', chat: number) {
    const link = await agents[key].post('/api/staff/telegram/connect').set(headers).send({}).expect(200);
    send(`/start ${link.body.url.split('start=')[1]}`, chat);
    return (await agents[key].post('/api/staff/telegram/check').set(headers).send({}).expect(200)).body;
  }
  async function submitted(address: string) {
    const inv = await agents.manager.post('/api/onboarding/invitations').set(headers).send({}).expect(201);
    const applicant = request.agent(app.getHttpServer()), token = inv.body.url.split('#').pop() as string;
    const begin = await applicant.post('/api/applicant/begin').set(headers).send({ token, email: address }).expect(201); await settle();
    const verified = await applicant.post('/api/applicant/verify').set(headers).send({ challengeId: begin.body.challengeId, code: codes.at(-1)!.code }).expect(201);
    await applicant.patch('/api/applicant/draft').set(headers).send({ version: 0, ...answers }).expect(200);
    await applicant.post('/api/applicant/submit').set(headers).send({ version: 1, ...answers, accurate: true }).expect(201);
    await settle();
    return { applicant, id: verified.body.applicationId as string };
  }
  const approve = (id: string) => agents.manager.post(`/api/onboarding/applications/${id}/reviews`).set(headers)
    .send({ version: 2, decisionType: 'APPROVE', confirmed: true, employmentConfirmed: true, employment: { mcName: 'Northwind Freight', teamLead: 'Independent', jobTitle: 'Dispatcher' } }).expect(201);
  const deliveries = () => db.query(`SELECT kind, "recipientId", "applicationId", channel, status, "failureCode" FROM notification_deliveries ORDER BY "createdAt", kind, channel`);

  beforeAll(async () => {
    telegram = createServer((req, res) => { let body = ''; req.on('data', chunk => { body += chunk; }); req.on('end', () => {
      const input = JSON.parse(body || '{}'), method = req.url?.split('/').pop(), reply = (status: number, data: unknown) => { res.writeHead(status, { 'content-type': 'application/json' }); res.end(JSON.stringify(data)); };
      if (req.url?.split('/')[1] !== `bot${botToken}`) return reply(401, { ok: false });
      if (method === 'getUpdates' && telegramDown) return reply(500, { ok: false });
      if (method === 'getUpdates') return reply(200, { ok: true, result: updates.filter(update => update.update_id >= input.offset).slice(0, input.limit ?? 100) });
      if (method === 'sendMessage') { messages.push({ chat_id: String(input.chat_id), text: input.text }); return reply(200, { ok: true, result: {} }); }
      reply(404, { ok: false }); }); });
    await new Promise<void>(resolve => telegram.listen(0, '127.0.0.1', resolve));
    env = validateEnvironment({ NODE_ENV: 'test', DATABASE_URL: process.env.TEST_DATABASE_URL ?? 'postgresql://localhost/operations_m2_test', CORS_ORIGINS: 'http://localhost:3000',
      WEB_ORIGIN: 'http://localhost:3000', SESSION_SECRET: randomBytes(32).toString('hex'), BFF_SHARED_SECRET: randomBytes(32).toString('hex'), SESSION_TTL_SECONDS: 3600,
      EMAIL_DELIVERY: 'smtp', SMTP_HOST: 'localhost', SMTP_PORT: '1025', EMAIL_FROM: 'Operations <sender@example.test>',
      TELEGRAM_DELIVERY: 'bot', TELEGRAM_BOT_TOKEN: botToken, TELEGRAM_BOT_USERNAME: 'ugem_updates_bot', TELEGRAM_API_BASE: `http://127.0.0.1:${(telegram.address() as AddressInfo).port}` });
    headers = { 'x-workspace-key': env.BFF_SHARED_SECRET, origin: env.WEB_ORIGIN, 'x-csrf-protection': '1' };
    if (!new URL(env.DATABASE_URL).pathname.endsWith('_test')) throw new Error('Dedicated _test database required');
    db = await new DataSource(databaseOptions(env)).initialize(); await db.runMigrations();
    const module = await Test.createTestingModule({ imports: [ConfigModule.forRoot({ isGlobal: true, ignoreEnvFile: true, load: [() => env] }), TypeOrmModule.forRoot(databaseOptions(env)), AuthModule, OnboardingModule, ItModule, SystemHealthModule] })
      .overrideProvider(EmailService).useValue(email).compile();
    app = module.createNestApplication(); closeSessions = installSessions(app, env); configureApp(app, env.CORS_ORIGINS); await app.init();
  }, 30000);
  beforeEach(async () => {
    await settle(); emails.length = 0; messages.length = 0;
    await clearTables(db, 'TRUNCATE users, staff_sessions, applicant_sessions, login_attempts, invitations CASCADE');
    await db.query(`UPDATE telegram_poll_state SET "updateOffset" = $1`, [nextUpdate]);
    const passwordHash = await hashPassword(password);
    for (const [key, role] of [['manager', Role.DISPATCHER_MANAGER], ['it', Role.IT_SPECIALIST], ['it2', Role.IT_SPECIALIST]] as const) {
      users[key] = await db.getRepository(User).save({ firstName: 'Fictional', lastName: 'Staff', email: `notify.${key}@example.test`, role, status: UserStatus.ACTIVE, passwordHash });
      agents[key] = request.agent(app.getHttpServer());
      await agents[key].post('/api/auth/login').set(headers).send({ email: users[key].email, password }).expect(200);
    }
  });
  afterAll(async () => { await settle(); if (closeSessions) await closeSessions(); if (app) await app.close(); if (db?.isInitialized) { await clearTables(db, 'TRUNCATE invitations CASCADE'); await db.destroy(); } telegram?.close(); });

  it('connects a staff member’s Telegram once per link and alerts the assigned manager when an application is submitted', async () => {
    expect((await agents.manager.get('/api/staff/telegram').set(headers).expect(200)).body).toEqual({ available: true, connected: false, username: null, alerts: ['REVIEW_WAITING', 'LB_SEAT_ASKED'] });
    expect((await agents.it.get('/api/staff/telegram').set(headers).expect(200)).body.alerts).toEqual(['IT_SETUP_WAITING', 'IT_REMOVAL_WAITING', 'IT_LEAVE', 'LB_SEAT_WAITING', 'IT_ACCOUNT_WAITING', 'IT_SIGN_IN_WAITING', 'IT_REMOVAL_OVERDUE', 'IT_HELP_WAITING', 'IT_HELP_URGENT', 'IT_HELP_POSSIBLE', 'IT_HELP_PASSWORD']);
    expect(await connectStaff('manager', 901)).toMatchObject({ connected: true, username: 'fictional_901' });
    expect(messages).toEqual([{ chat_id: '901', text: expect.stringMatching(/^Connected\. You will get UGEM Workspace alerts here/) }]);
    messages.length = 0;
    const { id } = await submitted('notify.hire@example.test');
    expect(messages).toEqual([{ chat_id: '901', text: `An application is waiting for your review in UGEM Workspace.\n\nhttp://localhost:3000/onboarding/applications/${id}` }]);
    // No names, phone numbers or other answers in the alert.
    expect(messages[0].text).not.toMatch(/Fictional|Alex|555|Independent/);
    expect(await deliveries()).toEqual([{ kind: 'REVIEW_WAITING', recipientId: users.manager.id, applicationId: null, channel: 'TELEGRAM', status: 'SENT', failureCode: null }]);
  });

  it('alerts each connected IT specialist on approval and records the others as not connected', async () => {
    await connectStaff('it', 902);
    const { id } = await submitted('notify.approved@example.test');
    messages.length = 0;
    await approve(id); await settle();
    const [request] = await db.query(`SELECT id FROM it_onboarding_requests WHERE "applicationId" = $1`, [id]);
    expect(messages).toEqual([{ chat_id: '902', text: `A new IT setup checklist is waiting in UGEM Workspace.\n\nhttp://localhost:3000/it/tasks/${request.id}` }]);
    const rows = (await deliveries()).filter((row: { kind: string }) => row.kind === 'IT_SETUP_WAITING');
    expect(rows).toEqual(expect.arrayContaining([
      { kind: 'IT_SETUP_WAITING', recipientId: users.it.id, applicationId: null, channel: 'TELEGRAM', status: 'SENT', failureCode: null },
      { kind: 'IT_SETUP_WAITING', recipientId: users.it2.id, applicationId: null, channel: 'TELEGRAM', status: 'SKIPPED', failureCode: 'NOT_CONNECTED' }]));
    // The manager never connected Telegram, so the review alert was skipped, not sent.
    expect((await deliveries()).find((row: { kind: string }) => row.kind === 'REVIEW_WAITING')).toMatchObject({ status: 'SKIPPED', failureCode: 'NOT_CONNECTED' });
    // Section 67 part 2: System health's Try again sends a failed alert at once, through the usual sender, once.
    await db.query(`UPDATE notification_deliveries SET status = 'FAILED', "failureCode" = 'MAX_ATTEMPTS', attempts = 5 WHERE kind = 'IT_SETUP_WAITING' AND "recipientId" = $1`, [users.it.id]);
    const [failed] = await db.query(`SELECT id FROM notification_deliveries WHERE kind = 'IT_SETUP_WAITING' AND "recipientId" = $1`, [users.it.id]);
    messages.length = 0;
    const health = app.get(SystemHealthService);
    await health.retry({ id: users.manager.id }, { outbox: 'STAFF', id: failed.id }); await settle();
    expect(messages).toEqual([{ chat_id: '902', text: expect.stringContaining('A new IT setup checklist is waiting') }]);
    expect(await db.query(`SELECT status, attempts, "retriedBy" FROM notification_deliveries WHERE id = $1`, [failed.id])).toEqual([{ status: 'SENT', attempts: 1, retriedBy: users.manager.id }]);
    await db.query(`UPDATE notification_deliveries SET status = 'FAILED' WHERE id = $1`, [failed.id]);
    await expect(health.retry({ id: users.manager.id }, { outbox: 'STAFF', id: failed.id })).rejects.toThrow('can’t be tried again');
  });

  it('sends IT’s alerts to the administrator while no IT specialist is on Telegram, and stops once one is', async () => {
    // The user's decision 2026-12-09: one person is IT and the only administrator.
    const admin = await db.getRepository(User).save({ firstName: 'Fictional', lastName: 'Admin', email: 'notify.admin@example.test', role: Role.SYSTEM_ADMIN, status: UserStatus.ACTIVE, passwordHash: await hashPassword(password) });
    await db.query(`INSERT INTO staff_telegram_links ("userId", "chatId", "linkedAt") VALUES ($1, '906', now())`, [admin.id]);
    await db.query(`UPDATE users SET status = 'INACTIVE' WHERE role = 'IT_SPECIALIST'`);
    const { id } = await submitted('notify.noit@example.test');
    messages.length = 0;
    await approve(id); await settle();
    const [request] = await db.query(`SELECT id FROM it_onboarding_requests WHERE "applicationId" = $1`, [id]);
    expect(messages).toEqual([{ chat_id: '906', text: `A new IT setup checklist is waiting in UGEM Workspace.

http://localhost:3000/it/tasks/${request.id}` }]);
    expect((await deliveries()).filter((row: { kind: string }) => row.kind === 'IT_SETUP_WAITING')).toEqual([{ kind: 'IT_SETUP_WAITING', recipientId: admin.id, applicationId: null, channel: 'TELEGRAM', status: 'SENT', failureCode: null }]);
    // The user's decision 2026-12-10: an IT specialist who isn't on Telegram can't be reached, so the administrator still gets them.
    await db.query(`UPDATE users SET status = 'ACTIVE' WHERE id = $1`, [users.it.id]);
    const sweep = async () => { app.get((await import('../src/modules/updates/notifications.service')).NotificationsService).sweep(); await settle(); };
    const waiting = () => db.query(`INSERT INTO notification_deliveries (kind, "recipientId", "referenceId", channel, status, "createdAt") VALUES ('IT_SETUP_WAITING', $1, $2, 'TELEGRAM', 'PENDING', now() - interval '1 hour')`, [admin.id, request.id]);
    messages.length = 0; await waiting(); await sweep();
    expect(messages).toEqual([{ chat_id: '906', text: expect.stringContaining('A new IT setup checklist is waiting') }]);
    // Section 93: the setup-complete email, this outbox's only one: refused by the email server it ends at once, and with no connection it waits for its next try.
    for (const [code, status] of [['EMAIL_REFUSED', 'FAILED'], ['ECONNECTION', 'PENDING']]) {
      const [{ id: row }] = await db.query(`INSERT INTO notification_deliveries (kind, "applicationId", "referenceId", channel, status, "createdAt") VALUES ('SETUP_COMPLETE', $1, $2, 'EMAIL', 'PENDING', now() - interval '1 hour') RETURNING id`, [id, request.id]);
      const refused = jest.spyOn(email, 'sendStatusUpdate').mockResolvedValueOnce(code as never);
      await sweep(); refused.mockRestore();
      expect(await db.query('SELECT status, attempts, "failureCode" FROM notification_deliveries WHERE id = $1', [row])).toEqual([{ status, attempts: 1, failureCode: code }]);
      await db.query('DELETE FROM notification_deliveries WHERE id = $1', [row]);
    }
    // Checked again when sent: once an IT specialist connects Telegram, an alert still waiting for the administrator is skipped.
    await db.query('DELETE FROM notification_deliveries');
    await db.query(`INSERT INTO staff_telegram_links ("userId", "chatId", "linkedAt") VALUES ($1, '907', now())`, [users.it.id]);
    messages.length = 0; await waiting(); await sweep();
    expect(messages).toHaveLength(0);
    expect(await db.query(`SELECT status, "failureCode" FROM notification_deliveries WHERE "createdAt" < now() - interval '30 minutes'`)).toEqual([{ status: 'SKIPPED', failureCode: 'NOT_RECIPIENT' }]);
  });

  it('tells the new hire their accounts are ready, on their chosen channels, when IT completes setup', async () => {
    const { applicant, id } = await submitted('notify.ready@example.test');
    await applicant.patch('/api/applicant/updates').set(headers).send({ email: true, telegram: true }).expect(200);
    const link = await applicant.post('/api/applicant/updates/telegram').set(headers).send({}).expect(201);
    send(`/start ${link.body.url.split('start=')[1]}`, 903);
    await applicant.post('/api/applicant/updates/telegram/check').set(headers).send({}).expect(201);
    await approve(id); await settle();
    const [request] = await db.query(`SELECT id FROM it_onboarding_requests WHERE "applicationId" = $1`, [id]);
    emails.length = 0; messages.length = 0;
    let data = await agents.it.patch(`/api/it/onboarding/${request.id}/contact`).set(headers)
      .send({ version: 0, workPhoneVerified: false, assignedRingCentralPhoneNumber: '+1 202 555 0190', companyEmail: 'alex.demo@example.test' }).expect(200);
    for (const task of data.body.tasks) {
      data = await agents.it.patch(`/api/it/onboarding/${request.id}/tasks/${task.key}`).set(headers).send({ version: data.body.request.version, status: 'COMPLETED' }).expect(200);
      if (!data.body.request.completedAt) { await settle(); expect(emails).toHaveLength(0); }
    }
    await settle();
    expect(emails).toEqual([{ to: 'notify.ready@example.test', subject: 'Your UGEM work accounts are ready', text: expect.stringContaining('Look for an invitation email from Google') }]);
    expect(messages).toEqual([{ chat_id: '903', text: expect.stringContaining('check your Spam folder') }]);
    // Never the company address, names or phone numbers.
    for (const text of [emails[0].text, messages[0].text]) expect(text).not.toMatch(/alex\.demo|Alex|555|Fictional/);
  });

  it('makes no connect link for a request that began before they were signed out everywhere (section 92)', async () => {
    const service = app.get((await import('../src/modules/updates/notifications.service')).NotificationsService);
    const before = await db.getRepository(User).createQueryBuilder('user').addSelect('user.authVersion').where('user.id = :id', { id: users.it2.id }).getOneOrFail();
    await service.telegramConnectLink(before);
    const links = () => db.query('SELECT count(*)::int AS n FROM staff_telegram_link_tokens WHERE "userId" = $1', [users.it2.id]);
    const made = await links();
    await db.query('UPDATE users SET "authVersion" = "authVersion" + 1 WHERE id = $1', [users.it2.id]);
    try {
      await expect(service.telegramConnectLink(before)).rejects.toMatchObject({ status: 401 });
      expect(await links()).toEqual(made);
    } finally { await db.query('UPDATE users SET "authVersion" = "authVersion" - 1 WHERE id = $1', [users.it2.id]); }
  });

  // Section 105 slice 1a.
  const connect = async (key: 'manager' | 'it' | 'it2') => (await agents[key].post('/api/staff/telegram/connect').set(headers).send({}).expect(200)).body.url.split('start=')[1] as string;
  const check = async (key: 'manager' | 'it' | 'it2') => (await agents[key].post('/api/staff/telegram/check').set(headers).send({}).expect(200)).body as { connected: boolean; username: string | null };
  const liveLinks = async (id: string) => (await db.query('SELECT count(*)::int AS n FROM staff_telegram_link_tokens WHERE "userId" = $1 AND "consumedAt" IS NULL', [id]))[0].n as number;
  /** A help request someone wrote in their private chat, open unless closed. */
  async function askedIn(chat: number, userId: string, over: Record<string, unknown> = {}) {
    const row = { status: 'WAITING_IT', chatKind: 'PRIVATE', chatId: String(chat), privateChatId: String(chat), askerTelegramId: String(chat), askerUserId: userId, matchedBy: 'STAFF', ...over }, keys = Object.keys(row);
    const [ticket] = await db.query(`INSERT INTO help_tickets (${keys.map(key => `"${key}"`)}) VALUES (${keys.map((_, i) => '$' + (i + 1))}) RETURNING id`, Object.values(row));
    return ticket.id as string;
  }
  const request105 = async (id: string) => (await db.query(`SELECT t.status, t."chatKind", t."chatId", t."privateChatId", (SELECT string_agg(m.text, '|') FROM help_messages m WHERE m."ticketId" = t.id AND m.author = 'BOT') AS note FROM help_tickets t WHERE t.id = $1`, [id]))[0];
  const cut = (why: string) => ({ status: 'WAITING_IT', chatKind: 'NONE', chatId: null, privateChatId: null, note: `${why}, so answers are not sent there any more. Call them or see them in person.` });
  const kept = (chat: number) => ({ status: 'WAITING_IT', chatKind: 'PRIVATE', chatId: String(chat), privateChatId: String(chat), note: null });

  it('cuts the chat off from IT’s answers on Disconnect and /stop, and says which on the open requests', async () => {
    await db.query('DELETE FROM help_tickets');
    await connectStaff('manager', 911); await connectStaff('it', 912);
    await db.query('INSERT INTO help_telegram_people ("telegramId", "userId") VALUES (911, $1)', [users.manager.id]);
    const open = await askedIn(911, users.manager.id, { status: 'WAITING_THEM', waitingSince: new Date() }), closed = await askedIn(911, users.manager.id, { status: 'DONE', closedAt: new Date(), closedHow: 'FIXED' }), other = await askedIn(912, users.it.id);
    expect((await agents.manager.post('/api/staff/telegram/disconnect').set(headers).send({}).expect(200)).body.connected).toBe(false);
    expect(await request105(open)).toEqual(cut('They disconnected their Telegram'));
    expect(await request105(closed)).toEqual({ status: 'DONE', chatKind: 'NONE', chatId: null, privateChatId: null, note: null });
    expect(await request105(other)).toEqual(kept(912));
    expect(await db.query('SELECT 1 FROM help_telegram_people WHERE "userId" = $1', [users.manager.id])).toEqual([]);
    // Again, with nothing connected: nothing changes.
    await agents.manager.post('/api/staff/telegram/disconnect').set(headers).send({}).expect(200);
    messages.length = 0;
    send('/stop', 912); await check('it');
    expect(await request105(other)).toEqual(cut('They disconnected their Telegram'));
    expect(messages.map(message => message.text)).toEqual(['You will no longer get UGEM updates here. IT’s answers stop coming here too. Your open requests stay with IT.']);
    // With no open request, and in a chat that is nobody's, only the usual words.
    messages.length = 0;
    const stranger = await askedIn(913, users.it2.id);
    send('/stop', 913); await check('it');
    expect(messages.map(message => message.text)).toEqual(['You will no longer get UGEM updates here.']);
    expect(await request105(stranger)).toEqual(kept(913));
  });

  it('never says the asker disconnected when the forwarder did, and leaves what IT forwarded waiting for them', async () => {
    await db.query('DELETE FROM help_tickets');
    await connectStaff('it', 915); await connectStaff('manager', 916);
    const forward = { source: 'FORWARD', askerTelegramId: '917', askerUserId: null, matchedBy: 'NONE', status: 'WAITING_THEM', waitingSince: new Date() };
    const quiet = await askedIn(915, users.it.id, { ...forward, contactTelegramId: '915', quiet: true }), colleagues = await askedIn(916, users.manager.id, { ...forward, contactTelegramId: '916' });
    messages.length = 0;
    send('/stop', 915); await check('it');
    expect(messages.map(message => message.text)).toEqual(['You will no longer get UGEM updates here.']);
    expect(await request105(quiet)).toEqual({ status: 'WAITING_THEM', chatKind: 'NONE', chatId: null, privateChatId: null, note: null });
    await agents.manager.post('/api/staff/telegram/disconnect').set(headers).send({}).expect(200);
    expect(await request105(colleagues)).toEqual(cut('Whoever forwarded this disconnected their Telegram'));
  });

  it('cuts off the old chat when someone connects a different one, or the chat moves to another account, never the same chat again', async () => {
    await db.query('DELETE FROM help_tickets');
    await connectStaff('manager', 921);
    const first = await askedIn(921, users.manager.id);
    await connectStaff('manager', 921);
    expect(await request105(first)).toEqual(kept(921));
    // A different chat: the old one is cut off, the new one gets alerts.
    expect(await connectStaff('manager', 922)).toMatchObject({ connected: true, username: 'fictional_922' });
    expect(await request105(first)).toEqual(cut('They connected a different Telegram'));
    // Both at once: the IT specialist leaves chat 923 for the manager's chat 922.
    await connectStaff('it', 923);
    const managers = await askedIn(922, users.manager.id), its = await askedIn(923, users.it.id);
    expect(await connectStaff('it', 922)).toMatchObject({ connected: true });
    expect(await request105(managers)).toEqual(cut('Their Telegram was connected to another workspace account'));
    expect(await request105(its)).toEqual(cut('They connected a different Telegram'));
    expect(await db.query('SELECT "userId", "chatId" FROM staff_telegram_links')).toEqual([{ userId: users.it.id, chatId: '922' }]);
  });

  it('lets only the newest connect link work, and still counts Start pressed on the one before', async () => {
    const older = await connect('manager'), others = await connect('it'), newest = await connect('manager');
    expect(await liveLinks(users.manager.id)).toBe(1);
    messages.length = 0;
    send(`/start ${older}`, 931);
    expect((await check('manager')).connected).toBe(false);
    expect(messages.at(-1)?.text).toContain('a newer one replaced it');
    send(`/start ${newest}`, 931);
    expect((await check('manager')).connected).toBe(true);
    // Someone else's link still works.
    send(`/start ${others}`, 932);
    expect((await check('it')).connected).toBe(true);
    // Start pressed, then a new link asked for before the bot read it.
    send(`/start ${await connect('it2')}`, 933);
    await connect('it2');
    expect((await agents.it2.get('/api/staff/telegram').set(headers).expect(200)).body.connected).toBe(true);
  });

  it('waits for a check that is reading Start on the link before, and makes a link when Telegram can’t be read', async () => {
    const before = await connect('it2'), reading = db.createQueryRunner();
    await reading.connect();
    let asked: Promise<string>;
    try {
      await reading.query('SELECT pg_advisory_lock(42002031)');
      send(`/start ${before}`, 941);
      asked = connect('it2');
      await new Promise(resolve => setTimeout(resolve, 700));
      expect(await liveLinks(users.it2.id)).toBe(1);
    } finally { await reading.query('SELECT pg_advisory_unlock(42002031)'); await reading.release(); }
    await asked;
    expect((await agents.it2.get('/api/staff/telegram').set(headers).expect(200)).body).toMatchObject({ connected: true, username: 'fictional_941' });
    telegramDown = true;
    try { await connect('manager'); } finally { telegramDown = false; }
    expect(await liveLinks(users.manager.id)).toBe(1);
  });

  it('leaves one working link when two are asked for at once, and never waits for one the bot is using', async () => {
    await Promise.all([connect('manager'), connect('manager'), connect('manager')]);
    expect(await liveLinks(users.manager.id)).toBe(1);
    const bot = db.createQueryRunner();
    await bot.connect(); await bot.startTransaction();
    try {
      const [using] = await bot.query('SELECT id FROM staff_telegram_link_tokens WHERE "userId" = $1 AND "consumedAt" IS NULL FOR UPDATE', [users.manager.id]);
      await connect('manager');
      await bot.query('UPDATE staff_telegram_link_tokens SET "consumedAt" = now() WHERE id = $1', [using.id]);
      await bot.commitTransaction();
    } finally { if (bot.isTransactionActive) await bot.rollbackTransaction(); await bot.release(); }
    expect(await liveLinks(users.manager.id)).toBe(1);
  });

  it('stops, moves and refuses connections safely, and does not alert someone who left', async () => {
    await connectStaff('manager', 904);
    // Connecting the same chat to another account moves it; /stop removes it.
    await connectStaff('it', 904);
    expect((await agents.manager.get('/api/staff/telegram').set(headers).expect(200)).body.connected).toBe(false);
    send('/stop', 904);
    expect((await agents.it.post('/api/staff/telegram/check').set(headers).send({}).expect(200)).body.connected).toBe(false);
    // Disconnect, and a deactivated manager receives nothing.
    await connectStaff('manager', 905);
    await db.query(`UPDATE users SET status = 'INACTIVE' WHERE id = $1`, [users.manager.id]);
    messages.length = 0;
    await db.query(`INSERT INTO notification_deliveries (kind, "recipientId", "referenceId", channel, status, "createdAt") VALUES ('REVIEW_WAITING', $1, gen_random_uuid(), 'TELEGRAM', 'PENDING', now() - interval '1 hour')`, [users.manager.id]);
    app.get((await import('../src/modules/updates/notifications.service')).NotificationsService).sweep(); await settle();
    expect(messages).toHaveLength(0);
    expect((await deliveries()).at(-1)).toMatchObject({ status: 'FAILED', failureCode: 'INACTIVE' });
    await agents.it.post('/api/staff/telegram/disconnect').set({ ...headers, 'x-csrf-protection': '' }).send({}).expect(403);
    const runner = db.createQueryRunner();
    try { await expect(new Notifications1792800000000().down(runner)).rejects.toThrow('Cannot discard staff Telegram connections'); } finally { await runner.release(); }
  });
});
