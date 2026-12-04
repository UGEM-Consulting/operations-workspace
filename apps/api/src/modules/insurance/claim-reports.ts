import { randomUUID } from 'node:crypto';
import { BadRequestException, ConflictException, Injectable, NotFoundException, ServiceUnavailableException } from '@nestjs/common';
import { Type } from 'class-transformer';
import { ArrayMaxSize, IsArray, IsBoolean, IsIn, IsInt, IsOptional, IsString, IsUUID, Matches, MaxLength, Min, MinLength, ValidateIf } from 'class-validator';
import { DataSource, EntityManager } from 'typeorm';
import { updatedRows } from '../../common/changed-rows';
import type { FileResult } from '../documents/documents.service';
import { cleanJpeg } from '../documents/images';
import { inspectPdf } from '../documents/certificate';
/** A report's photo or PDF, fetched from Telegram and stored under the claim before the transaction that records it. */
export interface ReportFile { id: string; body: Buffer; pageCount: number | null; contentType: 'image/jpeg' | 'application/pdf'; fileName: string | null }
import { onboardingLimit } from '../onboarding/rate-limit';
import { oneLine, text } from '../safety/dto-helpers';
import { NoSsn } from '../safety/pii';
import { claimFileKey, StorageService } from '../storage/storage.service';
import { reportNumber } from '../updates/claim-intake';
import { MAX_TELEGRAM_PDF_BYTES, TelegramClient, TelegramError } from '../updates/telegram.client';
import { UpdatesService } from '../updates/updates.service';
import type { User } from '../users/user.entity';
import { claimEvent, claimNumber, insertClaimFile } from './claims';
import { requireClaims } from './company-docs';

/** At most this many of a report's photos are copied into a claim, fetched together (each waits at most 10 seconds). */
export const MAX_REPORT_PHOTOS = 20;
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
export class ClaimSettingsDto {
 @IsInt() @Min(1) version!: number;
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
 constructor(private readonly db: DataSource, private readonly storage: StorageService, private readonly telegram: TelegramClient, private readonly updates: UpdatesService) {}

 async list(user: User, tab: 'WAITING' | 'POSSIBLE' | 'DONE') {
  requireClaims(user);
  const where = tab === 'DONE' ? `r.status <> 'WAITING'` : `r.status = 'WAITING' AND r.possible = ${tab === 'POSSIBLE'}`;
  const reports: { id: string; number: number; driverName: string | null; truckNumber: string | null; lastMessageAt: string }[] = await this.db.query(`SELECT r.id, r.number, r.how, r.possible, r.status,
   r."claimId", c.number AS "claimNumber", r.reason, r."senderName", r."senderUsername", su."firstName" || ' ' || su."lastName" AS "senderStaff", sm."firstName" || ' ' || sm."lastName" AS "senderDispatcher", r."senderMemberId", r."driverName", r."truckNumber",
   r."createdAt", r."lastMessageAt", r.version, g.title AS "groupTitle", g.purpose AS "groupPurpose", m.name AS mc, du."firstName" || ' ' || du."lastName" AS "decidedBy", r."decidedAt"
   FROM claim_reports r JOIN claim_chats g ON g.id = r."chatId" LEFT JOIN claims c ON c.id = r."claimId" LEFT JOIN users su ON su.id = r."senderUserId" LEFT JOIN dispatch_members sm ON sm.id = r."senderMemberId"
   LEFT JOIN mcs m ON m.id = r."mcId" LEFT JOIN users du ON du.id = r."decidedBy" WHERE ${where} ORDER BY r."lastMessageAt" DESC LIMIT 200`);
  const ids = reports.map(report => report.id);
  const [messages, photos] = ids.length ? await Promise.all([
   this.db.query(`SELECT id, "reportId", text, "senderName", "sentAt" FROM claim_report_messages WHERE "reportId" = ANY($1) ORDER BY "sentAt"`, [ids]),
   this.db.query(`SELECT id, "reportId", "contentType", "fileName" FROM claim_report_photos WHERE "reportId" = ANY($1) ORDER BY "createdAt"`, [ids])]) : [[], []];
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
    photos: photos.filter((row: { reportId: string; contentType: string }) => row.reportId === report.id && row.contentType !== 'application/pdf').map((row: { id: string }) => row.id),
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
  const [report] = await this.db.query(`SELECT r.id, r.status, r."driverName", r."truckNumber", r."mcId", r.version, g.title AS "groupTitle" FROM claim_reports r JOIN claim_chats g ON g.id = r."chatId" WHERE r.id = $1`, [id]);
  if (!report) throw new NotFoundException();
  if (report.status !== 'WAITING') throw new ConflictException('This report was already handled.');
  const messages: { text: string | null }[] = await this.db.query(`SELECT text FROM claim_report_messages WHERE "reportId" = $1 ORDER BY "sentAt"`, [id]);
  return { reportId: id, numberLabel: reportNumber(await this.number(id)), groupTitle: report.groupTitle, driverName: report.driverName, truckNumber: report.truckNumber, mcId: report.mcId,
   description: messages.map(row => row.text).filter(Boolean).join('\n').slice(0, 2000) };
 }
 private async number(id: string) { const [row] = await this.db.query(`SELECT number FROM claim_reports WHERE id = $1`, [id]); return row.number as number; }

 /** A report photo, fetched from Telegram when the manager opens it. */
 async photo(user: User, reportId: string, photoId: string): Promise<FileResult> {
  requireClaims(user);
  await onboardingLimit(this.db, `claim-report-photo:${user.id}`, 120, 900);
  const [photo] = await this.db.query(`SELECT "fileId", "contentType" FROM claim_report_photos WHERE id = $1 AND "reportId" = $2`, [photoId, reportId]) as { fileId: string; contentType: string }[];
  if (!photo) throw new NotFoundException();
  const pdf = photo.contentType === 'application/pdf';
  return { body: (await this.download(photo.fileId, pdf)).body, type: pdf ? 'application/pdf' : 'image/jpeg', filename: pdf ? 'report.pdf' : 'photo.jpg' };
 }
 /** A photo is cleaned like an upload; a PDF must be a readable PDF, and its page count is kept. */
 private async download(fileId: string, pdf = false): Promise<{ body: Buffer; pageCount: number | null }> {
  try {
   // A PDF must fit through the BFF (about 4.5 MB) to be opened; a larger one isn't fetched and counts as not kept.
   const body = await this.telegram.downloadFile(fileId, pdf ? MAX_TELEGRAM_PDF_BYTES : undefined);
   if (!pdf) return { body: cleanJpeg(body), pageCount: null };
   if (body.subarray(0, 5).toString('latin1') !== '%PDF-') throw new BadRequestException('Not a PDF.');
   return { body, pageCount: await inspectPdf(body).catch(() => { throw new BadRequestException('Not a readable PDF.'); }) };
  }
  catch (error) {
   // Telegram won't send it (too big, size unknown, or gone): no point trying again.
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
  return { id };
 }

 /** Takes a report into a claim, in the caller's transaction: its photos become the claim's files (fetched beforehand). */
 async takeInto(em: EntityManager, user: User, reportId: string, claimId: string, status: 'CLAIMED' | 'ADDED', version: number | null, photos: ReportFile[]) {
  const [report]: { status: string; version: number; number: number }[] = await em.query(`SELECT status, version, number FROM claim_reports WHERE id = $1 FOR UPDATE`, [reportId]);
  if (!report) throw new NotFoundException('That report no longer exists.');
  if (report.status !== 'WAITING' || (version !== null && report.version !== version)) throw new ConflictException('This report was handled or changed since you opened it. Reload the page.');
  await em.query(`UPDATE claim_reports SET status = $2, "claimId" = $3, "decidedAt" = now(), "decidedBy" = $4, version = version + 1 WHERE id = $1`, [reportId, status, claimId, user.id]);
  for (const photo of photos) await insertClaimFile(em, { id: photo.id, claimId, contentType: photo.contentType, item: null,
   name: photo.contentType === 'application/pdf' ? (photo.fileName ?? `PDF from ${reportNumber(report.number)}`) : `Photo from ${reportNumber(report.number)}`, pageCount: photo.pageCount, body: photo.body,
   source: 'TELEGRAM', reportId, uploadedBy: user.id });
  const [{ total }] = await em.query(`SELECT count(*)::int AS total FROM claim_report_photos WHERE "reportId" = $1`, [reportId]);
  await claimEvent(em, user, claimId, 'REPORT_ADDED', null, { report: reportNumber(report.number), photos: photos.length, notKept: total - photos.length });
  await em.query(`UPDATE claims SET "lastChangeAt" = now(), version = version + 1, "updatedAt" = now() WHERE id = $1`, [claimId]);
 }
 /** Fetches a report's photos and stores them under the claim before the transaction that records them. */
 /** Refuses a report that was taken or changed before its photos are fetched (takeInto checks again under the lock). */
 async assertOpen(reportId: string, version: number | null) {
  const [report]: { status: string; version: number }[] = await this.db.query(`SELECT status, version FROM claim_reports WHERE id = $1`, [reportId]);
  if (!report) throw new NotFoundException('That report no longer exists.');
  if (report.status !== 'WAITING' || (version !== null && report.version !== version)) throw new ConflictException('This report was handled or changed since you opened it. Reload the page.');
 }
 async fetchPhotos(reportId: string, claimId: string) {
  const rows: { fileId: string; contentType: 'image/jpeg' | 'application/pdf'; fileName: string | null }[] = await this.db.query(`SELECT "fileId", "contentType", "fileName" FROM claim_report_photos WHERE "reportId" = $1 ORDER BY "createdAt" LIMIT ${MAX_REPORT_PHOTOS}`, [reportId]);
  // Without file storage (staging) no photo can be kept; the claim records how many weren't (takeInto) and shows photos as still needed.
  if (!rows.length || !this.storage.enabled) return [];
  // A few at a time, so 20 files never sit in memory at once (Render Free).
  const results: PromiseSettledResult<ReportFile>[] = [];
  for (let at = 0; at < rows.length; at += 4) results.push(...await Promise.allSettled(rows.slice(at, at + 4).map(async row => {
   const { body, pageCount } = await this.download(row.fileId, row.contentType === 'application/pdf'), id = randomUUID();
   await this.storage.put(claimFileKey({ id, claimId, contentType: row.contentType }), body, row.contentType);
   return { id, body, pageCount, contentType: row.contentType, fileName: row.fileName };
  })));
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
  return { claimId: dto.claimId };
 }

 /** Groups the bot is in and the settings (ClaimTelegramSettingsScreen), as recorded; Check now and the 30-second timer read Telegram. */
 async chats(user: User) {
  requireClaims(user);
  const chats = await this.db.query(`SELECT g.id, g.title, g.enabled, g.purpose, g."driverName", g."truckNumber", g."mcId", m.name AS mc, g."autoEnabled", g."confirmedAt", g."addedAt", g."leftAt", g.version,
   (SELECT count(*)::int FROM claim_reports r WHERE r."chatId" = g.id) AS reports FROM claim_chats g LEFT JOIN mcs m ON m.id = g."mcId"
   ORDER BY (g.enabled AND g.purpose = 'DRIVER' AND g."confirmedAt" IS NULL) DESC, g."leftAt" IS NOT NULL, lower(g.title)`);
  const [settings] = await this.db.query(`SELECT keywords, "keywordsOn", "autoDriverGroups", "driverPattern", version FROM claim_settings WHERE id = 1`);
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
  return row;
 }
 async updateSettings(user: User, dto: ClaimSettingsDto) {
  requireClaims(user);
  const keywords = [...new Set(dto.keywords.map(word => word.trim().toLowerCase().replace(/\s+/g, ' ')).filter(Boolean))];
  const [row] = await updatedRows(this.db, `UPDATE claim_settings SET keywords = $2, "keywordsOn" = $3, "autoDriverGroups" = $4, "driverPattern" = $5, "updatedBy" = $6, version = version + 1, "updatedAt" = now()
   WHERE id = 1 AND version = $1 RETURNING version`, [dto.version, keywords, dto.keywordsOn, dto.autoDriverGroups, dto.driverPattern, user.id]);
  if (!row) throw new ConflictException('The settings changed since you opened them. Reload the page and try again.');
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
