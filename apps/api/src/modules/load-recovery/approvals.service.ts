import { BadRequestException, ConflictException, Injectable } from '@nestjs/common';
import { DataSource } from 'typeorm';
import type { User } from '../users/user.entity';
import { approvalsOf, type ApprovedReceipt, approvedMoney, changesOf, clearAgreed, clearNames, clearsSomeoneElse, clearsSomeoneElseAgreed, clearsSomeoneElseName, clearsSomeoneElseReceipt, contentOf, finished, isTold, keyOf, missingToApprove, toldOf, type Typed, withReceiptIds } from './approved';
import { FIRST } from './calculation';
import { firstDriver } from './holders';
import type { ApproveDto, ClearNameDto, ReopenDto, ToldDto } from './load-recovery.dto';
import { addEvent, CHANGED, changeRecovery, type LoadRecoveryRow, lockRecovery, movedVersion, requireLoadRecovery, type Saved } from './store';
import { savedState, type SavedState, type Worked, workOut } from './worked';

export const CLEARS_SOMEONE_ELSE = 'You approved these amounts. To clear this, ask another recovery manager, the GM or an administrator.';

/**
 * Approving a load recovery's amounts (section 98, slice 3b): each approval is a numbered copy that is only added, Reopen starts the next one,
 * and Driver told belongs to one approval and one driver. Nothing here moves money.
 */
@Injectable()
export class LoadRecoveryApprovalsService {
 constructor(private readonly db: DataSource) {}

 /** For the page: every approval with who is told, what changed since the last one, and what stops the next. */
 async read(user: User, recovery: LoadRecoveryRow, state: SavedState, worked: Worked) {
  const [approvals, told, first] = await Promise.all([approvalsOf(this.db, recovery.id), toldOf(this.db, recovery.id), firstDriver(this.db, recovery.id)]), newest = approvals.at(-1), settling = recovery.status === 'AMOUNTS';
  const before = finished(recovery) ? approvals.at(-2) : settling ? newest : undefined, now = finished(recovery) ? newest?.content.amounts : worked.amounts;
  const costs = [...state.costs, ...approvals.flatMap(approval => approval.content.costs)].filter(cost => cost.name).map(cost => cost.id);
  return { money: finished(recovery) && newest ? approvedMoney(newest.content) : null,
   approvals: approvals.map(({ id, number, by, approvedAt, content }) => ({ id, number, by, approvedAt, ...content, costs: withReceiptIds(content.costs),
    tell: content.amounts.people.filter(isTold).map(person => { const driverId = person.id === FIRST ? first.id : person.id; return { id: person.id, driverId, told: told.find(one => one.approvalId === id && one.driverId === driverId) ?? null }; }) })),
   changes: before && now ? { since: before.number, items: changesOf(before.content.amounts, now) } : null,
   missing: settling ? missingToApprove(recovery.loadNumber, state, worked) : [],
   /** The Other costs whose name this person can clear. */
   clearNames: [...new Set(costs)].filter(costId => !clearsSomeoneElseName(user, approvals, costId)),
   /** Whether this person can clear who agreed at the broker. */
   clearAgreedBy: (!!recovery.brokerAgreedBy || approvals.some(approval => approval.content.broker.agreedBy)) && !clearsSomeoneElseAgreed(user, approvals),
   someoneElse: (event: Typed) => clearsSomeoneElse(user, approvals, event), someoneElseReceipt: (receiptId: string) => clearsSomeoneElseReceipt(user, approvals, receiptId) };
 }

 async approve(user: User, id: string, dto: ApproveDto): Promise<Saved> {
  return changeRecovery(this.db, user, id, dto.version, async (em, recovery) => {
   if (recovery.status !== 'AMOUNTS') throw new ConflictException(finished(recovery) ? 'The amounts were already approved.' : 'Amounts are approved after the load is delivered or marked as not delivered.');
   const state = await savedState(em, id), worked = workOut(recovery, state);
   if (!worked.amounts || worked.amounts.undecidedCents > 0 || missingToApprove(recovery.loadNumber, state, worked).length) throw new BadRequestException('Something is missing before the amounts can be approved. See “Add these before you approve” on the page.');
   if (state.broker.answer === 'ASKED' && !dto.withoutBroker) throw new BadRequestException('The broker hasn’t answered yet. Wait for the answer, or approve without it.');
   const added = async (sql: string) => new Map((await em.query(sql, [id]) as { key: string; by: string | null }[]).map(row => [row.key, row.by]));
   const content = contentOf(state, worked.amounts, { costs: await added(`SELECT id AS key, "createdBy" AS by FROM load_recovery_costs WHERE "recoveryId" = $1`),
    choices: new Map((await em.query(`SELECT about, "driverId", "createdBy" AS by FROM load_recovery_choices WHERE "recoveryId" = $1`, [id]) as { about: string; driverId: string | null; by: string | null }[]).map(row => [keyOf(row), row.by])) },
    await em.query('SELECT id, "costId", number, "pageCount" AS pages, "byteSize" AS bytes, sha256, "addedBy" FROM load_recovery_receipts WHERE "recoveryId" = $1 AND "clearedAt" IS NULL ORDER BY number', [id]) as (ApprovedReceipt & { costId: string })[]);
   const [{ number }]: { number: number }[] = await em.query(`INSERT INTO load_recovery_approvals ("recoveryId", number, content, "approvedBy") SELECT $1, coalesce(max(number), 0) + 1, $2, $3 FROM load_recovery_approvals WHERE "recoveryId" = $1 RETURNING number`, [id, content, user.id]);
   await em.query(`UPDATE load_recoveries SET status = 'FINISHED' WHERE id = $1`, [id]);
   await addEvent(em, user, id, 'APPROVED', null, { approval: number });
  });
 }

 /** For a late bill or a mistake. The approval stays as it is, and nobody is kept busy again. */
 async reopen(user: User, id: string, dto: ReopenDto): Promise<Saved> {
  return changeRecovery(this.db, user, id, dto.version, async (em, recovery) => {
   if (!finished(recovery)) throw new ConflictException('Only approved amounts can be reopened.');
   await em.query(`UPDATE load_recoveries SET status = 'AMOUNTS' WHERE id = $1`, [id]);
   await addEvent(em, user, id, 'REOPENED', dto.reason);
  });
 }

 /**
  * It checks its approval and its own version instead of the page's: only the newest approval, while the recovery is finished. Saving again corrects it,
  * or adds a dispute; a dialog opened before someone else saved or cleared it is refused, so nothing is overwritten and no cleared words come back.
  */
 async told(user: User, id: string, dto: ToldDto) {
  requireLoadRecovery(user);
  return this.db.transaction(async em => {
   const recovery = await lockRecovery(em, id), approval = (await approvalsOf(em, id)).at(-1);
   if (!finished(recovery) || approval?.id !== dto.approvalId) throw new ConflictException(CHANGED);
   const first = await firstDriver(em, id), person = approval.content.amounts.people.find(one => isTold(one) && (one.id === FIRST ? first.id : one.id) === dto.driverId);
   if (!person) throw new BadRequestException('Choose a driver whose amount these costs change.');
   const toldAt = new Date(dto.toldAt), said = dto.said || null, disputed = !!dto.disputed;
   if (toldAt.getTime() > Date.now() + 60_000) throw new BadRequestException('That time hasn’t come yet. Type when it happened.');
   // Typed to the minute, so the minute of the approval itself counts.
   if (toldAt.getTime() < Math.floor(approval.approvedAt.getTime() / 60_000) * 60_000) throw new BadRequestException('That is before these amounts were approved. Type when the driver was told this amount.');
   const was = (await toldOf(em, id)).find(one => one.approvalId === approval.id && one.driverId === dto.driverId);
   if ((was?.version ?? 0) !== dto.toldVersion) throw new ConflictException(CHANGED);
   if (was && was.toldAt.getTime() === toldAt.getTime() && was.how === dto.how && was.disputed === disputed && was.said === said) return { id };
   await em.query(`INSERT INTO load_recovery_told ("approvalId", "driverId", "toldAt", how, disputed, said, "createdBy") VALUES ($1, $2, $3, $4, $5, $6, $7)
    ON CONFLICT ("approvalId", "driverId") DO UPDATE SET "toldAt" = excluded."toldAt", how = excluded.how, disputed = excluded.disputed, said = excluded.said, version = load_recovery_told.version + 1, "createdBy" = excluded."createdBy"`, [approval.id, dto.driverId, toldAt, dto.how, disputed, said, user.id]);
   await addEvent(em, user, id, 'DRIVER_TOLD', said === was?.said ? null : said, { driverId: dto.driverId, approval: approval.number, getsCents: person.getsCents, how: dto.how, toldAt: toldAt.toISOString(), disputed, ...(was ? { corrected: true } : {}) });
   return { id };
  });
 }

 /** An Other cost's name, for good: on the cost and in every approval. The amounts stay. */
 async clearCostName(user: User, id: string, costId: string, dto: ClearNameDto): Promise<Saved> {
  requireLoadRecovery(user);
  return this.db.transaction(async em => {
   const recovery = await lockRecovery(em, id), approvals = await approvalsOf(em, id);
   if (clearsSomeoneElseName(user, approvals, costId)) throw new ConflictException(CLEARS_SOMEONE_ELSE);
   const [, onCost] = await em.query(`UPDATE load_recovery_costs SET name = NULL WHERE id = $1 AND "recoveryId" = $2 AND name IS NOT NULL`, [costId, id]), inApprovals = await clearNames(em, user, approvals, costId, dto.reason);
   if (!onCost && !inApprovals) throw new ConflictException('This name was already cleared.');
   await addEvent(em, user, id, 'NOTE_CLEARED', dto.reason, { what: 'COST_NAME', costId });
   return { id, version: onCost ? await movedVersion(em, id) : recovery.version };
  });
 }

 /** Who agreed at the broker, for good: on the load and in every approval. What they agreed to stays. */
 async clearBrokerName(user: User, id: string, dto: ClearNameDto): Promise<Saved> {
  requireLoadRecovery(user);
  return this.db.transaction(async em => {
   const recovery = await lockRecovery(em, id), approvals = await approvalsOf(em, id);
   if (clearsSomeoneElseAgreed(user, approvals)) throw new ConflictException(CLEARS_SOMEONE_ELSE);
   const inApprovals = await clearAgreed(em, user, approvals, dto.reason);
   if (!recovery.brokerAgreedBy && !inApprovals) throw new ConflictException('This name was already cleared.');
   if (recovery.brokerAgreedBy) await em.query(`UPDATE load_recoveries SET "brokerAgreedBy" = NULL WHERE id = $1`, [id]);
   await addEvent(em, user, id, 'NOTE_CLEARED', dto.reason, { what: 'BROKER_NAME' });
   return { id, version: recovery.brokerAgreedBy ? await movedVersion(em, id) : recovery.version };
  });
 }
}
