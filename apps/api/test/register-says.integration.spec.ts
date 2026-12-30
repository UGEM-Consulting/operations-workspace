import { generateKeyPairSync, randomBytes } from 'node:crypto';
import type { INestApplication } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { Test } from '@nestjs/testing';
import { TypeOrmModule } from '@nestjs/typeorm';
import { DataSource } from 'typeorm';
import { validateEnvironment } from '../src/config/environment';
import { databaseOptions } from '../src/database/options';
import { GoogleConnectionsModule, GoogleConnectionsService } from '../src/modules/google/google-connections';
import { GoogleChecksService } from '../src/modules/google/google.service';
import { AccountsRegisterService } from '../src/modules/it/accounts-register';
import { readCompanies } from '../src/modules/register-says/register-companies';
import { mainOf } from '../src/modules/register-says/register-people';
import { memberPlace } from '../src/modules/dispatch/create-member';
import { idOf, RegisterSaysController, RegisterSaysModule, RegisterSaysService } from '../src/modules/register-says/register-says';
import { RingCentralCompareService } from '../src/modules/ringcentral/ringcentral-compare';
import { RingCentralConnectionsModule } from '../src/modules/ringcentral/ringcentral-connections';
import { RingCentralConnectionsService } from '../src/modules/ringcentral/ringcentral-connections';
import { RingCentralReadService } from '../src/modules/ringcentral/ringcentral-read';
import { Role, UserStatus, type User } from '../src/modules/users/user.entity';
import { OTHER_EMAIL_EVENT } from '../src/modules/it/other-emails';
import { connectRcAccount, RC_ACCOUNT as HOME, RC_KEY, removeRcAccount } from './rc-account';

// Section 99, slice 2: the Accounts register with what the last read of Google and RingCentral says, in a dedicated *_test database.
// Both copies are written directly: nothing calls Google or RingCentral. Fictional people, example.test and 555-01xx only.
const integration = process.env.TEST_DATABASE_URL ? describe : describe.skip;
const LAST = 'Regsays', DOMAIN = 'regsays.example.test', OTHER = '00000000-0000-4000-8000-00000000008a', MAIN = 'mainco.regsays.example.test';

integration('The register with what Google and RingCentral say (disposable PostgreSQL)', () => {
  let db: DataSource, says: RegisterSaysService, register: AccountsRegisterService, google: GoogleChecksService, rc: RingCentralCompareService, reads: RingCentralReadService, connections: RingCentralConnectionsService, close: () => Promise<void>, app: INestApplication, connection = '';
  const admin = { id: '', role: Role.SYSTEM_ADMIN, status: UserStatus.ACTIVE } as User;

  beforeAll(async () => {
    const env = validateEnvironment({ NODE_ENV: 'test', DATABASE_URL: process.env.TEST_DATABASE_URL, CORS_ORIGINS: 'http://localhost:3000', WEB_ORIGIN: 'http://localhost:3000',
      SESSION_SECRET: randomBytes(32).toString('hex'), BFF_SHARED_SECRET: randomBytes(32).toString('hex'), SESSION_TTL_SECONDS: 3600, RINGCENTRAL_KEYS_ENCRYPTION_KEY: RC_KEY, GOOGLE_WORKSPACE_DOMAIN: MAIN, GOOGLE_API_BASE: 'http://127.0.0.1:9',
      GOOGLE_SERVICE_ACCOUNT_KEY_BASE64: Buffer.from(JSON.stringify({ type: 'service_account', client_email: 'reader@regsays.example.test', private_key: generateKeyPairSync('rsa', { modulusLength: 2048 }).privateKey.export({ type: 'pkcs8', format: 'pem' }) })).toString('base64'), RINGCENTRAL_API_BASE: 'http://127.0.0.1:9' });
    if (!new URL(env.DATABASE_URL).pathname.endsWith('_test')) throw new Error('Dedicated _test database required');
    db = await new DataSource(databaseOptions(env)).initialize(); await db.runMigrations();
    const module = await Test.createTestingModule({ imports: [ConfigModule.forRoot({ isGlobal: true, ignoreEnvFile: true, load: [() => env] }), TypeOrmModule.forRoot(databaseOptions(env)), RegisterSaysModule, RingCentralConnectionsModule, GoogleConnectionsModule] }).compile();
    app = module.createNestApplication(); await app.init();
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
    await db.query(`DELETE FROM it_account_tasks WHERE "requestId" IN (SELECT id FROM it_account_requests WHERE "memberId" IN (${ours}))`);
    await db.query(`DELETE FROM it_removal_activity WHERE "requestId" IN (SELECT id FROM it_removal_requests WHERE "memberId" IN (${ours}))`);
    for (const table of ['it_onboarding_requests', 'it_removal_requests', 'member_shared_accounts', 'member_company_accounts', 'member_load_board_seats', 'existing_member_records', 'it_account_requests', 'member_notices']) await db.query(`DELETE FROM ${table} WHERE "memberId" IN (${ours})`);
    await db.query(`DELETE FROM dispatch_events WHERE "memberId" IN (${ours})`);
    await db.query(`DELETE FROM dispatch_members WHERE "lastName" = '${LAST}'`); await db.query(`DELETE FROM load_board_accounts WHERE name LIKE '${LAST}%'`); await db.query(`DELETE FROM rc_connections WHERE id = '${OTHER}'`);
    await db.query(`DELETE FROM company_mailboxes WHERE "valueKey" LIKE '55501001%' OR "valueKey" LIKE '%@${DOMAIN}'`); await db.query(`DELETE FROM account_closures WHERE "valueKey" LIKE '55501001%' OR "valueKey" LIKE '%@${DOMAIN}'`);
    if (admin.id) await db.query(`DELETE FROM list_events WHERE list IN ('ACCOUNT_CLOSED', 'COMPANY_MAILBOX') AND "actorId" = $1`, [admin.id]);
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
  const inRcAt = async (account: string, id: string, email: string | null, status: string, ...keys: string[]) => {
    await db.query(`INSERT INTO rc_directory_users (id, extension, name, email, status, type, "readAt", "connectionId") VALUES ($1,$2,'Name in RingCentral',$3,$4,'User',now(),$5)`, [id, id.slice(-3), email && `${email}@${DOMAIN}`, status, account]);
    for (const key of keys) await db.query(`INSERT INTO rc_numbers ("numberKey","usageType","userId","readAt","connectionId") VALUES ($1,'DirectNumber',$2,now(),$3)`, [key, id, account]);
  };
  const inRc = (id: string, email: string | null, status: string, ...keys: string[]) => inRcAt(HOME, id, email, status, ...keys);
  const checksOff = async () => { const [{ version }] = await db.query(`SELECT version FROM rc_connections WHERE id = $1`, [HOME]); await connections.update(admin, HOME, { version, checksOn: false }); };
  const removal = async (memberId: string, email: string, done: boolean, number: string | null = null) => (await db.query(`INSERT INTO it_removal_requests ("memberId","managerId","createdBy",profile,"emailAfter","dueOn","completedAt","ringCentralOff") VALUES ($1,$2,$2,$3,'SUSPEND',current_date,CASE WHEN $4 THEN now() - interval '1 day' END,$5) RETURNING id`,
    [memberId, admin.id, JSON.stringify({ companyEmail: `${email}@${DOMAIN}`, ...(number ? { ringCentralNumber: number } : {}) }), done, number ? '{USER,SMS,INBOUND_RECORDING,OUTBOUND_RECORDING}' : '{}']))[0].id as string;
  /** Every finished removal of theirs is reversed, as Bring back does it. */
  const reversed = () => db.query(`UPDATE it_removal_requests SET "cancelledAt" = now(), "reversedAt" = now() WHERE "completedAt" IS NOT NULL AND "memberId" IN (SELECT id FROM dispatch_members WHERE "lastName" = '${LAST}')`);
  const email = (name: string) => `EMAIL:${name}@${DOMAIN}`;
  /** Only this suite's rows: the shared test database may hold other suites' people. */
  const answer = async (user = admin) => {
    const { says: all, ...list } = await says.says(user), mine = new Set([...list.seats.filter(seat => seat.name.endsWith(LAST)), ...list.boards.filter(board => board.name.startsWith(LAST))].map(item => item.id));
    const ours = (id: string) => id.includes(DOMAIN) || id.includes('55501001') || id.startsWith('EXTRA:') || mine.has(id);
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
    // And the home page counts what each page then lists.
    const home = await says.needsYou(admin), leftEnabled = (await rc.compare(admin)).rows.filter(row => row.kind === 'LEFT_ENABLED' && !row.known).length;
    expect(home).toEqual({ google: (await google.compare(admin)).rows.filter(row => row.kind === 'LEFT_ACTIVE' && !row.known).length, ringcentral: leftEnabled, byHand: (await answer()).lists.find(entry => entry.key === 'BY_HAND')?.rows.length ?? 0, leaving: { google: 0, ringcentral: 0 } });
    // Casey twice (a second number), and Noa's own user once.
    expect((await rc.status(admin)).leftEnabled).toBe(leftEnabled); expect(leftEnabled).toBeGreaterThanOrEqual(3); expect(home.google).toBeGreaterThanOrEqual(2);
    // Each by the account it is: an extra by its row there, a number by its digits, an own user by its number's row.
    expect(compared).toHaveLength(5); expect(rows.STILL_ON.map(id => id.replace(/^EXTRA:.*:/, '').replace(/^NUMBER:5550100145$/, '6202').replace(/^NUMBER:/, '')).sort()).toEqual([...compared].sort());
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

  it('a number the open removal doesn’t list never leads to that removal', async () => {
    const casey = await person('Casey', { number: '(555) 010-0144' }), id = await removal(casey, 'casey', false, '(555) 010-0144'), homeBefore = (await says.needsYou(admin)).google;
    // One an open removal lists counts on the home page too: that page shows a removal only once it is due.
    await inGoogle('casey'); expect((await says.needsYou(admin)).google).toBe(homeBefore + 1); await inRc('6201', 'casey', 'Enabled', '5550100144'); await inRc('6205', 'casey', 'Enabled', '5550100199');
    const { line, extras, list } = await answer(); expect(line('NUMBER:5550100144')).toMatchObject({ button: 'REMOVAL' }); expect(list.accounts.find(account => account.value === '(555) 010-0144')!.removalId).toBe(id);
    expect(extras).toEqual([expect.objectContaining({ why: 'NO_RECORD', removalId: null })]);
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
    await person('Casey', { number: '(555) 010-0144' }); await inGoogle('casey'); await inRc('6201', 'casey', 'Enabled', '5550100144'); await inRc('6205', 'casey', 'Enabled', '5550100199');
    await person('Drew', { number: '(555) 010-0145' }); await inRc('6202', 'drew', 'Disabled', '5550100145');
    const normal = await answer(); expect(normal.extras).toHaveLength(1);
    const seen = await answer({ ...admin, emergency: true } as User);
    const home = await says.needsYou(admin); expect(home.ringcentral).toBeGreaterThanOrEqual(2); expect(await says.needsYou({ ...admin, emergency: true } as User)).toEqual({ google: home.google, ringcentral: 0, byHand: seen.counts.byHand, leaving: { google: 0, ringcentral: 0 } });
    expect(seen.line('NUMBER:5550100144')).toEqual(expect.objectContaining({ list: 'NUMBERS_OPEN', state: null, read: null, unread: null, known: null, account: null, button: null, menu: [] }));
    expect(seen.line(email('casey'))).toMatchObject({ list: 'STILL_ON', button: 'COMPARE', menu: [] }); expect(seen.extras).toEqual([]);
    expect([...seen.reads, ...seen.exceptions].map(one => one.service)).not.toContain('RINGCENTRAL'); expect(seen.list.canChange).toBe(false);
    // Which numbers RingCentral's read has is said by what the dialog needs: they get none of it, on either route.
    expect(normal.list.accounts.some(account => account.closing)).toBe(true); expect(seen.list.accounts.filter(account => account.closing)).toEqual([]);
    const emergency = { ...admin, emergency: true } as User, before = JSON.stringify(await register.list(emergency)); expect((await register.list(emergency)).accounts.filter(account => account.closing)).toEqual([]);
    await db.query(`DELETE FROM rc_numbers`); await db.query(`DELETE FROM rc_directory_users`); expect(JSON.stringify(await register.list(emergency))).toBe(before);
    const without = await answer(emergency); expect(JSON.stringify([without.list, without.lines, without.lists, without.counts])).toBe(JSON.stringify([seen.list, seen.lines, seen.lists, seen.counts]));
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
      await checksOff(); await check(); await reads.tick(); await check();
      expect((await answer()).line('NUMBER:5550100144')!.unread).toMatchObject({ why: 'CHECKS_OFF', mcName: 'Aspen Regsays' });
      // The kept row says nothing to a checklist: someone new with that number isn't looked for in an account whose checks are off.
      const [{ id }] = await db.query(`INSERT INTO it_onboarding_requests (purpose,"memberId","managerId","requestedBy",profile,"companyEmail") SELECT 'RESTORE', id, $1, $1, '{"ringCentralNumber":"(555) 010-0144"}', 'new.regsays@example.test' FROM dispatch_members WHERE "lastName" = '${LAST}' AND "firstName" = 'Alex' RETURNING id`, [admin.id]);
      await db.query(`INSERT INTO it_onboarding_tasks ("requestId",key,status) VALUES ($1,'RINGCENTRAL','PENDING')`, [id]);
      expect((await reads.forChecklist(admin, 'setup', id)).mcName).toBeNull(); await db.query(`DELETE FROM it_onboarding_tasks WHERE "requestId" = $1`, [id]); await db.query(`DELETE FROM it_onboarding_requests WHERE id = $1`, [id]);
      // IT's finished removal lists it, so it was closed: IT can still say it is off, with the row's own button. Then nobody needs the kept user any more.
      const { list, line } = await answer(), row = list.accounts.find(account => account.value === '(555) 010-0144')!;
      expect(line('NUMBER:5550100144')).toMatchObject({ button: 'CLOSE', ownSeen: false }); expect(row).toMatchObject({ state: 'CLOSED', reason: 'CLOSED_BY_REMOVAL' });
      await register.recordClosed(admin, { kind: 'NUMBER', value: row.value, seen: row.closing!.seen, note: 'Checked in RingCentral' }, () => null);
      const after = await answer(); expect(after.line('NUMBER:5550100144')).toMatchObject({ list: null, state: 'OFF', button: 'NOT_CLOSED' });
      expect(after.list.accounts.find(account => account.value === row.value)).toMatchObject({ reason: 'CHECKED', closing: null, closure: { note: 'Checked in RingCentral' } });
      await reads.tick(); expect(await kept()).toEqual([]); expect(await db.query(`SELECT 1 FROM rc_numbers`)).toEqual([]);
    });
    it('a user the workspace has no number for goes to Check by hand too, until the person is back', async () => {
      await inRc('6205', 'casey', 'Enabled', '5550100199'); expect((await answer()).rows.STILL_ON).toEqual(expect.arrayContaining([`EXTRA:${HOME}:5550100199`]));
      expect((await says.needsYou(admin)).ringcentral).toBeGreaterThan(0);
      await checksOff(); await reads.tick();
      // On the home page it moves too: to check by hand, and no longer still enabled.
      const home = await says.needsYou(admin); expect(home.ringcentral).toBe(0); expect(home.byHand).toBeGreaterThan(0);
      const { extras, rows, counts } = await answer(); expect(rows.STILL_ON).toBeUndefined(); expect(counts.stillOn).toBe(0);
      expect(rows.BY_HAND).toContain(`EXTRA:${HOME}:5550100199`); expect(extras).toEqual([expect.objectContaining({ why: 'NO_RECORD', extension: null, unread: { why: 'CHECKS_OFF', mcName: 'Aspen Regsays', service: 'RINGCENTRAL', since: null } })]);
      await db.query(`UPDATE dispatch_members SET status = 'ACTIVE', "leftAt" = NULL WHERE "firstName" = 'Casey' AND "lastName" = '${LAST}'`);
      // Back, as Bring back does it: their finished removal is reversed. While it stands, the user is kept (slice 8).
      await reads.tick(); expect(await kept()).toHaveLength(1); await reversed(); await reads.tick(); expect(await kept()).toEqual([]);
    });
    it('says when it was only their own user, not the number', async () => {
      await db.query(`DELETE FROM rc_numbers WHERE "numberKey" = '5550100144'`); expect((await answer()).line('NUMBER:5550100144')).toMatchObject({ state: 'ON', ownSeen: false, read: { ownUser: { extension: '201' } } });
      await checksOff(); expect((await answer()).line('NUMBER:5550100144')).toMatchObject({ list: 'BY_HAND', ownSeen: true, button: 'CLOSE' });
    });
    it('goes with the person, and with the connection', async () => {
      await checksOff(); const [{ version }] = await db.query(`SELECT version FROM rc_connections WHERE id = $1`, [HOME]); expect(await kept()).toHaveLength(1);
      await db.query(`DELETE FROM it_removal_requests WHERE "memberId" IN (SELECT id FROM dispatch_members WHERE "lastName" = '${LAST}')`);
      await db.query(`DELETE FROM existing_member_records WHERE "memberId" IN (SELECT id FROM dispatch_members WHERE "firstName" = 'Casey' AND "lastName" = '${LAST}')`); await db.query(`DELETE FROM dispatch_members WHERE "firstName" = 'Casey' AND "lastName" = '${LAST}'`);
      await reads.tick(); expect(await kept()).toEqual([]);
      await inRc('6209', 'drew', 'Enabled', '5550100145'); await db.query(`UPDATE rc_directory_users SET name = NULL, extension = NULL`); await reads.tick(); expect(await kept()).toHaveLength(1);
      await db.query(`UPDATE rc_connections SET "removedAt" = now(), "secretCiphertext" = NULL, "jwtCiphertext" = NULL WHERE id = $1`, [HOME]); expect(version).toBeDefined(); await reads.tick(); expect(await kept()).toEqual([]);
    });
    it('names the account it was in, also for someone whose email is at the main company', async () => {
      await db.query(`UPDATE existing_member_records SET "companyEmail" = 'casey@main.example.test' WHERE "memberId" IN (SELECT id FROM dispatch_members WHERE "firstName" = 'Casey' AND "lastName" = '${LAST}')`);
      await db.query(`UPDATE rc_directory_users SET email = 'casey@main.example.test' WHERE id = '6201'`); await checksOff();
      expect((await answer()).line('NUMBER:5550100144')).toMatchObject({ list: 'BY_HAND', unread: { why: 'CHECKS_OFF', mcName: 'Aspen Regsays' } });
    });
    it('while its users turn 30 days old before its last good read does', async () => {
      const at = (days: string) => db.query(`UPDATE rc_connections SET "lastGoodReadAt" = now() - interval '${days}', "lastReadAt" = now(), "refusedAt" = now(), "refusedCode" = 'RC_TOKEN_400' WHERE id = $1`, [HOME]);
      await db.query(`UPDATE it_removal_requests SET "completedAt" = now() - interval '40 days' WHERE "memberId" IN (SELECT id FROM dispatch_members WHERE "lastName" = '${LAST}')`); await db.query(`UPDATE dispatch_members SET "leftAt" = now() - interval '45 days' WHERE "lastName" = '${LAST}' AND status = 'LEFT'`);
      for (const table of ['rc_directory_users', 'rc_numbers']) await db.query(`UPDATE ${table} SET "readAt" = now() - interval '30 days 1 minute'`);
      await at('29 days 23 hours 59 minutes'); await reads.tick(); expect((await kept()).map(user => user.id)).toEqual(['6201']);
      await at('30 days 1 minute'); await reads.tick(); await check();
      expect((await answer()).line('NUMBER:5550100144')!.unread).toMatchObject({ why: 'NOT_AGAIN', mcName: 'Aspen Regsays' });
    });
    it('after 30 days without a good read', async () => {
      await db.query(`UPDATE rc_connections SET "lastGoodReadAt" = now() - interval '31 days', "lastReadAt" = now(), "refusedAt" = now(), "refusedCode" = 'RC_TOKEN_400' WHERE id = $1`, [HOME]); await db.query(`UPDATE rc_directory_users SET "readAt" = now() - interval '31 days'`); await db.query(`UPDATE rc_numbers SET "readAt" = now() - interval '31 days'`);
      await db.query(`UPDATE it_removal_requests SET "completedAt" = now() - interval '40 days' WHERE "memberId" IN (SELECT id FROM dispatch_members WHERE "lastName" = '${LAST}')`); await db.query(`UPDATE dispatch_members SET "leftAt" = now() - interval '45 days' WHERE "lastName" = '${LAST}' AND status = 'LEFT'`);
      await reads.tick(); await check(); await reads.tick(); await check();
    });
  });

  it('says a leaver’s number is off only with proof', async () => {
    const id = 'NUMBER:5550100144', number = '(555) 010-0144';
    await person('Casey', { number }); await person('Drew', { email: null, number: '(555) 010-0145' });
    expect((await answer()).line(id)).toMatchObject({ list: null, state: 'NOT_FOUND' }); expect((await answer()).line('NUMBER:5550100145')).toMatchObject({ list: 'BY_HAND', unread: { why: 'NO_ACCOUNT', mcName: null } });
    // Only its test users are read: a missing one proves nothing.
    await db.query(`UPDATE rc_connections SET "onlyEmails" = '["someone@${DOMAIN}"]' WHERE id = $1`, [HOME]); expect((await answer()).line(id)).toMatchObject({ list: 'BY_HAND', unread: { why: 'TEST_USERS', mcName: 'Aspen Regsays' } });
    await db.query(`UPDATE rc_connections SET "onlyEmails" = '[]' WHERE id = $1`, [HOME]);
    await db.query(`INSERT INTO rc_numbers ("numberKey","usageType","userId","readAt","connectionId") VALUES ('5550100144','DirectNumber',NULL,now(),$1)`, [HOME]); expect((await answer()).line(id)).toMatchObject({ list: null, state: 'NO_USER' });
    // In two accounts: on in either is on, whichever is asked first; and known only once both are.
    const mc = (await db.query(`INSERT INTO mcs (name, "nameKey") VALUES ('Birch Regsays', 'birch regsays') ON CONFLICT ("nameKey") DO UPDATE SET "archivedAt" = NULL RETURNING id`))[0].id;
    await db.query(`INSERT INTO rc_connections (id,"mcId","clientId","secretCiphertext","jwtCiphertext","checksOn","testPassedAt","lastReadAt","lastGoodReadAt","lastReadMs") VALUES ($1,$2,'fictional-client-5678','x','x',true,now(),now(),now(),0)`, [OTHER, mc]);
    for (const [home, other] of [['Disabled', 'Enabled'], ['Enabled', 'Disabled'], ['Enabled', 'Enabled']]) {
      await db.query(`DELETE FROM rc_numbers`); await db.query(`DELETE FROM rc_directory_users`); await inRcAt(HOME, '6201', 'casey', home, '5550100144'); await inRcAt(OTHER, '7201', 'casey', other, '5550100144');
      expect((await answer()).line(id)).toMatchObject({ list: 'STILL_ON', state: 'ON', known: null });
    }
    const both = (await rc.compare(admin)).rows.filter(row => row.kind === 'LEFT_ENABLED' && row.key === '5550100144'); expect(both).toHaveLength(2);
    for (const [index, row] of both.entries()) {
      const before = (await says.needsYou(admin)).ringcentral;
      await db.query(`INSERT INTO rc_known (kind,"valueKey",fingerprint,note,"markedBy","connectionId") VALUES ('LEFT_ENABLED',$1,$2,'kept for a vendor',$3,$4)`, [row.key, row.seen, admin.id, row.account]);
      const home = (await says.needsYou(admin)).ringcentral; expect(home).toBe(before - 1); expect(home).toBe((await rc.status(admin)).leftEnabled);
      const known = (await answer()).line(id)!.known; if (index) expect(known).toMatchObject({ note: 'kept for a vendor' }); else expect(known).toBeNull();
    }
  });

  it('an account at another company: its other half is what the read says of it, unless someone here has it now', async () => {
    const casey = await person('Casey', { email: null }), riley = await person('Riley', { status: 'ACTIVE', email: null }), account = async () => (await answer()).line(email('casey.there'));
    await db.query(`INSERT INTO member_company_accounts ("memberId","companyName","companyEmail","ringCentralNumber",status,"createdBy") VALUES ($1,'Bluebird Regsays',$2,'(555) 010-0144','ACTIVE',$3)`, [casey, `casey.there@${DOMAIN}`, admin.id]);
    await inRc('6201', 'casey.there', 'Enabled', '5550100144'); await db.query(`UPDATE google_connections SET "checksOn" = false WHERE id = $1`, [connection]);
    expect(await account()).toMatchObject({ list: 'BY_HAND', half: 'NUMBER', button: null });
    await db.query(`UPDATE google_connections SET "checksOn" = true WHERE id = $1`, [connection]); await inGoogle('casey.there', { suspended: true });
    expect(await account()).toMatchObject({ list: null, openAt: 'Bluebird Regsays', button: null });
    await db.query(`UPDATE rc_directory_users SET status = 'Disabled'`); expect(await account()).toMatchObject({ state: 'SUSPENDED', openAt: 'Bluebird Regsays', button: 'CLOSE_RECORD' });
    // Riley has the number now, on Riley's own user: it stays on, and Casey's record can still be closed.
    await db.query(`UPDATE existing_member_records SET "ringCentralNumber" = '(555) 010-0144' WHERE "memberId" = $1`, [riley]); await db.query(`UPDATE rc_directory_users SET status = 'Enabled', email = 'riley@${DOMAIN}'`);
    expect(await account()).toMatchObject({ list: null, openAt: 'Bluebird Regsays', button: 'CLOSE_RECORD' });
  });

  describe('Confirm it’s off and Close the record (slice 3)', () => {
    /** What the row's window sends, as the page shows it now. */
    const seen = async (kind: 'EMAIL' | 'NUMBER', value: string) => (await answer()).list.accounts.find(account => account.kind === kind && account.value === value)?.closing?.seen ?? '0'.repeat(64);
    const close = (kind: 'EMAIL' | 'NUMBER', value: string, hash: string, recordOnly?: boolean, note?: string) => says.close(admin, { kind, value, seen: hash, recordOnly, note });
    const closures = async () => (await db.query(`SELECT 1 FROM account_closures WHERE "valueKey" LIKE '%@${DOMAIN}' OR "valueKey" LIKE '55501001%'`)).length as number;
    const there = async (memberId: string, address: string, number: string | null = null) => (await db.query(`INSERT INTO member_company_accounts ("memberId","companyName","companyEmail","ringCentralNumber",status,"createdBy") VALUES ($1,'Bluebird Regsays',$2,$3,'ACTIVE',$4) RETURNING id`, [memberId, `${address}@${DOMAIN}`, number, admin.id]))[0].id as string;
    const statusOf = async (id: string) => (await db.query(`SELECT status FROM member_company_accounts WHERE id = $1`, [id]))[0].status as string;
    const googleChecks = (on: boolean) => db.query(`UPDATE google_connections SET "checksOn" = $2 WHERE id = $1`, [connection, on]);

    it('a window opened before a read is refused after it: on, or checked now', async () => {
      await person('Casey'); const value = `casey@${DOMAIN}`; await googleChecks(false); const hash = await seen('EMAIL', value);
      await googleChecks(true); await inGoogle('casey');
      await expect(close('EMAIL', value, hash)).rejects.toThrow('Google says it is still on. Turn it off there first.');
      await db.query(`UPDATE google_directory_users SET suspended = true`); await expect(close('EMAIL', value, hash)).rejects.toThrow('Google checks this account now. Close this window to see what it says.');
      expect(await closures()).toBe(0);
      await googleChecks(false); await close('EMAIL', value, hash, undefined, 'asked their manager');
      expect((await answer()).line(email('casey'))).toMatchObject({ state: 'OFF', button: 'NOT_CLOSED' }); expect(await closures()).toBe(1);
      // Confirmed off, and a later read says it is on: flagged again, and taking the answer back is in its menu.
      await db.query(`UPDATE google_directory_users SET suspended = false, "readAt" = now() + interval '1 minute'`); await db.query(`UPDATE google_connections SET "lastGoodReadAt" = now() + interval '1 minute' WHERE id = $1`, [connection]); await googleChecks(true);
      expect((await answer()).line(email('casey'))).toMatchObject({ list: 'STILL_ON', button: 'COMPARE', menu: expect.arrayContaining(['NOT_CLOSED']) });
    });

    it('Close the record closes only the account at another company, once every part of it is off', async () => {
      const casey = await person('Casey', { email: null }), id = await there(casey, 'casey.there', '(555) 010-0144'), value = `casey.there@${DOMAIN}`, status = async () => (await db.query(`SELECT status FROM member_company_accounts WHERE id = $1`, [id]))[0].status;
      await inGoogle('casey.there', { suspended: true }); await inRc('6201', 'casey.there', 'Enabled', '5550100144');
      const hash = await seen('EMAIL', value);
      for (const recordOnly of [true, undefined]) await expect(close('EMAIL', value, hash, recordOnly)).rejects.toThrow('RingCentral says its number is still on. Turn that off first.');
      await checksOff(); await db.query(`DELETE FROM rc_numbers`); await db.query(`DELETE FROM rc_directory_users`); await expect(close('EMAIL', value, hash, true)).rejects.toThrow('The workspace can’t check its number. Use Confirm it’s off on the number’s row.');
      await db.query(`UPDATE rc_connections SET "checksOn" = true, "lastGoodReadAt" = now() WHERE id = $1`, [HOME]); await inRc('6202', 'casey.there', 'Disabled', '5550100144');
      const { line, list } = await answer(); expect(line(email('casey.there'))!.button).toBe('CLOSE_RECORD');
      expect(list.accounts.find(account => account.value === value)!.closing!.values.map(item => [item.kind, item.read, item.state])).toEqual([['EMAIL', 'OFF', 'SUSPENDED'], ['NUMBER', 'OFF', 'DISABLED']]);
      expect(await status()).toBe('ACTIVE');
      await close('EMAIL', value, await seen('EMAIL', value), true, 'never kept');
      expect([await status(), await closures()]).toEqual(['CLOSED', 0]); expect((await answer()).line(email('casey.there'))!.button).toBeNull();
      await expect(close('EMAIL', value, hash, true)).rejects.toThrow('This changed meanwhile. Check the row again.');
    });

    it('Close the record keeps no answer and no note, also when the manager’s record holds the email too', async () => {
      const casey = await person('Casey', { email: `casey.there@${DOMAIN}` }), id = await there(casey, 'casey.there'), value = `casey.there@${DOMAIN}`; await inGoogle('casey.there', { suspended: true });
      const events = async () => Number((await db.query(`SELECT count(*) FROM list_events WHERE list = 'ACCOUNT_CLOSED'`))[0].count), before = await events();
      await close('EMAIL', value, await seen('EMAIL', value), true, 'never kept');
      expect([await statusOf(id), await closures(), await events()]).toEqual(['CLOSED', 0, before]);
    });

    it('one half off by a read, the other unchecked: Confirm it’s off on the unchecked half closes the record', async () => {
      const id = await there(await person('Casey', { email: null }), 'casey.there', '(555) 010-0144'); await inGoogle('casey.there', { suspended: true }); await checksOff();
      expect((await answer()).line('NUMBER:5550100144')).toMatchObject({ list: 'BY_HAND', button: 'CLOSE' });
      await close('NUMBER', '(555) 010-0144', await seen('NUMBER', '(555) 010-0144'));
      expect([await statusOf(id), await closures()]).toEqual(['CLOSED', 0]); expect((await answer()).line('NUMBER:5550100144')).toMatchObject({ list: null, state: 'OFF', button: null });
    });

    it('a window opened before the other half came on is refused, also on a row a removal closed or IT made a company mailbox since', async () => {
      const casey = await person('Casey', { email: null }), id = await there(casey, 'casey.there', '(555) 010-0144'), value = `casey.there@${DOMAIN}`; await googleChecks(false);
      const hash = await seen('EMAIL', value); await inRc('6201', 'casey.there', 'Enabled', '5550100144');
      await expect(close('EMAIL', value, hash)).rejects.toThrow('RingCentral says its number is still on. Turn that off first.');
      await db.query(`INSERT INTO company_mailboxes (kind, "valueKey", "createdBy") VALUES ('EMAIL', $1, $2)`, [value, admin.id]);
      await expect(close('EMAIL', value, hash)).rejects.toThrow('RingCentral says its number is still on. Turn that off first.');
      expect([await statusOf(id), await closures(), (await db.query(`SELECT 1 FROM company_mailboxes WHERE "valueKey" = $1`, [value])).length]).toEqual(['ACTIVE', 0, 1]);
      await db.query(`DELETE FROM company_mailboxes WHERE "valueKey" = $1`, [value]);
      // A finished removal lists both, the record is open again, and a read that has ended saw the email on after it.
      await removal(casey, 'casey.there', true, '(555) 010-0144'); await inGoogle('casey.there'); await db.query(`DELETE FROM rc_numbers`); await db.query(`DELETE FROM rc_directory_users`);
      const row = (await answer()).line(email('casey.there')); expect(row).toMatchObject({ list: 'BY_HAND', button: 'CLOSE' });
      const again = await seen('EMAIL', value); await inRc('6202', 'casey.there', 'Enabled', '5550100144');
      await expect(close('EMAIL', value, again)).rejects.toThrow('RingCentral says its number is still on. Turn that off first.');
      expect(await statusOf(id)).toBe('ACTIVE');
    });

    it('Close the record says no in its own words when someone here uses it, and never on an account with no such record', async () => {
      const casey = await person('Casey', { email: null }), riley = await person('Riley', { status: 'ACTIVE', email: null }); await there(casey, 'casey.there'); await inGoogle('casey.there', { suspended: true }); await person('Drew'); await inGoogle('drew', { suspended: true });
      const hash = await seen('EMAIL', `casey.there@${DOMAIN}`); await db.query(`UPDATE existing_member_records SET "companyEmail" = $2 WHERE "memberId" = $1`, [riley, `casey.there@${DOMAIN}`]);
      await expect(close('EMAIL', `casey.there@${DOMAIN}`, hash, true)).rejects.toThrow(`Riley ${LAST} holds this now, so its record can’t be closed.`);
      await db.query(`UPDATE existing_member_records SET "companyEmail" = NULL WHERE "memberId" = $1`, [riley]); const [shared] = await db.query(`INSERT INTO member_shared_accounts ("memberId","ownerMemberId",kind,value,"createdBy") VALUES ($1,$2,'EMAIL',$3,$4) RETURNING id`, [riley, casey, `casey.there@${DOMAIN}`, admin.id]);
      await expect(close('EMAIL', `casey.there@${DOMAIN}`, hash, true)).rejects.toThrow(`Riley ${LAST} uses this now, so its record can’t be closed.`);
      await db.query(`DELETE FROM member_shared_accounts WHERE id = $1`, [shared.id]); await removal(casey, 'casey.there', false);
      await expect(close('EMAIL', `casey.there@${DOMAIN}`, hash, true)).rejects.toThrow(`This is on Casey ${LAST}’s open removal. Finish it there.`);
      expect([(await db.query(`SELECT status FROM member_company_accounts WHERE "memberId" = $1`, [casey]))[0].status, await closures()]).toEqual(['ACTIVE', 0]);
      await expect(close('EMAIL', `drew@${DOMAIN}`, await seen('EMAIL', `drew@${DOMAIN}`), true)).rejects.toThrow('This changed meanwhile. Check the row again.');
    });
  });

  describe('Before checks go off, or a connection is removed (slice 3)', () => {
    const handIds = async () => new Set((await says.says(admin)).says.lists.find(entry => entry.key === 'BY_HAND')?.rows.map(row => row.id) ?? []);
    /** The window's answer against what the register then shows: the same rows, by doing it. */
    const proves = async (service: 'GOOGLE' | 'RINGCENTRAL', removed: boolean, act: () => Promise<unknown>) => {
      const told = await says.turningOff(admin, service, service === 'GOOGLE' ? connection : HOME, removed), before = await handIds(); await act();
      const after = await handIds(); expect([...after].filter(id => !before.has(id))).toHaveLength(told.counts.byHand); expect([...before].filter(id => !after.has(id))).toEqual([]);
      const { says: now } = await says.says(admin);
      for (const row of told.stillOn) {
        const id = idOf(row), line = now.lines.find(one => one.id === id);
        if (row.after === 'BY_HAND') expect(line?.list === 'BY_HAND' || now.extras.some(extra => extra.unread && extra.number.replace(/\D/g, '').slice(-10) === row.value.replace(/\D/g, '').slice(-10))).toBe(true);
        else if (row.after === 'KEPT') expect(line).toBeUndefined();
        else if (row.after === 'GONE') { expect(line).toBeUndefined(); expect(now.extras).toEqual([]); } else expect(line).toMatchObject(row.after === 'FIX' ? { list: 'FIX' } : { list: null, state: 'OFF' });
      }
      return told;
    };
    const removeGoogle = async () => app.get(GoogleConnectionsService, { strict: false }).remove(admin, connection, { version: (await db.query(`SELECT version FROM google_connections WHERE id = $1`, [connection]))[0].version, domain: DOMAIN });
    const googleOff = () => db.query(`UPDATE google_connections SET "checksOn" = false WHERE id = $1`, [connection]);
    const inBoth = async () => {
      await person('Drew', { number: '(555) 010-0145' }); const casey = await person('Casey', { number: '(555) 010-0144' }), robin = await person('Robin', { number: '(555) 010-0146' }); await person('Emery', { number: '(555) 010-0147' }); await person('Pat', { number: '(555) 010-0148' });
      const riley = await person('Riley', { status: 'ACTIVE' });
      await removal(casey, 'casey', true, '(555) 010-0144');
      for (const [kind, value] of [['EMAIL', `robin@${DOMAIN}`], ['RINGCENTRAL', '(555) 010-0146']]) await db.query(`INSERT INTO member_shared_accounts ("memberId","ownerMemberId",kind,value,"createdBy") VALUES ($1,$2,$3,$4,$5)`, [riley, robin, kind, value, admin.id]);
      await inGoogle('casey'); await inGoogle('drew'); await inGoogle('robin'); await inGoogle('emery', { suspended: true }); await inGoogle('riley', { aliases: [`pat@${DOMAIN}`] });
      await inRc('6201', 'casey', 'Enabled', '5550100144'); await inRc('6202', 'drew', 'Enabled'); await inRc('6203', 'robin', 'Enabled', '5550100146'); await inRc('6204', 'emery', 'Disabled', '5550100147'); await inRc('6205', 'riley', 'Enabled', '5550100148'); await inRc('6206', 'casey', 'Enabled', '5550100199');
    };
    const rowOf = (told: { stillOn: { value: string }[] }, value: string) => told.stillOn.find(row => row.value === value);

    it('Google’s checks off: what is on and what is off all go to Check by hand', async () => {
      await inBoth(); const told = await proves('GOOGLE', false, googleOff);
      expect(told).toMatchObject({ counts: { stillOn: 3, off: 1, someoneElse: 1, byHand: 5 }, since: null });
      expect(rowOf(told, `robin@${DOMAIN}`)).toMatchObject({ users: [`Riley ${LAST}`], after: 'BY_HAND' }); expect(rowOf(told, `casey@${DOMAIN}`)).toMatchObject({ why: 'REMOVAL', after: 'BY_HAND', people: [{ name: `Casey ${LAST}` }] });
    });
    it('removing Google’s connection: one a finished removal lists shows as Off after it, and the window says so', async () => {
      await inBoth(); const told = await proves('GOOGLE', true, removeGoogle);
      expect(told.counts).toEqual({ stillOn: 3, leaving: 0, off: 1, someoneElse: 1, byHand: 4, untilRead: 0 });
      expect(rowOf(told, `casey@${DOMAIN}`)).toMatchObject({ why: 'REMOVAL', after: 'OFF' }); expect(rowOf(told, `robin@${DOMAIN}`)).toMatchObject({ after: 'BY_HAND' }); expect(rowOf(told, `drew@${DOMAIN}`)).toMatchObject({ after: 'BY_HAND' });
    });
    it('RingCentral’s checks off, also a leaver’s own user and one with no record', async () => {
      await inBoth(); const told = await proves('RINGCENTRAL', false, checksOff);
      expect(told.counts).toEqual({ stillOn: 4, leaving: 0, off: 1, someoneElse: 1, byHand: 6, untilRead: 1 }); expect(rowOf(told, '(555) 010-0145')).toMatchObject({ ownUser: true, after: 'BY_HAND' });
      expect(JSON.stringify(told)).not.toMatch(/Name in RingCentral|@/);
    });
    it('removing RingCentral’s connection: a user only it had leaves the register', async () => {
      await inBoth(); const told = await proves('RINGCENTRAL', true, async () => connections.remove(admin, HOME, { version: (await db.query(`SELECT version FROM rc_connections WHERE id = $1`, [HOME]))[0].version, name: 'Aspen Regsays' }));
      expect(told.counts.stillOn).toBe(4); expect(told.stillOn.map(row => row.after).sort()).toEqual(['BY_HAND', 'BY_HAND', 'GONE', 'OFF']);
    });
    it('a company line’s leaver whose own user is on is one account, on, and never called closed', async () => {
      const companyLine = async () => { await person('Casey', { number: '(555) 010-0144' }); await inRc('6201', 'casey', 'Enabled'); await db.query(`INSERT INTO company_mailboxes (kind, "valueKey", note, "createdBy", "createdAt") VALUES ('NUMBER','5550100144','front desk',$1,now() - interval '1 hour')`, [admin.id]); };
      await companyLine(); const told = await proves('RINGCENTRAL', false, checksOff);
      expect(told).toMatchObject({ stillOn: [{ value: '(555) 010-0144', ownUser: true, after: 'BY_HAND', why: null }], counts: { stillOn: 1, off: 0, someoneElse: 0, byHand: 1, untilRead: 1 } });
    });
    it('and the register keeps it as a company line once the connection is removed', async () => {
      await person('Casey', { number: '(555) 010-0144' }); await inRc('6201', 'casey', 'Enabled'); await db.query(`INSERT INTO company_mailboxes (kind, "valueKey", note, "createdBy", "createdAt") VALUES ('NUMBER','5550100144','front desk',$1,now() - interval '1 hour')`, [admin.id]);
      const told = await proves('RINGCENTRAL', true, async () => connections.remove(admin, HOME, { version: (await db.query(`SELECT version FROM rc_connections WHERE id = $1`, [HOME]))[0].version, name: 'Aspen Regsays' }));
      expect(told).toMatchObject({ stillOn: [{ after: 'KEPT', why: null }], counts: { stillOn: 1, off: 0, byHand: 0 } });
    });
    it('says who confirmed it, who signs in with it, and puts one marked as known last', async () => {
      await person('Casey'); await person('Drew', { leftDays: 60 }); const riley = await person('Riley', { status: 'ACTIVE' }); for (const name of ['casey', 'drew', 'riley']) await inGoogle(name);
      await db.query(`INSERT INTO account_closures (kind,"valueKey","checkedBy","checkedAt") VALUES ('EMAIL',$1,$2,now() - interval '1 hour')`, [`casey@${DOMAIN}`, admin.id]);
      const [board] = await db.query(`INSERT INTO load_board_accounts (provider, name, "nameKey") VALUES ('DAT', '${LAST} DAT', 'regsays dat') RETURNING id`); await db.query(`INSERT INTO member_load_board_seats ("memberId","accountId","signInEmail","startedAt") VALUES ($1,$2,$3,now() - interval '5 days')`, [riley, board.id, `casey@${DOMAIN}`]);
      const marked = (await google.compare(admin)).rows.find(row => row.email === `drew@${DOMAIN}`)!; await db.query(`INSERT INTO google_known (kind,"valueKey",fingerprint,note,"markedBy","connectionId") VALUES ('LEFT_ACTIVE',$1,$2,'kept for a vendor',$3,$4)`, [marked.email, (marked as { fingerprint?: string }).fingerprint ?? 'x', admin.id, connection]);
      const told = await proves('GOOGLE', true, removeGoogle);
      expect(told.stillOn).toMatchObject([{ value: `casey@${DOMAIN}`, why: 'CONFIRMED', after: 'OFF', known: false, signsIn: [{ name: `Riley ${LAST}`, board: `${LAST} DAT` }] }, { value: `drew@${DOMAIN}`, known: true, after: 'BY_HAND' }]);
    });
    it('the main company’s Google, also for the emergency administrator', async () => {
      try {
        await db.query(`UPDATE google_settings SET "checksOn" = true, "lastReadAt" = now(), "lastGoodReadAt" = now() WHERE id = 1`);
        await person('Casey', { email: `casey@${MAIN}` }); await db.query(`INSERT INTO google_directory_users ("googleId","primaryEmail",aliases,suspended,archived,"readAt") VALUES ('main-regsays',$1,'{}',false,false,now())`, [`casey@${MAIN}`]);
        const before = await handIds(), told = await says.turningOff(admin, 'GOOGLE', null, false); expect(told).toMatchObject({ stillOn: [{ value: `casey@${MAIN}`, after: 'BY_HAND' }], counts: { stillOn: 1, byHand: 1 } });
        expect(await says.turningOff({ ...admin, emergency: true } as User, 'GOOGLE', null, false)).toMatchObject({ stillOn: [{ value: `casey@${MAIN}` }] }); expect((await says.turningOff(admin, 'GOOGLE', connection, false)).counts.stillOn).toBe(0);
        await db.query(`UPDATE google_settings SET "checksOn" = false WHERE id = 1`); expect([...await handIds()].filter(id => !before.has(id))).toEqual([`EMAIL:casey@${MAIN}`]);
      } finally { await db.query(`UPDATE google_settings SET "checksOn" = false, "lastReadAt" = NULL, "lastGoodReadAt" = NULL WHERE id = 1`); }
    });
    it('the address says which connection, and whether it is removed', () => {
      const asked = jest.spyOn(says, 'turningOff').mockResolvedValue({} as never), controller = new RegisterSaysController(says), req = { currentUser: admin } as never;
      void controller.turningOff(req, 'google', 'main', 'checks'); void controller.turningOff(req, 'google', connection, 'remove'); void controller.turningOff(req, 'ringcentral', HOME, 'checks');
      expect(asked.mock.calls.map(call => call.slice(1))).toEqual([['GOOGLE', null, false], ['GOOGLE', connection, true], ['RINGCENTRAL', HOME, false]]);
      for (const [service, id, how] of [['google', 'main', 'remove'], ['ringcentral', 'main', 'checks'], ['google', 'not-an-id', 'checks'], ['dat', HOME, 'checks'], ['google', connection, 'other']]) expect(() => controller.turningOff(req, service, id, how)).toThrow();
    });
    it('names the first 5 and counts the rest, dates an old read, and has nothing to say of an account nobody left', async () => {
      expect(await says.turningOff(admin, 'GOOGLE', connection, false)).toEqual({ stillOn: [], counts: { stillOn: 0, leaving: 0, off: 0, someoneElse: 0, byHand: 0, untilRead: 0 }, since: null });
      for (const name of ['Ash', 'Bay', 'Cam', 'Dee', 'Eli', 'Fay']) { await person(name, { leftDays: 40 }); await inGoogle(name.toLowerCase()); }
      await db.query(`UPDATE google_directory_users SET "readAt" = now() - interval '19 days'`); await db.query(`UPDATE google_connections SET "lastGoodReadAt" = now() - interval '19 days' WHERE id = $1`, [connection]);
      const told = await says.turningOff(admin, 'GOOGLE', connection, false); expect(told.stillOn).toHaveLength(5); expect(told.counts).toMatchObject({ stillOn: 6, byHand: 6 }); expect(Date.now() - told.since!.getTime()).toBeGreaterThan(18 * 86_400_000);
    });
    it('is only for administrators, and never tells the emergency administrator of an MC', async () => {
      const emergency = { ...admin, emergency: true } as User, it = { ...admin, role: Role.IT_SPECIALIST } as User;
      for (const [service, id] of [['GOOGLE', connection], ['RINGCENTRAL', HOME]] as const) await expect(says.turningOff(emergency, service, id, false)).rejects.toMatchObject({ status: 404 });
      await expect(says.turningOff(it, 'GOOGLE', null, false)).rejects.toMatchObject({ status: 404 }); await expect(says.turningOff(emergency, 'GOOGLE', null, false)).resolves.toMatchObject({ counts: { stillOn: 0 } });
    });
  });

  it('Check by hand and Records to correct hold seats, two holders and accounts over their seats, and the counts leave out what is marked as known', async () => {
    const homeBefore = await says.needsYou(admin), before = (await answer()).counts, casey = await person('Casey', { leftDays: 9 }); await person('Drew', { email: 'drew@lakeside.example.test' }); await inGoogle('casey');
    const riley = await person('Riley', { status: 'ACTIVE', email: `desk@${DOMAIN}` }), kai = await person('Kai', { status: 'ACTIVE', email: `desk@${DOMAIN}` });
    const [board] = await db.query(`INSERT INTO load_board_accounts (provider, name, "nameKey", "paidSeats") VALUES ('DAT', '${LAST} DAT', 'regsays dat', 2) RETURNING id`);
    for (const [who, address] of [[casey, 'casey.board'], [riley, 'casey'], [kai, 'kai.board']]) await db.query(`INSERT INTO member_load_board_seats ("memberId","accountId","signInEmail","startedAt") VALUES ($1,$2,$3,now() - interval '5 days')`, [who, board.id, `${address}@${DOMAIN}`]);
    const found = await answer(), seat = found.list.seats.find(one => one.memberId === casey)!;
    expect(found.lists.find(entry => entry.key === 'BY_HAND')!.rows.filter(row => row.id === seat.id || row.id.includes('drew@lakeside'))).toEqual([{ type: 'SEAT', id: seat.id }, { type: 'ACCOUNT', id: 'EMAIL:drew@lakeside.example.test' }]);
    // Riley signs in with the email of Casey, who left (slice 8).
    expect(found.rows.FIX).toEqual([email('desk'), board.id, found.list.seats.find(one => one.memberId === riley)!.id]); expect(found.line(email('casey'))!.signsIn).toEqual([{ name: `Riley ${LAST}`, board: `${LAST} DAT` }]);
    expect(found.counts).toEqual({ ...before, stillOn: before.stillOn + 1, byHand: before.byHand + 2, fix: before.fix + 3 });
    // On the home page a seat counts as one to check; two holders and seats over the number never do.
    expect(await says.needsYou(admin)).toEqual({ ...homeBefore, google: homeBefore.google + 1, byHand: homeBefore.byHand + 2 });
    const row = (await google.compare(admin)).rows.find(one => one.email === `casey@${DOMAIN}`)! as { email: string; fingerprint?: string; seen?: string };
    await db.query(`INSERT INTO google_known (kind,"valueKey",fingerprint,note,"markedBy","connectionId") VALUES ('LEFT_ACTIVE',$1,$2,'kept for a vendor',$3,$4)`, [row.email, row.fingerprint ?? row.seen, admin.id, connection]);
    expect((await answer()).counts).toMatchObject({ stillOn: before.stillOn, marked: before.marked + 1 });
    expect((await says.needsYou(admin)).google).toBe(homeBefore.google);
  });

  it('dates what rests on an old read, and says which accounts can’t be read', async () => {
    await person('Casey'); await inGoogle('casey', { suspended: true }); expect((await answer()).oldReads.filter(one => one.mcName === 'Aspen Regsays')).toEqual([]);
    await db.query(`UPDATE dispatch_members SET "leftAt" = now() - interval '20 days' WHERE "lastName" = '${LAST}'`);
    await db.query(`UPDATE google_connections SET "lastGoodReadAt" = now() - interval '3 days', "lastFailureCode" = 'FAILED' WHERE id = $1`, [connection]); await db.query(`UPDATE google_directory_users SET "readAt" = now() - interval '3 days'`);
    const { oldReads, exceptions, line } = await answer(); expect(line(email('casey'))!.read!.since).toBeInstanceOf(Date);
    expect(oldReads.filter(one => one.mcName === 'Aspen Regsays')).toEqual([{ service: 'GOOGLE', mcName: 'Aspen Regsays', since: expect.any(Date) }]);
    expect(exceptions.filter(one => one.service === 'GOOGLE' && one.mcName === 'Aspen Regsays')).toEqual([{ service: 'GOOGLE', mcName: 'Aspen Regsays', why: 'FAILING', since: expect.any(Date) }]);
  });

  it('never answers two-step, the unit or the time of a sign-in, nor a colleague’s day', async () => {
    await person('Casey'); await person('Pat'); await person('Riley', { status: 'ACTIVE' }); await inGoogle('casey', { login: 1 }); await inGoogle('riley', { aliases: [`pat@${DOMAIN}`], login: 1 });
    await db.query(`UPDATE google_directory_users SET "orgUnitPath" = '/Regsays unit', "twoStepOn" = true, "lastLoginAt" = '2026-12-01T07:08:09Z'`);
    const { line, lines, extras } = await answer(), read = line(email('casey'))!.read!;
    expect(Object.keys(read).sort()).toEqual(['at', 'main', 'now', 'ownUser', 'service', 'signedIn', 'signedInAfter', 'since', 'state']); expect(read.signedIn).toMatch(/^\d{4}-\d{2}-\d{2}$/);
    expect(JSON.stringify([lines, extras])).not.toMatch(/Regsays unit|twoStep|07:08:09/);
    expect(line(email('pat'))).toMatchObject({ state: 'SOMEONE_ELSE', read: { main: null, signedIn: null, signedInAfter: false } });
  });

  describe('Companies, extensions and accounts not in the workspace (slice 5)', () => {
    const placeOf = (found: Awaited<ReturnType<typeof answer>>, id: string) => { const place = found.places.find(one => one.id === id); return place && { companies: place.companies.map(key => found.companies.find(company => company.key === key)!.name), extension: place.extension }; };
    const account = (memberId: string, number: string, extension: string, status: string, over: { mc?: boolean; name?: string } = {}) => db.query(`INSERT INTO member_company_accounts ("memberId","mcId","companyName","ringCentralNumber","ringCentralExtension",status,"createdBy","closedAt")
      VALUES ($1, CASE WHEN $2 THEN (SELECT "mcId" FROM rc_connections WHERE id = $8) END, $3, $4, $5, $6::varchar, $7, CASE WHEN $6::varchar = 'CLOSED' THEN now() END)`, [memberId, over.mc ?? true, over.name ?? null, number, extension, status, admin.id, HOME]);
    it('says whose each account is, and the extension recorded with a number', async () => {
      const casey = await person('Casey', { number: '(555) 010-0144' }), noa = await person('Noa', { status: 'ACTIVE', email: 'noa@nobodys.example.test', number: '(555) 010-0146' });
      await person('Kai', { status: 'ACTIVE', email: `kai@${MAIN}`, number: '(555) 010-0145' }); await inRc('6202', 'kai', 'Enabled', '5550100145');
      await db.query(`UPDATE existing_member_records SET "ringCentralExtension" = '231' WHERE "memberId" = $1`, [casey]);
      await account(noa, '(555) 010-0147', '1231', 'ACTIVE', { mc: false, name: 'Regsays Harbor' }); await account(casey, '(555) 010-0148', '2310', 'CLOSED');
      const found = await answer(), of = (id: string) => placeOf(found, id);
      expect(of(email('casey'))).toEqual({ companies: ['Aspen Regsays'], extension: null }); expect(of('NUMBER:5550100144')).toEqual({ companies: ['Aspen Regsays'], extension: '231' });
      // At the main company, with the number in an MC's RingCentral.
      expect(of(`EMAIL:kai@${MAIN}`)).toEqual({ companies: ['UGEM Consulting'], extension: null }); expect(of('NUMBER:5550100145')).toEqual({ companies: ['Aspen Regsays'], extension: null });
      expect(of('NUMBER:5550100146')).toEqual({ companies: [], extension: null }); expect(of('NUMBER:5550100147')).toEqual({ companies: ['Regsays Harbor'], extension: '1231' });
      // A leaver's closed account at another company keeps its company and extension.
      expect(of('NUMBER:5550100148')).toEqual({ companies: ['Aspen Regsays'], extension: '2310' });
      // RingCentral isn't the emergency administrator's: only the records and the email domains say.
      const emergency = await answer({ ...admin, emergency: true } as User);
      expect(placeOf(emergency, 'NUMBER:5550100145')).toEqual({ companies: [], extension: null }); expect(placeOf(emergency, 'NUMBER:5550100144')).toEqual({ companies: ['Aspen Regsays'], extension: '231' });
    });
    it('a load board account and a leaver’s own user are under their own company', async () => {
      const casey = await person('Casey', { number: '(555) 010-0144' }), boards: string[] = [];
      for (const [name, mc, typed] of [['A', true, null], ['B', false, 'Regsays Harbor'], ['C', false, null]] as const) boards.push((await db.query(`INSERT INTO load_board_accounts (provider, name, "nameKey", "mcId", "companyName") VALUES ('DAT', $1::text, lower($1::text), CASE WHEN $2 THEN (SELECT "mcId" FROM rc_connections WHERE id = $4) END, $3) RETURNING id`, [`${LAST} ${name}`, mc, typed, HOME]))[0].id);
      await inRc('6201', 'casey', 'Enabled', '5550100199'); expect(casey).toBeTruthy();
      const found = await answer(), extra = found.extras.find(one => one.number.replace(/\D/g, '').endsWith('5550100199'))!;
      expect(boards.map(id => placeOf(found, id)!.companies)).toEqual([['Aspen Regsays'], ['Regsays Harbor'], []]);
      expect(placeOf(found, extra.id)).toEqual({ companies: ['Aspen Regsays'], extension: '201' });
    });
    it('a number handed over keeps the best recorded extension, never an old closed one before it', async () => {
      const drew = await person('Drew'), emery = await person('Emery'), casey = await person('Casey', { number: '(555) 010-0144' }), riley = await person('Riley', { status: 'ACTIVE' });
      await db.query(`UPDATE existing_member_records SET "ringCentralExtension" = '231' WHERE "memberId" = $1`, [casey]); // A closed account read before Casey's own and one after: neither the first nor the last read may win.
      await account(drew, '(555) 010-0144', '110', 'CLOSED'); await account(casey, '(555) 010-0144', '100', 'CLOSED'); await account(emery, '(555) 010-0144', '120', 'CLOSED');
      const { extension } = await readCompanies(db, await register.list(admin), MAIN, () => []);
      expect(extension({ kind: 'NUMBER', value: '(555) 010-0144', holders: [{ memberId: riley, status: 'ACTIVE', sources: ['HANDED_OVER'] }], users: [] })).toBe('231');
      expect(extension({ kind: 'NUMBER', value: '(555) 010-0144', holders: [{ memberId: riley, status: 'ACTIVE', sources: ['RECORD'] }], users: [] })).toBeNull();
    });
    it('names what nobody in the workspace has, as many as each compare page lists, and never the name the service has', async () => {
      await person('Riley', { status: 'ACTIVE' }); const moved = await person('Kai', { status: 'ACTIVE', email: `kai.new@${DOMAIN}`, number: '(555) 010-0144' }); await account(moved, '(555) 010-0149', '9', 'CLOSED');
      const [{ id }] = await db.query(`INSERT INTO users ("firstName","lastName",email,role,status,"passwordHash") VALUES ('Robin','Cole',$1,'IT_SPECIALIST','INACTIVE','x') RETURNING id`, [`robin.cole@${DOMAIN}`]);
      const before = (await answer()).counts, homeBefore = await says.needsYou(admin);
      try {
        await inGoogle('riley'); await inGoogle('sam.old'); await inGoogle('sue.old', { suspended: true }); await inGoogle('robin.cole');
        await inRc('6201', null, 'Enabled', '5550100199'); await inRc('6202', null, 'Disabled', '5550100198'); await inRc('6203', null, 'Enabled', '5550100149');
        const { outside, companies, counts, rows } = await answer(), company = companies.find(one => one.name === 'Aspen Regsays')!.key, mine = outside.filter(one => one.value.includes(DOMAIN) || one.service === 'RINGCENTRAL');
        const inG = { service: 'GOOGLE', state: 'ACTIVE', account: connection, company, known: false, former: null, moved: null }, inR = { ...inG, service: 'RINGCENTRAL', state: 'ENABLED', account: HOME };
        // Who worked in the office is named, by the workspace's own name, and comes first.
        expect(mine).toEqual([{ ...inG, value: `robin.cole@${DOMAIN}`, former: 'Robin Cole' }, { ...inG, value: `sam.old@${DOMAIN}` }, { ...inG, value: `sue.old@${DOMAIN}`, state: 'SUSPENDED' }, { ...inR, value: '5550100149', moved: `Kai ${LAST}` }, { ...inR, value: '5550100199' }]);
        const listed = async () => [(await google.compare(admin)).rows, (await rc.compare(admin)).rows].map(list => (list as { kind: string }[]).filter(row => row.kind === 'NOBODY_HERE').length);
        expect(['GOOGLE', 'RINGCENTRAL'].map(service => outside.filter(one => one.service === service).length)).toEqual(await listed());
        // Never flagged, nor counted.
        expect(counts).toEqual(before); expect(await says.needsYou(admin)).toEqual(homeBefore); expect(Object.values(rows).flat().filter(id => /\.old@|robin|5550100199/.test(id))).toEqual([]);
        expect((await answer({ ...admin, emergency: true } as User)).outside.filter(one => one.service === 'RINGCENTRAL')).toEqual([]);
        // Marked as known on the compare page: still answered, for the search, and said to be.
        const row = (await google.compare(admin)).rows.find(one => one.email === `sam.old@${DOMAIN}`)! as { fingerprint?: string };
        await db.query(`INSERT INTO google_known (kind,"valueKey",fingerprint,note,"markedBy","connectionId") VALUES ('NOBODY_HERE',$1,$2,'a vendor',$3,$4)`, [`sam.old@${DOMAIN}`, row.fingerprint ?? 'x', admin.id, connection]);
        expect((await answer()).outside.find(one => one.value.startsWith('sam.old'))).toMatchObject({ known: true });
        const line = (await rc.compare(admin)).rows.find(one => one.kind === 'NOBODY_HERE' && one.number.replace(/\D/g, '').endsWith('5550100199'))!;
        await db.query(`INSERT INTO rc_known (kind,"valueKey",fingerprint,note,"markedBy","connectionId") VALUES ('NOBODY_HERE',$1,$2,'front desk',$3,$4)`, [line.key, line.seen, admin.id, HOME]);
        expect((await answer()).outside.filter(one => one.service === 'RINGCENTRAL').map(one => [one.value.slice(-4), one.known])).toEqual([['0149', false], ['0199', true]]);
      } finally { await db.query(`DELETE FROM users WHERE id = $1`, [id]); }
    });
  });

  describe('One person’s accounts (slice 6)', () => {
    const SECRET = 'never.shown@example.test';
    const where = (memberId: string, { team = null as string | null, ended = false } = {}) => db.query(`INSERT INTO member_assignments ("memberId","mcId","teamId","startedAt","endedAt") VALUES ($1,(SELECT "mcId" FROM rc_connections WHERE id = $2),$3,now() - interval '60 days',CASE WHEN $4 THEN now() - interval '5 days' END)`, [memberId, HOME, team, ended]);
    const helps = async (id: string, dispatcherId: string | null, teamId: string | null, ended = false) => { await db.query(`UPDATE dispatch_members SET position = 'SUPPORT', "supportType" = $2 WHERE id = $1`, [id, teamId ? 'UPDATER' : 'SUPPORT']); await db.query(`INSERT INTO member_support_links ("supportId","dispatcherId","teamId","startedAt","endedAt") VALUES ($1,$2,$3,now() - interval '9 days',CASE WHEN $4 THEN now() - interval '2 days' END)`, [id, dispatcherId, teamId, ended]); };
    const tidy = async () => { const ours = `SELECT id FROM dispatch_members WHERE "lastName" = '${LAST}'`; await db.query(`DELETE FROM member_support_links WHERE "supportId" IN (${ours})`); await db.query(`DELETE FROM member_assignments WHERE "memberId" IN (${ours})`); await db.query(`DELETE FROM teams WHERE name = '${LAST} team'`); };
    afterEach(tidy);
    it('says what each person does, where they work now, and their open setup or removal', async () => {
      const casey = await person('Casey'), riley = await person('Riley', { status: 'ACTIVE' }), sam = await person('Sam', { status: 'ACTIVE' }), uma = await person('Uma', { status: 'ACTIVE' }), noa = await person('Noa', { status: 'ONBOARDING' }), kai = await person('Kai', { status: 'ACTIVE' }), pat = await person('Pat', { status: 'ACTIVE' });
      const team = (await db.query(`INSERT INTO teams (name, "nameKey", "mcId") VALUES ('${LAST} team', lower('${LAST} team'),(SELECT "mcId" FROM rc_connections WHERE id = $1)) RETURNING id`, [HOME]))[0].id;
      await where(casey, { ended: true }); await where(riley); await helps(sam, riley, null); await helps(uma, null, team); await where(kai, { ended: true }); await helps(pat, riley, null, true);
      const open = await removal(casey, 'casey', false), setup = (await db.query(`INSERT INTO it_onboarding_requests (purpose,"memberId","managerId","requestedBy",profile,"companyEmail") VALUES ('RESTORE',$1,$3,$3,'{}',$2) RETURNING id`, [noa, `noa@${DOMAIN}`, admin.id]))[0].id;
      const { people } = await answer(), of = (id: string) => people.find(one => one.memberId === id), here = { status: 'ACTIVE', leftOn: null, setupId: null, removalId: null };
      const mc = (await db.query('SELECT "mcId" FROM rc_connections WHERE id = $1', [HOME]))[0].mcId, row = (name: string) => `EMAIL:${name}@${DOMAIN}`;
      expect(of(casey)).toEqual({ memberId: casey, name: `Casey ${LAST}`, position: 'DISPATCHER', company: null, status: 'LEFT', leftOn: expect.stringMatching(/^\d{4}-\d{2}-\d{2}$/), setupId: null, removalId: open, companyKey: null, email: row('casey'), number: null, missing: [], coming: [] });
      expect(of(riley)).toEqual({ ...here, memberId: riley, name: `Riley ${LAST}`, position: 'DISPATCHER', company: 'Aspen Regsays', companyKey: mc, email: row('riley'), number: null, missing: ['NUMBER'], coming: [] });
      // The same place IT's removals read, wherever both have one.
      for (const id of [riley, sam, uma]) expect((await memberPlace(db.manager, id)).mcName).toBe(of(id)!.company);
      for (const id of [kai, pat]) expect(['No MC yet', null]).toContain((await memberPlace(db.manager, id)).mcName);
      // A support is at the company of whoever they help: a dispatcher, or a whole team.
      expect(of(sam)).toMatchObject({ position: 'SUPPORT', company: 'Aspen Regsays' }); expect(of(uma)).toMatchObject({ position: 'UPDATER', company: 'Aspen Regsays' });
      // Here, with only an ended period or link: where they were is not where they are.
      expect(of(kai)).toMatchObject({ status: 'ACTIVE', company: null }); expect(of(pat)).toMatchObject({ position: 'SUPPORT', status: 'ACTIVE', company: null });
      expect(of(noa)).toMatchObject({ company: null, status: 'ONBOARDING', setupId: setup, removalId: null });
    });
    it('names everyone working here and everyone on the register once, and nobody else', async () => {
      const casey = await person('Casey', { number: '(555) 010-0144' }), user = await person('Riley', { status: 'ACTIVE', email: null }), seat = await person('Sam', { email: null }), extra = await person('Uma'), nothing = await person('Noa', { status: 'ACTIVE', email: null }), gone = await person('Kai', { email: null });
      await db.query(`INSERT INTO member_shared_accounts ("memberId",kind,value,"createdBy") VALUES ($1,'EMAIL',$2,$3)`, [user, `casey@${DOMAIN}`, admin.id]);
      const board = (await db.query(`INSERT INTO load_board_accounts (provider, name, "nameKey") VALUES ('DAT', $1::text, lower($1::text)) RETURNING id`, [`${LAST} A`]))[0].id;
      await db.query(`INSERT INTO member_load_board_seats ("memberId","accountId","signInEmail",status,"startedAt") VALUES ($1,$2,'sam@example.test','ACTIVE',now())`, [seat, board]);
      await inRc('6201', 'uma', 'Enabled', '5550100199');
      const { people, extras, list } = await answer(), ours = people.filter(one => one.name.endsWith(LAST)).map(one => one.memberId);
      expect([...ours].sort()).toEqual([casey, user, seat, extra, nothing].sort()); expect(ours).not.toContain(gone);
      expect(extras.find(one => one.number.replace(/\D/g, '').endsWith('5550100199'))).toMatchObject({ memberId: extra });
      const known = new Set(people.map(one => one.memberId));
      for (const one of [...list.accounts.flatMap(account => [...account.holders, ...account.users, ...('keptFor' in account ? account.keptFor : [])]), ...list.seats, ...extras]) expect(known).toContain(one.memberId);
      expect((await answer({ ...admin, emergency: true } as User)).people.filter(one => one.name.endsWith(LAST)).map(one => one.memberId).sort()).toEqual([...ours].sort());
    });
    it('says who has no email or number recorded anywhere, and which one is their main one', async () => {
      const at = (value: string) => `EMAIL:${value}@${DOMAIN}`, of = async () => { const { people } = await answer(); return (id: string) => people.find(one => one.memberId === id)!; };
      const both = await person('Avery', { status: 'ACTIVE', number: '(555) 010-0141' }), none = await person('Blake', { status: 'ACTIVE', email: null }), support = await person('Sam', { status: 'ACTIVE' }), updater = await person('Uma', { status: 'ACTIVE', email: null }), setup = await person('Noa', { status: 'ONBOARDING', email: null });
      await helps(support, both, null); await helps(updater, both, null);
      await db.query(`UPDATE dispatch_members SET "supportType" = 'UPDATER' WHERE id = $1`, [updater]);
      await db.query(`INSERT INTO it_onboarding_requests (purpose,"memberId","managerId","requestedBy",profile) VALUES ('RESTORE',$1,$2,$2,'{}')`, [setup, admin.id]);
      // Blake works at a company no account is at: it is in the Company list all the same, once.
      const mc = (await db.query(`INSERT INTO mcs (name, "nameKey") VALUES ('Cedar Regsays', 'cedar regsays') ON CONFLICT ("nameKey") DO UPDATE SET "archivedAt" = NULL RETURNING id`))[0].id;
      await db.query(`UPDATE member_assignments SET "endedAt" = now() WHERE "memberId" = $1 AND "endedAt" IS NULL`, [none]);
      await db.query(`INSERT INTO member_assignments ("memberId","mcId","startedAt") VALUES ($1,$2,now())`, [none, mc]);
      const { companies, people, places } = await answer(), cedar = companies.filter(company => company.name === 'Cedar Regsays');
      expect(cedar).toEqual([{ key: people.find(one => one.memberId === none)!.companyKey, name: 'Cedar Regsays' }]); expect(places.flatMap(place => place.companies)).not.toContain(cedar[0].key);
      let find = await of();
      expect([both, none, support, updater, setup].map(id => find(id).missing)).toEqual([[], ['EMAIL', 'NUMBER'], [], ['EMAIL'], []]);
      expect(find(both)).toMatchObject({ email: at('avery'), number: expect.stringMatching(/^NUMBER:\d*5550100141$/) });
      // One at another company counts, and so does one they share.
      await db.query(`INSERT INTO member_company_accounts ("memberId","companyName","companyEmail","createdBy") VALUES ($1,'Regsays Freight',$2,$3)`, [none, `blake.other@${DOMAIN}`, admin.id]);
      await db.query(`INSERT INTO member_shared_accounts ("memberId",kind,value,"createdBy") VALUES ($1,'RINGCENTRAL','(555) 010-0141',$2), ($1,'EMAIL',$3,$2)`, [none, admin.id, `aa.shared@${DOMAIN}`]);
      // IT's newest setup is the main one, before the manager's record, whatever the alphabet says.
      await db.query(`INSERT INTO it_onboarding_requests (purpose,"memberId","managerId","requestedBy",profile,"companyEmail","completedAt") VALUES ('RESTORE',$1,$3,$3,'{}',$2,now())`, [both, `zz.avery@${DOMAIN}`, admin.id]);
      find = await of();
      expect(find(none)).toMatchObject({ missing: [], email: at('blake.other'), number: expect.stringMatching(/5550100141$/) });
      expect(find(both).email).toBe(at('zz.avery'));
    });
    it('their main one comes first, then their own, then one at another company, then a shared one', () => {
      const account = (id: string, ...sources: string[]) => ({ id, kind: 'EMAIL' as const, value: `${id}@${DOMAIN}`, holders: sources.length ? [{ memberId: 'm', sources }] : [], users: sources.length ? [] : [{ memberId: 'm' }] });
      const all = [account('shared'), account('other', 'OTHER_COMPANY'), account('own', 'IT'), account('main', 'OTHER_COMPANY')], found = [`main@${DOMAIN}`, null].map(main => mainOf('m', 'EMAIL', main, all));
      expect([...found, mainOf('m', 'EMAIL', null, all.slice(0, 2)), mainOf('m', 'EMAIL', null, all.slice(0, 1)), mainOf('m', 'NUMBER', null, all)]).toEqual(['main', 'own', 'other', 'shared', null]);
    });
    it('answers nothing personal of them', async () => {
      const casey = await person('Casey'); await db.query(`UPDATE existing_member_records SET "personalEmail" = $2, "personalPhone" = '(555) 010-0777' WHERE "memberId" = $1`, [casey, SECRET]);
      const { people } = await answer();
      expect(Object.keys(people.find(one => one.memberId === casey)!).sort()).toEqual(['company', 'companyKey', 'email', 'leftOn', 'memberId', 'missing', 'name', 'number', 'position', 'removalId', 'setupId', 'status'].concat('coming').sort()); expect(JSON.stringify(people)).not.toMatch(/never\.shown|0777/);
    });
  });

  describe('Records it now catches (slice 8)', () => {
    const NEW = '(555) 010-0192', NUMBER = 'NUMBER:5550100118';
    /** IT's newest setup gave them other accounts than their manager's record has. */
    const setup = async (memberId: string, over: { email?: string; number?: string; open?: boolean } = {}) => (await db.query(`INSERT INTO it_onboarding_requests (purpose,"memberId","managerId","requestedBy",profile,"companyEmail","assignedRingCentralPhoneNumber","completedAt") VALUES ('RESTORE',$1,$2,$2,'{}',$3,$4,CASE WHEN $5 THEN NULL ELSE now() - interval '2 days' END) RETURNING id`,
      [memberId, admin.id, over.email ? `${over.email}@${DOMAIN}` : null, over.number ?? null, !!over.open]))[0].id as string;
    const lastDay = (memberId: string, days: number) => db.query(`INSERT INTO member_notices ("memberId","lastDay",reason,"recordedBy") VALUES ($1,current_date + $2::int,'Moving away.',$3)`, [memberId, days, admin.id]);
    const board = async (name: string) => (await db.query(`INSERT INTO load_board_accounts (provider, name, "nameKey") VALUES ('DAT', $1::text, lower($1::text)) RETURNING id`, [`${LAST} ${name}`]))[0].id as string;
    const seat = async (memberId: string, account: string, signIn: string) => (await db.query(`INSERT INTO member_load_board_seats ("memberId","accountId","signInEmail",status,"startedAt") VALUES ($1,$2,$3,'ACTIVE',now()) RETURNING id`, [memberId, account, signIn]))[0].id as string;
    const asideOf = async (id: string) => (await register.register()).accounts.find(account => `${account.kind}:${account.kind === 'EMAIL' ? account.value.toLowerCase() : account.value.replace(/\D/g, '')}` === id)?.aside ?? null;

    it('a replaced number that is still on is a record to correct, and leaves once a read says it is off', async () => {
      const riley = await person('Riley', { status: 'ACTIVE', number: '(555) 010-0118' }); await setup(riley, { number: NEW });
      await inRc('6204', 'riley.old', 'Enabled', '5550100118'); await inRc('6211', 'riley', 'Enabled', '5550100192');
      let now = await answer();
      expect(now.line(NUMBER)).toMatchObject({ list: 'FIX', state: 'ON', button: 'COMPARE', menu: ['KEEP_ON', 'MAILBOX'], account: HOME, read: { service: 'RINGCENTRAL', state: 'ENABLED' } }); expect(now.rows.FIX).toEqual([NUMBER]);
      expect(await asideOf(NUMBER)).toEqual({ why: 'REPLACED', people: [{ memberId: riley, name: `Riley ${LAST}`, main: '5550100192', lastDay: null }] });
      // Their main one is in use: nothing is said of it. And it never counts as someone's who left.
      expect(now.line('NUMBER:5550100192')).toBeUndefined(); expect(now.rows.STILL_ON ?? []).toEqual([]);
      expect((await rc.compare(admin)).rows.find(row => row.key === '5550100118')).toMatchObject({ kind: 'MATCHING', aside: 'REPLACED' });
      await db.query(`UPDATE rc_directory_users SET status = 'Disabled' WHERE id = '6204'`); now = await answer();
      expect(now.line(NUMBER)).toMatchObject({ list: null, state: 'DISABLED', button: null, menu: [] }); expect(now.rows.FIX ?? []).toEqual([]);
      const row = (await rc.compare(admin)).rows.find(one => one.key === '5550100118')!; expect(row.kind).toBe('MATCHING'); expect(row.aside).toBeUndefined();
      // Gone from RingCentral is as it should be too: never a difference to look into.
      await db.query(`DELETE FROM rc_numbers WHERE "numberKey" = '5550100118'`); expect((await answer()).line(NUMBER)).toMatchObject({ list: null, state: 'NOT_FOUND' });
      expect((await rc.compare(admin)).rows.find(one => one.key === '5550100118')).toBeUndefined();
    });
    it('a second number on the same user as their main one is never asked to be turned off: that would stop their work', async () => {
      const riley = await person('Riley', { status: 'ACTIVE', number: '(555) 010-0118' }); await setup(riley, { number: NEW }); await inRc('6211', 'riley', 'Enabled', '5550100118', '5550100192');
      const { line, rows } = await answer(); expect(line(NUMBER)).toMatchObject({ list: null, state: 'SOMEONE_ELSE', button: null, read: { now: { name: `Riley ${LAST}`, by: 'USER' } } }); expect(rows.FIX ?? []).toEqual([]);
    });
    it('a replaced email still on is flagged; one that became another address of their account now is not', async () => {
      const riley = await person('Riley', { status: 'ACTIVE' }), jordan = await person('Jordan', { status: 'ACTIVE' }); await setup(riley, { email: 'riley.new' }); await setup(jordan, { email: 'jordan.new' });
      await inGoogle('riley'); await inGoogle('riley.new'); await inGoogle('jordan.new', { aliases: [`jordan@${DOMAIN}`] });
      const { line, rows } = await answer(); expect(rows.FIX).toEqual([email('riley')]); expect(line(email('riley'))).toMatchObject({ state: 'ON', button: 'COMPARE', account: connection });
      expect(line(email('jordan'))).toMatchObject({ list: null, state: 'SOMEONE_ELSE', read: { now: { name: `Jordan ${LAST}`, by: 'ALIAS' } } });
      expect((await google.compare(admin)).rows.find(row => row.email === `riley@${DOMAIN}`)).toMatchObject({ kind: 'MATCHING', aside: 'REPLACED' });
      expect((await says.needsYou(admin)).google).toBe((await google.compare(admin)).rows.filter(row => row.kind === 'LEFT_ACTIVE' && !row.known).length);
      // Their own staff sign-in: turning it off would end that, so it is never a record to correct.
      const [{ id }] = await db.query(`INSERT INTO users ("firstName","lastName",email,role,status,"passwordHash") VALUES ('Riley','Stone',$1,'IT_SPECIALIST','ACTIVE','x') RETURNING id`, [`riley@${DOMAIN}`]);
      try { const now = await answer(); expect(now.line(email('riley'))).toMatchObject({ list: null, state: 'SOMEONE_ELSE', read: { now: { by: 'SIGN_IN' } } }); expect(now.rows.FIX ?? []).toEqual([]); } finally { await db.query('DELETE FROM users WHERE id = $1', [id]); }
      expect((await answer()).rows.FIX).toEqual([email('riley')]);
    });
    it('is not replaced while it is someone’s main one, shared, at another company, recorded as the company’s, or a setup or move is open', async () => {
      const riley = await person('Riley', { status: 'ACTIVE' }), jordan = await person('Jordan', { status: 'ACTIVE', email: null }), old = email('riley'); await inGoogle('riley'); await setup(riley, { email: 'riley.new' });
      const none = async () => { expect(await asideOf(old)).toBeNull(); expect((await answer()).line(old)).toBeUndefined(); }, back = async () => expect(await asideOf(old)).toMatchObject({ why: 'REPLACED' });
      await back();
      await db.query(`UPDATE existing_member_records SET "companyEmail" = $2 WHERE "memberId" = $1`, [jordan, `riley@${DOMAIN}`]); await none(); await db.query(`UPDATE existing_member_records SET "companyEmail" = NULL WHERE "memberId" = $1`, [jordan]); await back();
      await db.query(`INSERT INTO member_shared_accounts ("memberId",kind,value,"createdBy") VALUES ($1,'EMAIL',$2,$3)`, [jordan, `riley@${DOMAIN}`, admin.id]); await none(); await db.query('DELETE FROM member_shared_accounts WHERE "memberId" = $1', [jordan]); await back();
      await db.query(`INSERT INTO member_company_accounts ("memberId","companyName","companyEmail","createdBy") VALUES ($1,'Regsays Freight',$2,$3)`, [riley, `riley@${DOMAIN}`, admin.id]); await none(); await db.query('DELETE FROM member_company_accounts WHERE "memberId" = $1', [riley]); await back();
      const open = await setup(riley, { email: 'riley.next', open: true }); await none(); await db.query('DELETE FROM it_onboarding_requests WHERE id = $1', [open]); await back();
      const [move] = await db.query(`INSERT INTO it_account_requests ("memberId",kind,profile,"managerId") VALUES ($1,'MOVE','{"displayName":"Riley","fromMc":null,"toMc":null,"create":[],"close":[],"keep":[]}',$2) RETURNING id`, [riley, admin.id]); await none(); await db.query('DELETE FROM it_account_requests WHERE id = $1', [move.id]); await back();
      // Handed over to them: IT keeps it open for them on purpose. And one a leaver's open removal lists is that removal's to answer.
      await db.query(`INSERT INTO member_shared_accounts ("memberId",kind,value,"createdBy","handedOverAt") VALUES ($1,'EMAIL',$2,$3,now())`, [riley, `riley@${DOMAIN}`, admin.id]); await none(); await db.query('DELETE FROM member_shared_accounts WHERE "memberId" = $1', [riley]); await back();
      const casey = await person('Casey', { email: `riley@${DOMAIN}` }), leaving = await removal(casey, 'riley', false); expect(await asideOf(old)).toBeNull(); await db.query('DELETE FROM it_removal_requests WHERE id = $1', [leaving]); await back();
      await register.addMailbox(admin, { kind: 'EMAIL', value: `riley@${DOMAIN}` }); await none();
    });
    it('turned off early: quiet while it is off, and on the list, the compare page and the home page at once when it is on again', async () => {
      const kim = await person('Kim', { status: 'ACTIVE', number: '(555) 010-0118' }), casey = await person('Casey', { leftDays: 40 }); await lastDay(kim, 3); await removal(kim, 'kim', true, '(555) 010-0118'); expect(casey).toBeTruthy();
      await inGoogle('kim', { suspended: true }); await inGoogle('casey'); await inRc('6207', 'kim', 'Disabled', '5550100118');
      let now = await answer(); const before = await says.needsYou(admin), day = (await db.query(`SELECT (current_date + 3)::text AS day`))[0].day;
      expect(now.line(email('kim'))).toMatchObject({ list: null, state: 'SUSPENDED', button: null }); expect(now.line(NUMBER)).toMatchObject({ list: null, state: 'DISABLED' });
      expect(await asideOf(email('kim'))).toEqual({ why: 'TURNED_OFF', people: [{ memberId: kim, name: `Kim ${LAST}`, main: null, lastDay: day }] });
      await db.query(`UPDATE google_directory_users SET suspended = false`); await db.query(`UPDATE rc_directory_users SET status = 'Enabled'`); now = await answer();
      // Their own user, by its own email: never "someone else's" because they still work here. After everyone who has left.
      expect(now.rows.STILL_ON).toEqual([email('casey'), ...[email('kim'), NUMBER].sort()]); expect(now.line(NUMBER)).toMatchObject({ state: 'ON', button: 'COMPARE', menu: [] }); expect(now.extras.filter(extra => extra.memberId === kim)).toEqual([]);
      expect((await google.compare(admin)).rows.find(row => row.email === `kim@${DOMAIN}`)).toMatchObject({ kind: 'LEFT_ACTIVE', aside: 'TURNED_OFF', here: { status: 'ACTIVE' } });
      expect((await rc.compare(admin)).rows.find(row => row.key === '5550100118')).toMatchObject({ kind: 'LEFT_ENABLED', aside: 'TURNED_OFF', here: { status: 'ACTIVE' } });
      const home = await says.needsYou(admin); expect([home.google - before.google, home.ringcentral - before.ringcentral, home.leaving]).toEqual([1, 1, { google: 1, ringcentral: 1 }]); expect(now.counts.leaving).toBe(2);
      // Losing the read never turns it off.
      const window = await says.turningOff(admin, 'RINGCENTRAL', HOME, false); expect(window.stillOn).toEqual([expect.objectContaining({ people: [{ name: `Kim ${LAST}`, leftOn: null }], after: 'BY_HAND', why: 'EARLY' })]); expect(window.counts).toMatchObject({ stillOn: 1, leaving: 1 });
      await checksOff(); expect((await answer()).line(NUMBER)).toMatchObject({ list: 'BY_HAND', state: null, unread: { why: 'CHECKS_OFF' } });
    });
    it('turned off early, also when the email is their own staff sign-in; and Google’s checks off keep it to check', async () => {
      const kim = await person('Kim', { status: 'ACTIVE', number: '(555) 010-0118' }); await lastDay(kim, 3); await removal(kim, 'kim', true, '(555) 010-0118'); await inGoogle('kim'); await inRc('6207', 'kim', 'Enabled', '5550100118');
      const [{ id }] = await db.query(`INSERT INTO users ("firstName","lastName",email,role,status,"passwordHash") VALUES ('Kim','Cole',$1,'IT_SPECIALIST','ACTIVE','x') RETURNING id`, [`kim@${DOMAIN}`]);
      try {
        expect((await answer()).rows.STILL_ON).toEqual([email('kim'), NUMBER].sort()); expect((await says.needsYou(admin)).leaving).toEqual({ google: 1, ringcentral: 1 });
        expect((await google.compare(admin)).rows.find(row => row.email === `kim@${DOMAIN}` && row.kind === 'LEFT_ACTIVE')).toMatchObject({ aside: 'TURNED_OFF' });
      } finally { await db.query('DELETE FROM users WHERE id = $1', [id]); }
      const told = await says.turningOff(admin, 'GOOGLE', connection, false); await db.query(`UPDATE google_connections SET "checksOn" = false WHERE id = $1`, [connection]);
      expect(told.counts).toMatchObject({ stillOn: 1, leaving: 1, byHand: 1, untilRead: 1 }); expect(told.stillOn[0]).toMatchObject({ after: 'BY_HAND', why: 'EARLY' });
      expect((await answer()).line(email('kim'))).toMatchObject({ list: 'BY_HAND', state: null, button: null, unread: { why: 'CHECKS_OFF' } });
      // As its row says: once they have left, IT can confirm it.
      await db.query(`UPDATE dispatch_members SET status = 'LEFT', "leftAt" = now() WHERE id = $1`, [kim]); expect((await answer()).line(email('kim'))).toMatchObject({ list: 'BY_HAND', button: 'CLOSE' });
    });
    it('a replaced number on a user with their own staff email, or in two RingCentral accounts, is still a record to correct', async () => {
      const riley = await person('Riley', { status: 'ACTIVE', number: '(555) 010-0118' }); await setup(riley, { number: NEW }); await inRc('6204', 'riley', 'Enabled', '5550100118');
      const [{ id }] = await db.query(`INSERT INTO users ("firstName","lastName",email,role,status,"passwordHash") VALUES ('Riley','Stone',$1,'IT_SPECIALIST','ACTIVE','x') RETURNING id`, [`riley@${DOMAIN}`]);
      try { expect((await answer()).rows.FIX).toEqual([NUMBER]); } finally { await db.query('DELETE FROM users WHERE id = $1', [id]); }
      const mc = (await db.query(`INSERT INTO mcs (name, "nameKey") VALUES ('Birch Regsays', 'birch regsays') ON CONFLICT ("nameKey") DO UPDATE SET "archivedAt" = NULL RETURNING id`))[0].id;
      await db.query(`INSERT INTO rc_connections (id,"mcId","clientId","secretCiphertext","jwtCiphertext","checksOn","testPassedAt","lastReadAt","lastGoodReadAt","lastReadMs") VALUES ($1,$2,'fictional-client-5678','x','x',true,now(),now(),now(),0)`, [OTHER, mc]);
      await db.query('DELETE FROM rc_numbers'); await inRcAt(HOME, '6205', 'riley.old', 'Enabled', '5550100118'); await inRcAt(OTHER, '7204', 'riley.old', 'Disabled', '5550100118');
      // Its own row, in the account where it is on: under Matching, where the register's button opens it.
      expect((await answer()).line(NUMBER)).toMatchObject({ list: 'FIX', account: HOME }); expect((await rc.compare(admin)).rows.filter(row => row.key === '5550100118')).toEqual([expect.objectContaining({ kind: 'MATCHING', aside: 'REPLACED', account: HOME })]);
    });
    it('a read from before the removal finished flags nothing yet', async () => {
      const kim = await person('Kim', { status: 'ACTIVE' }); await removal(kim, 'kim', true); await inGoogle('kim'); await db.query(`UPDATE google_directory_users SET "readAt" = now() - interval '2 days'`);
      expect((await answer()).line(email('kim'))).toMatchObject({ list: null, state: 'OFF', button: null });
      // Put back to work: that removal is reversed, and the email is theirs again.
      await reversed(); expect((await answer()).line(email('kim'))).toBeUndefined(); expect(await asideOf(email('kim'))).toBeNull();
    });
    it('a load board sign-in with the email of someone who left, unless it is the company’s, shared with them, or a colleague’s now', async () => {
      const casey = await person('Casey'), alex = await person('Alex', { status: 'ACTIVE' }), account = await board('A'), id = await seat(alex, account, `Casey@${DOMAIN}`.toLowerCase()), day = (await answer()).people.find(one => one.memberId === casey)!.leftOn;
      const mine = async () => { const { signIns, rows } = await answer(); return [signIns.filter(one => one.id === id), (rows.FIX ?? []).includes(id)]; };
      expect(await mine()).toEqual([[{ id, left: [{ name: `Casey ${LAST}`, leftOn: day }] }], true]);
      const [shared] = await db.query(`INSERT INTO member_shared_accounts ("memberId",kind,value,"createdBy") VALUES ($1,'EMAIL',$2,$3) RETURNING id`, [alex, `casey@${DOMAIN}`, admin.id]); expect(await mine()).toEqual([[], false]); await db.query('DELETE FROM member_shared_accounts WHERE id = $1', [shared.id]);
      const riley = await person('Riley', { status: 'ACTIVE' }); await inGoogle('riley', { aliases: [`casey@${DOMAIN}`] }); expect(await mine()).toEqual([[], false]); await db.query('DELETE FROM google_directory_users'); expect(riley).toBeTruthy(); expect((await mine())[1]).toBe(true);
      await register.addMailbox(admin, { kind: 'EMAIL', value: `casey@${DOMAIN}` }); expect(await mine()).toEqual([[], false]);
      // One IT kept open for whoever signs in with it is theirs to use.
      const [desk] = await db.query(`INSERT INTO member_company_accounts ("memberId","companyName","companyEmail",status,"createdBy") VALUES ($1,'Regsays Freight',$2,'KEPT_FOR_LOAD_BOARDS',$3) RETURNING id`, [casey, `desk@${DOMAIN}`, admin.id]);
      await db.query(`INSERT INTO it_removal_activity ("requestId","actorId",event,metadata) VALUES ($1,$2,$3,$4)`, [await removal(casey, 'casey', true), admin.id, OTHER_EMAIL_EVENT, JSON.stringify({ accountId: desk.id, result: 'DONE', by: 'HAND', did: 'PASSWORD_CHANGED', changes: 0 })]);
      await db.query('UPDATE member_load_board_seats SET "signInEmail" = $2 WHERE id = $1', [id, `desk@${DOMAIN}`]); expect((await register.register()).accounts.find(one => one.value === `desk@${DOMAIN}`)!.keptFor).toEqual([expect.objectContaining({ memberId: alex })]); expect(await mine()).toEqual([[], false]);
      // One in use here is nobody's who left.
      await db.query('UPDATE member_load_board_seats SET "signInEmail" = $2 WHERE id = $1', [id, `riley@${DOMAIN}`]); expect(await mine()).toEqual([[], false]);
    });
    describe('Keep it on (slice 9)', () => {
      const OLD = email('riley'), WHY = 'Drivers still call it.';
      /** Riley's replaced email and number, both on: what each service has, and the row each is. */
      const replaced = async () => {
        const riley = await person('Riley', { status: 'ACTIVE', number: '(555) 010-0118' }); await setup(riley, { email: 'riley.new', number: NEW });
        await inGoogle('riley'); await inGoogle('riley.new'); await inRc('6204', 'riley.old', 'Enabled', '5550100118'); await inRc('6211', 'riley.new', 'Enabled', '5550100192');
        return riley;
      };
      const valueOf = (id: string) => ({ kind: id.split(':')[0] as 'EMAIL' | 'NUMBER', value: id === NUMBER ? '(555) 010-0118' : `Riley@${DOMAIN}` });
      const keep = async (id: string, note = WHY, seen?: string | null) => says.keepOn(admin, { ...valueOf(id), note, seen: seen ?? (await answer()).line(id)!.keep! });
      /** What the hourly read does once it is saved. */
      const goodRead = async () => { await (google as unknown as { endKept: (source: { id: string | null }) => Promise<void> }).endKept({ id: connection }); await reads.afterRead({ id: HOME } as never); };
      const marks = async () => (await db.query(`SELECT 'EMAIL' AS kind, note FROM google_known WHERE kind = 'REPLACED' UNION ALL SELECT 'NUMBER', note FROM rc_known WHERE kind = 'REPLACED' ORDER BY 1`) as { kind: string; note: string }[]).map(mark => mark.kind);

      it.each([['email', OLD, 1], ['number', NUMBER, 0]])('a replaced %s leaves Needs attention with who and why, on both pages, until it is taken back', async (_, id) => {
        const riley = await replaced(), before = await answer(); expect([...before.rows.FIX].sort()).toEqual([OLD, NUMBER].sort());
        expect(before.line(id)).toMatchObject({ known: null, keep: expect.stringMatching(/^[0-9a-f]{64}$/), menu: ['KEEP_ON', 'MAILBOX'] });
        await keep(id, `  ${WHY} `);
        const now = await answer(), other = id === OLD ? NUMBER : OLD; expect(now.rows.FIX).toEqual([other]); expect(before.counts.fix - now.counts.fix).toBe(1);
        expect(now.line(id)).toMatchObject({ list: null, state: 'ON', known: { note: WHY, by: 'Fictional Staff', at: expect.any(Date) }, keep: null, button: 'COMPARE', menu: ['NOT_KEPT_ON', 'MAILBOX'] });
        const row = id === OLD ? (await google.compare(admin)).rows.find(one => one.email === `riley@${DOMAIN}`) : (await rc.compare(admin)).rows.find(one => one.key === '5550100118');
        expect(row).toMatchObject({ kind: 'MATCHING', aside: 'REPLACED', known: { note: WHY, by: 'Fictional Staff' } });
        // A read with nothing changed leaves it.
        await goodRead(); expect(await marks()).toEqual([id === OLD ? 'EMAIL' : 'NUMBER']); expect(riley).toBeTruthy();
        // Kept again with another reason, as when two people answer at once: one mark, the last one's words.
        await says.notKeptOn(admin, valueOf(id)); const back = await answer(); expect([...back.rows.FIX].sort()).toEqual([OLD, NUMBER].sort()); expect(back.line(id)).toMatchObject({ known: null, menu: ['KEEP_ON', 'MAILBOX'] }); expect(await marks()).toEqual([]);
        await Promise.all([keep(id, 'One', back.line(id)!.keep), keep(id, 'Two', back.line(id)!.keep)]); expect(await marks()).toHaveLength(1); expect(['One', 'Two']).toContain((await answer()).line(id)!.known!.note);
        // Taken back twice does no harm.
        await says.notKeptOn(admin, valueOf(id)); await says.notKeptOn(admin, valueOf(id)); expect(await marks()).toEqual([]);
      });
      it('is refused with no reason, for a state that changed since, and for one that isn’t a replaced account that is on', async () => {
        await replaced();
        for (const id of [OLD, NUMBER]) {
          const seen = (await answer()).line(id)!.keep;
          await expect(keep(id, '   ')).rejects.toMatchObject({ status: 400 });
          await expect(keep(id, WHY, 'b'.repeat(64))).rejects.toMatchObject({ status: 409, message: 'This account changed meanwhile. Close this and check the row again.' });
          await expect(says.keepOn(admin, { kind: 'NUMBER', value: NEW, note: WHY, seen: seen! })).rejects.toMatchObject({ status: 409 });
          await expect(says.keepOn(admin, { kind: 'EMAIL', value: `riley.new@${DOMAIN}`, note: WHY, seen: seen! })).rejects.toMatchObject({ status: 409 });
          await db.query(`UPDATE google_directory_users SET suspended = true WHERE "primaryEmail" = $1`, [`riley@${DOMAIN}`]); await db.query(`UPDATE rc_directory_users SET name = 'Night desk' WHERE id = '6204'`);
          await expect(keep(id, WHY, seen)).rejects.toMatchObject({ status: 409 });
          await db.query('UPDATE google_directory_users SET suspended = false'); await db.query(`UPDATE rc_directory_users SET name = 'Name in RingCentral' WHERE id = '6204'`);
        }
        expect(await marks()).toEqual([]);
        for (const role of [Role.DISPATCHER_MANAGER, Role.GENERAL_MANAGER]) for (const id of [OLD, NUMBER]) { await expect(says.keepOn({ ...admin, role } as User, { ...valueOf(id), note: WHY, seen: 'a'.repeat(64) })).rejects.toMatchObject({ status: 404 }); await expect(says.notKeptOn({ ...admin, role } as User, valueOf(id))).rejects.toMatchObject({ status: 404 }); }
      });
      it('a read or a removed connection between the page and the save: nothing is left behind', async () => {
        await replaced(); const { line } = await answer();
        // The register is read in a transaction of its own: only the save's, which locks the account's row, is held up.
        const during = async (id: string, sql: string, of: string) => {
          const seen = line(id)!.keep!, theirs = app.get(DataSource), real = theirs.transaction.bind(theirs) as (work: never) => Promise<unknown>; let held = 0;
          const spy = jest.spyOn(theirs, 'transaction').mockImplementation((async (work: never) => { if (String(work).includes('FOR UPDATE')) { held += 1; await db.query(sql, [of]); } return real(work); }) as never);
          await expect(keep(id, WHY, seen)).rejects.toMatchObject({ status: 409 }); spy.mockRestore(); expect(held).toBe(1); expect(await marks()).toEqual([]);
        };
        await during(OLD, `UPDATE google_connections SET "lastGoodReadAt" = now() + interval '1 second' WHERE id = $1`, connection); await during(NUMBER, `UPDATE rc_connections SET "lastGoodReadAt" = now() + interval '1 second' WHERE id = $1`, HOME);
        await during(OLD, `UPDATE google_connections SET "checksOn" = false WHERE id = $1`, connection); await during(NUMBER, `UPDATE rc_connections SET "checksOn" = false WHERE id = $1`, HOME);
      });

      /** Every way it stops being the account IT kept on: gone from the page at once, deleted at the next good read, and back as it was, it has to be kept on again. */
      const both = (google: string, ringcentral: string) => async () => { await db.query(google); await db.query(ringcentral); };
      const G = `UPDATE google_directory_users SET %s WHERE "primaryEmail" = 'riley@${DOMAIN}'`, R = `UPDATE rc_directory_users SET %s WHERE id = '6204'`;
      const ENDS: [string, (riley: string) => Promise<unknown>, (riley: string) => Promise<unknown>][] = [
        ['turned off, then on again', both(G.replace('%s', 'suspended = true'), R.replace('%s', "status = 'Disabled'")), both(G.replace('%s', 'suspended = false'), R.replace('%s', "status = 'Enabled'"))],
        ['on another user', both(G.replace('%s', `"googleId" = 'other'`), `UPDATE rc_numbers SET "userId" = '6300' WHERE "numberKey" = '5550100118'`), both(G.replace('%s', `"googleId" = 'other2'`), `UPDATE rc_numbers SET "userId" = '6204' WHERE "numberKey" = '5550100118'`)],
        ['renamed in Google, or another extension', both(G.replace('%s', `"primaryEmail" = 'renamed@${DOMAIN}', aliases = '{riley@${DOMAIN}}'`), R.replace('%s', "extension = '999'")), both(`UPDATE google_directory_users SET "primaryEmail" = 'riley@${DOMAIN}', aliases = '{}' WHERE "primaryEmail" = 'renamed@${DOMAIN}'`, R.replace('%s', "extension = '204'"))],
        ['on another email in RingCentral, and archived in Google', both(G.replace('%s', 'archived = true'), R.replace('%s', "email = 'desk@regsays.example.test'")), both(G.replace('%s', 'archived = false'), R.replace('%s', "email = 'riley.old@regsays.example.test'"))],
        ['their main one changed', riley => db.query(`UPDATE it_onboarding_requests SET "companyEmail" = 'riley.third@${DOMAIN}', "assignedRingCentralPhoneNumber" = '(555) 010-0193' WHERE "memberId" = $1`, [riley]), riley => db.query(`UPDATE it_onboarding_requests SET "companyEmail" = 'riley.new@${DOMAIN}', "assignedRingCentralPhoneNumber" = $2 WHERE "memberId" = $1`, [riley, NEW])],
        ['recorded as a company mailbox or line', async () => { for (const id of [OLD, NUMBER]) await register.addMailbox(admin, valueOf(id)); }, () => db.query(`DELETE FROM company_mailboxes WHERE "valueKey" IN ('riley@${DOMAIN}', '5550100118')`)],
        ['shared with someone else here', async () => { const jordan = await person('Jordan', { status: 'ACTIVE', email: null }); await db.query(`INSERT INTO member_shared_accounts ("memberId",kind,value,"createdBy") VALUES ($1,'EMAIL','riley@${DOMAIN}',$2), ($1,'RINGCENTRAL','(555) 010-0118',$2)`, [jordan, admin.id]); }, () => db.query(`DELETE FROM member_shared_accounts WHERE value IN ('riley@${DOMAIN}', '(555) 010-0118')`)],
        ['someone else here has it too', async () => { await person('Jordan', { status: 'ACTIVE', number: '(555) 010-0118', email: `riley@${DOMAIN}` }); }, () => db.query(`DELETE FROM existing_member_records WHERE "memberId" IN (SELECT id FROM dispatch_members WHERE "firstName" = 'Jordan' AND "lastName" = '${LAST}')`)],
        ['they left, and came back', riley => db.query(`UPDATE dispatch_members SET status = 'LEFT', "leftAt" = now() - interval '1 hour' WHERE id = $1`, [riley]), riley => db.query(`UPDATE dispatch_members SET status = 'ACTIVE', "leftAt" = NULL WHERE id = $1`, [riley])],
        ['turned off early by a finished removal, then reversed', riley => removal(riley, 'riley', true, '(555) 010-0118'), () => reversed()],
      ];
      it.each(ENDS)('ends when it is %s, and never comes back by itself', async (_, change, undo) => {
        const riley = await replaced(); await inRc('6300', 'night.desk', 'Enabled'); await keep(OLD); await keep(NUMBER); expect(await marks()).toEqual(['EMAIL', 'NUMBER']);
        await change(riley); const now = await answer(); for (const id of [OLD, NUMBER]) expect(now.line(id)?.known ?? null).toBeNull();
        await goodRead(); expect(await marks()).toEqual([]);
        await undo(riley); const back = await answer(); expect([...back.rows.FIX].sort()).toEqual([OLD, NUMBER].sort()); for (const id of [OLD, NUMBER]) expect(back.line(id)).toMatchObject({ known: null, menu: ['KEEP_ON', 'MAILBOX'] });
      });
      it('someone who leaves is flagged as any other, whatever was kept on for them', async () => {
        const riley = await replaced(); await keep(OLD); await keep(NUMBER); await db.query(`UPDATE dispatch_members SET status = 'LEFT', "leftAt" = now() - interval '1 hour' WHERE id = $1`, [riley]);
        const now = await answer(); expect(now.rows.STILL_ON).toEqual(expect.arrayContaining([OLD, NUMBER])); expect(now.line(OLD)).toMatchObject({ state: 'ON', known: null });
      });
      it('an open setup or move leaves it alone, and it is judged at the first read after that', async () => {
        const riley = await replaced(); await keep(OLD); await keep(NUMBER);
        const done = (await db.query('SELECT id FROM it_onboarding_requests WHERE "memberId" = $1', [riley]))[0].id as string;
        await setup(riley, { email: 'riley.new', number: NEW, open: true }); await goodRead(); expect((await answer()).line(OLD)).toBeUndefined(); expect(await marks()).toEqual(['EMAIL', 'NUMBER']);
        await db.query('DELETE FROM it_onboarding_requests WHERE "memberId" = $1 AND id <> $2', [riley, done]);
        const move = async () => (await db.query(`INSERT INTO it_account_requests ("memberId",kind,profile,"managerId") VALUES ($1,'MOVE','{"displayName":"Riley","fromMc":null,"toMc":null,"create":[],"close":[],"keep":[]}',$2) RETURNING id`, [riley, admin.id]))[0].id as string;
        const first = await move(); await goodRead(); expect((await answer()).line(OLD)).toBeUndefined(); expect(await marks()).toEqual(['EMAIL', 'NUMBER']);
        await db.query('DELETE FROM it_account_requests WHERE id = $1', [first]); await goodRead(); expect((await answer()).line(OLD)).toMatchObject({ list: null, known: { note: WHY } }); expect(await marks()).toEqual(['EMAIL', 'NUMBER']);
        const second = await move(); await db.query(R.replace('%s', "name = 'Night desk'")); await db.query(G.replace('%s', 'suspended = true')); await goodRead(); expect(await marks()).toEqual(['EMAIL', 'NUMBER']);
        await db.query('DELETE FROM it_account_requests WHERE id = $1', [second]); await goodRead(); expect(await marks()).toEqual([]);
      });
      it('Google’s checks turned off while it was being read end nothing', async () => {
        await replaced(); await keep(OLD); await db.query('UPDATE google_connections SET "checksOn" = false WHERE id = $1', [connection]); await goodRead(); expect(await marks()).toEqual(['EMAIL']);
        await db.query('UPDATE google_connections SET "checksOn" = true WHERE id = $1', [connection]); expect((await answer()).line(OLD)).toMatchObject({ list: null, known: { note: WHY } });
      });
      it('an email of the main company’s Google: kept, refused once read again, and ended by its own reads', async () => {
        const id = `EMAIL:riley@${MAIN}`, value = { kind: 'EMAIL' as const, value: `riley@${MAIN}` }, endMain = () => (google as unknown as { endKept: (source: { id: null }) => Promise<void> }).endKept({ id: null });
        try {
          await db.query(`UPDATE google_settings SET "checksOn" = true, "lastReadAt" = now(), "lastGoodReadAt" = now() WHERE id = 1`);
          const riley = await person('Riley', { status: 'ACTIVE', email: `riley@${MAIN}` }); await setup(riley, { email: 'riley.new', number: NEW }); await db.query(`UPDATE it_onboarding_requests SET "companyEmail" = $2 WHERE "memberId" = $1`, [riley, `riley.new@${MAIN}`]);
          for (const name of ['riley', 'riley.new']) await db.query(`INSERT INTO google_directory_users ("googleId","primaryEmail",aliases,suspended,archived,"readAt") VALUES ($1,$2,'{}',false,false,now())`, [name, `${name}@${MAIN}`]);
          const seen = (await answer()).line(id)!.keep!, theirs = app.get(DataSource), real = theirs.transaction.bind(theirs) as (work: never) => Promise<unknown>;
          const spy = jest.spyOn(theirs, 'transaction').mockImplementation((async (work: never) => { if (String(work).includes('FOR UPDATE')) await db.query(`UPDATE google_settings SET "lastGoodReadAt" = now() + interval '1 second' WHERE id = 1`); return real(work); }) as never);
          await expect(says.keepOn(admin, { ...value, note: WHY, seen })).rejects.toMatchObject({ status: 409 }); spy.mockRestore(); expect(await marks()).toEqual([]);
          await says.keepOn(admin, { ...value, note: WHY, seen: (await answer()).line(id)!.keep! }); expect((await answer()).line(id)).toMatchObject({ list: null, known: { note: WHY }, menu: ['NOT_KEPT_ON', 'MAILBOX'] }); expect(await db.query('SELECT "connectionId" FROM google_known')).toEqual([{ connectionId: null }]);
          // An MC's read doesn't judge it; its own does.
          await goodRead(); await endMain(); expect(await marks()).toEqual(['EMAIL']);
          await db.query(`UPDATE google_directory_users SET suspended = true WHERE "primaryEmail" = $1`, [value.value]); await goodRead(); expect(await marks()).toEqual(['EMAIL']); await endMain(); expect(await marks()).toEqual([]);
        } finally { await db.query(`UPDATE google_settings SET "checksOn" = false, "lastReadAt" = NULL, "lastGoodReadAt" = NULL WHERE id = 1`); }
      });
      it('only ends its own kind: the compare pages’ own marks in Google stay as they were', async () => {
        await replaced(); await db.query(`INSERT INTO google_known (kind,"valueKey",fingerprint,note,"markedBy","connectionId") VALUES ('NOBODY_HERE','gone@${DOMAIN}','x','a vendor',$1,$2)`, [admin.id, connection]); await keep(OLD); await db.query(G.replace('%s', 'suspended = true')); await goodRead();
        expect(await db.query('SELECT kind FROM google_known')).toEqual([{ kind: 'NOBODY_HERE' }]);
      });
      it('on in two RingCentral accounts: one answer for both, only while both hold, counted once, and taken back together', async () => {
        const riley = await person('Riley', { status: 'ACTIVE', number: '(555) 010-0118' }); await setup(riley, { number: NEW });
        const mc = (await db.query(`INSERT INTO mcs (name, "nameKey") VALUES ('Birch Regsays', 'birch regsays') ON CONFLICT ("nameKey") DO UPDATE SET "archivedAt" = NULL RETURNING id`))[0].id;
        await db.query(`INSERT INTO rc_connections (id,"mcId","clientId","secretCiphertext","jwtCiphertext","checksOn","testPassedAt","lastReadAt","lastGoodReadAt","lastReadMs") VALUES ($1,$2,'fictional-client-5678','x','x',true,now(),now(),now(),0)`, [OTHER, mc]);
        await inRcAt(HOME, '6204', 'riley.old', 'Enabled', '5550100118'); await inRcAt(OTHER, '7204', 'riley.old', 'Enabled', '5550100118');
        const one = async () => (await db.query(`SELECT count(*)::integer AS n FROM rc_known WHERE kind = 'REPLACED'`))[0].n as number;
        await keep(NUMBER); expect(await one()).toBe(2); expect((await answer()).line(NUMBER)).toMatchObject({ list: null, known: { note: WHY } }); expect((await rc.compare(admin)).rows.filter(row => row.key === '5550100118').map(row => row.known?.note)).toEqual([WHY, WHY]);
        await db.query(`UPDATE rc_directory_users SET extension = '777' WHERE id = '7204'`); expect((await answer()).line(NUMBER)).toMatchObject({ list: 'FIX', known: null, menu: ['KEEP_ON', 'MAILBOX'] });
        await reads.afterRead({ id: OTHER } as never); expect(await one()).toBe(1); await keep(NUMBER, 'Both again.'); expect(await one()).toBe(2); expect((await answer()).line(NUMBER)!.known).toMatchObject({ note: 'Both again.' });
        // Off in one: the other one's still holds, and it is all there is to say.
        await db.query(`UPDATE rc_directory_users SET status = 'Disabled' WHERE id = '7204'`); expect((await answer()).line(NUMBER)).toMatchObject({ list: null, known: { note: 'Both again.' } });
        await says.notKeptOn(admin, valueOf(NUMBER)); expect(await one()).toBe(0);
      });
      it('the window before a connection goes counts an email or number once, and its marks go with it', async () => {
        await replaced(); await keep(OLD); await keep(NUMBER);
        const googles = app.get(GoogleConnectionsService, { strict: false }), marksIn = async () => [(await googles.one(admin, connection)).marks, (await connections.one(admin, HOME)).marks];
        expect(await marksIn()).toEqual([1, 1]); await db.query(`INSERT INTO google_known (kind,"valueKey",fingerprint,note,"markedBy","connectionId") VALUES ('GROUP_EXTRA','riley@${DOMAIN}','x','a vendor',$1,$2)`, [admin.id, connection]); expect(await marksIn()).toEqual([1, 1]);
        await checksOff(); expect(await marks()).toEqual(['EMAIL']);
      });
    });
    it('keeps the order: a sign-in, then a replaced account', async () => {
      await person('Casey'); const alex = await person('Alex', { status: 'ACTIVE' }), id = await seat(alex, await board('A'), `casey@${DOMAIN}`); await setup(alex, { email: 'alex.new' }); await inGoogle('alex');
      expect((await answer()).rows.FIX).toEqual([id, email('alex')]);
    });
    it('an open move that is making a new number doesn’t ask the manager for one', async () => {
      const riley = await person('Riley', { status: 'ACTIVE', email: null }), of = async () => { const { missing, coming } = (await answer()).people.find(one => one.memberId === riley)!; return { missing, coming }; };
      expect(await of()).toEqual({ missing: ['EMAIL', 'NUMBER'], coming: [] });
      const [move] = await db.query(`INSERT INTO it_account_requests ("memberId",kind,profile,"managerId") VALUES ($1,'MOVE','{"displayName":"Riley","fromMc":null,"toMc":null,"create":[],"close":[],"keep":[]}',$2) RETURNING id`, [riley, admin.id]);
      await db.query(`INSERT INTO it_account_tasks ("requestId",key,status) VALUES ($1,'NEW_NUMBER','PENDING'), ($1,'NEW_EMAIL','COMPLETED')`, [move.id]); // IT has made the email: it is theirs only once the whole move is finished, so the manager still isn't asked.
      expect(await of()).toEqual({ missing: [], coming: ['EMAIL', 'NUMBER'] });
      await db.query(`DELETE FROM it_account_tasks WHERE "requestId" = $1 AND key = 'NEW_EMAIL'`, [move.id]); expect(await of()).toEqual({ missing: ['EMAIL'], coming: ['NUMBER'] });
    });
  });

  it('the register names when each holder left, was answered for, and had a setup finished', async () => {
    const casey = await person('Casey', { leftDays: 9 }); await removal(casey, 'casey', true);
    await db.query(`INSERT INTO it_onboarding_requests (purpose,"memberId","managerId","requestedBy",profile,"companyEmail","completedAt") VALUES ('RESTORE',$1,$2,$2,'{}',$3,now() - interval '60 days')`, [casey, admin.id, `casey@${DOMAIN}`]);
    const [holder] = (await register.register()).accounts.find(account => account.value === `casey@${DOMAIN}`)!.holders, days = (at: Date | null) => at && Math.round((Date.now() - at.getTime()) / 86_400_000);
    expect([holder.leftWhen, holder.answeredAt, holder.setupAt].map(days)).toEqual([9, 1, 60]);
  });
});
