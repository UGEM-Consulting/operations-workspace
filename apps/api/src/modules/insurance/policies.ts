import { randomUUID } from 'node:crypto';
import { BadRequestException, ConflictException, Injectable, NotFoundException, ServiceUnavailableException } from '@nestjs/common';
import { updatedRows } from '../../common/changed-rows';
import { DataSource } from 'typeorm';
import type { FileResult } from '../documents/documents.service';
import { sha256 } from '../documents/images';
import { onboardingLimit } from '../onboarding/rate-limit';
import { oneUpload, uploadedPdf } from '../safety/scan';
import { usDay } from '../safety/screening-rules';
import { policyFileKey, StorageService } from '../storage/storage.service';
import type { User } from '../users/user.entity';
import { documentState, requireClaims } from './company-docs';
import { PolicyDto, PolicyFileDto, VersionDto } from './insurance.dto';

export const POLICY_COLUMNS = `p.id, p."mcId", m.name AS mc, p.kind, p."otherKind", p.insurer, p."policyNumber", to_char(p."effectiveOn", 'YYYY-MM-DD') AS "effectiveOn",
 to_char(p."expiresOn", 'YYYY-MM-DD') AS "expiresOn", p."limitAmount"::float AS "limitAmount", p.deductible::float AS deductible, p."fileId" IS NOT NULL AS "hasFile",
 p."filePages", p."archivedAt", p.version, p."updatedAt"`;

/**
 * Insurance policies per MC (section 50 part 3): kind, insurer, number, dates, limit and deductible, with an optional
 * declarations PDF. Expiring ones are listed first; a claim picks the policy it is made under. Archived, never deleted.
 */
@Injectable()
export class PoliciesService {
 constructor(private readonly db: DataSource, private readonly storage: StorageService) {}

 async list(user: User, archived = false) {
  requireClaims(user);
  const rows: { expiresOn: string }[] = await this.db.query(`SELECT ${POLICY_COLUMNS} FROM insurance_policies p JOIN mcs m ON m.id = p."mcId"
   WHERE (p."archivedAt" IS NOT NULL) = $1 ORDER BY p."expiresOn", lower(m.name), p.kind`, [archived]);
  const today = usDay('latest');
  const mcs = await this.db.query(`SELECT id, name, "archivedAt" IS NOT NULL AS archived FROM mcs WHERE "archivedAt" IS NULL OR id IN (SELECT "mcId" FROM insurance_policies) ORDER BY lower(name)`);
  return { storageEnabled: this.storage.enabled, mcs, items: rows.map(row => ({ ...row, state: documentState('COI', row, today) })) };
 }

 async create(user: User, dto: PolicyDto) {
  requireClaims(user);
  this.check(dto);
  return this.db.transaction(async em => {
   const [mc] = await em.query(`SELECT id FROM mcs WHERE id = $1 AND "archivedAt" IS NULL FOR SHARE`, [dto.mcId]);
   if (!mc) throw new BadRequestException('Choose an MC from the list.');
   const [row] = await em.query(`INSERT INTO insurance_policies ("mcId", kind, "otherKind", insurer, "policyNumber", "effectiveOn", "expiresOn", "limitAmount", deductible, "createdBy")
    VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10) RETURNING id, version`, [dto.mcId, dto.kind, dto.kind === 'OTHER' ? dto.otherKind : null, dto.insurer, dto.policyNumber,
    dto.effectiveOn, dto.expiresOn, dto.limitAmount ?? null, dto.deductible ?? null, user.id]);
   return row as { id: string; version: number };
  });
 }

 async update(user: User, id: string, dto: PolicyDto) {
  requireClaims(user);
  this.check(dto);
  if (!dto.version) throw new BadRequestException('Reload the page and try again.');
  return this.db.transaction(async em => {
   const [mc] = await em.query(`SELECT id FROM mcs WHERE id = $1 AND ("archivedAt" IS NULL OR id = (SELECT "mcId" FROM insurance_policies WHERE id = $2)) FOR SHARE`, [dto.mcId, id]);
   if (!mc) throw new BadRequestException('Choose an MC from the list.');
   await em.query(`SELECT id FROM insurance_policies WHERE id = $1 FOR UPDATE`, [id]);
   const [used] = await em.query(`SELECT 1 FROM insurance_policies p WHERE p.id = $1 AND p."mcId" <> $2 AND EXISTS(SELECT 1 FROM claims c WHERE c."policyId" = p.id)`, [id, dto.mcId]);
   if (used) throw new ConflictException('Claims are made under this policy, so its MC can’t change. Add a new policy for the other MC.');
   const [row] = await updatedRows(em, `UPDATE insurance_policies SET "mcId" = $3, kind = $4, "otherKind" = $5, insurer = $6, "policyNumber" = $7, "effectiveOn" = $8, "expiresOn" = $9,
    "limitAmount" = $10, deductible = $11, version = version + 1, "updatedAt" = now() WHERE id = $1 AND version = $2 AND "archivedAt" IS NULL RETURNING id, version`,
    [id, dto.version, dto.mcId, dto.kind, dto.kind === 'OTHER' ? dto.otherKind : null, dto.insurer, dto.policyNumber, dto.effectiveOn, dto.expiresOn, dto.limitAmount ?? null, dto.deductible ?? null]);
   if (!row) throw await this.stale(id);
   return row as { id: string; version: number };
  });
 }

 async archive(user: User, id: string, dto: VersionDto, archived: boolean) {
  requireClaims(user);
  const [row] = await updatedRows(this.db, `UPDATE insurance_policies SET "archivedAt" = ${archived ? 'now()' : 'NULL'}, version = version + 1, "updatedAt" = now()
   WHERE id = $1 AND version = $2 AND ("archivedAt" IS NULL) = $3 RETURNING id, version`, [id, dto.version, archived]);
  if (!row) throw await this.stale(id);
  return row as { id: string; version: number };
 }

 /** The declarations page: one PDF or photographed pages. A new one replaces it (the earlier file stays in storage). */
 async attach(user: User, id: string, dto: PolicyFileDto) {
  requireClaims(user);
  if (!this.storage.enabled) throw new ServiceUnavailableException('Uploads aren’t available right now.');
  const upload = oneUpload(dto, 'Add the declarations: a PDF or photos of its pages.');
  await onboardingLimit(this.db, `policy-file:${user.id}`, 30, 3600);
  const { body, pageCount } = await uploadedPdf(upload, 60);
  const stored = { id, fileId: randomUUID() };
  await this.storage.put(policyFileKey(stored), body, 'application/pdf');
  try {
   const [row] = await updatedRows(this.db, `UPDATE insurance_policies SET "fileId" = $3, "filePages" = $4, "fileSha256" = $5, version = version + 1, "updatedAt" = now()
    WHERE id = $1 AND version = $2 AND "archivedAt" IS NULL RETURNING id, version`, [id, dto.version, stored.fileId, pageCount, sha256(body)]);
   if (!row) throw await this.stale(id);
   return row as { id: string; version: number };
  } catch (error) { await this.storage.remove(policyFileKey(stored)); throw error; }
 }

 async file(user: User, id: string): Promise<FileResult> {
  requireClaims(user);
  await onboardingLimit(this.db, `policy-file-view:${user.id}`, 60, 900);
  const [row] = await this.db.query(`SELECT id, "fileId" FROM insurance_policies WHERE id = $1`, [id]) as { id: string; fileId: string | null }[];
  if (!row?.fileId) throw new NotFoundException();
  return { body: await this.storage.get(policyFileKey({ id: row.id, fileId: row.fileId })), type: 'application/pdf', filename: 'declarations.pdf' };
 }

 private check(dto: PolicyDto) {
  if (dto.expiresOn < dto.effectiveOn) throw new BadRequestException('The expiration can’t be before the effective date.');
  if (dto.kind === 'OTHER' && !dto.otherKind) throw new BadRequestException('Name the kind of policy.');
 }
 private async stale(id: string) {
  const [row]: { archivedAt: string | null }[] = await this.db.query(`SELECT "archivedAt" FROM insurance_policies WHERE id = $1`, [id]);
  if (!row) return new NotFoundException();
  return new ConflictException(row.archivedAt ? 'This policy was archived. Restore it from Archived to change it.' : 'This policy changed since you opened it. Reload the page and try again.');
 }
}
