// IT answers (phase 3): IT tasks (setups, removals, leave, account and seat requests) for the people in world.ts.
import type { ItDetail, ItQueue, ItRequest, ItTask, ItTasks, LeaveDetail, OtherEmail, OtherNumber, RemovalCompanyAccount, RemovalDetail, RemovalFollowUp, TaskOutcome, TaskStatus } from '@/features/it/types';
import type { AccountRequestDetail } from '@/features/it/accounts';
import type { HelpPossible, HelpSettings, HelpTicket, NeedsYou } from '@/lib/api-schemas';
import type { SeatRequestDetail } from '@/features/it/seat-request';
import { seatPool } from './admin.ts';
import { LOAD_BOARD_ACCOUNTS } from './dispatch.ts';
import { at, byId, day, fullName, midday, placeOf, STAFF, staffName, TEAMS, uid, type Person } from './world.ts';

const IT = staffName('it');
const SETUP_TASKS: [string, string, string, boolean?][] = [
  ['GOOGLE_WORKSPACE', 'Google Workspace', 'Create the Workspace account using the American display name and record the company email.'],
  ['DISPATCH_GROUP', 'Dispatch group membership', 'Confirm membership in the approved Dispatch group.'],
  ['RINGCENTRAL', 'RingCentral', 'Confirm setup and record the actual assigned RingCentral phone number separately.'],
  ['SMS', 'SMS', 'Confirm approved RingCentral SMS capability and settings.'],
  ['CALL_RECORDING', 'Call recording', 'Confirm the company-approved RingCentral recording configuration.'],
  ['BUSINESS_SOFTWARE', 'Approved business software', 'Confirm only the business software authorized for this dispatcher. List the software in notes; never store credentials.'],
  ['EQUIPMENT', 'Equipment', 'Confirm the headset and laptop are ready, or mark Not needed when the dispatcher uses their own.', true],
];
const REMOVAL_TASKS: [string, string, string, boolean?][] = [
  ['GOOGLE_WORKSPACE', 'Google Workspace', 'Archive, suspend or delete the account as the manager chose, and sign it out everywhere. Record what you did.'],
  ['DISPATCH_GROUP', 'Dispatch group membership', 'Remove them from the Dispatch group.'],
  ['RINGCENTRAL', 'RingCentral', 'Disable the user and turn off SMS and call recording. Don’t delete it: the number stays with the disabled user.'],
  ['BUSINESS_SOFTWARE', 'Business software', 'Remove their access to every business app they had, including the load board seats below. List the apps in notes; never store credentials.'],
  ['SHARED_PASSWORDS', 'Shared passwords', 'Change any shared password they knew, such as carrier portal logins.'],
  ['EQUIPMENT', 'Equipment', 'Record the laptop and headset as returned, or Not needed when they used their own.', true],
];
const tasks = (id: string, list: [string, string, string, boolean?][], statuses: TaskOutcome[]): (ItTask)[] =>
  list.map(([key, label, description, optional], index) => ({ id: `${id}-${key}`, key, label, description, optional: !!optional, status: statuses[index] ?? 'PENDING',
    notes: statuses[index] === 'BLOCKED' ? 'Waiting for the laptop to arrive from the supplier.' : '', updatedAt: at(-1, index) }));
const statusOf = (list: { status: TaskOutcome }[]): TaskStatus => list.every(task => task.status === 'COMPLETED' || task.status === 'NOT_NEEDED') ? 'COMPLETED'
  : list.some(task => task.status === 'BLOCKED') ? 'BLOCKED' : list.some(task => task.status !== 'PENDING') ? 'IN_PROGRESS' : 'PENDING';
const profile = (item: Person) => { const { mc, team } = placeOf(item), lead = team?.leadId ? byId(team.leadId) : undefined;
  return { legalFirstName: item.legalFirstName ?? item.firstName, legalLastName: item.legalLastName ?? item.lastName, preferredAmericanFirstName: item.firstName, preferredAmericanLastName: item.lastName, proposedDisplayName: fullName(item),
    personalPhoneNumber: item.personalPhone, workPhoneNumber: null, personalEmail: item.personalEmail, mcName: mc?.name ?? '', teamLead: lead ? fullName(lead) : 'Independent', jobTitle: item.jobTitle?.name ?? '' }; };

/** The setups: Nina's under way (one task blocked), Riley's and Kai's support setups not started (Kai's email at Bluebird's own Google), and two finished. */
const SETUPS = [
  // Section 83: Nina's Dispatch group step is still open, so it offers Add to the Dispatch group.
  { id: uid(14, 6), person: uid(5, 6), statuses: ['COMPLETED', 'IN_PROGRESS', 'IN_PROGRESS', 'PENDING', 'PENDING', 'PENDING', 'BLOCKED'] as TaskOutcome[], purpose: 'DISPATCHER' as const, created: -3 },
  { id: uid(14, 10), person: uid(5, 10), statuses: ['PENDING'] as TaskOutcome[], purpose: 'SUPPORT' as const, created: -1, only: ['GOOGLE_WORKSPACE'] },
  // Section 75, slice 3: a support whose email is at Bluebird's own Google account (connected, actions on): Create offered there.
  // Section 89, slice 2a: with a RingCentral number too, found in Bluebird's own RingCentral by that email.
  { id: uid(14, 16), person: uid(5, 16), statuses: ['PENDING', 'PENDING'] as TaskOutcome[], purpose: 'SUPPORT' as const, created: -1, only: ['GOOGLE_WORKSPACE', 'RINGCENTRAL'], email: 'kai.morales@bluebird.example.test' },
  { id: uid(14, 1), person: uid(5, 9), statuses: ['COMPLETED', 'COMPLETED', 'COMPLETED', 'COMPLETED', 'COMPLETED', 'COMPLETED', 'NOT_NEEDED'] as TaskOutcome[], purpose: 'DISPATCHER' as const, created: -200 },
  { id: uid(14, 2), person: uid(5, 14), statuses: ['COMPLETED', 'COMPLETED', 'COMPLETED', 'COMPLETED', 'COMPLETED', 'COMPLETED', 'COMPLETED'] as TaskOutcome[], purpose: 'DISPATCHER' as const, created: -350 },
];
function setupRequest(setup: typeof SETUPS[number]): { request: ItRequest; list: ItTask[] } {
  const item = byId(setup.person)!, list = tasks(setup.id, SETUP_TASKS.filter(([key]) => !setup.only || setup.only.includes(key)), setup.statuses), status = statusOf(list), done = status === 'COMPLETED';
  return { list, request: { id: setup.id, applicationId: setup.purpose === 'DISPATCHER' ? item.applicationId ?? null : null, purpose: setup.purpose, profile: { ...profile(item), assists: setup.purpose === 'SUPPORT' ? 'Support for Sam Rivera' : null },
    version: 4, status, assignedRingCentralPhoneNumber: done ? item.ringCentral ?? null : null, companyEmail: 'email' in setup ? setup.email ?? null : done || setup.statuses[0] === 'COMPLETED' ? item.companyEmail ?? `${item.firstName.toLowerCase()}.${item.lastName.toLowerCase()}@northwind.example.test` : null,
    ringCentralExtension: done ? item.extension ?? null : null, profilePhoto: true, workPhoneVerifiedAt: null, completedAt: done ? at(setup.created + 3) : null, cancelledAt: null, updatedAt: at(done ? setup.created + 3 : -1),
    note: setup.purpose === 'SUPPORT' ? setup.only?.includes('RINGCENTRAL') ? 'A company email and a RingCentral number.' : 'A company email only, for load board sign-ins.' : null, requestedByName: setup.purpose === 'SUPPORT' ? staffName('manager') : null } };
}
// Section 84: load board seats in the Business software step. Nina's setup holds three (one shared, one older sign-in); a
// removal due today has one to record, one shared (nothing to do) and one recorded; the scheduled one waits for the last day.
const SEAT_DAT = uid(8, 1), SEAT_TS = uid(8, 2);
const setupSeats = (setupId: string): ItDetail['seats'] => setupId !== uid(14, 6) ? [] : [
  { id: uid(22, 1), accountId: SEAT_DAT, account: 'Northwind DAT', provider: 'DAT', placeholder: false, mc: 'Northwind Freight', signInEmail: 'nina.okafor@northwind.example.test', status: 'ACTIVE', sharedWith: [] },
  { id: uid(22, 2), accountId: SEAT_TS, account: 'Northwind Truckstop', provider: 'TRUCKSTOP', placeholder: false, mc: 'Northwind Freight', signInEmail: 'loads.harbor@example.test', status: 'ACTIVE', sharedWith: ['Avery Chen'] },
  { id: uid(22, 3), accountId: uid(8, 9), account: 'DAT account not recorded', provider: 'DAT', placeholder: true, mc: null, signInEmail: 'nokafor.dat@example.test', status: 'ACTIVE', sharedWith: [] }];
function removalSeats(removalId: string, done: boolean): Pick<RemovalDetail, 'seats' | 'seatsLeft'> {
  const byIt = { byName: IT, at: at(0, -1) };
  if (removalId === uid(19, 15)) return { seatsLeft: 1, seats: [
    { id: uid(22, 11), account: 'Northwind DAT', provider: 'DAT', mc: 'Northwind Freight', placeholder: false, signInEmail: 'priya.shah@northwind.example.test', status: 'ACTIVE', sharedWith: [], record: 'ENDED', done: null, pool: seatPool(SEAT_DAT, 'priya.shah@northwind.example.test') ?? undefined },
    { id: uid(22, 12), account: 'Northwind Truckstop', provider: 'TRUCKSTOP', mc: 'Northwind Freight', placeholder: false, signInEmail: 'loads.harbor@example.test', status: 'ACTIVE', sharedWith: ['Avery Chen'], record: 'NONE', done: null },
    { id: uid(22, 13), account: 'DAT account not recorded', provider: 'DAT', mc: null, placeholder: true, signInEmail: 'pshah.dat@example.test', status: 'ENDED', sharedWith: [], record: 'ENDED', done: byIt }] };
  if (removalId === uid(19, 5)) return { seatsLeft: 1, seats: [{ id: uid(22, 21), account: 'Bluebird DAT', provider: 'DAT', mc: 'Bluebird Logistics', placeholder: false, signInEmail: 'marcus.bell@example.test', status: 'ACTIVE', sharedWith: [], record: 'ENDED', done: null, pool: seatPool(uid(8, 3), 'marcus.bell@example.test') ?? undefined }] };
  if (removalId === uid(19, 12)) return { seatsLeft: 0, seats: [{ id: uid(22, 31), account: 'Northwind DAT', provider: 'DAT', mc: null, placeholder: null, signInEmail: 'owen.price@example.test', status: 'ENDED', sharedWith: [], record: 'ENDED', done: done ? { byName: staffName('it'), at: midday(-39) } : null }] };
  return { seatsLeft: 0, seats: [] };
}
export function itDetail(id: string): ItDetail | null {
  const setup = SETUPS.find(entry => entry.id === id);
  if (!setup) return null;
  const { request, list } = setupRequest(setup);
  return { drafts: true, request, tasks: list.map(task => ({ ...task, guide: checkedGuide('SETUP', task.key) })), seats: setupSeats(id), memberId: setup.person, activity: [{ id: `${id}-a1`, event: 'IT_REQUEST_CREATED', createdAt: at(setup.created), metadata: {} },
    ...list.filter(task => task.status !== 'PENDING').map((task, index) => ({ id: `${id}-a${index + 2}`, event: 'TASK_UPDATED', createdAt: task.updatedAt, metadata: { key: task.key, previousStatus: 'PENDING', newStatus: task.status } }))].reverse() };
}
/** GET it/onboarding?status= (the dashboard's IT row): setups by status. */
export function itQueue(status: string): ItQueue {
  const items = SETUPS.map(setupRequest).filter(entry => !status || entry.request.status === status).map(entry => entry.request);
  return { items: items.slice(0, 5), total: items.length, page: 1, pageCount: 1, pageSize: 5 };
}

export const REMOVALS = [
  { id: uid(19, 5), person: uid(5, 5), due: 9, statuses: ['IN_PROGRESS'] as TaskOutcome[], scheduled: true },
  { id: uid(19, 12), person: uid(5, 12), due: -40, statuses: ['COMPLETED', 'COMPLETED', 'COMPLETED', 'COMPLETED', 'COMPLETED', 'NOT_NEEDED'] as TaskOutcome[], scheduled: false },
  // Section 71 part B: someone who left and came back; the forwarding rule from their removal is due at once ("They're back").
  { id: uid(19, 9), person: uid(5, 9), due: -12, statuses: ['COMPLETED', 'COMPLETED', 'COMPLETED', 'COMPLETED', 'COMPLETED', 'NOT_NEEDED'] as TaskOutcome[], scheduled: false, returned: true },
  // Section 71 part B: a Delete still to do, so the Google step offers Delete (the Drive files go with the account: no Data Transfer).
  // Section 83: its Dispatch group step is open too, so it offers Remove from the Dispatch group.
  // Section 85: its RingCentral step is marked Completed while RingCentral says the user is still enabled.
  { id: uid(19, 15), person: uid(5, 4), due: 0, statuses: ['PENDING', 'PENDING', 'COMPLETED', 'PENDING', 'PENDING', 'PENDING'] as TaskOutcome[], scheduled: false, deleting: true },
  // Section 88: a leaver with three emails at other companies (one with a Google button, one by hand, one kept for someone
  // staying), and one whose emails are all at other companies.
  { id: uid(19, 20), person: uid(5, 14), due: 0, statuses: ['PENDING', 'COMPLETED', 'IN_PROGRESS', 'COMPLETED', 'COMPLETED', 'PENDING'] as TaskOutcome[], scheduled: false },
  { id: uid(19, 21), person: uid(5, 13), due: 0, statuses: ['PENDING', 'NOT_NEEDED', 'NOT_NEEDED', 'PENDING', 'PENDING', 'PENDING'] as TaskOutcome[], scheduled: false },
];
const account = (n: number, company: string, companyEmail: string, more: Partial<RemovalCompanyAccount> = {}): RemovalCompanyAccount => ({ id: uid(88, n), company, nameUsed: null, companyEmail, ringCentralNumber: null, ringCentralExtension: null, status: 'ACTIVE', keptFor: [], ...more });
const OTHER_ACCOUNTS: Record<string, RemovalCompanyAccount[]> = {
  [uid(19, 20)]: [account(1, 'Bluebird Logistics', 'eric.banks@bluebird.example.test', { nameUsed: 'Eric Banks', ringCentralNumber: '+12025550163', ringCentralExtension: '14' }), account(2, 'Harbor Line', 'ethan.brooks@harborline.example.test', { ringCentralNumber: '+12025550188', ringCentralExtension: '12' }), account(3, 'Ridgeline Freight', 'loads@ridgeline.example.test', { ringCentralNumber: '+12025550119' })],
  [uid(19, 21)]: [account(4, 'Bluebird Logistics', 'tessa.grant@bluebird.example.test'), account(5, 'Cedar Line Carriers', 'tessa.grant@cedar.example.test')],
};
/** Section 95: their numbers at other companies: one recorded, one to record, one handed over. */
function otherNumbersOf(id: string): Pick<RemovalDetail, 'otherNumbers' | 'numbersLeft'> {
  const numbers: OtherNumber[] = (OTHER_ACCOUNTS[id] ?? []).flatMap(item => item.ringCentralNumber ? [{ id: item.id, company: item.company, nameUsed: item.nameUsed, number: item.ringCentralNumber, extension: item.ringCentralExtension, kept: item.id === uid(88, 3), usedBy: [], before: false,
    ...(item.id === uid(88, 1) ? { off: ['USER', 'SMS', 'INBOUND_RECORDING', 'OUTBOUND_RECORDING'] as const satisfies OtherNumber['off'], done: { byName: IT, at: at(0, -1) } } : { off: [], done: null }) }] : []);
  return { otherNumbers: numbers, numbersLeft: { main: numbers.length > 0, others: numbers.filter(item => !item.kept && item.off.length < 4).map(item => item.id) } };
}
function otherEmailsOf(id: string): Pick<RemovalDetail, 'otherEmails' | 'emailsLeft' | 'emailAsked'> {
  const emails: OtherEmail[] = (OTHER_ACCOUNTS[id] ?? []).map(item => ({ id: item.id, company: item.company, nameUsed: item.nameUsed, email: item.companyEmail!, ownSeats: [], mayClose: item.id !== uid(88, 3), partly: null,
    // Slice 2: archived in Google, but Google refused to take them out of that company's Dispatch group.
    ...(item.id === uid(88, 5) ? { done: { did: 'ARCHIVED' as const, by: 'GOOGLE' as const, byName: IT, at: at(-1) }, groupLeft: { group: 'dispatch@cedar.example.test', unconfirmed: false, at: at(-1) } } : { done: null }),
    keepers: item.id === uid(88, 3) ? [{ id: uid(5, 2), name: 'Jordan Lee', why: 'SEAT', seats: ['Northwind Truckstop'] }] : [] }));
  return { otherEmails: emails, emailsLeft: { count: 0, main: null, others: [] }, emailAsked: true };
}
/** What is still to record, as the API counts it. */
export function withEmailsLeft(detail: RemovalDetail): RemovalDetail {
  const others = (detail.otherEmails ?? []).filter(item => !item.done).map(item => item.company), main = detail.request.completedAt || detail.request.emailDone ? null : detail.request.profile.companyEmail;
  return { ...detail, emailsLeft: { count: others.length + (main ? 1 : 0), main, others } };
}
export function removalDetail(id: string): RemovalDetail | null {
  const removal = REMOVALS.find(entry => entry.id === id);
  if (!removal) return null;
  // Section 68 part 2: the step dialogs offer the drafts (the demo answers with fixed words).
  const item = byId(removal.person)!, { mc, team } = placeOf(item), list = tasks(id, REMOVAL_TASKS, removal.statuses), done = statusOf(list) === 'COMPLETED';
  const deleting = 'deleting' in removal;
  // Delete works only on the main company domain, and section 88's example shows the main email's button too, so both use it.
  const companyEmail = deleting || id === uid(19, 20) ? `${item.firstName.toLowerCase()}.${item.lastName.toLowerCase()}@northwind.example.test` : item.companyEmail ?? null;
  return withEmailsLeft({ drafts: true, photos: { profile: true, id: true }, ...removalSeats(id, done), ...otherEmailsOf(id), ...otherNumbersOf(id),
    request: { id, memberId: item.id, version: 3, status: removal.scheduled ? 'PENDING' : statusOf(list), scheduled: removal.scheduled, removeNowAt: null, cancelledAt: null, dueOn: day(removal.due), dueDay: day(removal.due), emailAfter: deleting || OTHER_ACCOUNTS[id] ? 'SUSPEND' : 'FORWARD',
      forwardToName: staffName(done ? (item.managerKey ?? 'manager') : 'manager2'), managerName: staffName(item.managerKey ?? 'manager'), recordedByName: staffName(item.managerKey ?? 'manager'), leftAt: item.left !== undefined ? midday(item.left) : null, note: null,
      numberOutcome: done ? 'KEPT' : null, completedAt: done ? midday(removal.due + 1) : null, emailAction: deleting ? 'DELETE' : 'ARCHIVE', emailDone: done ? 'ARCHIVED' : null, ringCentralOff: done ? ['USER', 'SMS', 'INBOUND_RECORDING', 'OUTBOUND_RECORDING'] : id === uid(19, 20) ? ['USER', 'SMS'] : [],
      // Section 95: one of their numbers at other companies goes to someone staying; the main one is closed.
      handedOver: { email: false, number: false, elsewhere: id === uid(19, 20) ? [uid(88, 3)] : [] },
      profile: { displayName: fullName(item), position: item.position, companyEmail, ringCentralNumber: item.ringCentral ?? null, ringCentralExtension: item.extension ?? null, mcName: mc?.name ?? null, teamName: team?.name ?? null, setUpAt: midday(item.joined + 3), companyAccounts: OTHER_ACCOUNTS[id] ?? [],
        ...(id === uid(19, 20) ? { shared: { uses: [], usedBy: [{ kind: 'RINGCENTRAL' as const, value: '+12025550119', users: ['Jordan Lee'] }], handOverToId: uid(5, 2), handOverTo: 'Jordan Lee' } } : {}) } },
    tasks: list.map(task => ({ ...task, guide: checkedGuide('REMOVAL', task.key, task.key === 'GOOGLE_WORKSPACE' ? (deleting ? 'DELETE' : 'ARCHIVE') : '') })), activity: [{ id: `${id}-a1`, event: 'REMOVAL_REQUEST_CREATED', createdAt: at(-5), metadata: {} },
      // Section 84: the older DAT sign-in recorded as ended (the timeline names the account, never the sign-in).
      ...(id === uid(19, 15) ? [{ id: `${id}-a2`, event: 'SEAT_RECORDED', createdAt: at(0, -1), metadata: { seatId: uid(22, 13), provider: 'DAT', account: 'DAT account not recorded' } }] : []),
      ...(id === uid(19, 20) ? [{ id: `${id}-a3`, event: 'OTHER_NUMBER_OFF', createdAt: at(0, -1), byName: IT, metadata: { key: 'RINGCENTRAL', accountId: uid(88, 1), company: 'Bluebird Logistics', ringCentralOff: 'USER,SMS,INBOUND_RECORDING,OUTBOUND_RECORDING' } }] : [])],
    // Section 71 part B: a finished removal whose forwarding rule (30 days after the last day) is due.
    followUps: done && item.companyEmail ? [{ ...forwardingFollowUp(id, item.companyEmail, staffName(item.managerKey ?? 'manager'), day('returned' in removal ? 0 : removal.due + 30)), ...('returned' in removal ? { returnedAt: at(0, -2) } : {}) }] : [] });
}
// One id per removal and kind: the removal's last group with f0 and the kind in front (still a valid UUID).
const followUpId = (id: string, kind: number) => `${id.slice(0, -12)}f0${kind}${id.slice(-9)}`;
function forwardingFollowUp(id: string, email: string, forwardToName: string, dueOn: string): RemovalFollowUp {
  return { id: followUpId(id, 1), kind: 'REMOVE_FORWARDING', email, dueOn, due: true, returnedAt: null, handedOverAt: null, forwardToName, doneAt: null, doneByName: null, cancelledAt: null, version: 1 };
}

const LEAVE_ID = uid(20, 3), RESTORE_ID = uid(20, 7);
/** Back from a week away today: the open checklist, so the leave window has something to update. */
function restoreDetail(id: string): LeaveDetail {
  const item = byId(uid(5, 7))!, { mc, team } = placeOf(item);
  const list: ItTask[] = [['GOOGLE_WORKSPACE', 'Google Workspace', 'Remove the auto-reply.'], ['RINGCENTRAL', 'RingCentral', 'Stop forwarding their calls to the manager.']]
    .map(([key, label, description]) => ({ id: `${id}-${key}`, key, label, description, optional: false, status: 'PENDING', notes: '', updatedAt: at(0, -3) }));
  return { photos: { profile: true, id: true }, seats: [], tasks: list, activity: [{ id: `${id}-a1`, event: 'RESTORE_REQUEST_CREATED', createdAt: at(0, -3), metadata: {} }],
    request: { id, memberId: item.id, kind: 'RESTORE', version: 1, status: 'PENDING', scheduled: false, dueOn: day(0), completedAt: null, cancelledAt: null, managerName: staffName('manager'), suspended: { by: IT, at: at(-7) }, leaveEnded: null,
      profile: { displayName: fullName(item), position: 'DISPATCHER', companyEmail: item.companyEmail ?? null, ringCentralNumber: item.ringCentral ?? null, mcName: mc?.name ?? null, teamName: team?.name ?? null, firstDay: day(-7), backOn: day(0),
        emailWhileAway: 'AUTO_REPLY', callsWhileAway: 'FORWARD', forwardToName: staffName('manager'), datEmail: null, truckstopEmail: null } } };
}
export function leaveDetail(id: string): LeaveDetail | null {
  if (id === RESTORE_ID) return restoreDetail(id);
  if (id !== LEAVE_ID) return null;
  const item = byId(uid(5, 3))!, { mc, team } = placeOf(item);
  const list: ItTask[] = [['GOOGLE_WORKSPACE', 'Google Workspace', 'Turn on the auto-reply the manager chose; don’t suspend a shared email.'], ['RINGCENTRAL', 'RingCentral', 'Forward calls to the manager while they’re away.'],
    ['BUSINESS_SOFTWARE', 'Business software', 'Suspend their business app access while they’re away.']].map(([key, label, description]) => ({ id: `${id}-${key}`, key, label, description, optional: key === 'BUSINESS_SOFTWARE', status: 'COMPLETED', notes: '', updatedAt: at(-5) }));
  return { photos: { profile: true, id: true }, seats: [
    { id: uid(22, 41), account: 'Northwind DAT', provider: 'DAT', mc: 'Northwind Freight', placeholder: false, signInEmail: 'avery.chen@northwind.example.test', status: 'SUSPENDED', sharedWith: [] },
    { id: uid(22, 42), account: 'Northwind Truckstop', provider: 'TRUCKSTOP', mc: 'Northwind Freight', placeholder: false, signInEmail: 'loads.harbor@example.test', status: 'ACTIVE', sharedWith: [{ name: 'Priya Shah' }] }], tasks: list, activity: [{ id: `${id}-a1`, event: 'SUSPEND_REQUEST_CREATED', createdAt: at(-12), metadata: {} }],
    request: { id, memberId: item.id, kind: 'SUSPEND', version: 4, status: 'COMPLETED', scheduled: false, dueOn: day(-5), completedAt: at(-5), cancelledAt: null, managerName: staffName('manager'), suspended: { by: IT, at: at(-5) }, leaveEnded: null,
      profile: { displayName: fullName(item), position: 'DISPATCHER', companyEmail: item.companyEmail ?? null, ringCentralNumber: item.ringCentral ?? null, mcName: mc?.name ?? null, teamName: team?.name ?? null, firstDay: day(-5), backOn: day(16),
        emailWhileAway: 'AUTO_REPLY', callsWhileAway: 'FORWARD', forwardToName: staffName('manager'), datEmail: null, truckstopEmail: null } } };
}

const ACCOUNT_ID = uid(21, 1), ACCOUNT_GOOGLE_ID = uid(21, 2), ACCOUNT_DONE_ID = uid(21, 3);
export function accountRequest(id: string): AccountRequestDetail | null {
  // Section 88 slice 2: one whose email is at a company with its own Google connected, so it has the button.
  if (id === ACCOUNT_GOOGLE_ID) return { tasks: [['CLOSE_EMAIL', 'Close the email', 'Suspend the email at Bluebird Logistics as the manager chose.'], ['SHARED_PASSWORDS', 'Shared passwords', 'Change any shared password they knew at Bluebird Logistics.']].map(([key, label, description]) => ({ id: `${id}-${key}`, key, label, description, status: 'PENDING', notes: '', updatedAt: at(-1) })),
    activity: [{ id: `${id}-a1`, event: 'ACCOUNT_REQUEST_CREATED', createdAt: at(-1), metadata: {} }],
    request: { id, memberId: uid(5, 1), kind: 'CLOSE', version: 1, status: 'PENDING', note: null, emailAfter: 'SUSPEND', forwardToName: null, managerName: staffName('manager'), emailAction: 'SUSPEND', emailDone: null,
      newCompanyEmail: null, newRingCentralNumber: null, newRingCentralExtension: null, createdAt: at(-1), completedAt: null, cancelledAt: null,
      profile: { displayName: fullName(byId(uid(5, 1))!), fromMc: 'Bluebird Logistics', toMc: null, close: [{ label: 'Company email', value: 'sam.rivera@bluebird.example.test' }], keep: [], create: [] } } };
  // Section 95: finished, with the four things turned off in RingCentral recorded.
  if (id === ACCOUNT_DONE_ID) return { tasks: [{ id: `${id}-CLOSE_NUMBER`, key: 'CLOSE_NUMBER', label: 'Close the number', description: 'Disable the RingCentral user and turn off SMS and call recording. Don’t delete it: the number stays with the disabled user.', status: 'COMPLETED', notes: '', updatedAt: at(-1) }],
    activity: [{ id: `${id}-a1`, event: 'ACCOUNT_REQUEST_CREATED', createdAt: at(-2), metadata: {} }, { id: `${id}-a2`, event: 'TASK_UPDATED', createdAt: at(-1), metadata: { key: 'CLOSE_NUMBER', previousStatus: 'PENDING', newStatus: 'COMPLETED', ringCentralOff: 'USER,SMS,INBOUND_RECORDING,OUTBOUND_RECORDING' } }, { id: `${id}-a3`, event: 'IT_ACCOUNT_COMPLETED', createdAt: at(-1), metadata: {} }],
    request: { id, memberId: uid(5, 3), kind: 'CLOSE', version: 2, status: 'COMPLETED', note: null, emailAfter: 'SUSPEND', forwardToName: null, managerName: staffName('manager'), emailAction: 'SUSPEND', emailDone: null, ringCentralOff: ['USER', 'SMS', 'INBOUND_RECORDING', 'OUTBOUND_RECORDING'],
      newCompanyEmail: null, newRingCentralNumber: null, newRingCentralExtension: null, createdAt: at(-2), completedAt: at(-1), cancelledAt: null,
      profile: { displayName: fullName(byId(uid(5, 3))!), fromMc: 'Harbor Line', toMc: null, close: [{ label: 'RingCentral number', value: '+12025550163' }], keep: [], create: [] } } };
  if (id !== ACCOUNT_ID) return null;
  const item = byId(uid(5, 8))!;
  const list = [['CLOSE_EMAIL', 'Close the email', 'Archive the email at Cedar Line Carriers as the manager chose.', 'COMPLETED'], ['CLOSE_NUMBER', 'Close the number', 'Disable the RingCentral user and turn off SMS and call recording. Don’t delete it: the number stays with the disabled user.', 'BLOCKED'],
    ['SHARED_PASSWORDS', 'Shared passwords', 'Change any shared password they knew at Cedar Line Carriers.', 'PENDING']].map(([key, label, description, status]) => ({ id: `${id}-${key}`, key, label, description, status, notes: status === 'BLOCKED' ? 'RingCentral admin access for that MC is pending.' : '', updatedAt: at(-1) }));
  return { tasks: list, activity: [{ id: `${id}-a1`, event: 'ACCOUNT_REQUEST_CREATED', createdAt: at(-2), metadata: {} }, { id: `${id}-a2`, event: 'TASK_UPDATED', createdAt: at(-1), metadata: { key: 'CLOSE_NUMBER', previousStatus: 'PENDING', newStatus: 'BLOCKED', ringCentralOff: 'USER,SMS' } }],
    request: { id, memberId: item.id, kind: 'CLOSE', version: 3, status: 'BLOCKED', note: 'She doesn’t work for Cedar Line any more.', emailAfter: 'SUSPEND', forwardToName: null, managerName: staffName('manager'), emailAction: 'ARCHIVE', emailDone: 'ARCHIVED', ringCentralOff: ['USER', 'SMS'],
      newCompanyEmail: null, newRingCentralNumber: null, newRingCentralExtension: null, createdAt: at(-2), completedAt: null, cancelledAt: null,
      profile: { displayName: fullName(item), fromMc: 'Cedar Line Carriers', toMc: null, close: [{ label: 'Company email', value: 'hannah.kim@cedarline.example.test' }, { label: 'RingCentral number', value: '+12025550148' }], keep: [], create: [] } } };
}

const SEAT_ID = uid(22, 1);
/** Load board seat requests waiting for IT: section 48's Truckstop add, and one for each line of section 86. */
const SEAT_ASKS: { id: string; person: string; kind: 'ADD' | 'MOVE' | 'END'; mc: string; to?: string; from?: string; note?: string; signIn?: string; sharedWith?: string[] }[] = [
  { id: SEAT_ID, person: uid(5, 2), kind: 'ADD', mc: 'Northwind Freight', to: uid(8, 2), note: 'Needs Truckstop for the Midwest lanes.' },
  { id: uid(22, 41), person: uid(5, 3), kind: 'ADD', mc: 'Northwind Freight', to: uid(8, 5) },
  { id: uid(22, 42), person: uid(5, 9), kind: 'ADD', mc: 'Bluebird Logistics', to: uid(8, 3) },
  { id: uid(22, 43), person: uid(5, 4), kind: 'MOVE', mc: 'Northwind Freight', from: uid(8, 1), to: uid(8, 3) },
  { id: uid(22, 44), person: uid(5, 14), kind: 'END', mc: 'Cedar Line Carriers', from: uid(8, 4) },
  { id: uid(22, 45), person: uid(5, 7), kind: 'ADD', mc: 'Bluebird Logistics', to: uid(8, 6) },
  { id: uid(22, 46), person: uid(5, 2), kind: 'ADD', mc: 'Bluebird Logistics', to: uid(8, 3), signIn: 'diego.alvarez@bluebird.example.test', sharedWith: ['Diego Alvarez'] },
];
export function seatRequest(id: string, role = 'IT_SPECIALIST'): SeatRequestDetail | null {
  const ask = SEAT_ASKS.find(entry => entry.id === id);
  if (!ask) return null;
  const item = byId(ask.person)!, account = (key?: string) => LOAD_BOARD_ACCOUNTS.find(entry => entry.id === key), to = account(ask.to), from = account(ask.from), email = ask.signIn ?? item.companyEmail ?? item.personalEmail;
  return { sharedWith: ask.sharedWith ?? [], person: { id: item.id, name: fullName(item), position: item.position, supportType: item.supportType ?? 'SUPPORT', status: 'ACTIVE', mc: ask.mc },
    request: { id, memberId: item.id, kind: ask.kind, source: ask.note ? 'LEAD' : 'MANAGER', status: 'WAITING', signInEmail: to ? email : null, note: ask.note ?? null, decisionNote: null, version: 2, createdAt: at(-2), sentAt: at(-1), doneAt: null,
      accountId: to?.id ?? null, account: to?.name ?? null, provider: to?.provider ?? null, mc: to?.mc ?? null, accountsOnly: false, seatId: from ? uid(22, 60) : null, seatAccount: from?.name ?? null, seatProvider: from?.provider ?? null, seatSignIn: from ? email : null,
      askedByRole: ask.note ? 'TEAM_LEAD' : 'DISPATCHER_MANAGER', askedBy: ask.note ? 'Sam Rivera' : staffName('manager'), sentBy: staffName('manager'), doneBy: null },
    // Section 86: never for the GM, who only reads.
    ...(role === 'GENERAL_MANAGER' ? {} : { pools: { from: from ? seatPool(from.id, email) : null, to: to ? seatPool(to.id) : null } }) };
}

type Row = ItTasks['items'][number];
/** GET it/tasks: every kind together, filtered by view and search, with the counts for each view. */
export function itTasks(query: URLSearchParams): ItTasks {
  const setups: Row[] = SETUPS.map(setupRequest).map(({ request, list }) => ({ kind: 'SETUP', id: request.id, purpose: request.purpose ?? null, name: request.profile.proposedDisplayName, email: request.companyEmail, mc: request.profile.mcName || null,
    assists: request.profile.assists ?? null, status: request.status, done: list.filter(task => task.status === 'COMPLETED' || task.status === 'NOT_NEEDED').length, total: list.length, dueOn: null, scheduled: false, updatedAt: request.updatedAt,
    createdAt: at(-3), waitingDays: request.completedAt ? null : 3, completedAt: request.completedAt, memberId: SETUPS.find(entry => entry.id === request.id)!.person }));
  const removals: Row[] = REMOVALS.map(entry => removalDetail(entry.id)!).map(({ request, tasks: list }) => ({ kind: 'REMOVAL', id: request.id, name: request.profile.displayName, email: request.profile.companyEmail, mc: request.profile.mcName,
    status: request.status, done: list.filter(task => task.status === 'COMPLETED' || task.status === 'NOT_NEEDED').length, total: list.length, dueOn: request.dueOn, scheduled: request.scheduled, updatedAt: at(-1), completedAt: request.completedAt, memberId: request.memberId }));
  const leave = leaveDetail(LEAVE_ID)!, restore = leaveDetail(RESTORE_ID)!, account = accountRequest(ACCOUNT_ID)!;
  const signIns = TEAMS.filter(team => team.leadId).slice(0, 2).map((team, index): Row => { const lead = byId(team.leadId!)!; return { kind: 'SIGN_IN', id: uid(87, index + 1), signIn: index ? 'TURN_ON' : 'CREATE', name: fullName(lead), email: lead.companyEmail ?? null,
    mc: team.mc.name, team: team.name, status: index ? 'COMPLETED' : 'PENDING', done: index, total: 1, dueOn: null, scheduled: false, createdAt: at(-1), updatedAt: at(-1), completedAt: index ? at(-1) : null, memberId: lead.id }; });
  // Section 102: someone who no longer leads a team and also runs load recoveries, so IT is told before turning them off.
  signIns.push({ kind: 'SIGN_IN', id: uid(87, 3), signIn: 'TURN_OFF', purpose: 'RUNS_RECOVERIES', name: 'Harper Wells', email: 'harper.wells@example.test', mc: null, team: null, status: 'PENDING', done: 0, total: 1, dueOn: null, scheduled: false, createdAt: at(-1), updatedAt: at(-1), completedAt: null, memberId: null });
  const others: Row[] = [
    { kind: 'SUSPEND', id: LEAVE_ID, name: leave.request.profile.displayName, email: leave.request.profile.companyEmail, mc: leave.request.profile.mcName, status: 'COMPLETED', done: 3, total: 3, dueOn: leave.request.dueOn, scheduled: false, updatedAt: at(-5), completedAt: at(-5), memberId: leave.request.memberId },
    { kind: 'CLOSE_ACCOUNT', id: ACCOUNT_ID, name: account.request.profile.displayName, email: null, mc: 'Cedar Line Carriers', status: 'BLOCKED', done: 1, total: 3, dueOn: null, scheduled: false, updatedAt: at(-1), completedAt: null, memberId: account.request.memberId },
    { kind: 'CLOSE_ACCOUNT', id: ACCOUNT_GOOGLE_ID, name: accountRequest(ACCOUNT_GOOGLE_ID)!.request.profile.displayName, email: null, mc: 'Bluebird Logistics', status: 'PENDING', done: 0, total: 2, dueOn: null, scheduled: false, createdAt: at(-1), updatedAt: at(-1), completedAt: null, memberId: uid(5, 1) },
    { kind: 'CLOSE_ACCOUNT', id: ACCOUNT_DONE_ID, name: accountRequest(ACCOUNT_DONE_ID)!.request.profile.displayName, email: null, mc: 'Harbor Line', status: 'COMPLETED', done: 1, total: 1, dueOn: null, scheduled: false, createdAt: at(-2), updatedAt: at(-1), completedAt: at(-1), memberId: uid(5, 3) },
    // Section 69: a help request from a department group.
    { kind: 'HELP', id: HELP_ID, signIn: 'EMAIL', name: 'Jordan Lee', email: null, mc: null, status: 'PENDING', done: 0, total: 1, dueOn: null, scheduled: false, updatedAt: at(0, -1),
      createdAt: at(0, -1), completedAt: null, team: 'H-0012', assists: 'URGENT', purpose: 'DEPARTMENT', outcome: 'WAITING_IT', memberId: null,
      help: { source: 'GROUP', askedHow: null, closedHow: null, startedAt: null, summary: 'Почта не открывается с утра' } },
    // Section 73: one IT forwarded (waiting for them), and one added by hand and already fixed.
    { kind: 'HELP', id: HELP_FORWARD_ID, signIn: 'LOAD_BOARD', name: 'Casey Morgan', email: 'Casey Morgan · @casey_fictional', mc: null, status: 'IN_PROGRESS', done: 0, total: 1, dueOn: null, scheduled: false, updatedAt: at(0, -3),
      createdAt: at(0, -4), completedAt: null, team: 'H-0013', assists: null, purpose: 'PRIVATE', outcome: 'WAITING_THEM', memberId: null,
      help: { source: 'FORWARD', askedHow: null, closedHow: null, startedAt: null, summary: 'IT asked: Asked them to sign out on the other computer and try again.' } },
    { kind: 'HELP', id: HELP_MANUAL_ID, signIn: 'DEVICE', name: 'Taylor Brooks', email: null, mc: null, status: 'COMPLETED', done: 1, total: 1, dueOn: null, scheduled: false, updatedAt: at(-1),
      createdAt: at(-1), completedAt: at(-1), team: 'H-0014', assists: null, purpose: 'NONE', outcome: 'DONE', memberId: null,
      help: { source: 'MANUAL', askedHow: 'PERSON', closedHow: 'FIXED', startedAt: null, summary: 'Monitor stayed black after the weekend.' } },
    // Section 81 slice 6: sent from Co-driver for staff; no Telegram, so IT calls or emails.
    { kind: 'HELP', id: HELP_CODRIVER_ID, signIn: 'SIGN_IN', name: staffName('manager'), email: null, mc: null, status: 'PENDING', done: 0, total: 1, dueOn: null, scheduled: false, updatedAt: at(0, -2),
      createdAt: at(0, -2), completedAt: null, team: 'H-0031', assists: null, purpose: 'NONE', outcome: 'WAITING_IT', memberId: null,
      help: { source: 'CODRIVER', askedHow: null, closedHow: null, startedAt: null, summary: 'it asks for a code I don’t have' } },
    // More help requests closed this week, so the board's Done column passes its first 10 and shows Show N more.
    ...DONE_HELP.map(({ id, number, name, kind, words, closedHow, daysAgo }): Row => ({ kind: 'HELP', id, signIn: kind, name, email: null, mc: null, status: 'COMPLETED', done: 1, total: 1, dueOn: null, scheduled: false,
      updatedAt: at(-daysAgo), createdAt: at(-daysAgo, -2), completedAt: at(-daysAgo), team: number, assists: null, purpose: 'DEPARTMENT', outcome: 'DONE', memberId: null,
      help: { source: 'GROUP', askedHow: null, closedHow, startedAt: null, summary: words } })),
    // Team lead sign-ins: a step done from the list, with no page of its own. One waits, one was done this week.
    ...signIns,
    ...SEAT_ASKS.map(ask => ({ ask, seat: seatRequest(ask.id)! })).map(({ ask, seat }): Row => ({ kind: 'SEAT', id: ask.id, signIn: ask.kind, name: seat.person!.name, email: seat.request.signInEmail ?? seat.request.seatSignIn, mc: ask.mc, status: 'PENDING', done: 0, total: 1, dueOn: null, scheduled: false, updatedAt: at(-1), outcome: 'WAITING', completedAt: null, memberId: seat.request.memberId })),
    { kind: 'RESTORE', id: RESTORE_ID, name: restore.request.profile.displayName, email: restore.request.profile.companyEmail, mc: restore.request.profile.mcName, status: 'PENDING', done: 0, total: restore.tasks.length, dueOn: restore.request.dueOn, scheduled: false, updatedAt: at(0, -3), completedAt: null, memberId: restore.request.memberId },
  ];
  // Section 67: each open task's due day; the first open one is two days overdue so the badge and tile show.
  const firstOpen = [...setups, ...removals, ...others].find(row => !row.completedAt && !row.scheduled);
  const all = [...setups, ...removals, ...others].map((row, index) => row.completedAt || row.scheduled || row.outcome === 'WAITING_THEM' ? row
    : { ...row, dueDay: row === firstOpen ? day(-2) : day(index % 3), overdue: row === firstOpen, overdueDays: row === firstOpen ? 2 : null }), open = (row: Row) => !row.completedAt && !row.scheduled;
  const view = query.get('view') ?? 'open', search = (query.get('search') ?? '').trim().toLowerCase();
  const inView: Record<string, (row: Row) => boolean> = { open, setup: row => row.kind === 'SETUP' && !row.completedAt, removal: row => row.kind === 'REMOVAL' && !row.completedAt, scheduled: row => row.scheduled,
    signin: row => row.kind === 'SIGN_IN' && !row.completedAt, leave: row => (row.kind === 'SUSPEND' || row.kind === 'RESTORE') && !row.completedAt, accounts: row => (row.kind === 'CLOSE_ACCOUNT' || row.kind === 'MOVE_ACCOUNTS') && !row.completedAt,
    seats: row => row.kind === 'SEAT' && !row.completedAt, help: row => row.kind === 'HELP' && !row.completedAt,
    // Section 73: the board, as the API decides it: the Open tab, help requests waiting for the person, and the last 7 days finished.
    board: row => open(row) && (row.kind !== 'HELP' || row.status === 'PENDING') || (row.kind === 'HELP' && row.outcome === 'WAITING_THEM') || (!!row.completedAt && Date.parse(row.completedAt) > Date.now() - 7 * 86_400_000), finished: row => !!row.completedAt, all: () => true, overdue: row => !!row.overdue, today: row => !row.overdue && row.dueDay === day(0) };
  const column = (row: Row): Row['column'] => row.completedAt ? 'DONE' : row.kind === 'HELP' ? row.outcome === 'WAITING_THEM' ? 'WAITING' : 'TODO' : row.status === 'BLOCKED' ? 'WAITING' : row.status === 'IN_PROGRESS' ? 'IN_PROGRESS' : 'TODO';
  const items = all.filter(inView[view] ?? open).map(row => view === 'board' ? { ...row, column: column(row) } : row).filter(row => !search || [row.name ?? '', row.email ?? '', row.mc ?? ''].some(value => value.toLowerCase().includes(search)));
  return { items, total: items.length, page: 1, pageCount: 1, pageSize: 20,
    stats: { open: all.filter(open).length, setup: all.filter(inView.setup).length, removal: all.filter(inView.removal).length, scheduled: all.filter(inView.scheduled).length, nextScheduled: day(9), finished: all.filter(inView.finished).length, all: all.length,
      removalsDue: 0, setupsWaiting: all.filter(row => row.kind === 'SETUP' && row.status === 'PENDING').length, blocked: all.filter(row => row.status === 'BLOCKED').length, finishedThisMonth: 1, signIns: all.filter(inView.signin).length, leave: all.filter(inView.leave).length,
      accounts: all.filter(inView.accounts).length, seats: all.filter(inView.seats).length, help: all.filter(inView.help).length,
      overdue: all.filter(inView.overdue).length, dueToday: all.filter(row => row.dueDay === day(0)).length, oldestOverdue: day(-2) } };
}
/** The sidebar's IT count: open work, as the API counts it. */
export const openItWork = () => itTasks(new URLSearchParams({ view: 'open' })).stats.open;
/** Whose setup this is, for its profile photo. */
export const setupPerson = (id: string) => SETUPS.find(entry => entry.id === id)?.person;

/** GET it/tasks/needs-you (section 67): the open tasks with a day, most urgent first; messages for administrators. */
export function needsYou(role: string): NeedsYou {
  const rows = itTasks(new URLSearchParams({ view: 'open' })).items.filter(row => !row.completedAt).slice(0, 3);
  const tasks = rows.map((row, index) => ({ kind: row.kind, id: row.id, name: row.name ?? null, purpose: row.purpose ?? null, status: row.status,
    dueDay: day(index === 0 ? -2 : 0), overdue: index === 0, overdueDays: index === 0 ? 2 : null }));
  const followUps = REMOVALS.flatMap(entry => { const detail = removalDetail(entry.id)!; return (detail.followUps ?? []).filter(followUp => followUp.due !== false).map(followUp => ({ ...followUp, removalId: entry.id, name: detail.request.profile.displayName })); });
  return { tasks, messages: role === 'SYSTEM_ADMIN' ? [{ outbox: 'STAFF', failed: 1, stuck: 0 }, { outbox: 'APPLICANT', failed: 1, stuck: 0 }] : null, possible: { count: 2, urgent: 1, overdue: 1 }, followUps,
    // Section 75: Google refused Cedar Line's key (administrators).
    ...(role === 'SYSTEM_ADMIN' ? { googleKeys: [{ id: uid(75, 2), mcName: 'Cedar Line Carriers', domain: 'cedar.example.test', keyRefusedAt: at(0, -0.2), replaceBy: at(-2) }] } : {}),
    // Section 68 part 1: the home offers the morning plan.
    planOn: true };
}
/** Section 68 part 1: a fixed morning plan in Needs you's own keys, last row first, with made-up reasons (the demo doesn't ask Claude). */
export function morningPlan(role: string) {
  const needs = needsYou(role);
  const keys = [...needs.tasks.map(task => task.id), ...(needs.possible?.count ? ['possible'] : []), ...(needs.followUps ?? []).map(item => `fu-${item.id}`),
    ...(needs.messages ?? []).filter(box => box.failed || box.stuck).map(box => `out-${box.outbox}`), ...(needs.googleKeys ?? []).map(key => `gkey-${key.id}`)];
  const reasons = ['Overdue the longest: finish it before anything new.', 'An urgent one is past its hour: decide these next.', 'Due today; quick once the first two are done.', 'Can wait until the afternoon.'];
  return { plan: [...keys].reverse().map((key, i) => ({ key, reason: `Demo: ${reasons[Math.min(i, reasons.length - 1)]}` })), writtenAt: at(0), cost: 0.02,
    sent: ['Demo: today is a weekday, US Eastern. Order these rows for one person doing IT:', ...keys.map((key, i) => `${i + 1}. A row of Needs you · Person ${i + 1}`)].join('\n') };
}

// Section 69: one help request's page, with fictional words only.
export const HELP_ID = '00000000-0000-4000-8000-000000069001';
const HELP_FORWARD_ID = '00000000-0000-4000-8000-000000073001', HELP_MANUAL_ID = '00000000-0000-4000-8000-000000073002';
/** Section 81 slice 6: a request sent to IT from Co-driver for staff by a manager without Telegram linked. */
export const HELP_CODRIVER_ID = '00000000-0000-4000-8000-000000081601';
/** Help requests from department groups closed in the last 7 days (fictional words only); each opens H-0014's page with its own number and words. */
const DONE_HELP = ([
  ['Avery Quinn', 'EMAIL', 'Outlook asks for the password again and again', 'FIXED', 0.2], ['Jamie Park', 'RINGCENTRAL', 'No sound on calls since this morning', 'FIXED', 0.5],
  ['Drew Collins', 'LOAD_BOARD', 'Truckstop says the seat is in use', 'FIXED', 1.2], ['Robin Hayes', 'DEVICE', 'Laptop won’t charge', 'NOT_IT', 1.5],
  ['Skyler Reed', 'SIGN_IN', 'Locked out of the workspace', 'FIXED', 2.1], ['Morgan Ellis', 'OTHER', 'Printer on the second floor is offline', 'NOTHING', 2.6],
  ['Parker Lane', 'EMAIL', 'Shared mailbox disappeared', 'AUTO', 3.2], ['Reese Carter', 'RINGCENTRAL', 'Extension rings on the wrong phone', 'FIXED', 3.8],
  ['Quinn Foster', 'LOAD_BOARD', 'DAT search keeps loading', 'FIXED', 4.4], ['Emerson Gray', 'DEVICE', 'Second monitor flickers', 'MANAGER', 5.1],
  ['Rowan Blake', 'SIGN_IN', 'Two-step code never arrives', 'FIXED', 5.9],
] as const).map(([name, kind, words, closedHow, daysAgo], index) => ({ id: uid(73, 300 + index), number: `H-00${String(index + 1).padStart(2, '0')}`, name, kind, words, closedHow, daysAgo }));
/** Section 73: people IT can pick (GET it/help/people). */
export const helpPeople = (q: string) => ({ people: [{ type: 'MEMBER', id: '00000000-0000-4000-8000-000000073101', name: 'Casey Morgan', detail: 'Dispatcher · Northwind Freight' },
  { type: 'MEMBER', id: '00000000-0000-4000-8000-000000073102', name: 'Riley Santos', detail: 'Support · Northwind Freight' }, { type: 'USER', id: '00000000-0000-4000-8000-000000073103', name: 'Morgan Diaz', detail: 'Staff' }]
  .filter(person => q.trim().length >= 2 && person.name.toLowerCase().includes(q.trim().toLowerCase())) });
export function helpTicket(id: string): HelpTicket | null {
  if (id === HELP_FORWARD_ID) return { canWrite: true, ticket: { id, number: 'H-0013', status: 'WAITING_THEM', kind: 'LOAD_BOARD', suggestedKind: 'LOAD_BOARD', language: 'en', urgent: false, mentioned: false, sortedBy: null,
    chatKind: 'PRIVATE', groupPurpose: null, groupTitle: null, teamName: null, askerUsername: 'casey_fictional', askerName: 'Casey Morgan', matchedBy: 'USERNAME', staffName: null, staffRole: null, memberName: 'Casey Morgan',
    askerMemberId: '00000000-0000-4000-8000-000000073101', dueAt: null, waitingSince: at(0, -3), closedAt: null, closedHow: null, closedByName: null, linkedKind: 'SEAT', linkedId: SEAT_ASKS[0]!.id, version: 3, createdAt: at(0, -4), privateChat: true,
    source: 'FORWARD', quiet: true, forwardedByName: 'Kai Morgan', forwardedByRole: 'IT_SPECIALIST', flaggedByName: null, askedHow: null, askedAt: at(0, -5), startedAt: null, addedFixed: false,
    confirmedByName: null, confirmedAt: null, canRemember: true, remembered: false, hiddenAccount: false, memberPosition: 'DISPATCHER', memberSupportType: 'SUPPORT' },
    messages: [{ id: '00000000-0000-4000-8000-000000073201', author: 'ASKER', text: 'DAT keeps logging me out', hidden: null, delivery: null, createdAt: at(0, -4), byName: null,
        files: [{ id: '00000000-0000-4000-8000-000000073291', contentType: 'image/jpeg', fileName: null }] },
      { id: '00000000-0000-4000-8000-000000073202', author: 'NOTE', text: 'Asked them to sign out on the other computer and try again.', hidden: null, delivery: null, direct: true, createdAt: at(0, -3), byName: 'Kai Morgan', files: [] }] };
  const done = DONE_HELP.find(entry => entry.id === id);
  if (done) { const page = helpTicket(HELP_MANUAL_ID)!;
    return { ...page, ticket: { ...page.ticket, id, number: done.number, kind: done.kind, suggestedKind: done.kind, askerName: done.name, closedAt: at(-done.daysAgo), closedHow: done.closedHow, createdAt: at(-done.daysAgo, -2), askedAt: at(-done.daysAgo, -2),
      source: 'GROUP', chatKind: 'DEPARTMENT', groupPurpose: 'DISPATCH_MANAGERS', groupTitle: 'Dispatch managers', quiet: false, askedHow: null, addedFixed: false, reopenable: ['FIXED', 'AUTO'].includes(done.closedHow) }, messages: [{ ...page.messages[0]!, id: uid(73, 400 + DONE_HELP.indexOf(done)), text: done.words, createdAt: at(-done.daysAgo, -2) }] }; }
  if (id === HELP_MANUAL_ID) return { canWrite: true, ticket: { id, number: 'H-0014', status: 'DONE', kind: 'DEVICE', suggestedKind: 'DEVICE', language: null, urgent: false, mentioned: false, sortedBy: null,
    chatKind: 'NONE', groupPurpose: null, groupTitle: null, teamName: null, askerUsername: null, askerName: 'Taylor Brooks', matchedBy: 'NONE', staffName: null, staffRole: null, memberName: null,
    askerMemberId: null, dueAt: null, waitingSince: null, closedAt: at(-1), closedHow: 'FIXED', closedByName: 'Kai Morgan', linkedKind: null, linkedId: null, version: 1, createdAt: at(-1), privateChat: false,
    source: 'MANUAL', quiet: true, askedHow: 'PERSON', askedAt: at(-1), addedFixed: true, canRemember: false, remembered: false, reopenable: true },
    messages: [{ id: '00000000-0000-4000-8000-000000073211', author: 'ASKER', text: 'Monitor stayed black after the weekend.', hidden: null, delivery: null, createdAt: at(-1), byName: null, files: [] },
      { id: '00000000-0000-4000-8000-000000073212', author: 'BOT', text: 'Added by IT, already fixed.', hidden: null, delivery: null, createdAt: at(-1), byName: 'Kai Morgan', files: [] }] };
  if (id === HELP_CODRIVER_ID) return { canWrite: true, ticket: { id, number: 'H-0031', status: 'WAITING_IT', kind: null, suggestedKind: 'SIGN_IN', language: 'en', urgent: false, mentioned: false, sortedBy: null,
    chatKind: 'NONE', groupPurpose: null, groupTitle: null, teamName: null, askerUsername: null, askerName: null, matchedBy: 'STAFF', staffName: staffName('manager'), staffRole: 'DISPATCHER_MANAGER', memberName: null,
    askerMemberId: null, dueAt: at(0, 2), waitingSince: null, closedAt: null, closedHow: null, closedByName: null, linkedKind: null, linkedId: null, version: 1, createdAt: at(0, -2), privateChat: false,
    source: 'CODRIVER', quiet: true, askedAt: at(0, -2), canRemember: false, remembered: false, reopenable: false, askerUserId: STAFF.manager.id, staffEmail: STAFF.manager.email },
    messages: [{ id: '00000000-0000-4000-8000-000000081611', author: 'ASKER', text: 'it asks for a code I don’t have', hidden: null, delivery: null, createdAt: at(0, -2), byName: null, files: [] },
      { id: '00000000-0000-4000-8000-000000081612', author: 'ASKER', text: 'From my Co-driver chat: IT hasn’t written a guide for this yet. Send it to IT and they’ll help you.', hidden: null, delivery: null, createdAt: at(0, -2), byName: null, files: [] }] };
  if (id !== HELP_ID) return null;
  return { canWrite: true, ticket: { id, number: 'H-0012', status: 'WAITING_IT', kind: 'EMAIL', suggestedKind: 'EMAIL', language: 'ru', urgent: true, mentioned: false, sortedBy: null,
    chatKind: 'DEPARTMENT', groupPurpose: 'DISPATCH_MANAGERS', groupTitle: 'Dispatch managers', teamName: null, askerUsername: 'jordanlee', askerName: 'Jordan Lee', matchedBy: 'USERNAME',
    staffName: null, staffRole: null, memberName: 'Jordan Lee', askerMemberId: null, dueAt: at(0, 2), waitingSince: null, closedAt: null, closedHow: null, closedByName: null,
    linkedKind: null, linkedId: null, version: 2, createdAt: at(0, -1), privateChat: false },
    messages: [
      { id: '00000000-0000-4000-8000-000000069101', author: 'ASKER', text: 'Почта не открывается с утра', hidden: null, delivery: null, createdAt: at(0, -1), byName: null, files: [] },
      { id: '00000000-0000-4000-8000-000000069102', author: 'ASKER', text: null, hidden: 'PASSWORD', delivery: null, createdAt: at(0, -1), byName: null, files: [] },
      // A screenshot sent right after the hidden password: Co-driver never offers it (it may show the password).
      { id: '00000000-0000-4000-8000-000000069104', author: 'ASKER', text: null, hidden: null, delivery: null, createdAt: at(0, -1), byName: null,
        files: [{ id: '00000000-0000-4000-8000-000000069191', contentType: 'image/jpeg', fileName: null }] },
      { id: '00000000-0000-4000-8000-000000069103', author: 'NOTE', text: 'Probably the expired session again; call them first.', hidden: null, delivery: null, createdAt: at(0, 0), byName: 'Morgan Diaz', files: [] },
    ] };
}
export const helpSettings = (): HelpSettings => ({ settings: { answerHours: 4, privateOn: true, perHour: 5, mentionsOn: true, claudeSorts: true, version: 1, updatedAt: null, claudeLimit: 300, claudeUsed: 12,
    keywordsOn: false, problemWords: ['не работает', 'не открывается', 'ошибк*', 'not working', "can't log in", "won't load"], keywordLimit: 300 }, claudeConnected: true,
  keywords: { checked: 41, ignored: 18, dropped: 0, created: 14, added: 1, notIt: 6, forgotten: 2, waiting: 2 },
  groups: [{ id: '00000000-0000-4000-8000-000000069201', purpose: 'DISPATCH_MANAGERS', title: 'Dispatch managers', helpOn: true, team: null },
    { id: '00000000-0000-4000-8000-000000069202', purpose: 'TEAM', title: 'Avery team', helpOn: true, team: 'Avery team' }] });

/** Section 74: possible requests from group messages (GET it/help-possible), fictional words only. */
export const helpPossible = (role: string): HelpPossible => ({ canWrite: role !== 'GENERAL_MANAGER', total: 2, possible: [
  { id: '00000000-0000-4000-8000-000000074001', version: 1, text: 'RingCentral не звонит вообще, клиенты не могут дозвониться', aiSentText: "Sent by: a dispatcher, support or updater\nForwarded: no\nIt replies to: (nothing)\nMessage:\nRingCentral не звонит вообще, клиенты не могут дозвониться",
    foundWord: 'не звонит', aiVerdict: 'IT', aiSure: 'HIGH', aiKind: 'RINGCENTRAL', aiSummary: 'RingCentral is down', aiFallback: null, decidedBy: 'CLAUDE', urgent: true, messageAt: at(0, -1), dueAt: at(0, -0.3), overdue: true,
    matchedBy: 'USERNAME', name: 'Avery Quinn', role: 'Dispatcher', group: 'Avery team (team group)', addTo: null },
  { id: '00000000-0000-4000-8000-000000074002', version: 1, text: 'почта не открывается с утра, пишет неверный пароль', aiSentText: "Sent by: staff\nForwarded: no\nIt replies to: (nothing)\nMessage:\nпочта не открывается с утра, пишет неверный пароль",
    foundWord: 'не открывается', aiVerdict: 'IT', aiSure: 'HIGH', aiKind: 'EMAIL', aiSummary: 'An email sign-in problem', aiFallback: null, decidedBy: 'CLAUDE', urgent: false, messageAt: at(0, -2), dueAt: null, overdue: null,
    matchedBy: 'STAFF', name: 'Casey Morgan', role: 'Dispatcher', group: 'Dispatch managers', addTo: { id: '00000000-0000-4000-8000-000000069001', number: 'H-0012', version: 2 } },
] });

// Section 68 part 3 (section 76 slice 1): IT guides. Two checked, one Claude drafted and not checked, the rest not written.
const CHOICES: [string, string][] = [['ARCHIVE', 'Archive the account'], ['SUSPEND', 'Suspend the account'], ['DELETE', 'Delete the account']];
const GUIDES: { checklist: 'SETUP' | 'REMOVAL'; stepKey: string; choice: string; body: string; fromClaude: boolean; checked: boolean }[] = [
  { checklist: 'SETUP', stepKey: 'GOOGLE_WORKSPACE', choice: '', fromClaude: true, checked: true, body: '1. Admin console › Users › Add new user, with the American display name.\n2. Put them in our /Dispatch unit so the licence is given automatically.\n3. Copy the one-time password into the setup link; never into notes.\n4. Back here: record the company email and mark Completed.' },
  { checklist: 'REMOVAL', stepKey: 'GOOGLE_WORKSPACE', choice: 'ARCHIVE', fromClaude: false, checked: true, body: '1. Admin console › Users › the user › Reset sign-in cookies, then Reset password (don’t share it).\n2. Set up forwarding to the manager for 30 days (our routing rule “Leavers forward”).\n3. More options › Archive user.\n4. Back here: mark Completed and choose Archived.' },
  { checklist: 'REMOVAL', stepKey: 'GOOGLE_WORKSPACE', choice: 'DELETE', fromClaude: true, checked: false, body: '1. Check with the manager that nothing in the mailbox or Drive must be kept: Google restores a deleted user for only 20 days.\n2. Transfer their Drive files to the manager (Admin console › Users › the user › Delete › transfer data).\n3. Delete the user. After 20 days it can’t be restored.\n4. Back here: mark Completed and choose Deleted.' },
];
const guideFor = (checklist: 'SETUP' | 'REMOVAL', stepKey: string, choice = '') => GUIDES.find(guide => guide.checklist === checklist && guide.stepKey === stepKey && guide.choice === choice);
/** The checked guide a checklist step shows (only checked ones show there). */
export const checkedGuide = (checklist: 'SETUP' | 'REMOVAL', stepKey: string, choice = '') => {
  const guide = guideFor(checklist, stepKey, choice);
  return guide?.checked ? { body: guide.body, checkedAt: at(-6), checkedByName: staffName('it') } : null;
};
/** GET it/guides: every step with its guide; the GM reads only. */
export function itGuides(role: string) {
  const steps = [
    ...SETUP_TASKS.map(([key, label, description]) => ({ checklist: 'SETUP' as const, stepKey: key, choice: '', label, description, choiceLabel: null as string | null })),
    ...REMOVAL_TASKS.flatMap(([key, label, description]) => key === 'GOOGLE_WORKSPACE' ? CHOICES.map(([choice, choiceLabel]) => ({ checklist: 'REMOVAL' as const, stepKey: key, choice, label, description, choiceLabel: choiceLabel as string | null }))
      : [{ checklist: 'REMOVAL' as const, stepKey: key, choice: '', label, description, choiceLabel: null as string | null }]),
  ];
  return { canEdit: role !== 'GENERAL_MANAGER', draftOn: true, items: steps.map(step => { const guide = guideFor(step.checklist, step.stepKey, step.choice);
    return { ...step, guide: guide ? { body: guide.body, fromClaude: guide.fromClaude, checked: guide.checked, checkedAt: guide.checked ? at(-6) : null, checkedByName: guide.checked ? staffName('it') : null, updatedAt: at(-6), updatedByName: staffName('it'), version: guide.checked ? 2 : 1 } : null }; }),
    // Section 81 slice 2: a guide for each kind of help request: Email and RingCentral checked, Load board kept from Co-driver with a mark left.
    help: Object.entries(CO_DRIVER_ABOUT).map(([kind, label]) => { const guide = HELP_GUIDES[kind];
      return { checklist: 'HELP' as const, stepKey: kind, choice: '', label, description: `How IT handles a help request about ${label.toLowerCase()}.`, choiceLabel: null,
        guide: guide ? { body: guide.body, fromClaude: guide.fromClaude, checked: guide.checked, checkedAt: guide.checked ? at(-5) : null, checkedByName: guide.checked ? staffName('it') : null, updatedAt: at(-5), updatedByName: staffName('it'), version: guide.checked ? 2 : 1 } : null }; }),
    // Section 81 slice 6: five checked guides for staff (so Co-driver for staff is on), and what staff asked this month with no guide.
    staff: STAFF_GUIDES.map((guide, i) => ({ checklist: 'STAFF' as const, stepKey: guide.slug, choice: '', label: guide.title, description: '', choiceLabel: null,
      guide: { body: [guide.text, ...guide.steps.map((step, n) => `${n + 1}. ${step}`)].filter(Boolean).join('\n'), fromClaude: false, checked: true, checkedAt: at(-4 - i), checkedByName: staffName('it'), updatedAt: at(-4 - i), updatedByName: staffName('it'), version: 2 } })),
    staffGaps: [{ topic: 'SIGN_IN', label: 'Sign-in or password', count: 4 }, { topic: 'DEVICE', label: 'Computer or phone', count: 2 }, { topic: 'RINGCENTRAL', label: 'RingCentral', count: 1 }],
    staffChecked: STAFF_GUIDES.length, staffNeeded: 5 };
}
/** Section 81 slice 6: IT's guides for staff, the only thing Co-driver for staff answers from (fictional how-tos). */
const STAFF_GUIDES: { slug: string; title: string; words: RegExp; text: string; steps: string[] }[] = [
  { slug: 'reset-my-google-password', title: 'Reset my Google password', words: /password|парол/i, text: '',
    steps: ['Open accounts.google.com on your phone and press Forgot password.', 'Google sends a code to your recovery phone. Never share it with anyone, IT included.', 'No recovery phone? Send this to IT.'] },
  { slug: 'ringcentral-on-my-phone', title: 'RingCentral on my phone', words: /ringcentral|рингцентрал/i, text: '',
    steps: ['Install RingCentral from the App Store or Google Play.', 'Press Sign in with Google and use your work email.', 'Allow the microphone and notifications.'] },
  { slug: 'sign-in-to-dat', title: 'Sign in to DAT', words: /\bdat\b|load board/i, text: 'Your DAT seat works on one computer at a time.',
    steps: ['Sign out of DAT on any other computer first.', 'Open one.dat.com and sign in with your work email.', 'Still says the seat is in use? Send this to IT.'] },
  { slug: 'set-up-email-on-my-phone', title: 'Set up email on my phone', words: /email|e-mail|почт/i, text: '',
    steps: ['Install the Gmail app.', 'Add an account › Google, and sign in with your work email.', 'Approve the sign-in on your computer if Google asks.'] },
  { slug: 'connect-telegram-to-the-workspace', title: 'Connect Telegram to the workspace', words: /telegram|телеграм/i, text: '',
    steps: ['In the workspace, open Account security.', 'Under Telegram alerts, press Connect Telegram.', 'Telegram opens the help bot: press Start.'] },
];
const STAFF_RU: Record<string, { title: string; steps: string[] }> = {
  'ringcentral-on-my-phone': { title: 'RingCentral на телефоне', steps: ['Установите RingCentral из App Store или Google Play.', 'Нажмите Sign in with Google и войдите рабочей почтой.', 'Разрешите микрофон и уведомления.'] },
};
/** GET co-driver/staff: the panel, as for a dispatch manager with Telegram linked. */
export const staffCoDriverPanel = () => ({ connected: true, usedToday: 2, daily: 10, monthFull: false, perConversation: 10, telegram: true });
/**
 * POST co-driver/staff/ask: an answer from the guide whose words match (in Russian when asked in Russian), or no guide (nothing sent).
 * "it asks for a code I don’t have" has no guide, as on the approved screen.
 */
export function staffCoDriverAnswer(body: Record<string, unknown>) {
  const question = typeof body.question === 'string' ? body.question : '';
  const guide = /code|код/i.test(question) ? undefined : STAFF_GUIDES.find(item => item.words.test(question));
  if (!guide) return { outcome: 'NO_GUIDE', usedToday: 2, daily: 10 };
  const russian = /[а-яё]/i.test(question) ? STAFF_RU[guide.slug] : undefined;
  return { outcome: 'ANSWERED', useId: uid(81, 600 + STAFF_GUIDES.indexOf(guide)), answer: russian ? { guide: russian.title, text: '', steps: russian.steps } : { guide: guide.title, text: guide.text, steps: guide.steps }, usedToday: 3, daily: 10 };
}
/** POST co-driver/staff/send: the help request it would make (nothing is kept). */
export const staffCoDriverSend = () => ({ number: 'H-0031', at: at(0), telegram: true, already: false });
const HELP_GUIDES: Record<string, { body: string; fromClaude: boolean; checked: boolean }> = {
  EMAIL: { body: '1. Admin console › Users › the user: check it says Active.\n2. Security › Sign-in cookies › Reset.\n3. Ask them to sign in again at mail.google.com, with Sign in with Google.', fromClaude: false, checked: true },
  RINGCENTRAL: { body: '1. RingCentral Admin › Users › the user › Security: Unlock if it says Locked.\n2. Ask them to quit the app and choose Sign in with Google.', fromClaude: true, checked: true },
  LOAD_BOARD: { body: '1. DAT › Users › the person: check how many computers the seat is signed in on.\n2. Sign the seat out everywhere; [the person] signs in on one computer only.', fromClaude: true, checked: false },
};

// Section 76 slice 2: the Co-driver chat, answered from fixed fictional words (the demo never asks Claude). The help ticket on the
// page is read as the API would; questions about H-0012 (email, locked out), H-0013 (DAT signing out) or none get their own answer.
const CO_DRIVER_ABOUT: Record<string, string> = { EMAIL: 'Email', RINGCENTRAL: 'RingCentral', LOAD_BOARD: 'Load board', DEVICE: 'Computer or phone', SIGN_IN: 'Sign-in or password', OTHER: 'Something else' };
export function coDriverPanel(ticketId: string | null, role: string, query?: URLSearchParams) {
  // Slice 4: a setup or removal checklist (its steps to pick from) and the Help list (how many requests patterns would read).
  const setup = query?.get('setupId') ? itDetail(query.get('setupId')!) : null, removal = query?.get('removalId') ? removalDetail(query.get('removalId')!) : null;
  const checklist = setup ?? removal;
  const step = checklist ? { kind: setup ? 'SETUP' : 'REMOVAL', id: checklist.request.id, title: setup ? 'Setup' : 'Removal', version: checklist.request.version ?? 1,
    closed: checklist.request.status === 'COMPLETED', steps: checklist.tasks.map(task => ({ key: task.key, label: task.label, status: task.status })) } : null;
  const helpList = query?.get('helpList') ? { requests: 9 } : null;
  const found = ticketId ? helpTicket(ticketId) : null;
  // Slice 3: the ticket's screenshots to tick; one within 10 minutes after a hidden password is never offered.
  const messages = found?.messages ?? [];
  const screenshots = messages.flatMap(message => message.files.filter(file => file.contentType === 'image/jpeg').map(file => {
    const sent = new Date(message.createdAt).getTime();
    const hidden = !!message.hidden || messages.some(other => other.hidden && new Date(other.createdAt).getTime() <= sent && new Date(other.createdAt).getTime() > sent - 600_000);
    return { id: file.id, at: message.createdAt, offered: !hidden, why: hidden ? 'HIDDEN' : null };
  }));
  return { connected: true, usedToday: 3, daily: 40, monthFull: false, monthLimit: 300, perConversation: 10, canSettings: role === 'SYSTEM_ADMIN', images: true, step, helpList, can: { stream: true, reasons: true, guides: true, careful: true, drafts: true },
    ticket: found ? { id: found.ticket.id, number: found.ticket.number, kind: found.ticket.kind ?? null, replyable: !['DONE', 'CLOSED'].includes(found.ticket.status) && !found.ticket.quiet && found.ticket.chatKind !== 'NONE', about: found.ticket.kind ? CO_DRIVER_ABOUT[found.ticket.kind] ?? null : null, closed: ['DONE', 'CLOSED'].includes(found.ticket.status), version: found.ticket.version, screenshots } : null };
}
/**
 * Section 81 slice 1: a streamed answer as the API writes it: start (the use and what was sent), each cause and step once complete,
 * then the whole answer. The demo writes every line at once; the chat shows them as they come.
 */
export function coDriverLines(result: ReturnType<typeof coDriverAnswer>): string {
  const lines: object[] = [{ type: 'start', useId: result.useId, sent: result.sent, read: result.read }];
  if (!('patterns' in result)) {
    const { answer } = result, parts = { answer: answer.answer, causes: [] as typeof answer.causes, steps: [] as string[], look: [] as string[], similar: [] };
    // As the API does: Check who it is first goes with each part, from the steps shown so far.
    const checkWho = () => result.checkWho && parts.steps.some(step => /unlock|reset|password|sign[- ]?in|log[- ]?in|2-?step|two-step|verification|recovery|reactivate|restore/i.test(step));
    for (const cause of answer.causes) { parts.causes = [...parts.causes, cause]; lines.push({ type: 'part', answer: { ...parts }, checkWho: checkWho() }); }
    for (const step of answer.steps) { parts.steps = [...parts.steps, step]; lines.push({ type: 'part', answer: { ...parts }, checkWho: checkWho() }); }
  }
  lines.push({ type: 'done', ...result });
  return lines.map(line => `${JSON.stringify(line)}\n`).join('');
}
/** Section 81 slice 1: How Co-driver did, fictional counts and notes (no real question is ever kept). */
export function coDriverResults() {
  return { month: 'December 2026', questions: 112, partial: 3, useful: 61, notUseful: 9, notesCount: 2, reasons: { DIDNT_FIX: 4, WRONG: 3, TOO_LONG: 2 },
    pages: [{ page: 'TICKET', questions: 71, useful: 44, marked: 50 }, { page: 'STEP', questions: 18, useful: 8, marked: 10 }, { page: 'HELP_LIST', questions: 6, useful: 3, marked: 3 }, { page: 'NONE', questions: 17, useful: 6, marked: 7 }],
    notes: [{ at: at(-1), page: 'H-0012', reason: 'DIDNT_FIX', note: 'Unlock didn’t help, the lock was on the phone app.' }, { at: at(-4), page: 'Setup › RingCentral', reason: 'WRONG', note: 'We don’t buy numbers without the GM.' }],
    // Section 81 slice 3: the Thinking test, Quick for the first two weeks and Careful after, with Ask again, more carefully apart.
    thinking: [{ effort: 'LOW', again: false, questions: 52, useful: 37, marked: 44, cost: 0.037, first: at(-16), last: at(-3) }, { effort: 'MEDIUM', again: false, questions: 46, useful: 34, marked: 39, cost: 0.071, first: at(-2), last: at(0) },
      { effort: 'MEDIUM', again: true, questions: 14, useful: 9, marked: 14, cost: 0.069, first: at(-15), last: at(0) }] };
}
export function coDriverAnswer(body: Record<string, unknown>) {
  const question = typeof body.question === 'string' ? body.question.trim() : '', ticketId = typeof body.ticketId === 'string' ? body.ticketId : null;
  const found = ticketId ? helpTicket(ticketId) : null, kind = found?.ticket.kind;
  // Slice 3: a ticked or pasted screenshot shows in What Claude read too; nothing is sent anywhere.
  const pictures = (Array.isArray(body.screenshots) ? body.screenshots.length : 0) + (typeof body.pasted === 'string' ? 1 : 0);
  const base = { useId: uid(76, Date.now() % 1e8), outcome: 'ANSWERED', changed: false, cost: Math.round((0.05 + pictures * 0.01) * 100) / 100, usedToday: 4, daily: 40 };
  const withPictures = <T extends { read: string[]; sent: string }>(answer: T): T => !pictures ? answer : { ...answer, read: [...answer.read, `${pictures} screenshot${pictures === 1 ? '' : 's'}`],
    sent: answer.sent + Array.from({ length: pictures }, (_, i) => `\n[screenshot ${i + 1}: image, 212 KB]`).join('') };
  // Slice 4: Any patterns this week? on the Help list, and a question about a checklist step.
  if (body.helpList === true) return { ...base, cost: 0.04, checkWho: false, similar: [], changed: false, read: ['9 requests without names'],
    answer: { answer: 'Two things repeat this week.', causes: [], steps: [], look: [], similar: [] },
    patterns: [{ title: 'Email trouble right after a password change', sure: 'LIKELY', text: '2 requests within a day, both after a password reset. The mail app keeps the old session: reset sign-in cookies in Admin console first.',
      tickets: [{ id: HELP_ID, number: 'H-0012' }, { id: HELP_MANUAL_ID, number: 'H-0014' }] },
      { title: 'Load board sign-outs', sure: 'POSSIBLE', text: 'DAT signed someone out twice. If a third person reports it, check Accounts register › DAT seats for a seat used on two computers.',
      tickets: [{ id: HELP_FORWARD_ID, number: 'H-0013' }, { id: HELP_ID, number: 'H-0012' }] }],
    sent: `Help requests of the last 7 days, newest first (9):
Ticket 1: Email · a department group · Dec 15, 9:12 AM: Почта не открывается с утра
Ticket 2: Load board · a private chat with the bot · Dec 15, 8:40 AM: DAT keeps logging me out
…

Question: ${question} (demo: nothing was sent)` };
  if (typeof body.stepKey === 'string') return withPictures({ ...base, cost: 0.05, checkWho: false, similar: [], read: ['the step', 'other open tasks as kinds', '1 guide'],
    answer: { answer: '', similar: [], look: ['IT tasks › Removals: a RingCentral removal step still open holds its extension.'],
      causes: [{ text: 'The Dispatch site’s extension range is used up.', sure: 'MOST_LIKELY' }, { text: 'No unassigned number is left in the number pool.', sure: 'POSSIBLE' }],
      steps: ['RingCentral Admin › Phone System › Sites › Dispatch: widen the extension range, or free one from someone who left.', 'Phone Numbers › Unassigned: if none, ask an administrator to approve buying one.', 'Back here: In progress, then Completed with the extension.'] },
    sent: `Checklist: Setup (the accounts of someone starting)
Step: RingCentral: Confirm setup and record the actual assigned RingCentral phone number separately.
Status: blocked
IT's notes on this step: cant pick a number, ext range shows full
Other open IT tasks (kinds only): Removal · RingCentral 1 open

Question: ${question} (demo: nothing was sent)` });
  if (kind === 'EMAIL') return withPictures({ ...base, checkWho: true, similar: [{ id: HELP_MANUAL_ID, number: 'H-0014', closedAt: at(-1), first: 'Monitor stayed black after the weekend.', closed: 'Fixed: reconnected the cable' }],
    read: ['the ticket', 'account states', '1 guide'],
    answer: { answer: '', similar: ['A'], look: ['Admin console › Users › the user › Security', 'Accounts register › the person (Google Active)'],
      causes: [{ text: 'Their Google session expired after a password change, so the mail app keeps asking again (the hidden message was a password they tried).', sure: 'MOST_LIKELY' },
        { text: 'The account was suspended by mistake with a removal.', sure: 'POSSIBLE' }, { text: 'A Google outage: no other ticket about email today.', sure: 'UNLIKELY' }],
      steps: ['Admin console › Users › the user: check it says Active.', 'Security › Sign-in cookies › Reset.', 'Ask them to sign in again at mail.google.com in a private window, with Sign in with Google.'] },
    sent: `Ticket about: Email · open 1 hour · urgent\nGroup: a department group\nThe person who asked (9:12 AM): Почта не открывается с утра\nIT note (10:02 AM): Probably the expired session again; call them first.\nAccounts of the person who asked: Google Active · 2-step off · last sign-in Dec 12, 4:10 PM (read Dec 18, 6:00 AM) · RingCentral Assigned · Load board seat No\nOur checked guide “Setup · Google Workspace”: 1. Admin console › Users › Add new user…\nSimilar closed tickets:\nA (Dec 14): Monitor stayed black after the weekend. · IT closed it: Fixed\n\nQuestion: ${question} (demo: nothing was sent)` });
  if (kind === 'LOAD_BOARD') return withPictures({ ...base, checkWho: false, similar: [], read: ['the ticket', 'account states'],
    answer: { answer: 'DAT signs a seat out when the same seat is used on two computers at once.', causes: [{ text: 'The seat is open on another computer (a support or the old laptop).', sure: 'MOST_LIKELY' }, { text: 'The seat was suspended in the Accounts register.', sure: 'POSSIBLE' }],
      steps: ['Ask them to sign out of DAT on every other computer.', 'Accounts register › DAT seats: check whose seat it is.', 'Sign in again on one computer only.'], look: ['Accounts register › DAT seats'], similar: [] },
    sent: `Ticket about: Load board · open 4 hours · not urgent\nGroup: a private chat with the bot\nThe person who asked (8:40 AM): DAT keeps logging me out\nIT note (9:00 AM): Asked them to sign out on the other computer and try again.\nAccounts of the person who asked: Google Active · 2-step on · last sign-in Dec 17, 8:31 AM (read Dec 18, 6:00 AM) · RingCentral Assigned · Load board seat Yes (DAT)\n\nQuestion: ${question} (demo: nothing was sent)` });
  return withPictures({ ...base, checkWho: false, similar: [], read: ['your question', '1 guide'],
    answer: { answer: 'From our checked guide “Removal · Google Workspace (archive)”:', causes: [], look: [],
      steps: ['Admin console › Users › the user › Reset sign-in cookies, then Reset password.', 'More options › Archive user (their mail and Drive stay with the company).', 'Back here: mark the removal step Completed.'], similar: [] },
    sent: `Our checked guide “Removal · Google Workspace (archive)”: 1. Admin console › Users › the user › Reset sign-in cookies…\n\nQuestion: ${question} (demo: nothing was sent)` });
}

/** Section 81 slice 5: Draft a reply in the demo: fixed words in each language, saying only that IT is checking (nothing was done yet). */
const DEMO_REPLIES: Record<string, string> = {
  ru: 'Джордан, я сейчас проверяю вашу почту. Пожалуйста, выйдите из Gmail на телефоне и войдите снова через «Войти с Google». Я напишу, когда всё будет в порядке.',
  ky: 'Жордан, мен азыр почтаңызды текшерип жатам. Телефондогу Gmailден чыгып, «Google менен кирүү» аркылуу кайра кириңиз. Баары жайында болгондо жазам.',
  en: 'Jordan, I’m checking your email now. Please sign out of Gmail on your phone and sign in again with Sign in with Google. I’ll write when it’s sorted.',
};
export function coDriverReply(body: Record<string, unknown>) {
  const language = body.language === 'en' || body.language === 'ky' ? body.language : 'ru';
  return { useId: '00000000-0000-4000-8000-000000081505', draft: DEMO_REPLIES[language], language, group: true, sent: 'Reply in: Russian (demo: nothing was sent)', usedToday: 4, daily: 40 };
}
