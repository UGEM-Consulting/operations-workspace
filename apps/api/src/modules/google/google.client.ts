import { createSign } from 'node:crypto';
import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { GOOGLE_API, serviceAccountCredentials } from '../../config/environment';

/**
 * Section 71 part 2 (read-only checks): the Admin SDK Directory API, read as the workspace's service account. The account
 * has a custom admin role assigned to it directly (Users › Read and Groups › Read, whole domain), so no domain-wide
 * delegation is used and no user is acted as. Every request names exactly the fields the checks use, so phone numbers,
 * addresses, recovery details and custom fields never reach the workspace. Reads never write; only part 3's actions below do,
 * when IT presses a button.
 */
export const GOOGLE_SCOPES = ['https://www.googleapis.com/auth/admin.directory.user.readonly', 'https://www.googleapis.com/auth/admin.directory.group.member.readonly'];
/** Part 3's actions (approved Dec 11, 2026): users, and their security settings (sign out, app passwords, app access). Never groups or Gmail. */
export const GOOGLE_WRITE_SCOPES = ['https://www.googleapis.com/auth/admin.directory.user', 'https://www.googleapis.com/auth/admin.directory.user.security'];
/** Section 71 part B, slice 3: moving a leaver's Drive files to the manager before a deletion (its own token, so the other actions never hold it). */
export const GOOGLE_TRANSFER_SCOPES = ['https://www.googleapis.com/auth/admin.datatransfer'];
/**
 * Section 83 (approved Dec 18, 2026): the Dispatch group's members, through the Cloud Identity Groups API. The service
 * account is a Manager of that one group (added in the Admin console), with no admin group role, so this token reaches only
 * groups it manages: never the Directory's group scopes, which would reach every group in the domain.
 */
export const GOOGLE_GROUP_SCOPES = ['https://www.googleapis.com/auth/cloud-identity.groups'];
const CLOUD_IDENTITY_API = 'https://cloudidentity.googleapis.com';
/** A role in a group membership, as Cloud Identity names it. */
export type GroupRole = 'MEMBER' | 'MANAGER' | 'OWNER';
/** One member's membership of a group: its resource name (to remove it) and roles. */
export interface GroupMembership { name: string; roles: GroupRole[] }
// Section 81 slice 4: 2-step enrolled comes in the same listing (part 7 of section 81, approved Dec 17, 2026).
const USER_FIELDS = 'id,primaryEmail,aliases,orgUnitPath,suspended,archived,lastLoginTime,isEnrolledIn2Sv';
const REQUEST_TIMEOUT_MS = 10_000;
/** The most users one read pages through (500 a page); a domain larger than this needs a look before it is read. */
const MAX_PAGES = 40;

export interface DirectoryUser { googleId: string; primaryEmail: string; aliases: string[]; orgUnitPath: string; suspended: boolean; archived: boolean; lastLoginDay: string | null;
  /** Section 81 slice 4: 2-step enrolled (null when Google didn't say), and the last sign-in time (null when never). */
  twoStepOn: boolean | null; lastLoginAt: string | null }
/** A failure, named by a safe code only: never Google's message, an address or the key. */
export class GoogleError extends Error {
  /** reason: Google's own short reason word for a refusal (failedPrecondition, invalid…), never its message. */
  constructor(readonly code: string, readonly reason: string | null = null) { super(code); }
}
/** Google's reason word from an error answer, only when it is a plain word (it never carries an address or a message). */
function reasonOf(body: unknown): string | null {
  const error = (body as { error?: { errors?: { reason?: unknown }[]; status?: unknown } } | null)?.error;
  const reason = error?.errors?.[0]?.reason ?? error?.status;
  return typeof reason === 'string' && /^[A-Za-z_]{1,40}$/.test(reason) ? reason : null;
}

/** One Directory user as the checks keep it; null when Google's answer isn't the agreed form. */
export function readUser(value: unknown): DirectoryUser | null {
  if (typeof value !== 'object' || value === null) return null;
  const user = value as Record<string, unknown>;
  if (typeof user.id !== 'string' || typeof user.primaryEmail !== 'string') return null;
  const aliases = Array.isArray(user.aliases) ? user.aliases.filter((alias): alias is string => typeof alias === 'string').map(alias => alias.toLowerCase()) : [];
  // Google reports 1970-01-01 for someone who never signed in. The day is US Eastern, as every day in the workspace.
  const time = typeof user.lastLoginTime === 'string' && !user.lastLoginTime.startsWith('1970') ? new Date(user.lastLoginTime) : null;
  const login = time && !Number.isNaN(time.getTime()) ? new Intl.DateTimeFormat('en-CA', { timeZone: 'America/New_York', year: 'numeric', month: '2-digit', day: '2-digit' }).format(time) : null;
  return { googleId: user.id.slice(0, 64), primaryEmail: user.primaryEmail.toLowerCase().slice(0, 254), aliases: aliases.map(alias => alias.slice(0, 254)).slice(0, 50),
    orgUnitPath: typeof user.orgUnitPath === 'string' ? user.orgUnitPath.slice(0, 300) : '/', suspended: user.suspended === true, archived: user.archived === true,
    lastLoginDay: login && /^\d{4}-\d{2}-\d{2}$/.test(login) ? login : null,
    twoStepOn: typeof user.isEnrolledIn2Sv === 'boolean' ? user.isEnrolledIn2Sv : null, lastLoginAt: login && time ? time.toISOString() : null };
}

/**
 * One Google account's Directory, as one service account. The main company's is GoogleClient (Render's settings); section
 * 75 makes one for each MC connection from its own key (forConnection), so an MC's calls never use the main key.
 */
export class DirectoryClient {
  private readonly logger: Logger;
  private readonly key: { client_email: string; private_key: string } | null;
  private readonly base: string;
  private readonly tokenUrl: string;
  readonly domain: string | null;
  private token: { value: string; until: number } | null = null;
  /** The actions' token (write scopes), kept apart so the hourly read never holds one. */
  private writeToken: { value: string; until: number } | null = null;
  private transferToken: { value: string; until: number } | null = null;
  /** Section 83: the Cloud Identity token for the Dispatch group, kept apart from the others. */
  private groupToken: { value: string; until: number } | null = null;
  /** Google's ID for Drive in Data Transfer, read once. */
  private driveApp: string | null = null;

  constructor(key: { client_email: string; private_key: string } | null, domain: string | null, apiBase: string | undefined, logName = 'GoogleClient') {
    // An MC connection logs under its own domain, so its failures are never read as the main connection's.
    this.logger = new Logger(logName);
    this.key = key;
    this.domain = domain?.toLowerCase() ?? null;
    this.base = (apiBase ?? GOOGLE_API).replace(/\/$/, '');
    // Production reads Google's own token endpoint; the local fake serves its own.
    this.tokenUrl = this.base === GOOGLE_API ? 'https://oauth2.googleapis.com/token' : `${this.base}/token`;
  }
  /** Whether the key and the company domain are set (Render's secret settings); without them nothing calls Google. */
  get connected() { return this.key !== null && this.domain !== null; }
  /** The service account's email, for the settings page (the key itself is never shown). */
  get accountEmail() { return this.key?.client_email ?? null; }

  /** Every user in the domain, page by page. */
  async listUsers(): Promise<DirectoryUser[]> {
    const users: DirectoryUser[] = [];
    let pageToken: string | undefined;
    for (let page = 0; page < MAX_PAGES; page++) {
      // domain, never my_customer: other domains in the same Google account are other companies, never "nobody here".
      const query = new URLSearchParams({ domain: this.domain ?? '', maxResults: '500', projection: 'basic', fields: `users(${USER_FIELDS}),nextPageToken`, ...(pageToken ? { pageToken } : {}) });
      const answer = await this.get(`/admin/directory/v1/users?${query}`);
      const list = (answer as { users?: unknown }).users;
      if (list !== undefined && !Array.isArray(list)) throw new GoogleError('BAD_ANSWER');
      for (const item of list ?? []) { const user = readUser(item); if (user) users.push(user); }
      pageToken = typeof (answer as { nextPageToken?: unknown }).nextPageToken === 'string' ? (answer as { nextPageToken: string }).nextPageToken : undefined;
      if (!pageToken) return users;
    }
    throw new GoogleError('TOO_MANY_USERS');
  }
  /**
   * One user by primary email or alias; null when Google has no such user. Google answers 403, not 404, when an admin who
   * isn't a super admin (our service account, with its custom role) asks for a user that doesn't exist (on staging, Dec 11,
   * 2026, reading one unknown address failed while listing the domain worked). So a 403 is settled by searching the domain's users, which the read role may do: no match means no such
   * user, and a refusal there is a real refusal.
   */
  async getUser(email: string): Promise<DirectoryUser | null> {
    try {
      const user = readUser(await this.get(`/admin/directory/v1/users/${encodeURIComponent(email)}?projection=basic&fields=${encodeURIComponent(USER_FIELDS)}`));
      if (!user) throw new GoogleError('BAD_ANSWER');
      return user;
    } catch (error) {
      if (error instanceof GoogleError && error.code === 'HTTP_404') return null;
      if (error instanceof GoogleError && error.code === 'HTTP_403') return this.findUser(email);
      throw error;
    }
  }
  /** Searches the company domain for one address (primary or alias), as getUser's answer to a 403. */
  private async findUser(email: string): Promise<DirectoryUser | null> {
    const key = email.trim().toLowerCase();
    // Only a plain address goes into Google's search (no quotes, spaces or search words).
    if (!/^[a-z0-9._%+-]+@[a-z0-9.-]+$/.test(key)) throw new GoogleError('HTTP_403');
    const query = new URLSearchParams({ domain: this.domain ?? '', query: `email:${key}`, maxResults: '10', projection: 'basic', fields: `users(${USER_FIELDS})` });
    const answer = await this.get(`/admin/directory/v1/users?${query}`);
    const list = (answer as { users?: unknown }).users;
    if (list !== undefined && !Array.isArray(list)) throw new GoogleError('BAD_ANSWER');
    for (const item of list ?? []) {
      const user = readUser(item);
      if (user && (user.primaryEmail === key || user.aliases.includes(key))) return user;
    }
    return null;
  }
  /** The group's direct members' emails (lower case); groups and customers that are members are left out. */
  async groupMembers(group: string): Promise<string[]> {
    const emails: string[] = [];
    let pageToken: string | undefined;
    for (let page = 0; page < MAX_PAGES; page++) {
      const query = new URLSearchParams({ maxResults: '200', fields: 'members(email,type),nextPageToken', ...(pageToken ? { pageToken } : {}) });
      const answer = await this.get(`/admin/directory/v1/groups/${encodeURIComponent(group)}/members?${query}`);
      const list = (answer as { members?: unknown }).members;
      if (list !== undefined && !Array.isArray(list)) throw new GoogleError('BAD_ANSWER');
      for (const item of list ?? []) {
        const member = item as { email?: unknown; type?: unknown };
        if (typeof member.email === 'string' && member.type !== 'GROUP' && member.type !== 'CUSTOMER') emails.push(member.email.toLowerCase().slice(0, 254));
      }
      pageToken = typeof (answer as { nextPageToken?: unknown }).nextPageToken === 'string' ? (answer as { nextPageToken: string }).nextPageToken : undefined;
      if (!pageToken) return emails;
    }
    throw new GoogleError('TOO_MANY_MEMBERS');
  }
  /**
   * Whether someone is a direct member of the group: the full read's rule (groupMembers lists direct members only), so a
   * checklist and the hourly read never disagree about someone in a group inside it. null when the group doesn't exist (a
   * mistyped or deleted Dispatch group), which hasMember tells apart from someone who isn't in it.
   */
  async directMember(group: string, email: string): Promise<boolean | null> {
    const g = encodeURIComponent(group), e = encodeURIComponent(email);
    let any: unknown;
    try { any = await this.get(`/admin/directory/v1/groups/${g}/hasMember/${e}?fields=isMember`); }
    catch (error) { if (error instanceof GoogleError && error.code === 'HTTP_404') return null; throw error; }
    if ((any as { isMember?: unknown }).isMember !== true) return false;
    // A member, directly or through a group inside it: only a direct one counts.
    try { return typeof ((await this.get(`/admin/directory/v1/groups/${g}/members/${e}?fields=email,type`)) as { email?: unknown }).email === 'string'; }
    catch (error) { if (error instanceof GoogleError && error.code === 'HTTP_404') return false; throw error; }
  }

  /** Section 83: whether someone is in the group at all, directly or through a group inside it (null when the group doesn't exist). */
  async isMember(group: string, email: string): Promise<boolean | null> {
    try { return (await this.get(`/admin/directory/v1/groups/${encodeURIComponent(group)}/hasMember/${encodeURIComponent(email)}?fields=isMember`) as { isMember?: unknown }).isMember === true; }
    catch (error) { if (error instanceof GoogleError && error.code === 'HTTP_404') return null; throw error; }
  }

  // ── Section 71 part 3, one-click actions (approved Dec 11, 2026). Only these calls change Google, with their own token for
  // the write scopes; the service account's change role is limited to /Dispatch, /Support and /Leavers in the Admin console.
  // Each returns Google's request ID when Google sends one, to match Google's own audit log. Passwords are never logged.

  /** Creates a user who must change the password at first sign-in. */
  async createUser(user: { primaryEmail: string; givenName: string; familyName: string; password: string; orgUnitPath: string }) {
    return this.write('POST', '/admin/directory/v1/users?fields=id', { primaryEmail: user.primaryEmail, name: { givenName: user.givenName, familyName: user.familyName },
      password: user.password, changePasswordAtNextLogin: true, orgUnitPath: user.orgUnitPath });
  }
  /** Changes only the fields given (archived, suspended, orgUnitPath, a new password with changePasswordAtNextLogin). */
  async updateUser(email: string, fields: { archived?: boolean; suspended?: boolean; orgUnitPath?: string; password?: string; changePasswordAtNextLogin?: boolean }) {
    return this.write('PUT', `/admin/directory/v1/users/${encodeURIComponent(email)}?fields=id`, fields);
  }
  /** Deletes the user, by Google's own ID so a renamed account is never the wrong one (section 71 part B). Google keeps it 20 days. */
  async deleteUser(googleId: string) { return this.write('DELETE', `/admin/directory/v1/users/${encodeURIComponent(googleId)}`); }
  /**
   * Section 71 part B, slice 3: Google's Data Transfer moves the user's Drive files (shared and private) to another user,
   * by Google IDs. It runs in the background, often for hours, and can't be stopped or reversed. Answers Google's transfer ID.
   */
  async startDriveTransfer(fromId: string, toId: string) {
    const applicationId = await this.driveApplication();
    const answer = await this.write('POST', '/admin/datatransfer/v1/transfers', { oldOwnerUserId: fromId, newOwnerUserId: toId,
      applicationDataTransfers: [{ applicationId, applicationTransferParams: [{ key: 'PRIVACY_LEVEL', value: ['SHARED', 'PRIVATE'] }] }] }, false, true);
    const id = (answer.body as { id?: unknown }).id;
    if (typeof id !== 'string' || !/^[A-Za-z0-9_-]{1,100}$/.test(id)) throw new GoogleError('BAD_ANSWER');
    return { transferId: id, requestId: answer.requestId };
  }
  /** A transfer's state: DONE, FAILED or RUNNING (anything Google hasn't finished). */
  async driveTransferStatus(transferId: string): Promise<'DONE' | 'FAILED' | 'RUNNING'> {
    const answer = await this.write('GET', `/admin/datatransfer/v1/transfers/${encodeURIComponent(transferId)}?fields=overallTransferStatusCode`, undefined, false, true);
    const code = String((answer.body as { overallTransferStatusCode?: unknown }).overallTransferStatusCode ?? '').toLowerCase();
    return code === 'completed' ? 'DONE' : code === 'failed' ? 'FAILED' : 'RUNNING';
  }
  private async driveApplication() {
    if (this.driveApp) return this.driveApp;
    const answer = await this.write('GET', '/admin/datatransfer/v1/applications?customerId=my_customer&maxResults=50&fields=applications(id,name)', undefined, false, true);
    const found = ((answer.body as { applications?: { id?: unknown; name?: unknown }[] }).applications ?? []).find(app => /drive/i.test(String(app.name ?? '')));
    if (!found || (typeof found.id !== 'string' && typeof found.id !== 'number')) throw new GoogleError('NO_DRIVE_TRANSFER');
    this.driveApp = String(found.id);
    return this.driveApp;
  }
  /** Signs them out of every session and device. */
  async signOut(email: string) { return this.write('POST', `/admin/directory/v1/users/${encodeURIComponent(email)}/signOut`); }
  /** Removes every app password. */
  async removeAppPasswords(email: string) {
    const answer = await this.write('GET', `/admin/directory/v1/users/${encodeURIComponent(email)}/asps?fields=items(codeId)`);
    const ids = ((answer.body as { items?: { codeId?: unknown }[] }).items ?? []).map(item => item.codeId).filter((id): id is number | string => typeof id === 'number' || typeof id === 'string');
    for (const id of ids) await this.write('DELETE', `/admin/directory/v1/users/${encodeURIComponent(email)}/asps/${encodeURIComponent(String(id))}`);
    return { requestId: answer.requestId, count: ids.length };
  }
  /** Removes every app they gave access to their account (OAuth tokens). */
  async removeAppAccess(email: string) {
    const answer = await this.write('GET', `/admin/directory/v1/users/${encodeURIComponent(email)}/tokens?fields=items(clientId)`);
    const ids = ((answer.body as { items?: { clientId?: unknown }[] }).items ?? []).map(item => item.clientId).filter((id): id is string => typeof id === 'string');
    for (const id of ids) await this.write('DELETE', `/admin/directory/v1/users/${encodeURIComponent(email)}/tokens/${encodeURIComponent(id)}`);
    return { requestId: answer.requestId, count: ids.length };
  }

  /**
   * Section 75, slice 3: Test connection's change-role step, for one user in /Dispatch, /Support or /Leavers, changing
   * nothing: lists their app passwords (the role's security settings) and updates them with no fields (the role's update
   * right; Google applies an empty update as no change). A refusal is the role missing or not reaching that unit.
   */
  async checkChangeRole(email: string) {
    await this.write('GET', `/admin/directory/v1/users/${encodeURIComponent(email)}/asps?fields=items(codeId)`);
    await this.write('PUT', `/admin/directory/v1/users/${encodeURIComponent(email)}?fields=id`, {});
  }

  // ── Section 83: the Dispatch group, through Cloud Identity (approved Dec 18, 2026). Its own token and host.

  /** The group's resource name (groups/…) from its email; null when Cloud Identity has no such group (or doesn't show it). */
  async groupName(group: string): Promise<string | null> {
    try {
      const answer = await this.groupCall('GET', `/v1/groups:lookup?${new URLSearchParams({ 'groupKey.id': group.toLowerCase() })}`);
      const name = (answer.body as { name?: unknown }).name;
      if (typeof name !== 'string' || !/^groups\/[A-Za-z0-9_-]{1,100}$/.test(name)) throw new GoogleError('BAD_ANSWER');
      return name;
    } catch (error) { if (error instanceof GoogleError && error.code === 'HTTP_404') return null; throw error; }
  }
  /** One member's direct membership of the group (its name and roles); null when they aren't a direct member. */
  async membership(groupName: string, email: string): Promise<GroupMembership | null> {
    let name: unknown;
    try { name = (await this.groupCall('GET', `/v1/${groupName}/memberships:lookup?${new URLSearchParams({ 'memberKey.id': email.toLowerCase() })}`)).body; }
    catch (error) { if (error instanceof GoogleError && error.code === 'HTTP_404') return null; throw error; }
    const found = (name as { name?: unknown }).name;
    if (typeof found !== 'string' || !found.startsWith(`${groupName}/memberships/`) || !/^[A-Za-z0-9_/-]{1,250}$/.test(found)) throw new GoogleError('BAD_ANSWER');
    const answer = await this.groupCall('GET', `/v1/${found}`);
    const roles = ((answer.body as { roles?: { name?: unknown }[] }).roles ?? []).map(role => role.name).filter((role): role is GroupRole => role === 'MEMBER' || role === 'MANAGER' || role === 'OWNER');
    return { name: found, roles };
  }
  /** Adds them as a member only (never a manager or owner). Cloud Identity answers with an operation, done at once for this call. */
  async addMember(groupName: string, email: string) {
    return this.groupCall('POST', `/v1/${groupName}/memberships`, { preferredMemberKey: { id: email.toLowerCase() }, roles: [{ name: 'MEMBER' }] });
  }
  /** Removes one membership, by the name membership() read just now. */
  async removeMember(membershipName: string) { return this.groupCall('DELETE', `/v1/${membershipName}`); }
  /**
   * Test connection's Manage the Dispatch group step, changing nothing: looks the service account itself up in the group.
   * True when it is a Manager or Owner there; false when it is only a member, or not in the group at all.
   */
  async managesGroup(group: string): Promise<boolean> {
    if (!this.key) throw new GoogleError('NOT_SET_UP');
    const name = await this.groupName(group);
    if (!name) throw new GoogleError('NO_GROUP');
    const mine = await this.membership(name, this.key.client_email);
    return !!mine?.roles.some(role => role === 'MANAGER' || role === 'OWNER');
  }
  /** A Cloud Identity call with the group token, on Google's Cloud Identity host (or the local fake, which serves both). */
  private async groupCall(method: 'GET' | 'POST' | 'DELETE', path: string, body?: object, retried = false): Promise<{ body: unknown; requestId: string | null }> {
    const token = await this.accessToken('group');
    const host = this.base === GOOGLE_API ? CLOUD_IDENTITY_API : this.base;
    const response = await this.fetch(`${host}${path}`, { method, headers: { authorization: `Bearer ${token}`, ...(body ? { 'content-type': 'application/json' } : {}) }, ...(body ? { body: JSON.stringify(body) } : {}) });
    if (response.status === 401 && !retried) {
      this.groupToken = null;
      await response.body?.cancel().catch(() => undefined);
      return this.groupCall(method, path, body, true);
    }
    const requestId = (response.headers.get('x-goog-request-id') ?? response.headers.get('x-request-id'))?.slice(0, 100) ?? null;
    if (response.ok && (response.status === 204 || response.headers.get('content-length') === '0' || !(response.headers.get('content-type') ?? '').includes('json'))) { await response.body?.cancel().catch(() => undefined); return { body: {}, requestId }; }
    const answer = await this.read(response);
    // An operation that finished with an error (Cloud Identity's long-running form) is a refusal, never a success.
    const failed = (answer as { error?: { code?: unknown } }).error;
    // Its code is gRPC's: 5 not found, 6 already exists, 7 permission denied; anything else is a plain refusal.
    if (failed) throw new GoogleError(`HTTP_${({ 5: 404, 6: 409, 7: 403 } as Record<number, number>)[Number(failed.code)] ?? 400}`);
    // Cloud Identity may send no request ID: its operation's name stands in, to match Google's audit log.
    const operation = (answer as { name?: unknown }).name;
    return { body: answer, requestId: requestId ?? (typeof operation === 'string' && /^operations\/[A-Za-z0-9_-]{1,120}$/.test(operation) ? operation : null) };
  }

  private async write(method:'GET' | 'POST' | 'PUT' | 'DELETE', path: string, body?: object, retried = false, transfer = false): Promise<{ body: unknown; requestId: string | null }> {
    const token = await this.accessToken(transfer ? 'transfer' : true);
    const response = await this.fetch(`${this.base}${path}`, { method, headers: { authorization: `Bearer ${token}`, ...(body ? { 'content-type': 'application/json' } : {}) }, ...(body ? { body: JSON.stringify(body) } : {}) });
    if (response.status === 401 && !retried) {
      if (transfer) this.transferToken = null; else this.writeToken = null;
      await response.body?.cancel().catch(() => undefined);
      return this.write(method, path, body, true, transfer);
    }
    const requestId = (response.headers.get('x-goog-request-id') ?? response.headers.get('x-request-id'))?.slice(0, 100) ?? null;
    // signOut and deletes answer with no body.
    if (response.ok && (response.status === 204 || response.headers.get('content-length') === '0')) { await response.body?.cancel().catch(() => undefined); return { body: {}, requestId }; }
    if (response.ok && !(response.headers.get('content-type') ?? '').includes('json')) { await response.body?.cancel().catch(() => undefined); return { body: {}, requestId }; }
    return { body: await this.read(response), requestId };
  }

  /** Test connection's first step: asks Google for a new token, so a pass means signing in really worked just now. */
  async signIn(): Promise<void> {
    this.token = null;
    await this.accessToken();
  }

  private async get(path: string, retried = false): Promise<unknown> {
    const token = await this.accessToken();
    const response = await this.fetch(`${this.base}${path}`, { headers: { authorization: `Bearer ${token}` } });
    // A token Google rejected (revoked, or the clock moved): get a new one and try once more.
    if (response.status === 401 && !retried) {
      this.token = null;
      await response.body?.cancel().catch(() => undefined);
      return this.get(path, true);
    }
    return this.read(response);
  }
  /** A short-lived access token from a signed assertion (RS256), kept until a minute before it runs out. */
  private async accessToken(write: boolean | 'transfer' | 'group' = false) {
    if (!this.key) throw new GoogleError('NOT_SET_UP');
    const held = write === 'group' ? this.groupToken : write === 'transfer' ? this.transferToken : write ? this.writeToken : this.token;
    if (held && held.until > Date.now() + 60_000) return held.value;
    const now = Math.floor(Date.now() / 1000);
    const part = (value: object) => Buffer.from(JSON.stringify(value)).toString('base64url');
    const unsigned = `${part({ alg: 'RS256', typ: 'JWT' })}.${part({ iss: this.key.client_email, scope: (write === 'group' ? GOOGLE_GROUP_SCOPES : write === 'transfer' ? GOOGLE_TRANSFER_SCOPES : write ? GOOGLE_WRITE_SCOPES : GOOGLE_SCOPES).join(' '), aud: this.tokenUrl, iat: now, exp: now + 3600 })}`;
    let signature: string;
    try { signature = createSign('RSA-SHA256').update(unsigned).sign(this.key.private_key, 'base64url'); } catch { throw new GoogleError('BAD_KEY'); }
    const response = await this.fetch(this.tokenUrl, { method: 'POST', headers: { 'content-type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({ grant_type: 'urn:ietf:params:oauth:grant-type:jwt-bearer', assertion: `${unsigned}.${signature}` }).toString() });
    const answer = await this.read(response, 'TOKEN_');
    const value = (answer as { access_token?: unknown }).access_token, expires = (answer as { expires_in?: unknown }).expires_in;
    if (typeof value !== 'string') throw new GoogleError('BAD_ANSWER');
    const kept = { value, until: Date.now() + (typeof expires === 'number' ? expires : 3600) * 1000 };
    if (write === 'group') this.groupToken = kept; else if (write === 'transfer') this.transferToken = kept; else if (write) this.writeToken = kept; else this.token = kept;
    return value;
  }
  private async fetch(url: string, init: RequestInit) {
    try { return await fetch(url, { ...init, signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS) }); } catch (error) {
      const code = (error as { name?: string }).name === 'TimeoutError' ? 'TIMEOUT' : 'NETWORK';
      this.logger.warn(`Google could not be reached: ${code}`);
      throw new GoogleError(code);
    }
  }
  private async read(response: Response, prefix = '') {
    if (!response.ok) {
      const code = `${prefix}HTTP_${response.status >= 500 ? '5XX' : response.status}`;
      // A refusal's reason word is kept (a fixed word such as failedPrecondition); Google's message never is (it may name a user).
      const reason = response.status >= 400 && response.status < 500 ? reasonOf(await response.json().catch(() => null)) : (await response.body?.cancel().catch(() => undefined), null);
      if (response.status !== 404) this.logger.warn(`Google answered ${code}${reason ? ` (${reason})` : ''}`);
      throw new GoogleError(code, reason);
    }
    try { return await response.json() as unknown; } catch { throw new GoogleError('BAD_ANSWER'); }
  }
}

/** The main company's connection: the key and domain in Render's settings. */
@Injectable()
export class GoogleClient extends DirectoryClient {
  private readonly apiBase: string | undefined;
  constructor(config: ConfigService) {
    const encoded = config.get<string>('GOOGLE_SERVICE_ACCOUNT_KEY_BASE64');
    super(encoded ? serviceAccountCredentials(encoded) : null, config.get<string>('GOOGLE_WORKSPACE_DOMAIN') ?? null, config.get<string>('GOOGLE_API_BASE'));
    this.apiBase = config.get<string>('GOOGLE_API_BASE');
  }
  /** Section 75: a client for one MC connection, with its own key and domain, on the same Google API (or the local fake). */
  forConnection(key: { client_email: string; private_key: string }, domain: string) { return new DirectoryClient(key, domain, this.apiBase, `GoogleClient:${domain}`); }
}
