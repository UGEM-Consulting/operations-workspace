import { ConflictException, NotFoundException } from '@nestjs/common';
import type { EntityManager } from 'typeorm';
import { usDay } from '../safety/screening-rules';
import { handedOver, type ItRemovalRequest } from './it.entity';

/**
 * Section 71 part B, slice 1: follow-ups after an IT removal. A follow-up has its own date and never holds the removal open;
 * IT or an administrator ticks it, with who and when. Slice 1 has one kind: remove the forwarding rule IT set by hand (an
 * Admin console routing rule sending the leaver's new mail to the manager), due 30 days after the last day.
 * - Someone comes back (rehire or Undo leaving): the rule would keep sending their mail away, so it is due at once.
 * - A manager hand-over: the rule's receiver changes; the follow-up says to change the rule to the new person.
 */
export type FollowUpKind = 'REMOVE_FORWARDING';
/** Days after the last day that forwarded mail keeps going to the manager (the removal page's "for 30 days"). */
export const FORWARDING_DAYS = 30;
const OPEN = `"doneAt" IS NULL AND "cancelledAt" IS NULL`;

/** When a removal finishes: a forwarding rule to remove later, if the manager asked for forwarding of an email nobody kept. */
export async function openFollowUps(em: Pick<EntityManager, 'query'>, removal: ItRemovalRequest) {
 const email = removal.profile.companyEmail;
 if (removal.emailAfter !== 'FORWARD' || !email || handedOver(removal.profile, 'EMAIL')) return;
 await em.query(`INSERT INTO removal_follow_ups ("removalId", kind, email, "forwardTo", "dueOn") VALUES ($1, 'REMOVE_FORWARDING', $2, $3, $4::date + $5::integer)
  ON CONFLICT ("removalId", kind) DO NOTHING`, [removal.id, email, removal.forwardTo, removal.dueOn, FORWARDING_DAYS]);
}

/** They're back (rehire or Undo leaving): the forwarding rule is due today. Recorded in the removal's activity. */
export async function followUpsOnReturn(em: Pick<EntityManager, 'query'>, removalId: string, actorId: string) {
 const [rows] = await em.query(`UPDATE removal_follow_ups SET "dueOn" = LEAST("dueOn", $2::date), "returnedAt" = now(), version = version + 1
  WHERE "removalId" = $1 AND ${OPEN} RETURNING kind`, [removalId, usDay('latest')]) as [{ kind: FollowUpKind }[], number];
 for (const row of rows) await em.query(`INSERT INTO it_removal_activity ("requestId","actorId",event,metadata) VALUES ($1,$2,'FOLLOW_UP_DUE_NOW',$3)`, [removalId, actorId, { kind: row.kind }]);
}

/** Forwarding rules whose mail goes to this person (a manager hand-over counts and moves them). */
export async function forwardingTo(em: Pick<EntityManager, 'query'>, userId: string): Promise<number> {
 const [{ count }] = await em.query(`SELECT count(*)::integer AS count FROM removal_follow_ups WHERE "forwardTo" = $1 AND ${OPEN}`, [userId]);
 return count;
}

/** A manager hand-over: open forwarding follow-ups that send mail to `fromId` now say to change the rule to `toId`. */
export async function moveFollowUps(em: Pick<EntityManager, 'query'>, fromId: string, toId: string, actorId: string) {
 const [rows] = await em.query(`UPDATE removal_follow_ups SET "forwardTo" = $2, "handedOverAt" = now(), version = version + 1
  WHERE "forwardTo" = $1 AND ${OPEN} RETURNING "removalId", kind`, [fromId, toId]) as [{ removalId: string; kind: FollowUpKind }[], number];
 for (const row of rows) await em.query(`INSERT INTO it_removal_activity ("requestId","actorId",event,metadata) VALUES ($1,$2,'FOLLOW_UP_HANDED_OVER',$3)`, [row.removalId, actorId, { kind: row.kind }]);
 return rows.length;
}

export interface FollowUp { id: string; kind: FollowUpKind; email: string; dueOn: string; due: boolean; returnedAt: Date | null; handedOverAt: Date | null; forwardToName: string | null;
 doneAt: Date | null; doneByName: string | null; cancelledAt: Date | null; version: number }
const COLUMNS = `f.id, f.kind, f.email, f."dueOn"::text AS "dueOn", f."dueOn" <= $2::date AS due, f."returnedAt", f."handedOverAt", f."doneAt", f."cancelledAt", f.version,
 (SELECT "firstName" || ' ' || "lastName" FROM users WHERE id = f."forwardTo") AS "forwardToName", (SELECT "firstName" || ' ' || "lastName" FROM users WHERE id = f."doneBy") AS "doneByName"`;

/** A removal's follow-ups, for its page. */
export async function removalFollowUps(em: Pick<EntityManager, 'query'>, removalId: string): Promise<FollowUp[]> {
 return em.query(`SELECT ${COLUMNS} FROM removal_follow_ups f WHERE f."removalId" = $1 ORDER BY f."createdAt"`, [removalId, usDay('latest')]);
}

/** Open follow-ups due today or earlier, for Needs you and the sidebar count. */
export async function dueFollowUps(em: Pick<EntityManager, 'query'>): Promise<(FollowUp & { removalId: string; name: string | null })[]> {
 return em.query(`SELECT ${COLUMNS}, f."removalId", r.profile->>'displayName' AS name FROM removal_follow_ups f JOIN it_removal_requests r ON r.id = f."removalId"
  WHERE f."doneAt" IS NULL AND f."cancelledAt" IS NULL AND f."dueOn" <= $1::date ORDER BY f."returnedAt" IS NULL, f."dueOn", f.id LIMIT 30`, [usDay('latest'), usDay('latest')]);
}
export async function dueFollowUpCount(em: Pick<EntityManager, 'query'>): Promise<number> {
 const [{ count }] = await em.query(`SELECT count(*)::integer AS count FROM removal_follow_ups WHERE ${OPEN} AND "dueOn" <= $1::date`, [usDay('latest')]);
 return count;
}

/** Mark as done: by IT or an administrator, at any time (early is fine: the rule was removed). Version-checked. */
export async function markFollowUpDone(em: EntityManager, removalId: string, followUpId: string, version: number, actorId: string) {
 const [row]: { version: number; doneAt: Date | null; cancelledAt: Date | null; kind: FollowUpKind }[] = await em.query(`SELECT version, "doneAt", "cancelledAt", kind FROM removal_follow_ups WHERE id = $1 AND "removalId" = $2 FOR UPDATE`, [followUpId, removalId]);
 if (!row) throw new NotFoundException();
 if (row.doneAt) throw new ConflictException('Someone already marked this done. Reload the page.');
 if (row.cancelledAt) throw new ConflictException('This follow-up was cancelled. Reload the page.');
 if (row.version !== version) throw new ConflictException('This follow-up changed. Reload before saving.');
 await em.query(`UPDATE removal_follow_ups SET "doneAt" = now(), "doneBy" = $2, version = version + 1 WHERE id = $1`, [followUpId, actorId]);
 await em.query(`INSERT INTO it_removal_activity ("requestId","actorId",event,metadata) VALUES ($1,$2,'FOLLOW_UP_DONE',$3)`, [removalId, actorId, { kind: row.kind }]);
 return removalFollowUps(em, removalId);
}
