import { randomUUID } from 'node:crypto';
import { BadRequestException, ConflictException, Injectable, NotFoundException, ServiceUnavailableException } from '@nestjs/common';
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
export interface ReportFile { id: string; sha256: string; byteSize: number; pageCount: number | null; contentType: StoredType; fileName: string | null; durationSeconds: number | null }
import { onboardingLimit } from '../onboarding/rate-limit';
import { oneLine, text } from '../safety/dto-helpers';
import { looksLikeSsn, NoSsn } from '../safety/pii';
import { claimFileKey, LINK_SECONDS, reportVideoKey, StorageService, type StoredType } from '../storage/storage.service';
import { sha256 } from '../documents/images';
import { reportNumber } from '../updates/claim-intake';
import { MAX_TELEGRAM_PDF_BYTES, MAX_TELEGRAM_VIDEO_BYTES, TelegramClient, TelegramError } from '../updates/telegram.client';
import { UpdatesService } from '../updates/updates.service';
import { ClaimBot } from '../updates/claim-bot';
import type { User } from '../users/user.entity';
import { claimEvent, claimNumber, insertClaimFile } from './claims';
import { requireClaims } from './company-docs';

/** At most this many of a report's photos are copied into a claim, fetched together (each waits at most 10 seconds). */
export const MAX_REPORT_PHOTOS = 20;
/** One fetch of a report's video at a time (section 54), with the video's id as the second key. */
const VIDEO_LOCK = 42002045;
/** Telegram says a video is larger than a bot may fetch: the only failure that marks a video too large. */
class VideoTooLarge extends BadRequestException { constructor() { super('This video is too large for the bot to keep (over 20 MB).'); } }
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
 @oneLine() @IsOptional() @IsString() @MaxLength(40) truckNumber?: string;
 @IsOptional() @ValidateIf((_o, v) => v !== null) @IsUUID() mcId?: string | null;
}
/** The photos that help for each kind (section 53): short lines the claims manager writes. */
export class PhotoListsDto {
 @IsArray() @ArrayMaxSize(8) @IsString({ each: true }) @MaxLength(120, { each: true }) CARGO!: string[];
 @IsArray() @ArrayMaxSize(8) @IsString({ each: true }) @MaxLength(120, { each: true }) AUTO_LIABILITY!: string[];
 @IsArray() @ArrayMaxSize(8) @IsString({ each: true }) @MaxLength(120, { each: true }) OWN_EQUIPMENT!: string[];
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
 @IsArray() @ArrayMaxSize(50) @IsString({ each: true }) @MaxLength(40, { each: true }) @Type(() => String) keywords!: string[];
 @IsBoolean() keywordsOn!: boolean;
 @IsBoolean() autoDriverGroups!: boolean;
 @oneLine() @IsString() @MaxLength(80) @Matches(/<number>[\s\S]*<driver>|<driver>[\s\S]*<number>/, { message: 'The pattern needs both <number> and <driver>.' }) driverPattern!: string;
}

/**
 * Claims from Telegram, the manager's side (section 50 part 5: ClaimInboxScreen, ClaimTelegramSettingsScreen,
 * ClaimGroupSetupScreen). Reports wait in From Telegram (possible claims from keywords in their own tab) until each is
 * started as a claim, added to an open claim or marked Not a claim. Their photos stay with Telegram until then, and are
 * copied into the claim's files when it takes them. The bot never posts claim details back to the group.
 */
@Injectable()
export class ClaimReportsService {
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
   r.kind, r."kindBy", r.answer, r."answeredBy", r."firstStepsShown", r."receivedAt",
   (SELECT count(*)::int FROM claim_report_messages x WHERE x."reportId" = r.id AND x.via = 'BOT_REPLY') AS "byReply",
   (SELECT count(*)::int FROM claim_report_messages x WHERE x."reportId" = r.id AND x.via = 'BUTTON') AS "byButton"
   FROM claim_reports r JOIN claim_chats g ON g.id = r."chatId" LEFT JOIN claims c ON c.id = r."claimId" LEFT JOIN users su ON su.id = r."senderUserId" LEFT JOIN dispatch_members sm ON sm.id = r."senderMemberId"
   LEFT JOIN mcs m ON m.id = r."mcId" LEFT JOIN users du ON du.id = r."decidedBy" WHERE ${where} ORDER BY r."lastMessageAt" DESC LIMIT 200`);
  const ids = reports.map(report => report.id);
  const [messages, photos] = ids.length ? await Promise.all([
   this.db.query(`SELECT id, "reportId", text, "senderName", "sentAt" FROM claim_report_messages WHERE "reportId" = ANY($1) ORDER BY "sentAt"`, [ids]),
   this.db.query(`SELECT p.id, p."reportId", p."contentType", p."fileName", p."durationSeconds", p."byteSize"::float AS "byteSize", p."notKept", m."senderName", m."sentAt"
    FROM claim_report_photos p LEFT JOIN claim_report_messages m ON m.id = p."messageId" WHERE p."reportId" = ANY($1) ORDER BY p."createdAt"`, [ids])]) : [[], []];
  // An open claim that looks like the same event: the same driver or truck, within two weeks of the report.
  const open: { id: string; number: number; driverName: string | null; truckNumber: string | null; occurredOn: string | null; near: string; kind: string }[] = tab === 'DONE' ? [] : await this.db.query(`SELECT id, number,
   "driverName", "truckNumber", to_char("occurredOn", 'YYYY-MM-DD') AS "occurredOn", to_char(COALESCE("occurredOn", "createdAt"::date), 'YYYY-MM-DD') AS "near", kind
   FROM claims WHERE status IN ('OPEN','FILED')`);
  const counts = await this.counts();
  return { counts, telegramEnabled: this.telegram.enabled, items: reports.map(report => {
   const day = new Date(report.lastMessageAt).getTime(), near = (claim: typeof open[number]) => Math.abs(new Date(`${claim.near}T12:00:00Z`).getTime() - day) <= 14 * 86_400_000;
   const same = (a: string | null, b: string | null) => !!a && !!b && a.trim().toLowerCase() === b.trim().toLowerCase();
   const like = open.find(claim => near(claim) && (same(claim.driverName, report.driverName) || same(claim.truckNumber, report.truckNumber)));
   return { ...report, numberLabel: reportNumber(report.number), messages: messages.filter((row: { reportId: string }) => row.reportId === report.id),
    photos: photos.filter((row: { reportId: string; contentType: string }) => row.reportId === report.id && row.contentType === 'image/jpeg').map((row: { id: string }) => row.id),
    // Section 54: videos, with their length and size, and those not kept (too large, or past 5) with who sent them and when.
    videos: photos.filter((row: { reportId: string; contentType: string }) => row.reportId === report.id && row.contentType.startsWith('video/'))
     .map((row: { id: string; fileName: string | null; durationSeconds: number | null; byteSize: number | null; notKept: string | null; senderName: string | null; sentAt: string | null }) =>
      ({ id: row.id, name: row.fileName, durationSeconds: row.durationSeconds, byteSize: row.byteSize, notKept: row.notKept, senderName: row.senderName, sentAt: row.sentAt })),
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
  if (!report) throw new NotFoundException();
  if (!report.open) throw new ConflictException('This report was already handled.');
  const messages: { text: string | null }[] = await this.db.query(`SELECT text FROM claim_report_messages WHERE "reportId" = $1 ORDER BY "sentAt"`, [id]);
  return { reportId: id, numberLabel: reportNumber(await this.number(id)), groupTitle: report.groupTitle, driverName: report.driverName, truckNumber: report.truckNumber, mcId: report.mcId,
   // What was tapped in the group (section 53) starts the claim's kind; Something else starts none.
   kind: report.kind && report.kind !== 'OTHER' ? report.kind : null,
   description: messages.map(row => row.text).filter(Boolean).join('\n').slice(0, 2000) };
 }
 private async number(id: string) { const [row] = await this.db.query(`SELECT number FROM claim_reports WHERE id = $1`, [id]); return row.number as number; }

 /** A report photo, fetched from Telegram when the manager opens it. */
 async photo(user: User, reportId: string, photoId: string): Promise<FileResult> {
  requireClaims(user);
  await onboardingLimit(this.db, `claim-report-photo:${user.id}`, 120, 900);
  const [photo] = await this.db.query(`SELECT "fileId", "contentType" FROM claim_report_photos WHERE id = $1 AND "reportId" = $2 AND "contentType" NOT LIKE 'video/%'`, [photoId, reportId]) as { fileId: string; contentType: string }[];
  if (!photo) throw new NotFoundException();
  const pdf = photo.contentType === 'application/pdf';
  return { body: (await this.download(photo.fileId, pdf)).body, type: pdf ? 'application/pdf' : 'image/jpeg', filename: pdf ? 'report.pdf' : 'photo.jpg' };
 }
 /**
  * Section 54: a link that plays (or downloads) a report's video for a few minutes. The first time, the video is fetched from
  * Telegram and kept in private storage under the report file's id, so later plays and taking it into a claim don't fetch it again.
  */
 async videoLink(user: User, reportId: string, videoId: string, download: boolean) {
  requireClaims(user);
  await onboardingLimit(this.db, `claim-video:${user.id}`, 60, 900);
  const video = await this.keptVideo(reportId, videoId);
  const url = await this.storage.link(reportVideoKey(video), { download, filename: videoName(video.contentType), contentType: video.contentType });
  return { url: url ?? `/api/backend/claim-reports/${reportId}/videos/${videoId}/file`, expiresIn: LINK_SECONDS };
 }
 /** The kept video itself, for local storage (development), where there is no bucket to link to. */
 async videoFile(user: User, reportId: string, videoId: string): Promise<FileResult> {
  requireClaims(user);
  await onboardingLimit(this.db, `claim-video:${user.id}`, 60, 900);
  const [video] = await this.db.query(`SELECT id, "contentType" FROM claim_report_photos WHERE id = $1 AND "reportId" = $2 AND "contentType" LIKE 'video/%' AND "keptAt" IS NOT NULL`, [videoId, reportId]) as { id: string; contentType: StoredType }[];
  if (!video) throw new NotFoundException();
  return { body: await this.storage.get(reportVideoKey(video)), type: video.contentType as FileResult['type'], filename: videoName(video.contentType) };
 }
 private async keptVideo(reportId: string, videoId: string) {
  const [video] = await this.db.query(`SELECT id, "fileId", "contentType", "notKept", "keptAt" FROM claim_report_photos WHERE id = $1 AND "reportId" = $2 AND "contentType" LIKE 'video/%'`, [videoId, reportId]) as
   { id: string; fileId: string; contentType: StoredType; notKept: string | null; keptAt: Date | null }[];
  if (!video) throw new NotFoundException();
  if (video.notKept) throw new ConflictException(video.notKept === 'TOO_LARGE' ? 'This video is too large for the bot to keep (over 20 MB).' : 'This report already has 5 videos kept; this one wasn’t.');
  if (!this.storage.enabled) throw new ServiceUnavailableException('Videos can’t be kept here: file storage isn’t set up.');
  if (video.keptAt) return video;
  // One fetch per video at a time (a session lock on its own connection, held while Telegram sends it): someone playing it at
  // the same moment waits for that fetch instead of storing it twice.
  const runner = this.db.createQueryRunner();
  await runner.connect();
  try {
   const [{ locked }] = await runner.query(`SELECT pg_try_advisory_lock(${VIDEO_LOCK}, hashtext($1)) AS locked`, [videoId]);
   if (!locked) {
    await runner.release();
    for (const until = Date.now() + 100_000; Date.now() < until;) {
     await new Promise(resolve => setTimeout(resolve, 1000));
     const [row] = await this.db.query(`SELECT "keptAt", "notKept" FROM claim_report_photos WHERE id = $1`, [videoId]);
     if (row?.keptAt) return video;
     if (!row || row.notKept) break;
    }
    throw new ServiceUnavailableException('The video is still being fetched from Telegram. Try again in a moment.');
   }
   try {
    const [row] = await runner.query(`SELECT "keptAt" FROM claim_report_photos WHERE id = $1`, [videoId]);
    if (row?.keptAt) return video;
    const body = await this.download(video.fileId, 'video').catch(async error => {
     // Only Telegram saying it's over its limit marks it too large; a passing failure, or one it won't send, can be tried again.
     if (error instanceof VideoTooLarge) await this.db.query(`UPDATE claim_report_photos SET "notKept" = 'TOO_LARGE' WHERE id = $1 AND "keptAt" IS NULL`, [videoId]);
     throw error;
    });
    // Under the lock nobody else writes this key, so a file left by a fetch that stopped before keptAt is replaced.
    await this.storage.put(reportVideoKey(video), body, video.contentType, { replaceUnrecorded: true });
    await runner.query(`UPDATE claim_report_photos SET "keptAt" = now() WHERE id = $1`, [videoId]);
    return video;
   } finally { await runner.query(`SELECT pg_advisory_unlock(${VIDEO_LOCK}, hashtext($1))`, [videoId]).catch(() => undefined); }
  } finally { if (!runner.isReleased) await runner.release(); }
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
    if (!/^[a-z0-9 ]{4}$/i.test(body.subarray(4, 8).toString('latin1'))) throw new BadRequestException('Not a video.');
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
   if (error instanceof VideoTooLarge) throw error;
   if (error instanceof BadRequestException || (error instanceof TelegramError && ['TOO_LARGE', 'REJECTED', 'FORBIDDEN'].includes(error.code))) throw new BadRequestException('Telegram won’t send this file: it’s too large, unreadable or no longer there.');
   if (error instanceof TelegramError) throw new ServiceUnavailableException('The file couldn’t be fetched from Telegram. Try again in a minute.');
   throw error;
  }
 }

 async notAClaim(user: User, id: string, dto: NotAClaimDto) {
  requireClaims(user);
  const [row] = await updatedRows(this.db, `UPDATE claim_reports SET status = 'NOT_A_CLAIM', reason = $3, "decidedAt" = now(), "decidedBy" = $4, version = version + 1
   WHERE id = $1 AND version = $2 AND status = 'WAITING' RETURNING id`, [id, dto.version, dto.reason, user.id]);
  if (!row) throw new ConflictException('This report changed since you opened it. Reload the page and try again.');
  this.bot.refresh([id]);
  return { id };
 }
 /** The kind the group tapped, changed by the claims manager; the bot's message in the group follows. */
 async setKind(user: User, id: string, dto: ReportKindDto) {
  requireClaims(user);
  // Said by the claims team now: their name, and Accident shows the company's first steps in the group when written.
  const [row] = await updatedRows(this.db, `UPDATE claim_reports SET kind = $3::varchar, "kindBy" = $4, "kindClosedAt" = COALESCE("kindClosedAt", now()),
   "firstStepsShown" = $3::varchar = 'AUTO_LIABILITY' AND EXISTS(SELECT 1 FROM claim_settings WHERE btrim(COALESCE("accidentSteps", '')) <> ''), version = version + 1
   WHERE id = $1 AND version = $2 AND status = 'WAITING' AND NOT possible RETURNING id, version`, [id, dto.version, dto.kind, `${user.firstName} ${user.lastName}`.slice(0, 160)]);
  // Only a report still waiting has a kind to choose: not a possible claim (nobody said it's one) or one already handled.
  if (!row) throw new ConflictException('This report was handled or changed since you opened it. Reload the page and try again.');
  this.bot.refresh([id]);
  return row;
 }

 /** Takes a report into a claim, in the caller's transaction: its photos become the claim's files (fetched beforehand). */
 async takeInto(em: EntityManager, user: User, reportId: string, claimId: string, status: 'CLAIMED' | 'ADDED', version: number | null, photos: ReportFile[]) {
  const [report]: { open: boolean; version: number; number: number }[] = await em.query(`SELECT (status = 'WAITING' OR (status = 'NOT_A_CLAIM' AND answer = 'NOT_A_CLAIM' AND "decidedBy" IS NULL)) AS open, version, number FROM claim_reports WHERE id = $1 FOR UPDATE`, [reportId]);
  if (!report) throw new NotFoundException('That report no longer exists.');
  if (!report.open || (version !== null && report.version !== version)) throw new ConflictException('This report was handled or changed since you opened it. Reload the page.');
  await em.query(`UPDATE claim_reports SET status = $2, "claimId" = $3, reason = NULL, "decidedAt" = now(), "decidedBy" = $4, version = version + 1 WHERE id = $1`, [reportId, status, claimId, user.id]);
  for (const photo of photos) await insertClaimFile(em, { id: photo.id, claimId, contentType: photo.contentType, item: null,
   name: photo.contentType === 'application/pdf' ? (photo.fileName ?? `PDF from ${reportNumber(report.number)}`) : `${photo.contentType.startsWith('video/') ? 'Video' : 'Photo'} from ${reportNumber(report.number)}`, pageCount: photo.pageCount,
   digest: { sha256: photo.sha256, byteSize: photo.byteSize }, durationSeconds: photo.durationSeconds, source: 'TELEGRAM', reportId, uploadedBy: user.id });
  const [{ total }] = await em.query(`SELECT count(*)::int AS total FROM claim_report_photos WHERE "reportId" = $1`, [reportId]);
  const videos = photos.filter(photo => photo.contentType.startsWith('video/')).length;
  await claimEvent(em, user, claimId, 'REPORT_ADDED', null, { report: reportNumber(report.number), photos: photos.length - videos, ...(videos ? { videos } : {}), notKept: total - photos.length });
  await em.query(`UPDATE claims SET "lastChangeAt" = now(), version = version + 1, "updatedAt" = now() WHERE id = $1`, [claimId]);
 }
 /** Fetches a report's photos and stores them under the claim before the transaction that records them. */
 /** Refuses a report that was taken or changed before its photos are fetched (takeInto checks again under the lock). */
 async assertOpen(reportId: string, version: number | null) {
  // Open: waiting, or marked not a claim in the group by a tap (section 53), which the claims manager can still take.
  const [report]: { open: boolean; version: number }[] = await this.db.query(`SELECT (status = 'WAITING' OR (status = 'NOT_A_CLAIM' AND answer = 'NOT_A_CLAIM' AND "decidedBy" IS NULL)) AS open, version FROM claim_reports WHERE id = $1`, [reportId]);
  if (!report) throw new NotFoundException('That report no longer exists.');
  if (!report.open || (version !== null && report.version !== version)) throw new ConflictException('This report was handled or changed since you opened it. Reload the page.');
 }
 async fetchPhotos(reportId: string, claimId: string) {
  const rows: { id: string; fileId: string; contentType: StoredType; fileName: string | null; durationSeconds: number | null; keptAt: Date | null }[] = await this.db.query(`SELECT id, "fileId", "contentType", "fileName", "durationSeconds", "keptAt"
   FROM claim_report_photos WHERE "reportId" = $1 AND "notKept" IS NULL ORDER BY "createdAt" LIMIT ${MAX_REPORT_PHOTOS}`, [reportId]);
  // Without file storage (staging) no photo can be kept; the claim records how many weren't (takeInto) and shows photos as still needed.
  if (!rows.length || !this.storage.enabled) return [];
  // A few at a time, so 20 files never sit in memory at once (Render Free).
  const results: PromiseSettledResult<ReportFile>[] = [];
  const files = rows.filter(row => !row.contentType.startsWith('video/'));
  for (let at = 0; at < files.length; at += 4) results.push(...await Promise.allSettled(files.slice(at, at + 4).map(async row => {
   const { body, pageCount } = await this.download(row.fileId, row.contentType === 'application/pdf'), id = randomUUID();
   await this.storage.put(claimFileKey({ id, claimId, contentType: row.contentType }), body, row.contentType);
   return { id, sha256: sha256(body), byteSize: body.length, pageCount, contentType: row.contentType, fileName: row.fileName, durationSeconds: null };
  })));
  // Videos one at a time (up to 20 MB each): the copy already kept when someone played it, else fetched from Telegram.
  for (const row of rows.filter(row => row.contentType.startsWith('video/'))) results.push(...await Promise.allSettled([(async () => {
   const body = row.keptAt ? await this.storage.get(reportVideoKey(row)) : await this.download(row.fileId, 'video'), id = randomUUID();
   await this.storage.put(claimFileKey({ id, claimId, contentType: row.contentType }), body, row.contentType);
   return { id, sha256: sha256(body), byteSize: body.length, pageCount: null, contentType: row.contentType, fileName: row.fileName, durationSeconds: row.durationSeconds };
  })()]));
  return results.flatMap(result => result.status === 'fulfilled' ? [result.value] : []);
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
    if (!['OPEN', 'FILED'].includes(locked.status)) throw new ConflictException('That claim was settled, closed or dismissed meanwhile. Choose an open claim, or start a new one.');
    await this.takeInto(em, user, id, dto.claimId, 'ADDED', dto.version, photos);
   });
  } catch (error) { await this.forget(photos, dto.claimId); throw error; }
  this.bot.refresh([id]);
  return { claimId: dto.claimId };
 }

 /** Groups the bot is in and the settings (ClaimTelegramSettingsScreen), as recorded; Check now and the 30-second timer read Telegram. */
 async chats(user: User) {
  requireClaims(user);
  const chats = await this.db.query(`SELECT g.id, g.title, g.enabled, g.purpose, g."driverName", g."truckNumber", g."mcId", m.name AS mc, g."autoEnabled", g."confirmedAt", g."addedAt", g."leftAt", g.version,
   CASE WHEN g."pinMessageId" > 0 THEN g."pinState" END AS "pinState",
   (SELECT count(*)::int FROM claim_reports r WHERE r."chatId" = g.id) AS reports FROM claim_chats g LEFT JOIN mcs m ON m.id = g."mcId"
   ORDER BY (g.enabled AND g.purpose = 'DRIVER' AND g."confirmedAt" IS NULL) DESC, g."leftAt" IS NOT NULL, lower(g.title)`);
  const [settings] = await this.db.query(`SELECT keywords, "keywordsOn", "autoDriverGroups", "driverPattern", "askKeyword", "askKind", "askFollowUp", "showStatus", "pinOn", "pinText", "accidentSteps", "photoLists", version
   FROM claim_settings WHERE id = 1`);
  const mcs = await this.db.query(`SELECT id, name FROM mcs WHERE "archivedAt" IS NULL OR id IN (SELECT "mcId" FROM claim_chats WHERE "mcId" IS NOT NULL) ORDER BY lower(name)`);
  return { chats, settings, mcs, telegramEnabled: this.telegram.enabled, botUsername: this.telegram.botUsername };
 }
 /** Turns a group on or off and says whose it is. Confirming a driver group records who confirmed it; reports keep who it was then. */
 async updateChat(user: User, id: string, dto: ClaimChatDto) {
  requireClaims(user);
  const purpose = dto.purpose ?? null;
  if (dto.enabled && !purpose) throw new BadRequestException('Say whether this group is for one driver or something else.');
  if (purpose === 'DRIVER' && !dto.driverName) throw new BadRequestException('Enter the driver.');
  const driver = purpose === 'DRIVER';
  if (dto.mcId && !(await this.db.query(`SELECT 1 FROM mcs WHERE id = $1`, [dto.mcId])).length) throw new BadRequestException('Choose an MC from the list.');
  const [row] = await updatedRows(this.db, `UPDATE claim_chats SET enabled = $3, purpose = $4, "driverName" = $5, "truckNumber" = $6, "mcId" = CASE WHEN $9 THEN "mcId" ELSE $7 END,
   "confirmedAt" = CASE WHEN $3 AND $4::varchar IS NOT NULL THEN now() ELSE "confirmedAt" END, "confirmedBy" = CASE WHEN $3 AND $4::varchar IS NOT NULL THEN $8::uuid ELSE "confirmedBy" END,
   "driverId" = CASE WHEN $4::varchar = 'DRIVER' AND regexp_replace(lower(btrim("driverName")), '\\s+', ' ', 'g') = regexp_replace(lower(btrim($5::varchar)), '\\s+', ' ', 'g') THEN "driverId" ELSE NULL END, version = version + 1, "updatedAt" = now() WHERE id = $1 AND version = $2 RETURNING id, version`,
   [id, dto.version, dto.enabled, purpose, driver ? dto.driverName : null, driver ? dto.truckNumber || null : null, dto.mcId ?? null, user.id, dto.mcId === undefined]);
  if (!row) throw new ConflictException('This group changed since you opened it. Reload the page and try again.');
  // A group turned on gets the pinned how-to once (section 53), after the change is saved.
  if (dto.enabled) void this.bot.pinChat(id).catch(() => undefined);
  return row;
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
  const keywords = [...new Set(dto.keywords.map(word => word.trim().toLowerCase().replace(/\s+/g, ' ')).filter(Boolean))];
  const lists = dto.photoLists ? JSON.stringify(Object.fromEntries((['CARGO', 'AUTO_LIABILITY', 'OWN_EQUIPMENT'] as const).map(kind => [kind, dto.photoLists![kind].map(line => line.trim().replace(/\s+/g, ' ')).filter(Boolean)]))) : null;
  if (dto.photoLists && Object.values(dto.photoLists).flat().some(line => looksLikeSsn(line))) throw new BadRequestException('Remove what looks like an SSN from the photo lists.');
  const [before] = await this.db.query(`SELECT "pinText", "pinOn" FROM claim_settings WHERE id = 1`);
  // An empty pinned message is needed only while pinning is on; with it off, the words saved stay for when it's turned on again.
  let pinText = dto.pinText === undefined ? null : dto.pinText.trim();
  if (pinText === '' && (dto.pinOn ?? before?.pinOn)) throw new BadRequestException('Write the pinned message, or turn pinning off.');
  if (pinText === '') pinText = null;
  const [row] = await updatedRows(this.db, `UPDATE claim_settings SET keywords = $2, "keywordsOn" = $3, "autoDriverGroups" = $4, "driverPattern" = $5, "updatedBy" = $6,
   "askKeyword" = COALESCE($7, "askKeyword"), "askKind" = COALESCE($8, "askKind"), "askFollowUp" = COALESCE($9, "askFollowUp"), "showStatus" = COALESCE($10, "showStatus"), "pinOn" = COALESCE($11, "pinOn"),
   "pinText" = COALESCE($12, "pinText"), "accidentSteps" = CASE WHEN $13::boolean THEN NULLIF($14, '') ELSE "accidentSteps" END, "photoLists" = COALESCE($15::jsonb, "photoLists"),
   version = version + 1, "updatedAt" = now() WHERE id = 1 AND version = $1 RETURNING version`, [dto.version, keywords, dto.keywordsOn, dto.autoDriverGroups, dto.driverPattern, user.id,
   dto.askKeyword ?? null, dto.askKind ?? null, dto.askFollowUp ?? null, dto.showStatus ?? null, dto.pinOn ?? null, pinText, dto.accidentSteps !== undefined, dto.accidentSteps?.trim() ?? null, lists]);
  if (!row) throw new ConflictException('The settings changed since you opened them. Reload the page and try again.');
  // New words for the pinned message reach every group where the bot posted it.
  if (pinText !== null && pinText !== before?.pinText) this.bot.rewordPins();
  return row;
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
