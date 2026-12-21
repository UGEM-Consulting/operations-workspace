/**
 * Section 85: Settings › RingCentral, as GET ringcentral/settings sends it (administrators). Never a credential: only whether
 * one is set, when the JWT expires, and how the last test went (counts and safe codes).
 */
export type RcState = 'NOT_CONFIGURED' | 'CONNECTED' | 'REFUSED';
export interface RcTestStep { key: string; ok: boolean; count?: number; companyCount?: number; extension?: string | null; code?: string; warning?: boolean }
export interface RcTest { at: string; passed: boolean; steps: RcTestStep[] }
export interface RcSettings {
  version: number; checksOn: boolean; state: RcState; configured: boolean; jwtExpiresAt: string | null;
  /** Staging: how many test users it reads (RINGCENTRAL_ONLY_EMAILS); 0 everywhere else. */
  onlyTestUsers: number;
  lastTestAt: string | null; lastTest: RcTest | null; testPassedAt: string | null; refusedAt: string | null; lastFailureCode: string | null;
  lastReadAt: string | null; lastGoodReadAt: string | null; updatedAt: string | null; updatedBy: string | null;
}

/** RingCentral's safe codes in words (never the code itself on a page, as the rules sheet asks). */
const WORDS: Record<string, string> = {
  RC_TOKEN_400: 'RingCentral refused the JWT. It may have expired, been revoked, or be for another app.',
  RC_TOKEN_401: 'RingCentral refused the app’s client ID or secret.',
  RC_TOKEN_429: 'RingCentral asked us to wait. Try again in a minute.', RC_429: 'RingCentral asked us to wait. Try again in a minute.',
  RC_401: 'RingCentral refused the sign-in.', RC_403: 'The app or the integration user’s role isn’t allowed to read this. The app needs Read Accounts, and the role must be able to view users.',
  RC_404: 'RingCentral didn’t find this.', RC_5XX: 'RingCentral had a problem on its side. Try again later.', RC_TOKEN_5XX: 'RingCentral had a problem on its side. Try again later.',
  TIMEOUT: 'RingCentral didn’t answer within 10 seconds.', NETWORK: 'RingCentral couldn’t be reached.', BAD_ANSWER: 'RingCentral answered in an unexpected form.',
  TOO_MANY_PAGES: 'More users than one read covers.', NOT_SET_UP: 'RingCentral isn’t set up in the server’s settings.',
};
export const rcFailureWords = (code: string | null | undefined) => code ? WORDS[code] ?? 'Something went wrong.' : null;
/** The integration user's extension, from the last test's role step. */
export const rcExtension = (test: RcTest | null) => test?.steps.find(step => step.key === 'ROLE')?.extension ?? null;
