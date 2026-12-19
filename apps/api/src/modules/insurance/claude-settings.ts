import { BadRequestException, ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import { Type } from 'class-transformer';
import { ArrayMaxSize, IsArray, IsBoolean, IsIn, IsInt, IsOptional, IsString, Matches, Max, MaxLength, Min } from 'class-validator';
import { DataSource } from 'typeorm';
import { updatedRows } from '../../common/changed-rows';
import { onboardingLimit } from '../onboarding/rate-limit';
import { CLAUDE_COST_PER_DRAFT, CLAUDE_COST_PER_GUIDE, CLAUDE_COST_PER_NOTE, CLAUDE_COST_PER_PLAN, CLAUDE_COST_PER_MESSAGE, CLAUDE_COST_PER_TRANSLATION, CLAUDE_MODEL, CO_DRIVER_COST_PER_QUESTION, ClaudeClient, claimsCoDriverState, claimsCoDriverUsage, STAFF_GUIDES_NEEDED, staffCoDriverState, staffCoDriverUsage, staffGuidesChecked, claudeFellBack, claudeIgnored, claudeState, coDriverState, coDriverUsage, coDriverRepliesDrafted, countClaude, itAdminState, reserveClaude, translateState, CO_DRIVER_EFFORTS, type CoDriverEffort } from '../updates/claude';
import { checkedKeywords, keywordKey, keywordMatch, maskText, MAX_KEYWORD_LENGTH, MAX_KEYWORDS } from '../updates/keywords';
import { hashtagClaim, hashtagReport, readCommand, TRY_FRAME } from '../updates/claim-intake';
import { TelegramClient } from '../updates/telegram.client';
import { Role, type User } from '../users/user.entity';
import { requireClaims } from './company-docs';
import { ticketNumber } from '../updates/help-intake';
import { IT_CHECKLIST, REMOVAL_CHECKLIST } from '../it/it.entity';

export class ClaudeSettingsDto {
 @IsInt() @Min(1) version!: number;
 @IsBoolean() on!: boolean;
 @IsBoolean() askOnlyClaims!: boolean;
 @IsInt() @Min(0) @Max(100000) monthlyLimit!: number;
}
/** Section 66: translations and drafts, saved apart from the keyword settings, with a version of their own (two cards, two saves). */
export class TranslateSettingsDto {
 @IsInt() @Min(1) version!: number;
 @IsBoolean() on!: boolean;
 @IsInt() @Min(0) @Max(100000) limit!: number;
}
/** Section 68 (IT and admin work, built from section 76 slice 1): the IT guide drafts switch and the IT and admin limit, saved apart. */
export class ItAdminSettingsDto {
 @IsInt() @Min(1) version!: number;
 @IsBoolean() guidesOn!: boolean;
 @IsInt() @Min(0) @Max(100000) limit!: number;
 /** Section 76 slice 5: the morning plan and the drafts; an older web leaves them out and they stay as they are. */
 @IsOptional() @IsBoolean() planOn?: boolean;
 @IsOptional() @IsBoolean() draftsOn?: boolean;
}
/** Section 76: Co-driver's switches and limits, saved apart (the chat comes in slice 2). */
export class CoDriverSettingsDto {
 @IsInt() @Min(1) version!: number;
 @IsBoolean() on!: boolean;
 @IsBoolean() images!: boolean;
 @IsInt() @Min(0) @Max(100000) limit!: number;
 @IsInt() @Min(0) @Max(1000) daily!: number;
 /** Section 81 slice 3: Thinking, Quick (LOW) or Careful (MEDIUM); an older page leaves it out and keeps the current one. */
 @IsOptional() @IsIn(CO_DRIVER_EFFORTS) effort?: CoDriverEffort;
 /** Section 81 slice 5: Reply drafts; an older page leaves it out and keeps the current one. */
 @IsOptional() @IsBoolean() replies?: boolean;
}
/** Section 80: Co-driver for claims, its own switch and limits (off to start, 400 a month, 60 a person a day). */
export class ClaimsCoDriverSettingsDto {
 @IsInt() @Min(1) version!: number;
 @IsBoolean() on!: boolean;
 @IsInt() @Min(0) @Max(100000) limit!: number;
 @IsInt() @Min(0) @Max(1000) daily!: number;
}
/** Section 81 slice 6: Co-driver for staff, its own switch and limits, saved apart with its own version. */
export class StaffCoDriverSettingsDto {
 @IsInt() @Min(1) version!: number;
 @IsBoolean() on!: boolean;
 @IsInt() @Min(0) @Max(100000) limit!: number;
 @IsInt() @Min(0) @Max(1000) daily!: number;
}
/** Section 64: a month (2026-12) or the last three months (last3). */
export class ResultsQuery {
 @IsOptional() @Matches(/^(\d{4}-(0[1-9]|1[0-2])|last3)$/) period?: string;
}
/** Try a message (section 60): the words as they are in the form, saved or not. */
export class KeywordTryDto {
 @IsString() @MaxLength(4000) text!: string;
 @IsArray() @ArrayMaxSize(MAX_KEYWORDS) @IsString({ each: true }) @MaxLength(MAX_KEYWORD_LENGTH, { each: true }) @Type(() => String) keywords!: string[];
 /** "Look for keywords" as it is in the form; left out, it's on. */
 @IsOptional() @IsBoolean() keywordsOn?: boolean;
}

/**
 * Section 60's Try a message and section 61's Claude settings (approved 2026-12-08). Only administrators change Claude's settings
 * (the user's decision); the claims roles see them read only on Groups and keywords. Nothing here logs a message's text.
 */
@Injectable()
export class ClaudeSettingsService {
 constructor(private readonly db: DataSource, private readonly claude: ClaudeClient, private readonly telegram: TelegramClient) {}

 private requireAdmin(user: User) { if (user.role !== Role.SYSTEM_ADMIN) throw new NotFoundException(); }

 /**
  * Section 81 slice 1: How Co-driver did, this month (US Eastern). Counts only, and the notes IT left with Not useful: questions
  * and answers are never kept. By reason, and by page (a ticket, a checklist step, the Help list, no page). Administrators only.
  */
 async coDriverResults(user: User) {
  this.requireAdmin(user);
  const month = `date_trunc('month', now() AT TIME ZONE 'America/New_York')`, since = `("createdAt" AT TIME ZONE 'America/New_York') >= ${month}`;
  // IT's Co-driver only: the claims Co-driver (section 80) keeps its uses in the same table as kind CLAIMS.
  const it = `kind = 'IT' AND ${since}`;
  const [totals]: { questions: number; partial: number; useful: number; notUseful: number; notes: number; label: string }[] = await this.db.query(`SELECT
   count(*) FILTER (WHERE outcome IN ('ANSWERED','PARTIAL'))::integer AS questions, count(*) FILTER (WHERE outcome = 'PARTIAL')::integer AS partial,
   count(*) FILTER (WHERE useful)::integer AS useful, count(*) FILTER (WHERE useful = false)::integer AS "notUseful",
   count(*) FILTER (WHERE useful = false AND "notUsefulNote" IS NOT NULL)::integer AS notes,
   to_char(${month}, 'FMMonth YYYY') AS label FROM co_driver_uses WHERE ${it}`);
  const reasons: { reason: string; n: number }[] = await this.db.query(`SELECT "notUsefulReason" AS reason, count(*)::integer AS n FROM co_driver_uses
   WHERE ${it} AND useful = false AND "notUsefulReason" IS NOT NULL GROUP BY 1`);
  const pages: { page: string; questions: number; useful: number; marked: number }[] = await this.db.query(`SELECT page, count(*) FILTER (WHERE outcome IN ('ANSWERED','PARTIAL'))::integer AS questions,
   count(*) FILTER (WHERE useful)::integer AS useful, count(*) FILTER (WHERE useful IS NOT NULL)::integer AS marked FROM co_driver_uses WHERE ${it} GROUP BY page`);
  const notes: { at: Date; page: string; number: number | null; setup: boolean; stepKey: string | null; reason: string | null; note: string }[] = await this.db.query(`SELECT u."createdAt" AS at, u.page,
   h.number, u."setupId" IS NOT NULL AS setup, u."stepKey", u."notUsefulReason" AS reason, u."notUsefulNote" AS note
   FROM co_driver_uses u LEFT JOIN help_tickets h ON h.id = u."ticketId" WHERE u.kind = 'IT' AND ${since.replace('"createdAt"', 'u."createdAt"')} AND u.useful = false AND u."notUsefulNote" IS NOT NULL
   ORDER BY u."createdAt" DESC LIMIT 50`);
  // Section 81 slice 3: the Thinking test (uses from before it were all answered at Quick). First answers only, by the effort they were answered at, with the days each ran; Ask again,
  // more carefully apart (the hard questions whose first answer failed), never counted as Careful.
  const thinking: { effort: string | null; again: boolean; questions: number; useful: number; marked: number; cost: number | null; first: Date | null; last: Date | null }[] = await this.db.query(`SELECT
   coalesce(effort, 'LOW') AS effort, "askedAgain" AS again, count(*)::integer AS questions, count(*) FILTER (WHERE useful)::integer AS useful, count(*) FILTER (WHERE useful IS NOT NULL)::integer AS marked,
   round(avg(cost), 4)::float AS cost, min("createdAt") AS first, max("createdAt") AS last
   FROM co_driver_uses WHERE ${it} AND outcome IN ('ANSWERED','PARTIAL') AND NOT "replyDraft" GROUP BY 1, 2`);
  const stepLabel = (setup: boolean, key: string | null) => `${setup ? 'Setup' : 'Removal'} › ${(setup ? IT_CHECKLIST : REMOVAL_CHECKLIST).find(step => step.key === key)?.label ?? 'a step'}`;
  return { month: totals?.label ?? '', questions: totals?.questions ?? 0, partial: totals?.partial ?? 0, useful: totals?.useful ?? 0, notUseful: totals?.notUseful ?? 0, notesCount: totals?.notes ?? 0,
   thinking: [['LOW', false], ['MEDIUM', false], ['MEDIUM', true]].map(([effort, again]) => { const row = thinking.find(item => item.effort === effort && item.again === again);
    return { effort, again, questions: row?.questions ?? 0, useful: row?.useful ?? 0, marked: row?.marked ?? 0, cost: row?.cost ?? null, first: row?.first ?? null, last: row?.last ?? null }; }),
   reasons: Object.fromEntries(reasons.map(row => [row.reason, row.n])), pages: ['TICKET', 'STEP', 'HELP_LIST', 'NONE'].map(page => pages.find(row => row.page === page) ?? { page, questions: 0, useful: 0, marked: 0 }),
   notes: notes.map(row => ({ at: row.at, reason: row.reason, note: row.note,
    page: row.page === 'TICKET' ? (row.number ? ticketNumber(row.number) : 'A ticket') : row.page === 'STEP' ? stepLabel(row.setup, row.stepKey) : row.page === 'HELP_LIST' ? 'The Help list' : 'No page' })) };
 }

 /** Admin › Settings › Claude. */
 async get(user: User) {
  this.requireAdmin(user);
  const state = await claudeState(this.db);
  const translate = await translateState(this.db);
  return { ...state, fellBack: await claudeFellBack(this.db), ignored: await claudeIgnored(this.db), connected: this.claude.connected, model: CLAUDE_MODEL, costPerMessage: CLAUDE_COST_PER_MESSAGE,
   // Section 66: translations and drafts, with their own limit and prices.
   translate: { on: translate.on, limit: translate.limit, version: translate.version, translated: translate.translated, drafted: translate.drafted, costPerTranslation: CLAUDE_COST_PER_TRANSLATION, costPerDraft: CLAUDE_COST_PER_DRAFT },
   // Section 68 and section 76 (slice 1): IT guide drafts under the IT and admin limit, and Co-driver's switches and limits.
   itAdmin: { ...await itAdminState(this.db), costPerGuide: CLAUDE_COST_PER_GUIDE, costPerPlan: CLAUDE_COST_PER_PLAN, costPerNote: CLAUDE_COST_PER_NOTE },
   coDriver: { ...await coDriverState(this.db), ...await coDriverUsage(this.db), costPerQuestion: CO_DRIVER_COST_PER_QUESTION, results: true, thinking: true, repliesDrafted: await coDriverRepliesDrafted(this.db) },
   // Section 80: Co-driver for claims, apart from IT's (an older web ignores it).
   claimsCoDriver: { ...await claimsCoDriverState(this.db), ...await claimsCoDriverUsage(this.db), costPerQuestion: CO_DRIVER_COST_PER_QUESTION },
   // Section 81 slice 6: on only with at least 5 checked staff guides; an older page simply doesn't read this.
   staffCoDriver: { ...await staffCoDriverState(this.db), ...await staffCoDriverUsage(this.db), costPerQuestion: CO_DRIVER_COST_PER_QUESTION, checkedGuides: await staffGuidesChecked(this.db), needed: STAFF_GUIDES_NEEDED } };
 }
 /** Section 68: IT guide drafts and the IT and admin limit, with their own version (a card of their own, a save of their own). */
 async updateItAdmin(user: User, dto: ItAdminSettingsDto) {
  this.requireAdmin(user);
  const now = await itAdminState(this.db);
  // Only turning a use on needs the key: one already on can be sent back as it is, and any can be turned off.
  if (((dto.guidesOn && !now.guidesOn) || (dto.planOn && !now.planOn) || (dto.draftsOn && !now.draftsOn)) && !this.claude.connected) throw new BadRequestException('Claude isn’t connected: the Claude API key isn’t set on the server yet.');
  const [row] = await updatedRows(this.db, `UPDATE claude_settings SET "guidesOn" = $2, "itAdminLimit" = $3, "updatedBy" = $4, "planOn" = coalesce($5, "planOn"), "draftsOn" = coalesce($6, "draftsOn"), "itAdminVersion" = "itAdminVersion" + 1, "updatedAt" = now()
   WHERE id = 1 AND "itAdminVersion" = $1 RETURNING "itAdminVersion" AS version`, [dto.version, dto.guidesOn, dto.limit, user.id, dto.planOn ?? null, dto.draftsOn ?? null]);
  if (!row) throw new ConflictException('The IT and admin settings changed since you opened them. Reload the page and try again.');
  return row;
 }
 /** Section 76: Co-driver's switches and limits, with their own version. */
 async updateCoDriver(user: User, dto: CoDriverSettingsDto) {
  this.requireAdmin(user);
  // Section 81 slice 5: turning Reply drafts on needs the key too.
  if (dto.replies && !this.claude.connected && !(await coDriverState(this.db)).replies) throw new BadRequestException('Claude isn’t connected: the Claude API key isn’t set on the server yet.');
  if (dto.on && !this.claude.connected && !(await coDriverState(this.db)).on) throw new BadRequestException('Claude isn’t connected: the Claude API key isn’t set on the server yet.');
  const [row] = await updatedRows(this.db, `UPDATE claude_settings SET "coDriverOn" = $2, "coDriverImages" = $3, "coDriverLimit" = $4, "coDriverDaily" = $5, "updatedBy" = $6, "coDriverEffort" = coalesce($7, "coDriverEffort"), "coDriverReplies" = coalesce($8, "coDriverReplies"), "coDriverVersion" = "coDriverVersion" + 1, "updatedAt" = now()
   WHERE id = 1 AND "coDriverVersion" = $1 RETURNING "coDriverVersion" AS version`, [dto.version, dto.on, dto.images, dto.limit, dto.daily, user.id, dto.effort ?? null, dto.replies ?? null]);
  if (!row) throw new ConflictException('The Co-driver settings changed since you opened them. Reload the page and try again.');
  return row;
 }
 /** Section 80: Co-driver for claims, with its own version. */
 async updateClaimsCoDriver(user: User, dto: ClaimsCoDriverSettingsDto) {
  this.requireAdmin(user);
  if (dto.on && !this.claude.connected && !(await claimsCoDriverState(this.db)).on) throw new BadRequestException('Claude isn’t connected: the Claude API key isn’t set on the server yet.');
  const [row] = await updatedRows(this.db, `UPDATE claude_settings SET "claimsCoDriverOn" = $2, "claimsCoDriverLimit" = $3, "claimsCoDriverDaily" = $4, "updatedBy" = $5, "claimsCoDriverVersion" = "claimsCoDriverVersion" + 1, "updatedAt" = now()
   WHERE id = 1 AND "claimsCoDriverVersion" = $1 RETURNING "claimsCoDriverVersion" AS version`, [dto.version, dto.on, dto.limit, dto.daily, user.id]);
  if (!row) throw new ConflictException('The Co-driver for claims settings changed since you opened them. Reload the page and try again.');
  return row;
 }
 /**
  * Section 81 slice 6: Co-driver for staff. Turning it on needs the key and at least 5 checked staff guides (the outside review's I-3);
  * one already on can be sent back as it is (its limits changed), and it can always be turned off.
  */
 async updateStaffCoDriver(user: User, dto: StaffCoDriverSettingsDto) {
  this.requireAdmin(user);
  const now = await staffCoDriverState(this.db);
  if (dto.on && !now.on) {
   if (!this.claude.connected) throw new BadRequestException('Claude isn’t connected: the Claude API key isn’t set on the server yet.');
   const checked = await staffGuidesChecked(this.db);
   if (checked < STAFF_GUIDES_NEEDED) throw new BadRequestException(`Write at least ${STAFF_GUIDES_NEEDED} guides for staff first: ${checked} of ${STAFF_GUIDES_NEEDED} checked.`);
  }
  const [row] = await updatedRows(this.db, `UPDATE claude_settings SET "staffCoDriverOn" = $2, "staffCoDriverLimit" = $3, "staffCoDriverDaily" = $4, "updatedBy" = $5, "staffCoDriverVersion" = "staffCoDriverVersion" + 1, "updatedAt" = now()
   WHERE id = 1 AND "staffCoDriverVersion" = $1 RETURNING "staffCoDriverVersion" AS version`, [dto.version, dto.on, dto.limit, dto.daily, user.id]);
  if (!row) throw new ConflictException('The Co-driver for staff settings changed since you opened them. Reload the page and try again.');
  return row;
 }
 async update(user: User, dto: ClaudeSettingsDto) {
  this.requireAdmin(user);
  // Only turning Claude on needs the key: on already can be sent back as it is, and it can always be turned off.
  if (dto.on && !this.claude.connected && !(await claudeState(this.db)).on) throw new BadRequestException('Claude isn’t connected: the Claude API key isn’t set on the server yet.');
  const [row] = await updatedRows(this.db, `UPDATE claude_settings SET "on" = $2, "askOnlyClaims" = $3, "monthlyLimit" = $4, "updatedBy" = $5, version = version + 1, "updatedAt" = now()
   WHERE id = 1 AND version = $1 RETURNING version`, [dto.version, dto.on, dto.askOnlyClaims, dto.monthlyLimit, user.id]);
  if (!row) throw new ConflictException('The Claude settings changed since you opened them. Reload the page and try again.');
  return row;
 }
 /** Section 66: Translations and drafts, with their own version, so saving it never makes the keyword card's save stale. */
 async updateTranslate(user: User, dto: TranslateSettingsDto) {
  this.requireAdmin(user);
  if (dto.on && !this.claude.connected && !(await translateState(this.db)).on) throw new BadRequestException('Claude isn’t connected: the Claude API key isn’t set on the server yet.');
  const [row] = await updatedRows(this.db, `UPDATE claude_settings SET "translateOnSince" = CASE WHEN NOT $2::boolean THEN NULL WHEN NOT "translateOn" THEN now() ELSE "translateOnSince" END, "translateOn" = $2, "translateLimit" = $3, "updatedBy" = $4, "translateVersion" = "translateVersion" + 1, "updatedAt" = now()
   WHERE id = 1 AND "translateVersion" = $1 RETURNING "translateVersion" AS version`, [dto.version, dto.on, dto.limit, user.id]);
  if (!row) throw new ConflictException('The translation settings changed since you opened them. Reload the page and try again.');
  return row;
 }
 /** What the claims roles see on Groups and keywords: whether Claude is on, read only. */
 async status() {
  const state = await claudeState(this.db);
  const translate = await translateState(this.db);
  // Section 66: whether Draft with Claude and translations are available (the administrator's switch and the key).
  return { on: state.on && this.claude.connected, connected: this.claude.connected, askOnlyClaims: state.askOnlyClaims, translateOn: translate.on && this.claude.connected };
 }

 /**
  * What the bot would do with a message: a report (/claim or #claim), a possible claim (a keyword, and which word found it), or
  * nothing kept; and, with Claude on, Claude's answer about the masked text. Nothing is kept or logged; the claims roles and
  * administrators may try (rate-limited, since each try with Claude on is sent to Anthropic).
  */
 async tryMessage(user: User, dto: KeywordTryDto) {
  if (user.role !== Role.SYSTEM_ADMIN) requireClaims(user);
  await onboardingLimit(this.db, `keyword-try:${user.id}`, 60, 900);
  const checked = checkedKeywords(dto.keywords);
  if ('problem' in checked) throw new BadRequestException(checked.problem);
  const text = dto.text.trim();
  // As the bot reads it: /claim (or /claim@ours), #claim, or a report number (#R-0031) is a report, never sent to Claude.
  if (readCommand(text, this.telegram.botUsername) || hashtagClaim(text) || hashtagReport(text) !== null) return { outcome: 'REPORT' as const, keyword: null, word: null, claude: null };
  // With "Look for keywords" off the bot keeps no keyword message, so neither does a try.
  const found = dto.keywordsOn === false ? null : keywordMatch(text, checked.keywords);
  if (!found) return { outcome: 'NONE' as const, keyword: null, word: null, claude: null };
  const state = await claudeState(this.db);
  // The month's limit applies here too: once it's reached, Claude isn't asked, as for the bot.
  if (!state.on || !this.claude.connected) return { outcome: 'POSSIBLE' as const, keyword: found.keyword, word: found.word, claude: null };
  // A try is sent like the bot's messages, so it reserves a use of the month's limit too.
  if (!(await reserveClaude(this.db, state.monthlyLimit))) return { outcome: 'POSSIBLE' as const, keyword: found.keyword, word: found.word, claude: { fallback: 'LIMIT' as const } };
  // Framed as the bot frames a message (section 70), so a try answers as the live bot would.
  const claude = await this.claude.judge(TRY_FRAME + maskText(text).slice(0, 4000 - TRY_FRAME.length));
  if ('fallback' in claude) await countClaude(this.db, 'failed');
  return { outcome: 'POSSIBLE' as const, keyword: found.keyword, word: found.word, claude: claude && 'fallback' in claude ? { fallback: claude.fallback } : claude };
 }

 /**
  * Section 64 (approved 2026-12-09): is Claude helping? Claude's answers compared with what happened to each possible claim it
  * answered, found in the period (US Eastern months): started or added to a claim, joined to a report in the group (kept in
  * claim_keyword_merges before the possible claim goes) or turned into a report count as a claim; marked not a claim, as not;
  * still waiting isn't counted. Only records already here; nothing is sent anywhere. Administrators only.
  */
 async results(user: User, period = 'current') {
  this.requireAdmin(user);
  const [{ from, until, label }]: { from: Date; until: Date; label: string }[] = await this.db.query(`WITH m AS (SELECT CASE WHEN $1 IN ('current', 'last3')
   THEN date_trunc('month', now() AT TIME ZONE 'America/New_York') ELSE to_date($1, 'YYYY-MM')::timestamp END AS start)
   SELECT (CASE WHEN $1 = 'last3' THEN start - interval '2 months' ELSE start END) AT TIME ZONE 'America/New_York' AS "from",
    (start + interval '1 month') AT TIME ZONE 'America/New_York' AS until,
    CASE WHEN $1 = 'last3' THEN 'last3' ELSE to_char(start, 'YYYY-MM') END AS label FROM m`, [period]);
  const rows: { verdict: 'CLAIM' | 'NOT' | 'UNSURE' | null; fallback: string | null; outcome: 'CLAIM' | 'NOT' | 'WAITING'; n: number }[] = await this.db.query(`SELECT "aiVerdict" AS verdict, "aiFallback" AS fallback, outcome, count(*)::int AS n
   FROM (${OUTCOMES}) r WHERE at >= $1 AND at < $2 AND ("aiVerdict" IS NOT NULL OR "aiFallback" IS NOT NULL) GROUP BY 1, 2, 3`, [from, until]);
  const count = (verdict: string | null, outcome: string) => rows.filter(row => row.verdict === verdict && row.outcome === outcome && !row.fallback).reduce((sum, row) => sum + row.n, 0);
  const matrix = { claimClaim: count('CLAIM', 'CLAIM'), claimNot: count('CLAIM', 'NOT'), notClaim: count('NOT', 'CLAIM'), notNot: count('NOT', 'NOT'), unsureClaim: count('UNSURE', 'CLAIM'), unsureNot: count('UNSURE', 'NOT') };
  const decided = Object.values(matrix).reduce((sum, n) => sum + n, 0);
  // Section 70: flagged messages Claude was sure weren't claims were ignored with nothing kept, so only the month's count is there.
  const [{ asked, ignored }]: { asked: number; ignored: number }[] = await this.db.query(`SELECT COALESCE(sum(asked), 0)::int AS asked, COALESCE(sum(ignored), 0)::int AS ignored FROM claude_usage
   WHERE month >= ($1::timestamptz AT TIME ZONE 'America/New_York')::date AND month < ($2::timestamptz AT TIME ZONE 'America/New_York')::date`, [from, until]);
  // The claims Claude missed: it said not a claim, and it was one (the same rows the table counts). Shown with the masked text Claude
  // read and what it became: a claim, a report (its number and status), or, for one joined to a report, only that it joined one.
  const missed = await this.db.query(`SELECT * FROM (SELECT r.id, r."createdAt" AS at, r."aiSentText" AS text, r."aiSure" AS sure, c.id AS "claimId", c.number AS "claimNumber", c.kind AS "claimKind",
    r.number AS "reportNumber", r.status AS "reportStatus", false AS joined
   FROM claim_reports r LEFT JOIN claims c ON c.id = r."claimId" WHERE r."createdAt" >= $1 AND r."createdAt" < $2 AND r."foundKeyword" IS NOT NULL AND r."aiVerdict" = 'NOT'
   AND r."aiFallback" IS NULL AND r.status <> 'NOT_A_CLAIM' AND NOT (r.possible AND r.status = 'WAITING')
   UNION ALL SELECT m.id, m."foundAt", NULL, NULL, NULL, NULL, NULL, NULL, NULL, true FROM claim_keyword_merges m
   WHERE m."foundAt" >= $1 AND m."foundAt" < $2 AND m."aiVerdict" = 'NOT' AND m."aiFallback" IS NULL) x ORDER BY at DESC LIMIT 50`, [from, until]);
  // Not asked about: Claude said not a claim or unsure and the group really got no question (with "ask only when Claude thinks it's a
  // claim" off it is asked). Ones joined to a report are left out, since whether they were asked isn't kept.
  const [{ notAsked }]: { notAsked: number }[] = await this.db.query(`SELECT count(*)::int AS "notAsked" FROM claim_reports r WHERE r."createdAt" >= $1 AND r."createdAt" < $2
   AND r."foundKeyword" IS NOT NULL AND r."aiVerdict" IN ('NOT', 'UNSURE') AND r."aiFallback" IS NULL
   AND NOT EXISTS(SELECT 1 FROM claim_questions q WHERE q."reportId" = r.id AND q.kind = 'KEYWORD') AND NOT ${CLOSED_BY_FIRST_VERSION}`, [from, until]);
  return {
   period: label, matrix, decided, agreed: matrix.claimClaim + matrix.notNot,
   missed: matrix.notClaim, notAsked, ignored,
   waiting: rows.filter(row => row.outcome === 'WAITING' && !row.fallback && row.verdict).reduce((sum, row) => sum + row.n, 0),
   keywordsDecided: rows.filter(row => row.fallback).reduce((sum, row) => sum + row.n, 0),
   asked, cost: Math.round(asked * CLAUDE_COST_PER_MESSAGE * 100) / 100, costPerMessage: CLAUDE_COST_PER_MESSAGE,
   missedList: missed.map((row: { at?: Date }) => { delete row.at; return row; }),
  };
 }

 /**
  * Section 64: what each keyword found in the last 90 days (by when the message came in), and what happened to those possible
  * claims. A keyword whose decided ones were not claims at least 80% of the time, with at least 10 decided, is marked mostly not
  * claims; the claims manager decides what to do. The claims roles and administrators.
  */
 async keywordResults(user: User) {
  if (user.role !== Role.SYSTEM_ADMIN) requireClaims(user);
  const rows: { keyword: string; claims: number; nots: number; waiting: number }[] = await this.db.query(`SELECT keyword,
   count(*) FILTER (WHERE outcome = 'CLAIM')::int AS claims, count(*) FILTER (WHERE outcome = 'NOT')::int AS nots, count(*) FILTER (WHERE outcome = 'WAITING')::int AS waiting
   FROM (${OUTCOMES}) r WHERE at >= now() - interval '90 days' GROUP BY keyword`);
  const [{ keywords }]: { keywords: string[] }[] = await this.db.query(`SELECT keywords FROM claim_settings WHERE id = 1`);
  // Compared as keywordKey reads them, so a keyword re-saved in a new form (İ) and its earlier finds are one row.
  const order = new Map(keywords.map((keyword, at) => [keywordKey(keyword), at]));
  const merged = new Map<string, (typeof rows)[number]>();
  for (const row of rows) {
   const key = keywordKey(row.keyword), seen = merged.get(key);
   if (seen) { seen.claims += row.claims; seen.nots += row.nots; seen.waiting += row.waiting; } else merged.set(key, { ...row, keyword: keywords[order.get(key) ?? -1] ?? row.keyword });
  }
  return { days: 90, items: [...merged.values()].map(row => {
   const decided = row.claims + row.nots;
   return { ...row, found: decided + row.waiting, inList: order.has(keywordKey(row.keyword)), mostlyNot: decided >= MOSTLY_NOT_MIN && row.nots / decided >= MOSTLY_NOT_SHARE };
  }).sort((a, b) => (order.get(keywordKey(a.keyword)) ?? 1e6) - (order.get(keywordKey(b.keyword)) ?? 1e6) || b.found - a.found) };
 }
}

/** A keyword is "mostly not claims" from this share of not-claims, once this many were decided (section 64). */
export const MOSTLY_NOT_SHARE = 0.8, MOSTLY_NOT_MIN = 10;
/**
 * Section 70 backstop: the first version closed a sure non-claim into Done with nobody deciding it. The bot turns those into ignored on each check
 * (ClaimBot.ignoreFirstVersion); until it does, one an older instance closed during the deploy is never counted as a person's decision.
 */
const CLOSED_BY_FIRST_VERSION = `("aiClosedAt" IS NOT NULL AND "aiReopenedAt" IS NULL AND "decidedBy" IS NULL)`;
/**
 * Every possible claim a keyword found, with what happened to it: still a possible claim waiting is WAITING; marked not a claim is
 * NOT; anything else (started or added to a claim, or turned into a report in the group) and every one joined to a report
 * (claim_keyword_merges) is CLAIM.
 */
const OUTCOMES = `SELECT "createdAt" AS at, "foundKeyword" AS keyword, "aiVerdict", "aiFallback",
  CASE WHEN possible AND status = 'WAITING' THEN 'WAITING' WHEN status = 'NOT_A_CLAIM' THEN 'NOT' ELSE 'CLAIM' END AS outcome
  FROM claim_reports WHERE "foundKeyword" IS NOT NULL AND NOT ${CLOSED_BY_FIRST_VERSION}
 UNION ALL SELECT "foundAt", keyword, "aiVerdict", "aiFallback", 'CLAIM' FROM claim_keyword_merges`;
