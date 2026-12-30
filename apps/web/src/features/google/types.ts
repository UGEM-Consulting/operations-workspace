/** Section 71 part 2: Google Workspace read-only checks, as the API sends them. */
export type GoogleUserState = 'ACTIVE' | 'SUSPENDED' | 'ARCHIVED' | 'NOT_FOUND';
export interface GoogleLine { verdict: 'MATCHES' | 'DIFFERS' | 'INFO'; state: GoogleUserState | 'MEMBER' | 'NOT_MEMBER'; expected: GoogleUserState | 'MEMBER' | 'NOT_MEMBER' | null }
export interface GoogleCheck {
  on: boolean; domain: string | null; email: string | null; otherDomain: boolean; reachable: boolean; checkedAt: string | null;
  user: { primaryEmail: string; orgUnitPath: string; lastLoginDay: string | null; state: GoogleUserState } | null;
  member: boolean | null; lines: Partial<Record<string, GoogleLine>>;
  /** Part 3: what the Google Workspace step offers now (IT and administrators, actions on, a fresh read); an older API sends none. */
  actions?: GoogleOffers;
  /** Section 75: the Google account the email was read from (an MC's, or the main company's: connectionId null); an older API sends none. */
  account?: { connectionId: string | null; mcName: string | null } | null;
  /** Section 88: a leaver's emails at other companies, each read from its own domain's Google; an older API sends none. */
  others?: GoogleOtherCheck[];
}
export interface GoogleOtherCheck {
  accountId: string;
  /** Whose Google its domain is: an MC's, or (main) the main company's; neither when no connection reads it. */
  mcName: string | null; main: boolean;
  /** Why it has no Google button (NOT_CONNECTED, OFF, KEY_REFUSED or NOT_TESTED); null when its connection can act. */
  why: string | null; reachable: boolean; checkedAt: string | null; alias: boolean; orgUnitPath: string | null; line: GoogleLine | null;
  /** The button offered now. */
  action?: 'ARCHIVE' | 'SUSPEND';
  /** Slice 2: whether they are in that company's Dispatch group, and the tick on Archive or Suspend; an older API sends neither. */
  member?: boolean | null; groupAlso?: { group: string };
}
export interface GoogleOffers {
  create?: { email: string; givenName: string; familyName: string; unit: string }; restore?: { email: string; unit: string };
  close?: { email: string; action: 'ARCHIVE' | 'SUSPEND'; forward?: boolean }; reset?: { email: string };
  /** Section 71 part B, slice 2: Delete, when the manager chose it. An older API sends waiting DELETE instead. */
  delete?: { email: string; manager?: string | null; moveTo?: string | null }; waiting?: 'LICENSES' | 'SCHEDULED' | 'DELETE' | 'DELETED' | 'SHARED' | 'MOVING';
  /** Section 83: the Dispatch group step's button, and Archive or Suspend's tick to remove them too (an older API sends neither). */
  group?: { email: string; group: string; action: 'ADD' | 'REMOVE'; back?: boolean }; groupAlso?: { group: string };
  /** Section 88 slice 2: why an account request's email isn't closed from here. */
  refusal?: string;
  /** The same, when its connection can't act now (as a removal's other emails say) or Google already has it closed. */
  why?: string; closedAlready?: { state: 'ARCHIVED' | 'SUSPENDED'; forward: boolean };
}
export type CompareKind = 'LEFT_ACTIVE' | 'NOT_IN_GOOGLE' | 'NOBODY_HERE' | 'STAFF_SUSPENDED' | 'HELD_SUSPENDED' | 'GROUP_MISSING' | 'GROUP_EXTRA';
export interface CompareRow {
  /** Section 75: 'main', an MC connection's id, or 'other' (a domain no connection reads); an older API sends none. */
  account?: string;
  kind: CompareKind | 'MATCHING' | 'OTHER_DOMAIN'; email: string;
  here: { memberId?: string; userId?: string; name: string; status: string; removalId?: string | null; setupId?: string | null } | null;
  google: { state: GoogleUserState; orgUnitPath: string | null; lastLoginDay: string | null; member: boolean | null;
    /** Section 81 slice 4: an older API sends neither. */
    twoStepOn?: boolean | null; lastLoginAt?: string | null;
    /** Section 99: the account's main address, when the row's email is only another one of it; an older API sends none. */
    main?: string | null } | null;
  known: { note: string; by: string | null; at: string } | null;
  /** Section 83 slice 2: the Dispatch group button this row offers now; an older API sends none. */
  group?: 'ADD' | 'REMOVE';
  /** Section 99, slice 8: on, and not its holder's to use now, who works here: a finished removal lists it, or they have another main one. An older API sends none. */
  aside?: 'TURNED_OFF' | 'REPLACED';
}
export interface GoogleCompare {
  on: boolean; domain: string | null; lastReadAt: string | null; lastGoodReadAt: string | null; failureCode: string | null; users: number | null; readMs: number | null; hasGroup: boolean; groupFailureCode?: string | null;
  dispatchGroup?: string | null;
  rows: CompareRow[]; counts: { needsLook: number; known: number; matching: number; otherDomain: number };
  /** Section 75: one per Google account whose checks are on, the main company first, and MC connections not read; an older API sends none. */
  accounts?: CompareAccount[]; notChecked?: { connectionId: string; mcName: string; domain: string; reason: string }[];
}
export interface CompareAccount {
  key: string; connectionId: string | null; mcName: string | null; domain: string; lastReadAt: string | null; lastGoodReadAt: string | null; failureCode: string | null;
  users: number | null; readMs: number | null; groupFailureCode: string | null; hasGroup: boolean; counts: { needsLook: number; known: number; matching: number; otherDomain: number };
  /** Section 99: why its key can't be used now (NEEDS_KEY, NOT_TESTED, KEY_UNREADABLE), while its last good read shows; an older API sends none. */
  paused?: string | null;
  /** Section 83 slice 2: this account's Dispatch group, for the Add and Remove dialogs; an older API sends none. */
  dispatchGroup?: string | null;
}
export interface GoogleSettings {
  version: number; checksOn: boolean; dispatchGroup: string | null; connected: boolean; domain: string | null; serviceAccount: string | null;
  lastReadAt: string | null; lastGoodReadAt: string | null; lastFailureCode: string | null; lastReadUsers: number | null; lastReadMs: number | null; groupFailureCode?: string | null; users: number;
  lastTestAt: string | null; lastTest: GoogleTest | null; updatedAt: string | null; updatedBy: string | null;
  /** Section 71 part 1: Sign in with Google (an older API sends none). */
  signIn?: { on: boolean; configured: boolean; redirectUris: string[]; linked: number };
  /** Part 3: the actions switch and the two settings an administrator confirms (an older API sends none). */
  actions?: { on: boolean; licensesConfirmedAt: string | null; licensesConfirmedBy: string | null; forwardingOffConfirmedAt: string | null; forwardingOffConfirmedBy: string | null;
    /** Section 83: when the last test found the service account a Manager of the Dispatch group (an older API sends none). */
    groupManagePassedAt?: string | null };
}
export interface GoogleTest { at: string; steps: { key: string; ok: boolean; count?: number; code?: string }[] }
/** Safe failure codes in words; an unknown code shows as itself. */
export const FAILURE_WORDS: Record<string, string> = {
  TIMEOUT: 'Google didn’t answer in time', NETWORK: 'Google couldn’t be reached', BAD_KEY: 'The service account key can’t sign in', BAD_ANSWER: 'Google answered in an unexpected form',
  NOT_SET_UP: 'Google isn’t connected', TOKEN_HTTP_400: 'Google refused the key (it may have expired or been deleted)', TOKEN_HTTP_401: 'Google refused the key',
  HTTP_401: 'Google refused the sign-in', HTTP_403: 'The service account isn’t allowed to read this (check its admin role)', HTTP_404: 'Not found in Google (check the domain or the group’s email)',
  HTTP_429: 'Google asked us to slow down', HTTP_5XX: 'Google had a problem', TOO_MANY_USERS: 'More users than one read covers', TOO_MANY_MEMBERS: 'More group members than one read covers', FAILED: 'The read failed',
  NOT_MANAGER: 'The service account isn’t a Manager of the Dispatch group', NO_GROUP: 'Google has no group at that address (or doesn’t show it to the service account)',
};
/** Section 75: an MC's name as an owner (“Lakeside’s”, “Bluebird Logistics’”). */
export const possessive = (name: string) => /s$/i.test(name) ? `${name}’` : `${name}’s`;
/** Section 88: why an email has no Google button now (NOT_CONNECTED, OFF, KEY_REFUSED or NOT_TESTED); a reason this page doesn't know says nothing. */
export const byHandWhy = (why: string, mc: string | null) => ({ NOT_CONNECTED: mc ? `${possessive(mc)} Google isn’t connected.` : 'Google isn’t connected.', OFF: mc ? `Google buttons are off for ${mc}.` : 'The Google buttons are off.',
  KEY_REFUSED: `${mc ? `${possessive(mc)} ` : 'The '}Google connection needs a new key.`, NOT_TESTED: `${mc ? `${possessive(mc)} ` : 'The '}Google connection isn’t tested yet.` } as Record<string, string>)[why] ?? '';
/** Whose Google didn't answer just now, among those this checklist reads (one that isn't connected is never asked, so never missed). */
export function unreachedGoogles(check: Pick<GoogleCheck, 'email' | 'otherDomain' | 'reachable' | 'account' | 'others'>): string[] {
  const whose = (mcName: string | null | undefined) => mcName ? `${possessive(mcName)} Google` : 'our Google';
  return [...new Set([...(check.email && !check.otherDomain && !check.reachable ? [whose(check.account?.mcName)] : []), ...(check.others ?? []).filter(other => !other.reachable).map(other => whose(other.main ? null : other.mcName))])];
}
export const failureWords = (code: string | null | undefined) => code ? FAILURE_WORDS[code] ?? code : null;

/** Section 75: one MC's own Google Workspace account, as GET google/connections sends it (administrators). Never a key. */
export type GoogleConnectionState = 'NOT_TESTED' | 'CONNECTED' | 'NEEDS_KEY' | 'REMOVED';
export interface GoogleConnectionTest { at: string; steps: { key: string; ok: boolean; count?: number; inUnits?: number; code?: string }[]; signInClient?: boolean }
export interface GoogleConnection {
  id: string; domain: string; mc: { id: string; name: string; mcNumber: string | null; accountsOnly: boolean }; state: GoogleConnectionState; version: number;
  serviceAccount: string; keyId: string | null; keyAddedAt: string; keyAddedBy: string | null; replaceBy: string | null;
  signInClient: { clientId: string; secretStored: boolean } | null; parts: { checks: boolean; actions: boolean; signIn: boolean };
  lastTestAt: string | null; lastTest: GoogleConnectionTest | null; keyRefusedAt: string | null; keyRefusedCode: string | null; createdAt: string; removedAt: string | null;
  /** Slice 2: the read-only checks for this MC; an older API sends none. */
  checks?: { dispatchGroup: string | null; lastReadAt: string | null; lastGoodReadAt: string | null; failureCode: string | null; users: number | null; groupFailureCode: string | null };
  /** Slice 3: the change role's last passed test and the two Admin console ticks; an older API sends none. */
  /** Slice 4: how many staff linked their Google account at this MC; an older API sends none. */
  signIn?: { linked: number };
  /** Section 99: differences marked as known, which go with the connection; an older API sends none. */
  marks?: number;
  actions?: { changeRolePassedAt: string | null; licensesConfirmedAt: string | null; licensesConfirmedBy: string | null; forwardingOffConfirmedAt: string | null; forwardingOffConfirmedBy: string | null;
    /** Section 83 slice 2: the last test found the service account a Manager of this MC's Dispatch group; an older API sends none. */
    groupManagePassedAt?: string | null };
}
export interface GoogleConnections {
  encryptionReady: boolean; mainDomain: string | null; redirectUris?: string[];
  main: { connected: boolean; domain: string | null; serviceAccount: string | null; parts: { checks: boolean; actions: boolean; signIn: boolean }; lastReadAt: string | null };
  connections: GoogleConnection[]; mcs: { id: string; name: string; mcNumber: string | null; accountsOnly: boolean }[];
}
