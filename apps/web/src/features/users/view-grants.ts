/**
 * View-only departments (section 39) as the staff account dialog sends them. A role's own department is never sent: it
 * already has more than a viewer. The API checks every rule again.
 */
// COMPANY_DOCS (section 50): each MC's company documents, read only; there is no second tick for files.
// LOAD_RECOVERY (section 102 slice 2): every load recovery without amounts; it has no files.
export type ViewDepartment = 'DISPATCH' | 'SAFETY' | 'COMPANY_DOCS' | 'LOAD_RECOVERY';
export const VIEW_DEPARTMENTS = ['DISPATCH', 'SAFETY', 'COMPANY_DOCS', 'LOAD_RECOVERY'] as const;
/** What the API takes, from its staff accounts: one from before it said so takes the first three. */
export const takenDepartments = (users: { viewDepartments?: string[] }[]): ViewDepartment[] => { const said = users.find(user => user.viewDepartments)?.viewDepartments ?? VIEW_DEPARTMENTS.slice(0, 3); return VIEW_DEPARTMENTS.filter(department => (said as string[]).includes(department)); };
export interface ViewGrant { department: ViewDepartment; withFiles: boolean }
export type ViewChoice = Record<ViewDepartment, { on: boolean; files: boolean }>;
const OWN: Record<ViewDepartment, string[]> = { DISPATCH: ['SYSTEM_ADMIN', 'DISPATCHER_MANAGER', 'GENERAL_MANAGER'], SAFETY: ['SYSTEM_ADMIN', 'SAFETY_MANAGER', 'SAFETY_LEAD', 'SAFETY_STAFF', 'GENERAL_MANAGER'],
  COMPANY_DOCS: ['SYSTEM_ADMIN', 'GENERAL_MANAGER', 'INSURANCE_CLAIMS_MANAGER'],
  LOAD_RECOVERY: ['SYSTEM_ADMIN', 'GENERAL_MANAGER', 'RECOVERY_MANAGER', 'DISPATCHER_MANAGER', 'TEAM_LEAD', 'SAFETY_MANAGER', 'SAFETY_LEAD', 'SAFETY_STAFF'] };
export const ownsDepartment = (role: string, department: ViewDepartment) => OWN[department].includes(role);
export const viewChoice = (grants: ViewGrant[] = []): ViewChoice => ({
  DISPATCH: { on: grants.some(grant => grant.department === 'DISPATCH'), files: grants.some(grant => grant.department === 'DISPATCH' && grant.withFiles) },
  SAFETY: { on: grants.some(grant => grant.department === 'SAFETY'), files: grants.some(grant => grant.department === 'SAFETY' && grant.withFiles) },
  COMPANY_DOCS: { on: grants.some(grant => grant.department === 'COMPANY_DOCS'), files: false },
  LOAD_RECOVERY: { on: grants.some(grant => grant.department === 'LOAD_RECOVERY'), files: false },
});
/** What to send for a role: the ticked departments its role doesn't already include. */
export const chosenGrants = (role: string, choice: ViewChoice): ViewGrant[] => role === 'SYSTEM_ADMIN' || role === 'GENERAL_MANAGER' ? []
  : VIEW_DEPARTMENTS.filter(department => choice[department].on && !ownsDepartment(role, department)).map(department => ({ department, withFiles: choice[department].files }));
/** "Dispatch, Safety" for the Also views column. */
const NAMES: Record<ViewDepartment, string> = { DISPATCH: 'Dispatch', SAFETY: 'Safety', COMPANY_DOCS: 'Company documents', LOAD_RECOVERY: 'Load recovery' };
/** A department only a newer release knows is named plainly, never as another one. */
export const departmentName = (department: ViewDepartment) => NAMES[department] ?? 'Another department';
export const viewLabel = (grants: ViewGrant[] = []) => grants.map(grant => departmentName(grant.department)).join(', ');
