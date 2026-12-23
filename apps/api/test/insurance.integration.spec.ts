import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createHash, randomBytes } from 'node:crypto';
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
import { InsuranceRemindersService, reminderStep } from '../src/modules/insurance/reminders';
import { ClaimVideoUploadsService } from '../src/modules/insurance/claim-video-uploads';
import { usDay } from '../src/modules/safety/screening-rules';
import { readDate, readMoney, splitBroker, splitDriver } from '../src/modules/insurance/claims-import';
import { completeMfa, enrolForTest } from './mfa-helpers';
import { jpeg } from './documents.fixtures';
import { clearTables } from './clear-tables';
type Agent = ReturnType<typeof request.agent>;
type Key = 'manager' | 'gm' | 'dispatch' | 'viewer';
const integration = process.env.TEST_DATABASE_URL ? describe : describe.skip;
async function pdf(pages = 1, label = 'Fictional test document') {
  const doc = await PDFDocument.create();
  for (let i = 0; i < pages; i++) doc.addPage([612, 792]).drawText(`${label} page ${i + 1}`, { x: 72, y: 700 });
  return Buffer.from(await doc.save()).toString('base64');
}
const binary = (res: request.Response, callback: (error: Error | null, body: Buffer) => void) => { const chunks: Buffer[] = []; res.on('data', (chunk: Buffer) => chunks.push(chunk)); res.on('end', () => callback(null, Buffer.concat(chunks))); };

describe('reading a claims spreadsheet', () => {
  it('splits a driver and truck, a broker and its contact, and reads dates and amounts', () => {
    expect(splitDriver('Sam 112')).toEqual({ driverName: 'Sam', truckNumber: '112' });
    expect(splitDriver('#207 Jo Kim')).toEqual({ driverName: 'Jo Kim', truckNumber: '207' });
    expect(splitDriver('')).toEqual({ driverName: null, truckNumber: null });
    expect(splitBroker('Acme Logistics 312-555-0147')).toEqual({ broker: 'Acme Logistics', brokerContact: '312-555-0147' });
    expect(splitBroker('Northbound claims@northbound.example')).toEqual({ broker: 'Northbound', brokerContact: 'claims@northbound.example' });
    expect(readDate('3/14/26')).toBe('2026-03-14');
    // Excel often saves a date with a time after it; the time is ignored.
    expect(readDate('3/14/2026 0:00')).toBe('2026-03-14');
    expect(readDate('2026-03-14 13:45:00')).toBe('2026-03-14');
    expect(readDate('3/14/2026 9:30 AM')).toBe('2026-03-14');
    expect(readDate('2026-03-14T00:00:00Z')).toBe('2026-03-14');
    expect(readDate('2026-03-14T00:00:00.000+00:00')).toBe('2026-03-14');
    expect(readDate('2026-03-14t00:00')).toBe('BAD');
    expect(readDate('2026-02-30')).toBe('BAD');
    expect(readDate('')).toBeNull();
    expect(readMoney('$1,250.50')).toBe(1250.5);
    expect(readMoney('rate cut')).toBeNull();
    expect(readMoney('12,5x')).toBe('BAD');
    expect(readMoney('(1,250.00)')).toBe('BAD');
    expect(readMoney('3125550147')).toBe('BAD');
  });
});

// Section 50: company documents, policies and claims. Fictional MCs, people and claims only.
integration('Insurance, claims and company documents (disposable PostgreSQL)', () => {
  let app: INestApplication, db: DataSource, closeSessions: () => Promise<void>;
  let env: ReturnType<typeof validateEnvironment>, headers: Record<string, string>, mcId: string;
  const storage = mkdtempSync(join(tmpdir(), 'insurance-'));
  const password = randomBytes(24).toString('base64url');
  const users = {} as Record<Key, User>, agents = {} as Record<Key, Agent>;
  const ROLES: Record<Key, Role> = { manager: Role.INSURANCE_CLAIMS_MANAGER, gm: Role.GENERAL_MANAGER, dispatch: Role.DISPATCHER_MANAGER, viewer: Role.VIEWER };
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
    await clearTables(db, 'TRUNCATE users, staff_sessions, login_attempts, staff_mfa, mcs, claims, insurance_policies, mc_documents, mc_document_events, drivers, insurance_reminders, notification_deliveries CASCADE');
    const passwordHash = await hashPassword(password);
    for (const key of Object.keys(ROLES) as Key[]) {
      users[key] = await db.getRepository(User).save({ firstName: key[0].toUpperCase() + key.slice(1), lastName: 'Example', email: `ins.${key}@example.test`, role: ROLES[key], status: UserStatus.ACTIVE, passwordHash });
    }
    [{ id: mcId }] = await db.query(`INSERT INTO mcs (name, "nameKey", "mcNumber") VALUES ('Northwind Freight', 'northwind freight', '123456') RETURNING id`);
    await db.query(`INSERT INTO mcs (name, "nameKey", "accountsOnly") VALUES ('Lakeside Accounts', 'lakeside accounts', true)`);
    await db.query(`INSERT INTO staff_view_access ("userId", department, "withFiles") VALUES ($1, 'COMPANY_DOCS', true)`, [users.viewer.id]);
    for (const key of Object.keys(ROLES) as Key[]) await signIn(key);
  });
  afterAll(async () => {
    if (closeSessions) await closeSessions(); if (app) await app.close();
    if (db?.isInitialized) { await clearTables(db, 'TRUNCATE mcs, claims, insurance_policies, mc_documents, mc_document_events, insurance_reminders, notification_deliveries, users CASCADE'); await db.destroy(); }
    rmSync(storage, { recursive: true, force: true });
  });

  it('keeps each MC’s four documents, replaces with history, and lets the Company documents view read but not change them', async () => {
    const upload = (agent: Agent, body: Record<string, unknown>, status: number) => agent.post(`/api/company-documents/mcs/${mcId}`).set(headers).send(body).expect(status);
    await upload(agents.manager, { kind: 'COI', file: await pdf() }, 400);
    await upload(agents.manager, { kind: 'W9', file: await pdf(), insurer: 'Fictional Mutual' }, 400);
    await upload(agents.manager, { kind: 'COI', file: await pdf(), expiresOn: '2027-06-30', insurer: 'Fictional Mutual' }, 201);
    await upload(agents.manager, { kind: 'W9', file: await pdf() }, 201);
    await upload(agents.gm, { kind: 'W9', file: await pdf(2) }, 201);
    await upload(agents.viewer, { kind: 'NOA', file: await pdf(), factoringCompany: 'Fictional Factoring' }, 403);
    await upload(agents.dispatch, { kind: 'NOA', file: await pdf(), factoringCompany: 'Fictional Factoring' }, 403);
    const list = (await agents.viewer.get('/api/company-documents').set(headers).expect(200)).body;
    expect(list.canChange).toBe(false);
    // An accounts-only MC is left out until a document is added for it.
    expect(list.items.map((mc: { name: string }) => mc.name)).toEqual(['Northwind Freight']);
    const states = Object.fromEntries(list.items[0].documents.map((doc: { kind: string; state: string }) => [doc.kind, doc.state]));
    expect(states).toEqual({ MC_CERTIFICATE: 'MISSING', W9: 'OK', COI: 'OK', NOA: 'MISSING' });
    await agents.dispatch.get('/api/company-documents').set(headers).expect(403);
    const detail = (await agents.manager.get(`/api/company-documents/mcs/${mcId}`).set(headers).expect(200)).body;
    const w9 = detail.documents.find((doc: { kind: string }) => doc.kind === 'W9');
    expect(w9.current.pageCount).toBe(2);
    expect(w9.earlier).toHaveLength(1);
    // Every view and download is recorded with who did it.
    const opened = await agents.viewer.get(`/api/company-documents/${w9.current.id}/download`).set(headers).buffer(true).parse(binary).expect(200);
    expect(opened.headers['content-disposition']).toContain('attachment');
    const packet = await agents.viewer.get(`/api/company-documents/mcs/${mcId}/packet`).set(headers).buffer(true).parse(binary).expect(200);
    expect(await (await PDFDocument.load(packet.body as Buffer)).getPageCount()).toBe(3);
    const events = await db.query(`SELECT event, metadata FROM mc_document_events WHERE "actorId" = $1 ORDER BY "createdAt"`, [users.viewer.id]);
    expect(events.map((row: { event: string }) => row.event)).toEqual(['DOWNLOADED', 'PACKET_DOWNLOADED']);
    expect(events[1].metadata).toMatchObject({ kinds: ['W9', 'COI'], missing: ['MC_CERTIFICATE', 'NOA'] });
  });

  it('keeps policies per MC and records claims with who paid, the driver charge and the timeline', async () => {
    const policy = (await agents.manager.post('/api/insurance/policies').set(headers).send({ mcId, kind: 'CARGO', insurer: 'Fictional Mutual', policyNumber: 'CG-1001',
      effectiveOn: '2026-01-01', expiresOn: '2026-12-31', limitAmount: 100000, deductible: 2500 }).expect(201)).body;
    await agents.dispatch.get('/api/insurance/policies').set(headers).expect(403);
    // A claim can't be dated in the future.
    await agents.manager.post('/api/claims').set(headers).send({ kind: 'CARGO', mcId, occurredOn: '2099-01-01', description: 'Not yet' }).expect(400);
    await agents.viewer.get('/api/claims').set(headers).expect(403);
    const claim = (await agents.manager.post('/api/claims').set(headers).send({ kind: 'CARGO', mcId, occurredOn: '2026-11-20', description: 'Two pallets crushed at the receiver',
      driverName: 'Sam Rivera', truckNumber: '112', broker: 'Acme Logistics', policyId: policy.id }).expect(201)).body;
    expect(claim.number).toMatch(/^C-\d{4}$/);
    // A new claim never goes under an archived MC.
    const [{ id: oldMc }] = await db.query(`INSERT INTO mcs (name, "nameKey", "archivedAt") VALUES ('Retired Freight', 'retired freight', now()) RETURNING id`);
    await agents.manager.post('/api/claims').set(headers).send({ kind: 'CARGO', mcId: oldMc, description: 'Old MC' }).expect(400);
    let detail = (await agents.gm.get(`/api/claims/${claim.id}`).set(headers).expect(200)).body;
    expect(detail.evidence.map((item: { item: string; state: string }) => `${item.item}:${item.state}`)).toEqual(['PHOTOS:NEEDED', 'BOL:NEEDED', 'FORMAL_CLAIM:NEEDED', 'INVOICE:NEEDED', 'SEAL_NUMBERS:NEEDED', 'REEFER_DOWNLOAD:NEEDED']);
    let version = detail.claim.version;
    // Filing needs the insurer's number and adjuster, and every item the kind needs.
    await agents.manager.post(`/api/claims/${claim.id}/status`).set(headers).send({ version, status: 'FILED' }).expect(400);
    const refused = await agents.manager.post(`/api/claims/${claim.id}/status`).set(headers).send({ version, status: 'FILED', insurerClaimNumber: 'FM-77', adjuster: 'Pat Adjuster' }).expect(409);
    expect(refused.body.missing).toEqual(['PHOTOS', 'BOL', 'FORMAL_CLAIM', 'INVOICE', 'SEAL_NUMBERS', 'REEFER_DOWNLOAD']);
    ({ version } = (await agents.manager.post(`/api/claims/${claim.id}/files`).set(headers).send({ version, photo: jpeg().toString('base64') }).expect(200)).body);
    ({ version } = (await agents.manager.post(`/api/claims/${claim.id}/files`).set(headers).send({ version, item: 'BOL', file: await pdf() }).expect(200)).body);
    for (const item of ['FORMAL_CLAIM', 'INVOICE', 'SEAL_NUMBERS', 'REEFER_DOWNLOAD']) ({ version } = (await agents.manager.post(`/api/claims/${claim.id}/evidence`).set(headers).send({ version, item, notNeeded: true }).expect(200)).body);
    ({ version } = (await agents.manager.post(`/api/claims/${claim.id}/status`).set(headers).send({ version, status: 'FILED', insurerClaimNumber: 'FM-77', adjuster: 'Pat Adjuster', note: 'Sent the packet' }).expect(200)).body);
    // A file taken off the claim (a wrong upload) no longer opens from an old link.
    ({ version } = (await agents.manager.post(`/api/claims/${claim.id}/files`).set(headers).send({ version, photo: jpeg().toString('base64'), name: 'Wrong upload' }).expect(200)).body);
    const [{ id: wrong }] = await db.query(`SELECT id FROM claim_files WHERE "claimId" = $1 AND name = 'Wrong upload'`, [claim.id]);
    await agents.manager.get(`/api/claims/${claim.id}/files/${wrong}`).set(headers).expect(200);
    ({ version } = (await agents.manager.post(`/api/claims/${claim.id}/files/${wrong}/remove`).set(headers).send({ version }).expect(200)).body);
    await agents.manager.get(`/api/claims/${claim.id}/files/${wrong}`).set(headers).expect(404);
    // A stale version is refused.
    await agents.manager.post(`/api/claims/${claim.id}/notes`).set(headers).send({ version: version - 1, note: 'Called the broker' }).expect(409);
    ({ version } = (await agents.manager.post(`/api/claims/${claim.id}/payments`).set(headers).send({ version, payer: 'INSURANCE', amount: 4200, paidOn: '2026-11-28' }).expect(200)).body);
    ({ version } = (await agents.manager.post(`/api/claims/${claim.id}/payments`).set(headers).send({ version, payer: 'COMPANY', amount: 300 }).expect(200)).body);
    await agents.manager.post(`/api/claims/${claim.id}/charge`).set(headers).send({ version, decision: 'NO_CHARGE' }).expect(400);
    // A Can't charge note is checked like a No charge reason.
    await agents.manager.post(`/api/claims/${claim.id}/charge`).set(headers).send({ version, decision: 'CANT_CHARGE', reason: 'SSN 123-45-6789' }).expect(400);
    // A policy of another MC is refused.
    const [{ id: otherMc }] = await db.query(`INSERT INTO mcs (name, "nameKey") VALUES ('Southbound Lines', 'southbound lines') RETURNING id`);
    const other = (await agents.manager.post('/api/insurance/policies').set(headers).send({ mcId: otherMc, kind: 'CARGO', insurer: 'Fictional Mutual', policyNumber: 'CG-2002', effectiveOn: '2026-01-01', expiresOn: '2026-12-31' }).expect(201)).body;
    await agents.manager.patch(`/api/claims/${claim.id}`).set(headers).send({ version, policyId: other.id }).expect(400);
    // A policy claims are made under keeps its MC.
    await agents.manager.patch(`/api/insurance/policies/${policy.id}`).set(headers).send({ version: policy.version, mcId: otherMc, kind: 'CARGO', insurer: 'Fictional Mutual', policyNumber: 'CG-1001', effectiveOn: '2026-01-01', expiresOn: '2026-12-31' }).expect(409);
    ({ version } = (await agents.manager.post(`/api/claims/${claim.id}/charge`).set(headers).send({ version, decision: 'CHARGE', amount: 2500 }).expect(200)).body);
    detail = (await agents.manager.get(`/api/claims/${claim.id}`).set(headers).expect(200)).body;
    expect(detail.claim).toMatchObject({ status: 'FILED', chargeDecision: 'CHARGE', chargeAmount: 2500, companyCost: 300 });
    expect(detail.events.map((event: { event: string }) => event.event)).toEqual(expect.arrayContaining(['CREATED', 'FILE_ADDED', 'EVIDENCE', 'STATUS', 'PAYMENT_ADDED', 'CHARGE']));
    expect(detail.events.find((event: { event: string }) => event.event === 'STATUS').note).toBe('Sent the packet');
    const charges = (await agents.manager.get('/api/claims/charges').set(headers).expect(200)).body;
    expect(charges.items[0]).toMatchObject({ driverName: 'Sam Rivera', chargeDecision: 'CHARGE', chargeAmount: 2500, deductible: 2500 });
    // A claim with no change for 30 days is flagged.
    await db.query(`UPDATE claims SET "lastChangeAt" = now() - interval '31 days' WHERE id = $1`, [claim.id]);
    const list = (await agents.manager.get('/api/claims?status=STALE').set(headers).expect(200)).body;
    expect(list.items.map((row: { id: string }) => row.id)).toEqual([claim.id]);
  });

  it('adds a video from the page: opened for its size, checked, counted, recorded, then fingerprinted (section 72)', async () => {
    const claim = (await agents.manager.post('/api/claims').set(headers).send({ kind: 'CARGO', mcId, occurredOn: '2026-11-20', description: 'Pallets crushed (fictional)' }).expect(201)).body;
    const base = `/api/claims/${claim.id}/videos/uploads`;
    // A fictional MP4: a box header (size, then ftyp) and filler.
    const video = Buffer.concat([Buffer.from([0, 0, 0, 24]), Buffer.from('ftypisom', 'latin1'), randomBytes(5000)]);
    // Type, size and Rate confirmation (a document) are checked when it starts; other roles never reach it.
    await agents.manager.post(base).set(headers).send({ contentType: 'video/x-msvideo', byteSize: video.length }).expect(400);
    await agents.manager.post(base).set(headers).send({ contentType: 'video/mp4', byteSize: 250 * 1024 * 1024 + 1 }).expect(400);
    await agents.manager.post(base).set(headers).send({ contentType: 'video/mp4', byteSize: video.length, item: 'RATE_CONFIRMATION' }).expect(400);
    await agents.dispatch.post(base).set(headers).send({ contentType: 'video/mp4', byteSize: video.length }).expect(403);
    const start = (await agents.manager.post(base).set(headers).send({ contentType: 'video/mp4', byteSize: video.length, durationSeconds: 84, item: 'PHOTOS', name: 'Unloading at the dock' }).expect(200)).body;
    // Local storage (development): the pieces come through the API; nothing is stored about the upload's address.
    expect(start).toMatchObject({ url: null, local: true, pieceBytes: 3 * 1024 * 1024 });
    // Not finished yet: confirm says so. Someone else can't send pieces to or confirm another person's upload.
    await agents.manager.post(`${base}/${start.uploadId}/piece`).set(headers).send({ offset: 0, data: video.subarray(0, 3000).toString('base64') }).expect(200);
    expect((await agents.manager.post(`${base}/${start.uploadId}/done`).set(headers).send({}).expect(409)).body.reason).toBe('NOT_FINISHED');
    await agents.gm.post(`${base}/${start.uploadId}/done`).set(headers).send({}).expect(409);
    // A piece past what arrived is refused with how much is stored; one sent again after a lost answer replaces what follows.
    const missed = await agents.manager.post(`${base}/${start.uploadId}/piece`).set(headers).send({ offset: 4000, data: video.subarray(4000).toString('base64') }).expect(409);
    expect(missed.body.received).toBe(3000);
    await agents.manager.post(`${base}/${start.uploadId}/piece`).set(headers).send({ offset: 2000, data: video.subarray(2000).toString('base64') }).expect(200);
    await agents.manager.post(`${base}/${start.uploadId}/piece`).set(headers).send({ offset: 0, data: Buffer.concat([video, Buffer.from('x')]).toString('base64') }).expect(400);
    const before = (await agents.manager.get(`/api/claims/${claim.id}`).set(headers).expect(200)).body.claim.version;
    const added = (await agents.manager.post(`${base}/${start.uploadId}/done`).set(headers).send({}).expect(200)).body;
    // The claim's version stays, so Edit details open meanwhile still saves.
    expect(added.version).toBe(before);
    // Confirming again (an answer lost on the way) answers the same and adds nothing.
    expect((await agents.manager.post(`${base}/${start.uploadId}/done`).set(headers).send({}).expect(200)).body).toEqual({ ...added, already: true });
    expect((await db.query(`SELECT count(*)::int AS n FROM claim_files WHERE "claimId" = $1`, [claim.id]))[0].n).toBe(1);
    const [file] = await db.query(`SELECT item, name, source, "contentType", sha256, "byteSize"::int AS size, "durationSeconds" FROM claim_files WHERE id = $1`, [added.fileId]);
    expect(file).toEqual({ item: 'PHOTOS', name: 'Unloading at the dock', source: 'UPLOAD', contentType: 'video/mp4', sha256: null, size: video.length, durationSeconds: 84 });
    let detail = (await agents.manager.get(`/api/claims/${claim.id}`).set(headers).expect(200)).body;
    expect(detail.videoUpload).toEqual({ maxBytes: 250 * 1024 * 1024, maxVideos: 10, added: 1 });
    expect(detail.evidence[0]).toMatchObject({ item: 'PHOTOS', state: 'HAVE' });
    expect(detail.events[0]).toMatchObject({ event: 'VIDEO_ADDED', metadata: { item: 'PHOTOS' } });
    // It plays through the API's own route (local storage), and the fingerprint job fills in its SHA-256.
    const link = (await agents.manager.post(`/api/claims/${claim.id}/files/${added.fileId}/link`).set(headers).send({}).expect(200)).body;
    expect(link.url).toBe(`/api/backend/claims/${claim.id}/files/${added.fileId}`);
    // One another instance is reading (its lease) isn't read again; once the lease runs out it is.
    await db.query(`UPDATE claim_files SET "fingerprintAt" = now() WHERE id = $1`, [added.fileId]);
    expect(await app.get(ClaimVideoUploadsService).fingerprints()).toBe(0);
    await db.query(`UPDATE claim_files SET "fingerprintAt" = now() - interval '31 minutes' WHERE id = $1`, [added.fileId]);
    expect(await app.get(ClaimVideoUploadsService).fingerprints()).toBe(1);
    expect((await db.query(`SELECT sha256 FROM claim_files WHERE id = $1`, [added.fileId]))[0].sha256).toBe(createHash('sha256').update(video).digest('hex'));
    // Only a video added on the page may wait for its fingerprint.
    await expect(db.query(`INSERT INTO claim_files (id, "claimId", "contentType", "pageCount", sha256, "byteSize", source) VALUES (gen_random_uuid(), $1, 'application/pdf', 1, NULL, 10, 'UPLOAD')`, [claim.id])).rejects.toThrow(/CHK_claim_files_sha256/);
    await expect(db.query(`INSERT INTO claim_files (id, "claimId", "contentType", sha256, "byteSize", source) VALUES (gen_random_uuid(), $1, 'video/mp4', NULL, 10, 'TELEGRAM')`, [claim.id])).rejects.toThrow(/CHK_claim_files_sha256/);

    // A file that doesn't start like an MP4 or MOV is refused at confirm and removed.
    const fake = Buffer.from('%PDF-1.7 a fictional document, not a video');
    const bad = (await agents.manager.post(base).set(headers).send({ contentType: 'video/quicktime', byteSize: fake.length }).expect(200)).body;
    await agents.manager.post(`${base}/${bad.uploadId}/piece`).set(headers).send({ offset: 0, data: fake.toString('base64') }).expect(200);
    await agents.manager.post(`${base}/${bad.uploadId}/done`).set(headers).send({}).expect(400);
    expect((await db.query(`SELECT status FROM claim_video_uploads WHERE id = $1`, [bad.uploadId]))[0].status).toBe('REFUSED');
    await agents.manager.post(`${base}/${bad.uploadId}/piece`).set(headers).send({ offset: 0, data: fake.toString('base64') }).expect(409);

    // Cancel ends the record and removes what arrived.
    const cancelled = (await agents.manager.post(base).set(headers).send({ contentType: 'video/mp4', byteSize: video.length }).expect(200)).body;
    await agents.manager.post(`${base}/${cancelled.uploadId}/piece`).set(headers).send({ offset: 0, data: video.toString('base64') }).expect(200);
    expect((await agents.manager.post(`${base}/${cancelled.uploadId}/cancel`).set(headers).send({}).expect(200)).body).toEqual({ cancelled: true });
    await agents.manager.post(`${base}/${cancelled.uploadId}/done`).set(headers).send({}).expect(409);

    // At most 3 uploading at once per person.
    const open = [];
    for (let i = 0; i < 3; i++) open.push((await agents.manager.post(base).set(headers).send({ contentType: 'video/mp4', byteSize: video.length }).expect(200)).body);
    expect((await agents.manager.post(base).set(headers).send({ contentType: 'video/mp4', byteSize: video.length }).expect(409)).body.message).toMatch(/3 videos uploading/);
    // One left behind by a closed tab stops counting once the page hasn't said it's sending for 5 minutes; the open page keeps it.
    expect((await agents.manager.post(`${base}/${open[0].uploadId}/alive`).set(headers).send({}).expect(200)).body).toEqual({ alive: true });
    await db.query(`UPDATE claim_video_uploads SET "aliveAt" = now() - interval '6 minutes' WHERE id = $1`, [open[2].uploadId]);
    const freed = (await agents.manager.post(base).set(headers).send({ contentType: 'video/mp4', byteSize: video.length }).expect(200)).body;
    await agents.manager.post(`${base}/${freed.uploadId}/cancel`).set(headers).send({}).expect(200);
    // 10 per claim: counted again at confirm, since uploads started at 8 can both finish. Telegram videos and removed ones don't count.
    for (let i = 0; i < 8; i++) await db.query(`INSERT INTO claim_files (id, "claimId", "contentType", sha256, "byteSize", source) VALUES (gen_random_uuid(), $1, 'video/mp4', $2, 10, 'UPLOAD')`, [claim.id, 'a'.repeat(64)]);
    await db.query(`INSERT INTO claim_files (id, "claimId", "contentType", sha256, "byteSize", source) VALUES (gen_random_uuid(), $1, 'video/mp4', $2, 10, 'TELEGRAM')`, [claim.id, 'b'.repeat(64)]);
    for (const upload of open.slice(0, 2)) await agents.manager.post(`${base}/${upload.uploadId}/piece`).set(headers).send({ offset: 0, data: video.toString('base64') }).expect(200);
    await agents.manager.post(`${base}/${open[0].uploadId}/done`).set(headers).send({}).expect(200);
    const over = await agents.manager.post(`${base}/${open[1].uploadId}/done`).set(headers).send({}).expect(409);
    expect(over.body.reason).toBe('VIDEO_LIMIT');
    expect((await db.query(`SELECT status FROM claim_video_uploads WHERE id = $1`, [open[1].uploadId]))[0].status).toBe('REFUSED');
    expect((await agents.gm.post(base).set(headers).send({ contentType: 'video/mp4', byteSize: video.length }).expect(409)).body.reason).toBe('VIDEO_LIMIT');
    detail = (await agents.manager.get(`/api/claims/${claim.id}`).set(headers).expect(200)).body;
    expect(detail.videoUpload.added).toBe(10);

    // Rate confirmation goes in with Add (a document), never asked for before filing.
    const version = detail.claim.version;
    await agents.manager.post(`/api/claims/${claim.id}/files`).set(headers).send({ version, item: 'RATE_CONFIRMATION', file: await pdf(), name: 'Rate con (fictional)' }).expect(200);
    detail = (await agents.manager.get(`/api/claims/${claim.id}`).set(headers).expect(200)).body;
    expect(detail.evidence.map((item: { item: string }) => item.item)).not.toContain('RATE_CONFIRMATION');
    await agents.manager.post(`/api/claims/${claim.id}/evidence`).set(headers).send({ version: detail.claim.version, item: 'RATE_CONFIRMATION', notNeeded: true }).expect(400);
  });

  it('reminds the claims manager of COIs and policies at 30 and 7 days and on the day, once each', async () => {
    expect([reminderStep(30), reminderStep(8), reminderStep(7), reminderStep(1), reminderStep(0), reminderStep(-3)]).toEqual([30, 30, 7, 7, 0, 0]);
    const day = (offset: number) => { const at = new Date(`${usDay('latest')}T12:00:00Z`); at.setUTCDate(at.getUTCDate() + offset); return at.toISOString().slice(0, 10); };
    await agents.manager.post(`/api/company-documents/mcs/${mcId}`).set(headers).send({ kind: 'COI', file: await pdf(), expiresOn: day(5), insurer: 'Fictional Mutual' }).expect(201);
    const policy = (await agents.manager.post('/api/insurance/policies').set(headers).send({ mcId, kind: 'CARGO', insurer: 'Fictional Mutual', policyNumber: 'CG-2001',
      effectiveOn: day(-300), expiresOn: day(20), limitAmount: 100000, deductible: 2500 }).expect(201)).body;
    await agents.manager.post('/api/insurance/policies').set(headers).send({ mcId, kind: 'AUTO_LIABILITY', insurer: 'Fictional Mutual', policyNumber: 'AL-2001',
      effectiveOn: day(-300), expiresOn: day(90), limitAmount: 1000000, deductible: 1000 }).expect(201);
    // Not reminded: a COI or policy of an archived MC (Company documents doesn't list it), and a policy that expired long before the first run.
    const [{ id: archivedMc }] = await db.query(`INSERT INTO mcs (name, "nameKey") VALUES ('Old Carrier', 'old carrier') RETURNING id`);
    await agents.manager.post(`/api/company-documents/mcs/${archivedMc}`).set(headers).send({ kind: 'COI', file: await pdf(), expiresOn: day(3), insurer: 'Fictional Mutual' }).expect(201);
    await agents.manager.post('/api/insurance/policies').set(headers).send({ mcId: archivedMc, kind: 'CARGO', insurer: 'Fictional Mutual', policyNumber: 'CG-9001',
      effectiveOn: day(-300), expiresOn: day(10), limitAmount: 100000, deductible: 2500 }).expect(201);
    await db.query(`UPDATE mcs SET "archivedAt" = now() WHERE id = $1`, [archivedMc]);
    await agents.manager.post('/api/insurance/policies').set(headers).send({ mcId, kind: 'GENERAL_LIABILITY', insurer: 'Fictional Mutual', policyNumber: 'GL-2001',
      effectiveOn: day(-400), expiresOn: day(-30), limitAmount: 1000000, deductible: 1000 }).expect(201);
    const reminders = app.get(InsuranceRemindersService);
    // With nobody to tell (no claims manager, and no GM standing in for one) nothing is recorded, so the one added later still gets these steps.
    await db.query(`UPDATE users SET status = 'INACTIVE' WHERE id = ANY($1)`, [[users.manager.id, users.gm.id]]);
    expect(await reminders.run()).toBe(0);
    await db.query(`UPDATE users SET status = 'ACTIVE' WHERE id = ANY($1)`, [[users.manager.id, users.gm.id]]);
    expect(await reminders.run()).toBe(2);
    expect(await reminders.run()).toBe(0);
    // A re-scan of the COI with the same date isn't reminded again.
    await agents.manager.post(`/api/company-documents/mcs/${mcId}`).set(headers).send({ kind: 'COI', file: await pdf(2), expiresOn: day(5), insurer: 'Fictional Mutual' }).expect(201);
    expect(await reminders.run()).toBe(0);
    expect(await db.query(`SELECT kind, step FROM insurance_reminders ORDER BY kind`)).toEqual([{ kind: 'COI', step: 7 }, { kind: 'POLICY', step: 30 }]);
    // Only the claims manager, who hasn't connected Telegram here (it's off in this test), and not the GM.
    expect(await db.query(`SELECT "recipientId", status FROM notification_deliveries WHERE kind = 'INSURANCE_EXPIRING'`)).toEqual([
      { recipientId: users.manager.id, status: 'SKIPPED' }, { recipientId: users.manager.id, status: 'SKIPPED' }]);
    // A policy moved to expire on the day is a new step; an archived one isn't reminded.
    await db.query(`UPDATE insurance_policies SET "expiresOn" = $2 WHERE id = $1`, [policy.id, day(0)]);
    expect(await reminders.run()).toBe(1);
    // With no claims manager, the GM stands in: the next step goes to the GM only.
    await db.query(`UPDATE users SET status = 'INACTIVE' WHERE id = $1`, [users.manager.id]);
    await db.query(`UPDATE insurance_policies SET "expiresOn" = $2 WHERE id = $1`, [policy.id, day(6)]);
    expect(await reminders.run()).toBe(1);
    expect(await db.query(`SELECT "recipientId" FROM notification_deliveries WHERE kind = 'INSURANCE_EXPIRING' ORDER BY "createdAt" DESC, id LIMIT 1`)).toEqual([{ recipientId: users.gm.id }]);
    await db.query(`UPDATE users SET status = 'ACTIVE' WHERE id = $1`, [users.manager.id]);
    // The sidebar still counts the old policy (it's past its date), never the archived MC's COI.
    expect(await reminders.counts()).toEqual({ coi: 1, policies: 2 });
  });

  it('never guesses the driver of a charge, matches #trucks, refuses future dates, and never charges twice after a hand change', async () => {
    const make = async (driverName: string, occurredOn: string, truckNumber?: string) => (await agents.manager.post('/api/claims').set(headers).send({ kind: 'CARGO', mcId, occurredOn, description: 'Damage', driverName, truckNumber }).expect(201)).body;
    await make('Sam Jones', '2026-11-01'); await make('Sam Lee', '2026-11-02');
    const kai = await make('Kai Lund', '2026-11-03', '#112');
    const rows = [{ row: 2, driver: 'Sam', amount: '100', date: '11/10/26' }, { row: 3, driver: 'Kai Lund', truck: '112', amount: '50', date: '11/10/26' }, { row: 4, driver: 'Sam Jones', amount: '70', date: '1/5/2099' }];
    const check = (await agents.manager.post('/api/claims/import/charges/check').set(headers).send({ rows }).expect(200)).body;
    expect(check.rows[0].problems).toEqual(['No claim names the driver exactly “Sam”. Claims name “Sam Jones”, “Sam Lee”: write the name as it is on the claim, or correct the claim.']);
    expect(check.rows[1].claimId).toBe(kai.id);
    expect(check.rows[2].problems).toEqual(['The date is in the future.']);
    // The driver named exactly, but on another truck or before the claim happened: the row says which.
    const off = (await agents.manager.post('/api/claims/import/charges/check').set(headers).send({ rows: [{ row: 5, driver: 'Kai Lund', truck: '7', amount: '50', date: '11/10/26' },
      { row: 6, driver: 'Kai Lund', truck: '112', amount: '50', date: '10/01/26' }] }).expect(200)).body;
    expect(off.rows[0].problems).toEqual(['Kai Lund’s claims are for another truck, not 7. Check the truck on this row or on the claim.']);
    expect(off.rows[1].problems).toEqual(['Kai Lund’s claims happened after 2026-10-01. Check the date on this row or on the claim.']);
    expect((await agents.manager.post('/api/claims/import/charges/add').set(headers).send({ rows, source: 'charges.csv' }).expect(201)).body.added).toBe(1);
    // Set back to undecided by hand: the same sheet added again is "already added", not a second charge.
    const [now] = await db.query(`SELECT version FROM claims WHERE id = $1`, [kai.id]);
    await agents.manager.post(`/api/claims/${kai.id}/charge`).set(headers).send({ version: now.version, decision: 'UNDECIDED' }).expect(200);
    const again = (await agents.manager.post('/api/claims/import/charges/check').set(headers).send({ rows, source: 'charges.csv' }).expect(200)).body;
    expect(again.rows[1]).toMatchObject({ claimId: null, already: expect.stringMatching(/^C-/) });
  });

  it('decides whose charge it is over every claim, and takes a full name typed as the claim has it', async () => {
    const make = async (driverName: string, occurredOn: string) => (await agents.manager.post('/api/claims').set(headers).send({ kind: 'CARGO', mcId, occurredOn, description: 'Damage', driverName }).expect(201)).body;
    const jones = await make('Sam Jones', '2026-11-01'); await make('Sam Lee', '2026-11-02'); const sam = await make('Sam', '2026-11-03');
    // Only the same name: "Sam Jones" is Jones's claim, " sam " is the claim that says Sam (capitals and spaces aside), "Sam Le" none (only "Sam" is near).
    const rows = [{ row: 2, driver: 'Sam Jones', amount: '100', date: '11/10/26' }, { row: 3, driver: ' sam ', amount: '40', date: '11/10/26' }, { row: 4, driver: 'Sam Le', amount: '30', date: '11/10/26' }];
    const check = (await agents.manager.post('/api/claims/import/charges/check').set(headers).send({ rows }).expect(200)).body;
    expect(check.rows[0]).toMatchObject({ claimId: jones.id, problems: [] });
    expect(check.rows[1]).toMatchObject({ claimId: sam.id, problems: [] });
    expect(check.rows[2]).toMatchObject({ claimId: null, problems: ['No claim names the driver exactly “Sam Le”. Claims name “Sam”: write the name as it is on the claim, or correct the claim.'] });
    // Charged "Sam Jones" from a sheet; a row for "Sam" with the same amount and date is a different charge, not "already added".
    await agents.manager.post('/api/claims/import/charges/add').set(headers).send({ rows: [rows[0]], source: 'october.csv' }).expect(201);
    const next = (await agents.manager.post('/api/claims/import/charges/check').set(headers).send({ rows: [{ row: 2, driver: 'Sam', amount: '100', date: '11/10/26' }], source: 'november.csv' }).expect(200)).body;
    expect(next.rows[0]).toMatchObject({ already: null, claimId: sam.id });
  });

  it('keeps what filing needed while a claim is filed', async () => {
    const claim = (await agents.manager.post('/api/claims').set(headers).send({ kind: 'OWN_EQUIPMENT', mcId, occurredOn: '2026-11-20', description: 'Mirror cracked (fictional)' }).expect(201)).body;
    const version = async () => (await db.query(`SELECT version FROM claims WHERE id = $1`, [claim.id]))[0].version as number;
    for (const item of ['PHOTOS', 'REPAIR_QUOTE', 'STATEMENT', 'FOOTAGE', 'FINAL_INVOICE', 'TOW_BILL']) await agents.manager.post(`/api/claims/${claim.id}/evidence`).set(headers).send({ version: await version(), item, notNeeded: true }).expect(200);
    await agents.manager.post(`/api/claims/${claim.id}/status`).set(headers).send({ version: await version(), status: 'FILED', insurerClaimNumber: 'HM-1', adjuster: 'Lee Park' }).expect(200);
    // Clearing the adjuster, or needing an item again with nothing on file, would undo the filing.
    await agents.manager.patch(`/api/claims/${claim.id}`).set(headers).send({ version: await version(), adjuster: '' }).expect(400);
    expect((await agents.manager.post(`/api/claims/${claim.id}/evidence`).set(headers).send({ version: await version(), item: 'PHOTOS', notNeeded: false }).expect(409)).body.missing).toEqual(['PHOTOS']);
    expect((await db.query(`SELECT adjuster, "evidenceNotNeeded" FROM claims WHERE id = $1`, [claim.id]))[0]).toEqual({ adjuster: 'Lee Park', evidenceNotNeeded: ['PHOTOS', 'REPAIR_QUOTE', 'STATEMENT', 'FOOTAGE', 'FINAL_INVOICE', 'TOW_BILL'] });
    // A claim filed before this rule that already lacks an item can still be edited otherwise.
    await db.query(`UPDATE claims SET "evidenceNotNeeded" = ARRAY['PHOTOS'] WHERE id = $1`, [claim.id]);
    await agents.manager.patch(`/api/claims/${claim.id}`).set(headers).send({ version: await version(), location: 'Joliet IL' }).expect(200);
  });

  it('never matches a claim that names the driver with less than the sheet', async () => {
    await agents.manager.post('/api/claims').set(headers).send({ kind: 'CARGO', mcId, occurredOn: '2026-11-01', description: 'Damage', driverName: 'Sam' }).expect(201);
    const rows = [{ row: 2, driver: 'Sam Jones', amount: '100', date: '11/10/26' }];
    const check = (await agents.manager.post('/api/claims/import/charges/check').set(headers).send({ rows }).expect(200)).body;
    expect(check.rows[0]).toMatchObject({ claimId: null, problems: ['No claim names the driver exactly “Sam Jones”. Claims name “Sam”: write the name as it is on the claim, or correct the claim.'] });
  });

  it('matches the driver charge list to claims, leaving fines out', async () => {
    const make = async (driverName: string, occurredOn: string) => (await agents.manager.post('/api/claims').set(headers).send({ kind: 'CARGO', mcId, occurredOn, description: 'Damage', driverName }).expect(201)).body;
    const early = await make('Sam Rivera', '2026-10-01'), late = await make('Sam Rivera', '2026-11-01'), jo = await make('Jo Kim', '2026-11-03');
    const rows = [
      { row: 2, driver: 'Sam Rivera', amount: '$500', date: '11/10/26', note: 'Cargo claim' },
      { row: 3, driver: 'sam  rivera', amount: '250', date: '10/15/26' },
      { row: 4, driver: 'Jo Kim', amount: '100', note: 'Fine for wrong sign' },
      { row: 5, driver: 'Kai Lee', amount: '75' },
      { row: 6, driver: 'Jo Kim', amount: 'lots' },
      { row: 7, driver: 'Jo Kim', truck: '#207', amount: '60', note: 'Damage' },
      { row: 8, driver: 'Kai Lee', amount: '5', note: 'x'.repeat(2500) },
    ];
    const check = (await agents.manager.post('/api/claims/import/charges/check').set(headers).send({ rows }).expect(200)).body;
    expect(check.ready).toBe(3);
    expect(check.rows.map((row: { claimId: string | null }) => row.claimId)).toEqual([late.id, early.id, null, null, null, jo.id, null]);
    // A long cell is a problem on its own row, not a refused sheet.
    expect(check.rows[6].problems).toEqual(['The note is longer than 2,000 characters.']);
    expect(check.rows[5]).toMatchObject({ driverName: 'Jo Kim', truckNumber: '207' });
    expect(check.rows[2].leftOut).toContain('fine');
    expect(check.rows[3].problems).toEqual(['No undecided claim of this driver to charge.']);
    expect(check.rows[4].problems).toEqual(['The amount can’t be read.']);
    await agents.dispatch.post('/api/claims/import/charges/check').set(headers).send({ rows }).expect(403);
    expect((await agents.manager.post('/api/claims/import/charges/add').set(headers).send({ rows, source: 'charges.csv' }).expect(201)).body.added).toBe(3);
    expect(await db.query(`SELECT id, "chargeDecision", "chargeAmount"::float AS amount FROM claims ORDER BY number`)).toEqual([
      { id: early.id, chargeDecision: 'CHARGE', amount: 250 }, { id: late.id, chargeDecision: 'CHARGE', amount: 500 }, { id: jo.id, chargeDecision: 'CHARGE', amount: 60 }]);
    // Each charge is dated from its row, so an old sheet never counts toward this year; one without a date is today.
    expect((await db.query(`SELECT to_char("chargeDecidedAt" AT TIME ZONE 'UTC', 'YYYY-MM-DD') AS day FROM claims WHERE id = $1`, [early.id]))[0].day).toBe('2026-10-15');
    // The same list again records nothing more, even with an older undecided claim of Sam's it could otherwise fall through to.
    const older = await make('Sam Rivera', '2026-09-01');
    const already = async (source: string) => (await agents.manager.post('/api/claims/import/charges/check').set(headers).send({ rows, source }).expect(200)).body.rows.map((row: { already: string | null }) => row.already);
    expect(await already('charges.csv')).toEqual([expect.stringMatching(/^C-/), expect.stringMatching(/^C-/), null, null, null, expect.stringMatching(/^C-/), null]);
    // Without a date, only the same row of the same file is the same charge: another sheet's $60 for Jo is a new charge.
    expect((await already('november.csv'))[5]).toBeNull();
    expect((await agents.manager.post('/api/claims/import/charges/add').set(headers).send({ rows, source: 'charges.csv' }).expect(201)).body.added).toBe(0);
    expect((await db.query(`SELECT "chargeDecision" FROM claims WHERE id = $1`, [older.id]))[0].chargeDecision).toBe('UNDECIDED');
  });

  it('adds claims from a spreadsheet once, splitting drivers, brokers and payments', async () => {
    const rows = [
      { row: 2, kind: 'CARGO', mc: 'Northwind Freight', occurredOn: '11/02/26', driver: 'Sam 112', broker: 'Acme Logistics 312-555-0147', description: 'Wet load', amountClaimed: '$1,800', brokerPaid: '450', status: 'Settled' },
      { row: 3, kind: 'CARGO', mc: 'Northwind Freight', occurredOn: '', driver: '', description: 'Shortage, no details yet' },
      { row: 4, kind: 'AUTO_LIABILITY', mc: 'Nowhere Carriers', occurredOn: '11/05/26', driver: 'Jo 207', description: 'Mirror' },
      { row: 5, kind: 'CARGO', occurredOn: '11/06/26', driver: 'Kai 61', description: 'Hardware box', status: 'constructor' },
      { row: 6, kind: 'CARGO', occurredOn: '11/07/26', driver: `${'A'.repeat(130)} 61`, description: 'Shortage' },
      { row: 7, kind: 'CARGO', occurredOn: '11/08/26', driver: 'Ray 90', description: 'Driver SSN 123-45-6789 on file' },
      { row: 8, kind: 'CARGO', occurredOn: '11/09/26', driver: 'Ava 33', broker: 'Acme 312-555-0199', status: 'Filed' },
    ];
    const check = (await agents.manager.post('/api/claims/import/check').set(headers).send({ rows }).expect(200)).body;
    expect(check.ready).toBe(3);
    expect(check.rows[0]).toMatchObject({ driverName: 'Sam', truckNumber: '112', broker: 'Acme Logistics', brokerContact: '312-555-0147', status: 'SETTLED', payments: [{ payer: 'BROKER', amount: 450 }] });
    expect(check.rows[1].check).toEqual(['No date', 'No driver']);
    expect(check.rows[2].problems[0]).toContain('Nowhere Carriers');
    // A status that isn't one of ours, and a driver longer than its column, are problems on their rows, not a failed import.
    expect(check.rows[3].problems[0]).toContain('constructor');
    expect(check.rows[4].problems).toEqual(['The driver is longer than 120 characters.']);
    expect(check.rows[5].problems[0]).toContain('looks like an SSN');
    expect(JSON.stringify(check.rows[5].problems)).not.toContain('123-45');
    // A row the sheet calls Filed comes in Open, marked to check; a made-up description leaves out the broker's phone.
    expect(check.rows[6]).toMatchObject({ status: 'OPEN', description: 'Ava · Truck 33 · Acme' });
    expect(check.rows[6].check[0]).toContain('The sheet says filed');
    const added = (await agents.manager.post('/api/claims/import/add').set(headers).send({ rows, source: 'claims.csv' }).expect(201)).body;
    expect(added.added).toBe(3);
    // The same file again adds nothing it already added.
    const again = (await agents.manager.post('/api/claims/import/check').set(headers).send({ rows }).expect(200)).body;
    expect(again.rows[0].already).toMatch(/^C-\d{4}$/);
    // A row with no date, driver or load is matched by what happened, so the same sheet added again never adds it twice
    // (found in the staging test), while a different undated row is still new.
    expect(again.rows[1].already).toMatch(/^C-\d{4}$/);
    expect((await agents.manager.post('/api/claims/import/add').set(headers).send({ rows, source: 'claims.csv' }).expect(201)).body.added).toBe(0);
    const other = (await agents.manager.post('/api/claims/import/check').set(headers).send({ rows: [{ ...rows[1], description: 'A different shortage' }] }).expect(200)).body;
    expect(other.rows[0].already).toBeNull();
    // A Truck column of its own says the truck, and the driver cell is then the whole name.
    const truck = (await agents.manager.post('/api/claims/import/check').set(headers)
      .send({ rows: [{ row: 2, kind: 'CARGO', mc: 'Northwind Freight', occurredOn: '11/10/26', driver: 'Lee  Park', truck: '#44', description: 'Shortage' }] }).expect(200)).body;
    expect(truck.rows[0]).toMatchObject({ driverName: 'Lee Park', truckNumber: '44', problems: [] });
  });
});
