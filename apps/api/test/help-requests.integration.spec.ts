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
import { HelpService } from '../src/modules/it/help';
import { EmailService } from '../src/modules/email/email.service';
import { UpdatesService } from '../src/modules/updates/updates.service';
import { completeMfa, enrolForTest } from './mfa-helpers';
type Agent = ReturnType<typeof request.agent>;
type Key = 'admin' | 'it';
const integration = process.env.TEST_DATABASE_URL ? describe : describe.skip;

// Section 69: IT help requests from Telegram, driven through a local fake of the Bot API with fictional people only.
integration('IT help requests from Telegram (disposable PostgreSQL)', () => {
  let app: INestApplication, db: DataSource, closeSessions: () => Promise<void>, telegram: Server;
  let env: ReturnType<typeof validateEnvironment>, headers: Record<string, string>;
  const password = randomBytes(24).toString('base64url'), botToken = `12345678:${randomBytes(24).toString('base64url')}`;
  type Sent = { method: string; chat_id: string; text?: string; keyboard?: { text: string; callback_data?: string; url?: string }[][]; message_id?: number; forceReply?: boolean };
  const updates: Record<string, unknown>[] = [], sent: Sent[] = [], cannotDelete = new Set<string>();
  const tasks: Promise<void>[] = [];
  const email = { enabled: false, staffCodesEnabled: false, onModuleInit: () => undefined, onApplicationShutdown: async () => undefined,
    sendVerificationCode: async () => true, sendStatusUpdate: async () => true as const, runInBackground: (task: () => Promise<void>) => { tasks.push(task()); } };
  const users: Record<Key, User> = {} as never, agents: Record<Key, Agent> = {} as never;
  let nextUpdate = 5000, nextMessage = 100;
  const dispatch = { id: -2001, type: 'supergroup', title: 'Dispatch managers' }, team = { id: -2002, type: 'supergroup', title: 'Avery team' };
  const from = (id: number, username = `fictional_${id}`) => ({ id, username, first_name: 'Fictional', last_name: `Person ${id}` });
  const say = (chat: { id: number; type: string }, text: string, who = from(77), extra: Record<string, unknown> = {}) => {
    const message_id = nextMessage++;
    updates.push({ update_id: nextUpdate++, message: { message_id, text, chat, from: who, ...extra } });
    return message_id;
  };
  const replyTo = (chat: { id: number; type: string }, botMessageId: number, text: string, who = from(77)) =>
    say(chat, text, who, { reply_to_message: { message_id: botMessageId, chat, from: { id: 12345678, is_bot: true, username: 'ugem_updates_bot' } } });
  const tap = (chat: { id: number; type: string }, messageId: number, data: string, who = from(77)) =>
    updates.push({ update_id: nextUpdate++, callback_query: { id: `tap${nextUpdate}`, from: who, data, message: { message_id: messageId, chat } } });
  const read = async () => { await app.get(UpdatesService).pollTelegram(); await app.get(UpdatesService, { strict: false }).claimBotIdle(); };
  const ticket = async (number = 1) => (await db.query(`SELECT * FROM help_tickets WHERE number = $1`, [number]))[0];
  const lastBot = (chat: { id: number }) => [...sent].reverse().find(item => item.method === 'sendMessage' && item.chat_id === String(chat.id))!;

  beforeAll(async () => {
    telegram = createServer((req, res) => { let body = ''; req.on('data', chunk => { body += chunk; }); req.on('end', () => {
      const input = JSON.parse(body || '{}'), method = req.url?.split('/').pop() ?? '', reply = (status: number, data: unknown) => { res.writeHead(status, { 'content-type': 'application/json' }); res.end(JSON.stringify(data)); };
      if (req.url?.split('/')[1] !== `bot${botToken}`) return reply(401, { ok: false });
      if (method === 'getUpdates') return reply(200, { ok: true, result: updates.filter(update => (update.update_id as number) >= input.offset).slice(0, input.limit ?? 100) });
      if (method === 'deleteMessage' && cannotDelete.has(String(input.chat_id))) return reply(400, { ok: false, description: 'Bad Request: message can\'t be deleted' });
      const message_id = nextMessage++;
      sent.push({ method, chat_id: String(input.chat_id), text: input.text, keyboard: input.reply_markup?.inline_keyboard, message_id, forceReply: !!input.reply_markup?.force_reply });
      reply(200, { ok: true, result: method === 'sendMessage' ? { message_id } : true }); }); });
    await new Promise<void>(resolve => telegram.listen(0, '127.0.0.1', resolve));
    env = validateEnvironment({ NODE_ENV: 'test', DATABASE_URL: process.env.TEST_DATABASE_URL ?? 'postgresql://localhost/operations_m2_test', CORS_ORIGINS: 'http://localhost:3000',
      WEB_ORIGIN: 'http://localhost:3000', SESSION_SECRET: randomBytes(32).toString('hex'), BFF_SHARED_SECRET: randomBytes(32).toString('hex'), SESSION_TTL_SECONDS: 3600, MFA_ENCRYPTION_KEY: randomBytes(32).toString('base64'),
      TELEGRAM_DELIVERY: 'bot', TELEGRAM_BOT_TOKEN: botToken, TELEGRAM_BOT_USERNAME: 'ugem_updates_bot', TELEGRAM_API_BASE: `http://127.0.0.1:${(telegram.address() as AddressInfo).port}` });
    headers = { 'x-workspace-key': env.BFF_SHARED_SECRET, origin: env.WEB_ORIGIN, 'x-csrf-protection': '1' };
    if (!new URL(env.DATABASE_URL).pathname.endsWith('_test')) throw new Error('Dedicated _test database required');
    db = await new DataSource(databaseOptions(env)).initialize(); await db.runMigrations();
    const module = await Test.createTestingModule({ imports: [ConfigModule.forRoot({ isGlobal: true, ignoreEnvFile: true, load: [() => env] }), TypeOrmModule.forRoot(databaseOptions(env)), AuthModule, OnboardingModule, ItModule] })
      .overrideProvider(EmailService).useValue(email).compile();
    app = module.createNestApplication(); closeSessions = installSessions(app, env); configureApp(app, env.CORS_ORIGINS); await app.init();
  }, 30000);
  beforeEach(async () => {
    sent.length = 0; cannotDelete.clear();
    await db.query('TRUNCATE users, staff_sessions, login_attempts, mcs, teams, telegram_groups, telegram_group_deliveries, notification_deliveries, help_tickets, staff_telegram_links CASCADE');
    await db.query(`UPDATE telegram_poll_state SET "updateOffset" = $1`, [nextUpdate]);
    await db.query(`ALTER SEQUENCE help_tickets_number_seq RESTART WITH 1`);
    await db.query(`UPDATE help_settings SET "answerHours" = 4, "privateOn" = true, "perHour" = 5, "mentionsOn" = true, "claudeSorts" = true, version = 1, "updatedBy" = NULL, "updatedAt" = NULL`);
    const passwordHash = await hashPassword(password);
    for (const [key, role] of [['admin', Role.SYSTEM_ADMIN], ['it', Role.IT_SPECIALIST]] as const) {
      users[key] = await db.getRepository(User).save({ firstName: 'Fictional', lastName: key, email: `help.${key}@example.test`, role, status: UserStatus.ACTIVE, passwordHash });
      agents[key] = request.agent(app.getHttpServer());
      const secret = key === 'admin' ? await enrolForTest(db, env.MFA_ENCRYPTION_KEY!, users[key].id) : null;
      await agents[key].post('/api/auth/login').set(headers).send({ email: users[key].email, password }).expect(200);
      if (secret) expect((await completeMfa(agents[key], headers, db, users[key].id, secret)).status).toBe(200);
    }
    // The IT specialist is on Telegram (chat 900), so IT's alerts reach them, and they may answer Fixed or Still broken.
    await db.query(`INSERT INTO staff_telegram_links ("userId", "chatId", username, "linkedAt") VALUES ($1, '900', 'fictional_it', now())`, [users.it.id]);
    await db.query(`INSERT INTO telegram_groups ("chatId", title, purpose, "linkedBy") VALUES ($1, 'Dispatch managers', 'DISPATCH_MANAGERS', $2)`, [String(dispatch.id), users.admin.id]);
    const [mc] = await db.query(`INSERT INTO mcs (name, "nameKey") VALUES ('Fictional Freight', 'fictional freight') RETURNING id`);
    const [row] = await db.query(`INSERT INTO teams (name, "nameKey", "mcId") VALUES ('Avery team', 'avery team', $1) RETURNING id`, [mc.id]);
    await db.query(`INSERT INTO telegram_groups ("chatId", title, purpose, "teamId", "linkedBy") VALUES ($1, 'Avery team', 'TEAM', $2, $3)`, [String(team.id), row.id, users.admin.id]);
  });
  afterAll(async () => { await Promise.all(tasks); if (closeSessions) await closeSessions(); if (app) await app.close();
    // Leaves nothing behind that would stop the migration's rollback in other suites.
    if (db?.isInitialized) { await db.query('TRUNCATE help_tickets, help_private_links, telegram_groups, telegram_group_deliveries, notification_deliveries, users CASCADE');
      await db.query(`UPDATE help_settings SET "answerHours" = 4, "privateOn" = true, "perHour" = 5, "mentionsOn" = true, "claudeSorts" = true, version = 1, "updatedBy" = NULL, "updatedAt" = NULL`); await db.destroy(); } await new Promise<void>(resolve => telegram.close(() => resolve())); });

  it('opens a ticket from /it in a department group, asks what it is about, and keeps only messages to the bot', async () => {
    say(dispatch, 'good morning everyone');
    say(dispatch, '/it@another_bot my email');
    const asked = say(dispatch, '/it моя почта не открывается');
    await read();
    const opened = await ticket();
    expect(opened).toMatchObject({ status: 'WAITING_IT', chatKind: 'DEPARTMENT', suggestedKind: 'EMAIL', language: 'ru', kind: null, matchedBy: 'NONE', askerMessageId: String(asked) });
    expect(opened.dueAt).not.toBeNull();
    expect(await db.query(`SELECT count(*)::integer AS n FROM help_tickets`)).toEqual([{ n: 1 }]);
    expect(await db.query(`SELECT author, text FROM help_messages`)).toEqual([{ author: 'ASKER', text: 'моя почта не открывается' }]);
    const message = lastBot(dispatch);
    expect(message.text).toBe('H-0001 is open. What\'s it about?');
    expect(message.keyboard?.[0][0]).toEqual({ text: '✓ Email', callback_data: 'h:1:k:EMAIL' });
    expect(opened.botMessageId).toBe(String(message.message_id));
    // IT is told: the IT specialist on Telegram.
    expect(await db.query(`SELECT kind, "recipientId" FROM notification_deliveries`)).toEqual([{ kind: 'IT_HELP_WAITING', recipientId: users.it.id }]);
    // Only the asker picks what it's about.
    tap(dispatch, message.message_id!, 'h:1:k:EMAIL', from(78));
    tap(dispatch, message.message_id!, 'h:1:k:EMAIL');
    await read();
    expect((await ticket()).kind).toBe('EMAIL');
    expect(sent.find(item => item.method === 'editMessageText')?.text).toBe('H-0001 · Email is open. IT will answer here. Reply to this message to add more.');
    // It shows on IT tasks' Help view, only for a page that asks for help requests.
    const list = (await agents.it.get('/api/it/tasks?view=help&help=1').set(headers).expect(200)).body;
    expect(list.items).toEqual([expect.objectContaining({ kind: 'HELP', team: 'H-0001', signIn: 'EMAIL', outcome: 'WAITING_IT' })]);
    expect(list.stats.help).toBe(1);
    expect((await agents.it.get('/api/it/tasks?view=open').set(headers).expect(200)).body.items).toEqual([]);
  });

  it('deletes a clear password, hides a possible code, and opens /it alone with a question to reply to', async () => {
    const bare = say(dispatch, '/it');
    await read();
    const prompt = lastBot(dispatch);
    expect(prompt).toMatchObject({ forceReply: true, text: expect.stringContaining('H-0001: what\'s wrong?') });
    expect((await ticket()).status).toBe('ASKING');
    expect((await agents.it.get('/api/it/tasks?view=help&help=1').set(headers).expect(200)).body.items).toEqual([]);
    replyTo(dispatch, prompt.message_id!, 'Cannot log in to DAT');
    await read();
    expect(await ticket()).toMatchObject({ status: 'WAITING_IT', suggestedKind: 'LOAD_BOARD' });
    expect(bare).toBeGreaterThan(0);
    const ticketMessage = lastBot(dispatch);
    const secret = replyTo(dispatch, ticketMessage.message_id!, 'my password is Hunter22!');
    replyTo(dispatch, ticketMessage.message_id!, 'the code was 482913');
    replyTo(dispatch, ticketMessage.message_id!, 'error code 0x80070005 when it opens');
    await read();
    const messages = await db.query(`SELECT text, hidden FROM help_messages WHERE author <> 'BOT' ORDER BY "createdAt"`);
    expect(messages.slice(1)).toEqual([{ text: null, hidden: 'PASSWORD' }, { text: null, hidden: 'CODE' }, { text: 'error code 0x80070005 when it opens', hidden: null }]);
    expect(sent.filter(item => item.method === 'deleteMessage')).toEqual([expect.objectContaining({ chat_id: String(dispatch.id) })]);
    expect(secret).toBeGreaterThan(0);
    // Where the bot can't delete, IT is told on the ticket.
    cannotDelete.add(String(dispatch.id));
    replyTo(dispatch, ticketMessage.message_id!, 'пароль: Qwerty123');
    await read();
    expect(await db.query(`SELECT author, text FROM help_messages WHERE author = 'BOT' AND "telegramMessageId" IS NULL`)).toEqual([{ author: 'BOT', text: expect.stringContaining('couldn’t delete it') }]);
  });

  it('takes a screenshot with no words as the answer to the question', async () => {
    say(dispatch, '/it');
    await read();
    const prompt = lastBot(dispatch);
    say(dispatch, '', from(77), { photo: [{ file_id: 'fictional-photo', file_size: 1000 }], reply_to_message: { message_id: prompt.message_id, chat: dispatch, from: { id: 12345678, is_bot: true, username: 'ugem_updates_bot' } } });
    await read();
    expect(await ticket()).toMatchObject({ status: 'WAITING_IT', suggestedKind: null });
    expect(await db.query(`SELECT "fileId" FROM help_files`)).toEqual([{ fileId: 'fictional-photo' }]);
    // A second reply to the same question (the words after the screenshot) is kept too.
    replyTo(dispatch, prompt.message_id!, 'it shows this when I open DAT');
    await read();
    expect(await db.query(`SELECT text FROM help_messages WHERE author = 'ASKER' ORDER BY "createdAt" DESC LIMIT 1`)).toEqual([{ text: 'it shows this when I open DAT' }]);
    // A PNG screenshot sent as a file answers the question too, kept as a note for IT.
    say(dispatch, '/it', from(79));
    await read();
    const second = lastBot(dispatch);
    say(dispatch, '', from(79), { document: { file_id: 'fictional-png', file_name: 'screen.png', mime_type: 'image/png' }, reply_to_message: { message_id: second.message_id, chat: dispatch, from: { id: 12345678, is_bot: true, username: 'ugem_updates_bot' } } });
    await read();
    expect(await ticket(2)).toMatchObject({ status: 'WAITING_IT' });
    expect(await db.query(`SELECT text FROM help_messages WHERE "ticketId" = $1 AND author = 'ASKER'`, [(await ticket(2)).id])).toEqual([{ text: expect.stringContaining('Sent screen.png as a file') }]);
  });

  it('answers in the group signed IT, waits for them, and closes with Fixed; a reply within 3 business days opens it again', async () => {
    say(dispatch, '/it printer jammed');
    await read();
    const ticketMessage = lastBot(dispatch);
    let open = await ticket();
    const detail = (await agents.it.get(`/api/it/help/${open.id}`).set(headers).expect(200)).body;
    expect(detail.ticket).toMatchObject({ number: 'H-0001', status: 'WAITING_IT', groupPurpose: 'DISPATCH_MANAGERS' });
    expect(detail.ticket.askerTelegramId).toBeUndefined();
    await agents.it.post(`/api/it/help/${open.id}/reply`).set(headers).send({ version: open.version, text: 'my password is Secret99!', mode: 'SEND' }).expect(400);
    await agents.it.post(`/api/it/help/${open.id}/reply`).set(headers).send({ version: open.version, text: 'Try turning it off and on, then tell us.', mode: 'WAIT' }).expect(200);
    const answer = lastBot(dispatch);
    expect(answer).toMatchObject({ text: 'IT: Try turning it off and on, then tell us.', keyboard: [[{ text: 'Fixed', callback_data: 'h:1:f' }, { text: 'Still broken', callback_data: 'h:1:b' }]] });
    expect(await ticket()).toMatchObject({ status: 'WAITING_THEM', dueAt: null });
    // Someone else can't close it; the asker can.
    tap(dispatch, answer.message_id!, 'h:1:f', from(78));
    await read();
    expect((await ticket()).status).toBe('WAITING_THEM');
    tap(dispatch, answer.message_id!, 'h:1:f');
    await read();
    expect(await ticket()).toMatchObject({ status: 'DONE', closedHow: 'FIXED' });
    // IT's words stay: only the buttons come off; the ticket message says it's closed.
    expect(sent.filter(item => item.method === 'editMessageText')).toEqual([expect.objectContaining({ message_id: expect.any(Number), text: 'H-0001 is closed.' })]);
    expect(sent.filter(item => item.method === 'editMessageText').every(item => item.chat_id === String(dispatch.id))).toBe(true);
    expect(ticketMessage.message_id).toBeGreaterThan(0);
    expect(sent.find(item => item.method === 'editMessageReplyMarkup')).toMatchObject({ chat_id: String(dispatch.id), keyboard: [] });
    // A visible line says it's resolved (the pop-up alone disappears).
    expect(lastBot(dispatch).text).toBe('✅ H-0001 is resolved. Reply to this message within 3 business days if it breaks again.');
    sent.length = 0;
    // A leftover button on a closed ticket keeps IT's words; a colleague's "thanks" keeps nothing and opens nothing.
    tap(dispatch, answer.message_id!, 'h:1:b', from(78));
    replyTo(dispatch, answer.message_id!, 'thanks IT!', from(78));
    await read();
    expect(sent.filter(item => item.method === 'editMessageText')).toEqual([]);
    expect(await ticket()).toMatchObject({ status: 'DONE' });
    replyTo(dispatch, answer.message_id!, 'jammed again');
    await read();
    expect(await ticket()).toMatchObject({ status: 'WAITING_IT', closedHow: null });
    // IT closes it as fixed: "Reply here" on that message opens it again.
    open = await ticket();
    await agents.it.post(`/api/it/help/${open.id}/reply`).set(headers).send({ version: open.version, text: '   ', mode: 'SEND' }).expect(400);
    await agents.it.post(`/api/it/help/${open.id}/close`).set(headers).send({ version: open.version, how: 'FIXED' }).expect(200);
    replyTo(dispatch, lastBot(dispatch).message_id!, 'it stopped again');
    await read();
    expect(await ticket()).toMatchObject({ status: 'WAITING_IT' });
    // IT closes it: new seats and accounts come from the manager, and a reply doesn't open that again.
    open = await ticket();
    await agents.it.post(`/api/it/help/${open.id}/close`).set(headers).send({ version: open.version, how: 'MANAGER' }).expect(200);
    expect(await ticket()).toMatchObject({ status: 'CLOSED', closedHow: 'MANAGER', closedBy: users.it.id });
    const closing = lastBot(dispatch);
    expect(closing.text).toContain('please ask your manager');
    replyTo(dispatch, closing.message_id!, 'but I need it');
    await read();
    expect(await ticket()).toMatchObject({ status: 'CLOSED' });
    expect(lastBot(dispatch).text).toBe('H-0001 is closed. Send /it to open a new one.');
    // Search finds it by its number; it is never a finished checklist.
    expect((await agents.it.get('/api/it/tasks?view=all&help=1&search=H-0001').set(headers).expect(200)).body.items).toHaveLength(1);
    expect((await agents.it.get('/api/it/tasks?view=finished&help=1').set(headers).expect(200)).body.items).toEqual([]);
    await agents.it.post(`/api/it/help/${open.id}/reply`).set(headers).send({ version: open.version + 1, text: 'note', mode: 'SEND' }).expect(409);
  });

  it('closes a team group ticket nobody opened 3 business days after IT asked', async () => {
    say(team, '/it printer offline', from(88));
    await read();
    const open = await ticket();
    await agents.it.post(`/api/it/help/${open.id}/reply`).set(headers).send({ version: open.version, text: 'Is it switched on?', mode: 'WAIT' }).expect(200);
    expect(await ticket()).toMatchObject({ status: 'WAITING_THEM', waitingSince: null });
    await db.query(`UPDATE help_messages SET "createdAt" = now() - interval '10 days' WHERE author = 'IT'`);
    await app.get(HelpService).sweep();
    expect(await ticket()).toMatchObject({ status: 'DONE', closedHow: 'AUTO' });
  });

  it('answers a team group privately: only the number in the group, a start link only the asker can use', async () => {
    say(team, '/it RingCentral не работает', from(88));
    await read();
    const open = await ticket();
    expect(open.chatKind).toBe('TEAM');
    expect(lastBot(team).text).toBe('H-0001 is open. What\'s it about?');
    await agents.it.post(`/api/it/help/${open.id}/reply`).set(headers).send({ version: open.version, text: 'Your line is back on.', mode: 'WAIT' }).expect(200);
    // They haven't seen it yet, so their 3 business days haven't started.
    expect(await ticket()).toMatchObject({ status: 'WAITING_THEM', waitingSince: null });
    const inGroup = lastBot(team);
    expect(inGroup.text).toBe('H-0001: IT answered. The person who asked can read it in a private chat with the bot.');
    expect(inGroup.text).not.toContain('line is back');
    const url = inGroup.keyboard![0][0].url!;
    const token = /start=h_([A-Za-z0-9_-]{32})$/.exec(url)![1];
    expect(await db.query(`SELECT delivery FROM help_messages WHERE author = 'IT'`)).toEqual([{ delivery: 'WAITING' }]);
    say({ id: 89, type: 'private' }, `/start h_${token}`, from(89));
    await read();
    expect(lastBot({ id: 89 }).text).toContain('isn’t yours');
    say({ id: 88, type: 'private' }, `/start h_${token}`, from(88));
    await read();
    expect(sent.filter(item => item.chat_id === '88').map(item => item.text)).toEqual(['Connected. IT’s answers to your help requests come here.', 'IT, about H-0001:\n\nYour line is back on.']);
    expect(await db.query(`SELECT delivery FROM help_messages WHERE author = 'IT'`)).toEqual([{ delivery: 'SENT' }]);
    expect(await ticket()).toMatchObject({ privateChatId: '88', waitingSince: expect.any(Date) });
    const question = lastBot({ id: 88 });
    expect(question.keyboard?.[0].map(key => key.text)).toEqual(['Fixed', 'Still broken']);
    // Their private reply to IT's message reaches the ticket: back with IT, due again, and IT is told.
    await db.query(`DELETE FROM notification_deliveries`);
    replyTo({ id: 88, type: 'private' }, question.message_id!, 'still no sound', from(88));
    await read();
    expect(await ticket()).toMatchObject({ status: 'WAITING_IT', dueAt: expect.any(Date) });
    expect(await db.query(`SELECT text FROM help_messages WHERE author = 'ASKER' ORDER BY "createdAt" DESC LIMIT 1`)).toEqual([{ text: 'still no sound' }]);
    expect(await db.query(`SELECT kind FROM notification_deliveries`)).toEqual([{ kind: 'IT_HELP_WAITING' }]);
    // A Still broken tap now (IT already has it) sends no second alert.
    tap({ id: 88, type: 'private' }, question.message_id!, 'h:1:b', from(88));
    await read();
    expect(await db.query(`SELECT count(*)::integer AS n FROM notification_deliveries`)).toEqual([{ n: 1 }]);
  });

  it('takes private /it only from people the workspace knows, limits how many an hour, and closes one nobody answered', async () => {
    say({ id: 501, type: 'private' }, '/it help me', from(501));
    await read();
    expect(lastBot({ id: 501 }).text).toContain('Ask your manager');
    expect(await db.query(`SELECT count(*)::integer AS n FROM help_tickets`)).toEqual([{ n: 0 }]);
    say({ id: 900, type: 'private' }, '/it my laptop won’t start', from(900, 'fictional_it'));
    await read();
    expect(await ticket()).toMatchObject({ chatKind: 'PRIVATE', matchedBy: 'STAFF', askerUserId: users.it.id, suggestedKind: 'DEVICE', privateChatId: '900' });
    // Someone who left (account turned off, Telegram still connected) is no longer staff here.
    await db.query(`UPDATE users SET status = 'INACTIVE' WHERE id = $1`, [users.it.id]);
    say({ id: 900, type: 'private' }, '/it still me', from(900, 'fictional_it'));
    await read();
    expect(lastBot({ id: 900 }).text).toContain('Ask your manager');
    await db.query(`UPDATE users SET status = 'ACTIVE' WHERE id = $1`, [users.it.id]);
    await db.query(`UPDATE help_settings SET "perHour" = 1`);
    say({ id: 900, type: 'private' }, '/it another one', from(900, 'fictional_it'));
    await read();
    expect(lastBot({ id: 900 }).text).toContain('asked IT a lot');
    // Waiting for them for 3 business days: closed by itself, and the bot says so.
    const open = await ticket();
    await agents.it.post(`/api/it/help/${open.id}/reply`).set(headers).send({ version: open.version, text: 'Is it plugged in?', mode: 'WAIT' }).expect(200);
    await db.query(`UPDATE help_tickets SET "waitingSince" = now() - interval '10 days'`);
    expect(await app.get(HelpService).sweep()).toBe(2);
    expect(await ticket()).toMatchObject({ status: 'DONE', closedHow: 'AUTO' });
    expect(lastBot({ id: 900 }).text).toContain('No answer for 3 business days');
  });

  it('reads @mentions of IT: thanks keep nothing, something broken is urgent, more within 30 minutes joins, unclear is ordinary without Claude', async () => {
    say(dispatch, '@fictional_it thanks!');
    say(dispatch, 'talking to @fictional_someone about loads');
    await read();
    expect(await db.query(`SELECT count(*)::integer AS n FROM help_tickets`)).toEqual([{ n: 0 }]);
    const broken = say(dispatch, '@fictional_it my RingCentral is not working');
    await read();
    const urgent = await ticket();
    expect(urgent).toMatchObject({ status: 'WAITING_IT', mentioned: true, urgent: true, sortedBy: 'RULES', askerMessageId: String(broken) });
    // An urgent alert now in IT's hours, else one waits for 8 AM.
    expect(urgent.alertedAt !== null || urgent.alertAt !== null).toBe(true);
    // In IT's hours IT is told now; outside them the group hears IT will see it at 8 AM.
    expect(['IT has been notified (H-0001).', 'Got it, H-0001. IT will see it first thing when they start at 8 AM.']).toContain(lastBot(dispatch).text);
    say(dispatch, '@fictional_it it says error 503');
    await read();
    expect(await db.query(`SELECT count(*)::integer AS n FROM help_tickets`)).toEqual([{ n: 1 }]);
    expect((await db.query(`SELECT text FROM help_messages ORDER BY "createdAt"`)).map((row: { text: string }) => row.text)).toEqual(['@fictional_it my RingCentral is not working', '@fictional_it it says error 503']);
    // IT asks and waits; a follow-up mention within 30 minutes brings it back to IT.
    await agents.it.post(`/api/it/help/${urgent.id}/reply`).set(headers).send({ version: (await ticket()).version, text: 'Which extension?', mode: 'WAIT' }).expect(200);
    await db.query(`DELETE FROM notification_deliveries`);
    say(dispatch, '@fictional_it ext 4521');
    await read();
    expect(await ticket()).toMatchObject({ status: 'WAITING_IT' });
    expect(await db.query(`SELECT kind FROM notification_deliveries`)).toEqual([{ kind: 'IT_HELP_WAITING' }]);
    // A thank-you while IT waits keeps it where it is.
    await agents.it.post(`/api/it/help/${urgent.id}/reply`).set(headers).send({ version: (await ticket()).version, text: 'Is it fixed now?', mode: 'WAIT' }).expect(200);
    await db.query(`DELETE FROM notification_deliveries`);
    say(dispatch, 'thanks @fictional_it, works now');
    await read();
    expect(await ticket()).toMatchObject({ status: 'WAITING_THEM' });
    expect(await db.query(`SELECT count(*)::integer AS n FROM notification_deliveries`)).toEqual([{ n: 0 }]);
    // IT mentioning IT opens nothing; someone else's unclear mention is an ordinary ticket (Claude isn't connected here).
    say(dispatch, '@fictional_it see above', from(900, 'fictional_it'));
    say(dispatch, '@fictional_it about tomorrow', from(79));
    await read();
    expect(await ticket(2)).toMatchObject({ status: 'WAITING_IT', mentioned: true, urgent: false, sortedBy: 'RULES' });
    expect(lastBot(dispatch).text).toBe('Got it, H-0002.');
    expect(await db.query(`SELECT kind FROM notification_deliveries WHERE "referenceId" = $1`, [(await ticket(2)).id])).toEqual([{ kind: 'IT_HELP_WAITING' }]);
    expect(await db.query(`SELECT count(*)::integer AS n FROM help_tickets`)).toEqual([{ n: 2 }]);
    // Mentions off: nothing is read.
    const settings = (await agents.admin.get('/api/settings/help').set(headers).expect(200)).body.settings;
    expect(settings).toMatchObject({ claudeLimit: 300, claudeUsed: 0 });
    await agents.admin.patch('/api/settings/help').set(headers).send({ version: settings.version, answerHours: 4, privateOn: true, perHour: 5, mentionsOn: false, claudeSorts: true, claudeLimit: 50 }).expect(200);
    say(dispatch, '@fictional_it email is broken', from(80));
    await read();
    expect(await db.query(`SELECT count(*)::integer AS n FROM help_tickets`)).toEqual([{ n: 2 }]);
    await db.query(`UPDATE help_settings SET "mentionsOn" = true, "claudeLimit" = 300, version = 1, "updatedBy" = NULL WHERE id = 1`);
  });

  it('runs every query with JIT off (compiling costs seconds on a small hosted database)', async () => {
    expect(await db.query('SHOW jit')).toEqual([{ jit: 'off' }]);
  });

  it('turns help off per group and keeps settings with administrators only', async () => {
    const settings = (await agents.admin.get('/api/settings/help').set(headers).expect(200)).body;
    expect(settings.settings).toMatchObject({ answerHours: 4, privateOn: true, version: 1 });
    await agents.it.get('/api/settings/help').set(headers).expect(403);
    const group = settings.groups.find((row: { purpose: string }) => row.purpose === 'DISPATCH_MANAGERS');
    // A ticket already open there keeps taking replies after /it is turned off; only new ones need it on.
    await db.query(`ALTER SEQUENCE help_tickets_number_seq RESTART WITH 12345`);
    say(dispatch, '/it scanner offline');
    await read();
    const opened = lastBot(dispatch);
    await agents.admin.post(`/api/settings/help/groups/${group.id}`).set(headers).send({ helpOn: false }).expect(200);
    say(dispatch, '/it something');
    await read();
    expect(lastBot(dispatch).text).toContain('aren’t turned on in this group');
    expect(await db.query(`SELECT count(*)::integer AS n FROM help_tickets`)).toEqual([{ n: 1 }]);
    replyTo(dispatch, opened.message_id!, 'it is the one on the left');
    await read();
    expect(await db.query(`SELECT count(*)::integer AS n FROM help_messages WHERE author = 'ASKER'`)).toEqual([{ n: 2 }]);
    // Five-digit numbers show whole, and search finds them.
    expect((await agents.it.get('/api/it/tasks?view=help&help=1&search=H-12345').set(headers).expect(200)).body.items).toEqual([expect.objectContaining({ team: 'H-12345' })]);
    await agents.admin.patch('/api/settings/help').set(headers).send({ version: 1, answerHours: 6, privateOn: false, perHour: 3, mentionsOn: true, claudeSorts: false }).expect(200);
    await agents.admin.patch('/api/settings/help').set(headers).send({ version: 1, answerHours: 6, privateOn: false, perHour: 3, mentionsOn: true, claudeSorts: false }).expect(409);
  });
});
