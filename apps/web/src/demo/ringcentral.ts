// Section 89 in the live demo: Settings › RingCentral with fictional MCs' own accounts, the checks on.
// Counts only; nothing names a person. Test connection answers the stored test and changes nothing.
import type { RcCheck, RcCompare, RcCompareAccount, RcCompareRow, RcConnection, RcConnections, RcLine, RcReadNow, RcReadOne } from '../features/ringcentral/types.ts';
import { accountsRegister } from './admin.ts';
import { itDetail, leaveDetail, removalDetail } from './it.ts';
import { at, byId, fullName, MCS, midday, PEOPLE, uid, type Person } from './world.ts';

/** Northwind's connection: most of the demo's people have their numbers there. */
const NORTHWIND_RC = uid(89, 5);
/** Section 89: five MCs' own accounts: two read every hour, one connected whose reads fail, one whose JWT RingCentral refused, one not tested yet (its MC is only here, as the rules sheet names it). No secret or JWT is ever in the demo. */
const DEMO_CONNECTIONS = (): RcConnection[] => {
  const mc = (index: number) => ({ id: MCS[index].id, name: MCS[index].name, mcNumber: MCS[index].number, accountsOnly: false });
  return [{ id: NORTHWIND_RC, mc: mc(0), version: 1, state: 'CONNECTED', clientId: 'nW2fL6-demo-client', jwtExpiresAt: at(91), credentialsAddedAt: at(-25), credentialsAddedBy: 'Morgan Ellis', onlyTestUsers: 0, checksOn: true, lastReadAt: at(0, -0.1), lastGoodReadAt: at(0, -0.1), lastFailureCode: null, lastReadUsers: 58, lastReadNumbers: 60, emptiesAt: at(30, -0.1), marks: 1,
    lastTestAt: at(0, -0.2), lastTest: { at: at(0, -0.2), passed: true, steps: [{ key: 'SIGN_IN', ok: true }, { key: 'ACCOUNT', ok: true }, { key: 'READ_USERS', ok: true, count: 58 }, { key: 'READ_NUMBERS', ok: true, count: 54, companyCount: 6 }, { key: 'FIELDS', ok: true }, { key: 'ROLE', ok: true, extension: '990' }] },
    testPassedAt: at(0, -0.2), refusedAt: null, refusedCode: null, createdAt: at(-25) },
  { id: uid(89, 1), mc: mc(1), version: 1, state: 'CONNECTED', clientId: 'rT8kQ2-demo-client', jwtExpiresAt: at(10), credentialsAddedAt: at(-20), credentialsAddedBy: 'Morgan Ellis', onlyTestUsers: 0, checksOn: true, lastReadAt: at(0, -0.1), lastGoodReadAt: at(0, -0.1), lastFailureCode: null, lastReadUsers: 23, lastReadNumbers: 23, emptiesAt: at(30, -0.1), marks: 0,
    lastTestAt: at(-1), lastTest: { at: at(-1), passed: true, steps: [{ key: 'SIGN_IN', ok: true }, { key: 'ACCOUNT', ok: true }, { key: 'READ_USERS', ok: true, count: 23 }, { key: 'READ_NUMBERS', ok: true, count: 21, companyCount: 2 }, { key: 'FIELDS', ok: true }, { key: 'ROLE', ok: false, code: 'MORE_THAN_READ', warning: true, extension: '990' }] },
    testPassedAt: at(-1), refusedAt: null, refusedCode: null, createdAt: at(-20) },
  { id: uid(89, 2), mc: mc(2), version: 1, state: 'REFUSED', clientId: 'mW4pZ9-demo-client', jwtExpiresAt: at(-2), credentialsAddedAt: at(-92), credentialsAddedBy: 'Morgan Ellis', onlyTestUsers: 0, checksOn: true, lastReadAt: at(-2), lastGoodReadAt: at(-2, -0.8), lastFailureCode: 'RC_TOKEN_400', lastReadUsers: 17, lastReadNumbers: 16, emptiesAt: at(28), marks: 0,
    lastTestAt: at(-2), lastTest: { at: at(-2), passed: false, steps: [{ key: 'SIGN_IN', ok: false, code: 'RC_TOKEN_400' }] }, testPassedAt: at(-92), refusedAt: at(-2), refusedCode: 'RC_TOKEN_400', createdAt: at(-92) },
  { id: uid(89, 3), mc: { id: uid(89, 13), name: 'Ridgeline Freight', mcNumber: '700505', accountsOnly: false }, version: 1, state: 'NOT_TESTED', clientId: 'hB6vN1-demo-client', jwtExpiresAt: at(88), credentialsAddedAt: at(0, -1), credentialsAddedBy: 'Morgan Ellis', onlyTestUsers: 0, checksOn: false, lastReadAt: null, lastGoodReadAt: null, lastFailureCode: null, lastReadUsers: null, lastReadNumbers: null, emptiesAt: null, marks: 0,
    lastTestAt: null, lastTest: null, testPassedAt: null, refusedAt: null, refusedCode: null, createdAt: at(0, -1) },
  { id: uid(89, 4), mc: { id: uid(89, 15), name: 'Pinecrest Hauling', mcNumber: '700707', accountsOnly: false }, version: 2, state: 'CONNECTED', clientId: 'kD3sX7-demo-client', jwtExpiresAt: at(120), credentialsAddedAt: at(-30), credentialsAddedBy: 'Morgan Ellis', onlyTestUsers: 0, checksOn: true, lastReadAt: at(0, -0.1), lastGoodReadAt: at(-1), lastFailureCode: 'RC_403', lastReadUsers: 12, lastReadNumbers: 11, emptiesAt: at(29), marks: 0,
    lastTestAt: at(-30), lastTest: { at: at(-30), passed: true, steps: [{ key: 'SIGN_IN', ok: true }, { key: 'ACCOUNT', ok: true }, { key: 'READ_USERS', ok: true, count: 12 }, { key: 'READ_NUMBERS', ok: true, count: 11, companyCount: 1 }, { key: 'FIELDS', ok: true }, { key: 'ROLE', ok: true }] },
    testPassedAt: at(-30), refusedAt: null, refusedCode: null, createdAt: at(-30) }];
};
export const rcConnections = (): RcConnections => ({ encryptionReady: true, needsTestUsers: false, connections: DEMO_CONNECTIONS(), mcs: [{ id: uid(89, 14), name: 'Lakeside Carriers', mcNumber: '700606', accountsOnly: false }] });
export const rcConnection = (id: string) => DEMO_CONNECTIONS().find(one => one.id === id) ?? null;
export const rcRead = (id: string): RcReadNow => { const one = rcConnection(id); if (one?.lastFailureCode) return { read: false, failureCode: one.lastFailureCode, readAt: one.lastGoodReadAt ?? null, users: one.lastReadUsers ?? null, numbers: one.lastReadNumbers ?? null }; return { read: true, readAt: at(0), users: one?.lastReadUsers ?? 0, numbers: one?.lastReadNumbers ?? 0 }; };

/**
 * Slice 2: what RingCentral says on each demo checklist, worked out from its own RingCentral step so they agree, except one
 * removal whose step is Completed while its user is still enabled (the red line and its alert).
 */
export function rcCheck(kind: string, id: string): RcCheck | null {
  const setup = kind === 'setup' ? itDetail(id) : null, removal = kind === 'removal' ? removalDetail(id) : null, leave = kind === 'leave' ? leaveDetail(id) : null;
  const detail = setup ?? removal ?? leave;
  if (!detail) return null;
  const status = detail.tasks.find(task => task.key === 'RINGCENTRAL')?.status;
  const number = setup ? setup.request.assignedRingCentralPhoneNumber ?? null : (removal ?? leave)!.request.profile.ringCentralNumber;
  const email = setup ? setup.request.companyEmail ?? null : (removal ?? leave)!.request.profile.companyEmail;
  // Whose account (slice 2a): Bluebird's own by its Google domain, Cedar Line's refused; any other company's isn't connected.
  const bluebird = !!email?.endsWith('@bluebird.example.test');
  const base = { on: true, refused: false, byHand: false, mcName: MCS[bluebird ? 1 : 0].name, reachable: true, waiting: false, checkedAt: at(0, -0.1), number };
  if (!status || (!number && !email)) return { ...base, checkedAt: null, lines: {} };
  if (email?.endsWith('@cedar.example.test')) return { ...base, byHand: true, why: 'REFUSED', mcName: MCS[2].name, refused: true, refusedAt: at(-2), refusedCode: 'RC_TOKEN_400', checkedAt: null, lines: {} };
  if (email && !bluebird && !email.endsWith('@northwind.example.test')) return { ...base, byHand: true, why: 'NO_ACCOUNT', mcName: null, checkedAt: null, lines: {} };
  const closed = !!detail.request.completedAt, extension = setup?.request.ringCentralExtension ?? removal?.request.profile.ringCentralExtension ?? (bluebird ? '118' : '214');
  const line = (state: RcLine['state'], expected: RcLine['expected'], judged = true): RcCheck => ({ ...base, lines: { RINGCENTRAL: { state, expected, extension: state === 'NOT_FOUND' ? null : extension,
    verdict: closed || !judged || expected === null ? 'INFO' : state === expected ? 'MATCHES' : status === 'COMPLETED' ? 'DIFFERS' : 'INFO' } } });
  if (setup) return number ? line('ENABLED', 'ENABLED') : { ...line('ENABLED', 'ENABLED', false), lines: { RINGCENTRAL: { ...line('ENABLED', 'ENABLED', false).lines.RINGCENTRAL!, byEmail: true,
    // Slice 3: Use these fills in the step's dialog.
    ...(closed ? {} : { fill: { number: bluebird ? '2025550152' : '2025550142', extension, others: [] } }) } } };
  if (removal) return line(closed ? 'DISABLED' : 'ENABLED', 'DISABLED');
  return line('ENABLED', null);
}

/** Each account compared (section 89 slice 2b): the connected MCs' whose checks are on. */
const compared = (): RcCompareAccount[] => DEMO_CONNECTIONS().filter(one => one.checksOn).map(one => ({ key: one.id, mcName: one.mc.name, paused: one.state === 'REFUSED' ? 'REFUSED' : null, refusedCode: one.refusedCode ?? null, refusedAt: one.refusedAt ?? null, lastReadAt: one.lastReadAt ?? null, lastGoodReadAt: one.lastGoodReadAt ?? null,
    failureCode: one.state === 'REFUSED' ? null : one.lastFailureCode ?? null, users: one.lastReadUsers ?? null, numbers: one.lastReadNumbers ?? null, onlyTestUsers: 0 }));
/** Read all now: Cedar Line is skipped, Pinecrest fails, the others are read. */
export const rcReadAll = (): { reads: RcReadOne[] } => ({ reads: compared().map(({ key, mcName, paused, refusedCode, failureCode }) => ({ account: key, mcName, read: !paused && !failureCode, ...(paused ? { paused, refusedCode } : failureCode ? { failureCode } : {}) })) });
/** Slice 3: Compared with RingCentral. The register's numbers match, except the open removal's; then one row of each other difference; then (section 89) the same in Bluebird's own account, and one number two accounts hold. */
export function rcCompare(role: string): RcCompare {
  const removal = removalDetail(uid(19, 15))!, leaver = byId(uid(5, 4))!;
  const digits = (value: string) => value.replace(/\D/g, '').replace(/^1(?=\d{10}$)/, '');
  const row = (kind: RcCompareRow['kind'], number: string, over: Partial<RcCompareRow> = {}): RcCompareRow => ({ kind, key: number, number, extension: null, here: null, rc: null, extensionHas: null, reason: null, companyLine: false, usedBy: [], seen: '0'.repeat(64), known: null, account: NORTHWIND_RC, ...over });
  const here = (person: { id: string; name: string }, over: Partial<NonNullable<RcCompareRow['here']>> = {}) => ({ memberId: person.id, name: person.name, status: 'ACTIVE', leftOn: null, removalId: null, setupId: null, ...over });
  // People with a page in the demo, so administrators' links open: someone who left, and the ones the register's own examples don't use.
  const register = accountsRegister().accounts.filter(account => account.kind === 'NUMBER'), named = (person: Person) => ({ id: person.id, name: fullName(person) });
  const goneOn = midday(-40).slice(0, 10), gone = named(PEOPLE.find(person => person.status === 'LEFT')!), others = PEOPLE.filter(person => person.status === 'ACTIVE' && ![1, 2, 3, 4, 5, 7].some(n => person.id === uid(5, n))).map(named);
  const rc = (extension: string, name: string, state: 'ENABLED' | 'DISABLED' = 'ENABLED') => ({ state, extension, name, email: `${name.toLowerCase().replace(' ', '.')}@northwind.example.test` });
  // Bluebird's own account: one of each kind, in its own user names, and a number still in Northwind's too.
  const blue = uid(89, 1), at2 = (index: number) => here(others[index % others.length]), rcAt = (extension: string, name: string, state: 'ENABLED' | 'DISABLED' = 'ENABLED') => ({ ...rc(extension, name, state), email: `${name.toLowerCase().replace(' ', '.')}@bluebird.example.test` });
  const mine = (kind: RcCompareRow['kind'], number: string, over: Partial<RcCompareRow>) => row(kind, number, { account: blue, ...over }), moving = at2(14);
  const ofBluebird: RcCompareRow[] = [
    mine('LEFT_ENABLED', '2025550171', { extension: '119', here: here(gone, { status: 'LEFT', leftOn: goneOn }), rc: rcAt('119', gone.name) }),
    mine('NOT_IN_RC', '2025550153', { extension: '121', here: at2(7) }), mine('EXT_DIFFERS', '2025550154', { extension: '122', here: at2(8), rc: rcAt('172', at2(8).name) }),
    mine('ON_OTHER_USER', '2025550155', { extension: '123', here: at2(9), rc: rcAt('124', 'Avery Pike') }), mine('DISABLED_WORKING', '2025550156', { extension: '125', here: at2(10), rc: rcAt('125', at2(10).name, 'DISABLED') }),
    mine('NOT_RECORDED', '2025550157', { here: at2(11), rc: rcAt('126', at2(11).name) }), mine('NOBODY_HERE', '2025550158', { rc: { state: 'ENABLED', extension: '100', name: 'Bluebird front desk', email: null } }),
    mine('MATCHING', '2025550160', { extension: '127', here: at2(12), rc: rcAt('127', at2(12).name) }),
    row('TWO_ACCOUNTS', '2025550161', { extension: '130', here: moving, rc: rc('260', moving.name), sides: [{ account: NORTHWIND_RC, rc: rc('260', moving.name) }, { account: blue, rc: rcAt('130', moving.name) }] }),
    // Cedar Line's last good read, before its JWT was refused.
    row('MATCHING', '2025550162', { account: uid(89, 2), extension: '310', here: at2(13), rc: { ...rc('310', at2(13).name), email: 'dispatch@cedar.example.test' } })];
  const leaverKey = digits(leaver.ringCentral ?? '2025550177');
  const rows: RcCompareRow[] = [
    row('LEFT_ENABLED', leaverKey, { extension: '231', here: here(named(leaver), { status: 'LEFT', leftOn: midday(-3).slice(0, 10), removalId: removal.request.id }), rc: rc('231', fullName(leaver)) }),
    // Section 99: the number recorded for them is gone, and their own user is still on.
    row('LEFT_ENABLED', '2025550173', { key: '62000000241', ownUser: true, here: here(gone, { status: 'LEFT', leftOn: goneOn }), rc: rc('241', gone.name) }),
    // Finished removal, still enabled: IT disables the user in the Admin Portal.
    row('LEFT_ENABLED', '2025550170', { extension: '236', here: here(gone, { status: 'LEFT', leftOn: goneOn }), rc: rc('236', gone.name) }),
    row('NOT_IN_RC', '2025550163', { extension: '218', here: here(others[0]), extensionHas: '2025550136' }),
    row('EXT_DIFFERS', '2025550128', { extension: '207', here: here(others[1]), rc: rc('270', others[1].name) }),
    row('ON_OTHER_USER', '2025550159', { extension: '222', here: here(others[2]), rc: rc('224', 'Morgan Ash') }),
    row('DISABLED_WORKING', '2025550181', { extension: '233', here: here(others[3]), rc: rc('233', others[3].name, 'DISABLED') }),
    row('NOT_RECORDED', '2025550185', { here: here(others[4]), rc: rc('238', others[4].name) }),
    row('NOBODY_HERE', '2025550190', { rc: { state: 'ENABLED', extension: '901', name: 'Front desk', email: null } }),
    row('NOBODY_HERE', '2025550191', { rc: { state: 'ENABLED', extension: '905', name: 'Conference room', email: null }, known: { note: 'The meeting room phone, kept for calls with brokers.', by: 'Morgan Ellis', at: at(-12) } }),
    row('NOT_CHECKED', '2025550150', { here: here(others[5]), reason: 'OTHER_COMPANY', mcName: 'Lakeside Carriers', account: null }),
    row('NOT_CHECKED', '2025550151', { here: here(others[6 % others.length]), reason: 'NO_EMAIL', account: null }),
    ...ofBluebird,
    ...register.filter(account => account.aside).map((account, index) => row('MATCHING', digits(account.value), { extension: String(204 + index), here: here({ id: account.holders[0].memberId, name: account.holders[0].name }), rc: rc(String(204 + index), account.holders[0].name), aside: 'REPLACED', known: index ? { note: 'Two brokers still call it.', by: 'Taylor Brooks', at: at(-4) } : null })),
    ...register.filter(account => account.state === 'IN_USE' && !account.aside).map((account, index) => row('MATCHING', digits(account.value), { extension: String(240 + index),
      here: here({ id: account.holders[0].memberId, name: account.holders[0].name }), rc: rc(String(240 + index), account.holders[0].name) }))];
  return { on: true, canChange: true, canOpenMember: role === 'SYSTEM_ADMIN', rows: rows.sort((a, b) => Number(!!b.aside) - Number(!!a.aside)), accounts: compared(), checksOff: [] };
}
