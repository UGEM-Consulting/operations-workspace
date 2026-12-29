import { randomUUID } from 'node:crypto';
import { ConflictException, Injectable, NotFoundException, ServiceUnavailableException } from '@nestjs/common';
import { DataSource } from 'typeorm';
import { updatedRows } from '../../common/changed-rows';
import type { FileResult } from '../documents/documents.service';
import { sha256 } from '../documents/images';
import { onboardingLimit } from '../onboarding/rate-limit';
import { oneUpload, uploadedPdf } from '../safety/scan';
import { recoveryReceiptKey, StorageService } from '../storage/storage.service';
import type { User } from '../users/user.entity';
import { CLEARS_SOMEONE_ELSE } from './approvals.service';
import { approvalsOf, clearReceipt, clearsSomeoneElseReceipt } from './approved';
import type { ClearReceiptDto, ReceiptDto } from './load-recovery.dto';
import { addEvent, costsOpen, type LoadRecoveryRow, lockRecovery, movedVersion, NAME, type Q, requireCostsOpen, requireLoadRecovery, type Saved } from './store';

export const MAX_RECEIPTS = 5;
const MAX_PAGES = 30;
const NO_STORAGE = 'Receipts can’t be added yet: file storage isn’t set up. Ask an administrator.';

/**
 * Receipts of a load recovery's costs (section 98, slice 6): a PDF, or photos saved as one, in private storage. They are added and cleared on a
 * saved cost, by someone with no current version, so each locks the recovery and checks what must be true instead of the page's version.
 */
@Injectable()
export class LoadRecoveryReceiptsService {
 constructor(private readonly db: DataSource, private readonly storage: StorageService) {}

 /** For the page: every receipt, cleared ones too, those of a removed cost included. */
 async read(recovery: Pick<LoadRecoveryRow, 'id' | 'status'>, someoneElse: (receiptId: string) => boolean) {
  const rows: { id: string; costId: string; cost: string; number: number; pages: number | null; by: string | null; createdAt: Date; clearedAt: Date | null; clearedBy: string | null }[] = await this.db.query(`SELECT r.id, r."costId", r.cost, r.number, r."pageCount" AS pages, ${NAME('a')} AS by, r."createdAt", r."clearedAt", ${NAME('b')} AS "clearedBy"
   FROM load_recovery_receipts r JOIN load_recovery_costs c ON c.id = r."costId" LEFT JOIN users a ON a.id = r."addedBy" LEFT JOIN users b ON b.id = r."clearedBy" WHERE r."recoveryId" = $1 ORDER BY c.seq, r.number`, [recovery.id]);
  return { most: MAX_RECEIPTS, storage: this.storage.enabled, takes: costsOpen(recovery.status), items: rows.map(row => ({ ...row, someoneElse: !row.clearedAt && someoneElse(row.id) })) };
 }

 async add(user: User, id: string, costId: string, dto: ReceiptDto): Promise<Saved> {
  requireLoadRecovery(user);
  const upload = oneUpload(dto, 'Add the receipt: one PDF, or photos of it.');
  if (!this.storage.enabled) throw new ServiceUnavailableException(NO_STORAGE);
  // The state, the cost and the room are refused before anything is counted or stored, and asked again under the lock.
  const [recovery]: LoadRecoveryRow[] = await this.db.query(`SELECT * FROM load_recoveries WHERE id = $1`, [id]);
  if (!recovery) throw new NotFoundException();
  await this.room(this.db, recovery, costId);
  await onboardingLimit(this.db, `recovery-receipt:${user.id}`, 120, 3600);
  const { body, pageCount } = await uploadedPdf(upload, MAX_PAGES), key = { id: randomUUID(), recoveryId: id };
  await this.storage.put(recoveryReceiptKey(key), body, 'application/pdf');
  try {
   return await this.db.transaction(async em => {
    const cost = await this.room(em, await lockRecovery(em, id), costId);
    const [{ number }]: { number: number }[] = await em.query(`INSERT INTO load_recovery_receipts (id, "recoveryId", "costId", cost, number, "pageCount", "byteSize", sha256, "addedBy")
     SELECT $1, $2, $3, $4::varchar, coalesce(max(number), 0) + 1, $5, $6, $7, $8 FROM load_recovery_receipts WHERE "recoveryId" = $2 AND cost = $4::varchar RETURNING number`, [key.id, id, costId, cost.kind, pageCount, body.length, sha256(body), user.id]);
    await addEvent(em, user, id, 'RECEIPT_ADDED', null, { receiptId: key.id, costId, cost: cost.kind, number });
    return { id, version: await movedVersion(em, id) };
   });
  } catch (error) { await this.discard(key); throw error; }
 }

 /** A refused receipt's file goes, unless its row is there after all: a commit that worked but whose answer was lost. A check that fails leaves the file to the sweeper. */
 private async discard(key: { id: string; recoveryId: string }) {
  try {
   const [row] = await this.db.query(`SELECT 1 FROM load_recovery_receipts WHERE id = $1`, [key.id]);
   if (!row) await this.storage.remove(recoveryReceiptKey(key));
  } catch { /* swept later */ }
 }

 /** A receipt's PDF; each open is recorded. Its name never holds an Other cost's. */
 async file(user: User, id: string, receiptId: string, download: boolean): Promise<FileResult> {
  requireLoadRecovery(user);
  await onboardingLimit(this.db, `recovery-receipt-view:${user.id}`, 120, 900);
  const [receipt]: { cost: string; number: number }[] = await this.db.query(`SELECT r.cost, r.number FROM load_recovery_receipts r WHERE r.id = $1 AND r."recoveryId" = $2 AND r."clearedAt" IS NULL`, [receiptId, id]);
  if (!receipt) throw new NotFoundException();
  const body = await this.storage.get(recoveryReceiptKey({ id: receiptId, recoveryId: id }));
  await this.db.query(`INSERT INTO load_recovery_receipt_opens ("receiptId", "actorId", how) VALUES ($1, $2, $3)`, [receiptId, user.id, download ? 'DOWNLOADED' : 'VIEWED']);
  return { body, type: 'application/pdf', filename: `${receipt.cost.toLowerCase().replace(/_/g, '-')}-receipt-${receipt.number}.pdf` };
 }

 /** For good, in every state. The file goes once the change is saved; if that fails, the file sweeper takes it. */
 async clear(user: User, id: string, receiptId: string, dto: ClearReceiptDto): Promise<Saved> {
  requireLoadRecovery(user);
  const saved = await this.db.transaction(async em => {
   await lockRecovery(em, id);
   const approvals = await approvalsOf(em, id), [receipt]: { costId: string; cost: string; number: number; clearedAt: Date | null }[] = await em.query(`SELECT r."costId", r.cost, r.number, r."clearedAt" FROM load_recovery_receipts r WHERE r.id = $1 AND r."recoveryId" = $2`, [receiptId, id]);
   if (!receipt) throw new NotFoundException();
   if (receipt.clearedAt) throw new ConflictException('This receipt was already cleared.');
   if (clearsSomeoneElseReceipt(user, approvals, receiptId)) throw new ConflictException(CLEARS_SOMEONE_ELSE);
   await clearReceipt(em, user, approvals, receiptId, dto.reason);
   await updatedRows(em, `UPDATE load_recovery_receipts SET "pageCount" = NULL, "byteSize" = NULL, sha256 = NULL, "clearedAt" = now(), "clearedBy" = $2 WHERE id = $1 RETURNING id`, [receiptId, user.id]);
   await addEvent(em, user, id, 'RECEIPT_CLEARED', dto.reason, { receiptId, costId: receipt.costId, cost: receipt.cost, number: receipt.number });
   return { id, version: await movedVersion(em, id) };
  });
  await this.storage.remove(recoveryReceiptKey({ id: receiptId, recoveryId: id }));
  return saved;
 }

 /** The state allows it, the cost is still there, and it has room for one more. */
 private async room(q: Q, recovery: LoadRecoveryRow, costId: string) {
  requireCostsOpen(recovery, 'To add a receipt');
  const [cost]: { kind: string; receipts: number }[] = await q.query(`SELECT kind, (SELECT count(*)::int FROM load_recovery_receipts r WHERE r."costId" = c.id AND r."clearedAt" IS NULL) AS receipts FROM load_recovery_costs c WHERE id = $1 AND "recoveryId" = $2 AND "removedAt" IS NULL`, [costId, recovery.id]);
  if (!cost) throw new ConflictException('This cost was removed, so the receipt wasn’t added. Reload the page to see the costs now.');
  if (cost.receipts >= MAX_RECEIPTS) throw new ConflictException(`This cost already has ${MAX_RECEIPTS} receipts, the most it can have.`);
  return cost;
 }
}
