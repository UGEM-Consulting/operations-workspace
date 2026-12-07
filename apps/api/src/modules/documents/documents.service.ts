import { randomUUID } from 'node:crypto';
import { BadRequestException, ConflictException, ForbiddenException, Injectable, NotFoundException, ServiceUnavailableException, UnauthorizedException } from '@nestjs/common';
import { Request } from 'express';
import { DataSource, EntityManager, IsNull } from 'typeorm';
import { canAccessAssignedApplication } from '../auth/policy';
import { ItOnboardingRequest } from '../it/it.entity';
import { approvedApplication } from '../it/it.service';
import { DispatcherApplication, type DocumentItem } from '../onboarding/entities';
import { OnboardingService } from '../onboarding/onboarding.service';
import { onboardingLimit } from '../onboarding/rate-limit';
import { CURRENT_LAYOUT, documentKey, photoKey, StorageService } from '../storage/storage.service';
import { Role, User, UserStatus } from '../users/user.entity';
import { executedDocument, inspectPdf } from './certificate';
import type { ClientContext } from './client-context';
import { ApplicantSignatureDto, LATIN_NAME, PhotoDto, PublishDocumentDto } from './documents.dto';
import { ApplicantPhoto, CompanyDocument, DOCUMENT_KINDS, DOCUMENT_RULES, DocumentSignature, DocumentView, PHOTO_KINDS, type PhotoKind } from './documents.entity';
import { checkedFields } from './fields';
import { assertSignatureEmbeds, decodeJpeg, decodePdf, decodeSignature, sha256 } from './images';
import { currentDocuments, photoFor } from './requirements';
import { applicantStatement, ESIGN_CONSENT } from './statements';
export interface FileResult {body:Buffer;type:'image/jpeg'|'application/pdf'|'video/mp4'|'video/quicktime';filename:string;}
const PHOTO_ITEMS: Record<PhotoKind,DocumentItem> = {SELFIE:'selfiePhoto',ID_SELFIE:'idPhoto'};
@Injectable()
export class DocumentsService {
 constructor(private readonly db: DataSource, private readonly storage: StorageService, private readonly onboarding: OnboardingService) {}
 private requireStorage() { if (!this.storage.enabled) throw new ServiceUnavailableException('Document storage is not configured.'); }
 private staff(user: User) { if (user.status !== UserStatus.ACTIVE || ![Role.SYSTEM_ADMIN,Role.DISPATCHER_MANAGER,Role.GENERAL_MANAGER].includes(user.role)) throw new ForbiddenException(); }
 private applicantId(req: Request) { if (!req.session?.applicantApplicationId) throw new UnauthorizedException('Please verify your access again.'); return req.session.applicantApplicationId; }

 // Company documents: published by managers and administrators, company-wide, immutable versions.
 async list(user: User) {
  this.staff(user);
  const rows = await this.db.getRepository(CompanyDocument).createQueryBuilder('d').innerJoin(User,'u','u.id = d.uploadedBy')
   .addSelect('u.firstName','firstName').addSelect('u.lastName','lastName').orderBy('d.kind').addOrderBy('d.version','DESC').getRawAndEntities();
  const versions = rows.entities.map((doc,index) => ({...doc,uploadedBy:{id:doc.uploadedBy,firstName:rows.raw[index].firstName as string,lastName:rows.raw[index].lastName as string}}));
  return { storageEnabled: this.storage.enabled, kinds: DOCUMENT_KINDS.map(kind => ({ kind, ...DOCUMENT_RULES[kind], versions: versions.filter(doc => doc.kind === kind) })) };
 }
 async publish(user: User, input: PublishDocumentDto) {
  this.staff(user); this.requireStorage();
  await onboardingLimit(this.db,'document-publish:'+user.id,10,3600);
  const file = decodePdf(input.file);
  const pageCount = await inspectPdf(file).catch(() => { throw new BadRequestException('The PDF could not be read. Upload an unencrypted PDF.'); });
  // The contact list is read with one button, so nobody fills anything in on it.
  const rules = DOCUMENT_RULES[input.kind], fields = checkedFields(input.fields,pageCount,{signature:rules.signature,typedName:rules.signature,countersign:rules.countersign,americanName:rules.signature});
  const id = randomUUID(), stored = {id,kind:input.kind,storageLayout:CURRENT_LAYOUT};
  await this.storage.put(documentKey(stored),file,'application/pdf');
  try {
   return await this.db.transaction(async em => {
    // Serialize publishers per kind so version numbers stay sequential.
    await em.query('SELECT pg_advisory_xact_lock(42002028, $1)',[DOCUMENT_KINDS.indexOf(input.kind)]);
    const [{next}] = await em.query('SELECT COALESCE(MAX(version),0)+1 AS next FROM company_documents WHERE kind = $1',[input.kind]);
    return em.getRepository(CompanyDocument).save({id,kind:input.kind,version:Number(next),title:input.title,sha256:sha256(file),byteSize:file.length,pageCount,uploadedBy:user.id,storageLayout:CURRENT_LAYOUT,fields});
   });
  } catch (error) { await this.storage.remove(documentKey(stored)); throw error; }
 }
 async companyFile(user: User, id: string): Promise<FileResult> {
  this.staff(user);
  const doc = await this.db.getRepository(CompanyDocument).findOneBy({id}); if (!doc) throw new NotFoundException();
  return { body: await this.storage.get(documentKey(doc)), type: 'application/pdf', filename: `${doc.kind.toLowerCase()}-v${doc.version}.pdf` };
 }

 // Applicant uploads and signatures. Every write locks the invitation, like draft saves and submissions.
 private async editableTransaction<T>(req: Request, item: DocumentItem, refused: string, work: (em: EntityManager, application: DispatcherApplication) => Promise<T>) {
  return this.db.transaction(async em => {
   const { application, invitation } = await this.onboarding.applicant(em,req,true);
   if (!(await this.onboarding.editable(em,application)).editableFields.includes(item)) throw new ConflictException(refused);
   const event = await work(em,application);
   return this.onboarding.view(em,application,invitation,event as string);
  });
 }
 async uploadPhoto(req: Request, kind: PhotoKind, input: PhotoDto) {
  const applicationId = this.applicantId(req); this.requireStorage();
  await onboardingLimit(this.db,'photo:'+applicationId,20,900);
  // Re-encoded without metadata on the server. Nothing reaches storage before the session, record and open status are
  // checked; the full per-item editability check runs once, under the lock below, and a refusal removes the object.
  const body = decodeJpeg(input.image), id = randomUUID(), stored = {id,applicationId,kind,storageLayout:CURRENT_LAYOUT};
  const { application } = await this.onboarding.applicant(this.db.manager,req);
  if (!['INVITED','DRAFT','CHANGES_REQUESTED'].includes(application.status)) throw new ConflictException('Photos cannot be changed now.');
  await this.storage.put(photoKey(stored),body,'image/jpeg');
  const discard: ApplicantPhoto[] = [];
  try {
   const view = await this.editableTransaction(req,PHOTO_ITEMS[kind],'Photos cannot be changed now.',async (em,application) => {
    const previous = await em.getRepository(ApplicantPhoto).findOneBy({applicationId,kind,replacedAt:IsNull()});
    if (previous) {
     await em.getRepository(ApplicantPhoto).update(previous.id,{replacedAt:new Date()});
     // Keep photos staff may have reviewed (created before the last submission); discard unsent replacements.
     if (!application.submittedAt || previous.createdAt > application.submittedAt) discard.push(previous);
    }
    // createdAt comes from the API clock, like submittedAt, so "created at or before submission" compares one clock.
    await em.getRepository(ApplicantPhoto).insert({id,applicationId,kind,sha256:sha256(body),byteSize:body.length,createdAt:new Date(),storageLayout:CURRENT_LAYOUT});
    return 'PHOTO_UPLOADED';
   });
   for (const old of discard) await this.storage.remove(photoKey(old));
   return view;
  } catch (error) { await this.storage.remove(photoKey(stored)); throw error; }
 }
 async applicantPhoto(req: Request, kind: PhotoKind): Promise<FileResult> {
  const { application } = await this.onboarding.applicant(this.db.manager,req);
  const photo = await photoFor(this.db.manager,application.id,kind); if (!photo) throw new NotFoundException();
  return { body: await this.storage.get(photoKey(photo)), type: 'image/jpeg', filename: `${kind.toLowerCase()}.jpg` };
 }
 /** The applicant may open current documents and anything they signed. Fetching the file records nothing. */
 async applicantDocument(req: Request, documentId: string): Promise<FileResult> {
  const { application } = await this.onboarding.applicant(this.db.manager,req);
  const doc = await this.db.getRepository(CompanyDocument).findOneBy({id:documentId});
  const allowed = doc && ((await currentDocuments(this.db.manager)).some(current => current.id === doc.id)
   || await this.db.getRepository(DocumentSignature).existsBy({applicationId:application.id,documentId,signerRole:'APPLICANT'}));
  if (!doc || !allowed) throw new NotFoundException();
  return { body: await this.storage.get(documentKey(doc)), type: 'application/pdf', filename: `${doc.kind.toLowerCase()}-v${doc.version}.pdf` };
 }
 /**
  * Signing evidence: an explicit mutation sent when the applicant opens the full current document from the signing
  * page (not any file fetch). Only the first time is kept.
  */
 async recordView(req: Request, documentId: string) {
  const { application } = await this.onboarding.applicant(this.db.manager,req);
  await onboardingLimit(this.db,'document-view:'+application.id,60,900);
  if (!(await currentDocuments(this.db.manager)).some(current => current.id === documentId)) throw new NotFoundException();
  await this.db.getRepository(DocumentView).createQueryBuilder().insert().values({applicationId:application.id,documentId}).orIgnore().execute();
  const view = await this.db.getRepository(DocumentView).findOneByOrFail({applicationId:application.id,documentId});
  return { documentId, firstViewedAt: view.firstViewedAt };
 }
 async sign(req: Request, documentId: string, input: ApplicantSignatureDto, client: ClientContext) {
  const applicationId = this.applicantId(req); this.requireStorage();
  await onboardingLimit(this.db,'sign:'+applicationId,20,900);
  const image = input.signature ? decodeSignature(input.signature) : null;
  if (image) await assertSignatureEmbeds(image);
  return this.editableTransaction(req,'documents','Documents cannot be signed now.',async (em,application) => {
   const doc = (await currentDocuments(em)).find(current => current.id === documentId);
   if (!doc) throw new ConflictException('A newer version of this document was published. Reload and review it before signing.');
   // Taken from the application here, never from the request, and kept on the signature: a blank on a signed copy can't be fixed afterward.
   const answers = application.fields as Record<string,string|undefined>, american = `${answers.preferredAmericanFirstName?.trim() ?? ''} ${answers.preferredAmericanLastName?.trim() ?? ''}`.trim();
   const showsAmerican = (doc.fields ?? []).some(field => field.kind === 'AMERICAN_NAME');
   if (showsAmerican && (!answers.preferredAmericanFirstName?.trim() || !answers.preferredAmericanLastName?.trim())) throw new BadRequestException('Add your American name in Personal information first.');
   if (showsAmerican && !LATIN_NAME.test(american)) throw new BadRequestException('Your American name needs Latin letters. Correct it in Personal information first.');
   if (DOCUMENT_RULES[doc.kind].signature && !image) throw new BadRequestException('Draw your signature.');
   if (!(await em.getRepository(DocumentView).existsBy({applicationId,documentId}))) throw new BadRequestException('Open and read the full document before signing. If you already opened it, reload this page and open it again.');
   if (await em.getRepository(DocumentSignature).existsBy({applicationId,documentId,signerRole:'APPLICANT'})) throw new ConflictException('You have already signed this document.');
   await em.getRepository(DocumentSignature).insert({applicationId,documentId,signerRole:'APPLICANT',signerUserId:null,typedName:input.typedName,signerAmericanName:showsAmerican ? american : null,
    signatureImage:DOCUMENT_RULES[doc.kind].signature ? image : null,signatureMethod:DOCUMENT_RULES[doc.kind].signature ? input.signatureMethod ?? 'DRAWN' : null,consent:ESIGN_CONSENT,...applicantStatement(doc),documentSha256:doc.sha256,...client});
   return DOCUMENT_RULES[doc.kind].signature ? 'DOCUMENT_SIGNED' : 'DOCUMENT_ACKNOWLEDGED';
  });
 }
 /** Reading a document nobody signs: one button, with no name, consent or signature. The time is still recorded. */
 async acknowledge(req: Request, documentId: string, client: ClientContext) {
  const applicationId = this.applicantId(req); this.requireStorage();
  await onboardingLimit(this.db,'sign:'+applicationId,20,900);
  return this.editableTransaction(req,'documents','Documents cannot be signed now.',async (em,application) => {
   const doc = (await currentDocuments(em)).find(current => current.id === documentId);
   if (!doc) throw new ConflictException('A newer version of this document was published. Reload and review it first.');
   if (DOCUMENT_RULES[doc.kind].signature) throw new BadRequestException('This document needs your signature.');
   if (!(await em.getRepository(DocumentView).existsBy({applicationId,documentId}))) throw new BadRequestException('Open and read the document first. If you already opened it, reload this page and open it again.');
   if (await em.getRepository(DocumentSignature).existsBy({applicationId,documentId,signerRole:'APPLICANT'})) throw new ConflictException('You have already read this document.');
   // This row is permanent and its certificate prints Latin letters only. Answers may be unsaved or in another alphabet; then the name they last signed with is theirs.
   const fields = application.fields as Record<string,string|undefined>, answered = `${fields.firstName ?? ''} ${fields.lastName ?? ''}`.trim();
   const signed = LATIN_NAME.test(answered) ? null : await em.getRepository(DocumentSignature).findOne({where:{applicationId,signerRole:'APPLICANT'},order:{signedAt:'DESC'}});
   const typedName = (signed ? signed.typedName : answered).slice(0,200);
   if (!LATIN_NAME.test(typedName)) throw new BadRequestException('Save your first and last name in Latin letters, or sign your other documents first.');
   await em.getRepository(DocumentSignature).insert({applicationId,documentId,signerRole:'APPLICANT',signerUserId:null,typedName,signatureImage:null,signatureMethod:null,consent:null,...applicantStatement(doc),documentSha256:doc.sha256,...client});
   return 'DOCUMENT_ACKNOWLEDGED';
  });
 }
 async applicantSignedCopy(req: Request, documentId: string) {
  const { application } = await this.onboarding.applicant(this.db.manager,req);
  // Generating a copy decodes PDFs and images; bound it like other applicant actions.
  await onboardingLimit(this.db,'signed-copy:'+application.id,30,900);
  return this.signedCopy(this.db.manager,application.id,documentId,'applicant');
 }

 // Staff access: the responsible manager or an administrator, only for submitted applications.
 private async staffApplication(user: User, id: string) {
  this.staff(user);
  const application = await this.db.getRepository(DispatcherApplication).findOneBy({id});
  if (!application || !canAccessAssignedApplication(user,application) || !application.submittedAt) throw new NotFoundException();
  return application;
 }
 async staffPhoto(user: User, id: string, kind: PhotoKind): Promise<FileResult> {
  const application = await this.staffApplication(user,id);
  const photo = await photoFor(this.db.manager,application.id,kind,application.submittedAt); if (!photo) throw new NotFoundException();
  return { body: await this.storage.get(photoKey(photo)), type: 'image/jpeg', filename: `${kind.toLowerCase()}.jpg` };
 }
 async staffSignedCopy(user: User, id: string, documentId: string) {
  const application = await this.staffApplication(user,id);
  await onboardingLimit(this.db,'signed-copy:'+user.id,60,900);
  return this.signedCopy(this.db.manager,application.id,documentId,'staff');
 }
 // A dispatch member's approved application. Every dispatch manager and administrator may read the dispatcher's
 // record (agreed 2026-10-29); the role check is the controller's @Roles.
 private async memberApplication(memberId: string) {
  const [row] = await this.db.query(`SELECT a.id FROM dispatch_members d JOIN dispatcher_applications a ON a.id = d."applicationId" WHERE d.id = $1 AND a.status = 'APPROVED'`, [memberId]);
  if (!row) throw new NotFoundException();
  return this.db.getRepository(DispatcherApplication).findOneByOrFail({ id: row.id });
 }
 /** The dispatcher's photos as of the last submission. The ID selfie keeps its rule: responsible manager or administrator. */
 async memberPhoto(user: User, memberId: string, kind: PhotoKind): Promise<FileResult> {
  const application = await this.memberApplication(memberId);
  if (kind === 'ID_SELFIE' && !canAccessAssignedApplication(user,application)) throw new NotFoundException();
  const photo = await photoFor(this.db.manager,application.id,kind,application.submittedAt); if (!photo) throw new NotFoundException();
  return { body: await this.storage.get(photoKey(photo)), type: 'image/jpeg', filename: `${kind.toLowerCase()}.jpg` };
 }
 async memberSignedCopy(user: User, memberId: string, documentId: string, audience: 'applicant'|'staff' = 'staff') {
  const application = await this.memberApplication(memberId);
  await onboardingLimit(this.db,'signed-copy:'+user.id,60,900);
  return this.signedCopy(this.db.manager,application.id,documentId,audience);
 }
 /** IT sees only the profile photo (plain selfie) of an approved request, never the ID selfie. */
 async itPhoto(user: User, requestId: string): Promise<FileResult> {
  // The GM reads IT checklists too (section 51).
  if (user.status !== UserStatus.ACTIVE || ![Role.SYSTEM_ADMIN,Role.IT_SPECIALIST,Role.GENERAL_MANAGER].includes(user.role)) throw new ForbiddenException();
  const request = await this.db.getRepository(ItOnboardingRequest).findOneBy({id:requestId}); if (!request) throw new NotFoundException();
  // The same approval relationship as every other IT access: the request's APPROVE review for this application.
  const application = await approvedApplication(this.db.manager,request);
  if (!application) throw new NotFoundException();
  const photo = await photoFor(this.db.manager,application.id,'SELFIE',application.submittedAt);
  if (!photo) throw new NotFoundException();
  return { body: await this.storage.get(photoKey(photo)), type: 'image/jpeg', filename: 'profile-photo.jpg' };
 }
 /** The executed copy: the exact signed version plus a certificate page, generated from immutable records. Also saved by SignedCopyArchive. */
 async signedCopy(em: EntityManager, applicationId: string, documentId: string, audience: 'applicant'|'staff'): Promise<FileResult> {
  const doc = await em.getRepository(CompanyDocument).findOneBy({id:documentId});
  const signatures = await em.getRepository(DocumentSignature).createQueryBuilder('s').addSelect('s.signatureImage')
   .where('s.applicationId = :applicationId AND s.documentId = :documentId',{applicationId,documentId}).orderBy('s.signedAt','ASC').getMany();
  if (!doc || !signatures.some(signature => signature.signerRole === 'APPLICANT')) throw new NotFoundException();
  const view = await em.getRepository(DocumentView).findOneBy({applicationId,documentId});
  const body = await executedDocument(await this.storage.get(documentKey(doc)),doc,applicationId,signatures.map(signature => ({...signature,
   firstViewedAt:signature.signerRole === 'APPLICANT' ? view?.firstViewedAt ?? null : null})),audience);
  return { body, type: 'application/pdf', filename: `${doc.kind.toLowerCase()}-v${doc.version}-signed.pdf` };
 }
}
export const photoKindParam = (value: string): PhotoKind => {
 const kind = ({selfie:'SELFIE','id-selfie':'ID_SELFIE'} as Record<string,PhotoKind>)[value];
 if (!kind || !PHOTO_KINDS.includes(kind)) throw new NotFoundException();
 return kind;
};
