import { randomUUID } from 'node:crypto';
import { BadRequestException, ConflictException, Injectable, NotFoundException, ServiceUnavailableException } from '@nestjs/common';
import { updatedRows } from '../../common/changed-rows';
import { DataSource, EntityManager } from 'typeorm';
import type { FileResult } from '../documents/documents.service';
import { decodeJpeg, decodePdf, sha256 } from '../documents/images';
import { onboardingLimit } from '../onboarding/rate-limit';
import { inspectPdf } from '../documents/certificate';
import { usDay } from '../safety/screening-rules';
import { claimFileKey, LINK_SECONDS, StorageService, type StoredType } from '../storage/storage.service';
import type { User } from '../users/user.entity';
import { requireClaims } from './company-docs';
import { ClaimReportsService } from './claim-reports';
import { ChargeDto, ClaimDto, ClaimFileDto, ClaimLinkDto, ClaimNoteDto, ClaimPaymentDto, ClaimStatusDto, evidenceList, EvidenceDto, FILED_STATUSES, FOOTAGE_KINDS, MAX_UPLOAD_VIDEO_BYTES, MAX_UPLOADED_VIDEOS,
 FOOTAGE_NEEDED_SQL, OPEN_CLAIM_STATUSES, OPEN_STATUSES_SQL, STATUS_NEEDS_REASON, type ClaimKind, type ClaimStatus } from './insurance.dto';
import { NotificationsService } from '../updates/notifications.service';
import { TelegramClient } from '../updates/telegram.client';
import { alertAccident } from '../updates/accident-alert';
import { queueClaimReminder } from './reminders';
import { CLAIMS_FILL_MAX, type ClaimsFillField } from '../updates/claude';

type Q = Pick<EntityManager, 'query'>;
/** A claim with no change for this many days is flagged in the list (section 50 part 4). */
export const STALE_DAYS = 30;
/** Section 56: a respond-by date within this many days (or past) puts a claim in Due in 14 days. */
export const DUE_DAYS = 14;
/** Open claims by days since they were opened, as Reports › Insurance bands them (section 62): [from, before), before null for none. */
export const AGE_DAYS: Record<string, [number, number | null]> = { UNDER_30_DAYS: [0, 30], '30_TO_60_DAYS': [30, 60], '60_TO_90_DAYS': [60, 90], OVER_90_DAYS: [90, null] };
export const CLAIM_AGES = Object.keys(AGE_DAYS);
export const claimNumber = (n: number) => `C-${String(n).padStart(4, '0')}`;
const DETAIL_FIELDS = ['kind', 'mcId', 'occurredOn', 'location', 'description', 'driverName', 'truckNumber', 'dispatcherName', 'loadNumber', 'broker', 'brokerContact',
 'amountClaimed', 'policyId', 'insurerClaimNumber', 'adjuster'] as const;
const LIST_COLUMNS = `c.id, c.number, c.kind, c."mcId", m.name AS mc, to_char(c."occurredOn", 'YYYY-MM-DD') AS "occurredOn", c.location, c.description, c."driverName", c."truckNumber",
 c."driverId", c."unitId", c."dispatcherName", c."loadNumber", c.broker, c."brokerContact", c."amountClaimed"::float AS "amountClaimed", c."policyId", c."insurerClaimNumber", c.adjuster,
 c.status, c."chargeDecision", c."chargeAmount"::float AS "chargeAmount", c."chargeReason", c."chargeDecidedAt", c."evidenceNotNeeded", c.source, c."lastChangeAt", c.version,
 c."createdAt", c."updatedAt", (c.status IN ${OPEN_STATUSES_SQL} AND c."lastChangeAt" < now() - interval '${STALE_DAYS} days') AS stale,
 to_char(c."receivedOn", 'YYYY-MM-DD') AS "receivedOn", to_char(c."insurerNotifiedOn", 'YYYY-MM-DD') AS "insurerNotifiedOn", c."insurerNotifiedHow",
 to_char(c."respondBy", 'YYYY-MM-DD') AS "respondBy", c."respondWhat", to_char(c."nextRespondBy", 'YYYY-MM-DD') AS "nextRespondBy", c."nextRespondWhat",
 c."footageSavedAt", c."footageNote", c."reserveAmount"::float AS "reserveAmount", to_char(c."reserveOn", 'YYYY-MM-DD') AS "reserveOn", c."reserveSource",
 c."chargeBasis", c."chargeBasisDetail", to_char(c."driverToldOn", 'YYYY-MM-DD') AS "driverToldOn", c."driverToldHow", c.disputed, c."disputeNote",
 c."incidentId", c."incidentAskedAt", c."holdAt", c."holdReason", c."evidenceVersion",
 (c.status IN ${OPEN_STATUSES_SQL} AND ${FOOTAGE_NEEDED_SQL}) AS "footageDue",
 to_char(CASE WHEN c.status IN ${OPEN_STATUSES_SQL} THEN LEAST(c."respondBy", CASE WHEN ${FOOTAGE_NEEDED_SQL} THEN (c."footageAskedAt" AT TIME ZONE 'America/New_York')::date + 1 END) END, 'YYYY-MM-DD') AS "dueOn",
 COALESCE((SELECT sum(p.amount) FROM claim_payments p WHERE p."claimId" = c.id AND p."removedAt" IS NULL AND p.payer = 'COMPANY'), 0)::float AS "companyCost"`;

/** The evidence a kind needs and where each item is: files tagged with it, photos for PHOTOS, or marked not needed. */
export function evidenceFor(kind: ClaimKind, files: { item: string | null; contentType: string }[], notNeeded: string[], version = 2, footageSaved = false) {
 return evidenceList(kind, version).map(item => {
  // A photo or video (section 54) nobody tagged counts as photos; the footage marked saved (section 56) counts as footage.
  const tagged = files.filter(file => file.item === item || (item === 'PHOTOS' && (file.contentType === 'image/jpeg' || file.contentType.startsWith('video/')) && !file.item)).length;
  const state = tagged || (item === 'FOOTAGE' && footageSaved) ? 'HAVE' : notNeeded.includes(item) ? 'NOT_NEEDED' : 'NEEDED';
  return { item, state, files: tagged };
 });
}

/**
 * Claims (section 50 part 4): cargo, auto liability, or our own truck or trailer. The driver and truck are typed until Safety
 * adds them, then linked. Who paid what is recorded (the workspace moves no money), and charging the driver is a decision on
 * each claim. Every change and note goes on the claim's timeline with who made it. Only the claims roles see claims.
 */
@Injectable()
export class ClaimsService {
 constructor(private readonly db: DataSource, private readonly storage: StorageService, private readonly reports: ClaimReportsService,
  private readonly notifications: NotificationsService, private readonly telegram: TelegramClient) {}

 async list(user: User, query: { status?: string; kind?: string; mcId?: string; search?: string; happened?: string; age?: string }) {
  requireClaims(user);
  const where: string[] = [], params: unknown[] = [];
  const add = (sql: string, value: unknown) => { params.push(value); where.push(sql.replace('$?', `$${params.length}`)); };
  if (query.kind) add('c.kind = $?', query.kind);
  if (query.mcId) add('c."mcId" = $?', query.mcId);
  // As Reports › Insurance counts them (section 62).
  if (query.happened) { const [from, to] = query.happened.split('..'); add(`coalesce(c."occurredOn", (c."createdAt" AT TIME ZONE 'America/New_York')::date) >= $?::date`, from); add(`coalesce(c."occurredOn", (c."createdAt" AT TIME ZONE 'America/New_York')::date) <= $?::date`, to); }
  if (query.age) { const [low, high] = AGE_DAYS[query.age]; add(`extract(epoch FROM now() - c."createdAt") / 86400 >= $?`, low); if (high !== null) add(`extract(epoch FROM now() - c."createdAt") / 86400 < $?`, high); }
  if (query.search) add(`concat_ws(' ', 'C-' || lpad(c.number::text, 4, '0'), c."driverName", c."truckNumber", c.broker, c."loadNumber", c."insurerClaimNumber", c.description) ILIKE $?`, `%${query.search.replace(/[\\%_]/g, '\\$&')}%`);
  const filters = where.length ? `WHERE ${where.join(' AND ')}` : '';
  const rows: { status: string; stale: boolean; dueOn: string | null }[] = await this.db.query(`SELECT ${LIST_COLUMNS} FROM claims c LEFT JOIN mcs m ON m.id = c."mcId" ${filters}
   ORDER BY (c.status IN ${OPEN_STATUSES_SQL}) DESC, c."occurredOn" DESC NULLS LAST, c.number DESC`, params);
  // Section 56: Due in 14 days, a respond-by or footage date soon or past, soonest first.
  const dueBy = addDays(usDay('latest'), DUE_DAYS), due = (row: { dueOn: string | null }) => !!row.dueOn && String(row.dueOn).slice(0, 10) <= dueBy;
  const counts = { ALL: rows.length, OPEN: 0, FILED: 0, SETTLED: 0, CLOSED: 0, DISMISSED: 0, DENIED: 0, IN_SUIT: 0, RECOVERING: 0, REOPENED: 0,
   STALE: rows.filter(row => row.stale).length, DUE: rows.filter(due).length } as Record<string, number>;
  for (const row of rows) counts[row.status] = (counts[row.status] ?? 0) + 1;
  const status = query.status && query.status !== 'ALL' ? query.status : null;
  const items = rows.filter(row => !status || (status === 'STALE' ? row.stale : status === 'DUE' ? due(row) : status === 'ACTIVE' ? OPEN_CLAIM_STATUSES.includes(row.status as ClaimStatus) : row.status === status))
   .map(row => ({ ...row, dueOn: row.dueOn ? String(row.dueOn).slice(0, 10) : null }));
  if (status === 'DUE') items.sort((a, b) => (a.dueOn ?? '').localeCompare(b.dueOn ?? ''));
  const mcs = await this.db.query(`SELECT id, name FROM mcs WHERE "archivedAt" IS NULL ORDER BY lower(name)`);
  return { items, counts, mcs, staleDays: STALE_DAYS, dueDays: DUE_DAYS };
 }

 async detail(user: User, id: string) {
  requireClaims(user);
  const [claim] = await this.db.query(`SELECT ${LIST_COLUMNS}, u."firstName" || ' ' || u."lastName" AS "createdByName",
   d."firstName" || ' ' || d."lastName" AS "linkedDriver", t.unit AS "linkedUnit", d.status AS "linkedDriverStatus",
   fu."firstName" || ' ' || fu."lastName" AS "footageSavedBy", hu."firstName" || ' ' || hu."lastName" AS "holdBy"
   FROM claims c LEFT JOIN mcs m ON m.id = c."mcId" LEFT JOIN users u ON u.id = c."createdBy" LEFT JOIN drivers d ON d.id = c."driverId" LEFT JOIN driver_trucks t ON t.id = c."unitId"
   LEFT JOIN users fu ON fu.id = c."footageSavedBy" LEFT JOIN users hu ON hu.id = c."holdBy"
   WHERE c.id = $1`, [id]) as (Record<string, unknown> & { kind: ClaimKind; evidenceNotNeeded: string[]; driverName: string | null; truckNumber: string | null; mcId: string | null; driverId: string | null; unitId: string | null;
    evidenceVersion: number; footageSavedAt: string | null; incidentId: string | null; dueOn: string | null })[];
  if (!claim) throw new NotFoundException();
  const [payments, files, events, policies] = await Promise.all([
   this.db.query(`SELECT p.id, p.payer, p.amount::float AS amount, to_char(p."paidOn", 'YYYY-MM-DD') AS "paidOn", p.note, p."createdAt", u."firstName" || ' ' || u."lastName" AS "by"
    FROM claim_payments p LEFT JOIN users u ON u.id = p."createdBy" WHERE p."claimId" = $1 AND p."removedAt" IS NULL ORDER BY p."createdAt"`, [id]),
   this.db.query(`SELECT f.id, f.item, f."contentType", f.name, f."pageCount", f."durationSeconds", f."byteSize"::float AS "byteSize", f.source, f."reportId", f."createdAt", u."firstName" || ' ' || u."lastName" AS "by"
    FROM claim_files f LEFT JOIN users u ON u.id = f."uploadedBy" WHERE f."claimId" = $1 AND f."removedAt" IS NULL ORDER BY f."createdAt"`, [id]) as Promise<{ item: string | null; contentType: string; source: string }[]>,
   this.db.query(`SELECT e.id, e.event, e.note, e.metadata, e."fromCoDriver", e."createdAt", u."firstName" || ' ' || u."lastName" AS "by"
    FROM claim_events e LEFT JOIN users u ON u.id = e."actorId" WHERE e."claimId" = $1 ORDER BY e."createdAt" DESC`, [id]),
   this.db.query(`SELECT p.id, p.kind, p."otherKind", p.insurer, p."policyNumber", p.deductible::float AS deductible, to_char(p."effectiveOn", 'YYYY-MM-DD') AS "effectiveOn", to_char(p."expiresOn", 'YYYY-MM-DD') AS "expiresOn", p."mcId"
    FROM insurance_policies p WHERE p."archivedAt" IS NULL OR p.id = (SELECT "policyId" FROM claims WHERE id = $1) ORDER BY p."expiresOn" DESC`, [id])]);
  // Drivers and units Safety added that match what was typed, offered for linking (part 4, point 3).
  const suggestions = claim.driverId && (claim.unitId || !claim.truckNumber) ? { drivers: [], units: [] } : await this.suggestions(this.db, claim.driverName, claim.truckNumber, id);
  const mcs = await this.db.query(`SELECT id, name FROM mcs WHERE "archivedAt" IS NULL OR id = $1 ORDER BY lower(name)`, [claim.mcId]);
  // Section 56: correspondence, the linked Safety incident (kind, day, state, line and preventability only) and the policy in force on the day.
  const [correspondence, incident, inForce] = await Promise.all([
   this.db.query(`SELECT k.id, k.direction, to_char(k."on", 'YYYY-MM-DD') AS "on", k.party, k.what, k.amount::float AS amount, k.note, f.id AS "fileId", f.name AS "fileName", k."createdAt", u."firstName" || ' ' || u."lastName" AS "by"
    FROM claim_correspondence k LEFT JOIN claim_files f ON f.id = k."fileId" AND f."removedAt" IS NULL LEFT JOIN users u ON u.id = k."createdBy" WHERE k."claimId" = $1 AND k."removedAt" IS NULL ORDER BY k."on" DESC, k."createdAt" DESC`, [id]),
   claim.incidentId ? this.db.query(`SELECT id, kind, to_char("occurredOn", 'YYYY-MM-DD') AS "occurredOn", state, summary, preventable, "voidedAt" IS NOT NULL AS voided FROM driver_incidents WHERE id = $1`, [claim.incidentId]).then(rows => rows[0] ?? null) : null,
   policyInForce(this.db, claim.policyId as string | null, claim.occurredOn as string | null)]);
  return { claim: { ...claim, numberLabel: claimNumber(claim.number as number), dueOn: claim.dueOn ? String(claim.dueOn).slice(0, 10) : null }, payments, files, events, policies, suggestions, mcs, storageEnabled: this.storage.enabled,
   evidence: evidenceFor(claim.kind, files, claim.evidenceNotNeeded, claim.evidenceVersion, !!claim.footageSavedAt), correspondence, incident, policyInForce: inForce,
   // Section 72: Add video's limits, and how many videos were added on the page (Telegram videos never count). An older API sends none and the page offers no Add video.
   videoUpload: { maxBytes: MAX_UPLOAD_VIDEO_BYTES, maxVideos: MAX_UPLOADED_VIDEOS, added: files.filter(file => file.source === 'UPLOAD' && file.contentType.startsWith('video/')).length } };
 }


 private async suggestions(q: Q, driverName: string | null, truckNumber: string | null, claimId: string | null = null) {
  const drivers = driverName ? await q.query(`SELECT d.id, d."firstName" || ' ' || d."lastName" AS name, d.status FROM drivers d
   WHERE lower(d."firstName" || ' ' || d."lastName") = lower($1) OR lower(d."firstName") = lower($1) ORDER BY d."createdAt" DESC LIMIT 5`, [driverName.trim()]) : [];
  const units = truckNumber ? await q.query(`SELECT t.id, t.unit AS number, t.kind FROM driver_trucks t WHERE lower(t.unit) = lower($1) AND t."archivedAt" IS NULL LIMIT 5`, [truckNumber.trim()]) : [];
  // Other claims and drivers' Telegram groups typed with the same name and not linked yet, linked together when asked (everywhere).
  const [sameName] = driverName ? await q.query(`SELECT (SELECT count(*)::int FROM claims WHERE regexp_replace(lower(btrim("driverName")), '\\s+', ' ', 'g') = regexp_replace(lower(btrim($1)), '\\s+', ' ', 'g') AND "driverId" IS NULL AND id IS DISTINCT FROM $2::uuid) AS claims,
   (SELECT count(*)::int FROM claim_chats WHERE purpose = 'DRIVER' AND regexp_replace(lower(btrim("driverName")), '\\s+', ' ', 'g') = regexp_replace(lower(btrim($1)), '\\s+', ' ', 'g') AND "driverId" IS NULL) AS groups`, [driverName, claimId]) : [{ claims: 0, groups: 0 }];
  return { drivers, units, sameName: { claims: Math.max(0, sameName.claims), groups: sameName.groups } };
 }

 /** A new claim; started from a Telegram report (reportId), it takes the report and its photos (section 50 part 5). */
 async create(user: User, dto: ClaimDto) {
  requireClaims(user);
  if (!dto.kind) throw new BadRequestException('Choose what kind of claim it is.');
  if (!dto.description) throw new BadRequestException('Say what happened.');
  const claimId = randomUUID(), source = dto.reportId ? 'TELEGRAM' : 'MANUAL';
  // Section 80: fields Co-driver filled, saved as they were; only from your own answered question about this report.
  const filled = dto.coDriver ? await checkPrepared(this.db, user, dto.coDriver.useId, { reportId: dto.reportId }, dto.coDriver.fields) : null;
  if (dto.reportId) await this.reports.assertOpen(dto.reportId, null);
  const photos = dto.reportId ? await this.reports.fetchPhotos(dto.reportId, claimId) : [];
  const run = async (tx: EntityManager) => {
   await this.checkRefs(tx, dto);
   const [row] = await tx.query(`INSERT INTO claims (id, kind, "mcId", "occurredOn", location, description, "driverName", "truckNumber", "dispatcherName", "loadNumber", broker, "brokerContact",
    "amountClaimed", "policyId", "insurerClaimNumber", adjuster, source, "createdBy", "footageAskedAt") VALUES ($18, $1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15, $16, $17, CASE WHEN $19::boolean THEN now() END) RETURNING id, number, version`,
    [dto.kind, dto.mcId ?? null, dto.occurredOn || null, dto.location || null, dto.description, dto.driverName || null, dto.truckNumber || null, dto.dispatcherName || null,
     dto.loadNumber || null, dto.broker || null, dto.brokerContact || null, dto.amountClaimed ?? null, dto.policyId ?? null, dto.insurerClaimNumber || null, dto.adjuster || null, source, user.id, claimId,
     FOOTAGE_KINDS.includes(dto.kind!)]);
   if (filled?.length) {
    await tx.query(`INSERT INTO claim_events ("claimId", event, metadata, "actorId", "fromCoDriver") VALUES ($1, 'CREATED', $2, $3, true)`,
     [row.id, { kind: dto.kind, source, coDriver: { fields: filled, checkedBy: `${user.firstName} ${user.lastName}`.trim() } }, user.id]);
    await tx.query(`UPDATE co_driver_uses SET prepared = true, "claimId" = $2 WHERE id = $1`, [dto.coDriver!.useId, row.id]);
   } else await claimEvent(tx, user, row.id, 'CREATED', null, { kind: dto.kind, source });
   if (dto.reportId) await this.reports.takeInto(tx, user, dto.reportId, claimId, 'CLAIMED', null, photos);
   // Section 56: Save the footage at once for an accident or our truck, and Safety's one Accident alert.
   const alerts = FOOTAGE_KINDS.includes(dto.kind!) ? await queueClaimReminder(tx, this.telegram.enabled, 'CLAIM_FOOTAGE', claimId, addDays(usDay('latest'), 1), 0) : [];
   if (dto.kind === 'AUTO_LIABILITY') alerts.push(...await alertAccident(tx, { claimId }, this.telegram.enabled));
   const [now]: { version: number }[] = await tx.query(`SELECT version FROM claims WHERE id = $1`, [claimId]);
   return { id: row.id as string, number: claimNumber(row.number), version: now.version, alerts };
  };
  let made: Awaited<ReturnType<typeof run>>;
  try { made = await this.db.transaction(run); }
  catch (error) { await this.reports.forget(photos, claimId); throw error; }
  const { alerts, ...created } = made;
  this.notifications.dispatch(alerts);
  // The bot's message in the group says the claim was opened (section 53); its videos not fetched yet follow (section 54).
  if (dto.reportId) { this.reports.bot.refresh([dto.reportId]); this.reports.kickClaimVideos(); }
  return created;
 }

 async update(user: User, id: string, dto: ClaimDto) {
  requireClaims(user);
  if (!dto.version) throw new BadRequestException('Reload the page and try again.');
  // Section 80 slice 2: Fill in details. Only your own answered question about this claim, and only what happened, where, the load
  // number and the broker's contact (never the kind); checked before the claim is locked, so a refusal changes nothing.
  const filled = dto.coDriver ? await checkPrepared(this.db, user, dto.coDriver.useId, { claimId: id }, dto.coDriver.fields) : null;
  const alerts: string[] = [];
  const saved = await this.db.transaction(async em => {
   const claim = await this.lock(em, id, dto.version!);
   const before = await filedGaps(em, id);
   await this.checkRefs(em, dto, claim);
   const sets: string[] = [], params: unknown[] = [id], changed: string[] = [];
   for (const field of DETAIL_FIELDS) {
    if (dto[field] === undefined) continue;
    const value = dto[field] === '' ? null : dto[field];
    if (field === 'description' && !value) throw new BadRequestException('Say what happened.');
    if (field === 'kind' && !value) continue;
    if (String(claim[field] ?? '') === String(value ?? '')) continue;
    params.push(value); sets.push(`"${field}" = $${params.length}`); changed.push(field);
   }
   if (!changed.length) return { id, version: claim.version };
   const [row] = await updatedRows(em, `UPDATE claims SET ${sets.join(', ')}, version = version + 1, "lastChangeAt" = now(), "updatedAt" = now() WHERE id = $1 RETURNING version`, params);
   await keepFiled(em, id, before);
   // The fields saved as Co-driver filled them (and actually changed) are named on the event; one the manager changed counts as theirs.
   const fromCoDriver = (filled ?? []).filter(field => changed.includes(field));
   if (fromCoDriver.length) {
    await em.query(`INSERT INTO claim_events ("claimId", event, metadata, "actorId", "fromCoDriver") VALUES ($1, 'UPDATED', $2, $3, true)`,
     [id, { fields: changed, coDriver: { fields: fromCoDriver, checkedBy: `${user.firstName} ${user.lastName}`.trim() } }, user.id]);
    await em.query(`UPDATE co_driver_uses SET prepared = true WHERE id = $1`, [dto.coDriver!.useId]);
   } else await claimEvent(em, user, id, 'UPDATED', null, { fields: changed });
   // Section 56: a claim that becomes an accident tells Safety once, and one that becomes an accident or our truck asks for the footage at once.
   // Section 56: only an accident or our truck goes to Safety; another kind takes the incident link and the ask off.
   if (changed.includes('kind') && !['AUTO_LIABILITY', 'OWN_EQUIPMENT'].includes(dto.kind!)) await clearSafetyLink(em, user, id, 'kind');
   if (changed.includes('kind') && dto.kind === 'AUTO_LIABILITY') alerts.push(...await alertAccident(em, { claimId: id }, this.telegram.enabled));
   if (changed.includes('kind') && FOOTAGE_KINDS.includes(dto.kind!) && !claim.footageAskedAt && claim.evidenceVersion === 2 && OPEN_CLAIM_STATUSES.includes(claim.status as ClaimStatus)) {
    await em.query(`UPDATE claims SET "footageAskedAt" = now() WHERE id = $1`, [id]);
    alerts.push(...await queueClaimReminder(em, this.telegram.enabled, 'CLAIM_FOOTAGE', id, addDays(usDay('latest'), 1), 0));
   }
   return { id, version: row.version as number };
  });
  this.notifications.dispatch(alerts);
  return saved;
 }

 /** Filing needs the insurer's claim number and adjuster, and every item the kind needs (or marked not needed). */
 async setStatus(user: User, id: string, dto: ClaimStatusDto) {
  requireClaims(user);
  return this.db.transaction(async em => {
   const claim = await this.lock(em, id, dto.version);
   if (claim.status === dto.status) throw new BadRequestException('The claim already has that status.');
   // Section 56: Denied and Reopened say why; only a claim that ended (settled, closed, denied or dismissed) can be reopened.
   if (STATUS_NEEDS_REASON.includes(dto.status) && !dto.note?.trim()) throw new BadRequestException(dto.status === 'DENIED' ? 'Say why it was denied.' : 'Say why the claim is reopened.');
   if (dto.status === 'REOPENED' && OPEN_CLAIM_STATUSES.includes(claim.status as ClaimStatus)) throw new BadRequestException('Only a settled, closed, denied or dismissed claim can be reopened.');
   const number = dto.insurerClaimNumber || claim.insurerClaimNumber, adjuster = dto.adjuster || claim.adjuster;
   // Filing needs them, and so does going straight to In suit or Recovering from a claim not filed (they keep what filing needed).
   if ((FILED_STATUSES as readonly string[]).includes(dto.status) && !(FILED_STATUSES as readonly string[]).includes(claim.status)) {
    if (!number || !adjuster) throw new BadRequestException(`Enter the insurer’s claim number and the adjuster to ${dto.status === 'FILED' ? 'file it' : 'mark it ' + (dto.status === 'IN_SUIT' ? 'in suit' : 'recovering')}.`);
    const files = await em.query(`SELECT item, "contentType" FROM claim_files WHERE "claimId" = $1 AND "removedAt" IS NULL`, [id]);
    const missing = evidenceFor(claim.kind as ClaimKind, files, claim.evidenceNotNeeded as string[], claim.evidenceVersion as number, !!claim.footageSavedAt).filter(item => item.state === 'NEEDED').map(item => item.item);
    if (missing.length) throw new ConflictException({ message: 'Add what the claim still needs, or mark it not needed, before filing.', missing });
   }
   // A reopened claim takes the fuller lists (section 56), like any claim not filed.
   const [row] = await updatedRows(em, `UPDATE claims SET status = $2::varchar, "insurerClaimNumber" = $3, adjuster = $4, "evidenceVersion" = CASE WHEN $2::varchar = 'REOPENED' THEN 2 ELSE "evidenceVersion" END,
    version = version + 1, "lastChangeAt" = now(), "updatedAt" = now() WHERE id = $1 RETURNING version`, [id, dto.status, number ?? null, adjuster ?? null]);
   await claimEvent(em, user, id, 'STATUS', dto.note || null, { from: claim.status, to: dto.status });
   return { id, version: row.version as number };
  });
 }

 async note(user: User, id: string, dto: ClaimNoteDto) {
  requireClaims(user);
  return this.db.transaction(async em => {
   await this.lock(em, id, dto.version);
   const [row] = await updatedRows(em, `UPDATE claims SET version = version + 1, "lastChangeAt" = now(), "updatedAt" = now() WHERE id = $1 RETURNING version`, [id]);
   await claimEvent(em, user, id, 'NOTE', dto.note, {});
   return { id, version: row.version as number };
  });
 }

 /** Who paid: insurance, the driver, a rate cut (the broker took it off the rate), or the company. Recorded only; no money moves. */
 async addPayment(user: User, id: string, dto: ClaimPaymentDto) {
  requireClaims(user);
  if (dto.paidOn && dto.paidOn > usDay('latest')) throw new BadRequestException('The date can’t be in the future.');
  return this.db.transaction(async em => {
   await this.lock(em, id, dto.version);
   await em.query(`INSERT INTO claim_payments ("claimId", payer, amount, "paidOn", note, "createdBy") VALUES ($1, $2, $3, $4, $5, $6)`, [id, dto.payer, dto.amount, dto.paidOn || null, dto.note || null, user.id]);
   const [row] = await updatedRows(em, `UPDATE claims SET version = version + 1, "lastChangeAt" = now(), "updatedAt" = now() WHERE id = $1 RETURNING version`, [id]);
   await claimEvent(em, user, id, 'PAYMENT_ADDED', dto.note || null, { payer: dto.payer, amount: dto.amount });
   return { id, version: row.version as number };
  });
 }
 async removePayment(user: User, id: string, paymentId: string, version: number) {
  requireClaims(user);
  return this.db.transaction(async em => {
   const claim = await this.lock(em, id, version);
   refuseWhileHeld(claim);
   const [payment] = await updatedRows(em, `UPDATE claim_payments SET "removedAt" = now(), "removedBy" = $3 WHERE id = $1 AND "claimId" = $2 AND "removedAt" IS NULL RETURNING payer, amount::float AS amount`, [paymentId, id, user.id]);
   if (!payment) throw new NotFoundException('That payment isn’t on the claim any more.');
   const [row] = await updatedRows(em, `UPDATE claims SET version = version + 1, "lastChangeAt" = now(), "updatedAt" = now() WHERE id = $1 RETURNING version`, [id]);
   await claimEvent(em, user, id, 'PAYMENT_REMOVED', null, { payer: payment.payer, amount: payment.amount });
   return { id, version: row.version as number };
  });
 }

 /** Charging the driver: charge an amount, don't charge (why), can't charge (they left), or decide later. */
 async charge(user: User, id: string, dto: ChargeDto) {
  requireClaims(user);
  const reason = dto.decision === 'NO_CHARGE' ? dto.reason! : dto.decision === 'CANT_CHARGE' ? (dto.reason || 'The driver left.') : null;
  if (dto.toldOn && dto.toldOn > usDay('latest')) throw new BadRequestException('When the driver was told can’t be in the future.');
  return this.db.transaction(async em => {
   const claim = await this.lock(em, id, dto.version);
   // Section 56: why, when and how the driver was told, and a dispute, for a charge only; an older page sends none and keeps them.
   const charging = dto.decision === 'CHARGE';
   const keep = <T>(value: T | undefined, current: unknown) => !charging ? null : value === undefined ? current : value === '' ? null : value;
   const basis = keep(dto.basis, claim.chargeBasis), detail = keep(dto.basisDetail, claim.chargeBasisDetail), toldOn = keep(dto.toldOn, claim.driverToldOn), toldHow = keep(dto.toldHow, claim.driverToldHow);
   const disputed = charging && (dto.disputed ?? claim.disputed) === true, disputeNote = disputed ? keep(dto.disputeNote, claim.disputeNote) : null;
   if (toldHow && !toldOn) throw new BadRequestException('Enter when the driver was told.');
   const [row] = await updatedRows(em, `UPDATE claims SET "chargeDecision" = $2::varchar, "chargeAmount" = $3, "chargeReason" = $4, "chargeDecidedAt" = CASE WHEN $2::varchar = 'UNDECIDED' THEN NULL ELSE now() END,
    "chargeDecidedBy" = CASE WHEN $2::varchar = 'UNDECIDED' THEN NULL ELSE $5::uuid END, "chargeBasis" = $6, "chargeBasisDetail" = $7, "driverToldOn" = $8, "driverToldHow" = $9,
    disputed = $10, "disputeNote" = $11, version = version + 1, "lastChangeAt" = now(), "updatedAt" = now() WHERE id = $1 RETURNING version`,
    [id, dto.decision, charging ? dto.amount : null, reason, user.id, basis, detail, toldOn, toldHow, disputed, disputeNote]);
   await claimEvent(em, user, id, 'CHARGE', reason, { decision: dto.decision, ...(charging ? { amount: dto.amount, basis, told: !!toldOn, disputed } : {}) });
   return { id, version: row.version as number };
  });
 }

 /** Marks an item the kind needs as not needed (a police report when there was none), or needed again. */
 async evidence(user: User, id: string, dto: EvidenceDto) {
  requireClaims(user);
  return this.db.transaction(async em => {
   const claim = await this.lock(em, id, dto.version);
   const before = await filedGaps(em, id);
   const current = claim.evidenceNotNeeded as string[];
   if (!evidenceList(claim.kind as ClaimKind, claim.evidenceVersion as number).includes(dto.item)) throw new BadRequestException('This claim doesn’t need that item.');
   const next = dto.notNeeded ? [...new Set([...current, dto.item])] : current.filter(item => item !== dto.item);
   const [row] = await updatedRows(em, `UPDATE claims SET "evidenceNotNeeded" = $2, version = version + 1, "lastChangeAt" = now(), "updatedAt" = now() WHERE id = $1 RETURNING version`, [id, next]);
   await keepFiled(em, id, before);
   await claimEvent(em, user, id, 'EVIDENCE', null, { item: dto.item, notNeeded: dto.notNeeded });
   return { id, version: row.version as number };
  });
 }

 /** A photo (JPEG) or a PDF added on the page, tagged with what it shows. Telegram reports add theirs in part 5. */
 async addFile(user: User, id: string, dto: ClaimFileDto) {
  requireClaims(user);
  if (!this.storage.enabled) throw new ServiceUnavailableException('Uploads aren’t available right now.');
  if (!!dto.photo === !!dto.file) throw new BadRequestException('Add one photo or one PDF.');
  await onboardingLimit(this.db, `claim-file:${user.id}`, 120, 3600);
  const photo = !!dto.photo;
  const body = photo ? decodeJpeg(dto.photo!) : decodePdf(dto.file!);
  const pageCount = photo ? null : await inspectPdf(body).catch(() => { throw new BadRequestException('The PDF could not be read. Upload an unencrypted PDF.'); });
  const stored = { id: randomUUID(), claimId: id, contentType: photo ? 'image/jpeg' : 'application/pdf' };
  await this.storage.put(claimFileKey(stored), body, stored.contentType as 'image/jpeg' | 'application/pdf');
  try {
   return await this.db.transaction(async em => {
    await this.lock(em, id, dto.version);
    await insertClaimFile(em, { ...stored, item: dto.item ?? null, name: dto.name || null, pageCount, body, source: 'UPLOAD', reportId: null, uploadedBy: user.id });
    const [row] = await updatedRows(em, `UPDATE claims SET version = version + 1, "lastChangeAt" = now(), "updatedAt" = now() WHERE id = $1 RETURNING version`, [id]);
    await claimEvent(em, user, id, 'FILE_ADDED', null, { item: dto.item ?? null, photo });
    return { id, version: row.version as number };
   });
  } catch (error) { await this.storage.remove(claimFileKey(stored)); throw error; }
 }
 async file(user: User, id: string, fileId: string): Promise<FileResult> {
  requireClaims(user);
  await onboardingLimit(this.db, `claim-file-view:${user.id}`, 120, 900);
  const [file] = await this.db.query(`SELECT id, "claimId", "contentType" FROM claim_files WHERE id = $1 AND "claimId" = $2 AND "removedAt" IS NULL`, [fileId, id]) as { id: string; claimId: string; contentType: FileResult['type'] }[];
  // A file taken off the claim (a wrong upload, someone else's document) no longer opens; the timeline keeps that it was there.
  if (!file) throw new NotFoundException();
  return { body: await this.storage.get(claimFileKey(file)), type: file.contentType, filename: file.contentType === 'image/jpeg' ? 'photo.jpg' : file.contentType === 'video/quicktime' ? 'video.mov' : file.contentType === 'video/mp4' ? 'video.mp4' : 'file.pdf' };
 }
 /** Section 54: a link that plays (or downloads) a claim's video for a few minutes, straight from private storage. */
 async fileLink(user: User, id: string, fileId: string, download: boolean) {
  requireClaims(user);
  await onboardingLimit(this.db, `claim-file-view:${user.id}`, 120, 900);
  const [file] = await this.db.query(`SELECT id, "claimId", "contentType" FROM claim_files WHERE id = $1 AND "claimId" = $2 AND "removedAt" IS NULL AND "contentType" LIKE 'video/%'`, [fileId, id]) as { id: string; claimId: string; contentType: StoredType }[];
  if (!file) throw new NotFoundException();
  const url = await this.storage.link(claimFileKey(file), { download, filename: file.contentType === 'video/quicktime' ? 'video.mov' : 'video.mp4', contentType: file.contentType });
  return { url: url ?? `/api/backend/claims/${id}/files/${fileId}`, expiresIn: LINK_SECONDS };
 }
 /** Taken off the claim; the stored file stays (deleting records belongs to the retention job). */
 async removeFile(user: User, id: string, fileId: string, version: number) {
  requireClaims(user);
  return this.db.transaction(async em => {
   const claim = await this.lock(em, id, version);
   refuseWhileHeld(claim);
   const before = await filedGaps(em, id);
   const [file] = await updatedRows(em, `UPDATE claim_files SET "removedAt" = now() WHERE id = $1 AND "claimId" = $2 AND "removedAt" IS NULL RETURNING item`, [fileId, id]);
   if (!file) throw new NotFoundException('That file isn’t on the claim any more.');
   await keepFiled(em, id, before);
   const [row] = await updatedRows(em, `UPDATE claims SET version = version + 1, "lastChangeAt" = now(), "updatedAt" = now() WHERE id = $1 RETURNING version`, [id]);
   await claimEvent(em, user, id, 'FILE_REMOVED', null, { item: file.item });
   return { id, version: row.version as number };
  });
 }

 /** Links the typed driver and truck to the records Safety added; what was typed stays on the claim. */
 async link(user: User, id: string, dto: ClaimLinkDto) {
  requireClaims(user);
  return this.db.transaction(async em => {
   const claim = await this.lock(em, id, dto.version);
   // Section 56: a held claim keeps its driver's file from deletion (heldByClaim), so its Safety driver can't be unlinked or changed until the hold ends.
   if (dto.driverId !== undefined && claim.driverId && dto.driverId !== claim.driverId && claim.holdAt)
    throw new ConflictException({ message: 'This claim is on litigation hold: its driver can’t be changed until the hold ends.', reason: 'ON_HOLD' });
   if (dto.driverId && !(await em.query(`SELECT 1 FROM drivers WHERE id = $1`, [dto.driverId])).length) throw new BadRequestException('That driver isn’t in Safety.');
   if (dto.unitId && !(await em.query(`SELECT 1 FROM driver_trucks WHERE id = $1`, [dto.unitId])).length) throw new BadRequestException('That unit isn’t in Safety.');
   const sets: string[] = [], params: unknown[] = [id];
   if (dto.driverId !== undefined) { params.push(dto.driverId); sets.push(`"driverId" = $${params.length}`); }
   if (dto.unitId !== undefined) { params.push(dto.unitId); sets.push(`"unitId" = $${params.length}`); }
   if (!sets.length) throw new BadRequestException('Choose a driver or a unit.');
   const [row] = await updatedRows(em, `UPDATE claims SET ${sets.join(', ')}, version = version + 1, "updatedAt" = now() WHERE id = $1 RETURNING version`, params);
   await claimEvent(em, user, id, 'LINKED', null, { driver: dto.driverId === undefined ? undefined : !!dto.driverId, unit: dto.unitId === undefined ? undefined : !!dto.unitId });
   // Section 56: another driver (or none) isn't the one Safety's incident or ask was about.
   if (dto.driverId !== undefined && dto.driverId !== claim.driverId) await clearSafetyLink(em, user, id, 'driver');
   // Their other claims and groups with the same typed name, in the same step; what was typed stays. A claim another write holds is left for later.
   let claims = 0, groups = 0;
   if (dto.everywhere && dto.driverId) {
    const [{ driverName }] = await em.query(`SELECT "driverName" FROM claims WHERE id = $1`, [id]);
    if (driverName) {
     const others: { id: string }[] = await updatedRows(em, `UPDATE claims SET "driverId" = $2, version = version + 1, "updatedAt" = now()
      WHERE id IN (SELECT id FROM claims WHERE id <> $1 AND "driverId" IS NULL AND regexp_replace(lower(btrim("driverName")), '\\s+', ' ', 'g') = regexp_replace(lower(btrim($3)), '\\s+', ' ', 'g') FOR UPDATE SKIP LOCKED) RETURNING id`, [id, dto.driverId, driverName]);
     for (const other of others) await claimEvent(em, user, other.id, 'LINKED', null, { driver: true, withClaim: true });
     claims = others.length;
     groups = (await updatedRows(em, `UPDATE claim_chats SET "driverId" = $1, version = version + 1, "updatedAt" = now()
      WHERE purpose = 'DRIVER' AND "driverId" IS NULL AND regexp_replace(lower(btrim("driverName")), '\\s+', ' ', 'g') = regexp_replace(lower(btrim($2)), '\\s+', ' ', 'g') RETURNING id`, [dto.driverId, driverName])).length;
    }
   }
   return { id, version: row.version as number, claims, groups };
  });
 }

 /** Driver charges: every claim's decision about the driver, what was charged this year and what isn't decided. */
 async charges(user: User) {
  requireClaims(user);
  const rows: { chargeDecision: string; chargeAmount: number | null; chargeDecidedAt: string | null }[] = await this.db.query(`SELECT c.id, c.number, c.kind, m.name AS mc,
   to_char(c."occurredOn", 'YYYY-MM-DD') AS "occurredOn", c."driverName", c."truckNumber", c."driverId", d."firstName" || ' ' || d."lastName" AS "linkedDriver",
   c."chargeDecision", c."chargeAmount"::float AS "chargeAmount", c."chargeReason", c."chargeDecidedAt", c.status,
   c."chargeBasis", c."chargeBasisDetail", to_char(c."driverToldOn", 'YYYY-MM-DD') AS "driverToldOn", c."driverToldHow", c.disputed, c."disputeNote",
   COALESCE((SELECT sum(p.amount) FROM claim_payments p WHERE p."claimId" = c.id AND p."removedAt" IS NULL AND p.payer = 'DRIVER'), 0)::float AS "driverPaid",
   (SELECT pol.deductible::float FROM insurance_policies pol WHERE pol.id = c."policyId") AS deductible
   FROM claims c LEFT JOIN mcs m ON m.id = c."mcId" LEFT JOIN drivers d ON d.id = c."driverId"
   WHERE c.status <> 'DISMISSED' ORDER BY (c."chargeDecision" = 'UNDECIDED') DESC, c."occurredOn" DESC NULLS LAST, c.number DESC`);
  const year = usDay('latest').slice(0, 4);
  const thisYear = rows.filter(row => row.chargeDecision === 'CHARGE' && row.chargeDecidedAt && usDay('latest', new Date(row.chargeDecidedAt)).slice(0, 4) === year);
  const charged = rows.filter(row => row.chargeDecision === 'CHARGE') as unknown as { driverToldOn: string | null; disputed: boolean }[];
  return { items: rows, year, chargedThisYear: thisYear.reduce((sum, row) => sum + (row.chargeAmount ?? 0), 0), chargedCount: thisYear.length,
   undecided: rows.filter(row => row.chargeDecision === 'UNDECIDED').length,
   // Section 56: charges the driver wasn't told about yet, and those they dispute.
   notTold: charged.filter(row => !row.driverToldOn).length, disputed: charged.filter(row => row.disputed).length };
 }

 /** The MC and policy a claim would have: both on the lists, and the policy one of that MC's (an unchanged one included). */
 private async checkRefs(q: Q, dto: ClaimDto, current?: Record<string, unknown>) {
  if (dto.occurredOn && dto.occurredOn > usDay('latest')) throw new BadRequestException('When it happened can’t be in the future.');
  if (dto.mcId && !(await q.query(`SELECT 1 FROM mcs WHERE id = $1 AND ("archivedAt" IS NULL OR id = $2) FOR SHARE`, [dto.mcId, current?.mcId ?? null])).length) throw new BadRequestException('Choose an MC from the list.');
  // An edit that leaves the policy, the MC and the day as they are isn't checked against them again.
  if (current && (dto.mcId === undefined || dto.mcId === current.mcId) && (dto.policyId === undefined || dto.policyId === current.policyId)
   && (dto.occurredOn === undefined || (dto.occurredOn || null) === (current.occurredOn ?? null))) return;
  const mcId = dto.mcId !== undefined ? dto.mcId : (current?.mcId as string | null | undefined) ?? null;
  const policyId = dto.policyId !== undefined ? dto.policyId : (current?.policyId as string | null | undefined) ?? null;
  if (!policyId) return;
  const [policy]: { mcId: string; effectiveOn: string; expiresOn: string; policyNumber: string }[] = await q.query(`SELECT "mcId", to_char("effectiveOn", 'YYYY-MM-DD') AS "effectiveOn", to_char("expiresOn", 'YYYY-MM-DD') AS "expiresOn", "policyNumber"
   FROM insurance_policies WHERE id = $1 AND ("archivedAt" IS NULL OR id = $2) FOR SHARE`, [policyId, current?.policyId ?? null]);
  if (!policy) throw new BadRequestException('Choose a policy from the list.');
  if (mcId && policy.mcId !== mcId) throw new BadRequestException('That policy is for another MC. Choose one of this MC’s policies.');
  // Section 56: the policy must have been in force on the day it happened (any of the MC's policies while the day is blank).
  const occurredOn = dto.occurredOn !== undefined ? (dto.occurredOn || null) : (current?.occurredOn as string | null | undefined) ?? null;
  if (occurredOn && (occurredOn < policy.effectiveOn || occurredOn >= policy.expiresOn)) {
   const [other]: { id: string; policyNumber: string }[] = await q.query(`SELECT id, "policyNumber" FROM insurance_policies WHERE "mcId" = $1 AND kind = (SELECT kind FROM insurance_policies WHERE id = $2)
    AND "archivedAt" IS NULL AND "effectiveOn" <= $3::date AND "expiresOn" > $3::date ORDER BY "effectiveOn" DESC LIMIT 1`, [policy.mcId, policyId, occurredOn]);
   throw new BadRequestException({ message: `Policy ${policy.policyNumber} wasn’t in force on ${occurredOn}.${other ? ` ${other.policyNumber} was.` : ''}`, reason: 'NOT_IN_FORCE', inForce: other ?? null });
  }
 }
 /** The claim row, locked, at the version the page had; 409 when it changed since. */
 private lock(em: EntityManager, id: string, version: number) { return lockClaim(em, id, version); }
}

/** The claim row, locked, at the version the page had; 409 when it changed since. Dates come back as days. */
export async function lockClaim(em: Pick<EntityManager, 'query'>, id: string, version: number): Promise<Record<string, unknown> & { version: number; status: string; holdAt: Date | null }> {
 const [claim] = await em.query(`SELECT *, "amountClaimed"::float AS "amountClaimed", to_char("occurredOn", 'YYYY-MM-DD') AS "occurredOn", to_char("driverToldOn", 'YYYY-MM-DD') AS "driverToldOn",
  to_char("receivedOn", 'YYYY-MM-DD') AS "receivedOn", to_char("insurerNotifiedOn", 'YYYY-MM-DD') AS "insurerNotifiedOn", to_char("reserveOn", 'YYYY-MM-DD') AS "reserveOn", to_char("respondBy", 'YYYY-MM-DD') AS "respondBy", to_char("nextRespondBy", 'YYYY-MM-DD') AS "nextRespondBy" FROM claims WHERE id = $1 FOR UPDATE`, [id]);
 if (!claim) throw new NotFoundException();
 if (claim.version !== version) throw new ConflictException('This claim changed since you opened it. Reload the page and try again.');
 return claim;
}
/** Section 56, F: nothing can be removed from a claim on litigation hold. */
export function refuseWhileHeld(claim: { holdAt?: unknown }) {
 if (claim.holdAt) throw new ConflictException({ message: 'This claim is on litigation hold: nothing can be removed from it until the hold ends.', reason: 'ON_HOLD' });
}
/** A US Eastern day plus some days, as YYYY-MM-DD. */
export function addDays(day: string, days: number) {
 const date = new Date(`${day}T12:00:00Z`);
 date.setUTCDate(date.getUTCDate() + days);
 return date.toISOString().slice(0, 10);
}
/** The policy and whether it was in force on the day (null with no policy or no day). */
export async function policyInForce(q: Pick<EntityManager, 'query'>, policyId: string | null, occurredOn: string | null) {
 if (!policyId || !occurredOn) return null;
 const [row]: { inForce: boolean }[] = await q.query(`SELECT ("effectiveOn" <= $2::date AND "expiresOn" > $2::date) AS "inForce" FROM insurance_policies WHERE id = $1`, [policyId, occurredOn]);
 return row ? row.inForce : null;
}

/**
 * Section 80: a claim saved with fields Co-driver filled: a new claim from a report (slice 1), or Fill in details on a claim (slice 2).
 * Only your own answered claims question about that report or claim can mark them, and only fields of the fixed list.
 */
export async function checkPrepared(q: Pick<DataSource, 'query'>, user: User, useId: string, on: { reportId?: string; claimId?: string }, fields: string[]): Promise<ClaimsFillField[]> {
 if (!on.reportId && !on.claimId) throw new BadRequestException('Co-driver fills in a new claim only from a report. Start the claim without its marks.');
 // A new claim takes every field of the list; Fill in details on a claim never the kind (section 80's fixed list).
 const allowed = Object.keys(CLAIMS_FILL_MAX).filter(field => on.reportId || field !== 'kind');
 const kept = [...new Set(fields)].filter((field): field is ClaimsFillField => allowed.includes(field));
 if (kept.length !== new Set(fields).size) throw new BadRequestException(on.claimId ? 'Co-driver can change only what happened, where, the load number and the broker’s contact.' : 'Co-driver can fill only kind, where, what happened, the load number and the broker’s contact.');
 const [use] = await q.query(`SELECT 1 FROM co_driver_uses WHERE id = $1 AND "userId" = $2 AND kind = 'CLAIMS' AND ${on.claimId ? `"claimId" = $3 AND page = 'CLAIM'` : '"reportId" = $3'} AND outcome = 'ANSWERED'`, [useId, user.id, on.claimId ?? on.reportId]);
 if (!use) throw new BadRequestException(`That Co-driver answer isn’t yours or isn’t about this ${on.claimId ? 'claim' : 'report'}. Save without its marks.`);
 return kept;
}

export async function claimEvent(q: Q, user: { id: string } | null, claimId: string, event: string, note: string | null, metadata: Record<string, unknown>) {
 await q.query(`INSERT INTO claim_events ("claimId", event, note, metadata, "actorId") VALUES ($1, $2, $3, $4, $5)`, [claimId, event, note, metadata, user?.id ?? null]);
}
/**
 * A claim's file row: from the file itself, or from its fingerprint and size when it isn't held in memory (a report's video). A video
 * uploaded on the page (section 72) is recorded with no fingerprint yet; the fingerprint job fills it in (CHK_claim_files_sha256).
 */
export async function insertClaimFile(q: Q, file: { id: string; claimId: string; contentType: string; item: string | null; name: string | null; pageCount: number | null;
 source: 'UPLOAD' | 'TELEGRAM'; reportId: string | null; uploadedBy: string | null; durationSeconds?: number | null } & ({ body: Buffer } | { digest: { sha256: string | null; byteSize: number } })) {
 const digest = 'digest' in file ? file.digest : { sha256: sha256(file.body), byteSize: file.body.length };
 await q.query(`INSERT INTO claim_files (id, "claimId", item, "contentType", name, "pageCount", sha256, "byteSize", source, "reportId", "uploadedBy", "durationSeconds") VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12)`,
  [file.id, file.claimId, file.item, file.contentType, file.name, file.pageCount, digest.sha256, digest.byteSize, file.source, file.reportId, file.uploadedBy, file.durationSeconds ?? null]);
}

/**
 * A claim filed with the insurer keeps what filing needed (the insurer's claim number, the adjuster, and every item its kind
 * needs or marked not needed): a change that leaves something missing that wasn't before is refused, inside the change's
 * transaction. A claim filed before this check that already lacks something can still be edited in other ways.
 */
export async function filedGaps(em: EntityManager, id: string): Promise<Set<string> | null> {
 const [claim]: { status: string; kind: ClaimKind; insurerClaimNumber: string | null; adjuster: string | null; evidenceNotNeeded: string[] }[] = await em.query(`SELECT status, kind, "insurerClaimNumber", adjuster, "evidenceNotNeeded" FROM claims WHERE id = $1`, [id]);
 if (!claim || !FILED_STATUSES.includes(claim.status as ClaimStatus)) return null;
 const files = await em.query(`SELECT item, "contentType" FROM claim_files WHERE "claimId" = $1 AND "removedAt" IS NULL`, [id]);
 const [{ evidenceVersion, footageSaved }] = await em.query(`SELECT "evidenceVersion", "footageSavedAt" IS NOT NULL AS "footageSaved" FROM claims WHERE id = $1`, [id]);
 return new Set([...(claim.insurerClaimNumber ? [] : ['NUMBER']), ...(claim.adjuster ? [] : ['ADJUSTER']),
  ...evidenceFor(claim.kind, files, claim.evidenceNotNeeded, evidenceVersion, footageSaved).filter(item => item.state === 'NEEDED').map(item => item.item)]);
}
export async function keepFiled(em: EntityManager, id: string, before: Set<string> | null) {
 const EVIDENCE_WORDS: Record<string, string> = { PHOTOS: 'photos', BOL: 'the BOL or delivery receipt', FORMAL_CLAIM: 'the formal claim', INVOICE: 'the invoice or value of the goods',
  OTHER_PARTY: 'the other party’s details', POLICE_REPORT: 'the police report', REPAIR_QUOTE: 'the repair quote', OTHER: 'other', RATE_CONFIRMATION: 'the rate confirmation',
  SEAL_NUMBERS: 'the seal numbers', REEFER_DOWNLOAD: 'the reefer temperature download', STATEMENT: 'the driver’s statement', FOOTAGE: 'the saved footage', TOW_BILL: 'the tow bill',
  OTHER_ESTIMATE: 'the other vehicle’s repair estimate', FINAL_INVOICE: 'the final repair invoice' };
 const after = await filedGaps(em, id);
 if (!after) return;
 const added = [...after].filter(gap => !before?.has(gap));
 if (added.includes('NUMBER') || added.includes('ADJUSTER')) throw new BadRequestException('A filed claim keeps the insurer’s claim number and adjuster.');
 const missing = added;
 if (missing.length) throw new ConflictException({ message: `This change would leave the filed claim without ${missing.map(item => EVIDENCE_WORDS[item] ?? item).join(', ')}. Add it first, mark it not needed, or change the status.`, missing });
}
/** Section 56: takes Safety's incident link and the ask to Safety off a claim whose driver or kind changed (the claim's version moves with the change that called it), with a timeline entry. */
async function clearSafetyLink(em: EntityManager, user: User, id: string, why: 'driver' | 'kind') {
 const [was] = await updatedRows<{ incident: boolean; asked: boolean }>(em, `UPDATE claims c SET "incidentId" = NULL, "incidentAskedAt" = NULL, "incidentAskedBy" = NULL
  FROM (SELECT "incidentId" IS NOT NULL AS incident, "incidentAskedAt" IS NOT NULL AS asked FROM claims WHERE id = $1) old
  WHERE c.id = $1 AND (old.incident OR old.asked) RETURNING old.incident, old.asked`, [id]);
 if (was) await claimEvent(em, user, id, 'INCIDENT_LINKED', null, { linked: false, why, incident: was.incident, asked: was.asked });
}
