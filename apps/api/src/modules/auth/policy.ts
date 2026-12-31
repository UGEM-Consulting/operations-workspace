import { ForbiddenException, SetMetadata } from '@nestjs/common';
import { CLAIMS_ROLES, Role, User, UserStatus, everyRecord } from '../users/user.entity';
import type { ViewDepartment, ViewGrant } from '../users/view-access';
import type { MfaStage } from './session';
export const PUBLIC = 'auth:public';
export const ROLES = 'auth:roles';
export const Public = () => SetMetadata(PUBLIC, true);
export const Roles = (...roles: Role[]) => SetMetadata(ROLES, roles);
export const RUNS_RECOVERIES = 'auth:runs-recoveries';
/** Section 102: these routes also take someone whose account can also run load recoveries. The roles stay as they are; the service checks again. */
export const OrRunsLoadRecoveries = () => SetMetadata(RUNS_RECOVERIES, true);
export const MFA_STAGES = 'auth:mfa-stages';
/** Also admits a half-signed-in session at these stages. Routes still need @Roles; services re-read the pending state. */
export const AllowPendingMfa = (...stages: MfaStage[]) => SetMetadata(MFA_STAGES, stages);
/** The forced password-change step; same deny-by-default rules as AllowPendingMfa. */
export const AllowPendingPasswordChange = () => AllowPendingMfa('password');
export const STAFF = Object.values(Role);
/** Staff with a job in a department: everyone but View only accounts, which read and get no alerts (section 39). */
export const WORKING_STAFF = STAFF.filter(role => role !== Role.VIEWER);
// section groups the sidebar; 'Account' items appear in the account menu instead of the main list.
const navigation = [
  { key: 'dashboard', href: '/dashboard', label: 'Dashboard', section: null, roles: [Role.SYSTEM_ADMIN, Role.DISPATCHER_MANAGER, Role.IT_SPECIALIST, Role.GENERAL_MANAGER] },
  // A team lead sees only their own team; access follows the team their dispatcher record leads.
  { key: 'myteam', href: '/team', label: 'My team', section: null, roles: [Role.TEAM_LEAD] },
  // Cleared drivers waiting for a dispatcher in their teams, and the ones their teams work with.
  { key: 'teamdrivers', href: '/team/drivers', label: 'Drivers', section: null, roles: [Role.TEAM_LEAD] },
  // Announcements to the Telegram groups of the teams they lead (section 37).
  { key: 'teamannouncements', href: '/team/announcements', label: 'Announcements', section: null, roles: [Role.TEAM_LEAD] },
  // Load recovery (section 98): for a team lead, their dispatchers' loads; everyone else with sections has it under its own, Recovery, below.
  { key: 'loadrecovery', href: '/load-recovery', label: 'Load recovery', section: null, roles: [Role.TEAM_LEAD, Role.RECOVERY_MANAGER] },
  { key: 'invitations', href: '/onboarding/invitations', label: 'Invitations', section: 'Onboarding', roles: [Role.SYSTEM_ADMIN, Role.DISPATCHER_MANAGER, Role.GENERAL_MANAGER] },
  { key: 'applications', href: '/onboarding/applications', label: 'Applications', section: 'Onboarding', roles: [Role.SYSTEM_ADMIN, Role.DISPATCHER_MANAGER, Role.GENERAL_MANAGER] },
  { key: 'documents', href: '/onboarding/documents', label: 'Documents', section: 'Onboarding', roles: [Role.SYSTEM_ADMIN, Role.DISPATCHER_MANAGER, Role.GENERAL_MANAGER] },
  { key: 'teams', href: '/dispatch/teams', label: 'Teams', section: 'Dispatch', roles: [Role.SYSTEM_ADMIN, Role.DISPATCHER_MANAGER, Role.GENERAL_MANAGER] },
  { key: 'dispatchers', href: '/dispatch/dispatchers', label: 'Dispatchers', section: 'Dispatch', roles: [Role.SYSTEM_ADMIN, Role.DISPATCHER_MANAGER, Role.GENERAL_MANAGER] },
  { key: 'promotions', href: '/dispatch/promotions', label: 'Promotions', section: 'Dispatch', roles: [Role.SYSTEM_ADMIN, Role.DISPATCHER_MANAGER, Role.GENERAL_MANAGER] },
  // Drivers Safety has cleared, assigned to an MC and a dispatcher.
  { key: 'dispatchdrivers', href: '/dispatch/drivers', label: 'Drivers', section: 'Dispatch', roles: [Role.SYSTEM_ADMIN, Role.DISPATCHER_MANAGER, Role.GENERAL_MANAGER] },
  // Announcements to teams' Telegram groups (section 37).
  { key: 'announcements', href: '/dispatch/announcements', label: 'Announcements', section: 'Dispatch', roles: [Role.SYSTEM_ADMIN, Role.DISPATCHER_MANAGER, Role.GENERAL_MANAGER] },
  // Safety's home (section 59): what waits for the person today, by role. Administrators and the GM have the dashboard.
  { key: 'safetyhome', href: '/safety', label: 'Home', section: null, roles: [Role.SAFETY_MANAGER, Role.SAFETY_LEAD, Role.SAFETY_STAFF] },
  // Reports (section 62): each person's department tabs, counts only; never View only accounts.
  { key: 'reports', href: '/reports', label: 'Reports', section: null, roles: [Role.SYSTEM_ADMIN, Role.GENERAL_MANAGER, Role.DISPATCHER_MANAGER, Role.TEAM_LEAD, Role.SAFETY_MANAGER, Role.SAFETY_LEAD, Role.SAFETY_STAFF, Role.IT_SPECIALIST, Role.INSURANCE_CLAIMS_MANAGER] },
  // Safety onboards drivers; every Safety role reads all driver records, and the service decides who changes what.
  { key: 'drivers', href: '/safety/drivers', label: 'Drivers', section: 'Safety', roles: [Role.SYSTEM_ADMIN, Role.SAFETY_MANAGER, Role.SAFETY_LEAD, Role.SAFETY_STAFF, Role.GENERAL_MANAGER] },
  // Units (section 34): trucks and trailers with their owners, dates and permits; owner-operators' trucks among them.
  { key: 'units', href: '/safety/units', label: 'Units', section: 'Safety', roles: [Role.SYSTEM_ADMIN, Role.SAFETY_MANAGER, Role.SAFETY_LEAD, Role.SAFETY_STAFF, Role.GENERAL_MANAGER] },
  // Driver license, medical card and work authorization scans that expired or expire soon.
  { key: 'expiring', href: '/safety/expiring', label: 'Expiring documents', section: 'Safety', roles: [Role.SYSTEM_ADMIN, Role.SAFETY_MANAGER, Role.SAFETY_LEAD, Role.SAFETY_STAFF, Role.GENERAL_MANAGER] },
  // The consent forms drivers sign; the Safety manager publishes them.
  { key: 'consents', href: '/safety/consents', label: 'Forms and letters', section: 'Safety', roles: [Role.SYSTEM_ADMIN, Role.SAFETY_MANAGER, Role.SAFETY_LEAD, Role.SAFETY_STAFF, Role.GENERAL_MANAGER] },
  // A section of its own (the user, Dec 30, 2026): recovery is its own department, not Dispatch's or Safety's.
  { key: 'loadrecovery', href: '/load-recovery', label: 'Load recovery', section: 'Recovery', roles: [Role.SYSTEM_ADMIN, Role.GENERAL_MANAGER, Role.DISPATCHER_MANAGER, Role.SAFETY_MANAGER, Role.SAFETY_LEAD, Role.SAFETY_STAFF] },
  // Insurance (section 50): claims (with Driver charges), policies and each MC's company documents.
  { key: 'claims', href: '/insurance/claims', label: 'Claims', section: 'Insurance', roles: CLAIMS_ROLES },
  // Reports sent in Telegram groups, waiting to become claims (section 50 part 5).
  { key: 'claimreports', href: '/insurance/claims/reports', label: 'From Telegram', section: 'Insurance', roles: CLAIMS_ROLES },
  { key: 'policies', href: '/insurance/policies', label: 'Policies', section: 'Insurance', roles: CLAIMS_ROLES },
  { key: 'companydocs', href: '/insurance/company-documents', label: 'Company documents', section: 'Insurance', roles: CLAIMS_ROLES },
  { key: 'it', href: '/it/tasks', label: 'IT tasks', section: 'IT', roles: [Role.SYSTEM_ADMIN, Role.IT_SPECIALIST, Role.GENERAL_MANAGER] },
  { key: 'accountsregister', href: '/it/accounts-register', label: 'Accounts register', section: 'IT', roles: [Role.SYSTEM_ADMIN, Role.IT_SPECIALIST] },
  { key: 'lists', href: '/lists', label: 'Lists', section: 'Admin', roles: [Role.SYSTEM_ADMIN, Role.DISPATCHER_MANAGER, Role.IT_SPECIALIST, Role.GENERAL_MANAGER] },
  { key: 'users', href: '/staff-accounts', label: 'Staff accounts', section: 'Admin', roles: [Role.SYSTEM_ADMIN] },
  // Sign-ins, two-step verification, lockouts and the security history (section 67).
  { key: 'staffsecurity', href: '/staff-security', label: 'Security', section: 'Admin', roles: [Role.SYSTEM_ADMIN] },
  { key: 'systemhealth', href: '/system-health', label: 'System health', section: 'Admin', roles: [Role.SYSTEM_ADMIN] },
  // Telegram groups and where each alert goes (section 34).
  { key: 'telegram', href: '/telegram', label: 'Telegram', section: 'Admin', roles: [Role.SYSTEM_ADMIN, Role.GENERAL_MANAGER] },
  // How long records are kept, what is due and the log (section 34).
  { key: 'retention', href: '/retention', label: 'Keeping records', section: 'Admin', roles: [Role.SYSTEM_ADMIN] },
  { key: 'settings', href: '/settings', label: 'Settings', section: 'Admin', roles: [Role.SYSTEM_ADMIN] },
  { key: 'security', href: '/account/security', label: 'Account security', section: 'Account', roles: STAFF },
];
// View-only access (section 39): each department's reading pages, in a section of their own marked view only. No counts.
const viewNavigation: Record<ViewDepartment, { key: string; href: string; label: string }[]> = {
  DISPATCH: [{ key: 'viewteams', href: '/view/dispatch/teams', label: 'Teams' }, { key: 'viewdispatchers', href: '/view/dispatch/dispatchers', label: 'Dispatchers' },
    { key: 'viewdispatchdrivers', href: '/view/dispatch/drivers', label: 'Drivers' }],
  COMPANY_DOCS: [{ key: 'viewcompanydocs', href: '/view/company-documents', label: 'Company documents' }],
  LOAD_RECOVERY: [{ key: 'viewloadrecovery', href: '/view/load-recovery', label: 'Load recovery' }],
  SAFETY: [{ key: 'viewdrivers', href: '/view/safety/drivers', label: 'Drivers' }, { key: 'viewunits', href: '/view/safety/units', label: 'Units' },
    { key: 'viewexpiring', href: '/view/safety/expiring', label: 'Expiring documents' }],
};
const VIEW_SECTION: Record<ViewDepartment, string> = { DISPATCH: 'Dispatch · view only', SAFETY: 'Safety · view only', COMPANY_DOCS: 'Company documents · view only', LOAD_RECOVERY: 'Load recovery · view only' };
/** The menu and landing page; grants are the person's view-only departments (viewGrants), read by the caller. */
export function accessFor(user: User, grants: ViewGrant[] = []) {
  const views = grants.flatMap(grant => viewNavigation[grant.department].map(item => ({ ...item, section: VIEW_SECTION[grant.department] })));
  // Load recovery refuses the emergency administrator everywhere, so it isn't in their menu.
  const own = navigation.filter(item => item.roles.includes(user.role) && !(item.key === 'loadrecovery' && user.emergency)).map(({ key, href, label, section }) => ({ key, href, label, section }));
  // Account security stays last, after the departments they view.
  const items = [...own.filter(item => item.section !== 'Account'), ...views, ...own.filter(item => item.section === 'Account')];
  return { navigation: items, viewAccess: grants,
    landingPage: user.role === Role.VIEWER ? (views.find(item => item.key === 'viewdispatchers') ?? views[0])?.href ?? '/account/security' : user.role === Role.IT_SPECIALIST ? '/it/tasks' : user.role === Role.INSURANCE_CLAIMS_MANAGER ? '/insurance/claims' : user.role === Role.TEAM_LEAD ? '/team' : user.role === Role.RECOVERY_MANAGER ? '/load-recovery'
    : [Role.SAFETY_MANAGER, Role.SAFETY_LEAD, Role.SAFETY_STAFF].includes(user.role) ? '/safety' : '/dashboard' };
}
export function requirePage(user: User, key: string, grants: ViewGrant[] = []): void {
  if (!accessFor(user, grants).navigation.some(item => item.key === key)) throw new ForbiddenException();
}
/** Whether this role's menu has Dispatchers, so a link to a dispatcher's page opens for them (it doesn't for IT specialists). */
export const canOpenMemberPage = (user: Pick<User, 'role'>) => navigation.some(item => item.key === 'dispatchers' && item.roles.includes(user.role));
// Future record controllers must load assignments from PostgreSQL, never from request bodies.
export function canAccessAssignedApplication(user: Pick<User, 'id' | 'role' | 'status'>, record: { assignedManagerId: string | null }): boolean {
  return user.status === UserStatus.ACTIVE && (everyRecord(user.role) ||
    (user.role === Role.DISPATCHER_MANAGER && record.assignedManagerId === user.id));
}
