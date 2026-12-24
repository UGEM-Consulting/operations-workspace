import { devicesForgotten } from './secure-words.ts';

// What happened, in words; an event kind this page doesn't know shows as recorded.
const EVENT: Record<string, string> = { MFA_ENROLLED: 'Two-step verification set up', MFA_DISABLED: 'Two-step verification turned off', MFA_RESET_BY_ADMIN: 'Two-step verification reset',
  MFA_RECOVERY_CODE_USED: 'Recovery code used', MFA_RECOVERY_CODES_REGENERATED: 'New recovery codes', MFA_LOCKED_OUT: 'Locked out after wrong codes', MFA_UNLOCKED: 'Unlocked by an administrator', EMERGENCY_SIGN_IN: 'Emergency administrator signed in',
  MFA_POLICY_CHANGED: 'Two-step requirement changed', MFA_AUTHENTICATOR_REPLACED: 'New authenticator', USER_CREATED: 'Account created', USER_ROLE_CHANGED: 'Role changed', USER_STATUS_CHANGED: 'Turned on or off',
  USER_EMAIL_CHANGED: 'Email changed', USER_NAME_CHANGED: 'Name changed', USER_PASSWORD_SET: 'Password set by an administrator', PASSWORD_CHANGED: 'Password changed', USER_EMERGENCY_CHANGED: 'Emergency account changed',
  USER_VIEW_ACCESS_CHANGED: 'View-only access changed', GOOGLE_LINKED: 'Google account linked', GOOGLE_UNLINKED: 'Google account unlinked', GOOGLE_SIGN_IN_REFUSED: 'Google sign-in refused', TRUSTED_DEVICE_ADDED: 'Device trusted', TRUSTED_DEVICE_USED: 'Signed in on a trusted device', TRUSTED_DEVICE_FORGOTTEN: 'Trusted devices forgotten', GOOGLE_SETTINGS_CHANGED: 'Google Workspace settings changed', RC_SETTINGS_CHANGED: 'RingCentral settings changed', RC_CONNECTION_ADDED: 'MC RingCentral account connected', RC_CONNECTION_CHANGED: 'MC RingCentral checks changed', RC_CREDENTIALS_REPLACED: 'MC RingCentral credentials replaced', RC_CONNECTION_REMOVED: 'MC RingCentral account removed', GOOGLE_CONNECTION_ADDED: 'MC Google account connected', GOOGLE_CONNECTION_KEY_REPLACED: 'MC Google key replaced', GOOGLE_CONNECTION_CHANGED: 'MC Google settings changed', GOOGLE_CONNECTION_REMOVED: 'MC Google account removed',
  MANY_WRONG_PASSWORDS: 'Many wrong passwords', ACCOUNT_SECURED: 'Account secured', SIGNED_OUT_EVERYWHERE: 'Signed out everywhere', STAFF_SIGNATURE_SAVED: 'Signature saved', STAFF_SIGNATURE_DELETED: 'Signature deleted', STAFF_SIGNATURE_CLEARED: 'Signature cleared', GOOGLE_GROUP_CHANGED: 'Dispatch group Add or Remove pressed (Compared with Google)' };
type Details = Record<string, unknown>;
const listed = (parts: (string | null | false)[]) => { const words = parts.filter(Boolean).join(', '); return words ? words[0].toUpperCase() + words.slice(1) : null; };
const devices = (details: Details) => devicesForgotten(typeof details.devices === 'number' ? details.devices : 0);

// Settings, and one MC's connection: kept with the administrator who changed them, and nothing happened to their account.
const MAIN = ['GOOGLE_SETTINGS_CHANGED', 'RC_SETTINGS_CHANGED'];
const ONE_MC = /^(GOOGLE|RC)_CONNECTION_|^RC_CREDENTIALS_/;
/** Whose account a row is about, or what it is about when it is no one's. */
export function accountWords(type: string, details: Details | undefined, account: string | null): string {
  if (type === 'MFA_POLICY_CHANGED') return 'Whole workspace';
  // The MCs' own connections have their own events.
  if (MAIN.includes(type)) return 'Main company';
  if (ONE_MC.test(type)) return typeof details?.domain === 'string' ? details.domain : 'One MC';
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
  if (type === 'USER_CREATED') return { what, detail: role(kept.role) };
  // The same event when only a team lead's dispatcher record changed: their role didn't.
  if (type === 'USER_ROLE_CHANGED' && Array.isArray(kept.fields) && kept.fields.includes('memberId') && !kept.fields.includes('role')) return { what: 'Team lead’s dispatcher record changed', detail: null };
  if (type === 'USER_ROLE_CHANGED') return { what, detail: role(kept.from) && role(kept.to) ? `From ${role(kept.from)} to ${role(kept.to)}` : null };
  if (type === 'USER_STATUS_CHANGED' && (kept.status === 'ACTIVE' || kept.status === 'INACTIVE')) return { what: kept.status === 'ACTIVE' ? 'Account turned on' : 'Account turned off', detail: null };
  return { what, detail: null };
}
