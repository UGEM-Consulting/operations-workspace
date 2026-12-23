import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { randomBytes } from 'node:crypto';
import { INestApplication } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { Test } from '@nestjs/testing';
import { TypeOrmModule } from '@nestjs/typeorm';
import { PDFDocument } from 'pdf-lib';
import request from 'supertest';
import { DataSource } from 'typeorm';
import { validateEnvironment } from '../src/config/environment';
import { databaseOptions } from '../src/database/options';
import { configureApp } from '../src/common/configure-app';
import { AuthModule } from '../src/modules/auth/auth.module';
import { installSessions } from '../src/modules/auth/session';
import { hashPassword } from '../src/modules/auth/password';
import { User, Role, UserStatus } from '../src/modules/users/user.entity';
import { InsuranceModule } from '../src/modules/insurance/insurance.module';
import { InsuranceRemindersService, respondStep } from '../src/modules/insurance/reminders';
import { addDays } from '../src/modules/insurance/claims';
import { lossRun } from '../src/modules/reports/loss-run';
import { WITH_HOLDS_SQL } from '../src/modules/retention/rules';
import { usDay } from '../src/modules/safety/screening-rules';
import { accidentDriver } from '../src/modules/updates/accident-alert';
import { claimDueMessage } from '../src/modules/updates/notification-messages';
import { completeMfa, enrolForTest } from './mfa-helpers';
import { contract, expectStaleVersion } from './contracts';
import { jpeg } from './documents.fixtures';
import { undoTo } from './migrations';
import { clearTables } from './clear-tables';
type Agent = ReturnType<typeof request.agent>;
type Key = 'manager' | 'gm' | 'director' | 'staff';
const integration = process.env.TEST_DATABASE_URL ? describe : describe.skip;
async function pdf() {
 const doc = await PDFDocument.create();
 doc.addPage([612, 792]).drawText('Fictional demand letter', { x: 72, y: 700 });
 return Buffer.from(await doc.save()).toString('base64');
}

describe('claim reminders (section 56)', () => {
 it('steps respond-by dates at 7 days, the day before and the day', () => {
  expect([10, 7, 2, 1, 0, -3].map(respondStep)).toEqual([7, 7, 7, 1, 0, 0]);
 });
 it('says only the claim number and the date', () => {
  const text = claimDueMessage({ kind: 'CLAIM_RESPOND', number: 'C-0013', dueOn: '2026-12-12', daysLeft: 2 }, 'https://workspace.example.test/insurance/claims/x');
  expect(text).toContain('C-0013: respond by Dec 12 (in 2 days).');
  expect(claimDueMessage({ kind: 'CLAIM_RESPOND', number: 'C-0013', dueOn: '2026-12-12', daysLeft: 0 }, 'u')).toContain('(today)');
  expect(claimDueMessage({ kind: 'CLAIM_FOOTAGE', number: 'C-0023', dueOn: '2026-12-12', daysLeft: 0 }, 'u')).toContain('Save the dashcam and ELD footage');
 });
});

// Section 56 (approved 2026-12-11): the claims workflow. Fictional MCs, drivers and claims only.
integration('Claims workflow (disposable PostgreSQL)', () => {
 let app: INestApplication, db: DataSource, closeSessions: () => Promise<void>;
 let env: ReturnType<typeof validateEnvironment>, headers: Record<string, string>, mcId: string;
 const storage = mkdtempSync(join(tmpdir(), 'claims-workflow-'));
 const password = randomBytes(24).toString('base64url');
 const users = {} as Record<Key, User>, agents = {} as Record<Key, Agent>;
 const ROLES: Record<Key, Role> = { manager: Role.INSURANCE_CLAIMS_MANAGER, gm: Role.GENERAL_MANAGER, director: Role.SAFETY_MANAGER, staff: Role.SAFETY_STAFF };
 const signIn = async (key: Key) => {
  agents[key] = request.agent(app.getHttpServer());
  const login = await agents[key].post('/api/auth/login').set(headers).send({ email: users[key].email, password }).expect(200);
  if (login.body.mfa) {
   const secret = await enrolForTest(db, env.MFA_ENCRYPTION_KEY!, users[key].id);
   agents[key] = request.agent(app.getHttpServer());
   const again = await agents[key].post('/api/auth/login').set(headers).send({ email: users[key].email, password }).expect(200);
   if (again.body.mfa) expect((await completeMfa(agents[key], headers, db, users[key].id, secret)).status).toBe(200);
  }
 };
 const version = async (id: string) => (await db.query(`SELECT version FROM claims WHERE id = $1`, [id]))[0].version as number;
 const post = (path: string, body: Record<string, unknown>, status: number, key: Key = 'manager') => agents[key].post(`/api/${path}`).set(headers).send(body).expect(status);
 const newClaim = async (body: Record<string, unknown>) => (await post('claims', { mcId, description: 'Fictional claim', ...body }, 201)).body as { id: string; number: string; version: number };

 beforeAll(async () => {
  env = validateEnvironment({ NODE_ENV: 'test', DATABASE_URL: process.env.TEST_DATABASE_URL ?? 'postgresql://localhost/operations_m2_test', CORS_ORIGINS: 'http://localhost:3000',
   WEB_ORIGIN: 'http://localhost:3000', SESSION_SECRET: randomBytes(32).toString('hex'), BFF_SHARED_SECRET: randomBytes(32).toString('hex'), SESSION_TTL_SECONDS: 3600,
   MFA_ENCRYPTION_KEY: randomBytes(32).toString('base64'), STORAGE_DRIVER: 'local', STORAGE_LOCAL_DIR: storage });
  headers = { 'x-workspace-key': env.BFF_SHARED_SECRET, origin: env.WEB_ORIGIN, 'x-csrf-protection': '1' };
  if (!new URL(env.DATABASE_URL).pathname.endsWith('_test')) throw new Error('Dedicated _test database required');
  db = await new DataSource(databaseOptions(env)).initialize(); await db.runMigrations();
  const module = await Test.createTestingModule({ imports: [ConfigModule.forRoot({ isGlobal: true, ignoreEnvFile: true, load: [() => env] }), TypeOrmModule.forRoot(databaseOptions(env)),
   AuthModule, InsuranceModule] }).compile();
  app = module.createNestApplication(); closeSessions = installSessions(app, env); configureApp(app, env.CORS_ORIGINS); await app.init();
 }, 30000);
 beforeEach(async () => {
  await clearTables(db, 'TRUNCATE users, staff_sessions, login_attempts, staff_mfa, mcs, claims, insurance_policies, drivers, insurance_reminders, notification_deliveries, portal_notifications, telegram_group_deliveries CASCADE');
  const passwordHash = await hashPassword(password);
  for (const key of Object.keys(ROLES) as Key[]) {
   users[key] = await db.getRepository(User).save({ firstName: key[0].toUpperCase() + key.slice(1), lastName: 'Example', email: `cw.${key}@example.test`, role: ROLES[key], status: UserStatus.ACTIVE, passwordHash });
  }
  [{ id: mcId }] = await db.query(`INSERT INTO mcs (name, "nameKey", "mcNumber") VALUES ('Northwind Freight', 'northwind freight', '123456') RETURNING id`);
  for (const key of ['manager', 'gm'] as Key[]) await signIn(key);
 });
 afterAll(async () => {
  if (closeSessions) await closeSessions(); if (app) await app.close();
  if (db?.isInitialized) { await clearTables(db, 'TRUNCATE mcs, claims, insurance_policies, drivers, insurance_reminders, notification_deliveries, portal_notifications, users CASCADE'); await db.destroy(); }
  rmSync(storage, { recursive: true, force: true });
 });

 it('keeps key dates, lists claims due in 14 days, and moves to the next date when one is done', async () => {
  const today = usDay('latest');
  const claim = await newClaim({ kind: 'CARGO' });
  // A received date can't be in the future, and the next date comes after the first.
  await post(`claims/${claim.id}/dates`, { version: await version(claim.id), receivedOn: addDays(today, 1) }, 400);
  await post(`claims/${claim.id}/dates`, { version: await version(claim.id), respondBy: addDays(today, 5), nextRespondBy: addDays(today, 2) }, 400);
  await post(`claims/${claim.id}/dates`, { version: await version(claim.id), receivedOn: today, insurerNotifiedOn: today, insurerNotifiedHow: 'Online form',
   respondBy: addDays(today, 5), respondWhat: 'Acknowledge in writing', nextRespondBy: addDays(today, 100), nextRespondWhat: 'Pay or decline' }, 200);
  const list = (await agents.manager.get('/api/claims?status=DUE').set(headers).expect(200)).body;
  expect(list.counts.DUE).toBe(1);
  expect(list.items.map((item: { id: string; dueOn: string }) => [item.id, item.dueOn])).toEqual([[claim.id, addDays(today, 5)]]);
  await post(`claims/${claim.id}/respond-done`, { version: await version(claim.id) }, 200);
  const [row] = await db.query(`SELECT to_char("respondBy", 'YYYY-MM-DD') AS "respondBy", "respondWhat", "nextRespondBy" FROM claims WHERE id = $1`, [claim.id]);
  expect(row).toEqual({ respondBy: addDays(today, 100), respondWhat: 'Pay or decline', nextRespondBy: null });
  expect((await agents.manager.get('/api/claims?status=DUE').set(headers).expect(200)).body.counts.DUE).toBe(0);
  // The reminder job records a step once and queues the claims manager's alert (the GM only while there is no claims manager).
  await post(`claims/${claim.id}/dates`, { version: await version(claim.id), respondBy: addDays(today, 1), nextRespondBy: '' }, 200);
  const reminders = app.get(InsuranceRemindersService);
  await reminders.run(); await reminders.run();
  const queued = await db.query(`SELECT d."recipientId", r.step FROM notification_deliveries d JOIN insurance_reminders r ON r.id = d."referenceId" WHERE d.kind = 'CLAIM_DUE' AND r.kind = 'CLAIM_RESPOND'`);
  expect(queued).toEqual([{ recipientId: users.manager.id, step: 1 }]);
 });

 it('refuses a policy that wasn’t in force on the day, and offers the one that was', async () => {
  const [old] = await db.query(`INSERT INTO insurance_policies ("mcId", kind, insurer, "policyNumber", "effectiveOn", "expiresOn") VALUES ($1, 'CARGO', 'Harbor Mutual', 'HM-OLD', '2025-03-01', '2026-03-01') RETURNING id`, [mcId]);
  const [current] = await db.query(`INSERT INTO insurance_policies ("mcId", kind, insurer, "policyNumber", "effectiveOn", "expiresOn") VALUES ($1, 'CARGO', 'Harbor Mutual', 'HM-NEW', '2026-03-01', '2027-03-01') RETURNING id`, [mcId]);
  const refused = await post('claims', { kind: 'CARGO', mcId, description: 'Wet load', occurredOn: '2026-11-20', policyId: old.id }, 400);
  expect(refused.body.reason).toBe('NOT_IN_FORCE');
  expect(refused.body.inForce).toEqual({ id: current.id, policyNumber: 'HM-NEW' });
  const claim = await newClaim({ kind: 'CARGO', occurredOn: '2026-11-20', policyId: current.id });
  // Changing the day alone is checked too.
  await agents.manager.patch(`/api/claims/${claim.id}`).set(headers).send({ version: await version(claim.id), occurredOn: '2026-02-01' }).expect(400);
  // With no day yet, any of the MC's policies.
  await newClaim({ kind: 'CARGO', policyId: old.id });
  expect((await agents.manager.get(`/api/claims/${claim.id}`).set(headers).expect(200)).body.policyInForce).toBe(true);
 });

 it('finds a possible duplicate by driver or truck within 3 days, or the same load', async () => {
  const first = await newClaim({ kind: 'CARGO', occurredOn: '2026-11-28', driverName: 'Sam  Rivera', truckNumber: '#112', loadNumber: '448812' });
  const ask = async (query: string) => (await agents.manager.get(`/api/claims/duplicates?${query}`).set(headers).expect(200)).body.items.map((item: { id: string }) => item.id);
  expect(await ask('driverName=sam%20rivera&occurredOn=2026-11-30')).toEqual([first.id]);
  expect(await ask('truckNumber=112&occurredOn=2026-12-01')).toEqual([first.id]);
  expect(await ask('truckNumber=112&occurredOn=2026-12-05')).toEqual([]);
  expect(await ask('loadNumber=448812')).toEqual([first.id]);
  expect(await ask(`loadNumber=448812&excludeId=${first.id}`)).toEqual([]);
 });

 it('records Denied and Reopened with a reason, counts the new statuses as open, and gives a reopened claim the fuller list', async () => {
  const claim = await newClaim({ kind: 'CARGO' });
  await db.query(`UPDATE claims SET "evidenceVersion" = 1 WHERE id = $1`, [claim.id]);
  await post(`claims/${claim.id}/status`, { version: await version(claim.id), status: 'DENIED' }, 400);
  await post(`claims/${claim.id}/status`, { version: await version(claim.id), status: 'REOPENED', note: 'Back' }, 400);
  await post(`claims/${claim.id}/status`, { version: await version(claim.id), status: 'DENIED', note: 'Insurer says not covered' }, 200);
  expect((await agents.manager.get('/api/claims?status=ACTIVE').set(headers).expect(200)).body.items).toEqual([]);
  await post(`claims/${claim.id}/status`, { version: await version(claim.id), status: 'REOPENED', note: 'Supplemental claim' }, 200);
  const detail = (await agents.manager.get(`/api/claims/${claim.id}`).set(headers).expect(200)).body;
  expect(detail.claim.evidenceVersion).toBe(2);
  expect(detail.evidence.map((item: { item: string }) => item.item)).toContain('SEAL_NUMBERS');
  // In suit straight from Reopened needs what filing needs; once filed again it moves on.
  await post(`claims/${claim.id}/status`, { version: await version(claim.id), status: 'IN_SUIT' }, 400);
  await db.query(`UPDATE claims SET status = 'FILED', "insurerClaimNumber" = 'HM-77', adjuster = 'Fictional Adjuster' WHERE id = $1`, [claim.id]);
  for (const status of ['IN_SUIT', 'RECOVERING']) await post(`claims/${claim.id}/status`, { version: await version(claim.id), status }, 200);
  const active = (await agents.manager.get('/api/claims?status=ACTIVE').set(headers).expect(200)).body;
  expect(active.items.map((item: { id: string }) => item.id)).toEqual([claim.id]);
  expect(active.counts.RECOVERING).toBe(1);
 });

 it('records the reserve, why the driver is charged and a dispute, and keeps them for an older page', async () => {
  const claim = await newClaim({ kind: 'AUTO_LIABILITY' });
  await post(`claims/${claim.id}/reserve`, { version: await version(claim.id), amount: 18000 }, 400);
  await post(`claims/${claim.id}/reserve`, { version: await version(claim.id), amount: 18000, on: usDay('latest'), source: 'Adjuster’s email' }, 200);
  await post(`claims/${claim.id}/charge`, { version: await version(claim.id), decision: 'CHARGE', amount: 2500, basis: 'LEASE', basisDetail: 'Clause 7.2', toldOn: usDay('latest'), toldHow: 'IN_PERSON', disputed: true, disputeNote: 'Says the car cut in' }, 200);
  // An older page sends only the decision and amount: the reason, the day told and the dispute stay.
  await post(`claims/${claim.id}/charge`, { version: await version(claim.id), decision: 'CHARGE', amount: 2000 }, 200);
  const [row] = await db.query(`SELECT "reserveAmount"::float AS reserve, "chargeBasis", "chargeBasisDetail", "driverToldHow", disputed, "disputeNote" FROM claims WHERE id = $1`, [claim.id]);
  expect(row).toEqual({ reserve: 18000, chargeBasis: 'LEASE', chargeBasisDetail: 'Clause 7.2', driverToldHow: 'IN_PERSON', disputed: true, disputeNote: 'Says the car cut in' });
  const charges = (await agents.manager.get('/api/claims/charges').set(headers).expect(200)).body;
  expect([charges.notTold, charges.disputed]).toEqual([0, 1]);
  // Not charging clears them.
  await post(`claims/${claim.id}/charge`, { version: await version(claim.id), decision: 'NO_CHARGE', reason: 'Not preventable' }, 200);
  expect((await db.query(`SELECT "chargeBasis", disputed FROM claims WHERE id = $1`, [claim.id]))[0]).toEqual({ chargeBasis: null, disputed: false });
 });

 it('keeps correspondence with a copy, and a litigation hold stops anything coming off the claim and holds the driver’s records', async () => {
  const [driver] = await db.query(`INSERT INTO drivers ("firstName", "lastName", phone, "phoneKey", email, "driverType", status, "clearedAt", "closedAt") VALUES ('Rae', 'Cole', '202 555 0170', '2025550170', 'rae.cole@example.test', 'COMPANY', 'LEFT', now() - interval '5 years', now() - interval '4 years') RETURNING id`);
  const claim = await newClaim({ kind: 'CARGO' });
  await db.query(`UPDATE claims SET "driverId" = $2 WHERE id = $1`, [claim.id, driver.id]);
  await post(`claims/${claim.id}/correspondence`, { version: await version(claim.id), direction: 'RECEIVED', on: usDay('latest'), party: 'BROKER', what: 'FORMAL_CLAIM', amount: 4850, file: await pdf(), fileName: 'Demand.pdf', setReceived: true }, 200);
  let detail = (await agents.manager.get(`/api/claims/${claim.id}`).set(headers).expect(200)).body;
  expect(detail.claim.receivedOn).toBe(usDay('latest'));
  expect(detail.correspondence).toHaveLength(1);
  expect(detail.files.map((file: { item: string; name: string }) => [file.item, file.name])).toEqual([['FORMAL_CLAIM', 'Demand.pdf']]);
  await post(`claims/${claim.id}/files`, { version: await version(claim.id), photo: jpeg().toString('base64') }, 200);
  await post(`claims/${claim.id}/payments`, { version: await version(claim.id), payer: 'INSURANCE', amount: 100 }, 200);
  await post(`claims/${claim.id}/hold`, { version: await version(claim.id), on: true }, 400);
  await post(`claims/${claim.id}/hold`, { version: await version(claim.id), on: true, reason: 'Suit expected' }, 200);
  detail = (await agents.manager.get(`/api/claims/${claim.id}`).set(headers).expect(200)).body;
  const refused = await post(`claims/${claim.id}/files/${detail.files[1].id}/remove`, { version: detail.claim.version }, 409);
  expect(refused.body.reason).toBe('ON_HOLD');
  await post(`claims/${claim.id}/payments/${detail.payments[0].id}/remove`, { version: detail.claim.version }, 409);
  await post(`claims/${claim.id}/correspondence/${detail.correspondence[0].id}/remove`, { version: detail.claim.version }, 409);
  // Keeping records holds the driver while the claim is held: a rule of its own, not a person hold.
  const [held] = await db.query(`${WITH_HOLDS_SQL} WHERE c.id = $2`, [usDay('latest'), driver.id]);
  expect(held).toMatchObject({ holdId: null, heldByClaim: detail.claim.numberLabel });
  await post(`claims/${claim.id}/hold`, { version: await version(claim.id), on: false }, 200);
  expect((await db.query(`${WITH_HOLDS_SQL} WHERE c.id = $2`, [usDay('latest'), driver.id]))[0].heldByClaim).toBeNull();
  await post(`claims/${claim.id}/correspondence/${detail.correspondence[0].id}/remove`, { version: await version(claim.id) }, 200);
 });

 it('asks to save the footage at once for an accident or our truck, and counts it once it’s marked saved', async () => {
  const claim = await newClaim({ kind: 'OWN_EQUIPMENT' });
  expect(await db.query(`SELECT r.kind, r.step FROM insurance_reminders r WHERE r."recordId" = $1`, [claim.id])).toEqual([{ kind: 'CLAIM_FOOTAGE', step: 0 }]);
  expect((await agents.manager.get('/api/claims?status=DUE').set(headers).expect(200)).body.counts.DUE).toBe(1);
  await post(`claims/${claim.id}/footage`, { version: await version(claim.id), note: '' }, 400);
  await post(`claims/${claim.id}/footage`, { version: await version(claim.id), note: 'Samsara event, Nov 21 14:02' }, 200);
  const detail = (await agents.manager.get(`/api/claims/${claim.id}`).set(headers).expect(200)).body;
  expect(detail.evidence.find((item: { item: string }) => item.item === 'FOOTAGE').state).toBe('HAVE');
  expect(detail.claim.footageDue).toBe(false);
  // A cargo claim never asks for footage.
  const cargo = await newClaim({ kind: 'CARGO' });
  await post(`claims/${cargo.id}/footage`, { version: await version(cargo.id), note: 'x' }, 400);
 });

 it('tells Safety once when a claim is an accident, and links or asks for Safety’s incident', async () => {
  const [driver] = await db.query(`INSERT INTO drivers ("firstName", "lastName", phone, "phoneKey", email, "driverType", status, "clearedAt") VALUES ('Jo', 'Kim', '202 555 0171', '2025550171', 'jo.kim@example.test', 'COMPANY', 'CLEARED', now() - interval '90 days') RETURNING id`);
  await db.query(`INSERT INTO driver_owners ("driverId", "ownerId", "startedAt") VALUES ($1, $2, now() - interval '60 days')`, [driver.id, users.staff.id]);
  const claim = await newClaim({ kind: 'AUTO_LIABILITY', occurredOn: addDays(usDay('latest'), -10) });
  // No driver linked yet: the Safety Director and the GM.
  const alerted = async () => (await db.query(`SELECT "recipientId" FROM notification_deliveries WHERE kind = 'ACCIDENT_REPORTED' ORDER BY "recipientId"`)).map((row: { recipientId: string }) => row.recipientId);
  expect(await alerted()).toEqual([users.director.id, users.gm.id].sort());
  await agents.manager.patch(`/api/claims/${claim.id}`).set(headers).send({ version: await version(claim.id), kind: 'CARGO' }).expect(200);
  await agents.manager.patch(`/api/claims/${claim.id}`).set(headers).send({ version: await version(claim.id), kind: 'AUTO_LIABILITY' }).expect(200);
  expect(await alerted()).toHaveLength(2);
  await post(`claims/${claim.id}/link`, { version: await version(claim.id), driverId: driver.id }, 200);
  expect((await agents.manager.get(`/api/claims/${claim.id}/incidents`).set(headers).expect(200)).body).toEqual({ items: [], canAsk: true });
  await post(`claims/${claim.id}/incident/ask`, { version: await version(claim.id) }, 200);
  await post(`claims/${claim.id}/incident/ask`, { version: await version(claim.id) }, 409);
  expect(await db.query(`SELECT "recipientId" FROM notification_deliveries WHERE kind = 'INCIDENT_ASKED'`)).toEqual([{ recipientId: users.staff.id }]);
  expect(await db.query(`SELECT "recipientId", kind FROM portal_notifications WHERE "driverId" = $1`, [driver.id])).toEqual([{ recipientId: users.staff.id, kind: 'CLAIM_ACCIDENT_TO_RECORD' }]);
  // Safety records it (here straight in the table), and the claims team links it: kind, day, state, line and preventability only.
  const [incident] = await db.query(`INSERT INTO driver_incidents ("driverId", kind, "occurredOn", state, summary, preventable, injuries, fatalities, "towAway", note) VALUES ($1, 'ACCIDENT', $2, 'OK', 'Lane change, struck a car', 'YES', false, false, false, 'Private Safety note') RETURNING id`, [driver.id, addDays(usDay('latest'), -9)]);
  const found = (await agents.manager.get(`/api/claims/${claim.id}/incidents`).set(headers).expect(200)).body;
  expect(found.items).toEqual([{ id: incident.id, kind: 'ACCIDENT', occurredOn: addDays(usDay('latest'), -9), state: 'OK', summary: 'Lane change, struck a car', preventable: 'YES' }]);
  await post(`claims/${claim.id}/incident`, { version: await version(claim.id), incidentId: incident.id }, 200);
  const detail = (await agents.manager.get(`/api/claims/${claim.id}`).set(headers).expect(200)).body;
  expect(detail.incident).toMatchObject({ id: incident.id, preventable: 'YES' });
  expect(JSON.stringify(detail)).not.toContain('Private Safety note');
 });

 it('after review: footage only for new claims and kind changes, the hold keeps the mark, filing checks for In suit, and input checks', async () => {
  // A claim from before section 56 (or the spreadsheet) never asks for footage; changing a new one to an accident asks at once.
  const old = await newClaim({ kind: 'OWN_EQUIPMENT' });
  await db.query(`UPDATE claims SET "footageAskedAt" = NULL WHERE id = $1`, [old.id]);
  await db.query(`DELETE FROM insurance_reminders`);
  expect((await agents.manager.get('/api/claims?status=DUE').set(headers).expect(200)).body.counts.DUE).toBe(0);
  const cargo = await newClaim({ kind: 'CARGO' });
  await agents.manager.patch(`/api/claims/${cargo.id}`).set(headers).send({ version: await version(cargo.id), kind: 'OWN_EQUIPMENT' }).expect(200);
  expect(await db.query(`SELECT kind, step FROM insurance_reminders WHERE "recordId" = $1`, [cargo.id])).toEqual([{ kind: 'CLAIM_FOOTAGE', step: 0 }]);
  // The note is required (null takes the mark off), and a held claim keeps its mark.
  await post(`claims/${cargo.id}/footage`, { version: await version(cargo.id) }, 400);
  await post(`claims/${cargo.id}/footage`, { version: await version(cargo.id), note: 'Samsara' }, 200);
  await post(`claims/${cargo.id}/hold`, { version: await version(cargo.id), on: true, reason: 'Suit expected' }, 200);
  expect((await post(`claims/${cargo.id}/footage`, { version: await version(cargo.id), note: null }, 409)).body.reason).toBe('ON_HOLD');
  // Open straight to In suit or Recovering needs what filing needs.
  const suit = await newClaim({ kind: 'CARGO' });
  await post(`claims/${suit.id}/status`, { version: await version(suit.id), status: 'IN_SUIT' }, 400);
  await post(`claims/${suit.id}/status`, { version: await version(suit.id), status: 'RECOVERING' }, 400);
  // A reserve says its amount or clears it; an impossible date is refused.
  await post(`claims/${suit.id}/reserve`, { version: await version(suit.id), on: usDay('latest') }, 400);
  await agents.manager.get('/api/claims/duplicates?occurredOn=2026-02-31').set(headers).expect(400);
  // A cargo claim has nothing to do with Safety's incidents.
  const [driver] = await db.query(`INSERT INTO drivers ("firstName", "lastName", phone, "phoneKey", email, "driverType", status, "clearedAt") VALUES ('Lee', 'Park', '202 555 0172', '2025550172', 'lee.park@example.test', 'COMPANY', 'CLEARED', now() - interval '90 days') RETURNING id`);
  await db.query(`UPDATE claims SET "driverId" = $2 WHERE id = $1`, [suit.id, driver.id]);
  expect((await agents.manager.get(`/api/claims/${suit.id}/incidents`).set(headers).expect(200)).body.canAsk).toBe(false);
  await post(`claims/${suit.id}/incident/ask`, { version: await version(suit.id) }, 400);
 });

 it('after the second review: a filed claim keeps its footage mark, a new driver or kind takes Safety’s link off, and other checks', async () => {
  // Taking the mark off a filed claim whose footage counted through it is refused, as removing a file is.
  const filed = await newClaim({ kind: 'OWN_EQUIPMENT' });
  await post(`claims/${filed.id}/footage`, { version: await version(filed.id), note: 'Samsara' }, 200);
  await db.query(`UPDATE claims SET status = 'FILED', "insurerClaimNumber" = 'HM-1', adjuster = 'Fictional Adjuster', "evidenceNotNeeded" = ARRAY['PHOTOS','REPAIR_QUOTE','STATEMENT','FINAL_INVOICE','TOW_BILL','OTHER_PARTY','POLICE_REPORT'] WHERE id = $1`, [filed.id]);
  const refused = await agents.manager.post(`/api/claims/${filed.id}/footage`).set(headers).send({ version: await version(filed.id), note: null });
  expect(refused.status).toBe(409);
  // Linking an incident says which one, or null to take it off.
  await post(`claims/${filed.id}/incident`, { version: await version(filed.id) }, 400);
  // A claim asked about driver A, then given driver B: the ask and the link come off, with a timeline entry.
  const [a] = await db.query(`INSERT INTO drivers ("firstName", "lastName", phone, "phoneKey", email, "driverType", status, "clearedAt") VALUES ('Ana', 'Ray', '202 555 0173', '2025550173', 'ana.ray@example.test', 'COMPANY', 'CLEARED', now() - interval '90 days') RETURNING id`);
  const [b] = await db.query(`INSERT INTO drivers ("firstName", "lastName", phone, "phoneKey", email, "driverType", status, "clearedAt") VALUES ('Ben', 'Ray', '202 555 0174', '2025550174', 'ben.ray@example.test', 'COMPANY', 'CLEARED', now() - interval '90 days') RETURNING id`);
  const claim = await newClaim({ kind: 'AUTO_LIABILITY' });
  await post(`claims/${claim.id}/link`, { version: await version(claim.id), driverId: a.id }, 200);
  await post(`claims/${claim.id}/incident/ask`, { version: await version(claim.id) }, 200);
  await post(`claims/${claim.id}/link`, { version: await version(claim.id), driverId: b.id }, 200);
  expect((await db.query(`SELECT "incidentAskedAt", "incidentId" FROM claims WHERE id = $1`, [claim.id]))[0]).toEqual({ incidentAskedAt: null, incidentId: null });
  expect((await db.query(`SELECT metadata FROM claim_events WHERE "claimId" = $1 AND event = 'INCIDENT_LINKED'`, [claim.id]))[0].metadata).toEqual({ linked: false, why: 'driver', incident: false, asked: true });
  // The same when it stops being an accident.
  await post(`claims/${claim.id}/incident/ask`, { version: await version(claim.id) }, 200);
  await agents.manager.patch(`/api/claims/${claim.id}`).set(headers).send({ version: await version(claim.id), kind: 'CARGO' }).expect(200);
  expect((await db.query(`SELECT "incidentAskedAt" FROM claims WHERE id = $1`, [claim.id]))[0].incidentAskedAt).toBeNull();
  // A sheet's lawsuit or subrogation row comes in Open, marked to check.
  const check = (await agents.manager.post('/api/claims/import/check').set(headers).send({ rows: [
   { row: 2, kind: 'CARGO', mc: 'Northwind Freight', occurredOn: '11/02/26', driver: 'Sam 112', description: 'Wet load', status: 'Lawsuit' },
   { row: 3, kind: 'CARGO', mc: 'Northwind Freight', occurredOn: '11/03/26', driver: 'Kai 61', description: 'Shortage', status: 'Subrogation' }] }).expect(200)).body;
  expect(check.rows.map((row: { status: string; check: string[] }) => [row.status, row.check.some(line => line.includes('insurer’s number'))])).toEqual([['OPEN', true], ['OPEN', true]]);
  // A correspondence copy removed from Photos and files no longer offers View.
  const letter = await newClaim({ kind: 'CARGO' });
  await post(`claims/${letter.id}/correspondence`, { version: await version(letter.id), direction: 'RECEIVED', on: usDay('latest'), party: 'BROKER', what: 'FORMAL_CLAIM', file: await pdf(), fileName: 'Demand.pdf' }, 200);
  let detail = (await agents.manager.get(`/api/claims/${letter.id}`).set(headers).expect(200)).body;
  await post(`claims/${letter.id}/files/${detail.files[0].id}/remove`, { version: detail.claim.version }, 200);
  detail = (await agents.manager.get(`/api/claims/${letter.id}`).set(headers).expect(200)).body;
  expect(detail.correspondence[0]).toMatchObject({ fileId: null, fileName: null });
  // A rollback refuses while a value is recorded alone, here only a dispute note.
  await clearTables(db, `TRUNCATE claims, insurance_reminders, notification_deliveries, portal_notifications, telegram_group_deliveries CASCADE`);
  const quiet = await newClaim({ kind: 'CARGO' });
  await db.query(`UPDATE claims SET "disputeNote" = 'Fictional note' WHERE id = $1`, [quiet.id]);
  await undoTo(db, 'ClaimsWorkflow1793660000000'); // every newer migration, with nothing recorded
  await expect(db.undoLastMigration()).rejects.toThrow('Refusing to roll back');
  await db.runMigrations();
 });

 it('after the third review: a held claim keeps its driver, alerts without a bot are skipped, and other checks', async () => {
  const [a] = await db.query(`INSERT INTO drivers ("firstName", "lastName", phone, "phoneKey", email, "driverType", status, "clearedAt") VALUES ('Cy', 'Lee', '202 555 0175', '2025550175', 'cy.lee@example.test', 'COMPANY', 'CLEARED', now() - interval '90 days') RETURNING id`);
  const [b] = await db.query(`INSERT INTO drivers ("firstName", "lastName", phone, "phoneKey", email, "driverType", status, "clearedAt") VALUES ('Di', 'Lee', '202 555 0176', '2025550176', 'di.lee@example.test', 'COMPANY', 'CLEARED', now() - interval '90 days') RETURNING id`);
  await db.query(`INSERT INTO driver_owners ("driverId", "ownerId", "startedAt") VALUES ($1, $2, now() - interval '60 days')`, [a.id, users.staff.id]);
  // A held claim's driver can't be changed or unlinked; a first link is fine, and so is a change once the hold ends.
  const claim = await newClaim({ kind: 'CARGO', loadNumber: 'LD  4410', truckNumber: '#T  12', occurredOn: addDays(usDay('latest'), -2) });
  await post(`claims/${claim.id}/hold`, { version: await version(claim.id), on: true, reason: 'Suit expected' }, 200);
  await post(`claims/${claim.id}/link`, { version: await version(claim.id), driverId: a.id }, 200);
  expect((await post(`claims/${claim.id}/link`, { version: await version(claim.id), driverId: b.id }, 409)).body.reason).toBe('ON_HOLD');
  await post(`claims/${claim.id}/link`, { version: await version(claim.id), driverId: null }, 409);
  await post(`claims/${claim.id}/link`, { version: await version(claim.id), driverId: a.id }, 200);
  await post(`claims/${claim.id}/hold`, { version: await version(claim.id), on: false }, 200);
  await post(`claims/${claim.id}/link`, { version: await version(claim.id), driverId: b.id }, 200);
  // A load or truck number with spaces doubled is still a possible duplicate.
  const loads = (await agents.manager.get(`/api/claims/duplicates?loadNumber=${encodeURIComponent('ld 4410')}`).set(headers).expect(200)).body;
  expect(loads.items.map((item: { id: string }) => item.id)).toEqual([claim.id]);
  const trucks = (await agents.manager.get(`/api/claims/duplicates?truckNumber=${encodeURIComponent('T 12')}&occurredOn=${usDay('latest')}`).set(headers).expect(200)).body;
  expect(trucks.items.map((item: { id: string }) => item.id)).toEqual([claim.id]);
  // No Telegram bot here: Safety's alerts are recorded as skipped, never retried.
  const accident = await newClaim({ kind: 'AUTO_LIABILITY' });
  await post(`claims/${accident.id}/link`, { version: await version(accident.id), driverId: a.id }, 200);
  await post(`claims/${accident.id}/incident/ask`, { version: await version(accident.id) }, 200);
  expect(await db.query(`SELECT DISTINCT status, "failureCode" FROM notification_deliveries WHERE kind IN ('ACCIDENT_REPORTED', 'INCIDENT_ASKED')`)).toEqual([{ status: 'SKIPPED', failureCode: 'DISABLED' }]);
  // A report taken into a claim follows the claim's driver, not the group's.
  const [chat] = await db.query(`INSERT INTO claim_chats ("chatId", title, purpose, "driverId") VALUES ($1, 'Truck 12 · Di Lee', 'DRIVER', $2) RETURNING id`, [`-${Date.now()}`, b.id]);
  const [report] = await db.query(`INSERT INTO claim_reports ("chatId", how, status, "claimId") VALUES ($1, 'COMMAND', 'CLAIMED', $2) RETURNING id`, [chat.id, accident.id]);
  expect(await accidentDriver(db, report.id)).toBe(a.id);
  // The import names every status it reads.
  const check = (await agents.manager.post('/api/claims/import/check').set(headers).send({ rows: [{ row: 2, kind: 'CARGO', mc: 'Northwind Freight', occurredOn: '11/02/26', driver: 'Sam 112', description: 'Wet load', status: 'Pending review' }] }).expect(200)).body;
  expect(check.rows[0].problems.join(' ')).toContain('Denied, Reopened');
  // A claim with no policy counts in one policy year when the MC's policies overlap: its own kind's first.
  await db.query(`INSERT INTO insurance_policies ("mcId", kind, insurer, "policyNumber", "effectiveOn", "expiresOn") VALUES ($1, 'AUTO_LIABILITY', 'Harbor Mutual', 'AL-1', '2026-01-01', '2027-01-01'), ($1, 'CARGO', 'Harbor Mutual', 'CG-1', '2026-07-01', '2027-07-01')`, [mcId]);
  const cargo = await newClaim({ kind: 'CARGO', occurredOn: '2026-09-10' });
  const auto = await newClaim({ kind: 'AUTO_LIABILITY', occurredOn: '2026-09-11' });
  const ids = async (from: string) => (await lossRun(db, { mcId, from })).items.map(item => item.id);
  const mine = (list: string[]) => list.filter(id => id === cargo.id || id === auto.id);
  expect(mine(await ids('2026-07-01'))).toEqual([cargo.id]);
  expect(mine(await ids('2026-01-01'))).toEqual([auto.id]);
 });

 it('after the fourth review: footage counts from when it was asked for, the loss run tells same-day years apart, and what is due next needs its date', async () => {
  // A cargo claim made weeks ago and changed to our truck today is due tomorrow, not weeks overdue.
  const claim = await newClaim({ kind: 'CARGO' });
  await db.query(`UPDATE claims SET "createdAt" = now() - interval '19 days' WHERE id = $1`, [claim.id]);
  await agents.manager.patch(`/api/claims/${claim.id}`).set(headers).send({ version: await version(claim.id), kind: 'OWN_EQUIPMENT' }).expect(200);
  const due = (await agents.manager.get('/api/claims?status=DUE').set(headers).expect(200)).body;
  expect(due.items.find((item: { id: string }) => item.id === claim.id).dueOn).toBe(addDays(usDay('latest'), 1));
  // Twelve hours after it was asked for (not after the claim started), the second footage reminder goes.
  await db.query(`UPDATE claims SET "footageAskedAt" = now() - interval '13 hours' WHERE id = $1`, [claim.id]);
  await app.get(InsuranceRemindersService).run();
  expect((await db.query(`SELECT step FROM insurance_reminders WHERE "recordId" = $1 AND kind = 'CLAIM_FOOTAGE' ORDER BY step`, [claim.id])).map((row: { step: number }) => row.step)).toEqual([0, 12]);
  // What is due next needs the next date.
  await post(`claims/${claim.id}/dates`, { version: await version(claim.id), respondBy: addDays(usDay('latest'), 5), nextRespondWhat: 'Pay or decline' }, 400);
  // Two policy years starting the same day: the last day picks the one asked for.
  await db.query(`INSERT INTO insurance_policies ("mcId", kind, insurer, "policyNumber", "effectiveOn", "expiresOn") VALUES ($1, 'CARGO', 'Harbor Mutual', 'CG-2', '2026-01-01', '2027-01-01'), ($1, 'AUTO_LIABILITY', 'Harbor Mutual', 'AL-2', '2026-01-01', '2026-07-01')`, [mcId]);
  expect((await lossRun(db, { mcId, from: '2026-01-01', to: '2026-07-01' })).period).toEqual({ from: '2026-01-01', to: '2026-07-01' });
  expect((await lossRun(db, { mcId, from: '2026-01-01', to: '2027-01-01' })).period).toEqual({ from: '2026-01-01', to: '2027-01-01' });
 });

 it('builds the loss run per MC and policy year, counting reserves of open claims only', async () => {
  const [policy] = await db.query(`INSERT INTO insurance_policies ("mcId", kind, insurer, "policyNumber", "effectiveOn", "expiresOn") VALUES ($1, 'CARGO', 'Harbor Mutual', 'HM-1', '2026-03-01', '2027-03-01') RETURNING id`, [mcId]);
  const open = await newClaim({ kind: 'CARGO', occurredOn: '2026-11-20', policyId: policy.id });
  const settled = await newClaim({ kind: 'CARGO', occurredOn: '2026-06-03', policyId: policy.id });
  await newClaim({ kind: 'CARGO', occurredOn: '2025-12-01' });
  await post(`claims/${open.id}/reserve`, { version: await version(open.id), amount: 5000, on: usDay('latest') }, 200);
  await post(`claims/${settled.id}/reserve`, { version: await version(settled.id), amount: 900, on: usDay('latest') }, 200);
  await post(`claims/${settled.id}/payments`, { version: await version(settled.id), payer: 'INSURANCE', amount: 1200 }, 200);
  await post(`claims/${settled.id}/status`, { version: await version(settled.id), status: 'SETTLED' }, 200);
  const run = await lossRun(db, { mcId });
  expect(run.period).toEqual({ from: '2026-03-01', to: '2027-03-01' });
  expect(run.items.map(item => item.id).sort()).toEqual([open.id, settled.id].sort());
  expect(run.totals).toMatchObject({ claims: 2, open: 1, closed: 1, openReserves: 5000 });
  expect(run.totals!.paid.INSURANCE).toBe(1200);
 });
 // Versions (review log check 2; helpers in contracts.ts): every claim save from an older version is refused and changes nothing.
 contract('claims: edit, status, note, payment, dates and hold from an older version are refused and change nothing', async () => {
  const claim = await newClaim({ kind: 'CARGO' });
  const stale = claim.version;
  const url = `/api/claims/${claim.id}`;
  await agents.manager.patch(url).set(headers).send({ version: stale, description: 'Moved on in another tab' }).expect(200);
  const detail = async () => (await agents.manager.get(url).set(headers).expect(200)).body as unknown;
  await expectStaleVersion(() => agents.manager.patch(url).set(headers).send({ version: stale, description: 'From an older tab' }), detail);
  await expectStaleVersion(() => post(`claims/${claim.id}/status`, { version: stale, status: 'DENIED', note: 'Not covered' }, 409), detail);
  await expectStaleVersion(() => post(`claims/${claim.id}/notes`, { version: stale, note: 'From an older tab' }, 409), detail);
  await expectStaleVersion(() => post(`claims/${claim.id}/payments`, { version: stale, payer: 'INSURANCE', amount: 100 }, 409), detail);
  await expectStaleVersion(() => post(`claims/${claim.id}/dates`, { version: stale, respondBy: addDays(usDay('latest'), 5) }, 409), detail);
  await expectStaleVersion(() => post(`claims/${claim.id}/hold`, { version: stale, on: true, reason: 'Suit expected' }, 409), detail);
 });
});
