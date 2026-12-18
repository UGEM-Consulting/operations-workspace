import { BadRequestException, Body, ConflictException, Controller, ForbiddenException, Get, HttpCode, HttpException, Injectable, NotFoundException, Param, ParseUUIDPipe, Post, Query, Req,
  Res, ServiceUnavailableException } from '@nestjs/common';
import { Type } from 'class-transformer';
import { ArrayMaxSize, IsArray, IsInt, IsOptional, IsString, IsUUID, Matches, MaxLength, Min, ValidateNested } from 'class-validator';
import type { Response } from 'express';
import { DataSource } from 'typeorm';
import { updatedRows } from '../../common/changed-rows';
import { Roles } from '../auth/policy';
import type { AuthRequest } from '../auth/session';
import { escapeRegExp, fitContent, knownNames, maskForCoDriver } from '../it/co-driver';
import { onboardingLimit } from '../onboarding/rate-limit';
import { NoSsn } from '../safety/pii';
import { CLAIMS_FILL_MAX, ClaudeClient, CO_DRIVER_COST_PER_QUESTION, claimsCoDriverState, reserveClaimsCoDriver, roundCost, settleClaimsCoDriver, type ClaimsFillField } from '../updates/claude';
import { reportNumber } from '../updates/claim-intake';
import { secretIn } from '../updates/help-words';
import type { MaskKind } from '../updates/keywords';
import { CoDriverUsefulDto } from '../it/co-driver';
import { Role, UserStatus, type User } from '../users/user.entity';
import { claimNumber, ClaimsService } from './claims';
import { OPEN_CLAIM_STATUSES, type ClaimStatus } from './insurance.dto';

/**
 * Section 80 slice 1 (approved 2026-12-17): Co-driver for claims. The insurance and claims manager and everyday administrators
 * ask about claims work and, on New claim from a Telegram report, have Co-driver fill in kind, where, what happened, the load
 * number and the broker's claims contact; the manager checks each field and presses Start claim. Nothing is saved by Co-driver,
 * and it never prepares money, the MC, the policy, the driver, the truck, a status, a charge or the hold. Its own switch and
 * limits (Settings › Claude › Claims), apart from IT's. The conversation lives in the browser tab; co_driver_uses keeps only the
 * fact of each question (kind CLAIMS).
 */
const ASKERS = [Role.SYSTEM_ADMIN, Role.INSURANCE_CLAIMS_MANAGER];
/** As IT: 10 questions a conversation (section 80, revised after its review). */
export const CLAIMS_PER_CONVERSATION = 10;
/** A report's newest 200 messages are read, oldest first; over Claude's budget the oldest go first, with a line saying so. */
const MESSAGES_MAX = 200;
export const CLAIMS_FILL_FIELDS = Object.keys(CLAIMS_FILL_MAX) as ClaimsFillField[];
const KIND_WORDS: Record<string, string> = { CARGO: 'cargo', AUTO_LIABILITY: 'auto liability (an accident)', OWN_EQUIPMENT: 'our truck', OTHER: 'something else' };

export class ClaimsTurnDto {
  @IsString() @MaxLength(2000) @NoSsn() question!: string;
  @IsString() @MaxLength(20000) @NoSsn() answer!: string;
}
export class ClaimsAskDto {
  @IsString() @Matches(/\S/, { message: 'Write a question.' }) @MaxLength(2000) @NoSsn() question!: string;
  /** New claim from a Telegram report: the report on the form, while its chip is kept. */
  @IsOptional() @IsUUID() reportId?: string;
  /** The report this conversation began on, while its chip is removed: only its names are read, to mask them in the earlier turns. */
  @IsOptional() @IsUUID() namesFrom?: string;
  /** Slice 2: the claim on the page, while its chip is kept. */
  @IsOptional() @IsUUID() claimId?: string;
  /** Slice 2: the claim this conversation began on, while its chip is removed: checked for a hold, and its names read for masking only. */
  @IsOptional() @IsUUID() claimFrom?: string;
  @IsArray() @ArrayMaxSize(20) @ValidateNested({ each: true }) @Type(() => ClaimsTurnDto) history!: ClaimsTurnDto[];
}
export class ClaimsStateQuery { @IsOptional() @IsUUID() reportId?: string; @IsOptional() @IsUUID() claimId?: string; }
/** Slice 2: Save as a note on the claim, from your own answer about it; the claim's version must match. */
export class ClaimsNoteDto {
  @IsUUID() useId!: string;
  @IsUUID() claimId!: string;
  @IsInt() @Min(1) version!: number;
  @IsString() @Matches(/\S/, { message: 'Pick what to save.' }) @MaxLength(2000) @NoSsn() text!: string;
}

/** US state and territory codes, for plates written as "TX 7KR 221". */
const STATES = 'AL|AK|AZ|AR|CA|CO|CT|DE|DC|FL|GA|HI|ID|IL|IN|IA|KS|KY|LA|ME|MD|MA|MI|MN|MS|MO|MT|NE|NV|NH|NJ|NM|NY|NC|ND|OH|OK|OR|PA|RI|SC|SD|TN|TX|UT|VT|VA|WA|WV|WI|WY|PR';
/**
 * The claims pass for licence plates, before maskText (which already masks VINs and any word mixing letters and digits, but not
 * "ABC 123"): what follows plate, tag, licence or госномер, and a state code followed by letters and digits, become [code n].
 * A later group may have up to 6 letters and digits, so a Kyrgyz plate (01KG 123ABC) is masked whole (masking corpus, Dec 18).
 */
export function maskPlates(text: string, hold: (kind: MaskKind, value: string) => string): string {
  return text
    .replace(/(?<![\p{L}\p{N}_])((?:licen[cs]e\s+)?plates?|tags?|licen[cs]e|госномер\p{L}*|гос\.?\s*номер\p{L}*|номерной\s+знак\p{L}*)(\s*[:#№-]?\s*)([\p{L}\p{N}]{1,8}(?:[ -](?=[\p{L}\p{N}]*\p{N})[\p{L}\p{N}]{1,6}){0,2})(?![\p{L}\p{N}])/giu,
      (whole, word: string, gap: string, plate: string) => /\p{N}/u.test(plate) && plate.replace(/[ -]/g, '').length >= 4 ? word + gap + hold('code', plate) : whole)
    // The bare word номер is also a load or phone number's: only letters and digits together read as a plate (номер AB 12).
    .replace(/(?<![\p{L}\p{N}_])(номер\p{L}{0,2})(\s*[:№-]?\s*)([\p{L}\p{N}]{1,8}(?:[ -](?=[\p{L}\p{N}]*\p{N})[\p{L}\p{N}]{1,6}){0,2})(?![\p{L}\p{N}])/giu,
      (whole, word: string, gap: string, plate: string) => /\p{L}/u.test(plate) && /\p{N}/u.test(plate) ? word + gap + hold('code', plate) : whole)
    .replace(new RegExp(`(?<![\\p{L}\\p{N}_])(${STATES})(\\s+)([A-Z0-9]{1,4}[ -]?[A-Z0-9]{1,4})(?![\\p{L}\\p{N}_])`, 'gu'),
      (whole, state: string, gap: string, plate: string) => /\d/.test(plate) && plate.replace(/[ -]/g, '').length >= 5 ? state + gap + hold('code', plate) : whole);
}

/**
 * Numbered marks for one question: every part (the report's messages, the earlier turns, the question) is masked with the same
 * marks, so the same value is always [name 1] and Claude's answer can be put back here. A value waits behind private-use characters
 * until the end, so a later rule can't mask inside it (as section 68's drafts do).
 */
export class Marks {
  private readonly labels: string[] = [];
  private readonly values: string[] = [];
  private readonly index = new Map<string, number>();
  private readonly counts = new Map<string, number>();
  /** numbers: a claim's load, insurer-claim and policy numbers, always sent as marks wherever they are written, however short. */
  constructor(private readonly people: string[], private readonly groups: string[], private readonly party: string[], private readonly numbers: string[] = []) {}
  readonly hold = (kind: MaskKind, value: string) => {
    const label = kind === 'group' || kind === 'the person' ? 'name' : kind;
    const key = `${label}\u0000${value.toLowerCase().replace(/\s+/g, ' ')}`;
    let at = this.index.get(key);
    if (at === undefined) {
      const n = (this.counts.get(label) ?? 0) + 1;
      this.counts.set(label, n);
      at = this.labels.push(`[${label} ${n}]`) - 1; this.values.push(value);
      this.index.set(key, at);
    }
    return `${String.fromCharCode(0xE100 + at)}`;
  };
  /** One text, masked: the claim's own party values as whole names, plates, then maskText, groups and every known name (section 76's masking). */
  mask(text: string): string {
    // The workspace's own report and claim numbers (R-0011, C-0010) are kept as written: they name no one, and Claude needs them
    // to tell which report or claim is meant. They wait behind private-use characters so no later rule masks their digits.
    const labels: string[] = [];
    text = text.replace(/(?<![\p{L}\p{N}])[RC]-\d{4,6}(?![\p{L}\p{N}])/gu, label => String.fromCharCode(0xE800 + labels.push(label) - 1));
    let held = [...this.numbers].sort((a, b) => b.length - a.length).reduce((out, value) => out.replace(new RegExp(`(?<![\\p{L}\\p{N}])${escapeRegExp(value)}(?![\\p{L}\\p{N}])`, 'giu'),
      match => this.hold(/^[\d\s.,/-]+$/.test(value) ? 'number' : 'code', match)), text);
    held = this.party.reduce((out, value) => out.replace(new RegExp(`(?<![\\p{L}\\p{N}])${escapeRegExp(value)}(?![\\p{L}\\p{N}])`, 'giu'), match => this.hold(value.includes('@') ? 'email' : 'name', match)), held);
    held = maskPlates(held, this.hold);
    return maskForCoDriver(held, [], this.people, this.groups, this.hold).replace(/[-]/g, at => labels[at.charCodeAt(0) - 0xE800] ?? at).replace(/([-])/g, (_whole, at: string) => this.labels[at.charCodeAt(0) - 0xE100]);
  }
  /** What each mark stood for, as the workspace puts it back on the manager's screen only. */
  get map(): Map<string, string> { return new Map(this.labels.map((label, i) => [label, this.values[i]])); }
}
const MARK = /\[(?:name|number|email|code) \d+\]/g;
/** Claude's words with each mark put back as what it stood for; a mark Claude changed or invented stays as written. */
export function putBackMarks(text: string, values: Map<string, string>): string {
  return text.replace(MARK, mark => values.get(mark) ?? mark);
}
/**
 * The fields Co-driver prepared, as the form gets them: marks put back; a field with a mark the workspace didn't make is left
 * out, never guessed; the load number only as one whole mark (a number or a code), with the words it came from.
 */
export function preparedFields(fill: Partial<Record<ClaimsFillField, string>>, values: Map<string, string>, originals: { text: string; at: Date }[]): { field: ClaimsFillField; value: string; from?: string }[] {
  const out: { field: ClaimsFillField; value: string; from?: string }[] = [];
  for (const field of CLAIMS_FILL_FIELDS) {
    const raw = fill[field];
    if (!raw) continue;
    if (field === 'loadNumber') {
      const value = /^\[(?:number|code) \d+\]$/.test(raw) ? values.get(raw) : undefined;
      if (!value || value.length > CLAIMS_FILL_MAX.loadNumber) continue;
      const bounded = new RegExp(`(?<![\\p{L}\\p{N}])${escapeRegExp(value)}(?![\\p{L}\\p{N}])`, 'u');
      const source = originals.find(message => bounded.test(message.text));
      out.push({ field, value, from: source ? `From “${snippet(source.text, value)}”, ${eastern(source.at)}` : undefined });
      continue;
    }
    if ([...raw.matchAll(MARK)].some(([mark]) => !values.has(mark))) continue;
    const value = putBackMarks(raw, values).slice(0, CLAIMS_FILL_MAX[field]).trim();
    if (value) out.push({ field, value });
  }
  return out;
}
/** Up to about 60 characters of a message around a value, on one line. */
function snippet(text: string, value: string): string {
  const line = text.replace(/\s+/g, ' ').trim(), at = line.indexOf(value);
  if (line.length <= 60) return line;
  const start = Math.max(0, at - 25), end = Math.min(line.length, at + value.length + 25);
  return `${start > 0 ? '…' : ''}${line.slice(start, end).trim()}${end < line.length ? '…' : ''}`;
}
const eastern = (at: Date) => new Intl.DateTimeFormat('en-US', { timeZone: 'America/New_York', month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' }).format(at);
const time = (at: Date) => new Intl.DateTimeFormat('en-US', { timeZone: 'America/New_York', hour: 'numeric', minute: '2-digit' }).format(at);

const words = (code: string | null | undefined) => code ? code.toLowerCase().replace(/_/g, ' ') : 'none';
const plusDays = (day: string, n: number) => { const at = new Date(`${day}T12:00:00Z`); at.setUTCDate(at.getUTCDate() + n); return at.toISOString().slice(0, 10); };
type ClaimDetail = Awaited<ReturnType<ClaimsService['detail']>>;
/**
 * Slice 2: the claim on the page as labelled values (the sheet's "What is sent"). People's names, notes and free text go through
 * the question's marks; companies (the insurer, the broker) by name; amounts as numbers; files as tags and kinds, never names;
 * the insurer's claim number and the adjuster only as yes or no; Safety's record only as linked or not; due dates counted here.
 */
export function claimLines(detail: ClaimDetail, marks: Marks, now: Date): { head: string[]; timeline: string[] } {
  const c = detail.claim as Record<string, unknown> & { kind: string };
  // Masked first, then cut: a cut inside an email or a number would leave part of it unmasked.
  const text = (value: unknown, max = 2000) => {
    if (value === null || value === undefined || value === '') return 'not set';
    const masked = marks.mask(String(value)).replace(/\s*\n\s*/g, ' / ');
    return masked.length > max ? `${masked.slice(0, max).replace(/\[[^\]]*$/, '')}…` : masked;
  };
  const money = (value: unknown) => typeof value === 'number' ? String(value) : 'none';
  const days = Math.max(0, Math.round((now.getTime() - new Date(String(c.createdAt)).getTime()) / 86_400_000));
  const policy = detail.policies.find((item: { id: string }) => item.id === c.policyId) as { kind: string; insurer: string; deductible: number | null } | undefined;
  const paid = new Map<string, number>();
  for (const payment of detail.payments as { payer: string; amount: number }[]) paid.set(payment.payer, (paid.get(payment.payer) ?? 0) + payment.amount);
  const files = detail.files as { item: string | null; contentType: string }[];
  const tags = new Map<string, number>();
  for (const file of files) if (file.item) tags.set(file.item, (tags.get(file.item) ?? 0) + 1);
  const count = (test: (type: string) => boolean) => files.filter(file => test(file.contentType)).length;
  const received = typeof c.receivedOn === 'string' ? c.receivedOn : null;
  const lines = [
    `Claim ${claimNumber(Number(c.number))}: ${KIND_WORDS[c.kind] ?? c.kind} · status ${words(String(c.status))} · on the workspace for ${days} day${days === 1 ? '' : 's'}.`,
    `Happened: ${c.occurredOn ?? 'not set'} · where: ${text(c.location)}`,
    `What happened: ${text(c.description)}`,
    `Parties: driver ${text(c.driverName)} · truck ${text(c.truckNumber)} · dispatcher ${text(c.dispatcherName)} · broker ${c.broker ?? 'not set'} · broker’s claims contact ${text(c.brokerContact)} · load ${text(c.loadNumber)}`,
    `Amounts (USD): claimed ${money(c.amountClaimed)} · deductible ${money(policy?.deductible)} · insurer’s reserve ${money(c.reserveAmount)} · paid ${paid.size ? [...paid].map(([payer, amount]) => `${words(payer)} ${amount}`).join(', ') : 'none'}`,
    `Policy: ${policy ? `${words(policy.kind)} · insurer ${policy.insurer} · in force on the day: ${detail.policyInForce === null ? 'unknown' : detail.policyInForce ? 'yes' : 'no'}` : 'not chosen'}`,
    `Insurer’s claim number: ${c.insurerClaimNumber ? 'yes' : 'no'} · adjuster: ${c.adjuster ? 'yes' : 'no'}`,
    `Dates: formal claim received ${received ?? 'not set'} · insurer notified ${c.insurerNotifiedOn ?? 'not set'}${c.insurerNotifiedHow ? ` (${words(String(c.insurerNotifiedHow))})` : ''} · respond by ${c.respondBy ?? 'not set'}${c.respondWhat ? ` (${text(c.respondWhat)})` : ''}${c.nextRespondBy ? ` · then ${c.nextRespondBy} (${text(c.nextRespondWhat)})` : ''}`,
    ...(c.kind === 'CARGO' && received ? [`Due under 49 CFR 370 (counted by the workspace; quote these, never count dates yourself): acknowledge in writing by ${plusDays(received, 30)} · pay, decline or make an offer by ${plusDays(received, 120)}`] : []),
    `Needs: ${(detail.evidence as { item: string; state: string }[]).map(item => `${words(item.item)} ${item.state === 'HAVE' ? 'have' : item.state === 'NEEDED' ? 'STILL NEEDED' : 'not needed'}`).join(' · ') || 'nothing listed'}`,
    `Files: ${count(type => type === 'image/jpeg')} photos, ${count(type => type === 'application/pdf')} PDFs, ${count(type => type.startsWith('video/'))} videos${tags.size ? `; tagged ${[...tags].map(([item, n]) => `${words(item)} ${n}`).join(', ')}` : ''} (never their names or contents)`,
    `Driver charge: ${words(String(c.chargeDecision ?? 'UNDECIDED'))}${c.chargeBasis ? ` · basis ${words(String(c.chargeBasis))}` : ''} · driver told: ${c.driverToldOn ? 'yes' : 'no'} · disputed: ${c.disputed ? 'yes' : 'no'}`,
    `Safety accident linked: ${c.incidentId ? 'yes' : 'no'}`,
    // The newest 20 correspondence entries, oldest first, notes cut short.
    ...(detail.correspondence as { on: string; direction: string; party: string | null; what: string | null; amount: number | null; note: string | null }[]).slice(0, 20).reverse().map(item =>
      `Correspondence ${item.on}: ${words(item.direction)} · ${words(item.party)} · ${text(item.what, 200)}${item.amount !== null ? ` · ${item.amount}` : ''}${item.note ? ` · note: ${text(item.note, 300)}` : ''}`),
  ];
  // The timeline, oldest first (the newest 200): left out from the oldest when the question is too long, and said so. A hold's
  // reason (it may name an attorney or a case) is never sent, only that a hold began or ended.
  const timeline = (detail.events as { event: string; note: string | null; createdAt: string }[]).slice(0, 200).reverse().map(item =>
    `Timeline ${new Date(item.createdAt).toISOString().slice(0, 10)}: ${words(item.event)}${item.note && !item.event.startsWith('HOLD') ? `: ${text(item.note, 300)}` : ''}`);
  return { head: lines, timeline };
}

interface ReportRow { id: string; number: number; status: string; kind: string | null; claimId: string | null; claimNumber: number | null; purpose: string | null; createdAt: Date;
  chatDriver: string | null; reportDriver: string | null; senderName: string | null; chatTitle: string | null;
  /** Marked Not a claim by a tap in the group, which the claims manager can still take (as ClaimReportsService.assertOpen). */
  openAfterTap: boolean }
interface ClaimRow { id: string; number: number; kind: string; status: string; version: number; held: boolean; driverName: string | null; dispatcherName: string | null; brokerContact: string | null;
  adjuster: string | null; linkedDriver: string | null }
interface MessageRow { purpose?: string | null; text: string | null; senderName: string | null; senderTelegramId: string | null; sentAt: Date; photos: number; pdfs: number; videos: number }

@Injectable()
export class ClaimsCoDriverService {
  constructor(private readonly db: DataSource, private readonly claude: ClaudeClient, private readonly claims: ClaimsService) {}
  /** Slice 2: a claim's number, status, whether it is in suit or under a hold (Co-driver reads nothing about one), its version and its names. */
  private async claimRow(id: string): Promise<ClaimRow | null> {
    const [row]: ClaimRow[] = await this.db.query(`SELECT c.id, c.number, c.kind, c.status, c.version, (c.status = 'IN_SUIT' OR c."holdAt" IS NOT NULL) AS held,
      c."driverName", c."dispatcherName", c."brokerContact", c.adjuster, d."firstName" || ' ' || d."lastName" AS "linkedDriver"
      FROM claims c LEFT JOIN drivers d ON d.id = c."driverId" WHERE c.id = $1`, [id]);
    return row ?? null;
  }
  /** The names a claim and its own reports carry, masked as whole values and word by word. */
  private async claimNames(claim: ClaimRow): Promise<{ party: string[]; titles: string[] }> {
    const rows: { name: string | null; title: string | null }[] = await this.db.query(`SELECT DISTINCT unnest(ARRAY[ch."driverName", r."driverName", r."senderName", m."senderName"]) AS name, ch.title
      FROM claim_reports r JOIN claim_chats ch ON ch.id = r."chatId" LEFT JOIN claim_report_messages m ON m."reportId" = r.id WHERE r."claimId" = $1`, [claim.id]);
    return { party: [claim.driverName, claim.dispatcherName, claim.brokerContact, claim.adjuster, claim.linkedDriver, ...rows.map(row => row.name)].flatMap(value => value && value.trim().length >= 3 ? [value.trim()] : []),
      titles: rows.flatMap(row => row.title ? [row.title] : []) };
  }
  private refuseHeld(claim: ClaimRow, began = false) {
    if (!claim.held) return;
    const label = claimNumber(claim.number);
    throw new ConflictException({ reason: 'ON_HOLD', message: began ? `${label} was put on hold since this conversation began. Start a new conversation; Co-driver won’t read ${label} while it’s on hold. Nothing was sent.`
      : `${label} is ${claim.status === 'IN_SUIT' ? 'in suit' : 'on hold'}: Co-driver doesn’t read it. Sending a claim ${claim.status === 'IN_SUIT' ? 'in suit' : 'under a litigation hold'} to an outside service is the attorney’s call. Nothing was sent.` });
  }
  /** The claims manager and everyday administrators; never the GM (designed separately), the emergency administrator or anyone else. */
  private allow(user: User) {
    if (user.status !== UserStatus.ACTIVE || !ASKERS.includes(user.role) || user.emergency) throw new ForbiddenException();
  }
  private async on() {
    const settings = await claimsCoDriverState(this.db);
    if (!settings.on) throw new ConflictException('Co-driver for claims is off.');
    return settings;
  }
  private async askedToday(q: Pick<DataSource, 'query'>, userId: string): Promise<number> {
    const [row]: { n: number }[] = await q.query(`SELECT count(*)::integer AS n FROM co_driver_uses WHERE "userId" = $1 AND kind = 'CLAIMS'
      AND "createdAt" >= (date_trunc('day', now() AT TIME ZONE 'America/New_York') AT TIME ZONE 'America/New_York') AND outcome IS DISTINCT FROM 'LIMIT' AND outcome IS DISTINCT FROM 'STOPPED'`, [userId]);
    return row?.n ?? 0;
  }
  private async report(id: string): Promise<ReportRow | null> {
    const [row]: ReportRow[] = await this.db.query(`SELECT r.id, r.number, r.status, r.kind, r."claimId", c.number AS "claimNumber", ch.purpose, r."createdAt", ch."driverName" AS "chatDriver",
      r."driverName" AS "reportDriver", r."senderName", ch.title AS "chatTitle",
      (r.status = 'NOT_A_CLAIM' AND r.answer = 'NOT_A_CLAIM' AND r."decidedBy" IS NULL) AS "openAfterTap"
      FROM claim_reports r JOIN claim_chats ch ON ch.id = r."chatId" LEFT JOIN claims c ON c.id = r."claimId" WHERE r.id = $1`, [id]);
    return row ?? null;
  }
  private async messages(reportId: string): Promise<MessageRow[]> {
    return this.db.query(`SELECT (SELECT ch.purpose FROM claim_reports r JOIN claim_chats ch ON ch.id = r."chatId" WHERE r.id = m."reportId") AS purpose, m.text, m."senderName", m."senderTelegramId"::text AS "senderTelegramId", m."sentAt",
      (SELECT count(*)::int FROM claim_report_photos p WHERE p."messageId" = m.id AND p."contentType" = 'image/jpeg') AS photos,
      (SELECT count(*)::int FROM claim_report_photos p WHERE p."messageId" = m.id AND p."contentType" = 'application/pdf') AS pdfs,
      (SELECT count(*)::int FROM claim_report_photos p WHERE p."messageId" = m.id AND p."contentType" LIKE 'video/%') AS videos
      FROM claim_report_messages m WHERE m."reportId" = $1 ORDER BY m."sentAt" DESC, m."telegramMessageId" DESC LIMIT ${MESSAGES_MAX}`, [reportId]).then((rows: MessageRow[]) => rows.reverse());
  }
  /** A report Co-driver may fill a new claim from: waiting, not taken into a claim or marked Not a claim. */
  private refuseHandled(report: ReportRow) {
    const label = reportNumber(report.number);
    if (report.status === 'CLAIMED' || report.status === 'ADDED')
      throw new ConflictException({ message: `${label} is already in ${claimNumber(report.claimNumber ?? 0)}, so Co-driver won’t fill in a new claim from it. Nothing was sent.`, reason: 'IN_CLAIM', claimId: report.claimId, claimNumber: claimNumber(report.claimNumber ?? 0) });
    if (report.status === 'NOT_A_CLAIM' && !report.openAfterTap) throw new ConflictException({ message: 'A report marked Not a claim can’t start one. Nothing was sent.', reason: 'NOT_A_CLAIM' });
  }

  /** What the panel shows before a question: on, connected, today's and the month's use, and the report chip. Reads nothing for Claude. */
  async state(user: User, query: ClaimsStateQuery = {}) {
    this.allow(user);
    const settings = await this.on();
    const [month]: { used: number }[] = await this.db.query(`SELECT COALESCE((SELECT "claimsCoDriver" FROM claude_usage WHERE month = date_trunc('month', now() AT TIME ZONE 'America/New_York')::date), 0) AS used`);
    let report = null;
    if (query.reportId) {
      const row = await this.report(query.reportId);
      if (row) {
        const [words]: { n: number }[] = await this.db.query(`SELECT count(*)::int AS n FROM claim_report_messages WHERE "reportId" = $1 AND btrim(coalesce(text, '')) <> ''`, [row.id]);
        report = { id: row.id, number: reportNumber(row.number), status: row.status, claimId: row.claimId, claimNumber: row.claimNumber ? claimNumber(row.claimNumber) : null, hasWords: words.n > 0 };
      }
    }
    // Slice 2: the claim on the page, its chip; one in suit or on hold says Co-driver doesn't read it.
    const row = query.claimId ? await this.claimRow(query.claimId) : null;
    const claim = row && { id: row.id, number: claimNumber(row.number), kind: row.kind, status: row.status, held: row.held, inSuit: row.status === 'IN_SUIT', version: row.version, open: OPEN_CLAIM_STATUSES.includes(row.status as ClaimStatus) };
    return { connected: this.claude.connected, usedToday: await this.askedToday(this.db, user.id), daily: settings.daily, monthFull: month.used >= settings.limit, monthLimit: settings.limit,
      perConversation: CLAIMS_PER_CONVERSATION, canSettings: user.role === Role.SYSTEM_ADMIN, report, claim };
  }

  /**
   * One question. Refusals come first and send nothing: off, not connected, the conversation full, a password, a report already
   * handled or with no words, too many at once, the person's daily limit, the month's limit. Then Claude, with Stop.
   */
  async ask(user: User, dto: ClaimsAskDto, signal?: AbortSignal) {
    this.allow(user);
    const settings = await this.on();
    if (!this.claude.connected) throw new ServiceUnavailableException('Claude isn’t connected, so Co-driver can’t answer.');
    if (dto.history.length >= CLAIMS_PER_CONVERSATION) throw new BadRequestException('Start a new conversation to ask more.');
    if (secretIn(dto.question) || dto.history.some(turn => secretIn(turn.question) || secretIn(turn.answer) === 'PASSWORD')) throw new BadRequestException('This looks like a password. Remove it first; nothing was sent.');
    if ([dto.reportId, dto.claimId].filter(Boolean).length > 1) throw new BadRequestException('Co-driver reads one page at a time. Nothing was sent.');
    // Slice 2: the claim on the page, or the one this conversation began on. One in suit or on hold is never read, and a conversation
    // about a claim put on hold since is refused, so its earlier turns are never sent again.
    const claimRow = dto.claimId ? await this.claimRow(dto.claimId) : null;
    if (dto.claimId && !claimRow) throw new NotFoundException('This claim isn’t here any more. Nothing was sent.');
    if (claimRow) this.refuseHeld(claimRow);
    // Checked whenever it is named, with or without a claim on the page.
    const claimFrom = dto.claimFrom ? await this.claimRow(dto.claimFrom) : null;
    if (claimFrom) this.refuseHeld(claimFrom, true);
    const report = dto.reportId ? await this.report(dto.reportId) : null;
    if (dto.reportId && !report) throw new NotFoundException('This report isn’t here any more. Nothing was sent.');
    if (report) this.refuseHandled(report);
    // A claim's own reports: their newest messages, oldest first.
    const claimReports: { id: string }[] = claimRow ? await this.db.query(`SELECT id FROM claim_reports WHERE "claimId" = $1`, [claimRow.id]) : [];
    const messages = report ? await this.messages(report.id)
      : claimReports.length ? (await Promise.all(claimReports.map(row => this.messages(row.id)))).flat().sort((a, b) => new Date(a.sentAt).getTime() - new Date(b.sentAt).getTime()).slice(-MESSAGES_MAX) : [];
    const claimDetail = claimRow ? await this.claims.detail(user, claimRow.id) : null;
    // Read again with the detail: a hold or a suit set since the first read is refused the same way.
    const detailClaim = (claimDetail?.claim ?? {}) as Record<string, unknown>;
    if (claimDetail && (detailClaim.status === 'IN_SUIT' || detailClaim.holdAt)) this.refuseHeld({ ...claimRow!, held: true, status: String(detailClaim.status) });
    const claimNames = claimRow ? await this.claimNames(claimRow) : claimFrom ? await this.claimNames(claimFrom) : { party: [], titles: [] };
    // The claim's load, insurer-claim and policy numbers always go as marks, however short.
    const policyNumber = claimDetail ? (claimDetail.policies.find((item: { id: string }) => item.id === detailClaim.policyId) as { policyNumber?: string } | undefined)?.policyNumber : undefined;
    const numbers = [detailClaim.loadNumber, detailClaim.insurerClaimNumber, policyNumber].flatMap(value => typeof value === 'string' && value.trim() ? [value.trim()] : []);
    // With the chip removed, the report the conversation began on still lends its names, so earlier answers (shown with them) are masked.
    const named = !report && dto.namesFrom ? await this.report(dto.namesFrom) : null;
    // A report the conversation began on that has since become a claim put on hold: its earlier turns are never sent again.
    if (named?.claimId) { const became = await this.claimRow(named.claimId); if (became) this.refuseHeld(became, true); }
    const nameRows: { senderName: string | null }[] = named ? await this.db.query(`SELECT DISTINCT "senderName" FROM claim_report_messages WHERE "reportId" = $1`, [named.id]) : [];
    await this.cleanUp();
    if (report && !messages.some(message => message.text?.trim()))
      throw new ConflictException({ message: `${reportNumber(report.number)} has no words to fill in from. Fill in the form yourself. Nothing was sent or counted.`, reason: 'NO_WORDS' });
    await onboardingLimit(this.db, 'claims-co-driver:' + user.id, 20, 900).catch((error: unknown) => {
      throw error instanceof HttpException && error.getStatus() === 429 ? new HttpException('Too many questions at once. Wait a few minutes.', 429) : error;
    });

    // Masking: every name the workspace knows, drivers' names, the group's driver and the names written on the report, as whole values.
    const known = await knownNames(this.db);
    const [drivers]: { names: string[] }[] = await this.db.query(`SELECT coalesce(array_agg(n), '{}') AS names FROM (SELECT "firstName"::text AS n FROM drivers UNION SELECT "lastName" FROM drivers
      UNION SELECT "driverName" FROM claim_chats WHERE "driverName" IS NOT NULL) x WHERE n IS NOT NULL`);
    const source = report ?? named;
    const party = [...new Set([source?.chatDriver, source?.reportDriver, source?.senderName, ...messages.map(message => message.senderName), ...nameRows.map(row => row.senderName), ...claimNames.party]
      .flatMap(value => value && value.trim().length >= 3 ? [value.trim()] : []))].sort((a, b) => b.length - a.length);
    // The report's or claim's own names go both as whole values and word by word (with their other spellings), like every name the workspace knows.
    const marks = new Marks([...known.people, ...(drivers?.names ?? []), ...party], [...known.groups, ...(source?.chatTitle ? [source.chatTitle] : []), ...claimNames.titles], party, numbers);
    const staffIds = new Set((await this.db.query(`SELECT "chatId" FROM staff_telegram_links WHERE "chatId" = ANY($1::text[])`,
      [messages.flatMap(message => message.senderTelegramId ? [message.senderTelegramId] : [])]) as { chatId: string }[]).map(row => row.chatId));
    const role = (message: MessageRow) => message.senderTelegramId && staffIds.has(message.senderTelegramId) ? 'staff' : (message.purpose ?? report?.purpose) === 'DRIVER' ? 'the driver (or someone the bot doesn’t know)' : 'someone in the group';
    const claimText = claimDetail ? claimLines(claimDetail, marks, new Date()) : null;
    const messageItems = messages.map(message => {
      const files = [message.photos && `${message.photos} photo${message.photos === 1 ? '' : 's'}`, message.pdfs && `${message.pdfs} PDF${message.pdfs === 1 ? '' : 's'}`, message.videos && `${message.videos} video${message.videos === 1 ? '' : 's'}`].filter(Boolean);
      const words = message.text?.trim() ? marks.mask(message.text.trim()).replace(/\s*\n\s*/g, ' / ') : '';
      return `- ${role(message)} (${time(new Date(message.sentAt))})${files.length ? ` [${files.join(', ')}; never sent]` : ''}: ${words || '(no words)'}`;
    });
    const head = report ? [`Report ${reportNumber(report.number)} from ${report.purpose === 'DRIVER' ? 'a truck’s Telegram group' : 'a Telegram group'}, started ${eastern(new Date(report.createdAt))} (US Eastern).`,
      `Kind chosen in the group: ${report.kind ? KIND_WORDS[report.kind] ?? report.kind : 'not chosen'}.`, 'The manager is on New claim, started from this report. Its messages, oldest first:']
      : claimText ? claimText.head : [];
    // On a claim, its timeline (oldest first) and then its reports' messages: over the budget the oldest go first, timeline first.
    const timeline = claimText?.timeline ?? [];
    const items = [...timeline, ...(claimDetail && messageItems.length ? ['Messages of its reports from Telegram, oldest first:', ...messageItems] : messageItems)];
    const turns = dto.history.map((turn, i) => [`Earlier question ${i + 1}: ${marks.mask(turn.question)}`, `Your earlier answer ${i + 1}: ${marks.mask(turn.answer)}`]);
    const fitted = fitContent({ head: () => head, items, tail: [], turns, question: [`Question: ${marks.mask(dto.question)}`],
      itemsLeftOut: n => claimDetail ? `[${n} earlier timeline entr${n === 1 ? 'y or message' : 'ies or messages'} left out]` : `[${n} earlier message${n === 1 ? '' : 's'} left out]` });
    if (!fitted) throw new BadRequestException('This is too long for Co-driver to read. Start a new conversation and ask again; nothing was sent.');
    const sent = fitted.text, leftItems = items.length - fitted.keptItems, leftTurns = turns.length - fitted.keptTurns;
    const read = report ? [`${reportNumber(report.number)}’s ${fitted.keptItems} message${fitted.keptItems === 1 ? '' : 's'}, masked`]
      : claimRow ? [`${claimNumber(claimRow.number)}’s fields, names as placeholders`, ...(messages.length ? [`${Math.min(messageItems.length, fitted.keptItems)} report message${Math.min(messageItems.length, fitted.keptItems) === 1 ? '' : 's'}, masked`] : [])] : ['your question'];
    const [{ total }]: { total: number }[] = report || claimReports.length ? await this.db.query(`SELECT count(*)::int AS total FROM claim_report_messages WHERE "reportId" = ANY($1::uuid[])`,
      [report ? [report.id] : claimReports.map(row => row.id)]) : [{ total: 0 }];
    if (total > messages.length) read.push(`not the ${total - messages.length} oldest message${total - messages.length === 1 ? '' : 's'} (only the newest ${MESSAGES_MAX} are read)`);
    if (leftItems && claimDetail) {
      const leftTimeline = Math.min(leftItems, timeline.length), leftMessages = Math.max(0, leftItems - timeline.length - (messageItems.length ? 1 : 0));
      if (leftTimeline) read.push(`not the ${leftTimeline} oldest timeline entr${leftTimeline === 1 ? 'y' : 'ies'} (too long)`);
      if (leftMessages) read.push(`not the ${leftMessages} oldest report message${leftMessages === 1 ? '' : 's'} (too long)`);
    } else if (leftItems) read.push(`not the ${leftItems} oldest message${leftItems === 1 ? '' : 's'} (too long)`);
    if (leftTurns) read.push(`not the ${leftTurns} earliest question${leftTurns === 1 ? '' : 's'} of this conversation (too long)`);

    // The person's daily limit and the month's, counted together under a per-person lock so two tabs can't both pass.
    const page = report ? 'NEW_CLAIM' : claimRow ? 'CLAIM' : 'NONE';
    const reserved = await this.db.transaction(async em => {
      await em.query(`SELECT pg_advisory_xact_lock(hashtext($1))`, ['claims-co-driver:' + user.id]);
      const record = (outcome: string | null) => em.query(`INSERT INTO co_driver_uses ("userId", kind, page, "reportId", "claimId", outcome) VALUES ($1, 'CLAIMS', $2, $3, $4, $5) RETURNING id`,
        [user.id, page, report?.id ?? null, claimRow?.id ?? null, outcome]) as Promise<{ id: string }[]>;
      if (await this.askedToday(em, user.id) >= settings.daily) { await record('LIMIT'); return { refused: 'DAILY' as const }; }
      const month = await reserveClaimsCoDriver(em, settings.limit);
      if (!month) { await record('LIMIT'); return { refused: 'MONTH' as const }; }
      const [use] = await record(null);
      return { useId: use.id, month };
    });
    if ('refused' in reserved) throw new ConflictException(reserved.refused === 'DAILY'
      ? `You’ve asked today’s ${settings.daily}. It resets at midnight US Eastern. Nothing was sent.`
      : `This month’s ${settings.limit} claims questions are used. Ask an administrator to raise the limit in Settings › Claude. Nothing was sent.`);

    // Last check before anything goes: a claim put on hold or in suit while this question was being built gives its use back.
    const [stillHeld]: { held: boolean }[] = claimRow ? await this.db.query(`SELECT (status = 'IN_SUIT' OR "holdAt" IS NOT NULL) AS held FROM claims WHERE id = $1`, [claimRow.id]) : [];
    if (stillHeld?.held) {
      await settleClaimsCoDriver(this.db, reserved.month, 'STOPPED');
      await this.db.query(`UPDATE co_driver_uses SET outcome = 'STOPPED' WHERE id = $1`, [reserved.useId]);
      this.refuseHeld({ ...claimRow!, held: true });
    }
    const priced = await this.claude.claimsCoDriver(sent, signal);
    const result = priced.result;
    const outcome = 'fallback' in result ? result.fallback : 'ANSWERED';
    if (outcome === 'STOPPED') await settleClaimsCoDriver(this.db, reserved.month, 'STOPPED');
    else if (outcome !== 'ANSWERED') await settleClaimsCoDriver(this.db, reserved.month, 'FAILED');
    const cost = roundCost(priced.cost ?? (outcome === 'ANSWERED' ? CO_DRIVER_COST_PER_QUESTION : 0));
    await this.db.query(`UPDATE co_driver_uses SET outcome = $2, cost = $3 WHERE id = $1`, [reserved.useId, outcome, cost]);
    const usedToday = await this.askedToday(this.db, user.id);
    // The claims manager never sees a cost (the user's decision Dec 17); administrators do.
    const shown = user.role === Role.SYSTEM_ADMIN ? { cost } : {};
    if ('fallback' in result) return { useId: reserved.useId, outcome, sent, read, usedToday, daily: settings.daily, ...shown };
    const values = marks.map;
    // Only on New claim from a report, and only the fixed list of fields; the driver, truck and MC stay as the group gives them.
    const originals = messages.flatMap(message => message.text ? [{ text: message.text, at: new Date(message.sentAt) }] : []);
    // Slice 2: on an open claim, Fill in details may change only what happened, where, the load number and the broker's contact
    // (never the kind), and each field carries what the claim had when Co-driver read it, so the form can tell a change made since.
    const current = (claimDetail?.claim ?? {}) as Record<string, unknown>;
    const claimOpen = !!claimDetail && OPEN_CLAIM_STATUSES.includes(current.status as ClaimStatus);
    const fill = report ? preparedFields(result.fill, values, originals)
      : claimOpen ? preparedFields({ ...result.fill, kind: undefined }, values, originals).map(item => ({ ...item, was: String(current[item.field] ?? '') })) : [];
    return { useId: reserved.useId, outcome, answer: { answer: putBackMarks(result.answer, values), steps: result.steps.map(step => putBackMarks(step, values)) },
      fill, report: report && { id: report.id, number: reportNumber(report.number) }, claim: claimRow && { id: claimRow.id, number: claimNumber(claimRow.number), version: Number(detailClaim.version ?? claimRow.version) },
      sent, read, usedToday, daily: settings.daily, ...shown };
  }

  private cleanedOn = '';
  /** Claims rows older than 13 months go, at most once a day per instance, as IT's do (so they go even while IT's Co-driver is off). */
  private async cleanUp() {
    const today = new Date().toISOString().slice(0, 10);
    if (this.cleanedOn === today) return;
    this.cleanedOn = today;
    await this.db.query(`DELETE FROM co_driver_uses WHERE kind = 'CLAIMS' AND "createdAt" < now() - make_interval(months => 13)`).catch(() => { this.cleanedOn = ''; });
  }

  /**
   * Slice 2: Save as a note. The text the manager kept from their own answer about this claim goes on its timeline as a note, marked
   * as from Co-driver and checked by them. Never on a claim in suit or on hold; the claim's version must match.
   */
  async note(user: User, dto: ClaimsNoteDto) {
    this.allow(user);
    await this.on();
    const [use] = await this.db.query(`SELECT 1 FROM co_driver_uses WHERE id = $1 AND "userId" = $2 AND kind = 'CLAIMS' AND "claimId" = $3 AND page = 'CLAIM' AND outcome = 'ANSWERED'`, [dto.useId, user.id, dto.claimId]);
    if (!use) throw new NotFoundException();
    if (secretIn(dto.text)) throw new BadRequestException('This looks like a password or code. Remove it before saving.');
    await onboardingLimit(this.db, 'claims-co-driver-note:' + user.id, 60, 900);
    return this.db.transaction(async em => {
      const [claim]: { version: number; held: boolean }[] = await em.query(`SELECT version, (status = 'IN_SUIT' OR "holdAt" IS NOT NULL) AS held FROM claims WHERE id = $1 FOR UPDATE`, [dto.claimId]);
      if (!claim) throw new NotFoundException();
      if (claim.held) throw new ConflictException({ reason: 'ON_HOLD', message: 'This claim is in suit or on hold: talk to the attorney before writing anything about it. Nothing was saved.' });
      if (claim.version !== dto.version) throw new ConflictException('This claim changed meanwhile. Reload and try again.');
      const [saved] = await updatedRows<{ version: number }>(em, `UPDATE claims SET version = version + 1, "lastChangeAt" = now(), "updatedAt" = now() WHERE id = $1 RETURNING version`, [dto.claimId]);
      await em.query(`INSERT INTO claim_events ("claimId", event, note, metadata, "actorId", "fromCoDriver") VALUES ($1, 'NOTE', $2, $3, $4, true)`,
        [dto.claimId, dto.text.trim(), { coDriver: { checkedBy: `${user.firstName} ${user.lastName}`.trim() } }, user.id]);
      await em.query(`UPDATE co_driver_uses SET prepared = true WHERE id = $1`, [dto.useId]);
      return { version: saved.version };
    });
  }

  /** Useful or Not useful on one of your own claims answers. */
  async useful(user: User, id: string, dto: CoDriverUsefulDto) {
    this.allow(user);
    await this.on();
    const rows = await updatedRows(this.db, `UPDATE co_driver_uses SET useful = $3 WHERE id = $1 AND "userId" = $2 AND kind = 'CLAIMS' AND outcome = 'ANSWERED' RETURNING id`, [id, user.id, dto.useful]);
    if (!rows.length) throw new NotFoundException();
    return { useful: dto.useful };
  }
}

@Controller()
export class ClaimsCoDriverController {
  constructor(private readonly coDriver: ClaimsCoDriverService) {}
  @Roles(...ASKERS) @Get('claims-co-driver') state(@Req() req: AuthRequest, @Query() query: ClaimsStateQuery) { return this.coDriver.state(req.currentUser, query); }
  @Roles(...ASKERS) @Post('claims-co-driver/ask') @HttpCode(200)
  ask(@Req() req: AuthRequest, @Res({ passthrough: true }) res: Response, @Body() dto: ClaimsAskDto) {
    const stop = new AbortController();
    res.on('close', () => { if (!res.writableEnded) stop.abort(); });
    return this.coDriver.ask(req.currentUser, dto, stop.signal);
  }
  @Roles(...ASKERS) @Post('claims-co-driver/note') @HttpCode(200) note(@Req() req: AuthRequest, @Body() dto: ClaimsNoteDto) { return this.coDriver.note(req.currentUser, dto); }
  @Roles(...ASKERS) @Post('claims-co-driver/uses/:id/useful') @HttpCode(200) useful(@Req() req: AuthRequest, @Param('id', ParseUUIDPipe) id: string, @Body() dto: CoDriverUsefulDto) { return this.coDriver.useful(req.currentUser, id, dto); }
}
