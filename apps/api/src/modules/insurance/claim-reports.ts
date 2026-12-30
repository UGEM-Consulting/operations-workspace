import { randomUUID } from 'node:crypto';
import { JOB_RULES, noteJobFailure, skipJobRun, trackJob, unfinishedJobRun } from '../health/job-runs';
import { BadRequestException, BeforeApplicationShutdown, ConflictException, OnApplicationBootstrap, Injectable, NotFoundException, ServiceUnavailableException } from '@nestjs/common';
import { Type } from 'class-transformer';
import { ArrayMaxSize, IsArray, IsBoolean, IsIn, IsInt, IsOptional, IsString, IsUUID, Matches, MaxLength, Min, MinLength, ValidateIf, ValidateNested } from 'class-validator';
import { DataSource, EntityManager } from 'typeorm';
import { updatedRows } from '../../common/changed-rows';
import type { FileResult } from '../documents/documents.service';
import { cleanJpeg } from '../documents/images';
import { inspectPdf } from '../documents/certificate';
/**
 * A report's photo, PDF or video, fetched from Telegram and stored under the claim before the transaction that records it. Only
 * its fingerprint and size are kept in memory (a video can be 20 MB).
 */
export interface ReportFile { id: string; sourceId: string; sha256: string; byteSize: number; pageCount: number | null; contentType: StoredType; fileName: string | null; durationSeconds: number | null }
import { onboardingLimit } from '../onboarding/rate-limit';
import { oneLine, text } from '../safety/dto-helpers';
import { looksLikeSsn, NoSsn } from '../safety/pii';
import { claimFileKey, LINK_SECONDS, reportPhotoKey, reportVideoKey, StorageService, type StoredType } from '../storage/storage.service';
import { sha256 } from '../documents/images';
import { continueEarlier, forgetMessages, hasAccidentSteps, readSettings, reportNumber } from '../updates/claim-intake';
import { releaseDraft, reserveTranslate, translateState } from '../updates/claude';
import { isRecoveryChat, recoveryChatSql } from '../updates/groups';
import { KYRGYZ_CHECKED, type ReportLang } from '../updates/language';
import { checkedKeywords, MAX_KEYWORD_LENGTH, MAX_KEYWORDS } from '../updates/keywords';
import { MAX_TELEGRAM_PDF_BYTES, MAX_TELEGRAM_VIDEO_BYTES, TelegramClient, TelegramError } from '../updates/telegram.client';
import { UpdatesService } from '../updates/updates.service';
import { ClaimBot } from '../updates/claim-bot';
import type { User } from '../users/user.entity';
import { claimEvent, claimNumber, insertClaimFile } from './claims';
import { OPEN_CLAIM_STATUSES, OPEN_STATUSES_SQL, type ClaimStatus } from './insurance.dto';
import { alertAccident } from '../updates/accident-alert';
import { requireClaims } from './company-docs';

/** At most this many of a report's photos are copied into a claim, fetched together (each waits at most 10 seconds). */
export const MAX_REPORT_PHOTOS = 20;
/** How long a fetch of a report's video holds its lease (section 54): longer than the 90-second download and the store after it. */
const FETCH_LEASE_SECONDS = 180;
/** Failed runs of the claim video job before a video is noted as not kept. */
const VIDEO_TRIES = 10;
/** Someone else is fetching this video now (the claim video job tries on its next run). */
class VideoBusy extends Error {}
/** How long a page waits for a first fetch from Telegram before answering pending: well inside the BFF's 90 seconds. */
const PLAY_WAIT_MS = 20_000;
/** Failures that came from Telegram (not storage), so the timeline says which. */
const FROM_TELEGRAM = new WeakSet<object>();
type KeptVideo = { id: string; fileId: string; contentType: StoredType; notKept: string | null; keptAt: Date | null };
/** Telegram says a video is larger than a bot may fetch: the only failure that marks a video too large. */
class VideoTooLarge extends BadRequestException { constructor() { super('This video is too large for the bot to keep (over 20 MB).'); } }
/** What Telegram sent isn't an MP4 or MOV file: it never will be, so the claim video job doesn't try it again. */
class NotAVideo extends BadRequestException { constructor() { super('This file isn’t a video the workspace can play.'); } }
const videoName = (contentType: string) => contentType === 'video/quicktime' ? 'video.mov' : 'video.mp4';
export class NotAClaimDto {
 @IsInt() @Min(1) version!: number;
 @text() @IsString() @MinLength(1, { message: 'Say why it isn’t a claim.' }) @MaxLength(500) @NoSsn() reason!: string;
}
export class AddToClaimDto { @IsInt() @Min(1) version!: number; @IsUUID() claimId!: string; }
export class ClaimChatDto {
 @IsInt() @Min(1) version!: number;
 @IsBoolean() enabled!: boolean;
 @IsOptional() @IsIn(['DRIVER', 'OTHER']) purpose?: 'DRIVER' | 'OTHER';
 @oneLine() @IsOptional() @IsString() @MaxLength(120) @NoSsn() driverName?: string;
 /** Section 57: Safety's driver, picked instead of typed; the name (and the truck, when none is given) comes from Safety. */
 @IsOptional() @ValidateIf((_o, v) => v !== null) @IsUUID() driverId?: string | null;
 @oneLine() @IsOptional() @IsString() @MaxLength(40) truckNumber?: string;
 @IsOptional() @ValidateIf((_o, v) => v !== null) @IsUUID() mcId?: string | null;
}
/** The photos that help for each kind (section 53): short lines the claims manager writes. */
export class PhotoListsDto {
 @IsArray() @ArrayMaxSize(8) @IsString({ each: true }) @MaxLength(120, { each: true }) CARGO!: string[];
 @IsArray() @ArrayMaxSize(8) @IsString({ each: true }) @MaxLength(120, { each: true }) AUTO_LIABILITY!: string[];
 @IsArray() @ArrayMaxSize(8) @IsString({ each: true }) @MaxLength(120, { each: true }) OWN_EQUIPMENT!: string[];
}
/** Section 66: what Draft with Claude may draft (never the accident first steps: safety instructions written by people). */
export const DRAFTABLE = ['pinText', 'CARGO', 'AUTO_LIABILITY', 'OWN_EQUIPMENT'] as const;
/** The claims manager's own words in one language. A box left out or empty uses English; unchecked: saved drafts nobody marked checked. */
export class OneLanguageWordsDto {
 @text() @IsOptional() @IsString() @MaxLength(600) @NoSsn() pinText?: string;
 @text() @IsOptional() @IsString() @MaxLength(400) @NoSsn() accidentSteps?: string;
 @IsOptional() @ValidateNested() @Type(() => PhotoListsDto) photoLists?: PhotoListsDto;
 @IsOptional() @IsArray() @ArrayMaxSize(4) @IsIn(DRAFTABLE, { each: true }) unchecked?: string[];
}
export class LanguageWordsDto {
 @IsOptional() @ValidateNested() @Type(() => OneLanguageWordsDto) ru?: OneLanguageWordsDto;
 @IsOptional() @ValidateNested() @Type(() => OneLanguageWordsDto) ky?: OneLanguageWordsDto;
}
export class DraftWordsDto {
 @IsIn(['ru', 'ky']) language!: 'ru' | 'ky';
 @IsIn(DRAFTABLE) field!: typeof DRAFTABLE[number];
 /** The English as it is in the form now, saved or not; left out, the saved English is drafted from. */
 @text() @IsOptional() @IsString() @MaxLength(1200) @NoSsn() english?: string;
}
export class ReportKindDto { @IsInt() @Min(1) version!: number; @IsIn(['CARGO', 'AUTO_LIABILITY', 'OWN_EQUIPMENT', 'OTHER']) kind!: 'CARGO' | 'AUTO_LIABILITY' | 'OWN_EQUIPMENT' | 'OTHER'; }
export class ClaimSettingsDto {
 @IsInt() @Min(1) version!: number;
 // Section 53's helper. Each may be left out (an older page), which keeps what is saved.
 @IsOptional() @IsBoolean() askKeyword?: boolean;
 @IsOptional() @IsBoolean() askKind?: boolean;
 @IsOptional() @IsBoolean() askFollowUp?: boolean;
 @IsOptional() @IsBoolean() showStatus?: boolean;
 @IsOptional() @IsBoolean() pinOn?: boolean;
 @text() @IsOptional() @IsString() @MaxLength(600) @NoSsn() pinText?: string;
 /** The company's accident first steps; '' shows none. */
 @text() @IsOptional() @IsString() @MaxLength(400) @NoSsn() accidentSteps?: string;
 @IsOptional() @ValidateNested() @Type(() => PhotoListsDto) photoLists?: PhotoListsDto;
 /** Section 66: the same words in Russian and Kyrgyz. Left out (an older page) keeps what is saved. */
 @IsOptional() @ValidateNested() @Type(() => LanguageWordsDto) languageWords?: LanguageWordsDto;
 // Section 60: up to 100, each up to 60 characters; one ending in * finds every ending (checked in the service).
 @IsArray() @ArrayMaxSize(MAX_KEYWORDS) @IsString({ each: true }) @MaxLength(MAX_KEYWORD_LENGTH, { each: true }) @Type(() => String) keywords!: string[];
 @IsBoolean() keywordsOn!: boolean;
 @IsBoolean() autoDriverGroups!: boolean;
 @oneLine() @IsString() @MaxLength(80) @Matches(/<number>[\s\S]*<driver>|<driver>[\s\S]*<number>/, { message: 'The pattern needs both <number> and <driver>.' }) driverPattern!: string;
}

/**
 * A report that isn't here any more: since section 70 a possible claim Claude was sure isn't a claim is deleted (ignored like any
 * other chat message), and one joined to a report in the group (Add to, a #R-… reply) goes too. Nothing says which, since nothing of
 * an ignored message is kept, so the 404 names both.
 */
const GONE = 'This message isn’t here any more. It may have been added to another report in the group, or Claude may have ignored it as clearly not a claim. Reload the page.';

/**
 * Claims from Telegram, the manager's side (section 50 part 5: ClaimInboxScreen, ClaimTelegramSettingsScreen,
 * ClaimGroupSetupScreen). Reports wait in From Telegram (possible claims from keywords in their own tab) until each is
 * started as a claim, added to an open claim or marked Not a claim. Their photos stay with Telegram until then, and are
 * copied into the claim's files when it takes them. The bot never posts claim details back to the group.
 */
@Injectable()
export class ClaimReportsService implements OnApplicationBootstrap, BeforeApplicationShutdown {
 constructor(private readonly db: DataSource, private readonly storage: StorageService, private readonly telegram: TelegramClient, private readonly updates: UpdatesService, readonly bot: ClaimBot) {}

 async list(user: User, tab: 'WAITING' | 'POSSIBLE' | 'DONE') {
  requireClaims(user);
  const where = tab === 'DONE' ? `r.status <> 'WAITING'` : `r.status = 'WAITING' AND r.possible = ${tab === 'POSSIBLE'}`;
  // Section 53: the first time the claims team sees a waiting report here, the bot's message in the group says Received.
  if (tab === 'WAITING') {
   const received = await updatedRows<{ id: string }>(this.db, `UPDATE claim_reports SET "receivedAt" = now() WHERE id IN (SELECT id FROM claim_reports WHERE status = 'WAITING' AND NOT possible AND "receivedAt" IS NULL
    ORDER BY "lastMessageAt" DESC LIMIT 200) RETURNING id`, []);
   this.bot.refresh(received.map(row => row.id));
  }
  const reports: { id: string; number: number; driverName: string | null; truckNumber: string | null; lastMessageAt: string }[] = await this.db.query(`SELECT r.id, r.number, r.how, r.possible, r.status,
   r."claimId", c.number AS "claimNumber", r.reason, r."senderName", r."senderUsername", su."firstName" || ' ' || su."lastName" AS "senderStaff", sm."firstName" || ' ' || sm."lastName" AS "senderDispatcher", r."senderMemberId", r."driverName", r."truckNumber",
   r."createdAt", r."lastMessageAt", r.version, g.title AS "groupTitle", g.purpose AS "groupPurpose", m.name AS mc, du."firstName" || ' ' || du."lastName" AS "decidedBy", r."decidedAt",
   r.kind, r."kindBy", r.answer, r."answeredBy", r."firstStepsShown", r."receivedAt", r.language,
   r."foundKeyword", r."foundWord", r."aiVerdict", r."aiKind", r."aiSure", r."aiSummary", r."aiLanguage", r."aiSentText", r."aiAt", r."aiFallback", r."aiAskedAt",
   (SELECT count(*)::int FROM claim_report_messages x WHERE x."reportId" = r.id AND x.via = 'BOT_REPLY') AS "byReply",
   (SELECT count(*)::int FROM claim_report_messages x WHERE x."reportId" = r.id AND x.via = 'BUTTON') AS "byButton"
   FROM claim_reports r JOIN claim_chats g ON g.id = r."chatId" LEFT JOIN claims c ON c.id = r."claimId" LEFT JOIN users su ON su.id = r."senderUserId" LEFT JOIN dispatch_members sm ON sm.id = r."senderMemberId"
   LEFT JOIN mcs m ON m.id = r."mcId" LEFT JOIN users du ON du.id = r."decidedBy" WHERE ${where}
   ORDER BY ${tab === 'POSSIBLE' ? `r."aiVerdict" IS NOT DISTINCT FROM 'NOT', ` : ''}r."lastMessageAt" DESC LIMIT 200`);
  const ids = reports.map(report => report.id);
  const [messages, photos] = ids.length ? await Promise.all([
   // Section 66: Claude's English under a message in Russian or Kyrgyz, what was sent for it, or why there is none (LIMIT, an error).
   this.db.query(`SELECT id, "reportId", text, "senderName", "sentAt", english, "englishSent", CASE WHEN "englishFallback" IN ('ENGLISH','SUMMARY') THEN NULL ELSE "englishFallback" END AS "englishFallback",
    ("englishSent" IS NOT NULL AND english IS NULL AND "englishFallback" IS NULL) AS translating FROM claim_report_messages WHERE "reportId" = ANY($1) ORDER BY "sentAt"`, [ids]),
   this.db.query(`SELECT p.id, p."reportId", p."contentType", p."fileName", p."durationSeconds", p."byteSize"::float AS "byteSize", p."notKept", m."senderName", m."sentAt"
    FROM claim_report_photos p LEFT JOIN claim_report_messages m ON m.id = p."messageId" WHERE p."reportId" = ANY($1) ORDER BY p."createdAt"`, [ids])]) : [[], []];
  // An open claim that looks like the same event: the same driver or truck, within two weeks of the report.
  const open: { id: string; number: number; driverName: string | null; truckNumber: string | null; occurredOn: string | null; near: string; kind: string }[] = tab === 'DONE' ? [] : await this.db.query(`SELECT id, number,
   "driverName", "truckNumber", to_char("occurredOn", 'YYYY-MM-DD') AS "occurredOn", to_char(COALESCE("occurredOn", "createdAt"::date), 'YYYY-MM-DD') AS "near", kind
   FROM claims WHERE status IN ${OPEN_STATUSES_SQL}`);
  const counts = await this.counts();
  return { counts, telegramEnabled: this.telegram.enabled, items: reports.map(report => {
   const day = new Date(report.lastMessageAt).getTime(), near = (claim: typeof open[number]) => Math.abs(new Date(`${claim.near}T12:00:00Z`).getTime() - day) <= 14 * 86_400_000;
   const same = (a: string | null, b: string | null) => !!a && !!b && a.trim().toLowerCase() === b.trim().toLowerCase();
   const like = open.find(claim => near(claim) && (same(claim.driverName, report.driverName) || same(claim.truckNumber, report.truckNumber)));
   return { ...report, numberLabel: reportNumber(report.number), messages: messages.filter((row: { reportId: string }) => row.reportId === report.id),
    photos: photos.filter((row: { reportId: string; contentType: string }) => row.reportId === report.id && row.contentType === 'image/jpeg').map((row: { id: string }) => row.id),
    // Section 54: videos, with their length and size, and those not kept (too large, or past 5) with who sent them and when.
    videos: photos.filter((row: { reportId: string; contentType: string }) => row.reportId === report.id && row.contentType.startsWith('video/'))
     .map((row: { id: string; contentType: string; fileName: string | null; durationSeconds: number | null; byteSize: number | null; notKept: string | null; senderName: string | null; sentAt: string | null }) =>
      ({ id: row.id, contentType: row.contentType, name: row.fileName, durationSeconds: row.durationSeconds, byteSize: row.byteSize, notKept: row.notKept, senderName: row.senderName, sentAt: row.sentAt })),
    pdfs: photos.filter((row: { reportId: string; contentType: string }) => row.reportId === report.id && row.contentType === 'application/pdf').map((row: { id: string; fileName: string | null }) => ({ id: row.id, name: row.fileName })),
    looksLike: like ? { id: like.id, number: claimNumber(like.number), occurredOn: like.occurredOn, kind: like.kind } : null };
  }) };
 }
 async counts() {
  const [row] = await this.db.query(`SELECT count(*) FILTER (WHERE status = 'WAITING' AND NOT possible)::int AS waiting, count(*) FILTER (WHERE status = 'WAITING' AND possible)::int AS possible,
   count(*) FILTER (WHERE status <> 'WAITING')::int AS done FROM claim_reports`);
  return row as { waiting: number; possible: number; done: number };
 }
 /** What New claim starts with for a report: the group's driver and truck, and the messages' text. */
 async start(user: User, id: string) {
  requireClaims(user);
  const [report] = await this.db.query(`SELECT r.id, r.status, r."driverName", r."truckNumber", r."mcId", r.version, r.kind, g.title AS "groupTitle", (r.status = 'WAITING' OR (r.status = 'NOT_A_CLAIM' AND r.answer = 'NOT_A_CLAIM' AND r."decidedBy" IS NULL)) AS open
   FROM claim_reports r JOIN claim_chats g ON g.id = r."chatId" WHERE r.id = $1`, [id]);
  if (!report) throw new NotFoundException(GONE);
  if (!report.open) throw new ConflictException('This report was already handled.');
  const messages: { text: string | null }[] = await this.db.query(`SELECT text FROM claim_report_messages WHERE "reportId" = $1 ORDER BY "sentAt"`, [id]);
  return { reportId: id, numberLabel: reportNumber(await this.number(id)), groupTitle: report.groupTitle, driverName: report.driverName, truckNumber: report.truckNumber, mcId: report.mcId,
   // What was tapped in the group (section 53) starts the claim's kind; Something else starts none.
   kind: report.kind && report.kind !== 'OTHER' ? report.kind : null,
   description: messages.map(row => row.text).filter(Boolean).join('\n').slice(0, 2000) };
 }
 private async number(id: string) { const [row] = await this.db.query(`SELECT number FROM claim_reports WHERE id = $1`, [id]); return row.number as number; }

 /**
  * A report photo, fetched from Telegram when the manager opens it. A preview (the From Telegram tiles) counts against its own limit,
  * so a page of photos nobody opened yet never uses up the fetches for opening one.
  */
 async photo(user: User, reportId: string, photoId: string, preview = false): Promise<FileResult> {
  requireClaims(user);
  const [photo] = await this.db.query(`SELECT "fileId", "contentType", "keptAt" FROM claim_report_photos WHERE id = $1 AND "reportId" = $2 AND "contentType" NOT LIKE 'video/%'`, [photoId, reportId]) as { fileId: string; contentType: string; keptAt: Date | null }[];
  if (!photo) throw new NotFoundException(GONE);
  const pdf = photo.contentType === 'application/pdf';
  if (!pdf && this.storage.enabled) {
   // Section 57: kept the first time (best effort), so the page's previews and later views read storage, not Telegram.
   // A kept photo is read from storage under its own, higher limit, so a page of previews never uses up the Telegram fetches.
   if (photo.keptAt) {
    await onboardingLimit(this.db, `claim-report-photo-kept:${user.id}`, 2000, 900);
    const kept = await this.storage.get(reportPhotoKey({ id: photoId })).catch(() => null);
    if (kept) return { body: kept, type: 'image/jpeg', filename: 'photo.jpg' };
   }
   await onboardingLimit(this.db, preview ? `claim-report-preview:${user.id}` : `claim-report-photo:${user.id}`, preview ? 1000 : 120, 900);
   const { body } = await this.download(photo.fileId);
   // Kept again over a copy that couldn't be read. keptAt is never cleared here: storage failing for a moment must not leave a stored
   // file that no row keeps, which ScanSweeper would delete.
   const stored = await this.storage.put(reportPhotoKey({ id: photoId }), body, 'image/jpeg', { replaceUnrecorded: true }).then(() => true, () => false);
   // Section 70: when its report was deleted meanwhile, no row keeps the copy: it goes at once and the photo isn't shown.
   const recorded = !stored || await updatedRows(this.db, `UPDATE claim_report_photos SET "keptAt" = now() WHERE id = $1 RETURNING id`, [photoId]).then(rows => rows.length > 0, () => true);
   if (!recorded) { await this.storage.remove(reportPhotoKey({ id: photoId })); throw new NotFoundException(GONE); }
   return { body, type: 'image/jpeg', filename: 'photo.jpg' };
  }
  await onboardingLimit(this.db, `claim-report-photo:${user.id}`, 120, 900);
  return { body: (await this.download(photo.fileId, pdf)).body, type: pdf ? 'application/pdf' : 'image/jpeg', filename: pdf ? 'report.pdf' : 'photo.jpg' };
 }
 /**
  * Section 54: a link that plays (or downloads) a report's video for a few minutes. The first time, the video is fetched from
  * Telegram and kept in private storage under the report file's id, so later plays and taking it into a claim don't fetch it again.
  */
 async videoLink(user: User, reportId: string, videoId: string, download: boolean) {
  requireClaims(user);
  await onboardingLimit(this.db, `claim-video:${user.id}`, 60, 900);
  // A fetch from Telegram can take longer than the BFF waits: after PLAY_WAIT_MS it goes on, and the page asks again (pending).
  const video = await this.keptVideo(reportId, videoId, PLAY_WAIT_MS);
  if (!video) return { pending: true, retryIn: 3 };
  const url = await this.storage.link(reportVideoKey(video), { download, filename: videoName(video.contentType), contentType: video.contentType });
  return { url: url ?? `/api/backend/claim-reports/${reportId}/videos/${videoId}/file`, expiresIn: LINK_SECONDS };
 }
 /** The kept video itself, for local storage (development), where there is no bucket to link to. */
 async videoFile(user: User, reportId: string, videoId: string): Promise<FileResult> {
  requireClaims(user);
  await onboardingLimit(this.db, `claim-video:${user.id}`, 60, 900);
  const [video] = await this.db.query(`SELECT id, "contentType" FROM claim_report_photos WHERE id = $1 AND "reportId" = $2 AND "contentType" LIKE 'video/%' AND "keptAt" IS NOT NULL`, [videoId, reportId]) as { id: string; contentType: StoredType }[];
  if (!video) throw new NotFoundException(GONE);
  return { body: await this.storage.get(reportVideoKey(video)), type: video.contentType as FileResult['type'], filename: videoName(video.contentType) };
 }
 /**
  * A report's video kept in private storage, fetched from Telegram the first time. One fetch per video at a time: a lease on the
  * row ("fetchingAt", taken by a conditional update and held by no connection, so a 90-second download ties up nothing), which
  * runs out after FETCH_LEASE if the API stops meanwhile. Someone else asking at the same moment waits for it (wait) or, for
  * the claim video job, is told it's busy and tries on its next run.
  */
 private async keptVideo(reportId: string, videoId: string, waitMs: number): Promise<KeptVideo | null>;
 private async keptVideo(reportId: string, videoId: string, waitMs: null): Promise<KeptVideo>;
 /** waitMs: how long a page waits (null when the result is pending), or null for the claim video job, which fetches to the end. */
 private async keptVideo(reportId: string, videoId: string, waitMs: number | null): Promise<KeptVideo | null> {
  const read = async () => (await this.db.query(`SELECT id, "fileId", "contentType", "notKept", "keptAt" FROM claim_report_photos WHERE id = $1 AND "reportId" = $2 AND "contentType" LIKE 'video/%'`, [videoId, reportId]) as
   { id: string; fileId: string; contentType: StoredType; notKept: string | null; keptAt: Date | null }[])[0];
  for (const until = Date.now() + (waitMs ?? 0); ;) {
   const video = await read();
   if (!video) throw new NotFoundException(GONE);
   if (video.notKept) throw video.notKept === 'TOO_LARGE' ? new VideoTooLarge() : new ConflictException(video.notKept === 'TOO_MANY' ? 'This report already has 5 videos kept; this one wasn’t.' : 'This video couldn’t be kept: it isn’t a video the workspace can play, or Telegram wouldn’t send it.');
   if (!this.storage.enabled) throw new ServiceUnavailableException('Videos can’t be kept here: file storage isn’t set up.');
   if (video.keptAt) return video;
   const [lease] = await updatedRows(this.db, `UPDATE claim_report_photos SET "fetchingAt" = now() WHERE id = $1 AND "keptAt" IS NULL AND "notKept" IS NULL
    AND ("fetchingAt" IS NULL OR "fetchingAt" < now() - interval '${FETCH_LEASE_SECONDS} seconds') RETURNING id`, [videoId]);
   if (lease && waitMs === null) return this.fetchVideo(video);
   if (lease) {
    // The fetch goes on after the answer if it takes longer; shutdown waits a little for it, and its lease runs out otherwise.
    const work = this.fetchVideo(video);
    this.fetching.add(work);
    void work.catch(() => undefined).finally(() => this.fetching.delete(work));
    const settled = await Promise.race([work.then(done => ({ done }), (error: unknown) => ({ error })), new Promise<null>(resolve => setTimeout(() => resolve(null), Math.max(until - Date.now(), 0)))]);
    if (!settled) return null;
    if ('error' in settled) throw settled.error;
    return settled.done;
   }
   // Someone else is fetching it: the job leaves it for its next run; a page waits a while, asking the row again each second.
   if (waitMs === null) throw new VideoBusy();
   if (Date.now() >= until) return null;
   await new Promise(resolve => setTimeout(resolve, 1000));
  }
 }
 /** Under the lease: fetched, stored (replacing a file a stopped fetch left) and recorded; the lease ends either way. */
 private async fetchVideo<T extends { id: string; fileId: string; contentType: StoredType }>(video: T): Promise<T> {
  try {
   const body = await this.download(video.fileId, 'video').catch((error: unknown) => { if (error && typeof error === 'object') FROM_TELEGRAM.add(error); throw error; });
   await this.storage.put(reportVideoKey(video), body, video.contentType, { replaceUnrecorded: true });
   // Section 70: when its report was deleted meanwhile (Claude ignored it), no row keeps the copy, so it goes at once.
   // Nothing to link to then: the page says it isn't here any more.
   if (!(await updatedRows(this.db, `UPDATE claim_report_photos SET "keptAt" = now(), "fetchingAt" = NULL WHERE id = $1 RETURNING id`, [video.id])).length) { await this.storage.remove(reportVideoKey(video)); throw new NotFoundException(GONE); }
   return video;
  } catch (error) {
   // Only Telegram saying it's over its limit marks it too large; a passing failure, or one it won't send, can be tried again.
   await this.db.query(`UPDATE claim_report_photos SET "fetchingAt" = NULL${error instanceof VideoTooLarge ? `, "notKept" = 'TOO_LARGE'` : error instanceof NotAVideo ? `, "notKept" = 'FAILED'` : ''} WHERE id = $1 AND "keptAt" IS NULL`, [video.id]).catch(() => undefined);
   throw error;
  }
 }
 /** A photo is cleaned like an upload; a PDF must be a readable PDF, and its page count is kept. */
 private async download(fileId: string, pdf?: boolean): Promise<{ body: Buffer; pageCount: number | null }>;
 /** A video (section 54) must look like an MP4 or MOV file; it is kept as Telegram sends it, never changed. */
 private async download(fileId: string, kind: 'video'): Promise<Buffer>;
 private async download(fileId: string, kind: boolean | 'video' = false): Promise<{ body: Buffer; pageCount: number | null } | Buffer> {
  const pdf = kind === true;
  try {
   if (kind === 'video') {
    // Up to Telegram's 20 MB, with longer to arrive than a photo.
    const body = await this.telegram.downloadFile(fileId, MAX_TELEGRAM_VIDEO_BYTES, 90_000).catch(error => {
     if (error instanceof TelegramError && error.code === 'TOO_LARGE') throw new VideoTooLarge();
     throw error;
    });
    // An MP4 or MOV file is a list of boxes; the first one's type is four printable letters (ftyp, moov, wide, free...).
    if (!/^[a-z0-9 ]{4}$/i.test(body.subarray(4, 8).toString('latin1'))) throw new NotAVideo();
    return body;
   }
   // A PDF must fit through the BFF (about 4.5 MB) to be opened; a larger one isn't fetched and counts as not kept.
   const body = await this.telegram.downloadFile(fileId, pdf ? MAX_TELEGRAM_PDF_BYTES : undefined);
   if (!pdf) return { body: cleanJpeg(body), pageCount: null };
   if (body.subarray(0, 5).toString('latin1') !== '%PDF-') throw new BadRequestException('Not a PDF.');
   return { body, pageCount: await inspectPdf(body).catch(() => { throw new BadRequestException('Not a readable PDF.'); }) };
  }
  catch (error) {
   // Telegram won't send it (too big, size unknown, or gone): no point trying again.
   if (error instanceof VideoTooLarge || error instanceof NotAVideo) throw error;
   if (error instanceof BadRequestException || (error instanceof TelegramError && ['TOO_LARGE', 'REJECTED', 'FORBIDDEN'].includes(error.code))) throw new BadRequestException('Telegram won’t send this file: it’s too large, unreadable or no longer there.');
   if (error instanceof TelegramError) throw new ServiceUnavailableException('The file couldn’t be fetched from Telegram. Try again in a minute.');
   throw error;
  }
 }

 async notAClaim(user: User, id: string, dto: NotAClaimDto) {
  requireClaims(user);
  const [row] = await updatedRows(this.db, `UPDATE claim_reports SET status = 'NOT_A_CLAIM', reason = $3, "decidedAt" = now(), "decidedBy" = $4, version = version + 1
   WHERE id = $1 AND version = $2 AND status = 'WAITING' RETURNING id`, [id, dto.version, dto.reason, user.id]);
  if (!row && !(await this.exists(id))) throw new NotFoundException(GONE);
  if (!row) throw new ConflictException('This report changed since you opened it. Reload the page and try again.');
  this.bot.refresh([id]);
  return { id };
 }
 private async exists(id: string) { return (await this.db.query(`SELECT 1 FROM claim_reports WHERE id = $1`, [id])).length > 0; }
 /** The kind the group tapped, changed by the claims manager; the bot's message in the group follows. */
 async setKind(user: User, id: string, dto: ReportKindDto) {
  requireClaims(user);
  // Said by the claims team now: their name, and Accident shows the company's first steps in the group when written in a language
  // the report's message shows (section 66: hasAccidentSteps, as for a tap in the group).
  const [{ language } = { language: null }]: { language: ReportLang | null }[] = await this.db.query(`SELECT language FROM claim_reports WHERE id = $1`, [id]);
  const steps = dto.kind === 'AUTO_LIABILITY' && hasAccidentSteps(await readSettings(this.db), language);
  // Section 56: an accident chosen here tells Safety once, as a tap in the group does, in the same save; sent after it.
  let alerts: string[] = [];
  const row = await this.db.transaction(async em => {
   const [changed] = await updatedRows<{ id: string; version: number }>(em, `UPDATE claim_reports SET kind = $3::varchar, "kindBy" = $4, "kindClosedAt" = COALESCE("kindClosedAt", now()),
    "firstStepsShown" = $5, version = version + 1
    WHERE id = $1 AND version = $2 AND status = 'WAITING' AND NOT possible RETURNING id, version`, [id, dto.version, dto.kind, `${user.firstName} ${user.lastName}`.slice(0, 160), steps]);
   if (changed && dto.kind === 'AUTO_LIABILITY') alerts = await alertAccident(em, { reportId: id }, this.telegram.enabled);
   return changed;
  });
  // Only a report still waiting has a kind to choose: not a possible claim (nobody said it's one) or one already handled.
  if (!row && !(await this.exists(id))) throw new NotFoundException(GONE);
  if (!row) throw new ConflictException('This report was handled or changed since you opened it. Reload the page and try again.');
  await this.updates.dispatchStaffAlerts(alerts);
  this.bot.refresh([id]);
  return row;
 }

 /** Takes a report into a claim, in the caller's transaction: its photos become the claim's files (fetched beforehand). */
 async takeInto(em: EntityManager, user: User, reportId: string, claimId: string, status: 'CLAIMED' | 'ADDED', version: number | null, photos: ReportFile[]) {
  const [report]: { open: boolean; version: number; number: number }[] = await em.query(`SELECT (status = 'WAITING' OR (status = 'NOT_A_CLAIM' AND answer = 'NOT_A_CLAIM' AND "decidedBy" IS NULL)) AS open, version, number FROM claim_reports WHERE id = $1 FOR UPDATE`, [reportId]);
  if (!report) throw new NotFoundException(GONE);
  if (!report.open || (version !== null && report.version !== version)) throw new ConflictException('This report was handled or changed since you opened it. Reload the page.');
  await em.query(`UPDATE claim_reports SET status = $2, "claimId" = $3, reason = NULL, "decidedAt" = now(), "decidedBy" = $4, version = version + 1 WHERE id = $1`, [reportId, status, claimId, user.id]);
  for (const photo of photos) {
   await insertClaimFile(em, { id: photo.id, claimId, contentType: photo.contentType, item: null,
    name: photo.contentType === 'application/pdf' ? (photo.fileName ?? `PDF from ${reportNumber(report.number)}`) : `${photo.contentType.startsWith('video/') ? 'Video' : 'Photo'} from ${reportNumber(report.number)}`, pageCount: photo.pageCount,
    digest: { sha256: photo.sha256, byteSize: photo.byteSize }, durationSeconds: photo.durationSeconds, source: 'TELEGRAM', reportId, uploadedBy: user.id });
   await em.query(`UPDATE claim_report_photos SET "claimFileId" = $2 WHERE id = $1`, [photo.sourceId, photo.id]);
  }
  const [{ total }] = await em.query(`SELECT count(*)::int AS total FROM claim_report_photos WHERE "reportId" = $1`, [reportId]);
  await em.query(`UPDATE claim_report_photos SET "fetchTries" = ${VIDEO_TRIES} WHERE "reportId" = $1 AND "contentType" LIKE 'video/%' AND "notKept" IS NOT NULL`, [reportId]);
  // Videos not copied now (not played yet, or kept while this claim was being saved) are the claim video job's (sweepClaimVideos).
  const [{ later }] = this.storage.enabled ? await em.query(`SELECT count(*)::int AS later FROM claim_report_photos WHERE "reportId" = $1 AND "contentType" LIKE 'video/%' AND "notKept" IS NULL AND "claimFileId" IS NULL`, [reportId]) : [{ later: 0 }];
  const videos = photos.filter(photo => photo.contentType.startsWith('video/')).length;
  await claimEvent(em, user, claimId, 'REPORT_ADDED', null, { report: reportNumber(report.number), photos: photos.length - videos, ...(videos ? { videos } : {}), ...(later ? { later } : {}), notKept: total - photos.length - later });
  await em.query(`UPDATE claims SET "lastChangeAt" = now(), version = version + 1, "updatedAt" = now() WHERE id = $1`, [claimId]);
 }
 /** Fetches a report's photos and stores them under the claim before the transaction that records them. */
 /** Refuses a report that was taken or changed before its photos are fetched (takeInto checks again under the lock). */
 async assertOpen(reportId: string, version: number | null) {
  // Open: waiting, or marked not a claim in the group by a tap (section 53), which the claims manager can still take.
  const [report]: { open: boolean; version: number }[] = await this.db.query(`SELECT (status = 'WAITING' OR (status = 'NOT_A_CLAIM' AND answer = 'NOT_A_CLAIM' AND "decidedBy" IS NULL)) AS open, version FROM claim_reports WHERE id = $1`, [reportId]);
  if (!report) throw new NotFoundException(GONE);
  if (!report.open || (version !== null && report.version !== version)) throw new ConflictException('This report was handled or changed since you opened it. Reload the page.');
 }
 async fetchPhotos(reportId: string, claimId: string) {
  const rows: { id: string; fileId: string; contentType: StoredType; fileName: string | null; durationSeconds: number | null; keptAt: Date | null }[] = await this.db.query(`SELECT id, "fileId", "contentType", "fileName", "durationSeconds", "keptAt"
   FROM (SELECT * FROM claim_report_photos WHERE "reportId" = $1 AND "notKept" IS NULL AND "contentType" NOT LIKE 'video/%' ORDER BY "createdAt" LIMIT ${MAX_REPORT_PHOTOS}) f
   UNION ALL SELECT id, "fileId", "contentType", "fileName", "durationSeconds", "keptAt" FROM claim_report_photos WHERE "reportId" = $1 AND "notKept" IS NULL AND "contentType" LIKE 'video/%'`, [reportId]);
  // Without file storage (staging) no photo can be kept; the claim records how many weren't (takeInto) and shows photos as still needed.
  if (!rows.length || !this.storage.enabled) return [];
  // A few at a time, so 20 files never sit in memory at once (Render Free).
  const results: PromiseSettledResult<ReportFile>[] = [];
  const files = rows.filter(row => !row.contentType.startsWith('video/'));
  for (let at = 0; at < files.length; at += 4) results.push(...await Promise.allSettled(files.slice(at, at + 4).map(async row => {
   // A photo kept when someone opened it (section 57) is read from storage, not Telegram again; one that can't be read is fetched.
   const kept = row.contentType === 'image/jpeg' && row.keptAt ? await this.storage.get(reportPhotoKey(row)).catch(() => null) : null;
   const { body, pageCount } = kept ? { body: kept, pageCount: null } : await this.download(row.fileId, row.contentType === 'application/pdf'), id = randomUUID();
   await this.storage.put(claimFileKey({ id, claimId, contentType: row.contentType }), body, row.contentType);
   return { id, sourceId: row.id, sha256: sha256(body), byteSize: body.length, pageCount, contentType: row.contentType, fileName: row.fileName, durationSeconds: null };
  })));
  // Videos already kept (someone played them) are copied now, one at a time; the rest come after the answer (sweepClaimVideos),
  // since fetching several from Telegram could outlast the BFF's 90 seconds.
  for (const row of rows.filter(row => row.contentType.startsWith('video/') && row.keptAt)) results.push(...await Promise.allSettled([(async () => {
   const body = await this.storage.get(reportVideoKey(row)), id = randomUUID();
   await this.storage.put(claimFileKey({ id, claimId, contentType: row.contentType }), body, row.contentType);
   return { id, sourceId: row.id, sha256: sha256(body), byteSize: body.length, pageCount: null, contentType: row.contentType, fileName: row.fileName, durationSeconds: row.durationSeconds };
  })()]));
  return results.flatMap(result => result.status === 'fulfilled' ? [result.value] : []);
 }
 /**
  * The claim video job (section 54): each video of a report taken into a claim that the claim doesn't have yet comes from
  * Telegram (the same fetch as playing it) and is added as the claim's file, with a REPORT_VIDEO event; the claim's version
  * doesn't change, so a page the manager has open keeps working. Runs after each claim takes a report (kickClaimVideos), every
  * minute and a minute after startup, so a fetch a restart cut off is picked up again. A failure that may pass is tried again on
  * the next run; after VIDEO_TRIES failed runs, or when Telegram says it's too large, the video is noted as not kept.
  */
 sweepClaimVideos(): Promise<void> {
  this.videoRun ??= this.claimVideos().finally(() => { this.videoRun = null; });
  return this.videoRun;
 }
 /** Starts the job now without waiting for it. A run under way is recorded once, by whoever started it: a second record would hide its failure. */
 kickClaimVideos() { if (!this.videoRun) void trackJob(this.db, 'CLAIM_VIDEOS', () => this.sweepClaimVideos()).catch(() => undefined); }
 private videoRun: Promise<void> | null = null;
 /** First fetches a page stopped waiting for. */
 private readonly fetching = new Set<Promise<unknown>>();
 private videoTimer: NodeJS.Timeout | null = null;
 private async claimVideos() {
  if (!this.storage.enabled) { unfinishedJobRun(); return; }
  const rows: { id: string; reportId: string; claimId: string; number: number; decidedBy: string | null; durationSeconds: number | null; fetchTries: number }[] = await this.db.query(`SELECT p.id, p."reportId", r."claimId", r.number, r."decidedBy", p."durationSeconds", p."fetchTries"
   FROM claim_report_photos p JOIN claim_reports r ON r.id = p."reportId" WHERE p."contentType" LIKE 'video/%' AND p."notKept" IS NULL AND p."claimFileId" IS NULL
   AND p."fetchTries" < ${VIDEO_TRIES} AND r."claimId" IS NOT NULL AND r.status IN ('CLAIMED','ADDED') ORDER BY p."createdAt" LIMIT 10`);
  // Videos found not kept after the claim took the report (someone played them meanwhile): the claim's timeline says so, once.
  const noted: { id: string; claimId: string; number: number; decidedBy: string | null; notKept: string }[] = await this.db.query(`SELECT p.id, r."claimId", r.number, r."decidedBy", p."notKept"
   FROM claim_report_photos p JOIN claim_reports r ON r.id = p."reportId" WHERE p."contentType" LIKE 'video/%' AND p."notKept" IN ('TOO_LARGE', 'FAILED') AND p."claimFileId" IS NULL
   AND p."fetchTries" < ${VIDEO_TRIES} AND r."claimId" IS NOT NULL AND r.status IN ('CLAIMED','ADDED') LIMIT 10`);
  for (const row of noted) {
   await this.db.transaction(async em => {
    const [claimed] = await updatedRows(em, `UPDATE claim_report_photos SET "fetchTries" = ${VIDEO_TRIES} WHERE id = $1 AND "fetchTries" < ${VIDEO_TRIES} RETURNING id`, [row.id]);
    if (claimed) await claimEvent(em, row.decidedBy ? { id: row.decidedBy } : null, row.claimId, 'REPORT_VIDEO', null,
     { report: reportNumber(row.number), kept: false, tooLarge: row.notKept === 'TOO_LARGE', reason: row.notKept === 'TOO_LARGE' ? 'TOO_LARGE' : 'NOT_VIDEO' });
   }).catch(noteJobFailure);
  }
  for (const row of rows) {
   const by = row.decidedBy ? { id: row.decidedBy } : null, label = reportNumber(row.number);
   let stored: { id: string; contentType: StoredType } | null = null;
   try {
    const video = await this.keptVideo(row.reportId, row.id, null);
    const body = await this.storage.get(reportVideoKey(video));
    stored = { id: randomUUID(), contentType: video.contentType };
    await this.storage.put(claimFileKey({ ...stored, claimId: row.claimId }), body, video.contentType);
    const added = await this.db.transaction(async em => {
     // Another run may have added it meanwhile.
     const [free] = await em.query(`SELECT 1 FROM claim_report_photos WHERE id = $1 AND "claimFileId" IS NULL FOR UPDATE`, [row.id]);
     if (!free) return false;
     await insertClaimFile(em, { id: stored!.id, claimId: row.claimId, contentType: video.contentType, item: null, name: `Video from ${label}`, pageCount: null, digest: { sha256: sha256(body), byteSize: body.length },
      durationSeconds: row.durationSeconds, source: 'TELEGRAM', reportId: row.reportId, uploadedBy: row.decidedBy });
     await em.query(`UPDATE claim_report_photos SET "claimFileId" = $2 WHERE id = $1`, [row.id, stored!.id]);
     await claimEvent(em, by, row.claimId, 'REPORT_VIDEO', null, { report: label, kept: true });
     await em.query(`UPDATE claims SET "lastChangeAt" = now(), "updatedAt" = now() WHERE id = $1`, [row.claimId]);
     return true;
    });
    if (!added) await this.storage.remove(claimFileKey({ ...stored, claimId: row.claimId }));
   } catch (error) {
    if (stored) await this.storage.remove(claimFileKey({ ...stored, claimId: row.claimId }));
    // Being fetched right now: this run says nothing about it, so an earlier failure stays shown on System health.
    if (error instanceof VideoBusy) { skipJobRun(); continue; }
    const permanent = error instanceof NotAVideo;
    // Not the job's failure: a file too large or not a video, or its report was deleted or decided meanwhile. One Telegram
    // refuses is, while it's tried again: a refused token or a file gone for a moment answers the same.
    if (!(error instanceof VideoTooLarge || error instanceof NotAVideo || error instanceof NotFoundException || error instanceof ConflictException)) noteJobFailure(error);
    const tooLarge = error instanceof VideoTooLarge, tries = tooLarge || permanent ? VIDEO_TRIES : row.fetchTries + 1;
    const reason = tooLarge ? 'TOO_LARGE' : permanent ? 'NOT_VIDEO' : error && typeof error === 'object' && FROM_TELEGRAM.has(error) ? 'TELEGRAM' : 'STORAGE';
    // Given up: no more runs (fetchTries), and one Telegram never sent is FAILED on the report too. A video kept on the report
    // that couldn't be copied (storage) stays there, playable.
    // The mark and the note together, and only by the run that took the row from below its last try: never noted twice.
    await this.db.transaction(async em => {
     const [marked] = await updatedRows(em, `UPDATE claim_report_photos SET "fetchTries" = $2${tries >= VIDEO_TRIES && (reason === 'TELEGRAM' || reason === 'NOT_VIDEO') ? `, "notKept" = 'FAILED'` : ''}
      WHERE id = $1 AND "fetchTries" < ${VIDEO_TRIES} AND ("notKept" IS NULL OR "notKept" IN ('TOO_LARGE', 'FAILED')) RETURNING id`, [row.id, tries]);
     if (marked && tries >= VIDEO_TRIES) await claimEvent(em, by, row.claimId, 'REPORT_VIDEO', null, { report: label, kept: false, tooLarge, reason });
    }).catch(noteJobFailure);
   }
  }
 }
 onApplicationBootstrap() {
  if (process.env.NODE_ENV === 'test' || !this.storage.enabled) return;
  const start = setTimeout(() => { this.kickClaimVideos(); this.videoTimer = setInterval(() => this.kickClaimVideos(), JOB_RULES.CLAIM_VIDEOS.everyMs); this.videoTimer.unref(); }, 60_000);
  start.unref();
 }
 async beforeApplicationShutdown() {
  if (this.videoTimer) clearInterval(this.videoTimer);
  // A run still fetching gets a few seconds; one cut off is picked up again after the restart.
  if (this.videoRun || this.fetching.size) await Promise.race([Promise.all([this.videoRun?.catch(() => undefined), ...[...this.fetching].map(work => work.catch(() => undefined))]), new Promise(resolve => setTimeout(resolve, 15_000).unref())]);
 }
 async forget(stored: ReportFile[], claimId: string) { for (const file of stored) await this.storage.remove(claimFileKey({ id: file.id, claimId, contentType: file.contentType })); }

 async addToClaim(user: User, id: string, dto: AddToClaimDto) {
  requireClaims(user);
  const [claim] = await this.db.query(`SELECT id, status FROM claims WHERE id = $1`, [dto.claimId]);
  if (!claim) throw new BadRequestException('Choose a claim.');
  await this.assertOpen(id, dto.version);
  const photos = await this.fetchPhotos(id, dto.claimId);
  try {
   await this.db.transaction(async em => {
    const [locked]: { status: string }[] = await em.query(`SELECT status FROM claims WHERE id = $1 FOR UPDATE`, [dto.claimId]);
    if (!locked) throw new BadRequestException('Choose a claim.');
    if (!OPEN_CLAIM_STATUSES.includes(locked.status as ClaimStatus)) throw new ConflictException('That claim was settled, closed, denied or dismissed meanwhile. Choose an open claim, or start a new one.');
    await this.takeInto(em, user, id, dto.claimId, 'ADDED', dto.version, photos);
   });
  } catch (error) { await this.forget(photos, dto.claimId); throw error; }
  this.kickClaimVideos();
  this.bot.refresh([id]);
  return { claimId: dto.claimId };
 }

 /** Groups the bot is in and the settings (ClaimTelegramSettingsScreen), as recorded; Check now and the 30-second timer read Telegram. */
 async chats(user: User) {
  requireClaims(user);
  const chats = await this.db.query(`SELECT g.id, g.title, g.enabled, g.purpose, g."driverName", g."driverId", g."truckNumber", g."mcId", m.name AS mc, g."autoEnabled", g."confirmedAt", g."addedAt", g."leftAt", g.version,
   -- Section 65: a group continuing one the bot left shows it for 7 days, with Not the same group?
   CASE WHEN g."continuedAt" > now() - interval '7 days' THEN g."continuedAt" END AS "continuedAt", CASE WHEN g."continuedAt" > now() - interval '7 days' THEN e."leftAt" END AS "earlierLeftAt",
   -- Looks like a group the bot left (same name): Continue it or Not the same, the claims manager's choice.
   CASE WHEN g."leftAt" IS NULL AND l."leftAt" IS NOT NULL THEN l."leftAt" END AS "looksLikeLeftAt",
   CASE WHEN g."pinMessageId" > 0 THEN g."pinState" END AS "pinState",
   -- Section 66: the language learned from the driver (driver groups only), shown, never picked; never on Safety's pages.
   CASE WHEN g.purpose = 'DRIVER' THEN g.language END AS language, CASE WHEN g.purpose = 'DRIVER' THEN g."languageAt" END AS "languageAt",
   (SELECT count(*)::int FROM claim_reports r WHERE r."chatId" = g.id) AS reports FROM claim_chats g LEFT JOIN mcs m ON m.id = g."mcId" LEFT JOIN claim_chats e ON e.id = g."continuesFromId" LEFT JOIN claim_chats l ON l.id = g."looksLikeId"
   -- Never the Load recovery group (section 98): nothing written there is read, so there is nothing to turn on.
   WHERE NOT ${recoveryChatSql('g."chatId"')}
   ORDER BY (g.enabled AND g.purpose = 'DRIVER' AND g."confirmedAt" IS NULL) DESC, g."leftAt" IS NOT NULL, lower(g.title)`);
  const [settings] = await this.db.query(`SELECT keywords, "keywordsOn", "autoDriverGroups", "driverPattern", "askKeyword", "askKind", "askFollowUp", "showStatus", "pinOn", "pinText", "accidentSteps", "photoLists",
   "languageWords", version FROM claim_settings WHERE id = 1`);
  // Section 66: whether the bot's own Kyrgyz is checked (until then Kyrgyz groups get Russian).
  if (settings) settings.kyrgyzChecked = KYRGYZ_CHECKED;
  const mcs = await this.db.query(`SELECT id, name FROM mcs WHERE "archivedAt" IS NULL OR id IN (SELECT "mcId" FROM claim_chats WHERE "mcId" IS NOT NULL) ORDER BY lower(name)`);
  return { chats, settings, mcs, telegramEnabled: this.telegram.enabled, botUsername: this.telegram.botUsername };
 }
 /** Section 98: the Load recovery group never has claim reports. The page doesn't list it, but one opened before it was linked may. */
 private async refuseRecoveryGroup(q: Pick<EntityManager, 'query'>, id: string) {
  const [chat]: { chatId: string }[] = await q.query(`SELECT "chatId" FROM claim_chats WHERE id = $1`, [id]);
  if (chat && await isRecoveryChat(q, chat.chatId)) throw new BadRequestException('This is the Load recovery group now, so it can’t send claim reports. Reload the page.');
 }
 /** Turns a group on or off and says whose it is. Confirming a driver group records who confirmed it; reports keep who it was then. */
 async updateChat(user: User, id: string, dto: ClaimChatDto) {
  requireClaims(user);
  const purpose = dto.purpose ?? null;
  if (dto.enabled && !purpose) throw new BadRequestException('Say whether this group is for one driver or something else.');
  if (dto.enabled) await this.refuseRecoveryGroup(this.db, id);
  // Picked from Safety (section 57): an approved or cleared driver, or the one already linked; their name, and their truck when none is given, come from Safety.
  if (purpose === 'DRIVER' && dto.driverId) {
   const [picked]: { name: string; truck: string | null }[] = await this.db.query(`SELECT d."firstName" || ' ' || d."lastName" AS name,
    (SELECT COALESCE(t.unit, a.truck) FROM driver_assignments a LEFT JOIN driver_trucks t ON t.id = a."unitId" WHERE a."driverId" = d.id AND a."endedAt" IS NULL LIMIT 1) AS truck
    FROM drivers d WHERE d.id = $1 AND (d.status IN ('APPROVED','CLEARED')
     -- The group's own driver stays linked whatever their status now (linked everywhere, or left since), so the group can still be saved.
     OR d.id = (SELECT "driverId" FROM claim_chats WHERE id = $2))`, [dto.driverId, id]);
   if (!picked) throw new BadRequestException('Choose an approved or cleared driver from Safety.');
   dto.driverName = picked.name.slice(0, 120);
   if (!dto.truckNumber && picked.truck) dto.truckNumber = picked.truck.slice(0, 40);
  }
  if (purpose === 'DRIVER' && !dto.driverName) throw new BadRequestException('Enter the driver.');
  const driver = purpose === 'DRIVER';
  if (dto.mcId && !(await this.db.query(`SELECT 1 FROM mcs WHERE id = $1`, [dto.mcId])).length) throw new BadRequestException('Choose an MC from the list.');
  // Section 66: a new driver for the group (another name, or another Safety driver picked) starts the language count over, in the same
  // statement, so the bot reading the old driver's message at the same moment can't write the old count back. The language stays until they write. Linking a typed name to the same driver in Safety (no link before) isn't a new driver.
  // A Safety driver picked: a new driver when another one was linked; on a first link, only when the typed name clearly isn't theirs
  // (neither name starts with the other: "Timur K" and Safety's "Timur Kenesbayev" are the same driver). Otherwise the names are compared.
  const was = `regexp_replace(lower(btrim(COALESCE("driverName", ''))), '\\s+', ' ', 'g')`, now = `regexp_replace(lower(btrim(COALESCE($5::varchar, ''))), '\\s+', ' ', 'g')`;
  const newDriver = `(CASE WHEN $4::varchar = 'DRIVER' AND $10::uuid IS NOT NULL THEN ("driverId" IS NOT NULL AND $10::uuid <> "driverId")
   OR ("driverId" IS NULL AND left(${now}, length(${was})) <> ${was} AND left(${was}, length(${now})) <> ${now}) ELSE ${was} <> ${now} END)`;
  const [row] = await updatedRows(this.db, `UPDATE claim_chats SET enabled = $3, purpose = $4, "driverName" = $5, "truckNumber" = $6, "mcId" = CASE WHEN $9 THEN "mcId" ELSE $7 END,
   "languageMarks" = CASE WHEN ${newDriver} THEN '' ELSE "languageMarks" END, "languageUserId" = CASE WHEN ${newDriver} THEN NULL ELSE "languageUserId" END,
   "languageUserFrom" = CASE WHEN ${newDriver} THEN NULL ELSE "languageUserFrom" END, "languageHadText" = CASE WHEN ${newDriver} THEN false ELSE "languageHadText" END,
   "confirmedAt" = CASE WHEN $3 AND $4::varchar IS NOT NULL THEN now() ELSE "confirmedAt" END, "confirmedBy" = CASE WHEN $3 AND $4::varchar IS NOT NULL THEN $8::uuid ELSE "confirmedBy" END,
   "driverId" = CASE WHEN $4::varchar = 'DRIVER' AND $10::uuid IS NOT NULL THEN $10::uuid WHEN $4::varchar = 'DRIVER' AND NOT $11 AND regexp_replace(lower(btrim("driverName")), '\\s+', ' ', 'g') = regexp_replace(lower(btrim($5::varchar)), '\\s+', ' ', 'g') THEN "driverId" ELSE NULL END, version = version + 1, "updatedAt" = now() WHERE id = $1 AND version = $2 RETURNING id, version`,
   [id, dto.version, dto.enabled, purpose, driver ? dto.driverName : null, driver ? dto.truckNumber || null : null, dto.mcId ?? null, user.id, dto.mcId === undefined, driver ? dto.driverId ?? null : null, dto.driverId === null]);
  if (!row) throw new ConflictException('This group changed since you opened it. Reload the page and try again.');
  // A group turned on gets the pinned how-to once (section 53), after the change is saved.
  if (dto.enabled) void this.bot.pinChat(id).catch(() => undefined);
  // Section 66: a driver group's how-to is in its language and any other group's in English, so a change of purpose rewords it.
  this.bot.rewordPins(id);
  return row;
 }
 /**
  * Section 65, Continue it: a group marked as looking like one the bot left takes it over (claimIntake's continueEarlier), once the
  * claims manager says so; refused when the earlier group came back or another group continues it meanwhile. Not the same clears it.
  */
 async continueGroup(user: User, id: string, version: number) {
  requireClaims(user);
  const row = await this.db.transaction(async em => {
   const [chat]: { looksLikeId: string | null; leftAt: Date | null; version: number }[] = await em.query(`SELECT "looksLikeId", "leftAt", version FROM claim_chats WHERE id = $1 FOR UPDATE`, [id]);
   if (chat?.looksLikeId) await em.query(`SELECT 1 FROM claim_chats WHERE id = $1 FOR UPDATE`, [chat.looksLikeId]);
   if (!chat) throw new NotFoundException();
   if (chat.version !== version) throw new ConflictException('This group changed since you opened it. Reload the page and try again.');
   await this.refuseRecoveryGroup(em, id);
   if (!chat.looksLikeId || chat.leftAt) throw new BadRequestException('This group isn’t waiting to continue an earlier one.');
   // Read after the earlier group's lock (a new statement sees a continue that committed while waiting for it).
   // Still true: left within 90 days and named like this group now (it may have been renamed since it was marked).
   const [earlier]: { ok: boolean }[] = await em.query(`SELECT o."leftAt" IS NOT NULL AND o."leftAt" > now() - interval '90 days'
    AND lower(regexp_replace(btrim(o.title), '\\s+', ' ', 'g')) = lower(regexp_replace(btrim(n.title), '\\s+', ' ', 'g'))
    AND NOT EXISTS(SELECT 1 FROM claim_chats c WHERE c."continuesFromId" = o.id) AS ok FROM claim_chats o, claim_chats n WHERE o.id = $1 AND n.id = $2`, [chat.looksLikeId, id]);
   if (!earlier?.ok) return null;
   return continueEarlier(em, id, chat.looksLikeId);
  }).catch((error: unknown) => {
   // Two groups continuing the same earlier one at once: the second is told to reload, as for any stale change.
   if ((error as { code?: string }).code === '23505') throw new ConflictException('The earlier group can’t be continued any more. Reload the page.');
   throw error;
  });
  if (!row) {
   // The earlier group came back or another group continues it: the mark goes (outside the refused change), so the chip doesn't stay.
   await this.db.query(`UPDATE claim_chats SET "looksLikeId" = NULL, version = version + 1, "updatedAt" = now() WHERE id = $1 AND "looksLikeId" IS NOT NULL`, [id]);
   throw new ConflictException('The earlier group can’t be continued any more. Reload the page.');
  }
  // On for claims now: the how-to is posted and pinned, as when a group is turned on (a failure only leaves it for Pin again).
  if (row.enabled && this.telegram.enabled) await this.bot.pinChat(id).catch(() => undefined);
  // Section 66: the language it took over (or its purpose) changes the words of a how-to it already has.
  this.bot.rewordPins(id);
  return { id: row.id, version: row.version };
 }
 async notSameGroup(user: User, id: string, version: number) {
  requireClaims(user);
  const [row] = await updatedRows(this.db, `UPDATE claim_chats SET "looksLikeId" = NULL, version = version + 1, "updatedAt" = now() WHERE id = $1 AND version = $2 AND "looksLikeId" IS NOT NULL RETURNING id, version`, [id, version]);
  if (!row) throw new ConflictException('This group changed since you opened it. Reload the page and try again.');
  return row;
 }
 /**
  * Section 65: Not the same group? A group that continued one the bot left is separated again: the reports that came from the
  * earlier group go back to it (claim_reports.movedFromChatId), and this one's driver, truck and MC are cleared and it's turned off, to be set up anew.
  */
 async separate(user: User, id: string, version: number) {
  requireClaims(user);
  const separated = await this.db.transaction(async em => {
   const [chat]: { continuesFromId: string | null; continuedAt: Date | null; version: number; recent: boolean }[] = await em.query(`SELECT "continuesFromId", "continuedAt", version,
    "continuedAt" > now() - interval '7 days' AS recent FROM claim_chats WHERE id = $1 FOR UPDATE`, [id]);
   if (!chat) throw new NotFoundException();
   if (chat.version !== version) throw new ConflictException('This group changed since you opened it. Reload the page and try again.');
   if (!chat.continuesFromId || !chat.continuedAt) throw new BadRequestException('This group doesn’t continue an earlier one.');
   // Offered for 7 days, as the page shows it; after that the two are one group.
   if (!chat.recent) throw new BadRequestException('It’s more than 7 days since this group continued the earlier one, so they can’t be separated now.');
   // Only the reports that came from the earlier group go back (never ones started here, even before Continue it). The bot's messages
   // on them are in this chat, not the earlier one the bot left: forgotten, as on an upgrade.
   await forgetMessages(em, id, chat.continuesFromId);
   await em.query(`UPDATE claim_reports SET "chatId" = $2, "movedFromChatId" = NULL, version = version + 1 WHERE "chatId" = $1 AND "movedFromChatId" = $2`, [id, chat.continuesFromId]);
   // The earlier record, turned off when this one continued it, is on for claims again as it was (this group copied that setting), but never
   // when it is the Load recovery group now (section 98).
   await em.query(`UPDATE claim_chats o SET enabled = n.enabled AND NOT ${recoveryChatSql('o."chatId"')}, version = o.version + 1, "updatedAt" = now() FROM claim_chats n WHERE o.id = $1 AND n.id = $2`, [chat.continuesFromId, id]);
   const [row] = await updatedRows(em, `UPDATE claim_chats SET enabled = false, purpose = NULL, "driverName" = NULL, "driverId" = NULL, "truckNumber" = NULL, "mcId" = NULL, "autoEnabled" = false,
    "confirmedAt" = NULL, "confirmedBy" = NULL, "continuesFromId" = NULL, "continuedAt" = NULL,
    -- Section 66: the language copied from the earlier group (and whose messages it counted) goes too; this group learns its own.
    language = NULL, "languageMarks" = '', "languageUserId" = NULL, "languageUserFrom" = NULL, "languageHadText" = false, "languageAt" = NULL,
    version = version + 1, "updatedAt" = now() WHERE id = $1 RETURNING id, version`, [id]);
   return row;
  });
  // Section 66: its language was cleared, so a how-to it still has goes back to English with Russian.
  this.bot.rewordPins(id);
  return separated;
 }
 /** Section 57: Safety's approved and cleared drivers matching a name or truck, for a driver's group. Names, statuses and trucks only. */
 async driverOptions(user: User, q: string) {
  requireClaims(user);
  const text = q.trim().slice(0, 60);
  if (text.length < 2) return { items: [] };
  // Typed % and _ are letters here, not wildcards.
  const like = text.toLowerCase().replace(/[\\%_]/g, sign => '\\' + sign);
  const items = await this.db.query(`SELECT d.id, d."firstName" || ' ' || d."lastName" AS name, d.status, x.truck FROM drivers d
   LEFT JOIN LATERAL (SELECT COALESCE(t.unit, a.truck) AS truck FROM driver_assignments a LEFT JOIN driver_trucks t ON t.id = a."unitId" WHERE a."driverId" = d.id AND a."endedAt" IS NULL LIMIT 1) x ON true
   WHERE d.status IN ('APPROVED','CLEARED') AND (lower(d."firstName" || ' ' || d."lastName") LIKE '%' || $2 || '%' OR lower(COALESCE(x.truck, '')) = lower($1))
   ORDER BY lower(d."firstName" || ' ' || d."lastName") LIMIT 10`, [text, like]);
  return { items };
 }
 /** Pin again (section 53): posts the how-to if it was never posted, and asks Telegram to pin it. */
 async pinAgain(user: User, id: string) {
  requireClaims(user);
  if (!this.telegram.enabled) throw new BadRequestException('Telegram isn’t set up for this workspace.');
  await onboardingLimit(this.db, `claim-pin:${user.id}`, 30, 600);
  const [chat] = await this.db.query(`SELECT enabled, "leftAt" FROM claim_chats WHERE id = $1`, [id]);
  if (!chat) throw new NotFoundException();
  if (!chat.enabled || chat.leftAt) throw new ConflictException('Turn the group on for claims first. The bot pins only in groups turned on.');
  try { return { pinState: await this.bot.pinChat(id, true) }; }
  catch (error) {
   if (error instanceof TelegramError && ['REJECTED', 'FORBIDDEN'].includes(error.code)) throw new ConflictException('The bot can’t post in this group. Check that it’s still in the group and allowed to send messages.');
   if (error instanceof TelegramError) throw new ServiceUnavailableException('Telegram couldn’t be reached. Try again in a minute.');
   throw new ServiceUnavailableException('The pinned message couldn’t be saved just now. Try again in a minute.');
  }
 }
 async updateSettings(user: User, dto: ClaimSettingsDto) {
  requireClaims(user);
  const checked = checkedKeywords(dto.keywords);
  if ('problem' in checked) throw new BadRequestException(checked.problem);
  const keywords = checked.keywords;
  const lists = dto.photoLists ? JSON.stringify(Object.fromEntries((['CARGO', 'AUTO_LIABILITY', 'OWN_EQUIPMENT'] as const).map(kind => [kind, dto.photoLists![kind].map(line => line.trim().replace(/\s+/g, ' ')).filter(Boolean)]))) : null;
  if (dto.photoLists && Object.values(dto.photoLists).flat().some(line => looksLikeSsn(line))) throw new BadRequestException('Remove what looks like an SSN from the photo lists.');
  const [before] = await this.db.query(`SELECT "pinText", "pinOn", "languageWords" FROM claim_settings WHERE id = 1`);
  // Section 66: the Russian and Kyrgyz words, tidied as the English ones are; empty boxes are left out (English is used there).
  const tidy = (lines: string[]) => lines.map(line => line.trim().replace(/\s+/g, ' ')).filter(Boolean);
  const words = dto.languageWords ? Object.fromEntries((['ru', 'ky'] as const).flatMap(lang => {
   const own = dto.languageWords![lang];
   if (!own) return [];
   const lists = own.photoLists ? Object.fromEntries((['CARGO', 'AUTO_LIABILITY', 'OWN_EQUIPMENT'] as const).map(kind => [kind, tidy(own.photoLists![kind])]).filter(([, lines]) => lines.length)) : {};
   if (Object.values(lists).flat().some(line => looksLikeSsn(line as string))) throw new BadRequestException('Remove what looks like an SSN from the photo lists.');
   const entry = { ...(own.pinText?.trim() ? { pinText: own.pinText.trim() } : {}), ...(own.accidentSteps?.trim() ? { accidentSteps: own.accidentSteps.trim() } : {}),
    ...(Object.keys(lists).length ? { photoLists: lists } : {}) };
   // Only a draft still in its box stays marked not checked.
   const unchecked = [...new Set(own.unchecked ?? [])].filter(field => field === 'pinText' ? !!entry.pinText : !!(lists as Record<string, string[]>)[field]);
   // A language sent with every box empty is removed; a language left out keeps what's saved (merged below).
   return [[lang, { ...entry, ...(unchecked.length ? { unchecked } : {}) }]];
  })) : null;
  // Merged with what's saved: languages sent replace theirs, empty ones are dropped (so a save that changed nothing here stores {}).
  const mergedWords = words ? Object.fromEntries(Object.entries({ ...(before?.languageWords ?? {}), ...words }).filter(([, entry]) => Object.keys(entry as object).length)) : null;
  // An empty pinned message is needed only while pinning is on; with it off, the words saved stay for when it's turned on again.
  let pinText = dto.pinText === undefined ? null : dto.pinText.trim();
  if (pinText === '' && (dto.pinOn ?? before?.pinOn)) throw new BadRequestException('Write the pinned message, or turn pinning off.');
  if (pinText === '') pinText = null;
  const [row] = await updatedRows(this.db, `UPDATE claim_settings SET keywords = $2, "keywordsOn" = $3, "autoDriverGroups" = $4, "driverPattern" = $5, "updatedBy" = $6,
   "askKeyword" = COALESCE($7, "askKeyword"), "askKind" = COALESCE($8, "askKind"), "askFollowUp" = COALESCE($9, "askFollowUp"), "showStatus" = COALESCE($10, "showStatus"), "pinOn" = COALESCE($11, "pinOn"),
   "pinText" = COALESCE($12, "pinText"), "accidentSteps" = CASE WHEN $13::boolean THEN NULLIF($14, '') ELSE "accidentSteps" END, "photoLists" = COALESCE($15::jsonb, "photoLists"),
   "languageWords" = COALESCE($16::jsonb, "languageWords"), version = version + 1, "updatedAt" = now() WHERE id = 1 AND version = $1 RETURNING version`, [dto.version, keywords, dto.keywordsOn, dto.autoDriverGroups, dto.driverPattern, user.id,
   dto.askKeyword ?? null, dto.askKind ?? null, dto.askFollowUp ?? null, dto.showStatus ?? null, dto.pinOn ?? null, pinText, dto.accidentSteps !== undefined, dto.accidentSteps?.trim() ?? null, lists,
   mergedWords ? JSON.stringify(mergedWords) : null]);
  if (!row) throw new ConflictException('The settings changed since you opened them. Reload the page and try again.');
  // New words for the pinned message reach the groups whose how-to uses them: English changes reach every group (English is the
  // fallback everywhere); Russian ones, Russian groups and those still in English with Russian; Kyrgyz ones, Kyrgyz groups once checked.
  const pinOf = (all: Record<string, { pinText?: string }> | null | undefined, lang: string) => all?.[lang]?.pinText ?? '';
  const changed = (lang: 'ru' | 'ky') => !!words && lang in words && pinOf(words, lang) !== pinOf(before?.languageWords, lang);
  if (pinText !== null && pinText !== before?.pinText) this.bot.rewordPins();
  else if (changed('ru') || changed('ky')) this.bot.rewordPins(undefined, [...(changed('ru') ? ['ru', 'en+ru'] as const : []), ...(changed('ky') && KYRGYZ_CHECKED ? ['ky'] as const : [])]);
  return row;
 }
 /**
  * Section 66, Draft with Claude: the claims manager's English words for one box (the pinned message or a photo list, never the
  * accident first steps) in Russian or Kyrgyz, as a draft the page puts in the box. Nothing is saved here; once someone saves it, it
  * shows as Drafted by Claude · not checked until marked checked. Company text only. Counts toward the translations limit.
  */
 async draftWords(user: User, dto: DraftWordsDto) {
  requireClaims(user);
  await onboardingLimit(this.db, `claim-draft:${user.id}`, 30, 900);
  const state = await translateState(this.db);
  if (!state.on || !this.bot.claudeConnected) throw new BadRequestException('Translations and drafts are turned off. An administrator turns them on at Settings › Claude.');
  const settings = await readSettings(this.db);
  const english = dto.english?.trim() || (dto.field === 'pinText' ? settings.pinText.trim() : (settings.photoLists[dto.field] ?? []).join('\n').trim());
  if (!english) throw new BadRequestException('Write the English first; the draft is made from it.');
  if (!(await reserveTranslate(this.db, state.limit, 'drafted'))) throw new ConflictException('This month’s limit for translations and drafts is reached. It starts again on the 1st.');
  const answer = await this.bot.draft(english, dto.language);
  if ('fallback' in answer) { await releaseDraft(this.db); throw new ServiceUnavailableException('Claude couldn’t draft it just now. Try again in a minute.'); }
  // Kept to what the box takes (600 characters; 8 lines of 120 for a list); shortened says it was cut, so the page asks for a check.
  const lines = answer.text.split('\n').map(line => line.replace(/^[•\-*]\s*/, '').trim()).filter(Boolean);
  const shortened = dto.field === 'pinText' ? answer.text.length > 600 : lines.length > 8 || lines.some(line => line.length > 120);
  const text = dto.field === 'pinText' ? answer.text.slice(0, 600) : lines.slice(0, 8).map(line => line.slice(0, 120)).join('\n');
  return { text, shortened };
 }
 /** Reads new group messages now (the bot also reads them every 30 seconds). */
 async refresh(user: User) {
  requireClaims(user);
  if (!this.telegram.enabled) throw new BadRequestException('Telegram isn’t set up for this workspace.');
  await onboardingLimit(this.db, `claim-reports-refresh:${user.id}`, 30, 600);
  await this.updates.pollTelegram(true);
  return this.counts();
 }
}
