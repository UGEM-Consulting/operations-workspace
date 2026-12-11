import { BadRequestException, ConflictException, ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import { DataSource, EntityManager } from 'typeorm';
import { OPEN_STATUSES_SQL } from '../insurance/insurance.dto';
import { User } from '../users/user.entity';
import { CLEARERS } from './clearance.service';
import { Driver } from './safety.entity';
import { STALE } from './driver-records';
import { driverEvent, lockOpenDriver, ownsDriver, writeDriver } from './driver-records';
import { RecordIncidentDto, SettleIncidentDto, VoidIncidentDto } from './incident.dto';
import { usDay } from './screening-rules';
import { personName } from './sql';

/** Section 56: the driver row locked like lockOpenDriver, but a driver who left may be written too (an incident from before their last day). */
async function lockDriverOrLeft(em: EntityManager, id: string, version: number) {
 const driver = await em.getRepository(Driver).findOne({ where: { id }, lock: { mode: 'pessimistic_write' } });
 if (!driver) throw new NotFoundException('This driver record no longer exists.');
 if (driver.version !== version) throw new ConflictException(STALE);
 if (driver.status !== 'LEFT') return lockOpenDriver(em, id, version);
 return driver;
}
/** The Safety Manager a driver who left had last. */
async function ownedLast(em: EntityManager, userId: string, driverId: string) {
 const [row] = await em.query(`SELECT "ownerId" FROM driver_owners WHERE "driverId" = $1 ORDER BY "endedAt" DESC NULLS FIRST, "startedAt" DESC LIMIT 1`, [driverId]) as { ownerId: string | null }[];
 return row?.ownerId === userId;
}

type Incident = { kind: string; preventable: string | null; disposition: string | null; voidedAt: Date | null };

/** Section 56: a claim still asking Safety to record its accident: asked, not linked yet, open, and still an accident or our truck. */
const ASKED_SQL = `c."incidentAskedAt" IS NOT NULL AND c."incidentId" IS NULL AND c.status IN ${OPEN_STATUSES_SQL} AND c.kind IN ('AUTO_LIABILITY','OWN_EQUIPMENT')`;
/**
 * Accidents, violations and roadside inspections of cleared drivers. The owner, the Safety manager and administrators
 * record and settle them; only the Safety manager and administrators void an entry. Every Safety role reads them. An
 * accident with undetermined preventability or a violation still pending stays on the Safety follow-up list.
 */

@Injectable()
export class IncidentService {
 constructor(private readonly db: DataSource) {}

 private async write<T>(user: User, id: string, version: number, work: (em: Parameters<Parameters<typeof writeDriver>[1]>[0], driver: { version: number; clearedAt: Date | null; status: string; closedAt: Date | null }) => Promise<T>, voiding = false, allowLeft = false) {
  return writeDriver(this.db, async em => {
   // Section 56: an incident may be recorded for a driver who left (between clearance and their last day), since claims often come after.
   const driver = allowLeft ? await lockDriverOrLeft(em, id, version) : await lockOpenDriver(em, id, version);
   const owns = driver.status === 'LEFT' ? await ownedLast(em, user.id, id) : await ownsDriver(em, user, id);
   if (voiding ? !CLEARERS.includes(user.role) : !CLEARERS.includes(user.role) && !owns)
    throw new ForbiddenException(voiding ? 'Only the Safety Director can void an entry.' : 'Only the driver’s Safety Manager and the Safety Director can record incidents.');
   return work(em, driver);
  });
 }

 async record(user: User, id: string, dto: RecordIncidentDto) {
  if (dto.occurredOn > usDay('latest')) throw new BadRequestException('The date can’t be in the future.');
  return this.write(user, id, dto.version, async (em, driver) => {
   if (!['CLEARED', 'LEFT'].includes(driver.status) || !driver.clearedAt) throw new ConflictException('Incidents are recorded once the driver is cleared.');
   if (dto.occurredOn < usDay('latest', driver.clearedAt)) throw new BadRequestException('The date can’t be before the driver was cleared.');
   if (driver.status === 'LEFT' && driver.closedAt && dto.occurredOn > usDay('latest', driver.closedAt)) throw new BadRequestException('The date can’t be after the driver’s last day.');
   const accident = dto.kind === 'ACCIDENT', violation = dto.kind === 'VIOLATION', inspection = dto.kind === 'INSPECTION';
   const [inserted] = await em.query(`INSERT INTO driver_incidents ("driverId", kind, "occurredOn", state, summary, note, preventable, injuries, fatalities, "towAway", disposition, "outOfService", "violationCount", "recordedBy")
    VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14) RETURNING id`, [id, dto.kind, dto.occurredOn, dto.state || null, dto.summary, dto.note || null,
     accident ? dto.preventable : null, accident ? dto.injuries : null, accident ? dto.fatalities : null, accident ? dto.towAway : null, violation ? dto.disposition : null,
     inspection ? dto.outOfService : null, inspection ? dto.violationCount : null, user.id]) as { id: string }[];
   await em.query(`UPDATE drivers SET version = version + 1 WHERE id = $1`, [id]);
   await driverEvent(em, user.id, id, 'INCIDENT_RECORDED', { kind: dto.kind });
   // Section 56: recorded from the claims team's ask, linked to that claim (an accident only, while none is linked).
   if (dto.claimId) {
    if (dto.kind !== 'ACCIDENT') throw new BadRequestException('Only an accident is linked to a claim.');
    // Only an accident or own-truck claim of this driver, while it has no incident.
    const [claim] = await em.query(`SELECT id FROM claims WHERE id = $1 AND "driverId" = $2 AND "incidentId" IS NULL AND kind IN ('AUTO_LIABILITY','OWN_EQUIPMENT') FOR UPDATE`, [dto.claimId, id]) as { id: string }[];
    if (!claim) throw new ConflictException('That claim already has an incident, or isn’t this driver’s. Record it without the link.');
    await em.query(`UPDATE claims SET "incidentId" = $2, version = version + 1, "updatedAt" = now() WHERE id = $1`, [claim.id, inserted.id]);
    await em.query(`INSERT INTO claim_events ("claimId", event, note, metadata, "actorId") VALUES ($1, 'INCIDENT_LINKED', NULL, $2, $3)`, [claim.id, { linked: true, bySafety: true }, user.id]);
   }
   return { id, version: driver.version + 1 };
  }, false, true);
 }

 /** Settles an accident's preventability (from undetermined) or a pending violation's outcome. Once. */
 async settle(user: User, id: string, incidentId: string, dto: SettleIncidentDto) {
  if (!!dto.preventable === !!dto.disposition) throw new BadRequestException('Choose the preventability of an accident, or the outcome of a violation.');
  return this.write(user, id, dto.version, async (em, driver) => {
   const [row] = await em.query(`SELECT kind, preventable, disposition, "voidedAt" FROM driver_incidents WHERE id = $1 AND "driverId" = $2 FOR UPDATE`, [incidentId, id]) as Incident[];
   if (!row) throw new NotFoundException('This entry no longer exists.');
   if (row.voidedAt) throw new ConflictException('This entry is voided.');
   if (dto.preventable && (row.kind !== 'ACCIDENT' || row.preventable !== 'UNDETERMINED')) throw new ConflictException('Only an accident with undetermined preventability can be settled.');
   if (dto.disposition && (row.kind !== 'VIOLATION' || row.disposition !== 'PENDING')) throw new ConflictException('Only a pending violation can be settled.');
   await em.query(`UPDATE driver_incidents SET preventable = COALESCE($2, preventable), disposition = COALESCE($3, disposition), "settledAt" = now(), "settledBy" = $4 WHERE id = $1`,
    [incidentId, dto.preventable ?? null, dto.disposition ?? null, user.id]);
   await em.query(`UPDATE drivers SET version = version + 1 WHERE id = $1`, [id]);
   await driverEvent(em, user.id, id, 'INCIDENT_UPDATED', { kind: row.kind });
   return { id, version: driver.version + 1 };
  }, false, true);
 }

 async void(user: User, id: string, incidentId: string, dto: VoidIncidentDto) {
  return this.write(user, id, dto.version, async (em, driver) => {
   const [row] = await em.query(`SELECT "voidedAt" FROM driver_incidents WHERE id = $1 AND "driverId" = $2 FOR UPDATE`, [incidentId, id]) as { voidedAt: Date | null }[];
   if (!row) throw new NotFoundException('This entry no longer exists.');
   if (row.voidedAt) throw new ConflictException('This entry is already voided.');
   await em.query(`UPDATE driver_incidents SET "voidedAt" = now(), "voidedBy" = $2, "voidReason" = $3 WHERE id = $1`, [incidentId, user.id, dto.reason]);
   await em.query(`UPDATE drivers SET version = version + 1 WHERE id = $1`, [id]);
   await driverEvent(em, user.id, id, 'INCIDENT_VOIDED', {});
   return { id, version: driver.version + 1 };
  }, true, true);
 }

 async forDriver(id: string) {
  const items = await this.db.query(`SELECT i.id, i.kind, to_char(i."occurredOn", 'YYYY-MM-DD') AS "occurredOn", i.state, i.summary, i.note, i.preventable, i.injuries, i.fatalities, i."towAway",
    i.disposition, i."outOfService", i."violationCount", i."createdAt", i."settledAt", i."voidedAt", i."voidReason",
    ${personName('u')} AS "recordedBy",
    (SELECT json_build_object('number', 'C-' || lpad(c.number::text, 4, '0'), 'status', c.status) FROM claims c WHERE c."incidentId" = i.id ORDER BY c.number LIMIT 1) AS claim
   FROM driver_incidents i LEFT JOIN users u ON u.id = i."recordedBy" WHERE i."driverId" = $1 ORDER BY i."occurredOn" DESC, i."createdAt" DESC`, [id]);
  // Section 56: accidents the claims team asked Safety to record: the claim's day and place and a line, who asked and when; never amounts or charges.
  const toRecord = await this.db.query(`SELECT c.id AS "claimId", 'C-' || lpad(c.number::text, 4, '0') AS "claimNumber", to_char(c."occurredOn", 'YYYY-MM-DD') AS "occurredOn", c.location,
    left(split_part(c.description, '.', 1), 200) AS summary, c."incidentAskedAt" AS "askedAt", ${personName('u')} AS "askedBy"
   FROM claims c LEFT JOIN users u ON u.id = c."incidentAskedBy" WHERE c."driverId" = $1 AND ${ASKED_SQL} ORDER BY c."incidentAskedAt"`, [id]);
  return { items, toRecord };
 }

 /** Section 56: every accident the claims team asked Safety to record that has no incident yet: the driver, the day and when it was asked; nothing of the claim. */
 async toRecord() {
  return await this.db.query(`SELECT d.id AS "driverId", d."firstName", d."lastName", to_char(c."occurredOn", 'YYYY-MM-DD') AS "occurredOn", c."incidentAskedAt" AS "askedAt",
    -- Whom it is for, as the alert (safetyPeople): their Safety Manager now, their last one only once they left; else nobody (the Safety Director and the GM).
    (SELECT o."ownerId" FROM driver_owners o WHERE o."driverId" = d.id AND (o."endedAt" IS NULL OR d.status = 'LEFT') ORDER BY o."endedAt" DESC NULLS FIRST, o."startedAt" DESC LIMIT 1) AS "ownerId"
   FROM claims c JOIN drivers d ON d.id = c."driverId" WHERE ${ASKED_SQL} ORDER BY c."incidentAskedAt"`);
 }

 /** Accidents not yet judged preventable or not, and violations still pending, for cleared drivers. */
 async attention() {
  return await this.db.query(`SELECT i.id AS "incidentId", d.id AS "driverId", d."firstName", d."lastName", i.kind, to_char(i."occurredOn", 'YYYY-MM-DD') AS "occurredOn",
    ${personName('o')} AS owner
   FROM driver_incidents i JOIN drivers d ON d.id = i."driverId" LEFT JOIN driver_owners w ON w."driverId" = d.id AND w."endedAt" IS NULL LEFT JOIN users o ON o.id = w."ownerId"
   WHERE d.status = 'CLEARED' AND i."voidedAt" IS NULL AND (i.preventable = 'UNDETERMINED' OR i.disposition = 'PENDING') ORDER BY i."occurredOn"`) as { incidentId: string }[];
 }
}
