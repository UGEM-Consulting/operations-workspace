/**
 * Section 85: Settings › RingCentral, as GET ringcentral/settings sends it (administrators). Never a credential: only whether
 * one is set, when the JWT expires, and how the last test went (counts and safe codes).
 */
export type RcState = 'NOT_CONFIGURED' | 'CONNECTED' | 'REFUSED';
export interface RcTestStep { key: string; ok: boolean; count?: number; companyCount?: number; extension?: string | null; code?: string; warning?: boolean; /** Another account: the MC it belongs to (section 89). */ mcName?: string }
export interface RcTest { at: string; passed: boolean; steps: RcTestStep[] }
export interface RcSettings {
  version: number; checksOn: boolean;
  /** Section 89: false for the emergency administrator, who may only turn the checks off. An older API sends none. */
  canTurnOn?: boolean; state: RcState; configured: boolean; jwtExpiresAt: string | null;
  /** Staging: how many test users it reads (RINGCENTRAL_ONLY_EMAILS); 0 everywhere else. */
  onlyTestUsers: number;
  lastTestAt: string | null; lastTest: RcTest | null; testPassedAt: string | null; refusedAt: string | null;
  /** Which refusal: RC_TOKEN_400 (the JWT) or RC_TOKEN_401 (the client ID or secret); kept until a test passes. An older API sends none. */
  refusedCode?: string | null; lastFailureCode: string | null;
  lastReadAt: string | null; lastGoodReadAt: string | null;
  /** Slice 2: the last read's counts, and when the copy is emptied without another good read; an older API sends none. */
  lastReadUsers?: number | null; lastReadNumbers?: number | null; emptiesAt?: string | null;
  /** Slice 3: how many differences are marked as known (turning the checks off clears them). */
  marks?: number;
  updatedAt: string | null; updatedBy: string | null;
}

/** Section 89: one MC's own RingCentral account (GET ringcentral/connections). Never the secret or the JWT. */
export interface RcConnection {
  id: string; mc: { id: string; name: string; mcNumber: string | null; accountsOnly: boolean }; version: number; state: 'NOT_TESTED' | 'CONNECTED' | 'REFUSED' | 'REMOVED';
  clientId: string; jwtExpiresAt: string | null; credentialsAddedAt: string; credentialsAddedBy: string | null;
  /** Staging: how many test users it reads; 0 everywhere else. */
  onlyTestUsers: number; checksOn: boolean;
  lastTestAt: string | null; lastTest: RcTest | null; testPassedAt: string | null;
  /** Which refusal: RC_TOKEN_400 (the JWT), RC_TOKEN_401 (the client ID or secret) or KEY_UNREADABLE (stored with another key). */
  refusedAt: string | null; refusedCode: string | null; createdAt: string;
  /** Slice 2a, as the main company's; an older API sends none (its checks can't be turned on yet). */
  lastReadAt?: string | null; lastGoodReadAt?: string | null; lastFailureCode?: string | null; lastReadUsers?: number | null; lastReadNumbers?: number | null; emptiesAt?: string | null; marks?: number;
}
/** Read now's answer, for one MC: whether it read, why not, and the last good read. */
export interface RcReadNow { read: boolean; recent?: boolean; reading?: boolean; failureCode?: string; readAt: string | null; users: number | null; numbers: number | null }
export interface RcConnections { encryptionReady: boolean; /** Staging: adding one needs its test users. */ needsTestUsers: boolean; connections: RcConnection[]; mcs: { id: string; name: string; mcNumber: string | null; accountsOnly: boolean }[] }

/** RingCentral's safe codes in words (never the code itself on a page, as the rules sheet asks). */
const WORDS: Record<string, string> = {
  RC_TOKEN_400: 'RingCentral refused the JWT. It may have expired, been revoked, or be for another app. Make a new JWT for the integration user in the developer console, put it in the server’s settings, then run Test connection.',
  RC_TOKEN_401: 'RingCentral refused the app’s client ID or secret. Check both in the server’s settings against the app in the developer console, then run Test connection.',
  RC_TOKEN_429: 'RingCentral asked us to wait. Try again in a minute.', RC_429: 'RingCentral asked us to wait. Try again in a minute.',
  RC_401: 'RingCentral refused the sign-in. Run Test connection again; if it fails again, make a new JWT.', RC_403: 'The app or the integration user’s role isn’t allowed to read this. The app needs Read Accounts, and the role must be able to view users.',
  RC_404: 'RingCentral couldn’t find the account’s users. Check that the JWT belongs to the main company’s account.', RC_5XX: 'RingCentral had a problem on its side. Try again later.', RC_TOKEN_5XX: 'RingCentral had a problem on its side. Try again later.',
  TIMEOUT: 'RingCentral didn’t answer within 10 seconds. Try again in a few minutes.', NETWORK: 'RingCentral couldn’t be reached. Try again in a few minutes.',
  BAD_ANSWER: 'RingCentral answered in an unexpected form. Try again later; if it keeps happening, tell the workspace’s developer.',
  TOO_MANY_PAGES: 'RingCentral has more users than the workspace reads at once. Tell the workspace’s developer.',
  FILTER_IGNORED: 'RingCentral sent more than the listed test users, so staging stopped reading. Check RINGCENTRAL_ONLY_EMAILS, and tell the workspace’s developer.', NOT_SET_UP: 'RingCentral isn’t set up in the server’s settings.',
};
export const rcFailureWords = (code: string | null | undefined, what: 'test' | 'read' = 'test') => code ? WORDS[code] ?? `The ${what} failed. Try again in a few minutes.` : null;
/** The integration user's extension, from the last test's role step. */
export const rcExtension = (test: RcTest | null) => test?.steps.find(step => step.key === 'ROLE')?.extension ?? null;

/** Slice 2: what RingCentral says under a checklist's RingCentral step (GET ringcentral/checks/:kind/:id). */
export type RcLineState = 'ENABLED' | 'DISABLED' | 'NOT_ACTIVATED' | 'OTHER_EXTENSION' | 'NOT_FOUND' | 'UNKNOWN';
export interface RcLine { verdict: 'MATCHES' | 'DIFFERS' | 'INFO'; state: RcLineState; expected: RcLineState | null;
  /** RingCentral's extension for the user it found. */
  extension: string | null;
  /** Found by company email, since no number is recorded here. */
  byEmail?: boolean;
  /** IT recorded the number as the company's own, no person's: it may stay on. */
  companyLine?: boolean;
  /** A number kept for someone else that is still on the leaver's own user. */
  theirs?: boolean;
  /** Who here holds a leaver's number now, so its user stays enabled. */
  keptFor?: string;
  /** Slice 3: what Use these fills in on an open setup with no number recorded, for IT; others: that user's other numbers. */
  fill?: { number: string; extension: string | null; others: string[] } }
export interface RcCheck {
  on: boolean;
  /** RingCentral refused the account's credential: its checks are paused. */
  refused: boolean;
  /** Not looked up: the number's account isn't read, or nobody knows which it is (why says it; an older API sends none). */
  byHand: boolean;
  why?: 'CHECKS_OFF' | 'UNREADABLE' | 'REFUSED' | 'NOT_TESTED' | 'NOT_CONNECTED' | 'NO_ACCOUNT' | 'NOT_LISTED' | null;
  /** Section 89: the MC whose own account it is; null: the main company's. */
  mcName?: string | null; refusedAt?: string | null; refusedCode?: string | null;
  reachable: boolean;
  /** RingCentral's rate limit asked the workspace to wait. */
  waiting: boolean;
  checkedAt: string | null; number: string | null; lines: { RINGCENTRAL?: RcLine };
}

/** Slice 3: Compared with RingCentral (GET ringcentral/compare), for IT and administrators. */
export type RcCompareKind = 'LEFT_ENABLED' | 'NOT_IN_RC' | 'DISABLED_WORKING' | 'ON_OTHER_USER' | 'EXT_DIFFERS' | 'NOT_RECORDED' | 'TWO_ACCOUNTS' | 'NOBODY_HERE';
export interface RcCompareRow {
  kind: RcCompareKind | 'MATCHING' | 'NOT_CHECKED'; /** The number's key, digits only: what a mark is kept under. */ key: string; number: string; extension: string | null;
  here: { memberId?: string; userId?: string; name: string; status: string; leftOn: string | null; removalId: string | null; setupId: string | null } | null;
  rc: { state: RcLineState; extension: string | null; name: string | null; email: string | null } | null;
  extensionHas: string | null; reason: 'OTHER_COMPANY' | 'NO_EMAIL' | 'NO_ACCOUNT' | null; companyLine: boolean; usedBy: string[]; seen: string; known: { note: string; by: string | null; at: string } | null;
  /** Section 89 slice 2b: the account the row is of ('main' or an MC's connection; null: checked in none), what each of two says, and the MC expected to have it. An older API sends none. */
  account?: string | null; sides?: { account: string; rc: RcCompareRow['rc'] }[]; mcName?: string;
}
/** One account compared: its checks are on. paused: why it isn't read now, showing its last good read. */
export interface RcCompareAccount {
  key: string; mcName: string | null; paused: string | null; refusedCode: string | null; refusedAt?: string | null; lastReadAt: string | null; lastGoodReadAt: string | null; failureCode: string | null;
  users: number | null; numbers: number | null; onlyTestUsers: number;
}
/** Read all now: what became of each account. */
export interface RcReadOne { account: string; mcName: string | null; read: boolean; recent?: boolean; reading?: boolean; failureCode?: string; paused?: string; refusedCode?: string | null }
export interface RcCompare {
  on: boolean; refusedCode: string | null; lastReadAt: string | null; lastGoodReadAt: string | null; failureCode: string | null; users: number | null; numbers: number | null;
  onlyTestUsers: number; canChange: boolean; canOpenMember: boolean; rows: RcCompareRow[];
  /** Every account whose checks are on, and the MCs connected with them off. An older API sends neither: the main company's only. */
  accounts?: RcCompareAccount[]; checksOff?: string[];
}
export interface RcStatus { on: boolean; leftEnabled: number }
