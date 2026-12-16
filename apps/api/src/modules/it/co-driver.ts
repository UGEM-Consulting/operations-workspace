import { BadRequestException, Body, ConflictException, Controller, ForbiddenException, Get, HttpCode, HttpException, Injectable, NotFoundException, Param, ParseUUIDPipe, Post, Query, Req,
  Res, ServiceUnavailableException } from '@nestjs/common';
import { Type } from 'class-transformer';
import { ArrayMaxSize, IsArray, IsBoolean, IsInt, IsOptional, IsString, IsUUID, Matches, MaxLength, Min, ValidateNested } from 'class-validator';
import type { Response } from 'express';
import { DataSource } from 'typeorm';
import { updatedRows } from '../../common/changed-rows';
import { Roles } from '../auth/policy';
import type { AuthRequest } from '../auth/session';
import { onboardingLimit } from '../onboarding/rate-limit';
import { NoSsn } from '../safety/pii';
import { cleanJpeg } from '../documents/images';
import { ClaudeClient, CO_DRIVER_COST_PER_QUESTION, CO_DRIVER_COST_PER_SCREENSHOT, coDriverState, reserveCoDriver, settleCoDriver, type CoDriverAnswer } from '../updates/claude';
import { TelegramClient, TelegramError } from '../updates/telegram.client';
import { ticketNumber } from '../updates/help-intake';
import { KIND_LABEL, secretIn, type HelpKind } from '../updates/help-words';
import { maskText } from '../updates/keywords';
import { Role, UserStatus, type User } from '../users/user.entity';
import { IT_CHECKLIST, REMOVAL_CHECKLIST } from './it.entity';

/**
 * Section 76 slice 2 (approved 2026-12-15): Co-driver, IT's floating assistant. IT specialists and everyday administrators ask a
 * question, alone or about the help ticket on their page. The workspace gathers and masks what the rules sheet lists, asks Claude,
 * and keeps only the fact of the question (co_driver_uses). The conversation itself lives in the browser tab: the page sends the
 * earlier questions and answers with each new one. Co-driver never acts: a person reads, decides and saves a note if they want.
 */
const ASKERS = [Role.SYSTEM_ADMIN, Role.IT_SPECIALIST];
/** Up to 10 questions per conversation (the default the user accepted on Dec 15). */
export const CO_DRIVER_PER_CONVERSATION = 10;
const SIMILAR_DAYS = 90, SIMILAR_MAX = 5, GUIDES_MAX = 3;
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

export class CoDriverTurnDto {
  @IsString() @MaxLength(2000) @NoSsn() question!: string;
  // Claude's earlier answer as the chat shows it (up to about 17,000 characters), sent back masked, never stored.
  @IsString() @MaxLength(20000) @NoSsn() answer!: string;
}
export class CoDriverAskDto {
  @IsString() @Matches(/\S/, { message: 'Write a question.' }) @MaxLength(2000) @NoSsn() question!: string;
  /** The help ticket on the page, when its chip is kept; left out reads only the question. */
  @IsOptional() @IsUUID() ticketId?: string;
  // Checked against the 10-question limit in the service, so it gets its own message.
  @IsArray() @ArrayMaxSize(20) @ValidateNested({ each: true }) @Type(() => CoDriverTurnDto) history!: CoDriverTurnDto[];
  /** Slice 3: the ticket's screenshots IT ticked for this question only (while Screenshots is on). */
  @IsOptional() @IsArray() @ArrayMaxSize(SCREENSHOTS_TICKED_MAX, { message: `Tick up to ${SCREENSHOTS_TICKED_MAX} screenshots.` }) @IsUUID('all', { each: true }) screenshots?: string[];
  /** Slice 3: one pasted picture, re-encoded by the browser as a JPEG (base64), for this question only and never stored. */
  @IsOptional() @IsString() @MaxLength(Math.ceil(PASTED_MAX_BYTES / 3) * 4, { message: PICTURE_REFUSED }) @Matches(/^[A-Za-z0-9+/]+={0,2}$/, { message: PICTURE_REFUSED }) pasted?: string;
}
export class CoDriverUsefulDto { @IsBoolean() useful!: boolean; }
export class CoDriverNoteDto {
  /** The answered question it comes from: yours, about this ticket. */
  @IsUUID() useId!: string;
  @IsUUID() ticketId!: string;
  @IsInt() @Min(1) version!: number;
  @IsString() @Matches(/\S/, { message: 'Pick what to save.' }) @MaxLength(4000) @NoSsn() text!: string;
}
export class CoDriverStateQuery { @IsOptional() @IsUUID() ticketId?: string; }

type Similar = { letter: string; id: string; number: string; closedAt: Date; first: string; closed: string };
interface Gathered { page: 'TICKET' | 'NONE'; ticketId: string | null; version: number | null; lines: string[]; similar: Similar[]; read: string[]; known: { staff: string[]; groups: string[]; asker: string[] } }
const CLOSED_HOW: Record<string, string> = { FIXED: 'Fixed', AUTO: 'Closed: no answer', NOT_IT: 'Not IT’s', NOTHING: 'Nothing for IT', MANAGER: 'Ask your manager' };
const AUTHOR: Record<string, string> = { ASKER: 'The person who asked', OTHER: 'Someone else', IT: 'IT', BOT: 'The bot', NOTE: 'IT note' };
const GROUP: Record<string, string> = { DEPARTMENT: 'a department group', TEAM: 'a team group', PRIVATE: 'a private chat with the bot', NONE: 'added by IT (a call, an email or in person)' };
/** The checklist steps whose checked guides help with each kind of request, and with words in the question. */
const GUIDE_STEPS: Record<string, string[]> = { EMAIL: ['GOOGLE_WORKSPACE', 'DISPATCH_GROUP'], SIGN_IN: ['GOOGLE_WORKSPACE'], RINGCENTRAL: ['RINGCENTRAL', 'SMS', 'CALL_RECORDING'],
  LOAD_BOARD: ['SHARED_PASSWORDS'], DEVICE: ['EQUIPMENT', 'BUSINESS_SOFTWARE'] };
const GUIDE_WORDS: [RegExp, string[]][] = [
  [/google|gmail|e-?mail|workspace|2-?step|two-step|admin console/i, ['GOOGLE_WORKSPACE', 'DISPATCH_GROUP']],
  [/ring ?central|\brc\b|phone|sms|text message|extension|call/i, ['RINGCENTRAL', 'SMS', 'CALL_RECORDING']],
  [/\bdat\b|truckstop|load ?board|\bseat/i, ['SHARED_PASSWORDS']],
  [/laptop|headset|computer|printer|monitor/i, ['EQUIPMENT']],
  [/software|install|\bapp\b/i, ['BUSINESS_SOFTWARE']],
];
const STEP_LABEL = new Map<string, string>([...IT_CHECKLIST.map(step => [`SETUP:${step.key}`, `Setup · ${step.label}`] as const), ...REMOVAL_CHECKLIST.map(step => [`REMOVAL:${step.key}`, `Removal · ${step.label}`] as const)]);
const eastern = (at: Date, withDay = false) => new Intl.DateTimeFormat('en-US', { timeZone: 'America/New_York', hour: 'numeric', minute: '2-digit', ...(withDay ? { month: 'short', day: 'numeric' } : {}) }).format(at);
const day = (at: Date) => new Intl.DateTimeFormat('en-US', { timeZone: 'America/New_York', month: 'short', day: 'numeric' }).format(at);
function openFor(since: Date, until: Date) {
  const minutes = Math.max(0, Math.round((until.getTime() - since.getTime()) / 60_000));
  if (minutes < 60) return `${minutes} minute${minutes === 1 ? '' : 's'}`;
  const hours = Math.round(minutes / 60);
  return hours < 48 ? `${hours} hour${hours === 1 ? '' : 's'}` : `${Math.round(hours / 24)} days`;
}
const escapeRegExp = (text: string) => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
/**
 * Names that are also everyday English words: masked only when written capitalised as a name ("Will called", not "it will"), so
 * what Claude reads stays readable. Everything else is masked whatever its case (Telegram messages are often all lower case).
 */
const COMMON_WORDS = new Set(['a', 'an', 'and', 'the', 'to', 'of', 'in', 'on', 'at', 'by', 'or', 'is', 'it', 'be', 'me', 'my', 'we', 'he', 'do', 'go', 'no', 'so', 'up', 'us', 'as', 'if',
  'new', 'old', 'day', 'may', 'will', 'mark', 'bill', 'grant', 'long',
  'young', 'king', 'hall', 'white', 'black', 'brown', 'green', 'gray', 'grey', 'rose', 'joy', 'hope', 'page', 'case', 'lane', 'price', 'ward', 'chase', 'park', 'dean', 'frank', 'guy', 'ray',
  'june', 'august', 'april', 'summer', 'sunny', 'best', 'rich', 'major', 'love', 'faith', 'star', 'can', 'don', 'van', 'art', 'max', 'sam']);
/**
 * Role and place words a test or shared account may carry as a name ("Stage Admin", "IT Support"): never masked, since "Admin
 * console" or "the IT group" must reach Claude as written (found on staging, Dec 16). Nobody is identified by these alone.
 */
const ROLE_WORDS = new Set(['admin', 'administrator', 'manager', 'dispatcher', 'dispatchers', 'ugem', 'gm', 'it', 'team', 'support', 'dispatch', 'office', 'safety', 'claims',
  'driver', 'group', 'help', 'google', 'workspace', 'console', 'ringcentral', 'dat', 'truckstop']);
const splitName = (names: string[]) => [...new Set(names.flatMap(name => name.split(/[\s,\-'’.]+/)).map(word => word.replace(/^@/, '').trim()).filter(word => word.length >= 2))].sort((a, b) => b.length - a.length);
const wordPattern = (words: string[], flags: string) => new RegExp(`(?<![\\p{L}\\p{N}_])@?(?:${words.map(escapeRegExp).join('|')})(?![\\p{L}\\p{N}_])`, flags);
/**
 * Masks text for Claude: maskText (emails, long numbers, codes), then group titles as [group], then the asker's names as [the person]
 * and every other name the workspace knows as [name] (staff, dispatchers and supports, other names, names on accounts, people who
 * asked IT before), and last any @username left as [name]. Whole words only; a name that is an everyday word only when capitalised.
 */
export function maskForCoDriver(text: string, asker: string[], others: string[], groups: string[] = []): string {
  let masked = maskText(text);
  const titles = [...new Set(groups.map(title => title.trim()).filter(title => title.length >= 3))].sort((a, b) => b.length - a.length);
  // A title of several words or with a digit ("Dispatch 3") is masked whatever its case; a one-word title ("Safety") only as written.
  const loose = titles.filter(title => /\s|\d/.test(title)), exact = titles.filter(title => !/\s|\d/.test(title));
  for (const [list, flags] of [[loose, 'giu'], [exact, 'gu']] as const)
    if (list.length) masked = masked.replace(new RegExp(`(?<![\\p{L}\\p{N}_])(?:${list.map(escapeRegExp).join('|')})(?![\\p{L}\\p{N}_])`, flags), '[group]');
  const replace = (names: string[], mark: string) => {
    const words = splitName(names).filter(word => !ROLE_WORDS.has(word.toLowerCase()));
    // A common word of 3 letters or fewer (The, It, May) is never masked: it would take the first word of many sentences.
    const plain = words.filter(word => !COMMON_WORDS.has(word.toLowerCase())), common = words.filter(word => COMMON_WORDS.has(word.toLowerCase()) && word.length > 3);
    if (plain.length) masked = masked.replace(wordPattern(plain, 'giu'), mark);
    const capitalised = common.map(word => word.charAt(0).toUpperCase() + word.slice(1).toLowerCase());
    if (capitalised.length) masked = masked.replace(wordPattern(capitalised, 'gu'), mark);
  };
  replace(asker, '[the person]');
  replace(others, '[name]');
  // A Telegram @username nobody recorded is still someone's: never sent.
  return masked.replace(/(?<![\p{L}\p{N}_@.])@[\p{L}\p{N}_]{3,}/gu, '[name]');
}
/** The workspace adds Check who it is first above steps that unlock, reset or change a sign-in (section 69's rule), never Claude. */
export function needsIdentityCheck(answer: CoDriverAnswer): boolean {
  return [...answer.steps, answer.answer].some(line => /unlock|reset|password|sign[- ]?in|log[- ]?in|2-?step|two-step|verification|recovery|reactivate|restore/i.test(line));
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
  private async askedToday(q: Pick<DataSource, 'query'>, userId: string): Promise<number> {
    const [row]: { n: number }[] = await q.query(`SELECT count(*)::integer AS n FROM co_driver_uses WHERE "userId" = $1
      AND "createdAt" >= (date_trunc('day', now() AT TIME ZONE 'America/New_York') AT TIME ZONE 'America/New_York') AND outcome IS DISTINCT FROM 'LIMIT' AND outcome IS DISTINCT FROM 'STOPPED'`, [userId]);
    return row?.n ?? 0;
  }

  /** What the panel shows before a question: on, connected, today's and the month's use, and the ticket chip. Reads nothing for Claude. */
  async state(user: User, ticketId?: string) {
    this.allow(user);
    const settings = await this.on();
    const [month]: { used: number }[] = await this.db.query(`SELECT COALESCE((SELECT "coDriver" FROM claude_usage WHERE month = date_trunc('month', now() AT TIME ZONE 'America/New_York')::date), 0) AS used`);
    let ticket = null;
    if (ticketId) {
      const [row] = await this.db.query(`SELECT id, number, kind, status, version FROM help_tickets WHERE id = $1 AND status <> 'ASKING'`, [ticketId]);
      if (row) ticket = { id: row.id, number: ticketNumber(row.number), about: row.kind ? KIND_LABEL[row.kind as HelpKind] : null, closed: row.status === 'DONE' || row.status === 'CLOSED', version: row.version,
        // Slice 3: the ticket's screenshots to tick, only while Screenshots is on (none is read until a question goes with it).
        screenshots: settings.images ? (await this.screenshots(row.id)).map(shot => ({ id: shot.id, at: shot.at, offered: shot.offered,
          why: shot.offered ? null : shot.hidden ? 'HIDDEN' : 'TOO_LARGE' })) : [] };
    }
    return { connected: this.claude.connected, usedToday: await this.askedToday(this.db, user.id), daily: settings.daily, monthFull: month.used >= settings.limit, monthLimit: settings.limit, images: settings.images,
      perConversation: CO_DRIVER_PER_CONVERSATION, canSettings: user.role === Role.SYSTEM_ADMIN, ticket };
  }

  /**
   * Every name the workspace knows, for masking (staff, dispatchers and supports, their other names and names on accounts, the people
   * who asked IT before), the Telegram groups' titles, and the asker's own names on each ticket involved.
   */
  private async names(ticketIds: string[]) {
    const [known]: { people: string[]; groups: string[] }[] = await this.db.query(`SELECT
      coalesce((SELECT array_agg(n) FROM (SELECT "firstName"::text AS n FROM users UNION SELECT "lastName" FROM users UNION SELECT "firstName" FROM dispatch_members
        UNION SELECT "lastName" FROM dispatch_members UNION SELECT name FROM member_other_names UNION SELECT "nameUsed" FROM member_company_accounts WHERE "nameUsed" IS NOT NULL
        UNION SELECT "askerName" FROM help_tickets WHERE "askerName" IS NOT NULL UNION SELECT "askerUsername" FROM help_tickets WHERE "askerUsername" IS NOT NULL) x WHERE n IS NOT NULL), '{}') AS people,
      -- Group titles and team names (the bot's own lines name the team a message came from: "a message in Stage Red").
      coalesce((SELECT array_agg(g) FROM (SELECT title::text AS g FROM telegram_groups WHERE title IS NOT NULL UNION SELECT name FROM teams) t), '{}') AS groups`);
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
      const found: { suspended: boolean; archived: boolean }[] = await this.db.query(`SELECT suspended, archived FROM google_directory_users
        WHERE lower("primaryEmail") = ANY($1::text[]) OR aliases::text[] && $1::text[]`, [emails]);
      parts.unshift(`Google ${!found.length ? 'Not found' : found.some(row => !row.suspended && !row.archived) ? 'Active' : found.some(row => row.archived) ? 'Archived' : 'Suspended'}`);
    }
    return `Accounts of the person who asked: ${parts.join(' · ')}`;
  }

  /** Checked IT guides that match the ticket's kind or the question's words (never an unchecked one). */
  private async guides(kind: string | null, question: string) {
    const keys = new Set([...(kind ? GUIDE_STEPS[kind] ?? [] : []), ...GUIDE_WORDS.flatMap(([words, steps]) => words.test(question) ? steps : [])]);
    if (!keys.size) return [];
    const rows: { checklist: string; stepKey: string; choice: string; body: string }[] = await this.db.query(`SELECT checklist, "stepKey", choice, body FROM it_guides
      WHERE "checkedAt" IS NOT NULL AND "stepKey" = ANY($1::varchar[]) ORDER BY array_position($1::varchar[], "stepKey"::varchar), checklist DESC, choice LIMIT ${GUIDES_MAX}`, [[...keys]]);
    return rows.map(row => ({ label: `${STEP_LABEL.get(`${row.checklist}:${row.stepKey}`) ?? row.stepKey}${row.choice ? ` (${row.choice.toLowerCase()})` : ''}`, body: row.body.slice(0, 1500) }));
  }

  /** Gathers and masks what this question sends: the ticket (if read), account states, checked guides, similar closed tickets. */
  private async gather(dto: CoDriverAskDto, now: Date, ticked = new Map<string, number>()): Promise<Gathered> {
    const lines: string[] = [], read: string[] = ['your question'];
    let similar: Similar[] = [];
    if (!dto.ticketId) {
      const { staff, groups } = await this.names([]);
      const guides = await this.guides(null, dto.question);
      for (const guide of guides) lines.push(`Our checked guide “${guide.label}”: ${maskForCoDriver(guide.body, [], staff, groups)}`);
      if (guides.length) read.push(`${guides.length} guide${guides.length === 1 ? '' : 's'}`);
      return { page: 'NONE', ticketId: null, version: null, lines, similar, read, known: { staff, groups, asker: [] } };
    }
    const [ticket] = await this.db.query(`SELECT id, number, kind, status, urgent, "chatKind", "createdAt", "closedAt", version, "askerUserId", "askerMemberId"
      FROM help_tickets WHERE id = $1 AND status <> 'ASKING'`, [dto.ticketId]);
    if (!ticket) throw new NotFoundException();
    const found: { id: string; closedAt: Date; closedHow: string | null; number: number; first: string | null; last: string | null }[] = ticket.kind ? await this.db.query(`SELECT h.id, h."closedAt", h."closedHow", h.number,
      (SELECT m.text FROM help_messages m WHERE m."ticketId" = h.id AND m.author IN ('ASKER','OTHER') AND m.text IS NOT NULL AND NOT m.deleted ORDER BY m."createdAt" LIMIT 1) AS first,
      (SELECT m.text FROM help_messages m WHERE m."ticketId" = h.id AND m.author IN ('IT','NOTE') AND m.text IS NOT NULL AND NOT m.deleted ORDER BY m."createdAt" DESC LIMIT 1) AS last
      FROM help_tickets h WHERE h.kind = $1 AND h.id <> $2 AND h.status IN ('DONE','CLOSED') AND h."closedAt" > now() - make_interval(days => ${SIMILAR_DAYS})
      ORDER BY h."closedAt" DESC LIMIT ${SIMILAR_MAX}`, [ticket.kind, ticket.id]) : [];
    const { staff, groups, askers } = await this.names([ticket.id, ...found.map(row => row.id)]);
    const mine = askers.get(ticket.id) ?? [];
    const messages: { author: string; text: string | null; createdAt: Date; files: string[] }[] = await this.db.query(`SELECT m.author, m.text, m."createdAt",
      coalesce((SELECT array_agg(f.id::text ORDER BY f.id) FROM help_files f WHERE f."messageId" = m.id), '{}') AS files
      FROM help_messages m WHERE m."ticketId" = $1 AND m.hidden IS NULL AND NOT m.deleted ORDER BY m."createdAt"`, [ticket.id]);
    const closed = ticket.status === 'DONE' || ticket.status === 'CLOSED';
    lines.push(`Ticket about: ${ticket.kind ? KIND_LABEL[ticket.kind as HelpKind] : 'not sorted yet'} · open ${openFor(ticket.createdAt, closed && ticket.closedAt ? ticket.closedAt : now)} · ${ticket.urgent ? 'urgent' : 'not urgent'}${closed ? ' · closed' : ''}`);
    lines.push(`Group: ${GROUP[ticket.chatKind] ?? 'unknown'}`);
    // A message hidden as a password or code is never sent, nor anything next to it (its text is gone already).
    for (const message of messages) {
      const words = message.text ? maskForCoDriver(message.text, mine, staff, groups) : '';
      // A ticked screenshot is named where it was sent ([screenshot 1]), the picture itself going before the words; others aren't sent.
      const sentHere = message.files.flatMap(id => ticked.has(id) ? [`[screenshot ${ticked.get(id)}]`] : []), rest = message.files.length - sentHere.length;
      const files = [...sentHere, ...(rest ? [`[${rest === 1 ? 'a screenshot or PDF' : `${rest} screenshots or PDFs`}, not sent]`] : [])].join(' ');
      if (words || files) lines.push(`${AUTHOR[message.author] ?? 'Someone'} (${eastern(message.createdAt)}): ${[words, files].filter(Boolean).join(' ')}`);
    }
    const accounts = await this.accounts(ticket);
    if (accounts) { lines.push(accounts); read.push('account states'); }
    const guides = await this.guides(ticket.kind, dto.question);
    for (const guide of guides) lines.push(`Our checked guide “${guide.label}”: ${maskForCoDriver(guide.body, mine, staff, groups)}`);
    if (guides.length) read.push(`${guides.length} guide${guides.length === 1 ? '' : 's'}`);
    similar = found.map((row, i) => {
      const own = askers.get(row.id) ?? [];
      return { letter: String.fromCharCode(65 + i), id: row.id, number: ticketNumber(row.number), closedAt: row.closedAt,
        first: maskForCoDriver((row.first ?? '').slice(0, 300), own, [...staff, ...mine], groups), closed: `${CLOSED_HOW[row.closedHow ?? ''] ?? 'Closed'}${row.last ? `: ${maskForCoDriver(row.last.slice(0, 300), own, [...staff, ...mine], groups)}` : ''}` };
    });
    if (similar.length) {
      lines.push('Similar closed tickets:', ...similar.map(row => `${row.letter} (${day(row.closedAt)}): ${row.first || '(no text)'} · IT closed it: ${row.closed}`));
      read.push(`${similar.length} similar ticket${similar.length === 1 ? '' : 's'}`);
    }
    read.unshift('the ticket');
    return { page: 'TICKET', ticketId: ticket.id, version: ticket.version, lines, similar, read, known: { staff, groups, asker: mine } };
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
  async ask(user: User, dto: CoDriverAskDto, signal?: AbortSignal) {
    this.allow(user);
    const settings = await this.on();
    if (!this.claude.connected) throw new ServiceUnavailableException('Claude isn’t connected, so Co-driver can’t answer.');
    if (dto.history.length >= CO_DRIVER_PER_CONVERSATION) throw new BadRequestException('Start a new conversation to ask more.');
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
    const earlier = dto.history.flatMap((turn, i) => [`Earlier question ${i + 1}: ${maskForCoDriver(turn.question, asker, staff, groups)}`, `Your earlier answer ${i + 1}: ${maskForCoDriver(turn.answer, asker, staff, groups)}`]);
    const sent = [...gathered.lines, ...(earlier.length ? ['', ...earlier] : []), '', `Question: ${maskForCoDriver(dto.question, asker, staff, groups)}`,
      ...shots.map((shot, i) => `[screenshot ${i + 1}: ${shot.id ? `from the ticket, sent ${eastern(shot.at!)}` : 'pasted by you, not kept'}, image, ${Math.max(1, Math.round(shot.jpeg.length / 1024))} KB]`)].join('\n').trim();
    const tickedCount = shots.filter(shot => shot.id).length, pastedCount = shots.length - tickedCount;
    if (tickedCount) gathered.read.push(`${tickedCount} screenshot${tickedCount === 1 ? '' : 's'}`);
    if (pastedCount) gathered.read.push('the pasted picture (not kept)');

    // The person's daily limit and the month's, counted together under a per-person lock so two tabs can't both pass.
    const reserved = await this.db.transaction(async em => {
      await em.query(`SELECT pg_advisory_xact_lock(hashtext($1))`, ['co-driver:' + user.id]);
      const record = (outcome: string | null) => em.query(`INSERT INTO co_driver_uses ("userId", page, "ticketId", outcome, "screenshotsTicked", "screenshotsPasted") VALUES ($1, $2, $3, $4, $5, $6) RETURNING id`,
        [user.id, gathered.page, gathered.ticketId, outcome, outcome ? 0 : tickedCount, outcome ? 0 : pastedCount]) as Promise<{ id: string }[]>;
      if (await this.askedToday(em, user.id) >= settings.daily) { await record('LIMIT'); return { refused: 'DAILY' as const }; }
      const month = await reserveCoDriver(em, settings.limit);
      if (!month) { await record('LIMIT'); return { refused: 'MONTH' as const }; }
      const [use] = await record(null);
      return { useId: use.id, month };
    });
    if ('refused' in reserved) throw new ConflictException(reserved.refused === 'DAILY'
      ? `You’ve asked today’s ${settings.daily}. It resets at midnight US Eastern. Nothing was sent.`
      : `This month’s ${settings.limit} Co-driver questions are used. Ask an administrator to raise the limit in Settings › Claude. Nothing was sent.`);

    const result = await this.claude.coDriver(sent, signal, shots.map((shot, i) => ({ jpeg: shot.jpeg,
      label: `Screenshot ${i + 1} (${shot.id ? `from the ticket, sent ${eastern(shot.at!)}` : 'pasted by IT'}):` })));
    const outcome = 'fallback' in result ? result.fallback : 'ANSWERED';
    if (outcome === 'STOPPED') await settleCoDriver(this.db, reserved.month, 'STOPPED');
    else if (outcome !== 'ANSWERED') await settleCoDriver(this.db, reserved.month, 'FAILED');
    const cost = outcome === 'ANSWERED' ? Math.round((CO_DRIVER_COST_PER_QUESTION + shots.length * CO_DRIVER_COST_PER_SCREENSHOT) * 1000) / 1000 : 0;
    await this.db.query(`UPDATE co_driver_uses SET outcome = $2, cost = $3 WHERE id = $1`, [reserved.useId, outcome, cost]);
    const usedToday = await this.askedToday(this.db, user.id);
    if ('fallback' in result) return { useId: reserved.useId, outcome, sent, read: gathered.read, usedToday, daily: settings.daily };
    // The ticket changed while Claude was answering: the answer shows, with a line saying so.
    const changed = gathered.ticketId ? ((await this.db.query(`SELECT version FROM help_tickets WHERE id = $1`, [gathered.ticketId]))[0]?.version ?? null) !== gathered.version : false;
    const similar = gathered.similar.filter(row => result.similar.includes(row.letter)).map(row => ({ id: row.id, number: row.number, closedAt: row.closedAt, first: row.first, closed: row.closed }));
    return { useId: reserved.useId, outcome, answer: result, checkWho: needsIdentityCheck(result), similar, changed, sent, read: gathered.read, cost, usedToday, daily: settings.daily };
  }

  /** Useful or Not useful on one of your own answers. */
  async useful(user: User, id: string, dto: CoDriverUsefulDto) {
    this.allow(user);
    await this.on();
    const rows = await updatedRows(this.db, `UPDATE co_driver_uses SET useful = $3 WHERE id = $1 AND "userId" = $2 AND outcome = 'ANSWERED' RETURNING id`, [id, user.id, dto.useful]);
    if (!rows.length) throw new NotFoundException();
    return { useful: dto.useful };
  }

  /** Save as a note: the answer, or the part IT picked, as an internal note on the ticket, marked as from the Co-driver and checked by them. */
  async note(user: User, dto: CoDriverNoteDto) {
    this.allow(user);
    await this.on();
    // Only an answer Claude gave you about this ticket can be saved as from the Co-driver.
    const [use] = await this.db.query(`SELECT 1 FROM co_driver_uses WHERE id = $1 AND "userId" = $2 AND "ticketId" = $3 AND outcome = 'ANSWERED'`, [dto.useId, user.id, dto.ticketId]);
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
  constructor(private readonly coDriver: CoDriverService) {}
  @Roles(...ASKERS) @Get('co-driver') state(@Req() req: AuthRequest, @Query() query: CoDriverStateQuery) { return this.coDriver.state(req.currentUser, query.ticketId); }
  @Roles(...ASKERS) @Post('co-driver/ask') @HttpCode(200)
  ask(@Req() req: AuthRequest, @Res({ passthrough: true }) res: Response, @Body() dto: CoDriverAskDto) {
    // Stop in the chat (or leaving the page) closes the request: Claude is stopped and, if it hadn't answered, the use comes back.
    const stop = new AbortController();
    res.on('close', () => { if (!res.writableEnded) stop.abort(); });
    return this.coDriver.ask(req.currentUser, dto, stop.signal);
  }
  @Roles(...ASKERS) @Post('co-driver/uses/:id/useful') @HttpCode(200) useful(@Req() req: AuthRequest, @Param('id', ParseUUIDPipe) id: string, @Body() dto: CoDriverUsefulDto) { return this.coDriver.useful(req.currentUser, id, dto); }
  @Roles(...ASKERS) @Post('co-driver/note') @HttpCode(200) note(@Req() req: AuthRequest, @Body() dto: CoDriverNoteDto) { return this.coDriver.note(req.currentUser, dto); }
}
