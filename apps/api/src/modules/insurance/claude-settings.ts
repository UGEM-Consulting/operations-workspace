import { BadRequestException, ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import { Type } from 'class-transformer';
import { ArrayMaxSize, IsArray, IsBoolean, IsInt, IsOptional, IsString, Max, MaxLength, Min } from 'class-validator';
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
}
