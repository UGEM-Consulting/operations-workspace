/**
 * View-only departments (section 39) as the staff account dialog sends them. A role's own department is never sent: it
 * already has more than a viewer. The API checks every rule again.
 */
// COMPANY_DOCS (section 50): each MC's company documents, read only; there is no second tick for files.
export type ViewDepartment = 'DISPATCH' | 'SAFETY' | 'COMPANY_DOCS';
export const VIEW_DEPARTMENTS = ['DISPATCH', 'SAFETY', 'COMPANY_DOCS'] as const;
export interface ViewGrant { department: ViewDepartment; withFiles: boolean }
export type ViewChoice = Record<ViewDepartment, { on: boolean; files: boolean }>;
const OWN: Record<ViewDepartment, string[]> = { DISPATCH: ['SYSTEM_ADMIN', 'DISPATCHER_MANAGER', 'GENERAL_MANAGER'], SAFETY: ['SYSTEM_ADMIN', 'SAFETY_MANAGER', 'SAFETY_LEAD', 'SAFETY_STAFF', 'GENERAL_MANAGER'],
  COMPANY_DOCS: ['SYSTEM_ADMIN', 'GENERAL_MANAGER', 'INSURANCE_CLAIMS_MANAGER'] };
export const ownsDepartment = (role: string, department: ViewDepartment) => OWN[department].includes(role);
export const viewChoice = (grants: ViewGrant[] = []): ViewChoice => ({
  DISPATCH: { on: grants.some(grant => grant.department === 'DISPATCH'), files: grants.some(grant => grant.department === 'DISPATCH' && grant.withFiles) },
  SAFETY: { on: grants.some(grant => grant.department === 'SAFETY'), files: grants.some(grant => grant.department === 'SAFETY' && grant.withFiles) },
  COMPANY_DOCS: { on: grants.some(grant => grant.department === 'COMPANY_DOCS'), files: false },
});
/** What to send for a role: the ticked departments its role doesn't already include. */
export const chosenGrants = (role: string, choice: ViewChoice): ViewGrant[] => role === 'SYSTEM_ADMIN' || role === 'GENERAL_MANAGER' ? []
  : VIEW_DEPARTMENTS.filter(department => choice[department].on && !ownsDepartment(role, department)).map(department => ({ department, withFiles: choice[department].files }));
/** "Dispatch, Safety" for the Also views column. */
export const departmentName = (department: ViewDepartment) => department === 'DISPATCH' ? 'Dispatch' : department === 'SAFETY' ? 'Safety' : 'Company documents';
export const viewLabel = (grants: ViewGrant[] = []) => grants.map(grant => departmentName(grant.department)).join(', ');
