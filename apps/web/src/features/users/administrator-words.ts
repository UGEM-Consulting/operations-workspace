/** Section 92 slice 4: the dialog before an administrator's account is added or changed in Staff accounts, in words. */
export interface AccountNow { id: string; firstName: string; lastName: string; email: string; role: string; status: string; emergency?: boolean }
export interface AccountNext { firstName: string; lastName: string; email: string; role: string; status: string; /** Left out when the editor doesn't offer it. */ emergency?: boolean; /** Who takes over their open records. */ handOver?: string }
export interface AdministratorChange { title: string; description?: string; lines: string[]; action: string; busy: string; /** For "Nothing was changed for …" after a refusal. */ refused: string }
const ADMIN = 'SYSTEM_ADMIN', on = (status: string) => status === 'ACTIVE' ? 'Active' : 'Inactive';

/** What changes, when the account is an administrator before or after; null when no code is needed: nobody's administrator, or only a name. */
export function administratorChange(now: AccountNow | null, next: AccountNext, yours: boolean, roleLabel: (role: string) => string): AdministratorChange | null {
  const name = `${next.firstName.trim()} ${next.lastName.trim()}`, email = next.email.trim().toLowerCase(), powers = 'Administrators can change every account and setting.';
  if (!now) return next.role !== ADMIN ? null : { title: `Add ${name} as an administrator?`, description: powers, action: 'Add administrator', busy: 'Adding…', refused: `${name} wasn’t added.`,
    lines: [`New account: ${email}`, `Role: ${roleLabel(ADMIN)}`, ...(next.status === 'ACTIVE' ? [] : [`Status: ${on(next.status)}`])] };
  if (now.role !== ADMIN && next.role !== ADMIN) return null;
  const role = now.role !== next.role, status = now.status !== next.status, mail = now.email.toLowerCase() !== email;
  // The mark ends by itself when the account stops being an active administrator.
  const mark = next.role === ADMIN && next.status === 'ACTIVE' ? next.emergency ?? !!now.emergency : false;
  const lines = [...(role ? [`Role: from ${roleLabel(now.role)} to ${roleLabel(next.role)}`] : []), ...(status ? [`Status: from ${on(now.status)} to ${on(next.status)}`] : []),
    ...(mail ? [`Email: from ${now.email} to ${email}`] : []), ...(mark !== !!now.emergency ? [mark ? 'Becomes the emergency administrator' : 'No longer the emergency administrator'] : [])];
  if (!lines.length) return null;
  const who = yours ? 'You are' : `${now.firstName} is`, full = `${now.firstName} ${now.lastName}`, makes = now.role !== ADMIN;
  // Marking the emergency account signs nobody out, and an account that was off has nobody signed in.
  const out = now.status === 'ACTIVE' && (role || status || mail) ? `${who} signed out everywhere.` : '';
  return { title: makes ? `Make ${full} an administrator?` : yours ? 'Change your own administrator account?' : `Change ${full}’s administrator account?`,
    description: [makes ? powers : '', out].filter(Boolean).join(' ') || undefined, lines: [...lines, ...(next.handOver ? [`Open records go to ${next.handOver}`] : [])],
    action: makes ? 'Make administrator' : 'Save changes', busy: 'Saving…', refused: yours ? 'Nothing was changed.' : `Nothing was changed for ${full}.` };
}
