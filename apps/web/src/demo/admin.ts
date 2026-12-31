// Admin answers (phase 3): Lists' load board accounts, Telegram groups and alert routes, Staff accounts, Settings and
// Keeping records, from the fictional world.
import type { StaffUser } from '@/lib/auth';
import type { AccountList, AccountPage } from '@/features/load-boards/accounts';
import type { SeatPerson } from '@/features/load-boards/seats';
import type { SeatPool } from '@/features/load-boards/seat-count';
import type { TelegramData } from '@/features/telegram/groups';
import type { DueList, RetentionOverview, RetentionRun } from '@/features/retention/retention';
import type { AccountsRegister, ItCover, ItTargets, StaffSecurity, SystemHealth, WaysIn } from '@/lib/api-schemas';
import { LOAD_BOARD_ACCOUNTS, LOAD_BOARD_SEATS } from './dispatch.ts';
import { MCS, PEOPLE, STAFF, TEAMS, at, day, fullName, midday, placeOf, staffName, uid } from './world.ts';

/** Who uses an account: people at its MC with that provider, on the MC's first account of it only. */
const holdersOf = (account: typeof LOAD_BOARD_ACCOUNTS[number]) => account.placeholder ? PEOPLE.filter(item => [uid(5, 7), uid(5, 12)].includes(item.id)) : LOAD_BOARD_ACCOUNTS.find(entry => entry.mc === account.mc && entry.provider === account.provider) !== account || !account.mc ? []
  : PEOPLE.filter(item => item.status !== 'LEFT' && (item.loadBoards ?? []).includes(account.provider === 'DAT' ? 'DAT' : 'Truckstop') && placeOf(item).mc?.name === account.mc);
/** What they sign in with: their own email; one still uses the email of someone who left (section 99, slice 8). */
const signInOf = (account: typeof LOAD_BOARD_ACCOUNTS[number], item: typeof PEOPLE[number]) => account.name === 'Bluebird DAT' && item.id === uid(5, 7) ? 'owen.nights@bluebird.example.test' : (item.companyEmail ?? item.personalEmail);
/** An account's seats for the seat lines (section 86), for IT and administrators; extra adds a sign-in the demo's people don't hold. */
export function seatPool(accountId: string, extra?: string): SeatPool | null {
  const account = LOAD_BOARD_ACCOUNTS.find(entry => entry.id === accountId);
  if (!account || account.placeholder) return null;
  const signIns = holdersOf(account).map(item => signInOf(account, item).toLowerCase());
  if (extra && !signIns.includes(extra)) signIns.push(extra);
  return { billing: account.provider === 'TRUCKSTOP' ? 'PER_SEAT' : 'FIXED', seats: LOAD_BOARD_SEATS[accountId] ?? null, used: new Set(signIns).size, signIns };
}
/** GET lists/load-board-accounts */
export const loadBoardAccounts = (role = 'SYSTEM_ADMIN'): AccountList => ({
  items: LOAD_BOARD_ACCOUNTS.map(account => ({ id: account.id, name: account.name, provider: account.provider, placeholder: !!account.placeholder, archived: false, version: 1, mcId: MCS.find(mc => mc.name === account.mc)?.id ?? null, mc: account.mc,
    mcArchived: false, companyName: null, people: holdersOf(account).length, pool: ['SYSTEM_ADMIN', 'IT_SPECIALIST'].includes(role) ? seatPool(account.id) ?? undefined : undefined })),
  counts: { active: LOAD_BOARD_ACCOUNTS.length, archived: 0 }, mcs: MCS.map(mc => ({ id: mc.id, name: mc.name, archived: false })),
});
/** GET lists/load-board-accounts/:id: who holds a seat on it now. */
export function loadBoardAccount(id: string, role = 'SYSTEM_ADMIN'): AccountPage | null {
  const account = LOAD_BOARD_ACCOUNTS.find(entry => entry.id === id);
  if (!account) return null;
  // Managers never see sign-ins here, as the API sends them.
  const seesSignIns = ['SYSTEM_ADMIN', 'IT_SPECIALIST'].includes(role);
  const using = holdersOf(account).map((item, index) => ({ id: `${item.id}-seat${index}`, memberId: item.id, name: fullName(item),
    position: item.position, supportType: item.supportType ?? 'SUPPORT', memberStatus: item.status, signInEmail: seesSignIns ? signInOf(account, item) : null, status: 'ACTIVE' as const, startedAt: midday(item.joined + 5), suspendedAt: null, endedAt: null, endedHow: null,
    version: 1, mcName: account.mc, teamName: placeOf(item).team?.name ?? null, sharedWith: [] }));
  // Section 86: DAT only, for IT and administrators.
  const seats = LOAD_BOARD_SEATS[account.id] ?? null, by = staffName('it');
  const seatCount = account.provider === 'DAT' && !account.placeholder && seesSignIns ? { seats, used: new Set(using.map(seat => seat.signInEmail)).size,
    changes: seats === null ? [] : [{ id: uid(34, 1), at: at(-12), by, known: true, from: seats - 1, to: seats }, { id: uid(34, 2), at: at(-80), by, known: true, from: null, to: seats - 1 }] } : undefined;
  return { ...(seatCount ? { seatCount } : {}), account: { id: account.id, provider: account.provider, name: account.name, mc: account.mc, companyName: null, placeholder: !!account.placeholder, archived: false, version: 1 }, using, history: [] };
}
export const seatPeople = (): SeatPerson[] => PEOPLE.filter(item => item.status !== 'LEFT').map(item => ({ id: item.id, name: fullName(item), companyEmail: item.companyEmail ?? null,
  seatEmails: item.companyEmail ? [{ email: item.companyEmail, label: 'Company email' }] : [] }));

/** GET telegram/groups: the linked department and team groups, and where each alert goes. */
export function telegramGroups(): TelegramData {
  const group = (n: number, title: string, purpose: TelegramData['groups'][number]['purpose'], team?: typeof TEAMS[number]) => ({ id: uid(23, n), title, purpose, teamId: team?.id ?? null, team: team?.name ?? null,
    linkedAt: at(-60 + n), linkedBy: staffName('admin'), lastMessageAt: at(-n % 3, -2), lostAt: n === 7 ? at(-4) : null });
  return { available: true, botUsername: 'ugem_demo_bot', teams: TEAMS.map(team => ({ id: team.id, name: team.name })),
    groups: [group(1, 'UGEM IT', 'IT'), group(2, 'Safety team', 'SAFETY'), group(3, 'Dispatch managers', 'DISPATCH_MANAGERS'), group(4, 'Onboarding and offboarding', 'ONBOARDING'),
      group(9, 'Load recovery', 'LOAD_RECOVERY'),
      ...TEAMS.filter(team => team.telegram).map((team, index) => group(5 + index, team.telegram!, 'TEAM', team))],
    routes: [
      { alert: 'REVIEW_WAITING', label: 'An application is waiting for review', people: 'Its manager', group: 'Dispatch managers', choices: ['PEOPLE', 'GROUP', 'BOTH'], sendTo: 'PEOPLE', groupLinked: true },
      { alert: 'IT_SETUP_WAITING', label: 'IT setup is waiting', people: 'Every IT specialist, and every administrator while none is on Telegram', group: 'IT', choices: ['PEOPLE', 'GROUP', 'BOTH'], sendTo: 'GROUP', groupLinked: true },
      { alert: 'IT_REMOVAL_WAITING', label: 'Someone left: remove their access', people: 'Every IT specialist, and every administrator while none is on Telegram', group: 'IT', choices: ['PEOPLE', 'GROUP', 'BOTH'], sendTo: 'BOTH', groupLinked: true },
      { alert: 'IT_SIGN_IN_WAITING', label: 'A team lead needs a sign-in', people: 'Every IT specialist, and every administrator while none is on Telegram', group: 'IT', choices: ['GROUP'], sendTo: 'GROUP', groupLinked: true },
      { alert: 'IT_ACCOUNT', label: 'Company account to close, or a move’s new accounts', people: 'Every IT specialist, and every administrator while none is on Telegram', group: 'IT', choices: ['PEOPLE', 'GROUP', 'BOTH'], sendTo: 'BOTH', groupLinked: true },
      { alert: 'IT_OVERDUE', label: 'Removals past their day (each business morning)', people: 'Every IT specialist, and every administrator while none is on Telegram', group: 'IT', choices: ['PEOPLE', 'GROUP', 'BOTH'], sendTo: 'BOTH', groupLinked: true },
      { alert: 'IT_OVERDUE_GM', label: 'Removals a full day overdue (each business morning)', people: 'Every GM', group: 'IT', choices: ['PEOPLE'], sendTo: 'PEOPLE', groupLinked: true },
      { alert: 'SAFETY_WEEKLY', label: 'Safety’s weekly summary', people: 'The Safety Director and the GM', group: 'Safety', choices: ['PEOPLE', 'GROUP', 'BOTH'], sendTo: 'PEOPLE', groupLinked: true },
      { alert: 'ONBOARDING_UPDATES', label: 'Onboarding and offboarding updates', people: null, group: 'Onboarding and offboarding', choices: ['GROUP'], sendTo: 'GROUP', groupLinked: true },
      { alert: 'LOAD_RECOVERY', label: 'New load recovery, or its load is delivered or not', people: 'Every recovery manager, and everyone who can also run load recoveries', group: 'Load recovery', choices: ['PEOPLE', 'GROUP', 'BOTH'], sendTo: 'GROUP', groupLinked: true },
    ] };
}

/** GET users: every staff account, with a team lead's dispatcher record and view-only grants. */
export function users(): (StaffUser & { memberId: string | null; mustChangePassword: boolean; viewDepartments: string[]; openRecoveries: number; viewAccess: { department: string; withFiles: boolean }[] })[] {
  const extra = [
    { id: uid(3, 9), firstName: 'Devon', lastName: 'Park', email: 'devon.park@example.test', role: 'SAFETY_STAFF' },
    { id: uid(3, 10), firstName: 'Jesse', lastName: 'Ward', email: 'jesse.ward@example.test', role: 'SAFETY_LEAD' },
    { id: uid(3, 11), firstName: 'Lee', lastName: 'Carter', email: 'lee.carter@example.test', role: 'VIEWER' },
    // A second administrator (section 92 slice 4): changing them asks for your code.
    { id: uid(3, 13), firstName: 'Sam', lastName: 'Reed', email: 'sam.reed@example.test', role: 'SYSTEM_ADMIN' },
  ];
  return [...Object.values(STAFF), ...extra].map(user => ({ ...user, status: user.id === uid(3, 11) ? 'INACTIVE' : 'ACTIVE', mfaEnabled: true, mfaMethod: user.role === 'SYSTEM_ADMIN' ? 'TOTP' as const : 'EMAIL' as const,
    memberId: user.role === 'TEAM_LEAD' ? uid(5, 1) : null, mustChangePassword: false, runsLoadRecoveries: user.role === 'TEAM_LEAD', openRecoveries: user.role === 'TEAM_LEAD' ? 2 : 0, emergency: user.id === uid(3, 13), administratorsTold: true, viewDepartments: ['DISPATCH', 'SAFETY', 'COMPANY_DOCS', 'LOAD_RECOVERY'],
    viewAccess: user.role === 'VIEWER' ? [{ department: 'DISPATCH', withFiles: false }] : user.role === 'IT_SPECIALIST' ? [{ department: 'LOAD_RECOVERY', withFiles: false }] : [],
    // Section 71 part 1: three people linked Google (one's email changed in Google since).
    google: ['SYSTEM_ADMIN', 'IT_SPECIALIST', 'SAFETY_LEAD'].includes(user.role) ? { emailDiffers: user.role === 'SAFETY_LEAD', lastSignInAt: at(0, -2) } : null }));
}
export const securitySettings = () => ({ mfaRequiredFor: 'ADMINS' });

/** GET retention, retention/due and retention/runs: the schedule (deleting off), what is due and the log. */
export const retention = (): RetentionOverview => ({ deleting: false, changedAt: null, changedBy: null, firstDeletion: null, today: day(0), noticeDays: 14, inCopies: true,
  kinds: [{ kind: 'APPLICATIONS', label: 'Dispatcher applications not approved', period: '2 years after the last change', why: 'Employment records rule (adviser to confirm)', pastIt: 2 },
    { kind: 'DRIVER_APPLICATIONS', label: 'Drivers not cleared', period: '2 years after the decision', why: 'FCRA and EEOC records', pastIt: 1 },
    { kind: 'DRIVER_FILES', label: 'Driver qualification files', period: '3 years after they left', why: '49 CFR 391.51', pastIt: 0 },
    { kind: 'MEMBERS', label: 'Dispatchers, supports and updaters who left', period: '3 years after their last day', why: 'Employment records rule (adviser to confirm)', pastIt: 0 }],
  dueSoon: 3, held: 1, lastRun: null, nextRun: day(7) });
export const retentionDue = (): DueList => ({ total: 3, page: 1, pageSize: 20, deletesOn: null, items: [
  { kind: 'APPLICATIONS', subject: 'APPLICATION', id: uid(24, 1), name: 'Victor Huang', detail: 'Rejected application', what: 'The application, its photos and signed documents', basis: 'Rejected', basisOn: day(-735), dueOn: day(-5), holdId: null, heldUntil: null, holdReason: null },
  { kind: 'APPLICATIONS', subject: 'INVITATION', id: uid(24, 2), name: 'Unclaimed invitation', detail: 'Never opened', what: 'The invitation', basis: 'Expired', basisOn: day(-740), dueOn: day(-10), holdId: null, heldUntil: null, holdReason: null },
  { kind: 'DRIVER_APPLICATIONS', subject: 'DRIVER', id: uid(24, 3), name: 'Kim Larsen', detail: 'Rejected', what: 'The driver record, application and scans', basis: 'Rejected', basisOn: day(-728), dueOn: day(2), holdId: uid(25, 1), heldUntil: day(120), holdReason: 'Asked for in a claim; keep until it is settled.' },
] });
export const retentionRuns = (): { items: RetentionRun[] } => ({ items: [] });

/** GET security (section 67): fictional people with their second step, one locked out after wrong codes, one after 20 wrong passwords, one with 12 (section 92), one who must set up two-step verification for view-only access to Dispatch (section 94). Its history is in security.ts. */
export function staffSecurity(): StaffSecurity {
  const minutes = (from: number) => new Date(Date.now() + from * 60_000).toISOString();
  const people = users().map((user, index) => { const mustSetUp = user.id === uid(3, 9); return { id: user.id, firstName: user.firstName, lastName: user.lastName, email: user.email, role: user.role, status: user.status, emergency: !!user.emergency,
    lastLoginAt: index === 1 ? null : at(-(index % 4)), method: mustSetUp ? null : user.mfaMethod ?? null, devices: user.mfaMethod === 'EMAIL' && !mustSetUp ? 1 : 0, required: user.role === 'SYSTEM_ADMIN' || mustSetUp,
    lockedUntil: index === 2 ? minutes(40) : null,
    passwords: index === 3 ? { count: 20, since: minutes(-6), until: minutes(9), locked: true } : index === 4 ? { count: 12, since: minutes(-3), until: minutes(12), locked: false } : null, canUseGoogle: !!user.google && !user.google.emailDiffers, googleLinked: !!user.google }; });
  return { policy: 'ADMINS', administratorsTold: true, people };
}

/** GET users/:id/ways-in (section 92): what is connected to a fictional account. Google and Telegram were connected this week, as a thief would. */
export function waysIn(id: string): WaysIn | null {
  const person = staffSecurity().people.find(item => item.id === id);
  if (!person) return null;
  const google = users().find(user => user.id === id)?.google ? at(-3) : null, telegram = at(-3, 1);
  return { status: person.status, google, telegram, twoStep: person.method ? at(-60) : null, twoStepRecent: false, signature: person.role === 'DISPATCHER_MANAGER',
    changes: [{ type: 'TELEGRAM_CONNECTED', at: telegram }, ...(google ? [{ type: 'GOOGLE_LINKED', at: google }] : [])] };
}

// Section 67 part 2: System health, the Accounts register and the IT settings, from the fictional world.
export function systemHealth(): SystemHealth {
  // Section 90: a failing Google read, late Safety reminders, two jobs off (one links to Keeping records, off in the demo), one not set up and one with nothing to do yet.
  type Job = SystemHealth['jobs'][number];
  const job = (name: string, over: Partial<Job> = {}): Job => { const last = at(0, -0.05); return { job: name, lastRunAt: last, lastOkAt: last, lastFailedAt: null, failureCode: null, state: 'WORKING', needsLook: false, lastFinishedAt: last, off: null, reason: null, dueAt: null, restartedAt: null, ...over }; };
  const never = { lastRunAt: null, lastOkAt: null, lastFinishedAt: null };
  return {
    messages: [
      { outbox: 'STAFF', id: uid(31, 1), kind: 'IT_SETUP_WAITING', to: 'IT_SPECIALIST', channel: 'TELEGRAM', status: 'FAILED', failureCode: 'FORBIDDEN', attempts: 1, createdAt: at(-1, -3), claimedAt: at(-1, -3), retriedAt: null, canRetry: true },
      { outbox: 'APPLICANT', id: uid(31, 2), kind: 'APPROVED', to: 'APPLICANT', channel: 'EMAIL', status: 'FAILED', failureCode: 'MAX_ATTEMPTS', attempts: 5, createdAt: at(-3), claimedAt: at(-3), retriedAt: null, canRetry: true },
      { outbox: 'GROUPS', id: uid(31, 3), kind: 'IT_REMOVAL_DUE', to: 'GROUP_IT', channel: 'TELEGRAM', status: 'FAILED', failureCode: 'FORBIDDEN', attempts: 1, createdAt: at(-9), claimedAt: at(-9), retriedAt: null, canRetry: false },
    ],
    // Section 93: they wait because Safety reminders is late.
    waiting: [{ outbox: 'SAFETY', kind: 'DRIVER_REMINDER', to: 'DRIVER', channel: 'EMAIL', count: 4, since: at(0, -3.4) }],
    // Slice 4: Telegram's setting was lost for a while yesterday, and the claims manager hasn't connected Telegram.
    reachedNobody: [{ kind: 'IT_REMOVAL_WAITING', to: ['IT_SPECIALIST'], reasons: ['NO_BOT'], count: 3, latest: at(-1, -2) }, { kind: 'CLAIM_DUE', to: ['INSURANCE_CLAIMS_MANAGER'], reasons: ['NOT_CONNECTED'], count: 2, latest: at(0, -5) }],
    counts: { failed: 3, stuck: 0, recent: { failed: 2, turnedOff: 0, stuck: 0, waiting: 4 } },
    jobs: [...['SENDING_EMAIL', 'TELEGRAM_READ', 'STAFF_ALERTS', 'APPLICANT_UPDATES', 'TELEGRAM_GROUPS', 'ANNOUNCEMENTS', 'LEAVING'].map(name => job(name)),
      job('SAFETY_REMINDERS', { state: 'LATE', needsLook: true, lastOkAt: at(0, -4), lastFinishedAt: at(0, -4), dueAt: at(0, -3.5) }), job('INSURANCE_REMINDERS'),
      job('RETENTION', { state: 'OFF', off: 'RETENTION', lastOkAt: null }), job('SIGNED_COPIES_DRIVERS', { state: 'NOTHING_YET', lastOkAt: null }), ...['SIGNED_COPIES_APPLICANTS', 'SCAN_SWEEPER', 'CLAIM_VIDEOS', 'DATABASE_COPY', 'HELP_REQUESTS'].map(name => job(name)),
      job('GOOGLE_READ', { state: 'FAILING', needsLook: true, lastOkAt: at(-1), lastFailedAt: at(0, -0.1), lastFinishedAt: at(0, -0.1), failureCode: 'TOKEN_HTTP_400' }),
      job('REMOVAL_FOLLOW_UPS'), job('GOOGLE_TRANSFERS', { ...never, state: 'OFF', off: 'SERVER' }),
      // Section 89: the demo's MCs have RingCentral accounts of their own: Northwind's and Bluebird's reads work, Cedar Line's credentials are refused.
      job('RC_READ', { mcName: 'Northwind Freight', connectionId: uid(89, 5) }), job('RC_READ', { mcName: 'Bluebird Logistics', connectionId: uid(89, 1) }), job('RC_READ', { mcName: 'Cedar Line Carriers', connectionId: uid(89, 2), state: 'FAILING', needsLook: true, reason: 'RC_REFUSED', lastOkAt: at(-2, -0.8), lastFailedAt: at(-2), lastFinishedAt: at(-2) }),
      job('RC_READ', { mcName: 'Pinecrest Hauling', connectionId: uid(89, 4), state: 'FAILING', needsLook: true, failureCode: 'RC_403', lastOkAt: at(-1), lastFailedAt: at(0, -0.1), lastFinishedAt: at(0, -0.1) }),
      // Section 75: Bluebird's own read (its checks are on).
      job('GOOGLE_READ', { domain: 'bluebird.example.test', mcName: 'Bluebird Logistics', connectionId: uid(75, 1) })],
    setup: { storage: 'gcs', email: true, emailStaffCodes: true, telegram: true, claude: true, google: true, googleChecks: true },
    database: { version: '17.2', migration: 'AdminItPart21793580000000' },
    claude: { on: true, asked: 214, monthlyLimit: 2000 },
  };
}
/** Section 87: a row of each reason it can be flagged for, on people of the demo (the leaver is the removal due today, as in ringcentral.ts). */
export function accountsRegister(): AccountsRegister {
  type Row = AccountsRegister['accounts'][number];
  const REMOVAL = uid(19, 15), LEAVER = uid(5, 4), OWEN = uid(5, 12), RILEY = uid(5, 10);
  const holder = (id: string, sources: string[], over: Partial<Row['holders'][number]> = {}) => {
    const item = PEOPLE.find(entry => entry.id === id)!;
    return { memberId: id, name: fullName(item), status: id === LEAVER ? 'LEFT' : item.status, sources, closed: false, leftOn: id === LEAVER ? day(-3) : item.left ? day(item.left) : null, ...over };
  };
  const row = (value: string, state: string, over: Partial<Row> = {}): Row => ({ kind: value.includes('@') ? 'EMAIL' : 'NUMBER', value, state, reason: null, removalId: null, mailbox: null, heldBy: null, closing: null, closure: null, holders: [], users: [], ...over,
    canRecordMailbox: (state === 'LEFT_OPEN' || state === 'NO_OWNER') && !(over.removalId && over.reason !== 'NOT_ON_REMOVAL') });
  const using = [{ memberId: RILEY, name: fullName(PEOPLE.find(item => item.id === RILEY)!) }];
  // Section 87, slice 2: what Confirm it’s off asks IT to check; a read covers RingCentral here and Northwind's emails.
  const closing = (values: [value: string, covered: boolean, seats?: string[]][], companies: { name: string; company: string }[] = []) => ({ seen: '0'.repeat(64), note: !companies.length, companies, values: values.map(([value, covered, seats = []]) => ({ kind: value.includes('@') ? 'EMAIL' : 'NUMBER', value, covered, here: [], seats, closes: true })) });
  const owen = fullName(PEOPLE.find(item => item.id === OWEN)!), IT = 'Taylor Brooks';
  const JORDAN = uid(5, 2), AVERY = uid(5, 3), NINA = uid(5, 6), DIEGO = uid(5, 7);
  const held = (value: string, fix: string, holders: Row['holders'], who: string, { setupId = null, company = null }: { setupId?: string | null; company?: string | null } = {}) => row(value, 'IN_USE', { holders,
    heldBy: { count: 2, fix, counted: fix !== 'IT', people: holders.filter(item => fix === 'IT' || item.memberId === who).map(item => ({ memberId: item.memberId, name: item.name, company, setupId })) } });
  const aside = (value: string, why: 'TURNED_OFF' | 'REPLACED', id: string) => { const who = PEOPLE.find(item => item.id === id)!, early = why === 'TURNED_OFF', main = value.includes('@') ? who.companyEmail : who.ringCentral?.replace(/\D/g, '').slice(-10);
    return row(value, 'IN_USE', { holders: [holder(id, ['IT'], { closed: early })], aside: { why, people: [{ memberId: id, name: fullName(who), main: early ? null : main ?? null, lastDay: early ? day(9) : null }] } }); };
  const accounts = [
    ...PEOPLE.filter(item => item.companyEmail && item.status !== 'LEFT').flatMap(item => [item.companyEmail!, item.ringCentral].filter(value => !!value).map(value => item.id === LEAVER
      ? row(value!, 'LEFT_OPEN', { reason: 'ON_REMOVAL', removalId: REMOVAL, holders: [holder(item.id, ['IT'])] }) : row(value!, 'IN_USE', { holders: [holder(item.id, ['IT'])] }))),
    row('(202) 555-0182', 'LEFT_OPEN', { reason: 'NOT_ON_REMOVAL', removalId: REMOVAL, holders: [holder(LEAVER, ['RECORD'])], closing: closing([['(202) 555-0182', true]]) }),
    row('(202) 555-0181', 'LEFT_OPEN', { reason: 'MISSED_BY_REMOVAL', holders: [holder(OWEN, ['RECORD'])], closing: closing([['(202) 555-0181', false]]) }),
    row('former.dispatcher@northwind.example.test', 'LEFT_OPEN', { reason: 'NO_REMOVAL', holders: [holder(OWEN, ['OTHER_COMPANY'])], closing: closing([['former.dispatcher@northwind.example.test', true, ['Northwind DAT']], ['(202) 555-0177', false]], [{ name: owen, company: 'Northwind Freight' }]) }),
    row('loads.pine@cedar.example.test', 'LEFT_OPEN', { reason: 'USED_HERE', holders: [holder(OWEN, ['RECORD'])], users: using }),
    row('loads.north@northwind.example.test', 'NO_OWNER', { reason: 'NO_OWNER', users: using }),
    row('owen.price@cedar.example.test', 'CLOSED', { reason: 'CLOSED_BY_REMOVAL', holders: [holder(OWEN, ['IT'], { closed: true })] }),
    // Section 88: at other companies, kept open for someone here, and kept with nobody needing it now.
    row('loads@harborline.example.test', 'IN_USE', { reason: 'KEPT_FOR', holders: [holder(OWEN, ['OTHER_COMPANY'])], keptFor: using }),
    row('nights@harborline.example.test', 'LEFT_OPEN', { reason: 'KEPT_OPEN', holders: [holder(OWEN, ['OTHER_COMPANY'])], closing: closing([['nights@harborline.example.test', false]], [{ name: owen, company: 'Harbor Line' }]) }),
    row('(202) 555-0183', 'CLOSED', { reason: 'CHECKED', holders: [holder(OWEN, ['RECORD'])], closure: { id: uid(32, 4), version: 1, note: 'number released', by: IT, on: day(0) } }),
    // Section 99: a leaver's own user is on while this number isn't; kept by IT on purpose; someone else's now; and off, while its record is open.
    row('(202) 555-0173', 'CLOSED', { reason: 'CLOSED_BY_REMOVAL', holders: [holder(OWEN, ['IT'], { closed: true })] }),
    row('owen.desk@northwind.example.test', 'LEFT_OPEN', { reason: 'NO_REMOVAL', holders: [holder(OWEN, ['RECORD'])], closing: closing([['owen.desk@northwind.example.test', true]]) }),
    row('owen.loads@bluebird.example.test', 'LEFT_OPEN', { reason: 'NO_REMOVAL', holders: [holder(OWEN, ['RECORD'])], closing: closing([['owen.loads@bluebird.example.test', true]]) }),
    row('owen.nights@bluebird.example.test', 'LEFT_OPEN', { reason: 'NO_REMOVAL', holders: [holder(OWEN, ['OTHER_COMPANY'])], closing: closing([['owen.nights@bluebird.example.test', true, ['Bluebird DAT']]], [{ name: owen, company: 'Bluebird Logistics' }]) }),
    row('owen.price@bluebird.example.test', 'CLOSED', { reason: 'CLOSED_ELSEWHERE', holders: [holder(OWEN, ['OTHER_COMPANY'], { closed: true })], closure: { id: null, version: null, note: null, by: IT, on: day(-1) } }),
    // Slice 8: of people working here, and not theirs to use now: two numbers and an email replaced (two on, one of them kept on by IT, and one off), and an email IT’s finished removal lists before the last day.
    aside('(202) 555-0118', 'REPLACED', JORDAN), aside('(202) 555-0140', 'REPLACED', AVERY), aside('jordan.l@northwind.example.test', 'REPLACED', JORDAN), aside('avery.nights@northwind.example.test', 'TURNED_OFF', AVERY),
    row('dispatch.desk@northwind.example.test', 'MAILBOX', { mailbox: { id: uid(32, 2), note: 'Shared dispatch desk', without: 'NO_OWNER' }, users: using }),
    row('(202) 555-0150', 'MAILBOX', { mailbox: { id: uid(32, 3), note: 'Front desk', without: null } }),
    // Slice 3: a number two people here both have: on an open setup, on a manager's record, at another company, and on finished setups (not counted).
    held('(202) 555-0163', 'RECORD', [holder(AVERY, ['IT']), holder(JORDAN, ['RECORD'])], JORDAN),
    held('(202) 555-0164', 'SETUP', [holder(AVERY, ['IT']), holder(NINA, ['IT'])], NINA, { setupId: uid(14, 6) }),
    held('(202) 555-0165', 'IT', [holder(AVERY, ['IT']), holder(JORDAN, ['IT'])], JORDAN),
    held('(202) 555-0166', 'OTHER_COMPANY', [holder(AVERY, ['IT']), holder(DIEGO, ['OTHER_COMPANY'])], DIEGO, { company: 'Bluebird Logistics' }),
  ].sort((a, b) => a.kind.localeCompare(b.kind) || a.value.localeCompare(b.value));
  const seats = LOAD_BOARD_ACCOUNTS.flatMap(account => loadBoardAccount(account.id)!.using.map(seat => ({ id: `${account.id}-${seat.id}`, accountId: account.id, signInEmail: seat.signInEmail!, status: seat.status, memberId: seat.memberId, name: seat.name,
    memberStatus: seat.memberId === LEAVER ? 'LEFT' : seat.memberStatus, removalId: seat.memberId === LEAVER ? REMOVAL : null })));
  const boards = LOAD_BOARD_ACCOUNTS.map(account => ({ id: account.id, provider: account.provider, name: account.name, placeholder: !!account.placeholder, version: 1, paidSeats: LOAD_BOARD_SEATS[account.id] ?? null,
    billing: account.provider === 'TRUCKSTOP' ? 'PER_SEAT' as const : 'FIXED' as const, company: account.mc, archived: false, used: new Set(seats.filter(seat => seat.accountId === account.id).map(seat => seat.signInEmail)).size }));
  const count = (state: string) => accounts.filter(account => account.state === state).length;
  return { accounts, boards, seats, canChange: true,
    counts: { leftOpen: count('LEFT_OPEN'), noOwner: count('NO_OWNER'), overPaid: boards.filter(board => board.paidSeats !== null && board.used > board.paidSeats).length, seatsLeft: seats.filter(seat => seat.memberStatus === 'LEFT').length } };
}
export const itTargets = (): ItTargets => ({ setupDays: 3, accountDays: 3, signInDays: 1, seatDays: 2, version: 1, updatedAt: null, updatedBy: null });
export function itCover(): ItCover {
  const staff = users();
  const pick = (role: string) => staff.filter(user => user.role === role).map(user => ({ id: user.id, name: `${user.firstName} ${user.lastName}`, role: user.role, telegram: true }));
  return { itPeople: pick('IT_SPECIALIST'), itSpecialists: pick('IT_SPECIALIST').length, itConnected: pick('IT_SPECIALIST').length, gms: pick('GENERAL_MANAGER'), emergency: [] };
}
