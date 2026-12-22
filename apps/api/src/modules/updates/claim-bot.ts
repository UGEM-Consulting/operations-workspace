import { Injectable, Logger, Optional } from '@nestjs/common';
import { DataSource } from 'typeorm';
import { reportPhotoKey, reportVideoKey, StorageService } from '../storage/storage.service';
import { updatedRows } from '../../common/changed-rows';
import { askKeyword, CLAUDE_MESSAGE_LINE, kindCode, readSettings, reportNumber, videoOf, type BotWork, type ClaimSettings, type ReportKind } from './claim-intake';
import { CLAUDE_LOST_MINUTES, ClaudeClient, claudeState, countClaude, reserveTranslate, TRANSLATE_LOST_MINUTES, translateState, type ClaudeVerdict } from './claude';
import { maskText } from './keywords';
import { button, heldWords, reportOr, say, sayEach, savedWhat, textLanguage, writeIn, type Lang, type ReportLang } from './language';
import { escapeHtml, TelegramClient, TelegramError, type CallbackButton, type OutMessage } from './telegram.client';

/**
 * What the claims bot says and changes in a group (Design System section 53, approved 2026-12-07), always after the update or
 * the manager's change has committed: the report's own message (what happened, the photos that help, where it is), the
 * keyword and follow-up questions, 👍 on messages added to a report, and the pinned how-to. Every message names only report
 * and claim numbers and fixed words, or the claims manager's own words (photo lists, accident first steps, the pinned message).
 * A failure in Telegram changes nothing saved; it's logged with a safe code only.
 */
const claimNumber = (n: number) => `C-${String(n).padStart(4, '0')}`;
/**
 * A send is reserved before it goes, so two checks finishing together never post twice: the message id column holds minus the
 * Unix time until Telegram answers. A reservation older than two minutes was lost (the API stopped mid-send) and may be taken again.
 */
const free = (column: string) => `(${column} IS NULL OR (${column} < 0 AND -${column} < extract(epoch from now())::bigint - 120))`;
const RESERVED = `-(extract(epoch from now())::bigint)`;
export const KIND_WORDS: Record<ReportKind, { button: string; title: string }> = {
 CARGO: { button: '📦 Cargo', title: '📦 {n} · Cargo' }, AUTO_LIABILITY: { button: '💥 Accident', title: '🚨 {n} · Accident' },
 OWN_EQUIPMENT: { button: '🔧 Our truck', title: '🔧 {n} · Our truck' }, OTHER: { button: 'Something else', title: '' },
};
export interface ReportState {
 id: string; number: number; how: string; status: string; kind: ReportKind | null; kindClosedAt: Date | null; firstStepsShown: boolean; receivedAt: Date | null;
 claimNumber: number | null; photos: number; pdfs: number; videos?: number; tooLarge?: number; tooMany?: number;
 /** Section 66: the language the report was written in, which it keeps (null: before section 66, English). */
 language?: ReportLang | null;
}
const plural = (count: number, word: string) => `${count} ${word}${count === 1 ? '' : 's'}`;
/** File counts in each language; English with Russian counts in English. */
const FILE_WORDS: Record<'ru' | 'ky', { photo: string; video: string; pdf: string; large: string; more: string }> = {
 ru: { photo: 'фото', video: 'видео', pdf: 'PDF', large: 'слишком больших', more: 'ещё не сохранено' },
 ky: { photo: 'сүрөт', video: 'видео', pdf: 'PDF', large: 'өтө чоң', more: 'дагы сакталган жок' },
};
export function filesLine(photos: number, pdfs: number, videos = 0, tooLarge = 0, tooMany = 0, lang: ReportLang = 'en') {
 if (lang === 'ru' || lang === 'ky') {
  const w = FILE_WORDS[lang];
  return [photos ? `${photos} ${w.photo}` : null, videos ? `${videos} ${w.video}` : null, pdfs ? `${pdfs} ${w.pdf}` : null,
   tooLarge ? `${tooLarge} ${w.large}` : null, tooMany ? `${tooMany} ${w.more}` : null].filter(Boolean).join(' · ');
 }
 const parts = [photos ? plural(photos, 'photo') : null, videos ? plural(videos, 'video') : null, pdfs ? plural(pdfs, 'PDF') : null].filter(Boolean);
 // With videos (section 54) the counts are a list, and videos not kept are counted too: too large, or past the 5 a report keeps.
 if (!videos && !tooLarge && !tooMany) return parts.join(' and ');
 return [...parts, tooLarge ? `${tooLarge} too large` : null, tooMany ? `${tooMany} more not kept` : null].filter(Boolean).join(' · ');
}
/** The last line of the report's message: where the report is, never what it is about (section 53 screen 5), in the report's language. */
export function statusLine(report: ReportState, lang: ReportLang = report.language ?? 'en') {
 if (report.status === 'CLAIMED' && report.claimNumber) return button(lang, 'claimOpened', { c: claimNumber(report.claimNumber) });
 if (report.status === 'ADDED' && report.claimNumber) return button(lang, 'claimAdded', { c: claimNumber(report.claimNumber) });
 if (report.status === 'NOT_A_CLAIM') return button(lang, 'notAClaim');
 const files = filesLine(report.photos, report.pdfs, report.videos, report.tooLarge, report.tooMany, lang);
 return `${button(lang, report.receivedAt ? 'received' : 'waiting')}${files ? ` · ${files}` : ''}`;
}
const kindKeyboard = (reportId: string, lang: ReportLang): CallbackButton[][] => {
 const key = (kind: ReportKind) => ({ text: button(lang, kind), callback_data: `k:${reportId}:${kindCode(kind)}` });
 return [[key('CARGO'), key('AUTO_LIABILITY')], [key('OWN_EQUIPMENT'), key('OTHER')]];
};
const KIND_EMOJI: Record<Exclude<ReportKind, 'OTHER'>, string> = { CARGO: '📦', AUTO_LIABILITY: '🚨', OWN_EQUIPMENT: '🔧' };
const noEmoji = (text: string) => text.replace(/^\p{Extended_Pictographic}️?\s*/u, '');
type Words = Pick<ClaimSettings, 'photoLists' | 'accidentSteps' | 'languageWords'>;
/**
 * The claims manager's words in one language: Russian and Kyrgyz from their own boxes. fallback: an empty box uses English (a
 * report in one language); without it an empty box gives nothing (the Russian half of English with Russian, never English twice).
 */
function managerWords(settings: Words, lang: Lang, fallback: boolean) {
 const own = lang === 'en' ? null : settings.languageWords?.[lang] ?? {};
 const listOf = (kind: ReportKind) => {
  const mine = (own ? own.photoLists?.[kind] ?? [] : settings.photoLists[kind] ?? []).map(line => line.trim()).filter(Boolean);
  return mine.length || !own || !fallback ? mine : (settings.photoLists[kind] ?? []).map(line => line.trim()).filter(Boolean);
 };
 const steps = own ? own.accidentSteps?.trim() || (fallback ? settings.accidentSteps?.trim() ?? '' : '') : settings.accidentSteps?.trim() ?? '';
 return { listOf, steps };
}
/** The pinned how-to for a group: in its language, English with Russian while it isn't known (English alone when the Russian box is empty). */
export function pinTextFor(settings: Pick<ClaimSettings, 'pinText' | 'languageWords'>, learned: Lang | null | undefined): string {
 const lang = writeIn(learned), english = settings.pinText.trim();
 if (lang === 'en') return english;
 if (lang === 'en+ru') { const russian = settings.languageWords?.ru?.pinText?.trim(); return russian ? `${english}\n\n${russian}` : english; }
 return settings.languageWords?.[lang]?.pinText?.trim() || english;
}
/** The report's own message, as it should read now, in the report's language. With the helper's switches off it is section 50's reply, word for word. */
export function reportMessage(report: ReportState, settings: Pick<ClaimSettings, 'askKind' | 'showStatus' | 'photoLists' | 'accidentSteps'> & Partial<Pick<ClaimSettings, 'languageWords'>>): OutMessage {
 const n = reportNumber(report.number), lang: ReportLang = report.language ?? 'en', langs: Lang[] = lang === 'en+ru' ? ['en', 'ru'] : [lang];
 if (!settings.askKind && !settings.showStatus) return { text: report.how === 'HASHTAG' ? `Saved for the claims team as report ${n}.`
  : `Saved for the claims team as report ${n}. To add more, reply /claim ${n} to a message, or start one with #${n}.` };
 const foot = settings.showStatus ? `\n\n${escapeHtml(statusLine(report, lang))}` : '';
 // Still asking what happened: one tap, nothing to type.
 if (settings.askKind && !report.kind && !report.kindClosedAt && report.status === 'WAITING')
  return { html: true, text: savedWhat(lang, n).map(part => `<b>${escapeHtml(part.bold)}</b> ${escapeHtml(part.rest)}`).join('\n'), keyboard: kindKeyboard(report.id, lang) };
 if (!report.kind || report.kind === 'OTHER') return { html: true, text: `${langs.map(l => `<b>${escapeHtml(say(l, 'saved', { n }))}</b>\n${escapeHtml(say(l, 'replyToAdd'))}`).join('\n\n')}${foot}` };
 const kind = report.kind;
 const words: Words = { photoLists: settings.photoLists, accidentSteps: settings.accidentSteps, languageWords: settings.languageWords ?? {} };
 const body = langs.map(l => {
  const mine = managerWords(words, l, lang !== 'en+ru'), list = mine.listOf(kind);
  const steps = kind === 'AUTO_LIABILITY' && report.firstStepsShown ? mine.steps : '';
  const intro = say(l, kind === 'CARGO' ? 'photosHelpCargo' : steps ? 'photosWhenSafe' : 'photosHelp');
  return [`<b>${escapeHtml(`${KIND_EMOJI[kind]} ${n} · ${noEmoji(say(l, kind))}`)}</b>`, steps ? escapeHtml(steps) : null,
   list.length ? `${escapeHtml(intro)}\n${list.map(line => `• ${escapeHtml(line)}`).join('\n')}` : null,
   escapeHtml(say(l, list.length ? 'replyToAddThem' : 'replyToAdd'))].filter(Boolean).join('\n\n');
 }).join('\n\n');
 return { html: true, text: `${body}${foot}` };
}

const SHORT_TIME = new Intl.DateTimeFormat('en-US', { timeZone: 'America/New_York', hour: 'numeric', minute: '2-digit' });
const SHORT_DAY = new Intl.DateTimeFormat('en-US', { timeZone: 'America/New_York', month: 'short', day: 'numeric' });
const EASTERN_DAY = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/New_York' });
/** When an open report started, for its Add to button: the time today (US Eastern), else the day. */
export const startedLabel = (at: Date, now = new Date()) => EASTERN_DAY.format(at) === EASTERN_DAY.format(now) ? `${SHORT_TIME.format(at)} ET` : SHORT_DAY.format(at);

interface QuestionRow { id: string; kind: 'KEYWORD' | 'FOLLOW_UP'; language: ReportLang | null; answer: string | null; botMessageId: string | null; replyTo: string; threadId: string | null; held: { photo?: unknown[]; document?: { mime_type?: string }; video?: unknown; video_note?: unknown }[] | null;
 choices: string[]; reportId: string | null; addedTo: string | null; chatId: string }

@Injectable()
export class ClaimBot {
 private readonly logger = new Logger('ClaimBot');
 constructor(private readonly db: DataSource, private readonly telegram: TelegramClient, @Optional() private readonly claude?: ClaudeClient, @Optional() private readonly storage?: StorageService) {}
 /** Whether the Claude API key is set (section 61); the administrator's switch is read when a message comes in. */
 get claudeConnected() { return this.claude?.connected === true; }
 /** Claude calls under way in this instance, waited for at shutdown. */
 private readonly judging = new Set<Promise<void>>();
 claudeIdle() { return Promise.all([...this.judging]).then(() => undefined); }
 /** Section 66: translations under way, waited for at shutdown up to their own (longer) timeout. */
 translateIdle() { return Promise.all([...this.translating]).then(() => undefined); }
 /** Section 66: translations under way in this instance (one batch at a time), waited for at shutdown. */
 private readonly translating = new Set<Promise<void>>();
 /** English for report messages in Russian or Kyrgyz, while the administrator has translations on; after each read (expire). */
 private stopping = false;
 /** At shutdown: the batch under way starts no new translation. */
 stopTranslating() { this.stopping = true; }
 translateDue() {
  // Runs without the Claude key too, so messages waiting say so (Waiting for Claude) instead of nothing.
  if (this.translating.size || this.stopping) return;
  const job: Promise<void> = this.translateBatch().catch(error => this.failed(error)).finally(() => { this.translating.delete(job); });
  this.translating.add(job);
 }
 private async translateBatch() {
  const state = await translateState(this.db);
  // Turned off: messages waiting for a translation no longer say the limit was reached (they say nothing, as with translations off).
  // Every query here reads only untried messages of the last few days (IDX_claim_report_messages_untranslated), however many pile up.
  if (!state.on) { await this.db.query(`UPDATE claim_report_messages SET "englishFallback" = NULL WHERE "englishAskedAt" IS NULL AND text IS NOT NULL
   AND "createdAt" > now() - interval '2 days' AND "englishFallback" IN ('LIMIT','NO_CLAUDE')`); return; }
  // Messages that came in after translations were turned on and waited a day untried (a busy day, the API down, the limit reached) say
  // so, instead of nothing. Ones from before, or from while translations were off, say nothing.
  const aged: { id: string; text: string }[] = state.since ? await this.db.query(`SELECT m.id, m.text FROM claim_report_messages m JOIN claim_reports r ON r.id = m."reportId"
   WHERE m.text IS NOT NULL AND m."englishAskedAt" IS NULL AND NOT r.possible AND r.status IN ('WAITING','CLAIMED','ADDED') AND m."createdAt" <= now() - interval '1 day' AND m."createdAt" > now() - interval '3 days'
   AND m."createdAt" >= $1 LIMIT 100`, [state.since]) : [];
  for (const row of aged) {
   const lang = textLanguage(row.text);
   await this.db.query(`UPDATE claim_report_messages SET "englishAskedAt" = now(), "englishFallback" = $2 WHERE id = $1 AND "englishAskedAt" IS NULL`, [row.id, lang === 'ru' || lang === 'ky' ? 'TOO_OLD' : 'ENGLISH']);
  }
  // Messages kept in a report in the last day, ones not yet refused for the limit first; possible claims have Claude's summary instead.
  const rows: { id: string; text: string; aiSentText: string | null }[] = await this.db.query(`SELECT m.id, m.text, r."aiSentText" FROM claim_report_messages m JOIN claim_reports r ON r.id = m."reportId"
   WHERE m.text IS NOT NULL AND m."englishAskedAt" IS NULL AND NOT r.possible AND m."createdAt" > now() - interval '1 day'
   -- Only reports still open or taken into a claim: ones marked not a claim don't use up the limit.
   AND r.status IN ('WAITING','CLAIMED','ADDED')
   -- Only messages kept since translations were turned on: ones from while they were off are never sent to Anthropic.
   AND ($1::timestamptz IS NULL OR m."createdAt" >= $1)
   ORDER BY m."englishFallback" IS NOT DISTINCT FROM 'LIMIT', m."createdAt" LIMIT 10`, [state.since]);
  for (const row of rows) {
   if (this.stopping) return;
   const lang = textLanguage(row.text), masked = maskText(row.text).slice(0, 4000);
   // English (Russian typed in Latin letters too) isn't sent; text Claude already read as a possible claim keeps its summary.
   // The message part of what Claude read as a possible claim (after "Message:", which nothing before it can hold); one cut to fit is a start of this one.
   const read = row.aiSentText ? (row.aiSentText.includes(CLAUDE_MESSAGE_LINE) ? row.aiSentText.slice(row.aiSentText.indexOf(CLAUDE_MESSAGE_LINE) + CLAUDE_MESSAGE_LINE.length) : row.aiSentText) : '';
   const skip = lang !== 'ru' && lang !== 'ky' ? 'ENGLISH' : read && (masked === read || masked.startsWith(read)) ? 'SUMMARY' : null;
   if (skip) { await this.db.query(`UPDATE claim_report_messages SET "englishAskedAt" = now(), "englishFallback" = $2 WHERE id = $1 AND "englishAskedAt" IS NULL`, [row.id, skip]); continue; }
   // The text is recorded as sent only once the limit allows it and Claude is connected, so What Claude read never lists one it didn't get.
   // One refused for the limit or with Claude disconnected stays unclaimed, only marked, so a later batch (a raised limit, a new month,
   // Claude back) tries again while it's within the day.
   const go = await this.db.transaction(async em => {
    const [free] = await em.query(`SELECT id FROM claim_report_messages WHERE id = $1 AND "englishAskedAt" IS NULL FOR UPDATE SKIP LOCKED`, [row.id]);
    if (!free) return false;
    if (!this.claude?.connected) { await em.query(`UPDATE claim_report_messages SET "englishFallback" = 'NO_CLAUDE' WHERE id = $1`, [row.id]); return false; }
    // The limit is reached: every message waiting now says so, newer ones too, and the batch stops (a later one tries again).
    if (!(await reserveTranslate(em, state.limit, 'translated'))) {
     const waiting: { id: string; text: string }[] = await em.query(`SELECT m.id, m.text FROM claim_report_messages m JOIN claim_reports r ON r.id = m."reportId" WHERE NOT r.possible
      AND m."englishAskedAt" IS NULL AND m.text IS NOT NULL AND m."createdAt" > now() - interval '1 day' AND ($1::timestamptz IS NULL OR m."createdAt" >= $1) AND m."englishFallback" IS NULL
      AND r.status IN ('WAITING','CLAIMED','ADDED') LIMIT 200`, [state.since]);
     for (const other of waiting) {
      const otherLang = textLanguage(other.text);
      // Only Russian and Kyrgyz ones wait for a translation; English ones are simply not sent.
      if (otherLang === 'ru' || otherLang === 'ky') await em.query(`UPDATE claim_report_messages SET "englishFallback" = 'LIMIT' WHERE id = $1`, [other.id]);
      else await em.query(`UPDATE claim_report_messages SET "englishAskedAt" = now(), "englishFallback" = 'ENGLISH' WHERE id = $1`, [other.id]);
     }
     return 'LIMIT';
    }
    await em.query(`UPDATE claim_report_messages SET "englishAskedAt" = now(), "englishSent" = $2, "englishFallback" = NULL WHERE id = $1`, [row.id, masked]);
    return true;
   });
   if (go === 'LIMIT') return;
   if (!go || !this.claude) continue;
   const answer = await this.claude.translate(masked);
   // Only while it still waits: an answer arriving after the message was given up as LOST changes nothing.
   await this.db.query(`UPDATE claim_report_messages SET english = $2, "englishFallback" = $3, "englishAt" = now() WHERE id = $1 AND english IS NULL AND "englishFallback" IS NULL`,
    [row.id, 'text' in answer ? answer.text : null, 'fallback' in answer ? answer.fallback : null]);
  }
 }
 /** Section 66: Claude's draft of the claims manager's English words in Russian or Kyrgyz (the caller reserved it). */
 draft(english: string, language: 'ru' | 'ky') { return this.claude ? this.claude.draft(english, language) : Promise.resolve({ fallback: 'ERROR' as const }); }
 /** Asks Claude about a possible claim without holding up the group's other work (up to CLAUDE_TIMEOUT_MS). */
 private judge(reportId: string) {
  const job: Promise<void> = this.judgeReport(reportId).catch(error => this.failed(error)).finally(() => { this.judging.delete(job); });
  this.judging.add(job);
 }
 private async judgeReport(reportId: string) {
  const [row]: { aiSentText: string; aiAskedAt: Date }[] = await this.db.query(`SELECT "aiSentText", "aiAskedAt" FROM claim_reports WHERE id = $1 AND "aiAt" IS NULL AND "aiFallback" IS NULL AND "aiSentText" IS NOT NULL`, [reportId]);
  if (!row) return;
  const answer = this.claude ? await this.claude.judge(row.aiSentText) : { fallback: 'ERROR' as const };
  // Only the first to finish records it (a lost call is taken over by expire), and only it goes on to the group.
  const saved = 'fallback' in answer
   ? await updatedRows(this.db, `UPDATE claim_reports SET "aiFallback" = $2 WHERE id = $1 AND "aiAt" IS NULL AND "aiFallback" IS NULL RETURNING id`, [reportId, answer.fallback])
   : await updatedRows(this.db, `UPDATE claim_reports SET "aiVerdict" = $2, "aiKind" = $3, "aiSure" = $4, "aiSummary" = $5, "aiLanguage" = $6, "aiAt" = now()
     WHERE id = $1 AND "aiAt" IS NULL AND "aiFallback" IS NULL RETURNING id`, [reportId, answer.verdict, answer.kind, answer.sure, answer.summary, answer.language]);
  if (saved.length && 'fallback' in answer) await countClaude(this.db, 'failed', row.aiAskedAt);
  if (saved.length) await this.afterClaude(reportId, 'fallback' in answer ? null : answer.verdict, 'fallback' in answer ? null : answer.sure);
 }
 /**
  * After Claude's answer (or none: the keywords decide, as before Claude), the keyword question goes to the group: only for a
  * claim when the administrator chose so, for any answer otherwise, and always when Claude couldn't answer.
  */
 private async afterClaude(reportId: string, verdict: ClaudeVerdict | null, sure: string | null = null) {
  // Section 70: copies of an ignored possible claim's files someone opened before Claude answered, removed once the delete commits.
  let kept: { id: string; contentType: string }[] = [];
  // A report can move to another group between reading its group and locking it (Continue it, a Telegram upgrade): then it is read again.
  let moved = true;
  let questionId: string | null = null;
  for (let tries = 0; moved && tries < 3; tries++) questionId = await this.db.transaction(async em => {
   moved = false;
   // The group's row is locked before the report, the order a Telegram check takes them in, so the two never deadlock.
   const [{ chatId } = { chatId: null }]: { chatId: string | null }[] = await em.query(`SELECT "chatId" FROM claim_reports WHERE id = $1`, [reportId]);
   if (!chatId) return null;
   await em.query(`SELECT 1 FROM claim_chats WHERE id = $1 FOR UPDATE`, [chatId]);
   const [locked]: { chatId: string }[] = await em.query(`SELECT "chatId" FROM claim_reports WHERE id = $1 FOR UPDATE`, [reportId]);
   if (!locked) return null;
   if (locked.chatId !== chatId) { moved = true; return null; }
   // Section 70 (after the staging test, Dec 10, 2026): not a claim and highly sure is ignored like any other chat message. The
   // possible claim goes with its messages and files (nobody was told its number), no question is asked, and only the month's count
   // is kept. One someone turned into a report meanwhile (a /claim or #R-… reply) is no longer a possible claim and stays.
   if (verdict === 'NOT' && sure === 'HIGH') {
    // The report (locked above) before its files, the order New claim and Add to (takeInto) lock them in, so the two never deadlock.
    // Every file row is locked, not only those kept now: a fetch storing a copy at this moment waits, then finds no row and removes it.
    const files: { id: string; contentType: string; keptAt: Date | null }[] = await em.query(`SELECT id, "contentType", "keptAt" FROM claim_report_photos WHERE "reportId" = $1 FOR UPDATE`, [reportId]);
    kept = files.filter(file => file.keptAt);
    const ignored = await updatedRows<{ aiAskedAt: Date | null }>(em, `DELETE FROM claim_reports WHERE id = $1 AND status = 'WAITING' AND possible AND "aiReopenedAt" IS NULL RETURNING "aiAskedAt"`, [reportId]);
    if (ignored.length) { await countClaude(em, 'ignored', ignored[0].aiAskedAt); return null; }
    kept = [];
   }
   const [report]: { chatId: string; replyTo: string | null; threadId: string | null; mediaGroupId: string | null }[] = await em.query(`SELECT r."chatId", r."botReplyTo" AS "replyTo", r."botThreadId" AS "threadId",
    (SELECT m."mediaGroupId" FROM claim_report_messages m WHERE m."reportId" = r.id ORDER BY m."sentAt" LIMIT 1) AS "mediaGroupId"
    FROM claim_reports r JOIN claim_chats g ON g.id = r."chatId" WHERE r.id = $1 AND r.status = 'WAITING' AND r.possible AND g.enabled AND g."leftAt" IS NULL FOR UPDATE OF r`, [reportId]);
   if (!report?.replyTo || !(await readSettings(em)).askKeyword) return null;
   if (verdict && verdict !== 'CLAIM' && (await claudeState(em)).askOnlyClaims) return null;
   return askKeyword(em, report.chatId, reportId, Number(report.replyTo), report.threadId, report.mediaGroupId);
  });
  // Nothing of an ignored message is kept: a stored copy goes too (ScanSweeper would remove it later anyway, since no row names it).
  await this.removeCopies(kept);
  if (questionId) await this.showQuestion(questionId);
 }

 /** Does an update's work in its group (chatId is Telegram's), in order. Never throws. */
 async run(chatId: string, threadId: number | undefined, work: BotWork[], edited = new Set<string>()) {
  for (const item of work) {
   try {
    if (item.kind === 'reply') {
     if (item.once && this.once.has(item.once)) continue;
     await this.telegram.send(chatId, { text: item.text, threadId, replyTo: item.replyTo });
     if (item.once) this.remember(item.once);
    }
    else if (item.kind === 'react') await this.telegram.react(chatId, item.messageId).catch(async error => {
     const rejected = error instanceof TelegramError && error.code === 'REJECTED';
     if (!rejected) this.failed(error);
     if (rejected || item.noReportMessage) await this.telegram.send(chatId, { text: item.fallback, threadId }).catch(failure => this.failed(failure));
    });
    else if (item.kind === 'report') {
     if (item.editOnly && edited.has(item.reportId)) continue;
     await this.showReport(item.reportId, { threadId, replyTo: item.replyTo, editOnly: item.editOnly });
     if (item.editOnly) edited.add(item.reportId);
    }
    else if (item.kind === 'question') await this.showQuestion(item.questionId);
    else if (item.kind === 'claude') this.judge(item.reportId);
    else if (item.kind === 'pinWords') this.rewordPins(item.chatId);
    else await this.pinChat(item.chatId, item.again === true);
   } catch (error) { this.failed(error); }
  }
 }
 /** Answers sent once per album (an album's items arrive as separate updates), for 10 minutes in this instance. */
 private readonly once = new Map<string, number>();
 private remember(key: string) {
  const now = Date.now();
  for (const [old, at] of this.once) if (now - at > 600_000) this.once.delete(old);
  this.once.set(key, now);
 }
 /** Brings reports' messages up to date after the claims manager changed them (Received, a claim, not a claim, the kind). */
 refresh(reportIds: string[]) {
  if (!this.telegram.enabled || !reportIds.length) return;
  void (async () => {
   for (const id of reportIds) await this.showReport(id, { editOnly: true }).catch(error => this.failed(error));
   // An open question about a possible claim the team handled closes; one offering Add to a report that closed loses that button.
   await this.db.query(`UPDATE claim_questions q SET answer = 'HANDLED', "answeredAt" = now() FROM claim_reports r
    WHERE q.kind = 'KEYWORD' AND q.answer IS NULL AND r.id = q."reportId" AND r.id = ANY($1) AND (r.status <> 'WAITING' OR NOT r.possible)`, [reportIds]);
   const questions: { id: string }[] = await this.db.query(`SELECT id FROM claim_questions WHERE kind = 'KEYWORD' AND "botMessageId" > 0
    AND ((answer = 'HANDLED' AND "reportId" = ANY($1)) OR (answer IS NULL AND choices && $1::uuid[]))`, [reportIds]);
   for (const { id } of questions) await this.showQuestion(id).catch(error => this.failed(error));
  })().catch(error => this.failed(error));
 }
 private failed(error: unknown) {
  const code = error instanceof TelegramError ? error.code : 'FAILED';
  if (code !== 'NOT_MODIFIED') this.logger.warn(`Claims bot message failed: ${code}`);
 }

 /** Sends the report's message (replying to the message that started it), or changes the one it has. */
 async showReport(reportId: string, options: { threadId?: number; replyTo?: number; editOnly?: boolean } = {}) {
  const [report]: (ReportState & { botMessageId: string | null; botThreadId: string | null; chat: string })[] = await this.db.query(`SELECT r.id, r.number, r.how, r.status, r.kind, r."kindClosedAt", r."firstStepsShown",
   r."receivedAt", r.language, c.number AS "claimNumber", r."botMessageId", r."botThreadId", g."chatId" AS chat,
   (SELECT count(*)::int FROM claim_report_photos p WHERE p."reportId" = r.id AND p."contentType" = 'image/jpeg') AS photos,
   (SELECT count(*)::int FROM claim_report_photos p WHERE p."reportId" = r.id AND p."contentType" LIKE 'video/%' AND p."notKept" IS NULL) AS videos,
   (SELECT count(*)::int FROM claim_report_photos p WHERE p."reportId" = r.id AND p."notKept" = 'TOO_LARGE') AS "tooLarge",
   (SELECT count(*)::int FROM claim_report_photos p WHERE p."reportId" = r.id AND p."notKept" = 'TOO_MANY') AS "tooMany",
   (SELECT count(*)::int FROM claim_report_photos p WHERE p."reportId" = r.id AND p."contentType" = 'application/pdf') AS pdfs
   FROM claim_reports r JOIN claim_chats g ON g.id = r."chatId" LEFT JOIN claims c ON c.id = r."claimId" WHERE r.id = $1`, [reportId]);
  if (!report) return;
  const message = reportMessage(report, await readSettings(this.db));
  const existing = Number(report.botMessageId ?? 0);
  if (existing > 0) { await this.edit(report.chat, existing, message); return; }
  if (options.editOnly) return;
  const [reserved] = await updatedRows(this.db, `UPDATE claim_reports SET "botMessageId" = ${RESERVED}, "botThreadId" = $2, "botReplyTo" = COALESCE($3, "botReplyTo") WHERE id = $1 AND ${free('"botMessageId"')} RETURNING id`,
   [reportId, options.threadId ?? null, options.replyTo ?? null]);
  if (!reserved) return;
  try {
   const sent = await this.telegram.send(report.chat, { ...message, threadId: options.threadId, replyTo: options.replyTo });
   await this.db.query(`UPDATE claim_reports SET "botMessageId" = $2, "botSendFailedAt" = NULL, "botRetryAt" = NULL WHERE id = $1 AND "botMessageId" < 0`, [reportId, sent.message_id ?? 0]);
   // Changed meanwhile (a tap can't come before the message exists, but the manager may have opened it): bring it up to date.
   if (sent.message_id) await this.showReport(reportId, { editOnly: true });
  } catch (error) {
   const retry = error instanceof TelegramError && (error.code === 'RATE_LIMITED' || error.code === 'SERVER');
   const wait = Math.max(60, Math.min(error instanceof TelegramError ? error.retryAfter ?? 0 : 0, 3600));
   await this.db.query(`UPDATE claim_reports SET "botMessageId" = $2, "botSendFailedAt" = CASE WHEN $3::boolean THEN COALESCE("botSendFailedAt", now()) END,
    "botRetryAt" = CASE WHEN $3::boolean THEN now() + make_interval(secs => $4) END WHERE id = $1 AND "botMessageId" < 0`, [reportId, retry ? null : 0, retry, wait]);
   throw error;
  }
 }

 /** Sends a question, or changes it once it was answered or its photos were counted again. */
 async showQuestion(questionId: string) {
  const [question]: QuestionRow[] = await this.db.query(`SELECT q.id, q.kind, q.language, q.answer, q."botMessageId", q."replyTo", q."threadId", q.held, q.choices, q."reportId", q."addedTo", g."chatId" AS "chatId"
   FROM claim_questions q JOIN claim_chats g ON g.id = q."chatId" WHERE q.id = $1`, [questionId]);
  if (!question) return;
  const existing = Number(question.botMessageId ?? 0);
  // A keyword question answered New claim became the report's own message, which showReport keeps.
  if (question.kind === 'KEYWORD' && question.answer === 'NEW') {
   // Its message became the report's own (a tap, or /claim replied to the keyword message): showReport keeps it. One that was still
   // being sent then is a message of its own: it says where the report is, with no buttons left.
   const [report]: { number: number; botMessageId: string | null }[] = existing > 0 ? await this.db.query(`SELECT number, "botMessageId" FROM claim_reports WHERE id = $1`, [question.reportId]) : [];
   if (report && Number(report.botMessageId) !== existing) await this.edit(question.chatId, existing, { text: say(question.language ?? 'en', 'savedAsReport', { n: reportNumber(report.number) }) });
   return;
  }
  if (question.kind === 'FOLLOW_UP' && question.answer && question.answer !== 'ADD') { if (existing > 0) await this.telegram.deleteMessage(question.chatId, String(existing)).catch(() => undefined); return; }
  const message = await this.questionMessage(question);
  if (existing > 0) { await this.edit(question.chatId, existing, message); return; }
  if (question.answer) return;
  const [reserved] = await updatedRows(this.db, `UPDATE claim_questions SET "botMessageId" = ${RESERVED} WHERE id = $1 AND ${free('"botMessageId"')} RETURNING id`, [questionId]);
  if (!reserved) return;
  try {
   const sent = await this.telegram.send(question.chatId, { ...message, threadId: question.threadId ? Number(question.threadId) : undefined, replyTo: Number(question.replyTo) });
   await this.db.query(`UPDATE claim_questions SET "botMessageId" = $2 WHERE id = $1 AND "botMessageId" < 0`, [questionId, sent.message_id ?? null]);
   // Answered or counted again while it was on its way: bring it up to date.
   if (sent.message_id) await this.showQuestion(questionId);
  } catch (error) { await this.db.query(`UPDATE claim_questions SET "botMessageId" = NULL WHERE id = $1 AND "botMessageId" < 0`, [questionId]); throw error; }
 }
 private async questionMessage(question: QuestionRow): Promise<OutMessage> {
  const numberOf = async (id: string | null) => id ? ((await this.db.query(`SELECT number FROM claim_reports WHERE id = $1`, [id]))[0]?.number as number | undefined) : undefined;
  // Section 66: in the language the question was written in (that of its report; English before section 66).
  const lang: ReportLang = question.language ?? 'en', langs: Lang[] = lang === 'en+ru' ? ['en', 'ru'] : [lang];
  if (question.kind === 'FOLLOW_UP') {
   const target = await numberOf(question.addedTo ?? question.reportId), n = reportOr(target ? reportNumber(target) : null);
   if (question.answer === 'ADD') return { text: sayEach(lang, 'addedTo', n) };
   const held = question.held ?? [], videos = held.filter(item => videoOf(item as Parameters<typeof videoOf>[0])).length;
   const photos = held.filter(item => item.photo?.length).length, pdfs = held.length - photos - videos;
   const text = langs.map(l => say(l, 'addThese', { what: heldWords(l, { photos, videos, pdfs }), n: n(l).n })).join('\n');
   return { text: text.charAt(0).toUpperCase() + text.slice(1), keyboard: [[{ text: sayEach(lang, 'addTo', n, ' · '), callback_data: `q:${question.id}:a0` }, { text: button(lang, 'no'), callback_data: `q:${question.id}:x` }]] };
  }
  if (question.answer === 'ADD') { const target = await numberOf(question.addedTo); return { text: sayEach(lang, 'addedTo', reportOr(target ? reportNumber(target) : null)) }; }
  if (question.answer === 'NOT_A_CLAIM') return { text: say(lang, 'okNotClaim') };
  if (question.answer === 'EXPIRED') return { text: say(lang, 'noAnswer') };
  if (question.answer === 'HANDLED') return { text: say(lang, 'handled') };
  // Open reports in this group that can still be added to, by number and when they started: never what they are about.
  const open: { id: string; number: number; createdAt: Date }[] = question.choices.length ? await this.db.query(`SELECT id, number, "createdAt" FROM claim_reports WHERE id = ANY($1) AND status = 'WAITING' AND NOT possible`, [question.choices]) : [];
  const adds = question.choices.flatMap((id, index) => { const report = open.find(row => row.id === id);
   return report ? [[{ text: `${button(lang, 'addTo', { n: reportNumber(report.number) })} · ${startedLabel(new Date(report.createdAt))}`, callback_data: `q:${question.id}:a${index}` }]] : []; });
  return { text: say(lang, 'isClaim'), keyboard: [[{ text: button(lang, 'newClaim'), callback_data: `q:${question.id}:n` }, { text: button(lang, 'notClaimButton'), callback_data: `q:${question.id}:x` }], ...adds] };
 }
 private async edit(chatId: string, messageId: number, message: OutMessage) {
  await this.telegram.edit(chatId, messageId, message).catch((error: unknown) => { if (!(error instanceof TelegramError && error.code === 'NOT_MODIFIED')) throw error; });
 }

 /**
  * The pinned how-to (section 53 screen 7): posted once in a group turned on for claims and pinned without a sound. Without
  * the right to pin it stays posted, with one line saying how a group admin can let the bot pin. again: Pin again from the page.
  * One someone deleted in the group is posted again, by Pin again or when anything is said there next.
  */
 async pinChat(chatId: string, again = false): Promise<'PINNED' | 'POSTED' | null> {
  const [chat]: { chatId: string; enabled: boolean; leftAt: Date | null; pinMessageId: string | null; pinState: 'PINNED' | 'POSTED' | null; language: Lang | null; purpose: string | null }[] = await this.db.query(`SELECT "chatId", enabled, "leftAt", "pinMessageId", "pinState",
   language, purpose FROM claim_chats WHERE id = $1`, [chatId]);
  if (!chat || !this.telegram.enabled) return null;
  const settings = await readSettings(this.db);
  let messageId = Math.max(0, Number(chat.pinMessageId ?? 0));
  if (!again && (!settings.pinOn || !chat.enabled || chat.leftAt || messageId)) return chat.pinState;
  let posted = false;
  if (!messageId) {
   if (!settings.pinText.trim()) return chat.pinState;
   const [reserved] = await updatedRows(this.db, `UPDATE claim_chats SET "pinMessageId" = ${RESERVED} WHERE id = $1 AND ${free('"pinMessageId"')} RETURNING id`, [chatId]);
   if (!reserved) return chat.pinState; // Being posted right now.
   try { messageId = (await this.telegram.send(chat.chatId, { text: this.pinWords(settings, chat) })).message_id ?? 0; }
   catch (error) { await this.db.query(`UPDATE claim_chats SET "pinMessageId" = NULL, "pinFailedAt" = now() WHERE id = $1 AND "pinMessageId" < 0`, [chatId]); throw error; }
   await this.db.query(`UPDATE claim_chats SET "pinMessageId" = $2, "pinState" = 'POSTED', "pinFailedAt" = NULL WHERE id = $1`, [chatId, messageId || null]);
   posted = true;
  }
  if (!messageId) return null;
  let gone = false;
  const pinned = await this.telegram.pin(chat.chatId, messageId).then(() => true, (error: unknown) => {
   if (error instanceof TelegramError && error.code === 'NOT_FOUND') { gone = true; return false; }
   if (error instanceof TelegramError && ['REJECTED', 'FORBIDDEN'].includes(error.code)) return false; throw error; });
  // Someone deleted the how-to: forget it and post it again.
  if (gone && !posted) { await this.db.query(`UPDATE claim_chats SET "pinMessageId" = NULL, "pinState" = NULL WHERE id = $1 AND "pinMessageId" = $2`, [chatId, messageId]); return this.pinChat(chatId, true); }
  await this.db.query(`UPDATE claim_chats SET "pinState" = $2::varchar, "pinnedAt" = CASE WHEN $2::varchar = 'PINNED' THEN now() ELSE "pinnedAt" END WHERE id = $1`, [chatId, pinned ? 'PINNED' : 'POSTED']);
  if (!pinned && posted) await this.telegram.send(chat.chatId, { text: `To pin this for everyone, a group admin can make ${this.telegram.botUsername ? `@${this.telegram.botUsername}` : 'the bot'} an admin with Pin messages allowed, or pin it by hand.` }).catch(() => undefined);
  return pinned ? 'PINNED' : 'POSTED';
 }
 /** The how-to's words for a group: a driver group's in its language (section 66), English elsewhere. */
 private pinWords(settings: ClaimSettings, chat: { language: Lang | null; purpose: string | null }) {
  return chat.purpose === 'DRIVER' ? pinTextFor(settings, chat.language) : settings.pinText.trim();
 }
 /**
  * The pinned message's new words, in every group where the bot posted it. chatId: only that group, whose language changed. writes:
  * only groups whose how-to is written in one of these (a Russian change reaches Russian groups and those still in English with
  * Russian; a Kyrgyz one none until the bot's Kyrgyz is checked), so a change never sends Telegram an edit that changes nothing.
  */
 rewordPins(chatId?: string, writes?: ReportLang[]) {
  if (!this.telegram.enabled || writes?.length === 0) return;
  void (async () => {
   const settings = await readSettings(this.db);
   if (!settings.pinText.trim()) return;
   const all: { chatId: string; pinMessageId: string; language: Lang | null; purpose: string | null }[] = await this.db.query(`SELECT "chatId", "pinMessageId", language, purpose FROM claim_chats
    WHERE "pinMessageId" > 0 AND "leftAt" IS NULL AND ($1::uuid IS NULL OR id = $1)`, [chatId ?? null]);
   const chats = writes ? all.filter(chat => writes.includes(chat.purpose === 'DRIVER' ? writeIn(chat.language) : 'en')) : all;
   for (const chat of chats) await this.edit(chat.chatId, Number(chat.pinMessageId), { text: this.pinWords(settings, chat) }).catch(async error => {
    // Deleted in the group: forgotten, so it's posted again with the new words when anything is said there next.
    if (error instanceof TelegramError && error.code === 'NOT_FOUND') await this.db.query(`UPDATE claim_chats SET "pinMessageId" = NULL, "pinState" = NULL WHERE "chatId" = $1 AND "pinMessageId" = $2`, [chat.chatId, chat.pinMessageId]);
    else this.failed(error);
   });
  })().catch(error => this.failed(error));
 }

 /** Stored copies of an ignored report's photos and videos, removed together so one failure doesn't keep the others. */
 private async removeCopies(files: { id: string; contentType: string }[]) {
  await Promise.allSettled(files.map(file => this.storage?.remove(file.contentType.startsWith('video/') ? reportVideoKey(file) : reportPhotoKey(file))));
 }
 /**
  * Section 70: the first version (Dec 9–10, dev and staging, and an older instance still running during a deploy) closed a sure
  * non-claim into Done with nobody deciding it. Each such report becomes what this version does: counted as ignored in the month it
  * went to Claude, deleted with its messages and files, and any copy of a file removed from storage. Runs on every check, so one an
  * older instance closes after the deploy goes too. The migration only adds the count, so it stays safe for an older instance.
  */
 private async ignoreFirstVersion() {
  // Almost always nothing: a plain look first, so the usual check takes no lock and opens no transaction.
  const [any] = await this.db.query(`SELECT 1 FROM claim_reports WHERE "aiClosedAt" IS NOT NULL AND "aiReopenedAt" IS NULL AND status = 'NOT_A_CLAIM' AND "decidedBy" IS NULL LIMIT 1`);
  if (!any) return;
  let kept: { id: string; contentType: string }[] = [];
  await this.db.transaction(async em => {
   const closed: { id: string; at: Date }[] = await em.query(`SELECT id, COALESCE("aiAskedAt", "createdAt") AS at FROM claim_reports
    WHERE "aiClosedAt" IS NOT NULL AND "aiReopenedAt" IS NULL AND status = 'NOT_A_CLAIM' AND "decidedBy" IS NULL FOR UPDATE SKIP LOCKED`);
   if (!closed.length) return;
   const ids = closed.map(row => row.id);
   kept = await em.query(`SELECT id, "contentType" FROM claim_report_photos WHERE "reportId" = ANY($1) AND "keptAt" IS NOT NULL FOR UPDATE`, [ids]);
   await em.query(`DELETE FROM claim_reports WHERE id = ANY($1)`, [ids]);
   for (const row of closed) await countClaude(em, 'ignored', row.at);
  });
  await this.removeCopies(kept);
 }
 /** Questions nobody answered in 24 hours close (held photos forgotten), and reports nobody said the kind of stop asking. */
 async expire() {
  // Section 66: translations start first, so a failing cleanup below never holds them up (they run in the background).
  this.translateDue();
  // Section 61: a Claude call cut off (the API stopped mid-call) is given up after CLAUDE_LOST_MINUTES; the keywords decide then.
  // Of any age (the API may have been down for days), so none stays "reading"; only one from the last day is asked about in the group.
  const lost = await updatedRows<{ id: string; recent: boolean; askedAt: Date }>(this.db, `UPDATE claim_reports SET "aiFallback" = 'LOST' WHERE "aiAskedAt" < now() - interval '${CLAUDE_LOST_MINUTES} minutes'
   AND "aiAt" IS NULL AND "aiFallback" IS NULL RETURNING id, "aiAskedAt" > now() - interval '1 day' AS recent, "aiAskedAt" AS "askedAt"`, []);
  for (const { id, recent, askedAt } of lost) {
   // A lost call counts as one Claude couldn't answer, in the month it was asked, as a failed one does.
   await countClaude(this.db, 'failed', askedAt).catch(error => this.failed(error));
   if (recent) await this.afterClaude(id, null).catch(error => this.failed(error));
  }
  await this.ignoreFirstVersion().catch(error => this.failed(error));
  // A keyword question whose possible claim the claims team handled meanwhile says so instead of "No answer".
  const questions = await updatedRows<{ id: string }>(this.db, `UPDATE claim_questions q SET answer = CASE WHEN q.kind = 'KEYWORD' AND NOT EXISTS(SELECT 1 FROM claim_reports r
   WHERE r.id = q."reportId" AND r.status = 'WAITING' AND r.possible) THEN 'HANDLED' ELSE 'EXPIRED' END, held = NULL, "answeredAt" = now() WHERE answer IS NULL AND "expiresAt" < now() RETURNING id`, []);
  const reports = await updatedRows<{ id: string }>(this.db, `UPDATE claim_reports SET "kindClosedAt" = now() WHERE kind IS NULL AND "kindClosedAt" IS NULL AND "botMessageId" > 0
   AND COALESCE("answeredAt", "createdAt") < now() - interval '24 hours' RETURNING id`, []);
  for (const { id } of questions) await this.showQuestion(id).catch(error => this.failed(error));
  for (const { id } of reports) await this.showReport(id, { editOnly: true }).catch(error => this.failed(error));
  // Waiting reports of the last hour (not possible claims) with no message of the bot's, a minute after they were saved (so the
  // first send isn't raced), as a reply to the message that started them. Reports from before section 53 are older than that.
  // Only a report whose send failed without posting anything (botSendFailedAt: a rate limit or Telegram's server error; a refusal
  // or a lost answer is 0, never sent again), within an hour of the first failure and from botRetryAt (a minute after each failed
  // try, or what Telegram asked for), in groups still on for claims that the bot is in, replying where the first try did, in its topic.
  const unsent: { id: string; replyTo: string | null; threadId: string | null }[] = await this.db.query(`SELECT r.id, r."botThreadId" AS "threadId", r."botReplyTo" AS "replyTo"
   FROM claim_reports r JOIN claim_chats g ON g.id = r."chatId" WHERE g.enabled AND g."leftAt" IS NULL AND r.status = 'WAITING' AND NOT r.possible
   AND r."botMessageId" IS NULL AND r."botSendFailedAt" > now() - interval '1 hour' AND r."botRetryAt" <= now() ORDER BY r."botRetryAt" LIMIT 10`);
  for (const row of unsent) await this.showReport(row.id, { replyTo: row.replyTo ? Number(row.replyTo) : undefined, threadId: row.threadId ? Number(row.threadId) : undefined }).catch(error => this.failed(error));
  // Section 66: a translation sent to Claude that never got an answer (the API stopped mid-call, or saving the answer failed) is given
  // up after TRANSLATE_LOST_MINUTES, so From Telegram never says Translating for good. Its use of the limit stays spent.
  await this.db.query(`UPDATE claim_report_messages SET "englishFallback" = 'LOST' WHERE "englishSent" IS NOT NULL AND english IS NULL AND "englishFallback" IS NULL
   AND "englishAskedAt" < now() - interval '${TRANSLATE_LOST_MINUTES} minutes' AND "englishAskedAt" > now() - interval '30 days'`).catch(error => this.failed(error));
 }
}
