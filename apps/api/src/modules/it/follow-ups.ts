import { ConflictException, Injectable, NotFoundException, type BeforeApplicationShutdown, type OnApplicationBootstrap } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { DataSource, type EntityManager } from 'typeorm';
import { usDay } from '../safety/screening-rules';
import { trackJob } from '../health/job-runs';
import { emailHandedOver, type ItRemovalRequest } from './it.entity';

/**
 * Section 71 part B, slice 1: follow-ups after an IT removal. A follow-up has its own date and never holds the removal open;
 * IT or an administrator ticks it, with who and when. Slice 1 has one kind: remove the forwarding rule IT set by hand (an
 * Admin console routing rule sending the leaver's new mail to the manager), due 30 days after the last day.
 * - Someone comes back (rehire or Undo leaving): the rule would keep sending their mail away, so it is due at once.
 * - A manager hand-over: the rule's receiver changes; the follow-up says to change the rule to the new person.
 * Lock order, as everywhere a removal changes: the removal row first, then its follow-ups (bring-back locks the removal and
 * then updates them; marking done and the hand-over do the same), so the two never wait on each other.
 */
/**
 * Slice 3 adds DELETE_NOW: Delete with the Drive files moved to the manager first. The account is suspended and Google moves
 * the files in the background (transferStatus RUNNING); the follow-up is due once Google reports DONE (Delete now) or FAILED
 * (nothing deleted), and is cancelled when the person comes back. The Google calls are GoogleActionsService's.
 */
export type FollowUpKind = 'REMOVE_FORWARDING' | 'DELETE_NOW';
export type TransferStatus = 'RUNNING' | 'DONE' | 'FAILED';
/** Days after the last day that forwarded mail keeps going to the manager (the removal page's "for 30 days"). */
export const FORWARDING_DAYS = 30;
const OPEN = `"doneAt" IS NULL AND "cancelledAt" IS NULL`;
/** Due: a forwarding rule from its day; Delete now once Google has finished (or failed) moving the files. */
const DUE = (alias: string, day: string) => `${alias}"dueOn" <= ${day}::date AND (${alias}kind <> 'DELETE_NOW' OR ${alias}"transferStatus" IN ('DONE','FAILED'))`;

/** When a removal finishes: a forwarding rule to remove later, if the manager asked for forwarding of an email nobody kept. */
export async function openFollowUps(em: Pick<EntityManager, 'query'>, removal: ItRemovalRequest) {
 const email = removal.profile.companyEmail;
 if (removal.emailAfter !== 'FORWARD' || !email || emailHandedOver(removal.profile, email)) return;
 await em.query(`INSERT INTO removal_follow_ups ("removalId", kind, email, "forwardTo", "dueOn") VALUES ($1, 'REMOVE_FORWARDING', $2, $3, $4::date + $5::integer)
  ON CONFLICT ("removalId", kind) DO NOTHING`, [removal.id, email, removal.forwardTo, removal.dueOn, FORWARDING_DAYS]);
}

/**
 * They're back (rehire or Undo leaving): the forwarding rule is due today; a Delete now is cancelled (nothing is deleted;
 * files already moved stay with the manager and the return checklist says so). Recorded in the removal's activity.
 */
export async function followUpsOnReturn(em: Pick<EntityManager, 'query'>, removalId: string, actorId: string) {
 const [rows] = await em.query(`UPDATE removal_follow_ups SET "dueOn" = LEAST("dueOn", $2::date), "returnedAt" = now(), version = version + 1
  WHERE "removalId" = $1 AND kind = 'REMOVE_FORWARDING' AND ${OPEN} RETURNING kind`, [removalId, usDay('latest')]) as [{ kind: FollowUpKind }[], number];
 for (const row of rows) await em.query(`INSERT INTO it_removal_activity ("requestId","actorId",event,metadata) VALUES ($1,$2,'FOLLOW_UP_DUE_NOW',$3)`, [removalId, actorId, { kind: row.kind }]);
 const [cancelled] = await em.query(`UPDATE removal_follow_ups SET "cancelledAt" = now(), "returnedAt" = now(), version = version + 1
  WHERE "removalId" = $1 AND kind = 'DELETE_NOW' AND ${OPEN} RETURNING kind`, [removalId]) as [{ kind: FollowUpKind }[], number];
 for (const row of cancelled) await em.query(`INSERT INTO it_removal_activity ("requestId","actorId",event,metadata) VALUES ($1,$2,'FOLLOW_UP_CANCELLED',$3)`, [removalId, actorId, { kind: row.kind }]);
}

/** Forwarding rules whose mail goes to this person (a manager hand-over counts and moves them). */
export async function forwardingTo(em: Pick<EntityManager, 'query'>, userId: string): Promise<number> {
 const [{ count }] = await em.query(`SELECT count(*)::integer AS count FROM removal_follow_ups WHERE "forwardTo" = $1 AND ${OPEN}`, [userId]);
 return count;
}

/** A manager hand-over: open forwarding follow-ups that send mail to `fromId` now say to change the rule to `toId`. */
export async function moveFollowUps(em: Pick<EntityManager, 'query'>, fromId: string, toId: string, actorId: string) {
 // Rows the catch-up hasn't made yet would otherwise keep the old manager.
 await catchUpFollowUps(em);
 // Their removals first, in id order (the lock order above).
 await em.query(`SELECT r.id FROM it_removal_requests r WHERE r.id IN (SELECT "removalId" FROM removal_follow_ups WHERE "forwardTo" = $1 AND ${OPEN}) ORDER BY r.id FOR UPDATE OF r`, [fromId]);
 const [rows] = await em.query(`UPDATE removal_follow_ups SET "forwardTo" = $2, "handedOverAt" = now(), version = version + 1
  WHERE "forwardTo" = $1 AND ${OPEN} RETURNING "removalId", kind`, [fromId, toId]) as [{ removalId: string; kind: FollowUpKind }[], number];
 for (const row of rows) await em.query(`INSERT INTO it_removal_activity ("requestId","actorId",event,metadata) VALUES ($1,$2,'FOLLOW_UP_HANDED_OVER',$3)`, [row.removalId, actorId, { kind: row.kind }]);
 return rows.length;
}

export interface FollowUp { id: string; kind: FollowUpKind; email: string; dueOn: string; due: boolean; returnedAt: Date | null; handedOverAt: Date | null; forwardToName: string | null;
 doneAt: Date | null; doneByName: string | null; cancelledAt: Date | null; version: number;
 /** DELETE_NOW: Google's transfer (never its ID), who receives the files and when it finished. */
 transferStatus: TransferStatus | null; transferStarted: boolean; transferToName: string | null; transferCheckedAt: Date | null; transferDoneAt: Date | null; createdAt: Date }
const COLUMNS = `f.id, f.kind, f.email, f."dueOn"::text AS "dueOn", ${DUE('f.', '$2')} AS due, f."returnedAt", f."handedOverAt", f."doneAt", f."cancelledAt", f.version,
 f."transferStatus", f."transferId" IS NOT NULL AS "transferStarted", f."transferCheckedAt", f."transferDoneAt", f."createdAt",
 (SELECT "firstName" || ' ' || "lastName" FROM users WHERE id = f."forwardTo") AS "forwardToName", (SELECT "firstName" || ' ' || "lastName" FROM users WHERE id = f."doneBy") AS "doneByName",
 (SELECT "firstName" || ' ' || "lastName" FROM users WHERE id = f."transferTo") AS "transferToName"`;

/** A removal's follow-ups, for its page. */
export async function removalFollowUps(em: Pick<EntityManager, 'query'>, removalId: string): Promise<FollowUp[]> {
 return em.query(`SELECT ${COLUMNS} FROM removal_follow_ups f WHERE f."removalId" = $1 ORDER BY f."createdAt"`, [removalId, usDay('latest')]);
}

/** Open follow-ups due today or earlier, for Needs you and the sidebar count. */
export async function dueFollowUps(em: Pick<EntityManager, 'query'>): Promise<(FollowUp & { removalId: string; name: string | null })[]> {
 return em.query(`SELECT ${COLUMNS}, f."removalId", r.profile->>'displayName' AS name FROM removal_follow_ups f JOIN it_removal_requests r ON r.id = f."removalId"
  WHERE f."doneAt" IS NULL AND f."cancelledAt" IS NULL AND ${DUE('f.', '$1')} ORDER BY f."returnedAt" IS NULL, f."dueOn", f.id LIMIT 30`, [usDay('latest'), usDay('latest')]);
}
export async function dueFollowUpCount(em: Pick<EntityManager, 'query'>): Promise<number> {
 const [{ count }] = await em.query(`SELECT count(*)::integer AS count FROM removal_follow_ups WHERE ${OPEN} AND ${DUE('', '$1')}`, [usDay('latest')]);
 return count;
}

/** Mark as done: by IT or an administrator, at any time (early is fine: the rule was removed). Version-checked. */
export async function markFollowUpDone(em: EntityManager, removalId: string, followUpId: string, version: number, actorId: string) {
 // The removal first (the lock order above), then the follow-up.
 if (!(await em.query(`SELECT id FROM it_removal_requests WHERE id = $1 FOR UPDATE`, [removalId])).length) throw new NotFoundException();
 const [row]: { version: number; doneAt: Date | null; doneBy: string | null; cancelledAt: Date | null; kind: FollowUpKind; transferStatus: TransferStatus | null; transferId: string | null }[] = await em.query(`SELECT version, "doneAt", "doneBy", "cancelledAt", kind, "transferStatus", "transferId" FROM removal_follow_ups WHERE id = $1 AND "removalId" = $2 FOR UPDATE`, [followUpId, removalId]);
 if (!row) throw new NotFoundException();
 // Pressed again by the same person after an answer that never arrived: it is saved, so say so.
 if (row.doneAt && row.doneBy === actorId && row.version === version + 1) return removalFollowUps(em, removalId);
 if (row.doneAt) throw new ConflictException('Someone already marked this done. Reload the page.');
 if (row.cancelledAt) throw new ConflictException('This follow-up was cancelled. Reload the page.');
 if (row.version !== version) throw new ConflictException('This follow-up changed. Reload before saving.');
 // A Delete now isn't ticked while Google is moving the files (an older page might call it a forwarding rule). One whose start
 // got no answer (running, no ID) can be: IT checked the Admin console.
 if (row.kind === 'DELETE_NOW' && row.transferStatus === 'RUNNING' && row.transferId) throw new ConflictException('Google is still moving the files: wait for it, or check Google now.');
 await em.query(`UPDATE removal_follow_ups SET "doneAt" = now(), "doneBy" = $2, version = version + 1 WHERE id = $1`, [followUpId, actorId]);
 await em.query(`INSERT INTO it_removal_activity ("requestId","actorId",event,metadata) VALUES ($1,$2,'FOLLOW_UP_DONE',$3)`, [removalId, actorId, { kind: row.kind }]);
 return removalFollowUps(em, removalId);
}

/**
 * Forwarding rules from removals finished before follow-ups existed, or by an older API during a deploy: the same follow-up,
 * while its 30 days haven't passed. A removal since reversed (they came back) gets it due today, as followUpsOnReturn would
 * have made it. Idempotent (one per removal and kind), so it runs at start, every hour and before a manager hand-over.
 */
export async function catchUpFollowUps(em: Pick<EntityManager, 'query'>) {
 await em.query(`INSERT INTO removal_follow_ups ("removalId", kind, email, "forwardTo", "dueOn", "returnedAt")
  SELECT r.id, 'REMOVE_FORWARDING', r.profile->>'companyEmail', r."forwardTo", CASE WHEN r."reversedAt" IS NULL THEN r."dueOn" + $2::integer ELSE LEAST(r."dueOn" + $2::integer, $1::date) END, r."reversedAt"
  FROM it_removal_requests r
  WHERE r."completedAt" IS NOT NULL AND (r."cancelledAt" IS NULL OR r."reversedAt" IS NOT NULL) AND r."emailAfter" = 'FORWARD' AND coalesce(r.profile->>'companyEmail', '') <> ''
   AND r."dueOn" + $2::integer >= $1::date
   AND NOT (r.profile->'shared'->>'handOverToId' IS NOT NULL AND EXISTS (SELECT 1 FROM jsonb_array_elements(coalesce(r.profile->'shared'->'usedBy', '[]'::jsonb)) u WHERE u->>'kind' = 'EMAIL'))
  ON CONFLICT ("removalId", kind) DO NOTHING`, [usDay('latest'), FORWARDING_DAYS]);
}

/**
 * Someone coming back (a rehire or restore checklist): the open follow-ups of the removal their return reversed, and whether
 * their Drive files were moved to the manager before a deletion (Google can't reverse it: IT moves them back by hand).
 */
export async function returnFollowUps(em: Pick<EntityManager, 'query'>, memberId: string | null) {
 if (!memberId) return null;
 const [removal]: { id: string }[] = await em.query(`SELECT id FROM it_removal_requests WHERE "memberId" = $1 AND "reversedAt" IS NOT NULL ORDER BY "reversedAt" DESC LIMIT 1`, [memberId]);
 if (!removal) return null;
 const all = await removalFollowUps(em, removal.id);
 const items = all.filter(item => !item.doneAt && !item.cancelledAt);
 // Any transfer: a failed one may have moved some files before it stopped.
 const transfer = all.find(item => item.kind === 'DELETE_NOW' && item.transferStatus);
 const moved = transfer ? { to: transfer.transferToName, on: transfer.transferDoneAt ?? transfer.createdAt, running: transfer.transferStatus === 'RUNNING', partly: transfer.transferStatus === 'FAILED' } : null;
 return items.length || moved ? { removalId: removal.id, items, moved } : null;
}

/** Runs catchUpFollowUps two minutes after start and every hour (never in tests, which call it directly). */
@Injectable()
export class FollowUpsCatchUp implements OnApplicationBootstrap, BeforeApplicationShutdown {
 private timer: NodeJS.Timeout | null = null;
 constructor(private readonly db: DataSource, private readonly config: ConfigService) {}
 onApplicationBootstrap() {
  if (this.config.get('NODE_ENV') === 'test') return;
  const tick = () => void trackJob(this.db, 'REMOVAL_FOLLOW_UPS', () => catchUpFollowUps(this.db.manager)).catch(() => undefined);
  this.timer = setInterval(tick, 60 * 60_000); this.timer.unref();
  setTimeout(tick, 120_000).unref();
 }
 beforeApplicationShutdown() { if (this.timer) clearInterval(this.timer); }
}
