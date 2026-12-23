import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { RINGCENTRAL_API, ringCentralOnlyEmails } from '../../config/environment';
import { phoneKey } from '../onboarding/already-here';

/**
 * Section 85 (option A, approved Dec 21, 2026): RingCentral's REST API, read only, as the private server-only JWT app made
 * by the integration user (section 89: one app in each MC's own account too, each its own RingCentralAccount). The app acts with that user's role, a custom view-only one, and asks only for Read Accounts.
 * Nothing here writes to RingCentral.
 *
 * - The access token is kept in this process's memory only (never the database or a log), renewed once at a time: callers
 *   waiting for a token share one request (RingCentral's Auth group allows 5 a minute).
 * - Every call has a 10-second timeout; TLS is Node's default, verified, and redirects are refused, so the token never goes
 *   to another host.
 * - A 429 honours Retry-After: until then every call fails at once with RC_429, asking RingCentral nothing.
 * - Failures are safe codes only (RC_TOKEN_400, RC_401, RC_429, TIMEOUT…), never RingCentral's message, a token, a name,
 *   an email, a number or a request address.
 * - What is kept is a named allowlist pick (pickUser, pickNumber): contact blocks, mobile and business phones, addresses and
 *   regional settings are dropped here, before anything else sees them.
 * - On staging (RINGCENTRAL_ONLY_EMAILS, or an MC connection's own list) only the listed test users are asked for, by email, and
 *   their numbers one user at a time; an account with an empty list there is never called at all.
 */
const REQUEST_TIMEOUT_MS = 10_000;
/** RingCentral's largest page; a read pages through at most this many pages. */
const PER_PAGE = 1000;
const MAX_PAGES = 20;
/** The longest wait a Retry-After may ask for; a missing or unreadable one waits a minute. */
const MAX_WAIT_MS = 10 * 60_000;
const DEFAULT_WAIT_MS = 60_000;

/** One RingCentral user, as the checks keep it. */
export interface RcUser { id: string; extension: string | null; name: string | null; email: string | null; status: string; type: string }
/** One number, as the checks keep it: its key (phoneKey), how RingCentral uses it and whose it is. */
export interface RcNumber { numberKey: string; usageType: string; userId: string | null }
/** Test connection's look at the integration user itself: its extension, and whether its role can do more than read. */
export interface RcSelf { extension: string | null; moreThanRead: boolean }

/** A failure, named by a safe code only. retryAfterMs: how long RingCentral asked us to wait (a 429). */
export class RcError extends Error {
  constructor(readonly code: string, readonly retryAfterMs: number | null = null) { super(code); }
}
/** Token failures that mean RingCentral refused the credential itself (a JWT expired, revoked or for another app). */
export const REFUSED_CODES = ['RC_TOKEN_400', 'RC_TOKEN_401'];

const text = (value: unknown, max: number) => typeof value === 'string' && value.trim() ? value.trim().slice(0, max) : null;
const word = (value: unknown) => typeof value === 'string' && /^[A-Za-z]{1,40}$/.test(value) ? value : null;
const idOf = (value: unknown) => typeof value === 'number' && Number.isSafeInteger(value) ? String(value) : typeof value === 'string' && /^\d{1,20}$/.test(value) ? value : null;

/** The allowlist pick of one extension record: id, extension, name, email, status and type. Everything else is dropped. */
export function pickUser(value: unknown): RcUser | null {
  if (typeof value !== 'object' || value === null) return null;
  const record = value as Record<string, unknown>;
  const id = idOf(record.id), status = word(record.status), type = word(record.type);
  if (!id || !status || !type) return null;
  const contact = typeof record.contact === 'object' && record.contact !== null ? record.contact as Record<string, unknown> : {};
  const joined = [text(contact.firstName, 100), text(contact.lastName, 100)].filter(Boolean).join(' ');
  const email = text(contact.email, 254)?.toLowerCase() ?? null;
  return { id, extension: typeof record.extensionNumber === 'string' && /^\d{1,10}$/.test(record.extensionNumber) ? record.extensionNumber : null,
    name: text(record.name, 200) ?? (joined || null), email: email && /^[^\s@]+@[^\s@]+$/.test(email) ? email : null, status, type };
}

/** Kept usage types: a user's direct number and the company's own numbers. Forwarded and other numbers are dropped. */
const KEPT_USAGE = ['DirectNumber', 'MainCompanyNumber', 'CompanyNumber', 'AdditionalCompanyNumber', 'CompanyFaxNumber'];
/** The allowlist pick of one phone-number record (v2 or a user's own list); null for a number that isn't kept. */
export function pickNumber(value: unknown, owner: string | null = null): RcNumber | null {
  if (typeof value !== 'object' || value === null) return null;
  const record = value as Record<string, unknown>;
  const usageType = word(record.usageType);
  const key = typeof record.phoneNumber === 'string' ? phoneKey(record.phoneNumber) ?? '' : '';
  if (!usageType || !KEPT_USAGE.includes(usageType) || key.length < 10 || key.length > 15) return null;
  const extension = typeof record.extension === 'object' && record.extension !== null ? record.extension as Record<string, unknown> : null;
  const userId = owner ?? idOf(extension?.id);
  // A direct number belongs to a user; one with no user isn't a direct number we can check.
  if (usageType === 'DirectNumber' && !userId) return null;
  return { numberKey: key, usageType, userId: usageType === 'DirectNumber' ? userId : null };
}

/**
 * Whether the integration user's role can change things (its authz-profile): a permission that edits, deletes, adds or
 * manages, or the Users, RoleManagement or AccountAdministration permission, applied to anyone but itself. To check on the
 * real account in slice 1 (the role editor's exact names); a profile that doesn't read is "unknown", never a pass.
 */
export function moreThanRead(profile: unknown): boolean | null {
  const list = (profile as { permissions?: unknown } | null)?.permissions;
  if (!Array.isArray(list)) return null;
  return list.some(item => {
    const entry = item as { permission?: { id?: unknown }; scopes?: unknown };
    const id = typeof entry.permission?.id === 'string' ? entry.permission.id : '';
    const scopes = Array.isArray(entry.scopes) ? entry.scopes.filter((scope): scope is string => typeof scope === 'string') : [];
    const changes = /^(Edit|Delete|Add|Create|Manage|Assign)/.test(id) || ['Users', 'RoleManagement', 'AccountAdministration'].includes(id);
    return changes && !(scopes.length > 0 && scopes.every(scope => scope === 'Self'));
  });
}

/** When a JWT expires, from its own exp claim (read, never verified: RingCentral checks it); null with none or unreadable. */
export function jwtExpiry(jwt: string | undefined): Date | null {
  try {
    const exp = (JSON.parse(Buffer.from(jwt?.split('.')[1] ?? '', 'base64url').toString('utf8')) as { exp?: unknown }).exp;
    return typeof exp === 'number' && Number.isFinite(exp) && exp > 0 ? new Date(exp * 1000) : null;
  } catch { return null; }
}

export interface RcCredential { clientId: string; clientSecret: string; jwt: string }

/** One RingCentral account, through its own app: its token, its rate limit and, on staging, its own test users. */
export class RingCentralAccount {
  private readonly logger = new Logger('RingCentralClient');
  private token: { value: string; until: number } | null = null;
  /** The one token request in flight, shared by everyone waiting (single-flight). */
  private renewing: Promise<string> | null = null;
  /** After a 429: no call before this time. */
  private waitUntil = 0;

  /** onlyEmails: on staging, the only users ever read. mustList (staging): with none listed, nothing is asked (fail closed). */
  constructor(private readonly credential: RcCredential | null, protected readonly base: string, readonly onlyEmails: string[], private readonly mustList: boolean) {}
  /** Whether there is a credential (the main account's: in the server's settings); without it nothing calls RingCentral. */
  get configured() { return this.credential !== null; }
  /** The app's client ID, which isn't a secret; null with no credential. */
  get clientId() { return this.credential?.clientId ?? null; }
  /** On staging, whether this person is one of the test users; everywhere else, anyone. */
  mayRead(email: string | null) { return !this.onlyEmails.length || (!!email && this.onlyEmails.includes(email.toLowerCase())); }
  /** When the JWT expires, from its own exp claim (Overview reminds 14 days before). */
  get jwtExpiresAt() { return jwtExpiry(this.credential?.jwt); }

  /** Test connection's first step: a new token, so a pass means signing in really worked just now. */
  async signIn(): Promise<void> {
    this.token = null;
    await this.accessToken();
  }

  /** RingCentral's own id for the account the app is in, and nothing else of it. */
  async accountId(): Promise<string> {
    const id = idOf((await this.get('/restapi/v1.0/account/~') as { id?: unknown } | null)?.id);
    if (!id) throw new RcError('BAD_ANSWER');
    return id;
  }

  /** Every user (type User), page by page; on staging only the listed test users, asked for by email. */
  async listUsers(): Promise<RcUser[]> {
    if (this.onlyEmails.length) {
      const users = new Map<string, RcUser>();
      for (const email of this.onlyEmails) for (const user of await this.findByEmail(email)) users.set(user.id, user);
      return [...users.values()];
    }
    return (await this.pages(`/restapi/v1.0/account/~/extension`, { type: 'User' }, pickUser)).filter(user => user.type === 'User');
  }
  /**
   * The account's numbers that are kept (direct numbers on users, the company's own numbers). On staging, only the listed
   * users' own numbers, one user at a time, so no other number reaches staging.
   */
  async listNumbers(users?: RcUser[]): Promise<RcNumber[]> {
    if (this.onlyEmails.length) {
      const numbers: RcNumber[] = [];
      for (const user of users ?? await this.listUsers()) {
        numbers.push(...await this.pages(`/restapi/v1.0/account/~/extension/${encodeURIComponent(user.id)}/phone-number`, {}, record => pickNumber(record, user.id)));
      }
      return numbers;
    }
    return this.pages(`/restapi/v2/accounts/~/phone-numbers`, {}, record => pickNumber(record));
  }
  /**
   * One person, as a checklist asks (slice 2): the user holding the recorded number when it is known (its RingCentral id), else
   * the user with that company email, and that user's own numbers; null when RingCentral has no such user. On staging only a
   * listed test user is ever asked for, by email (NOT_LISTED otherwise, and the stored read is shown).
   */
  async person(target: { userId: string | null; email: string | null }): Promise<{ user: RcUser; numbers: RcNumber[] } | null> {
    const email = target.email?.trim().toLowerCase() || null;
    // Two users may share an email: the enabled one is theirs.
    const first = (users: RcUser[]) => users.find(user => user.status === 'Enabled') ?? users[0] ?? null;
    let user: RcUser | null = null;
    if (this.onlyEmails.length) {
      if (!email || !this.mayRead(email)) throw new RcError('NOT_LISTED');
      user = first(await this.findByEmail(email));
    } else {
      if (target.userId) {
        try { user = pickUser(await this.get(`/restapi/v1.0/account/~/extension/${encodeURIComponent(target.userId)}`)); }
        catch (error) { if (!(error instanceof RcError) || error.code !== 'RC_404') throw error; }
      }
      // The number's user is gone, or no number is recorded yet: the company email finds the user IT made.
      if (!user && email) user = first(await this.findByEmail(email));
    }
    if (!user) return null;
    const own = user;
    return { user: own, numbers: await this.pages(`/restapi/v1.0/account/~/extension/${encodeURIComponent(own.id)}/phone-number`, {}, record => pickNumber(record, own.id)) };
  }
  /**
   * The users with this email (RingCentral lets two share one): one small page, holding nobody else. An answer holding anyone else means
   * RingCentral didn't filter by email: it stops at once (FILTER_IGNORED), so no read ever pages through everyone.
   */
  private async findByEmail(email: string): Promise<RcUser[]> {
    const answer = await this.get(`/restapi/v1.0/account/~/extension?${new URLSearchParams({ type: 'User', email, perPage: '5', page: '1' })}`) as { records?: unknown; paging?: { totalPages?: unknown } };
    if (!Array.isArray(answer.records)) throw new RcError('BAD_ANSWER');
    const picked = answer.records.map(pickUser);
    if ((typeof answer.paging?.totalPages === 'number' && answer.paging.totalPages > 1) || picked.some(user => user?.email !== email)) throw new RcError('FILTER_IGNORED');
    return picked.filter((user): user is RcUser => user !== null);
  }

  /** The integration user itself: its extension, and whether its role can change things (null when RingCentral didn't say). */
  async self(): Promise<{ extension: string | null; moreThanRead: boolean | null }> {
    const me = pickUser(await this.get('/restapi/v1.0/account/~/extension/~'));
    let more: boolean | null = null;
    try { more = moreThanRead(await this.get('/restapi/v1.0/account/~/extension/~/authz-profile')); }
    catch (error) { if (!(error instanceof RcError) || !['RC_403', 'RC_404'].includes(error.code)) throw error; }
    return { extension: me?.extension ?? null, moreThanRead: more };
  }

  /** Pages through one listing, keeping only what pick keeps. */
  private async pages<T>(path: string, query: Record<string, string>, pick: (record: unknown) => T | null): Promise<T[]> {
    const kept: T[] = [];
    for (let page = 1; page <= MAX_PAGES; page++) {
      const answer = await this.get(`${path}?${new URLSearchParams({ ...query, perPage: String(PER_PAGE), page: String(page) })}`) as { records?: unknown; paging?: { totalPages?: unknown }; navigation?: { nextPage?: unknown } };
      if (!Array.isArray(answer.records)) throw new RcError('BAD_ANSWER');
      for (const record of answer.records) { const item = pick(record); if (item) kept.push(item); }
      const total = typeof answer.paging?.totalPages === 'number' ? answer.paging.totalPages : null;
      const more = total !== null ? page < total : !!answer.navigation?.nextPage;
      if (!more) return kept;
    }
    throw new RcError('TOO_MANY_PAGES');
  }

  private async get(path: string, retried = false): Promise<unknown> {
    const token = await this.accessToken();
    const response = await this.fetch(`${this.base}${path}`, { headers: { authorization: `Bearer ${token}`, accept: 'application/json' } });
    // A token RingCentral no longer accepts (revoked, or the clock moved): a new one, and one more try.
    if (response.status === 401 && !retried) {
      this.token = null;
      await response.body?.cancel().catch(() => undefined);
      return this.get(path, true);
    }
    return this.read(response, 'RC_');
  }

  /** An access token, renewed once at a time: everyone waiting shares the one request. */
  private accessToken(): Promise<string> {
    if (!this.credential) return Promise.reject(new RcError('NOT_SET_UP'));
    if (this.mustList && !this.onlyEmails.length) return Promise.reject(new RcError('NOT_LISTED'));
    if (this.token && this.token.until > Date.now() + 60_000) return Promise.resolve(this.token.value);
    this.renewing ??= this.renew().finally(() => { this.renewing = null; });
    return this.renewing;
  }
  private async renew(): Promise<string> {
    const { clientId, clientSecret, jwt } = this.credential!;
    const response = await this.fetch(`${this.base}/restapi/oauth/token`, { method: 'POST',
      headers: { authorization: `Basic ${Buffer.from(`${clientId}:${clientSecret}`).toString('base64')}`, 'content-type': 'application/x-www-form-urlencoded', accept: 'application/json' },
      body: new URLSearchParams({ grant_type: 'urn:ietf:params:oauth:grant-type:jwt-bearer', assertion: jwt }).toString() });
    const answer = await this.read(response, 'RC_TOKEN_') as { access_token?: unknown; expires_in?: unknown };
    if (typeof answer.access_token !== 'string' || !answer.access_token) throw new RcError('BAD_ANSWER');
    const seconds = typeof answer.expires_in === 'number' && answer.expires_in > 0 ? Math.min(answer.expires_in, 24 * 3600) : 3600;
    this.token = { value: answer.access_token, until: Date.now() + seconds * 1000 };
    return this.token.value;
  }

  private async fetch(url: string, init: RequestInit): Promise<Response> {
    const wait = this.waitUntil - Date.now();
    if (wait > 0) throw new RcError('RC_429', wait);
    try { return await fetch(url, { ...init, redirect: 'error', signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS) }); } catch (error) {
      const code = (error as { name?: string }).name === 'TimeoutError' ? 'TIMEOUT' : 'NETWORK';
      this.logger.warn(`RingCentral could not be reached: ${code}`);
      throw new RcError(code);
    }
  }
  /** The answer's JSON, or a safe code; RingCentral's message is never read into a log or an error. */
  private async read(response: Response, prefix: string): Promise<unknown> {
    if (!response.ok) {
      await response.body?.cancel().catch(() => undefined);
      const code = `${prefix}${response.status >= 500 ? '5XX' : response.status}`;
      if (response.status === 429) {
        const seconds = Number(response.headers.get('retry-after'));
        const wait = Number.isFinite(seconds) && seconds > 0 ? Math.min(seconds * 1000, MAX_WAIT_MS) : DEFAULT_WAIT_MS;
        this.waitUntil = Date.now() + wait;
        this.logger.warn(`RingCentral answered ${code}`);
        throw new RcError(code, wait);
      }
      if (response.status !== 404) this.logger.warn(`RingCentral answered ${code}`);
      throw new RcError(code);
    }
    try { return await response.json() as unknown; } catch { throw new RcError('BAD_ANSWER'); }
  }
}

/** The main company's account, from the server's settings; and an MC's, from its connection (section 89). */
@Injectable()
export class RingCentralClient extends RingCentralAccount {
  private readonly staging: boolean;
  constructor(config: ConfigService) {
    const clientId = config.get<string>('RINGCENTRAL_CLIENT_ID'), clientSecret = config.get<string>('RINGCENTRAL_CLIENT_SECRET'), jwt = config.get<string>('RINGCENTRAL_JWT');
    const staging = config.get<string>('DEPLOYMENT_PURPOSE') === 'staging';
    super(clientId && clientSecret && jwt ? { clientId, clientSecret, jwt } : null, (config.get<string>('RINGCENTRAL_API_BASE') ?? RINGCENTRAL_API).replace(/\/$/, ''),
      ringCentralOnlyEmails(config.get<string>('RINGCENTRAL_ONLY_EMAILS')), staging);
    this.staging = staging;
  }
  /** An MC's own account: the same calls and picks, with its own token, rate limit and test users. */
  forConnection(credential: RcCredential, onlyEmails: string[]) { return new RingCentralAccount(credential, this.base, onlyEmails, this.staging); }
}
