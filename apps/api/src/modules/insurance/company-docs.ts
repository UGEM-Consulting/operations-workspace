import { randomUUID } from 'node:crypto';
import { BadRequestException, ConflictException, ForbiddenException, Injectable, NotFoundException, ServiceUnavailableException } from '@nestjs/common';
import { PDFDocument } from 'pdf-lib';
import { updatedRows } from '../../common/changed-rows';
import { DataSource, EntityManager } from 'typeorm';
import type { FileResult } from '../documents/documents.service';
import { sha256 } from '../documents/images';
import { onboardingLimit } from '../onboarding/rate-limit';
import { oneUpload, uploadedPdf } from '../safety/scan';
import { usDay } from '../safety/screening-rules';
import { mcDocumentKey, StorageService } from '../storage/storage.service';
import { CLAIMS_ROLES, User, UserStatus } from '../users/user.entity';
import { viewGrants } from '../users/view-access';
import { MC_DOCUMENT_KINDS, McDocumentDto, type McDocumentKind } from './insurance.dto';

type Q = Pick<EntityManager, 'query'>;
export const DOCUMENT_NAMES: Record<McDocumentKind, string> = { MC_CERTIFICATE: 'MC certificate', W9: 'W-9', COI: 'COI', NOA: 'NOA' };
/** Days before a COI or policy expires when it shows as expiring (and the first reminder goes). */
export const EXPIRING_DAYS = 30;
const FILE = (kind: string) => `${kind.toLowerCase().replace(/_/g, '-')}.pdf`;

/** Who changes claims, policies and company documents: the manager, the GM and administrators. */
export function requireClaims(user: User) {
 if (user.status !== UserStatus.ACTIVE || !CLAIMS_ROLES.includes(user.role)) throw new ForbiddenException();
}
/** Who reads company documents: those, and anyone an administrator gave the Company documents view (section 50 part 1). */
async function readsDocuments(q: Q, user: User) {
 if (user.status !== UserStatus.ACTIVE) return false;
 if (CLAIMS_ROLES.includes(user.role)) return true;
 return (await viewGrants(q, user)).some(grant => grant.department === 'COMPANY_DOCS');
}
async function requireRead(q: Q, user: User) { if (!await readsDocuments(q, user)) throw new ForbiddenException(); }

/** A current document's state for the list: missing, expired or expiring (a COI), or fine. */
export function documentState(kind: string, doc: { expiresOn: string | null } | undefined, today: string) {
 if (!doc) return 'MISSING';
 if (kind !== 'COI' || !doc.expiresOn) return 'OK';
 if (doc.expiresOn < today) return 'EXPIRED';
 const soon = new Date(`${today}T12:00:00Z`); soon.setUTCDate(soon.getUTCDate() + EXPIRING_DAYS);
 return doc.expiresOn <= soon.toISOString().slice(0, 10) ? 'EXPIRING' : 'OK';
}

const DOC_COLUMNS = `d.id, d."mcId", d.kind, to_char(d."expiresOn", 'YYYY-MM-DD') AS "expiresOn", d.insurer, d."factoringCompany", d."pageCount", d."createdAt",
 d."replacedAt", u."firstName" || ' ' || u."lastName" AS "uploadedBy"`;

/**
 * Company documents (section 50 part 2): each MC's MC certificate, W-9, COI and NOA as PDFs. A new one replaces the current
 * one, which is kept under Earlier versions; every upload, view and download is recorded. Nothing is emailed from here.
 */
@Injectable()
export class CompanyDocsService {
 constructor(private readonly db: DataSource, private readonly storage: StorageService) {}

 /** Every active MC with its four current documents; accounts-only MCs only once something was added for them. */
 async list(user: User) {
  await requireRead(this.db, user);
  const mcs: { id: string; name: string; mcNumber: string | null; accountsOnly: boolean }[] = await this.db.query(`SELECT m.id, m.name, m."mcNumber", m."accountsOnly" FROM mcs m
   WHERE m."archivedAt" IS NULL AND (NOT m."accountsOnly" OR EXISTS(SELECT 1 FROM mc_documents d WHERE d."mcId" = m.id)) ORDER BY lower(m.name)`);
  const docs: (Record<string, unknown> & { mcId: string; kind: string; expiresOn: string | null })[] = await this.db.query(`SELECT ${DOC_COLUMNS}
   FROM mc_documents d LEFT JOIN users u ON u.id = d."uploadedBy" WHERE d."replacedAt" IS NULL`);
  const today = usDay('latest');
  return { canChange: CLAIMS_ROLES.includes(user.role), storageEnabled: this.storage.enabled, expiringDays: EXPIRING_DAYS,
   items: mcs.map(mc => ({ ...mc, documents: MC_DOCUMENT_KINDS.map(kind => {
    const doc = docs.find(row => row.mcId === mc.id && row.kind === kind);
    return { kind, state: documentState(kind, doc, today), current: doc ?? null };
   }) })) };
 }

 /** One MC: its current documents, earlier versions and history (who opened or added what, and when). */
 async mc(user: User, mcId: string) {
  await requireRead(this.db, user);
  const [mc] = await this.db.query(`SELECT id, name, "mcNumber", "dotNumber", "accountsOnly", "archivedAt" FROM mcs WHERE id = $1`, [mcId]);
  if (!mc) throw new NotFoundException();
  const docs: (Record<string, unknown> & { kind: string; expiresOn: string | null; replacedAt: string | null })[] = await this.db.query(`SELECT ${DOC_COLUMNS}
   FROM mc_documents d LEFT JOIN users u ON u.id = d."uploadedBy" WHERE d."mcId" = $1 ORDER BY d."createdAt" DESC`, [mcId]);
  const history = await this.db.query(`SELECT e.id, e.event, e.metadata, e."createdAt", u."firstName" || ' ' || u."lastName" AS "by", u.role::text AS role
   FROM mc_document_events e LEFT JOIN users u ON u.id = e."actorId" WHERE e."mcId" = $1 ORDER BY e."createdAt" DESC LIMIT 100`, [mcId]);
  const today = usDay('latest');
  return { mc, canChange: CLAIMS_ROLES.includes(user.role), storageEnabled: this.storage.enabled,
   documents: MC_DOCUMENT_KINDS.map(kind => {
    const current = docs.find(row => row.kind === kind && !row.replacedAt);
    return { kind, state: documentState(kind, current, today), current: current ?? null, earlier: docs.filter(row => row.kind === kind && row.replacedAt) };
   }), history };
 }

 async upload(user: User, mcId: string, dto: McDocumentDto) {
  requireClaims(user);
  if (!this.storage.enabled) throw new ServiceUnavailableException('Uploads aren’t available right now.');
  if (dto.kind === 'COI' && (!dto.expiresOn || !dto.insurer)) throw new BadRequestException('Enter the COI’s expiration date and insurer.');
  if (dto.kind === 'NOA' && !dto.factoringCompany) throw new BadRequestException('Enter the factoring company the NOA names.');
  if (dto.kind !== 'COI' && (dto.expiresOn || dto.insurer)) throw new BadRequestException('Only a COI takes an expiration date and insurer.');
  if (dto.kind !== 'NOA' && dto.factoringCompany) throw new BadRequestException('Only an NOA names a factoring company.');
  const upload = oneUpload(dto, 'Add the document: a PDF or photos of its pages.');
  await onboardingLimit(this.db, `mc-document:${user.id}`, 30, 3600);
  const [mc] = await this.db.query(`SELECT id FROM mcs WHERE id = $1 AND "archivedAt" IS NULL`, [mcId]);
  if (!mc) throw new NotFoundException('This MC isn’t on the list any more.');
  const { body, pageCount } = await uploadedPdf(upload, 30);
  const stored = { id: randomUUID(), kind: dto.kind, mcId };
  await this.storage.put(mcDocumentKey(stored), body, 'application/pdf');
  try {
   return await this.db.transaction(async em => {
    const [locked] = await em.query(`SELECT id FROM mcs WHERE id = $1 AND "archivedAt" IS NULL FOR UPDATE`, [mcId]);
    if (!locked) throw new ConflictException('This MC was archived meanwhile.');
    const [replaced] = await updatedRows(em, `UPDATE mc_documents SET "replacedAt" = now() WHERE "mcId" = $1 AND kind = $2 AND "replacedAt" IS NULL RETURNING id`, [mcId, dto.kind]);
    await em.query(`INSERT INTO mc_documents (id, "mcId", kind, "expiresOn", insurer, "factoringCompany", "pageCount", sha256, "byteSize", "uploadedBy")
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10)`, [stored.id, mcId, dto.kind, dto.kind === 'COI' ? dto.expiresOn : null, dto.kind === 'COI' ? dto.insurer : null,
     dto.kind === 'NOA' ? dto.factoringCompany : null, pageCount, sha256(body), body.length, user.id]);
    await this.event(em, user, mcId, stored.id, 'UPLOADED', { kind: dto.kind, replaced: !!replaced });
    return { id: stored.id };
   });
  } catch (error) { await this.storage.remove(mcDocumentKey(stored)); throw error; }
 }

 /** A document's PDF, current or earlier; each open is recorded as a view or a download. */
 async file(user: User, documentId: string, download: boolean): Promise<FileResult> {
  await requireRead(this.db, user);
  await onboardingLimit(this.db, `mc-document-view:${user.id}`, 60, 900);
  const [doc] = await this.db.query(`SELECT d.id, d.kind, d."mcId" FROM mc_documents d WHERE d.id = $1`, [documentId]) as { id: string; kind: string; mcId: string }[];
  if (!doc) throw new NotFoundException();
  const body = await this.storage.get(mcDocumentKey(doc));
  await this.event(this.db.manager, user, doc.mcId, doc.id, download ? 'DOWNLOADED' : 'VIEWED', { kind: doc.kind });
  return { body, type: 'application/pdf', filename: FILE(doc.kind) };
 }

 /** The carrier packet: the current MC certificate, W-9, COI and NOA in one PDF, in that order (missing ones left out). */
 async packet(user: User, mcId: string): Promise<FileResult> {
  await requireRead(this.db, user);
  await onboardingLimit(this.db, `mc-document-view:${user.id}`, 60, 900);
  const docs: { id: string; kind: string; mcId: string; expiresOn: string | null }[] = await this.db.query(`SELECT id, kind, "mcId", to_char("expiresOn", 'YYYY-MM-DD') AS "expiresOn"
   FROM mc_documents WHERE "mcId" = $1 AND "replacedAt" IS NULL`, [mcId]);
  const ordered = MC_DOCUMENT_KINDS.map(kind => docs.find(doc => doc.kind === kind)).filter((doc): doc is typeof docs[number] => !!doc);
  if (!ordered.length) throw new NotFoundException('This MC has no documents yet.');
  const packet = await PDFDocument.create();
  for (const doc of ordered) {
   const source = await PDFDocument.load(await this.storage.get(mcDocumentKey(doc)));
   for (const page of await packet.copyPages(source, source.getPageIndices())) packet.addPage(page);
  }
  const body = Buffer.from(await packet.save());
  const today = usDay('latest');
  await this.event(this.db.manager, user, mcId, null, 'PACKET_DOWNLOADED', { kinds: ordered.map(doc => doc.kind),
   missing: MC_DOCUMENT_KINDS.filter(kind => !docs.some(doc => doc.kind === kind)), expired: ordered.filter(doc => documentState(doc.kind, doc, today) === 'EXPIRED').map(doc => doc.kind) });
  return { body, type: 'application/pdf', filename: 'carrier-packet.pdf' };
 }

 private async event(q: Q, user: User, mcId: string, documentId: string | null, event: string, metadata: Record<string, unknown>) {
  await q.query(`INSERT INTO mc_document_events ("mcId", "documentId", event, "actorId", metadata) VALUES ($1, $2, $3, $4, $5)`, [mcId, documentId, event, user.id, metadata]);
 }
}
