// Section 71 part 2 in the live demo: what a fictional Google Workspace (northwind.example.test) says. Worked out from each
// demo checklist's own tasks, so a step's line agrees with its status; one open setup shows a step that doesn't match Google.
import type { GoogleCheck, GoogleCompare, GoogleConnection, GoogleConnections, GoogleLine, GoogleOtherCheck, GoogleSettings } from '../features/google/types.ts';
import { accountRequest, itDetail, leaveDetail, removalDetail } from './it.ts';
import { accountsRegister } from './admin.ts';
import { at, BLUEBIRD, CEDAR, NORTHWIND, staffName, STAFF, uid } from './world.ts';

const DOMAIN = 'northwind.example.test';
/** Section 75: Bluebird's own Google account, connected with checks and actions on. */
const BLUEBIRD_DOMAIN = 'bluebird.example.test';
const line = (status: string | undefined, state: GoogleLine['state'], expected: GoogleLine['expected']): GoogleLine | undefined =>
  status === undefined ? undefined : { state, expected, verdict: expected === null ? 'INFO' : state === expected ? 'MATCHES' : status === 'COMPLETED' ? 'DIFFERS' : 'INFO' };

export function googleCheck(kind: string, id: string): GoogleCheck | null {
  if (kind === 'account') return requestCheck(id);
  const check = mainCheck(kind, id), removal = kind === 'removal' ? removalDetail(id) : null;
  // Section 88: each email at another company from its own Google: Bluebird's is connected; the others aren't.
  const others: GoogleOtherCheck[] = (removal?.otherEmails ?? []).map(item => item.done?.by === 'GOOGLE'
    // Slice 2: archived two days ago, and still in that company's Dispatch group.
    ? { accountId: item.id, mcName: CEDAR.name, main: false, why: 'KEY_REFUSED', reachable: true, checkedAt: at(0, -0.1), alias: false, orgUnitPath: '/Leavers', line: { state: 'ARCHIVED', expected: 'ARCHIVED', verdict: 'MATCHES' }, member: true }
    : item.email.endsWith(`@${BLUEBIRD_DOMAIN}`)
    ? { accountId: item.id, mcName: BLUEBIRD.name, main: false, why: null, reachable: true, checkedAt: at(0, -0.1), alias: false, orgUnitPath: '/Dispatch', line: { state: 'ACTIVE', expected: null, verdict: 'INFO' }, action: 'ARCHIVE', member: true, groupAlso: { group: `dispatch@${BLUEBIRD_DOMAIN}` } }
    : { accountId: item.id, mcName: null, main: false, why: 'NOT_CONNECTED', reachable: true, checkedAt: null, alias: false, orgUnitPath: null, line: null });
  return check && others.length ? { ...check, others } : check;
}
/** Section 88 slice 2: the one email an account request closes, Bluebird's with its button; Cedar's Google isn't read. */
function requestCheck(id: string): GoogleCheck | null {
  const detail = accountRequest(id), email = detail?.request.profile.close.find(item => item.label === 'Company email')?.value ?? null;
  if (!detail) return null;
  const base = { on: true, domain: BLUEBIRD_DOMAIN, email, reachable: true, checkedAt: at(0, -0.1), member: null, user: null, lines: {} };
  if (!email?.endsWith(`@${BLUEBIRD_DOMAIN}`)) return { ...base, otherDomain: true };
  return { ...base, otherDomain: false, account: { connectionId: uid(75, 1), mcName: BLUEBIRD.name }, user: { primaryEmail: email, orgUnitPath: '/Dispatch', lastLoginDay: at(-2).slice(0, 10), state: 'ACTIVE' },
    lines: { CLOSE_EMAIL: line(detail.tasks.find(task => task.key === 'CLOSE_EMAIL')?.status, 'ACTIVE', 'SUSPENDED') }, actions: { close: { email, action: 'SUSPEND' } } };
}
function mainCheck(kind: string, id: string): GoogleCheck | null {
  const base = { on: true, domain: DOMAIN, reachable: true, checkedAt: at(0, -0.1), member: null };
  const detail = kind === 'setup' ? itDetail(id) : kind === 'removal' ? removalDetail(id) : kind === 'leave' ? leaveDetail(id) : null;
  if (!detail) return null;
  const email = kind === 'setup' ? (detail.request as { companyEmail?: string | null }).companyEmail ?? null : (detail.request as { profile: { companyEmail: string | null } }).profile.companyEmail;
  const status = (key: string) => detail.tasks.find(task => task.key === key)?.status;
  if (!email) return { ...base, email: null, otherDomain: false, user: null, lines: {} };
  // Section 75, slice 3: an email at Bluebird's domain is read from Bluebird's own Google, which doesn't have it yet: Create there.
  if (email.endsWith(`@${BLUEBIRD_DOMAIN}`) && kind === 'setup') return { ...base, domain: BLUEBIRD_DOMAIN, email, otherDomain: false, user: null, account: { connectionId: uid(75, 1), mcName: BLUEBIRD.name },
    lines: { GOOGLE_WORKSPACE: line(status('GOOGLE_WORKSPACE'), 'NOT_FOUND', 'ACTIVE') },
    actions: status('GOOGLE_WORKSPACE') === 'COMPLETED' ? {} : { create: { email, givenName: String((detail.request as { profile: { preferredAmericanFirstName?: string | null } }).profile.preferredAmericanFirstName ?? ''),
      familyName: String((detail.request as { profile: { preferredAmericanLastName?: string | null } }).profile.preferredAmericanLastName ?? ''), unit: '/Support' } } };
  if (!email.endsWith(`@${DOMAIN}`)) return { ...base, email, otherDomain: true, user: null, lines: {} };
  const workspace = status('GOOGLE_WORKSPACE'), group = status('DISPATCH_GROUP');
  if (kind === 'setup') {
    const state = workspace === 'COMPLETED' ? 'ACTIVE' as const : 'NOT_FOUND' as const;
    // This open setup's Dispatch group step was marked Completed, but Google doesn't have them in the group yet.
    const notAdded = id === uid(14, 6);
    return { ...base, email, otherDomain: false, member: state === 'ACTIVE' ? group === 'COMPLETED' && !notAdded : null,
      user: state === 'ACTIVE' ? { primaryEmail: email, orgUnitPath: '/Dispatch', lastLoginDay: null, state } : null,
      lines: { GOOGLE_WORKSPACE: line(workspace, state, 'ACTIVE'), ...(state === 'ACTIVE' ? { DISPATCH_GROUP: line(group, group === 'COMPLETED' && !notAdded ? 'MEMBER' : 'NOT_MEMBER', 'MEMBER') } : {}) },
      // Part 3: a setup whose account isn't in Google yet offers Create in Google. Section 83: an active one not in the
      // Dispatch group, with its step open, offers Add to the Dispatch group.
      actions: state === 'NOT_FOUND' ? { create: { email, givenName: String((detail.request as { profile: { preferredAmericanFirstName?: string | null } }).profile.preferredAmericanFirstName ?? ''),
        familyName: String((detail.request as { profile: { preferredAmericanLastName?: string | null } }).profile.preferredAmericanLastName ?? ''), unit: '/Dispatch' } }
        : group !== undefined && group !== 'COMPLETED' ? { group: { email, group: `dispatch@${DOMAIN}`, action: 'ADD' as const } } : {} };
  }
  if (kind === 'removal') {
    const state = workspace === 'COMPLETED' ? 'SUSPENDED' as const : 'ACTIVE' as const;
    return { ...base, email, otherDomain: false, member: group === 'COMPLETED' ? false : true,
      user: { primaryEmail: email, orgUnitPath: state === 'ACTIVE' ? '/Dispatch' : '/Leavers', lastLoginDay: at(-3).slice(0, 10), state },
      lines: { GOOGLE_WORKSPACE: line(workspace, state, 'SUSPENDED'), DISPATCH_GROUP: line(group, group === 'COMPLETED' ? 'NOT_MEMBER' : 'MEMBER', 'NOT_MEMBER') },
      // Part 3: an account still active offers what the manager chose, once the removal is due (as the API does).
      // Section 83: a member with the group step open, once the removal is due, offers Remove (and the tick in Archive or Suspend).
      actions: (detail.request as { scheduled?: boolean }).scheduled ? (state === 'ACTIVE' ? { waiting: 'SCHEDULED' as const } : {}) : {
        ...(state !== 'ACTIVE' ? {} : (detail.request as { emailAction?: string }).emailAction === 'DELETE' ? { delete: { email, manager: staffName('manager'), moveTo: null } }
          : { close: { email, action: (detail.request as { emailAction?: string }).emailAction === 'ARCHIVE' ? 'ARCHIVE' as const : 'SUSPEND' as const } }),
        ...(group !== undefined && group !== 'COMPLETED' ? { group: { email, group: `dispatch@${DOMAIN}`, action: 'REMOVE' as const }, groupAlso: { group: `dispatch@${DOMAIN}` } } : {}) } };
  }
  // The demo leave chose an auto-reply, so the account stays active (it needs mail for the auto-reply).
  return { ...base, email, otherDomain: false, user: { primaryEmail: email, orgUnitPath: '/Dispatch', lastLoginDay: at(-6).slice(0, 10), state: 'ACTIVE' },
    lines: { GOOGLE_WORKSPACE: line(workspace, 'ACTIVE', 'ACTIVE') } };
}

export function googleCompare(): GoogleCompare {
  const register = accountsRegister();
  const rows: GoogleCompare['rows'] = [];
  for (const account of register.accounts.filter(entry => entry.kind === 'EMAIL')) {
    const holder = account.holders[0];
    const here = holder ? { memberId: holder.memberId, name: holder.name, status: holder.status, removalId: null, setupId: null } : null;
    const google = { state: 'ACTIVE' as const, orgUnitPath: '/Dispatch', lastLoginDay: at(-1).slice(0, 10), member: true, twoStepOn: true, lastLoginAt: at(-1) };
    // Section 99: closed on their page, and still on under a new name; and what Cedar's last good read says, before its key was refused.
    if (account.value === 'owen.price@bluebird.example.test') rows.push({ account: uid(75, 1), kind: 'LEFT_ACTIVE', email: account.value, here, google: { ...google, lastLoginDay: at(-3).slice(0, 10), lastLoginAt: at(-3), member: null, main: 'owen.p@bluebird.example.test' }, known: null });
    else if (account.value.endsWith('@cedar.example.test') && account.state === 'LEFT_OPEN') rows.push({ account: uid(75, 2), kind: 'LEFT_ACTIVE', email: account.value, here, google: { ...google, lastLoginDay: at(-3).slice(0, 10), lastLoginAt: at(-3), member: null }, known: null });
    else if (account.value.endsWith('@bluebird.example.test')) rows.push({ account: uid(75, 1), kind: 'MATCHING', email: account.value, here, google: { ...google, member: null }, known: null });
    else if (account.aside) rows.push(account.aside.why === 'TURNED_OFF' ? { kind: 'LEFT_ACTIVE', email: account.value, here, google, known: null, aside: 'TURNED_OFF' } : { kind: 'MATCHING', email: account.value, here, google: { ...google, state: 'SUSPENDED', member: false }, known: null });
    else if (!account.value.endsWith(`@${DOMAIN}`)) rows.push({ account: 'other', kind: 'OTHER_DOMAIN', email: account.value, here, google: null, known: null });
    else if (account.state === 'LEFT_OPEN') rows.push({ kind: 'LEFT_ACTIVE', email: account.value, here, google: { ...google, lastLoginDay: at(-9).slice(0, 10), lastLoginAt: at(-9) }, known: account.value.startsWith('owen.desk@') ? { note: 'Kept until the end of next month for a vendor.', by: 'Morgan Ellis', at: at(-6) } : null });
    else if (account.state === 'MAILBOX') rows.push({ kind: 'MATCHING', email: account.value, here: null, google, known: null });
    else rows.push({ kind: 'MATCHING', email: account.value, here, google, known: null });
  }
  rows.push({ kind: 'NOT_IN_GOOGLE', email: `jamie.foxx@${DOMAIN}`, here: { name: 'Jamie Fox', status: 'ACTIVE' }, google: { state: 'NOT_FOUND', orgUnitPath: null, lastLoginDay: null, member: null }, known: null },
    { kind: 'HELD_SUSPENDED', email: `casey.ward@${DOMAIN}`, here: { name: 'Casey Ward', status: 'ACTIVE' }, google: { state: 'SUSPENDED', orgUnitPath: '/Dispatch', lastLoginDay: at(-2).slice(0, 10), member: true, twoStepOn: false, lastLoginAt: at(-2) }, known: null },
    // Section 83 slice 2: Add on Not in Dispatch group, Remove on In group, shouldn't be (a Safety Manager in the group).
    { kind: 'GROUP_MISSING', email: `dana.reed@${DOMAIN}`, here: { name: 'Dana Reed', status: 'ACTIVE' }, google: { state: 'ACTIVE', orgUnitPath: '/Dispatch', lastLoginDay: at(-1).slice(0, 10), member: false }, known: null, group: 'ADD' },
    { kind: 'GROUP_EXTRA', email: `${STAFF.safetyManager.firstName.toLowerCase()}.${STAFF.safetyManager.lastName.toLowerCase()}@${DOMAIN}`, here: { userId: STAFF.safetyManager.id, name: `${STAFF.safetyManager.firstName} ${STAFF.safetyManager.lastName}`, status: 'SAFETY_STAFF' },
      google: { state: 'ACTIVE', orgUnitPath: '/', lastLoginDay: at(-1).slice(0, 10), member: true }, known: null, group: 'REMOVE' },
    { kind: 'NOBODY_HERE', email: `old.temp@${DOMAIN}`, here: null, google: { state: 'SUSPENDED', orgUnitPath: '/', lastLoginDay: '2025-03-04', member: false }, known: null },
    { kind: 'GROUP_EXTRA', email: `printer@${DOMAIN}`, here: null, google: { state: 'ACTIVE', orgUnitPath: '/', lastLoginDay: null, member: true },
      known: { note: 'The office printer sends scans to the group.', by: 'Morgan Ellis', at: at(-20) } });

  // Section 99, slice 5: someone who worked in the office, whose sign-in here is off and whose account isn't.
  rows.push({ kind: 'NOBODY_HERE', email: `robin.cole@${DOMAIN}`, here: { userId: uid(32, 9), name: 'Robin Cole', status: 'INACTIVE' }, google: { state: 'ACTIVE', orgUnitPath: '/', lastLoginDay: at(-12).slice(0, 10), member: false }, known: null });
  // Section 99: Google refused Cedar's key, so its last good read shows, with why.
  rows.push({ account: uid(75, 2), kind: 'NOBODY_HERE', email: 'front.desk@cedar.example.test', here: null, google: { state: 'ACTIVE', orgUnitPath: '/', lastLoginDay: at(-4).slice(0, 10), member: null }, known: null });
  for (const row of rows) row.account ??= 'main';
  const countsOf = (list: typeof rows) => { const differs = list.filter(row => row.kind !== 'MATCHING' && row.kind !== 'OTHER_DOMAIN');
    return { needsLook: differs.filter(row => !row.known).length, known: differs.filter(row => row.known).length, matching: list.filter(row => row.kind === 'MATCHING').length, otherDomain: list.filter(row => row.kind === 'OTHER_DOMAIN').length }; };
  const accounts = [{ key: 'main', connectionId: null, mcName: null, domain: DOMAIN, lastReadAt: at(0, -0.4), lastGoodReadAt: at(0, -0.4), failureCode: null, users: 64, readMs: 2100, groupFailureCode: null, hasGroup: true, dispatchGroup: `dispatch@${DOMAIN}` },
    { key: uid(75, 1), connectionId: uid(75, 1), mcName: BLUEBIRD.name, domain: 'bluebird.example.test', lastReadAt: at(0, -0.3), lastGoodReadAt: at(0, -0.3), failureCode: null, users: 18, readMs: 900, groupFailureCode: null, hasGroup: true, dispatchGroup: 'dispatch@bluebird.example.test' },
    { key: uid(75, 2), connectionId: uid(75, 2), mcName: CEDAR.name, domain: 'cedar.example.test', paused: 'NEEDS_KEY', lastReadAt: at(-2), lastGoodReadAt: at(-2, -1), failureCode: 'TOKEN_HTTP_400', users: 9, readMs: 700, groupFailureCode: null, hasGroup: false, dispatchGroup: null }]
    .map(account => ({ ...account, counts: countsOf(rows.filter(row => row.account === account.key)) }));
  const differs = rows.filter(row => row.kind !== 'MATCHING' && row.kind !== 'OTHER_DOMAIN');
  return { accounts, notChecked: [{ connectionId: uid(75, 2), mcName: CEDAR.name, domain: 'cedar.example.test', reason: 'NEEDS_KEY' }], on: true, domain: DOMAIN, lastReadAt: at(0, -0.4), lastGoodReadAt: at(0, -0.4), failureCode: null, users: 64, readMs: 2100, hasGroup: true, dispatchGroup: `dispatch@${DOMAIN}`, rows,
    counts: { needsLook: differs.filter(row => !row.known).length, known: differs.filter(row => row.known).length, matching: rows.filter(row => row.kind === 'MATCHING').length,
      otherDomain: rows.filter(row => row.kind === 'OTHER_DOMAIN').length } };
}

export const googleSettings = (): GoogleSettings => ({ version: 2, checksOn: true, dispatchGroup: `dispatch@${DOMAIN}`, connected: true, domain: DOMAIN,
  serviceAccount: 'ugem-workspace@ugem-integration.iam.gserviceaccount.example.test', lastReadAt: at(0, -0.4), lastGoodReadAt: at(0, -0.4), lastFailureCode: null,
  lastReadUsers: 64, lastReadMs: 2100, users: 64, lastTestAt: at(-1), lastTest: { at: at(-1), steps: [{ key: 'SIGN_IN', ok: true }, { key: 'READ_USERS', ok: true, count: 64 }, { key: 'READ_GROUP', ok: true, count: 23 }, { key: 'MANAGE_GROUP', ok: true }] },
  updatedAt: at(-1), updatedBy: 'Morgan Ellis',
  // Section 71 part 1: Sign in with Google is set up and on; two people linked it.
  signIn: { on: true, configured: true, redirectUris: ['http://localhost:3100/login/google'], linked: 2 },
  // Part 3: actions on, both settings confirmed.
  actions: { on: true, licensesConfirmedAt: at(-2), licensesConfirmedBy: 'Morgan Ellis', forwardingOffConfirmedAt: at(-2), forwardingOffConfirmedBy: 'Morgan Ellis',
    // Section 83: the last test found the service account a Manager of the Dispatch group.
    groupManagePassedAt: at(-1) } });
/** Account security's Sign in with Google card: offered, and linked for administrators (to show both states). */
export const googleStatus = (role: string | undefined) => ({ available: true, linked: role === 'SYSTEM_ADMIN' ? { email: 'morgan.ellis@example.test', emailDiffers: false, linkedAt: at(-30), lastSignInAt: at(0, -2) } : null });

// Section 75 in the live demo: two other MCs' own Google accounts, one connected and one whose key Google refused.
// Fictional domains and service accounts; no key is ever in the demo (the API never sends one).
const PARTS_OFF = { checks: false, actions: false, signIn: false };
const DEMO_CONNECTIONS = (): GoogleConnection[] => [
  { id: uid(75, 1), domain: 'bluebird.example.test', mc: { id: BLUEBIRD.id, name: BLUEBIRD.name, mcNumber: BLUEBIRD.number, accountsOnly: false }, state: 'CONNECTED', version: 3,
    serviceAccount: 'ugem-checks@bluebird-ws.iam.gserviceaccount.example.test', keyId: '…4f2a91', keyAddedAt: at(-2), keyAddedBy: `${STAFF.admin.firstName} ${STAFF.admin.lastName}`, replaceBy: at(88),
    signInClient: { clientId: '7741-demo.apps.googleusercontent.example.test', secretStored: true }, parts: { checks: true, actions: true, signIn: true },
    lastTestAt: at(-2, 0.1), lastTest: { at: at(-2, 0.1), steps: [{ key: 'SIGN_IN', ok: true }, { key: 'READ_USERS', ok: true, count: 18, inUnits: 12 }, { key: 'CHANGE_ROLE', ok: true },
      // Section 83 slice 2: its Dispatch group is read and the service account is a Manager of it.
      { key: 'READ_GROUP', ok: true, count: 6 }, { key: 'MANAGE_GROUP', ok: true }] },
    keyRefusedAt: null, keyRefusedCode: null, createdAt: at(-2), removedAt: null,
    // Slice 2: its checks are on, read every hour, with its own Dispatch group.
    checks: { dispatchGroup: 'dispatch@bluebird.example.test', lastReadAt: at(0, -0.3), lastGoodReadAt: at(0, -0.3), failureCode: null, users: 18, groupFailureCode: null },
    // Slice 3: its actions are on: the change role passed the test and both Admin console ticks are given.
    actions: { changeRolePassedAt: at(-2, 0.1), licensesConfirmedAt: at(-2, 0.2), licensesConfirmedBy: `${STAFF.admin.firstName} ${STAFF.admin.lastName}`, forwardingOffConfirmedAt: at(-2, 0.2), forwardingOffConfirmedBy: `${STAFF.admin.firstName} ${STAFF.admin.lastName}`,
      groupManagePassedAt: at(-2, 0.1) },
    // Slice 4: Sign in with Google is on for bluebird.example.test, with its own sign-in client; two staff linked it.
    signIn: { linked: 2 } },
  { id: uid(75, 2), domain: 'cedar.example.test', mc: { id: CEDAR.id, name: CEDAR.name, mcNumber: CEDAR.number, accountsOnly: false }, state: 'NEEDS_KEY', version: 2,
    serviceAccount: 'ugem-checks@cedar-ws.iam.gserviceaccount.example.test', keyId: '…b77c02', keyAddedAt: at(-92), keyAddedBy: `${STAFF.admin.firstName} ${STAFF.admin.lastName}`, replaceBy: at(-2),
    signInClient: null, parts: { ...PARTS_OFF, checks: true }, lastTestAt: at(0, -0.2), lastTest: { at: at(0, -0.2), steps: [{ key: 'SIGN_IN', ok: false, code: 'TOKEN_HTTP_400' }] },
    keyRefusedAt: at(0, -0.2), keyRefusedCode: 'TOKEN_HTTP_400', createdAt: at(-92), removedAt: null,
    // Its checks stay switched on, paused until a new key passes the test.
    checks: { dispatchGroup: null, lastReadAt: at(0, -0.2), lastGoodReadAt: at(-1), failureCode: 'TOKEN_HTTP_400', users: 9, groupFailureCode: null },
    actions: { changeRolePassedAt: null, licensesConfirmedAt: null, licensesConfirmedBy: null, forwardingOffConfirmedAt: null, forwardingOffConfirmedBy: null }, signIn: { linked: 0 } },
];
export const googleConnections = (): GoogleConnections => ({ encryptionReady: true, mainDomain: DOMAIN, redirectUris: ['http://localhost:3100/login/google'],
  main: { connected: true, domain: DOMAIN, serviceAccount: googleSettings().serviceAccount, parts: { checks: true, actions: true, signIn: true }, lastReadAt: at(0, -0.1) },
  connections: DEMO_CONNECTIONS(), mcs: [{ id: NORTHWIND.id, name: NORTHWIND.name, mcNumber: NORTHWIND.number, accountsOnly: false }] });
export const googleConnection = (id: string) => DEMO_CONNECTIONS().find(connection => connection.id === id) ?? null;
