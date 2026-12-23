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
import { trackJob } from '../src/modules/health/job-runs';
import { CONFLICT_AFTER_MS, passingFailure, UpdatesService } from '../src/modules/updates/updates.service';
import { filesLine, reportMessage, startedLabel, statusLine } from '../src/modules/updates/claim-bot';
import { TelegramClient } from '../src/modules/updates/telegram.client';
import { ClaimReportsService } from '../src/modules/insurance/claim-reports';
import { ClaimBot } from '../src/modules/updates/claim-bot';
import { checkedKeywords, keywordMatch, maskText } from '../src/modules/updates/keywords';
import { readAnswer } from '../src/modules/updates/claude';
import { completeMfa, enrolForTest } from './mfa-helpers';
import { jpeg } from './documents.fixtures';
import { PDFDocument } from 'pdf-lib';
import { newestMigration, undoTo } from './migrations';
import { clearTables } from './clear-tables';
const integration = process.env.TEST_DATABASE_URL ? describe : describe.skip;

describe('keywords in every form and masking (sections 60 and 61)', () => {
  it('finds every ending of a keyword with *, keeps whole words without it, and checks the list', () => {
    const keywords = ['авари*', 'кырсык*', 'дтп', 'wet load', 'damage*'];
    expect(keywordMatch('Попал в АВАРИЮ на трассе', keywords)).toEqual({ keyword: 'авари*', word: 'АВАРИЮ' });
    expect(keywordMatch('Жолдо кырсыкка учурадым', keywords)).toEqual({ keyword: 'кырсык*', word: 'кырсыкка' });
    expect(keywordMatch('the wet  load is here', keywords)).toEqual({ keyword: 'wet load', word: 'wet  load' });
    expect(keywordMatch('undamaged and fine', keywords)).toBeNull(); // whole words: the * only adds endings
    expect(keywordMatch('видел ДТП на трассе', keywords)?.word).toBe('ДТП');
    expect(keywordMatch('Ёлка', ['елк*'])?.word).toBe('Ёлка'); // ё and е are the same letter
    expect(checkedKeywords(['a*'])).toEqual({ problem: 'In “a*”, write at least 3 letters before *.' });
    expect(checkedKeywords(['da*mage'])).toEqual({ problem: 'In “da*mage”, * can only come at the end.' });
    expect(checkedKeywords([' Авари* ', 'авари*', 'Wet   Load'])).toEqual({ keywords: ['авари*', 'wet load'] });
  });
  /**
   * MASK_CASES: the table every change to maskText must pass (the user agreed 2026-12-09 to mask nearly every number). Each row is
   * what a driver might write and exactly what Claude may read. Add a row for any new shape before changing the rule.
   */
  const MASK_CASES: [string, string][] = [
    // Phones in every shape drivers here write, and beside another number.
    ['авария, звони 8 900 123-45-67', 'авария, звони [number]'],
    ['8 (700) 123-45-67', '[number]'],
    ['0555 12 34 56 и 0700 123 456', '[number] и [number]'],
    ['+7 900 123-45-67, +996 555 123 456, +1 (202) 555-0188', '[number], [number], [number]'],
    ['123-45-67 и 555-0142, 867 5309', '[number] и [number], [number]'],
    ['Unit 2258 555-0142', 'Unit [number]'],
    // SSNs, licence and ID numbers, VINs, plates, emails, load numbers and larger amounts.
    ['SSN 123-45-6789 и 123 45 6789', 'SSN [number] и [number]'],
    ['licence D1234567 and CA1234567', 'licence [code] and [code]'],
    ['VIN 1HGCM82633A004352', 'VIN [code]'],
    ['7ABC123, 01KG123ABC, abc1234, KT4521', '[code], [code], [code], [code]'],
    ['ABC-1234 and ABC 1234', 'ABC-[number] and ABC [number]'],
    ['a.b@example.test', '[email]'],
    ['load 448812, сумма 1500 2000, 12,345,678 и 2,500', 'load [number], сумма [number], [number] и [number]'],
    // Kept as written: what Claude needs to tell a claim from chatter.
    ['ДТП 10 минут назад на трассе', 'ДТП 10 минут назад на трассе'],
    ['2 pallets, I-80, 100kg, 200км, 3паллеты, 200lbs', '2 pallets, I-80, 100kg, 200км, 3паллеты, 200lbs'],
    ['08.12.2026, 08/12, 2026-12-08, в 10:30', '08.12.2026, 08/12, 2026-12-08, в 10:30'],
    // Never across a line; a shape that isn't a real date is a number.
    ['звони 555\n0142', 'звони 555\n[number]'],
    ['12.34.56', '[number]'],
    // Fifth review: any kind of space, every dash, _ and / separate a number's parts, and digits of any script count.
    ['+996 555 123 456', '[number]'],
    ['0555–123–456', '[number]'],
    ['SSN 123 45 6789', 'SSN [number]'],
    ['123_456_789', '[number]'],
    ['５５５０１４２', '[number]'],
    ['555/123/4567', '[number]'],
    // Ninth review: a range of two dates or times stays as written; one that isn't real dates is a number.
    ['damage 8/12-8/15, 10:30–11:45', 'damage 8/12-8/15, 10:30–11:45'],
    ['13/45-8/15', '[number]'],
  ];
  it.each(MASK_CASES)('masks %j for Claude', (text, sent) => { expect(maskText(text)).toBe(sent); });
  it('saves a keyword with İ in the form messages are read in', () => {
    const saved = checkedKeywords(['İstanbul']);
    expect(keywordMatch('İstanbul yolu', 'keywords' in saved ? saved.keywords : [])).toEqual({ keyword: 'istanbul', word: 'İstanbul' });
  });
  it('keeps the found word aligned and matching with a letter whose lowercase is longer (İ)', () => {
    expect(keywordMatch('İSTANBUL yolu', ['istanbul'])?.word).toBe('İSTANBUL');
    expect(keywordMatch('İstanbul авария', ['авари*'])?.word).toBe('авария');
  });
  it('reads only Claude answers in the agreed form', () => {
    expect(readAnswer(JSON.stringify({ verdict: 'CLAIM', kind: 'CARGO', sure: 'HIGH', summary: ' Wet  load. ', language: 'Russian' })))
      .toEqual({ verdict: 'CLAIM', kind: 'CARGO', sure: 'HIGH', summary: 'Wet load.', language: 'Russian' });
    expect(readAnswer(JSON.stringify({ verdict: 'NOT', kind: 'CARGO', sure: 'LOW', summary: 'x', language: 'English' }))?.kind).toBeNull();
    expect(readAnswer('{"verdict":"MAYBE"}')).toBeNull();
    expect(readAnswer('not json')).toBeNull();
  });
});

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
    // Unit, Truck or # before the number, and an MC in brackets at the end, kept apart from the driver.
    const ozon = 'Ozon LLC & <number> <driver>';
    expect(readDriverGroup('OZON LLC & 3083 Birzhan Tilepov (Saur Trans Inc)', ozon)).toEqual({ truckNumber: '3083', driverName: 'Birzhan Tilepov', mcName: 'Saur Trans Inc' });
    expect(readDriverGroup('Ozon LLC & Unit 2258 Timur Kenesbayev (Ozon Logistics Corp)', ozon)).toEqual({ truckNumber: '2258', driverName: 'Timur Kenesbayev', mcName: 'Ozon Logistics Corp' });
    expect(readDriverGroup('Ozon LLC & #77 Kai Lund', ozon)).toEqual({ truckNumber: '77', driverName: 'Kai Lund' });
  });
});

// Section 50 part 5: claim reports from Telegram groups. A fake Bot API on localhost; fictional people and messages only.
integration('Claims from Telegram (disposable PostgreSQL)', () => {
  let app: INestApplication, db: DataSource, closeSessions: () => Promise<void>, telegram: Server, manager: User, agent: ReturnType<typeof request.agent>;
  let env: ReturnType<typeof validateEnvironment>, headers: Record<string, string>, nextUpdate = 900000, messageId = 1;
  // Section 61: a local fake of the Claude API. Each test sets the answer; every request's message text is kept to check what was sent.
  let claude: Server, claudeAnswer: object | number = { verdict: 'CLAIM', kind: 'CARGO', sure: 'HIGH', summary: 'A load got wet.', language: 'Russian' };
  // Set to hold Claude's answers back until it resolves: what people do while Claude is still reading.
  let claudeHold: Promise<void> | null = null;
  const holdClaude = () => { let release!: () => void; claudeHold = new Promise(resolve => { release = resolve; }); return () => { claudeHold = null; release(); }; };
  const claudeAsked: { text: string; body: Record<string, unknown> }[] = [];
  const botToken = `12345678:${randomBytes(24).toString("base64url")}`, password = randomBytes(24).toString('base64url');
  const storage = mkdtempSync(join(tmpdir(), 'claim-reports-'));
  const updates: Record<string, unknown>[] = [], sent: { chat_id: string; text: string; thread?: number; message_id?: number; buttons?: { text: string; callback_data: string }[][]; replyTo?: number }[] = [];
  // Section 53: what the bot changed, answered, reacted to, pinned and deleted, and the groups where it isn't allowed to pin.
  const edits: { chat_id: string; message_id: number; text: string; buttons: { text: string; callback_data: string }[][] }[] = [], taps: { id: string; text?: string }[] = [];
  const reactions: number[] = [], pins: number[] = [], deleted: number[] = [], pinRefused = new Set<string>(), deletedPins = new Set<number>(), sendRefused = new Set<string>(), sendLimited = new Set<string>();
  // How many of the next reads Telegram refuses because another read is open (409).
  let conflicts = 0;
  // Another program keeps its own read open: it ends every waiting read of ours, while short reads work.
  let rival = false;
  // Telegram not answering a file (a passing failure of the service, not of the file).
  let filesDown = false;
  let botMessage = 70000;
  const tap = (data: string, messageId: number, chat: { id: number; type: string } = driverGroup, from: object = sam) => updates.push({ update_id: nextUpdate++, callback_query: { id: `tap-${nextUpdate}`, data, from, message: { message_id: messageId, chat } } });
  const bot = { id: 999, is_bot: true, username: 'ugem_claims_bot', first_name: 'UGEM Workspace' };
  const helperOn = (fields: Record<string, boolean> = {}) => db.query(`UPDATE claim_settings SET "askKeyword" = $1, "askKind" = $2, "askFollowUp" = $3, "showStatus" = $4, "pinOn" = $5`,
    [fields.askKeyword ?? true, fields.askKind ?? true, fields.askFollowUp ?? true, fields.showStatus ?? true, fields.pinOn ?? false]);
  // The bot changes its messages after a check ends, and after the manager's change in the background: wait for it.
  const until = async (check: () => boolean) => { for (let i = 0; i < 40 && !check(); i++) await new Promise(resolve => setTimeout(resolve, 50)); expect(check()).toBe(true); };
  const photoBytes = jpeg();
  // A fictional MP4: its first box names ftyp, which is all the API checks.
  const videoBytes = Buffer.concat([Buffer.from([0, 0, 0, 0x18]), Buffer.from('ftypisom', 'latin1'), Buffer.alloc(200, 7)]);
  const video = (unique: string, fields: Record<string, unknown> = {}) => ({ file_id: `vid-${unique}`, file_unique_id: unique, duration: 42, mime_type: 'video/mp4', file_size: 14_000_000, ...fields });
  let pdfBytes = Buffer.alloc(0);
  // Like the real service, a background task's error stops there: a two-minute sweep caught by the suite closing fails no test.
  const email = { enabled: false, runInBackground: (work: () => Promise<unknown>) => { void work().catch(() => undefined); } } as unknown as EmailService;
  const driverGroup = { id: -2001, type: 'supergroup', title: 'Truck 112 · Sam Rivera' }, otherGroup = { id: -2002, type: 'supergroup', title: 'Weekend chat' };
  const sam = { id: 501, first_name: 'Sam', last_name: 'Rivera', username: 'samrivera' }, riley = { id: 502, first_name: 'Riley', last_name: 'Santos' };
  const post = (chat: object, fields: Record<string, unknown>, from: object = sam) => { const message = { message_id: messageId++, date: Math.floor(Date.now() / 1000), chat, from, ...fields }; updates.push({ update_id: nextUpdate++, message }); return message; };
  const added = (chat: object) => updates.push({ update_id: nextUpdate++, my_chat_member: { chat, new_chat_member: { status: 'member' } } });
  const photo = (unique: string) => [{ file_id: `small-${unique}`, file_unique_id: `s-${unique}`, width: 90, height: 90 }, { file_id: `large-${unique}`, file_unique_id: unique, width: 1280, height: 960 }];
  // Check now answers before the bot's work in the groups is done (section 53): wait for that too.
  const read = async () => { const body = (await agent.post('/api/claim-reports/refresh').set(headers).send({}).expect(200)).body; await app.get(UpdatesService, { strict: false }).claimBotIdle(); return body; };

  beforeAll(async () => {
    const blank = await PDFDocument.create(); blank.addPage([612, 792]); blank.addPage([612, 792]); pdfBytes = Buffer.from(await blank.save());
    telegram = createServer((req, res) => { let body = ''; req.on('data', chunk => { body += chunk; }); req.on('end', () => {
      const reply = (status: number, data: unknown) => { res.writeHead(status, { 'content-type': 'application/json' }); res.end(JSON.stringify(data)); };
      if (req.url?.startsWith(`/file/bot${botToken}/`)) { const pdf = req.url.includes('doc-') || req.url.includes('vid-junk'), video = !pdf && req.url.includes('vid-'); res.writeHead(200, { 'content-type': video ? 'video/mp4' : pdf ? 'application/pdf' : 'image/jpeg' }); return res.end(video ? videoBytes : pdf ? pdfBytes : photoBytes); }
      if (req.url?.split('/')[1] !== `bot${botToken}`) return reply(401, { ok: false });
      const input = JSON.parse(body || '{}'), method = req.url?.split('/').pop();
      if (method === 'getFile' && filesDown) return reply(502, { ok: false });
      if (method === 'getUpdates' && rival && input.timeout > 0) return reply(409, { ok: false, description: 'Conflict: terminated by other getUpdates request' });
      if (method === 'getUpdates' && conflicts > 0) { conflicts -= 1; return reply(409, { ok: false, description: 'Conflict: terminated by other getUpdates request' }); }
      if (method === 'sendMessage' && sendLimited.has(String(input.chat_id))) return reply(429, { ok: false, description: 'Too Many Requests: retry after 1', parameters: { retry_after: 1 } });
      if (method === 'sendMessage' && sendRefused.has(String(input.chat_id))) return reply(403, { ok: false, description: 'Forbidden: bot is not a member of the supergroup chat' });
      if ((method === 'deleteMessage' || method === 'editMessageText') && input.message_id === 424242) return reply(400, { ok: false, description: `Bad Request: message to ${method === 'deleteMessage' ? 'delete' : 'edit'} not found` });
      if (method === 'getUpdates') return reply(200, { ok: true, result: updates.filter(update => (update.update_id as number) >= input.offset).slice(0, input.limit ?? 100) });
      if (method === 'sendMessage') { const id = botMessage++; sent.push({ chat_id: String(input.chat_id), text: input.text, thread: input.message_thread_id, message_id: id, buttons: input.reply_markup?.inline_keyboard, replyTo: input.reply_parameters?.message_id });
        return reply(200, { ok: true, result: { message_id: id } }); }
      if (method === 'editMessageText') { const same = [...edits].reverse().find(edit => edit.message_id === input.message_id && edit.chat_id === String(input.chat_id));
        if (same && same.text === input.text && JSON.stringify(same.buttons) === JSON.stringify(input.reply_markup?.inline_keyboard ?? [])) return reply(400, { ok: false, description: 'Bad Request: message is not modified' });
        edits.push({ chat_id: String(input.chat_id), message_id: input.message_id, text: input.text, buttons: input.reply_markup?.inline_keyboard ?? [] }); return reply(200, { ok: true, result: true }); }
      if (method === 'answerCallbackQuery') { taps.push({ id: input.callback_query_id, text: input.text }); return reply(200, { ok: true, result: true }); }
      if (method === 'setMessageReaction') { reactions.push(input.message_id); return reply(200, { ok: true, result: true }); }
      if (method === 'deleteMessage') { deleted.push(input.message_id); return reply(200, { ok: true, result: true }); }
      if (method === 'pinChatMessage' && deletedPins.has(input.message_id)) return reply(400, { ok: false, description: 'Bad Request: message to pin not found' });
      if (method === 'pinChatMessage') { if (pinRefused.has(String(input.chat_id))) return reply(400, { ok: false, description: 'Bad Request: not enough rights to manage pinned messages in the chat' });
        pins.push(input.message_id); return reply(200, { ok: true, result: true }); }
      // Section 54: a video's real size; "vid-huge" is larger than Telegram lets a bot fetch, though the message didn't say so.
      if (method === 'getFile' && input.file_id === 'vid-gone') return reply(400, { ok: false, description: 'Bad Request: wrong file_id or the file is temporarily unavailable' });
      if (method === 'getFile' && input.file_id === 'vid-toobig') return reply(400, { ok: false, description: 'Bad Request: file is too big' });
      if (method === 'getFile' && input.file_id === 'vid-nosize') return reply(200, { ok: true, result: { file_id: input.file_id, file_path: 'videos/vid-nosize.mp4' } });
      if (method === 'getFile' && String(input.file_id).startsWith('vid-')) return reply(200, { ok: true, result: { file_id: input.file_id, file_path: `videos/${input.file_id}.mp4`, file_size: input.file_id === 'vid-huge' ? 30_000_000 : videoBytes.length } });
      if (method === 'getFile') return reply(200, { ok: true, result: { file_id: input.file_id, file_path: `photos/${input.file_id}.jpg`, file_size: String(input.file_id).startsWith('doc-') ? pdfBytes.length : photoBytes.length } });
      reply(404, { ok: false }); }); });
    await new Promise<void>(resolve => telegram.listen(0, '127.0.0.1', resolve));
    claude = createServer((req, res) => { let body = ''; req.on('data', chunk => { body += chunk; }); req.on('end', () => {
      const input = JSON.parse(body || '{}'); claudeAsked.push({ text: input.messages?.[0]?.content, body: input });
      void (claudeHold ?? Promise.resolve()).then(() => { res.writeHead(typeof claudeAnswer === 'number' ? claudeAnswer : 200, { 'content-type': 'application/json' });
      res.end(JSON.stringify(typeof claudeAnswer === 'number' ? { type: 'error', error: { type: 'api_error', message: 'fake' } }
        : { id: 'msg_fake', type: 'message', role: 'assistant', model: input.model, content: [{ type: 'text', text: JSON.stringify(claudeAnswer) }], stop_reason: 'end_turn', stop_sequence: null, usage: { input_tokens: 10, output_tokens: 10 } })); });
    }); });
    await new Promise<void>(resolve => claude.listen(0, '127.0.0.1', resolve));
    env = validateEnvironment({ NODE_ENV: 'test', DATABASE_URL: process.env.TEST_DATABASE_URL ?? 'postgresql://localhost/operations_m2_test', CORS_ORIGINS: 'http://localhost:3000',
      WEB_ORIGIN: 'http://localhost:3000', SESSION_SECRET: randomBytes(32).toString('hex'), BFF_SHARED_SECRET: randomBytes(32).toString('hex'), SESSION_TTL_SECONDS: 3600, MFA_ENCRYPTION_KEY: randomBytes(32).toString('base64'),
      STORAGE_DRIVER: 'local', STORAGE_LOCAL_DIR: storage,
      TELEGRAM_DELIVERY: 'bot', TELEGRAM_BOT_TOKEN: botToken, TELEGRAM_BOT_USERNAME: 'ugem_claims_bot', TELEGRAM_API_BASE: `http://127.0.0.1:${(telegram.address() as AddressInfo).port}`,
      ANTHROPIC_API_KEY: 'test-key-for-the-fake-claude-api', ANTHROPIC_API_BASE: `http://127.0.0.1:${(claude.address() as AddressInfo).port}` });
    headers = { 'x-workspace-key': env.BFF_SHARED_SECRET, origin: env.WEB_ORIGIN, 'x-csrf-protection': '1' };
    if (!new URL(env.DATABASE_URL).pathname.endsWith('_test')) throw new Error('Dedicated _test database required');
    db = await new DataSource(databaseOptions(env)).initialize(); await db.runMigrations();
    const module = await Test.createTestingModule({ imports: [ConfigModule.forRoot({ isGlobal: true, ignoreEnvFile: true, load: [() => env] }), TypeOrmModule.forRoot(databaseOptions(env)), AuthModule, InsuranceModule] })
      .overrideProvider(EmailService).useValue(email).compile();
    app = module.createNestApplication(); closeSessions = installSessions(app, env); configureApp(app, env.CORS_ORIGINS); await app.init();
  }, 30000);
  beforeEach(async () => {
    await clearTables(db, 'TRUNCATE users, staff_sessions, login_attempts, staff_mfa, claims, claim_chats, notification_deliveries, drivers, dispatch_members, telegram_groups CASCADE');
    // Section 50's tests run with the helper off (its words, word for word); section 53's turn it on.
    await db.query(`UPDATE claim_settings SET keywords = ARRAY['damage','wet load']::varchar(40)[], "keywordsOn" = true, "autoDriverGroups" = true, "driverPattern" = 'Truck <number> · <driver>', version = 1,
      "askKeyword" = false, "askKind" = false, "askFollowUp" = false, "showStatus" = false, "pinOn" = false, "accidentSteps" = NULL`);
    await db.query(`UPDATE telegram_poll_state SET "updateOffset" = $1`, [nextUpdate]);
    await db.query(`UPDATE claude_settings SET "on" = false, "askOnlyClaims" = true, "monthlyLimit" = 2000, version = 1, "translateOn" = false, "translateLimit" = 3000, "translateVersion" = 1, "translateOnSince" = NULL`);
    await db.query(`UPDATE claim_settings SET "languageWords" = '{}'::jsonb`);
    await db.query(`TRUNCATE claude_usage, claim_keyword_merges`);
    claudeAsked.length = 0; claudeAnswer = { verdict: 'CLAIM', kind: 'CARGO', sure: 'HIGH', summary: 'A load got wet.', language: 'Russian' };
    updates.length = 0; sent.length = 0; edits.length = 0; taps.length = 0; reactions.length = 0; pins.length = 0; deleted.length = 0; pinRefused.clear(); deletedPins.clear(); sendRefused.clear(); sendLimited.clear(); conflicts = 0; rival = false; filesDown = false;
    manager = await db.getRepository(User).save({ firstName: 'Dana', lastName: 'Claims', email: 'dana.claims@example.test', role: Role.INSURANCE_CLAIMS_MANAGER, status: UserStatus.ACTIVE, passwordHash: await hashPassword(password) });
    const secret = await enrolForTest(db, env.MFA_ENCRYPTION_KEY!, manager.id);
    agent = request.agent(app.getHttpServer());
    const login = await agent.post('/api/auth/login').set(headers).send({ email: manager.email, password }).expect(200);
    if (login.body.mfa) expect((await completeMfa(agent, headers, db, manager.id, secret)).status).toBe(200);
  });
  afterAll(async () => {
    if (closeSessions) await closeSessions(); if (app) await app.close(); telegram?.close(); claude?.close();
    if (db?.isInitialized) { await clearTables(db, 'TRUNCATE users, claims, claim_chats, notification_deliveries, drivers, dispatch_members CASCADE');
      await db.query(`UPDATE claim_settings SET version = 1, "askKeyword" = true, "askKind" = true, "askFollowUp" = true, "showStatus" = true, "pinOn" = true, "accidentSteps" = NULL,
        "pinText" = DEFAULT, "photoLists" = DEFAULT, "languageWords" = DEFAULT`); await db.query(`UPDATE claude_settings SET "on" = false, version = 1, "translateOn" = false, "translateLimit" = 3000, "translateVersion" = 1, "translateOnSince" = NULL`);
      await db.query('TRUNCATE claude_usage'); await db.destroy(); }
    rmSync(storage, { recursive: true, force: true });
  });

  it('finds keywords in every form, says which word found a possible claim, and tries a message with the words in the form', async () => {
    const [{ version }] = await db.query(`SELECT version FROM claim_settings`);
    const settings = { version, keywordsOn: true, autoDriverGroups: true, driverPattern: 'Truck <number> · <driver>' };
    await agent.patch('/api/claim-reports/settings').set(headers).send({ ...settings, keywords: ['a*'] }).expect(400);
    await agent.patch('/api/claim-reports/settings').set(headers).send({ ...settings, keywords: ['авари*', 'кырсык*', 'damage*', 'wet load'] }).expect(200);
    added(driverGroup);
    post(driverGroup, { text: 'Попал в аварию на I-80 (fictional)' }); await read();
    expect(await db.query(`SELECT possible, "foundKeyword", "foundWord", "aiAskedAt" FROM claim_reports`)).toEqual([{ possible: true, foundKeyword: 'авари*', foundWord: 'аварию', aiAskedAt: null }]);
    expect(claudeAsked).toHaveLength(0); // Claude is off until an administrator turns it on
    const list = (await agent.get('/api/claim-reports?tab=POSSIBLE').set(headers).expect(200)).body.items;
    expect(list[0]).toMatchObject({ foundKeyword: 'авари*', foundWord: 'аварию', aiVerdict: null });
    const tried = (text: string, keywords = ['кырсык*']) => agent.post('/api/claim-reports/keywords/try').set(headers).send({ text, keywords }).expect(200).then(res => res.body);
    expect(await tried('Жолдо кырсыкка учурадым')).toEqual({ outcome: 'POSSIBLE', keyword: 'кырсык*', word: 'кырсыкка', claude: null });
    expect(await tried('/claim кырсык')).toMatchObject({ outcome: 'REPORT' });
    // As the bot reads them: a report number, and /claim addressed to this bot, are reports and never go to Claude.
    expect(await tried('#R-0031 кырсык')).toMatchObject({ outcome: 'REPORT' });
    expect(await tried('/claim@ugem_claims_bot кырсык')).toMatchObject({ outcome: 'REPORT' });
    expect(await tried('Когда зарплата?')).toMatchObject({ outcome: 'NONE' });
    await agent.post('/api/claim-reports/keywords/try').set(headers).send({ text: 'x', keywords: ['ab*'] }).expect(400);
    // With Look for keywords off in the form, a keyword message isn't kept, as in the group.
    expect((await agent.post('/api/claim-reports/keywords/try').set(headers).send({ text: 'Жолдо кырсыкка учурадым', keywords: ['кырсык*'], keywordsOn: false }).expect(200)).body.outcome).toBe('NONE');
    // A group Telegram upgrades forgets the old group's message on a possible claim, so a late question never replies there.
    const [{ id: possibleId }] = await db.query(`SELECT id FROM claim_reports WHERE possible`);
    expect((await db.query(`SELECT "botReplyTo" FROM claim_reports WHERE id = $1`, [possibleId]))[0].botReplyTo).not.toBeNull();
    post(driverGroup, { migrate_to_chat_id: -1002001 }); post({ ...driverGroup, id: -1002001 }, { migrate_from_chat_id: driverGroup.id }); await read();
    expect((await db.query(`SELECT "botReplyTo" FROM claim_reports WHERE id = $1`, [possibleId]))[0].botReplyTo).toBeNull();
  });

  it('asks Claude about the masked text of a flagged message, and asks in the group only when Claude thinks it is a claim', async () => {
    // Only an administrator changes Claude's settings: the claims manager gets 404.
    await agent.get('/api/claude-settings').set(headers).expect(403);
    await agent.patch('/api/claude-settings').set(headers).send({ version: 1, on: true, askOnlyClaims: true, monthlyLimit: 2000 }).expect(403);
    await db.query(`UPDATE claude_settings SET "on" = true`);
    await helperOn({ askKind: false, askFollowUp: false, showStatus: false, pinOn: false });
    expect((await agent.get('/api/claim-reports/groups').set(headers).expect(200)).body.claude).toEqual({ on: true, connected: true, askOnlyClaims: true, translateOn: false });
    added(driverGroup);
    const WET_SENT = 'Sent by: the driver, or someone the bot doesn’t know\nForwarded: no\nIt replies to: (nothing)\nMessage:\nLoad damage, wet boxes. Call me [number] (fictional)';
    const wet = post(driverGroup, { text: 'Load damage, wet boxes. Call me +1 202 555 0188 (fictional)' }, riley); await read();
    await app.get(ClaimBot).claudeIdle(); await app.get(ClaimBot).translateIdle();
    // Only the masked text went to Claude, with its context by role (section 70): no sender's name, group or number.
    expect(claudeAsked.map(asked => asked.text)).toEqual([WET_SENT]);
    expect(JSON.stringify(claudeAsked[0].body)).not.toMatch(/Riley|Truck 112|Sam Rivera|202 555/);
    expect(claudeAsked[0].body.model).toBe('claude-opus-5-5');
    const [first] = await db.query(`SELECT id, "aiVerdict", "aiKind", "aiSure", "aiSummary", "aiSentText", "aiFallback" FROM claim_reports`);
    expect(first).toMatchObject({ aiVerdict: 'CLAIM', aiKind: 'CARGO', aiSure: 'HIGH', aiSummary: 'A load got wet.', aiSentText: WET_SENT, aiFallback: null });
    expect(sent.filter(message => message.text === 'Is this a claim?').map(message => message.replyTo)).toEqual([wet.message_id]);
    // Claude says it isn't a claim: kept, folded last, and the group isn't asked (and the 10-minute gap isn't the reason).
    await db.query(`UPDATE claim_chats SET "lastQuestionAt" = NULL`); sent.length = 0;
    claudeAnswer = { verdict: 'NOT', kind: 'NONE', sure: 'MEDIUM', summary: 'No damage today.', language: 'English' };
    post(driverGroup, { text: 'No damage today, all good (fictional)' }, riley); await read(); await app.get(ClaimBot).claudeIdle(); await app.get(ClaimBot).translateIdle();
    expect(sent.filter(message => message.text === 'Is this a claim?')).toHaveLength(0);
    const possible = (await agent.get('/api/claim-reports?tab=POSSIBLE').set(headers).expect(200)).body.items;
    expect(possible.map((row: { aiVerdict: string }) => row.aiVerdict)).toEqual(['CLAIM', 'NOT']);
    // Claude can't answer: the keywords decide, as before Claude, and the group is asked.
    claudeAnswer = 500; sent.length = 0;
    post(driverGroup, { text: 'damage on the trailer door (fictional)' }, riley); await read(); await app.get(ClaimBot).claudeIdle(); await app.get(ClaimBot).translateIdle();
    expect((await db.query(`SELECT "aiFallback" FROM claim_reports WHERE "aiFallback" IS NOT NULL`)).map((row: { aiFallback: string }) => row.aiFallback)).toEqual(['ERROR']);
    expect(sent.filter(message => message.text === 'Is this a claim?')).toHaveLength(1);
    // The month's limit reached: Claude isn't asked at all.
    await db.query(`UPDATE claude_settings SET "monthlyLimit" = 3`); claudeAsked.length = 0; claudeAnswer = { verdict: 'CLAIM', kind: 'CARGO', sure: 'HIGH', summary: 'x', language: 'English' };
    post(driverGroup, { text: 'more damage (fictional)' }, riley); await read(); await app.get(ClaimBot).claudeIdle(); await app.get(ClaimBot).translateIdle();
    expect(claudeAsked).toHaveLength(0);
    expect((await db.query(`SELECT count(*)::int AS n FROM claim_reports WHERE "aiFallback" = 'LIMIT'`))[0].n).toBe(1);
    // A possible claim merged into a report is deleted, but its Claude call still counts toward the month.
    await db.query(`DELETE FROM claim_reports WHERE "aiFallback" = 'ERROR'`);
    expect(await db.query(`SELECT asked, failed FROM claude_usage`)).toEqual([{ asked: 3, failed: 1 }]);
    // Try a message keeps to the limit too.
    expect((await agent.post('/api/claim-reports/keywords/try').set(headers).send({ text: 'damage here', keywords: ['damage'] }).expect(200)).body.claude).toEqual({ fallback: 'LIMIT' });
    expect(claudeAsked).toHaveLength(0);
    // Fifth review: several flagged messages in one read each reserve a use, so one place left lets one through.
    await db.query(`UPDATE claude_settings SET "monthlyLimit" = 4`);
    post(driverGroup, { text: 'damage one (fictional)' }, riley); post(driverGroup, { text: 'damage two (fictional)' }, riley); await read(); await app.get(ClaimBot).claudeIdle(); await app.get(ClaimBot).translateIdle();
    expect(claudeAsked).toHaveLength(1);
    expect((await db.query(`SELECT count(*)::int AS n FROM claim_reports WHERE "aiFallback" = 'LIMIT'`))[0].n).toBe(2);
    // A call cut off by a restart is given up after two minutes, and the keywords decide.
    await db.query(`UPDATE claude_settings SET "monthlyLimit" = 2000`);
    // A try is sent to Claude like the bot's messages, so it counts toward the month too.
    await agent.post('/api/claim-reports/keywords/try').set(headers).send({ text: 'damage here (fictional)', keywords: ['damage'] }).expect(200);
    expect((await db.query(`SELECT asked FROM claude_usage`))[0].asked).toBe(5);
    const [{ id: cut }] = await db.query(`UPDATE claim_reports SET "aiAt" = NULL, "aiVerdict" = NULL, "aiAskedAt" = now() - interval '3 minutes' WHERE id = $1 RETURNING id`, [first.id]).then(([rows]: [{ id: string }[]]) => rows);
    await app.get(ClaimBot).expire();
    expect((await db.query(`SELECT "aiFallback" FROM claim_reports WHERE id = $1`, [cut]))[0].aiFallback).toBe('LOST');
    // Sixth review: a lost call counts as one Claude couldn't answer.
    expect((await db.query(`SELECT sum(failed)::int AS n FROM claude_usage`))[0].n).toBe(2);
    // One lost days ago (the API was down) is finished too, so it never stays "reading"; the group isn't asked about it now.
    sent.length = 0; await db.query(`UPDATE claim_chats SET "lastQuestionAt" = NULL`);
    await db.query(`UPDATE claim_reports SET "aiFallback" = NULL, "aiAskedAt" = now() - interval '3 days' WHERE id = $1`, [cut]);
    await app.get(ClaimBot).expire();
    expect((await db.query(`SELECT "aiFallback" FROM claim_reports WHERE id = $1`, [cut]))[0].aiFallback).toBe('LOST');
    expect(sent.filter(message => message.text === 'Is this a claim?')).toHaveLength(0);
  });

  it('ignores what Claude is highly sure isn’t a claim, read with its context, keeping only the count (section 70)', async () => {
    await db.query(`UPDATE claude_settings SET "on" = true`);
    await helperOn({ askKeyword: true, askKind: false, askFollowUp: false, showStatus: false, pinOn: false });
    added(driverGroup);
    // A forwarded company notice that mentions damage: Claude reads it with its context and is highly sure it isn't a claim.
    claudeAnswer = { verdict: 'NOT', kind: 'NONE', sure: 'HIGH', summary: 'A company notice about the deductible.', language: 'English' };
    const original = post(driverGroup, { text: 'Weekly safety meeting moved to Friday' }, riley);
    post(driverGroup, { text: 'ATTENTION DRIVERS: the deductible for accident damage goes up (fictional)', forward_origin: { type: 'user' }, reply_to_message: { ...original, from: riley } }, riley);
    await read(); await app.get(ClaimBot).claudeIdle(); await app.get(ClaimBot).translateIdle();
    expect(claudeAsked.at(-1)!.text).toBe('Sent by: the driver, or someone the bot doesn’t know\nForwarded: yes\nIt replies to: Weekly safety meeting moved to Friday\nMessage:\nATTENTION DRIVERS: the deductible for accident damage goes up (fictional)');
    // Ignored like any other chat message: no question in the group, nothing listed anywhere, nothing of it kept; only the count.
    expect(sent.filter(message => message.text === 'Is this a claim?')).toHaveLength(0);
    for (const tab of ['WAITING', 'POSSIBLE', 'DONE']) expect((await agent.get(`/api/claim-reports?tab=${tab}`).set(headers).expect(200)).body.items).toHaveLength(0);
    expect(await db.query(`SELECT count(*)::int AS n FROM claim_reports`)).toEqual([{ n: 0 }]);
    expect(await db.query(`SELECT count(*)::int AS n FROM claim_report_messages`)).toEqual([{ n: 0 }]);
    expect(await db.query(`SELECT asked, ignored FROM claude_usage`)).toEqual([{ asked: 1, ignored: 1 }]);
    // An older page asking for Done's Closed by Claude filter still gets Done.
    await agent.get('/api/claim-reports?tab=DONE&closed=claude').set(headers).expect(200);
    // Only fairly sure: kept for the claims manager.
    claudeAnswer = { verdict: 'NOT', kind: 'NONE', sure: 'MEDIUM', summary: 'Probably no damage.', language: 'English' };
    post(driverGroup, { text: 'no damage I think (fictional)' }, riley); await read(); await app.get(ClaimBot).claudeIdle(); await app.get(ClaimBot).translateIdle();
    expect((await agent.get('/api/claim-reports?tab=POSSIBLE').set(headers).expect(200)).body.items).toHaveLength(1);
    // Ignored, then someone replies #claim to that message: it's a report as any #claim reply is, with the message it replies to.
    claudeAnswer = { verdict: 'NOT', kind: 'NONE', sure: 'HIGH', summary: 'A notice.', language: 'English' };
    const notice = post(driverGroup, { text: 'Reminder: report any damage at delivery (fictional)' }, riley);
    await read(); await app.get(ClaimBot).claudeIdle(); await app.get(ClaimBot).translateIdle();
    post(driverGroup, { text: '#claim this happened to me today', reply_to_message: { ...notice, from: riley } }, sam); await read();
    const waiting = (await agent.get('/api/claim-reports?tab=WAITING').set(headers).expect(200)).body.items;
    expect(waiting).toHaveLength(1);
    expect(waiting[0].messages.map((message: { text: string }) => message.text)).toEqual(['Reminder: report any damage at delivery (fictional)', '#claim this happened to me today']);
    // Is Claude helping? and the settings say how many were ignored; the fairly sure one is the one the group wasn't asked about.
    const admin = await db.getRepository(User).save({ firstName: 'Ada', lastName: 'Admin', email: 'ada.closed@example.test', role: Role.SYSTEM_ADMIN, status: UserStatus.ACTIVE, passwordHash: await hashPassword(password) });
    const secret = await enrolForTest(db, env.MFA_ENCRYPTION_KEY!, admin.id);
    const adminAgent = request.agent(app.getHttpServer());
    const login = await adminAgent.post('/api/auth/login').set(headers).send({ email: admin.email, password }).expect(200);
    if (login.body.mfa) expect((await completeMfa(adminAgent, headers, db, admin.id, secret)).status).toBe(200);
    const results = (await adminAgent.get('/api/claude-settings/results').set(headers).expect(200)).body;
    expect(results).toMatchObject({ ignored: 2, notAsked: 1 });
    expect((await adminAgent.get('/api/claude-settings').set(headers).expect(200)).body.ignored).toBe(2);
    // One the first version (Dec 9–10, dev and staging) closed into Done becomes ignored on the bot's next check: counted and deleted,
    // so no count takes it for a person's decision. Someone who still has it open is told what happened.
    const [kept] = (await agent.get('/api/claim-reports?tab=POSSIBLE').set(headers).expect(200)).body.items;
    await db.query(`UPDATE claim_reports SET status = 'NOT_A_CLAIM', reason = 'Claude: clearly not a claim.', "decidedAt" = now(), "aiClosedAt" = now() WHERE id = $1`, [kept.id]);
    await db.query(`UPDATE claude_usage SET ignored = 0`);
    await app.get(ClaimBot).expire();
    expect(await db.query(`SELECT count(*)::int AS n FROM claim_reports WHERE id = $1`, [kept.id])).toEqual([{ n: 0 }]);
    expect(await db.query(`SELECT sum(ignored)::int AS n FROM claude_usage`)).toEqual([{ n: 1 }]);
    const gone = await agent.post(`/api/claim-reports/${kept.id}/not-a-claim`).set(headers).send({ version: kept.version, reason: 'A notice' }).expect(404);
    expect(gone.body.message).toBe('This message isn’t here any more. It may have been added to another report in the group, or Claude may have ignored it as clearly not a claim. Reload the page.');
    await agent.get(`/api/claim-reports/${kept.id}/start`).set(headers).expect(404);
    // An older page's Reopen button gets a clear answer while the web catches up.
    expect((await agent.post(`/api/claim-reports/${kept.id}/reopen`).set(headers).send({ version: 1 }).expect(409)).body.message).toMatch(/^Nothing to reopen any more/);
    // An older instance during the deploy may still close one into Done: it never counts as a person's decision.
    claudeAnswer = { verdict: 'NOT', kind: 'NONE', sure: 'MEDIUM', summary: 'Probably a notice.', language: 'English' };
    post(driverGroup, { text: 'damage policy reminder (fictional)' }, riley); await read(); await app.get(ClaimBot).claudeIdle(); await app.get(ClaimBot).translateIdle();
    const [another] = (await agent.get('/api/claim-reports?tab=POSSIBLE').set(headers).expect(200)).body.items;
    expect(another).toBeTruthy();
    await db.query(`UPDATE claim_reports SET status = 'NOT_A_CLAIM', reason = 'Claude: clearly not a claim.', "decidedAt" = now(), "aiClosedAt" = now() WHERE id = $1`, [another.id]);
    const after = (await adminAgent.get('/api/claude-settings/results').set(headers).expect(200)).body;
    expect(after.matrix.notNot).toBe(0);
    expect(after.notAsked).toBe(0);
    // And the bot's next check turns it into ignored too.
    await app.get(ClaimBot).expire();
    expect(await db.query(`SELECT count(*)::int AS n FROM claim_reports WHERE id = $1`, [another.id])).toEqual([{ n: 0 }]);
    expect(await db.query(`SELECT sum(ignored)::int AS n FROM claude_usage`)).toEqual([{ n: 2 }]);
  });

  it('keeps the stored files of a possible claim someone turned into a report while Claude was reading it', async () => {
    await db.query(`UPDATE claude_settings SET "on" = true`);
    await helperOn({ askKeyword: true, askKind: false, askFollowUp: false, showStatus: false, pinOn: false });
    added(driverGroup);
    claudeAnswer = { verdict: 'NOT', kind: 'NONE', sure: 'HIGH', summary: 'A notice.', language: 'English' };
    const release = holdClaude();
    try {
      const keyword = post(driverGroup, { photo: photo('hold1'), caption: 'Rear bumper damage at the yard (fictional)' }, riley); await read();
      const [report] = await db.query(`SELECT id, possible FROM claim_reports`), [shot] = await db.query(`SELECT id FROM claim_report_photos`);
      expect(report.possible).toBe(true);
      // The claims manager opens the photo, so a copy is stored; then the driver says it is a claim.
      await agent.get(`/api/claim-reports/${report.id}/photos/${shot.id}`).set(headers).expect(200);
      post(driverGroup, { text: '/claim', reply_to_message: { ...keyword, from: riley } }, sam); await read();
      expect(await db.query(`SELECT id, possible, "aiAt" FROM claim_reports`)).toEqual([{ id: report.id, possible: false, aiAt: null }]);
      release(); await app.get(ClaimBot).claudeIdle(); await app.get(ClaimBot).translateIdle();
      // Claude's answer came too late to ignore it: the report stays, isn't counted as ignored, and its copy still opens without Telegram.
      expect(await db.query(`SELECT id, status, "aiVerdict", "aiSure" FROM claim_reports`)).toEqual([{ id: report.id, status: 'WAITING', aiVerdict: 'NOT', aiSure: 'HIGH' }]);
      await db.query(`UPDATE claim_report_photos SET "fileId" = 'gone-for-good'`);
      filesDown = true;
      expect((await agent.get(`/api/claim-reports/${report.id}/photos/${shot.id}`).set(headers).expect(200)).headers['content-type']).toBe('image/jpeg');
      expect(await db.query(`SELECT sum(ignored)::int AS n FROM claude_usage`)).toEqual([{ n: 0 }]);
    } finally { filesDown = false; release(); }
  });
  it('counts an ignored message in the month Claude was asked', async () => {
    await db.query(`UPDATE claude_settings SET "on" = true`);
    await helperOn({ askKeyword: true, askKind: false, askFollowUp: false, showStatus: false, pinOn: false });
    added(driverGroup);
    claudeAnswer = { verdict: 'NOT', kind: 'NONE', sure: 'HIGH', summary: 'A notice.', language: 'English' };
    const release = holdClaude();
    try {
      post(driverGroup, { text: 'Reminder about damage at delivery (fictional)' }, riley); await read();
      await db.query(`UPDATE claim_reports SET "aiAskedAt" = "aiAskedAt" - interval '40 days'`);
      release(); await app.get(ClaimBot).claudeIdle(); await app.get(ClaimBot).translateIdle();
      expect(await db.query(`SELECT count(*)::int AS n FROM claim_reports`)).toEqual([{ n: 0 }]);
      expect(await db.query(`SELECT ignored FROM claude_usage WHERE month = date_trunc('month', (now() - interval '40 days') AT TIME ZONE 'America/New_York')::date`)).toEqual([{ ignored: 1 }]);
    } finally { release(); }
  });
  it('compares Claude’s answers and each keyword with what happened to the possible claims (section 64)', async () => {
    await db.query(`UPDATE claude_settings SET "on" = true`);
    await helperOn({ askKeyword: false, askKind: false, askFollowUp: false, showStatus: false, pinOn: false });
    added(driverGroup);
    const say = async (text: string, answer: object) => { claudeAnswer = answer; post(driverGroup, { text }, riley); await read(); await app.get(ClaimBot).claudeIdle(); await app.get(ClaimBot).translateIdle(); };
    await say('pallet damage at the dock (fictional)', { verdict: 'CLAIM', kind: 'CARGO', sure: 'HIGH', summary: 'x', language: 'English' });
    await say('no damage today (fictional)', { verdict: 'NOT', kind: 'NONE', sure: 'MEDIUM', summary: 'x', language: 'English' });
    await say('no damage outside, wet inside (fictional)', { verdict: 'NOT', kind: 'NONE', sure: 'MEDIUM', summary: 'x', language: 'English' });
    await say('damage? (fictional)', { verdict: 'UNSURE', kind: 'NONE', sure: 'LOW', summary: 'x', language: 'English' });
    const reports: { id: string; version: number; aiVerdict: string; aiSure: string }[] = await db.query(`SELECT id, version, "aiVerdict", "aiSure" FROM claim_reports ORDER BY "createdAt"`);
    // Claude said a claim, and it was; Claude said not, and it wasn't; Claude said not, and it was (missed); the unsure one waits.
    await agent.post('/api/claims').set(headers).send({ reportId: reports[0].id, kind: 'CARGO', description: 'Pallet (fictional)' }).expect(201);
    await agent.post(`/api/claim-reports/${reports[1].id}/not-a-claim`).set(headers).send({ version: reports[1].version, reason: 'Nothing happened (fictional)' }).expect(200);
    const missed = (await agent.post('/api/claims').set(headers).send({ reportId: reports[2].id, kind: 'CARGO', description: 'Wet boxes (fictional)' }).expect(201)).body;
    // One joined to a report in the group: kept as a claim though the possible claim is gone.
    await db.query(`INSERT INTO claim_keyword_merges ("foundAt", keyword, "aiVerdict") VALUES (now(), 'damage', 'CLAIM')`);
    const admin = await db.getRepository(User).save({ firstName: 'Ada', lastName: 'Admin', email: 'ada.results@example.test', role: Role.SYSTEM_ADMIN, status: UserStatus.ACTIVE, passwordHash: await hashPassword(password) });
    const secret = await enrolForTest(db, env.MFA_ENCRYPTION_KEY!, admin.id);
    const adminAgent = request.agent(app.getHttpServer());
    const login = await adminAgent.post('/api/auth/login').set(headers).send({ email: admin.email, password }).expect(200);
    if (login.body.mfa) expect((await completeMfa(adminAgent, headers, db, admin.id, secret)).status).toBe(200);
    const results = (await adminAgent.get('/api/claude-settings/results').set(headers).expect(200)).body;
    expect(results).toMatchObject({ matrix: { claimClaim: 2, claimNot: 0, notClaim: 1, notNot: 1, unsureClaim: 0, unsureNot: 0 }, decided: 4, agreed: 3, missed: 1, waiting: 1, notAsked: 3, asked: 4, cost: 0.02 });
    expect(results.missedList).toEqual([expect.objectContaining({ id: reports[2].id, sure: 'MEDIUM', claimId: missed.id, text: expect.stringMatching(/Message:\nno damage outside, wet inside \(fictional\)$/) })]);
    expect(results.costPerMessage).toBe(0.005);
    // One joined to a report that Claude called not a claim: counted as missed and listed, so the two agree.
    await db.query(`INSERT INTO claim_keyword_merges ("foundAt", keyword, "aiVerdict") VALUES (now(), 'damage', 'NOT')`);
    const again = (await adminAgent.get('/api/claude-settings/results').set(headers).expect(200)).body;
    expect(again.missed).toBe(2);
    expect(again.missedList).toHaveLength(2);
    expect(again.missedList).toContainEqual(expect.objectContaining({ joined: true, claimId: null }));
    await adminAgent.get('/api/claude-settings/results?period=2026-13').set(headers).expect(400);
    await agent.get('/api/claude-settings/results').set(headers).expect(403);
    // Each keyword: what it found in the last 90 days, for the claims manager.
    const keywords = (await agent.get('/api/claim-reports/keyword-results').set(headers).expect(200)).body;
    expect(keywords.items).toEqual([{ keyword: 'damage', claims: 4, nots: 1, waiting: 1, found: 6, inList: true, mostlyNot: false }]);
  });

  it('lets the claims manager continue a group the bot left from the same group coming back under a new id, and separate them again (section 65)', async () => {
    added(driverGroup); post(driverGroup, { text: '/claim pallet down (fictional)' }); await read();
    const [earlier] = await db.query(`SELECT id FROM claim_chats WHERE "chatId" = '-2001'`);
    await db.query(`UPDATE claim_chats SET "driverName" = 'Sam Rivera Jr', "truckNumber" = '112' WHERE id = $1`, [earlier.id]);
    // Removed, then the same group comes back with a new id (Telegram made it a supergroup while the bot was out).
    updates.push({ update_id: nextUpdate++, my_chat_member: { chat: driverGroup, new_chat_member: { status: 'kicked' } } }); await read();
    const returning = { id: -1002001, type: 'supergroup', title: ' truck 112 ·  SAM RIVERA ' };
    added(returning); await read();
    // Seventh review: anyone can name a group like a left one, so nothing moves until the claims manager says Continue it.
    const [waiting] = await db.query(`SELECT id, "looksLikeId", "continuesFromId", version FROM claim_chats WHERE "chatId" = '-1002001'`);
    expect(waiting).toMatchObject({ looksLikeId: earlier.id, continuesFromId: null });
    expect((await db.query(`SELECT count(*)::int AS n FROM claim_reports WHERE "chatId" = $1`, [waiting.id]))[0].n).toBe(0);
    expect((await agent.get('/api/claim-reports/groups').set(headers).expect(200)).body.chats.find((chat: { id: string }) => chat.id === waiting.id)).toMatchObject({ looksLikeLeftAt: expect.any(String) });
    // Eighth review: a report started here while it only looked like the earlier group stays here when they're separated later.
    post(returning, { text: '/claim started before Continue it (fictional)' }); await read();
    waiting.version = (await db.query(`SELECT version FROM claim_chats WHERE id = $1`, [waiting.id]))[0].version;
    await agent.post(`/api/claim-reports/groups/${waiting.id}/continue`).set(headers).send({ version: waiting.version + 5 }).expect(409);
    await agent.post(`/api/claim-reports/groups/${waiting.id}/continue`).set(headers).send({ version: waiting.version }).expect(200);
    await agent.post(`/api/claim-reports/groups/${waiting.id}/continue`).set(headers).send({ version: waiting.version + 1 }).expect(400);
    const [now] = await db.query(`SELECT id, enabled, "driverName", "truckNumber", "continuesFromId", "looksLikeId", version FROM claim_chats WHERE "chatId" = '-1002001'`);
    expect(now).toMatchObject({ enabled: true, driverName: 'Sam Rivera Jr', truckNumber: '112', continuesFromId: earlier.id, looksLikeId: null });
    // Ninth review: the earlier record is off, so the bot added back there never makes a second live group for Sam.
    expect((await db.query(`SELECT enabled FROM claim_chats WHERE id = $1`, [earlier.id]))[0].enabled).toBe(false);
    // Its report moved, forgetting the bot's message in the old chat (a number there means nothing in the new one), with a new version.
    expect(await db.query(`SELECT "botMessageId", version > 1 AS bumped FROM claim_reports WHERE "chatId" = $1 AND "movedFromChatId" = $2`, [now.id, earlier.id])).toEqual([{ botMessageId: '0', bumped: true }]);
    const groups = (await agent.get('/api/claim-reports/groups').set(headers).expect(200)).body;
    expect(groups.chats.find((chat: { id: string }) => chat.id === now.id)).toMatchObject({ continuedAt: expect.any(String), earlierLeftAt: expect.any(String) });
    // A report sent since stays with it when they're separated; the earlier one goes back.
    post(returning, { text: '/claim another one (fictional)' }); await read();
    const version = (await db.query(`SELECT version FROM claim_chats WHERE id = $1`, [now.id]))[0].version;
    // Offered for 7 days only, by the API too.
    await db.query(`UPDATE claim_chats SET "continuedAt" = "continuedAt" - interval '8 days' WHERE id = $1`, [now.id]);
    await agent.post(`/api/claim-reports/groups/${now.id}/separate`).set(headers).send({ version }).expect(400);
    await db.query(`UPDATE claim_chats SET "continuedAt" = "continuedAt" + interval '8 days' WHERE id = $1`, [now.id]);
    await agent.post(`/api/claim-reports/groups/${now.id}/separate`).set(headers).send({ version: version - 1 }).expect(409);
    // Section 66: the language copied from the earlier group, and whose messages it counted, go with the separation.
    await db.query(`UPDATE claim_chats SET language = 'ky', "languageMarks" = 'kk', "languageUserId" = 501, "languageUserFrom" = 'CLAIM' WHERE id = $1`, [now.id]);
    expect((await agent.post(`/api/claim-reports/groups/${now.id}/separate`).set(headers).send({ version }).expect(200)).body).toEqual({ id: now.id, version: version + 1 });
    expect(await db.query(`SELECT enabled, "driverName", "continuesFromId", language, "languageMarks", "languageUserId" FROM claim_chats WHERE id = $1`, [now.id]))
      .toEqual([{ enabled: false, driverName: null, continuesFromId: null, language: null, languageMarks: '', languageUserId: null }]);
    expect((await db.query(`SELECT enabled FROM claim_chats WHERE id = $1`, [earlier.id]))[0].enabled).toBe(true);
    expect((await db.query(`SELECT "chatId" FROM claim_reports ORDER BY number`)).map((row: { chatId: string }) => row.chatId)).toEqual([earlier.id, now.id, now.id]);
    await agent.post(`/api/claim-reports/groups/${now.id}/separate`).set(headers).send({ version: version + 1 }).expect(400);
    // Two left groups with one name, or a group the bot is still in with it: a new one starts fresh.
    await db.query(`INSERT INTO claim_chats ("chatId", title, "leftAt") VALUES ('-3001', 'Weekend chat', now()), ('-3002', 'weekend chat', now())`);
    await db.query(`UPDATE claim_chats SET enabled = true WHERE "chatId" IN ('-3001', '-3002')`);
    added({ id: -1003003, type: 'supergroup', title: 'Weekend chat' }); await read();
    expect((await db.query(`SELECT "looksLikeId" FROM claim_chats WHERE "chatId" = '-1003003'`))[0].looksLikeId).toBeNull();
    // Not the same: the suggestion goes and nothing moves.
    await db.query(`DELETE FROM claim_chats WHERE "chatId" IN ('-3002', '-1003003')`);
    added({ id: -1003004, type: 'supergroup', title: 'WEEKEND  chat' }); await read();
    const [other] = await db.query(`SELECT id, "looksLikeId", version FROM claim_chats WHERE "chatId" = '-1003004'`);
    expect(other.looksLikeId).not.toBeNull();
    await agent.post(`/api/claim-reports/groups/${other.id}/not-same`).set(headers).send({ version: other.version + 1 }).expect(409);
    expect((await agent.post(`/api/claim-reports/groups/${other.id}/not-same`).set(headers).send({ version: other.version }).expect(200)).body).toEqual({ id: other.id, version: other.version + 1 });
    expect((await db.query(`SELECT "looksLikeId", "continuesFromId" FROM claim_chats WHERE id = $1`, [other.id]))[0]).toEqual({ looksLikeId: null, continuesFromId: null });
    // Eighth review: once another group continues the earlier one, Continue it is refused and the mark goes for good.
    const [weekend] = await db.query(`SELECT id FROM claim_chats WHERE "chatId" = '-3001'`);
    await db.query(`UPDATE claim_chats SET "looksLikeId" = $2 WHERE id = $1`, [other.id, weekend.id]);
    await db.query(`UPDATE claim_chats SET "continuesFromId" = $2 WHERE id = $1`, [now.id, weekend.id]);
    const otherVersion = (await db.query(`SELECT version FROM claim_chats WHERE id = $1`, [other.id]))[0].version;
    await agent.post(`/api/claim-reports/groups/${other.id}/continue`).set(headers).send({ version: otherVersion }).expect(409);
    expect((await db.query(`SELECT "looksLikeId" FROM claim_chats WHERE id = $1`, [other.id]))[0].looksLikeId).toBeNull();
    // Ninth review: renamed since it was marked, Continue it is refused and the mark goes.
    await db.query(`UPDATE claim_chats SET "continuesFromId" = NULL WHERE id = $1`, [now.id]);
    await db.query(`UPDATE claim_chats SET "looksLikeId" = $2, title = 'Renamed chat' WHERE id = $1`, [other.id, weekend.id]);
    const renamedVersion = (await db.query(`SELECT version FROM claim_chats WHERE id = $1`, [other.id]))[0].version;
    await agent.post(`/api/claim-reports/groups/${other.id}/continue`).set(headers).send({ version: renamedVersion }).expect(409);
    expect((await db.query(`SELECT "looksLikeId", "continuesFromId" FROM claim_chats WHERE id = $1`, [other.id]))[0]).toEqual({ looksLikeId: null, continuesFromId: null });
    // The old record of a group Telegram upgraded (off, no reports) is never suggested.
    await db.query(`INSERT INTO claim_chats ("chatId", title, "leftAt") VALUES ('-3010', 'Old basic group', now())`);
    added({ id: -1003010, type: 'supergroup', title: 'Old basic group' }); await read();
    expect((await db.query(`SELECT "looksLikeId" FROM claim_chats WHERE "chatId" = '-1003010'`))[0].looksLikeId).toBeNull();
  });

  it('lets only an administrator change Claude’s settings, and refuses turning it on without a key', async () => {
    const admin = await db.getRepository(User).save({ firstName: 'Ada', lastName: 'Admin', email: 'ada.admin@example.test', role: Role.SYSTEM_ADMIN, status: UserStatus.ACTIVE, passwordHash: await hashPassword(password) });
    const secret = await enrolForTest(db, env.MFA_ENCRYPTION_KEY!, admin.id);
    const adminAgent = request.agent(app.getHttpServer());
    const login = await adminAgent.post('/api/auth/login').set(headers).send({ email: admin.email, password }).expect(200);
    if (login.body.mfa) expect((await completeMfa(adminAgent, headers, db, admin.id, secret)).status).toBe(200);
    const before = (await adminAgent.get('/api/claude-settings').set(headers).expect(200)).body;
    expect(before).toMatchObject({ on: false, askOnlyClaims: true, monthlyLimit: 2000, connected: true, model: 'claude-opus-5-5', used: 0 });
    await adminAgent.patch('/api/claude-settings').set(headers).send({ version: before.version, on: true, askOnlyClaims: false, monthlyLimit: 500 }).expect(200);
    await adminAgent.patch('/api/claude-settings').set(headers).send({ version: before.version, on: false, askOnlyClaims: false, monthlyLimit: 500 }).expect(409);
    expect((await db.query(`SELECT "on", "askOnlyClaims", "monthlyLimit", "updatedBy" FROM claude_settings`))[0]).toEqual({ on: true, askOnlyClaims: false, monthlyLimit: 500, updatedBy: admin.id });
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
    expect(sent.at(-1)).toMatchObject({ chat_id: '-2003', text: `${label} isn’t open any more. Reply /claim to start a new report.` });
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
    expect((await db.query('SELECT name FROM migrations ORDER BY id DESC LIMIT 1'))[0].name).toBe(newestMigration(db));
    await undoTo(db, 'ClaimsWorkflow1793660000000'); // every newer migration, with nothing recorded
    expect((await db.query('SELECT name FROM migrations ORDER BY id DESC LIMIT 1'))[0].name).toBe('ClaimsWorkflow1793660000000');
    // Section 56: a tap on Accident earlier in this file told Safety; those alerts go first.
    await db.query(`UPDATE claim_reports SET "accidentAlertedAt" = NULL; UPDATE claims SET "accidentAlertedAt" = NULL; DELETE FROM notification_deliveries WHERE kind IN ('ACCIDENT_REPORTED','CLAIM_DUE','INCIDENT_ASKED'); DELETE FROM telegram_group_deliveries WHERE kind = 'ACCIDENT_REPORTED'; DELETE FROM insurance_reminders WHERE kind IN ('CLAIM_RESPOND','CLAIM_FOOTAGE')`);
    await db.undoLastMigration(); // ClaimsWorkflow (section 56), with nothing recorded here
    expect((await db.query('SELECT name FROM migrations ORDER BY id DESC LIMIT 1'))[0].name).toBe('HelpEverywhere1793650000000');
    await db.undoLastMigration(); // HelpEverywhere, with nothing recorded
    await db.undoLastMigration(); // GoogleSignIn, with nobody linked
    await db.undoLastMigration(); // ClaimVideoUploads, with nothing uploaded here
    expect((await db.query('SELECT name FROM migrations ORDER BY id DESC LIMIT 1'))[0].name).toBe('HelpRequests1793620000000');
    await db.undoLastMigration(); // HelpRequests, with nothing recorded
    expect((await db.query('SELECT name FROM migrations ORDER BY id DESC LIMIT 1'))[0].name).toBe('GoogleChecks1793610000000');
    // ClaudeIgnores rolls back with nothing ignored; AdminItPart2, EmergencyAdministrator and ItPeopleAlerts roll back with nothing recorded; ClaimLanguages rolls back with no language learned (cleared here), LeavingReasons, ClaimGroupReturns and ClaimKeywordsClaude with nothing recorded, SafetyNotices and ClaimMessageRetry with none here; ClaimVideos with no videos; ClaimHelper only with its settings as they started.
    await db.query(`UPDATE claim_settings SET "askKeyword" = true, "askKind" = true, "askFollowUp" = true, "showStatus" = true, "pinOn" = true`);
    await db.query(`UPDATE claim_chats SET language = NULL, "languageMarks" = '', "languageUserId" = NULL, "languageUserFrom" = NULL, "languageHadText" = false`);
    await db.undoLastMigration(); // GoogleChecks first
    await db.undoLastMigration(); await db.undoLastMigration(); await db.undoLastMigration(); await db.undoLastMigration(); await db.undoLastMigration(); await db.undoLastMigration(); await db.undoLastMigration(); await db.undoLastMigration(); await db.undoLastMigration(); await db.undoLastMigration(); await db.undoLastMigration(); await db.undoLastMigration(); await db.undoLastMigration(); await db.runMigrations(); await helperOn({ askKeyword: false, askKind: false, askFollowUp: false, showStatus: false });
    expect(await db.query(`SELECT "botId" FROM telegram_poll_state`)).toEqual([{ botId: null }]);
    added(driverGroup); await read();
    await db.query(`UPDATE telegram_poll_state SET "botId" = NULL, "updateOffset" = $1`, [nextUpdate + 1_000_000]);
    updates.length = 0; // The new bot has only its own messages, numbered far below the old bot's position.
    post(driverGroup, { text: '/claim sent to the new bot (fictional)' });
    conflicts = 1; // The waiting read meets the first look at the oldest update: it tries again instead of failing.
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

  // Section 53: the claims helper.
  it('asks what happened in the group, lists the photos that help, adds a reply to its message and says Received', async () => {
    await helperOn({ askKeyword: false, askFollowUp: false });
    await db.query(`UPDATE claim_settings SET "accidentSteps" = 'If anyone is hurt, call 911 first.'`);
    added(driverGroup);
    const start = post(driverGroup, { caption: '/claim 2 pallets crushed at the receiver', photo: photo('h1') });
    await read();
    const [report] = await db.query(`SELECT id, number, "botMessageId" FROM claim_reports`);
    const ask = sent.find(message => message.text.includes('What happened?'))!;
    expect(ask).toMatchObject({ chat_id: String(driverGroup.id), replyTo: start.message_id });
    expect(Number(report.botMessageId)).toBe(ask.message_id);
    expect(ask.buttons!.flat().map(button => button.callback_data)).toEqual([`k:${report.id}:C`, `k:${report.id}:A`, `k:${report.id}:T`, `k:${report.id}:O`]);
    tap(`k:${report.id}:C`, ask.message_id!);
    await read();
    expect(edits.at(-1)).toMatchObject({ message_id: ask.message_id, buttons: [] });
    expect(edits.at(-1)!.text).toContain('Photos that help a cargo claim:');
    expect(edits.at(-1)!.text).toContain('⏳ Waiting for the claims team · 1 photo');
    expect(taps).toHaveLength(1);
    expect(await db.query(`SELECT kind, "kindBy" FROM claim_reports`)).toEqual([{ kind: 'CARGO', kindBy: 'Sam Rivera' }]);
    // A second tap changes nothing and says so.
    tap(`k:${report.id}:A`, ask.message_id!, driverGroup, riley); await read();
    expect(taps.at(-1)!.text).toBe('Someone already answered.');
    // A reply to the bot's message adds to the report with a 👍, and the count goes up.
    const more = post(driverGroup, { photo: photo('h2'), caption: 'the seal', reply_to_message: { message_id: ask.message_id, chat: driverGroup, from: bot, text: 'R' } }, riley);
    await read();
    expect(reactions).toEqual([more.message_id]);
    expect(edits.at(-1)!.text).toContain('· 2 photos');
    expect((await db.query(`SELECT via FROM claim_report_messages ORDER BY "createdAt"`)).map((row: { via: string | null }) => row.via)).toEqual([null, 'BOT_REPLY']);
    // The claims team opening From Telegram says Received in the group.
    const list = (await agent.get('/api/claim-reports').set(headers).expect(200)).body;
    expect(list.items[0]).toMatchObject({ kind: 'CARGO', kindBy: 'Sam Rivera', byReply: 1 });
    await until(() => !!edits.at(-1)?.text.includes('✅ Received by the claims team · 2 photos'));
    // Accident shows the company's first steps first.
    post(driverGroup, { text: '#claim got hit on the highway exit' });
    await read();
    const second = sent.at(-1)!, [accident] = await db.query(`SELECT id FROM claim_reports WHERE id <> $1`, [report.id]);
    tap(`k:${accident.id}:A`, second.message_id!); await read();
    expect(edits.at(-1)!.text).toMatch(/^<b>🚨 R-\d{4} · Accident<\/b>\n\nIf anyone is hurt, call 911 first\.\n\nWhen it’s safe, photos that help:/);
    expect((await db.query(`SELECT "firstStepsShown" FROM claim_reports WHERE id = $1`, [accident.id]))[0].firstStepsShown).toBe(true);
    // A claim started from the report starts with that kind, and the group sees it opened.
    expect((await agent.get(`/api/claim-reports/${report.id}/start`).set(headers).expect(200)).body.kind).toBe('CARGO');
    const claim = (await agent.post('/api/claims').set(headers).send({ reportId: report.id, kind: 'CARGO', description: 'Two pallets crushed (fictional)' }).expect(201)).body;
    await until(() => edits.some(edit => edit.message_id === ask.message_id && edit.text.endsWith(`📁 Claim ${claim.number} opened`)));
    // A reply after that adds nothing and says where it went.
    post(driverGroup, { text: 'one more', reply_to_message: { message_id: ask.message_id, chat: driverGroup, from: bot } }); await read();
    expect(sent.at(-1)!.text).toMatch(/is already with the claims team\. Reply \/claim to this message to send it as a new report\.$/);
    // "This message" is theirs: the bot's words reply to it.
    expect(sent.at(-1)!.replyTo).toBe(messageId - 1);
  });

  it('moves a possible claim into R-… when #R-… or /claim R-… is replied to its message, so one photo never sits in two reports', async () => {
    await helperOn({ askKind: false, askFollowUp: false, showStatus: false });
    added(driverGroup);
    post(driverGroup, { text: '/claim pallets wet at delivery (fictional)' }); await read();
    const [open] = await db.query(`SELECT id, number FROM claim_reports`);
    const label = `R-${String(open.number).padStart(4, '0')}`;
    const keyword = post(driverGroup, { photo: photo('mv1'), caption: 'Rear bumper damage after backing (fictional)' }, riley); await read();
    expect(Number((await db.query(`SELECT count(*) FROM claim_reports WHERE possible`))[0].count)).toBe(1);
    post(driverGroup, { text: `#${label}`, reply_to_message: { ...keyword, chat: driverGroup } }); await read();
    expect(Number((await db.query(`SELECT count(*) FROM claim_reports WHERE possible`))[0].count)).toBe(0);
    expect(await db.query(`SELECT "reportId" FROM claim_report_photos`)).toEqual([{ reportId: open.id }]);
    expect((await db.query(`SELECT answer, "addedTo" FROM claim_questions WHERE kind = 'KEYWORD'`))[0]).toEqual({ answer: 'ADD', addedTo: open.id });
    // Moved by a reply, so not counted as added by a button.
    expect((await db.query(`SELECT via FROM claim_report_messages WHERE "telegramMessageId" = $1`, [keyword.message_id]))[0].via).toBeNull();
    // The question in the group closes as added, its buttons gone; tapping it changes nothing.
    const [question] = await db.query(`SELECT id, "botMessageId" FROM claim_questions WHERE kind = 'KEYWORD'`);
    expect(edits).toContainEqual({ chat_id: String(driverGroup.id), message_id: Number(question.botMessageId), text: `Added to ${label}.`, buttons: [] });
    tap(`q:${question.id}:n`, Number(question.botMessageId), driverGroup, riley); await read();
    expect(Number((await db.query(`SELECT count(*) FROM claim_reports`))[0].count)).toBe(1);
  });

  it('asks about a keyword message once, and New claim, Add to and Not a claim each do what they say', async () => {
    await helperOn({ askKind: false, askFollowUp: false, showStatus: false });
    added(driverGroup);
    post(driverGroup, { text: '/claim pallets wet at delivery' }); await read();
    const [open] = await db.query(`SELECT id, number FROM claim_reports`);
    const label = `R-${String(open.number).padStart(4, '0')}`;
    const first = post(driverGroup, { photo: photo('k1'), caption: 'Rear bumper damage after backing at the yard' }, riley);
    post(driverGroup, { text: 'more damage on the door, see you Monday' }, riley); // Within 10 minutes: kept, no question.
    await read();
    const questions = sent.filter(message => message.text === 'Is this a claim?');
    expect(questions).toHaveLength(1);
    expect(questions[0].replyTo).toBe(first.message_id);
    expect(questions[0].buttons!.flat().map(button => button.text)).toEqual(['New claim', 'Not a claim', expect.stringMatching(new RegExp(`^Add to ${label} · `))]);
    expect(Number((await db.query(`SELECT count(*) FROM claim_reports WHERE possible`))[0].count)).toBe(2);
    // Add to: the possible claim's message and photo join the open report.
    const [question] = await db.query(`SELECT id FROM claim_questions WHERE "replyTo" = $1`, [first.message_id]);
    tap(`q:${question.id}:a0`, questions[0].message_id!, driverGroup, riley); await read();
    expect(edits.at(-1)).toMatchObject({ message_id: questions[0].message_id, text: `Added to ${label}.`, buttons: [] });
    expect((await db.query(`SELECT count(*)::int AS n FROM claim_report_photos WHERE "reportId" = $1`, [open.id]))[0].n).toBe(1);
    expect(Number((await db.query(`SELECT count(*) FROM claim_reports WHERE possible`))[0].count)).toBe(1);
    // Not a claim: kept for the claims team under Done, and they can still start a claim from it.
    await db.query(`UPDATE claim_chats SET "lastQuestionAt" = NULL`);
    const second = post(driverGroup, { text: 'no damage, all good, delivered' }); await read();
    const [asked] = await db.query(`SELECT id, "botMessageId", "reportId" FROM claim_questions WHERE "replyTo" = $1`, [second.message_id]);
    tap(`q:${asked.id}:x`, Number(asked.botMessageId), driverGroup, riley); await read();
    expect(edits.at(-1)!.text).toBe('OK, not a claim.');
    expect((await db.query(`SELECT status, answer, "answeredBy" FROM claim_reports WHERE id = $1`, [asked.reportId]))[0]).toEqual({ status: 'NOT_A_CLAIM', answer: 'NOT_A_CLAIM', answeredBy: 'Riley Santos' });
    await agent.get(`/api/claim-reports/${asked.reportId}/start`).set(headers).expect(200);
    // Taken into a claim, it no longer says why it wasn't one.
    await agent.post('/api/claims').set(headers).send({ reportId: asked.reportId, kind: 'CARGO', description: 'Checked after all (fictional)' }).expect(201);
    expect((await db.query(`SELECT status, reason FROM claim_reports WHERE id = $1`, [asked.reportId]))[0]).toEqual({ status: 'CLAIMED', reason: null });
    // An answered question says so to anyone who taps it again.
    tap(`q:${asked.id}:n`, Number(asked.botMessageId)); await read();
    expect(taps.at(-1)!.text).toBe('Someone already answered.');
    // New claim: the question becomes the report's own message, and the claims manager is alerted.
    await db.query(`UPDATE claim_chats SET "lastQuestionAt" = NULL`);
    const third = post(driverGroup, { text: 'wet load at the receiver' }); await read();
    const [newOne] = await db.query(`SELECT id, "botMessageId", "reportId" FROM claim_questions WHERE "replyTo" = $1`, [third.message_id]);
    tap(`q:${newOne.id}:n`, Number(newOne.botMessageId)); await read();
    const made = (await db.query(`SELECT possible, answer, "botMessageId" FROM claim_reports WHERE id = $1`, [newOne.reportId]))[0];
    expect(made).toMatchObject({ possible: false, answer: 'NEW' });
    expect(made.botMessageId).toBe(newOne.botMessageId);
    expect(edits.at(-1)!.text).toMatch(/^Saved for the claims team as report R-\d{4}\./);
    expect(Number((await db.query(`SELECT count(*) FROM notification_deliveries WHERE kind = 'CLAIM_REPORT' AND "referenceId" = $1`, [newOne.reportId]))[0].count)).toBe(1);
  });

  it('asks about photos sent soon after a report by whoever started it, and forgets them when nobody answers', async () => {
    await helperOn({ askKeyword: false, askKind: false, showStatus: false });
    added(driverGroup);
    post(driverGroup, { text: '/claim trailer door dented at the dock' }); await read();
    const [report] = await db.query(`SELECT id, number FROM claim_reports`);
    const label = `R-${String(report.number).padStart(4, '0')}`;
    const firstPhoto = post(driverGroup, { photo: photo('f1'), media_group_id: 'album-f' });
    post(driverGroup, { photo: photo('f2'), media_group_id: 'album-f' });
    post(driverGroup, { photo: photo('f3') }, riley); // Riley didn't start or add to it: not asked about, and dropped.
    await read();
    const asks = sent.filter(message => message.text.startsWith('Add '));
    expect(asks).toHaveLength(1);
    expect(asks[0]).toMatchObject({ replyTo: firstPhoto.message_id });
    // Sent once both photos were saved, or changed to count them.
    const shown = edits.filter(edit => edit.message_id === asks[0].message_id).at(-1)?.text ?? asks[0].text;
    expect(shown).toBe(`Add these 2 photos to ${label}?`);
    expect((await db.query(`SELECT jsonb_array_length(held) AS n FROM claim_questions`))[0].n).toBe(2);
    const [question] = await db.query(`SELECT id FROM claim_questions`);
    tap(`q:${question.id}:a0`, asks[0].message_id!); await read();
    expect(edits.at(-1)).toMatchObject({ text: `Added to ${label}.`, buttons: [] });
    expect((await db.query(`SELECT count(*)::int AS n FROM claim_report_photos WHERE "reportId" = $1`, [report.id]))[0].n).toBe(2);
    expect((await db.query(`SELECT held, answer FROM claim_questions`))[0]).toEqual({ held: null, answer: 'ADD' });
    // Nobody answers the next one: after 24 hours it's removed and what it held is forgotten.
    post(driverGroup, { photo: photo('f4') }); await read();
    // Another photo on its own joins the question that's open instead of asking again.
    post(driverGroup, { photo: photo('f5') }); await read();
    expect(await db.query(`SELECT jsonb_array_length(held) AS n FROM claim_questions WHERE answer IS NULL`)).toEqual([{ n: 2 }]);
    const [later] = await db.query(`SELECT id, "botMessageId" FROM claim_questions WHERE answer IS NULL`);
    await db.query(`UPDATE claim_questions SET "expiresAt" = now() - interval '1 minute' WHERE id = $1`, [later.id]);
    await read();
    expect((await db.query(`SELECT held, answer FROM claim_questions WHERE id = $1`, [later.id]))[0]).toEqual({ held: null, answer: 'EXPIRED' });
    expect(deleted).toContain(Number(later.botMessageId));
    expect((await db.query(`SELECT count(*)::int AS n FROM claim_report_photos`))[0].n).toBe(2);
  });

  it('posts and pins the how-to in a group turned on, says how to let it pin, and pins again from the page', async () => {
    await helperOn({ pinOn: true });
    const truck = { id: -2010, type: 'supergroup', title: 'Truck 300 · Ali Moss' }, team = { id: -2011, type: 'supergroup', title: 'Truck 301 · Jo Kim' };
    pinRefused.add(String(team.id));
    added(truck); added(team); added(otherGroup);
    await read();
    const pinText = (await db.query(`SELECT "pinText" FROM claim_settings`))[0].pinText;
    expect(sent.filter(message => message.text === pinText).map(message => message.chat_id).sort()).toEqual([String(team.id), String(truck.id)].sort());
    expect(sent.find(message => message.chat_id === String(team.id) && message.text.startsWith('To pin this for everyone'))!.text).toContain('@ugem_claims_bot');
    const groups = (await agent.get('/api/claim-reports/groups').set(headers).expect(200)).body;
    const state = (title: string) => groups.chats.find((chat: { title: string }) => chat.title === title);
    expect([state(truck.title).pinState, state(team.title).pinState, state(otherGroup.title).pinState]).toEqual(['PINNED', 'POSTED', null]);
    // Once someone lets the bot pin, Pin again pins the message already posted.
    pinRefused.clear();
    expect((await agent.post(`/api/claim-reports/groups/${state(team.title).id}/pin`).set(headers).send({}).expect(200)).body).toEqual({ pinState: 'PINNED' });
    expect(sent.filter(message => message.text === pinText)).toHaveLength(2);
    // A group that's off can't be pinned from the page; turning it on posts and pins once.
    await agent.post(`/api/claim-reports/groups/${state(otherGroup.title).id}/pin`).set(headers).send({}).expect(409);
    await agent.patch(`/api/claim-reports/groups/${state(otherGroup.title).id}`).set(headers).send({ version: state(otherGroup.title).version, enabled: true, purpose: 'OTHER' }).expect(200);
    await until(() => sent.filter(message => message.text === pinText).length === 3);
    // New words reach every group where the bot posted it.
    const page = (await agent.get('/api/claim-reports/groups').set(headers).expect(200)).body;
    await agent.patch('/api/claim-reports/settings').set(headers).send({ version: page.settings.version, keywords: page.settings.keywords, keywordsOn: true, autoDriverGroups: true,
      driverPattern: page.settings.driverPattern, pinText: 'Send /claim with photos (fictional).' }).expect(200);
    await until(() => edits.filter(edit => edit.text === 'Send /claim with photos (fictional).').length === 3);
  });

  it('posts the how-to in a group already on, posts a deleted one again, and sends again after a send lost mid-way', async () => {
    added(driverGroup); await read();
    expect(sent).toHaveLength(0);
    // Pinning turned on later: the next thing said there posts it, without a word about the message itself.
    await helperOn({ pinOn: true, askKeyword: false, askKind: false, askFollowUp: false, showStatus: false });
    post(driverGroup, { text: 'running 20 min late' }); await read();
    const pinText = (await db.query(`SELECT "pinText" FROM claim_settings`))[0].pinText;
    const first = sent.filter(message => message.text === pinText);
    expect(first).toHaveLength(1);
    expect(pins).toEqual([first[0].message_id]);
    expect(Number((await db.query(`SELECT count(*) FROM claim_report_messages`))[0].count)).toBe(0);
    // Someone deleted it: Pin again posts it again.
    deletedPins.add(first[0].message_id!);
    const [chat] = await db.query(`SELECT id FROM claim_chats`);
    expect((await agent.post(`/api/claim-reports/groups/${chat.id}/pin`).set(headers).send({}).expect(200)).body).toEqual({ pinState: 'PINNED' });
    expect(sent.filter(message => message.text === pinText)).toHaveLength(2);
    // A send under way isn't sent twice; one lost mid-way (the API stopped) is sent again after two minutes.
    await db.query(`UPDATE claim_chats SET "pinMessageId" = -(extract(epoch from now())::bigint), "pinState" = NULL`);
    post(driverGroup, { text: 'ok' }); await read();
    expect(sent.filter(message => message.text === pinText)).toHaveLength(2);
    await db.query(`UPDATE claim_chats SET "pinMessageId" = -(extract(epoch from now())::bigint - 300)`);
    post(driverGroup, { text: 'ok again' }); await read();
    expect(sent.filter(message => message.text === pinText)).toHaveLength(3);
    // An empty pinned message is refused only while pinning is on; with it off, the words saved stay.
    const page = (await agent.get('/api/claim-reports/groups').set(headers).expect(200)).body;
    const base = { keywords: ['damage'], keywordsOn: true, autoDriverGroups: true, driverPattern: 'Truck <number> · <driver>', pinText: '' };
    await agent.patch('/api/claim-reports/settings').set(headers).send({ ...base, version: page.settings.version }).expect(400);
    await agent.patch('/api/claim-reports/settings').set(headers).send({ ...base, version: page.settings.version, pinOn: false }).expect(200);
    expect((await db.query(`SELECT "pinText", "pinOn" FROM claim_settings`))[0]).toEqual({ pinText, pinOn: false });
  });

  it('adds to a report from before this version with a 👍, without sending it a new message or question', async () => {
    added(driverGroup);
    post(driverGroup, { text: '/claim sent before the helper (fictional)' }); await read();
    const [report] = await db.query(`SELECT id, number FROM claim_reports`);
    // As an older version left it: no message of the bot's on record.
    await db.query(`UPDATE claim_reports SET "botMessageId" = NULL`);
    sent.length = 0; edits.length = 0;
    await helperOn({ askKeyword: false, askFollowUp: false });
    const more = post(driverGroup, { text: `#R-${String(report.number).padStart(4, '0')} the other side`, photo: photo('o1') }); await read();
    expect(reactions).toEqual([more.message_id]);
    expect(sent).toHaveLength(0);
    expect(edits).toHaveLength(0);
  });

  it('never records a refused read as a good one, and says so once nothing has been read for 5 minutes', async () => {
    const job = async () => (await db.query(`SELECT "failureCode", "lastOkAt", "lastFailedAt" FROM job_runs WHERE job = 'TELEGRAM_READ'`))[0];
    const service = app.get(UpdatesService, { strict: false }) as unknown as { conflictSince: number | null };
    const okAgo = (ms: number) => db.query(`UPDATE job_runs SET "lastOkAt" = $1, "lastFailedAt" = NULL, "failureCode" = NULL WHERE job = 'TELEGRAM_READ'`, [new Date(Date.now() - ms)]);
    await read();
    await okAgo(CONFLICT_AFTER_MS * 2);
    const before = (await job()).lastOkAt;
    const finished = async () => (await db.query(`SELECT "lastFinishedAt" FROM job_runs WHERE job = 'TELEGRAM_READ'`))[0].lastFinishedAt, lastFinished = await finished();
    conflicts = 2; await read(); // The first refusal: not a good read, and too soon to call a failure.
    expect(await job()).toEqual({ failureCode: null, lastOkAt: before, lastFailedAt: null });
    expect(await finished()).toEqual(lastFinished); // Nor a finished one (section 90).
    // Refused for 5 minutes here, but another instance read a moment ago.
    service.conflictSince = Date.now() - CONFLICT_AFTER_MS;
    await okAgo(30_000);
    conflicts = 2; await read();
    expect((await job()).lastFailedAt).toBeNull();
    // Nobody has read for 5 minutes: failing, while Check now still answers 200.
    await okAgo(CONFLICT_AFTER_MS + 1000);
    conflicts = 2; await read();
    expect(await job()).toMatchObject({ failureCode: 'CONFLICT', lastFailedAt: expect.any(Date) });
    // The first read that goes through clears it.
    await read();
    // (A bot never read since it was set up says so too.)
    const after = await job();
    expect(after.lastOkAt.getTime()).toBeGreaterThan(after.lastFailedAt.getTime());
    expect(service.conflictSince).toBeNull();
    await db.query(`DELETE FROM job_runs WHERE job = 'TELEGRAM_READ'`);
    service.conflictSince = Date.now() - CONFLICT_AFTER_MS;
    conflicts = 2; await read();
    expect(await job()).toMatchObject({ failureCode: 'CONFLICT', lastOkAt: null });
    await read();
  });

  it('says something else is reading when it keeps ending the waiting read, though short reads work', async () => {
    const service = app.get(UpdatesService, { strict: false }) as unknown as { waitLoop: () => Promise<void>; waitConflictSince: number | null; stopWaiting: AbortController };
    const job = async () => (await db.query(`SELECT "failureCode", ("lastFailedAt" IS NOT NULL AND ("lastOkAt" IS NULL OR "lastFailedAt" > "lastOkAt")) AS failing FROM job_runs WHERE job = 'TELEGRAM_READ'`))[0];
    const until = async (failing: boolean) => { for (let i = 0; i < 200; i++) { if ((await job())?.failing === failing) return; await new Promise(resolve => setTimeout(resolve, 50)); } throw new Error(`Never ${failing ? 'failing' : 'working'}`); };
    await read(); await db.query(`DELETE FROM job_runs WHERE job = 'TELEGRAM_READ'`);
    const stop = service.stopWaiting;
    service.stopWaiting = new AbortController();
    rival = true;
    const loop = service.waitLoop();
    try {
      await until(false); // Ended once or twice: normal.
      expect(service.waitConflictSince).not.toBeNull();
      service.waitConflictSince = Date.now() - CONFLICT_AFTER_MS;
      await until(true);
      expect((await job()).failureCode).toBe('CONFLICT');
      rival = false;
      await until(false);
      expect(service.waitConflictSince).toBeNull();
    // Nothing of the loop's is left when the next test clears the tables.
    } finally { rival = false; service.stopWaiting.abort(); await loop; service.stopWaiting = stop;
      await app.get(UpdatesService, { strict: false }).claimBotIdle(); await db.query(`UPDATE telegram_poll_state SET "waiterId" = NULL, "waiterUntil" = NULL`); }
  }, 30000);

  it('tries a read once more when the waiting read is open, and otherwise counts it as nothing new', async () => {
    added(driverGroup);
    post(driverGroup, { text: '/claim read on the second try (fictional)' });
    conflicts = 1; await read();
    expect((await db.query(`SELECT count(*)::int AS n FROM claim_reports`))[0].n).toBe(1);
    post(driverGroup, { text: '/claim read on the next check (fictional)' });
    conflicts = 2; await read(); // Check now still answers 200, with nothing read.
    expect((await db.query(`SELECT count(*)::int AS n FROM claim_reports`))[0].n).toBe(1);
    await read();
    expect((await db.query(`SELECT count(*)::int AS n FROM claim_reports`))[0].n).toBe(2);
    // A message someone deleted is NOT_FOUND only for the claims bot's edits and pins; a deleted announcement stays REJECTED.
    const client = app.get(TelegramClient, { strict: false });
    await expect(client.edit(String(driverGroup.id), 424242, { text: 'x' })).rejects.toMatchObject({ code: 'NOT_FOUND' });
    await expect(client.deleteMessage(String(driverGroup.id), '424242')).rejects.toMatchObject({ code: 'REJECTED' });
  });

  it('waits an hour before posting the how-to again where the bot may not post', async () => {
    await helperOn({ pinOn: true, askKeyword: false, askKind: false, askFollowUp: false, showStatus: false });
    sendRefused.add(String(driverGroup.id));
    added(driverGroup);
    post(driverGroup, { text: 'morning' }); post(driverGroup, { text: 'running late' }); await read();
    post(driverGroup, { text: 'at the dock' }); await read();
    const [chat] = await db.query(`SELECT "pinMessageId", "pinFailedAt" IS NOT NULL AS failed FROM claim_chats`);
    expect(chat).toEqual({ pinMessageId: null, failed: true });
    sendRefused.clear();
    post(driverGroup, { text: 'loaded' }); await read();
    expect(sent).toHaveLength(0);
    await db.query(`UPDATE claim_chats SET "pinFailedAt" = now() - interval '2 hours'`);
    post(driverGroup, { text: 'leaving now' }); await read();
    expect(sent.map(message => message.text)).toEqual([(await db.query(`SELECT "pinText" FROM claim_settings`))[0].pinText]);
  });

  it('records the claims team’s kind under their name, shows the first steps for Accident, and keeps a photo Add to moves', async () => {
    await helperOn({ askKeyword: true, askFollowUp: false });
    await db.query(`UPDATE claim_settings SET "accidentSteps" = 'If anyone is hurt, call 911 first.'`);
    added(driverGroup);
    post(driverGroup, { text: '/claim mirror hit at the dock' }); await read();
    const [report] = await db.query(`SELECT id, version FROM claim_reports`);
    tap(`k:${report.id}:C`, sent.at(-1)!.message_id!); await read();
    const [now] = await db.query(`SELECT version FROM claim_reports`);
    await agent.patch(`/api/claim-reports/${report.id}/kind`).set(headers).send({ version: now.version, kind: 'AUTO_LIABILITY' }).expect(200);
    expect((await db.query(`SELECT kind, "kindBy", "firstStepsShown" FROM claim_reports`))[0]).toEqual({ kind: 'AUTO_LIABILITY', kindBy: 'Dana Claims', firstStepsShown: true });
    await until(() => !!edits.at(-1)?.text.includes('If anyone is hurt, call 911 first.'));
    // Add to: a message the report already has keeps its photo on the report.
    const keyword = post(driverGroup, { photo: photo('dup1'), caption: 'more damage on the mirror' }); await read();
    const [question] = await db.query(`SELECT id, "botMessageId", "reportId" FROM claim_questions`);
    await db.query(`INSERT INTO claim_report_messages ("reportId", "telegramMessageId", text, "sentAt") VALUES ($1, $2, 'already here', now())`, [report.id, keyword.message_id]);
    tap(`q:${question.id}:a0`, Number(question.botMessageId)); await read();
    expect((await db.query(`SELECT p."fileUniqueId", m."reportId" FROM claim_report_photos p JOIN claim_report_messages m ON m.id = p."messageId"`)))
      .toEqual([{ fileUniqueId: 'dup1', reportId: report.id }]);
  });

  it('forgets the bot’s message numbers when Telegram upgrades the group, and posts the how-to again there', async () => {
    await helperOn({ pinOn: true, askKeyword: false, askFollowUp: false });
    added(driverGroup);
    post(driverGroup, { text: '/claim door dented (fictional)' }); await read();
    expect((await db.query(`SELECT "botMessageId" FROM claim_reports`))[0].botMessageId).not.toBeNull();
    const upgraded = { id: -1002001, type: 'supergroup', title: driverGroup.title };
    updates.push({ update_id: nextUpdate++, message: { message_id: messageId++, date: Math.floor(Date.now() / 1000), chat: driverGroup, migrate_to_chat_id: upgraded.id } });
    await read();
    expect((await db.query(`SELECT "botMessageId", "kindClosedAt" IS NOT NULL AS closed FROM claim_reports`))[0]).toEqual({ botMessageId: '0', closed: true });
    // Never posted again in the new group, however long after.
    await db.query(`UPDATE claim_reports SET "createdAt" = now() - interval '2 minutes'`);
    expect((await db.query(`SELECT "chatId", "pinMessageId" FROM claim_chats`))[0]).toEqual({ chatId: String(upgraded.id), pinMessageId: null });
    sent.length = 0;
    post(upgraded, { text: 'hello from the new group' }); await read();
    expect(sent.map(message => message.chat_id)).toEqual([String(upgraded.id)]);
  });

  it('takes Add to off a report that closed, says when the claims team handled a possible claim, and sets a kind only on a waiting report', async () => {
    await helperOn({ askKind: false, askFollowUp: false, showStatus: false });
    added(driverGroup);
    post(driverGroup, { text: '/claim pallets wet at delivery' }); await read();
    const [open] = await db.query(`SELECT id, version FROM claim_reports`);
    post(driverGroup, { text: 'more damage on the trailer' }, riley); await read();
    const [question] = await db.query(`SELECT id, "botMessageId", "reportId" FROM claim_questions`);
    const asked = Number(question.botMessageId);
    expect(sent.find(message => message.message_id === asked)!.buttons!.flat()).toHaveLength(3);
    // A possible claim has no kind to choose.
    const versionOf = async (id: string) => (await db.query(`SELECT version FROM claim_reports WHERE id = $1`, [id]))[0].version;
    await agent.patch(`/api/claim-reports/${question.reportId}/kind`).set(headers).send({ version: await versionOf(question.reportId), kind: 'CARGO' }).expect(409);
    // The open report is handled: Add to it comes off the question, and a tap on the old button says why.
    await agent.post(`/api/claim-reports/${open.id}/not-a-claim`).set(headers).send({ version: open.version, reason: 'Same load as another report (fictional)' }).expect(200);
    await until(() => edits.some(edit => edit.message_id === asked && edit.buttons.flat().length === 2));
    tap(`q:${question.id}:a0`, asked, driverGroup, riley); await read();
    expect(taps.at(-1)!.text).toMatch(/isn’t open any more\.$/);
    // The claims team decides the possible claim first: the question says so, never "No answer".
    await agent.post(`/api/claim-reports/${question.reportId}/not-a-claim`).set(headers).send({ version: await versionOf(question.reportId), reason: 'Talking about an old load (fictional)' }).expect(200);
    await until(() => edits.at(-1)?.message_id === asked && edits.at(-1)?.text === 'The claims team already looked at this.');
    expect((await db.query(`SELECT answer FROM claim_questions`))[0].answer).toBe('HANDLED');
  });

  it('adds replies to the bot whatever its name’s capitals, and asks whoever replied /claim about their photos', async () => {
    await helperOn({ askKeyword: false, askKind: false, showStatus: false });
    added(driverGroup);
    const note = post(driverGroup, { text: 'door seal torn at the dock' }, riley);
    post(driverGroup, { text: '/claim', reply_to_message: note }); await read();
    const [report] = await db.query(`SELECT id, number, "botMessageId" FROM claim_reports`);
    sent.length = 0;
    // Riley wrote the message but Sam put it in the report: Sam's photos are asked about, Riley's aren't.
    post(driverGroup, { photo: photo('w1') }, riley); await read();
    expect(sent).toHaveLength(0);
    post(driverGroup, { photo: photo('w2') }); await read();
    expect(sent.map(message => message.text)).toEqual([`Add this photo to R-${String(report.number).padStart(4, '0')}?`]);
    // The bot's name in other capitals than TELEGRAM_BOT_USERNAME: a reply to its message still adds.
    post(driverGroup, { text: 'the seal is on the left door', reply_to_message: { message_id: Number(report.botMessageId), chat: driverGroup, from: { ...bot, username: 'UGEM_Claims_Bot' } } }, riley); await read();
    expect((await db.query(`SELECT count(*)::int AS n FROM claim_report_messages WHERE via = 'BOT_REPLY'`))[0].n).toBe(1);
    // Pin again where the bot may not post says so, not that Telegram couldn't be reached.
    sendRefused.add(String(driverGroup.id));
    const [chat] = await db.query(`SELECT id FROM claim_chats`);
    expect((await agent.post(`/api/claim-reports/groups/${chat.id}/pin`).set(headers).send({}).expect(409)).body.message).toMatch(/^The bot can’t post in this group/);
  });

  it('keeps the new group’s own report messages when an upgrade joins a record it already has', async () => {
    await helperOn({ askKeyword: false, askFollowUp: false });
    added(driverGroup);
    post(driverGroup, { text: '/claim mirror cracked (fictional)' }); await read();
    const upgraded = { id: -1002002, type: 'supergroup', title: driverGroup.title };
    // A /claim in the new group is read before the upgrade message.
    post(upgraded, { text: '/claim tire blown on the ramp (fictional)' }); await read();
    const before = await db.query(`SELECT r.id, r."botMessageId", g."chatId" FROM claim_reports r JOIN claim_chats g ON g.id = r."chatId" ORDER BY r.number`);
    expect(before.map((row: { botMessageId: string | null }) => row.botMessageId !== null)).toEqual([true, true]);
    updates.push({ update_id: nextUpdate++, message: { message_id: messageId++, date: Math.floor(Date.now() / 1000), chat: driverGroup, migrate_to_chat_id: upgraded.id } });
    await read();
    const after = await db.query(`SELECT r.id, r."botMessageId", g."chatId" FROM claim_reports r JOIN claim_chats g ON g.id = r."chatId" ORDER BY r.number`);
    expect(after).toEqual([{ id: before[0].id, botMessageId: '0', chatId: String(upgraded.id) }, before[1]]);
  });

  it('never asks about a possible claim, changes nothing from a closed What happened, and posts the how-to again when the bot comes back', async () => {
    await helperOn({ askKeyword: false });
    added(driverGroup);
    // A possible claim's number is never shown: photos after it aren't asked about.
    post(driverGroup, { text: 'trailer damage at the yard (fictional)' }, riley); await read();
    sent.length = 0;
    post(driverGroup, { photo: photo('p1') }, riley); await read();
    expect(sent).toHaveLength(0);
    // A What happened button left on a report the claims team handled changes nothing.
    post(driverGroup, { text: '/claim strap snapped (fictional)' }); await read();
    const [report] = await db.query(`SELECT id, version, "botMessageId" FROM claim_reports WHERE NOT possible`);
    await agent.post(`/api/claim-reports/${report.id}/not-a-claim`).set(headers).send({ version: report.version, reason: 'Nothing damaged (fictional)' }).expect(200);
    tap(`k:${report.id}:C`, Number(report.botMessageId)); await read();
    expect(taps.at(-1)!.text).toBe('This question has closed.');
    expect((await db.query(`SELECT kind FROM claim_reports WHERE id = $1`, [report.id]))[0].kind).toBeNull();
    // One whose 24 hours ran out says it closed, not that someone answered.
    post(driverGroup, { text: '/claim mirror bent (fictional)' }); await read();
    const [late] = await db.query(`SELECT id, "botMessageId" FROM claim_reports WHERE NOT possible AND id <> $1`, [report.id]);
    await db.query(`UPDATE claim_reports SET "kindClosedAt" = now() WHERE id = $1`, [late.id]);
    tap(`k:${late.id}:A`, Number(late.botMessageId)); await read();
    expect(taps.at(-1)!.text).toBe('This question has closed.');
    // The bot removed and added back: the how-to is posted again, and the page no longer says Pinned meanwhile.
    await helperOn({ pinOn: true, askKeyword: false, askFollowUp: false });
    post(driverGroup, { text: 'ok' }); await read();
    const pinText = (await db.query(`SELECT "pinText" FROM claim_settings`))[0].pinText;
    expect(sent.filter(message => message.text === pinText)).toHaveLength(1);
    updates.push({ update_id: nextUpdate++, my_chat_member: { chat: driverGroup, new_chat_member: { status: 'kicked' } } }); await read();
    expect((await db.query(`SELECT "pinMessageId", "pinState" FROM claim_chats`))[0]).toEqual({ pinMessageId: null, pinState: null });
    added(driverGroup); await read();
    expect(sent.filter(message => message.text === pinText)).toHaveLength(2);
  });

  it('keeps videos with a report, answers one too large at once, plays them through a link and takes them into a claim', async () => {
    await helperOn({ askKeyword: false, askKind: false, askFollowUp: false });
    added(driverGroup);
    post(driverGroup, { caption: '/claim pallets crushed, walked around the trailer', video: video('v1') }); await read();
    const [report] = await db.query(`SELECT id, number, "botMessageId" FROM claim_reports`);
    const label = `R-${String(report.number).padStart(4, '0')}`;
    expect(sent.at(-1)!.text).toContain('⏳ Waiting for the claims team · 1 video');
    // A phone video sent as a file, over 20 MB: answered at once with its size, and noted on the report.
    const big = post(driverGroup, { document: { file_id: 'vid-big', file_unique_id: 'big-v', mime_type: 'video/quicktime', file_name: 'IMG_4471.MOV', file_size: 50_000_000 },
      reply_to_message: { message_id: Number(report.botMessageId), chat: driverGroup, from: bot } }); await read();
    const answer = sent.find(message => message.text.startsWith('This video is too large'))!;
    expect(answer).toMatchObject({ replyTo: big.message_id });
    expect(answer.text).toContain('(48 MB; it can keep up to 20 MB)');
    await until(() => !!edits.at(-1)?.text.includes('1 video · 1 too large'));
    // A round video message and one Telegram didn't give the size of.
    post(driverGroup, { video_note: { file_id: 'vid-round', file_unique_id: 'r1', duration: 9, length: 240 }, reply_to_message: { message_id: Number(report.botMessageId), chat: driverGroup, from: bot } });
    post(driverGroup, { video: video('huge', { file_id: 'vid-huge', file_size: undefined }), reply_to_message: { message_id: Number(report.botMessageId), chat: driverGroup, from: bot } }); await read();
    const list = (await agent.get('/api/claim-reports').set(headers).expect(200)).body.items[0];
    expect(list.photos).toEqual([]);
    expect(list.videos.map((row: { name: string | null; notKept: string | null; durationSeconds: number | null }) => [row.name, row.notKept, row.durationSeconds]))
      .toEqual([[null, null, 42], ['IMG_4471.MOV', 'TOO_LARGE', null], [null, null, 9], [null, null, 42]]);
    const [first, tooBig, round, huge] = list.videos as { id: string }[];
    // Played: fetched from Telegram once, kept, and served (local storage) through the link the page follows.
    const link = (await agent.post(`/api/claim-reports/${report.id}/videos/${first.id}/link`).set(headers).send({}).expect(200)).body;
    expect(link).toEqual({ url: `/api/backend/claim-reports/${report.id}/videos/${first.id}/file`, expiresIn: 900 });
    const played = await agent.get(`/api/claim-reports/${report.id}/videos/${first.id}/file`).set(headers).buffer(true).parse((res, done) => { const parts: Buffer[] = []; res.on('data', (c: Buffer) => parts.push(c)); res.on('end', () => done(null, Buffer.concat(parts))); }).expect(200);
    expect(played.headers['content-type']).toBe('video/mp4');
    expect(Buffer.compare(played.body as Buffer, videoBytes)).toBe(0);
    expect((await db.query(`SELECT "keptAt" IS NOT NULL AS kept FROM claim_report_photos WHERE id = $1`, [first.id]))[0].kept).toBe(true);
    // Two people playing a new video at once both get it, fetched once.
    const both = await Promise.all([round, round].map(row => agent.post(`/api/claim-reports/${report.id}/videos/${row.id}/link`).set(headers).send({})));
    expect(both.map(response => response.status)).toEqual([200, 200]);
    // Not a photo; one too large plays nothing; one larger than Telegram said is noted when fetched.
    await agent.get(`/api/claim-reports/${report.id}/photos/${first.id}`).set(headers).expect(404);
    await agent.post(`/api/claim-reports/${report.id}/videos/${tooBig.id}/link`).set(headers).send({}).expect(400);
    await agent.post(`/api/claim-reports/${report.id}/videos/${huge.id}/link`).set(headers).send({}).expect(400);
    expect((await db.query(`SELECT "notKept" FROM claim_report_photos WHERE id = $1`, [huge.id]))[0].notKept).toBe('TOO_LARGE');
    // Taken into a claim: the two videos kept become its files, counted as photos for what it needs.
    const claim = (await agent.post('/api/claims').set(headers).send({ reportId: report.id, kind: 'CARGO', description: 'Pallets crushed (fictional)' }).expect(201)).body;
    const files = await db.query(`SELECT id, "contentType", name, "durationSeconds", "byteSize"::int AS size FROM claim_files WHERE "claimId" = $1 ORDER BY "durationSeconds" DESC`, [claim.id]);
    expect(files.map((file: { contentType: string; name: string; durationSeconds: number | null; size: number }) => [file.contentType, file.name, file.durationSeconds, file.size]))
      .toEqual([['video/mp4', `Video from ${label}`, 42, videoBytes.length], ['video/mp4', `Video from ${label}`, 9, videoBytes.length]]);
    const [event] = await db.query(`SELECT metadata FROM claim_events WHERE "claimId" = $1 AND event = 'REPORT_ADDED'`, [claim.id]);
    expect(event.metadata).toEqual({ report: label, photos: 0, videos: 2, notKept: 2 });
    const detail = (await agent.get(`/api/claims/${claim.id}`).set(headers).expect(200)).body;
    expect(detail.evidence.find((item: { item: string }) => item.item === 'PHOTOS')).toMatchObject({ state: 'HAVE', files: 2 });
    const claimLink = (await agent.post(`/api/claims/${claim.id}/files/${files[0].id}/link`).set(headers).send({}).expect(200)).body;
    expect(claimLink.url).toBe(`/api/backend/claims/${claim.id}/files/${files[0].id}`);
    expect((await agent.get(`/api/claims/${claim.id}/files/${files[0].id}`).set(headers).expect(200)).headers['content-type']).toBe('video/mp4');
  });

  it('marks a video too large only when Telegram says so, and treats only video files as videos', async () => {
    await helperOn({ askKeyword: false, askKind: false, askFollowUp: false, showStatus: false });
    added(driverGroup);
    post(driverGroup, { caption: '/claim the gate hit the trailer', video: video('gone', { file_id: 'vid-gone' }) }); await read();
    const [report] = await db.query(`SELECT id FROM claim_reports`);
    const [row] = await db.query(`SELECT id FROM claim_report_photos`);
    // Telegram won't send it now: the play fails, and it can be tried again later.
    await agent.post(`/api/claim-reports/${report.id}/videos/${row.id}/link`).set(headers).send({}).expect(400);
    expect((await db.query(`SELECT "notKept" FROM claim_report_photos`))[0].notKept).toBeNull();
    // A file with no type or name isn't a video.
    post(driverGroup, { caption: `#R-${String((await db.query(`SELECT number FROM claim_reports`))[0].number).padStart(4, '0')}`, document: { file_id: 'other-1', file_unique_id: 'o-1' } }); await read();
    expect((await db.query(`SELECT count(*)::int AS n FROM claim_report_photos`))[0].n).toBe(1);
    // The group hears too large and past 5 apart.
    expect(filesLine(0, 0, 5, 0, 1)).toBe('5 videos · 1 more not kept');
    expect(filesLine(1, 0, 1, 1, 0)).toBe('1 photo · 1 video · 1 too large');
  });

  it('fetches videos nobody played after the claim is saved, and marks too large only by Telegram', async () => {
    await helperOn({ askKeyword: false, askKind: false, askFollowUp: false, showStatus: false });
    added(driverGroup);
    post(driverGroup, { caption: '/claim three videos', video: video('l1') }); await read();
    const [report] = await db.query(`SELECT id, number FROM claim_reports`);
    const tag = `#R-${String(report.number).padStart(4, '0')}`;
    post(driverGroup, { caption: tag, video: video('l2', { file_id: 'vid-toobig' }) });
    post(driverGroup, { caption: tag, video: video('l3', { file_id: 'vid-nosize', file_size: undefined }) }); await read();
    const claim = (await agent.post('/api/claims').set(headers).send({ reportId: report.id, kind: 'CARGO', description: 'Three videos (fictional)' }).expect(201)).body;
    const [reportAdded] = await db.query(`SELECT metadata FROM claim_events WHERE "claimId" = $1 AND event = 'REPORT_ADDED'`, [claim.id]);
    expect(reportAdded.metadata).toEqual({ report: tag.slice(1), photos: 0, later: 3, notKept: 0 });
    await app.get(ClaimReportsService, { strict: false }).sweepClaimVideos();
    // Telegram's own "too big" marks it too large; a size Telegram didn't give is fetched and checked by what arrived.
    expect((await db.query(`SELECT metadata FROM claim_events WHERE "claimId" = $1 AND event = 'REPORT_VIDEO' ORDER BY "createdAt"`, [claim.id])).map((row: { metadata: unknown }) => row.metadata))
      .toEqual([{ report: tag.slice(1), kept: true }, { report: tag.slice(1), kept: false, tooLarge: true, reason: 'TOO_LARGE' }, { report: tag.slice(1), kept: true }]);
    expect((await db.query(`SELECT count(*)::int AS n FROM claim_files WHERE "claimId" = $1 AND "contentType" LIKE 'video/%'`, [claim.id]))[0].n).toBe(2);
    expect((await db.query(`SELECT "notKept" FROM claim_report_photos ORDER BY "createdAt"`)).map((row: { notKept: string | null }) => row.notKept)).toEqual([null, 'TOO_LARGE', null]);
  });

  it('answers a video too large in the message a /claim replied to, and one sent soon after once someone adds it', async () => {
    await helperOn({ askKeyword: false, askKind: false, showStatus: false });
    added(driverGroup);
    const big = post(driverGroup, { video: video('b1', { file_size: 50_000_000 }) }); await read();
    post(driverGroup, { text: '/claim', reply_to_message: big }); await read();
    expect(sent.filter(message => message.text.startsWith('This video is too large')).map(message => message.replyTo)).toEqual([big.message_id]);
    // A chat reply to that video later isn't answered again.
    post(driverGroup, { text: 'ok', reply_to_message: big }, riley); await read();
    expect(sent.filter(message => message.text.startsWith('This video is too large'))).toHaveLength(1);
    sent.length = 0;
    // The same person sends another too large soon after: asked about, then noted and answered when added.
    const later = post(driverGroup, { video: video('b2', { file_size: 50_000_000 }) }); await read();
    const [question] = await db.query(`SELECT id, "botMessageId" FROM claim_questions`);
    // Section 66: the driver has sent only videos, so the group's language isn't known yet: English with Russian.
    expect(sent.map(message => message.text)).toEqual([expect.stringMatching(/^Add this video to R-\d{4}\?\nДобавить это видео к R-\d{4}\?$/)]);
    tap(`q:${question.id}:a0`, Number(question.botMessageId)); await read();
    expect(sent.filter(message => message.text.startsWith('This video is too large')).map(message => message.replyTo)).toEqual([later.message_id]);
    expect((await db.query(`SELECT "notKept" FROM claim_report_photos ORDER BY "createdAt"`)).map((row: { notKept: string | null }) => row.notKept)).toEqual(['TOO_LARGE', 'TOO_LARGE']);
  });

  it('tries a claim’s video again on the next run, waits for a fetch under way, and gives up only after its tries', async () => {
    await helperOn({ askKeyword: false, askKind: false, askFollowUp: false, showStatus: false });
    added(driverGroup);
    post(driverGroup, { caption: '/claim two videos', video: video('j1') }); await read();
    const [report] = await db.query(`SELECT id, number FROM claim_reports`);
    post(driverGroup, { caption: `#R-${String(report.number).padStart(4, '0')}`, video: video('j2', { file_id: 'vid-gone' }) }); await read();
    // Someone is fetching the first right now (a lease): the job leaves it for its next run.
    await db.query(`UPDATE claim_report_photos SET "fetchingAt" = now() WHERE "fileUniqueId" = 'j1'`);
    const jobs = app.get(ClaimReportsService, { strict: false });
    const claim = (await agent.post('/api/claims').set(headers).send({ reportId: report.id, kind: 'CARGO', description: 'Two videos (fictional)' }).expect(201)).body;
    await jobs.sweepClaimVideos();
    const state = async () => await db.query(`SELECT "fileUniqueId", "notKept", "fetchTries", "claimFileId" IS NOT NULL AS added FROM claim_report_photos ORDER BY "createdAt"`);
    // (The job also ran right after the claim was saved, so the second may have been tried twice.)
    const first = await state();
    expect(first[0]).toEqual({ fileUniqueId: 'j1', notKept: null, fetchTries: 0, added: false });
    expect(first[1]).toMatchObject({ fileUniqueId: 'j2', notKept: null, added: false });
    expect(first[1].fetchTries).toBeGreaterThan(0);
    // A lease left by a fetch that stopped runs out; Telegram still won't send the second, until its last try.
    await db.query(`UPDATE claim_report_photos SET "fetchingAt" = now() - interval '10 minutes' WHERE "fileUniqueId" = 'j1'`);
    await db.query(`UPDATE claim_report_photos SET "fetchTries" = 9 WHERE "fileUniqueId" = 'j2'`);
    await jobs.sweepClaimVideos();
    expect(await state()).toEqual([{ fileUniqueId: 'j1', notKept: null, fetchTries: 0, added: true }, { fileUniqueId: 'j2', notKept: 'FAILED', fetchTries: 10, added: false }]);
    expect((await db.query(`SELECT metadata FROM claim_events WHERE "claimId" = $1 AND event = 'REPORT_VIDEO' ORDER BY "createdAt"`, [claim.id])).map((row: { metadata: { kept: boolean } }) => row.metadata.kept)).toEqual([true, false]);
    // Nothing is left for the job.
    await jobs.sweepClaimVideos();
    expect((await db.query(`SELECT count(*)::int AS n FROM claim_files WHERE "claimId" = $1`, [claim.id]))[0].n).toBe(1);
  });

  it('shows a video that can’t be fetched as the job failing, once, and never one whose file is the problem', async () => {
    await helperOn({ askKeyword: false, askKind: false, askFollowUp: false, showStatus: false });
    added(driverGroup);
    post(driverGroup, { caption: '/claim no answer (fictional)', video: video('h1') }); await read();
    filesDown = true;
    const jobs = app.get(ClaimReportsService, { strict: false });
    const job = async () => (await db.query(`SELECT runs, ("lastFailedAt" IS NOT NULL AND ("lastOkAt" IS NULL OR "lastFailedAt" > "lastOkAt")) AS failing FROM job_runs WHERE job = 'CLAIM_VIDEOS'`))[0];
    const recorded = async (runs: number) => { for (let i = 0; i < 100; i++) { const row = await job(); if (row && Number(row.runs) >= runs) return row; await new Promise(resolve => setTimeout(resolve, 50)); } throw new Error('The run was never recorded'); };
    const [report] = await db.query(`SELECT id FROM claim_reports`);
    await agent.post('/api/claims').set(headers).send({ reportId: report.id, kind: 'CARGO', description: 'No answer (fictional)' }).expect(201);
    await jobs.sweepClaimVideos(); await new Promise(resolve => setTimeout(resolve, 200)); // the run the claim started is recorded
    await db.query(`DELETE FROM job_runs WHERE job = 'CLAIM_VIDEOS'`);
    // A second start while a run is under way joins it, and doesn't record its own success over the failure.
    jobs.kickClaimVideos(); jobs.kickClaimVideos();
    expect((await recorded(1)).failing).toBe(true);
    await new Promise(resolve => setTimeout(resolve, 200));
    expect(await job()).toMatchObject({ runs: expect.anything(), failing: true });
    expect(Number((await job()).runs)).toBe(1);
    // Someone is fetching it: the run says nothing new.
    await db.query(`UPDATE claim_report_photos SET "fetchingAt" = now()`);
    await trackJob(db, 'CLAIM_VIDEOS', () => jobs.sweepClaimVideos());
    expect((await job()).failing).toBe(true);
    // Its last try fails too, and the video is given up.
    await db.query(`UPDATE claim_report_photos SET "fetchingAt" = NULL, "fetchTries" = 9`);
    await trackJob(db, 'CLAIM_VIDEOS', () => jobs.sweepClaimVideos());
    expect((await db.query(`SELECT "fetchTries" FROM claim_report_photos`))[0].fetchTries).toBe(10);
    expect((await job()).failing).toBe(true);
    // A file that isn't a video or is too large is the file's problem, not the job's.
    filesDown = false;
    for (const fileId of ['vid-junk', 'vid-toobig']) {
      await db.query(`UPDATE claim_report_photos SET "fileId" = $1, "notKept" = NULL, "fetchTries" = 0`, [fileId]);
      await db.query(`UPDATE job_runs SET "lastFailedAt" = now() WHERE job = 'CLAIM_VIDEOS'`);
      await trackJob(db, 'CLAIM_VIDEOS', () => jobs.sweepClaimVideos());
      expect({ fileId, failing: (await job()).failing }).toEqual({ fileId, failing: false });
    }
  });

  it('gives up at once on a file that isn’t a video', async () => {
    await helperOn({ askKeyword: false, askKind: false, askFollowUp: false, showStatus: false });
    added(driverGroup);
    post(driverGroup, { caption: '/claim junk (fictional)', video: video('junk', { file_id: 'vid-junk' }) }); await read();
    const [report] = await db.query(`SELECT id FROM claim_reports`);
    await agent.post('/api/claims').set(headers).send({ reportId: report.id, kind: 'CARGO', description: 'Junk (fictional)' }).expect(201);
    await app.get(ClaimReportsService, { strict: false }).sweepClaimVideos();
    expect((await db.query(`SELECT "notKept", "fetchTries" FROM claim_report_photos`))[0]).toEqual({ notKept: 'FAILED', fetchTries: 10 });
  });

  it('never confirms a possible claim’s number, keeps the photo #claim replies to, and leaves GIFs out', async () => {
    await helperOn({ askKeyword: false, askKind: false, askFollowUp: true, showStatus: false });
    added(driverGroup);
    post(driverGroup, { text: 'trailer damage at the yard (fictional)' }); await read();
    const [possible] = await db.query(`SELECT number FROM claim_reports WHERE possible`);
    const tag = `#R-${String(possible.number).padStart(4, '0')}`;
    sent.length = 0;
    post(driverGroup, { text: `${tag} more of it` }); await read();
    expect(sent.map(message => message.text)).toEqual([`${tag.slice(1)} isn’t open any more. Reply /claim to start a new report.`]);
    expect(reactions).toHaveLength(0);
    expect((await db.query(`SELECT count(*)::int AS n FROM claim_report_messages`))[0].n).toBe(1);
    // #claim as a reply to a photo keeps the photo.
    const shot = post(driverGroup, { photo: photo('rp1') }, riley);
    post(driverGroup, { text: '#claim this one', reply_to_message: shot }, riley); await read();
    const [report] = await db.query(`SELECT id FROM claim_reports WHERE NOT possible`);
    expect((await db.query(`SELECT count(*)::int AS n FROM claim_report_photos WHERE "reportId" = $1`, [report.id]))[0].n).toBe(1);
    // A GIF right after isn't a video: no question, nothing kept.
    sent.length = 0;
    post(driverGroup, { animation: { file_id: 'gif-1', file_unique_id: 'g1', mime_type: 'video/mp4' }, document: { file_id: 'gif-1', file_unique_id: 'g1', mime_type: 'video/mp4', file_name: 'funny.mp4' } }, riley); await read();
    expect(sent).toHaveLength(0);
    expect((await db.query(`SELECT count(*)::int AS n FROM claim_report_photos`))[0].n).toBe(1);
  });

  it('answers an album to a closed report once, turns a keyword message /claim replies to into the report, and sends a lost report message later', async () => {
    await helperOn({ askKind: false, askFollowUp: false, showStatus: true });
    added(driverGroup);
    post(driverGroup, { text: '/claim gate scraped the trailer (fictional)' }); await read();
    const [closed] = await db.query(`SELECT id, version, "botMessageId" FROM claim_reports`);
    await agent.post(`/api/claim-reports/${closed.id}/not-a-claim`).set(headers).send({ version: closed.version, reason: 'Old damage (fictional)' }).expect(200);
    sent.length = 0;
    for (const unique of ['al1', 'al2', 'al3']) post(driverGroup, { photo: photo(unique), media_group_id: 'album-closed', reply_to_message: { message_id: Number(closed.botMessageId), chat: driverGroup, from: bot } });
    await read();
    expect(sent.filter(message => message.text.includes('isn’t open any more'))).toHaveLength(1);
    // A keyword message, then /claim replied to it: that possible claim becomes the report (no second one), on the question's message.
    const said = post(driverGroup, { text: 'mirror damage on the left side (fictional)' }, riley); await read();
    const [asked] = await db.query(`SELECT id, "botMessageId", "reportId" FROM claim_questions WHERE kind = 'KEYWORD'`);
    post(driverGroup, { text: '/claim', reply_to_message: said }); await read();
    expect(await db.query(`SELECT possible, answer, "botMessageId" FROM claim_reports WHERE id = $1`, [asked.reportId])).toEqual([{ possible: false, answer: 'NEW', botMessageId: asked.botMessageId }]);
    expect((await db.query(`SELECT count(*)::int AS n FROM claim_reports`))[0].n).toBe(2);
    expect((await db.query(`SELECT answer FROM claim_questions WHERE id = $1`, [asked.id]))[0].answer).toBe('NEW');
    // Telegram rate-limited the report's message: a later check sends it. One Telegram refused is never retried.
    sendLimited.add(String(driverGroup.id));
    post(driverGroup, { text: '/claim strap snapped (fictional)' }); await read();
    sendLimited.clear();
    const [lost] = await db.query(`SELECT id, "botMessageId" FROM claim_reports ORDER BY number DESC LIMIT 1`);
    expect(lost.botMessageId).toBeNull();
    sendRefused.add(String(driverGroup.id));
    post(driverGroup, { text: '/claim hinge broken (fictional)' }); await read();
    sendRefused.clear();
    const [refused] = await db.query(`SELECT id, "botMessageId" FROM claim_reports ORDER BY number DESC LIMIT 1`);
    expect(refused.botMessageId).toBe('0');
    expect((await db.query(`SELECT "botRetryAt" > now() + interval '50 seconds' AS later FROM claim_reports WHERE id = $1`, [lost.id]))[0].later).toBe(true);
    await db.query(`UPDATE claim_reports SET "botRetryAt" = now() - interval '1 second' WHERE id = ANY($1) AND "botSendFailedAt" IS NOT NULL`, [[lost.id, refused.id]]);
    await read();
    expect(Number((await db.query(`SELECT "botMessageId" FROM claim_reports WHERE id = $1`, [lost.id]))[0].botMessageId)).toBeGreaterThan(0);
    expect((await db.query(`SELECT "botMessageId" FROM claim_reports WHERE id = $1`, [refused.id]))[0].botMessageId).toBe('0');
  });

  it('keeps a message in one live report: a /claim reply says where it is, and one said not a claim can be reported again', async () => {
    await helperOn({ askKeyword: false, askKind: false, askFollowUp: false, showStatus: false });
    added(driverGroup);
    const shot = post(driverGroup, { photo: photo('one1'), caption: '/claim cracked panel (fictional)' }); await read();
    const [first] = await db.query(`SELECT id, number, version FROM claim_reports`);
    sent.length = 0;
    post(driverGroup, { text: '/claim', reply_to_message: shot }, riley); await read();
    expect(sent.map(message => message.text)).toEqual([`That message is already in R-${String(first.number).padStart(4, '0')}. To add to it, reply to the bot’s message for R-${String(first.number).padStart(4, '0')}.`]);
    expect((await db.query(`SELECT count(*)::int AS n FROM claim_reports`))[0].n).toBe(1);
    // Once that report is with the claims team, the advice doesn't send them to its message (which takes nothing more).
    const other = post(driverGroup, { photo: photo('one9'), caption: '/claim bent rail (fictional)' }); await read();
    const [taken] = await db.query(`SELECT id, number FROM claim_reports WHERE id <> $1`, [first.id]);
    await agent.post('/api/claims').set(headers).send({ reportId: taken.id, kind: 'CARGO', description: 'Rail (fictional)' }).expect(201);
    sent.length = 0;
    post(driverGroup, { text: '/claim', reply_to_message: other }, riley); await read();
    expect(sent.map(message => message.text)).toEqual([`That message is already in R-${String(taken.number).padStart(4, '0')}, which is with the claims team. Send anything new with /claim and what happened.`]);
    sent.length = 0;
    // Marked not a claim: a #claim reply to that photo later takes it into the new report.
    await agent.post(`/api/claim-reports/${first.id}/not-a-claim`).set(headers).send({ version: first.version, reason: 'Old damage (fictional)' }).expect(200);
    post(driverGroup, { text: '#claim it got worse', reply_to_message: shot }, riley); await read();
    const [second] = await db.query(`SELECT id FROM claim_reports WHERE id <> ALL($1)`, [[first.id, taken.id]]);
    expect((await db.query(`SELECT count(*)::int AS n FROM claim_report_photos WHERE "reportId" = $1`, [second.id]))[0].n).toBe(1);
  });

  it('keeps a report’s photo the first time it’s opened, and serves later previews from storage', async () => {
    added(driverGroup);
    post(driverGroup, { caption: '/claim dented door (fictional)', photo: photo('pv1') }); await read();
    const [report] = await db.query(`SELECT id FROM claim_reports`);
    const [shot] = await db.query(`SELECT id FROM claim_report_photos`);
    await agent.get(`/api/claim-reports/${report.id}/photos/${shot.id}`).set(headers).expect(200);
    expect((await db.query(`SELECT "keptAt" IS NOT NULL AS kept FROM claim_report_photos`))[0].kept).toBe(true);
    // Telegram no longer knows the file: the kept copy still answers.
    await db.query(`UPDATE claim_report_photos SET "fileId" = 'gone-for-good'`);
    expect((await agent.get(`/api/claim-reports/${report.id}/photos/${shot.id}`).set(headers).expect(200)).headers['content-type']).toBe('image/jpeg');
    // First previews of photos nobody opened have their own limit: 125 Telegram fetches through the preview route pass.
    for (let n = 0; n < 125; n++) {
      await db.query(`UPDATE claim_report_photos SET "keptAt" = NULL`);
      await db.query(`UPDATE claim_report_photos SET "fileId" = $1`, [photo('pv1')[0].file_id]);
      await agent.get(`/api/claim-reports/${report.id}/photos/${shot.id}/preview`).set(headers).expect(200);
    }
    // Kept previews don't use up the Telegram fetches: 130 reads pass the 120 limit.
    for (let n = 0; n < 130; n++) await agent.get(`/api/claim-reports/${report.id}/photos/${shot.id}`).set(headers).expect(200);
    // Taking it into a claim copies the kept photo from storage: Telegram no longer knows the file.
    await db.query(`UPDATE claim_report_photos SET "fileId" = 'gone-for-good'`);
    const claim = (await agent.post('/api/claims').set(headers).send({ reportId: report.id, kind: 'CARGO', description: 'Door (fictional)' }).expect(201)).body;
    expect((await db.query(`SELECT count(*)::int AS n FROM claim_files WHERE "claimId" = $1`, [claim.id]))[0].n).toBe(1);
  });

  it('links a driver’s group to Safety’s driver picked from the list, and keeps typing for one Safety hasn’t added', async () => {
    const [driver] = await db.query(`INSERT INTO drivers ("firstName", "lastName", phone, "phoneKey", email, "driverType", status, "clearedAt") VALUES ('Sam', 'Rivera', '202 555 0177', '2025550177', 'sam.r2@example.test', 'COMPANY', 'CLEARED', now()) RETURNING id`);
    await db.query(`INSERT INTO drivers ("firstName", "lastName", phone, "phoneKey", email, "driverType", status) VALUES ('Sam', 'Lead', '202 555 0176', '2025550176', 'sam.l2@example.test', 'COMPANY', 'LEAD')`);
    added(driverGroup); await read();
    const found = (await agent.get('/api/claim-reports/drivers?q=sam').set(headers).expect(200)).body.items;
    expect(found.map((row: { name: string }) => row.name)).toEqual(['Sam Rivera']);
    const [chat] = await db.query(`SELECT id, version FROM claim_chats`);
    await agent.patch(`/api/claim-reports/groups/${chat.id}`).set(headers).send({ version: chat.version, enabled: true, purpose: 'DRIVER', driverId: driver.id, truckNumber: '112' }).expect(200);
    expect((await db.query(`SELECT "driverName", "driverId", "truckNumber" FROM claim_chats`))[0]).toEqual({ driverName: 'Sam Rivera', driverId: driver.id, truckNumber: '112' });
    // A driver who isn't approved or cleared can't be picked; a typed name unlinks.
    const [lead] = await db.query(`SELECT id FROM drivers WHERE status = 'LEAD'`);
    const [now] = await db.query(`SELECT version FROM claim_chats`);
    await agent.patch(`/api/claim-reports/groups/${chat.id}`).set(headers).send({ version: now.version, enabled: true, purpose: 'DRIVER', driverId: lead.id }).expect(400);
    await agent.patch(`/api/claim-reports/groups/${chat.id}`).set(headers).send({ version: now.version, enabled: true, purpose: 'DRIVER', driverName: 'Kai Lund', driverId: null }).expect(200);
    expect((await db.query(`SELECT "driverName", "driverId" FROM claim_chats`))[0]).toEqual({ driverName: 'Kai Lund', driverId: null });
    // A group whose linked driver is no longer approved or cleared (left, or linked everywhere) still saves.
    const [lead2] = await db.query(`SELECT id FROM drivers WHERE status = 'LEAD'`);
    const [[v0]] = await db.query(`UPDATE claim_chats SET "driverId" = $1, "driverName" = 'Sam Lead', version = version + 1 RETURNING version`, [lead2.id]);
    const saved = (await agent.patch(`/api/claim-reports/groups/${chat.id}`).set(headers).send({ version: v0.version, enabled: false, purpose: 'DRIVER', driverId: lead2.id }).expect(200)).body;
    expect((await db.query(`SELECT "driverId", enabled FROM claim_chats`))[0]).toEqual({ driverId: lead2.id, enabled: false });
    await db.query(`UPDATE claim_chats SET "driverId" = NULL, "driverName" = 'Kai Lund', version = $1`, [saved.version]);
    // Typing the same name again after picking still unlinks; % and _ are searched as letters.
    const [again] = await db.query(`SELECT version FROM claim_chats`);
    const linked = (await agent.patch(`/api/claim-reports/groups/${chat.id}`).set(headers).send({ version: again.version, enabled: true, purpose: 'DRIVER', driverId: driver.id }).expect(200)).body;
    await agent.patch(`/api/claim-reports/groups/${chat.id}`).set(headers).send({ version: linked.version, enabled: true, purpose: 'DRIVER', driverName: 'Sam Rivera', driverId: null }).expect(200);
    expect((await db.query(`SELECT "driverName", "driverId" FROM claim_chats`))[0]).toEqual({ driverName: 'Sam Rivera', driverId: null });
    expect((await agent.get('/api/claim-reports/drivers?q=%25%25').set(headers).expect(200)).body.items).toEqual([]);
    expect((await agent.get('/api/claim-reports/drivers?q=__').set(headers).expect(200)).body.items).toEqual([]);
  });

  it('turns on a group named with Unit and an MC in brackets, with that MC when it is on the list', async () => {
    // mcs isn't truncated between runs: a run that stopped early may have left this one.
    await db.query(`DELETE FROM mcs WHERE "nameKey" = 'saur trans inc.'`);
    const [{ id: saur }] = await db.query(`INSERT INTO mcs (name, "nameKey") VALUES ('Saur Trans Inc.', 'saur trans inc.') RETURNING id`);
    await db.query(`UPDATE claim_settings SET "driverPattern" = 'Ozon LLC & <number> <driver>'`);
    added({ id: -2101, type: 'supergroup', title: 'OZON LLC & 3083 Birzhan Tilepov (Saur Trans Inc)' });
    added({ id: -2102, type: 'supergroup', title: 'Ozon LLC & Unit 2258 Timur Kenesbayev (Ozon Logistics Corp)' });
    await read();
    expect(await db.query(`SELECT "chatId", enabled, purpose, "driverName", "truckNumber", "mcId" FROM claim_chats ORDER BY "chatId"::bigint DESC`)).toEqual([
      { chatId: '-2101', enabled: true, purpose: 'DRIVER', driverName: 'Birzhan Tilepov', truckNumber: '3083', mcId: saur },
      { chatId: '-2102', enabled: true, purpose: 'DRIVER', driverName: 'Timur Kenesbayev', truckNumber: '2258', mcId: null }]);
  });

  it('turns a keyword message #claim replies to into the report too', async () => {
    await helperOn({ askKind: false, askFollowUp: false, showStatus: false });
    added(driverGroup);
    const said = post(driverGroup, { text: 'trailer damage at the dock (fictional)' }, riley); await read();
    post(driverGroup, { text: '#claim', reply_to_message: said }); await read();
    expect(await db.query(`SELECT possible, how, answer FROM claim_reports`)).toEqual([{ possible: false, how: 'HASHTAG', answer: 'NEW' }]);
  });

  it('pins the how-to once the bot is made an admin', async () => {
    await helperOn({ pinOn: true, askKeyword: false, askFollowUp: false });
    pinRefused.add(String(driverGroup.id));
    added(driverGroup); await read();
    expect((await db.query(`SELECT "pinState" FROM claim_chats`))[0].pinState).toBe('POSTED');
    pinRefused.clear();
    updates.push({ update_id: nextUpdate++, my_chat_member: { chat: driverGroup, new_chat_member: { status: 'administrator' } } }); await read();
    expect((await db.query(`SELECT "pinState" FROM claim_chats`))[0].pinState).toBe('PINNED');
  });

  it('gives up once on a video storage can’t copy, answers pending while another fetch runs, and keeps 20 slots for photos', async () => {
    await helperOn({ askKeyword: false, askKind: false, askFollowUp: false, showStatus: false });
    added(driverGroup);
    post(driverGroup, { caption: '/claim played before the claim', video: video('s1') }); await read();
    const [report] = await db.query(`SELECT id, number FROM claim_reports`);
    const [row] = await db.query(`SELECT id FROM claim_report_photos`);
    await agent.post(`/api/claim-reports/${report.id}/videos/${row.id}/link`).set(headers).send({}).expect(200);
    // Its stored copy is gone (storage failing): the claim can't copy it, and the job gives up once, saying so.
    rmSync(join(storage, 'claim-reports'), { recursive: true, force: true });
    const claim = (await agent.post('/api/claims').set(headers).send({ reportId: report.id, kind: 'CARGO', description: 'Storage failing (fictional)' }).expect(201)).body;
    const jobs = app.get(ClaimReportsService, { strict: false });
    await jobs.sweepClaimVideos();
    await db.query(`UPDATE claim_report_photos SET "fetchTries" = 9`);
    await jobs.sweepClaimVideos(); await jobs.sweepClaimVideos();
    expect((await db.query(`SELECT metadata FROM claim_events WHERE "claimId" = $1 AND event = 'REPORT_VIDEO'`, [claim.id])).map((event: { metadata: unknown }) => event.metadata))
      .toEqual([{ report: `R-${String(report.number).padStart(4, '0')}`, kept: false, tooLarge: false, reason: 'STORAGE' }]);
    expect((await db.query(`SELECT "notKept", "fetchTries" FROM claim_report_photos`))[0]).toEqual({ notKept: null, fetchTries: 10 });
    // Another fetch holds the video: after 20 seconds the page hears it's pending, not a failure.
    post(driverGroup, { caption: '/claim another', video: video('s2') }); await read();
    const [other] = await db.query(`SELECT p.id, p."reportId" FROM claim_report_photos p WHERE p."fileUniqueId" = 's2'`);
    await db.query(`UPDATE claim_report_photos SET "fetchingAt" = now() WHERE id = $1`, [other.id]);
    expect((await agent.post(`/api/claim-reports/${other.reportId}/videos/${other.id}/link`).set(headers).send({}).expect(200)).body).toEqual({ pending: true, retryIn: 3 });
  }, 30000);

  it('keeps a full follow-up question at 20 files, and copies 20 photos besides the videos', async () => {
    await helperOn({ askKeyword: false, askKind: false, showStatus: false });
    added(driverGroup);
    post(driverGroup, { caption: '/claim lots of photos', photo: photo('p0') }); await read();
    const [report] = await db.query(`SELECT id, number FROM claim_reports`);
    post(driverGroup, { photo: photo('p-held') }); await read();
    await db.query(`UPDATE claim_questions SET held = (SELECT jsonb_agg(x.h) FROM (SELECT q.held->0 AS h FROM claim_questions q, generate_series(1, 20) WHERE q.kind = 'FOLLOW_UP') x) WHERE kind = 'FOLLOW_UP'`);
    post(driverGroup, { photo: photo('p-more') }); await read();
    expect(await db.query(`SELECT jsonb_array_length(held) AS n FROM claim_questions`)).toEqual([{ n: 20 }]);
    // 20 photos and a video: all 20 photos are copied, and the video comes too.
    await db.query(`UPDATE claim_questions SET answer = 'NO', held = NULL`);
    const tag = `#R-${String(report.number).padStart(4, '0')}`;
    for (let n = 1; n < 20; n += 1) post(driverGroup, { caption: tag, photo: photo(`p${n}`) });
    post(driverGroup, { caption: tag, video: video('v20') }); await read();
    const claim = (await agent.post('/api/claims').set(headers).send({ reportId: report.id, kind: 'CARGO', description: 'Twenty photos (fictional)' }).expect(201)).body;
    await app.get(ClaimReportsService, { strict: false }).sweepClaimVideos();
    expect(await db.query(`SELECT "contentType", count(*)::int AS n FROM claim_files WHERE "claimId" = $1 GROUP BY "contentType" ORDER BY "contentType"`, [claim.id]))
      .toEqual([{ contentType: 'image/jpeg', n: 20 }, { contentType: 'video/mp4', n: 1 }]);
  });

  it('counts every photo of an album sent to the bot’s message as added that way, and never adds a message to its own report twice', async () => {
    await helperOn({ askKind: false, showStatus: true });
    added(driverGroup);
    const first = post(driverGroup, { caption: '/claim forklift scrape (fictional)', photo: photo('ra0') }); await read();
    const [report] = await db.query(`SELECT id, number, "botMessageId" FROM claim_reports`);
    for (const unique of ['ra1', 'ra2', 'ra3']) post(driverGroup, { photo: photo(unique), media_group_id: 'album-bot', reply_to_message: { message_id: Number(report.botMessageId), chat: driverGroup, from: bot } }, riley);
    await read();
    expect((await db.query(`SELECT count(*)::int AS n FROM claim_report_messages WHERE "reportId" = $1 AND via = 'BOT_REPLY'`, [report.id]))[0].n).toBe(3);
    // #R-… replied to the report's own first message adds only the new words: the first message keeps who sent it.
    const label = `R-${String(report.number).padStart(4, '0')}`;
    const [before] = await db.query(`SELECT "senderTelegramId" FROM claim_report_messages WHERE "telegramMessageId" = $1`, [first.message_id]);
    post(driverGroup, { text: `#${label} same one`, reply_to_message: { ...first, chat: driverGroup } }, riley); await read();
    expect((await db.query(`SELECT "senderTelegramId" FROM claim_report_messages WHERE "telegramMessageId" = $1`, [first.message_id]))[0]).toEqual(before);
    expect((await db.query(`SELECT count(*)::int AS n FROM claim_report_messages WHERE "reportId" = $1`, [report.id]))[0].n).toBe(5);
  });

  it('treats a reply to the bot’s Added to and follow-up messages like a reply to the report’s message', async () => {
    await helperOn({ askKind: false, showStatus: true });
    added(driverGroup);
    post(driverGroup, { text: '/claim strap snapped (fictional)' }); await read();
    const [report] = await db.query(`SELECT id, number FROM claim_reports`);
    const label = `R-${String(report.number).padStart(4, '0')}`;
    post(driverGroup, { text: 'more damage on the strap (fictional)' }, riley); await read();
    const [question] = await db.query(`SELECT id, "botMessageId" FROM claim_questions WHERE kind = 'KEYWORD'`);
    tap(`q:${question.id}:a0`, Number(question.botMessageId), driverGroup, riley); await read();
    // A reply to "Added to R-…" while the report is open adds to it, with a 👍.
    const reply = post(driverGroup, { text: 'the buckle too', reply_to_message: { message_id: Number(question.botMessageId), chat: driverGroup, from: bot } }, riley); await read();
    expect(reactions).toContain(reply.message_id);
    expect((await db.query(`SELECT count(*)::int AS n FROM claim_report_messages WHERE "reportId" = $1 AND via = 'BOT_REPLY'`, [report.id]))[0].n).toBe(1);
    // Taken into a claim: a reply there says where the report went, as a reply to theirs.
    await agent.post('/api/claims').set(headers).send({ reportId: report.id, kind: 'CARGO', description: 'Strap (fictional)' }).expect(201);
    sent.length = 0;
    const late = post(driverGroup, { video: video('late'), reply_to_message: { message_id: Number(question.botMessageId), chat: driverGroup, from: bot } }, riley); await read();
    expect(sent.map(message => [message.text, message.replyTo])).toEqual([[`${label} is already with the claims team. Reply /claim to this message to send it as a new report.`, late.message_id]]);
    // A keyword question answered Not a claim names a possible claim, so a reply to it stays silent.
    await db.query(`UPDATE claim_chats SET "lastQuestionAt" = NULL`);
    post(driverGroup, { text: 'no damage after all, all good' }); await read();
    const [other] = await db.query(`SELECT id, "botMessageId" FROM claim_questions WHERE kind = 'KEYWORD' AND answer IS NULL`);
    tap(`q:${other.id}:x`, Number(other.botMessageId)); await read();
    sent.length = 0;
    post(driverGroup, { text: 'ok', reply_to_message: { message_id: Number(other.botMessageId), chat: driverGroup, from: bot } }); await read();
    expect(sent).toHaveLength(0);
  });

  it('keeps 5 videos in a report when Add to moves a possible claim’s video in', async () => {
    await helperOn({ askKind: false, askFollowUp: false, showStatus: false });
    added(driverGroup);
    post(driverGroup, { caption: '/claim five angles', video: video('a1') }); await read();
    const [report] = await db.query(`SELECT id, number FROM claim_reports`);
    for (const unique of ['a2', 'a3', 'a4', 'a5']) post(driverGroup, { caption: `#R-${String(report.number).padStart(4, '0')}`, video: video(unique) });
    await read();
    post(driverGroup, { caption: 'more damage on the door', video: video('a6') }, riley); await read();
    const [question] = await db.query(`SELECT id, "botMessageId" FROM claim_questions`);
    tap(`q:${question.id}:a0`, Number(question.botMessageId), driverGroup, riley); await read();
    expect(await db.query(`SELECT "notKept", count(*)::int AS n FROM claim_report_photos WHERE "reportId" = $1 GROUP BY "notKept" ORDER BY "notKept" NULLS FIRST`, [report.id]))
      .toEqual([{ notKept: null, n: 5 }, { notKept: 'TOO_MANY', n: 1 }]);
  });

  it('notes a sixth video instead of keeping it, and never answers about one in a possible claim', async () => {
    await helperOn({ askKeyword: false, askKind: false, askFollowUp: false, showStatus: false });
    added(driverGroup);
    post(driverGroup, { caption: '/claim six angles', video: video('s1') }); await read();
    const [report] = await db.query(`SELECT id, number FROM claim_reports`);
    const tag = `#R-${String(report.number).padStart(4, '0')}`;
    for (const unique of ['s2', 's3', 's4', 's5', 's6']) post(driverGroup, { caption: tag, video: video(unique) });
    await read();
    expect((await db.query(`SELECT "notKept" FROM claim_report_photos ORDER BY "createdAt"`)).map((row: { notKept: string | null }) => row.notKept)).toEqual([null, null, null, null, null, 'TOO_MANY']);
    sent.length = 0;
    post(driverGroup, { caption: 'trailer damage, see the video', video: video('k1', { file_size: 60_000_000 }) }); await read();
    expect(sent).toHaveLength(0);
    expect((await db.query(`SELECT p."notKept" FROM claim_report_photos p JOIN claim_reports r ON r.id = p."reportId" WHERE r.possible`))[0].notKept).toBe('TOO_LARGE');
  });

  it('learns the driver’s language from their own messages, writes in it, and translates their messages for the claims team (section 66)', async () => {
    await helperOn({ askKeyword: false, askFollowUp: false, pinOn: true });
    await db.query(`UPDATE claim_settings SET "pinText" = 'Write /claim and what happened.', "photoLists" = '{"CARGO":["The seal and its number"]}'::jsonb, "languageWords" = $1::jsonb`,
      [JSON.stringify({ ru: { pinText: 'Напишите /claim и что случилось.', photoLists: { CARGO: ['Пломба и её номер'] } } })]);
    // Before the driver has written anything: one how-to in English with Russian, pinned.
    added(driverGroup); await read();
    const how = sent.find(message => message.text.startsWith('Write /claim'))!;
    expect(how.text).toBe('Write /claim and what happened.\n\nНапишите /claim и что случилось.');
    expect(pins).toEqual([how.message_id]);
    // The driver writes in Russian: the group's language is Russian, the report is written in it and the how-to follows.
    post(driverGroup, { caption: '/claim груз повредили на выгрузке', photo: photo('l1') });
    await read();
    const ask = sent.find(message => message.text.includes('Что случилось?'))!;
    expect(ask.text).toMatch(/^<b>Сохранено как R-\d{4}\.<\/b> Что случилось\?$/);
    expect(ask.buttons!.flat().map(key => key.text)).toEqual(['📦 Груз', '💥 Авария', '🔧 Наш грузовик', 'Другое']);
    await until(() => edits.some(edit => edit.message_id === how.message_id && edit.text === 'Напишите /claim и что случилось.'));
    expect(await db.query(`SELECT language, "languageMarks", "languageUserFrom" FROM claim_chats`)).toEqual([{ language: 'ru', languageMarks: 'r', languageUserFrom: 'CLAIM' }]);
    // Someone else in the group writing English (a dispatcher the bot doesn't know) doesn't count: only the driver does.
    post(driverGroup, { text: 'Sam, send a photo of the seal please' }, riley); await read();
    expect((await db.query(`SELECT language, "languageMarks" FROM claim_chats`))[0]).toEqual({ language: 'ru', languageMarks: 'r' });
    // A later /claim from someone else the bot can't recognise never takes the count over.
    post(driverGroup, { text: '/claim the seal looks cut' }, riley); await read();
    expect((await db.query(`SELECT language, "languageMarks", "languageUserId" FROM claim_chats`))[0]).toEqual({ language: 'ru', languageMarks: 'r', languageUserId: String(sam.id) });
    await db.query(`DELETE FROM claim_reports WHERE id IN (SELECT r.id FROM claim_reports r JOIN claim_report_messages m ON m."reportId" = r.id WHERE m.text = 'the seal looks cut')`);
    const [report] = await db.query(`SELECT id, language FROM claim_reports`);
    expect(report.language).toBe('ru');
    tap(`k:${report.id}:C`, ask.message_id!); await read();
    expect(edits.at(-1)!.text).toContain('• Пломба и её номер');
    expect(edits.at(-1)!.text).toContain('⏳ Ждём · 1 фото');
    // Groups and keywords shows the language learned, for information only.
    const page = (await agent.get('/api/claim-reports/groups').set(headers).expect(200)).body;
    expect(page.chats[0]).toMatchObject({ language: 'ru' });
    expect(page.claude).toMatchObject({ translateOn: false });
    // Translations on: Claude reads the masked text of the driver's Russian message and the claims team reads English.
    await db.query(`UPDATE claude_settings SET "translateOn" = true, "translateLimit" = 1`);
    claudeAnswer = { text: 'Cargo damaged at unloading.' };
    await read(); await app.get(ClaimBot).claudeIdle(); await app.get(ClaimBot).translateIdle();
    let list = (await agent.get('/api/claim-reports').set(headers).expect(200)).body;
    expect(list.items[0].messages[0]).toMatchObject({ text: 'груз повредили на выгрузке', english: 'Cargo damaged at unloading.', englishSent: 'груз повредили на выгрузке' });
    expect(claudeAsked.at(-1)!.text).toBe('груз повредили на выгрузке');
    // Past the month's limit for translations, the next one says so; keyword checks have their own limit.
    post(driverGroup, { text: 'вот BOL 123456789, получатель расписался', reply_to_message: { message_id: ask.message_id, chat: driverGroup, from: bot } });
    await read(); await app.get(ClaimBot).claudeIdle(); await app.get(ClaimBot).translateIdle();
    list = (await agent.get('/api/claim-reports').set(headers).expect(200)).body;
    expect(list.items[0].messages[1]).toMatchObject({ english: null, englishFallback: 'LIMIT', englishSent: null }); // never listed as sent: Claude didn't get it
    expect((await db.query(`SELECT translated, asked FROM claude_usage`))[0]).toEqual({ translated: 1, asked: 0 });
    // Once the limit is raised, the one refused is translated after all (it stayed unclaimed).
    await db.query(`UPDATE claude_settings SET "translateLimit" = 2`);
    claudeAnswer = { text: 'Here is the BOL [number]' };
    await read(); await app.get(ClaimBot).claudeIdle(); await app.get(ClaimBot).translateIdle();
    expect((await db.query(`SELECT english, "englishFallback", "englishSent" FROM claim_report_messages WHERE text LIKE 'вот BOL%'`))[0])
      .toEqual({ english: 'Here is the BOL [number]', englishFallback: null, englishSent: 'вот BOL [number], получатель расписался' });
    // A translation sent that never got an answer (the API stopped mid-call) is given up after a few minutes, never Translating for good.
    await db.query(`UPDATE claim_report_messages SET english = NULL, "englishFallback" = NULL, "englishSent" = 'вот BOL [number], получатель расписался', "englishAskedAt" = now() - interval '10 minutes' WHERE text LIKE 'вот BOL%'`);
    await read();
    expect((await db.query(`SELECT "englishFallback" FROM claim_report_messages WHERE text LIKE 'вот BOL%'`))[0].englishFallback).toBe('LOST');
    // Draft with Claude: refused past the limit and for the accident first steps; a draft is only returned, never saved here.
    await agent.post('/api/claim-reports/settings/draft').set(headers).send({ language: 'ky', field: 'CARGO' }).expect(409);
    await agent.post('/api/claim-reports/settings/draft').set(headers).send({ language: 'ky', field: 'accidentSteps' }).expect(400);
    await db.query(`UPDATE claude_settings SET "translateLimit" = 10`);
    // A draft Claude couldn't make gives back its use of the limit.
    claudeAnswer = 500;
    await agent.post('/api/claim-reports/settings/draft').set(headers).send({ language: 'ky', field: 'CARGO' }).expect(503);
    expect((await db.query(`SELECT drafted FROM claude_usage`))[0].drafted).toBe(0);
    claudeAnswer = { text: '• Пломба жана анын номери' };
    expect((await agent.post('/api/claim-reports/settings/draft').set(headers).send({ language: 'ky', field: 'CARGO' }).expect(200)).body).toEqual({ text: 'Пломба жана анын номери', shortened: false });
    // Saved, a draft stays marked not checked; only a draft still in its box is.
    const base = { keywords: ['damage'], keywordsOn: true, autoDriverGroups: true, driverPattern: 'Truck <number> · <driver>' };
    await agent.patch('/api/claim-reports/settings').set(headers).send({ ...base, version: page.settings.version, languageWords: {
      ru: { pinText: 'Напишите /claim и что случилось.', photoLists: { CARGO: ['Пломба и её номер'], AUTO_LIABILITY: [], OWN_EQUIPMENT: [] } },
      ky: { photoLists: { CARGO: ['Пломба жана анын номери'], AUTO_LIABILITY: [], OWN_EQUIPMENT: [] }, unchecked: ['CARGO', 'pinText'] } } }).expect(200);
    expect((await db.query(`SELECT "languageWords" FROM claim_settings`))[0].languageWords.ky).toEqual({ photoLists: { CARGO: ['Пломба жана анын номери'] }, unchecked: ['CARGO'] });
    // A language left out keeps what's saved; one sent with every box empty is removed.
    await agent.patch('/api/claim-reports/settings').set(headers).send({ ...base, version: page.settings.version + 1, languageWords: { ru: {} } }).expect(200);
    expect((await db.query(`SELECT "languageWords" FROM claim_settings`))[0].languageWords).toEqual({ ky: { photoLists: { CARGO: ['Пломба жана анын номери'] }, unchecked: ['CARGO'] } });
    // A new driver for the group starts the count over; the language stays until they write.
    const chat = (await agent.get('/api/claim-reports/groups').set(headers).expect(200)).body.chats[0];
    await agent.patch(`/api/claim-reports/groups/${chat.id}`).set(headers).send({ version: chat.version, enabled: true, purpose: 'DRIVER', driverName: 'Kai Lund', truckNumber: '112' }).expect(200);
    expect((await db.query(`SELECT language, "languageMarks", "languageUserId" FROM claim_chats`))[0]).toEqual({ language: 'ru', languageMarks: '', languageUserId: null });
    // An English message from the new driver turns the group English.
    post(driverGroup, { text: 'All good, no damage today' }, { id: 503, first_name: 'Kai', last_name: 'Lund' }); await read();
    expect((await db.query(`SELECT language, "languageUserFrom" FROM claim_chats`))[0]).toEqual({ language: 'en', languageUserFrom: 'FIRST' });
    // Someone the bot can't recognise replying /claim to the driver's message never takes the count from a driver who wrote first.
    const kai = await db.query(`SELECT "languageUserId" FROM claim_chats`);
    post(driverGroup, { text: '/claim груз мокрый', reply_to_message: { message_id: messageId - 1, chat: driverGroup, from: { id: 503, first_name: 'Kai' } } }, riley); await read();
    expect(await db.query(`SELECT "languageUserId" FROM claim_chats`)).toEqual(kai);
    expect((await db.query(`SELECT language FROM claim_chats`))[0].language).toBe('en');
  });

  it('keeps the helper’s settings, and an older page that sends none keeps them as they are', async () => {
    const page = (await agent.get('/api/claim-reports/groups').set(headers).expect(200)).body;
    const base = { keywords: ['damage'], keywordsOn: true, autoDriverGroups: true, driverPattern: 'Truck <number> · <driver>' };
    await agent.patch('/api/claim-reports/settings').set(headers).send({ ...base, version: page.settings.version, photoLists: { CARGO: ['SSN 123-45-6789'], AUTO_LIABILITY: [], OWN_EQUIPMENT: [] } }).expect(400);
    await agent.patch('/api/claim-reports/settings').set(headers).send({ ...base, version: page.settings.version, askKind: true, accidentSteps: ' Call 911 first. ',
      photoLists: { CARGO: [' The  damage ', ''], AUTO_LIABILITY: ['Plates'], OWN_EQUIPMENT: [] } }).expect(200);
    await agent.patch('/api/claim-reports/settings').set(headers).send({ ...base, version: page.settings.version + 1 }).expect(200);
    expect((await db.query(`SELECT "askKind", "askKeyword", "accidentSteps", "photoLists" FROM claim_settings`))[0])
      .toEqual({ askKind: true, askKeyword: false, accidentSteps: 'Call 911 first.', photoLists: { CARGO: ['The damage'], AUTO_LIABILITY: ['Plates'], OWN_EQUIPMENT: [] } });
    // The migration's rollback refuses while a setting differs from how it started (HelpRequests with nothing recorded, ClaudeIgnores with nothing ignored, AdminItPart2, EmergencyAdministrator and ItPeopleAlerts with nothing recorded, ClaimLanguages with no language learned, LeavingReasons, ClaimGroupReturns, ClaimKeywordsClaude, SafetyNotices, ClaimMessageRetry and ClaimVideos, with nothing recorded, go first).
    await db.query(`UPDATE claim_chats SET language = NULL, "languageMarks" = '', "languageUserId" = NULL, "languageUserFrom" = NULL, "languageHadText" = false`);
    await undoTo(db, 'ClaimsWorkflow1793660000000'); // every newer migration, with nothing recorded
    // Section 56: a tap on Accident earlier in this file told Safety; those alerts go first.
    await db.query(`UPDATE claim_reports SET "accidentAlertedAt" = NULL; UPDATE claims SET "accidentAlertedAt" = NULL; DELETE FROM notification_deliveries WHERE kind IN ('ACCIDENT_REPORTED','CLAIM_DUE','INCIDENT_ASKED'); DELETE FROM telegram_group_deliveries WHERE kind = 'ACCIDENT_REPORTED'; DELETE FROM insurance_reminders WHERE kind IN ('CLAIM_RESPOND','CLAIM_FOOTAGE')`);
    await db.undoLastMigration(); // ClaimsWorkflow (section 56), with nothing recorded here
    await db.undoLastMigration(); // HelpEverywhere, with nothing recorded
    await db.undoLastMigration(); // GoogleSignIn, with nobody linked
    await db.undoLastMigration(); // ClaimVideoUploads, with nothing uploaded here
    await db.undoLastMigration(); // HelpRequests, with nothing recorded
    await db.undoLastMigration(); // GoogleChecks first
    await db.undoLastMigration(); await db.undoLastMigration(); await db.undoLastMigration(); await db.undoLastMigration(); await db.undoLastMigration(); await db.undoLastMigration(); await db.undoLastMigration(); await db.undoLastMigration(); await db.undoLastMigration(); await db.undoLastMigration(); await db.undoLastMigration();
    try { await expect(db.undoLastMigration()).rejects.toThrow('Refusing to roll back'); } finally { await db.runMigrations(); }
  });
});

// Section 53: the claims helper in Telegram. Fictional people and messages only.
describe('the claims bot’s own messages', () => {
  const report = { id: '6c0b7f6e-1f1e-4d0e-9a55-3b1f8c0a7d11', number: 35, how: 'COMMAND', status: 'WAITING', kind: null, kindClosedAt: null, firstStepsShown: false, receivedAt: null, claimNumber: null, photos: 1, pdfs: 0 } as const;
  const settings = { askKind: true, showStatus: true, accidentSteps: 'If anyone is hurt, call 911 first.', photoLists: { CARGO: ['The damage', 'The BOL <with notes>'], AUTO_LIABILITY: ['Every vehicle'] } };
  it('asks what happened, then lists what helps, and says where the report is without saying what it is about', () => {
    expect(reportMessage(report, settings)).toMatchObject({ text: '<b>Saved as R-0035.</b> What happened?', keyboard: [[{ text: '📦 Cargo' }, { text: '💥 Accident' }], [{ text: '🔧 Our truck' }, { text: 'Something else' }]] });
    // The claims manager's words are escaped for Telegram.
    expect(reportMessage({ ...report, kind: 'CARGO' }, settings).text).toBe('<b>📦 R-0035 · Cargo</b>\n\nPhotos that help a cargo claim:\n• The damage\n• The BOL &lt;with notes&gt;\n\nReply to this message to add them.\n\n⏳ Waiting for the claims team · 1 photo');
    expect(reportMessage({ ...report, kind: 'AUTO_LIABILITY', firstStepsShown: true }, settings).text).toContain('If anyone is hurt, call 911 first.\n\nWhen it’s safe, photos that help:\n• Every vehicle');
    expect(reportMessage({ ...report, kind: 'OTHER' }, settings).text).toBe('<b>R-0035 saved.</b>\nReply to this message to add photos or details.\n\n⏳ Waiting for the claims team · 1 photo');
    // With every switch off, section 50's words exactly.
    expect(reportMessage(report, { ...settings, askKind: false, showStatus: false })).toEqual({ text: 'Saved for the claims team as report R-0035. To add more, reply /claim R-0035 to a message, or start one with #R-0035.' });
    expect([statusLine({ ...report, receivedAt: new Date(), photos: 2, pdfs: 1 }), statusLine({ ...report, status: 'CLAIMED', claimNumber: 21 }), statusLine({ ...report, status: 'ADDED', claimNumber: 19 }), statusLine({ ...report, status: 'NOT_A_CLAIM' })])
      .toEqual(['✅ Received by the claims team · 2 photos and 1 PDF', '📁 Claim C-0021 opened', '📁 Added to claim C-0019', '☑️ Looked at: not a claim']);
    expect(startedLabel(new Date('2026-12-07T19:02:00Z'), new Date('2026-12-07T21:00:00Z'))).toBe('2:02 PM ET');
    expect(startedLabel(new Date('2026-12-05T19:02:00Z'), new Date('2026-12-07T21:00:00Z'))).toBe('Dec 5');
  });
});
