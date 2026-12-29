import { randomBytes } from 'node:crypto';
import { ConfigModule } from '@nestjs/config';
import { Test } from '@nestjs/testing';
import { TypeOrmModule } from '@nestjs/typeorm';
import { DataSource } from 'typeorm';
import { validateEnvironment } from '../src/config/environment';
import { databaseOptions } from '../src/database/options';
import { GoogleChecksService } from '../src/modules/google/google.service';
import { AccountsRegisterService } from '../src/modules/it/accounts-register';
import { RegisterSaysModule, RegisterSaysService } from '../src/modules/register-says/register-says';
import { RingCentralCompareService } from '../src/modules/ringcentral/ringcentral-compare';
import { RingCentralConnectionsModule } from '../src/modules/ringcentral/ringcentral-connections';
import { RingCentralConnectionsService } from '../src/modules/ringcentral/ringcentral-connections';
import { RingCentralReadService } from '../src/modules/ringcentral/ringcentral-read';
import { Role, UserStatus, type User } from '../src/modules/users/user.entity';
import { connectRcAccount, RC_ACCOUNT as HOME, RC_KEY, removeRcAccount } from './rc-account';

// Section 99, slice 2: the Accounts register with what the last read of Google and RingCentral says, in a dedicated *_test database.
// Both copies are written directly: nothing calls Google or RingCentral. Fictional people, example.test and 555-01xx only.
const integration = process.env.TEST_DATABASE_URL ? describe : describe.skip;
const LAST = 'Regsays', DOMAIN = 'regsays.example.test';

integration('The register with what Google and RingCentral say (disposable PostgreSQL)', () => {
  let db: DataSource, says: RegisterSaysService, register: AccountsRegisterService, google: GoogleChecksService, rc: RingCentralCompareService, reads: RingCentralReadService, connections: RingCentralConnectionsService, close: () => Promise<void>, connection = '';
  const admin = { id: '', role: Role.SYSTEM_ADMIN, status: UserStatus.ACTIVE } as User;

  beforeAll(async () => {
    const env = validateEnvironment({ NODE_ENV: 'test', DATABASE_URL: process.env.TEST_DATABASE_URL, CORS_ORIGINS: 'http://localhost:3000', WEB_ORIGIN: 'http://localhost:3000',
      SESSION_SECRET: randomBytes(32).toString('hex'), BFF_SHARED_SECRET: randomBytes(32).toString('hex'), SESSION_TTL_SECONDS: 3600, RINGCENTRAL_KEYS_ENCRYPTION_KEY: RC_KEY, RINGCENTRAL_API_BASE: 'http://127.0.0.1:9' });
    if (!new URL(env.DATABASE_URL).pathname.endsWith('_test')) throw new Error('Dedicated _test database required');
    db = await new DataSource(databaseOptions(env)).initialize(); await db.runMigrations();
    const module = await Test.createTestingModule({ imports: [ConfigModule.forRoot({ isGlobal: true, ignoreEnvFile: true, load: [() => env] }), TypeOrmModule.forRoot(databaseOptions(env)), RegisterSaysModule, RingCentralConnectionsModule] }).compile();
    const app = module.createNestApplication(); await app.init();
    const get = <T>(type: new (...args: never[]) => T) => app.get(type, { strict: false });
    says = get(RegisterSaysService); register = get(AccountsRegisterService); google = get(GoogleChecksService); rc = get(RingCentralCompareService); reads = get(RingCentralReadService); connections = get(RingCentralConnectionsService);
    close = async () => { await app.close(); };
    admin.id = (await db.query(`SELECT id FROM users WHERE lower(email) = 'regsays.admin@example.test'`))[0]?.id
      ?? (await db.query(`INSERT INTO users ("firstName","lastName",email,role,status,"passwordHash") VALUES ('Fictional','Staff','regsays.admin@example.test','SYSTEM_ADMIN','ACTIVE','x') RETURNING id`))[0].id;
    await db.query(`UPDATE users SET status = 'ACTIVE' WHERE id = $1`, [admin.id]);
  }, 60000);
  const clear = async () => {
    await db.query(`DELETE FROM it_onboarding_tasks WHERE "requestId" IN (SELECT id FROM it_onboarding_requests WHERE "memberId" IN (SELECT id FROM dispatch_members WHERE "lastName" = '${LAST}'))`);
    const ours = `SELECT id FROM dispatch_members WHERE "lastName" = '${LAST}'`;
    for (const table of ['it_onboarding_requests', 'it_removal_requests', 'member_shared_accounts', 'member_company_accounts', 'member_load_board_seats', 'existing_member_records']) await db.query(`DELETE FROM ${table} WHERE "memberId" IN (${ours})`);
    await db.query(`DELETE FROM dispatch_members WHERE "lastName" = '${LAST}'`);
    await db.query(`DELETE FROM company_mailboxes WHERE "valueKey" LIKE '55501001%' OR "valueKey" LIKE '%@${DOMAIN}'`); await db.query(`DELETE FROM account_closures WHERE "valueKey" LIKE '55501001%' OR "valueKey" LIKE '%@${DOMAIN}'`);
    for (const table of ['google_known', 'google_directory_users', 'google_missed', 'rc_directory_users', 'rc_numbers', 'rc_known']) await db.query(`DELETE FROM ${table}`);
  };
  beforeEach(async () => {
    await clear(); await db.query(`DELETE FROM login_attempts`);
    await connectRcAccount(db, 'Aspen Regsays', DOMAIN);
    await db.query(`UPDATE rc_connections SET "lastReadAt" = now(), "lastGoodReadAt" = now(), "lastReadMs" = 0 WHERE id = $1`, [HOME]);
    connection = (await db.query(`UPDATE google_connections SET "checksOn" = true, "testPassedAt" = now(), "lastReadAt" = now(), "lastGoodReadAt" = now(), "lastReadMs" = 0 WHERE domain = $1 RETURNING id`, [DOMAIN]))[0][0].id;
  });
  afterEach(() => jest.restoreAllMocks());
  afterAll(async () => {
    await clear().catch(() => undefined); if (db) await removeRcAccount(db, DOMAIN).catch(() => undefined);
    await db?.query(`UPDATE users SET status = 'INACTIVE' WHERE email = 'regsays.admin@example.test'`).catch(() => undefined); await close?.(); await db?.destroy();
  });

  /** Someone with a record: they left 5 days ago unless said otherwise. */
  const person = async (first: string, over: { status?: string; email?: string | null; number?: string | null; leftDays?: number } = {}) => {
    const { status = 'LEFT', email = `${first.toLowerCase()}@${DOMAIN}`, number = null, leftDays = 5 } = over;
    const id = (await db.query(`INSERT INTO dispatch_members ("firstName","lastName",status,position,"joinedAt","leftAt") VALUES ($1,$2,$3::varchar,'DISPATCHER',now() - interval '90 days', CASE WHEN $3::varchar = 'LEFT' THEN now() - make_interval(days => $4) END) RETURNING id`, [first, LAST, status, leftDays]))[0].id as string;
    await db.query(`INSERT INTO existing_member_records ("memberId","addedBy","companyEmail","ringCentralNumber") VALUES ($1,$2,$3,$4)`, [id, admin.id, email, number]);
    return id;
  };
  let next = 0;
  const inGoogle = (email: string, over: { suspended?: boolean; aliases?: string[]; login?: number | null } = {}) => db.query(`INSERT INTO google_directory_users ("googleId","primaryEmail",aliases,suspended,archived,"lastLoginDay","readAt","connectionId") VALUES ($1,$2,$3,$4,false,CASE WHEN $5::int IS NULL THEN NULL ELSE current_date - $5::int END,now(),$6)`,
    [`g${++next}`, email.includes('@') ? email : `${email}@${DOMAIN}`, over.aliases ?? [], over.suspended ?? false, over.login ?? null, connection]);
  const inRc = async (id: string, email: string | null, status: string, ...keys: string[]) => {
    await db.query(`INSERT INTO rc_directory_users (id, extension, name, email, status, type, "readAt", "connectionId") VALUES ($1,$2,'Name in RingCentral',$3,$4,'User',now(),$5)`, [id, id.slice(-3), email && `${email}@${DOMAIN}`, status, HOME]);
    for (const key of keys) await db.query(`INSERT INTO rc_numbers ("numberKey","usageType","userId","readAt","connectionId") VALUES ($1,'DirectNumber',$2,now(),$3)`, [key, id, HOME]);
  };
  const removal = async (memberId: string, email: string, done: boolean, number: string | null = null) => (await db.query(`INSERT INTO it_removal_requests ("memberId","managerId","createdBy",profile,"emailAfter","dueOn","completedAt","ringCentralOff") VALUES ($1,$2,$2,$3,'SUSPEND',current_date,CASE WHEN $4 THEN now() - interval '1 day' END,$5) RETURNING id`,
    [memberId, admin.id, JSON.stringify({ companyEmail: `${email}@${DOMAIN}`, ...(number ? { ringCentralNumber: number } : {}) }), done, number ? '{USER,SMS,INBOUND_RECORDING,OUTBOUND_RECORDING}' : '{}']))[0].id as string;
  const email = (name: string) => `EMAIL:${name}@${DOMAIN}`;
  /** Only this suite's rows: the shared test database may hold other suites' people. */
  const answer = async (user = admin) => {
    const { says: all, ...list } = await says.says(user), ours = (id: string) => id.includes(DOMAIN) || id.includes('55501001') || id.startsWith('EXTRA:');
    return { ...all, list, line: (id: string) => all.lines.find(line => line.id === id), rows: Object.fromEntries(all.lists.map(entry => [entry.key, entry.rows.filter(row => ours(row.id)).map(row => row.id)])) as Record<string, string[]> };
  };

  it('puts what is on first, in the order that matters, and lists nothing a read says is off', async () => {
    await person('Casey', { leftDays: 5 }); await person('Drew', { leftDays: 30 }); await person('Emery', { leftDays: 60 }); await person('Finley'); await person('Gray');
    await inGoogle('casey', { login: 1 }); await inGoogle('drew', { login: 40 }); await inGoogle('emery'); await inGoogle('finley', { suspended: true });
    const marked = (await google.compare(admin)).rows.find(row => row.email === `emery@${DOMAIN}`)!;
    await db.query(`INSERT INTO google_known (kind,"valueKey",fingerprint,note,"markedBy","connectionId") VALUES ('LEFT_ACTIVE',$1,$2,'kept for a vendor',$3,$4)`, [marked.email, (marked as { fingerprint?: string }).fingerprint ?? 'x', admin.id, connection]);
    const { rows, line } = await answer();
    // Signed in after their last day comes before someone who left longer ago.
    expect(rows.STILL_ON.slice(0, 2)).toEqual([email('casey'), email('drew')]);
    expect(line(email('casey'))).toMatchObject({ state: 'ON', button: 'COMPARE', menu: ['MAILBOX'], account: connection, read: { service: 'GOOGLE', state: 'ACTIVE', signedInAfter: true, since: null } });
    expect(line(email('drew'))!.read).toMatchObject({ signedInAfter: false });
    expect(line(email('finley'))).toMatchObject({ list: null, state: 'SUSPENDED', button: null }); expect(line(email('gray'))).toMatchObject({ list: null, state: 'NOT_FOUND', button: null });
    expect([rows.BY_HAND, rows.FIX].flatMap(list => list ?? []).filter(id => id.includes(DOMAIN))).toEqual([]);
  });

  it('agrees with both compare pages: every account still on there is still on here, and no other', async () => {
    const casey = await person('Casey', { number: '(555) 010-0144' }), noa = await person('Noa', { number: '(555) 010-0145' }), kai = await person('Kai', { number: '(555) 010-0146' });
    await person('Riley', { status: 'ACTIVE' }); await person('Pat', { number: '(555) 010-0147' });
    await inGoogle('casey'); await inGoogle('kai.lane', { aliases: [`kai@${DOMAIN}`] }); await inGoogle('riley', { aliases: [`pat@${DOMAIN}`] });
    await inRc('6201', 'casey', 'Enabled', '5550100144'); await inRc('6202', 'noa', 'Enabled'); await inRc('6203', 'kai', 'Disabled', '5550100146'); await inRc('6204', 'riley', 'Enabled', '5550100147'); await inRc('6205', 'casey', 'Enabled', '5550100199');
    await removal(casey, 'casey', true, '(555) 010-0144'); await removal(noa, 'noa', false); expect(kai).toBeTruthy();
    const { rows, line, extras } = await answer();
    const compared = [...(await google.compare(admin)).rows.filter(row => row.kind === 'LEFT_ACTIVE').map(row => `EMAIL:${row.email}`), ...(await rc.compare(admin)).rows.filter(row => row.kind === 'LEFT_ENABLED').map(row => row.key)].filter(id => id.includes(DOMAIN) || id.startsWith('5550100') || id.startsWith('62'));
    expect(rows.STILL_ON).toHaveLength(compared.length); expect(compared).toHaveLength(5);
    // A finished removal lists it, and it is on: flagged again, and never offered as a company mailbox.
    expect(line(email('casey'))).toMatchObject({ list: 'STILL_ON', button: 'COMPARE', menu: [] });
    expect(line(email('kai'))!.read).toMatchObject({ state: 'ACTIVE', main: `kai.lane@${DOMAIN}` });
    expect(line(email('pat'))).toMatchObject({ list: null, state: 'SOMEONE_ELSE', read: { now: { name: `Riley ${LAST}`, by: 'ALIAS' } } });
    expect(line('NUMBER:5550100147')).toMatchObject({ list: null, state: 'SOMEONE_ELSE', read: { now: { name: `Riley ${LAST}`, by: 'USER' } } });
    // The number is gone, and their own user is on.
    expect(line('NUMBER:5550100145')).toMatchObject({ list: 'STILL_ON', state: 'ON', read: { ownUser: { extension: '202' } } }); expect(line('NUMBER:5550100146')).toMatchObject({ list: null, state: 'DISABLED' });
    expect(extras.filter(extra => extra.number.replace(/\D/g, '').endsWith('5550100199'))).toEqual([expect.objectContaining({ why: 'NO_RECORD', name: `Casey ${LAST}`, extension: '205' })]);
    // Nothing RingCentral has of a person is answered: not its name, not its email.
    expect(JSON.stringify(extras) + JSON.stringify(line('NUMBER:5550100144'))).not.toMatch(/Name in RingCentral|@/);
  });

  it('lists a leaver’s user whose number is recorded for someone here now', async () => {
    await person('Casey', { number: '(555) 010-0144' }); await person('Riley', { status: 'ACTIVE', number: '(555) 010-0144' }); await inRc('6201', 'casey', 'Enabled', '5550100144');
    const { extras, rows } = await answer();
    expect(extras).toEqual([expect.objectContaining({ why: 'RECORDED_HERE', names: [`Riley ${LAST}`], name: `Casey ${LAST}` })]); expect(rows.STILL_ON).toEqual([extras[0].id]);
  });

  it('asks IT to check only what no read covers, and says why', async () => {
    const drew = await person('Drew', { email: 'drew@lakeside.example.test' }), noa = await person('Noa', { leftDays: 0 });
    await db.query(`UPDATE dispatch_members SET "leftAt" = now() + interval '1 minute' WHERE id = $1`, [noa]);
    let { line } = await answer();
    expect(line('EMAIL:drew@lakeside.example.test')).toMatchObject({ list: 'BY_HAND', button: 'CLOSE', menu: ['MAILBOX'], unread: { why: 'NO_ACCOUNT', service: 'GOOGLE' } });
    // Read before they left: it says nothing about them since.
    expect(line(email('noa'))).toMatchObject({ list: 'BY_HAND', unread: { why: 'OLD' } });
    // A checklist looked for it since, and Google didn't have it: that is a newer read.
    await db.query(`INSERT INTO google_missed (email,"missedAt","connectionId") VALUES ($1, now() + interval '2 minutes', $2)`, [`noa@${DOMAIN}`, connection]);
    expect((await answer()).line(email('noa'))).toMatchObject({ list: null, state: 'NOT_FOUND' });
    await db.query(`UPDATE google_connections SET "checksOn" = false WHERE id = $1`, [connection]);
    ({ line } = await answer()); expect(line(email('noa'))!.unread).toMatchObject({ why: 'CHECKS_OFF', mcName: 'Aspen Regsays' });
    // On an open removal, IT finishes it there.
    const id = await removal(drew, 'drew', false); await db.query(`UPDATE it_removal_requests SET profile = '{"companyEmail":"drew@lakeside.example.test"}' WHERE id = $1`, [id]);
    expect((await answer()).line('EMAIL:drew@lakeside.example.test')).toMatchObject({ list: 'BY_HAND', button: 'REMOVAL', menu: [] });
  });

  it('shows its answer where nothing was read, and flags it again when a read says it is on', async () => {
    const casey = await person('Casey'); await removal(casey, 'casey', true);
    await db.query(`UPDATE google_connections SET "checksOn" = false WHERE id = $1`, [connection]);
    expect((await answer()).line(email('casey'))).toMatchObject({ list: null, state: 'OFF', button: null });
    // Its last read, before the checks went off, saw it on after that removal: the removal says nothing any more.
    await inGoogle('casey'); expect((await answer()).line(email('casey'))).toMatchObject({ list: 'BY_HAND', state: null });
    await db.query(`UPDATE google_connections SET "checksOn" = true WHERE id = $1`, [connection]);
    expect((await answer()).line(email('casey'))).toMatchObject({ list: 'STILL_ON', state: 'ON' });
  });

  it('someone here still uses it: still on while it is on, and a record to correct once it is off', async () => {
    const casey = await person('Casey'), riley = await person('Riley', { status: 'ACTIVE', email: null });
    await db.query(`INSERT INTO member_shared_accounts ("memberId",kind,value,"createdBy") VALUES ($1,'EMAIL',$2,$3)`, [riley, `casey@${DOMAIN}`, admin.id]); expect(casey).toBeTruthy();
    await inGoogle('casey'); expect((await answer()).line(email('casey'))).toMatchObject({ list: 'STILL_ON', usedOff: false });
    await db.query(`UPDATE google_directory_users SET suspended = true`);
    const { line, rows } = await answer(); expect(line(email('casey'))).toMatchObject({ list: 'FIX', state: 'SUSPENDED', usedOff: true }); expect(rows.FIX).toContain(email('casey'));
  });

  it('never tells the emergency administrator anything of RingCentral', async () => {
    await person('Casey', { number: '(555) 010-0144' }); await inGoogle('casey'); await inRc('6201', 'casey', 'Enabled', '5550100144');
    const seen = await answer({ ...admin, emergency: true } as User);
    expect(seen.line('NUMBER:5550100144')).toEqual(expect.objectContaining({ list: 'NUMBERS_OPEN', state: null, read: null, unread: null, known: null, account: null, button: null, menu: [] }));
    expect(seen.line(email('casey'))).toMatchObject({ list: 'STILL_ON', button: 'COMPARE', menu: [] }); expect(seen.extras).toEqual([]);
    expect([...seen.reads, ...seen.exceptions].map(one => one.service)).not.toContain('RINGCENTRAL'); expect(seen.list.canChange).toBe(false);
  });

  describe('Losing RingCentral’s copy never turns a leaver’s account off', () => {
    const kept = async () => (await db.query(`SELECT id, name, extension FROM rc_directory_users ORDER BY id`)) as { id: string; name: string | null; extension: string | null }[];
    beforeEach(async () => {
      const casey = await person('Casey', { number: '(555) 010-0144' }); await person('Drew', { number: '(555) 010-0145' }); await person('Alex', { status: 'ACTIVE', number: '(555) 010-0146' });
      await removal(casey, 'casey', true, '(555) 010-0144');
      await inRc('6201', 'casey', 'Enabled', '5550100144'); await inRc('6202', 'drew', 'Disabled', '5550100145'); await inRc('6203', 'alex', 'Enabled', '5550100146');
    });
    const check = async () => {
      expect(await kept()).toEqual([{ id: '6201', name: null, extension: null }]);
      const { line } = await answer(); expect(line('NUMBER:5550100144')).toMatchObject({ list: 'BY_HAND', state: null }); expect(line('NUMBER:5550100145')).toMatchObject({ list: 'BY_HAND' });
    };
    it('when its checks are turned off, also after the next clean-up', async () => {
      const [{ version }] = await db.query(`SELECT version FROM rc_connections WHERE id = $1`, [HOME]);
      await connections.update(admin, HOME, { version, checksOn: false }); await check(); await reads.tick(); await check();
      expect((await answer()).line('NUMBER:5550100144')!.unread).toMatchObject({ why: 'CHECKS_OFF', mcName: 'Aspen Regsays' });
      // The kept row says nothing to a checklist: someone new with that number isn't looked for in an account whose checks are off.
      const [{ id }] = await db.query(`INSERT INTO it_onboarding_requests (purpose,"memberId","managerId","requestedBy",profile,"companyEmail") SELECT 'RESTORE', id, $1, $1, '{"ringCentralNumber":"(555) 010-0144"}', 'new.regsays@example.test' FROM dispatch_members WHERE "lastName" = '${LAST}' AND "firstName" = 'Alex' RETURNING id`, [admin.id]);
      await db.query(`INSERT INTO it_onboarding_tasks ("requestId",key,status) VALUES ($1,'RINGCENTRAL','PENDING')`, [id]);
      expect((await reads.forChecklist(admin, 'setup', id)).mcName).toBeNull(); await db.query(`DELETE FROM it_onboarding_tasks WHERE "requestId" = $1`, [id]); await db.query(`DELETE FROM it_onboarding_requests WHERE id = $1`, [id]);
      // Nobody needs it any more once IT answers for it.
      await db.query(`INSERT INTO account_closures (kind,"valueKey","checkedBy") VALUES ('NUMBER','5550100144',$1)`, [admin.id]); await db.query(`UPDATE it_removal_requests SET "completedAt" = now() WHERE "memberId" IN (SELECT id FROM dispatch_members WHERE "lastName" = '${LAST}')`);
      expect((await answer()).line('NUMBER:5550100144')).toMatchObject({ list: null, state: 'OFF' });
    });
    it('after 30 days without a good read', async () => {
      await db.query(`UPDATE rc_connections SET "lastGoodReadAt" = now() - interval '31 days', "lastReadAt" = now(), "refusedAt" = now(), "refusedCode" = 'RC_TOKEN_400' WHERE id = $1`, [HOME]); await db.query(`UPDATE rc_directory_users SET "readAt" = now() - interval '31 days'`); await db.query(`UPDATE rc_numbers SET "readAt" = now() - interval '31 days'`);
      await db.query(`UPDATE it_removal_requests SET "completedAt" = now() - interval '40 days' WHERE "memberId" IN (SELECT id FROM dispatch_members WHERE "lastName" = '${LAST}')`); await db.query(`UPDATE dispatch_members SET "leftAt" = now() - interval '45 days' WHERE "lastName" = '${LAST}' AND status = 'LEFT'`);
      await reads.tick(); await check(); await reads.tick(); await check();
    });
  });

  it('the register names when each holder left, was answered for, and had a setup finished', async () => {
    const casey = await person('Casey', { leftDays: 9 }); await removal(casey, 'casey', true);
    await db.query(`INSERT INTO it_onboarding_requests (purpose,"memberId","managerId","requestedBy",profile,"companyEmail","completedAt") VALUES ('RESTORE',$1,$2,$2,'{}',$3,now() - interval '60 days')`, [casey, admin.id, `casey@${DOMAIN}`]);
    const [holder] = (await register.register()).accounts.find(account => account.value === `casey@${DOMAIN}`)!.holders, days = (at: Date | null) => at && Math.round((Date.now() - at.getTime()) / 86_400_000);
    expect([holder.leftWhen, holder.answeredAt, holder.setupAt].map(days)).toEqual([9, 1, 60]);
  });
});
