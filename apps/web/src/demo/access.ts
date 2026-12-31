// What auth/me gives each demo role: a copy of accessFor in apps/api/src/modules/auth/policy.ts as fixtures (the web never
// imports API code). When the API's menu changes, change it here too.
import { demoChoice } from '../lib/demo-roles.ts';
import { STAFF, type StaffKey } from './world.ts';

const ADMIN = 'SYSTEM_ADMIN', GM = 'GENERAL_MANAGER', DM = 'DISPATCHER_MANAGER', IT = 'IT_SPECIALIST', SD = 'SAFETY_MANAGER', SL = 'SAFETY_LEAD', SM = 'SAFETY_STAFF', TL = 'TEAM_LEAD', CLAIMS = 'INSURANCE_CLAIMS_MANAGER', RECOVERY = 'RECOVERY_MANAGER';
const STAFF_ROLES = [ADMIN, GM, DM, IT, SD, SL, SM, TL, CLAIMS, RECOVERY, 'VIEWER'];
const CLAIMS_ROLES = [ADMIN, GM, CLAIMS];
const SAFETY = [ADMIN, SD, SL, SM, GM];
const NAVIGATION: { key: string; href: string; label: string; section: string | null; roles: string[] }[] = [
  { key: 'dashboard', href: '/dashboard', label: 'Dashboard', section: null, roles: [ADMIN, DM, IT, GM] },
  { key: 'myteam', href: '/team', label: 'My team', section: null, roles: [TL] },
  { key: 'teamdrivers', href: '/team/drivers', label: 'Drivers', section: null, roles: [TL] },
  { key: 'teamannouncements', href: '/team/announcements', label: 'Announcements', section: null, roles: [TL] },
  { key: 'loadrecovery', href: '/load-recovery', label: 'Load recovery', section: null, roles: [TL, RECOVERY] },
  { key: 'invitations', href: '/onboarding/invitations', label: 'Invitations', section: 'Onboarding', roles: [ADMIN, DM, GM] },
  { key: 'applications', href: '/onboarding/applications', label: 'Applications', section: 'Onboarding', roles: [ADMIN, DM, GM] },
  { key: 'documents', href: '/onboarding/documents', label: 'Documents', section: 'Onboarding', roles: [ADMIN, DM, GM] },
  { key: 'teams', href: '/dispatch/teams', label: 'Teams', section: 'Dispatch', roles: [ADMIN, DM, GM] },
  { key: 'dispatchers', href: '/dispatch/dispatchers', label: 'Dispatchers', section: 'Dispatch', roles: [ADMIN, DM, GM] },
  { key: 'promotions', href: '/dispatch/promotions', label: 'Promotions', section: 'Dispatch', roles: [ADMIN, DM, GM] },
  { key: 'dispatchdrivers', href: '/dispatch/drivers', label: 'Drivers', section: 'Dispatch', roles: [ADMIN, DM, GM] },
  { key: 'announcements', href: '/dispatch/announcements', label: 'Announcements', section: 'Dispatch', roles: [ADMIN, DM, GM] },
  { key: 'safetyhome', href: '/safety', label: 'Home', section: null, roles: [SD, SL, SM] },
  { key: 'reports', href: '/reports', label: 'Reports', section: null, roles: [ADMIN, GM, DM, TL, SD, SL, SM, IT, CLAIMS] },
  { key: 'drivers', href: '/safety/drivers', label: 'Drivers', section: 'Safety', roles: SAFETY },
  { key: 'units', href: '/safety/units', label: 'Units', section: 'Safety', roles: SAFETY },
  { key: 'expiring', href: '/safety/expiring', label: 'Expiring documents', section: 'Safety', roles: SAFETY },
  { key: 'consents', href: '/safety/consents', label: 'Forms and letters', section: 'Safety', roles: SAFETY },
  { key: 'loadrecovery', href: '/load-recovery', label: 'Load recovery', section: 'Recovery', roles: [ADMIN, GM, DM, SD, SL, SM] },
  { key: 'claims', href: '/insurance/claims', label: 'Claims', section: 'Insurance', roles: CLAIMS_ROLES },
  { key: 'claimreports', href: '/insurance/claims/reports', label: 'From Telegram', section: 'Insurance', roles: CLAIMS_ROLES },
  { key: 'policies', href: '/insurance/policies', label: 'Policies', section: 'Insurance', roles: CLAIMS_ROLES },
  { key: 'companydocs', href: '/insurance/company-documents', label: 'Company documents', section: 'Insurance', roles: CLAIMS_ROLES },
  { key: 'it', href: '/it/tasks', label: 'IT tasks', section: 'IT', roles: [ADMIN, IT, GM] },
  { key: 'accountsregister', href: '/it/accounts-register', label: 'Accounts register', section: 'IT', roles: [ADMIN, IT] },
  { key: 'lists', href: '/lists', label: 'Lists', section: 'Admin', roles: [ADMIN, DM, IT, GM] },
  { key: 'users', href: '/staff-accounts', label: 'Staff accounts', section: 'Admin', roles: [ADMIN] },
  { key: 'staffsecurity', href: '/staff-security', label: 'Security', section: 'Admin', roles: [ADMIN] },
  { key: 'systemhealth', href: '/system-health', label: 'System health', section: 'Admin', roles: [ADMIN] },
  { key: 'telegram', href: '/telegram', label: 'Telegram', section: 'Admin', roles: [ADMIN, GM] },
  { key: 'retention', href: '/retention', label: 'Keeping records', section: 'Admin', roles: [ADMIN] },
  { key: 'settings', href: '/settings', label: 'Settings', section: 'Admin', roles: [ADMIN] },
  { key: 'security', href: '/account/security', label: 'Account security', section: 'Account', roles: STAFF_ROLES },
];

/** Section 102 slice 2: the demo's IT specialist also views Load recovery, read only. */
export const VIEWS_RECOVERIES = [IT];
export const LOAD_RECOVERY_ROLES = [ADMIN, GM, RECOVERY];

/** The fictional staff account each switcher role signs in as. */
const STAFF_FOR: Record<string, StaffKey> = { SYSTEM_ADMIN: 'admin', GENERAL_MANAGER: 'gm', DISPATCHER_MANAGER: 'manager', IT_SPECIALIST: 'it', SAFETY_MANAGER: 'safetyDirector', SAFETY_STAFF: 'safetyManager', TEAM_LEAD: 'teamLead', INSURANCE_CLAIMS_MANAGER: 'claims', RECOVERY_MANAGER: 'recovery' };
/** The chosen role and its account; the administrator when the cookie is missing or names something else. */
export const demoRole = (role: string | undefined) => { const choice = demoChoice(role); return { role: choice.role as string, label: choice.label, staff: STAFF_FOR[choice.role] }; };

/** GET auth/me as the real API answers it for this role. */
export function identityFor(role: string | undefined) {
  const chosen = demoRole(role), user = STAFF[chosen.staff];
  const own = NAVIGATION.filter(item => item.roles.includes(chosen.role)).map(({ key, href, label, section }) => ({ key, href, label, section }));
  const views = VIEWS_RECOVERIES.includes(chosen.role) ? [{ key: 'viewloadrecovery', href: '/view/load-recovery', label: 'Load recovery', section: 'Load recovery · view only' }] : [];
  const navigation = [...own.filter(item => item.section !== 'Account'), ...views, ...own.filter(item => item.section === 'Account')];
  const landingPage = chosen.role === IT ? '/it/tasks' : chosen.role === CLAIMS ? '/insurance/claims' : chosen.role === RECOVERY ? '/load-recovery' : chosen.role === TL ? '/team' : [SD, SL, SM].includes(chosen.role) ? '/safety' : '/dashboard';
  // Section 76: the Co-driver button, on in the demo for IT and everyday administrators.
  return { user: { ...user, status: 'ACTIVE', mfaEnabled: true, mfaMethod: 'TOTP' as const }, navigation, viewAccess: views.length ? [{ department: 'LOAD_RECOVERY', withFiles: false }] : [], landingPage, coDriver: chosen.role === IT || chosen.role === ADMIN,
    // Section 80: the claims Co-driver for the Claims manager and the administrator (never the GM for now).
    claimsCoDriver: chosen.role === ADMIN || chosen.role === CLAIMS,
    // Section 81 slice 6: Co-driver for staff ("Ask IT how"), shown in the demo for the Dispatch manager.
    staffCoDriver: chosen.role === DM };
}
