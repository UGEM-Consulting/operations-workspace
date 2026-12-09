import { BadRequestException, ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import { Type } from 'class-transformer';
import { ArrayMaxSize, IsArray, IsBoolean, IsInt, IsOptional, IsString, Matches, Max, MaxLength, Min } from 'class-validator';
import { DataSource } from 'typeorm';
import { updatedRows } from '../../common/changed-rows';
import { onboardingLimit } from '../onboarding/rate-limit';
import { CLAUDE_MODEL, ClaudeClient, claudeFellBack, claudeState, countClaude } from '../updates/claude';
import { checkedKeywords, keywordMatch, maskText, MAX_KEYWORD_LENGTH, MAX_KEYWORDS } from '../updates/keywords';
import { hashtagClaim, hashtagReport, readCommand } from '../updates/claim-intake';
import { TelegramClient } from '../updates/telegram.client';
import { Role, type User } from '../users/user.entity';
import { requireClaims } from './company-docs';

export class ClaudeSettingsDto {
 @IsInt() @Min(1) version!: number;
 @IsBoolean() on!: boolean;
 @IsBoolean() askOnlyClaims!: boolean;
 @IsInt() @Min(0) @Max(100000) monthlyLimit!: number;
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

 /** Admin › Settings › Claude. */
 async get(user: User) {
  this.requireAdmin(user);
  const state = await claudeState(this.db);
  return { ...state, fellBack: await claudeFellBack(this.db), connected: this.claude.connected, model: CLAUDE_MODEL };
 }
 async update(user: User, dto: ClaudeSettingsDto) {
  this.requireAdmin(user);
  if (dto.on && !this.claude.connected) throw new BadRequestException('Claude isn’t connected: the Claude API key isn’t set on the server yet.');
  const [row] = await updatedRows(this.db, `UPDATE claude_settings SET "on" = $2, "askOnlyClaims" = $3, "monthlyLimit" = $4, "updatedBy" = $5, version = version + 1, "updatedAt" = now()
   WHERE id = 1 AND version = $1 RETURNING version`, [dto.version, dto.on, dto.askOnlyClaims, dto.monthlyLimit, user.id]);
  if (!row) throw new ConflictException('The Claude settings changed since you opened them. Reload the page and try again.');
  return row;
 }
 /** What the claims roles see on Groups and keywords: whether Claude is on, read only. */
 async status() {
  const state = await claudeState(this.db);
  return { on: state.on && this.claude.connected, connected: this.claude.connected, askOnlyClaims: state.askOnlyClaims };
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
  if (state.used >= state.monthlyLimit) return { outcome: 'POSSIBLE' as const, keyword: found.keyword, word: found.word, claude: { fallback: 'LIMIT' as const } };
  // A try is sent like the bot's messages, so it counts toward the month's use and cost too.
  await countClaude(this.db, 'asked');
  const claude = await this.claude.judge(maskText(text));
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
  const [{ asked }]: { asked: number }[] = await this.db.query(`SELECT COALESCE(sum(asked), 0)::int AS asked FROM claude_usage
   WHERE month >= ($1::timestamptz AT TIME ZONE 'America/New_York')::date AND month < ($2::timestamptz AT TIME ZONE 'America/New_York')::date`, [from, until]);
  // The claims Claude missed: it said not a claim, and it was one. Shown with the masked text Claude read and the claim it became.
  const missed = await this.db.query(`SELECT r.id, r."aiSentText" AS text, r."aiSure" AS sure, c.id AS "claimId", c.number AS "claimNumber", c.kind AS "claimKind"
   FROM claim_reports r LEFT JOIN claims c ON c.id = r."claimId" WHERE r."createdAt" >= $1 AND r."createdAt" < $2 AND r."foundKeyword" IS NOT NULL AND r."aiVerdict" = 'NOT'
   AND r.status <> 'NOT_A_CLAIM' AND NOT (r.possible AND r.status = 'WAITING') ORDER BY r."createdAt" DESC LIMIT 50`, [from, until]);
  return {
   period: label, matrix, decided, agreed: matrix.claimClaim + matrix.notNot,
   missed: matrix.notClaim, notAsked: rows.filter(row => (row.verdict === 'NOT' || row.verdict === 'UNSURE') && !row.fallback).reduce((sum, row) => sum + row.n, 0),
   waiting: rows.filter(row => row.outcome === 'WAITING' && !row.fallback && row.verdict).reduce((sum, row) => sum + row.n, 0),
   keywordsDecided: rows.filter(row => row.fallback).reduce((sum, row) => sum + row.n, 0),
   asked, cost: Math.round(asked * 0.5) / 100, missedList: missed,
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
  const order = new Map(keywords.map((keyword, at) => [keyword, at]));
  return { days: 90, items: rows.map(row => {
   const decided = row.claims + row.nots;
   return { ...row, found: decided + row.waiting, inList: order.has(row.keyword), mostlyNot: decided >= MOSTLY_NOT_MIN && row.nots / decided >= MOSTLY_NOT_SHARE };
  }).sort((a, b) => (order.get(a.keyword) ?? 1e6) - (order.get(b.keyword) ?? 1e6) || b.found - a.found) };
 }
}

/** A keyword is "mostly not claims" from this share of not-claims, once this many were decided (section 64). */
export const MOSTLY_NOT_SHARE = 0.8, MOSTLY_NOT_MIN = 10;
/**
 * Every possible claim a keyword found, with what happened to it: still a possible claim waiting is WAITING; marked not a claim is
 * NOT; anything else (started or added to a claim, or turned into a report in the group) and every one joined to a report
 * (claim_keyword_merges) is CLAIM.
 */
const OUTCOMES = `SELECT "createdAt" AS at, "foundKeyword" AS keyword, "aiVerdict", "aiFallback",
  CASE WHEN possible AND status = 'WAITING' THEN 'WAITING' WHEN status = 'NOT_A_CLAIM' THEN 'NOT' ELSE 'CLAIM' END AS outcome
  FROM claim_reports WHERE "foundKeyword" IS NOT NULL
 UNION ALL SELECT "foundAt", keyword, "aiVerdict", "aiFallback", 'CLAIM' FROM claim_keyword_merges`;
