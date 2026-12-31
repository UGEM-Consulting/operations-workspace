// GET security/history (section 94): about 130 fictional events over a year, every kind of them, with an administrator (Sam Reed) whose
// changes can be followed. Administrators never sign in on a trusted device.
import type { SecurityHistory } from '@/lib/api-schemas';
import { users } from './admin.ts';
import { at, uid } from './world.ts';

/** The API's tab of each kind (HISTORY_KINDS in security-history.ts there); demo-records.test.ts checks that both say the same. */
export const DEMO_HISTORY_TABS: Record<string, string[]> = {
  ACCOUNTS: ['SIGN_UP_LINK_SHARED', 'SIGN_UP_LINK_CANCELLED', 'USER_CREATED', 'USER_STATUS_CHANGED', 'USER_ROLE_CHANGED', 'USER_NAME_CHANGED', 'USER_EMAIL_CHANGED', 'USER_VIEW_ACCESS_CHANGED', 'USER_RECOVERIES_CHANGED', 'USER_EMERGENCY_CHANGED', 'ACCOUNT_SECURED', 'SIGNED_OUT_EVERYWHERE', 'STAFF_SIGNATURE_SAVED', 'STAFF_SIGNATURE_DELETED', 'STAFF_SIGNATURE_CLEARED'],
  WAYS_IN: ['USER_PASSWORD_SET', 'PASSWORD_CHANGED', 'MFA_ENROLLED', 'MFA_DISABLED', 'MFA_RESET_BY_ADMIN', 'MFA_AUTHENTICATOR_REPLACED', 'MFA_RECOVERY_CODES_REGENERATED', 'GOOGLE_LINKED', 'GOOGLE_UNLINKED'],
  SIGN_INS: ['MANY_WRONG_PASSWORDS', 'MFA_LOCKED_OUT', 'MFA_UNLOCKED', 'MFA_RECOVERY_CODE_USED', 'EMERGENCY_SIGN_IN', 'GOOGLE_SIGN_IN_REFUSED', 'TRUSTED_DEVICE_ADDED', 'TRUSTED_DEVICE_FORGOTTEN', 'TRUSTED_DEVICE_USED'],
  SETTINGS: ['MFA_POLICY_CHANGED', 'GOOGLE_SETTINGS_CHANGED', 'GOOGLE_CONNECTION_ADDED', 'GOOGLE_CONNECTION_KEY_REPLACED', 'GOOGLE_CONNECTION_CHANGED', 'GOOGLE_CONNECTION_REMOVED', 'RC_SETTINGS_CHANGED', 'RC_CONNECTION_ADDED', 'RC_CONNECTION_CHANGED', 'RC_CREDENTIALS_REPLACED', 'RC_CONNECTION_REMOVED', 'GOOGLE_GROUP_CHANGED'],
};
// Staff accounts by their place in users(): the everyday administrator, the GM, two dispatch managers, IT, Safety, claims, a team lead, a View only account and a second administrator.
const [ALEX, JAMIE, CASEY, ROBIN, TAYLOR, DIRECTOR, QUINN, DREW, RILEY, LEAD, DEVON, JESSE, LEE, REED] = Array.from({ length: 14 }, (_, index) => index);
type Row = [daysAgo: number, type: string, account: number, actor: number | null, metadata?: Record<string, unknown>];
const mc = 'Bluebird Logistics', domain = 'bluebird.example.test';
const ROWS: Row[] = [
  [0.002, 'MANY_WRONG_PASSWORDS', TAYLOR, null], [0.004, 'MANY_WRONG_PASSWORDS', ROBIN, null], [0.014, 'MFA_LOCKED_OUT', CASEY, null],
  [0.09, 'GOOGLE_SIGN_IN_REFUSED', JAMIE, null, { reason: 'NOT_LINKED' }], [0.13, 'ACCOUNT_SECURED', TAYLOR, ALEX, { devices: 1, google: true, telegram: true, twoStep: false, signature: false }],
  [0.2, 'SIGNED_OUT_EVERYWHERE', ROBIN, REED, { devices: 2 }], [0.25, 'MFA_UNLOCKED', ROBIN, ALEX, { codes: false, passwords: true }], [0.8, 'USER_EMERGENCY_CHANGED', REED, ALEX, { emergency: true }],
  [2, 'USER_PASSWORD_SET', TAYLOR, ALEX], [2.1, 'MFA_RESET_BY_ADMIN', ROBIN, REED, { password: true, devices: 1, signature: true }], [3, 'USER_ROLE_CHANGED', ROBIN, ALEX, { fields: ['role'], from: 'TEAM_LEAD', to: 'DISPATCHER_MANAGER' }],
  [0.3, 'SIGN_UP_LINK_SHARED', ALEX, ALEX, { role: 'RECOVERY_MANAGER' }], [1.1, 'SIGN_UP_LINK_CANCELLED', REED, REED, { role: 'SAFETY_STAFF' }],
  [2.5, 'USER_RECOVERIES_CHANGED', LEAD, ALEX, { on: true }], [3.1, 'USER_VIEW_ACCESS_CHANGED', ROBIN, ALEX, { added: ['SAFETY'], removed: [], files: [], withFiles: [] }], [4, 'USER_STATUS_CHANGED', LEE, ALEX, { status: 'INACTIVE' }], [4.1, 'USER_ROLE_CHANGED', LEE, ALEX, { fields: ['role'], from: 'SYSTEM_ADMIN', to: 'VIEWER' }],
  [5, 'MFA_POLICY_CHANGED', ALEX, ALEX, { from: 'ALL_STAFF', to: 'ADMINS' }], [6, 'GOOGLE_CONNECTION_CHANGED', REED, REED, { domain, fields: ['signInOn'], checksOn: true, signInOn: true }],
  [7, 'RC_CONNECTION_CHANGED', REED, REED, { mc, fields: ['checksOn'], checksOn: true }], [7.1, 'RC_CONNECTION_ADDED', REED, REED, { mc }], [9, 'GOOGLE_UNLINKED', DREW, null, { reason: 'google-email-changed' }], [9.01, 'GOOGLE_SIGN_IN_REFUSED', DREW, null, { reason: 'EMAIL_CHANGED' }],
  [11, 'GOOGLE_SIGN_IN_REFUSED', JESSE, JESSE, { reason: 'LINK_EMAIL_DIFFERS' }], [12, 'GOOGLE_GROUP_CHANGED', TAYLOR, TAYLOR, { action: 'GROUP_REMOVE', result: 'DONE', already: false, domain, mc, someoneElse: true }],
  [13, 'GOOGLE_GROUP_CHANGED', ROBIN, TAYLOR, { action: 'GROUP_ADD', result: 'FAILED', domain, mc, someoneElse: false }], [15, 'TRUSTED_DEVICE_FORGOTTEN', QUINN, QUINN], [16, 'GOOGLE_SETTINGS_CHANGED', ALEX, ALEX, { fields: ['checksOn', 'actionsOn'], checksOn: true, actionsOn: true }],
  [18, 'USER_EMAIL_CHANGED', DEVON, ALEX], [18.01, 'GOOGLE_UNLINKED', DEVON, ALEX, { reason: 'email-changed' }], [21, 'MFA_RECOVERY_CODE_USED', JAMIE, JAMIE], [21.01, 'MFA_RECOVERY_CODES_REGENERATED', JAMIE, JAMIE], [21.02, 'MFA_AUTHENTICATOR_REPLACED', JAMIE, JAMIE],
  [25, 'RC_SETTINGS_CHANGED', ALEX, ALEX, { fields: ['checksOn'], checksOn: false }], [30, 'STAFF_SIGNATURE_SAVED', CASEY, CASEY], [34, 'USER_NAME_CHANGED', JESSE, ALEX], [39, 'USER_EMERGENCY_CHANGED', REED, ALEX, { emergency: false }], [40, 'EMERGENCY_SIGN_IN', REED, REED], [41, 'USER_EMERGENCY_CHANGED', REED, ALEX, { emergency: true }],
  [48, 'RC_CREDENTIALS_REPLACED', ALEX, ALEX, { mc }], [55, 'GOOGLE_CONNECTION_KEY_REPLACED', REED, REED, { domain }], [60, 'STAFF_SIGNATURE_CLEARED', ROBIN, ALEX], [62, 'USER_VIEW_ACCESS_CHANGED', DEVON, ALEX, { added: [], removed: [], files: ['DISPATCH'], withFiles: ['DISPATCH'] }],
  [70, 'GOOGLE_CONNECTION_ADDED', REED, REED, { domain }], [75, 'PASSWORD_CHANGED', QUINN, QUINN], [80, 'MFA_DISABLED', QUINN, QUINN], [90, 'GOOGLE_CONNECTION_REMOVED', ALEX, ALEX, { domain: 'cedar.example.test', links: 3 }], [95, 'RC_CONNECTION_REMOVED', ALEX, ALEX, { mc: 'Cedar Line Carriers' }],
  [110, 'STAFF_SIGNATURE_DELETED', CASEY, CASEY], [120, 'GOOGLE_LINKED', REED, REED], [121, 'MFA_ENROLLED', REED, REED], [121.1, 'USER_ROLE_CHANGED', REED, ALEX, { fields: ['role'], from: 'DISPATCHER_MANAGER', to: 'SYSTEM_ADMIN' }], [130, 'USER_ROLE_CHANGED', LEAD, ALEX, { fields: ['memberId'] }],
  [140, 'TRUSTED_DEVICE_ADDED', ROBIN, ROBIN], [141, 'TRUSTED_DEVICE_ADDED', CASEY, CASEY],
  ...[JAMIE, CASEY, ROBIN, TAYLOR, DIRECTOR, QUINN, DREW, RILEY, LEAD, DEVON, JESSE, LEE, REED].flatMap((who, index): Row[] => [[200 + index * 13, 'USER_CREATED', who, ALEX, { role: who === REED ? 'DISPATCHER_MANAGER' : who === LEE ? 'SYSTEM_ADMIN' : users()[who].role }], [199.9 + index * 13, 'PASSWORD_CHANGED', who, who]]),
  // Sign-ins on trusted devices: most of a real history.
  ...Array.from({ length: 56 }, (_, index): Row => { const who = [ROBIN, CASEY, LEAD, QUINN][index % 4]; return [0.5 + index * 2.4, 'TRUSTED_DEVICE_USED', who, who]; }),
];
const PAGE = 50;
/** The page asked for, filtered as the API does; null for a person who doesn't exist (400 there). */
export function securityHistory(query: URLSearchParams): SecurityHistory | null {
  const staff = users(), name = (index: number | null) => index === null ? null : `${staff[index].firstName} ${staff[index].lastName}`;
  const tab = query.get('tab') ?? 'ALL', search = (query.get('search') ?? '').trim().toLowerCase(), id = query.get('person'), person = id ? staff.findIndex(user => user.id === id) : null;
  if (person === -1) return null;
  const events = ROWS.map((row, index) => ({ row, index })).sort((a, b) => a.row[0] - b.row[0])
    .filter(({ row: [, type, account, actor] }) => (tab === 'ALL' || DEMO_HISTORY_TABS[tab]?.includes(type)) && (type !== 'TRUSTED_DEVICE_USED' || query.get('devices') === 'true')
      && (person === null || account === person || actor === person) && (!search || [name(account), name(actor)].some(text => text?.toLowerCase().includes(search))));
  const pageCount = Math.max(1, Math.ceil(events.length / PAGE)), page = Math.min(Number(query.get('page') ?? 1), pageCount), one = person === null ? null : staff[person];
  return { total: events.length, page, pageCount, pageSize: PAGE, person: one && { id: one.id, firstName: one.firstName, lastName: one.lastName, role: one.role,
      // Lee Carter was an administrator until 4 days ago.
      workedAs: person === LEE || one.role === 'SYSTEM_ADMIN' ? 'SYSTEM_ADMIN' : one.role === 'IT_SPECIALIST' ? 'IT_SPECIALIST' : null },
    events: events.slice((page - 1) * PAGE, page * PAGE).map(({ row: [days, type, account, actor, metadata], index }) => ({ id: uid(30, index + 1), type, createdAt: at(-days), account: name(account), actor: name(actor), self: actor === account, metadata: metadata ?? {} })) };
}
