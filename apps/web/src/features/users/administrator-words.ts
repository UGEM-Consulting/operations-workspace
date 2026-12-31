/** Section 92 slice 4: the dialog before an administrator's account is added or changed in Staff accounts, in words. */
export interface AccountNow { id: string; firstName: string; lastName: string; email: string; role: string; status: string; emergency?: boolean; /** The team lead's dispatcher record, by name. */ record?: string }
export interface AccountNext { firstName: string; lastName: string; email: string; role: string; status: string; /** Left out when the editor doesn't offer it. */ emergency?: boolean; /** Who takes over their open records. */ handOver?: string; record?: string; /** The departments they may also view, by name. */ views?: string; /** Can also run load recoveries (section 102). */ runs?: boolean }
export interface AdministratorChange { title: string; description?: string; lines: string[]; action: string; busy: string; /** They stop getting the administrators' message with this change. */ leaves: boolean; /** They start getting it with this change, if they connected Telegram. */ joins: boolean; /** For "Nothing was changed for …" after a refusal. */ refused: string }
const ADMIN = 'SYSTEM_ADMIN', on = (status: string) => status === 'ACTIVE' ? 'Active' : 'Inactive';

/** What changes, when the account is an administrator before or after; null when no code is needed: nobody's administrator, or only a name. */
export function administratorChange(now: AccountNow | null, next: AccountNext, yours: boolean, roleLabel: (role: string) => string): AdministratorChange | null {
  const name = `${next.firstName.trim()} ${next.lastName.trim()}`, email = next.email.trim().toLowerCase(), powers = 'Administrators can change every account and setting.';
  if (!now) return next.role !== ADMIN ? null : { title: `Add ${name} as an administrator?`, description: powers, action: 'Add administrator', busy: 'Adding…', leaves: false, joins: false, refused: `${name} wasn’t added.`,
    lines: [`New account: ${email}`, `Role: ${roleLabel(ADMIN)}`, ...(next.status === 'ACTIVE' ? [] : [`Status: ${on(next.status)}`])] };
  if (now.role !== ADMIN && next.role !== ADMIN) return null;
  const role = now.role !== next.role, status = now.status !== next.status, mail = now.email.toLowerCase() !== email;
  // The mark ends by itself when the account stops being an active administrator.
  const mark = next.role === ADMIN && next.status === 'ACTIVE' ? next.emergency ?? !!now.emergency : false;
  const lines = [...(role ? [`Role: from ${roleLabel(now.role)} to ${roleLabel(next.role)}`] : []), ...(status ? [`Status: from ${on(now.status)} to ${on(next.status)}`] : []),
    ...(mail ? [`Email: from ${now.email} to ${email}`] : []), ...(mark !== !!now.emergency ? [mark ? 'Becomes the emergency administrator' : 'No longer the emergency administrator'] : [])];
  if (!lines.length) return null;
  // Saved with the same button, though none of these alone needs a code.
  const was = `${now.firstName} ${now.lastName}`, also = [...(was !== name ? [`Name: from ${was} to ${name}`] : []), ...(next.record && next.record !== now.record ? [`Dispatcher record: ${next.record}`] : []), ...(next.views ? [`Can also view: ${next.views}`] : []), ...(next.runs ? ['Can also run load recoveries'] : [])];
  const everyday = (account: { role: string; status: string }, emergency: boolean) => account.role === ADMIN && account.status === 'ACTIVE' && !emergency;
  const before = everyday(now, !!now.emergency), after = everyday(next, mark);
  const who = yours ? 'You are' : `${now.firstName} is`, full = was, makes = now.role !== ADMIN;
  // Marking the emergency account signs nobody out, and an account that was off has nobody signed in.
  const out = now.status === 'ACTIVE' && (role || status || mail) ? `${who} signed out everywhere.` : '';
  return { title: makes ? `Make ${full} an administrator?` : yours ? 'Change your own administrator account?' : `Change ${full}’s administrator account?`,
    description: [makes ? powers : '', out].filter(Boolean).join(' ') || undefined, leaves: before && !after, joins: !before && after, lines: [...lines, ...also, ...(next.handOver ? [`Open records go to ${next.handOver}`] : [])],
    action: makes ? 'Make administrator' : 'Save changes', busy: 'Saving…', refused: yours ? 'Nothing was changed.' : `Nothing was changed for ${full}.` };
}
