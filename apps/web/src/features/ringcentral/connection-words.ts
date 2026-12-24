import { guideStepFor } from './connect-guide-steps.ts';
import { type RcConnection, type RcTestStep } from './types.ts';

/** Section 89: an MC's RingCentral connection in words, apart from the page so it can be tested. Never a code on the page. */
export const possessive = (name: string) => /s$/i.test(name) ? `${name}’` : `${name}’s`;

/** What refused the credentials: the client ID or secret (RC_TOKEN_401), credentials this server can't open, or the JWT. */
export const refusedWhat = (code: string | null | undefined) => code === 'RC_TOKEN_401' ? 'the client ID or secret' : 'the JWT';
export function refusedTitle(connection: Pick<RcConnection, 'refusedCode' | 'mc'>) {
  return connection.refusedCode === 'KEY_UNREADABLE' ? `${possessive(connection.mc.name)} RingCentral credentials can’t be opened` : `RingCentral refused ${possessive(connection.mc.name)} ${refusedWhat(connection.refusedCode).replace('the ', '')}`;
}
/** What to do about it: Replace credentials is the page's main button then. */
export function refusedFix(connection: Pick<RcConnection, 'refusedCode' | 'mc'>) {
  return connection.refusedCode === 'KEY_UNREADABLE' ? 'They were stored with another RINGCENTRAL_KEYS_ENCRYPTION_KEY. If other MCs say the same, put the old key back in the API’s settings on Render, and nothing needs replacing. If it’s only this one, replace the Client ID, the secret and the JWT.'
    : connection.refusedCode === 'RC_TOKEN_401' ? `Check both against the app in ${possessive(connection.mc.name)} developer console (step 4 of the guide) and make a new JWT (step 5), then replace the credentials.`
      : `It may be for another app, copied wrong, expired or revoked: make a new JWT (step 5 of the guide), then replace the credentials.`;
}
/** Replace credentials' secret field: whether it may stay empty, and what it asks for, by what refused the stored ones and whether the Client ID typed is another app's. */
export function secretField(connection: Pick<RcConnection, 'refusedCode' | 'clientId'>, clientId: string): { optional: boolean; hint: string } {
  if (clientId.trim() !== connection.clientId) return { optional: false, hint: 'That app’s own secret, from its Credentials tab (step 4).' };
  if (connection.refusedCode === 'KEY_UNREADABLE') return { optional: false, hint: 'From the app’s Credentials tab (step 4).' };
  return { optional: true, hint: connection.refusedCode === 'RC_TOKEN_401' ? 'Copy it again from the app’s Credentials tab (step 4). Empty keeps the stored one.' : 'Leave empty to keep the stored one.' };
}
/** A test that found another account: only new credentials fix it. */
export const wrongAccount = (code: string | null | undefined) => code === 'OTHER_MC';
/** RingCentral's safe codes in words (never the code itself on a page, as the rules sheet asks). */
const FAILED: Record<string, string> = {
  RC_TOKEN_400: 'RingCentral refused the JWT. It may be for another app, copied wrong, expired or revoked.', RC_TOKEN_401: 'RingCentral refused the client ID or secret. Check both against the app’s Credentials tab.',
  RC_TOKEN_429: 'RingCentral asked us to wait. Try again in a minute.', RC_429: 'RingCentral asked us to wait. Try again in a minute.',
  RC_401: 'RingCentral refused the sign-in. Run Test connection again; if it fails again, make a new JWT.', RC_403: 'The app or the integration user’s role isn’t allowed to read this. Check that the app has Read Accounts, and that the integration user has the role Workspace read with its four permissions. If all are right, don’t give the role more rights: tell the workspace’s developer.',
  RC_404: 'RingCentral couldn’t find the account’s users.', RC_5XX: 'RingCentral had a problem on its side. Try again later.', RC_TOKEN_5XX: 'RingCentral had a problem on its side. Try again later.',
  TIMEOUT: 'RingCentral didn’t answer within 10 seconds. Try again in a few minutes.', NETWORK: 'RingCentral couldn’t be reached. Try again in a few minutes.',
  BAD_ANSWER: 'RingCentral answered in an unexpected form. Try again later; if it keeps happening, tell the workspace’s developer.', TOO_MANY_PAGES: 'RingCentral has more users than the workspace reads at once. Tell the workspace’s developer.',
  FILTER_IGNORED: 'RingCentral sent more than the listed test users, so staging stopped reading. Tell the workspace’s developer.',
  KEY_UNREADABLE: 'The stored credentials can’t be opened with this server’s RINGCENTRAL_KEYS_ENCRYPTION_KEY.', NOT_LISTED: 'No test user is listed for this connection, so staging asked RingCentral nothing.',
};
const failureWords = (code: string | null | undefined) => FAILED[code ?? ''] ?? 'The test failed. Try again in a few minutes.';
/** Why a read of an MC's account failed, in words. */
export const readFailureWords = (code: string | null | undefined) => FAILED[code ?? ''] ?? 'The read failed. Try again in a few minutes.';
/** Connected with its checks on, but the last read failed: a warning in the list, above those that work. */
export const readFailing = (connection: Pick<RcConnection, 'state' | 'checksOn' | 'lastFailureCode'>) => connection.state === 'CONNECTED' && connection.checksOn && !!connection.lastFailureCode;
/** A read that failed with one of these pauses the checks. */
export const pausesChecks = (code: string | null | undefined) => ['RC_TOKEN_400', 'RC_TOKEN_401', 'KEY_UNREADABLE'].includes(code ?? '');
const TITLES: Record<string, [passed: string, failed: string]> = { SIGN_IN: ['Signed in to RingCentral', 'Couldn’t sign in to RingCentral'], ACCOUNT: ['', 'Another account'], READ_USERS: ['Read users', 'Couldn’t read users'],
  READ_NUMBERS: ['Read direct numbers', 'Couldn’t read direct numbers'], FIELDS: ['Only the fields we keep', 'A step failed'] };
export const n = (count: number | null | undefined, one: string) => `${count ?? 0} ${one}${count === 1 ? '' : 's'}`;

/** The JWT's date, once it is over too: with the checks off nothing asks RingCentral, so the state can't say so. */
export const jwtOver = (expiresAt: string | null, now = Date.now()) => !!expiresAt && Date.parse(expiresAt) <= now;
/** From 14 days before the JWT's date, and after it: the list, the MC's page and the Overview all warn by this. A refusal already says more. */
export const jwtEnding = (connection: { jwtExpiresAt: string | null; state: string }, now = Date.now()): 'SOON' | 'OVER' | null => !connection.jwtExpiresAt || connection.state === 'REFUSED' || connection.state === 'REMOVED' ? null
  : jwtOver(connection.jwtExpiresAt, now) ? 'OVER' : Date.parse(connection.jwtExpiresAt) - now < 14 * 86_400_000 ? 'SOON' : null;
/** What the last test left to say on the page when its dialog is closed: what failed, or the role's warning. A refusal has its own words. */
export function lastTestStep(connection: Pick<RcConnection, 'lastTest' | 'state'>): { step: RcTestStep; failed: boolean } | null {
  if (connection.state === 'REFUSED' || !connection.lastTest) return null;
  const failed = connection.lastTest.steps.find(step => !step.ok && !step.warning), warned = connection.lastTest.steps.find(step => step.warning && step.code === 'MORE_THAN_READ');
  return failed ? { step: failed, failed: true } : warned ? { step: warned, failed: false } : null;
}

/** One line of an MC's Test connection: its title, the words under it, and the guide's step that fixes it. */
export function mcStepWords(step: RcTestStep, connection: Pick<RcConnection, 'mc' | 'onlyTestUsers'>): { title: string; line: string; step: string | null } {
  const mc = possessive(connection.mc.name);
  if (step.key === 'ROLE') return step.ok ? { title: 'The integration user can only read', line: 'Its role showed no permission to change users.', step: null }
    : step.code === 'MORE_THAN_READ' ? { title: 'The integration user can do more than read', line: `If the JWT wasn’t made as UGEM Workspace, make a new one and replace the credentials. If it was, remove the extra permission from Workspace read in ${mc} Admin Portal. The connection works either way.`, step: guideStepFor('ROLE') }
      : { title: 'Couldn’t check the integration user’s role', line: `Check in ${mc} Admin Portal that it has only the role “Workspace read”; the connection works either way.`, step: null };
  const [passed, failed] = TITLES[step.key] ?? ['Another check passed', 'Another check failed'];
  if (!step.ok) {
    const line = step.code === 'OTHER_MC' ? `These credentials are for ${step.mcName ? possessive(step.mcName) : 'another MC’s'} account. Make the app in ${mc} own account, then replace the credentials with the new app’s.` : failureWords(step.code);
    return { title: step.key === 'ACCOUNT' && !wrongAccount(step.code) ? 'Couldn’t check whose account it is' : failed, line, step: guideStepFor(step.key, step.code) };
  }
  const line = step.key === 'SIGN_IN' ? `JWT accepted for ${mc} own app.` : step.key === 'ACCOUNT' ? 'Not another MC’s account.'
    : step.key === 'READ_USERS' ? connection.onlyTestUsers ? `${step.count ?? 0} of the ${n(connection.onlyTestUsers, 'test user')} listed for staging.` : `${n(step.count, 'user')} (call queues and other kinds are skipped).`
      : step.key === 'READ_NUMBERS' ? `${n(step.count, 'number')} on users${connection.onlyTestUsers ? '' : ` · ${n(step.companyCount, 'company number')}`}.`
        : step.key === 'FIELDS' ? 'Contact details RingCentral sends are dropped; calls, messages and recordings are never asked for.' : '';
  return { title: step.key === 'ACCOUNT' ? `${mc} own account` : passed, line, step: null };
}

/** The dialog's field a refused Add or Replace is about (the API's reason), or null: the message is shown on its own. */
export type RcField = 'MC' | 'CLIENT_ID' | 'CLIENT_SECRET' | 'JWT' | 'EMAILS' | 'CODE';
export const RC_FIELDS: RcField[] = ['MC', 'CLIENT_ID', 'CLIENT_SECRET', 'JWT', 'EMAILS', 'CODE'];
/** What the form can say before asking the API (the same words): the first problem, or null. keepsSecretOf: on Replace, the Client ID whose stored secret an empty field keeps. */
export function credentialProblem(form: { clientId: string; secret: string; jwt: string; emails: string; code: string }, needsTestUsers: boolean, keepsSecretOf?: string): { field: RcField; text: string } | null {
  if (!/^[A-Za-z0-9._-]{10,200}$/.test(form.clientId.trim())) return { field: 'CLIENT_ID', text: 'Enter the Client ID from the app’s Credentials tab, with no spaces.' };
  if (keepsSecretOf !== undefined && !form.secret.trim()) { if (form.clientId.trim() !== keepsSecretOf) return { field: 'CLIENT_SECRET', text: 'A new Client ID has its own secret. Enter it too.' }; }
  else if (!/^[A-Za-z0-9._~+/=-]{10,200}$/.test(form.secret.trim())) return { field: 'CLIENT_SECRET', text: 'Enter the Client secret from the app’s Credentials tab, with no spaces.' };
  if (!/^[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+$/.test(form.jwt.trim())) return { field: 'JWT', text: 'That isn’t a JWT. Copy it again from the developer console.' };
  if (needsTestUsers && !emailsOf(form.emails).length) return { field: 'EMAILS', text: 'List the test users’ emails first: staging reads only them.' };
  if (!/^[\s0-9A-Za-z-]{6,20}$/.test(form.code.trim())) return { field: 'CODE', text: 'Enter the code from your authenticator app.' };
  return null;
}
export const emailsOf = (text: string) => text.split(/[\s,;]+/).filter(Boolean);
