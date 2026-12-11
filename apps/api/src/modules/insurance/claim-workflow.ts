import { randomUUID } from 'node:crypto';
import { BadRequestException, ConflictException, Injectable, NotFoundException, ServiceUnavailableException } from '@nestjs/common';
import { DataSource, EntityManager } from 'typeorm';
import { updatedRows } from '../../common/changed-rows';
import { inspectPdf } from '../documents/certificate';
import { decodePdf } from '../documents/images';
import { onboardingLimit } from '../onboarding/rate-limit';
import { usDay } from '../safety/screening-rules';
import { claimFileKey, StorageService } from '../storage/storage.service';
import { askIncident } from '../updates/accident-alert';
import { NotificationsService } from '../updates/notifications.service';
import { TelegramClient } from '../updates/telegram.client';
import type { User } from '../users/user.entity';
import { claimEvent, filedGaps, insertClaimFile, keepFiled, lockClaim, refuseWhileHeld } from './claims';
import { requireClaims } from './company-docs';
import { CorrespondenceDto, FOOTAGE_KINDS, FootageDto, HoldDto, IncidentLinkDto, KeyDatesDto, OPEN_STATUSES_SQL, ReserveDto, VersionDto, type ClaimKind } from './insurance.dto';

/** The claims Safety's incidents are about: an accident (auto liability) or damage to our own truck or trailer. */
const SAFETY_KINDS: readonly string[] = ['AUTO_LIABILITY', 'OWN_EQUIPMENT'];
/** Section 56: Safety's accidents this many days either side of the claim's day are offered for linking; a possible duplicate is this close. */
export const NEAR_DAYS = 3;
const DATE_FIELDS = ['receivedOn', 'insurerNotifiedOn', 'insurerNotifiedHow', 'respondBy', 'respondWhat', 'nextRespondBy', 'nextRespondWhat'] as const;
const PAST_ONLY = ['receivedOn', 'insurerNotifiedOn'] as const;

/**
 * The claims workflow (section 56, approved 2026-12-11): key dates and Mark done, the footage marked saved, the insurer's reserve,
 * correspondence, a litigation hold, the link to Safety's incident (or asking Safety to record one), and possible duplicates. The
 * claims roles only; every write takes the claim's version under FOR UPDATE and goes on its timeline.
 */
@Injectable()
export class ClaimWorkflowService {
 constructor(private readonly db: DataSource, private readonly storage: StorageService, private readonly notifications: NotificationsService, private readonly telegram: TelegramClient) {}

 private async bump(em: EntityManager, id: string, extra = '', params: unknown[] = []) {
  const [row] = await updatedRows(em, `UPDATE claims SET ${extra ? `${extra}, ` : ''}version = version + 1, "lastChangeAt" = now(), "updatedAt" = now() WHERE id = $1 RETURNING version`, [id, ...params]);
  return row.version as number;
 }

 /** Key dates: formal claim received, insurer notified (and how), respond by and what is due, and the next one. */
 async keyDates(user: User, id: string, dto: KeyDatesDto) {
  requireClaims(user);
  const today = usDay('latest');
  for (const field of PAST_ONLY) if (dto[field] && dto[field]! > today) throw new BadRequestException('That date can’t be in the future.');
  return this.db.transaction(async em => {
   const claim = await lockClaim(em, id, dto.version);
   const next = Object.fromEntries(DATE_FIELDS.map(field => [field, dto[field] === undefined ? (claim[field] ?? null) : (dto[field] || null)])) as Record<typeof DATE_FIELDS[number], string | null>;
   if (next.nextRespondBy && !next.respondBy) throw new BadRequestException('Enter the first respond-by date before the next one.');
   if (next.nextRespondBy && next.respondBy && next.nextRespondBy <= next.respondBy) throw new BadRequestException('The next respond-by date comes after the first.');
   if (next.respondWhat && !next.respondBy) throw new BadRequestException('Enter the respond-by date for what is due.');
   // Mark done moves the next date and what is due into place together, so what is due next needs its date.
   if (next.nextRespondWhat && !next.nextRespondBy) throw new BadRequestException('Enter the next respond-by date for what is due next.');
   if (next.insurerNotifiedHow && !next.insurerNotifiedOn) throw new BadRequestException('Enter when the insurer was told.');
   const changed = DATE_FIELDS.filter(field => String(claim[field] ?? '') !== String(next[field] ?? ''));
   if (!changed.length) return { id, version: claim.version };
   const version = await this.bump(em, id, DATE_FIELDS.map((field, index) => `"${field}" = $${index + 2}`).join(', '), DATE_FIELDS.map(field => next[field]));
   await claimEvent(em, user, id, 'DATES', null, { fields: changed });
   return { id, version };
  });
 }

 /** Mark the respond-by date done: the next one, when written, takes its place. */
 async respondDone(user: User, id: string, dto: VersionDto) {
  requireClaims(user);
  return this.db.transaction(async em => {
   const claim = await lockClaim(em, id, dto.version);
   if (!claim.respondBy) throw new BadRequestException('This claim has no respond-by date.');
   const version = await this.bump(em, id, `"respondBy" = "nextRespondBy", "respondWhat" = CASE WHEN "nextRespondBy" IS NULL THEN NULL ELSE "nextRespondWhat" END, "nextRespondBy" = NULL, "nextRespondWhat" = NULL`);
   await claimEvent(em, user, id, 'RESPOND_DONE', claim.respondWhat as string | null, { day: claim.respondBy, next: !!claim.nextRespondBy });
   return { id, version };
  });
 }

 /** The dashcam and ELD footage marked saved, with a note of where it is kept; a null note takes the mark off. */
 async footage(user: User, id: string, dto: FootageDto) {
  requireClaims(user);
  return this.db.transaction(async em => {
   const claim = await lockClaim(em, id, dto.version);
   if (!FOOTAGE_KINDS.includes(claim.kind as ClaimKind) || claim.evidenceVersion !== 2) throw new BadRequestException('This claim doesn’t ask for the footage.');
   // Taking the mark off removes something from the claim: not while it is on litigation hold.
   const note = dto.note || null;
   if (!note) refuseWhileHeld(claim);
   // A filed claim whose footage counted through the mark keeps it, as removing a file or Edit details would.
   const before = note ? null : await filedGaps(em, id);
   const version = await this.bump(em, id, `"footageSavedAt" = CASE WHEN $2::text IS NULL THEN NULL ELSE now() END, "footageSavedBy" = CASE WHEN $2::text IS NULL THEN NULL ELSE $3::uuid END, "footageNote" = $2`, [note, user.id]);
   if (!note) await keepFiled(em, id, before);
   await claimEvent(em, user, id, 'FOOTAGE', note, { saved: !!note });
   return { id, version };
  });
 }

 /** The insurer's reserve, as their adjuster or loss run says. Recorded only; every change kept on the timeline with the earlier amount. */
 async reserve(user: User, id: string, dto: ReserveDto) {
  requireClaims(user);
  if (dto.amount === undefined) throw new BadRequestException('Enter the reserve, or clear it.');
  if (dto.amount !== null && !dto.on) throw new BadRequestException('Enter the date of the reserve.');
  if (dto.on && dto.on > usDay('latest')) throw new BadRequestException('The date can’t be in the future.');
  return this.db.transaction(async em => {
   const claim = await lockClaim(em, id, dto.version);
   const set = dto.amount !== null;
   const version = await this.bump(em, id, `"reserveAmount" = $2, "reserveOn" = $3, "reserveSource" = $4`, [set ? dto.amount : null, set ? dto.on : null, set ? (dto.source || null) : null]);
   await claimEvent(em, user, id, 'RESERVE', null, { amount: set ? dto.amount : null, from: claim.reserveAmount === null ? null : Number(claim.reserveAmount) });
   return { id, version };
  });
 }

 /** A letter or email sent or received, with an optional PDF that also shows in Photos and files. Nothing is sent from here. */
 async addCorrespondence(user: User, id: string, dto: CorrespondenceDto) {
  requireClaims(user);
  if (dto.on > usDay('latest')) throw new BadRequestException('The date can’t be in the future.');
  let stored: { id: string; claimId: string; contentType: 'application/pdf' } | null = null, body: Buffer | null = null, pageCount: number | null = null;
  if (dto.file) {
   if (!this.storage.enabled) throw new ServiceUnavailableException('Uploads aren’t available right now.');
   await onboardingLimit(this.db, `claim-file:${user.id}`, 120, 3600);
   body = decodePdf(dto.file);
   pageCount = await inspectPdf(body).catch(() => { throw new BadRequestException('The PDF could not be read. Upload an unencrypted PDF.'); });
   stored = { id: randomUUID(), claimId: id, contentType: 'application/pdf' };
   await this.storage.put(claimFileKey(stored), body, 'application/pdf');
  }
  try {
   return await this.db.transaction(async em => {
    const claim = await lockClaim(em, id, dto.version);
    if (stored && body) await insertClaimFile(em, { ...stored, item: dto.what === 'FORMAL_CLAIM' ? 'FORMAL_CLAIM' : null, name: dto.fileName || null, pageCount, body, source: 'UPLOAD', reportId: null, uploadedBy: user.id });
    await em.query(`INSERT INTO claim_correspondence ("claimId", direction, "on", party, what, amount, note, "fileId", "createdBy") VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)`,
     [id, dto.direction, dto.on, dto.party, dto.what, dto.amount ?? null, dto.note || null, stored?.id ?? null, user.id]);
    // A formal claim received may fill Formal claim received while it is empty.
    const setReceived = !!dto.setReceived && dto.what === 'FORMAL_CLAIM' && dto.direction === 'RECEIVED' && !claim.receivedOn;
    const version = await this.bump(em, id, setReceived ? `"receivedOn" = $2` : '', setReceived ? [dto.on] : []);
    await claimEvent(em, user, id, 'CORRESPONDENCE', null, { direction: dto.direction, what: dto.what, party: dto.party, file: !!stored, setReceived });
    return { id, version };
   });
  } catch (error) { if (stored) await this.storage.remove(claimFileKey(stored)); throw error; }
 }
 async removeCorrespondence(user: User, id: string, entryId: string, dto: VersionDto) {
  requireClaims(user);
  return this.db.transaction(async em => {
   const claim = await lockClaim(em, id, dto.version);
   refuseWhileHeld(claim);
   const [entry] = await updatedRows(em, `UPDATE claim_correspondence SET "removedAt" = now(), "removedBy" = $3 WHERE id = $1 AND "claimId" = $2 AND "removedAt" IS NULL RETURNING what`, [entryId, id, user.id]);
   if (!entry) throw new NotFoundException('That entry isn’t on the claim any more.');
   const version = await this.bump(em, id);
   await claimEvent(em, user, id, 'CORRESPONDENCE_REMOVED', null, { what: entry.what });
   return { id, version };
  });
 }

 /** Litigation hold: nothing removed from the claim, and Keeping records keeps the linked driver's records, until it is ended here. */
 async hold(user: User, id: string, dto: HoldDto) {
  requireClaims(user);
  return this.db.transaction(async em => {
   const claim = await lockClaim(em, id, dto.version);
   if (dto.on === !!claim.holdAt) throw new BadRequestException(dto.on ? 'The claim is already on hold.' : 'The claim isn’t on hold.');
   const version = await this.bump(em, id, `"holdAt" = CASE WHEN $2 THEN now() END, "holdBy" = CASE WHEN $2 THEN $3::uuid END, "holdReason" = CASE WHEN $2 THEN $4 END`, [dto.on, user.id, dto.on ? dto.reason : null]);
   await claimEvent(em, user, id, dto.on ? 'HOLD_ON' : 'HOLD_OFF', dto.on ? dto.reason! : null, {});
   return { id, version };
  });
 }

 /** Safety's accidents of the claim's driver within NEAR_DAYS of its day: kind, day, state, line and preventability only. */
 async incidents(user: User, id: string) {
  requireClaims(user);
  const [claim]: { driverId: string | null; occurredOn: string | null; kind: ClaimKind; incidentAskedAt: Date | null; driverStatus: string | null }[] = await this.db.query(`SELECT c."driverId", to_char(c."occurredOn", 'YYYY-MM-DD') AS "occurredOn", c.kind, c."incidentAskedAt", d.status AS "driverStatus"
   FROM claims c LEFT JOIN drivers d ON d.id = c."driverId" WHERE c.id = $1`, [id]);
  if (!claim) throw new NotFoundException();
  if (!claim.driverId || !SAFETY_KINDS.includes(claim.kind)) return { items: [], canAsk: false };
  const items = await this.db.query(`SELECT id, kind, to_char("occurredOn", 'YYYY-MM-DD') AS "occurredOn", state, summary, preventable FROM driver_incidents
   WHERE "driverId" = $1 AND kind = 'ACCIDENT' AND "voidedAt" IS NULL AND ($2::date IS NULL OR "occurredOn" BETWEEN $2::date - $3::int AND $2::date + $3::int) ORDER BY "occurredOn" DESC LIMIT 10`, [claim.driverId, claim.occurredOn, NEAR_DAYS]);
  return { items, canAsk: !claim.incidentAskedAt && ['CLEARED', 'LEFT'].includes(claim.driverStatus ?? '') };
 }
 /** Links one of Safety's accidents of the claim's driver to the claim, or takes the link off (null). */
 async linkIncident(user: User, id: string, dto: IncidentLinkDto) {
  requireClaims(user);
  return this.db.transaction(async em => {
   const claim = await lockClaim(em, id, dto.version);
   if (dto.incidentId && !SAFETY_KINDS.includes(claim.kind as ClaimKind)) throw new BadRequestException('Only an accident or damage to our truck is linked to Safety’s incident.');
   if (dto.incidentId) {
    const [incident] = await em.query(`SELECT 1 FROM driver_incidents WHERE id = $1 AND "driverId" = $2 AND kind = 'ACCIDENT' AND "voidedAt" IS NULL FOR SHARE`, [dto.incidentId, claim.driverId]);
    if (!incident) throw new BadRequestException('Choose one of Safety’s accidents for this driver.');
   }
   const version = await this.bump(em, id, `"incidentId" = $2`, [dto.incidentId]);
   await claimEvent(em, user, id, 'INCIDENT_LINKED', null, { linked: !!dto.incidentId });
   return { id, version };
  });
 }
 /** Asks the driver's Safety Manager (else the Safety Director and the GM) to record the accident: a bell notice and a Telegram alert. */
 async askIncident(user: User, id: string, dto: VersionDto) {
  requireClaims(user);
  let alerts: string[] = [];
  const saved = await this.db.transaction(async em => {
   const claim = await lockClaim(em, id, dto.version);
   if (!SAFETY_KINDS.includes(claim.kind as ClaimKind)) throw new BadRequestException('Only an accident or damage to our truck goes to Safety.');
   if (!claim.driverId) throw new BadRequestException('Link the claim to Safety’s driver first.');
   if (claim.incidentId) throw new ConflictException('An incident is already linked to this claim.');
   if (claim.incidentAskedAt) throw new ConflictException('Safety was already asked.');
   // Read without a lock: Safety's Record incident locks the driver and then the claim, so locking the driver after the claim here could deadlock.
   const [driver]: { status: string }[] = await em.query(`SELECT status FROM drivers WHERE id = $1`, [claim.driverId]);
   if (!driver || !['CLEARED', 'LEFT'].includes(driver.status)) throw new ConflictException('Safety records incidents only for drivers who were cleared.');
   const version = await this.bump(em, id, `"incidentAskedAt" = now(), "incidentAskedBy" = $2`, [user.id]);
   alerts = await askIncident(em, id, claim.driverId as string, this.telegram.enabled);
   await claimEvent(em, user, id, 'INCIDENT_ASKED', null, {});
   return { id, version };
  });
  // Sent now, after the save; the sweeper sends any that fail.
  this.notifications.dispatch(alerts);
  return saved;
 }

 /**
  * Possible duplicates of a new claim (section 56, A4): an open or recent claim with the same driver or truck within NEAR_DAYS, or the
  * same load. It only asks; nothing is refused.
  */
 async duplicates(user: User, query: { driverName?: string; truckNumber?: string; loadNumber?: string; occurredOn?: string; excludeId?: string }) {
  requireClaims(user);
  const norm = (value?: string) => value?.trim().replace(/\s+/g, ' ').toLowerCase() || null;
  const driver = norm(query.driverName), truck = norm(query.truckNumber)?.replace(/^#/, '') ?? null, load = norm(query.loadNumber), day = query.occurredOn || null;
  if (!driver && !truck && !load) return { items: [] };
  const items = await this.db.query(`SELECT c.id, c.number, c.kind, c.status, to_char(c."occurredOn", 'YYYY-MM-DD') AS "occurredOn", c."driverName", c."truckNumber", c."loadNumber",
    ($3::text IS NOT NULL AND regexp_replace(lower(btrim(c."loadNumber")), '\\s+', ' ', 'g') = $3) AS "sameLoad"
   FROM claims c WHERE c.id IS DISTINCT FROM $5::uuid AND (
    ($3::text IS NOT NULL AND regexp_replace(lower(btrim(c."loadNumber")), '\\s+', ' ', 'g') = $3)
    OR ($4::date IS NOT NULL AND c."occurredOn" BETWEEN $4::date - ${NEAR_DAYS} AND $4::date + ${NEAR_DAYS} AND (
     ($1::text IS NOT NULL AND regexp_replace(lower(btrim(c."driverName")), '\\s+', ' ', 'g') = $1)
     OR ($2::text IS NOT NULL AND ltrim(regexp_replace(lower(btrim(c."truckNumber")), '\\s+', ' ', 'g'), '#') = $2))))
   ORDER BY (c.status IN ${OPEN_STATUSES_SQL}) DESC, c."occurredOn" DESC NULLS LAST LIMIT 5`, [driver, truck, load, day, query.excludeId ?? null]);
  return { items: items.map((item: { number: number }) => ({ ...item, numberLabel: `C-${String(item.number).padStart(4, '0')}` })) };
 }
}
