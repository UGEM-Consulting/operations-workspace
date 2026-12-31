// Sidebar counts, notifications, the top bar search and team announcements, for the chosen demo role.
import type { AnnouncementDetail, AnnouncementOptions, AnnouncementRow } from '@/features/announcements/shared';
import type { Notifications } from '@/features/it/types';
import { DRIVERS, PEOPLE, STAFF, TEAMS, at, fullName, uid } from './world.ts';
import { memberRow, promotions } from './dispatch.ts';
import { reviewQueue, reviewSummary } from './onboarding.ts';
import { deciding, due as dueList, expiring } from './safety.ts';
import { openItWork } from './it.ts';
import { LOAD_RECOVERY_ROLES } from './access.ts';
import { insuranceCounts } from './insurance.ts';
import { ROWS } from './load-recovery.ts';

/** GET workspace/counts: what waits for this role, by menu key. */
export function workspaceCounts(role: string, userId: string) {
  const navigation: Record<string, number> = {};
  if (['SYSTEM_ADMIN', 'GENERAL_MANAGER', 'DISPATCHER_MANAGER'].includes(role)) {
    navigation.applications = reviewSummary(role, userId).awaitingReview;
    navigation.promotions = promotions().items.filter(row => row.status === 'PENDING').length;
    navigation.dispatchdrivers = DRIVERS.filter(driver => !driver.dispatcherId && !driver.onHold).length;
  }
  if (['SYSTEM_ADMIN', 'GENERAL_MANAGER', 'IT_SPECIALIST'].includes(role)) navigation.it = openItWork();
  if (['SYSTEM_ADMIN', 'GENERAL_MANAGER', 'SAFETY_MANAGER', 'SAFETY_LEAD'].includes(role)) navigation.drivers = deciding(role, userId);
  if (['SYSTEM_ADMIN', 'GENERAL_MANAGER', 'SAFETY_MANAGER', 'SAFETY_STAFF'].includes(role)) {
    // As the API adds it up: documents, renewal scans whose document isn't listed, unit dates, yearly reviews, test follow-ups and open incidents.
    const due = expiring(), reviews = dueList(role, userId), unlisted = (due.scans ?? []).filter(scan => !due.items.some(item => item.driverId === scan.driverId && item.kind === scan.kind)).length;
    navigation.expiring = due.items.length + unlisted + (due.units?.items.length ?? 0) + reviews.items.length + (reviews.tests?.length ?? 0) + (reviews.incidents?.length ?? 0);
  }
  if (['SYSTEM_ADMIN', 'GENERAL_MANAGER', 'INSURANCE_CLAIMS_MANAGER'].includes(role)) Object.assign(navigation, insuranceCounts());
  if (LOAD_RECOVERY_ROLES.includes(role)) navigation.loadrecovery = ROWS.filter(item => ['NEW', 'AMOUNTS'].includes(item.status)).length;
  if (role === 'TEAM_LEAD') navigation.teamdrivers = DRIVERS.filter(driver => !driver.dispatcherId && !driver.onHold).length;
  return { navigation, unreadNotifications: ['SYSTEM_ADMIN', 'GENERAL_MANAGER', 'DISPATCHER_MANAGER', 'SAFETY_MANAGER', 'SAFETY_LEAD', 'SAFETY_STAFF'].includes(role) ? notifications(role).unread : null };
}

/** GET notifications: IT finishing a setup and other portal notices for the manager. */
export function notifications(role = 'SYSTEM_ADMIN'): Notifications {
  // Safety's bell (section 59): what others did about a driver that Safety waits on.
  if (['SAFETY_MANAGER', 'SAFETY_LEAD', 'SAFETY_STAFF'].includes(role)) return { unread: 2, items: [
    { id: uid(13, 11), kind: 'DRIVER_RENEWAL_SENT', requestId: null, applicationId: null, driverId: uid(6, 9), displayName: 'Noah Bennett', createdAt: at(0, -2), readAt: null },
    { id: uid(13, 12), kind: 'DRIVER_DISPATCH_CHANGED', requestId: null, applicationId: null, driverId: uid(6, 8), displayName: 'Marta Kowalski', createdAt: at(-1, -1), readAt: null },
    { id: uid(13, 13), kind: 'ACKNOWLEDGEMENT_SIGNED', requestId: null, applicationId: null, driverId: uid(6, 7), displayName: 'Luis Ferreira', createdAt: at(-3), readAt: at(-2) },
  ] };
  return { unread: 2, items: [
    { id: uid(13, 1), kind: 'IT_COMPLETED', requestId: uid(14, 1), applicationId: uid(7, 15), memberId: uid(5, 15), displayName: 'Zoe Patel', createdAt: at(0, -3), readAt: null },
    { id: uid(13, 2), kind: 'IT_SEAT_DONE', requestId: null, applicationId: null, memberId: uid(5, 1), displayName: 'Sam Rivera', createdAt: at(-1, -2), readAt: null, seat: { status: 'DONE', kind: 'ADD' } },
    { id: uid(13, 3), kind: 'IT_COMPLETED', requestId: uid(14, 2), applicationId: uid(7, 3), memberId: uid(5, 3), displayName: 'Avery Chen', createdAt: at(-6), readAt: at(-5) },
    { id: uid(13, 4), kind: 'IT_SEAT_DONE', requestId: null, applicationId: null, memberId: uid(5, 9), displayName: 'Leo Novak', createdAt: at(-7), readAt: at(-7), seat: { status: 'CANT', kind: 'ADD' } },
    { id: uid(13, 5), kind: 'IT_SUSPEND_COMPLETED', requestId: null, applicationId: null, memberId: uid(5, 1), displayName: 'Sam Rivera', createdAt: at(-9), readAt: at(-9) },
    { id: uid(13, 6), kind: 'IT_ACCOUNT_COMPLETED', requestId: null, applicationId: null, memberId: uid(5, 14), displayName: 'Ethan Brooks', createdAt: at(-12), readAt: at(-11) },
  ] };
}

/** GET search?q=: grouped, limited to what the role may open. */
export function search(q: string, role: string, userId: string) {
  const wanted = q.trim().toLowerCase(), dispatch = ['SYSTEM_ADMIN', 'GENERAL_MANAGER', 'DISPATCHER_MANAGER'].includes(role), safety = ['SYSTEM_ADMIN', 'GENERAL_MANAGER', 'SAFETY_MANAGER', 'SAFETY_STAFF'].includes(role);
  const groups = [];
  if (dispatch) {
    const people = PEOPLE.map(memberRow).filter(row => fullName(row).toLowerCase().includes(wanted) || (row.otherName ?? '').toLowerCase().includes(wanted)).slice(0, 6);
    if (people.length) groups.push({ key: 'dispatchers', label: 'Dispatchers', items: people.map(row => ({ id: row.id, name: fullName(row), meta: row.position === 'SUPPORT' ? `Support · ${row.dispatcher ?? row.wholeTeam ?? ''}` : [row.mc, row.team].filter(Boolean).join(' · '),
      status: row.status === 'LEFT' ? { label: 'Left', tone: 'neutral' } : row.lastDay ? { label: 'Leaving', tone: 'warning' } : row.status === 'ONBOARDING' ? { label: 'Onboarding', tone: 'info' } : { label: 'Active', tone: 'success' }, href: `/dispatch/dispatchers/${row.id}` })) });
    const teams = TEAMS.filter(team => team.name.toLowerCase().includes(wanted));
    if (teams.length) groups.push({ key: 'teams', label: 'Teams', items: teams.map(team => ({ id: team.id, name: team.name, meta: team.mc.name, status: null, href: `/dispatch/teams/${team.id}` })) });
    const applications = reviewQueue(new URLSearchParams({ status: 'ALL', search: wanted, pageSize: '5' }), role, userId).items.filter(item => item.submittedAt && item.status !== 'APPROVED');
    if (applications.length) groups.push({ key: 'applications', label: 'Applications', items: applications.map(item => ({ id: item.id, name: `${item.fields.preferredAmericanFirstName} ${item.fields.preferredAmericanLastName}`, meta: item.mcName || 'Application', status: { label: item.status === 'CHANGES_REQUESTED' ? 'Changes requested' : item.status === 'REJECTED' ? 'Rejected' : 'Awaiting review', tone: 'info' }, href: `/onboarding/applications/${item.id}` })) });
  }
  if (dispatch || safety) {
    const drivers = DRIVERS.filter(driver => fullName(driver).toLowerCase().includes(wanted));
    if (drivers.length) groups.push({ key: 'drivers', label: 'Drivers', items: drivers.map(driver => ({ id: driver.id, name: fullName(driver), meta: driver.truck ? `Truck ${driver.truck}` : 'Driver', status: { label: 'Cleared', tone: 'success' }, href: safety ? `/safety/drivers/${driver.id}` : '/dispatch/drivers' })) });
  }
  return { groups };
}

const ANNOUNCEMENTS: AnnouncementDetail[] = [
  { id: uid(9, 1), text: 'Reminder: the Thanksgiving week schedule is pinned in this group. Please confirm your coverage with Sam by Friday.', authorName: fullName(STAFF.manager), authorRole: 'Dispatch manager', createdAt: at(-1, -3),
    takenBackAt: null, takenBackBy: null, takeBackReason: null, canTakeBack: true,
    deliveries: [{ id: uid(9, 11), team: 'Falcon', teamId: TEAMS[0].id, groupTitle: TEAMS[0].telegram, status: 'SENT', sentAt: at(-1, -3), takenBackAt: null, failureCode: null }] },
  { id: uid(9, 2), text: 'New load board rules from Monday: post every reload within 15 minutes of delivery.', authorName: fullName(STAFF.manager), authorRole: 'Dispatch manager', createdAt: at(-6),
    takenBackAt: null, takenBackBy: null, takeBackReason: null, canTakeBack: false,
    deliveries: TEAMS.filter(team => team.telegram).map((team, index) => ({ id: uid(9, 20 + index), team: team.name, teamId: team.id, groupTitle: team.telegram, status: index === 2 ? 'FAILED' as const : 'SENT' as const, sentAt: index === 2 ? null : at(-6), takenBackAt: null, failureCode: index === 2 ? 'FORBIDDEN' : null })) },
  { id: uid(9, 3), text: 'Typo in the earlier message — please ignore.', authorName: 'Sam Rivera', authorRole: 'Team lead', createdAt: at(-9),
    takenBackAt: at(-9, 1), takenBackBy: 'Sam Rivera', takeBackReason: 'Sent to the wrong team', canTakeBack: false,
    deliveries: [{ id: uid(9, 31), team: 'Falcon', teamId: TEAMS[0].id, groupTitle: TEAMS[0].telegram, status: 'TAKEN_BACK', sentAt: at(-9), takenBackAt: at(-9, 1), failureCode: null }] },
];
const forLead = (role: string) => role === 'TEAM_LEAD' ? (item: AnnouncementDetail) => item.deliveries.some(delivery => delivery.teamId === TEAMS[0].id) : () => true;
export function announcementList(role: string): { items: AnnouncementRow[] } {
  return { items: ANNOUNCEMENTS.filter(forLead(role)).map(item => ({ id: item.id, text: item.text, authorName: item.authorName, authorRole: item.authorRole, createdAt: item.createdAt, takenBackAt: item.takenBackAt,
    teams: item.deliveries.map(delivery => delivery.team), delivered: item.deliveries.filter(delivery => delivery.status === 'SENT').length, groups: item.deliveries.length, sending: 0 })) };
}
export const announcementDetail = (id: string, role: string) => ANNOUNCEMENTS.filter(forLead(role)).find(item => item.id === id) ?? null;
export function announcementOptions(role: string): AnnouncementOptions {
  const lead = role === 'TEAM_LEAD';
  return { available: true, maxLength: 1000, from: lead ? 'Sam Rivera, Team lead' : `${fullName(STAFF.manager)}, Dispatch manager`,
    teams: TEAMS.filter(team => !lead || team.leadId === uid(5, 1)).map(team => ({ id: team.id, name: team.name, mcId: team.mc.id, mc: team.mc.name, linked: !!team.telegram, groupTitle: team.telegram })) };
}
