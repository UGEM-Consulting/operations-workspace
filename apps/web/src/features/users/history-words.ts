import { googleActionTitle } from '../google/action-words.ts';
import { devicesForgotten } from './secure-words.ts';
import { departmentName, type ViewDepartment } from './view-grants.ts';

// What happened, in words; an event kind this page doesn't know shows as recorded.
const EVENT: Record<string, string> = { MFA_ENROLLED: 'Two-step verification set up', MFA_DISABLED: 'Two-step verification turned off', MFA_RESET_BY_ADMIN: 'Two-step verification reset',
  MFA_RECOVERY_CODE_USED: 'Recovery code used', MFA_RECOVERY_CODES_REGENERATED: 'New recovery codes', MFA_LOCKED_OUT: 'Locked out after wrong codes', MFA_UNLOCKED: 'Unlocked by an administrator', EMERGENCY_SIGN_IN: 'Emergency administrator signed in',
  MFA_POLICY_CHANGED: 'Two-step requirement changed', MFA_AUTHENTICATOR_REPLACED: 'New authenticator', USER_CREATED: 'Account created', USER_ROLE_CHANGED: 'Role changed', USER_STATUS_CHANGED: 'Turned on or off',
  USER_EMAIL_CHANGED: 'Email changed', USER_NAME_CHANGED: 'Name changed', USER_PASSWORD_SET: 'Password set by an administrator', PASSWORD_CHANGED: 'Password changed', USER_EMERGENCY_CHANGED: 'Emergency account changed',
  SIGN_UP_LINK_SHARED: 'Sign-up link shared', SIGN_UP_LINK_CANCELLED: 'Sign-up link cancelled',
  USER_RECOVERIES_CHANGED: 'Can also run load recoveries: changed', USER_VIEW_ACCESS_CHANGED: 'View-only access changed', GOOGLE_LINKED: 'Google account linked', GOOGLE_UNLINKED: 'Google account unlinked', GOOGLE_SIGN_IN_REFUSED: 'Google sign-in refused', TRUSTED_DEVICE_ADDED: 'Device trusted', TRUSTED_DEVICE_USED: 'Signed in on a trusted device', TRUSTED_DEVICE_FORGOTTEN: 'Trusted devices forgotten', GOOGLE_SETTINGS_CHANGED: 'Google Workspace settings changed', RC_SETTINGS_CHANGED: 'RingCentral settings changed', RC_CONNECTION_ADDED: 'MC RingCentral account connected', RC_CONNECTION_CHANGED: 'MC RingCentral checks changed', RC_CREDENTIALS_REPLACED: 'MC RingCentral credentials replaced', RC_CONNECTION_REMOVED: 'MC RingCentral account removed', GOOGLE_CONNECTION_ADDED: 'MC Google account connected', GOOGLE_CONNECTION_KEY_REPLACED: 'MC Google key replaced', GOOGLE_CONNECTION_CHANGED: 'MC Google settings changed', GOOGLE_CONNECTION_REMOVED: 'MC Google account removed',
  MANY_WRONG_PASSWORDS: 'Many wrong passwords', ACCOUNT_SECURED: 'Account secured', SIGNED_OUT_EVERYWHERE: 'Signed out everywhere', STAFF_SIGNATURE_SAVED: 'Signature saved', STAFF_SIGNATURE_DELETED: 'Signature deleted', STAFF_SIGNATURE_CLEARED: 'Signature cleared', GOOGLE_GROUP_CHANGED: 'Dispatch group Add or Remove pressed (Compared with Google)' };
type Details = Record<string, unknown>;
const listed = (parts: (string | null | false)[]) => { const words = parts.filter(Boolean).join(', '); return words ? words[0].toUpperCase() + words.slice(1) : null; };
const devices = (details: Details) => devicesForgotten(typeof details.devices === 'number' ? details.devices : 0);

// Settings, and one MC's connection: kept with the administrator who changed them, and nothing happened to their account.
const MAIN = ['GOOGLE_SETTINGS_CHANGED', 'RC_SETTINGS_CHANGED'];
const ONE_MC = /^(GOOGLE|RC)_CONNECTION_|^RC_CREDENTIALS_/;
const REFUSED: Record<string, string> = { NOT_LINKED: 'Google isn’t linked to this account', INACTIVE: 'The account is turned off', EMAIL_CHANGED: 'Their Google email changed' };
const UNLINKED: Record<string, string> = { 'email-changed': 'Their workspace email changed', 'google-email-changed': 'Their Google email changed' };
const POLICY: Record<string, string> = { ADMINS: 'administrators', ALL_STAFF: 'all staff' };
const departments = (value: unknown) => Array.isArray(value) ? value.map(item => departmentName(item as ViewDepartment)) : [];
/** Settings: only what is in the event's list of changed fields (Google's events always keep the state of the checks, changed or not). */
const SWITCHES: [string, (on: boolean) => string][] = [['checksOn', on => `read-only checks turned ${on ? 'on' : 'off'}`], ['actionsOn', on => `one-click actions turned ${on ? 'on' : 'off'}`], ['signInOn', on => `Sign in with Google turned ${on ? 'on' : 'off'}`],
  ['licensesConfirmed', on => `${on ? 'confirmed' : 'no longer confirmed'} that licenses are automatic`], ['forwardingOffConfirmed', on => `${on ? 'confirmed' : 'no longer confirmed'} that forwarding is off`]];
function settingsWords(details: Details) {
  const fields = Array.isArray(details.fields) ? details.fields : [];
  return listed([...SWITCHES.map(([field, words]) => fields.includes(field) && typeof details[field] === 'boolean' && words(details[field])), fields.includes('dispatchGroup') && 'Dispatch group’s address changed']);
}
/** Whose account a row is about, or what it is about when it is no one's. */
export function accountWords(type: string, details: Details | undefined, account: string | null): string {
  if (type === 'MFA_POLICY_CHANGED') return 'Whole workspace';
  // The MCs' own connections have their own events.
  if (MAIN.includes(type)) return 'Main company';
  if (ONE_MC.test(type)) return typeof details?.domain === 'string' ? details.domain : typeof details?.mc === 'string' ? details.mc : 'One MC';
  // A sign-up link has no account yet (section 104).
  if (type.startsWith('SIGN_UP_LINK_')) return 'No account yet';
  // Add or Remove in a Dispatch group for an email nobody here has.
  if (type === 'GOOGLE_GROUP_CHANGED' && details?.someoneElse === true) return 'Nobody here';
  return account ?? '—';
}

/**
 * A row of the security history: what happened and, under it, what was done (section 92). An event kept before its details were,
 * or from an older API, shows only what happened. roleLabel is passed in, so this stays free of components.
 */
export function eventWords(type: string, details: Details | undefined, roleLabel: (role: string) => string): { what: string; detail: string | null } {
  const kept = details ?? {}, what = EVENT[type] ?? 'Recorded', role = (value: unknown) => typeof value === 'string' ? roleLabel(value) : null;
  if (type === 'ACCOUNT_SECURED') return { what, detail: listed(['new password, signed out everywhere', devices(kept), kept.google === true && 'Google unlinked', kept.telegram === true && 'Telegram disconnected',
    kept.twoStep === true && 'two-step verification reset', kept.signature === true && 'saved signature deleted']) };
  if (type === 'SIGNED_OUT_EVERYWHERE') return { what, detail: listed([devices(kept)]) };
  if (type === 'MFA_RESET_BY_ADMIN') return { what, detail: kept.password === true ? listed(['new password, signed out everywhere', devices(kept), kept.signature === true && 'saved signature deleted'])
    : kept.method === 'EMAIL' ? 'Emailed codes stopped: administrators use an authenticator app' : null };
  // Only wrong passwords: true for Clear wrong passwords (10 to 19) and for Unlock after 20 alike; the event doesn't keep which.
  if (type === 'MFA_UNLOCKED' && kept.passwords === true && kept.codes !== true) return { what: 'Wrong passwords cleared by an administrator', detail: null };
  if (type === 'MFA_UNLOCKED') { const after = [kept.codes === true && 'codes', kept.passwords === true && 'passwords'].filter(Boolean).join(' and wrong '); return { what, detail: after ? `After wrong ${after}` : null }; }
  if (type === 'USER_CREATED' || type === 'SIGN_UP_LINK_SHARED' || type === 'SIGN_UP_LINK_CANCELLED') return { what, detail: role(kept.role) };
  // The same event when only a team lead's dispatcher record changed: their role didn't.
  if (type === 'USER_ROLE_CHANGED' && Array.isArray(kept.fields) && kept.fields.includes('memberId') && !kept.fields.includes('role')) return { what: 'Team lead’s dispatcher record changed', detail: null };
  if (type === 'USER_ROLE_CHANGED') return { what, detail: role(kept.from) && role(kept.to) ? `From ${role(kept.from)} to ${role(kept.to)}` : null };
  if (type === 'USER_STATUS_CHANGED' && (kept.status === 'ACTIVE' || kept.status === 'INACTIVE')) return { what: kept.status === 'ACTIVE' ? 'Account turned on' : 'Account turned off', detail: null };
  // Section 94: what changed, from details that were already kept, so older rows say it too.
  if (type === 'USER_EMERGENCY_CHANGED' && typeof kept.emergency === 'boolean') return { what: kept.emergency ? 'Made the emergency account' : 'No longer the emergency account', detail: null };
  if (type === 'USER_RECOVERIES_CHANGED' && typeof kept.on === 'boolean') return { what: `Can also run load recoveries: turned ${kept.on ? 'on' : 'off'}`, detail: null };
  if (type === 'MFA_POLICY_CHANGED') { const from = POLICY[String(kept.from)], to = POLICY[String(kept.to)]; return { what, detail: from && to ? `From ${from} to ${to}` : null }; }
  if (type === 'USER_VIEW_ACCESS_CHANGED') {
    // Company documents has no files choice. A department added with its files isn't in files, which holds only later changes.
    const withFiles = departments(Array.isArray(kept.withFiles) ? kept.withFiles.filter(item => item !== 'COMPANY_DOCS' && item !== 'LOAD_RECOVERY') : []);
    return { what, detail: listed([...departments(kept.added).map(name => `${name} added${withFiles.includes(name) ? ' with files' : ''}`), ...departments(kept.removed).map(name => `${name} removed`), ...departments(kept.files).map(name => withFiles.includes(name) ? `files allowed for ${name}` : `files no longer allowed for ${name}`)]) }; }
  if (type === 'GOOGLE_SIGN_IN_REFUSED' && kept.reason === 'LINK_EMAIL_DIFFERS') return { what: 'Linking Google refused', detail: 'They chose a Google account with a different email' };
  if (type === 'GOOGLE_SIGN_IN_REFUSED') return { what, detail: REFUSED[String(kept.reason)] ?? null };
  if (type === 'GOOGLE_UNLINKED') return { what, detail: UNLINKED[String(kept.reason)] ?? null };
  if (/^(GOOGLE|RC)_(SETTINGS|CONNECTION)_CHANGED$/.test(type)) return { what, detail: settingsWords(kept) };
  if (type === 'GOOGLE_CONNECTION_REMOVED' && typeof kept.links === 'number' && kept.links > 0) return { what, detail: kept.links === 1 ? '1 person’s Google link removed' : `${kept.links} people’s Google links removed` };
  // The checklists' own words for the same buttons.
  if (type === 'GOOGLE_GROUP_CHANGED' && typeof kept.action === 'string') return { what, detail: googleActionTitle(kept) };
  return { what, detail: null };
}

/** What the workspace keeps elsewhere, by what the role can reach. */
const ELSEWHERE: Record<string, string> = { SYSTEM_ADMIN: ' Not in this history: Claude settings, Telegram, Keeping records, and Google actions on checklists or dispatchers. Check those on their own pages.',
  IT_SPECIALIST: ' Not in this history: Google actions on checklists or dispatchers. Check those on their own pages.' };
/** For someone who is or has been an administrator or IT specialist (workedAs); an older API says only their role now. */
export const notInHistory = (person: { role: string; workedAs?: string | null }) => ELSEWHERE[person.workedAs ?? person.role] ?? '';
