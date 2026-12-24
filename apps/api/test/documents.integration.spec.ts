import { createHash, randomBytes, randomUUID } from 'node:crypto';
import { existsSync, mkdtempSync, readdirSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { deflateSync } from 'node:zlib';
import { INestApplication } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { Test } from '@nestjs/testing';
import { TypeOrmModule } from '@nestjs/typeorm';
import { degrees, PDFDocument } from 'pdf-lib';
import request from 'supertest';
import { DataSource } from 'typeorm';
import { validateEnvironment } from '../src/config/environment';
import { configureApp } from '../src/common/configure-app';
import { databaseOptions } from '../src/database/options';
import { issueDemoCode } from '../src/database/demo-verification';
import { AuthModule } from '../src/modules/auth/auth.module';
import { hashPassword } from '../src/modules/auth/password';
import { installSessions } from '../src/modules/auth/session';
import { DocumentsModule } from '../src/modules/documents/documents.module';
import { ApplicantSignedCopies } from '../src/modules/documents/signed-copies';
import { ItModule } from '../src/modules/it/it.module';
import { OnboardingModule } from '../src/modules/onboarding/onboarding.module';
import {completeMfa,enrolForTest,totpCode} from './mfa-helpers';
import { jpeg, pdfText, png, pngChunk, pngHeader, PNG_SIGNATURE } from './documents.fixtures';
import { SignatureMethod1792750000000 } from '../src/database/migrations/1792750000000-SignatureMethod';
import { SavedStaffSignatures1792780000000 } from '../src/database/migrations/1792780000000-SavedStaffSignatures';
import { cleanJpeg } from '../src/modules/documents/images';
import { DocumentFields1792970000000 } from '../src/database/migrations/1792970000000-DocumentFields';
import { DocumentAmericanName1792990000000 } from '../src/database/migrations/1792990000000-DocumentAmericanName';
import { checkedFields, fieldText, fillFields, type DocumentField } from '../src/modules/documents/fields';
import { Role, User, UserStatus } from '../src/modules/users/user.entity';
import { newestMigration, undoTo } from './migrations';
import { clearTables } from './clear-tables';
const integration=process.env.TEST_DATABASE_URL?describe:describe.skip;
// Fictional test files: a real PDF, structurally valid JPEG photos (with fictional EXIF to strip) and PNG signatures.
async function pdf(pages=2){const doc=await PDFDocument.create();for(let i=0;i<pages;i++)doc.addPage([612,792]).drawText(`Fictional test document page ${i+1}`,{x:72,y:700});return Buffer.from(await doc.save());}
const signature=()=>`data:image/png;base64,${png(600,180).toString('base64')}`;
const binary=(res:request.Response,callback:(error:Error|null,body:Buffer)=>void)=>{const chunks:Buffer[]=[];res.on('data',(chunk:Buffer)=>chunks.push(chunk));res.on('end',()=>callback(null,Buffer.concat(chunks)));};
const sha=(body:Buffer)=>createHash('sha256').update(body).digest('hex');
integration('Onboarding photos, documents and e-signatures (disposable PostgreSQL)',()=>{
 let app:INestApplication,db:DataSource,closeSessions:()=>Promise<void>;
 const storage=mkdtempSync(join(tmpdir(),'operations-documents-'));
 // An applicant's photos: applicants/<application>/(selfie|id-selfie)/<photo>.jpg.
 const photoFiles=(id:string)=>existsSync(join(storage,'applicants',id))?readdirSync(join(storage,'applicants',id),{recursive:true}).map(String).filter(name=>name.endsWith('.jpg')):[];
 const password=randomBytes(24).toString('base64url');
 const env=validateEnvironment({NODE_ENV:'test',DATABASE_URL:process.env.TEST_DATABASE_URL??'postgresql://localhost/operations_m2_test',CORS_ORIGINS:'http://localhost:3000',WEB_ORIGIN:'http://localhost:3000',SESSION_SECRET:randomBytes(32).toString('hex'),BFF_SHARED_SECRET:randomBytes(32).toString('hex'),STORAGE_DRIVER:'local',STORAGE_LOCAL_DIR:storage,MFA_ENCRYPTION_KEY:randomBytes(32).toString('base64')});
 const headers={'x-workspace-key':env.BFF_SHARED_SECRET,origin:env.WEB_ORIGIN,'x-csrf-protection':'1'};
 const latestMigration=async()=>(await db.query('SELECT name FROM migrations ORDER BY id DESC LIMIT 1'))[0].name as string;
 type Agent=ReturnType<typeof request.agent>;
 let manager:Agent,other:Agent,admin:Agent,itAgent:Agent;
 // Each applicant is a different person: the already-here check refuses an email of someone here and asks about a shared phone.
 let applicants=0;
 const answers={firstName:'Fictional',lastName:'Applicant',personalPhoneNumber:'+1 202 555 0123',preferredAmericanFirstName:'Alex',preferredAmericanLastName:'Demo',mcName:'Not listed',teamLead:'Not listed',jobTitle:'Dispatcher'};
 async function applicant(){
  applicants+=1;const email=`fictional.signer${applicants}@example.test`;answers.personalPhoneNumber=`+1 202 555 01${String(applicants).padStart(2,'0')}`;
  const created=await manager.post('/api/onboarding/invitations').set(headers).send({email}).expect(201);
  const agent=request.agent(app.getHttpServer());
  const begin=await agent.post('/api/applicant/begin').set(headers).send({email,token:created.body.url.split('#').pop()}).expect(201);
  const verified=await agent.post('/api/applicant/verify').set(headers).send({challengeId:begin.body.challengeId,code:await issueDemoCode(db,begin.body.challengeId,'test')}).expect(201);
  await agent.patch('/api/applicant/draft').set(headers).send({version:0,...answers}).expect(200);
  return {agent,id:verified.body.applicationId as string};
 }
 async function publishAll(){
  const files={NDA:await pdf(3),SOP:await pdf(2),CONTACT_LIST:await pdf(1)};
  for(const [kind,file] of Object.entries(files))await manager.post('/api/documents').set(headers).send({kind,title:`Fictional ${kind}`,file:file.toString('base64')}).expect(201);
  return files;
 }
 async function completeDocuments(agent:Agent){
  await agent.post('/api/applicant/photos/selfie').set(headers).send({image:jpeg().toString('base64')}).expect(201);
  let view=(await agent.post('/api/applicant/photos/id-selfie').set(headers).send({image:jpeg().toString('base64')}).expect(201)).body;
  for(const doc of view.documents.items){
   await agent.post(`/api/applicant/documents/${doc.id}/view`).set(headers).send({}).expect(201);
   view=(await agent.post(`/api/applicant/documents/${doc.id}/sign`).set({...headers,'x-client-ip':'203.0.113.7','x-client-user-agent':'Fictional Browser 1.0'})
    .send({typedName:'Fictional Applicant',consent:true,agreed:true,...(doc.requiresSignature?{signature:signature()}:{})}).expect(201)).body;
  }
  return view;
 }
 beforeAll(async()=>{
  if(!new URL(env.DATABASE_URL).pathname.endsWith('_test'))throw new Error('Dedicated _test database required');
  db=await new DataSource(databaseOptions(env)).initialize();await db.runMigrations();
  await clearTables(db, 'TRUNCATE company_documents,users,staff_sessions,applicant_sessions,login_attempts CASCADE');
  const hash=await hashPassword(password);
  for(const [index,role] of [Role.DISPATCHER_MANAGER,Role.DISPATCHER_MANAGER,Role.SYSTEM_ADMIN,Role.IT_SPECIALIST].entries())await db.getRepository(User).save({firstName:'Fictional',lastName:'Staff',email:`staff${index}@example.test`,role,status:UserStatus.ACTIVE,passwordHash:hash});
  const module=await Test.createTestingModule({imports:[ConfigModule.forRoot({isGlobal:true,ignoreEnvFile:true,load:[()=>env]}),TypeOrmModule.forRoot(databaseOptions(env)),AuthModule,OnboardingModule,ItModule,DocumentsModule]}).compile();
  app=module.createNestApplication();closeSessions=installSessions(app,env);configureApp(app,env.CORS_ORIGINS);await app.init();
  // Tests run the signed-copy job themselves.
  app.get(ApplicantSignedCopies).archive.stop();
  const adminUser=await db.getRepository(User).findOneByOrFail({email:'staff2@example.test'});const adminSecret=await enrolForTest(db,env.MFA_ENCRYPTION_KEY!,adminUser.id);
  const agents=[];for(let i=0;i<4;i++){const agent=request.agent(app.getHttpServer());const signedIn=await agent.post('/api/auth/login').set(headers).send({email:`staff${i}@example.test`,password}).expect(200);if(signedIn.body.mfa)expect((await completeMfa(agent,headers,db,adminUser.id,adminSecret)).status).toBe(200);agents.push(agent);}[manager,other,admin,itAgent]=agents;
 },30000);
 beforeEach(async()=>{await clearTables(db, 'TRUNCATE company_documents,invitations,applicant_sessions,login_attempts CASCADE');});
 afterAll(async()=>{
  if(db?.isInitialized){await clearTables(db, 'TRUNCATE company_documents,invitations CASCADE');await db.destroy();}
  if(closeSessions)await closeSessions();if(app)await app.close();rmSync(storage,{recursive:true,force:true});
 });
 it('lets managers and administrators publish immutable, versioned PDFs and refuses IT and invalid files',async()=>{
  const file=await pdf(2);
  await itAgent.post('/api/documents').set(headers).send({kind:'NDA',title:'NDA',file:file.toString('base64')}).expect(403);
  await manager.post('/api/documents').set(headers).send({kind:'NDA',title:'NDA',file:Buffer.from('not a pdf').toString('base64')}).expect(400);
  await manager.post('/api/documents').set(headers).send({kind:'NDA',title:'NDA',file:Buffer.from('%PDF-1.7 broken').toString('base64')}).expect(400);
  await manager.post('/api/documents').set(headers).send({kind:'OTHER',title:'NDA',file:file.toString('base64')}).expect(400);
  const first=await manager.post('/api/documents').set(headers).send({kind:'NDA',title:'Fictional NDA',file:file.toString('base64')}).expect(201);
  const second=await admin.post('/api/documents').set(headers).send({kind:'NDA',title:'Fictional NDA',file:(await pdf(3)).toString('base64')}).expect(201);
  expect([first.body.version,second.body.version,first.body.pageCount,first.body.sha256]).toEqual([1,2,2,sha(file)]);
  const list=await other.get('/api/documents').set(headers).expect(200);
  expect(list.body.kinds.find((kind:{kind:string})=>kind.kind==='NDA').versions.map((version:{version:number})=>version.version)).toEqual([2,1]);
  const download=await other.get(`/api/documents/${first.body.id}/file`).set(headers).buffer(true).parse(binary).expect(200);
  expect(download.headers['content-type']).toBe('application/pdf');expect(download.headers['cache-control']).toContain('no-store');expect(sha(download.body)).toBe(sha(file));
  await expect(db.query(`UPDATE company_documents SET title='Changed' WHERE id=$1`,[first.body.id])).rejects.toThrow('append-only');
  await expect(db.query(`DELETE FROM company_documents WHERE id=$1`,[first.body.id])).rejects.toThrow('append-only');
 });
 it('requires both photos and every published document before submission, records signing evidence and keeps signatures append-only',async()=>{
  await publishAll();
  const {agent,id}=await applicant();
  let view=(await agent.get('/api/applicant/application').set(headers).expect(200)).body;
  expect(view.documents).toMatchObject({required:true,missing:['selfiePhoto','idPhoto','documents']});
  expect(view.documents.items.map((doc:{kind:string;requiresSignature:boolean})=>[doc.kind,doc.requiresSignature])).toEqual([['NDA',true],['SOP',true],['CONTACT_LIST',false]]);
  await agent.post('/api/applicant/submit').set(headers).send({version:1,...answers,accurate:true}).expect(400);
  await agent.post('/api/applicant/photos/selfie').set(headers).send({image:Buffer.from('not a photo').toString('base64')}).expect(400);
  await agent.post('/api/applicant/photos/passport').set(headers).send({image:jpeg().toString('base64')}).expect(404);
  await request(app.getHttpServer()).post('/api/applicant/photos/selfie').set(headers).send({image:jpeg().toString('base64')}).expect(401);
  // Replacing a draft photo discards the earlier file.
  await agent.post('/api/applicant/photos/selfie').set(headers).send({image:jpeg().toString('base64')}).expect(201);
  const replacement=jpeg();await agent.post('/api/applicant/photos/selfie').set(headers).send({image:replacement.toString('base64')}).expect(201);
  expect(photoFiles(id)).toHaveLength(1);
  expect(sha((await agent.get('/api/applicant/photos/selfie').set(headers).expect(200)).body)).toBe(sha(cleanJpeg(replacement)));
  const nda=view.documents.items[0];
  await agent.post(`/api/applicant/documents/${nda.id}/sign`).set(headers).send({typedName:'Fictional Applicant',consent:true,agreed:true,signature:signature()}).expect(400);
  // Fetching the file is not signing evidence; only the explicit view request from the signing page is.
  await agent.get(`/api/applicant/documents/${nda.id}/file`).set(headers).buffer(true).parse(binary).expect(200);
  await agent.post(`/api/applicant/documents/${nda.id}/sign`).set(headers).send({typedName:'Fictional Applicant',consent:true,agreed:true,signature:signature()}).expect(400);
  expect((await db.query('SELECT count(*)::integer AS n FROM document_views'))[0].n).toBe(0);
  await request(app.getHttpServer()).post(`/api/applicant/documents/${nda.id}/view`).set(headers).send({}).expect(401);
  await agent.post(`/api/applicant/documents/${randomUUID()}/view`).set(headers).send({}).expect(404);
  await agent.post(`/api/applicant/documents/${nda.id}/view`).set({...headers,'x-csrf-protection':'0'}).send({}).expect(403);
  const firstView=(await agent.post(`/api/applicant/documents/${nda.id}/view`).set(headers).send({}).expect(201)).body.firstViewedAt;
  expect((await agent.post(`/api/applicant/documents/${nda.id}/view`).set(headers).send({}).expect(201)).body.firstViewedAt).toBe(firstView);
  await agent.post(`/api/applicant/documents/${nda.id}/sign`).set(headers).send({typedName:'Fictional Applicant',consent:true,agreed:true}).expect(400);
  // A tiny PNG declaring a huge bitmap is refused before anything is stored.
  const bomb=Buffer.concat([PNG_SIGNATURE,pngHeader(16000,16000),pngChunk('IDAT',deflateSync(Buffer.alloc(100000))),pngChunk('IEND',Buffer.alloc(0))]);
  await agent.post(`/api/applicant/documents/${nda.id}/sign`).set(headers).send({typedName:'Fictional Applicant',consent:true,agreed:true,signature:`data:image/png;base64,${bomb.toString('base64')}`}).expect(400);
  await agent.post(`/api/applicant/documents/${nda.id}/sign`).set(headers).send({typedName:'Fictional Applicant',consent:true,agreed:true,signature:signature(),signatureMethod:'STAMPED'}).expect(400);
  await agent.post(`/api/applicant/documents/${nda.id}/sign`).set(headers).send({typedName:'Фиктивный',consent:true,agreed:true,signature:signature()}).expect(400);
  await agent.post(`/api/applicant/documents/${nda.id}/sign`).set(headers).send({typedName:'Fictional Applicant',consent:false,agreed:true,signature:signature()}).expect(400);
  view=await completeDocuments(agent);
  expect(view.documents.missing).toEqual([]);
  await agent.post(`/api/applicant/documents/${nda.id}/sign`).set(headers).send({typedName:'Fictional Applicant',consent:true,agreed:true,signature:signature()}).expect(409);
  const [evidence]=await db.query(`SELECT "ipAddress","userAgent",consent,statement,"documentSha256","signatureMethod","signatureImage" IS NOT NULL AS drawn FROM document_signatures WHERE "documentId"=$1`,[nda.id]);
  expect(evidence).toMatchObject({ipAddress:'203.0.113.7',userAgent:'Fictional Browser 1.0',drawn:true,signatureMethod:'DRAWN'});
  expect(evidence.statement).toContain('version 1');expect(evidence.consent).toContain('electronically');
  const [contact]=await db.query(`SELECT "signatureImage","signatureMethod" FROM document_signatures WHERE "documentId"=$1`,[view.documents.items[2].id]);expect(contact).toEqual({signatureImage:null,signatureMethod:null});
  await expect(db.query(`UPDATE document_signatures SET "typedName"='Someone Else'`)).rejects.toThrow('append-only');
  await expect(db.query(`DELETE FROM document_signatures`)).rejects.toThrow('append-only');
  const submitted=await agent.post('/api/applicant/submit').set(headers).send({version:1,...answers,accurate:true}).expect(201);
  expect(submitted.body.application.status).toBe('SUBMITTED');
  // Submitted applications are no longer open for photo changes or signatures.
  await agent.post('/api/applicant/photos/selfie').set(headers).send({image:jpeg().toString('base64')}).expect(409);
  const copy=await agent.get(`/api/applicant/documents/${nda.id}/signed`).set(headers).buffer(true).parse(binary).expect(200);
  expect((await PDFDocument.load(copy.body)).getPageCount()).toBe(4);
 });
 it('shows photos only to the responsible manager or an administrator, requires the NDA countersignature at approval and gives IT only the profile photo',async()=>{
  await publishAll();
  const {agent,id}=await applicant();await completeDocuments(agent);
  await agent.post('/api/applicant/submit').set(headers).send({version:1,...answers,accurate:true}).expect(201);
  let detail=(await manager.get(`/api/onboarding/applications/${id}`).set(headers).expect(200)).body;
  expect(detail.documents.photos).toEqual({selfie:true,idSelfie:true});expect(detail.requiredFields).toEqual([]);
  expect(detail.documents.countersign).toMatchObject({title:'Fictional NDA',version:1});
  expect(detail.documents.items.every((doc:{applicant:unknown})=>doc.applicant)).toBe(true);
  await manager.get(`/api/onboarding/applications/${id}/photos/id-selfie`).set(headers).expect(200);
  await admin.get(`/api/onboarding/applications/${id}/photos/id-selfie`).set(headers).expect(200);
  await other.get(`/api/onboarding/applications/${id}/photos/id-selfie`).set(headers).expect(404);
  await itAgent.get(`/api/onboarding/applications/${id}/photos/id-selfie`).set(headers).expect(403);
  // Signed copies are saved into the applicant's own folder once complete: the SOP and contact list now, the NDA only
  // after the manager countersigns at approval.
  const archive=app.get(ApplicantSignedCopies).archive,signed=(name:string)=>existsSync(join(storage,'applicants',id,'signed',`${name}.pdf`));
  expect(await archive.run()).toBe(2);
  expect(['nda-v1','sop-v1','contact-list-v1'].map(signed)).toEqual([false,true,true]);
  const approve={version:2,decisionType:'APPROVE',confirmed:true,employmentConfirmed:true,employment:{mcName:'Northwind Freight',teamLead:'Independent',jobTitle:'Dispatcher'}};
  await manager.post(`/api/onboarding/applications/${id}/reviews`).set(headers).send(approve).expect(400);
  await manager.post(`/api/onboarding/applications/${id}/reviews`).set(headers).send({...approve,decisionType:'REJECT',reason:'Fictional',countersignature:{typedName:'Fictional Manager',signature:signature(),agreed:true}}).expect(400);
  await manager.post(`/api/onboarding/applications/${id}/reviews`).set({...headers,'x-client-ip':'198.51.100.4'}).send({...approve,countersignature:{typedName:'Fictional Manager',signature:signature(),agreed:true}}).expect(201);
  detail=(await manager.get(`/api/onboarding/applications/${id}`).set(headers).expect(200)).body;
  const nda=detail.documents.items.find((doc:{kind:string})=>doc.kind==='NDA');
  expect(nda.company).toMatchObject({typedName:'Fictional Manager'});expect(detail.documents.countersign).toBeNull();
  const [company]=await db.query(`SELECT "ipAddress",statement FROM document_signatures WHERE "signerRole"='COMPANY'`);
  expect(company.ipAddress).toBe('198.51.100.4');expect(company.statement).toContain('signed by Fictional Applicant');
  const copy=await manager.get(`/api/onboarding/applications/${id}/documents/${nda.applicant.documentId}/signed`).set(headers).buffer(true).parse(binary).expect(200);
  expect((await PDFDocument.load(copy.body)).getPageCount()).toBe(4);
  expect(await archive.run()).toBe(1);
  const saved=readFileSync(join(storage,'applicants',id,'signed','nda-v1.pdf'));
  expect((await PDFDocument.load(saved)).getPageCount()).toBe(4);
  expect(await db.query(`SELECT "storageKey",sha256 FROM signed_copies WHERE "applicationId"=$1 AND "companyDocumentId"=$2`,[id,nda.applicant.documentId])).toEqual([{storageKey:`applicants/${id}/signed/nda-v1.pdf`,sha256:sha(saved)}]);
  expect(await archive.run()).toBe(0);
  // Every file sits in the applicant's folder; the blank NDA, SOP and contact list under company-documents/onboarding/.
  expect(readdirSync(join(storage,'applicants',id))).toEqual(expect.arrayContaining(['selfie','id-selfie','signed']));
  expect(readdirSync(join(storage,'company-documents','onboarding')).sort()).toEqual(['contact-list','nda','sop']);
  const queue=await itAgent.get('/api/it/onboarding').set(headers).expect(200),requestId=queue.body.items[0].id;
  expect((await itAgent.get(`/api/it/onboarding/${requestId}`).set(headers).expect(200)).body.request.profilePhoto).toBe(true);
  const photo=await itAgent.get(`/api/it/onboarding/${requestId}/photo`).set(headers).expect(200);
  expect(photo.headers['content-type']).toBe('image/jpeg');
  await manager.get(`/api/it/onboarding/${requestId}/photo`).set(headers).expect(403);
  // The IT route never exposes the ID selfie, and documents are not readable through IT routes.
  expect(sha(photo.body)).toBe(sha((await manager.get(`/api/onboarding/applications/${id}/photos/selfie`).set(headers).expect(200)).body));
 });
 it('lets managers request a new photo while staff keep seeing the submitted one until resubmission',async()=>{
  await publishAll();
  const {agent,id}=await applicant();await completeDocuments(agent);
  await agent.post('/api/applicant/submit').set(headers).send({version:1,...answers,accurate:true}).expect(201);
  const reviewed=sha((await manager.get(`/api/onboarding/applications/${id}/photos/selfie`).set(headers).expect(200)).body);
  await manager.post(`/api/onboarding/applications/${id}/reviews`).set(headers).send({version:2,decisionType:'REQUEST_CHANGES',reason:'Please retake the selfie in better light.',requestedFields:['selfiePhoto']}).expect(201);
  const view=(await agent.get('/api/applicant/application').set(headers).expect(200)).body;
  expect(view.editableFields).toEqual(['selfiePhoto']);
  await agent.post('/api/applicant/photos/id-selfie').set(headers).send({image:jpeg().toString('base64')}).expect(409);
  const retaken=jpeg();await agent.post('/api/applicant/photos/selfie').set(headers).send({image:retaken.toString('base64')}).expect(201);
  expect(sha((await manager.get(`/api/onboarding/applications/${id}/photos/selfie`).set(headers).expect(200)).body)).toBe(reviewed);
  await agent.post('/api/applicant/submit').set(headers).send({version:3,accurate:true,...answers}).expect(201);
  expect(sha((await manager.get(`/api/onboarding/applications/${id}/photos/selfie`).set(headers).expect(200)).body)).toBe(sha(cleanJpeg(retaken)));
  // The reviewed photo is kept as evidence of what was reviewed; only unsent replacements are discarded.
  expect(photoFiles(id)).toHaveLength(3);
 });
 it('refuses to roll back the documents migration while documents or photos exist',async()=>{
  await publishAll();
  // Newer migrations go first, each after removing the records its rollback refuses to discard.
  const cleanup:Record<string,string>={DriverDocuments1792880000000:`TRUNCATE drivers CASCADE; TRUNCATE driver_sessions, driver_challenges`,DriverApplications1792870000000:`TRUNCATE drivers CASCADE; TRUNCATE driver_sessions, driver_challenges`,SafetyDrivers1792860000000:`TRUNCATE drivers CASCADE; DELETE FROM users WHERE role::text LIKE 'SAFETY_%'`,TeamLeads1792850000000:`UPDATE dispatch_members SET "accountUserId" = NULL; TRUNCATE promotion_requests; DELETE FROM dispatch_events WHERE event LIKE 'PROMOTION_%'; DELETE FROM users WHERE role::text = 'TEAM_LEAD'`,SupportMembers1792840000000:`TRUNCATE member_support_links; UPDATE invitations SET position = 'DISPATCHER', "supportsMemberId" = NULL WHERE position = 'SUPPORT'; DELETE FROM dispatch_events WHERE event = 'SUPPORT_REASSIGNED'`,DispatcherContacts1792830000000:'TRUNCATE member_contacts',DispatchTeams1792820000000:'TRUNCATE dispatch_events',ManagedLists1792810000000:'TRUNCATE list_events',OptionalEquipmentTask1792740000000:`DELETE FROM it_onboarding_tasks WHERE key='EQUIPMENT'`,
   ApplicantUpdates1792730000000:'TRUNCATE applicant_update_deliveries,applicant_update_settings,telegram_link_tokens',StaffMfa1792720000000:'TRUNCATE staff_mfa,staff_mfa_recovery_codes,staff_security_events'};
  expect(await latestMigration()).toBe(newestMigration(db));
  await undoTo(db, 'ClaimsWorkflow1793660000000'); // every newer migration, with nothing recorded
  expect(await latestMigration()).toBe('ClaimsWorkflow1793660000000');
  await db.undoLastMigration(); // ClaimsWorkflow (section 56), with nothing recorded here
  expect(await latestMigration()).toBe('HelpEverywhere1793650000000');
  await db.undoLastMigration(); // HelpEverywhere, with nothing recorded
  await db.undoLastMigration(); // GoogleSignIn, with nobody linked
  await db.undoLastMigration(); // ClaimVideoUploads, with nothing uploaded here
  expect(await latestMigration()).toBe('HelpRequests1793620000000');
  await db.undoLastMigration(); // HelpRequests, with nothing recorded
  expect(await latestMigration()).toBe('GoogleChecks1793610000000');
  await db.undoLastMigration(); // GoogleChecks, with nothing recorded
  expect(await latestMigration()).toBe('ClaudeIgnores1793600000000');
  await db.undoLastMigration(); // ClaudeIgnores, with nothing ignored here
  expect(await latestMigration()).toBe('AdminItPart21793580000000');
  await db.undoLastMigration(); // AdminItPart2, with nothing recorded
  await db.query(`UPDATE users SET emergency = false; DELETE FROM notification_deliveries WHERE kind = 'EMERGENCY_SIGN_IN'`); await db.undoLastMigration(); // EmergencyAdministrator, with none marked
  await db.query(`DELETE FROM notification_deliveries WHERE kind IN ('IT_SIGN_IN_WAITING','IT_ACCOUNT_WAITING','IT_REMOVAL_OVERDUE','IT_OVERDUE_TO_GM'); DELETE FROM it_overdue_runs`); await db.undoLastMigration(); // ItPeopleAlerts, with its alerts removed
  await db.undoLastMigration(); // ClaimLanguages, with nothing learned here
  await db.undoLastMigration(); // LeavingReasons, with no leaving reasons here
  await db.undoLastMigration(); // ClaimGroupReturns, with nothing recorded here
  await db.undoLastMigration(); // ClaimKeywordsClaude, with nothing recorded here
  expect(await latestMigration()).toBe('SafetyNotices1793510000000');
  await db.undoLastMigration(); // SafetyNotices, with no Safety notices here
  await db.undoLastMigration(); // ClaimMessageRetry, with nothing here
  await db.undoLastMigration(); // ClaimVideos, with nothing here
  await db.undoLastMigration(); // ClaimHelper, with nothing here
  await db.undoLastMigration(); // TelegramPollBot, with nothing here
  await db.undoLastMigration(); // InsuranceFollowUps, with none here
  await clearTables(db, 'TRUNCATE claim_chats CASCADE'); await db.undoLastMigration(); // ClaimReports, with no claim groups here
  await db.undoLastMigration(); // InsuranceClaims, with no claims or documents here
  await db.undoLastMigration(); // GeneralManager, with no GM here
  await db.undoLastMigration(); // LoadBoardsConnected, with none here
  await db.undoLastMigration(); // NameChanges, with none here

  await db.undoLastMigration(); // OtherNamePlaces, with none here
  await db.undoLastMigration(); // RetiredAccounts, with none here

  await db.undoLastMigration(); // BringBack, with none here

  await db.undoLastMigration(); // LeavingEmailRingCentral, with none here
  await db.undoLastMigration(); // ViewAccess, with none here
  await db.undoLastMigration(); // CompleteHistory, with none here
  await db.undoLastMigration(); // LoadBoardNamesPerProvider, with none here
  await db.undoLastMigration(); // TeamAnnouncements, with none here
  await db.undoLastMigration(); // CompanyAccountNotes, with none here
  await db.undoLastMigration(); // SharedAccounts, with none here
  await db.undoLastMigration(); // RetentionJob, with none here
  await db.undoLastMigration(); // TelegramGroups, with none here
  await db.undoLastMigration(); // LeaveCovers, with none here
  await db.undoLastMigration(); // HandPhotos, with none here
  await db.undoLastMigration(); // AccountRequests, with none here
  await db.undoLastMigration(); // CompanyAccounts, with none here
  await db.undoLastMigration(); // LoadBoardSeats, with no real accounts here
  await db.undoLastMigration(); // LeftAndNames, with none here
  await db.undoLastMigration(); // MembersExported, with none here
  await db.undoLastMigration(); // RoadReady, with none here

  await db.undoLastMigration(); // ExistingDrivers, with none here

  await db.undoLastMigration(); // Units, with none here

  await db.undoLastMigration(); // LicenseRules, with none here

  await db.undoLastMigration(); // TrustedDevicesPaperScans, with none here
  await db.undoLastMigration(); // MemberLeave, with none here
  await db.undoLastMigration(); // DetailCorrections, with none here
  await db.undoLastMigration(); // AlreadyHere, with none here
  await db.undoLastMigration(); // SupportItSetup, with none here
  await db.undoLastMigration(); // NewAuthenticator, with none here
  await db.undoLastMigration(); // SafetyReminders, with none here
  await db.undoLastMigration(); // NoticeLetters, with none here
  await db.undoLastMigration(); // DocumentRenewals, with none here
  await db.undoLastMigration(); // OwnerOperatorTrucks, with none here
  await db.undoLastMigration(); // DriverIncidents, with none here
  await db.undoLastMigration(); // DriverTesting, with none here
  await db.undoLastMigration(); // DriverAnnualReviews, with none here
  await db.undoLastMigration(); // DriverLeft, with none here
  await db.undoLastMigration(); // TeamLeadSignIns, with none here

  await db.undoLastMigration(); // WholeTeamSupports, with none here
  await db.undoLastMigration(); // AccountDetails, with none here
  await db.undoLastMigration(); // SupportTypes, with none here
  await db.undoLastMigration(); // DocumentAmericanName, with none here
  await db.undoLastMigration(); // MissingDetails, with none here
  await db.undoLastMigration(); // DocumentFields, with none placed here
  await db.undoLastMigration(); // ExistingDispatchers, with none added here
  await db.undoLastMigration(); // DispatcherOffboarding, with nothing offboarded here
  await db.undoLastMigration(); // DriverHistory, with no drivers here
  await db.undoLastMigration(); // DriverClearance, with no drivers here
  // Files in the per-person folders can't be rolled back to the flat layout either; mark these test rows as flat to go on.
  expect(await latestMigration()).toBe('StorageFolders1792920000000');
  await expect(db.undoLastMigration()).rejects.toThrow('Cannot discard files stored in the per-person folders');
  await db.query(`TRUNCATE signed_copies; ALTER TABLE company_documents DISABLE TRIGGER company_documents_append_only; UPDATE company_documents SET "storageLayout" = 1; ALTER TABLE company_documents ENABLE TRIGGER company_documents_append_only`);
  for(let name=await latestMigration();name!=='OnboardingDocuments1792710000000';name=await latestMigration()){if(cleanup[name])await clearTables(db, cleanup[name]);await db.undoLastMigration();}
  await expect(db.undoLastMigration()).rejects.toThrow('Cannot discard company documents');
  await db.runMigrations();
 });
 it('strips photo metadata on the server before storing it',async()=>{
  await publishAll();
  const {agent,id}=await applicant();
  const original=jpeg();
  await agent.post('/api/applicant/photos/selfie').set(headers).send({image:original.toString('base64')}).expect(201);
  const stored=(await agent.get('/api/applicant/photos/selfie').set(headers).buffer(true).parse(binary).expect(200)).body as Buffer;
  expect(stored.toString('latin1')).not.toContain('Exif');expect(stored.toString('latin1')).not.toContain('GPS 41');expect(stored.toString('latin1')).not.toContain('TRAILING');
  const [row]=await db.query('SELECT sha256,"byteSize" FROM applicant_photos WHERE "applicationId"=$1',[id]);
  expect(row).toEqual({sha256:sha(stored),byteSize:stored.length});expect(stored.length).toBeLessThan(original.length);
  await agent.post('/api/applicant/photos/id-selfie').set(headers).send({image:jpeg({width:9000}).toString('base64')}).expect(400);
  expect(photoFiles(id)).toHaveLength(1);
 });
 it('checks the applicant session and editability before storing a photo',async()=>{
  await publishAll();
  const {agent,id}=await applicant();await completeDocuments(agent);
  await agent.post('/api/applicant/submit').set(headers).send({version:1,...answers,accurate:true}).expect(201);
  const before=photoFiles(id).length;
  await agent.post('/api/applicant/photos/selfie').set(headers).send({image:jpeg().toString('base64')}).expect(409);
  await db.query(`UPDATE dispatcher_applications SET "applicantAccessUntil"=now()-interval '1 minute' WHERE id=$1`,[id]);
  await agent.post('/api/applicant/photos/selfie').set(headers).send({image:jpeg().toString('base64')}).expect(401);
  expect(photoFiles(id)).toHaveLength(before);
 });
 it('requires a signature on the current version once a new version is published, and records typed signatures',async()=>{
  await publishAll();
  const {agent,id}=await applicant();await completeDocuments(agent);
  const nda=await manager.post('/api/documents').set(headers).send({kind:'NDA',title:'Fictional NDA',file:(await pdf(2)).toString('base64')}).expect(201);
  let view=(await agent.get('/api/applicant/application').set(headers).expect(200)).body;
  expect(view.documents.missing).toEqual(['documents']);
  expect(view.documents.items[0]).toMatchObject({id:nda.body.id,version:2,signed:{version:1}});
  await agent.post('/api/applicant/submit').set(headers).send({version:1,...answers,accurate:true}).expect(400);
  await agent.post(`/api/applicant/documents/${nda.body.id}/view`).set(headers).send({}).expect(201);
  view=(await agent.post(`/api/applicant/documents/${nda.body.id}/sign`).set(headers).send({typedName:'Fictional Applicant',consent:true,agreed:true,signature:signature(),signatureMethod:'TYPED'}).expect(201)).body;
  expect(view.documents.missing).toEqual([]);expect(view.documents.items[0].signed).toMatchObject({documentId:nda.body.id,version:2});
  const [typed]=await db.query(`SELECT "signatureMethod" FROM document_signatures WHERE "documentId"=$1`,[nda.body.id]);expect(typed.signatureMethod).toBe('TYPED');
  await agent.post('/api/applicant/submit').set(headers).send({version:1,...answers,accurate:true}).expect(201);
  // A version published after submission blocks approval until the applicant signs it in a correction round.
  const sop=await admin.post('/api/documents').set(headers).send({kind:'SOP',title:'Fictional SOP',file:(await pdf(1)).toString('base64')}).expect(201);
  const detail=(await manager.get(`/api/onboarding/applications/${id}`).set(headers).expect(200)).body;
  expect(detail.requiredFields).toContain('documents');
  const approve={version:2,decisionType:'APPROVE',confirmed:true,employmentConfirmed:true,employment:{mcName:'Northwind Freight',teamLead:'Independent',jobTitle:'Dispatcher'},countersignature:{typedName:'Fictional Manager',signature:signature(),agreed:true}};
  await manager.post(`/api/onboarding/applications/${id}/reviews`).set(headers).send(approve).expect(400);
  await manager.post(`/api/onboarding/applications/${id}/reviews`).set(headers).send({version:2,decisionType:'REQUEST_CHANGES',reason:'Please sign the new SOP.',requestedFields:['documents']}).expect(201);
  view=(await agent.get('/api/applicant/application').set(headers).expect(200)).body;
  expect(view.editableFields).toContain('documents');expect(view.documents.items[1]).toMatchObject({id:sop.body.id,signed:{version:1}});
 });
 it('gives the applicant a signed copy without the countersigner IP address and browser, and rate-limits copies',async()=>{
  await publishAll();
  const {agent,id}=await applicant();const view=await completeDocuments(agent);
  await agent.post('/api/applicant/submit').set(headers).send({version:1,...answers,accurate:true}).expect(201);
  await manager.post(`/api/onboarding/applications/${id}/reviews`).set({...headers,'x-client-ip':'198.51.100.4','x-client-user-agent':'Fictional Manager Browser'})
   .send({version:2,decisionType:'APPROVE',confirmed:true,employmentConfirmed:true,employment:{mcName:'Northwind Freight',teamLead:'Independent',jobTitle:'Dispatcher'},countersignature:{typedName:'Fictional Manager',signature:signature(),agreed:true}}).expect(201);
  const nda=view.documents.items[0].id;
  const own=pdfText((await agent.get(`/api/applicant/documents/${nda}/signed`).set(headers).buffer(true).parse(binary).expect(200)).body);
  const staff=pdfText((await manager.get(`/api/onboarding/applications/${id}/documents/${nda}/signed`).set(headers).buffer(true).parse(binary).expect(200)).body);
  expect(own).toContain('203.0.113.7');expect(own).toContain('Recorded by UGEM');expect(own).not.toContain('198.51.100.4');expect(own).not.toContain('Fictional Manager Browser');
  expect(staff).toContain('198.51.100.4');expect(staff).toContain('Fictional Manager Browser');
  for(let i=0;i<29;i++)await agent.get(`/api/applicant/documents/${nda}/signed`).set(headers).expect(200);
  await agent.get(`/api/applicant/documents/${nda}/signed`).set(headers).expect(429);
 },60000);
 it('gives IT the profile photo only through the APPROVE review the request was created from',async()=>{
  await publishAll();
  const {agent,id}=await applicant();await completeDocuments(agent);
  await agent.post('/api/applicant/submit').set(headers).send({version:1,...answers,accurate:true}).expect(201);
  await manager.post(`/api/onboarding/applications/${id}/reviews`).set(headers).send({version:2,decisionType:'REQUEST_CHANGES',reason:'Please confirm your phone number.',requestedFields:['personalPhoneNumber']}).expect(201);
  await agent.post('/api/applicant/submit').set(headers).send({version:3,...answers,accurate:true}).expect(201);
  await manager.post(`/api/onboarding/applications/${id}/reviews`).set(headers).send({version:4,decisionType:'APPROVE',confirmed:true,employmentConfirmed:true,employment:{mcName:'Northwind Freight',teamLead:'Independent',jobTitle:'Dispatcher'},countersignature:{typedName:'Fictional Manager',signature:signature(),agreed:true}}).expect(201);
  const [itRequest]=await db.query('SELECT id,"approvalId" FROM it_onboarding_requests WHERE "applicationId"=$1',[id]);
  await itAgent.get(`/api/it/onboarding/${itRequest.id}/photo`).set(headers).expect(200);
  // Linked to the change-request review instead of the approval: refused, like every other IT access.
  const [changeRequest]=await db.query(`SELECT id FROM application_reviews WHERE "applicationId"=$1 AND "decisionType"='REQUEST_CHANGES'`,[id]);
  await db.query('UPDATE it_onboarding_requests SET "approvalId"=$1 WHERE id=$2',[changeRequest.id,itRequest.id]);
  await itAgent.get(`/api/it/onboarding/${itRequest.id}/photo`).set(headers).expect(404);
  await db.query('UPDATE it_onboarding_requests SET "approvalId"=$1 WHERE id=$2',[itRequest.approvalId,itRequest.id]);
 });
 it('refuses to roll back the signature method while typed signatures exist',async()=>{
  await publishAll();
  const {agent}=await applicant();
  const nda=(await agent.get('/api/applicant/application').set(headers).expect(200)).body.documents.items[0];
  await agent.post(`/api/applicant/documents/${nda.id}/view`).set(headers).send({}).expect(201);
  await agent.post(`/api/applicant/documents/${nda.id}/sign`).set(headers).send({typedName:'Fictional Applicant',consent:true,agreed:true,signature:signature(),signatureMethod:'TYPED'}).expect(201);
  const runner=db.createQueryRunner();
  try { await expect(new SignatureMethod1792750000000().down(runner)).rejects.toThrow('Cannot discard typed signature records'); } finally { await runner.release(); }
 });
 it('saves an approver signature privately, applies it at approval and keeps signed copies unchanged when it is replaced or removed',async()=>{
  await db.query('TRUNCATE staff_saved_signatures');const started=new Date();
  await itAgent.get('/api/staff/signature').set(headers).expect(403);
  expect((await manager.get('/api/staff/signature').set(headers).expect(200)).body.saved).toBeNull();
  const typed=`data:image/png;base64,${png(600,180).toString('base64')}`;
  await manager.post('/api/staff/signature').set(headers).send({typedName:'Fictional Saved Manager',signature:typed,signatureMethod:'TYPED'}).expect(400);
  await manager.post('/api/staff/signature').set(headers).send({typedName:'Fictional Saved Manager',signature:`data:image/png;base64,${png(16000,16000).toString('base64')}`,signatureMethod:'DRAWN',agreed:true}).expect(400);
  const saved=(await manager.post('/api/staff/signature').set(headers).send({typedName:'Fictional Saved Manager',signature:typed,signatureMethod:'TYPED',agreed:true}).expect(201)).body.saved;
  expect(saved).toMatchObject({typedName:'Fictional Saved Manager',signatureMethod:'TYPED'});expect(saved.image).toBe(typed);
  // Private to its owner: another manager sees only their own (none).
  expect((await other.get('/api/staff/signature').set(headers).expect(200)).body.saved).toBeNull();
  await publishAll();
  const {agent,id}=await applicant();const view=await completeDocuments(agent);
  await agent.post('/api/applicant/submit').set(headers).send({version:1,...answers,accurate:true}).expect(201);
  const approve={version:2,decisionType:'APPROVE',confirmed:true,employmentConfirmed:true,employment:{mcName:'Northwind Freight',teamLead:'Independent',jobTitle:'Dispatcher'}};
  await manager.post(`/api/onboarding/applications/${id}/reviews`).set(headers).send({...approve,countersignature:{useSavedSignature:true}}).expect(400);
  await manager.post(`/api/onboarding/applications/${id}/reviews`).set(headers).send({...approve,countersignature:{useSavedSignature:true,agreed:true}}).expect(201);
  const [row]=await db.query(`SELECT "typedName","signatureMethod","fromSavedSignature","signatureImage" FROM document_signatures WHERE "applicationId"=$1 AND "signerRole"='COMPANY'`,[id]);
  expect(row).toMatchObject({typedName:'Fictional Saved Manager',signatureMethod:'TYPED',fromSavedSignature:true});
  const nda=view.documents.items[0].id;
  const copy=async()=>(await manager.get(`/api/onboarding/applications/${id}/documents/${nda}/signed`).set(headers).buffer(true).parse(binary).expect(200)).body as Buffer;
  expect(pdfText(await copy())).toContain('applied from their saved signature');
  // Replacing or removing the saved signature never touches the signed record.
  await manager.post('/api/staff/signature').set(headers).send({typedName:'Fictional Saved Manager',signature:`data:image/png;base64,${png(400,120).toString('base64')}`,signatureMethod:'DRAWN',agreed:true}).expect(201);
  await manager.post('/api/staff/signature/delete').set(headers).send({}).expect(201);
  await manager.post('/api/staff/signature/delete').set(headers).send({}).expect(404);
  const [after]=await db.query(`SELECT "signatureImage" FROM document_signatures WHERE "applicationId"=$1 AND "signerRole"='COMPANY'`,[id]);
  expect(sha(after.signatureImage)).toBe(sha(row.signatureImage));
  // With nothing saved, a second approval must sign in the dialog instead.
  const second=await applicant();await completeDocuments(second.agent);
  await second.agent.post('/api/applicant/submit').set(headers).send({version:1,...answers,accurate:true}).expect(201);
  const refused=await manager.post(`/api/onboarding/applications/${second.id}/reviews`).set(headers).send({...approve,countersignature:{useSavedSignature:true,agreed:true}}).expect(400);
  expect(refused.body.message).toContain('saved signature is no longer available');
  const events=await db.query(`SELECT type,metadata FROM staff_security_events WHERE type LIKE 'STAFF_SIGNATURE_%' AND "createdAt">=$1 ORDER BY "createdAt"`,[started]);
  expect(events.map((event:{type:string})=>event.type)).toEqual(['STAFF_SIGNATURE_SAVED','STAFF_SIGNATURE_SAVED','STAFF_SIGNATURE_DELETED']);
  expect(JSON.stringify(events)).not.toContain('Fictional Saved Manager');
 },60000);
 it('refuses to roll back saved signatures while any exist or were applied',async()=>{
  await db.query('TRUNCATE staff_saved_signatures');
  await manager.post('/api/staff/signature').set(headers).send({typedName:'Fictional Saved Manager',signature:signature(),signatureMethod:'DRAWN',agreed:true}).expect(201);
  const runner=db.createQueryRunner();
  try { await expect(new SavedStaffSignatures1792780000000().down(runner)).rejects.toThrow('Cannot discard saved staff signatures'); } finally { await runner.release(); }
  await db.query('TRUNCATE staff_saved_signatures');
 });
 // Last: an administrator account change ends the target's sessions.
 it('clears a saved signature when an administrator changes the account or resets two-step verification, but not for a name-only edit',async()=>{
  await db.query('TRUNCATE staff_saved_signatures');
  const target=await db.getRepository(User).findOneByOrFail({email:'staff1@example.test'});
  await other.post('/api/staff/signature').set(headers).send({typedName:'Fictional Other Manager',signature:signature(),signatureMethod:'DRAWN',agreed:true}).expect(201);
  await admin.patch(`/api/users/${target.id}`).set(headers).send({firstName:'Renamed'}).expect(200);
  expect((await db.query('SELECT 1 FROM staff_saved_signatures WHERE "userId"=$1',[target.id])).length).toBe(1);
  await admin.patch(`/api/users/${target.id}`).set(headers).send({password:randomBytes(18).toString('base64url')}).expect(200);
  expect((await db.query('SELECT 1 FROM staff_saved_signatures WHERE "userId"=$1',[target.id])).length).toBe(0);
  const [cleared]=await db.query(`SELECT metadata FROM staff_security_events WHERE "userId"=$1 AND type='STAFF_SIGNATURE_CLEARED'`,[target.id]);
  expect(cleared.metadata).toEqual({reason:'account-change'});
  // An administrator resetting two-step verification clears it too (the target is signed out by the password change above, so the row is set up directly).
  await db.query(`INSERT INTO staff_saved_signatures ("userId","typedName","signatureImage","signatureMethod") VALUES ($1,'Fictional Other Manager',$2,'DRAWN')`,[target.id,png(600,180)]);
  await enrolForTest(db,env.MFA_ENCRYPTION_KEY!,target.id);
  await admin.post(`/api/users/${target.id}/mfa/reset`).set(headers).send({confirmed:true}).expect(200);
  expect((await db.query('SELECT 1 FROM staff_saved_signatures WHERE "userId"=$1',[target.id])).length).toBe(0);
  expect((await db.query(`SELECT metadata FROM staff_security_events WHERE "userId"=$1 AND type='STAFF_SIGNATURE_CLEARED' ORDER BY "createdAt"`,[target.id])).map((row:{metadata:unknown})=>row.metadata)).toEqual([{reason:'account-change'}]);
  expect((await db.query(`SELECT metadata FROM staff_security_events WHERE "userId"=$1 AND type='MFA_RESET_BY_ADMIN'`,[target.id]))[0].metadata).toMatchObject({signature:true});
  // An administrator editing their own account keeps their own saved signature, also when the change signs them out (a new email).
  const self=await db.getRepository(User).findOneByOrFail({email:'staff2@example.test'});
  await db.query(`INSERT INTO staff_saved_signatures ("userId","typedName","signatureImage","signatureMethod") VALUES ($1,'Fictional Admin',$2,'DRAWN')`,[self.id,png(600,180)]);
  expect((await admin.patch(`/api/users/${self.id}`).set(headers).send({email:'staff2.renamed@example.test',code:totpCode(await enrolForTest(db,env.MFA_ENCRYPTION_KEY!,self.id))}).expect(200)).body.sessionsRevoked).toBe(true);
  expect((await db.query('SELECT 1 FROM staff_saved_signatures WHERE "userId"=$1',[self.id])).length).toBe(1);
  await db.query('UPDATE users SET email=$2 WHERE id=$1',[self.id,self.email]);
 });
 const field=(page:number,kind:DocumentField['kind'],signer:DocumentField['signer']='SIGNER',y=0.5):DocumentField=>({page,x:0.1,y,width:0.4,height:0.03,kind,signer});
 const publish=(kind:string,file:Buffer,fields?:DocumentField[])=>manager.post('/api/documents').set(headers).send({kind,title:`Fictional ${kind}`,file:file.toString('base64'),...(fields?{fields}:{})});
 it('keeps a version\'s signing fields with it and refuses fields that can\'t work',async()=>{
  const file=await pdf(2);
  await publish('NDA',file,[field(3,'NAME')]).expect(400);
  await publish('NDA',file,[{...field(1,'NAME'),x:0.9}]).expect(400);
  await publish('NDA',file,[field(1,'TITLE')]).expect(400);
  await publish('SOP',file,[field(1,'SIGNATURE','COMPANY')]).expect(400);
  await publish('CONTACT_LIST',file,[field(1,'NAME')]).expect(400);
  await publish('NDA',file,[{...field(1,'NAME'),kind:'SSN' as DocumentField['kind']}]).expect(400);
  const placed=[field(1,'NAME'),field(2,'SIGNATURE'),field(2,'DATE','SIGNER',0.6),field(2,'TITLE','COMPANY',0.7)];
  expect((await publish('NDA',file,placed).expect(201)).body.fields).toEqual(placed);
  const list=await manager.get('/api/documents').set(headers).expect(200);
  expect(list.body.kinds.find((kind:{kind:string})=>kind.kind==='NDA').versions[0].fields).toEqual(placed);
  const {agent}=await applicant();
  const view=await agent.get('/api/applicant/application').set(headers).expect(200);
  expect(view.body.documents.items[0].fields).toEqual(placed);
 },30000);
 it('fills the form in on the signed copy, asks for a title where the form has one, and remembers it',async()=>{
  const placed=[field(1,'NAME'),field(1,'DAY','SIGNER',0.6),field(2,'SIGNATURE'),field(2,'TITLE','COMPANY',0.7),field(2,'SIGNATURE','COMPANY',0.8)];
  await publish('NDA',await pdf(2),placed).expect(201);
  const {agent,id}=await applicant();const view=await completeDocuments(agent);const nda=view.documents.items[0].id;
  await agent.post('/api/applicant/submit').set(headers).send({version:1,...answers,accurate:true}).expect(201);
  const copy=(await agent.get(`/api/applicant/documents/${nda}/signed`).set(headers).buffer(true).parse(binary).expect(200)).body as Buffer;
  expect(pdfText(copy)).toContain('blank document before it was filled in');
  // The two pages stay two pages, followed by the certificate.
  expect((await PDFDocument.load(copy)).getPageCount()).toBeGreaterThanOrEqual(3);
  const decide=(title?:string)=>manager.post(`/api/onboarding/applications/${id}/reviews`).set(headers).send({version:2,decisionType:'APPROVE',confirmed:true,employmentConfirmed:true,employment:{mcName:'Northwind Freight',teamLead:'Independent',jobTitle:'Dispatcher'},countersignature:{typedName:'Fictional Manager',signature:signature(),agreed:true,...(title?{title}:{})}});
  expect((await decide().expect(400)).body.message).toContain('job title');
  const first=(await manager.get(`/api/onboarding/applications/${id}`).set(headers).expect(200)).body.documents.countersign;
  expect(first.lastTitle).toBeNull();expect(first.signerName).toMatch(/\S+ \S+/);expect(first.signerRole).toBe(Role.DISPATCHER_MANAGER);
  await decide('Дирeктор').expect(400);
  await decide('Dispatch manager').expect(201);
  const staff=pdfText((await manager.get(`/api/onboarding/applications/${id}/documents/${nda}/signed`).set(headers).buffer(true).parse(binary).expect(200)).body);
  expect(staff).toContain('Title: Dispatch manager');
  const second=await applicant();await completeDocuments(second.agent);
  await second.agent.post('/api/applicant/submit').set(headers).send({version:1,...answers,accurate:true}).expect(201);
  expect((await manager.get(`/api/onboarding/applications/${second.id}`).set(headers).expect(200)).body.documents.countersign.lastTitle).toBe('Dispatch manager');
 },60000);
 it('leaves a version with no fields as the exact document plus a certificate',async()=>{
  await publish('NDA',await pdf(2)).expect(201);
  const {agent}=await applicant();const view=await completeDocuments(agent);
  const text=pdfText((await agent.get(`/api/applicant/documents/${view.documents.items[0].id}/signed`).set(headers).buffer(true).parse(binary).expect(200)).body);
  expect(text).toContain('exact document that was signed');expect(text).not.toContain('filled in');
 },30000);
 it('reads the contact list with one button: no name, consent or signature, and only after opening it',async()=>{
  await publishAll();
  const {agent,id}=await applicant();
  const {body:view}=await agent.get('/api/applicant/application').set(headers).expect(200);
  const list=view.documents.items.find((doc:{kind:string})=>doc.kind==='CONTACT_LIST'),nda=view.documents.items.find((doc:{kind:string})=>doc.kind==='NDA');
  await agent.post(`/api/applicant/documents/${list.id}/acknowledge`).set(headers).send({}).expect(400);
  await agent.post(`/api/applicant/documents/${nda.id}/view`).set(headers).send({}).expect(201);
  expect((await agent.post(`/api/applicant/documents/${nda.id}/acknowledge`).set(headers).send({}).expect(400)).body.message).toContain('signature');
  await agent.post(`/api/applicant/documents/${list.id}/view`).set(headers).send({}).expect(201);
  const done=await agent.post(`/api/applicant/documents/${list.id}/acknowledge`).set({...headers,'x-client-ip':'203.0.113.8'}).send({}).expect(201);
  expect(done.body.documents.items.find((doc:{kind:string})=>doc.kind==='CONTACT_LIST').signed).toBeTruthy();
  await agent.post(`/api/applicant/documents/${list.id}/acknowledge`).set(headers).send({}).expect(409);
  const [row]=await db.query(`SELECT "typedName",consent,"signatureImage","ipAddress",statement FROM document_signatures WHERE "applicationId"=$1 AND "documentId"=$2`,[id,list.id]);
  expect(row).toMatchObject({typedName:'Fictional Applicant',consent:null,signatureImage:null,ipAddress:'203.0.113.8'});expect(row.statement).toContain('read');
  // The API keeps refusing a signature with no consent where there is one.
  await expect(db.query(`INSERT INTO document_signatures ("applicationId","documentId","signerRole","typedName","signatureImage",statement,"documentSha256") VALUES ($1,$2,'APPLICANT','X','\\x00','s',$3)`,[id,nda.id,'a'.repeat(64)])).rejects.toThrow();
  const copy=pdfText((await agent.get(`/api/applicant/documents/${list.id}/signed`).set(headers).buffer(true).parse(binary).expect(200)).body);
  expect(copy).toContain('one button');
 },30000);
 it('names a one-button read after the name they signed with when their answers aren\'t saved yet',async()=>{
  await publishAll();
  const {agent,id}=await applicant();
  const {body:view}=await agent.get('/api/applicant/application').set(headers).expect(200);
  const list=view.documents.items.find((doc:{kind:string})=>doc.kind==='CONTACT_LIST'),nda=view.documents.items.find((doc:{kind:string})=>doc.kind==='NDA');
  await db.query(`UPDATE dispatcher_applications SET fields='{}' WHERE id=$1`,[id]);
  await db.query(`INSERT INTO document_signatures ("applicationId","documentId","signerRole","typedName",statement,"documentSha256") VALUES ($1,$2,'APPLICANT','Signed Name','s',$3)`,[id,nda.id,'a'.repeat(64)]);
  await agent.post(`/api/applicant/documents/${list.id}/view`).set(headers).send({}).expect(201);
  await agent.post(`/api/applicant/documents/${list.id}/acknowledge`).set(headers).send({}).expect(201);
  const [row]=await db.query(`SELECT "typedName" FROM document_signatures WHERE "applicationId"=$1 AND "documentId"=$2`,[id,list.id]);
  expect(row.typedName).toBe('Signed Name');
 },30000);
 it('refuses a one-button read when there is no name a certificate can print, and uses the signed name instead of another alphabet',async()=>{
  await publishAll();
  const {agent,id}=await applicant();
  const {body:view}=await agent.get('/api/applicant/application').set(headers).expect(200);
  const list=view.documents.items.find((doc:{kind:string})=>doc.kind==='CONTACT_LIST'),nda=view.documents.items.find((doc:{kind:string})=>doc.kind==='NDA');
  await agent.post(`/api/applicant/documents/${list.id}/view`).set(headers).send({}).expect(201);
  for (const fields of [{},{firstName:'Иван',lastName:'Петров'}]) {
   await db.query(`UPDATE dispatcher_applications SET fields=$2 WHERE id=$1`,[id,JSON.stringify(fields)]);
   expect((await agent.post(`/api/applicant/documents/${list.id}/acknowledge`).set(headers).send({}).expect(400)).body.message).toContain('Latin');
  }
  await db.query(`INSERT INTO document_signatures ("applicationId","documentId","signerRole","typedName",statement,"documentSha256") VALUES ($1,$2,'APPLICANT','Ivan Petrov','s',$3)`,[id,nda.id,'a'.repeat(64)]);
  await agent.post(`/api/applicant/documents/${list.id}/acknowledge`).set(headers).send({}).expect(201);
  const [row]=await db.query(`SELECT "typedName" FROM document_signatures WHERE "applicationId"=$1 AND "documentId"=$2`,[id,list.id]);
  expect(row.typedName).toBe('Ivan Petrov');
 },30000);
 it('places text and signatures by what the page shows, on rotated pages too, and dates in the Eastern zone',async()=>{
  const at=new Date('2026-01-01T03:00:00Z');
  expect([fieldText('DAY',{typedName:'A B',signedAt:at}),fieldText('MONTH',{typedName:'A B',signedAt:at}),fieldText('YEAR',{typedName:'A B',signedAt:at}),fieldText('DATE',{typedName:'A B',signedAt:at})]).toEqual(['31','December','25','December 31, 2025']);
  for(const angle of [0,90,180,270]){
   const doc=await PDFDocument.create(),page=doc.addPage([612,792]);page.setRotation(degrees(angle));
   const filled=await fillFields(doc,[field(1,'NAME'),field(1,'SIGNATURE'),field(1,'TITLE','COMPANY'),field(2,'NAME')],[{signerRole:'APPLICANT',typedName:'Fictional Applicant',signedAt:at,signatureImage:png(600,180)}]);
   // No company signature yet and no second page: only the signer's two on this page are written.
   expect(filled).toBe(2);
   await doc.save();
  }
  // An image that fails the structural check is never decoded.
  const doc=await PDFDocument.create();doc.addPage([612,792]);
  expect(await fillFields(doc,[field(1,'SIGNATURE')],[{signerRole:'APPLICANT',typedName:'A B',signedAt:at,signatureImage:Buffer.from('not a png')}])).toBe(0);
 });
 describe('American name on a document',()=>{
  const row=async(id:string)=>(await db.query(`SELECT "signerAmericanName" FROM document_signatures WHERE "applicationId"=$1 AND "signerRole"='APPLICANT'`,[id]))[0]?.signerAmericanName;
  const sign=(agent:Agent,id:string,extra:Record<string,unknown>={})=>agent.post(`/api/applicant/documents/${id}/sign`).set(headers).send({typedName:'Fictional Applicant',consent:true,agreed:true,signature:signature(),...extra});
  const version=async(agent:Agent)=>(await agent.get('/api/applicant/application').set(headers).expect(200)).body.application.version as number;
  const draft=async(agent:Agent,first:string)=>{const current=await version(agent);await agent.patch('/api/applicant/draft').set(headers).send({version:current,preferredAmericanFirstName:first}).expect(200);};
  it('is only for the new hire, and only on documents they sign',async()=>{
   const file=await pdf(1);
   await publish('NDA',file,[field(1,'AMERICAN_NAME','COMPANY')]).expect(400);
   await publish('CONTACT_LIST',file,[field(1,'AMERICAN_NAME')]).expect(400);
   expect(()=>checkedFields([field(1,'AMERICAN_NAME')],1,{signature:true,typedName:true,countersign:false,americanName:false})).toThrow('American name');
   expect((await publish('SOP',file,[field(1,'AMERICAN_NAME')]).expect(201)).body.fields).toEqual([field(1,'AMERICAN_NAME')]);
  },30000);
  it('needs one before signing, takes it from the application, and keeps it when the application changes',async()=>{
   await publish('SOP',await pdf(1),[field(1,'NAME'),field(1,'AMERICAN_NAME','SIGNER',0.6),field(1,'SIGNATURE','SIGNER',0.7)]).expect(201);
   const {agent,id}=await applicant();
   const doc=(await agent.get('/api/applicant/application').set(headers).expect(200)).body.documents.items.find((item:{kind:string})=>item.kind==='SOP').id;
   await agent.post(`/api/applicant/documents/${doc}/view`).set(headers).send({}).expect(201);
   await draft(agent,'');
   expect((await sign(agent,doc).expect(400)).body.message).toContain('Add your American name');
   await draft(agent,'Алекс');
   expect((await sign(agent,doc).expect(400)).body.message).toContain('Latin letters');
   await draft(agent,'Alex');
   // It can't be supplied in the request.
   await sign(agent,doc,{signerAmericanName:'Someone Else'}).expect(400);
   await sign(agent,doc).expect(201);
   expect(await row(id)).toBe('Alex Demo');
   await draft(agent,'Changed');
   expect(await row(id)).toBe('Alex Demo');
   const copy=(await agent.get(`/api/applicant/documents/${doc}/signed`).set(headers).buffer(true).parse(binary).expect(200)).body as Buffer;
   const text=pdfText(copy);
   expect(text).toContain('American name on this document, from their application: Alex Demo');
   expect(text).not.toContain('Changed');
  },60000);
  it('leaves a document without the field as it was',async()=>{
   await publish('SOP',await pdf(1),[field(1,'NAME')]).expect(201);
   const {agent,id}=await applicant();
   const doc=(await agent.get('/api/applicant/application').set(headers).expect(200)).body.documents.items.find((item:{kind:string})=>item.kind==='SOP').id;
   await agent.post(`/api/applicant/documents/${doc}/view`).set(headers).send({}).expect(201);
   await draft(agent,'');
   await sign(agent,doc).expect(201);
   expect(await row(id)).toBeNull();
  },30000);
  it('opens the American name in a correction round when a document needs it in Latin letters',async()=>{
   await publish('NDA',await pdf(1)).expect(201);await publish('SOP',await pdf(1)).expect(201);await publish('CONTACT_LIST',await pdf(1)).expect(201);
   const {agent,id}=await applicant();
   await draft(agent,'Алекс');
   await completeDocuments(agent);
   const current=await version(agent);
   await agent.post('/api/applicant/submit').set(headers).send({version:current,...answers,preferredAmericanFirstName:'Алекс',accurate:true}).expect(201);
   const reviewVersion=(await manager.get(`/api/onboarding/applications/${id}`).set(headers).expect(200)).body.application.version;
   await manager.post(`/api/onboarding/applications/${id}/reviews`).set(headers).send({version:reviewVersion,decisionType:'REQUEST_CHANGES',reason:'Please check your phone.',requestedFields:['personalPhoneNumber']}).expect(201);
   let view=(await agent.get('/api/applicant/application').set(headers).expect(200)).body;
   // Nothing needs it yet, so it stays locked as the manager left it.
   expect(view.editableFields).not.toContain('preferredAmericanFirstName');
   const sop=(await publish('SOP',await pdf(1),[field(1,'AMERICAN_NAME')]).expect(201)).body;
   view=(await agent.get('/api/applicant/application').set(headers).expect(200)).body;
   expect(view.editableFields).toEqual(expect.arrayContaining(['preferredAmericanFirstName','preferredAmericanLastName','documents']));
   await agent.post(`/api/applicant/documents/${sop.id}/view`).set(headers).send({}).expect(201);
   expect((await sign(agent,sop.id).expect(400)).body.message).toContain('Latin letters');
   await draft(agent,'Alex');
   // It stays open until they resubmit, and they can now sign.
   view=(await agent.get('/api/applicant/application').set(headers).expect(200)).body;
   expect(view.editableFields).toContain('preferredAmericanFirstName');
   await sign(agent,sop.id).expect(201);
   expect((await db.query(`SELECT "signerAmericanName" FROM document_signatures WHERE "documentId"=$1`,[sop.id]))[0].signerAmericanName).toBe('Alex Demo');
  },60000);
  it('keeps the whole of the longest American name',async()=>{
   await publish('SOP',await pdf(1),[field(1,'AMERICAN_NAME')]).expect(201);
   const {agent,id}=await applicant();
   const doc=(await agent.get('/api/applicant/application').set(headers).expect(200)).body.documents.items.find((item:{kind:string})=>item.kind==='SOP').id;
   await agent.post(`/api/applicant/documents/${doc}/view`).set(headers).send({}).expect(201);
   const current=await version(agent);
   await agent.patch('/api/applicant/draft').set(headers).send({version:current,preferredAmericanFirstName:'A'.repeat(100),preferredAmericanLastName:'B'.repeat(100)}).expect(200);
   await sign(agent,doc).expect(201);
   expect(await row(id)).toBe(`${'A'.repeat(100)} ${'B'.repeat(100)}`);
  },30000);
  it('writes the name on its line, and leaves a blank alone on an older row',async()=>{
   const doc=await PDFDocument.create();doc.addPage([612,792]);
   const at=new Date();
   expect(await fillFields(doc,[field(1,'AMERICAN_NAME')],[{signerRole:'APPLICANT',typedName:'A B',signerAmericanName:'Alex Demo',signedAt:at,signatureImage:null}])).toBe(1);
   expect(await fillFields(doc,[field(1,'AMERICAN_NAME')],[{signerRole:'APPLICANT',typedName:'A B',signedAt:at,signatureImage:null}])).toBe(0);
  });
  it('refuses a rollback while a version has the field',async()=>{
   await publish('SOP',await pdf(1),[field(1,'AMERICAN_NAME')]).expect(201);
   const runner=db.createQueryRunner();
   await expect(new DocumentAmericanName1792990000000().down(runner)).rejects.toThrow('Cannot discard American names on documents');
   await runner.release();
  });
 });
 it('refuses to roll back while fields, titles or one-button reads exist',async()=>{
  await publish('NDA',await pdf(1),[field(1,'NAME')]).expect(201);
  const runner=db.createQueryRunner();
  await expect(new DocumentFields1792970000000().down(runner)).rejects.toThrow('Cannot discard placed signing fields');
  await runner.release();
 });
});
