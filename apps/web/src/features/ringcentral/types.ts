/** Test connection's result: counts and safe codes, never a credential. */
export interface RcTestStep { key: string; ok: boolean; count?: number; companyCount?: number; extension?: string | null; code?: string; warning?: boolean; /** Another account: the MC it belongs to (section 89). */ mcName?: string }
export interface RcTest { at: string; passed: boolean; steps: RcTestStep[] }
/** Section 89: one MC's own RingCentral account (GET ringcentral/connections). Never the secret or the JWT. */
export interface RcConnection {
  id: string; mc: { id: string; name: string; mcNumber: string | null; accountsOnly: boolean }; version: number; state: 'NOT_TESTED' | 'CONNECTED' | 'REFUSED' | 'REMOVED';
  clientId: string; jwtExpiresAt: string | null; credentialsAddedAt: string; credentialsAddedBy: string | null;
  /** Staging: how many test users it reads; 0 everywhere else. */
  onlyTestUsers: number; checksOn: boolean;
  lastTestAt: string | null; lastTest: RcTest | null; testPassedAt: string | null;
  /** Which refusal: RC_TOKEN_400 (the JWT), RC_TOKEN_401 (the client ID or secret) or KEY_UNREADABLE (stored with another key). */
  refusedAt: string | null; refusedCode: string | null; createdAt: string;
  /** Slice 2a; an older API sends none (its checks can't be turned on yet). */
  lastReadAt?: string | null; lastGoodReadAt?: string | null; lastFailureCode?: string | null; lastReadUsers?: number | null; lastReadNumbers?: number | null; emptiesAt?: string | null; marks?: number;
}
/** Read now's answer, for one MC: whether it read, why not, and the last good read. */
export interface RcReadNow { read: boolean; recent?: boolean; reading?: boolean; failureCode?: string; readAt: string | null; users: number | null; numbers: number | null }
export interface RcConnections { encryptionReady: boolean; /** Staging: adding one needs its test users. */ needsTestUsers: boolean; connections: RcConnection[]; mcs: { id: string; name: string; mcNumber: string | null; accountsOnly: boolean }[] }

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
  /** Section 89: the MC whose own account it is; null when nobody knows which. */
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
  /** Section 89 slice 2b: the account the row is of (an MC's connection; null: checked in none), what each of two says, and the MC expected to have it. An older API sends none. */
  account?: string | null; sides?: { account: string; rc: RcCompareRow['rc'] }[]; mcName?: string;
  /** Section 99: a leaver's own user that is still on, while the number recorded for them (number) isn't on it; key is the user's id then. */
  ownUser?: boolean;
  /** Slice 8: on, and not its holder's to use now, who works here: a finished removal lists it, or they have another main one. */
  aside?: 'TURNED_OFF' | 'REPLACED';
}
/** One account compared: its checks are on. paused: why it isn't read now, showing its last good read. */
export interface RcCompareAccount {
  key: string; mcName: string; paused: string | null; refusedCode: string | null; refusedAt?: string | null; lastReadAt: string | null; lastGoodReadAt: string | null; failureCode: string | null;
  users: number | null; numbers: number | null; onlyTestUsers: number;
}
/** Read all now: what became of each account. */
export interface RcReadOne { account: string; mcName: string; read: boolean; recent?: boolean; reading?: boolean; failureCode?: string; paused?: string; refusedCode?: string | null }
export interface RcCompare {
  on: boolean;
  canChange: boolean; canOpenMember: boolean; rows: RcCompareRow[];
  /** Every account whose checks are on, and the MCs connected with them off. */
  accounts?: RcCompareAccount[]; checksOff?: string[];
}
export interface RcStatus { on: boolean; leftEnabled: number }
