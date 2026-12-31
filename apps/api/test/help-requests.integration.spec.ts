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
import { HelpPossibleService } from '../src/modules/it/help-possible';
import { EmailService } from '../src/modules/email/email.service';
import { UpdatesService } from '../src/modules/updates/updates.service';
import { completeMfa, enrolForTest } from './mfa-helpers';
import { contract, expectStaleVersion } from './contracts';
import { clearTables } from './clear-tables';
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
    await clearTables(db, 'TRUNCATE users, staff_sessions, login_attempts, mcs, teams, telegram_groups, telegram_group_deliveries, notification_deliveries, help_tickets, staff_telegram_links, help_pending_comments, help_possible, help_possible_outcomes, help_password_seen, help_group_notices CASCADE');
    await db.query(`UPDATE help_settings SET "keywordsOn" = false, "problemWords" = '{}', "keywordLimit" = 300`);
    await db.query(`UPDATE claude_usage SET "helpKeywords" = 0`);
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
    if (db?.isInitialized) { await clearTables(db, 'TRUNCATE help_tickets, help_private_links, help_pending_comments, help_possible, help_possible_outcomes, help_password_seen, help_group_notices, telegram_groups, telegram_group_deliveries, notification_deliveries, users CASCADE');
      await db.query(`UPDATE help_settings SET "keywordsOn" = false, "problemWords" = '{}', "keywordLimit" = 300`); await db.query(`UPDATE claude_usage SET "helpKeywords" = 0`);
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

  it('deletes a staff sign-up link and never keeps it, with its own words (section 104)', async () => {
    const link = 'https://workspace.example.test/sign-up#' + 'a1'.repeat(32), REPLY = 'That was a sign-up link. Ask the administrator to cancel it and share a new one.';
    say(dispatch, `/it this doesn't open ${link}`); await read();
    expect(await db.query(`SELECT text, hidden FROM help_messages WHERE author = 'ASKER'`)).toEqual([{ text: null, hidden: 'PASSWORD' }]);
    expect(sent.filter(item => item.method === 'deleteMessage')).toHaveLength(1); expect(sent.filter(item => item.text === REPLY)).toHaveLength(1);
    // Where the bot can't delete, IT is told what it was.
    cannotDelete.add(String(dispatch.id)); replyTo(dispatch, sent.find(item => item.text?.includes('H-0001'))!.message_id!, link); await read();
    expect((await db.query(`SELECT text FROM help_messages WHERE author = 'BOT' ORDER BY "createdAt" DESC LIMIT 1`))[0].text).toMatch(/was a sign-up link and the bot couldn’t delete it/);
    // The link is still there and works, so the group isn't told what it is.
    expect(sent.filter(item => item.text === REPLY)).toHaveLength(1);
    // Written to the bot privately, or forwarded: deleted there too, and never called a password.
    const chat = { id: 900, type: 'private' }, it = from(900);
    say(chat, link, it); forward(chat, link, it); await read();
    expect(sent.filter(item => item.method === 'deleteMessage' && item.chat_id === '900')).toHaveLength(2);
    const answers = sent.filter(item => item.chat_id === '900' && item.text?.includes('sign-up link')).map(item => item.text);
    expect(answers).toEqual([REPLY, expect.stringMatching(/^That was a sign-up link, .*still in your chat with them: delete it there/)]);
    // Someone who connected Telegram is told privately when it couldn't be deleted from a group.
    say(dispatch, `/it ${link}`, it); await read();
    expect(sent.filter(item => item.chat_id === '900' && item.text?.startsWith('A message you sent IT was a sign-up link, and the bot couldn’t delete it'))).toHaveLength(1);
    expect(sent.filter(item => item.chat_id === String(dispatch.id) && item.text === REPLY)).toHaveLength(1);
    for (const table of ['help_messages', 'help_tickets', 'help_pending_comments']) expect(JSON.stringify(await db.query(`SELECT * FROM ${table}`))).not.toContain('a1a1a1');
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
    // A plain tag is the tagger's own request; the bot suggests replying to the message with the problem next time (section 73).
    expect(['IT has been notified (H-0001).', 'Got it, H-0001. IT will see it first thing when they start at 8 AM.']).toContain((lastBot(dispatch).text ?? '').split(' If it’s')[0]);
    expect(lastBot(dispatch).text).toContain('reply to their message when you tag IT');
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
    expect(lastBot(dispatch).text).toMatch(/^Got it, H-0002. If it’s someone else’s problem/);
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

  // Section 73: forwarding to the bot, tagging IT on a reply, adding by hand, the board and who asked.
  const casey = { id: 55, username: 'casey_fictional', first_name: 'Casey', last_name: 'Morgan' };
  const forward = (chat: { id: number; type: string }, text: string, who: ReturnType<typeof from>, origin: Record<string, unknown> = { type: 'user', sender_user: casey, date: Math.floor(Date.now() / 1000) - 600 }) =>
    say(chat, text, who, { forward_origin: origin, forward_date: Math.floor(Date.now() / 1000) - 600 });
  const staffOnTelegram = async (role: Role, chatId: string) => {
    const [user] = await db.query(`INSERT INTO users ("firstName", "lastName", email, role, status, "passwordHash") VALUES ('Jordan', 'Avery', $1, $2, 'ACTIVE', 'x') RETURNING id`, [`help.${chatId}@example.test`, role]);
    await db.query(`INSERT INTO staff_telegram_links ("userId", "chatId", username, "linkedAt") VALUES ($1, $2, $3, now())`, [user.id, chatId, `fictional_${chatId}`]);
    return user.id as string;
  };

  it('opens a ticket for whoever wrote a forwarded message, joins forwards within 2 minutes, keeps a comment, and refuses people who can’t forward', async () => {
    const manager = await staffOnTelegram(Role.DISPATCHER_MANAGER, '901');
    const chat = { id: 901, type: 'private' }, jordan = from(901);
    say(chat, 'she called about this', jordan);
    forward(chat, 'DAT won’t load, says session expired', jordan);
    forward(chat, 'tried twice', jordan);
    // Someone who never connected Telegram is told, and nothing is kept.
    forward({ id: 950, type: 'private' }, 'my email is broken', from(950));
    await read();
    expect(await db.query(`SELECT count(*)::integer AS n FROM help_tickets`)).toEqual([{ n: 1 }]);
    expect(await ticket()).toMatchObject({ source: 'FORWARD', status: 'WAITING_IT', askerTelegramId: '55', contactTelegramId: '901', forwardedBy: manager, quiet: false, askerName: 'Casey Morgan', chatKind: 'PRIVATE' });
    expect((await ticket()).askedAt).not.toBeNull();
    expect(await db.query(`SELECT author, text FROM help_messages ORDER BY "createdAt", author`)).toEqual(expect.arrayContaining([
      { author: 'ASKER', text: 'DAT won’t load, says session expired' }, { author: 'ASKER', text: 'tried twice' }, { author: 'OTHER', text: 'she called about this' }]));
    // The comment sent before the forwards waits in the database for them, and the bot says nothing about it.
    expect(sent.some(item => item.chat_id === '901' && item.text?.startsWith('To ask IT'))).toBe(false);
    expect(sent.find(item => item.method === 'sendMessage' && item.chat_id === '901' && item.text?.startsWith('H-0001'))?.text).toBe('H-0001 opened for Casey Morgan, forwarded by you. IT’s answers come here for you to pass on. What’s it about?');
    expect(sent.find(item => item.method === 'editMessageText' && item.chat_id === '901')?.text).toContain('(2 messages)');
    expect(lastBot({ id: 950 }).text).toContain('Only people who connected Telegram in their workspace Account security can forward requests here.');
    // IT's answer goes to whoever forwarded it, who may tap Fixed.
    const answer = await agents.it.post(`/api/it/help/${(await ticket()).id}/reply`).set(headers).send({ version: (await ticket()).version, text: 'Try signing out and back in.', mode: 'WAIT' }).expect(200);
    expect(answer.body.delivered).toBe('SENT');
    const asked = lastBot(chat);
    expect(asked.text).toBe('IT: Try signing out and back in.');
    expect((await ticket()).firstAnswerAt).not.toBeNull();
    tap(chat, asked.message_id!, 'h:1:f', jordan);
    await read();
    expect(await ticket()).toMatchObject({ status: 'DONE', closedHow: 'FIXED' });
  });

  it('keeps answers as notes when IT forwards, deletes a forwarded password, and opens a hidden account by its name', async () => {
    const chat = { id: 900, type: 'private' }, it = from(900);
    forward(chat, 'cannot open RingCentral', it);
    forward(chat, 'my password is Tr0ub4dor&3', it, { type: 'user', sender_user: { id: 56, first_name: 'Riley', last_name: 'Santos' }, date: 1 });
    forward(chat, 'email stuck', it, { type: 'hidden_user', sender_user_name: 'Sam L', date: 1 });
    await read();
    const quiet = await ticket(1);
    expect(quiet).toMatchObject({ source: 'FORWARD', quiet: true, askerTelegramId: '55' });
    expect(sent.find(item => item.method === 'deleteMessage' && item.chat_id === '900')).toBeTruthy();
    expect(sent.some(item => item.text?.includes('didn’t keep the message'))).toBe(true);
    expect(await db.query(`SELECT count(*)::integer AS n FROM help_tickets`)).toEqual([{ n: 2 }]);
    const hidden = await ticket(2);
    expect(hidden).toMatchObject({ askerTelegramId: null, askerName: 'Sam L', matchedBy: 'NONE' });
    const detail = (await agents.it.get(`/api/it/help/${hidden.id}`).set(headers).expect(200)).body;
    expect(detail.ticket).toMatchObject({ hiddenAccount: true, canRemember: false });
    expect(detail.ticket.contactTelegramId).toBeUndefined();
    // IT talks to them directly: Send is refused, and a note that IT answered them directly is the first answer.
    await agents.it.post(`/api/it/help/${quiet.id}/reply`).set(headers).send({ version: quiet.version, text: 'Fixed it on a call', mode: 'SEND' }).expect(409);
    // IT replying on its own forwarded request in Telegram is a note: no alert, nothing reopens, the bot says nothing.
    const alertsBefore = (await db.query(`SELECT count(*)::integer AS n FROM notification_deliveries`))[0].n;
    replyTo(chat, Number(quiet.botMessageId), 'called them, rebooting now', it);
    await read();
    expect((await db.query(`SELECT count(*)::integer AS n FROM notification_deliveries`))[0].n).toBe(alertsBefore);
    expect((await db.query(`SELECT author FROM help_messages WHERE text = 'called them, rebooting now'`))[0].author).toBe('OTHER');
    const before = sent.length;
    await agents.it.post(`/api/it/help/${quiet.id}/reply`).set(headers).send({ version: (await ticket(1)).version, text: 'Asked them to restart the app', mode: 'NOTE', direct: true }).expect(200);
    expect((await ticket(1)).firstAnswerAt).not.toBeNull();
    await agents.it.post(`/api/it/help/${quiet.id}/close`).set(headers).send({ version: (await ticket(1)).version, how: 'FIXED' }).expect(200);
    expect(sent.slice(before).filter(item => item.method === 'sendMessage')).toEqual([]);
  });

  it('opens a tag on a reply for whoever wrote the message, joins replies to it, and ignores thanks and replies to IT', async () => {
    const caseyId = say(dispatch, 'DAT won’t load, says session expired', casey);
    const jordan = from(66);
    say(dispatch, '@fictional_it can you check this?', jordan, { reply_to_message: { message_id: caseyId, chat: dispatch, from: casey, text: 'DAT won’t load, says session expired' } });
    await read();
    const tagged = await ticket();
    // The word lists read both messages, so this one is urgent; the ticket is Casey's and Jordan flagged it.
    expect(tagged).toMatchObject({ source: 'TAG', askerTelegramId: '55', flaggedByTelegramId: '66', flaggedByName: 'Fictional Person 66', urgent: true, status: 'WAITING_IT', askerMessageId: String(caseyId) });
    expect(await db.query(`SELECT author, text FROM help_messages ORDER BY "createdAt"`)).toEqual([
      { author: 'ASKER', text: 'DAT won’t load, says session expired' }, { author: 'OTHER', text: '@fictional_it can you check this?' }]);
    expect(lastBot(dispatch).text).toMatch(/^H-0001 opened for Casey Morgan, flagged by Fictional Person 66\./);
    // Someone else replying to Casey's message joins it; a reply to IT's own message and a thank-you open nothing.
    say(dispatch, '@fictional_it same for me', from(67), { reply_to_message: { message_id: caseyId, chat: dispatch, from: casey, text: 'DAT won’t load' } });
    say(dispatch, '@fictional_it it works now, appreciated', casey, { reply_to_message: { message_id: 4000, chat: dispatch, from: from(900), text: 'IT: try again' } });
    say(dispatch, '@fictional_it thanks', from(68));
    await read();
    expect(await db.query(`SELECT count(*)::integer AS n FROM help_tickets`)).toEqual([{ n: 1 }]);
    expect(await db.query(`SELECT count(*)::integer AS n FROM help_messages WHERE author = 'OTHER'`)).toEqual([{ n: 2 }]);
    // A reply to a bot's message can't be the person's: the ticket is the tagger's.
    say(dispatch, '@fictional_it please help', from(69), { reply_to_message: { message_id: 4001, chat: dispatch, from: { id: 1, is_bot: true, username: 'other_bot' }, text: 'Reminder' } });
    await read();
    expect(await ticket(2)).toMatchObject({ source: 'MENTION', askerTelegramId: '69', flaggedByTelegramId: null });
  });

  it('adds a request by hand, moves it on the board, and keeps finished cards for 7 days', async () => {
    await agents.it.post('/api/it/help').set(headers).send({ name: 'Taylor Brooks', askedHow: 'CALL', kind: 'EMAIL', text: 'password is hunter2', urgent: false, fixed: false }).expect(400);
    const added = (await agents.it.post('/api/it/help').set(headers).send({ name: 'Taylor Brooks', askedHow: 'CALL', kind: 'EMAIL', text: 'Outlook keeps asking to sign in', urgent: false, fixed: false }).expect(200)).body;
    expect(added.number).toBe('H-0001');
    expect(await ticket()).toMatchObject({ source: 'MANUAL', chatKind: 'NONE', chatId: null, quiet: true, askedHow: 'CALL', kind: 'EMAIL', status: 'WAITING_IT' });
    await agents.admin.post('/api/it/help').set(headers).send({ name: 'Sky Lee', askedHow: 'PERSON', kind: 'DEVICE', text: 'Monitor was unplugged', urgent: false, fixed: true }).expect(200);
    expect(await ticket(2)).toMatchObject({ status: 'DONE', closedHow: 'FIXED', addedFixed: true });
    const board = async () => (await agents.it.get('/api/it/tasks?view=board&help=1&pageSize=200').set(headers).expect(200)).body.items as { team: string; column: string }[];
    expect(await board()).toEqual(expect.arrayContaining([expect.objectContaining({ team: 'H-0001', column: 'TODO' }), expect.objectContaining({ team: 'H-0002', column: 'DONE' })]));
    let version = (await ticket()).version;
    expect((await agents.it.post(`/api/it/help/${added.id}/move`).set(headers).send({ version, to: 'IN_PROGRESS' }).expect(200)).body).toEqual({ version: version + 1, startedAt: expect.any(String) });
    expect((await board()).find(card => card.team === 'H-0001')?.column).toBe('IN_PROGRESS');
    expect((await ticket()).firstAnswerAt).toBeNull();
    version = (await ticket()).version;
    // Waiting records what IT asked them; nobody is messaged.
    await agents.it.post(`/api/it/help/${added.id}/reply`).set(headers).send({ version, text: 'Asked them to send a screenshot', mode: 'WAIT' }).expect(200);
    expect((await board()).find(card => card.team === 'H-0001')?.column).toBe('WAITING');
    // Back to To do from Waiting: it's with IT again (they answered by phone).
    version = (await ticket()).version;
    expect((await agents.it.post(`/api/it/help/${added.id}/move`).set(headers).send({ version, to: 'TODO' }).expect(200)).body).toEqual({ version: version + 1, startedAt: null });
    expect((await board()).find(card => card.team === 'H-0001')?.column).toBe('TODO');
    // A finished card older than 7 days leaves the board.
    await db.query(`UPDATE help_tickets SET "closedAt" = now() - interval '8 days' WHERE number = 2`);
    expect((await board()).some(card => card.team === 'H-0002')).toBe(false);
    // Reports' filters open the same tickets.
    expect((await agents.it.get('/api/it/tasks?view=all&help=1&helpSource=MANUAL&helpKind=EMAIL').set(headers).expect(200)).body.items).toEqual([expect.objectContaining({ team: 'H-0001' })]);
  });

  it('lets the GM read a request and change nothing, and says Reload with its code when it changed meanwhile (section 95)', async () => {
    const added = (await agents.it.post('/api/it/help').set(headers).send({ name: 'Taylor Brooks', askedHow: 'CALL', kind: 'EMAIL', text: 'Outlook keeps asking to sign in', urgent: false, fixed: false }).expect(200)).body;
    const user = await db.getRepository(User).save({ firstName: 'Fictional', lastName: 'gm', email: 'help.gm@example.test', role: Role.GENERAL_MANAGER, status: UserStatus.ACTIVE, passwordHash: await hashPassword(password) });
    const gm = request.agent(app.getHttpServer()), secret = await enrolForTest(db, env.MFA_ENCRYPTION_KEY!, user.id);
    await gm.post('/api/auth/login').set(headers).send({ email: 'help.gm@example.test', password }).expect(200);
    expect((await completeMfa(gm, headers, db, user.id, secret)).status).toBe(200);
    const page = (await gm.get(`/api/it/help/${added.id}`).set(headers).expect(200)).body;
    expect(page.canWrite).toBe(false);
    const { version } = page.ticket;
    for (const [path, body] of [['reply', { text: 'Try again', mode: 'NOTE' }], ['close', { how: 'FIXED' }], ['move', { to: 'IN_PROGRESS' }], ['urgent', { urgent: true }]] as const) await gm.post(`/api/it/help/${added.id}/${path}`).set(headers).send({ version, ...body }).expect(403);
    const after = (await agents.it.get(`/api/it/help/${added.id}`).set(headers).expect(200)).body;
    expect(after).toMatchObject({ canWrite: true, ticket: { version }, messages: page.messages });
    await agents.it.post(`/api/it/help/${added.id}/urgent`).set(headers).send({ version, urgent: true }).expect(200);
    expect((await agents.it.post(`/api/it/help/${added.id}/reply`).set(headers).send({ version, text: 'Call me back', mode: 'NOTE' }).expect(409)).body).toMatchObject({ reason: 'RELOAD' });
  });
  it('confirms who asked, remembers their Telegram account, and matches it next time', async () => {
    const [member] = await db.query(`INSERT INTO dispatch_members ("firstName", "lastName", position, status, "joinedAt") VALUES ('Casey', 'Morgan', 'DISPATCHER', 'ACTIVE', now()) RETURNING id`);
    say(dispatch, '/it my email is not syncing', casey);
    await read();
    const asked = await ticket();
    expect(asked.matchedBy).toBe('NONE');
    expect((await agents.it.get(`/api/it/help/${asked.id}`).set(headers).expect(200)).body.ticket.canRemember).toBe(true);
    await agents.it.post(`/api/it/help/${asked.id}/person`).set(headers).send({ version: asked.version, memberId: member.id, remember: true }).expect(200);
    expect(await ticket()).toMatchObject({ askerMemberId: member.id, matchedBy: 'CONFIRMED', confirmedBy: users.it.id });
    expect(await db.query(`SELECT "telegramId", "memberId" FROM help_telegram_people`)).toEqual([{ telegramId: '55', memberId: member.id }]);
    say(dispatch, '/it RingCentral app crashed', casey);
    await read();
    expect(await ticket(2)).toMatchObject({ askerMemberId: member.id, matchedBy: 'LINKED' });
    expect((await agents.it.get('/api/it/tasks?view=help&help=1').set(headers).expect(200)).body.items).toEqual(expect.arrayContaining([
      expect.objectContaining({ team: 'H-0002', name: 'Casey Morgan', email: '@casey_fictional' })]));
    // The Telegram name matches the workspace name, so it shows once (only the username under it).
    // A change made on an old copy of the page is refused.
    await agents.it.post(`/api/it/help/${asked.id}/person`).set(headers).send({ version: 1, confirm: true }).expect(409);
  });

  it('keeps commands working for staff, notes a forwarder’s replies as theirs, keeps a chosen kind, and says when forwarding is off', async () => {
    const leadId = await staffOnTelegram(Role.TEAM_LEAD, '902');
    const chat = { id: 902, type: 'private' }, lead = from(902);
    forward(chat, 'RingCentral app crashes', lead);
    await read();
    const opened = sent.find(item => item.chat_id === '902' && item.text?.startsWith('H-0001'))!;
    tap(chat, opened.message_id!, 'h:1:k:RINGCENTRAL', lead);
    await read();
    forward(chat, 'since this morning', lead);
    await read();
    // A second forward keeps the kind they chose: no question, no buttons.
    const edited = [...sent].reverse().find(item => item.method === 'editMessageText' && item.chat_id === '902')!;
    expect(edited.text).toContain('(2 messages)');
    expect(edited.text).toContain('About: RingCentral.');
    expect(edited.keyboard ?? []).toEqual([]);
    // IT waits for them; the lead answers for them: it's back with IT, and the words are the lead's, not the person's.
    let ticketRow = await ticket();
    await agents.it.post(`/api/it/help/${ticketRow.id}/reply`).set(headers).send({ version: ticketRow.version, text: 'Ask them to update the app.', mode: 'WAIT' }).expect(200);
    replyTo(chat, lastBot(chat).message_id!, 'She says it is still broken', lead);
    await read();
    expect(await ticket()).toMatchObject({ status: 'WAITING_IT' });
    expect((await db.query(`SELECT author FROM help_messages WHERE text = 'She says it is still broken'`))[0].author).toBe('OTHER');
    // Closing with the bot telling them is IT's first answer too.
    await db.query(`UPDATE help_tickets SET "firstAnswerAt" = NULL WHERE number = 1`);
    ticketRow = await ticket();
    await agents.it.post(`/api/it/help/${ticketRow.id}/close`).set(headers).send({ version: ticketRow.version, how: 'FIXED' }).expect(200);
    expect((await ticket()).firstAnswerAt).not.toBeNull();
    // /stop still works for connected staff, and a plain message isn't kept as anything.
    say(chat, '/stop', lead);
    await read();
    expect(await db.query(`SELECT count(*)::integer AS n FROM staff_telegram_links WHERE "chatId" = '902'`)).toEqual([{ n: 0 }]);
    expect(await db.query(`SELECT count(*)::integer AS n FROM help_pending_comments`)).toEqual([{ n: 0 }]);
    // Forwarding turned off: a connected member hears that, not to connect Telegram.
    await db.query(`UPDATE help_settings SET "privateOn" = false`);
    forward({ id: 900, type: 'private' }, 'printer jammed', from(900));
    await read();
    expect(lastBot({ id: 900 }).text).toBe('Forwarding requests to IT is turned off right now. Ask IT another way. Nothing was saved.');
    // A team lead's sign-in isn't someone IT picks (their dispatcher record is); the picker leaves it out too.
    await agents.it.post(`/api/it/help/${(await ticket()).id}/person`).set(headers).send({ version: (await ticket()).version, userId: leadId }).expect(400);
    // The people search refuses a repeated field.
    await agents.it.get('/api/it/help/people?q=ab&q=cd').set(headers).expect(400);
  });

  it('brings a request back to IT from Waiting, and opens a closed one again by hand', async () => {
    const added = (await agents.it.post('/api/it/help').set(headers).send({ name: 'Taylor Brooks', askedHow: 'CALL', kind: 'EMAIL', text: 'Outlook asks to sign in', urgent: false, fixed: false }).expect(200)).body;
    await agents.it.post(`/api/it/help/${added.id}/reply`).set(headers).send({ version: (await ticket()).version, text: 'Asked them to restart', mode: 'WAIT' }).expect(200);
    expect((await ticket()).status).toBe('WAITING_THEM');
    await agents.it.post(`/api/it/help/${added.id}/move`).set(headers).send({ version: (await ticket()).version, to: 'IN_PROGRESS' }).expect(200);
    expect(await ticket()).toMatchObject({ status: 'WAITING_IT', waitingSince: null });
    expect((await ticket()).startedAt).not.toBeNull();
    await agents.it.post(`/api/it/help/${added.id}/close`).set(headers).send({ version: (await ticket()).version, how: 'FIXED' }).expect(200);
    // Nobody was told, so the conversation records the close and who made it.
    expect(await db.query(`SELECT text, "userId" FROM help_messages WHERE author = 'BOT' ORDER BY "createdAt" DESC LIMIT 1`)).toEqual([{ text: 'Closed as fixed.', userId: users.it.id }]);
    await agents.it.post(`/api/it/help/${added.id}/move`).set(headers).send({ version: (await ticket()).version, to: 'TODO' }).expect(200);
    expect(await ticket()).toMatchObject({ status: 'WAITING_IT', closedAt: null, closedHow: null, startedAt: null });
    expect((await db.query(`SELECT text FROM help_messages WHERE author = 'BOT' ORDER BY "createdAt" DESC LIMIT 1`))[0].text).toBe('Opened again by IT.');
    // Closed as nothing for IT, or more than 7 days ago: it doesn't open again (a new request instead).
    await agents.it.post(`/api/it/help/${added.id}/close`).set(headers).send({ version: (await ticket()).version, how: 'NOTHING' }).expect(200);
    await agents.it.post(`/api/it/help/${added.id}/move`).set(headers).send({ version: (await ticket()).version, to: 'TODO' }).expect(409);
    await db.query(`UPDATE help_tickets SET "closedHow" = 'FIXED', "closedAt" = now() - interval '8 days' WHERE id = $1`, [added.id]);
    await agents.it.post(`/api/it/help/${added.id}/move`).set(headers).send({ version: (await ticket()).version, to: 'TODO' }).expect(409);
  });

  it('answers a staff member’s plain message once no forward follows, and says when requests here are off (third review)', async () => {
    await staffOnTelegram(Role.DISPATCHER_MANAGER, '903');
    const chat = { id: 903, type: 'private' }, jordan = from(903);
    say(chat, 'my email is broken', jordan);
    await read();
    expect(sent.filter(item => item.chat_id === '903')).toEqual([]);
    await db.query(`UPDATE help_pending_comments SET "createdAt" = now() - interval '3 minutes'`);
    expect(await app.get(HelpService).expireComments()).toBe(1);
    expect(lastBot(chat).text).toBe('To ask IT for help, send /it and what’s wrong, or forward someone’s message here.');
    await db.query(`UPDATE help_settings SET "privateOn" = false`);
    say(chat, 'still broken', jordan);
    await read();
    expect(lastBot(chat).text).toBe('IT requests in this chat are turned off right now. Ask in your team’s group with /it, or ask IT another way.');
    expect(await db.query(`SELECT count(*)::integer AS n FROM help_pending_comments`)).toEqual([{ n: 0 }]);
  });

  it('keeps channel posts apart, closes IT’s own forwards quietly, and starts reopened requests in To do (third review)', async () => {
    const chat = { id: 900, type: 'private' }, it = from(900), channel = { type: 'channel', chat: { id: -100, title: 'News' }, date: 1 };
    forward(chat, 'outage notice one', it, channel);
    forward(chat, 'outage notice two', it, channel);
    await read();
    // Channel posts are the forwarder's own private requests, one each (fourth review).
    expect(await db.query(`SELECT source, "askerTelegramId", "contactTelegramId", quiet FROM help_tickets ORDER BY number`)).toEqual([
      { source: 'PRIVATE', askerTelegramId: '900', contactTelegramId: null, quiet: false }, { source: 'PRIVATE', askerTelegramId: '900', contactTelegramId: null, quiet: false }]);
    // IT forwarded someone's message: closed as nothing for IT, it never counts as answered.
    forward(chat, 'printer jammed', it);
    forward(chat, 'monitor is black', it, { type: 'user', sender_user: { id: 57, first_name: 'Dana', last_name: 'Reyes' }, date: 1 });
    await read();
    await agents.it.post(`/api/it/help/${(await ticket(4)).id}/close`).set(headers).send({ version: (await ticket(4)).version, how: 'NOTHING' }).expect(200);
    expect((await ticket(4)).firstAnswerAt).toBeNull();
    // Closing for no answer: no message in IT's chat, but the bot's message there says closed; opening it again says open.
    const first = await ticket(3);
    await agents.it.post(`/api/it/help/${first.id}/reply`).set(headers).send({ version: first.version, text: 'Asked them to check the paper', mode: 'WAIT' }).expect(200);
    await db.query(`UPDATE help_tickets SET "waitingSince" = now() - interval '10 days' WHERE number = 3`);
    sent.length = 0;
    await app.get(HelpService).sweep();
    expect(await ticket(3)).toMatchObject({ status: 'DONE', closedHow: 'AUTO' });
    expect(sent.filter(item => item.method === 'sendMessage')).toEqual([]);
    expect(sent.find(item => item.method === 'editMessageText' && item.chat_id === '900')?.text).toContain('is closed.');
    await agents.it.post(`/api/it/help/${first.id}/move`).set(headers).send({ version: (await ticket(3)).version, to: 'TODO' }).expect(200);
    expect([...sent].reverse().find(item => item.method === 'editMessageText' && item.chat_id === '900')?.text).toContain('opened for Casey Morgan, forwarded by you');
    // A request someone started, fixed and then said broke again comes back in To do.
    say(dispatch, '/it RingCentral keeps dropping calls');
    await read();
    const asked = await ticket(5);
    await agents.it.post(`/api/it/help/${asked.id}/move`).set(headers).send({ version: asked.version, to: 'IN_PROGRESS' }).expect(200);
    await agents.it.post(`/api/it/help/${asked.id}/close`).set(headers).send({ version: (await ticket(5)).version, how: 'FIXED' }).expect(200);
    const done = sent.filter(item => item.chat_id === String(dispatch.id) && item.text?.includes('is done.')).pop()!;
    replyTo(dispatch, done.message_id!, 'it broke again');
    await read();
    expect(await ticket(5)).toMatchObject({ status: 'WAITING_IT', startedAt: null });
    // The list view sends no board columns (only the board works them out).
    expect((await agents.it.get('/api/it/tasks?view=all&help=1').set(headers).expect(200)).body.items[0].column).toBeUndefined();
  });

  it('confirms only someone still here, and moves an account remembered for a wrong match (third review)', async () => {
    const [wrong] = await db.query(`INSERT INTO dispatch_members ("firstName", "lastName", position, status, "joinedAt") VALUES ('Casey', 'Morgen', 'DISPATCHER', 'ACTIVE', now()) RETURNING id`);
    const [right] = await db.query(`INSERT INTO dispatch_members ("firstName", "lastName", position, status, "joinedAt") VALUES ('Casey', 'Morgan', 'DISPATCHER', 'ACTIVE', now()) RETURNING id`);
    say(dispatch, '/it DAT is slow', casey);
    await read();
    await agents.it.post(`/api/it/help/${(await ticket()).id}/person`).set(headers).send({ version: (await ticket()).version, memberId: wrong.id, remember: true }).expect(200);
    // IT picked the wrong Casey and remembered it: picking the right one moves the remembered account.
    await agents.it.post(`/api/it/help/${(await ticket()).id}/person`).set(headers).send({ version: (await ticket()).version, memberId: right.id, remember: true }).expect(200);
    expect(await db.query(`SELECT "memberId" FROM help_telegram_people`)).toEqual([{ memberId: right.id }]);
    // Someone marked as left can't be confirmed.
    await db.query(`UPDATE dispatch_members SET status = 'LEFT', "leftAt" = now() WHERE id = $1`, [right.id]);
    await agents.it.post(`/api/it/help/${(await ticket()).id}/person`).set(headers).send({ version: (await ticket()).version, confirm: true }).expect(400);
  });

  it('opens a bare tag, puts a comment on the right forward, deletes a password comment, and treats an administrator’s forward as IT’s (fourth review)', async () => {
    // A reply-tag with nothing but the @name opens a request for whoever wrote the message.
    const caseyId = say(dispatch, 'DAT keeps logging me out', casey);
    say(dispatch, '@fictional_it', from(66), { reply_to_message: { message_id: caseyId, chat: dispatch, from: casey, text: 'DAT keeps logging me out' } });
    await read();
    expect(await ticket(1)).toMatchObject({ source: 'TAG', askerTelegramId: '55' });
    // IT forwards Alice; a comment typed with Bob's forward goes on Bob's request, not Alice's.
    const chat = { id: 900, type: 'private' }, it = from(900), bob = { id: 58, first_name: 'Bob', last_name: 'Lane' };
    forward(chat, 'cannot print', it);
    await read();
    say(chat, 'Bob can’t sign in', it);
    forward(chat, 'sign in fails', it, { type: 'user', sender_user: bob, date: 1 });
    await read();
    expect(await db.query(`SELECT t.number, m.text FROM help_messages m JOIN help_tickets t ON t.id = m."ticketId" WHERE m.author = 'OTHER' AND t.source = 'FORWARD'`)).toEqual([{ number: 3, text: 'Bob can’t sign in' }]);
    // A note typed just after a forward, with nothing following, lands on that forward.
    say(chat, 'he says since Monday', it);
    await read();
    await db.query(`UPDATE help_tickets SET "createdAt" = now() - interval '40 seconds' WHERE number = 3`);
    await db.query(`UPDATE help_pending_comments SET "createdAt" = now() - interval '20 seconds'`);
    sent.length = 0;
    expect(await app.get(HelpService).expireComments()).toBe(0);
    expect((await db.query(`SELECT t.number FROM help_messages m JOIN help_tickets t ON t.id = m."ticketId" WHERE m.text = 'he says since Monday'`))[0].number).toBe(3);
    expect(sent.filter(item => item.method === 'sendMessage')).toEqual([]);
    // A password typed as a comment is deleted, with the warning.
    say(chat, 'my password is Tr0ub4dor&3', it);
    await read();
    expect(sent.some(item => item.method === 'deleteMessage' && item.chat_id === '900')).toBe(true);
    expect(lastBot(chat).text).toContain('Have that password changed.');
    expect(await db.query(`SELECT count(*)::integer AS n FROM help_pending_comments`)).toEqual([{ n: 0 }]);
    // An administrator's forward is IT's own while an IT specialist is on Telegram: quiet, nobody alerted.
    await db.query(`INSERT INTO staff_telegram_links ("userId", "chatId", username, "linkedAt") VALUES ($1, '904', 'fictional_admin', now())`, [users.admin.id]);
    const alertsBefore = (await db.query(`SELECT count(*)::integer AS n FROM notification_deliveries`))[0].n;
    forward({ id: 904, type: 'private' }, 'laptop overheating', from(904), { type: 'user', sender_user: { id: 59, first_name: 'Sky', last_name: 'Lee' }, date: 1 });
    await read();
    expect(await db.query(`SELECT quiet FROM help_tickets WHERE "contactTelegramId" = 904`)).toEqual([{ quiet: true }]);
    expect((await db.query(`SELECT count(*)::integer AS n FROM notification_deliveries`))[0].n).toBe(alertsBefore);
  });

  // Section 74: IT keywords in group messages. Claude isn't connected in tests, so section 69's words decide.
  const turnOn = async (words = ['не работает', 'can’t log in', 'not working']) => {
    const settings = (await agents.admin.get('/api/settings/help').set(headers).expect(200)).body.settings;
    return agents.admin.patch('/api/settings/help').set(headers).send({ version: settings.version, answerHours: 4, privateOn: true, perHour: 5, mentionsOn: true, claudeSorts: true,
      keywordsOn: true, problemWords: words, keywordLimit: 300 });
  };
  it('reads nothing while IT words are off, and tells each group once when they are turned on', async () => {
    say(dispatch, 'DAT не работает с утра');
    await read();
    expect(await db.query(`SELECT count(*)::integer AS n FROM help_possible`)).toEqual([{ n: 0 }]);
    // Turning it on needs a word.
    const settings = (await agents.admin.get('/api/settings/help').set(headers).expect(200)).body.settings;
    await agents.admin.patch('/api/settings/help').set(headers).send({ version: settings.version, answerHours: 4, privateOn: true, perHour: 5, mentionsOn: true, claudeSorts: true, keywordsOn: true }).expect(400);
    await agents.admin.patch('/api/settings/help').set(headers).send({ version: settings.version, answerHours: 4, privateOn: true, perHour: 5, mentionsOn: true, claudeSorts: true, keywordsOn: true, problemWords: ['a*'] }).expect(400);
    await (await turnOn()).ok;
    const notices = sent.filter(item => item.method === 'sendMessage' && item.text?.startsWith('ℹ️'));
    // Both groups with help on, in English and Russian; naming the AI service outside the company.
    expect(notices.map(item => item.chat_id).sort()).toEqual([String(dispatch.id), String(dispatch.id), String(team.id), String(team.id)]);
    expect(notices[0].text).toContain('an AI service outside the company');
    sent.length = 0;
    await turnOn();
    // Linked again later (a new row for the same chat): never posted twice.
    await db.query(`UPDATE telegram_groups SET "unlinkedAt" = now() WHERE "chatId" = $1`, [String(dispatch.id)]);
    await db.query(`INSERT INTO telegram_groups ("chatId", title, purpose, "linkedBy") VALUES ($1, 'Dispatch managers', 'DISPATCH_MANAGERS', $2)`, [String(dispatch.id), users.admin.id]);
    await app.get(HelpPossibleService).postNotices();
    expect(sent.filter(item => item.text?.startsWith('ℹ️'))).toEqual([]);
    // A reply to the bot's notice is still read for problem words.
    replyTo(team, 1, 'Outlook не работает после обновления', from(91));
    await read();
    expect(await db.query(`SELECT text FROM help_possible`)).toEqual([{ text: 'Outlook не работает после обновления' }]);
    // Reading can't stay on with no words, whichever field a save leaves out.
    const saved = (await agents.admin.get('/api/settings/help').set(headers).expect(200)).body.settings;
    await agents.admin.patch('/api/settings/help').set(headers).send({ version: saved.version, answerHours: 4, privateOn: true, perHour: 5, mentionsOn: true, claudeSorts: true, problemWords: [] }).expect(400);
    const body = (await agents.admin.get('/api/settings/help').set(headers).expect(200)).body;
    expect(body.settings).toMatchObject({ keywordsOn: true, problemWords: ['не работает', "can't log in", 'not working'], keywordLimit: 300 });
    expect(body.keywords).toMatchObject({ waiting: 1, created: 0 });
  });
  it('keeps a group message with a problem word as a possible request, and drops everything else', async () => {
    await turnOn();
    sent.length = 0;
    say(dispatch, 'posted the Dallas load on DAT, rate con sent to your email', from(81));
    // IT writing about a problem is IT's own work.
    say(dispatch, 'RingCentral не работает у всех', from(900, 'fictional_it'));
    const asked = say(team, 'DAT не работает с утра', from(82));
    // Typed with a straight apostrophe, the word saved with a curly one.
    say(dispatch, "can't log in, my password is Summer2026!", from(83));
    await read();
    const possible = await db.query(`SELECT status, urgent, "foundWord", text, "decidedBy", "aiFallback", "telegramMessageId", "dueAt" IS NOT NULL AS due FROM help_possible`);
    expect(possible).toEqual([{ status: 'WAITING', urgent: true, foundWord: 'не работает', text: 'DAT не работает с утра', decidedBy: 'RULES', aiFallback: 'NO_CLAUDE', telegramMessageId: String(asked), due: true }]);
    // The password: never kept; IT is told which group, nothing more.
    expect(await db.query(`SELECT count(*)::integer AS n FROM help_password_seen`)).toEqual([{ n: 1 }]);
    expect((await db.query(`SELECT kind FROM notification_deliveries ORDER BY kind`)).map((row: { kind: string }) => row.kind)).toEqual(expect.arrayContaining(['IT_HELP_PASSWORD']));
    // The bot said nothing in either group about what it read.
    expect(sent.filter(item => item.method === 'sendMessage' && [String(dispatch.id), String(team.id)].includes(item.chat_id))).toEqual([]);
    // More from the same person in the same group joins their card.
    say(team, 'и почта тоже не работает', from(82));
    await read();
    expect(await db.query(`SELECT text FROM help_possible`)).toEqual([{ text: 'DAT не работает с утра\nи почта тоже не работает' }]);
    // IT sees it, the GM-free list says who and where; Not IT's forgets it with a count.
    const list = (await agents.it.get('/api/it/help-possible').set(headers).expect(200)).body;
    expect(list.possible).toHaveLength(1);
    expect(list.possible[0]).toMatchObject({ foundWord: 'не работает', urgent: true, group: 'Avery team (team group)', addTo: null });
    await agents.it.post(`/api/it/help-possible/${list.possible[0].id}/not-it`).set(headers).send({ version: list.possible[0].version + 1 }).expect(409);
    await agents.it.post(`/api/it/help-possible/${list.possible[0].id}/not-it`).set(headers).send({ version: list.possible[0].version }).expect(200);
    expect(await db.query(`SELECT count(*)::integer AS n FROM help_possible`)).toEqual([{ n: 0 }]);
    expect(await db.query(`SELECT outcome, urgent FROM help_possible_outcomes`)).toEqual([{ outcome: 'NOT_IT', urgent: true }]);
  });
  it('never reads a group on for claims, and keeps a replied password from Claude', async () => {
    await db.query(`INSERT INTO claim_chats ("chatId", title, enabled) VALUES ($1, 'Dispatch managers', true)`, [String(dispatch.id)]);
    try {
      await turnOn();
      // A group on for claims gets no notice and isn't read for IT words.
      expect(sent.filter(item => item.text?.startsWith('ℹ️')).map(item => item.chat_id).sort()).toEqual([String(team.id), String(team.id)]);
      say(dispatch, 'Outlook не работает', from(86));
      // In the team group: a reply to a message holding a password is still read, the password is counted, never kept.
      say(team, 'still not working', from(87), { reply_to_message: { message_id: 1, chat: team, from: from(88), text: 'new login: jsmith password hunter!pass' } });
      // A second reply to the same message doesn't count the password again.
      say(team, 'also not working for me', from(90), { reply_to_message: { message_id: 1, chat: team, from: from(88), text: 'new login: jsmith password hunter!pass' } });
      await read();
      expect(await db.query(`SELECT "chatId", text FROM help_possible ORDER BY "createdAt"`)).toEqual([{ chatId: String(team.id), text: 'still not working' }, { chatId: String(team.id), text: 'also not working for me' }]);
      expect(await db.query(`SELECT count(*)::integer AS n FROM help_password_seen`)).toEqual([{ n: 1 }]);
    } finally { await db.query(`DELETE FROM claim_chats WHERE "chatId" = $1`, [String(dispatch.id)]); }
  });
  it('adds a possible request to their open request, bringing one that waited for them back to IT, and never to a closed one', async () => {
    await db.query(`INSERT INTO staff_telegram_links ("userId", "chatId", username, "linkedAt") VALUES ($1, '905', 'fictional_admin', now())`, [users.admin.id]);
    const [open] = await db.query(`INSERT INTO help_tickets (status, "chatId", "chatKind", "askerTelegramId", "askerUserId", "matchedBy", "privateChatId", "waitingSince", source)
      VALUES ('WAITING_THEM', '905', 'PRIVATE', 905, $1, 'STAFF', '905', now(), 'PRIVATE') RETURNING id`, [users.admin.id]);
    const [group] = await db.query(`SELECT id FROM telegram_groups WHERE "chatId" = $1`, [String(dispatch.id)]);
    const insert = async () => (await db.query(`INSERT INTO help_possible (status, "groupId", "chatId", "senderTelegramId", "askerUserId", "matchedBy", text, "foundKeyword", "foundWord", "messageAt", "lastMessageAt")
      VALUES ('WAITING', $1, $2, 905, $3, 'STAFF', 'Outlook not working again', 'not working', 'not working', now(), now()) RETURNING id`, [group.id, String(dispatch.id), users.admin.id]))[0].id;
    const first = await insert();
    expect((await agents.it.get('/api/it/help-possible').set(headers).expect(200)).body.possible[0].addTo).toMatchObject({ id: open.id });
    await agents.it.post(`/api/it/help-possible/${first}/add`).set(headers).send({ version: 1 }).expect(200);
    expect(await db.query(`SELECT status, "waitingSince", "dueAt" IS NOT NULL AS due FROM help_tickets WHERE id = $1`, [open.id])).toEqual([{ status: 'WAITING_IT', waitingSince: null, due: true }]);
    expect((await db.query(`SELECT kind FROM notification_deliveries WHERE "referenceId" = $1`, [open.id])).map((row: { kind: string }) => row.kind)).toEqual(['IT_HELP_WAITING']);
    // An urgent one makes an ordinary request urgent, due by the earlier time.
    await db.query(`UPDATE help_tickets SET status = 'WAITING_IT', urgent = false, "dueAt" = now() + interval '3 days' WHERE id = $1`, [open.id]);
    // IT already wrote on it, so the urgent alert's checks would skip it: IT is told it's waiting again instead.
    await db.query(`INSERT INTO help_messages ("ticketId", author, text) VALUES ($1, 'IT', 'Try signing out and in again')`, [open.id]);
    const urgent = await insert();
    await db.query(`UPDATE help_possible SET urgent = true, "dueAt" = now() + interval '1 hour' WHERE id = $1`, [urgent]);
    await agents.it.post(`/api/it/help-possible/${urgent}/add`).set(headers).send({ version: 1 }).expect(200);
    expect(await db.query(`SELECT status, urgent, "dueAt" < now() + interval '2 hours' AS sooner FROM help_tickets WHERE id = $1`, [open.id])).toEqual([{ status: 'WAITING_IT', urgent: true, sooner: true }]);
    expect((await db.query(`SELECT kind FROM notification_deliveries WHERE "referenceId" = $1 ORDER BY "createdAt"`, [open.id])).map((row: { kind: string }) => row.kind)).toEqual(['IT_HELP_WAITING', 'IT_HELP_WAITING']);
    // Closed meanwhile: refused, and the possible request stays.
    const second = await insert();
    await db.query(`UPDATE help_tickets SET status = 'DONE', "closedHow" = 'FIXED', "closedAt" = now() WHERE id = $1`, [open.id]);
    await agents.it.post(`/api/it/help-possible/${second}/add`).set(headers).send({ version: 1 }).expect(409);
    expect(await db.query(`SELECT count(*)::integer AS n FROM help_possible`)).toEqual([{ n: 1 }]);
  });
  it('creates a request from a possible one without posting in the group, and forgets an ordinary one after 3 business days', async () => {
    await turnOn();
    sent.length = 0;
    say(dispatch, 'not working: can you add the new printer please', from(84));
    say(team, 'Outlook not working since update, please help', from(85));
    await read();
    const rows = (await agents.it.get('/api/it/help-possible').set(headers).expect(200)).body.possible;
    expect(rows).toHaveLength(2);
    const created = (await agents.it.post(`/api/it/help-possible/${rows[0].id}/create`).set(headers).send({ version: rows[0].version }).expect(200)).body;
    const made = (await db.query(`SELECT source, quiet, "chatKind", "chatId", status, "askedAt" IS NOT NULL AS asked FROM help_tickets WHERE id = $1`, [created.id]))[0];
    expect(made).toEqual({ source: 'KEYWORD', quiet: true, chatKind: 'NONE', chatId: null, status: 'WAITING_IT', asked: true });
    expect(sent.filter(item => item.method === 'sendMessage' && [String(dispatch.id), String(team.id)].includes(item.chat_id))).toEqual([]);
    // Send is refused (IT answers them directly); a note is fine.
    await agents.it.post(`/api/it/help/${created.id}/reply`).set(headers).send({ version: 1, text: 'On it', mode: 'SEND' }).expect(409);
    // The other one, ordinary, is forgotten after 3 business days; an urgent one never is.
    // A card with a recent message stays; forgetting counts from its last message.
    await db.query(`UPDATE help_possible SET "createdAt" = now() - interval '8 days', urgent = false`);
    await app.get(HelpService).sweep();
    expect(await db.query(`SELECT count(*)::integer AS n FROM help_possible`)).toEqual([{ n: 1 }]);
    await db.query(`UPDATE help_possible SET "lastMessageAt" = now() - interval '8 days'`);
    await app.get(HelpService).sweep();
    expect(await db.query(`SELECT count(*)::integer AS n FROM help_possible`)).toEqual([{ n: 0 }]);
    expect((await db.query(`SELECT outcome FROM help_possible_outcomes ORDER BY outcome`)).map((row: { outcome: string }) => row.outcome)).toEqual(['CREATED', 'FORGOTTEN']);
  });

  // Versions (review log check 2; helpers in contracts.ts).
  contract('IT help settings: a save from an older version is refused and changes nothing', async () => {
    const { version } = (await agents.admin.get('/api/settings/help').set(headers).expect(200)).body.settings;
    const body = { answerHours: 4, privateOn: true, perHour: 5, mentionsOn: true, claudeSorts: true, claudeLimit: 300 };
    await agents.admin.patch('/api/settings/help').set(headers).send({ ...body, version, perHour: 6 }).expect(200);
    await expectStaleVersion(() => agents.admin.patch('/api/settings/help').set(headers).send({ ...body, version, perHour: 9, mentionsOn: false }), () => db.query('SELECT * FROM help_settings'));
  });
});
