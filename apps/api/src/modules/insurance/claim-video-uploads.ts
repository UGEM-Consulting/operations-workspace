import { randomUUID } from 'node:crypto';
import { BadRequestException, BeforeApplicationShutdown, ConflictException, Injectable, Logger, NotFoundException, OnApplicationBootstrap, ServiceUnavailableException } from '@nestjs/common';
import { DataSource, EntityManager } from 'typeorm';
import { updatedRows } from '../../common/changed-rows';
import { onboardingLimit } from '../onboarding/rate-limit';
import { claimFileKey, StorageService } from '../storage/storage.service';
import type { User } from '../users/user.entity';
import { claimEvent, insertClaimFile } from './claims';
import { requireClaims } from './company-docs';
import { MAX_UPLOADED_VIDEOS, VideoPieceDto, VideoUploadDto } from './insurance.dto';

/** Section 72's limits (approved Dec 10, 2026). */
export const UPLOADS_AT_ONCE = 3, UPLOADS_PER_HOUR = 20, UPLOAD_HOURS = 24;
/**
 * The page says it is still sending every minute (alive); an upload not heard from for this long (a closed tab, a phone that lost
 * its signal) stops counting toward the limits. It can still be confirmed until it runs out, if the page comes back.
 */
export const ALIVE_MINUTES = 5;
const ALIVE = `"aliveAt" > now() - interval '${ALIVE_MINUTES} minutes'`;
/** Pieces the browser sends straight to storage (a multiple of 256 KiB, as resumable uploads need), and through the BFF in development. */
export const STORAGE_PIECE_BYTES = 8 * 1024 * 1024, LOCAL_PIECE_BYTES = 3 * 1024 * 1024;
const FINGERPRINT_MS = 5 * 60_000, FINGERPRINT_LEASE_MINUTES = 30;
type Upload = { id: string; claimId: string; fileId: string; contentType: 'video/mp4' | 'video/quicktime'; byteSize: number; item: string | null; name: string | null; durationSeconds: number | null };

/** An MP4 or MOV file is a list of boxes; the first one's type is four printable letters (ftyp, moov, wide, free...), as section 54 checks. */
export const looksLikeVideo = (head: Buffer) => head.length >= 8 && /^[a-z0-9 ]{4}$/i.test(head.subarray(4, 8).toString('latin1'));

/**
 * Videos the claims roles add to a claim from a computer or phone (section 72). A video can be larger than the BFF passes
 * (about 4.5 MB), so the browser sends it straight to the private bucket, through an upload the API opens for exactly the key,
 * type and size it chose; the address goes to the browser once and is never stored or logged. Confirm reads only the stored
 * file's size and first bytes, so it answers in a second or two; the fingerprint every claim file keeps is worked out afterwards
 * by the fingerprint job, which reads the file once as a stream. In development (local storage) the pieces come through the API.
 */
@Injectable()
export class ClaimVideoUploadsService implements OnApplicationBootstrap, BeforeApplicationShutdown {
 private readonly logger = new Logger('ClaimVideoUploads');
 constructor(private readonly db: DataSource, private readonly storage: StorageService) {}

 /** Opens an upload: checks the claim and the limits, records it, and opens the upload in storage for that one file. */
 async start(user: User, claimId: string, dto: VideoUploadDto, origin: string) {
  requireClaims(user);
  if (!this.storage.enabled) throw new ServiceUnavailableException('Uploads aren’t available right now.');
  await onboardingLimit(this.db, `claim-video-upload:${user.id}`, UPLOADS_PER_HOUR, 3600);
  const upload: Upload = { id: randomUUID(), claimId, fileId: randomUUID(), contentType: dto.contentType, byteSize: dto.byteSize, item: dto.item ?? null, name: dto.name || null, durationSeconds: dto.durationSeconds ?? null };
  await this.db.transaction(async em => {
   const [claim] = await em.query(`SELECT id FROM claims WHERE id = $1 FOR UPDATE`, [claimId]);
   if (!claim) throw new NotFoundException();
   // Per person, across tabs and devices; the person's own uploads are serialised by this advisory lock.
   await em.query(`SELECT pg_advisory_xact_lock(hashtext('claim-video-upload:' || $1::text))`, [user.id]);
   const [{ mine }] = await em.query(`SELECT count(*)::int AS mine FROM claim_video_uploads WHERE "createdBy" = $1 AND status = 'WAITING' AND "expiresAt" > now() AND ${ALIVE}`, [user.id]);
   if (mine >= UPLOADS_AT_ONCE) throw new ConflictException(`You have ${UPLOADS_AT_ONCE} videos uploading already. Wait for one to finish.`);
   if (await this.added(em, claimId, true) >= MAX_UPLOADED_VIDEOS) throw new ConflictException({ message: tooMany, reason: 'VIDEO_LIMIT' });
   await em.query(`INSERT INTO claim_video_uploads (id, "claimId", "fileId", "contentType", "byteSize", item, name, "durationSeconds", "createdBy", "expiresAt")
    VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, now() + interval '${UPLOAD_HOURS} hours')`, [upload.id, claimId, upload.fileId, upload.contentType, upload.byteSize, upload.item, upload.name, upload.durationSeconds, user.id]);
  });
  let url: string | null;
  try { url = await this.storage.startUpload(this.key(upload), upload.contentType, upload.byteSize, origin); }
  catch (error) { await this.end(upload.id, 'CANCELLED'); throw error; }
  return { uploadId: upload.id, url, pieceBytes: url ? STORAGE_PIECE_BYTES : LOCAL_PIECE_BYTES, local: !url };
 }

 /** Development only: a piece through the API into local storage. Refused (404) wherever the bucket takes the pieces. */
 async piece(user: User, claimId: string, uploadId: string, dto: VideoPieceDto) {
  requireClaims(user);
  if (!this.storage.local) throw new NotFoundException();
  const upload = await this.waiting(user, claimId, uploadId);
  const body = Buffer.from(dto.data, 'base64');
  if (dto.offset + body.length > upload.byteSize) throw new BadRequestException('This piece goes past the size the upload started with.');
  const received = await this.storage.writePiece(this.key(upload), dto.offset, body);
  await this.touch(upload.id);
  // A piece past what arrived (an earlier one was lost): the browser goes on from what is stored.
  if (received === null) throw new ConflictException({ message: 'A piece was missed. Going on from what arrived.', received: await this.storage.storedBytes(this.key(upload)) });
  return { received };
 }

 /** The page is still sending (every minute while an upload is open in it), so the upload keeps counting toward the limits. */
 async alive(user: User, claimId: string, uploadId: string) {
  requireClaims(user);
  await onboardingLimit(this.db, `claim-video-alive:${user.id}`, 120, 900);
  const rows = await updatedRows(this.db, `UPDATE claim_video_uploads SET "aliveAt" = now() WHERE id = $1 AND "claimId" = $2 AND "createdBy" = $3 AND status = 'WAITING' AND "expiresAt" > now() RETURNING id`, [uploadId, claimId, user.id]);
  return { alive: rows.length > 0 };
 }

 /**
 * The stored file: its size and first bytes checked, then recorded on the claim under its lock, counted again. Safe to repeat: an
 * upload already added answers as it did, so a page whose answer was lost never adds the video twice.
 */
 async done(user: User, claimId: string, uploadId: string) {
  requireClaims(user);
  await onboardingLimit(this.db, `claim-video-done:${user.id}`, 60, 900);
  const before = await this.addedAlready(claimId, uploadId, user.id);
  if (before) return before;
  const upload = await this.waiting(user, claimId, uploadId);
  const key = this.key(upload);
  const stored = await this.storage.inspect(key);
  if (!stored || stored.size < upload.byteSize) throw new ConflictException({ message: 'The video hasn’t finished uploading. Try again.', reason: 'NOT_FINISHED' });
  if (stored.size !== upload.byteSize) { await this.refuse(upload, key); throw new BadRequestException('The file stored isn’t the size the upload started with. Choose the video again.'); }
  if (!looksLikeVideo(stored.head)) { await this.refuse(upload, key); throw new BadRequestException('This file isn’t a video the workspace can play. It wasn’t added.'); }
  let result: { id: string; version: number; fileId: string };
  try {
   result = await this.db.transaction(async em => {
    const [claim] = await em.query(`SELECT id FROM claims WHERE id = $1 FOR UPDATE`, [claimId]);
    if (!claim) throw new NotFoundException();
    const [still] = await updatedRows(em, `UPDATE claim_video_uploads SET status = 'ADDED', "endedAt" = now() WHERE id = $1 AND status = 'WAITING' AND "expiresAt" > now() RETURNING id`, [upload.id]);
    if (!still) throw new Ended();
    // Up to 3 uploads may run at once: the count is checked again here, under the claim's lock.
    if (await this.added(em, claimId, false) >= MAX_UPLOADED_VIDEOS) throw new LimitReached();
    await insertClaimFile(em, { id: upload.fileId, claimId, contentType: upload.contentType, item: upload.item, name: upload.name, pageCount: null, digest: { sha256: null, byteSize: upload.byteSize },
     durationSeconds: upload.durationSeconds, source: 'UPLOAD', reportId: null, uploadedBy: user.id });
    // The claim's version stays: a video finishing in the background never makes Edit details or another action on the page stale (as section 54's videos).
    const [row] = await updatedRows(em, `UPDATE claims SET "lastChangeAt" = now(), "updatedAt" = now() WHERE id = $1 RETURNING version`, [claimId]);
    await claimEvent(em, user, claimId, 'VIDEO_ADDED', null, { item: upload.item });
    return { id: claimId, version: row.version as number, fileId: upload.fileId };
   });
  } catch (error) {
   if (error instanceof LimitReached) { await this.refuse(upload, key); throw new ConflictException({ message: tooMany, reason: 'VIDEO_LIMIT' }); }
   // Another confirm of the same upload (a second tab, or a retry while the first was still saving) added it meanwhile.
   if (error instanceof Ended) { const added = await this.addedAlready(claimId, uploadId, user.id); if (added) return added; throw ended(); }
   throw error;
  }
  this.kick();
  return result;
 }

 /** The browser has ended the upload in storage (only it holds the address); the record ends and what arrived is removed. */
 async cancel(user: User, claimId: string, uploadId: string) {
  requireClaims(user);
  const [upload]: Upload[] = await updatedRows(this.db, `UPDATE claim_video_uploads SET status = 'CANCELLED', "endedAt" = now()
   WHERE id = $1 AND "claimId" = $2 AND "createdBy" = $3 AND status = 'WAITING' RETURNING id, "claimId", "fileId", "contentType"`, [uploadId, claimId, user.id]);
  if (upload) await this.storage.remove(this.key(upload));
  return { cancelled: !!upload };
 }

 /** Videos added on the claim page and not removed; at start, uploads still waiting count too. Telegram videos never do. */
 private async added(q: Pick<EntityManager, 'query'>, claimId: string, withWaiting: boolean): Promise<number> {
  const [{ n }] = await q.query(`SELECT (SELECT count(*)::int FROM claim_files WHERE "claimId" = $1 AND source = 'UPLOAD' AND "contentType" LIKE 'video/%' AND "removedAt" IS NULL)
   ${withWaiting ? `+ (SELECT count(*)::int FROM claim_video_uploads WHERE "claimId" = $1 AND status = 'WAITING' AND "expiresAt" > now() AND ${ALIVE})` : ''} AS n`, [claimId]);
  return n;
 }
 private async waiting(user: User, claimId: string, uploadId: string): Promise<Upload> {
  const [upload]: Upload[] = await this.db.query(`SELECT id, "claimId", "fileId", "contentType", "byteSize"::float AS "byteSize", item, name, "durationSeconds" FROM claim_video_uploads
   WHERE id = $1 AND "claimId" = $2 AND "createdBy" = $3 AND status = 'WAITING' AND "expiresAt" > now()`, [uploadId, claimId, user.id]);
  if (!upload) throw ended();
  return upload;
 }
 /** An upload of theirs already on the claim: the same answer a first confirm gave (the claim's version as it is now). */
 private async addedAlready(claimId: string, uploadId: string, userId: string) {
  const [row]: { fileId: string; version: number }[] = await this.db.query(`SELECT u."fileId", c.version FROM claim_video_uploads u JOIN claims c ON c.id = u."claimId"
   WHERE u.id = $1 AND u."claimId" = $2 AND u."createdBy" = $3 AND u.status = 'ADDED'`, [uploadId, claimId, userId]);
  return row ? { id: claimId, version: row.version, fileId: row.fileId, already: true } : null;
 }
 private touch(id: string) { return this.db.query(`UPDATE claim_video_uploads SET "aliveAt" = now() WHERE id = $1`, [id]); }
 private async refuse(upload: Upload, key: string) {
  await this.end(upload.id, 'REFUSED');
  await this.storage.remove(key);
 }
 private end(id: string, status: 'CANCELLED' | 'REFUSED') {
  return this.db.query(`UPDATE claim_video_uploads SET status = $2, "endedAt" = now() WHERE id = $1 AND status = 'WAITING'`, [id, status]).catch(() => undefined);
 }
 private key(upload: Pick<Upload, 'claimId' | 'fileId' | 'contentType'>) { return claimFileKey({ id: upload.fileId, claimId: upload.claimId, contentType: upload.contentType }); }

 // The fingerprint job ------------------------------------------------------------------------------------------------------
 /**
  * Works out the SHA-256 of each uploaded video recorded without one, reading the stored file once as a stream: after each
  * confirm, every 5 minutes and a minute after startup (never in tests, which call it). One run at a time per instance, and each
  * file is claimed first (claim_files."fingerprintAt", a lease of FINGERPRINT_LEASE_MINUTES, FOR UPDATE SKIP LOCKED), so several
  * instances during a deploy never read the same video twice; a file that failed is tried again once its lease runs out. Stops at
  * shutdown before it could start again. The log gets a count only.
  */
 fingerprints(): Promise<number> {
  this.run ??= this.fingerprintBatch().finally(() => { this.run = null; });
  return this.run;
 }
 private run: Promise<number> | null = null;
 private timer: NodeJS.Timeout | null = null;
 private first: NodeJS.Timeout | null = null;
 private stopping = false;
 private kick() { if (process.env.NODE_ENV !== 'test' && !this.stopping) void this.fingerprints().catch(() => undefined); }
 private async fingerprintBatch(): Promise<number> {
  if (!this.storage.enabled || this.stopping) return 0;
  const rows: { id: string; claimId: string; contentType: string }[] = await updatedRows(this.db, `UPDATE claim_files SET "fingerprintAt" = now()
   WHERE id IN (SELECT id FROM claim_files WHERE sha256 IS NULL AND ("fingerprintAt" IS NULL OR "fingerprintAt" < now() - interval '${FINGERPRINT_LEASE_MINUTES} minutes')
    ORDER BY "createdAt" LIMIT 5 FOR UPDATE SKIP LOCKED) RETURNING id, "claimId", "contentType"`, []);
  let done = 0, failed = 0;
  for (const row of rows) {
   if (this.stopping) break;
   try {
    const digest = await this.storage.fingerprint(claimFileKey(row));
    await this.db.query(`UPDATE claim_files SET sha256 = $2 WHERE id = $1 AND sha256 IS NULL`, [row.id, digest]);
    done++;
   } catch { failed++; }
  }
  if (failed) this.logger.warn(`Fingerprints: ${failed} uploaded videos couldn’t be read; tried again later`);
  return done;
 }
 onApplicationBootstrap() {
  if (process.env.NODE_ENV === 'test' || !this.storage.enabled) return;
  this.first = setTimeout(() => { this.first = null; if (this.stopping) return; this.kick(); this.timer = setInterval(() => this.kick(), FINGERPRINT_MS); this.timer.unref(); }, 60_000);
  this.first.unref();
 }
 async beforeApplicationShutdown() {
  this.stopping = true;
  if (this.first) clearTimeout(this.first);
  if (this.timer) clearInterval(this.timer);
  // A file being read gets a few seconds; one cut off is read again after the restart, once its lease runs out.
  if (this.run) await Promise.race([this.run.catch(() => undefined), new Promise(resolve => setTimeout(resolve, 15_000).unref())]);
 }
}
const tooMany = `This claim has ${MAX_UPLOADED_VIDEOS} videos added here. Remove one you don’t need to add another.`;
class LimitReached extends Error {}
class Ended extends Error {}
const ended = () => new ConflictException({ message: 'This upload ended. Choose the video again.', reason: 'UPLOAD_ENDED' });
