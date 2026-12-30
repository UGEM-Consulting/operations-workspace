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
import { EmailService } from '../src/modules/email/email.service';
import { TelegramGroupsService } from '../src/modules/updates/groups.service';
import { UpdatesService } from '../src/modules/updates/updates.service';
import { InsuranceModule } from '../src/modules/insurance/insurance.module';
import { codeHash, type LoadRecoveryKind, RECOVERY_GROUP_ONLY } from '../src/modules/updates/groups';
import { NotificationsService } from '../src/modules/updates/notifications.service';
import { reachedNobody } from '../src/modules/health/reached-nobody';
import { completeMfa, enrolForTest } from './mfa-helpers';
import { clearTables } from './clear-tables';
import { newestMigration, latestApplied, undoTo } from './migrations';
type Agent = ReturnType<typeof request.agent>;
type Chat = { id: number; type: string; title?: string };
const MIGRATION = 'LoadRecoveryGroup1794010000000', BEFORE = 'LoadRecovery1794000000000';
const integration = process.env.TEST_DATABASE_URL ? describe : describe.skip;
// Section 98 slice 1b: the group that only gets messages, and the three messages. Slice 4 queues the first one.
integration('The Load recovery group (disposable PostgreSQL)', () => {
  let app: INestApplication, db: DataSource, closeSessions: () => Promise<void>, telegram: Server;
  let env: ReturnType<typeof validateEnvironment>, headers: Record<string, string>;
  const password = randomBytes(24).toString('base64url'), botToken = `12345678:${randomBytes(24).toString('base64url')}`;
  // A local fake of the Telegram Bot API; a chat listed in blocked answers 403, as when the bot was removed from a group.
  const updates: { update_id: number; message: unknown }[] = [], messages: { chat_id: string; text: string; button: string | null }[] = [], blocked = new Set<string>(), failing = new Set<string>();
  const tasks: Promise<void>[] = [], codes: { code: string }[] = [];
  const email = { enabled: true, staffCodesEnabled: false, onModuleInit: () => undefined, onApplicationShutdown: async () => undefined,
    sendVerificationCode: async (_to: string, code: string) => { codes.push({ code }); return true; }, sendStatusUpdate: async () => true as const,
    runInBackground: (task: () => Promise<void>) => { tasks.push(task()); } };
  const settle = async () => { while (tasks.length) await Promise.all(tasks.splice(0)); };
  const riley = { id: 7001, first_name: 'Riley', username: 'fictional_riley' }, recoveryChat: Chat = { id: -9801, type: 'supergroup', title: 'Load recovery' }, dispatchChat: Chat = { id: -9802, type: 'supergroup', title: 'Dispatch managers' };
  let admin: User, manager: User, agent: Agent, mcId: string;
  let nextUpdate = 900;
  const post = (chat: Chat, message: Record<string, unknown>) => updates.push({ update_id: nextUpdate++, message: { message_id: nextUpdate, chat, from: riley, ...message } });
  const read = async () => { await app.get(UpdatesService).pollTelegram(); await app.get(UpdatesService).claimBotIdle(); await settle(); };
  /** Links a group with a known code. */
  async function link(purpose = 'LOAD_RECOVERY', chat = recoveryChat, digits = '482913'): Promise<string> {
    await db.query(`INSERT INTO telegram_group_link_codes ("codeHash", purpose, "createdBy", "expiresAt") VALUES ($1, $2, $3, now() + interval '10 minutes')`, [codeHash(digits), purpose, admin.id]);
    post(chat, { text: `/link ${digits}` }); await read();
    return (await db.query(`SELECT id FROM telegram_groups WHERE "chatId" = $1 AND "unlinkedAt" IS NULL`, [String(chat.id)]))[0].id;
  }
  const count = async (table: string, where = 'true') => (await db.query(`SELECT count(*)::integer AS n FROM ${table} WHERE ${where}`))[0].n as number;
  /** A recovery with this number, and how its load ended so far. */
  async function recovery(number: number, status: string, due: string | null = '2026-12-29 08:00', ...ended: string[]): Promise<string> {
    const [row] = await db.query(`INSERT INTO load_recoveries (number, status, problem, "stoppedAt", "exactPlace", note, "loadNumber", "deliveryDue", "mcId") VALUES ($1, $2, 'TRUCK', 'Lincoln, NE', 'Truck stop, exit 401', 'Blown turbo', 'L-77812', $3, $4) RETURNING id`, [number, status, due, mcId]);
    for (const kind of ended) await db.query(`INSERT INTO load_recovery_events ("recoveryId", kind) VALUES ($1, $2)`, [row.id, kind]);
    return row.id;
  }
  /** Queued in a transaction and sent after it, as a step of a recovery is. */
  async function tell(id: string, kind: LoadRecoveryKind) {
    const notifications = app.get(NotificationsService);
    notifications.dispatch(await db.transaction(em => notifications.queueLoadRecovery(em, { id }, kind))); await settle();
  }
  const people = () => db.query(`SELECT d.kind, d.status, d."failureCode" FROM notification_deliveries d ORDER BY d.kind, d.status`);
  /** Group alerts wait a little so ones arriving together are combined; this ages them and runs the sender. */
  async function sendGroups() {
    await db.query(`UPDATE telegram_group_deliveries SET "createdAt" = now() - interval '2 minutes', "claimedAt" = "claimedAt" - interval '2 minutes' WHERE status = 'PENDING'`);
    await app.get(TelegramGroupsService).send();
  }

  beforeAll(async () => {
    telegram = createServer((req, res) => { let body = ''; req.on('data', chunk => { body += chunk; }); req.on('end', () => {
      const input = JSON.parse(body || '{}'), method = req.url?.split('/').pop(), reply = (status: number, data: unknown) => { res.writeHead(status, { 'content-type': 'application/json' }); res.end(JSON.stringify(data)); };
      if (req.url?.split('/')[1] !== `bot${botToken}`) return reply(401, { ok: false });
      if (method === 'getUpdates') return reply(200, { ok: true, result: updates.filter(update => update.update_id >= input.offset).slice(0, input.limit ?? 100) });
      if (method === 'sendMessage') {
        if (blocked.has(String(input.chat_id))) return reply(403, { ok: false, description: 'Forbidden: bot was kicked from the supergroup chat' });
        if (failing.has(String(input.chat_id))) return reply(500, { ok: false, description: 'Internal Server Error' });
        messages.push({ chat_id: String(input.chat_id), text: input.text, button: input.reply_markup?.inline_keyboard?.[0]?.[0]?.url ?? null }); return reply(200, { ok: true, result: {} });
      }
      reply(404, { ok: false }); }); });
    await new Promise<void>(resolve => telegram.listen(0, '127.0.0.1', resolve));
    env = validateEnvironment({ NODE_ENV: 'test', DATABASE_URL: process.env.TEST_DATABASE_URL ?? 'postgresql://localhost/operations_m2_test', CORS_ORIGINS: 'http://localhost:3000',
      WEB_ORIGIN: 'http://localhost:3000', SESSION_SECRET: randomBytes(32).toString('hex'), BFF_SHARED_SECRET: randomBytes(32).toString('hex'), SESSION_TTL_SECONDS: 3600, MFA_ENCRYPTION_KEY: randomBytes(32).toString('base64'),
      EMAIL_DELIVERY: 'smtp', SMTP_HOST: 'localhost', SMTP_PORT: '1025', EMAIL_FROM: 'Operations <sender@example.test>',
      TELEGRAM_DELIVERY: 'bot', TELEGRAM_BOT_TOKEN: botToken, TELEGRAM_BOT_USERNAME: 'ugem_updates_bot', TELEGRAM_API_BASE: `http://127.0.0.1:${(telegram.address() as AddressInfo).port}` });
    headers = { 'x-workspace-key': env.BFF_SHARED_SECRET, origin: env.WEB_ORIGIN, 'x-csrf-protection': '1' };
    if (!new URL(env.DATABASE_URL).pathname.endsWith('_test')) throw new Error('Dedicated _test database required');
    db = await new DataSource(databaseOptions(env)).initialize(); await db.runMigrations();
    const module = await Test.createTestingModule({ imports: [ConfigModule.forRoot({ isGlobal: true, ignoreEnvFile: true, load: [() => env] }), TypeOrmModule.forRoot(databaseOptions(env)), AuthModule, OnboardingModule, ItModule, InsuranceModule] })
      .overrideProvider(EmailService).useValue(email).compile();
    app = module.createNestApplication(); closeSessions = installSessions(app, env); configureApp(app, env.CORS_ORIGINS); await app.init();
  }, 30000);
  beforeEach(async () => {
    await settle(); messages.length = 0; blocked.clear(); failing.clear();
    await clearTables(db, 'TRUNCATE users, staff_sessions, login_attempts, invitations, mcs, teams, telegram_groups, telegram_group_link_codes, telegram_alert_routes, telegram_group_deliveries, notification_deliveries, claim_chats, help_tickets, help_possible, help_password_seen, load_recoveries CASCADE');
    await db.query(`UPDATE help_settings SET "keywordsOn" = false, "problemWords" = '{}'`);
    await db.query(`UPDATE claim_settings SET keywords = ARRAY['accident']::varchar(40)[], "keywordsOn" = true, "autoDriverGroups" = true, "driverPattern" = 'Truck <number> · <driver>', "askKeyword" = false, "askKind" = false, "askFollowUp" = false, "showStatus" = false, "pinOn" = false`);
    await db.query(`UPDATE telegram_poll_state SET "updateOffset" = $1`, [nextUpdate]);
    const passwordHash = await hashPassword(password), save = (lastName: string, role: Role) => db.getRepository(User).save({ firstName: 'Fictional', lastName, email: `recovery.${lastName}@example.test`, role, status: UserStatus.ACTIVE, passwordHash });
    admin = await save('admin', Role.SYSTEM_ADMIN); manager = await save('manager', Role.RECOVERY_MANAGER);
    const it = await save('it', Role.IT_SPECIALIST);
    await db.query(`INSERT INTO staff_telegram_links ("userId", "chatId", username, "linkedAt") VALUES ($1, '900', 'fictional_it', now()), ($2, '901', 'fictional_manager', now())`, [it.id, manager.id]);
    [{ id: mcId }] = await db.query(`INSERT INTO mcs (name, "nameKey") VALUES ('Northwind Freight', 'northwind freight') RETURNING id`);
    agent = request.agent(app.getHttpServer());
    const secret = await enrolForTest(db, env.MFA_ENCRYPTION_KEY!, admin.id);
    await agent.post('/api/auth/login').set(headers).send({ email: admin.email, password }).expect(200);
    expect((await completeMfa(agent, headers, db, admin.id, secret)).status).toBe(200);
  });
  afterAll(async () => { await settle(); if (closeSessions) await closeSessions(); if (app) await app.close(); if (db?.isInitialized) { await clearTables(db, 'TRUNCATE invitations, telegram_groups, telegram_alert_routes, claim_chats, help_tickets, help_possible, help_password_seen, load_recoveries, mcs, users CASCADE'); await db.query(`UPDATE help_settings SET "keywordsOn" = false, "problemWords" = '{}'`);
    await db.query(`UPDATE claim_settings SET keywords = DEFAULT, "askKeyword" = true, "askKind" = true, "askFollowUp" = true, "showStatus" = true, "pinOn" = true`); await db.destroy(); } telegram?.close(); });

  it('makes a code for the group and has its alert on Admin › Telegram', async () => {
    expect((await agent.post('/api/telegram/groups/codes').set(headers).send({ purpose: 'LOAD_RECOVERY' }).expect(201)).body.command).toMatch(/^\/link \d{3} \d{3}$/);
    const { routes } = (await agent.get('/api/telegram/groups').set(headers).expect(200)).body as { routes: { alert: string; group: string; sendTo: string }[] };
    expect(routes.find(route => route.alert === 'LOAD_RECOVERY')).toMatchObject({ sendTo: 'GROUP' });
    await agent.patch('/api/telegram/routes/LOAD_RECOVERY').set(headers).send({ sendTo: 'BOTH' }).expect(200);
    await db.query('DELETE FROM telegram_alert_routes'); await db.query('DELETE FROM telegram_group_link_codes');
  });

  it('keeps nothing written in the group: not a tag of IT, an IT word, a password or a claim', async () => {
    await db.query(`UPDATE help_settings SET "keywordsOn" = true, "problemWords" = '{broken}'`);
    /** What the bot reads elsewhere: a tag of IT, an IT word, a password, /it, and claims by command, hashtag and word. */
    const write = async (chat: Chat) => {
      for (const text of ['@fictional_it I cannot sign in to DAT', 'the printer is broken', 'broken again, my password: Tulip4821!', '/it my laptop does not start', '/claim we had an accident', '#claim the trailer was hit', 'the driver had an accident'])
        post(chat, { text });
      await read();
    };
    const kept = async () => ({ tickets: await count('help_tickets'), possible: await count('help_possible'), passwords: await count('help_password_seen'), reports: await count('claim_reports') });
    // The same messages in another department's group, and in one on for claims, are kept, so this test can fail.
    const claimsChat: Chat = { id: -9806, type: 'supergroup', title: 'Truck reports' };
    await db.query(`INSERT INTO claim_chats ("chatId", title, enabled, purpose) VALUES ('-9801', 'Load recovery', true, 'OTHER'), ('-9806', 'Truck reports', true, 'OTHER')`);
    await link('DISPATCH_MANAGERS', dispatchChat, '111222');
    await write(dispatchChat); await write(claimsChat);
    const elsewhere = await kept();
    expect(elsewhere).toEqual({ tickets: 2, possible: 1, passwords: 1, reports: 3 });
    messages.length = 0;
    const id = await link();
    expect(messages).toEqual([expect.objectContaining({ chat_id: '-9801', text: expect.stringContaining('Keep only recovery managers in it.') })]);
    expect((await db.query(`SELECT "helpOn" FROM telegram_groups WHERE id = $1`, [id]))[0].helpOn).toBe(false);
    expect((await db.query(`SELECT enabled FROM claim_chats WHERE "chatId" = '-9801'`))[0].enabled).toBe(false);
    // Even if something turned claims on there, nothing is read. Only /it and /claim are answered.
    await db.query(`UPDATE claim_chats SET enabled = true WHERE "chatId" = '-9801'`);
    messages.length = 0; await write(recoveryChat);
    // A command under a photo is answered too.
    post(recoveryChat, { caption: '/claim trailer hit at the dock', photo: [{ file_id: 'fictional', file_unique_id: 'fictional', file_size: 10, width: 1, height: 1 }] }); await read();
    expect(await kept()).toEqual(elsewhere);
    expect(messages).toEqual([RECOVERY_GROUP_ONLY, RECOVERY_GROUP_ONLY, RECOVERY_GROUP_ONLY].map(text => expect.objectContaining({ chat_id: '-9801', text })));
    // Still so after the bot was removed and added back, and after Telegram gives the group a new id.
    await db.query(`UPDATE telegram_groups SET "lostAt" = now() WHERE id = $1`, [id]);
    await write(recoveryChat);
    const moved = { ...recoveryChat, id: -9803 };
    post(recoveryChat, { migrate_to_chat_id: moved.id }); post(moved, { migrate_from_chat_id: recoveryChat.id });
    await write(moved);
    expect(await kept()).toEqual(elsewhere);
    expect((await db.query(`SELECT "chatId" FROM telegram_groups WHERE id = $1`, [id]))[0].chatId).toBe('-9803');
    expect(await count('claim_chats', `"chatId" = '-9803' AND enabled`)).toBe(0);
  });

  it('reads no tap in the group on a button from before it was linked', async () => {
    /** A claims question and an IT question the bot asked in the chat, and a tap on each. */
    const asked = async (chat: Chat, base: number) => {
      const [group] = await db.query(`INSERT INTO claim_chats ("chatId", title, enabled, purpose) VALUES ($1, $2, true, 'OTHER') RETURNING id`, [String(chat.id), chat.title]);
      const [report] = await db.query(`INSERT INTO claim_reports ("chatId", how, "botMessageId") VALUES ($1, 'COMMAND', $2) RETURNING id`, [group.id, base]);
      const [ticket] = await db.query(`INSERT INTO help_tickets (status, "chatId", "chatKind", "askerTelegramId", "botMessageId") VALUES ('ASKING', $1, 'DEPARTMENT', $2, $3) RETURNING id, number`, [String(chat.id), riley.id, base + 1]);
      const tap = (data: string, messageId: number) => updates.push({ update_id: nextUpdate++, callback_query: { id: `tap-${nextUpdate}`, data, from: riley, message: { message_id: messageId, chat } } } as never);
      return { tap: async () => { tap(`k:${report.id}:A`, base); tap(`h:${ticket.number}:k:EMAIL`, base + 1); await read(); },
        kinds: async () => [(await db.query('SELECT kind FROM claim_reports WHERE id = $1', [report.id]))[0].kind, (await db.query('SELECT kind FROM help_tickets WHERE id = $1', [ticket.id]))[0].kind] };
    };
    const here = await asked(recoveryChat, 50), there = await asked(dispatchChat, 60);
    await link(); await link('DISPATCH_MANAGERS', dispatchChat, '111222');
    await here.tap();
    expect(await here.kinds()).toEqual([null, null]);
    expect(await count('notification_deliveries') + await count('telegram_group_deliveries')).toBe(0);
    await there.tap();
    expect(await there.kinds()).toEqual(['AUTO_LIABILITY', 'EMAIL']);
  });

  it('can’t have IT help or claim reports turned on in it', async () => {
    const id = await link(), other = await link('DISPATCH_MANAGERS', dispatchChat, '111222');
    const { groups } = (await agent.get('/api/settings/help').set(headers).expect(200)).body as { groups: { id: string }[] };
    expect(groups.map(group => group.id)).toEqual([other]);
    expect((await agent.post(`/api/settings/help/groups/${id}`).set(headers).send({ helpOn: true }).expect(400)).body.message).toContain('Load recovery group');
    await agent.post(`/api/settings/help/groups/${other}`).set(headers).send({ helpOn: true }).expect(200);
    await expect(db.query(`UPDATE telegram_groups SET "helpOn" = true WHERE id = $1`, [id])).rejects.toThrow('CHK_telegram_groups_recovery_help');
    // The bot was in both before they were linked, so claims know them. The recovery group isn't offered, nor turned on from an old page.
    const chats: { id: string; chatId: string }[] = await db.query(`INSERT INTO claim_chats ("chatId", title, enabled) VALUES ('-9801', 'Load recovery', false), ('-9802', 'Dispatch managers', false) RETURNING id, "chatId"`);
    const chat = (chatId: string) => chats.find(row => row.chatId === chatId)!.id;
    expect(((await agent.get('/api/claim-reports/groups').set(headers).expect(200)).body.chats as { id: string }[]).map(row => row.id)).toEqual([chat('-9802')]);
    const on = { enabled: true, purpose: 'OTHER', version: 1 };
    expect((await agent.patch(`/api/claim-reports/groups/${chat('-9801')}`).set(headers).send(on).expect(400)).body.message).toContain('Load recovery group');
    await agent.patch(`/api/claim-reports/groups/${chat('-9802')}`).set(headers).send(on).expect(200);
    // Nor by continuing the group the bot left, or by separating one that continued it.
    const [left] = await db.query(`INSERT INTO claim_chats ("chatId", title, enabled, purpose, "leftAt") VALUES ('-9807', 'Load recovery', true, 'OTHER', now()) RETURNING id`);
    await db.query(`INSERT INTO claim_reports ("chatId", how) VALUES ($1, 'COMMAND')`, [left.id]);
    await db.query(`UPDATE claim_chats SET "looksLikeId" = $2 WHERE id = $1`, [chat('-9801'), left.id]);
    const state = async () => ({ chat: await db.query('SELECT enabled, version, "looksLikeId" FROM claim_chats WHERE id = $1', [chat('-9801')]), reports: await count('claim_reports', `"chatId" = '${left.id}'`) });
    expect((await agent.post(`/api/claim-reports/groups/${chat('-9801')}/continue`).set(headers).send({ version: 1 }).expect(400)).body.message).toContain('Load recovery group');
    expect(await state()).toEqual({ chat: [{ enabled: false, version: 1, looksLikeId: left.id }], reports: 1 });
    const [later] = await db.query(`INSERT INTO claim_chats ("chatId", title, enabled, purpose, "continuesFromId", "continuedAt") VALUES ('-9808', 'Load recovery', true, 'OTHER', $1, now()) RETURNING id`, [chat('-9801')]);
    await agent.post(`/api/claim-reports/groups/${later.id}/separate`).set(headers).send({ version: 1 }).expect(200);
    expect((await state()).chat[0].enabled).toBe(false);
    await db.query('DELETE FROM claim_reports');
    // A name like a driver's group turns claims on by itself elsewhere, never here.
    for (const [chatId, title] of [[-9801, 'Truck 512 · Riley Fox'], [-9804, 'Truck 513 · Sam Reed']] as const) {
      await db.query('DELETE FROM claim_chats WHERE "chatId" = $1', [String(chatId)]);
      updates.push({ update_id: nextUpdate++, my_chat_member: { chat: { id: chatId, type: 'supergroup', title }, new_chat_member: { status: 'member' } } } as never);
    }
    await read();
    expect(await db.query(`SELECT "chatId", enabled FROM claim_chats WHERE "chatId" IN ('-9801', '-9804') ORDER BY "chatId"`)).toEqual([{ chatId: '-9801', enabled: false }, { chatId: '-9804', enabled: true }]);
  });

  it('tells the group the number, city and due time only, with a button to the recovery', async () => {
    await link(); messages.length = 0;
    const id = await recovery(14, 'NEW');
    await tell(id, 'LR_NEW'); await sendGroups();
    expect(messages).toEqual([{ chat_id: '-9801', text: 'UGEM Workspace\n\nNew load recovery LR-0014. Lincoln, NE. Delivery due Dec 29, 8:00 AM, receiver’s time.', button: `http://localhost:3000/load-recovery/${id}` }]);
    expect(await people()).toEqual([]);
    // Several together: each once, with a button to the list; a day with no time is said so.
    messages.length = 0;
    const delivered = await recovery(15, 'AMOUNTS', null, 'DELIVERED'), not = await recovery(16, 'FINISHED', null, 'DELIVERED', 'PUT_BACK', 'NOT_DELIVERED'), fresh = await recovery(17, 'FINDING', null);
    await tell(delivered, 'LR_DELIVERED'); await tell(delivered, 'LR_DELIVERED'); await tell(not, 'LR_NOT_DELIVERED'); await tell(fresh, 'LR_NEW');
    await sendGroups();
    expect(messages).toHaveLength(1);
    expect(messages[0].button).toBe('http://localhost:3000/load-recovery');
    expect(messages[0].text.split('\n').slice(2).sort()).toEqual(['LR-0015: the load was delivered.', 'LR-0016: the load was not delivered.', 'New load recovery LR-0017. Lincoln, NE. Delivery due: not given.']);
  });

  it('sends nothing that stopped being true before it went', async () => {
    await link(); messages.length = 0;
    await tell(await recovery(20, 'NOT_NEEDED'), 'LR_NEW');
    const back = await recovery(21, 'ON_THE_WAY', null, 'DELIVERED', 'PUT_BACK'), changed = await recovery(22, 'AMOUNTS', null, 'DELIVERED', 'PUT_BACK', 'NOT_DELIVERED');
    await tell(back, 'LR_DELIVERED'); await tell(changed, 'LR_DELIVERED');
    await sendGroups();
    expect(messages).toEqual([]);
    expect(await db.query(`SELECT DISTINCT status, "failureCode" FROM telegram_group_deliveries`)).toEqual([{ status: 'SKIPPED', failureCode: 'NO_LONGER_DUE' }]);
    // The same for a recovery manager's own.
    await db.query(`UPDATE telegram_groups SET "unlinkedAt" = now()`);
    await tell(back, 'LR_DELIVERED');
    expect(await people()).toEqual([{ kind: 'LR_DELIVERED', status: 'SKIPPED', failureCode: 'NO_LONGER_DUE' }]);
    expect(messages).toEqual([]);
  });

  it('tells recovery managers themselves while no group is linked, and only them', async () => {
    const off = await db.getRepository(User).save({ firstName: 'Fictional', lastName: 'second', email: 'recovery.second@example.test', role: Role.RECOVERY_MANAGER, status: UserStatus.ACTIVE, passwordHash: 'x' });
    // Connected, but never told: the GM, and a recovery manager whose account is turned off.
    for (const [lastName, role, status, chatId] of [['gm', Role.GENERAL_MANAGER, UserStatus.ACTIVE, '902'], ['former', Role.RECOVERY_MANAGER, UserStatus.INACTIVE, '903']] as const) {
      const person = await db.getRepository(User).save({ firstName: 'Fictional', lastName, email: `recovery.${lastName}@example.test`, role, status, passwordHash: 'x' });
      await db.query(`INSERT INTO staff_telegram_links ("userId", "chatId", username, "linkedAt") VALUES ($1, $2, $3, now())`, [person.id, chatId, `fictional_${lastName}`]);
    }
    const recipients = async (about: string) => (await db.query('SELECT "recipientId" FROM notification_deliveries WHERE "referenceId" = $1', [about]) as { recipientId: string }[]).map(row => row.recipientId).sort();
    const id = await recovery(14, 'NEW');
    await tell(id, 'LR_NEW');
    expect(await recipients(id)).toEqual([manager.id, off.id].sort());
    expect(messages).toEqual([{ chat_id: '901', text: `New load recovery LR-0014. Lincoln, NE. Delivery due Dec 29, 8:00 AM, receiver’s time.\n\nhttp://localhost:3000/load-recovery/${id}`, button: null }]);
    expect(await people()).toEqual([{ kind: 'LR_NEW', status: 'SENT', failureCode: null }, { kind: 'LR_NEW', status: 'SKIPPED', failureCode: 'NOT_CONNECTED' }].sort((a, b) => a.status.localeCompare(b.status)));
    // Someone who stopped being a recovery manager before it went doesn't get it.
    await db.query('DELETE FROM notification_deliveries'); messages.length = 0;
    const notifications = app.get(NotificationsService), ids = await db.transaction(em => notifications.queueLoadRecovery(em, { id }, 'LR_NEW'));
    await db.query(`UPDATE users SET role = 'SAFETY_STAFF' WHERE id = ANY($1::uuid[])`, [[manager.id, off.id]]);
    notifications.dispatch(ids); await settle();
    expect(messages).toEqual([]);
    expect(await people()).toContainEqual({ kind: 'LR_NEW', status: 'SKIPPED', failureCode: 'NOT_RECIPIENT' });
    // The same people when the group can't get one.
    await db.query(`UPDATE users SET role = 'RECOVERY_MANAGER' WHERE id = ANY($1::uuid[])`, [[manager.id, off.id]]);
    await link(); const second = await recovery(15, 'NEW'); await tell(second, 'LR_NEW'); expect(await recipients(second)).toEqual([]);
    blocked.add('-9801'); await sendGroups(); await settle();
    expect(await recipients(second)).toEqual([manager.id, off.id].sort());
  });

  it('tells recovery managers instead when the bot was removed or the group is unlinked, once each, as one alert', async () => {
    let id = await link();
    const first = await recovery(14, 'NEW'), second = await recovery(15, 'NEW');
    await tell(first, 'LR_NEW'); blocked.add('-9801'); messages.length = 0;
    await sendGroups(); await settle();
    expect(messages.map(message => [message.chat_id, message.text.split('.')[0]])).toEqual([['901', 'New load recovery LR-0014']]);
    expect(await count('telegram_groups', '"lostAt" IS NOT NULL')).toBe(1);
    // Unlinked with one waiting.
    blocked.clear(); id = await link('LOAD_RECOVERY', recoveryChat, '482914');
    await tell(second, 'LR_NEW'); messages.length = 0;
    await agent.post(`/api/telegram/groups/${id}/unlink`).set(headers).send({}).expect(200); await settle();
    expect(messages.map(message => [message.chat_id, message.text.split('.')[0]])).toEqual([['901', 'New load recovery LR-0015']]);
    // Another group took its place with one waiting: the same.
    await link('LOAD_RECOVERY', recoveryChat, '482915'); const third = await recovery(16, 'NEW'); await tell(third, 'LR_NEW');
    await link('LOAD_RECOVERY', { id: -9805, type: 'supergroup', title: 'New recovery group' }, '482916'); messages.length = 0;
    await sendGroups(); await settle();
    expect(messages.map(message => message.chat_id)).toEqual(['901']);
    // System health reads the group's copy and the people's as one alert, so none of these reached nobody.
    expect(await reachedNobody(db)).toEqual([]);
    // With the alert set to both, they have their own already.
    await db.query(`INSERT INTO telegram_alert_routes (alert, "sendTo", "updatedBy") VALUES ('LOAD_RECOVERY', 'BOTH', $1)`, [admin.id]);
    const fourth = await recovery(17, 'NEW'); await tell(fourth, 'LR_NEW'); blocked.add('-9805');
    await sendGroups(); await settle();
    expect(await count('notification_deliveries', `"referenceId" = '${fourth}'`)).toBe(1);
  });

  it('tells recovery managers once after the fifth failed try, not before, also when the API stopped during it', async () => {
    await link(); const id = await recovery(14, 'NEW');
    await tell(id, 'LR_NEW'); failing.add('-9801'); messages.length = 0;
    for (let tries = 1; tries <= 5; tries++) { expect(messages).toEqual([]); await sendGroups(); await settle(); expect(await count('telegram_group_deliveries', `attempts = ${tries}`)).toBe(1); }
    expect(messages.map(message => message.chat_id)).toEqual(['901']);
    expect(await count('telegram_group_deliveries', `status = 'FAILED'`)).toBe(1);
    const second = await recovery(15, 'NEW'); await tell(second, 'LR_NEW'); messages.length = 0;
    await db.query(`UPDATE telegram_group_deliveries SET status = 'SENDING', attempts = 5, "claimedAt" = now() - interval '11 minutes' WHERE "referenceId" = $1`, [second]);
    await sendGroups(); await settle(); await sendGroups(); await settle();
    expect(messages.map(message => [message.chat_id, message.text.split('.')[0]])).toEqual([['901', 'New load recovery LR-0015']]);
    expect(await count('telegram_group_deliveries', `"failureCode" = 'MAX_ATTEMPTS'`)).toBe(1);
  });

  it('refuses a rollback while anything of its group or messages exists, and comes back', async () => {
    const things: [string, string][] = [
      [`INSERT INTO telegram_groups ("chatId", purpose, "linkedBy", "helpOn", "unlinkedAt") VALUES ('-9801', 'LOAD_RECOVERY', '${admin.id}', false, now())`, `DELETE FROM telegram_groups`],
      [`INSERT INTO telegram_group_link_codes ("codeHash", purpose, "createdBy", "expiresAt") VALUES ('${codeHash('123456')}', 'LOAD_RECOVERY', '${admin.id}', now())`, `DELETE FROM telegram_group_link_codes`],
      [`INSERT INTO telegram_alert_routes (alert, "sendTo", "updatedBy") VALUES ('LOAD_RECOVERY', 'BOTH', '${admin.id}')`, `DELETE FROM telegram_alert_routes`],
      [`INSERT INTO notification_deliveries (kind, "recipientId", "referenceId", channel, status) VALUES ('LR_NOT_DELIVERED', '${manager.id}', gen_random_uuid(), 'TELEGRAM', 'SENT')`, `DELETE FROM notification_deliveries`],
      [`WITH g AS (INSERT INTO telegram_groups ("chatId", purpose, "linkedBy") VALUES ('-9802', 'IT', '${admin.id}') RETURNING id) INSERT INTO telegram_group_deliveries ("groupId", kind, status) SELECT id, 'LR_NEW', 'SENT' FROM g`, `DELETE FROM telegram_group_deliveries`],
    ];
    await undoTo(db, MIGRATION);
    for (const [make, clear] of things) {
      await db.query(make);
      await expect(db.undoLastMigration()).rejects.toThrow('Refusing to roll back while a Load recovery group');
      expect(await latestApplied(db)).toBe(MIGRATION);
      await db.query(clear);
    }
    await db.query('DELETE FROM telegram_groups');
    // An account with the role stops slice 1a's own rollback, not this one.
    await undoTo(db, BEFORE); expect(await latestApplied(db)).toBe(BEFORE);
    await expect(db.query(`INSERT INTO telegram_groups ("chatId", purpose, "linkedBy", "helpOn") VALUES ('-9801', 'LOAD_RECOVERY', $1, false)`, [admin.id])).rejects.toThrow('CHK_telegram_groups_purpose');
    await db.runMigrations(); expect(await latestApplied(db)).toBe(newestMigration(db));
  });
});
