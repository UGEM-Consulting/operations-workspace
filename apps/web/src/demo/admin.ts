// Admin answers (phase 3): Lists' load board accounts, Telegram groups and alert routes, Staff accounts, Settings and
// Keeping records, from the fictional world.
import type { StaffUser } from '@/lib/auth';
import type { AccountList, AccountPage } from '@/features/load-boards/accounts';
import type { SeatPerson } from '@/features/load-boards/seats';
import type { TelegramData } from '@/features/telegram/groups';
import type { DueList, RetentionOverview, RetentionRun } from '@/features/retention/retention';
import type { StaffSecurity } from '@/lib/api-schemas';
import { LOAD_BOARD_ACCOUNTS } from './dispatch.ts';
import { MCS, PEOPLE, STAFF, TEAMS, at, day, fullName, midday, placeOf, staffName, uid } from './world.ts';

/** GET lists/load-board-accounts */
export const loadBoardAccounts = (): AccountList => ({
  items: LOAD_BOARD_ACCOUNTS.map(account => ({ id: account.id, name: account.name, provider: account.provider, placeholder: false, archived: false, version: 1, mcId: MCS.find(mc => mc.name === account.mc)?.id ?? null, mc: account.mc,
    mcArchived: false, companyName: null, people: PEOPLE.filter(item => item.status !== 'LEFT' && (item.loadBoards ?? []).includes(account.provider === 'DAT' ? 'DAT' : 'Truckstop') && placeOf(item).mc?.name === account.mc).length })),
  counts: { active: LOAD_BOARD_ACCOUNTS.length, archived: 0 }, mcs: MCS.map(mc => ({ id: mc.id, name: mc.name, archived: false })),
});
/** GET lists/load-board-accounts/:id: who holds a seat on it now. */
export function loadBoardAccount(id: string): AccountPage | null {
  const account = LOAD_BOARD_ACCOUNTS.find(entry => entry.id === id);
  if (!account) return null;
  const word = account.provider === 'DAT' ? 'DAT' : 'Truckstop';
  const using = PEOPLE.filter(item => item.status !== 'LEFT' && (item.loadBoards ?? []).includes(word) && placeOf(item).mc?.name === account.mc).map((item, index) => ({ id: `${item.id}-seat${index}`, memberId: item.id, name: fullName(item),
    position: item.position, supportType: item.supportType ?? 'SUPPORT', memberStatus: item.status, signInEmail: item.companyEmail ?? item.personalEmail, status: 'ACTIVE' as const, startedAt: midday(item.joined + 5), suspendedAt: null, endedAt: null, endedHow: null,
    version: 1, mcName: account.mc, teamName: placeOf(item).team?.name ?? null, sharedWith: [] }));
  return { account: { id: account.id, provider: account.provider, name: account.name, mc: account.mc, companyName: null, placeholder: false, archived: false, version: 1 }, using, history: [] };
}
export const seatPeople = (): SeatPerson[] => PEOPLE.filter(item => item.status !== 'LEFT').map(item => ({ id: item.id, name: fullName(item), companyEmail: item.companyEmail ?? null,
  seatEmails: item.companyEmail ? [{ email: item.companyEmail, label: 'Company email' }] : [] }));

/** GET telegram/groups: the linked department and team groups, and where each alert goes. */
export function telegramGroups(): TelegramData {
  const group = (n: number, title: string, purpose: TelegramData['groups'][number]['purpose'], team?: typeof TEAMS[number]) => ({ id: uid(23, n), title, purpose, teamId: team?.id ?? null, team: team?.name ?? null,
    linkedAt: at(-60 + n), linkedBy: staffName('admin'), lastMessageAt: at(-n % 3, -2), lostAt: n === 7 ? at(-4) : null });
  return { available: true, botUsername: 'ugem_demo_bot', teams: TEAMS.map(team => ({ id: team.id, name: team.name })),
    groups: [group(1, 'UGEM IT', 'IT'), group(2, 'Safety team', 'SAFETY'), group(3, 'Dispatch managers', 'DISPATCH_MANAGERS'), group(4, 'Onboarding and offboarding', 'ONBOARDING'),
      ...TEAMS.filter(team => team.telegram).map((team, index) => group(5 + index, team.telegram!, 'TEAM', team))],
    routes: [
      { alert: 'REVIEW_WAITING', label: 'An application is waiting for review', people: 'Its manager', group: 'Dispatch managers', choices: ['PEOPLE', 'GROUP', 'BOTH'], sendTo: 'PEOPLE', groupLinked: true },
      { alert: 'IT_SETUP_WAITING', label: 'IT setup is waiting', people: 'Every IT specialist, else every administrator', group: 'IT', choices: ['PEOPLE', 'GROUP', 'BOTH'], sendTo: 'GROUP', groupLinked: true },
      { alert: 'IT_REMOVAL_WAITING', label: 'Someone left: remove their access', people: 'Every IT specialist, else every administrator', group: 'IT', choices: ['PEOPLE', 'GROUP', 'BOTH'], sendTo: 'BOTH', groupLinked: true },
      { alert: 'IT_SIGN_IN_WAITING', label: 'A team lead needs a sign-in', people: 'Every IT specialist, else every administrator', group: 'IT', choices: ['GROUP'], sendTo: 'GROUP', groupLinked: true },
      { alert: 'IT_ACCOUNT', label: 'Company account to close, or a move’s new accounts', people: 'Every IT specialist, else every administrator', group: 'IT', choices: ['PEOPLE', 'GROUP', 'BOTH'], sendTo: 'BOTH', groupLinked: true },
      { alert: 'IT_OVERDUE', label: 'Removals past their day (each business morning)', people: 'Every IT specialist, else every administrator', group: 'IT', choices: ['PEOPLE', 'GROUP', 'BOTH'], sendTo: 'BOTH', groupLinked: true },
      { alert: 'IT_OVERDUE_GM', label: 'Removals a full day overdue (each business morning)', people: 'Every GM', group: 'IT', choices: ['PEOPLE'], sendTo: 'PEOPLE', groupLinked: true },
      { alert: 'SAFETY_WEEKLY', label: 'Safety’s weekly summary', people: 'The Safety Director and the GM', group: 'Safety', choices: ['PEOPLE', 'GROUP', 'BOTH'], sendTo: 'PEOPLE', groupLinked: true },
      { alert: 'ONBOARDING_UPDATES', label: 'Onboarding and offboarding updates', people: null, group: 'Onboarding and offboarding', choices: ['GROUP'], sendTo: 'GROUP', groupLinked: true },
    ] };
}

/** GET users: every staff account, with a team lead's dispatcher record and view-only grants. */
export function users(): (StaffUser & { memberId: string | null; mustChangePassword: boolean; viewAccess: { department: string; withFiles: boolean }[] })[] {
  const extra = [
    { id: uid(3, 9), firstName: 'Devon', lastName: 'Park', email: 'devon.park@example.test', role: 'SAFETY_STAFF' },
    { id: uid(3, 10), firstName: 'Jesse', lastName: 'Ward', email: 'jesse.ward@example.test', role: 'SAFETY_LEAD' },
    { id: uid(3, 11), firstName: 'Lee', lastName: 'Carter', email: 'lee.carter@example.test', role: 'VIEWER' },
  ];
  return [...Object.values(STAFF), ...extra].map(user => ({ ...user, status: user.id === uid(3, 11) ? 'INACTIVE' : 'ACTIVE', mfaEnabled: true, mfaMethod: user.role === 'SYSTEM_ADMIN' ? 'TOTP' as const : 'EMAIL' as const,
    memberId: user.role === 'TEAM_LEAD' ? uid(5, 1) : null, mustChangePassword: false, emergency: false, viewAccess: user.role === 'VIEWER' ? [{ department: 'DISPATCH', withFiles: false }] : [] }));
}
export const securitySettings = () => ({ mfaRequiredFor: 'ADMINS' });

/** GET retention, retention/due and retention/runs: the schedule (deleting off), what is due and the log. */
export const retention = (): RetentionOverview => ({ deleting: false, changedAt: null, changedBy: null, firstDeletion: null, today: day(0), noticeDays: 14,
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

/** GET security (section 67): fictional people with their second step, one locked out, and a short history. */
export function staffSecurity(): StaffSecurity {
  const people = users().map((user, index) => ({ id: user.id, firstName: user.firstName, lastName: user.lastName, email: user.email, role: user.role, status: user.status, emergency: false,
    lastLoginAt: index === 1 ? null : at(-(index % 4)), method: user.mfaEnabled ? user.mfaMethod ?? null : null, devices: user.mfaMethod === 'EMAIL' ? 1 : 0, required: user.role === 'SYSTEM_ADMIN',
    lockedUntil: index === 2 ? new Date(Date.now() + 40 * 60_000).toISOString() : null }));
  const named = (n: number) => `${people[n].firstName} ${people[n].lastName}`;
  return { policy: 'ADMINS', people, events: [
    { id: uid(30, 1), type: 'MFA_LOCKED_OUT', createdAt: at(0, -1), account: named(2), actor: null },
    { id: uid(30, 2), type: 'TRUSTED_DEVICE_USED', createdAt: at(-1), account: named(3), actor: named(3) },
    { id: uid(30, 3), type: 'USER_PASSWORD_SET', createdAt: at(-2), account: named(4), actor: named(0) }] };
}
