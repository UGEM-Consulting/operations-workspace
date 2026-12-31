import { randomBytes } from 'node:crypto';
import { INestApplication } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { Test } from '@nestjs/testing';
import { TypeOrmModule } from '@nestjs/typeorm';
import request from 'supertest';
import { DataSource } from 'typeorm';
import { configureApp } from '../src/common/configure-app';
import { validateEnvironment } from '../src/config/environment';
import { databaseOptions } from '../src/database/options';
import { AuthModule } from '../src/modules/auth/auth.module';
import { MfaService } from '../src/modules/auth/mfa.service';
import { hashPassword } from '../src/modules/auth/password';
import { installSessions } from '../src/modules/auth/session';
import { DispatchModule } from '../src/modules/dispatch/dispatch.module';
import { ItModule } from '../src/modules/it/it.module';
import { LoadRecoveryModule } from '../src/modules/load-recovery/load-recovery.module';
import { LOAD_RECOVERY_READERS, isRecoveryManager, RECOVERY_ALERT_RECIPIENTS_SQL, Role, runsLoadRecovery, User, UserStatus } from '../src/modules/users/user.entity';
import { WorkspaceModule } from '../src/modules/workspace/workspace.module';
import { clearTables } from './clear-tables';
import { completeMfa, enrolForTest } from './mfa-helpers';
import { latestApplied, migrationNames, newestMigration, undoTo } from './migrations';
type Agent = ReturnType<typeof request.agent>;
type Key = 'admin' | 'manager' | 'it' | 'riley' | 'lead' | 'safety' | 'claims';
type Row = Record<string, unknown>;
const integration = process.env.TEST_DATABASE_URL ? describe : describe.skip;

// Section 102 (approved Dec 31, 2026): someone who keeps their role and can also run load recoveries. Fictional people only.
integration('Can also run load recoveries (disposable PostgreSQL)', () => {
  let app: INestApplication, db: DataSource, closeSessions: () => Promise<void>, headers: Record<string, string>, mfaKey: string;
  let mcId: string, red: string, blue: string, leader: string, other: string;
  const password = randomBytes(24).toString('base64url'), users = {} as Record<Key, User>, agents = {} as Record<Key, Agent>, secrets = {} as Record<Key, string>;
  const ROLES: Record<Key, Role> = { admin: Role.SYSTEM_ADMIN, manager: Role.DISPATCHER_MANAGER, it: Role.IT_SPECIALIST, riley: Role.RECOVERY_MANAGER, lead: Role.TEAM_LEAD, safety: Role.SAFETY_STAFF, claims: Role.INSURANCE_CLAIMS_MANAGER };
  /** Signs in, set up in two-step verification first unless told not to. */
  const signIn = async (key: Key, enrol = true) => {
    if (enrol) secrets[key] ??= await enrolForTest(db, mfaKey, users[key].id);
    agents[key] = request.agent(app.getHttpServer());
    const login = await agents[key].post('/api/auth/login').set(headers).send({ email: users[key].email, password }).expect(200);
    if (login.body.mfa) expect((await completeMfa(agents[key], headers, db, users[key].id, secrets[key])).status).toBe(200);
  };
  const change = (key: Key, body: Row, status = 200) => agents.admin.patch(`/api/users/${users[key].id}`).set(headers).send(body).expect(status);
  const tick = (key: Key, on = true) => change(key, { runsLoadRecoveries: on });
  const saved = async (key: Key) => (await db.getRepository(User).findOneByOrFail({ id: users[key].id })).runsLoadRecoveries;
  const listed = async (key: Key) => ((await agents.admin.get('/api/users').set(headers).expect(200)).body as Row[]).find(one => one.id === users[key].id)!;
  const changes = async (key: Key) => (await db.query(`SELECT metadata FROM staff_security_events WHERE "userId" = $1 AND type = 'USER_RECOVERIES_CHANGED' ORDER BY "createdAt"`, [users[key].id])).map((row: { metadata: Row }) => row.metadata);
  const lr = (key: Key, method: 'get' | 'post' | 'patch', path = '', body: Row = {}) => { const call = agents[key][method](`/api/load-recoveries${path}`).set(headers); return method === 'get' ? call : call.send(body); };
  const form = (over: Row = {}): Row => ({ driverName: 'Sam Rivera', truckNumber: '112', truckType: 'SEMI', phone: '(202) 555-0119', mcId, dispatcherId: other, problem: 'DRIVER', problemReason: 'HEALTH', exactPlace: 'Truck stop, exit 401', loadNumber: '448812', stoppedAt: 'Lincoln, NE', ...over });
  const start = async (over: Row = {}, key: Key = 'riley') => (await lr(key, 'post', '', form(over)).expect(201)).body.id as string;
  const version = async (id: string) => (await lr('riley', 'get', `/${id}`).expect(200)).body.recovery.version as number;
  const team = async (id: string) => (await agents.manager.get(`/api/dispatch/teams/${id}`).set(headers).expect(200)).body;
  const leads = async (id: string, memberId: string | null) => { const { version } = await team(id); return agents.manager.patch(`/api/dispatch/teams/${id}`).set(headers).send({ version, leadMemberId: memberId }).expect(200); };
  const waiting = async (kind: string) => (await db.query(`SELECT id FROM team_lead_sign_ins WHERE kind = $1 AND "doneAt" IS NULL AND "cancelledAt" IS NULL`, [kind]))[0]?.id as string;
  const complete = async (kind: string) => agents.it.post(`/api/it/sign-ins/${await waiting(kind)}`).set(headers).send({}).expect(201);
  /** A day in US Eastern, as the API counts them. */
  const day = (ahead = 0) => new Intl.DateTimeFormat('en-CA', { timeZone: 'America/New_York' }).format(new Date(Date.now() + ahead * 86_400_000));
  const member = async (path: string, body: Row) => { const [row] = await db.query('SELECT version FROM dispatch_members WHERE id = $1', [leader]); return agents.manager.post(`/api/dispatch/members/${leader}/${path}`).set(headers).send({ version: row.version, ...body }).expect(201); };

  beforeAll(async () => {
    const env = validateEnvironment({ NODE_ENV: 'test', DATABASE_URL: process.env.TEST_DATABASE_URL ?? 'postgresql://localhost/operations_m2_test', CORS_ORIGINS: 'http://localhost:3000', WEB_ORIGIN: 'http://localhost:3000',
      SESSION_SECRET: randomBytes(32).toString('hex'), BFF_SHARED_SECRET: randomBytes(32).toString('hex'), SESSION_TTL_SECONDS: 3600, MFA_ENCRYPTION_KEY: randomBytes(32).toString('base64') });
    headers = { 'x-workspace-key': env.BFF_SHARED_SECRET, origin: env.WEB_ORIGIN, 'x-csrf-protection': '1' }; mfaKey = env.MFA_ENCRYPTION_KEY!;
    if (!new URL(env.DATABASE_URL).pathname.endsWith('_test')) throw new Error('Dedicated _test database required');
    db = await new DataSource(databaseOptions(env)).initialize(); await db.runMigrations();
    const module = await Test.createTestingModule({ imports: [ConfigModule.forRoot({ isGlobal: true, ignoreEnvFile: true, load: [() => env] }), TypeOrmModule.forRoot(databaseOptions(env)), AuthModule, LoadRecoveryModule, WorkspaceModule, ItModule, DispatchModule] }).compile();
    app = module.createNestApplication(); closeSessions = installSessions(app, env); configureApp(app, env.CORS_ORIGINS); await app.init();
  }, 30000);
  beforeEach(async () => {
    await clearTables(db, 'TRUNCATE users, staff_sessions, login_attempts, staff_mfa, mcs, teams, dispatch_events, dispatch_members, member_assignments, team_lead_sign_ins, load_recoveries, notification_deliveries CASCADE');
    const passwordHash = await hashPassword(password);
    for (const key of Object.keys(ROLES) as Key[]) {
      users[key] = await db.getRepository(User).save({ firstName: key[0].toUpperCase() + key.slice(1), lastName: 'Example', email: `runs.${key}@example.test`, role: ROLES[key], status: UserStatus.ACTIVE, passwordHash });
      delete secrets[key];
    }
    for (const key of ['admin', 'riley', 'lead'] as Key[]) await signIn(key);
    for (const key of ['manager', 'it', 'safety'] as Key[]) await signIn(key, false);
    [{ id: mcId }] = await db.query(`INSERT INTO mcs (name, "nameKey") VALUES ('Northwind Freight', 'northwind freight') RETURNING id`);
    const add = async (first: string, account: string | null) => (await db.query(`INSERT INTO dispatch_members ("firstName", "lastName", status, "joinedAt", "accountUserId") VALUES ($1, 'Example', 'ACTIVE', now() - interval '90 days', $2) RETURNING id`, [first, account]))[0].id as string;
    leader = await add('Lead', users.lead.id); other = await add('Harper', null);
    [{ id: red }] = await db.query(`INSERT INTO teams (name, "nameKey", "mcId", "leadMemberId") VALUES ('Red team', 'red team', $1, $2) RETURNING id`, [mcId, leader]);
    [{ id: blue }] = await db.query(`INSERT INTO teams (name, "nameKey", "mcId") VALUES ('Blue team', 'blue team', $1) RETURNING id`, [mcId]);
    for (const [id, teamId] of [[leader, red], [other, blue]]) {
      await db.query(`INSERT INTO member_assignments ("memberId", "mcId", "teamId", "startedAt") VALUES ($1, $2, $3, now() - interval '90 days')`, [id, mcId, teamId]);
      await db.query(`INSERT INTO existing_member_records ("memberId", "addedBy", "companyEmail", "personalEmail") VALUES ($1, $2, $3, $4)`, [id, users.manager.id, id === leader ? users.lead.email : 'harper.work@example.test', `${id}@example.test`]);
    }
  });
  afterAll(async () => { if (closeSessions) await closeSessions(); if (app) await app.close(); if (db?.isInitialized) { await clearTables(db, 'TRUNCATE load_recoveries, teams, dispatch_events, dispatch_members, mcs, users CASCADE'); await db.destroy(); } });

  it('has one rule for every role, with and without the tick, the same in the code, in the SQL and in two-step verification', async () => {
    const made: User[] = [];
    for (const role of Object.values(Role)) for (const runsLoadRecoveries of [true, false]) for (const status of [UserStatus.ACTIVE, UserStatus.INACTIVE])
      made.push(await db.getRepository(User).save({ firstName: 'Rule', lastName: role, email: `${role.toLowerCase()}.${runsLoadRecoveries}.${status.toLowerCase()}@example.test`, role, status, runsLoadRecoveries, passwordHash: 'x' }));
    const told = new Set((await db.query(`SELECT u.id FROM users u WHERE ${RECOVERY_ALERT_RECIPIENTS_SQL}`)).map((row: { id: string }) => row.id));
    const security = new Map(((await agents.admin.get('/api/security').set(headers).expect(200)).body.people as { id: string; required: boolean }[]).map(one => [one.id, one]));
    for (const user of made) {
      const active = user.status === UserStatus.ACTIVE, expected = user.role === Role.RECOVERY_MANAGER || user.runsLoadRecoveries && LOAD_RECOVERY_READERS.includes(user.role), who = `${user.role} ${user.runsLoadRecoveries} ${user.status}`;
      expect([who, isRecoveryManager(user), told.has(user.id)]).toEqual([who, expected, expected && active]);
      expect([who, runsLoadRecovery({ ...user, emergency: false })]).toEqual([who, active && (expected || [Role.SYSTEM_ADMIN, Role.GENERAL_MANAGER].includes(user.role))]);
      const { required } = await app.get(MfaService).state(user);
      if (expected) expect([who, required]).toEqual([who, true]);
      if (active) expect([who, security.get(user.id)?.required]).toEqual([who, required]);
    }
    expect(JSON.stringify([...security.values()])).not.toContain('runsLoadRecoveries');
  });

  it('is given only by an administrator, to the roles that read recoveries, and recorded', async () => {
    await agents.manager.patch(`/api/users/${users.lead.id}`).set(headers).send({ runsLoadRecoveries: true }).expect(403);
    for (const key of ['it', 'claims', 'riley', 'admin'] as Key[]) { await change(key, { runsLoadRecoveries: true }, 400); expect(await saved(key)).toBe(false); }
    await change('lead', { runsLoadRecoveries: 'yes' }, 400); expect(await changes('lead')).toEqual([]);
    expect((await tick('lead')).body).toMatchObject({ role: 'TEAM_LEAD', runsLoadRecoveries: true }); await tick('lead');
    expect(await listed('lead')).toMatchObject({ runsLoadRecoveries: true, openRecoveries: 0 }); expect(await listed('manager')).toMatchObject({ runsLoadRecoveries: false });
    await tick('lead', false); expect(await changes('lead')).toEqual([{ on: true }, { on: false }]);
    const add = (over: Row) => agents.admin.post('/api/users').set(headers).send({ firstName: 'New', lastName: 'Example', email: 'runs.new@example.test', role: 'SAFETY_LEAD', runsLoadRecoveries: true, ...over });
    await add({ role: 'IT_SPECIALIST' }).expect(400); await add({}).expect(201);
    expect(await db.query(`SELECT "runsLoadRecoveries" AS runs FROM users WHERE email = 'runs.new@example.test'`)).toEqual([{ runs: true }]);
  });

  it('turns a team lead’s pages into a recovery manager’s at once, for every team, and back again', async () => {
    const id = await start(), menu = async () => (await agents.lead.get('/api/workspace/counts').set(headers).expect(200)).body.navigation.loadrecovery;
    await db.query(`UPDATE load_recoveries SET status = 'NEW' WHERE id = $1`, [id]); expect(await menu()).toBeUndefined(); await tick('lead'); expect(await menu()).toBe(1); await tick('lead', false); expect(await menu()).toBeUndefined();
    await db.query(`UPDATE load_recoveries SET status = 'FINDING' WHERE id = $1`, [id]);
    // Another team's recovery: not theirs to read, and never a manager's action.
    expect((await lr('lead', 'get').expect(200)).body).toMatchObject({ reader: true, total: 0 }); await lr('lead', 'get', `/${id}`).expect(404);
    const refused = await lr('lead', 'post', `/${id}/manager`, { version: 1 }).expect(403); expect(refused.body.reason).toBe('NO_LONGER_RUNS_RECOVERIES');
    expect((await lr('it' as Key, 'post', `/${id}/manager`, { version: 1 }).expect(403)).body.reason).toBeUndefined();
    await tick('lead');
    const list = (await lr('lead', 'get').expect(200)).body; expect(list.reader).toBeUndefined(); expect(list.items.map((one: Row) => one.id)).toEqual([id]);
    expect((await lr('lead', 'get', `/${id}`).expect(200)).body.recovery).toMatchObject({ problemReason: 'HEALTH', phone: '(202) 555-0119', exactPlace: 'Truck stop, exit 401' });
    await lr('lead', 'post', `/${id}/manager`, { version: await version(id) }).expect(200); expect(await listed('lead')).toMatchObject({ openRecoveries: 1 });
    expect((await agents.lead.get('/api/auth/me').set(headers).expect(200)).body.user).toMatchObject({ role: 'TEAM_LEAD', runsLoadRecoveries: true });
    await tick('lead', false);
    // No new sign-in: the next request is a reader's, and the recovery still names them.
    expect((await lr('lead', 'get').expect(200)).body.reader).toBe(true); await lr('lead', 'get', `/${id}`).expect(404); expect(await listed('lead')).toMatchObject({ runsLoadRecoveries: false, openRecoveries: 1 });
    await lr('riley', 'post', `/${id}/manager`, { version: await version(id) }).expect(200); expect(await listed('lead')).toMatchObject({ openRecoveries: 0 });
  });

  it('asks someone without two-step verification to sign in again and set it up, then lets them in', async () => {
    await lr('safety', 'get').expect(200); await tick('safety');
    await lr('safety', 'get').expect(401);
    const login = await request.agent(app.getHttpServer()).post('/api/auth/login').set(headers).send({ email: users.safety.email, password }).expect(200);
    expect(login.body.mfa).toBeTruthy(); await signIn('safety'); expect((await lr('safety', 'get').expect(200)).body.reader).toBeUndefined();
  });

  it('takes a note and a report from a page opened before the tick, and never shares a private note after it is gone', async () => {
    const id = await start({ dispatcherId: leader }), notes = async () => (await db.query(`SELECT body, shared FROM load_recovery_events WHERE kind = 'NOTE' ORDER BY "createdAt"`)) as Row[];
    await tick('lead');
    // The readers' page sends no choice: it says everyone sees the note.
    await lr('lead', 'post', `/${id}/notes`, { note: 'From the older page.' }).expect(200); await lr('lead', 'post', `/${id}/notes`, { note: 'Kept to managers.', shared: false }).expect(200);
    await lr('lead', 'post', '/report', form({ dispatcherId: leader, loadNumber: '9' })).expect(201);
    await tick('lead', false);
    const refused = await lr('lead', 'post', `/${id}/notes`, { note: 'Pay is $3,000.', shared: false }).expect(403); expect(refused.body.reason).toBe('NO_LONGER_RUNS_RECOVERIES');
    expect(await notes()).toEqual([{ body: 'From the older page.', shared: true }, { body: 'Kept to managers.', shared: false }]);
  });

  it('keeps the tick through a change of role that can have it, and drops it with one that can’t', async () => {
    await tick('lead'); await change('lead', { role: 'SAFETY_STAFF' }); expect(await saved('lead')).toBe(true);
    await change('lead', { role: 'IT_SPECIALIST' }); expect(await saved('lead')).toBe(false); expect((await changes('lead')).at(-1)).toEqual({ on: false, reason: 'role-changed' });
    await change('lead', { role: 'SAFETY_STAFF' }); expect(await saved('lead')).toBe(false);
    // A role that can't have it, sent with the tick: nothing of the request is kept.
    await tick('lead'); const before = await changes('lead');
    expect((await change('lead', { role: 'IT_SPECIALIST', runsLoadRecoveries: true }, 400)).body.message).toContain('can’t also run load recoveries');
    expect(await listed('lead')).toMatchObject({ role: 'SAFETY_STAFF', runsLoadRecoveries: true }); expect(await changes('lead')).toEqual(before);
  });

  it('goes when they stop leading, and IT turning them back on doesn’t give it back', async () => {
    await tick('lead'); await leads(red, null);
    // IT is told before it turns the account off.
    const task = ((await agents.it.get('/api/it/tasks?view=signin&signIns=1').set(headers).expect(200)).body.items as Row[]).find(row => row.kind === 'SIGN_IN'); expect(task).toMatchObject({ signIn: 'TURN_OFF', purpose: 'RUNS_RECOVERIES' });
    await complete('TURN_OFF'); expect(await saved('lead')).toBe(false); expect((await changes('lead')).at(-1)).toEqual({ on: false, reason: 'no-longer-team-lead' });
    await leads(red, leader); await complete('TURN_ON'); expect([await saved('lead'), (await db.getRepository(User).findOneByOrFail({ id: users.lead.id })).status]).toEqual([false, 'ACTIVE']);
  });

  it('waits through a leave while they lead, but not when an administrator turned the account off', async () => {
    await tick('lead'); await member('on-leave', { firstDay: day(), backOn: day(14), reason: 'Personal leave.', callsWhileAway: 'VOICEMAIL' });
    expect((await db.query(`SELECT u.id FROM users u WHERE u.id = $1 AND ${RECOVERY_ALERT_RECIPIENTS_SQL}`, [users.lead.id]))).toEqual([]);
    await member('on-leave/return', {}); await complete('TURN_ON'); expect(await saved('lead')).toBe(true);
    await change('lead', { status: 'INACTIVE' }); expect(await saved('lead')).toBe(true);
    if (!(await waiting('TURN_ON'))) await db.query(`INSERT INTO team_lead_sign_ins ("memberId", kind) VALUES ($1, 'TURN_ON')`, [leader]);
    await complete('TURN_ON'); expect(await saved('lead')).toBe(false);
  });

  it('goes when they stopped leading before or during a leave, whatever IT does later', async () => {
    const away = { firstDay: day(), backOn: day(14), reason: 'Personal leave.', callsWhileAway: 'VOICEMAIL' };
    // During it: the account is off already, so only IT turning it on can see it.
    await tick('lead'); await member('on-leave', away); await leads(red, null); await member('on-leave/return', {}); await leads(red, leader);
    await complete('TURN_ON'); expect(await saved('lead')).toBe(false); expect((await changes('lead')).at(-1)).toEqual({ on: false, reason: 'team-lead-again' });
    // Before it, with IT's request to turn the account off still waiting.
    await tick('lead'); await leads(red, null); await member('on-leave', away); expect(await saved('lead')).toBe(false); expect((await changes('lead')).at(-1)).toEqual({ on: false, reason: 'no-longer-team-lead' });
    await member('on-leave/return', {}); await leads(red, leader); await complete('TURN_ON'); expect(await saved('lead')).toBe(false);
  });

  it.each([['with their account on', false], ['with their account turned off before', true]])('goes when they leave, %s', async (_, off) => {
    await tick('lead'); if (off) await change('lead', { status: 'INACTIVE' });
    await leads(red, null); await member('leave', { leftAt: day(), reason: 'Resigned for another job.' });
    expect(await saved('lead')).toBe(false); expect((await changes('lead')).at(-1)).toEqual({ on: false, reason: 'member-left' });
  });

  it('refuses to roll back while anyone has it, then rolls back and forward again', async () => {
    const names = migrationNames(db), mine = 'RunLoadRecoveries1794090000000', previous = names[names.indexOf(mine) - 1];
    await tick('lead'); await change('lead', { status: 'INACTIVE' }); await undoTo(db, mine); await expect(db.undoLastMigration()).rejects.toThrow('Refusing to roll back'); expect(await saved('lead')).toBe(true);
    await db.query('UPDATE users SET "runsLoadRecoveries" = false'); await undoTo(db, previous); expect(await latestApplied(db)).toBe(previous);
    await db.runMigrations(); expect(await latestApplied(db)).toBe(newestMigration(db)); expect(await saved('lead')).toBe(false);
  });
});
