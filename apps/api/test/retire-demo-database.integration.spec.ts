import { randomBytes } from 'node:crypto';
import { DataSource } from 'typeorm';
import { validateEnvironment } from '../src/config/environment';
import { databaseOptions } from '../src/database/options';
import { retireDemoDatabase } from '../src/database/retire-demo-database';
const integration=process.env.TEST_DATABASE_URL?describe:describe.skip;
integration('Retiring a converted demo database (disposable PostgreSQL)',()=>{
 let db:DataSource;
 const env=validateEnvironment({NODE_ENV:'test',DATABASE_URL:process.env.TEST_DATABASE_URL??'postgresql://localhost/operations_m2_test',CORS_ORIGINS:'http://localhost:3000',WEB_ORIGIN:'http://localhost:3000',SESSION_SECRET:randomBytes(32).toString('hex'),BFF_SHARED_SECRET:randomBytes(32).toString('hex')});
 const latest=async()=>(await db.query('SELECT name FROM migrations ORDER BY id DESC LIMIT 1'))[0].name as string;
 const count=async(table:string)=>Number((await db.query(`SELECT count(*)::integer AS n FROM ${table}`))[0].n);
 // Recreates the state of a starter database converted to the demo: real operator email, fictional staff and data.
 async function convertedStarter(extraUsers:string[]=[]){
 if(await latest()==='HelpKeywords1793680000000')await db.undoLastMigration();
 if(await latest()==='GoogleActions1793670000000')await db.undoLastMigration();
 if(await latest()==='ClaimsWorkflow1793660000000')await db.undoLastMigration();
 if(await latest()==='HelpEverywhere1793650000000')await db.undoLastMigration();
 if(await latest()==='GoogleSignIn1793640000000')await db.undoLastMigration();
 if(await latest()==='ClaimVideoUploads1793630000000')await db.undoLastMigration();
 if(await latest()==='HelpRequests1793620000000')await db.undoLastMigration(); // HelpRequests, with nothing recorded
 if(await latest()==='GoogleChecks1793610000000')await db.undoLastMigration();
 if(await latest()==='ClaudeIgnores1793600000000')await db.undoLastMigration();
 if(await latest()==='AdminItPart21793580000000')await db.undoLastMigration();
 if(await latest()==='EmergencyAdministrator1793570000000')await db.undoLastMigration();
 if(await latest()==='ItPeopleAlerts1793560000000')await db.undoLastMigration();
 if(await latest()==='ClaimLanguages1793550000000')await db.undoLastMigration();
 if(await latest()==='LeavingReasons1793540000000')await db.undoLastMigration();
 if(await latest()==='ClaimGroupReturns1793530000000')await db.undoLastMigration();
 if(await latest()==='ClaimKeywordsClaude1793520000000')await db.undoLastMigration();
 if(await latest()==='SafetyNotices1793510000000')await db.undoLastMigration();
 if(await latest()==='ClaimMessageRetry1793500000000')await db.undoLastMigration();
 if(await latest()==='ClaimVideos1793490000000')await db.undoLastMigration();
 if(await latest()==='ClaimHelper1793480000000')await db.undoLastMigration();
 if(await latest()==='TelegramPollBot1793470000000')await db.undoLastMigration();
 if(await latest()==='InsuranceFollowUps1793460000000')await db.undoLastMigration();
 if(await latest()==='ClaimReports1793450000000'){await db.query('TRUNCATE claim_chats CASCADE');await db.undoLastMigration();}
 if(await latest()==='InsuranceClaims1793440000000')await db.undoLastMigration();
 if(await latest()==='GeneralManager1793430000000')await db.undoLastMigration();
 if(await latest()==='LoadBoardsConnected1793420000000')await db.undoLastMigration();
 if(await latest()==='NameChanges1793410000000')await db.undoLastMigration();
 if(await latest()==='OtherNamePlaces1793400000000')await db.undoLastMigration();
 if(await latest()==='RetiredAccounts1793390000000')await db.undoLastMigration();

 if(await latest()==='BringBack1793380000000')await db.undoLastMigration();

 if(await latest()==='LeavingEmailRingCentral1793370000000')await db.undoLastMigration();
 if(await latest()==='ViewAccess1793360000000')await db.undoLastMigration();
 if(await latest()==='CompleteHistory1793350000000')await db.undoLastMigration();
 if(await latest()==='LoadBoardNamesPerProvider1793340000000')await db.undoLastMigration();
 if(await latest()==='TeamAnnouncements1793330000000')await db.undoLastMigration();
 if(await latest()==='CompanyAccountNotes1793320000000')await db.undoLastMigration();
 if(await latest()==='SharedAccounts1793310000000')await db.undoLastMigration();
 if(await latest()==='RetentionJob1793300000000')await db.undoLastMigration();
 if(await latest()==='TelegramGroups1793290000000')await db.undoLastMigration();
 if(await latest()==='LeaveCovers1793280000000')await db.undoLastMigration();
 if(await latest()==='HandPhotos1793270000000')await db.undoLastMigration();
 if(await latest()==='AccountRequests1793260000000')await db.undoLastMigration();
 if(await latest()==='CompanyAccounts1793250000000')await db.undoLastMigration();
 if(await latest()==='LoadBoardSeats1793240000000')await db.undoLastMigration();
 if(await latest()==='LeftAndNames1793230000000')await db.undoLastMigration();
 if(await latest()==='MembersExported1793220000000')await db.undoLastMigration();
 if(await latest()==='RoadReady1793210000000')await db.undoLastMigration();
 if(await latest()==='ExistingDrivers1793200000000')await db.undoLastMigration();
 if(await latest()==='Units1793190000000')await db.undoLastMigration();
 if(await latest()==='LicenseRules1793180000000')await db.undoLastMigration();
 if(await latest()==='TrustedDevicesPaperScans1793170000000')await db.undoLastMigration();
 if(await latest()==='MemberLeave1793160000000')await db.undoLastMigration();
 if(await latest()==='DetailCorrections1793150000000')await db.undoLastMigration();
 if(await latest()==='AlreadyHere1793140000000')await db.undoLastMigration();
 if(await latest()==='SupportItSetup1793130000000')await db.undoLastMigration();
 if(await latest()==='NewAuthenticator1793120000000')await db.undoLastMigration();
 if(await latest()==='SafetyReminders1793110000000')await db.undoLastMigration();
 if(await latest()==='NoticeLetters1793100000000')await db.undoLastMigration();
 if(await latest()==='DocumentRenewals1793090000000')await db.undoLastMigration();
 if(await latest()==='OwnerOperatorTrucks1793080000000')await db.undoLastMigration();
 if(await latest()==='DriverIncidents1793070000000')await db.undoLastMigration();
 if(await latest()==='DriverTesting1793060000000')await db.undoLastMigration();
 if(await latest()==='DriverAnnualReviews1793050000000')await db.undoLastMigration();
 if(await latest()==='DriverLeft1793040000000')await db.undoLastMigration();
 if(await latest()==='TeamLeadSignIns1793030000000')await db.undoLastMigration();
 if(await latest()==='WholeTeamSupports1793020000000')await db.undoLastMigration();
  if(await latest()==='AccountDetails1793010000000')await db.undoLastMigration();
  if(await latest()==='SupportTypes1793000000000')await db.undoLastMigration();
  if(await latest()==='DocumentAmericanName1792990000000')await db.undoLastMigration();
  if(await latest()==='MissingDetails1792980000000')await db.undoLastMigration();
  if(await latest()==='DocumentFields1792970000000')await db.undoLastMigration();
  if(await latest()==='ExistingDispatchers1792960000000')await db.undoLastMigration();
  if(await latest()==='DispatcherOffboarding1792950000000'){await db.query(`DELETE FROM portal_notifications WHERE "removalId" IS NOT NULL; DELETE FROM notification_deliveries WHERE kind LIKE 'IT_REMOVAL%'; DELETE FROM member_notices; DELETE FROM it_removal_activity; DELETE FROM it_removal_tasks; DELETE FROM it_removal_requests; DELETE FROM application_manager_changes; UPDATE it_onboarding_requests SET "cancelledAt" = NULL WHERE "cancelledAt" IS NOT NULL; UPDATE dispatch_members SET "leftReason" = NULL WHERE "leftReason" IS NOT NULL`);await db.undoLastMigration();}
  if(await latest()==='DriverHistory1792940000000'){await db.query('TRUNCATE drivers CASCADE');await db.undoLastMigration();}
  if(await latest()==='DriverClearance1792930000000'){await db.query('TRUNCATE drivers CASCADE');await db.undoLastMigration();}
  if(await latest()==='StorageFolders1792920000000'){await db.query('TRUNCATE signed_copies, applicant_photos, company_documents, driver_documents, driver_reports, driver_consent_documents CASCADE');await db.undoLastMigration();}
  if(await latest()==='DriverConsents1792910000000'){await db.query('TRUNCATE driver_consent_documents CASCADE');await db.undoLastMigration();}
  if(await latest()==='DriverScreening1792900000000'){await db.query('TRUNCATE drivers CASCADE');await db.undoLastMigration();}
  if(await latest()==='ClearInactiveTeamLeads1792890000000')await db.undoLastMigration();
  if(await latest()==='DriverDocuments1792880000000'){await db.query(`TRUNCATE drivers CASCADE; TRUNCATE driver_sessions, driver_challenges`);await db.undoLastMigration();}
  if(await latest()==='DriverApplications1792870000000'){await db.query(`TRUNCATE drivers CASCADE; TRUNCATE driver_sessions, driver_challenges`);await db.undoLastMigration();}
  if(await latest()==='SafetyDrivers1792860000000'){await db.query(`TRUNCATE drivers CASCADE; DELETE FROM users WHERE role::text LIKE 'SAFETY_%'`);await db.undoLastMigration();}
  if(await latest()==='TeamLeads1792850000000'){await db.query(`UPDATE dispatch_members SET "accountUserId" = NULL; TRUNCATE promotion_requests; DELETE FROM dispatch_events WHERE event LIKE 'PROMOTION_%'; DELETE FROM users WHERE role::text = 'TEAM_LEAD'`);await db.undoLastMigration();}
  if(await latest()==='SupportMembers1792840000000'){await db.query(`TRUNCATE member_support_links; UPDATE invitations SET position = 'DISPATCHER', "supportsMemberId" = NULL WHERE position = 'SUPPORT'; DELETE FROM dispatch_events WHERE event = 'SUPPORT_REASSIGNED'`);await db.undoLastMigration();}
  if(await latest()==='DispatcherContacts1792830000000'){await db.query('TRUNCATE member_contacts');await db.undoLastMigration();}
  if(await latest()==='DispatchTeams1792820000000'){await db.query('TRUNCATE dispatch_events');await db.undoLastMigration();}
  if(await latest()==='ManagedLists1792810000000'){await db.query('TRUNCATE list_events');await db.undoLastMigration();}
  if(await latest()==='Notifications1792800000000'){await db.query('TRUNCATE notification_deliveries,staff_telegram_links,staff_telegram_link_tokens');await db.undoLastMigration();}
  if(await latest()==='EmailMfa1792790000000'){await db.query(`DELETE FROM staff_mfa WHERE method='EMAIL'`);await db.undoLastMigration();}
  if(await latest()==='SavedStaffSignatures1792780000000'){await db.query('TRUNCATE staff_saved_signatures');await db.undoLastMigration();}
  if(await latest()==='CorrectionRejectionAndDeliveryRetry1792770000000'){await db.query('TRUNCATE applicant_update_deliveries');await db.undoLastMigration();}
  if(await latest()==='StaffPasswordChange1792760000000'){await db.query('UPDATE users SET "mustChangePassword"=false');await db.undoLastMigration();}
  if(await latest()==='SignatureMethod1792750000000')await db.undoLastMigration();
  if(await latest()==='OptionalEquipmentTask1792740000000'){await db.query(`DELETE FROM it_onboarding_tasks WHERE key='EQUIPMENT'`);await db.undoLastMigration();}
  if(await latest()==='ApplicantUpdates1792730000000'){await db.query('TRUNCATE applicant_update_deliveries,applicant_update_settings,telegram_link_tokens');await db.undoLastMigration();}
  if(await latest()==='StaffMfa1792720000000'){await db.query('TRUNCATE staff_mfa,staff_mfa_recovery_codes,staff_security_events');await db.undoLastMigration();}
  if(await latest()==='OnboardingDocuments1792710000000'){await db.query('TRUNCATE company_documents,applicant_photos CASCADE');await db.undoLastMigration();}
  if(await latest()==='CompanyEmail1792700000000'){await db.query('TRUNCATE it_onboarding_requests CASCADE');await db.undoLastMigration();}
  if(await latest()==='RetireDemoDeployment1792690000000')await db.undoLastMigration();
  await db.query('TRUNCATE users,staff_sessions,applicant_sessions,login_attempts,demo_mailbox,deployment_activity CASCADE');
  await db.query(`UPDATE deployment_identity SET purpose='production',mode='isolated',"operatorAdminId"=NULL`);
  const [operator]=await db.query(`INSERT INTO users ("firstName","lastName",email,role,status) VALUES ('Real','Owner','owner@company.example','SYSTEM_ADMIN','ACTIVE') RETURNING id,"authVersion"`);
  const [manager]=await db.query(`INSERT INTO users ("firstName","lastName",email,role,status) VALUES ('Fictional','Manager','manager.demo@example.test','DISPATCHER_MANAGER','ACTIVE') RETURNING id`);
  for(const email of extraUsers)await db.query(`INSERT INTO users ("firstName","lastName",email,role,status) VALUES ('Extra','Person',$1,'IT_SPECIALIST','ACTIVE')`,[email]);
  const [inv]=await db.query(`INSERT INTO invitations ("managerId",email,"expectedEmail","tokenHash","mcName","teamLead","jobTitle","expiresAt") VALUES ($1,'applicant.demo@example.test',NULL,repeat('e',64),'Independent','Independent','Dispatcher',now()+interval '7 days') RETURNING id`,[manager.id]);
  await db.query(`INSERT INTO dispatcher_applications ("invitationId","assignedManagerId",status,fields,version,"applicantAccessUntil") VALUES ($1,$2,'DRAFT','{}',1,now()+interval '7 days')`,[inv.id,manager.id]);
  await db.query(`INSERT INTO application_activity ("invitationId",event) VALUES ($1,'INVITATION_CREATED')`,[inv.id]);
  await db.query(`UPDATE deployment_identity SET purpose='demo',mode='starter',"operatorAdminId"=$1`,[operator.id]);
  return operator as {id:string;authVersion:number};
 }
 beforeAll(async()=>{
  if(!new URL(env.DATABASE_URL).pathname.endsWith('_test'))throw new Error('Dedicated _test database required');
  db=await new DataSource(databaseOptions(env)).initialize();await db.runMigrations();
 },30000);
 afterAll(async()=>{
  // Leave the shared test database fully migrated and empty for other suites.
  if(await db.query(`SELECT 1 FROM pg_tables WHERE tablename='deployment_identity'`).then(rows=>rows.length))await db.query(`TRUNCATE users,staff_sessions,applicant_sessions,login_attempts CASCADE; UPDATE deployment_identity SET purpose='production',mode='isolated',"operatorAdminId"=NULL`);
  await db.runMigrations();await db.query('TRUNCATE users,staff_sessions,applicant_sessions,login_attempts CASCADE');await db.destroy();
 });
 it('blocks deployment migrations until the demo marking is removed',async()=>{
  await convertedStarter();
  await expect(db.runMigrations()).rejects.toThrow();
  expect(await latest()).toBe('OptionalApplicantWorkPhone1792680000000');
 });
 it('reports without changing anything in a dry run',async()=>{
  await convertedStarter();
  expect(await retireDemoDatabase(db,false)).toEqual({keptAdministrator:true,deletedStaff:1,invitations:1,applications:1,itRequests:0,notifications:0});
  expect(await count('users')).toBe(2);expect(await count('invitations')).toBe(1);
  expect((await db.query('SELECT purpose FROM deployment_identity'))[0].purpose).toBe('demo');
 });
 it('deletes the fictional data, keeps the operator, unmarks the database and lets the migration finish',async()=>{
  const operator=await convertedStarter();
  await retireDemoDatabase(db,true);
  const users=await db.query('SELECT id,email,role,status,"authVersion" FROM users');
  expect(users).toEqual([{id:operator.id,email:'owner@company.example',role:'SYSTEM_ADMIN',status:'ACTIVE',authVersion:operator.authVersion+1}]);
  for(const table of ['invitations','dispatcher_applications','application_activity','staff_sessions'])expect(await count(table)).toBe(0);
  expect((await db.query('SELECT purpose,mode,"operatorAdminId" FROM deployment_identity'))[0]).toEqual({purpose:'production',mode:'isolated',operatorAdminId:null});
  // Real addresses are accepted again once unmarked, and the deploy migration drops the demo schema.
  await db.query(`INSERT INTO users ("firstName","lastName",email,role,status) VALUES ('Real','Manager','manager@company.example','DISPATCHER_MANAGER','ACTIVE')`);
  await db.runMigrations();
  expect(await latest()).toBe('HelpKeywords1793680000000');
  await expect(retireDemoDatabase(db,false)).rejects.toThrow('no demo marking');
 });
 it('refuses to delete a non-fictional staff account and changes nothing',async()=>{
  const operator=await convertedStarter();
  // Inserted while unmarked would be impossible under the demo triggers; simulate a manual insert anyway.
  await db.query(`UPDATE deployment_identity SET purpose='production',mode='isolated',"operatorAdminId"=NULL`);
  await db.query(`INSERT INTO users ("firstName","lastName",email,role,status) VALUES ('Real','Colleague','colleague@company.example','IT_SPECIALIST','ACTIVE')`);
  await db.query(`UPDATE deployment_identity SET purpose='demo',mode='starter',"operatorAdminId"=$1`,[operator.id]);
  await expect(retireDemoDatabase(db,true)).rejects.toThrow('non-fictional');
  expect(await count('users')).toBe(3);expect(await count('invitations')).toBe(1);
  expect((await db.query('SELECT purpose FROM deployment_identity'))[0].purpose).toBe('demo');
 });
 it('refuses a database that is not marked as the demo',async()=>{
  await convertedStarter();
  await db.query(`UPDATE deployment_identity SET purpose='production',mode='isolated',"operatorAdminId"=NULL`);
  await expect(retireDemoDatabase(db,true)).rejects.toThrow('not marked as the demo');
  expect(await count('invitations')).toBe(1);
 });
});
