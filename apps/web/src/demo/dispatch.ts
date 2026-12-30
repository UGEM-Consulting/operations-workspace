// Dispatch answers built from the fictional world, typed with the web's own types so a new required field fails typecheck.
import type { BringBackOptions, MemberList, MemberOptions, MemberProfile, MemberRow, PaperworkList, TeamDetail, TeamList } from '@/features/dispatch/types';
import type { HistoryEntry, MemberTimeline } from '@/features/dispatch/history';
import type { PromotionRow } from '@/features/dispatch/promotions';
import type { DispatchDriverOptions, DispatchDriverRow } from '@/features/dispatch/drivers';
import type { TeamView } from '@/features/dispatch/my-team';
import type { Added, Checked, ExistingOptions } from '@/features/dispatch/add-existing';
import type { ExistingRow } from '@/features/dispatch/existing-csv';
import { BLUEBIRD, DRIVERS, JOB_TITLES, MCS, PEOPLE, TEAMS, at, byId, day, fullName, leads, midday, onLeave, placeOf, staffName, uid, type Person } from './world.ts';

const dispatcherDrivers = (item: Person) => DRIVERS.filter(driver => (driver.coveredBy ?? driver.dispatcherId) === item.id).length || (item.drivers ?? 0);
const helpersOf = (item: Person) => PEOPLE.filter(other => other.status !== 'LEFT' && other.position === 'SUPPORT'
  && (other.assists?.dispatcherId === item.id || (leads(item) && other.assists?.teamId === item.team?.id)))
  .map(other => ({ id: other.id, name: fullName(other), supportType: other.supportType ?? null, wholeTeam: !!other.assists?.teamId }));

/** One row of the Dispatchers table, with its at-a-glance fields. */
export function memberRow(item: Person): MemberRow {
  const { mc, team } = placeOf(item), dispatcher = byId(item.assists?.dispatcherId ?? ''), lead = team?.leadId ? byId(team.leadId) : undefined;
  const wholeTeam = item.assists?.teamId ? TEAMS.find(entry => entry.id === item.assists!.teamId)!.name : null;
  return {
    id: item.id, firstName: item.firstName, lastName: item.lastName, position: item.position, supportType: item.supportType, status: item.status, version: 3,
    joinedAt: midday(item.joined), leftAt: item.left !== undefined ? midday(item.left) : null, jobTitle: item.jobTitle?.name ?? null, since: item.startKnown === false ? null : midday(item.joined), sinceKnown: item.startKnown !== false,
    mc: mc?.name ?? (item.position === 'DISPATCHER' ? 'No MC yet' : null), mcId: mc?.id ?? null, teamId: team?.id ?? null, team: team?.name ?? null, lead: leads(item),
    leadId: lead?.id ?? null, teamLead: lead ? fullName(lead) : null, jobTitleId: item.jobTitle?.id ?? null, drivers: item.position === 'DISPATCHER' ? dispatcherDrivers(item) : undefined,
    dispatcherId: dispatcher?.id ?? null, dispatcher: dispatcher ? fullName(dispatcher) : null, wholeTeam, addedByHand: !!item.addedByHand, paperworkAccepted: !item.paperwork,
    lastDay: item.lastDay !== undefined ? day(item.lastDay) : null, lastDayPassed: item.lastDay !== undefined ? item.lastDay < 0 : null,
    driversToReassign: item.lastDay !== undefined ? dispatcherDrivers(item) : null, supportsToReassign: item.lastDay !== undefined ? 0 : null, itRemoval: item.lastDay !== undefined ? 'SCHEDULED' : item.status === 'LEFT' ? 'COMPLETED' : null,
    placed: item.position === 'SUPPORT' || !!item.mc, startDateKnown: item.startKnown !== false,
    companyEmail: item.companyEmail ?? null, accountStatus: leads(item) ? 'ACTIVE' : null,
    leave: item.leave ? { firstDay: day(item.leave.firstDay), backOn: day(item.leave.backOn), started: onLeave(item), it: onLeave(item) ? 'SUSPENDED' : 'NONE' } : null,
    ringCentralNumber: item.ringCentral ?? null, ringCentralExtension: item.extension ?? null, telegram: item.telegram ?? null, otherName: item.otherName ?? null,
    shared: item.id === uid(5, 16) ? [{ kind: 'EMAIL', value: 'jordan.lee@northwind.example.test', owner: 'Jordan Lee' }] : null,
    helpers: item.position === 'DISPATCHER' ? helpersOf(item) : null, loadBoards: item.loadBoards ?? null, accountsClosed: item.status === 'LEFT',
    paperworkState: item.paperwork ? { state: item.paperwork, ...(item.paperwork === 'SENT' ? { until: at(11) } : {}) } : null,
  };
}

export const memberOptions = (): MemberOptions => ({
  mcs: MCS.map(mc => ({ id: mc.id, name: mc.name, archived: false })), teams: TEAMS.map(team => ({ id: team.id, name: team.name, mcId: team.mc.id, archived: false })),
  leads: TEAMS.filter(team => team.leadId).map(team => ({ id: team.leadId!, name: fullName(byId(team.leadId!)!) })), jobTitles: JOB_TITLES.map(title => ({ ...title, archived: false })),
  loadBoardAccounts: LOAD_BOARD_ACCOUNTS.filter(account => !account.placeholder).map(account => ({ id: account.id, name: account.name, provider: account.provider, archived: false })),
});
const TAB: Record<string, (row: MemberRow) => boolean> = {
  ONBOARDING: row => row.status === 'ONBOARDING', ACTIVE: row => row.status === 'ACTIVE', ON_LEAVE: row => !!row.leave, LEAVING: row => !!row.lastDay,
  LEFT: row => row.status === 'LEFT', MISSING: row => row.status !== 'LEFT' && (row.startDateKnown === false || (row.position === 'DISPATCHER' && row.placed === false)), ALL: () => true,
};
const matches = (row: MemberRow, search: string) => {
  const wanted = search.trim().toLowerCase(), digits = wanted.replace(/\D/g, '');
  if (!wanted) return true;
  return [fullName(row), row.otherName ?? '', row.companyEmail ?? '', row.telegram ?? ''].some(value => value.toLowerCase().includes(wanted)) || (digits.length >= 3 && (row.ringCentralNumber ?? '').includes(digits));
};
/** GET dispatch/members with the table's query: tab, filters, search, sort and page; with no query, the whole list as an older web reads it. */
export function memberList(query: URLSearchParams): MemberList | { counts: MemberList['counts']; total: number } {
  const rows = PEOPLE.map(memberRow);
  const filtered = rows.filter(row => {
    const want = (key: string) => query.get(key) ?? '';
    if (want('mcId') && row.mcId !== want('mcId')) return false;
    if (want('teamId') && (want('teamId') === 'NONE' ? row.teamId !== null || row.position !== 'DISPATCHER' : row.teamId !== want('teamId'))) return false;
    if (want('leadId') && row.leadId !== want('leadId')) return false;
    if (want('jobTitleId') && row.jobTitleId !== want('jobTitleId')) return false;
    if (want('position') && (want('position') === 'DISPATCHER' ? row.position !== 'DISPATCHER' : (row.supportType ?? 'SUPPORT') !== want('position') || row.position !== 'SUPPORT')) return false;
    if (want('source') && (want('source') === 'ADDED') !== !!row.addedByHand) return false;
    if (want('drivers') && (want('drivers') === 'WITH') !== !!row.drivers) return false;
    return matches(row, want('search'));
  });
  const count = (tab: string) => filtered.filter(TAB[tab]).length;
  const counts = { onboarding: count('ONBOARDING'), active: count('ACTIVE'), onLeave: count('ON_LEAVE'), leaving: count('LEAVING'), left: count('LEFT'), missing: count('MISSING'), all: count('ALL'),
    paperwork: PEOPLE.filter(item => item.paperwork && item.status !== 'LEFT').length };
  const tab = query.get('status') ?? 'ALL';
  if (query.get('only') === 'counts') return { counts, total: filtered.filter(TAB[tab] ?? TAB.ALL).length };
  const sort = query.get('sort') || 'name', direction = query.get('direction') === 'desc' ? -1 : 1;
  const key = (row: MemberRow): string | number => sort === 'mc' ? row.mc ?? '~' : sort === 'team' ? row.team ?? '~' : sort === 'lead' ? row.teamLead ?? '~' : sort === 'drivers' ? row.drivers ?? -1
    : sort === 'since' ? row.since ?? '~' : sort === 'status' ? row.status : `${row.firstName} ${row.lastName}`;
  const ordered = filtered.filter(TAB[tab] ?? TAB.ALL).sort((a, b) => { const x = key(a), y = key(b); return (x < y ? -1 : x > y ? 1 : 0) * direction; });
  const pageSize = Number(query.get('pageSize') ?? 0) || 0, page = Math.max(1, Number(query.get('page') ?? 1) || 1);
  const items = pageSize ? ordered.slice((page - 1) * pageSize, page * pageSize) : ordered;
  const search = query.get('search')?.trim().toLowerCase() ?? '';
  const lead = search ? TEAMS.find(team => team.leadId && fullName(byId(team.leadId)!).toLowerCase() === search) : undefined;
  return { items: items.map(row => ({ ...row, matched: search && !fullName(row).toLowerCase().includes(search) && row.companyEmail?.includes(search) ? { label: 'Company email', value: row.companyEmail } : null })),
    counts, total: ordered.length, page, pageSize: pageSize || ordered.length, options: memberOptions(),
    leadOf: lead ? { id: lead.leadId!, name: fullName(byId(lead.leadId!)!), teamId: lead.id, team: lead.name, count: PEOPLE.filter(item => placeOf(item).team?.id === lead.id).length } : null };
}
/** GET dispatch/members/suggest?q= */
export function memberSuggest(q: string) {
  const wanted = q.trim().toLowerCase(), rows = PEOPLE.map(memberRow).filter(row => matches(row, wanted));
  return { people: rows.slice(0, 8).map(row => ({ id: row.id, firstName: row.firstName, lastName: row.lastName, position: row.position, supportType: row.supportType, status: row.status, lastDay: row.lastDay ?? null,
    leave: row.leave ? { started: row.leave.started } : null, team: row.team, wholeTeam: row.wholeTeam ?? null, lead: row.lead, dispatcher: row.dispatcher ?? null, matched: fullName(row).toLowerCase().includes(wanted) ? null : row.companyEmail ? { label: 'Company email', value: row.companyEmail } : null })),
    teams: TEAMS.filter(team => team.name.toLowerCase().includes(wanted)).map(team => ({ id: team.id, name: team.name, mc: team.mc.name, count: PEOPLE.filter(item => placeOf(item).team?.id === team.id).length })),
    leads: TEAMS.filter(team => team.leadId && fullName(byId(team.leadId)!).toLowerCase().includes(wanted)).map(team => ({ id: team.leadId!, name: fullName(byId(team.leadId!)!), count: PEOPLE.filter(item => placeOf(item).team?.id === team.id).length })),
    total: rows.length };
}

export const LOAD_BOARD_ACCOUNTS = [
  { id: uid(8, 1), name: 'Northwind DAT', provider: 'DAT' as const, mc: 'Northwind Freight', people: 3 },
  { id: uid(8, 2), name: 'Northwind Truckstop', provider: 'TRUCKSTOP' as const, mc: 'Northwind Freight', people: 1 },
  { id: uid(8, 3), name: 'Bluebird DAT', provider: 'DAT' as const, mc: 'Bluebird Logistics', people: 1 },
  { id: uid(8, 4), name: 'Cedar Truckstop', provider: 'TRUCKSTOP' as const, mc: 'Cedar Line Carriers', people: 1 },
  { id: uid(8, 5), name: 'Cedar DAT', provider: 'DAT' as const, mc: 'Cedar Line Carriers', people: 1 },
  { id: uid(8, 6), name: 'Bluebird DAT nights', provider: 'DAT' as const, mc: 'Bluebird Logistics', people: 0 },
  { id: uid(8, 9), name: 'DAT account not recorded', provider: 'DAT' as const, mc: null, people: 0, placeholder: true },
];
/** Section 86: DAT accounts' number of seats (Northwind is over, Bluebird has free ones, Cedar is full, Bluebird nights isn't recorded). */
export const LOAD_BOARD_SEATS: Record<string, number | null> = { [uid(8, 1)]: 2, [uid(8, 3)]: 3, [uid(8, 5)]: 1, [uid(8, 6)]: null };

/** Every change to their record, as the API words the complete History (section 38). */
function timeline(item: Person): MemberTimeline {
  const { mc, team } = placeOf(item), manager = item.managerKey ? staffName(item.managerKey) : staffName('manager');
  const entries: HistoryEntry[] = [
    { id: `${item.id}-joined`, at: midday(item.joined), category: 'WORK' as const, icon: 'user-plus', title: item.addedByHand ? 'Added by hand' : 'Approved and added', by: manager, body: item.addedByHand ? 'From a file of people already working here.' : null, dateOnly: true },
    ...(mc ? [{ id: `${item.id}-placed`, at: midday(item.joined), category: 'WORK' as const, icon: 'building', title: `Started at ${mc.name}${team ? ` in ${team.name}` : ''}`, by: manager, body: null, dateOnly: true }] : []),
    ...(item.companyEmail ? [{ id: `${item.id}-email`, at: at(item.joined + 2, 3), category: 'ACCOUNTS' as const, icon: 'mail', title: 'Company email set up', by: staffName('it'), body: null }] : []),
    ...(item.ringCentral ? [{ id: `${item.id}-rc`, at: at(item.joined + 2, 4), category: 'ACCOUNTS' as const, icon: 'phone', title: 'RingCentral number set up', by: staffName('it'), body: null }] : []),
    ...(item.companyEmail && !item.addedByHand ? [{ id: `${item.id}-it`, at: at(item.joined + 3), category: 'IT' as const, icon: 'check', title: 'IT setup finished', by: staffName('it'), body: null }] : []),
    ...(item.otherName ? [{ id: `${item.id}-names`, at: at(-20), category: 'DETAILS' as const, icon: 'id-card', title: 'Other names changed', by: staffName('manager'), body: null }] : []),
    ...(item.leave ? [{ id: `${item.id}-leave`, at: at(item.leave.firstDay - 7), category: 'AWAY' as const, icon: 'plane', title: 'Leave recorded', by: manager, body: item.leave.reason }] : []),
    ...(item.lastDay !== undefined ? [{ id: `${item.id}-notice`, at: at(-5), category: 'WORK' as const, icon: 'log-out', title: 'Notice recorded', by: manager, body: 'Moving out of state.' }] : []),
    ...(item.left !== undefined ? [{ id: `${item.id}-left`, at: midday(item.left), category: 'WORK' as const, icon: 'log-out', title: 'Left', by: manager, body: item.leftReason ?? null, dateOnly: true }] : []),
    { id: `${item.id}-view`, at: at(-2), category: 'VIEWS' as const, icon: 'eye', title: 'ID photo opened', by: staffName('manager'), body: null },
  ].sort((a, b) => b.at.localeCompare(a.at));
  const counts = { ALL: entries.length, WORK: 0, ACCOUNTS: 0, AWAY: 0, DETAILS: 0, IT: 0, VIEWS: 0 };
  for (const entry of entries) counts[entry.category]++;
  return { entries, counts };
}

/** GET dispatch/members/:id */
/** GET dispatch/members/:id/bring-back: Owen left too long ago to undo, and can be rehired (section 88 names what IT closed). */
export function bringBack(id: string): BringBackOptions | null {
  const item = byId(id);
  if (!item || item.status !== 'LEFT') return null;
  const { mc, team } = placeOf(item);
  return { endedSeats: [], removal: { open: false, completedAt: midday((item.left ?? 0) + 1) },
    undo: { allowed: false, why: 'They left more than 30 days ago. Use Rehire instead.', until: day((item.left ?? 0) + 30), status: 'ACTIVE', restore: [],
      comesBack: { place: null, jobTitle: null, helps: null }, notBack: { drivers: [], supports: [], ledTeams: [], seats: [], sharing: [], otherEmails: [{ company: 'Ridgeline Freight', did: 'ARCHIVED', number: false }] } },
    rehire: { allowed: true, why: null, earliest: day(0), latest: day(90), previous: { position: 'DISPATCHER', mcId: mc?.id ?? null, teamId: team?.id ?? null, jobTitleId: item.jobTitle?.id ?? null, supportsMemberId: null, supportsTeamId: null } },
    email: { value: item.companyEmail!, was: 'ARCHIVED', deletedOn: null, restorableUntil: null, restorable: true, why: null }, ringCentral: { number: item.ringCentral!, extension: null, restorable: true, why: null } };
}
export function memberProfile(id: string): MemberProfile | null {
  const item = byId(id);
  if (!item) return null;
  const row = memberRow(item), { mc, team } = placeOf(item), manager = item.managerKey ? staffName(item.managerKey) : staffName('manager');
  const assignment = mc && item.position === 'DISPATCHER' ? { id: `${item.id}-a1`, startedAt: midday(item.joined), endedAt: item.left !== undefined ? midday(item.left) : null, reason: null, mcId: mc.id, mc: mc.name, mcNumber: mc.number, teamId: team?.id ?? null, team: team?.name ?? null, movedBy: manager } : null;
  const dispatcher = byId(item.assists?.dispatcherId ?? '');
  const lead = TEAMS.find(entry => entry.leadId === item.id);
  return {
    id: item.id, firstName: item.firstName, lastName: item.lastName, position: item.position, supportType: item.supportType, status: item.status, version: 3,
    joinedAt: row.joinedAt, leftAt: row.leftAt, applicationId: item.applicationId ?? null, jobTitle: item.jobTitle ?? null,
    current: item.status === 'LEFT' ? null : assignment, history: assignment ? [assignment] : [], leadOf: lead ? { id: lead.id, name: lead.name } : null,
    accounts: item.companyEmail ? { companyEmail: item.companyEmail, workPhone: item.ringCentral ?? null, ringCentralExtension: item.extension ?? null, completedAt: at(item.joined + 3), done: 6, total: 6 } : item.status === 'ONBOARDING' ? { companyEmail: null, workPhone: null, completedAt: null, done: 2, total: 6 } : null,
    accountsCard: {
      email: { value: item.companyEmail ?? null, source: item.companyEmail ? (item.addedByHand ? { from: 'MANAGER', at: midday(item.joined), by: staffName('manager'), file: true } : { from: 'IT', at: at(item.joined + 3) }) : null },
      number: { value: item.ringCentral ?? null, extension: item.extension ?? null, source: item.ringCentral ? (item.addedByHand ? { from: 'MANAGER', at: midday(item.joined), by: staffName('manager'), file: true } : { from: 'IT', at: at(item.joined + 3) }) : null },
      recorded: !!item.companyEmail, fromIt: !item.addedByHand && !!item.companyEmail,
      setup: item.status === 'ONBOARDING' ? { purpose: 'DISPATCHER', done: 2, total: 6, createdAt: at(item.joined), requestedBy: manager } : null,
    },
    timeline: timeline(item),
    canOpenApplication: !!item.applicationId,
    details: item.applicationId ? { legalFirstName: item.legalFirstName ?? item.firstName, legalLastName: item.legalLastName ?? item.lastName, preferredAmericanFirstName: item.firstName, preferredAmericanLastName: item.lastName,
      personalEmail: item.personalEmail, personalPhoneNumber: item.personalPhone, telegram: item.telegram ?? null, mcName: mc?.name ?? null, teamLead: team?.leadId ? fullName(byId(team.leadId)!) : null, jobTitle: item.jobTitle?.name ?? null, submittedAt: at(item.joined - 2) } : null,
    documents: item.applicationId ? [{ id: `${item.id}-nda`, kind: 'NDA', title: 'Non-disclosure agreement', version: 2, signedAt: at(item.joined - 2) }, { id: `${item.id}-sop`, kind: 'SOP', title: 'Standard operating procedures', version: 3, signedAt: at(item.joined - 2) }] : [],
    photo: !!item.applicationId, idPhoto: !!item.applicationId,
    contacts: item.id === uid(5, 1) ? [{ id: `${item.id}-c1`, kind: 'PHONE', value: '+12025550141', label: 'Second phone', createdAt: at(-30), addedBy: staffName('manager') }] : [],
    activity: [],
    supportOf: dispatcher || item.assists?.teamId ? { id: `${item.id}-s1`, startedAt: midday(item.joined), endedAt: null, reason: null, dispatcherId: dispatcher?.id ?? null, dispatcher: dispatcher ? fullName(dispatcher) : null, dispatcherStatus: dispatcher?.status ?? null,
      wholeTeam: row.wholeTeam ?? null, mc: mc?.name ?? null, team: team?.name ?? null, changedBy: manager } : null,
    supportHistory: [],
    supports: PEOPLE.filter(other => other.assists?.dispatcherId === item.id).map(other => ({ id: other.id, name: fullName(other), supportType: other.supportType, status: other.status, since: midday(other.joined) })),
    otherNames: item.otherName ? [{ id: `${item.id}-n1`, name: item.otherName, mcId: mc?.id ?? null, mc: mc?.name ?? null, companyName: null, note: 'Name on older load confirmations' }] : [],
    loadBoardSeats: (item.loadBoards ?? []).map((provider, index) => {
      const account = LOAD_BOARD_ACCOUNTS.find(entry => entry.mc === mc?.name && (provider === 'DAT' ? entry.provider === 'DAT' : entry.provider === 'TRUCKSTOP')) ?? LOAD_BOARD_ACCOUNTS[0];
      return { id: `${item.id}-seat${index}`, accountId: account.id, account: account.name, provider: account.provider, placeholder: false, signInEmail: item.companyEmail ?? item.personalEmail, status: 'ACTIVE' as const,
        startedAt: midday(item.joined + 5), suspendedAt: null, endedAt: null, endedHow: null, version: 1, sharedWith: [], mc: account.mc, accountsOnly: false };
    }),
    seatEmails: item.companyEmail ? [{ email: item.companyEmail, label: 'Company email' }] : [],
    // Section 88: an email at another company, beside their own (Sam) or their only one (Tessa): marking them as left asks what to do with it.
    companyAccounts: item.id === uid(5, 1) || item.id === uid(5, 13) ? [{ id: uid(88, 9), mcId: BLUEBIRD.id, mc: BLUEBIRD.name, mcArchived: false, companyName: null, nameUsed: null, companyEmail: item.id === uid(5, 1) ? 'sam.rivera@bluebird.example.test' : 'tessa.grant@bluebird.example.test', ringCentralNumber: item.id === uid(5, 13) ? '+12025550187' : null, ringCentralExtension: null, status: 'ACTIVE' as const, closedAt: null, sourceName: null, version: 1, keptFor: [] }]
      // Slice 2: what IT's finished removal left on someone's page: one closed, one kept for a seat, one kept for someone.
      : item.id === uid(5, 12) ? ([['Ridgeline Freight', 'owen.price@ridgeline.example.test', 'CLOSED'], ['Harbor Line', 'loads@harborline.example.test', 'KEPT_FOR_LOAD_BOARDS'], ['Blue Mesa', 'desk@bluemesa.example.test', 'ACTIVE']] as const).map(([companyName, companyEmail, status], index) => ({
        id: uid(88, 20 + index), mcId: null, mc: null, mcArchived: false, companyName, nameUsed: null, companyEmail, ringCentralNumber: null, ringCentralExtension: null, status, closedAt: status === 'CLOSED' ? midday((item.left ?? 0) + 1) : null, sourceName: null, version: 2,
        keptFor: index === 1 ? ['Northwind Truckstop'] : [], keptBy: index ? [{ id: uid(5, 2), name: fullName(byId(uid(5, 2))!), seats: index === 1 ? ['Northwind Truckstop'] : [] }] : [] })) : [],
    accountRequests: item.id === uid(5, 1) ? [{ id: uid(21, 2), kind: 'CLOSE' as const, accountId: uid(88, 9), toMc: null, createdAt: at(-1) }] : [], seatRequests: [],
    // Tessa's number at Bluebird, which a colleague uses too, and one Owen handed over to her when he left: marking her as left names both.
    sharing: { uses: item.id === uid(5, 13) ? [{ id: uid(88, 31), kind: 'RINGCENTRAL' as const, value: '+12025550189', owner: { id: uid(5, 12), name: fullName(byId(uid(5, 12))!) }, since: at(-5), handedOver: true }] : item.id === uid(5, 2) ? [{ id: uid(88, 30), kind: 'RINGCENTRAL' as const, value: '+12025550187', owner: { id: uid(5, 13), name: fullName(byId(uid(5, 13))!) }, since: at(-30), handedOver: false }] : [],
      usedBy: item.id === uid(5, 13) ? [{ kind: 'RINGCENTRAL' as const, value: '+12025550187', users: [{ id: uid(5, 2), name: fullName(byId(uid(5, 2))!) }] }] : [] },
    existing: item.addedByHand ? { sourceName: 'bluebird-team.csv', companyEmail: item.companyEmail ?? null, ringCentralNumber: item.ringCentral ?? null, ringCentralExtension: item.extension ?? null, personalEmail: item.personalEmail, personalPhone: item.personalPhone,
      createdAt: midday(item.joined), acceptedAt: null, addedBy: staffName('manager'), startDateKnown: item.startKnown !== false, periodDateKnown: item.startKnown !== false,
      paper: [{ kind: 'NDA', signedOn: day(item.joined), createdAt: at(item.joined), recordedBy: staffName('manager') }], published: ['NDA', 'SOP'], paperScans: false,
      catchUp: item.paperwork ? { expiresAt: at(11), opened: item.paperwork === 'REVIEW', started: item.paperwork === 'REVIEW', status: item.paperwork === 'REVIEW' ? 'SUBMITTED' : 'INVITED', signed: [], applicationId: null, reference: null,
        canReview: item.paperwork === 'REVIEW', sentAt: at(-3), sentBy: staffName('manager'), startedAt: item.paperwork === 'REVIEW' ? at(-2) : null, accessUntil: at(11), submittedAt: item.paperwork === 'REVIEW' ? at(-1) : null, canReplace: true, withEmail: item.personalEmail } : null } : null,
    leftReason: item.leftReason ?? null, leftBy: item.left !== undefined ? manager : null,
    // Section 62: the leaving reason (fictional).
    leftDecision: item.left !== undefined ? 'THEM' : null, leftCategory: item.left !== undefined ? 'JOB' : null,
    notice: item.lastDay !== undefined ? { id: `${item.id}-notice`, lastDay: day(item.lastDay), reason: 'Moving out of state.', decision: 'THEM', category: 'MOVED', createdAt: at(-5), recordedBy: manager, passed: item.lastDay < 0 } : null,
    driversToReassign: item.lastDay !== undefined ? DRIVERS.filter(driver => driver.dispatcherId === item.id).map(driver => ({ id: driver.id, name: fullName(driver), truck: driver.truck })) : [],
    noticeHistory: [],
    removal: item.lastDay !== undefined ? { id: `${item.id}-removal`, dueOn: day(item.lastDay), dueDay: day(item.lastDay), scheduled: true, removeNowAt: null, completedAt: null, emailAfter: 'FORWARD', forwardTo: manager, numberOutcome: null, emailAction: 'ARCHIVE', done: 0, total: 6, tasks: [] }
      : item.status === 'LEFT' ? { id: `${item.id}-removal`, dueOn: day(item.left ?? 0), completedAt: midday((item.left ?? 0) + 1), emailAfter: 'SUSPEND', forwardTo: null, numberOutcome: 'KEPT', emailAction: 'ARCHIVE', emailDone: 'ARCHIVED', done: 6, total: 6, tasks: [] } : null,
    leave: item.leave ? { id: `${item.id}-leave`, firstDay: day(item.leave.firstDay), backOn: day(item.leave.backOn), reason: item.leave.reason, emailWhileAway: 'AUTO_REPLY', callsWhileAway: 'FORWARD', changes: [],
      startedAt: onLeave(item) ? midday(item.leave.firstDay) : null, endedAt: null, endedHow: null, createdAt: at(item.leave.firstDay - 7), recordedBy: manager, forwardTo: manager, started: onLeave(item),
      suspend: { id: `${item.id}-suspend`, kind: 'SUSPEND', dueOn: day(item.leave.firstDay), completedAt: at(item.leave.firstDay), cancelledAt: null, done: 3, total: 3, tasks: [] },
      covers: DRIVERS.filter(driver => driver.dispatcherId === item.id && driver.coveredBy).map(driver => ({ driverId: driver.id, driver: fullName(driver), truck: driver.truck, cover: fullName(byId(driver.coveredBy!)!), coverTeam: byId(driver.coveredBy!)!.team?.name ?? null, started: true, with: null, stays: false })), uncovered: [] } : null,
    leaveHistory: [], corrections: [], returns: [],
    bringBack: item.status === 'LEFT' ? { undoUntil: day((item.left ?? 0) + 30), canUndo: false, canRehire: true, rehireWhy: null } : null,
    signIn: lead ? { status: 'ACTIVE', request: null } : null,
  };
}

/** GET dispatch/teams */
export const teamList = (): TeamList => ({
  items: TEAMS.map(team => ({ id: team.id, name: team.name, version: 2, archived: false, mc: { id: team.mc.id, name: team.mc.name }, lead: team.leadId ? { id: team.leadId, name: fullName(byId(team.leadId)!) } : null,
    members: PEOPLE.filter(item => item.position === 'DISPATCHER' && item.team?.id === team.id && item.status === 'ACTIVE').length,
    onboarding: PEOPLE.filter(item => item.team?.id === team.id && item.status === 'ONBOARDING').length,
    wholeTeam: PEOPLE.filter(item => item.assists?.teamId === team.id).length,
    helpers: PEOPLE.filter(item => item.position === 'SUPPORT' && item.status !== 'LEFT' && placeOf(item).team?.id === team.id).length })),
  counts: { active: TEAMS.length, archived: 0 },
});
/** GET dispatch/teams/:id */
export function teamDetail(id: string): TeamDetail | null {
  const team = TEAMS.find(entry => entry.id === id);
  if (!team) return null;
  const here = PEOPLE.filter(item => item.status !== 'LEFT');
  const base = (item: Person) => ({ id: item.id, firstName: item.firstName, lastName: item.lastName, status: item.status, position: item.position, supportType: item.supportType, version: 3, photo: !!item.applicationId,
    lastDay: item.lastDay !== undefined ? day(item.lastDay) : null, onLeaveUntil: onLeave(item) ? day(item.leave!.backOn) : null });
  const dispatchers = here.filter(item => item.position === 'DISPATCHER' && item.team?.id === team.id);
  return { id: team.id, name: team.name, version: 2, archived: false, leadId: team.leadId, mc: { id: team.mc.id, name: team.mc.name, archived: false },
    dispatchers: dispatchers.map(item => ({ ...base(item), jobTitle: item.jobTitle?.name ?? null, drivers: dispatcherDrivers(item), companyEmail: item.companyEmail ?? null, accountStatus: leads(item) ? 'ACTIVE' : null })),
    helpers: here.filter(item => item.position === 'SUPPORT' && (item.assists?.teamId === team.id || dispatchers.some(other => other.id === item.assists?.dispatcherId)))
      .map(item => ({ ...base(item), dispatcherId: item.assists?.dispatcherId ?? null, teamId: item.assists?.teamId ?? null })),
    telegramGroup: team.telegram ? { title: team.telegram, linkedAt: at(-60), linkedBy: staffName('admin'), lostAt: null, latestAnnouncement: team.id === TEAMS[0].id ? { id: uid(9, 1), createdAt: at(-1, -3), authorName: staffName('manager') } : null } : null };
}

/** GET dispatch/paperwork */
export function paperwork(): PaperworkList {
  const rows = PEOPLE.filter(item => item.addedByHand && item.status !== 'LEFT').map(item => {
    const { mc, team } = placeOf(item);
    return { id: item.id, firstName: item.firstName, lastName: item.lastName, position: item.position, supportType: item.supportType, mc: mc?.name ?? null, team: team?.name ?? null, dispatcher: null, personalEmail: item.personalEmail,
      state: item.paperwork === 'REVIEW' ? 'WAITING' as const : item.paperwork === 'SENT' ? 'SENT' as const : 'FINISHED' as const, linkExpired: false, linkExpiresAt: at(11),
      nda: { state: 'PAPER' as const, signedOn: day(item.joined) }, sop: { state: 'TO_SIGN' as const, signedOn: null }, applicationId: null, canReview: item.paperwork === 'REVIEW',
      sentAt: at(-3), sentBy: staffName('manager'), startedAt: item.paperwork === 'REVIEW' ? at(-2) : null, accessUntil: at(11), submittedAt: item.paperwork === 'REVIEW' ? at(-1) : null, canReplace: true };
  });
  return { items: rows, counts: { toCreate: 0, sent: rows.filter(row => row.state === 'SENT').length, waiting: rows.filter(row => row.state === 'WAITING').length, finished: rows.filter(row => row.state === 'FINISHED').length } };
}

/** GET dispatch/summary (the dashboard's Dispatch row). */
export function dispatchSummary() {
  const rows = PEOPLE.map(memberRow);
  return { leaving: rows.filter(row => row.lastDay).length, onLeave: rows.filter(row => row.leave?.started).length, missingDetails: rows.filter(TAB.MISSING).length, onboarding: rows.filter(row => row.status === 'ONBOARDING').length,
    nextLastDay: rows.map(row => row.lastDay).filter(Boolean).sort()[0] ?? null, nextBack: rows.map(row => row.leave?.backOn).filter(Boolean).sort()[0] ?? null,
    setups: 1, removals: 0, promotions: promotions().items.filter(row => row.status === 'PENDING').length, oldestPromotion: at(-4), paperworkToReview: PEOPLE.filter(item => item.paperwork === 'REVIEW').length, seatAsks: 0, seatAskPeople: [] };
}

/** GET dispatch/promotions */
export function promotions(): { items: PromotionRow[] } {
  const zoe = byId(uid(5, 15))!, kai = byId(uid(5, 16))!, diego = byId(uid(5, 7))!, jordan = byId(uid(5, 2))!;
  return { items: [
    { id: uid(10, 1), status: 'PENDING', reason: 'Zoe has covered Diego’s loads on weekends for six months and knows the Bluebird lanes.', note: null, version: 1, createdAt: at(-4), decidedAt: null, itRequestId: null,
      supportId: zoe.id, support: fullName(zoe), supportType: 'SUPPORT', dispatcherId: diego.id, dispatcher: fullName(diego), mcId: diego.mc!.id, mc: diego.mc!.name, dispatcherPlaced: true, teamId: diego.team!.id, team: diego.team!.name, requestedBy: fullName(diego), decidedBy: null },
    { id: uid(10, 2), status: 'DECLINED', reason: 'Ready to take on two drivers of his own.', note: 'Let’s look again after the holidays, once he has three months with Jordan.', version: 2, createdAt: at(-30), decidedAt: at(-28), itRequestId: null,
      supportId: kai.id, support: fullName(kai), supportType: 'SUPPORT', dispatcherId: jordan.id, dispatcher: fullName(jordan), mcId: jordan.mc!.id, mc: jordan.mc!.name, dispatcherPlaced: true, teamId: jordan.team!.id, team: jordan.team!.name, requestedBy: 'Sam Rivera', decidedBy: staffName('manager') },
  ] };
}

const driverRow = (driver: typeof DRIVERS[number]): DispatchDriverRow => {
  const assigned = byId(driver.coveredBy ?? driver.dispatcherId ?? ''), owner = byId(driver.dispatcherId ?? ''), place = assigned ? placeOf(assigned) : null;
  return { id: driver.id, firstName: driver.firstName, lastName: driver.lastName, phone: driver.phone, driverType: driver.driverType as DispatchDriverRow['driverType'], licenseType: driver.licenseType as DispatchDriverRow['licenseType'], version: 2,
    clearedAt: midday(driver.since - 3), clearedBy: staffName('safetyManager'), onHold: !!driver.onHold, gettingReady: driver.since > -5,
    assignment: assigned && place?.mc ? { mcId: place.mc.id, mc: place.mc.name, memberId: assigned.id, dispatcher: fullName(assigned), teamId: place.team?.id ?? null, team: place.team?.name ?? null, truck: driver.truck, startedAt: midday(driver.since), unitId: null, trailerId: null, trailer: null,
      covering: driver.coveredBy && owner ? { for: fullName(owner), until: day(owner.leave?.backOn ?? 0) } : null } : null };
};
/** GET dispatch/drivers, or team/drivers for the team lead's teams. */
export function dispatchDrivers(lead = false): { items: DispatchDriverRow[] } {
  const teams = lead ? TEAMS.filter(team => team.leadId === uid(5, 1)).map(team => team.id) : null;
  return { items: DRIVERS.map(driverRow).filter(row => !teams || !row.assignment || teams.includes(row.assignment.teamId ?? '')) };
}
export function driverOptions(lead = false): DispatchDriverOptions {
  const teams = lead ? TEAMS.filter(team => team.leadId === uid(5, 1)).map(team => team.id) : null;
  return { mcs: MCS.map(mc => ({ id: mc.id, name: mc.name, mcNumber: mc.number, archived: false,
    dispatchers: PEOPLE.filter(item => item.position === 'DISPATCHER' && item.status === 'ACTIVE' && item.mc?.id === mc.id && item.lastDay === undefined && !onLeave(item) && (!teams || teams.includes(item.team?.id ?? '')))
      .map(item => ({ id: item.id, name: fullName(item), teamId: item.team?.id ?? null, team: item.team?.name ?? null })) })).filter(mc => mc.dispatchers.length),
    units: [] };
}

/** GET team: the team lead's own team (Sam Rivera leads Falcon). */
export function leadTeam(): TeamView {
  const team = TEAMS[0], contacts = (item: Person) => ({ companyEmail: item.companyEmail ?? null, ringCentralNumber: item.ringCentral ?? null, ringCentralExtension: item.extension ?? null, telegram: item.telegram ?? null, shared: null });
  const dispatchers = PEOPLE.filter(item => item.position === 'DISPATCHER' && item.team?.id === team.id && item.status !== 'LEFT');
  return { teams: [{ id: team.id, name: team.name, mc: team.mc.name }],
    dispatchers: dispatchers.map(item => ({ id: item.id, name: fullName(item), status: item.status, teamId: team.id, jobTitle: item.jobTitle?.name ?? null, lead: leads(item), lastDay: null, lastDayPassed: false, contacts: contacts(item) })),
    supports: PEOPLE.filter(item => item.position === 'SUPPORT' && dispatchers.some(other => other.id === item.assists?.dispatcherId)).map(item => ({ id: item.id, name: fullName(item), status: item.status, dispatcherId: item.assists?.dispatcherId ?? null,
      since: midday(item.joined), supportType: item.supportType, pending: null, hasApplication: !!item.applicationId, contacts: contacts(item) })),
    requests: [{ id: uid(10, 2), status: 'DECLINED', reason: 'Ready to take on two drivers of his own.', note: 'Let’s look again after the holidays, once he has three months with Jordan.', createdAt: at(-30), decidedAt: at(-28), support: 'Kai Morales' }] };
}

/** Rows from a file, for Add existing dispatchers: an MC the lists don't have needs a choice, and a start date that isn't one is a problem. */
const rowsOf = (body: Record<string, unknown>) => (Array.isArray(body.rows) ? body.rows : []) as ExistingRow[];
function existingRow(row: ExistingRow): Checked['rows'][number] {
  const known = !row.mc || row.mc === 'No MC yet' || MCS.some(mc => mc.name.toLowerCase() === row.mc!.trim().toLowerCase()), dated = !row.startedOn || !Number.isNaN(Date.parse(row.startedOn));
  return { row: row.row, name: [row.firstName, row.lastName].filter(Boolean).join(' '), position: /support|updater/i.test(row.position ?? '') ? 'SUPPORT' : 'DISPATCHER', status: !dated ? 'PROBLEM' : known ? 'READY' : 'CHOICE',
    problems: dated ? [] : [`Started on “${row.startedOn}” isn’t a date.`], sameName: false };
}
/** POST dispatch/existing/check: nothing is kept. */
export function existingCheck(body: Record<string, unknown>): Checked {
  const from = rowsOf(body), rows = from.map(existingRow), count = (status: string) => rows.filter(row => row.status === status).length;
  const unknown = from.filter((_, index) => rows[index].status === 'CHOICE');
  return { rows, choices: [...new Set(unknown.map(row => row.mc!.trim()))].map(text => ({ field: 'mc' as const, text, rows: unknown.filter(row => row.mc!.trim() === text).map(row => row.row) })),
    counts: { ready: count('READY'), choice: count('CHOICE'), problem: count('PROBLEM'), already: 0 } };
}
/** POST dispatch/existing/add: each row added opens someone who is there; nothing is kept. */
export function existingAdd(body: Record<string, unknown>): Added {
  const rows = rowsOf(body).map(existingRow), ready = rows.filter(row => row.status === 'READY'), someone = PEOPLE.find(item => item.position === 'DISPATCHER' && item.status !== 'LEFT')!;
  return { added: ready.length, members: ready.map(row => ({ row: row.row, id: someone.id })), left: rows.filter(row => row.status !== 'READY').map(({ row, name, status, problems }) => ({ row, name, status, problems })) };
}

/** GET dispatch/existing/options: the lists Add one person picks from (section 58: it opens over Dispatchers). */
export function existingOptions(): ExistingOptions {
  return { mcs: MCS.map(mc => ({ id: mc.id, name: mc.name })), archivedMcs: [], accountsOnlyMcs: [], archivedTeams: [], loadBoardAccounts: [],
    teams: TEAMS.map(team => ({ id: team.id, name: team.name, mcId: team.mc.id, lead: team.leadId ? fullName(byId(team.leadId)!) : null })),
    jobTitles: JOB_TITLES.map(title => ({ id: title.id, name: title.name })),
    dispatchers: PEOPLE.filter(item => item.position === 'DISPATCHER' && item.status !== 'LEFT').map(item => ({ id: item.id, name: fullName(item), mc: item.mc?.name ?? null })) };
}
