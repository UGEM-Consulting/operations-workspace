/**
 * "Can also run load recoveries" in the staff account window (section 102, RunRecoveriesTickScreen, OffScreen and StatesScreen), in words. The
 * API checks the role again (LOAD_RECOVERY_READERS in its user.entity.ts, which a test keeps the same as this list).
 */
export const CAN_ALSO_RUN = ['DISPATCHER_MANAGER', 'TEAM_LEAD', 'SAFETY_MANAGER', 'SAFETY_LEAD', 'SAFETY_STAFF'];
/** The roles that run load recoveries as they are. */
export const INCLUDED = ['SYSTEM_ADMIN', 'GENERAL_MANAGER', 'RECOVERY_MANAGER'];
const DISPATCH = ['DISPATCHER_MANAGER', 'TEAM_LEAD'];
/** Offered for the role and ticked: what the window sends. */
export const alsoRuns = (role: string, on: boolean) => on && CAN_ALSO_RUN.includes(role);
/** What a save sends: only a tick that was changed here, so a page opened earlier never gives back one that was taken away. */
export const sentTick = (saved: { runsLoadRecoveries?: boolean } | null, role: string, on: boolean) => !saved || alsoRuns(role, on) !== !!saved.runsLoadRecoveries ? { runsLoadRecoveries: alsoRuns(role, on) } : {};
/** What the tick adds to what the role sees already. */
export const recoveryGives = (role: string) => [...(role === 'TEAM_LEAD' ? ['See every team’s recoveries, not only their own team’s.'] : []), 'See the price, what each driver is paid, phones, the exact place and receipts.',
  ...(DISPATCH.includes(role) ? ['See why a driver can’t continue, which can be about their health.'] : []), 'Run recoveries and approve the amounts, as a recovery manager does.'];

export interface RecoveryTick { /** The account as it is saved; null for a new one. */ saved: { firstName: string; role: string; status: string; runs: boolean; twoStep: boolean; openRecoveries: number } | null; role: string; status: string; on: boolean; /** Also view says the same about two-step verification. */ views: boolean }
/** The line under the tick, or in its place for a role that can't have it. Empty when there is nothing to say. */
export function recoveryWords({ saved, role, status, on, views }: RecoveryTick, roleLabel: (role: string) => string): string {
  const name = saved?.firstName ?? '', had = !!saved?.runs || saved?.role === 'RECOVERY_MANAGER', open = saved?.openRecoveries ?? 0;
  const named = open ? ` ${name} is still named on ${open === 1 ? '1 open recovery' : `${open} open recoveries`}. Another recovery manager, the GM or an administrator can press Become its recovery manager on ${open === 1 ? 'it' : 'each'}.` : '';
  if (had && status === 'INACTIVE' && saved?.status === 'ACTIVE' && (INCLUDED.includes(role) || CAN_ALSO_RUN.includes(role))) return `When you save, ${name} can’t sign in.${named}`;
  if (INCLUDED.includes(role)) return saved?.role === role || !saved && role !== 'RECOVERY_MANAGER' ? '' : 'Load recovery is included in this role.';
  if (!CAN_ALSO_RUN.includes(role)) return had ? `${name} will no longer run load recoveries.${named}` : '';
  // "a team lead", "a Safety Manager": the department's name keeps its capital.
  const label = roleLabel(role), called = DISPATCH.includes(role) ? label[0].toLowerCase() + label.slice(1) : label;
  if (had && !on) return `When you save, Load recovery shows ${name} only what a ${called} sees.${named}`;
  if (!on || views) return '';
  return `Two-step verification is required for this. ${!saved ? 'They set it up when they first sign in.' : saved.twoStep ? `${name} already uses it.`
    : status === 'INACTIVE' ? `${name} sets it up at the next sign-in, once the account is active.`
    : had ? `${name} sets it up at the next sign-in.` : `After you save, ${name} is asked to sign in again and set it up.`}`;
}
/** The role filter: Recovery manager finds whoever does that work, by role or by the tick. */
export const hasRole = (user: { role: string; runsLoadRecoveries?: boolean }, role: string) => user.role === role || role === 'RECOVERY_MANAGER' && !!user.runsLoadRecoveries;
