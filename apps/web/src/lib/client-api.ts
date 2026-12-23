// Browser calls to the same-origin BFF. Every failure becomes an ApiError with a user-facing message:
// raw TypeError/SyntaxError text ("Failed to fetch", "Unexpected token") never reaches the page.
// Mutations are never retried automatically.

/** network: the request never completed; session/applicant-session: sign in or verify again; unavailable: cold start or outage. */
export type ApiErrorKind = 'network' | 'session' | 'applicant-session' | 'conflict' | 'too-large' | 'unavailable' | 'request';

// Plain fields (no parameter properties) so the module also runs under Node's type stripping in tests.
export class ApiError extends Error {
  readonly kind: ApiErrorKind;
  readonly status?: number;
  /** Fields or items a refused request named (the API's `missing` list), for highlighting them on the form. */
  readonly missing: string[];
  /** Why a driver's link closed, when the API says (NEWER_LINK, with since: when Safety sent the newer one). */
  readonly reason?: { code: string; since?: string; title?: string };
  constructor(message: string, kind: ApiErrorKind, status?: number, missing: string[] = [], reason?: { code: string; since?: string; title?: string }) { super(message); this.name = 'ApiError'; this.kind = kind; this.status = status; this.missing = missing; this.reason = reason; }
}

export const apiMessages = {
  network: 'Connection lost. Your entries are kept. Try again.',
  tooLarge: 'This file is too large.',
  // Same wording as the BFF timeout: a sleeping API can take up to a minute to start.
  unavailable: 'The service is taking too long to respond. It may be starting up. Please wait a minute and try again.',
  session: 'Your session ended. Sign in again.',
  applicantSession: 'Your session expired. Verify your email again to continue.',
  driverSession: 'Your session expired. Open the link from Safety again and verify your email.',
  generic: 'Something went wrong. Please try again.',
} as const;

/** Fired on window when a 401 means the session is gone, so the shell or applicant form can offer sign-in or re-verification. */
export const SESSION_ENDED_EVENT = 'workspace:session-ended';
export const APPLICANT_SESSION_EXPIRED_EVENT = 'applicant:session-expired';

// On these endpoints 401 means a wrong password or code, not an ended session; their own message is shown.
const credentialPaths = new Set(['auth/login', 'auth/password', 'auth/mfa/verify', 'auth/mfa/enrolment', 'auth/mfa/enrolment/confirm', 'auth/mfa/recovery-codes', 'auth/mfa/disable', 'auth/logout', 'auth/google/link', 'auth/google/callback', 'applicant/begin', 'applicant/verify', 'applicant/logout', 'driver/begin', 'driver/verify', 'driver/logout']);
// API messages for a lost applicant session; other applicant 401 messages (access window closed, application withdrawn) are final.
const applicantSessionMessages = new Set(['Please verify your access again.', 'Unauthorized']);

function serverMessage(data: unknown): string | undefined {
  if (!data || typeof data !== 'object' || !('message' in data)) return undefined;
  const { message } = data as { message: unknown };
  if (Array.isArray(message) && message.every(item => typeof item === 'string')) return message.join('. ');
  return typeof message === 'string' && message.trim() ? message : undefined;
}

async function readJson(response: Response): Promise<{ ok: true; data: unknown } | { ok: false }> {
  try {
    const text = await response.text();
    return { ok: true, data: text ? JSON.parse(text) : null };
  } catch { return { ok: false }; }
}

function notify(event: string) {
  if (typeof window !== 'undefined') window.dispatchEvent(new Event(event));
}

/** Maps a failed response to an ApiError. Exported for tests and for readers of non-JSON file endpoints. */
export function responseError(path: string, status: number, data: unknown, json: boolean): ApiError {
  const message = json ? serverMessage(data) : undefined;
  if (status === 413) return new ApiError(apiMessages.tooLarge, 'too-large', status);
  if (status === 502 || status === 504 || (status === 503 && !message)) return new ApiError(apiMessages.unavailable, 'unavailable', status);
  if (status === 401 && credentialPaths.has(path)) {
    const known = message && message !== 'Unauthorized' ? message : undefined;
    return new ApiError(known ?? (path.startsWith('applicant/') ? apiMessages.applicantSession : apiMessages.session), 'request', status);
  }
  if (status === 401 && path.startsWith('driver/')) {
    // A driver has no staff session to end: their link or session closed. A final message (link cancelled) is shown as is.
    return new ApiError(message && message !== 'Unauthorized' ? message : apiMessages.driverSession, 'applicant-session', status, [], json ? serverReason(data) : undefined);
  }
  if (status === 401) {
    if (path.startsWith('applicant/')) {
      if (!message || applicantSessionMessages.has(message)) { notify(APPLICANT_SESSION_EXPIRED_EVENT); return new ApiError(apiMessages.applicantSession, 'applicant-session', status); }
      return new ApiError(message, 'request', status);
    }
    notify(SESSION_ENDED_EVENT);
    return new ApiError(apiMessages.session, 'session', status);
  }
  if (status === 409) return new ApiError(message ?? 'This record changed. Reload and try again.', 'conflict', status, [], json ? serverReason(data) : undefined);
  if (status === 503) return new ApiError(message ?? apiMessages.unavailable, 'unavailable', status, [], json ? serverReason(data) : undefined);
  // A refusal may say why (a Google sign-in's 403 names NOT_LINKED, INACTIVE, OTHER_DOMAIN or EMAIL_DIFFERS).
  return new ApiError(message ?? apiMessages.generic, 'request', status, json ? serverMissing(data) : [], json ? serverReason(data) : undefined);
}

function serverReason(data: unknown): { code: string; since?: string; title?: string } | undefined {
  if (!data || typeof data !== 'object' || typeof (data as { reason?: unknown }).reason !== 'string') return undefined;
  // title: a refusal's heading (section 82's ALREADY_HERE at the code).
  const { reason, since, title } = data as { reason: string; since?: unknown; title?: unknown };
  return { code: reason, ...(typeof since === 'string' ? { since } : {}), ...(typeof title === 'string' ? { title } : {}) };
}

function serverMissing(data: unknown): string[] {
  const missing = data && typeof data === 'object' && 'missing' in data ? (data as { missing: unknown }).missing : undefined;
  return Array.isArray(missing) ? missing.filter((item): item is string => typeof item === 'string').slice(0, 50) : [];
}

async function request<T>(path: string, init: RequestInit): Promise<T> {
  let response: Response;
  try { response = await fetch(`/api/backend/${path}`, init); }
  // A request the page stopped itself (Co-driver's Stop) says so, rather than Connection lost.
  catch { throw init.signal?.aborted ? new ApiError('Stopped.', 'request') : new ApiError(apiMessages.network, 'network'); }
  if (response.status === 204) return null as T;
  const body = await readJson(response);
  if (!response.ok) throw responseError(path, response.status, body.ok ? body.data : undefined, body.ok);
  // A success page that is not JSON came from a gateway, not the API.
  if (!body.ok) throw new ApiError(apiMessages.unavailable, 'unavailable', response.status);
  return body.data as T;
}

/** Response shapes of sign-in endpoints whose callers read the result without naming a type. */
export interface KnownResponses {
  'auth/login': { mfa?: string; landingPage: string };
  'auth/mfa/verify': { landingPage: string; recoveryCodesRemaining?: number };
  'auth/mfa/enrolment/confirm': { recoveryCodes: string[]; landingPage: string };
  'auth/mfa/recovery-codes': { recoveryCodes: string[] };
}
type Result<T, P extends string> = [T] extends [never] ? P extends keyof KnownResponses ? KnownResponses[P] : unknown : T;

/** A JSON mutation through the BFF with the CSRF header. Never retried automatically. Name the result type: mutate<Record>(…). */
export function mutate<T = never, P extends string = string>(path: P, method: 'POST' | 'PATCH', body: unknown = {}, options: { signal?: AbortSignal } = {}): Promise<Result<T, P>> {
  return request<Result<T, P>>(path, { method, headers: { 'content-type': 'application/json', 'x-csrf-protection': '1' }, body: JSON.stringify(body), signal: options.signal });
}

/**
 * Section 81 slice 1: a JSON mutation whose answer may come as JSON lines while it is written (application/x-ndjson): each line goes
 * to onLine as it arrives, and the result is the last line of type "done" (without its type). A refusal, or an answer that comes as
 * plain JSON, is handled exactly as mutate handles it. A line of type "error" throws its message. Never retried.
 */
export async function mutateLines<T>(path: string, body: unknown, options: { signal?: AbortSignal; onLine: (line: Record<string, unknown>) => void }): Promise<T> {
  const init: RequestInit = { method: 'POST', headers: { 'content-type': 'application/json', 'x-csrf-protection': '1' }, body: JSON.stringify(body), signal: options.signal };
  let response: Response;
  try { response = await fetch(`/api/backend/${path}`, init); }
  catch { throw options.signal?.aborted ? new ApiError('Stopped.', 'request') : new ApiError(apiMessages.network, 'network'); }
  if (!response.ok || !response.headers.get('content-type')?.startsWith('application/x-ndjson') || !response.body) {
    const json = await readJson(response);
    if (!response.ok) throw responseError(path, response.status, json.ok ? json.data : undefined, json.ok);
    if (!json.ok) throw new ApiError(apiMessages.unavailable, 'unavailable', response.status);
    return json.data as T;
  }
  const reader = response.body.getReader(), decoder = new TextDecoder();
  let buffer = '', done: T | null = null;
  const take = (text: string) => {
    if (!text.trim()) return;
    let line: Record<string, unknown>;
    try { line = JSON.parse(text) as Record<string, unknown>; } catch { throw new ApiError(apiMessages.generic, 'request'); }
    if (line.type === 'error') throw new ApiError(typeof line.message === 'string' ? line.message : apiMessages.generic, 'request');
    if (line.type === 'done') { const rest: Record<string, unknown> = { ...line }; delete rest.type; done = rest as T; }
    else options.onLine(line);
  };
  try {
    for (;;) {
      const { value, done: finished } = await reader.read();
      if (finished) break;
      buffer += decoder.decode(value, { stream: true });
      let at: number;
      while ((at = buffer.indexOf('\n')) >= 0) { take(buffer.slice(0, at)); buffer = buffer.slice(at + 1); }
    }
    take(buffer + decoder.decode());
  } catch (error) {
    // Stop reading at once: an error line or a broken line ends the answer here.
    void reader.cancel().catch(() => undefined);
    if (error instanceof ApiError) throw error;
    throw options.signal?.aborted ? new ApiError('Stopped.', 'request') : new ApiError(apiMessages.network, 'network');
  }
  if (done === null) throw options.signal?.aborted ? new ApiError('Stopped.', 'request') : new ApiError(apiMessages.network, 'network');
  return done;
}

/** A JSON read through the BFF. */
export function readApi<T = unknown>(path: string): Promise<T> {
  return request<T>(path, { cache: 'no-store' });
}

/** The user-facing text of any thrown value; never a raw exception message from outside this module. */
export function errorMessage(error: unknown, fallback: string = apiMessages.generic): string {
  return error instanceof ApiError ? error.message : fallback;
}
