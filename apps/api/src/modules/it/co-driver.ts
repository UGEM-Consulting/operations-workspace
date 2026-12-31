import { BadRequestException, Body, ConflictException, Controller, ForbiddenException, Get, HttpCode, HttpException, Injectable, Logger, NotFoundException, Param, ParseUUIDPipe, Post, Query, Req,
  Res, ServiceUnavailableException } from '@nestjs/common';
import { Type } from 'class-transformer';
import { ArrayMaxSize, IsArray, IsBoolean, IsIn, IsInt, IsOptional, IsString, IsUUID, Matches, MaxLength, Min, ValidateNested } from 'class-validator';
import type { Response } from 'express';
import { DataSource } from 'typeorm';
import { updatedRows } from '../../common/changed-rows';
import { Roles } from '../auth/policy';
import type { AuthRequest } from '../auth/session';
import { onboardingLimit } from '../onboarding/rate-limit';
import { NoSsn } from '../safety/pii';
import { cleanJpeg } from '../documents/images';
import { ClaudeClient, CO_DRIVER_COST_PER_PATTERNS, CO_DRIVER_COST_PER_QUESTION, CO_DRIVER_COST_PER_SCREENSHOT, CO_DRIVER_MAX_CHARS, coDriverState, type CoDriverEffort, reserveCoDriver, roundCost, settleCoDriver,
  type CoDriverAnswer, type CoDriverPatterns, type CoDriverState } from '../updates/claude';
import { TelegramClient, TelegramError } from '../updates/telegram.client';
import { ticketNumber } from '../updates/help-intake';
import { ANSWERS_ARE_NOTES_SQL, KIND_LABEL, secretIn, type HelpKind } from '../updates/help-words';
import { maskText, type MaskKind } from '../updates/keywords';
import { telegramUsername } from '../dispatch/account-details';
import { Role, UserStatus, type User } from '../users/user.entity';
import { IT_CHECKLIST, REMOVAL_CHECKLIST, RESTORE_TASKS, RESTORE_UNCLOSED } from './it.entity';
import { guideSteps } from './guides';
import { CYRILLIC_COMMON, lookUpName, nameKey, NAME_KEY_MIN, nameStems, type NameEntry } from '../../common/name-variants';

/**
 * Section 76 slice 2 (approved 2026-12-15): Co-driver, IT's floating assistant. IT specialists and everyday administrators ask a
 * question, alone or about the help ticket on their page. The workspace gathers and masks what the rules sheet lists, asks Claude,
 * and keeps only the fact of the question (co_driver_uses). The conversation itself lives in the browser tab: the page sends the
 * earlier questions and answers with each new one. Co-driver never acts: a person reads, decides and saves a note if they want.
 */
export const ASKERS = [Role.SYSTEM_ADMIN, Role.IT_SPECIALIST];
/** Up to 10 questions per conversation (the default the user accepted on Dec 15). */
export const CO_DRIVER_PER_CONVERSATION = 10;
const SIMILAR_DAYS = 90, SIMILAR_MAX = 5, GUIDES_MAX = 3;
/** Each closed ticket is ranked on its first 20,000 characters: a pasted log can't push its text search vector past PostgreSQL's 1 MB limit. */
const RANK_CHARS = 20_000;
/** Rows are kept 13 months for Settings and Reports, then deleted. */
const KEEP_MONTHS = 13;
/**
 * Slice 3: screenshots. Up to 3 of the ticket's ticked and 1 pasted per question. The browser re-encodes a pasted JPEG or PNG
 * (up to 5 MB) as a JPEG of at most 1568 pixels a side, so what arrives is far below 2.5 MB; a ticket's screenshot is Telegram's
 * JPEG, up to 3.75 MB (Claude's 5 MB once in base64). A screenshot its sender sent within 10 minutes after a message hidden as a password may
 * show that password, so it is never offered.
 */
export const SCREENSHOTS_TICKED_MAX = 3;
const PASTED_MAX_BYTES = 2_500_000, NEXT_TO_HIDDEN_MINUTES = 10;
/** Claude takes an image up to 5 MB as base64: a JPEG of 3.75 MB at most (a ticket's larger one is not offered). */
const SCREENSHOT_MAX_BYTES = 3_750_000;
const PICTURE_REFUSED = 'Only a JPEG or PNG up to 5 MB, and only while Screenshots is on. Nothing was sent.';
/** Slice 4: patterns read up to 60 requests of the last 7 days; other open IT tasks are sent as kinds and steps only. */
const PATTERN_DAYS = 7, PATTERN_MAX = 60, OPEN_KINDS_MAX = 10;
const STEP_KEYS = [...new Set([...IT_CHECKLIST, ...REMOVAL_CHECKLIST].map(step => step.key))];

export class CoDriverTurnDto {
  @IsString() @MaxLength(2000) @NoSsn() question!: string;
  // Claude's earlier answer as the chat shows it (up to about 17,000 characters), sent back masked, never stored.
  @IsString() @MaxLength(20000) @NoSsn() answer!: string;
}
export class CoDriverAskDto {
  @IsString() @Matches(/\S/, { message: 'Write a question.' }) @MaxLength(2000) @NoSsn() question!: string;
  /** The help ticket on the page, when its chip is kept; left out reads only the question. */
  @IsOptional() @IsUUID() ticketId?: string;
  /** Slice 4: the setup or removal checklist on the page and its step (one page at most: a ticket, a step or the Help list). */
  @IsOptional() @IsUUID() setupId?: string;
  @IsOptional() @IsUUID() removalId?: string;
  @IsOptional() @IsIn(STEP_KEYS) stepKey?: string;
  /** Slice 4: IT tasks › Help, for patterns across the last 7 days' requests. */
  @IsOptional() @IsBoolean() helpList?: boolean;
  /** Section 81 slice 3: Ask again, more carefully: the same question at Careful, whatever Thinking is set to (a page told can.careful). */
  @IsOptional() @IsBoolean() again?: boolean;
  /** Section 81 slice 1: answer as JSON lines while Claude writes (only a page told can.stream sends it). */
  @IsOptional() @IsBoolean() stream?: boolean;
  // Checked against the 10-question limit in the service, so it gets its own message.
  @IsArray() @ArrayMaxSize(20) @ValidateNested({ each: true }) @Type(() => CoDriverTurnDto) history!: CoDriverTurnDto[];
  /** Slice 3: the ticket's screenshots IT ticked for this question only (while Screenshots is on). */
  @IsOptional() @IsArray() @ArrayMaxSize(SCREENSHOTS_TICKED_MAX, { message: `Tick up to ${SCREENSHOTS_TICKED_MAX} screenshots.` }) @IsUUID('all', { each: true }) screenshots?: string[];
  /** Slice 3: one pasted picture, re-encoded by the browser as a JPEG (base64), for this question only and never stored. */
  @IsOptional() @IsString() @MaxLength(Math.ceil(PASTED_MAX_BYTES / 3) * 4, { message: PICTURE_REFUSED }) @Matches(/^[A-Za-z0-9+/]+={0,2}$/, { message: PICTURE_REFUSED }) pasted?: string;
}
/** Section 81 slice 1: why an answer wasn't useful. */
export const NOT_USEFUL_REASONS = ['WRONG', 'DIDNT_FIX', 'MISSED_PAGE', 'UNSAFE', 'TOO_LONG'] as const;
export class CoDriverUsefulDto {
  @IsBoolean() useful!: boolean;
  @IsOptional() @IsIn(NOT_USEFUL_REASONS) reason?: (typeof NOT_USEFUL_REASONS)[number];
  @IsOptional() @IsString() @MaxLength(200) @NoSsn() note?: string;
}
/** Section 81 slice 1: what a streamed question sends, one JSON line each: start (the use and what was sent), each complete part, then done. */
export type CoDriverEvent = { type: 'start'; useId: string; sent: string; read: string[] } | { type: 'part'; answer: CoDriverAnswer; checkWho: boolean };
/** What this API can do beyond section 76, so a newer page offers only that (an older API sends none). */
export const CO_DRIVER_CAN = { stream: true, reasons: true, guides: true, careful: true, drafts: false } as const;
export class CoDriverNoteDto {
  /** The answered question it comes from: yours, about this ticket or step. */
  @IsUUID() useId!: string;
  @IsOptional() @IsUUID() ticketId?: string;
  /** A ticket's version must match; a step's note is added to its checklist's activity, which no edit there conflicts with. */
  @IsOptional() @IsInt() @Min(1) version?: number;
  @IsOptional() @IsUUID() setupId?: string;
  @IsOptional() @IsUUID() removalId?: string;
  @IsOptional() @IsIn(STEP_KEYS) stepKey?: string;
  @IsString() @Matches(/\S/, { message: 'Pick what to save.' }) @MaxLength(4000) @NoSsn() text!: string;
}
export class CoDriverStateQuery {
  @IsOptional() @IsUUID() ticketId?: string;
  @IsOptional() @IsUUID() setupId?: string;
  @IsOptional() @IsUUID() removalId?: string;
  @IsOptional() @IsIn(['1']) helpList?: string;
}

type Similar = { letter: string; id: string; number: string; closedAt: Date; first: string; closed: string };
/**
 * What one question sends, in the parts the budget may trim (fitContent). The question, the context headers, account states, guides
 * and similar tickets are always sent; the conversation's earlier turns go first, oldest first, then the oldest ticket messages (or
 * patterns' oldest requests), each with a line saying how many were left out.
 */
export interface SendParts {
  /** The context headers; patterns' first line says how many requests are sent, so it is built from that. */
  head: (keptItems: number) => string[];
  /** A ticket's messages, oldest first; patterns' requests, newest first (oldestLast). */
  items: string[]; oldestLast?: boolean; itemsLeftOut?: (n: number) => string;
  /** Account states, guides and similar tickets after the messages. */
  tail: string[];
  /** The conversation's earlier questions and answers, oldest first, two lines each. */
  turns: string[][];
  /** The question, and the screenshot lines after it. */
  question: string[];
}
/**
 * The words a question sends, within max characters: the full text when it fits; otherwise earlier turns left out, oldest first,
 * then the oldest items, so the question always goes. Null when even the parts always sent don't fit (refused before anything counts).
 */
export function fitContent(parts: SendParts, max = CO_DRIVER_MAX_CHARS): { text: string; keptItems: number; keptTurns: number } | null {
  const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? '' : 's'}`;
  const build = (keptItems: number, keptTurns: number) => {
    const leftItems = parts.items.length - keptItems, leftTurns = parts.turns.length - keptTurns;
    const items = parts.oldestLast ? parts.items.slice(0, keptItems) : parts.items.slice(leftItems);
    const itemsMark = leftItems ? [(parts.itemsLeftOut ?? (n => `[${plural(n, 'earlier message')} left out]`))(leftItems)] : [];
    const earlier = parts.turns.length ? ['', ...(leftTurns ? [`[${plural(leftTurns, 'earlier question')} and ${leftTurns === 1 ? 'its answer' : 'their answers'} left out]`] : []),
      ...parts.turns.slice(leftTurns).flat()] : [];
    return [...parts.head(keptItems), ...(parts.oldestLast ? [...items, ...itemsMark] : [...itemsMark, ...items]), ...parts.tail, ...earlier, '', ...parts.question].join('\n').trim();
  };
  let items = parts.items.length, turns = parts.turns.length;
  for (;;) {
    const text = build(items, turns);
    if (text.length <= max) return { text, keptItems: items, keptTurns: turns };
    if (turns > 0) turns--;
    else if (items > 0) items--;
    else return null;
  }
}
interface Gathered { page: 'TICKET' | 'STEP' | 'HELP_LIST' | 'NONE'; ticketId: string | null; setupId?: string; removalId?: string; stepKey?: string;
  /** Patterns: Ticket 1, 2… as sent, to link Claude's numbers back to the real tickets. */
  numbered?: { id: string; number: string }[]; version: number | null; parts: Omit<SendParts, 'turns' | 'question'>; similar: Similar[]; read: string[];
  known: { staff: string[]; groups: string[]; asker: string[] } }
const CLOSED_HOW: Record<string, string> = { FIXED: 'Fixed', AUTO: 'Closed: no answer', NOT_IT: 'Not IT’s', NOTHING: 'Nothing for IT', MANAGER: 'Ask your manager' };
const AUTHOR: Record<string, string> = { ASKER: 'The person who asked', OTHER: 'Someone else', IT: 'IT', BOT: 'The bot', NOTE: 'IT note' };
const GROUP: Record<string, string> = { DEPARTMENT: 'a department group', TEAM: 'a team group', PRIVATE: 'a private chat with the bot', NONE: 'added by IT (a call, an email or in person)' };
/** The checklist steps whose checked guides help with each kind of request, and with words in the question. */
const GUIDE_STEPS: Record<string, string[]> = { EMAIL: ['GOOGLE_WORKSPACE', 'DISPATCH_GROUP'], SIGN_IN: ['GOOGLE_WORKSPACE'], RINGCENTRAL: ['RINGCENTRAL', 'SMS', 'CALL_RECORDING'],
  LOAD_BOARD: ['BUSINESS_SOFTWARE'], DEVICE: ['EQUIPMENT', 'BUSINESS_SOFTWARE'] };
const GUIDE_WORDS: [RegExp, string[]][] = [
  [/google|gmail|e-?mail|workspace|2-?step|two-step|admin console/i, ['GOOGLE_WORKSPACE', 'DISPATCH_GROUP']],
  [/ring ?central|\brc\b|phone|sms|text message|extension|call/i, ['RINGCENTRAL', 'SMS', 'CALL_RECORDING']],
  [/\bdat\b|truckstop|load ?board|\bseat/i, ['BUSINESS_SOFTWARE']],
  [/laptop|headset|computer|printer|monitor/i, ['EQUIPMENT']],
  [/software|install|\bapp\b/i, ['BUSINESS_SOFTWARE']],
];
const STATUS_WORDS: Record<string, string> = { PENDING: 'not started', IN_PROGRESS: 'in progress', BLOCKED: 'blocked', COMPLETED: 'done', NOT_NEEDED: 'not needed' };
const STEP_LABEL = new Map<string, string>([...IT_CHECKLIST.map(step => [`SETUP:${step.key}`, `Setup · ${step.label}`] as const), ...REMOVAL_CHECKLIST.map(step => [`REMOVAL:${step.key}`, `Removal · ${step.label}`] as const)]);
const eastern = (at: Date, withDay = false) => new Intl.DateTimeFormat('en-US', { timeZone: 'America/New_York', hour: 'numeric', minute: '2-digit', ...(withDay ? { month: 'short', day: 'numeric' } : {}) }).format(at);
const day = (at: Date) => new Intl.DateTimeFormat('en-US', { timeZone: 'America/New_York', month: 'short', day: 'numeric' }).format(at);
function openFor(since: Date, until: Date) {
  const minutes = Math.max(0, Math.round((until.getTime() - since.getTime()) / 60_000));
  if (minutes < 60) return `${minutes} minute${minutes === 1 ? '' : 's'}`;
  const hours = Math.round(minutes / 60);
  return hours < 48 ? `${hours} hour${hours === 1 ? '' : 's'}` : `${Math.round(hours / 24)} days`;
}
export const escapeRegExp = (text: string) => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
/**
 * The values of the person a checklist is for that masking must hide as whole values: their extension and every number, phone and
 * email on their profiles, longest first, none under 3 characters (slice 4; the drafts of slice 5 too).
 */
export function ownValues(extension: string | null, profiles: (Record<string, unknown> | null)[]): string[] {
  // Their accounts at other companies too: an extension there is a bare number no pattern would catch.
  const all = profiles.flatMap(profile => profile ? [profile, ...(Array.isArray(profile.companyAccounts) ? profile.companyAccounts as Record<string, unknown>[] : [])] : []);
  return [extension, ...all.flatMap(profile => Object.entries(profile).flatMap(([key, value]) => /extension|number|phone|email/i.test(key) && typeof value === 'string' ? [value] : []))]
    .flatMap(value => value && value.trim().length >= 3 ? [value.trim()] : []).sort((a, b) => b.length - a.length);
}
/**
 * Names that are also everyday English words: masked only when written capitalised as a name ("Will called", not "it will"), so
 * what Claude reads stays readable. Everything else is masked whatever its case (Telegram messages are often all lower case).
 */
const COMMON_WORDS = new Set(['a', 'an', 'and', 'the', 'to', 'of', 'in', 'on', 'at', 'by', 'or', 'is', 'it', 'be', 'me', 'my', 'we', 'he', 'do', 'go', 'no', 'so', 'up', 'us', 'as', 'if',
  'new', 'old', 'day', 'may', 'will', 'mark', 'bill', 'grant', 'long',
  'young', 'king', 'hall', 'white', 'black', 'brown', 'green', 'gray', 'grey', 'rose', 'joy', 'hope', 'page', 'case', 'lane', 'price', 'ward', 'chase', 'park', 'dean', 'frank', 'guy', 'ray',
  'june', 'august', 'april', 'summer', 'sunny', 'best', 'rich', 'major', 'love', 'faith', 'star', 'can', 'don', 'van', 'art', 'max', 'sam']);
/**
 * The short common words that are mostly names: masked when capitalised, as Will and Mark are ("Max called"). Every other common
 * word of 3 letters or fewer (The, It, May, Can) is never masked: it would take the first word of many sentences. Found by the
 * masking corpus (Dec 18): before, these were never masked either.
 */
const SHORT_NAMES = new Set(['joy', 'guy', 'ray', 'don', 'van', 'art', 'max', 'sam']);
const neverMasked = (word: string) => word.length <= 3 && COMMON_WORDS.has(word.toLowerCase()) && !SHORT_NAMES.has(word.toLowerCase());
/**
 * Role and place words a test or shared account may carry as a name ("Stage Admin", "IT Support"): never masked, since "Admin
 * console" or "the IT group" must reach Claude as written (found on staging, Dec 16). Nobody is identified by these alone.
 */
const ROLE_WORDS = new Set(['admin', 'administrator', 'manager', 'dispatcher', 'dispatchers', 'ugem', 'gm', 'it', 'team', 'support', 'dispatch', 'office', 'safety', 'claims',
  'driver', 'group', 'help', 'google', 'workspace', 'console', 'ringcentral', 'dat', 'truckstop']);
const COMMON_KEYS = new Set([...COMMON_WORDS, ...CYRILLIC_COMMON].map(nameKey));
/** Role words in either script ("Админ", "Диспетчер" as a test account's name), by spelling key: never masked as a name. */
const ROLE_KEYS = new Set([...ROLE_WORDS, 'админ', 'администратор', 'менеджер', 'диспетчер', 'поддержка', 'офис', 'гугл', 'группа', 'водитель', 'команда'].map(nameKey));
const splitName = (names: string[]) => [...new Set(names.flatMap(name => name.split(/[\s,\-'’.]+/)).map(word => word.replace(/^@/, '').trim()).filter(word => word.length >= 2))].sort((a, b) => b.length - a.length);
/**
 * Each known name word by its spelling key (name-variants.ts), kept per list: the lists are the same arrays for every line of one
 * question, so the keys are worked out once.
 */
const nameIndexes = new WeakMap<string[], Map<string, NameEntry>>();
function nameIndex(names: string[], kind: NameEntry['kind']): Map<string, NameEntry> {
  const cached = nameIndexes.get(names);
  if (cached) return cached;
  const index = new Map<string, NameEntry>();
  for (const word of splitName(names)) {
    const key = nameKey(word);
    if (key.length < NAME_KEY_MIN || ROLE_WORDS.has(word.toLowerCase()) || ROLE_KEYS.has(key)) continue;
    const common = COMMON_WORDS.has(word.toLowerCase()) || COMMON_KEYS.has(key);
    // As in the exact pass, a common word of 3 letters or fewer is never a name to mask, unless it is one of the SHORT_NAMES.
    if (common && neverMasked(word)) continue;
    // Across scripts, a short name only with a key of 4 or more (Max: Макс, Максу): Sam's or Ray's key would take Russian Сам (myself)
    // and Рай (paradise). Written in Latin they are masked by the exact pass.
    if (SHORT_NAMES.has(word.toLowerCase()) && key.length < 4) continue;
    const before = index.get(key);
    index.set(key, { kind, common: (before?.common ?? true) && common, shortName: !!before?.shortName || SHORT_NAMES.has(word.toLowerCase()) });
    // Russian replaces a name's last -а in its cases (Гульнары, Гульнаре for Gulnara; Петровой for Petrova): its stem, with an ending.
    for (const stem of common ? [] : nameStems(key)) if (!index.has(stem) || index.get(stem)!.stem) index.set(stem, { kind, common: false, stem: true });
  }
  nameIndexes.set(names, index);
  return index;
}
/** A word followed by 't is a contraction (Don't, Won't), never a name. */
const NOT_CONTRACTION = "(?!['’]t(?![\\p{L}\\p{N}_]))";
const wordPattern = (words: string[], flags: string) => new RegExp(`(?<![\\p{L}\\p{N}_])@?(?:${words.map(escapeRegExp).join('|')})(?![\\p{L}\\p{N}_])${NOT_CONTRACTION}`, flags);
/**
 * Masks text for Claude: maskText (emails, long numbers, codes) and any extension after "ext", then group titles as [group], then the asker's names as [the person]
 * and every other name the workspace knows as [name] (staff, dispatchers and supports, drivers, applicants, other names, names on
 * accounts, people who asked IT before), then any word that is one of those names in another script or spelling (Азамат for Azamat, with Russian and
 * Kyrgyz case endings: name-variants.ts), and last any @username left as [name]. Whole words only, Unicode-aware; a name that is an
 * everyday word only when capitalised.
 */
export function maskForCoDriver(text: string, asker: string[], others: string[], groups: string[] = [], mark: (kind: MaskKind, value: string) => string = kind => `[${kind}]`): string {
  // Known usernames with an underscore go first: maskText would take only the code at the end of one (aizada_t9).
  const usernames = (names: string[], kind: MaskKind) => { const known = splitName(names).filter(word => word.includes('_')); if (known.length) text = text.replace(wordPattern(known, 'giu'), value => mark(kind, value)); };
  usernames(asker, 'the person');
  usernames(others, 'name');
  let masked = maskText(text, mark).replace(/\b(ext(?:ension)?\.?\s*#?)(\d{2,6})\b/gi, (_whole, word: string, number: string) => word + mark('number', number));
  const titles = [...new Set(groups.map(title => title.trim()).filter(title => title.length >= 3))].sort((a, b) => b.length - a.length);
  // A title of several words or with a digit ("Dispatch 3") is masked whatever its case; a one-word title ("Safety") only as written.
  const loose = titles.filter(title => /\s|\d/.test(title)), exact = titles.filter(title => !/\s|\d/.test(title));
  for (const [list, flags] of [[loose, 'giu'], [exact, 'gu']] as const)
    if (list.length) masked = masked.replace(new RegExp(`(?<![\\p{L}\\p{N}_])(?:${list.map(escapeRegExp).join('|')})(?![\\p{L}\\p{N}_])`, flags), value => mark('group', value));
  const replace = (names: string[], kind: MaskKind) => {
    const words = splitName(names).filter(word => !ROLE_WORDS.has(word.toLowerCase()) && !ROLE_KEYS.has(nameKey(word)));
    // A common word of 3 letters or fewer (The, It, May) is never masked, except SHORT_NAMES (Max), which is masked when capitalised.
    const plain = words.filter(word => !COMMON_WORDS.has(word.toLowerCase())), common = words.filter(word => COMMON_WORDS.has(word.toLowerCase()) && !neverMasked(word));
    if (plain.length) masked = masked.replace(wordPattern(plain, 'giu'), value => mark(kind, value));
    const capitalised = common.map(word => word.charAt(0).toUpperCase() + word.slice(1).toLowerCase());
    if (capitalised.length) masked = masked.replace(wordPattern(capitalised, 'gu'), value => mark(kind, value));
  };
  replace(asker, 'the person');
  replace(others, 'name');
  // Then every word that is a known name in another script or spelling (Азамат for Azamat, Aybek for Айбек), or a Cyrillic one with
  // a case ending (Азамату). Only a mark the workspace made ([name], [the person]…) is passed over, never other text in brackets
  // ([Азамат] written by someone); the asker's names come first.
  const askerIndex = nameIndex(asker, 'the person'), othersIndex = nameIndex(others, 'name');
  if (askerIndex.size || othersIndex.size)
    masked = masked.replace(/\[(?:name|the person|group|email|code|number)\]|(?<![\p{L}\p{N}_])[\p{L}\p{M}]+(?![\p{L}\p{N}_])(?!['’]t(?![\p{L}\p{N}_]))/gu, word => {
      if (word.startsWith('[')) return word;
      const found = lookUpName(word, askerIndex) ?? lookUpName(word, othersIndex);
      return found ? mark(found.kind, word) : word;
    });
  // A Telegram @username nobody recorded is still someone's: never sent.
  return masked.replace(/(?<![\p{L}\p{N}_@.])@[\p{L}\p{N}_]{3,}/gu, value => mark('name', value));
}
/**
 * A setup or removal step's text as a Co-driver step question sends it (slice 4): the person's own values (ownValues) as whole values,
 * never inside a longer one, an email as [email]; any extension after "ext", which maskText's 4-digit rule misses; then maskForCoDriver
 * with the person's names as [the person]. The masking corpus test (test/masking-corpus.spec.ts) runs it.
 */
export function maskStepText(text: string, own: string[], person: string[], staff: string[], groups: string[]): string {
  const hidden = own.reduce((out, value) => out.replace(new RegExp(`(?<![\\p{L}\\p{N}])${escapeRegExp(value)}(?![\\p{L}\\p{N}])`, 'giu'), value.includes('@') ? '[email]' : '[number]'), text);
  return maskForCoDriver(hidden, person, staff, groups);
}
/** Answers that aren't names, in boxes where a driver types freely. */
const NOT_NAMES = /^(no|none|not|never|nothing|n\/?a|applicable|have|had|has|yes|same|only|first|middle|last|maiden|married|previous(ly)?|former(ly)?|before|other|names?|нет|не|никогда|да|нету|фамилия|имя|отчество|девичья|жок)$/i;
/**
 * Typed as a load recovery's driver when nobody knows the name (S98-N-1): hiding these words would hide them in every question. Only there,
 * where the box is one a manager must fill in: a person's own record can hold any of them as a real name.
 */
const FILLERS = /^(unknown|unnamed|unidentified|someone|somebody|nobody|anyone|another|new|second|third|tb[da]|test|drivers?|owner|operator|truck|dispatcher|company|неизвест(но|ный|ен)|водитель|новый|второй)$/i;
/**
 * The names in what a driver typed as a middle or other name: each part between commas, only when it is 1 to 3 capitalised words and none
 * is an answer like None. Anything else (a sentence) is left out whole, since hiding its ordinary words would hide them everywhere.
 */
export const typedNames = (typed: string): string[] => typed.split(/[,;/\n()]+/).map(part => part.trim().split(/\s+/)).filter(words => words.length <= 3
  && words.every(word => /^\p{Lu}[\p{L}'’-]+$/u.test(word) && !NOT_NAMES.test(word))).flat();
/**
 * Every name the workspace knows and the groups' titles and team names, for masking: staff, dispatchers and supports, their other names
 * and names on accounts, people who asked IT, Safety's drivers in every status, the drivers claims groups are named after, and
 * dispatcher applicants with their American names; legal names on added-by-hand records, corrected details and drivers' applications too.
 * A middle or other name a driver typed freely, or in the title of a Telegram group nobody has
 * confirmed (anyone can choose it), or on a load recovery (section 98), counts only when it reads as a name (typedNames). Telegram usernames people gave are in it. Left
 * out: the name as a file wrote it, which can hold a company's. The one list for IT's uses and Co-driver for claims. A truck owner's name isn't in it:
 * it is often a company's, whose words (Line, Trucking) would hide ordinary ones.
 */
export async function knownNames(db: DataSource): Promise<{ people: string[]; groups: string[] }> {
  const [known]: { people: string[]; typed: string[]; recovery: string[]; usernames: string[]; groups: string[] }[] = await db.query(`SELECT
    coalesce((SELECT array_agg(n) FROM (SELECT "firstName"::text AS n FROM users UNION SELECT "lastName" FROM users UNION SELECT "firstName" FROM dispatch_members
      UNION SELECT "lastName" FROM dispatch_members UNION SELECT name FROM member_other_names UNION SELECT "nameUsed" FROM member_company_accounts WHERE "nameUsed" IS NOT NULL
      UNION SELECT "askerName" FROM help_tickets WHERE "askerName" IS NOT NULL UNION SELECT "askerUsername" FROM help_tickets WHERE "askerUsername" IS NOT NULL
      UNION SELECT "firstName" FROM drivers UNION SELECT "lastName" FROM drivers UNION SELECT "driverName" FROM claim_chats WHERE "confirmedAt" IS NOT NULL
      UNION SELECT "legalFirstName" FROM existing_member_records UNION SELECT "legalLastName" FROM existing_member_records
      UNION SELECT "correctedDetails"->>key FROM dispatch_members, unnest(ARRAY['legalFirstName', 'legalLastName', 'preferredAmericanFirstName', 'preferredAmericanLastName']) AS key
      UNION SELECT fields->>key FROM driver_applications, unnest(ARRAY['legalFirstName', 'legalLastName']) AS key
      UNION SELECT fields->>key FROM dispatcher_applications, unnest(ARRAY['firstName', 'lastName', 'preferredAmericanFirstName', 'preferredAmericanLastName']) AS key) x WHERE n IS NOT NULL), '{}') AS people,
    coalesce((SELECT array_agg(n) FROM (SELECT fields->>key AS n FROM driver_applications, unnest(ARRAY['legalMiddleName', 'otherNames']) AS key
      UNION SELECT "driverName" FROM claim_chats WHERE "confirmedAt" IS NULL) y WHERE n <> ''), '{}') AS typed,
    -- Section 98: drivers typed on load recoveries, and section 104: people whose sign-up waits, a word at a time (a period ends one too) and capitalised, so a long name or one typed in small letters is masked too.
    coalesce((SELECT array_agg(DISTINCT n) FROM (SELECT regexp_split_to_table(initcap(name), '[\\s.]+') AS n FROM load_recovery_drivers WHERE kind <> 'CARRIER'
      UNION SELECT regexp_split_to_table(initcap(name), '[\\s.]+') FROM staff_sign_ups, unnest(ARRAY["firstName", "lastName"]) AS name WHERE name IS NOT NULL) z WHERE n <> ''), '{}') AS recovery,
    coalesce((SELECT array_agg(t) FROM (SELECT telegram::text AS t FROM existing_member_records UNION SELECT "correctedDetails"->>'telegram' FROM dispatch_members
      UNION SELECT fields->>'telegram' FROM dispatcher_applications) u WHERE t <> ''), '{}') AS usernames,
    -- Group titles and team names (the bot's own lines name the team a message came from: "a message in Stage Red").
    coalesce((SELECT array_agg(g) FROM (SELECT title::text AS g FROM telegram_groups WHERE title IS NOT NULL UNION SELECT name FROM teams) t), '{}') AS groups`);
  return { people: [...(known?.people ?? []), ...(known?.typed ?? []).flatMap(typedNames), ...(known?.recovery ?? []).flatMap(typedNames).filter(word => !FILLERS.test(word)),
    // A username only as Telegram allows it (never a phone or a sentence typed there), from @name, name or a t.me link.
    ...(known?.usernames ?? []).flatMap(value => { const name = telegramUsername(value); return name && !/^\d+$/.test(name) && !NOT_NAMES.test(name) ? [name] : []; })], groups: known?.groups ?? [] };
}
/** The workspace adds Check who it is first above steps that unlock, reset or change a sign-in (section 69's rule), never Claude. Not on a checklist step: nobody is asking there, and on a removal the person has left. */
export function needsIdentityCheck(answer: CoDriverAnswer): boolean {
  return [...answer.steps, answer.answer].some(line => /unlock|reset|password|sign[- ]?in|log[- ]?in|2-?step|two-step|verification|recovery|reactivate|restore/i.test(line));
}
/** Patterns: "Ticket 3" or "Tickets 1 and 5" in Claude's words become the real H-numbers it was sent as; a number it wasn't sent stays as written. */
export function realTicketNumbers(text: string, numbered: { number: string }[]): string {
  return text.replace(/\b[Tt]ickets? (\d+(?:(?:,? and |, | or |,? or )\d+)*)\b/g, (whole, list: string) =>
    (list.match(/\d+/g) ?? []).every(n => numbered[Number(n) - 1]) ? list.replace(/\d+/g, n => numbered[Number(n) - 1]!.number) : whole);
}
/**
 * A ticket's words to find similar tickets with, as two full-text queries (any word matches): Cyrillic words for the Russian
 * configuration, Latin ones for the English. Only whole Latin or Cyrillic words of 3 to 40 letters (PostgreSQL skips very long ones), so nothing in a query is
 * to_tsquery syntax; at most 60, the first written first.
 */
export function searchWords(texts: string[]): { russian: string; english: string } {
  const words = [...new Set(texts.join(' ').normalize('NFC').toLowerCase().match(/[\p{Script=Latin}\p{Script=Cyrillic}]{3,}/gu) ?? [])].filter(word => word.length <= 40).slice(0, 60);
  const cyrillic = words.filter(word => /\p{Script=Cyrillic}/u.test(word));
  return { russian: cyrillic.join(' | '), english: words.filter(word => !cyrillic.includes(word)).join(' | ') };
}
/** The answer as plain lines, as the next question sends it back (the chat sends what it showed). */
export function answerAsText(answer: CoDriverAnswer): string {
  const sure = { MOST_LIKELY: 'most likely', POSSIBLE: 'possible', UNLIKELY: 'unlikely' } as const;
  return [answer.answer, ...answer.causes.map(cause => `Might be (${sure[cause.sure]}): ${cause.text}`), ...answer.steps.map((step, i) => `${i + 1}. ${step}`), ...answer.look.map(where => `Look: ${where}`)]
    .filter(Boolean).join('\n');
}

@Injectable()
export class CoDriverService {
  private cleanedOn = '';
  constructor(private readonly db: DataSource, private readonly claude: ClaudeClient, private readonly telegram: TelegramClient) {}
  private allow(user: User) {
    // The emergency administrator has no Co-driver, as for the other work it doesn't exist for.
    if (user.status !== UserStatus.ACTIVE || !ASKERS.includes(user.role) || user.emergency) throw new ForbiddenException();
  }
  private async on() {
    const settings = await coDriverState(this.db);
    if (!settings.on) throw new ConflictException('Co-driver is off.');
    return settings;
  }
  /** Questions this person asked today (US Eastern), not counting ones refused for a limit or stopped before Claude answered. */
  async askedToday(q: Pick<DataSource, 'query'>, userId: string): Promise<number> {
    const [row]: { n: number }[] = await q.query(`SELECT count(*)::integer AS n FROM co_driver_uses WHERE "userId" = $1 AND kind = 'IT'
      AND "createdAt" >= (date_trunc('day', now() AT TIME ZONE 'America/New_York') AT TIME ZONE 'America/New_York') AND outcome IS DISTINCT FROM 'LIMIT' AND outcome IS DISTINCT FROM 'STOPPED'`, [userId]);
    return row?.n ?? 0;
  }

  /** What the panel shows before a question: on, connected, today's and the month's use, and the ticket chip. Reads nothing for Claude. */
  async state(user: User, query: CoDriverStateQuery = {}) {
    const { ticketId } = query;
    this.allow(user);
    const settings = await this.on();
    const [month]: { used: number }[] = await this.db.query(`SELECT COALESCE((SELECT "coDriver" FROM claude_usage WHERE month = date_trunc('month', now() AT TIME ZONE 'America/New_York')::date), 0) AS used`);
    let ticket = null;
    if (ticketId) {
      const [row] = await this.db.query(`SELECT id, number, kind, status, version, ${ANSWERS_ARE_NOTES_SQL} AS notes,
        EXISTS (SELECT 1 FROM help_messages m WHERE m."ticketId" = help_tickets.id AND m.author = 'ASKER' AND m.text IS NOT NULL AND m.hidden IS NULL AND NOT m.deleted) AS asked
        FROM help_tickets WHERE id = $1 AND status <> 'ASKING'`, [ticketId]);
      // Section 81 slice 2: its kind too, for Save as a guide.
      if (row) ticket = { id: row.id, number: ticketNumber(row.number), kind: row.kind as string | null, about: row.kind ? KIND_LABEL[row.kind as HelpKind] : null, closed: row.status === 'DONE' || row.status === 'CLOSED', version: row.version,
        // Section 81 slice 5: whether Draft a reply can work here (open, messaged, and they wrote something), as co-driver/reply decides.
        replyable: !(row.status === 'DONE' || row.status === 'CLOSED') && !row.notes && !!row.asked,
        // Slice 3: the ticket's screenshots to tick, only while Screenshots is on (none is read until a question goes with it).
        screenshots: settings.images ? (await this.screenshots(row.id)).map(shot => ({ id: shot.id, at: shot.at, offered: shot.offered,
          why: shot.offered ? null : shot.hidden ? 'HIDDEN' : 'TOO_LARGE' })) : [] };
    }
    // Slice 4: the setup or removal checklist on the page, its steps to pick from; the Help list, how many requests it would read.
    const kind = query.setupId ? 'SETUP' as const : query.removalId ? 'REMOVAL' as const : null;
    const loaded = kind ? await this.loadStep(kind, (query.setupId ?? query.removalId)!) : null;
    // Section 81 slice 2: a restore step and a removal's email choice, so Save as a guide never keeps a restore answer as the new-account guide, and picks the page's choice.
    const step = loaded && { kind: loaded.kind, id: loaded.id, title: loaded.kind === 'SETUP' ? 'Setup' : 'Removal', version: loaded.version, closed: loaded.closed, emailAction: loaded.emailAction,
      steps: loaded.tasks.map(task => ({ key: task.key, label: STEP_LABEL.get(`${loaded.kind}:${task.key}`)?.replace(/^(Setup|Removal) · /, '') ?? task.key, status: task.status, restore: loaded.restoreKeys.includes(task.key) })) };
    const helpList = query.helpList ? { requests: await this.recentCount() } : null;
    return { connected: this.claude.connected, usedToday: await this.askedToday(this.db, user.id), daily: settings.daily, monthFull: month.used >= settings.limit, monthLimit: settings.limit, images: settings.images,
      perConversation: CO_DRIVER_PER_CONVERSATION, canSettings: user.role === Role.SYSTEM_ADMIN, ticket, step, helpList,
      // Section 81 slice 3: Ask again, more carefully only while Thinking is Quick (at Careful it would ask the same way again).
      // Section 81 slice 5: Draft a reply only while Reply drafts is on.
      can: { ...CO_DRIVER_CAN, careful: settings.effort === 'LOW', drafts: settings.replies } };
  }

  /** Slice 4: a setup or removal checklist with its steps in the checklist's order; null when there is none. */
  private async loadStep(kind: 'SETUP' | 'REMOVAL', id: string) {
    // A returning person's restore steps (restoreKeys) read as the page words them; a removal also knows its setup's profile.
    const [request]: { id: string; version: number; profile: Record<string, unknown>; memberId: string | null; emailAction: string | null; closed: boolean; restoreKeys: string[];
      extension: string | null; setupProfile: Record<string, unknown> | null }[] = kind === 'SETUP'
      ? await this.db.query(`SELECT id, version, profile, "memberId", NULL AS "emailAction", ("completedAt" IS NOT NULL OR "cancelledAt" IS NOT NULL) AS closed, "restoreKeys",
          "ringCentralExtension" AS extension, NULL AS "setupProfile" FROM it_onboarding_requests WHERE id = $1`, [id])
      : await this.db.query(`SELECT r.id, r.version, r.profile, r."memberId", r."emailAction", (r."completedAt" IS NOT NULL OR r."cancelledAt" IS NOT NULL) AS closed, '{}'::text[] AS "restoreKeys",
          s."ringCentralExtension" AS extension, s.profile AS "setupProfile" FROM it_removal_requests r LEFT JOIN it_onboarding_requests s ON s.id = r."setupRequestId" WHERE r.id = $1`, [id]);
    if (!request) return null;
    const rows: { key: string; status: string; notes: string }[] = await this.db.query(`SELECT key, status, notes FROM ${kind === 'SETUP' ? 'it_onboarding_tasks' : 'it_removal_tasks'} WHERE "requestId" = $1`, [id]);
    const order = (kind === 'SETUP' ? IT_CHECKLIST : REMOVAL_CHECKLIST).map(step => step.key);
    return { kind, ...request, tasks: rows.filter(row => order.includes(row.key)).sort((a, b) => order.indexOf(a.key) - order.indexOf(b.key)) };
  }
  /**
   * Slice 5's drafts: the names and own values of the person a setup or removal is for, to be masked like a step question's notes;
   * null when there is no such checklist.
   */
  async personOf(kind: 'SETUP' | 'REMOVAL', id: string): Promise<{ names: string[]; own: string[] } | null> {
    const step = await this.loadStep(kind, id);
    if (!step) return null;
    return { names: await this.personNames([step.profile, step.setupProfile], step.memberId), own: ownValues(step.extension, [step.profile, step.setupProfile]) };
  }
  /** Help requests of the last 7 days that patterns would read (at most 60). */
  private async recentCount(): Promise<number> {
    const [row]: { n: number }[] = await this.db.query(`SELECT count(*)::integer AS n FROM help_tickets WHERE status <> 'ASKING' AND "createdAt" > now() - make_interval(days => ${PATTERN_DAYS})`);
    return Math.min(row?.n ?? 0, PATTERN_MAX);
  }
  /**
   * The names of the person a checklist is for, never sent: every name on its profile (legal, American, display, as written),
   * and their dispatcher record's names, other names and names used on accounts.
   */
  private async personNames(profiles: (Record<string, unknown> | null)[], memberId: string | null): Promise<string[]> {
    // A person's names only: not the MC's, the team's, a company's or a manager's (mcName, teamName…), which would garble the text.
    const fromProfile = profiles.flatMap(profile => Object.entries(profile ?? {}).flatMap(([key, value]) => /name/i.test(key) && !/^(mc|team|company|group|manager|forward|handOver)/i.test(key) && typeof value === 'string' ? [value] : []));
    if (!memberId) return fromProfile;
    const [row]: { names: (string | null)[] }[] = await this.db.query(`SELECT ARRAY[d."firstName", d."lastName"]::text[]
      || coalesce((SELECT array_agg(o.name::text) FROM member_other_names o WHERE o."memberId" = d.id), '{}')
      || coalesce((SELECT array_agg(c."nameUsed"::text) FROM member_company_accounts c WHERE c."memberId" = d.id AND c."nameUsed" IS NOT NULL), '{}')
      -- Legal names and the name as it was written on an added-by-hand record.
      || coalesce((SELECT ARRAY[e."legalFirstName", e."legalLastName", e."sourceName"]::text[] FROM existing_member_records e WHERE e."memberId" = d.id), '{}') AS names
      FROM dispatch_members d WHERE d.id = $1`, [memberId]);
    return [...fromProfile, ...(row?.names ?? []).filter((name): name is string => !!name)];
  }
  /** The checked guide for one step and choice, if any (section 68). */
  private async stepGuide(kind: 'SETUP' | 'REMOVAL', stepKey: string, choice: string) {
    const [row]: { body: string }[] = await this.db.query(`SELECT body FROM it_guides WHERE checklist = $1 AND "stepKey" = $2 AND choice = $3 AND "checkedAt" IS NOT NULL`, [kind, stepKey, choice]);
    return row?.body ?? null;
  }

  /**
   * Every name the workspace knows, for masking (staff, dispatchers and supports, their other names and names on accounts, the people
   * who asked IT before), the Telegram groups' titles, and the asker's own names on each ticket involved.
   */
  private async names(ticketIds: string[]) {
    const known = await knownNames(this.db);
    // The asker's names: as Telegram gave them, their record's, other names (an American name, a name at another MC) and names used on accounts.
    const people: { id: string; names: (string | null)[] }[] = ticketIds.length ? await this.db.query(`SELECT h.id, ARRAY[h."askerName", h."askerUsername", u."firstName", u."lastName", d."firstName", d."lastName"]::text[]
      || coalesce((SELECT array_agg(o.name::text) FROM member_other_names o WHERE o."memberId" = d.id), '{}')
      || coalesce((SELECT array_agg(c."nameUsed"::text) FROM member_company_accounts c WHERE c."memberId" = d.id AND c."nameUsed" IS NOT NULL), '{}') AS names
      FROM help_tickets h LEFT JOIN users u ON u.id = h."askerUserId" LEFT JOIN dispatch_members d ON d.id = h."askerMemberId" WHERE h.id = ANY($1)`, [ticketIds]) : [];
    return { staff: known?.people ?? [], groups: known?.groups ?? [], askers: new Map(people.map(row => [row.id, row.names.filter((name): name is string => !!name)])) };
  }

  /**
   * Slice 3: the ticket's screenshots (JPEGs; a PDF is never sent), oldest first. Not offered: one in a message hidden as a password,
   * one sent within 10 minutes after any hidden message on the ticket (it may show the password), or one too large for Claude.
   * A message Keeping records deleted is left out.
   */
  private async screenshots(ticketId: string) {
    const rows: { id: string; fileId: string; messageId: string; at: Date; byteSize: number | null; hidden: boolean }[] = await this.db.query(`SELECT f.id, f."fileId", f."messageId", m."createdAt" AS at, f."byteSize",
      (m.hidden IS NOT NULL OR EXISTS (SELECT 1 FROM help_messages p WHERE p."ticketId" = m."ticketId" AND p.hidden IS NOT NULL AND p."createdAt" <= m."createdAt"
        AND p."createdAt" > m."createdAt" - make_interval(mins => ${NEXT_TO_HIDDEN_MINUTES}))) AS hidden
      FROM help_files f JOIN help_messages m ON m.id = f."messageId" JOIN help_tickets h ON h.id = f."ticketId" AND h.status <> 'ASKING'
      WHERE f."ticketId" = $1 AND f."contentType" = 'image/jpeg' AND NOT m.deleted ORDER BY m."createdAt", f.id`, [ticketId]);
    return rows.map(row => ({ ...row, offered: !row.hidden && !(row.byteSize && row.byteSize > SCREENSHOT_MAX_BYTES) }));
  }

  /** Account states for the person who asked: the words IT already sees, never an address, number or extension. */
  private async accounts(ticket: { askerUserId: string | null; askerMemberId: string | null }): Promise<string | null> {
    let emails: string[] = [];
    const parts: string[] = [];
    if (ticket.askerMemberId) {
      const companies: { email: string | null; number: string | null }[] = await this.db.query(`SELECT "companyEmail" AS email, "ringCentralNumber" AS number FROM member_company_accounts
        WHERE "memberId" = $1 AND status <> 'CLOSED'`, [ticket.askerMemberId]);
      emails = companies.flatMap(row => row.email ? [row.email.toLowerCase()] : []);
      const seats: { provider: string; status: string }[] = await this.db.query(`SELECT a.provider, s.status FROM member_load_board_seats s JOIN load_board_accounts a ON a.id = s."accountId"
        WHERE s."memberId" = $1 AND s.status IN ('ACTIVE','SUSPENDED') ORDER BY a.provider`, [ticket.askerMemberId]);
      parts.push(`RingCentral ${companies.some(row => row.number) ? 'Assigned' : 'None'}`);
      parts.push(seats.length ? `Load board seat Yes (${seats.map(seat => `${seat.provider === 'DAT' ? 'DAT' : 'Truckstop'}${seat.status === 'SUSPENDED' ? ', suspended' : ''}`).join(', ')})` : 'Load board seat No');
    } else if (ticket.askerUserId) {
      const [staff]: { email: string }[] = await this.db.query(`SELECT email FROM users WHERE id = $1`, [ticket.askerUserId]);
      if (staff) emails = [staff.email.toLowerCase()];
    } else return null;
    const [read]: { any: boolean }[] = await this.db.query(`SELECT EXISTS (SELECT 1 FROM google_directory_users) AS any`);
    if (!emails.length) parts.unshift('Google: no company email recorded');
    else if (!read?.any) parts.unshift('Google: not checked here');
    else {
      const found: { suspended: boolean; archived: boolean; twoStepOn: boolean | null; lastLoginAt: Date | null; readAt: Date }[] = await this.db.query(`SELECT suspended, archived, "twoStepOn", "lastLoginAt", "readAt"
        FROM google_directory_users WHERE lower("primaryEmail") = ANY($1::text[]) OR aliases::text[] && $1::text[] ORDER BY "readAt" DESC, "googleId"`, [emails]);
      // Section 81 slice 4 (part 7, approved Dec 17): 2-step and the last sign-in of the account the state is from, as a state and a
      // time, and when the read was taken. Never the address. Left out until a read after this slice has stored them.
      const shown = found.find(row => !row.suspended && !row.archived) ?? found.find(row => row.archived) ?? found[0];
      // A last sign-in time is sent whenever the read has one; "never signed in" only from a read after slice 4 (2-step known).
      const facts = !shown ? [] : [...(shown.twoStepOn === null ? [] : [`2-step ${shown.twoStepOn ? 'on' : 'off'}`]),
        ...(shown.lastLoginAt ? [`last sign-in ${eastern(shown.lastLoginAt, true)}`] : shown.twoStepOn !== null ? ['never signed in'] : [])];
      parts.unshift(`Google ${!found.length ? 'Not found' : found.some(row => !row.suspended && !row.archived) ? 'Active' : found.some(row => row.archived) ? 'Archived' : 'Suspended'}${facts.map(fact => ` · ${fact}`).join('')}${facts.length ? ` (read ${eastern(shown!.readAt, true)})` : ''}`);
    }
    return `Accounts of the person who asked: ${parts.join(' · ')}`;
  }

  /**
   * Up to 5 closed tickets of the same kind from the last 90 days, most like this one first: PostgreSQL full-text rank of each ticket's
   * words (its messages but the bot's, read as Russian and as English, since tickets mix languages) against this ticket's words, then
   * the most recently closed. With no words to compare, the most recently closed, as before. Nothing here is sent: only what gather masks.
   */
  private async similarTickets(ticketId: string, kind: string, texts: string[]) {
    const words = searchWords(texts);
    const ranked = words.russian || words.english;
    const rows: { id: string; closedAt: Date; closedHow: string | null; number: number; first: string | null; last: string | null }[] = await this.db.query(`SELECT h.id, h."closedAt", h."closedHow", h.number,
      (SELECT m.text FROM help_messages m WHERE m."ticketId" = h.id AND m.author IN ('ASKER','OTHER') AND m.text IS NOT NULL AND NOT m.deleted ORDER BY m."createdAt" LIMIT 1) AS first,
      (SELECT m.text FROM help_messages m WHERE m."ticketId" = h.id AND m.author IN ('IT','NOTE') AND m.text IS NOT NULL AND NOT m.deleted ORDER BY m."createdAt" DESC LIMIT 1) AS last
      FROM help_tickets h ${ranked ? `CROSS JOIN LATERAL (SELECT left(coalesce(string_agg(m.text, ' ' ORDER BY m."createdAt"), ''), ${RANK_CHARS}) AS body FROM help_messages m
        WHERE m."ticketId" = h.id AND m.author <> 'BOT' AND m.text IS NOT NULL AND m.hidden IS NULL AND NOT m.deleted) b` : ''}
      WHERE h.kind = $1 AND h.id <> $2 AND h.status IN ('DONE','CLOSED') AND h."closedAt" > now() - make_interval(days => ${SIMILAR_DAYS})
      ORDER BY ${ranked ? `ts_rank(to_tsvector('russian', b.body) || to_tsvector('english', b.body), to_tsquery('russian', $3) || to_tsquery('english', $4)) DESC, ` : ''}h."closedAt" DESC
      LIMIT ${SIMILAR_MAX}`, ranked ? [kind, ticketId, words.russian, words.english] : [kind, ticketId]);
    return rows;
  }

  /** Checked IT guides that match the ticket's kind or the question's words (never an unchecked one). */
  private async guides(kind: string | null, question: string) {
    // Section 81 slice 2: on a ticket, the checked guide for its kind of request goes first; the question's words bring up to 2 more.
    const help: { body: string }[] = kind ? await this.db.query(`SELECT body FROM it_guides WHERE checklist = 'HELP' AND "stepKey" = $1 AND choice = '' AND "checkedAt" IS NOT NULL`, [kind]) : [];
    const first = help.map(row => ({ label: `Help requests · ${KIND_LABEL[kind as HelpKind] ?? kind}`, body: row.body.slice(0, 1500) }));
    const keys = new Set([...(kind ? GUIDE_STEPS[kind] ?? [] : []), ...GUIDE_WORDS.flatMap(([words, steps]) => words.test(question) ? steps : [])]);
    if (!keys.size) return first;
    // Checklist steps only: a kind of request shares some keys with steps (RINGCENTRAL), and is read above.
    const rows: { checklist: string; stepKey: string; choice: string; body: string }[] = await this.db.query(`SELECT checklist, "stepKey", choice, body FROM it_guides
      WHERE "checkedAt" IS NOT NULL AND checklist <> 'HELP' AND "stepKey" = ANY($1::varchar[]) ORDER BY array_position($1::varchar[], "stepKey"::varchar), checklist DESC, choice LIMIT ${GUIDES_MAX - first.length}`, [[...keys]]);
    return [...first, ...rows.map(row => ({ label: `${STEP_LABEL.get(`${row.checklist}:${row.stepKey}`) ?? row.stepKey}${row.choice ? ` (${row.choice.toLowerCase()})` : ''}`, body: row.body.slice(0, 1500) }))];
  }

  /** Gathers and masks what this question sends: the ticket (if read), account states, checked guides, similar closed tickets. */
  private async gather(dto: CoDriverAskDto, now: Date, ticked = new Map<string, number>()): Promise<Gathered> {
    if (dto.helpList) return this.gatherPatterns(now);
    if (dto.setupId || dto.removalId) return this.gatherStep(dto);
    const lines: string[] = [], read: string[] = ['your question'];
    let similar: Similar[] = [];
    if (!dto.ticketId) {
      const { staff, groups } = await this.names([]);
      const guides = await this.guides(null, dto.question);
      for (const guide of guides) lines.push(`Our checked guide “${guide.label}”: ${maskForCoDriver(guide.body, [], staff, groups)}`);
      if (guides.length) read.push(`${guides.length} guide${guides.length === 1 ? '' : 's'}`);
      return { page: 'NONE', ticketId: null, version: null, parts: { head: () => [], items: [], tail: lines }, similar, read, known: { staff, groups, asker: [] } };
    }
    const [ticket] = await this.db.query(`SELECT id, number, kind, status, urgent, "chatKind", "createdAt", "closedAt", version, "askerUserId", "askerMemberId"
      FROM help_tickets WHERE id = $1 AND status <> 'ASKING'`, [dto.ticketId]);
    if (!ticket) throw new NotFoundException();
    const messages: { author: string; text: string | null; createdAt: Date; files: string[] }[] = await this.db.query(`SELECT m.author, m.text, m."createdAt",
      coalesce((SELECT array_agg(f.id::text ORDER BY f.id) FROM help_files f WHERE f."messageId" = m.id), '{}') AS files
      FROM help_messages m WHERE m."ticketId" = $1 AND m.hidden IS NULL AND NOT m.deleted ORDER BY m."createdAt"`, [ticket.id]);
    const found = ticket.kind ? await this.similarTickets(ticket.id, ticket.kind, messages.flatMap(message => message.author === 'BOT' || !message.text ? [] : [message.text])) : [];
    const { staff, groups, askers } = await this.names([ticket.id, ...found.map(row => row.id)]);
    const mine = askers.get(ticket.id) ?? [];
    const closed = ticket.status === 'DONE' || ticket.status === 'CLOSED';
    lines.push(`Ticket about: ${ticket.kind ? KIND_LABEL[ticket.kind as HelpKind] : 'not sorted yet'} · open ${openFor(ticket.createdAt, closed && ticket.closedAt ? ticket.closedAt : now)} · ${ticket.urgent ? 'urgent' : 'not urgent'}${closed ? ' · closed' : ''}`);
    lines.push(`Group: ${GROUP[ticket.chatKind] ?? 'unknown'}`);
    const head = lines.splice(0), items: string[] = [];
    // A message hidden as a password or code is never sent, nor anything next to it (its text is gone already).
    for (const message of messages) {
      const words = message.text ? maskForCoDriver(message.text, mine, staff, groups) : '';
      // A ticked screenshot is named where it was sent ([screenshot 1]), the picture itself going before the words; others aren't sent.
      const sentHere = message.files.flatMap(id => ticked.has(id) ? [`[screenshot ${ticked.get(id)}]`] : []), rest = message.files.length - sentHere.length;
      const files = [...sentHere, ...(rest ? [`[${rest === 1 ? 'a screenshot or PDF' : `${rest} screenshots or PDFs`}, not sent]`] : [])].join(' ');
      if (words || files) items.push(`${AUTHOR[message.author] ?? 'Someone'} (${eastern(message.createdAt)}): ${[words, files].filter(Boolean).join(' ')}`);
    }
    const accounts = await this.accounts(ticket);
    if (accounts) { lines.push(accounts); read.push('account states'); }
    const guides = await this.guides(ticket.kind, dto.question);
    for (const guide of guides) lines.push(`Our checked guide “${guide.label}”: ${maskForCoDriver(guide.body, mine, staff, groups)}`);
    if (guides.length) read.push(`${guides.length} guide${guides.length === 1 ? '' : 's'}`);
    const others = [...staff, ...mine]; // One list for every ticket: its spelling keys are worked out once.
    similar = found.map((row, i) => {
      const own = askers.get(row.id) ?? [];
      return { letter: String.fromCharCode(65 + i), id: row.id, number: ticketNumber(row.number), closedAt: row.closedAt,
        first: maskForCoDriver((row.first ?? '').slice(0, 300), own, others, groups), closed: `${CLOSED_HOW[row.closedHow ?? ''] ?? 'Closed'}${row.last ? `: ${maskForCoDriver(row.last.slice(0, 300), own, others, groups)}` : ''}` };
    });
    if (similar.length) {
      lines.push('Similar closed tickets:', ...similar.map(row => `${row.letter} (${day(row.closedAt)}): ${row.first || '(no text)'} · IT closed it: ${row.closed}`));
      read.push(`${similar.length} similar ticket${similar.length === 1 ? '' : 's'}`);
    }
    read.unshift('the ticket');
    return { page: 'TICKET', ticketId: ticket.id, version: ticket.version, parts: { head: () => head, items, tail: lines }, similar, read, known: { staff, groups, asker: mine } };
  }

  /**
   * Slice 4: a checklist step. Sent: which checklist, the step and what it asks, its status, the manager's choice for it, IT's notes
   * on it (masked, the person's names too), the other steps' statuses, the checked guide, and the other open IT tasks as kinds
   * and steps with counts. Never the person being set up or removed, their accounts, or anything else from their profile.
   */
  private async gatherStep(dto: CoDriverAskDto): Promise<Gathered> {
    const kind = dto.setupId ? 'SETUP' as const : 'REMOVAL' as const, id = (dto.setupId ?? dto.removalId)!;
    const step = await this.loadStep(kind, id);
    if (!step) throw new NotFoundException();
    const task = step.tasks.find(item => item.key === dto.stepKey);
    if (!task) throw new BadRequestException('That step isn’t on this checklist. Nothing was sent.');
    const { staff, groups } = await this.names([]);
    const person = await this.personNames([step.profile, step.setupProfile], step.memberId);
    const own = ownValues(step.extension, [step.profile, step.setupProfile]);
    const mask = (text: string) => maskStepText(text, own, person, staff, groups);
    const template = (kind === 'SETUP' ? IT_CHECKLIST : REMOVAL_CHECKLIST).find(item => item.key === task.key)!;
    // A restore step brings an old account back: worded as on the page, and no new-account guide goes with it.
    const restoring = step.restoreKeys.includes(task.key);
    const notClosed = ((step.profile as { returning?: { notClosed?: string[] } }).returning?.notClosed) ?? [];
    const unclosed = task.key in RESTORE_UNCLOSED && notClosed.includes(task.key === 'GOOGLE_WORKSPACE' ? 'EMAIL' : 'RINGCENTRAL');
    const description = restoring ? (unclosed ? RESTORE_UNCLOSED[task.key] : RESTORE_TASKS[task.key]) ?? template.description : template.description;
    const choice = kind === 'REMOVAL' && task.key === 'GOOGLE_WORKSPACE' ? step.emailAction ?? '' : '';
    const choiceWords = choice ? guideSteps().find(item => item.checklist === 'REMOVAL' && item.stepKey === task.key && item.choice === choice)?.choiceLabel ?? null : null;
    const label = (key: string) => STEP_LABEL.get(`${kind}:${key}`)?.replace(/^(Setup|Removal) · /, '') ?? key;
    const lines = [`Checklist: ${kind === 'SETUP' ? 'Setup (the accounts of someone starting)' : 'Removal (the accounts of someone who left)'}${step.closed ? ' · finished' : ''}`,
      `Step: ${template.label}${restoring ? ' (bringing back their old account)' : ''}: ${description}`, `Status: ${STATUS_WORDS[task.status] ?? task.status}`];
    if (choiceWords) lines.push(`The manager's choice for it: ${choiceWords}`);
    if (task.notes.trim()) lines.push(`IT's notes on this step: ${mask(task.notes.slice(0, 1000))}`);
    const others = step.tasks.filter(item => item.key !== task.key);
    if (others.length) lines.push(`The checklist's other steps: ${others.map(item => `${label(item.key)} (${STATUS_WORDS[item.status] ?? item.status})`).join(', ')}`);
    // Other open IT tasks, as kinds and steps with counts: a removal still holding an extension explains a full range, say.
    const open: { checklist: string; key: string; n: number; blocked: number }[] = await this.db.query(`SELECT * FROM (
      SELECT 'SETUP' AS checklist, t.key, count(*)::integer AS n, count(*) FILTER (WHERE t.status = 'BLOCKED')::integer AS blocked FROM it_onboarding_tasks t
        JOIN it_onboarding_requests r ON r.id = t."requestId" WHERE r."completedAt" IS NULL AND r."cancelledAt" IS NULL AND r.id <> $1 AND t.status IN ('PENDING','IN_PROGRESS','BLOCKED') GROUP BY t.key
      UNION ALL SELECT 'REMOVAL', t.key, count(*)::integer, count(*) FILTER (WHERE t.status = 'BLOCKED')::integer FROM it_removal_tasks t
        JOIN it_removal_requests r ON r.id = t."requestId" WHERE r."completedAt" IS NULL AND r."cancelledAt" IS NULL AND r.id <> $1 AND t.status IN ('PENDING','IN_PROGRESS','BLOCKED') GROUP BY t.key) x
      ORDER BY blocked DESC, n DESC LIMIT ${OPEN_KINDS_MAX}`, [id]);
    if (open.length) lines.push(`Other open IT tasks (kinds only): ${open.map(row => `${row.checklist === 'SETUP' ? 'Setup' : 'Removal'} · ${STEP_LABEL.get(`${row.checklist}:${row.key}`)?.replace(/^(Setup|Removal) · /, '') ?? row.key} ${row.n} open${row.blocked ? ` (${row.blocked} blocked)` : ''}`).join('; ')}`);
    const read = ['the step', ...(open.length ? ['other open tasks as kinds'] : [])];
    const guide = restoring ? null : await this.stepGuide(kind, task.key, choice);
    if (guide) lines.push(`Our checked guide “${label(task.key)}${choiceWords ? ` (${choiceWords.toLowerCase()})` : ''}”: ${mask(guide.slice(0, 1500))}`);
    // Never another guide for this same step (the email step's other choices included), nor a new-account guide on a restore step.
    const thisStep = STEP_LABEL.get(`${kind}:${task.key}`) ?? '';
    const more = (await this.guides(null, dto.question)).filter(item => item.label !== thisStep && !item.label.startsWith(`${thisStep} (`) && !(restoring && item.label.startsWith('Setup · ')));
    for (const item of more.slice(0, GUIDES_MAX - (guide ? 1 : 0))) lines.push(`Our checked guide “${item.label}”: ${mask(item.body)}`);
    const guideCount = (guide ? 1 : 0) + Math.min(more.length, GUIDES_MAX - (guide ? 1 : 0));
    if (guideCount) read.push(`${guideCount} guide${guideCount === 1 ? '' : 's'}`);
    return { page: 'STEP', ticketId: null, setupId: dto.setupId, removalId: dto.removalId, stepKey: task.key, version: step.version, parts: { head: () => lines, items: [], tail: [] }, similar: [], read,
      known: { staff, groups, asker: person } };
  }
  /**
   * Slice 4: patterns. Up to 60 help requests of the last 7 days, newest first, as Ticket 1, 2…: what each is about, the kind of
   * group, when, closed or not, and its first line (masked; each asker's own names too). Never a name, a username or a group title.
   */
  private async gatherPatterns(now: Date): Promise<Gathered> {
    const rows: { id: string; number: number; kind: string | null; chatKind: string; createdAt: Date; status: string; first: string | null }[] = await this.db.query(`SELECT h.id, h.number, h.kind,
      h."chatKind", h."createdAt", h.status, (SELECT m.text FROM help_messages m WHERE m."ticketId" = h.id AND m.author IN ('ASKER','OTHER') AND m.text IS NOT NULL
        AND m.hidden IS NULL AND NOT m.deleted ORDER BY m."createdAt" LIMIT 1) AS first
      FROM help_tickets h WHERE h.status <> 'ASKING' AND h."createdAt" > now() - make_interval(days => ${PATTERN_DAYS}) ORDER BY h."createdAt" DESC LIMIT ${PATTERN_MAX}`);
    if (!rows.length) throw new ConflictException('There were no help requests in the last 7 days, so there are no patterns to find. Nothing was sent.');
    const { staff, groups, askers } = await this.names(rows.map(row => row.id));
    const items = rows.map((row, i) => `Ticket ${i + 1}: ${row.kind ? KIND_LABEL[row.kind as HelpKind] : 'not sorted yet'} · ${GROUP[row.chatKind] ?? 'unknown'} · ${eastern(row.createdAt, true)}${row.status === 'DONE' || row.status === 'CLOSED' ? ' · closed' : ''}: ${maskForCoDriver((row.first ?? '').slice(0, 200), askers.get(row.id) ?? [], staff, groups) || '(no text)'}`);
    // Over the budget, the oldest requests are left out (the last ones listed); the first line says how many are sent.
    return { page: 'HELP_LIST', ticketId: null, version: null, similar: [], read: [], numbered: rows.map(row => ({ id: row.id, number: ticketNumber(row.number) })), known: { staff, groups, asker: [] },
      parts: { head: kept => [`Help requests of the last ${PATTERN_DAYS} days, newest first (${kept}; now is ${eastern(now, true)} US Eastern):`], items, oldestLast: true,
        itemsLeftOut: n => `[${n} older request${n === 1 ? '' : 's'} left out]`, tail: [] } };
  }

  /**
   * Slice 3: the screenshots for this question, in the ticket's order, then the pasted one: each a JPEG with its metadata stripped.
   * checkPictures refuses first, before the rate limit: Screenshots off, a ticked one with no ticket, a pasted picture that isn't a
   * clean JPEG up to 2.5 MB after the browser re-encoded it. Then a ticked one not offered (or not on this ticket). Each fetch from
   * Telegram counts as opening the file (60 per 15 minutes).
   */
  private checkPictures(dto: CoDriverAskDto, on: boolean): Buffer | null {
    if (!dto.screenshots?.length && !dto.pasted) return null;
    if (!on) throw new BadRequestException(PICTURE_REFUSED);
    if (dto.screenshots?.length && !dto.ticketId) throw new BadRequestException('A ticket’s screenshot goes only with a question about that ticket. Nothing was sent.');
    if (!dto.pasted) return null;
    const body = Buffer.from(dto.pasted, 'base64');
    if (body.length < 100 || body.length > PASTED_MAX_BYTES) throw new BadRequestException(PICTURE_REFUSED);
    try { return cleanJpeg(body); } catch { throw new BadRequestException(PICTURE_REFUSED); }
  }
  private async pictures(user: User, dto: CoDriverAskDto, pasted: Buffer | null): Promise<{ id: string | null; at: Date | null; jpeg: Buffer }[]> {
    const ids = [...new Set(dto.screenshots ?? [])];
    const offered = ids.length ? await this.screenshots(dto.ticketId!) : [];
    const chosen = offered.filter(shot => ids.includes(shot.id));
    if (chosen.length !== ids.length || chosen.some(shot => !shot.offered))
      throw new BadRequestException('That screenshot can’t be sent: it was removed, or it is next to a message hidden as a password. Nothing was sent.');
    const shots: { id: string | null; at: Date | null; jpeg: Buffer }[] = [];
    for (const shot of chosen) {
      await onboardingLimit(this.db, 'help-file:' + user.id, 60, 900);
      const body = await this.telegram.downloadFile(shot.fileId, SCREENSHOT_MAX_BYTES).catch((error: unknown) => {
        // Too large never works on a retry: said as such, not as Telegram being down.
        throw error instanceof TelegramError && error.code === 'TOO_LARGE' ? new BadRequestException('That screenshot is too large to send. Untick it; nothing was sent.')
          : new ServiceUnavailableException('Telegram didn’t send the screenshot. Try again; nothing was sent.');
      });
      let jpeg: Buffer;
      try { jpeg = cleanJpeg(body); } catch { throw new BadRequestException('That screenshot isn’t a readable picture, so it can’t be sent. Untick it; nothing was sent.'); }
      if (jpeg.length > SCREENSHOT_MAX_BYTES) throw new BadRequestException('That screenshot is too large to send. Untick it; nothing was sent.');
      shots.push({ id: shot.id, at: shot.at, jpeg });
    }
    if (pasted) shots.push({ id: null, at: null, jpeg: pasted });
    return shots;
  }

  /**
   * One question. Refusals come first and send nothing: off, not connected, the conversation full, a password, the person's daily
   * limit, the month's limit, too many at once. Then Claude, with Stop: a question stopped before Claude answered gives its use back.
   */
  /** onEvent (a streamed question) answers whether the line reached the asker, so a part counts as shown only when it did. */
  async ask(user: User, dto: CoDriverAskDto, signal?: AbortSignal, onEvent?: (event: CoDriverEvent) => boolean) {
    this.allow(user);
    const settings = await this.on();
    if (!this.claude.connected) throw new ServiceUnavailableException('Claude isn’t connected, so Co-driver can’t answer.');
    if (dto.history.length >= CO_DRIVER_PER_CONVERSATION) throw new BadRequestException('Start a new conversation to ask more.');
    // Slice 4: one page at a time (a ticket, a checklist step or the Help list), and a step with its checklist.
    if ([dto.ticketId, dto.setupId, dto.removalId, dto.helpList || undefined].filter(Boolean).length > 1) throw new BadRequestException('Co-driver reads one page at a time. Nothing was sent.');
    if (!!(dto.setupId || dto.removalId) !== !!dto.stepKey) throw new BadRequestException('Pick the step to read. Nothing was sent.');
    if (dto.helpList && dto.pasted) throw new BadRequestException('A picture can’t go with patterns: ask about it on its own. Nothing was sent.');
    // The earlier turns are checked too: what the page sends back is never trusted to be clean.
    if (secretIn(dto.question) || dto.history.some(turn => secretIn(turn.question) || secretIn(turn.answer) === 'PASSWORD')) throw new BadRequestException('This looks like a password. Remove it first; nothing was sent.');
    const pasted = this.checkPictures(dto, settings.images);
    await onboardingLimit(this.db, 'co-driver:' + user.id, 20, 900).catch((error: unknown) => {
      throw error instanceof HttpException && error.getStatus() === 429 ? new HttpException('Too many questions at once. Wait a few minutes.', 429) : error;
    });
    await this.cleanUp();
    // Slice 3: the screenshots are fetched and cleaned before anything counts, so one that fails costs nothing.
    const shots = await this.pictures(user, dto, pasted);
    const ticked = new Map(shots.flatMap((shot, i) => shot.id ? [[shot.id, i + 1] as const] : []));
    const now = new Date();
    const gathered = await this.gather(dto, now, ticked);
    const { staff, groups, asker } = gathered.known;
    const turns = dto.history.map((turn, i) => [`Earlier question ${i + 1}: ${maskForCoDriver(turn.question, asker, staff, groups)}`, `Your earlier answer ${i + 1}: ${maskForCoDriver(turn.answer, asker, staff, groups)}`]);
    // Within Claude's budget, built so the question always goes and What Claude read is exactly what was sent (never cut afterwards).
    const fitted = fitContent({ ...gathered.parts, turns, question: [`Question: ${maskForCoDriver(dto.question, asker, staff, groups)}`,
      ...shots.map((shot, i) => `[screenshot ${i + 1}: ${shot.id ? `from the ticket, sent ${eastern(shot.at!)}` : 'pasted by you, not kept'}, image, ${Math.max(1, Math.round(shot.jpeg.length / 1024))} KB]`)] });
    if (!fitted) throw new BadRequestException('This is too long for Co-driver to read. Start a new conversation and ask again; nothing was sent.');
    const sent = fitted.text, leftItems = gathered.parts.items.length - fitted.keptItems, leftTurns = turns.length - fitted.keptTurns;
    if (gathered.page === 'HELP_LIST') gathered.read.push(`${fitted.keptItems} request${fitted.keptItems === 1 ? '' : 's'} without names`);
    else if (leftItems) gathered.read.push(`not the ${leftItems} oldest message${leftItems === 1 ? '' : 's'} (too long)`);
    if (leftTurns) gathered.read.push(`not the ${leftTurns} earliest question${leftTurns === 1 ? '' : 's'} of this conversation (too long)`);
    const tickedCount = shots.filter(shot => shot.id).length, pastedCount = shots.length - tickedCount;
    if (tickedCount) gathered.read.push(`${tickedCount} screenshot${tickedCount === 1 ? '' : 's'}`);
    if (pastedCount) gathered.read.push('the pasted picture (not kept)');

    // Section 81 slice 3: Thinking from Settings, or Careful when asked again more carefully (it counts as one more question).
    const effort: CoDriverEffort = dto.again ? 'MEDIUM' : settings.effort;
    // The person's daily limit and the month's, counted together under a per-person lock so two tabs can't both pass.
    const reserved = await this.db.transaction(async em => {
      await em.query(`SELECT pg_advisory_xact_lock(hashtext($1))`, ['co-driver:' + user.id]);
      const record = (outcome: string | null) => em.query(`INSERT INTO co_driver_uses ("userId", page, "ticketId", "setupId", "removalId", "stepKey", outcome, "screenshotsTicked", "screenshotsPasted", effort, "askedAgain")
        VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11) RETURNING id`, [user.id, gathered.page, gathered.ticketId, gathered.setupId ?? null, gathered.removalId ?? null, gathered.stepKey ?? null,
        outcome, outcome ? 0 : tickedCount, outcome ? 0 : pastedCount, outcome ? null : effort, !outcome && !!dto.again]) as Promise<{ id: string }[]>;
      if (await this.askedToday(em, user.id) >= settings.daily) { await record('LIMIT'); return { refused: 'DAILY' as const }; }
      const month = await reserveCoDriver(em, settings.limit);
      if (!month) { await record('LIMIT'); return { refused: 'MONTH' as const }; }
      const [use] = await record(null);
      return { useId: use.id, month };
    });
    if ('refused' in reserved) throw new ConflictException(reserved.refused === 'DAILY'
      ? `You’ve asked today’s ${settings.daily}. It resets at midnight US Eastern. Nothing was sent.`
      : `This month’s ${settings.limit} Co-driver questions are used. Ask an administrator to raise the limit in Settings › Claude. Nothing was sent.`);

    // Section 81 slice 1: a streamed question says first which use it is and what was sent, then each complete part as it comes.
    onEvent?.({ type: 'start', useId: reserved.useId, sent, read: gathered.read });
    let showed = false;
    // Check who it is first goes with each part too, so it shows above an unlock step while the steps are still being written.
    const onPartial = onEvent && gathered.page !== 'HELP_LIST' ? (partial: CoDriverAnswer) => {
      if (onEvent({ type: 'part', answer: partial, checkWho: gathered.page !== 'STEP' && needsIdentityCheck(partial) })) showed = true;
    } : undefined;

    // Slice 4: patterns have their own prompt and answer (Ticket numbers, linked back here); everything else, the usual answer.
    // Only the requests sent are numbered, so Claude's numbers link back to exactly those.
    const numbered = (gathered.numbered ?? []).slice(0, fitted.keptItems);
    const priced: { result: CoDriverAnswer | CoDriverPatterns | { fallback: string }; cost: number | null } = gathered.page === 'HELP_LIST' ? await this.claude.coDriverPatterns(sent, numbered.length, signal, effort)
      : await this.claude.coDriver(sent, signal, shots.map((shot, i) => ({ jpeg: shot.jpeg,
        label: `Screenshot ${i + 1} (${shot.id ? `from the ticket, sent ${eastern(shot.at!)}` : 'pasted by IT'}):` })), onPartial, effort);
    const result = priced.result;
    // Stopped after some of the answer showed: PARTIAL, which counts as used (never given back, never a failure).
    const outcome = 'fallback' in result ? (result.fallback === 'STOPPED' && showed ? 'PARTIAL' : result.fallback) : 'ANSWERED';
    if (outcome === 'STOPPED') await settleCoDriver(this.db, reserved.month, 'STOPPED');
    else if (outcome !== 'ANSWERED' && outcome !== 'PARTIAL') await settleCoDriver(this.db, reserved.month, 'FAILED');
    // The real cost, from the usage the API returned (a refused or cut-off answer was billed too); the estimate when none came back.
    const estimate = outcome !== 'ANSWERED' && outcome !== 'PARTIAL' ? 0 : gathered.page === 'HELP_LIST' ? CO_DRIVER_COST_PER_PATTERNS : CO_DRIVER_COST_PER_QUESTION + shots.length * CO_DRIVER_COST_PER_SCREENSHOT;
    // Careful thinks about twice as long; the estimate (used only when the API returned no usage) says so.
    const cost = roundCost(priced.cost ?? estimate * (effort === 'MEDIUM' ? 2 : 1));
    await this.db.query(`UPDATE co_driver_uses SET outcome = $2, cost = $3 WHERE id = $1`, [reserved.useId, outcome, cost]);
    const usedToday = await this.askedToday(this.db, user.id);
    if ('fallback' in result) return { useId: reserved.useId, outcome, sent, read: gathered.read, usedToday, daily: settings.daily };
    if ('patterns' in result) {
      // Claude names tickets by the numbers it was sent; the text shows the real H-numbers, as the buttons do.
      const real = (text: string) => realTicketNumbers(text, numbered);
      const patterns = result.patterns.map(pattern => ({ title: real(pattern.title), sure: pattern.sure, text: real(pattern.text), tickets: pattern.tickets.map(n => numbered[n - 1]) }));
      return { useId: reserved.useId, outcome, answer: { answer: real(result.answer), causes: [], steps: [], look: [], similar: [] }, patterns, checkWho: false, similar: [], changed: false,
        sent, read: gathered.read, cost, usedToday, daily: settings.daily };
    }
    // The ticket or the checklist changed while Claude was answering: the answer shows, with a line saying so.
    const versionNow = gathered.ticketId ? (await this.db.query(`SELECT version FROM help_tickets WHERE id = $1`, [gathered.ticketId]))[0]?.version
      : gathered.setupId ? (await this.db.query(`SELECT version FROM it_onboarding_requests WHERE id = $1`, [gathered.setupId]))[0]?.version
      : gathered.removalId ? (await this.db.query(`SELECT version FROM it_removal_requests WHERE id = $1`, [gathered.removalId]))[0]?.version : undefined;
    const changed = gathered.page === 'TICKET' || gathered.page === 'STEP' ? (versionNow ?? null) !== gathered.version : false;
    const similar = gathered.similar.filter(row => result.similar.includes(row.letter)).map(row => ({ id: row.id, number: row.number, closedAt: row.closedAt, first: row.first, closed: row.closed }));
    return { useId: reserved.useId, outcome, answer: result, checkWho: gathered.page !== 'STEP' && needsIdentityCheck(result), similar, changed, sent, read: gathered.read, cost, usedToday, daily: settings.daily };
  }

  /**
   * Useful or Not useful on one of your own answers. Section 81 slice 1: Not useful may say why (one of five reasons) and add a note
   * of up to 200 characters; both are kept with the question for How Co-driver did and never sent to Claude. Useful clears them.
   */
  async useful(user: User, id: string, dto: CoDriverUsefulDto) {
    this.allow(user);
    await this.on();
    if (dto.useful && (dto.reason || dto.note)) throw new BadRequestException('A reason goes only with Not useful.');
    const note = dto.note?.trim() || null;
    if (note && secretIn(note)) throw new BadRequestException('This looks like a password or code. Remove it first.');
    // A reason or note left out keeps the one already given (a note added after the reason was tapped); an empty note clears it.
    const rows = await updatedRows<{ reason: string | null; note: string | null }>(this.db, `UPDATE co_driver_uses SET useful = $3,
      "notUsefulReason" = CASE WHEN $3 THEN NULL ELSE coalesce($4, "notUsefulReason") END,
      "notUsefulNote" = CASE WHEN $3 THEN NULL WHEN $6 THEN $5 ELSE "notUsefulNote" END
      WHERE id = $1 AND "userId" = $2 AND kind = 'IT' AND outcome = 'ANSWERED' RETURNING "notUsefulReason" AS reason, "notUsefulNote" AS note`, [id, user.id, dto.useful, dto.reason ?? null, note, dto.note !== undefined]);
    if (!rows.length) throw new NotFoundException();
    return { useful: dto.useful, reason: rows[0].reason, note: rows[0].note };
  }

  /**
   * Save as a note: the answer, or the part IT picked, as an internal note on the ticket, marked as from the Co-driver and checked
   * by them; on a checklist step (slice 4), as an entry in that setup's or removal's activity, naming the step.
   */
  async note(user: User, dto: CoDriverNoteDto) {
    this.allow(user);
    await this.on();
    if ([dto.ticketId, dto.setupId, dto.removalId].filter(Boolean).length !== 1) throw new BadRequestException('Pick the ticket or step to save it on.');
    if (!dto.ticketId) return this.stepNote(user, dto);
    if (!dto.version) throw new BadRequestException('Reload and try again.');
    // Only an answer Claude gave you about this ticket can be saved as from the Co-driver.
    const [use] = await this.db.query(`SELECT 1 FROM co_driver_uses WHERE id = $1 AND "userId" = $2 AND "ticketId" = $3 AND kind = 'IT' AND outcome = 'ANSWERED'`, [dto.useId, user.id, dto.ticketId]);
    if (!use) throw new NotFoundException();
    if (secretIn(dto.text)) throw new BadRequestException('This looks like a password or code. Remove it before saving.');
    await onboardingLimit(this.db, 'co-driver-note:' + user.id, 60, 900);
    return this.db.transaction(async em => {
      const [ticket]: { version: number }[] = await em.query(`SELECT version FROM help_tickets WHERE id = $1 AND status <> 'ASKING' FOR UPDATE`, [dto.ticketId]);
      if (!ticket) throw new NotFoundException();
      if (ticket.version !== dto.version) throw new ConflictException('This request changed meanwhile. Reload and try again.');
      await em.query(`INSERT INTO help_messages ("ticketId", author, "userId", text, "fromCoDriver") VALUES ($1, 'NOTE', $2, $3, true)`, [dto.ticketId, user.id, dto.text.trim()]);
      const [saved] = await updatedRows<{ version: number }>(em, `UPDATE help_tickets SET version = version + 1, "updatedAt" = now() WHERE id = $1 RETURNING version`, [dto.ticketId]);
      return { version: saved.version };
    });
  }

  /** Slice 4: a note on a checklist step, from your own answer about that step; kept in the checklist's activity. */
  private async stepNote(user: User, dto: CoDriverNoteDto) {
    if (!dto.stepKey) throw new BadRequestException('Pick the step to save it on.');
    const column = dto.setupId ? 'setupId' : 'removalId', id = (dto.setupId ?? dto.removalId)!;
    const [use] = await this.db.query(`SELECT 1 FROM co_driver_uses WHERE id = $1 AND "userId" = $2 AND "${column}" = $3 AND "stepKey" = $4 AND outcome = 'ANSWERED'`, [dto.useId, user.id, id, dto.stepKey]);
    if (!use) throw new NotFoundException();
    if (secretIn(dto.text)) throw new BadRequestException('This looks like a password or code. Remove it before saving.');
    await onboardingLimit(this.db, 'co-driver-note:' + user.id, 60, 900);
    const table = dto.setupId ? 'it_onboarding_activity' : 'it_removal_activity';
    await this.db.query(`INSERT INTO ${table} ("requestId", "actorId", event, metadata) VALUES ($1, $2, 'CO_DRIVER_NOTE', $3::jsonb)`,
      [id, user.id, JSON.stringify({ key: dto.stepKey, text: dto.text.trim(), checkedBy: `${user.firstName} ${user.lastName}`.trim() })]);
    return { saved: true };
  }

  /**
   * Section 81 slice 5: what Draft a reply may use. Co-driver and Reply drafts on, the key, and the asker one of Co-driver's (never the
   * emergency administrator); then the same per-person pace as questions.
   */
  async allowReply(user: User) {
    this.allow(user);
    const settings = await this.on();
    if (!settings.replies) throw new ConflictException('Reply drafts are off. An administrator turns them on in Settings › Claude.');
    if (!this.claude.connected) throw new ServiceUnavailableException('Claude isn’t connected, so Co-driver can’t draft. Write it yourself.');
    return settings;
  }
  /** The same per-person pace as questions, taken only once a draft passed every refusal (a refused one costs nothing). */
  async paceReply(user: User) {
    await onboardingLimit(this.db, 'co-driver:' + user.id, 20, 900).catch((error: unknown) => {
      throw error instanceof HttpException && error.getStatus() === 429 ? new HttpException('Too many questions at once. Wait a few minutes.', 429) : error;
    });
    await this.cleanUp();
  }
  /** The names a ticket's words are masked with, as a question about it masks them. */
  async namesFor(ticketId: string) { const { staff, groups, askers } = await this.names([ticketId]); return { staff, groups, asker: askers.get(ticketId) ?? [] }; }
  /** Section 81 slice 5: one more question for a draft, under the day's and month's limits like any, kept as a reply draft. */
  async reserveReply(user: User, settings: CoDriverState, ticketId: string): Promise<{ useId: string; month: string }> {
    const reserved = await this.db.transaction(async em => {
      await em.query(`SELECT pg_advisory_xact_lock(hashtext($1))`, ['co-driver:' + user.id]);
      const record = (outcome: string | null) => em.query(`INSERT INTO co_driver_uses ("userId", page, "ticketId", outcome, effort, "replyDraft") VALUES ($1, 'TICKET', $2, $3, $4, true) RETURNING id`,
        [user.id, ticketId, outcome, outcome ? null : 'LOW']) as Promise<{ id: string }[]>;
      if (await this.askedToday(em, user.id) >= settings.daily) { await record('LIMIT'); return { refused: 'DAILY' as const }; }
      const month = await reserveCoDriver(em, settings.limit);
      if (!month) { await record('LIMIT'); return { refused: 'MONTH' as const }; }
      const [use] = await record(null);
      return { useId: use.id, month };
    });
    if ('refused' in reserved) throw new ConflictException(reserved.refused === 'DAILY'
      ? `You’ve asked today’s ${settings.daily}. A draft counts as a question. It resets at midnight US Eastern. Nothing was sent.`
      : `This month’s ${settings.limit} Co-driver questions are used. Ask an administrator to raise the limit in Settings › Claude. Nothing was sent.`);
    return reserved;
  }
  /** Section 81 slice 5: how a draft ended, and its cost; a failed or refused one counts as failed, as a failed question does. */
  async settleReply(useId: string, month: string, outcome: string, cost: number) {
    if (outcome !== 'ANSWERED') await settleCoDriver(this.db, month, 'FAILED');
    await this.db.query(`UPDATE co_driver_uses SET outcome = $2, cost = $3 WHERE id = $1`, [useId, outcome, cost]);
  }

  /** Deletes uses older than 13 months, at most once a day per instance (whichever question comes first). */
  private async cleanUp() {
    const today = new Date().toISOString().slice(0, 10);
    if (this.cleanedOn === today) return;
    this.cleanedOn = today;
    await this.db.query(`DELETE FROM co_driver_uses WHERE "createdAt" < now() - make_interval(months => ${KEEP_MONTHS})`).catch(() => { this.cleanedOn = ''; });
  }
}

@Controller()
export class CoDriverController {
  private readonly logger = new Logger('CoDriver');
  constructor(private readonly coDriver: CoDriverService) {}
  @Roles(...ASKERS) @Get('co-driver') state(@Req() req: AuthRequest, @Query() query: CoDriverStateQuery) { return this.coDriver.state(req.currentUser, query); }
  @Roles(...ASKERS) @Post('co-driver/ask') @HttpCode(200)
  async ask(@Req() req: AuthRequest, @Res() res: Response, @Body() dto: CoDriverAskDto): Promise<void> {
    // Stop in the chat (or leaving the page) closes the request: Claude is stopped and, if it hadn't answered, the use comes back.
    const stop = new AbortController();
    res.on('close', () => { if (!res.writableEnded) stop.abort(); });
    // The response is written here (a stream can't go back through Nest's reply); a refusal thrown before writing answers as usual.
    if (!dto.stream) { const result = await this.coDriver.ask(req.currentUser, dto, stop.signal); if (!res.writableEnded && !res.destroyed) res.status(200).json(result); return; }
    // Section 81 slice 1: refusals still answer as usual (nothing is written before the question is reserved); after that, one
    // JSON line per event, the last the whole answer as a plain question returns it.
    let started = false;
    const write = (event: object) => {
      if (res.writableEnded || res.destroyed) return false;
      if (!started) { started = true; res.status(200); res.setHeader('content-type', 'application/x-ndjson; charset=utf-8'); res.setHeader('cache-control', 'no-store'); res.flushHeaders(); }
      res.write(`${JSON.stringify(event)}\n`);
      return true;
    };
    try {
      const result = await this.coDriver.ask(req.currentUser, dto, stop.signal, write);
      write({ type: 'done', ...result });
    } catch (error) {
      if (!started) throw error;
      // Only that it failed is logged, never the question, the answer or the error's text.
      this.logger.warn('A streamed Co-driver answer failed after it started');
      write({ type: 'error', message: 'Co-driver couldn’t finish this answer. Ask again.' });
    }
    if (!res.writableEnded) res.end();
  }
  @Roles(...ASKERS) @Post('co-driver/uses/:id/useful') @HttpCode(200) useful(@Req() req: AuthRequest, @Param('id', ParseUUIDPipe) id: string, @Body() dto: CoDriverUsefulDto) { return this.coDriver.useful(req.currentUser, id, dto); }
  @Roles(...ASKERS) @Post('co-driver/note') @HttpCode(200) note(@Req() req: AuthRequest, @Body() dto: CoDriverNoteDto) { return this.coDriver.note(req.currentUser, dto); }
}
