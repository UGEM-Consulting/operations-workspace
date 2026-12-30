import { BadRequestException, BeforeApplicationShutdown, ConflictException, Injectable, Logger, NotFoundException, OnApplicationBootstrap } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { IsBoolean, IsIn, IsInt, IsOptional, IsString, IsUUID, Matches, MaxLength, Min, ValidateIf } from 'class-validator';
import { DataSource, type EntityManager } from 'typeorm';
import { JOB_RULES, noteJobFailure, readingHours, trackJob, unfinishedJobRun } from '../health/job-runs';
import { webOrigins } from '../../config/environment';
import { SecurityEventType } from '../auth/mfa.entity';
import { onboardingLimit } from '../onboarding/rate-limit';
import { AccountsRegisterService } from '../it/accounts-register';
import { answeredSince, askedOf, besides, latest, putSaid, type Aside, type Said, type ServiceRead, type ServiceSays, type WorkingHere } from '../it/last-read';
import { KEPT_ON, keptChanged, keptIn, keptNote, keptSeen } from '../it/kept-on';
import { openItWork } from '../it/open-work';
import { emailHandedOver, ItRemovalRequest, removalScheduled, type RemovalProfile } from '../it/it.entity';
import { ItAccountRequest } from '../company-accounts/account-requests.entity';
import { OTHER_EMAIL_EVENT, OTHER_GROUP_EVENT, otherEmails } from '../it/other-emails';
import { stepVerdict, type StepVerdict } from '../it/step-verdict';
import { NoSsn } from '../safety/pii';
import { usDay } from '../safety/screening-rules';
import { Role, type User } from '../users/user.entity';
import { GoogleClient, GoogleError, type DirectoryUser } from './google.client';
import { GoogleActionsService, type ByHandWhy } from './google-actions';
import { googleSays } from './google-says';
import { GoogleSources, KEY_REFUSED, type GoogleSource } from './google-sources';

export class GoogleSettingsDto {
  @IsInt() @Min(1) version!: number;
  @IsBoolean() checksOn!: boolean;
  /** The Dispatch group's email, in the company domain; null when there is none to check; left out keeps the saved one. */
  @ValidateIf((_, value) => value !== null && value !== undefined) @IsString() @MaxLength(254) dispatchGroup?: string | null;
  /** Section 71 part 1: the Sign in with Google switch; left out keeps it (an older page). */
  @IsOptional() @IsBoolean() signInOn?: boolean;
  /** Part 3: the one-click actions switch, and the two settings an administrator confirms (true records who and when, false clears). */
  @IsOptional() @IsBoolean() actionsOn?: boolean;
  @IsOptional() @IsBoolean() licensesConfirmed?: boolean;
  @IsOptional() @IsBoolean() forwardingOffConfirmed?: boolean;
}
export const COMPARE_KINDS = ['LEFT_ACTIVE', 'NOT_IN_GOOGLE', 'NOBODY_HERE', 'STAFF_SUSPENDED', 'HELD_SUSPENDED', 'GROUP_MISSING', 'GROUP_EXTRA'] as const;
export type CompareKind = (typeof COMPARE_KINDS)[number];
const ACCOUNT = /^(main|[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})$/;
export class KnownDto {
  @IsIn(COMPARE_KINDS) kind!: CompareKind;
  @IsString() @MaxLength(254) email!: string;
  @IsString() @MaxLength(500) @NoSsn() note!: string;
  /** Section 75: the Google account the row belongs to ('main' or an MC connection's id); an older page sends none. */
  @IsOptional() @IsString() @Matches(ACCOUNT) account?: string;
}
/** Section 83 slice 2: Add or Remove on a Dispatch group row of Compared with Google. */
export class CompareGroupDto {
  @IsIn(['GROUP_MISSING', 'GROUP_EXTRA']) kind!: 'GROUP_MISSING' | 'GROUP_EXTRA';
  @IsString() @MaxLength(254) email!: string;
  @IsString() @Matches(ACCOUNT) account!: string;
}
/** Read Google now: one MC's connection (section 75), or the main company's when left out. */
export class ReadNowDto {
  @IsOptional() @IsUUID() connectionId?: string;
}
export class UnknownDto {
  @IsIn(COMPARE_KINDS) kind!: CompareKind;
  @IsString() @MaxLength(254) email!: string;
  @IsOptional() @IsString() @Matches(ACCOUNT) account?: string;
}

/** What Google says about one person: their account's state, and whether they are in the Dispatch group. */
export type UserState = 'ACTIVE' | 'SUSPENDED' | 'ARCHIVED' | 'NOT_FOUND';
/** A Google step's line: MATCHES (what the step asks for), DIFFERS (the step is Completed but Google says otherwise) or INFO. */
export interface StepLine { verdict: StepVerdict; state: UserState | 'MEMBER' | 'NOT_MEMBER'; expected: UserState | 'MEMBER' | 'NOT_MEMBER' | null }
const READ_LOCK = 42002045;
/** One full read's lease (one API instance at a time); longer than the longest read (40 pages, then the group). */
const READ_LEASE_MS = 15 * 60_000;
/** A checklist reuses a read of that person this recent (5 minutes); the hourly read covers everyone else. */
const PERSON_FRESH_MS = 5 * 60_000;
const HOURLY_MS = JOB_RULES.GOOGLE_READ.everyMs;
/** After a failed read, the next try comes this much later (and System health shows the failure meanwhile). */
const RETRY_MS = 15 * 60_000;
/** Read Google now waits this long after any read. */
const READ_NOW_GAP_MS = 60_000;
const TICK_MS = 5 * 60_000;
/** A checklist waits at most this long for Google; past it, the last read shows "as of" its time. */
const PERSON_BUDGET_MS = 6_000;
const READERS = [Role.IT_SPECIALIST, Role.SYSTEM_ADMIN];
/** Section 88: Google's line for one of a leaver's emails at another company. */
export interface OtherCheck {
  accountId: string;
  /** Whose Google its domain is: an MC's, or (main) the main company's. */
  mcName: string | null; main: boolean;
  /** Why it has no Google button; null when its connection can act. */
  why: ByHandWhy | null;
  reachable: boolean; checkedAt: Date | null; alias: boolean; orgUnitPath: string | null; line: StepLine | null;
  /** Whether they are in that company's Dispatch group (null: not known). */
  member?: boolean | null;
  /** The button offered now. */
  action?: 'ARCHIVE' | 'SUSPEND';
  /** Slice 2: the Dispatch group that button's tick also takes them out of. */
  groupAlso?: { group: string };
}
export const CHECK_READERS = [Role.IT_SPECIALIST, Role.SYSTEM_ADMIN, Role.GENERAL_MANAGER];
const emailKey = (email: string) => email.trim().toLowerCase();
const stateOf = (user: Pick<DirectoryUser, 'suspended' | 'archived'> | null): UserState => !user ? 'NOT_FOUND' : user.archived ? 'ARCHIVED' : user.suspended ? 'SUSPENDED' : 'ACTIVE';

type RegisterRead = Awaited<ReturnType<AccountsRegisterService['register']>>;
/** reading: another instance has the read; gone: the MC's connection was removed or its key replaced meanwhile (nothing saved). */
type FullRead = { read: true; users: number; members: number | null; at: Date } | { read: false; reading: true } | { read: false; gone: true };
/**
 * The last sign-in day as the picked day it is (YYYY-MM-DD). node-postgres reads a `date` column as a Date at local midnight, which
 * reached the page as a full timestamp the page couldn't read as a day ("signed in –"); a day already in text is kept.
 */
export function signInDay(value: Date | string | null | undefined): string | null {
  if (!value) return null;
  if (typeof value === 'string') return /^\d{4}-\d{2}-\d{2}/.test(value) ? value.slice(0, 10) : null;
  if (Number.isNaN(value.getTime())) return null;
  const two = (n: number) => String(n).padStart(2, '0');
  return `${value.getFullYear()}-${two(value.getMonth() + 1)}-${two(value.getDate())}`;
}
interface Stored { googleId: string; primaryEmail: string; aliases: string[]; orgUnitPath: string; suspended: boolean; archived: boolean; lastLoginDay: Date | string | null; readAt: Date;
  /** Section 81 slice 4: null until the first read after it (or when Google didn't say). */
  twoStepOn: boolean | null; lastLoginAt: Date | string | null }
interface Settings { checksOn: boolean; dispatchGroup: string | null; version: number; lastReadAt: Date | null; lastGoodReadAt: Date | null; lastFailureCode: string | null;
  lastReadUsers: number | null; lastReadMs: number | null; groupReadAt: Date | null; groupFailureCode: string | null; signInOn: boolean; lastTestAt: Date | null; lastTest: unknown; updatedAt: Date | null; updatedBy: string | null;
  actionsOn: boolean; licensesConfirmedAt: Date | null; licensesConfirmedBy: string | null; forwardingOffConfirmedAt: Date | null; forwardingOffConfirmedBy: string | null;
  /** Section 83: when Test connection last found the service account a Manager of the Dispatch group (NULL: the group stays by hand). */
  groupManagePassedAt: Date | null }

/**
 * Section 71 part 2, read-only checks (approved to build Dec 10, 2026): the workspace reads Google and shows what it says
 * on IT's checklists and on Accounts register › Compared with Google. A read never completes or reopens a step, never
 * changes a record and never changes Google; a difference is only shown. Only the latest read is kept.
 */
@Injectable()
export class GoogleChecksService implements OnApplicationBootstrap, BeforeApplicationShutdown {
  private readonly logger = new Logger('GoogleChecks');
  private timer: NodeJS.Timeout | null = null;
  /** The full read running on this instance, per connection ('main', or the MC connection's id). */
  private readonly reading = new Map<string, Promise<FullRead>>();

  constructor(private readonly db: DataSource, private readonly google: GoogleClient, private readonly register: AccountsRegisterService, private readonly config: ConfigService,
    private readonly actions: GoogleActionsService, private readonly sources: GoogleSources) {}

  onApplicationBootstrap() {
    if (this.config.get('NODE_ENV') === 'test') return;
    // Never an unhandled rejection: a database down for a moment is tried again on the next tick.
    const run = () => void this.tick().catch(error => this.logger.warn(`Google read check failed: ${error instanceof GoogleError ? error.code : (error as { code?: string })?.code ?? 'FAILED'}`));
    this.timer = setInterval(run, TICK_MS);
    this.timer.unref();
    setTimeout(run, 90_000).unref();
  }
  beforeApplicationShutdown() { if (this.timer) clearInterval(this.timer); this.timer = null; }

  /**
   * The hourly read: in business hours, once an hour, or 15 minutes after a failed read, for the main company's connection
   * (System health's GOOGLE_READ job) and then each MC connection with its checks on (its own line, from its own row).
   */
  async tick(now = new Date()) {
    if (!readingHours(now)) return;
    const due = (settings: Settings) => now.getTime() - (settings.lastReadAt?.getTime() ?? 0) >= (settings.lastFailureCode !== null ? RETRY_MS : HOURLY_MS);
    const main = this.sources.main();
    // A read already running here (Read Google now) isn't tracked a second time.
    if (main && !this.reading.has('main')) {
      const settings = await this.settingsRow();
      if (settings.checksOn && due(settings)) await trackJob(this.db, 'GOOGLE_READ', () => this.read(main)).catch(error => this.logger.warn(`Google read failed: ${error instanceof GoogleError ? error.code : 'FAILED'}`));
    }
    // One MC at a time: each read is a few pages, and a failure at one MC never stops the others.
    for (const source of await this.sources.checking()) {
      if (this.reading.has(source.id!) || !due(await this.state(source))) continue;
      await this.read(source).catch(error => this.logger.warn(`Google read failed at an MC: ${error instanceof GoogleError ? error.code : 'FAILED'}`));
    }
  }

  private async settingsRow(): Promise<Settings> {
    const [row] = await this.db.query(`SELECT * FROM google_settings WHERE id = 1`);
    return row;
  }
  /** A connection's read state: google_settings for the main company, its own google_connections row for an MC (the same column names). */
  private async state(source: GoogleSource, em: EntityManager | DataSource = this.db, lock = ''): Promise<Settings> {
    const [row] = source.id ? await em.query(`SELECT * FROM google_connections WHERE id = $1${lock}`, [source.id]) : await em.query(`SELECT * FROM google_settings WHERE id = 1${lock}`);
    return row;
  }
  /** Writes a connection's read state; set uses $1…$n from params, and the connection's id follows them. */
  private setState(em: EntityManager | DataSource, source: GoogleSource, set: string, params: unknown[] = [], extra = '') {
    return source.id ? em.query(`UPDATE google_connections SET ${set} WHERE id = $${params.length + 1}${extra} RETURNING id`, [...params, source.id])
      : em.query(`UPDATE google_settings SET ${set} WHERE id = 1${extra} RETURNING id`, params);
  }
  /**
   * An MC's connection is still the one this read started with: not removed, the same key. Locks its row, so Remove (which
   * locks it too) waits until what was read is saved, then deletes it. Always true for the main company.
   */
  private async stillLive(em: EntityManager, source: GoogleSource) {
    if (!source.id) return true;
    const [row] = await em.query(`SELECT 1 FROM google_connections WHERE id = $1 AND "removedAt" IS NULL AND "keyCiphertext" = $2 FOR UPDATE`, [source.id, source.cipher]);
    return !!row;
  }
  /** The rows one connection owns: "connectionId" NULL for the main company. */
  private static owned(n: number, alias = '') { return `${alias}"connectionId" IS NOT DISTINCT FROM $${n}::uuid`; }
  /** Sign in with Google's OAuth client and the company domain are set (the API's secret settings). */
  private get signInConfigured() { return !!this.config.get<string>('GOOGLE_OAUTH_CLIENT_ID') && !!this.config.get<string>('GOOGLE_OAUTH_CLIENT_SECRET') && !!this.config.get<string>('GOOGLE_WORKSPACE_DOMAIN'); }
  private domainOf(email: string) { return emailKey(email).split('@')[1] ?? ''; }
  private inDomain(email: string) { return !!this.google.domain && this.domainOf(email) === this.google.domain; }

  /** Admin › Settings › Google Workspace (administrators only; 404 for others, as Claude's settings). */
  async settings(user: User) {
    if (user.role !== Role.SYSTEM_ADMIN) throw new NotFoundException();
    const row = await this.settingsRow();
    const [{ users }] = await this.db.query(`SELECT count(*)::integer AS users FROM google_directory_users WHERE "connectionId" IS NULL`);
    return { version: row.version, checksOn: row.checksOn, dispatchGroup: row.dispatchGroup, connected: this.google.connected, domain: this.google.domain,
      serviceAccount: this.google.accountEmail, lastReadAt: row.lastReadAt, lastGoodReadAt: row.lastGoodReadAt, lastFailureCode: row.lastFailureCode,
      lastReadUsers: row.lastReadUsers, lastReadMs: row.lastReadMs, groupFailureCode: row.groupFailureCode, users, lastTestAt: row.lastTestAt, lastTest: row.lastTest, updatedAt: row.updatedAt,
      // Section 71 part 1: Sign in with Google. The OAuth client lives in the API's secret settings; the page shows the
      // redirect URI to register on it and how many staff linked their Google account.
      // One redirect URI per web address: Google sends the browser back to the one the sign-in started on.
      signIn: { on: row.signInOn, configured: this.signInConfigured, redirectUris: webOrigins({ WEB_ORIGIN: this.config.get<string>('WEB_ORIGIN')! }).map(origin => `${origin}/login/google`),
        linked: (await this.db.query(`SELECT count(*)::integer AS n FROM staff_google_links WHERE "connectionId" IS NULL`))[0].n as number },
      // Part 3: the actions switch and what an administrator confirmed (the Directory API can't show either setting).
      actions: { on: row.actionsOn, licensesConfirmedAt: row.licensesConfirmedAt, licensesConfirmedBy: await this.nameOf(row.licensesConfirmedBy),
        forwardingOffConfirmedAt: row.forwardingOffConfirmedAt, forwardingOffConfirmedBy: await this.nameOf(row.forwardingOffConfirmedBy),
        // Section 83: the Dispatch group buttons show while the last test found the service account a Manager of the group.
        groupManagePassedAt: row.groupManagePassedAt },
      updatedBy: await this.nameOf(row.updatedBy) };
  }
  private async nameOf(id: string | null) {
    return id ? (await this.db.query(`SELECT "firstName" || ' ' || "lastName" AS name FROM users WHERE id = $1`, [id]))[0]?.name as string ?? null : null;
  }
  async update(user: User, dto: GoogleSettingsDto) {
    if (user.role !== Role.SYSTEM_ADMIN) throw new NotFoundException();
    if (dto.checksOn && !this.google.connected) throw new BadRequestException('Google isn’t connected: add the service account key and the company domain in the API’s secret settings first.');
    // Left out (undefined) keeps the saved group, as everywhere in the workspace; null or '' clears it.
    const given = dto.dispatchGroup === undefined ? undefined : dto.dispatchGroup?.trim().toLowerCase() || null;
    let group = given ?? null;
    if (given !== undefined && group && (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(group) || (this.google.domain && !this.inDomain(group)))) throw new BadRequestException(`Enter the Dispatch group’s email at ${this.google.domain ?? 'the company domain'}.`);
    return this.db.transaction(async em => {
      const [row]: Settings[] = await em.query(`SELECT "checksOn", "dispatchGroup", "signInOn", "actionsOn", "licensesConfirmedAt", "forwardingOffConfirmedAt", version FROM google_settings WHERE id = 1 FOR UPDATE`);
      if (row.version !== dto.version) throw new ConflictException('These settings were changed by someone else. Reload to see them.');
      if (given === undefined) group = row.dispatchGroup;
      const signInOn = dto.signInOn ?? row.signInOn;
      // Only turning it on needs the OAuth client: a page that sends it unchanged (on, while the setup was removed) still saves.
      if (signInOn && !row.signInOn && !this.signInConfigured) throw new BadRequestException('Sign in with Google isn’t set up: add the OAuth client and the company domain in the API’s secret settings first.');
      // The actions are offered from the checks' read, so they need the checks on; turning the checks off turns them off too.
      if (dto.actionsOn && !row.actionsOn && !dto.checksOn) throw new BadRequestException('Turn on the read-only checks first: the actions are offered from what they read.');
      const actionsOn = dto.checksOn && (dto.actionsOn ?? row.actionsOn);
      if (actionsOn && !row.actionsOn && !this.google.connected) throw new BadRequestException('Google isn’t connected: add the service account key and the company domain in the API’s secret settings first.');
      // A confirmation left out keeps what was recorded; true records it now by this administrator (once), false clears it.
      const licenses = dto.licensesConfirmed === undefined ? !!row.licensesConfirmedAt : dto.licensesConfirmed;
      const forwardingOff = dto.forwardingOffConfirmed === undefined ? !!row.forwardingOffConfirmedAt : dto.forwardingOffConfirmed;
      const fields = [...(row.checksOn !== dto.checksOn ? ['checksOn'] : []), ...(row.dispatchGroup !== group ? ['dispatchGroup'] : []), ...(row.signInOn !== signInOn ? ['signInOn'] : []),
        ...(row.actionsOn !== actionsOn ? ['actionsOn'] : []), ...(!!row.licensesConfirmedAt !== licenses ? ['licensesConfirmed'] : []), ...(!!row.forwardingOffConfirmedAt !== forwardingOff ? ['forwardingOffConfirmed'] : [])];
      if (!fields.length) return { version: row.version };
      // A new group means the stored members are someone else's: they go, and the next read fills them.
      if (fields.includes('dispatchGroup')) await em.query(`DELETE FROM google_group_members WHERE "connectionId" IS NULL`);
      const confirm = (field: string, column: string) => !fields.includes(field) ? '' : `, "${column}At" = ${field === 'licensesConfirmed' ? (licenses ? 'now()' : 'NULL') : (forwardingOff ? 'now()' : 'NULL')}, "${column}By" = ${(field === 'licensesConfirmed' ? licenses : forwardingOff) ? '$3' : 'NULL'}`;
      const [[saved]] = await em.query(`UPDATE google_settings SET "checksOn" = $1, "dispatchGroup" = $2, "signInOn" = $4, "actionsOn" = $5, version = version + 1, "updatedBy" = $3, "updatedAt" = now()
        ${fields.includes('dispatchGroup') ? ', "groupReadAt" = NULL, "groupManagePassedAt" = NULL' : ''}${confirm('licensesConfirmed', 'licensesConfirmed')}${confirm('forwardingOffConfirmed', 'forwardingOffConfirmed')} WHERE id = 1 RETURNING version`,
      [dto.checksOn, group, user.id, signInOn, actionsOn]);
      await em.query(`INSERT INTO staff_security_events ("userId", "actorId", type, metadata) VALUES ($1, $1, $2, $3)`,
        [user.id, SecurityEventType.GOOGLE_SETTINGS_CHANGED, JSON.stringify({ fields, checksOn: dto.checksOn, ...(fields.includes('signInOn') ? { signInOn } : {}), ...(fields.includes('actionsOn') ? { actionsOn } : {}),
          ...(fields.includes('licensesConfirmed') ? { licensesConfirmed: licenses } : {}), ...(fields.includes('forwardingOffConfirmed') ? { forwardingOffConfirmed: forwardingOff } : {}) })]);
      return { version: saved.version };
    });
  }

  /** Test connection: signs in and reads, changing nothing (counts and safe codes are kept to show on the page). */
  async test(user: User) {
    if (user.role !== Role.SYSTEM_ADMIN) throw new NotFoundException();
    if (!this.google.connected) throw new BadRequestException('Google isn’t connected: add the service account key and the company domain in the API’s secret settings first.');
    const { dispatchGroup } = await this.settingsRow();
    const steps: { key: string; ok: boolean; count?: number; code?: string }[] = [];
    const codeOf = (error: unknown) => error instanceof GoogleError ? error.code : 'FAILED';
    // Signing in is its own step, so a timeout or network failure before a token is never shown as signed in.
    try { await this.google.signIn(); steps.push({ key: 'SIGN_IN', ok: true }); } catch (error) { steps.push({ key: 'SIGN_IN', ok: false, code: codeOf(error) }); }
    if (steps[0].ok) {
      try { steps.push({ key: 'READ_USERS', ok: true, count: (await this.google.listUsers()).length }); }
      catch (error) { steps.push({ key: 'READ_USERS', ok: false, code: codeOf(error) }); }
    }
    if (dispatchGroup && steps.every(step => step.ok)) {
      try { steps.push({ key: 'READ_GROUP', ok: true, count: (await this.google.groupMembers(dispatchGroup)).length }); }
      catch (error) { steps.push({ key: 'READ_GROUP', ok: false, code: error instanceof GoogleError ? error.code : 'FAILED' }); }
    }
    // Section 83: Manage the Dispatch group, read only (the service account looked up in the group). Optional: it never
    // fails the key. A pass records the time; a refusal clears it (the buttons hide); Google not answering leaves it.
    let manage: 'PASSED' | 'REFUSED' | null = null;
    if (dispatchGroup && steps.every(step => step.ok)) {
      try {
        const ok = await this.google.managesGroup(dispatchGroup);
        steps.push({ key: 'MANAGE_GROUP', ok, ...(ok ? {} : { code: 'NOT_MANAGER' }) });
        manage = ok ? 'PASSED' : 'REFUSED';
      } catch (error) {
        const code = codeOf(error);
        steps.push({ key: 'MANAGE_GROUP', ok: false, code });
        if (!['TIMEOUT', 'NETWORK', 'HTTP_5XX', 'BAD_ANSWER', 'HTTP_429'].includes(code)) manage = 'REFUSED';
      }
    }
    const result = { at: new Date().toISOString(), steps };
    await this.db.query(`UPDATE google_settings SET "lastTestAt" = now(), "lastTest" = $1${manage === 'PASSED' ? ', "groupManagePassedAt" = now()' : manage === 'REFUSED' ? ', "groupManagePassedAt" = NULL' : ''} WHERE id = 1`, [JSON.stringify(result)]);
    return result;
  }

  /** Read Google now (IT and administrators): a full read, unless one ran within the last minute. */
  async readNow(user: User, connectionId?: string) {
    if (!READERS.includes(user.role)) throw new NotFoundException();
    // Section 75: one MC's connection, when its checks are on and Google hasn't refused its key; else the main company's.
    const source = connectionId ? (await this.sources.checking()).find(one => one.id === connectionId) ?? null : this.sources.main();
    const settings = source ? await this.state(source) : null;
    if (!source && connectionId) {
      // An MC connection that isn't read now: say why (a refused key, an untested key, or one that can't be opened here).
      const [row] = await this.db.query(`SELECT id, domain, "keyCiphertext", "checksOn", "keyRefusedAt", "testPassedAt" FROM google_connections WHERE id = $1 AND "removedAt" IS NULL`, [connectionId]) as { id: string; domain: string; keyCiphertext: string | null; checksOn: boolean; keyRefusedAt: Date | null; testPassedAt: Date | null }[];
      const reason = row?.checksOn ? this.sources.pausedReason(row) : null;
      if (row?.checksOn) throw new ConflictException(reason === 'KEY_REFUSED' ? 'Google refused this connection’s key. Replace the key and test it first.'
        : reason === 'KEY_NOT_TESTED' ? 'Test the connection first: reads start once a test of its key passes.' : 'This connection’s key can’t be opened on this server. Replace the key.');
    }
    if (!source || !settings?.checksOn) throw new BadRequestException('Google checks are turned off.');
    if (settings.lastReadAt && Date.now() - settings.lastReadAt.getTime() < READ_NOW_GAP_MS) return { read: false, at: settings.lastReadAt };
    // A read already running is waited for, never tracked a second time (System health shows it once).
    try { return await (source.id || this.reading.has('main') ? this.read(source) : trackJob(this.db, 'GOOGLE_READ', () => this.read(source))); }
    catch (error) { return { read: false, failureCode: error instanceof GoogleError ? error.code : 'FAILED' }; }
  }

  /**
   * One full read of one connection: every user and the Dispatch group's members, replacing that connection's last read in
   * one transaction. One API instance at a time per connection (its readingUntil lease, held by no database connection):
   * another instance's running read answers reading.
   */
  async read(source: GoogleSource | null = this.sources.main()): Promise<FullRead> {
    if (!source) throw new GoogleError('NOT_CONNECTED');
    const key = source.id ?? 'main';
    const running = this.reading.get(key);
    if (running) return running;
    const work = (async (): Promise<FullRead> => {
      // The lease's time is set here, whole milliseconds, so releasing it compares exactly what was written.
      const until = new Date(Date.now() + READ_LEASE_MS);
      const [claimed] = await this.setState(this.db, source, `"readingUntil" = $1`, [until], ` AND ("readingUntil" IS NULL OR "readingUntil" < now())${source.id ? ` AND "removedAt" IS NULL` : ''}`) as [unknown[], number];
      if (!claimed.length) { unfinishedJobRun(); return { read: false, reading: true }; }
      try { return await this.readAll(source); }
      finally { await this.setState(this.db, source, `"readingUntil" = NULL`, [until], ` AND "readingUntil" = $1`).catch(() => undefined); }
    })();
    this.reading.set(key, work);
    try { return await work; } finally { this.reading.delete(key); }
  }
  private async readAll(source: GoogleSource): Promise<FullRead> {
    const started = Date.now();
    // Stamped with when the listing started: a person a checklist read meanwhile (after this time) keeps that newer read.
    const at = new Date(started);
    const { dispatchGroup } = await this.state(source);
    const owner = source.id;
    try {
      const users = await source.client.listUsers();
      // The group on its own: a mistyped or deleted Dispatch group (or a failure reading it) never stops the users being saved.
      let groupFailure: string | null = null;
      const members = dispatchGroup ? await source.client.groupMembers(dispatchGroup).catch((error: unknown) => { groupFailure = error instanceof GoogleError ? error.code : 'FAILED'; noteJobFailure({ code: groupFailure }); return null; }) : null;
      let membersSaved = false, saved = true;
      await this.db.transaction(async em => {
        await em.query(`SELECT pg_advisory_xact_lock($1)`, [READ_LOCK]);
        // An MC's connection removed (or its key replaced) while Google answered: nothing of this read is kept.
        if (!await this.stillLive(em, source)) { saved = false; return; }
        // The read can take minutes: members of a group an administrator replaced meanwhile are someone else's, so they aren't saved.
        const now = await this.state(source, em, ' FOR UPDATE');
        membersSaved = !!members && now.dispatchGroup === dispatchGroup;
        await em.query(`DELETE FROM google_directory_users WHERE "readAt" <= $1 AND ${GoogleChecksService.owned(2)}`, [at, owner]);
        // Anyone a checklist found in no Google user after this read started stays gone.
        await em.query(`DELETE FROM google_missed WHERE "missedAt" <= $1 AND ${GoogleChecksService.owned(2)}`, [at, owner]);
        const missed = (await em.query(`SELECT email FROM google_missed WHERE ${GoogleChecksService.owned(1)}`, [owner]) as { email: string }[]).map(row => row.email);
        for (let i = 0; i < users.length; i += 500) {
          const batch = users.slice(i, i + 500);
          await em.query(`INSERT INTO google_directory_users ("googleId", "primaryEmail", aliases, "orgUnitPath", suspended, archived, "lastLoginDay", "readAt", "connectionId", "twoStepOn", "lastLoginAt")
            SELECT x.id, x.email, coalesce((SELECT array_agg(a) FROM jsonb_array_elements_text(x.aliases) a), '{}'), x.unit, x.suspended, x.archived, x.login, $2::timestamptz, $4::uuid, x.two, x.at
            FROM jsonb_to_recordset($1::jsonb) AS x(id text, email text, aliases jsonb, unit text, suspended boolean, archived boolean, login date, two boolean, at timestamptz)
            WHERE NOT (x.email = ANY($3::varchar[])) ON CONFLICT DO NOTHING`, [JSON.stringify(batch.filter(user => !user.aliases.some(alias => missed.includes(alias))).map(user => ({ id: user.googleId, email: user.primaryEmail, aliases: user.aliases, unit: user.orgUnitPath,
            suspended: user.suspended, archived: user.archived, login: user.lastLoginDay, two: user.twoStepOn, at: user.lastLoginAt }))), at, missed, owner]);
        }
        if (membersSaved) {
          // Membership a checklist read after the listing started stays as it read it.
          await em.query(`DELETE FROM google_group_members m WHERE ${GoogleChecksService.owned(2, 'm.')} AND NOT EXISTS (SELECT 1 FROM google_directory_users u WHERE ${GoogleChecksService.owned(2, 'u.')} AND u."readAt" > $1 AND (u."primaryEmail" = m.email OR u.aliases @> ARRAY[m.email]::varchar[]))`, [at, owner]);
          await em.query(`INSERT INTO google_group_members (email, "readAt", "connectionId") SELECT DISTINCT e, $2::timestamptz, $3::uuid FROM unnest($1::varchar[]) AS e
            WHERE NOT EXISTS (SELECT 1 FROM google_directory_users u WHERE ${GoogleChecksService.owned(3, 'u.')} AND u."readAt" > $2 AND (u."primaryEmail" = e OR u.aliases @> ARRAY[e]::varchar[])) ON CONFLICT DO NOTHING`, [members, at, owner]);
        }
        // Stamped when it finishes (Read Google now's one-minute gap counts from here); the rows keep the start time.
        await this.setState(em, source, `"lastReadAt" = now(), "lastGoodReadAt" = now(), "lastFailureCode" = NULL, "lastReadUsers" = $2, "lastReadMs" = $3,
          "groupFailureCode" = $4::varchar, "groupReadAt" = CASE WHEN $5 THEN $1::timestamptz WHEN $4::varchar IS NOT NULL THEN NULL ELSE "groupReadAt" END`,
        [at, users.length, Date.now() - started, groupFailure, membersSaved]);
        // A group that couldn't be read is unknown (groupReadAt NULL), so nothing claims who is or isn't in it meanwhile.
      });
      if (!saved) return { read: false, gone: true };
      await this.endKept(source).catch(() => this.logger.warn('Google accounts kept on were not checked after a read'));
      return { read: true as const, users: users.length, members: membersSaved ? members!.length : null, at };
    } catch (error) {
      const code = (error instanceof GoogleError ? error.code : 'FAILED').slice(0, 40);
      // Google refused an MC's key (expired, disabled or deleted): Needs a new key. Reads stop until Replace key and a passed
      // test; the parts stay switched on. Only while it is still the key this read used.
      const failed = source.id
        ? this.db.query(`UPDATE google_connections SET "lastReadAt" = now(), "lastFailureCode" = $1${KEY_REFUSED.test(code) ? `, "keyRefusedAt" = coalesce("keyRefusedAt", now()), "keyRefusedCode" = $1` : ''}
          WHERE id = $2 AND "removedAt" IS NULL AND "keyCiphertext" = $3`, [code, source.id, source.cipher])
        : this.db.query(`UPDATE google_settings SET "lastReadAt" = now(), "lastFailureCode" = $1 WHERE id = 1`, [code]);
      await failed.catch(() => undefined);
      throw error;
    }
  }

  /** Section 99, slice 9: after a good read, deletes what was kept on in this account and no longer holds, so it never comes back by itself. The page's own marks are only hidden, as before. */
  private async endKept(source: GoogleSource) {
    const marks: { id: string; valueKey: string; fingerprint: string }[] = await this.db.query(`SELECT id, "valueKey", fingerprint FROM google_known WHERE kind = $2 AND ${GoogleChecksService.owned(1)}`, [source.id, KEPT_ON]);
    if (!marks.length) return;
    const key = source.id ?? 'main', { page: { rows, accounts }, waiting } = await this.compared(null);
    // Its checks went off while it was being read, so nothing was compared: that ends no mark.
    if (!accounts.some(account => account.key === key && account.lastGoodReadAt)) return;
    const now = new Set(rows.filter(row => row.aside === 'REPLACED' && row.account === key).map(row => `${row.email}:${row.fingerprint}`));
    for (const mark of marks) if (!waiting.has(`EMAIL:${mark.valueKey}`) && !now.has(`${mark.valueKey}:${mark.fingerprint}`)) await this.db.query('DELETE FROM google_known WHERE id = $1 AND fingerprint = $2', [mark.id, mark.fingerprint]);
  }

  /**
   * One person, as a checklist shows them: the stored read when it is under 5 minutes old, else a fresh read of that user
   * (and whether they are in the Dispatch group). When Google can't be reached, the stored read is shown "as of" its time.
   */
  async person(email: string, force = false, since: Date | null = null, from?: GoogleSource) {
    const key = emailKey(email);
    // The connection for the email's domain (section 75): the main company's, or that MC's own.
    const source = from ?? await this.sources.forDomain(this.domainOf(key), true);
    if (!source) return { reachable: false, checkedAt: null, user: null, member: null, hasGroup: false };
    const owner = source.id;
    const settings = await this.state(source);
    const stored = async () => (await this.db.query(`SELECT * FROM google_directory_users WHERE ${GoogleChecksService.owned(2)} AND ("primaryEmail" = $1 OR aliases @> ARRAY[$1]::varchar[]) LIMIT 1`, [key, owner]) as Stored[])[0] ?? null;
    const memberOf = async (user: Stored | null) => {
      // A group never read (just set, or its read failed) is unknown, never "nobody is a member".
      if (!settings.dispatchGroup || !settings.groupReadAt || !user) return null;
      const [found] = await this.db.query(`SELECT 1 FROM google_group_members WHERE ${GoogleChecksService.owned(3)} AND (email = $1 OR email = ANY($2::varchar[]))`, [user.primaryEmail, user.aliases, owner]);
      return !!found;
    };
    let user: Stored | null = await stored();
    // Found in no Google user lately: kept in google_missed, so every instance knows, and a full read that started earlier never brings them back.
    const missedAt = user ? undefined : ((await this.db.query(`SELECT "missedAt" FROM google_missed WHERE email = $1 AND ${GoogleChecksService.owned(2)}`, [key, owner]) as { missedAt: Date }[])[0]?.missedAt.getTime());
    // since: a one-click action changed this account then, so a read from before it is never shown as current.
    const readAt = user ? new Date(user.readAt).getTime() : missedAt;
    const fresh = readAt !== undefined && Date.now() - readAt < PERSON_FRESH_MS && (!since || readAt > since.getTime());
    if (fresh && !force) return { reachable: true, checkedAt: user ? new Date(user.readAt) : new Date(missedAt!), user, member: await memberOf(user), hasGroup: !!settings.dispatchGroup };
    try {
      const ask = (async () => {
        const found = await source.client.getUser(key);
        // The group on its own: a mistyped or deleted Dispatch group (null) or a failed group lookup leaves membership
        // unknown, never the person's account.
        const member = found && settings.dispatchGroup ? await source.client.directMember(settings.dispatchGroup, found.primaryEmail).catch(() => null) : null;
        return { found, member };
      })();
      let timer: NodeJS.Timeout | undefined;
      const late = new Promise<never>((_, reject) => { timer = setTimeout(() => reject(new GoogleError('TIMEOUT')), PERSON_BUDGET_MS); });
      ask.catch(() => undefined);
      const { found: live, member } = await Promise.race([ask, late]).finally(() => clearTimeout(timer));
      const at = new Date();
      await this.db.transaction(async em => {
        // The full read's lock: two checklists, or a checklist and the full read, write this row one after another.
        await em.query(`SELECT pg_advisory_xact_lock($1)`, [READ_LOCK]);
        // An MC's connection removed (or its key replaced) meanwhile: what was read is shown, never saved.
        if (!await this.stillLive(em, source)) return;
        const [gone] = await em.query(`DELETE FROM google_directory_users WHERE ${GoogleChecksService.owned(2)} AND ("primaryEmail" = $1 OR aliases @> ARRAY[$1]::varchar[]${live ? ` OR "googleId" = $3 OR "primaryEmail" = $4` : ''}) RETURNING "primaryEmail", aliases`, live ? [key, owner, live.googleId, live.primaryEmail] : [key, owner]) as [{ primaryEmail: string; aliases: string[] }[], number];
        if (!live) {
          // Not in Google: out of the stored group too (never "in the group, shouldn't be"), and remembered as missed.
          await em.query(`DELETE FROM google_group_members WHERE ${GoogleChecksService.owned(3)} AND (email = $1 OR email = ANY($2::varchar[]))`, [key, gone.flatMap(row => [row.primaryEmail, ...row.aliases]), owner]);
          // Emails at different domains never meet, so one missed row per email serves every connection.
          await em.query(`INSERT INTO google_missed (email, "missedAt", "connectionId") VALUES ($1, $2, $3) ON CONFLICT (email) DO UPDATE SET "missedAt" = $2, "connectionId" = $3`, [key, at, owner]);
        } else {
          await em.query(`DELETE FROM google_missed WHERE ${GoogleChecksService.owned(4)} AND (email = $1 OR email = $2 OR email = ANY($3::varchar[]))`, [key, live.primaryEmail, live.aliases, owner]);
          await em.query(`INSERT INTO google_directory_users ("googleId", "primaryEmail", aliases, "orgUnitPath", suspended, archived, "lastLoginDay", "readAt", "connectionId", "twoStepOn", "lastLoginAt") VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11)`,
            [live.googleId, live.primaryEmail, live.aliases, live.orgUnitPath, live.suspended, live.archived, live.lastLoginDay, at, owner, live.twoStepOn, live.lastLoginAt]);
          // Saved only for the group read last, and only while it is still the Dispatch group (an administrator may have changed it meanwhile).
          const current = member !== null ? await this.state(source, em, ' FOR SHARE') : null;
          if (member !== null && current?.groupReadAt && current.dispatchGroup === settings.dispatchGroup) {
            await em.query(`DELETE FROM google_group_members WHERE ${GoogleChecksService.owned(3)} AND (email = $1 OR email = ANY($2::varchar[]))`, [live.primaryEmail, live.aliases, owner]);
            if (member) await em.query(`INSERT INTO google_group_members (email, "readAt", "connectionId") VALUES ($1, $2, $3) ON CONFLICT DO NOTHING`, [live.primaryEmail, at, owner]);
          }
        }
      });
      user = live ? { ...live, readAt: at } : null;
      return { reachable: true, checkedAt: at, user, member, hasGroup: !!settings.dispatchGroup };
    } catch (error) {
      const code = (error instanceof GoogleError ? error.code : 'FAILED').slice(0, 40);
      this.logger.warn(`Google person read failed: ${code}`);
      // Google refused an MC's key: Needs a new key at once, as a full read does (only while it is still that key).
      if (source.id && KEY_REFUSED.test(code)) await this.db.query(`UPDATE google_connections SET "keyRefusedAt" = coalesce("keyRefusedAt", now()), "keyRefusedCode" = $1
        WHERE id = $2 AND "removedAt" IS NULL AND "keyCiphertext" = $3`, [code, source.id, source.cipher]).catch(() => undefined);
      return { reachable: false, checkedAt: user ? new Date(user.readAt) : settings.lastGoodReadAt, user, member: await memberOf(user), hasGroup: !!settings.dispatchGroup };
    }
  }

  /**
   * What Google says under each Google step of one checklist (setup, removal, leave or, since section 88, an account request): the account's state against what the
   * step asks for, and Dispatch group membership. DIFFERS only when IT marked the step Completed and Google says otherwise.
   */
  async forChecklist(user: User, kind: string, id: string, force = false) {
    if (!CHECK_READERS.includes(user.role) || (kind !== 'setup' && kind !== 'removal' && kind !== 'leave' && kind !== 'account')) throw new NotFoundException();
    // Check Google now: 60 fresh reads per person in 15 minutes is plenty for one person working through checklists. One press
    // is one, however many emails the checklist has.
    if (force) await onboardingLimit(this.db, `google-check:${user.id}`, 60, 900);
    // Section 88: side by side, so one slow company never holds back another's line or button.
    const [main, others] = await Promise.all([this.mainCheck(user, kind, id, force), kind === 'removal' ? this.otherChecks(user, id, force) : []]);
    return { ...main, ...(others.length ? { others } : {}) };
  }

  /**
   * Section 88: what Google says about each of a leaver's emails at other companies, through the Google account of its own
   * domain, and whether its button is offered now. Each fails alone.
   */
  private async otherChecks(user: User, id: string, force: boolean): Promise<OtherCheck[]> {
    const removal = await this.db.getRepository(ItRemovalRequest).findOneBy({ id });
    if (!removal) return [];
    const emails = await otherEmails(this.db, removal);
    if (!emails.length) return [];
    const settings = await this.settingsRow(), mainOn = settings.checksOn && this.google.connected;
    const [step] = await this.db.query(`SELECT status FROM it_removal_tasks WHERE "requestId" = $1 AND key = 'GOOGLE_WORKSPACE'`, [id]) as { status: string }[];
    const open = !removal.completedAt && !removal.cancelledAt && !removal.reversedAt, may = open && !!step && step.status !== 'COMPLETED' && !removalScheduled(removal, usDay('latest')) && this.actions.mayAct(user);
    // Done by hand, or a button Google didn't confirm: a read from before it is never shown as current.
    const acted: { id: string; at: Date }[] = await this.db.query(`SELECT metadata->>'accountId' AS id, max("createdAt") AS at FROM it_removal_activity WHERE "requestId" = $1 AND ((event = '${OTHER_EMAIL_EVENT}' AND (metadata->>'by' = 'HAND' OR metadata->>'result' <> 'DONE')) OR (event = '${OTHER_GROUP_EVENT}' AND metadata->>'result' <> 'DONE')) GROUP BY 1`, [id]);
    return Promise.all(emails.map(async (item): Promise<OtherCheck> => {
      const base = { accountId: item.id, mcName: null, main: false, why: null, reachable: false, checkedAt: null, alias: false, orgUnitPath: null, line: null };
      try {
        const [{ mcName, why }, source] = await Promise.all([this.actions.closable(item.email), this.sources.forDomain(this.domainOf(item.email), mainOn)]);
        const at = { ...base, mcName, why, main: !!this.google.domain && this.domainOf(item.email) === this.google.domain };
        if (!source) return { ...at, reachable: true };
        const read = await this.person(item.email, force, acted.find(row => row.id === item.id)?.at ?? null, source);
        if (!read.reachable && !read.user) return at;
        const state = stateOf(read.user), alias = !!read.user && read.user.primaryEmail.toLowerCase() !== item.email.toLowerCase();
        const did = item.done?.did, expected: UserState | null = did === 'ARCHIVED' ? 'ARCHIVED' : did === 'SUSPENDED' ? 'SUSPENDED' : did === 'DELETED' ? 'NOT_FOUND' : did === 'PASSWORD_CHANGED' || item.keepers.length ? 'ACTIVE' : null;
        const line = { state, expected, verdict: stepVerdict({ actual: state, expected, status: item.done ? 'COMPLETED' : 'IN_PROGRESS', open }) };
        const offered = may && !why && read.reachable && state === 'ACTIVE' && !alias && !item.done && !item.keepers.length && removal.emailAction !== 'DELETE';
        const target = offered && read.member ? await this.actions.groupTarget(item.email) : null;
        return { ...at, reachable: read.reachable, checkedAt: read.checkedAt, alias, orgUnitPath: read.user?.orgUnitPath ?? null, line, member: read.member,
          ...(offered ? { action: removal.emailAction as 'ARCHIVE' | 'SUSPEND' } : {}), ...(target ? { groupAlso: { group: target.group } } : {}) };
      } catch (error) { this.logger.warn(`Google check of another company's email failed: ${error instanceof GoogleError ? error.code : 'FAILED'}`); return base; }
    }));
  }

  private async mainCheck(user: User, kind: 'setup' | 'removal' | 'leave' | 'account', id: string, force: boolean) {
    const settings = await this.settingsRow();
    const loaded = await this.checklist(kind, id);
    if (!loaded) throw new NotFoundException();
    const mainOn = settings.checksOn && this.google.connected;
    // Section 75: the email's own Google account, the main company's or a connected MC's with its checks on.
    const source = loaded.email ? await this.sources.forDomain(this.domainOf(loaded.email), mainOn) : null;
    const others = !source && !mainOn ? (await this.sources.checking()).length > 0 : false;
    const base = { on: mainOn || !!source || others, domain: source?.domain ?? this.google.domain, email: loaded.email,
      account: source ? { connectionId: source.id, mcName: source.mcName } : null };
    if (!base.on || !loaded.email) return { ...base, otherDomain: false, reachable: true, checkedAt: null, user: null, member: null, lines: {} };
    if (!source) return { ...base, otherDomain: true, reachable: true, checkedAt: null, user: null, member: null, lines: {} };
    // After a one-click action on this checklist that wasn't confirmed (failed, done in part, unknown), Google is read again
    // (once), so the line and the buttons follow. A confirmed one wrote its result into the saved reading itself
    // (GoogleActionsService.remember), since reading Google straight after a Create can miss the new account.
    const table = { setup: 'it_onboarding', removal: 'it_removal', leave: 'it_leave', account: 'it_account' }[kind];
    const [acted] = kind === 'leave' ? [] : await this.db.query(`SELECT max("createdAt") AS at FROM ${table}_activity WHERE "requestId" = $1 AND event = 'GOOGLE_ACTION' AND metadata->>'result' IS DISTINCT FROM 'DONE'`, [id]) as { at: Date | null }[];
    // A step IT just completed by hand was usually changed in Google moments before: a read from before that would show a false
    // red. A confirmed one-click action already wrote its result into the saved reading, so completing its step keeps it.
    const [step] = await this.db.query(`SELECT max("updatedAt") AS at FROM ${table}_tasks WHERE "requestId" = $1 AND key IN ('GOOGLE_WORKSPACE', 'DISPATCH_GROUP', 'CLOSE_EMAIL') AND status = 'COMPLETED'`, [id]) as { at: Date | null }[];
    const [done] = kind === 'leave' ? [] : await this.db.query(`SELECT max("createdAt") AS at FROM ${table}_activity WHERE "requestId" = $1 AND event = 'GOOGLE_ACTION' AND metadata->>'result' = 'DONE'`, [id]) as { at: Date | null }[];
    const byHand = step?.at && !(done?.at && step.at.getTime() - done.at.getTime() < PERSON_FRESH_MS) ? step.at : null;
    const since = [acted?.at ? new Date(acted.at) : null, byHand].filter((at): at is Date => !!at).sort((a, b) => b.getTime() - a.getTime())[0] ?? null;
    const read = await this.person(loaded.email, force, since, source);
    // Google couldn't be reached and the person isn't in the last read: nothing was checked, so no verdict.
    if (!read.reachable && !read.user) return { ...base, otherDomain: false, reachable: false, checkedAt: read.checkedAt, user: null, member: null, lines: {} };
    const state = stateOf(read.user);
    const status = (key: string) => loaded.tasks.get(key);
    const lines: Record<string, StepLine> = {};
    const line = (key: string, actual: StepLine['state'], expected: StepLine['expected']) => {
      if (!status(key)) return;
      // A finished, cancelled or reversed checklist is history: what Google says now is shown as information only (a
      // setup from months ago for someone who has since left, a removal a rehire reversed).
      lines[key] = { state: actual, expected, verdict: stepVerdict({ actual, expected, status: status(key), open: loaded.open }) };
    };
    line(kind === 'account' ? 'CLOSE_EMAIL' : 'GOOGLE_WORKSPACE', state, loaded.expect);
    if (read.member !== null && read.user && loaded.group !== undefined) line('DISPATCH_GROUP', read.member ? 'MEMBER' : 'NOT_MEMBER', loaded.group);
    const shown = read.user ? { primaryEmail: read.user.primaryEmail, orgUnitPath: read.user.orgUnitPath, lastLoginDay: signInDay(read.user.lastLoginDay), state } : null;
    // Part 3: what the Google Workspace step offers now, only from a read that reached Google (never from an old one). Section
    // 75, slice 3: an MC's email gets them through its own connection, when that connection's actions are on.
    const actions = read.reachable ? await this.actions.offers(user, kind, id, state, read.user ? read.member : null) : null;
    return { ...base, otherDomain: false, reachable: read.reachable, checkedAt: read.checkedAt, user: shown, member: read.user ? read.member : null, lines, ...(actions ? { actions } : {}) };
  }

  /** A checklist's company email, task statuses and what its Google steps ask for. */
  private async checklist(kind: 'setup' | 'removal' | 'leave' | 'account', id: string): Promise<{ email: string | null; tasks: Map<string, string>; open: boolean; expect: UserState | null; group?: 'MEMBER' | 'NOT_MEMBER' | null } | null> {
    const tasks = async (table: string) => new Map<string, string>((await this.db.query(`SELECT key, status FROM ${table} WHERE "requestId" = $1`, [id]) as { key: string; status: string }[]).map(task => [task.key, task.status]));
    if (kind === 'setup') {
      const [request] = await this.db.query(`SELECT "companyEmail", "completedAt" IS NULL AND "cancelledAt" IS NULL AS open FROM it_onboarding_requests WHERE id = $1`, [id]);
      if (!request) return null;
      return { email: request.companyEmail, tasks: await tasks('it_onboarding_tasks'), open: request.open, expect: 'ACTIVE', group: 'MEMBER' };
    }
    if (kind === 'removal') {
      const [removal] = await this.db.query(`SELECT profile, "emailAction", "emailDone", "completedAt" IS NULL AND "cancelledAt" IS NULL AND "reversedAt" IS NULL AS open FROM it_removal_requests WHERE id = $1`, [id]);
      if (!removal) return null;
      const profile = removal.profile as RemovalProfile;
      // An email handed over to someone staying is kept open for them (sections 35 and 40).
      const kept = !!profile.companyEmail && emailHandedOver(profile, profile.companyEmail);
      const chosen = (removal.emailDone ?? removal.emailAction) as string;
      const expect: UserState = kept ? 'ACTIVE' : chosen.startsWith('ARCHIVE') ? 'ARCHIVED' : chosen.startsWith('DELETE') ? 'NOT_FOUND' : 'SUSPENDED';
      return { email: profile.companyEmail ?? null, tasks: await tasks('it_removal_tasks'), open: removal.open, expect, group: kept ? null : 'NOT_MEMBER' };
    }
    if (kind === 'account') {
      const request = await this.db.getRepository(ItAccountRequest).findOneBy({ id });
      if (!request) return null;
      const chosen = request.emailDone ?? request.emailAction;
      return { email: request.profile.close.find(item => item.label === 'Company email')?.value ?? null, tasks: await tasks('it_account_tasks'), open: !request.completedAt && !request.cancelledAt,
        expect: chosen.startsWith('ARCHIVE') ? 'ARCHIVED' : chosen.startsWith('DELETE') ? 'NOT_FOUND' : 'SUSPENDED' };
    }
    const [leave] = await this.db.query(`SELECT kind, profile, "completedAt" IS NULL AND "cancelledAt" IS NULL AS open FROM it_leave_requests WHERE id = $1`, [id]);
    if (!leave) return null;
    // Leave signs them out but keeps the account active, whatever happens to their mail (a suspended account gets none, so
    // forwarding and the auto-reply would never work); the restore keeps it active too.
    return { email: leave.profile.companyEmail ?? null, tasks: await tasks('it_leave_tasks'), open: leave.open, expect: 'ACTIVE' };
  }

  /** Staff accounts: active staff whose company Google account is suspended or archived (an administrator decides). */
  async staffFlags(user: User) {
    if (user.role !== Role.SYSTEM_ADMIN) throw new NotFoundException();
    const settings = await this.settingsRow();
    const mainOn = settings.checksOn && this.google.connected;
    // Section 75: every connection whose checks are on, each for its own domain.
    const mcs = (await this.sources.checking()).map(source => source.id!);
    if (!mainOn && !mcs.length) return { on: false, suspended: [] };
    const rows: { id: string }[] = await this.db.query(`SELECT DISTINCT u.id FROM users u JOIN google_directory_users g ON ((g."connectionId" IS NULL AND $1) OR g."connectionId" = ANY($2::uuid[]))
      AND (g."primaryEmail" = lower(u.email) OR lower(u.email) = ANY(g.aliases)) WHERE u.status = 'ACTIVE' AND (g.suspended OR g.archived)`, [mainOn, mcs]);
    return { on: true, suspended: rows.map(row => row.id) };
  }

  /**
   * Accounts register › Compared with Google: every recorded company email against the Google account of its domain (IT and
   * administrators). Section 75: one comparison per connection whose checks are on (the main company's and each MC's), each
   * with its own read time and counts; emails at any other domain are listed as Not checked. Section 99: one whose key can't be
   * used now (paused: refused, not tested, or unreadable) still shows its last good read, as Compared with RingCentral does.
   */
  async compare(user: User) { return (await this.compared(user)).page; }
  /** Section 99, slice 2: the same pass for the Accounts register, which has read itself already: what Google says of each leaver's email. */
  async registerSays(user: User, read: RegisterRead): Promise<ServiceSays> {
    const { page: { rows }, said, seenOn, reads, mcs } = await this.compared(user, read);
    for (const row of rows) { const entry = row.kind === 'LEFT_ACTIVE' || row.aside === 'REPLACED' ? said.get(row.email) : undefined; if (entry) Object.assign(entry, row.aside === 'REPLACED' ? keptIn([{ ...row, seen: row.fingerprint }]) : { known: row.known }); }
    return { mcOf: account => mcs.get(account ?? '') ?? null,
      outside: rows.filter(row => row.kind === 'NOBODY_HERE').map(row => ({ value: row.email, state: row.google!.state as Said['state'], account: row.account, known: !!row.known, former: row.here?.userId ? row.here.name : null, moved: row.here?.memberId ? row.here.name : null })),
      said, seenOn, reads: reads.map(({ mcName, on, goodAt, failing }) => ({ mcName, on, goodAt, failing })), unread: email => {
      const one = reads.find(entry => entry.domain === this.domainOf(email));
      return { why: !one ? 'NO_ACCOUNT' : !one.on ? 'CHECKS_OFF' : 'NOT_READ', mcName: one?.mcName ?? null };
    } };
  }
  /** user: null for the clean-up after a read (endKept), which offers nobody a button. */
  private async compared(user: User | null, read?: RegisterRead) {
    if (user && !READERS.includes(user.role)) throw new NotFoundException();
    const said = new Map<string, Said>(), seenOn = new Set<string>();
    const settings = await this.settingsRow();
    const main = this.sources.main();
    const mainOn = settings.checksOn && !!main;
    type Connection = Settings & { id: string; mcId: string; mcName: string; domain: string; keyCiphertext: string | null; keyRefusedAt: Date | null; testPassedAt: Date | null };
    const connections = (await this.db.query(`SELECT c.*, m.name AS "mcName" FROM google_connections c JOIN mcs m ON m.id = c."mcId" WHERE c."removedAt" IS NULL ORDER BY m.name`) as Connection[]).map(state => {
      const why = this.sources.pausedReason(state);
      return { state, paused: why === 'KEY_REFUSED' ? 'NEEDS_KEY' : why === 'KEY_NOT_TESTED' ? 'NOT_TESTED' : !state.checksOn ? 'CHECKS_OFF' : why };
    });
    const mcs = new Map(connections.map(({ state }) => [state.id, { id: state.mcId, name: state.mcName }]));
    const accounts: { source: Pick<GoogleSource, 'id' | 'domain' | 'mcName'>; settings: Settings; paused: string | null }[] = [...(mainOn ? [{ source: main!, settings, paused: null }] : []),
      ...connections.filter(({ state, paused }) => state.checksOn && (!paused || state.lastGoodReadAt)).map(({ state, paused }) => ({ source: { id: state.id, domain: state.domain, mcName: state.mcName }, settings: state, paused }))];
    const headOf = (state: Settings) => ({ lastReadAt: state.lastReadAt, lastGoodReadAt: state.lastGoodReadAt, failureCode: state.lastFailureCode, users: state.lastReadUsers,
      readMs: state.lastReadMs, groupFailureCode: state.dispatchGroup ? state.groupFailureCode : null, hasGroup: !!state.dispatchGroup && !!state.groupReadAt,
      // Section 83 slice 2: the group the Add and Remove dialogs name (IT sees it on the checklists already).
      dispatchGroup: state.dispatchGroup });
    // The main company's read, as before (an older page shows only these); section 75's accounts follow.
    const head = { on: accounts.length > 0, domain: this.google.domain, ...headOf(settings) };
    // MC connections that aren't read now: Google refused the key, not tested yet, or the checks are off. One still showing its last read is among the accounts too.
    const notChecked = connections.flatMap(({ state, paused }) => paused ? [{ connectionId: state.id, mcName: state.mcName, domain: state.domain, reason: paused }] : []);
    const none = { needsLook: 0, known: 0, matching: 0, otherDomain: 0 };
    // Each Google account and its last good read, also one whose checks are off: the register names them all.
    const reads: (ServiceRead & { domain: string })[] = [...(main ? [{ mcName: null, domain: main.domain, on: settings.checksOn, goodAt: settings.lastGoodReadAt, failing: !!settings.lastFailureCode }] : []),
      ...connections.map(({ state, paused }) => ({ mcName: state.mcName, domain: state.domain, on: state.checksOn, goodAt: state.lastGoodReadAt, failing: state.checksOn && (!!paused || !!state.lastFailureCode) }))];
    if (!accounts.length && !read) return { page: { ...head, rows: [] as CompareRow[], counts: none, accounts: [], notChecked }, said, seenOn, reads, mcs, waiting: new Set<string>() };
    const { accounts: recordedAccounts, waiting } = read ?? await this.register.register();
    const staff: { id: string; email: string; name: string; role: string; status: string }[] = await this.db.query(`SELECT id, lower(email) AS email, "firstName" || ' ' || "lastName" AS name, role::text AS role, status::text AS status FROM users`);
    const staffBy = new Map(staff.map(person => [person.email, person]));
    const known: { connectionId: string | null; kind: string; valueKey: string; fingerprint: string; note: string; markedAt: Date; by: string | null }[] = await this.db.query(`SELECT k."connectionId", k.kind, k."valueKey", k.fingerprint, k.note, k."markedAt",
      u."firstName" || ' ' || u."lastName" AS by FROM google_known k LEFT JOIN users u ON u.id = k."markedBy"`);
    // A mark belongs to the account that read it (an outside member can be in the main group and an MC's).
    const knownBy = new Map(known.map(entry => [`${entry.connectionId ?? 'main'}:${entry.kind}:${entry.valueKey}`, entry]));
    const work = await openItWork(this.db);
    const positions = new Map((await this.db.query(`SELECT id, position::text AS position FROM dispatch_members`) as { id: string; position: string }[]).map(row => [row.id, row.position]));
    // A company mailbox (a desk address nobody holds) counts as recorded here, even when no record names it.
    const mailboxes = (await this.db.query(`SELECT "valueKey" FROM company_mailboxes WHERE kind = 'EMAIL'`) as { valueKey: string }[]).map(row => row.valueKey);
    type Holder = (typeof recordedAccounts)[number]['holders'][number];
    // The Dispatch group's one rule: dispatchers who haven't left, for their main company account (never an account at
    // another company). Supports and updaters never get that step. Missing counts only once IT finished their setup (ACTIVE);
    // a new hire still onboarding may already be in it, which isn't extra.
    const belongs = (holder: Holder) => holder.status !== 'LEFT' && positions.get(holder.memberId) === 'DISPATCHER' && holder.sources.some(source => source !== 'OTHER_COMPANY');
    // Section 83 slice 2: never while their removal is open (someone on their last day is still ACTIVE): Add on Compared with
    // Google would put a leaver back in the group after IT took them out on the removal checklist.
    const due = (holder: Holder) => belongs(holder) && holder.status === 'ACTIVE' && !work.get(holder.memberId)?.pending.includes('DISPATCH_GROUP') && !work.get(holder.memberId)?.removalId;
    const rows: CompareRow[] = [];
    // Section 83 slice 2: In group, shouldn't be rows whose Remove stays by hand (account key and email).
    const keepByHand = new Set<string>();
    const add = (account: string, kind: CompareRow['kind'], email: string, here: Here, google: CompareRow['google'], hereState: string) => {
      const mark = kind === 'MATCHING' || kind === 'OTHER_DOMAIN' ? undefined : knownBy.get(`${account}:${kind}:${email}`);
      // Marked as known holds until Google or the record changes (a new fingerprint).
      const fingerprint = `${google?.state ?? 'NOT_FOUND'}:${google?.member ?? null}:${hereState}`;
      rows.push({ account, kind, email, here, google: kind === 'OTHER_DOMAIN' ? null : google, known: mark && mark.fingerprint === fingerprint ? { note: mark.note, by: mark.by, at: mark.markedAt } : null, fingerprint });
    };
    // Slice 9: one kept on (the register's Keep it on) is matched by its own hash, not by the compare page's kinds.
    const keepable = (row: CompareRow, entry: Stored, account: (typeof recordedAccounts)[number]) => {
      const mark = knownBy.get(`${row.account}:${KEPT_ON}:${row.email}`);
      row.fingerprint = keptSeen([entry.googleId, stateOf(entry), entry.primaryEmail], account.aside!, account.holders);
      if (mark?.fingerprint === row.fingerprint) row.known = { note: mark.note, by: mark.by, at: mark.markedAt };
    };
    const hereOf = (holders: Holder[], left: Holder[], users: (typeof recordedAccounts)[number]['users']): Here => {
      const person = holders[0] ?? left[0] ?? users[0];
      return person ? { memberId: person.memberId, name: person.name, status: 'status' in person ? person.status : 'ACTIVE',
        removalId: work.get(person.memberId)?.removalId ?? null, setupId: work.get(person.memberId)?.setupId ?? null } : null;
    };
    const closedElsewhere = new Map((await this.db.query(`SELECT lower(trim(c."companyEmail")) AS email, d.id AS "memberId", d."firstName" || ' ' || d."lastName" AS name, d.status::text AS status
      FROM member_company_accounts c JOIN dispatch_members d ON d.id = c."memberId" WHERE c.status = 'CLOSED' AND c."companyEmail" IS NOT NULL`) as { email: string; memberId: string; name: string; status: string }[]).map(({ email, ...person }) => [email, person]));
    const heldHere = new Map(recordedAccounts.filter(account => account.kind === 'EMAIL').map(account => [emailKey(account.value), account.holders.find(holder => holder.status !== 'LEFT')]));
    const workNow: WorkingHere = { staff: email => staffBy.get(email)?.status === 'ACTIVE', holds: email => !!heldHere.get(email) };
    // Section 99, slice 8: a replaced email that is now another address of its holder's account in use is that account's; one turned off early is judged without what its holder still has.
    const holdersOf = new Map(recordedAccounts.filter(account => account.kind === 'EMAIL').map(account => [emailKey(account.value), account]));
    const hereFor = (account: (typeof recordedAccounts)[number]) => besides(workNow, account.aside, (email, people) => { const held = holdersOf.get(email); return !!held?.holders.some(holder => holder.status !== 'LEFT' && (account.aside!.why === 'REPLACED' ? !held.aside : !people.has(holder.memberId))); },
      // Their own staff sign-in with a replaced email stays theirs: turning it off would end it.
      (email, people) => account.aside!.why === 'TURNED_OFF' && !!holdersOf.get(email)?.holders.some(holder => people.has(holder.memberId)));
    const summaries = [];
    // An account whose checks are off keeps its last read, never shown as current: it only says who was still on then (section 99).
    const off = [...(main && !settings.checksOn ? [{ id: null as string | null, domain: main.domain }] : []), ...connections.filter(({ state }) => !state.checksOn).map(({ state }) => ({ id: state.id as string | null, domain: state.domain }))];
    if (read) for (const { id, domain } of off) for (const entry of await this.db.query(`SELECT * FROM google_directory_users WHERE ${GoogleChecksService.owned(1)}`, [id]) as Stored[]) for (const email of [entry.primaryEmail, ...entry.aliases]) {
      const account = this.domainOf(email) === domain ? holdersOf.get(email) : undefined, asked = account && askedOf(account);
      if (asked && googleSays(email, asked, { user: entry, readAt: entry.readAt }, hereFor(account)).says === 'ON') seenOn.add(email);
    }
    for (const { source, settings: state, paused } of accounts) {
      const key = source.id ?? 'main';
      const summary = { key, connectionId: source.id, mcName: source.mcName, domain: source.domain, paused, ...headOf(state) };
      summaries.push(summary);
      // Nothing read from this Google account yet: no rows, never "not in Google".
      if (!state.lastGoodReadAt) continue;
      const groupKnown = summary.hasGroup;
      const inThis = (email: string) => this.domainOf(email) === source.domain;
      const directory: Stored[] = await this.db.query(`SELECT * FROM google_directory_users WHERE ${GoogleChecksService.owned(1)}`, [source.id]);
      const byEmail = new Map<string, Stored>();
      for (const entry of directory) for (const email of [entry.primaryEmail, ...entry.aliases]) byEmail.set(email, entry);
      // Each member with when they were read: a checklist's read of one person is newer than the group's.
      const groupEmails = new Map((await this.db.query(`SELECT email, "readAt" FROM google_group_members WHERE ${GoogleChecksService.owned(1)}`, [source.id]) as { email: string; readAt: Date }[]).map(row => [row.email, row.readAt]));
      const inGroup = (entry: Stored) => [entry.primaryEmail, ...entry.aliases].some(email => groupEmails.has(email));
      const googleOf = (entry: Stored | undefined) => entry ? { state: stateOf(entry), orgUnitPath: entry.orgUnitPath, lastLoginDay: signInDay(entry.lastLoginDay), member: groupKnown ? inGroup(entry) : null,
        twoStepOn: entry.twoStepOn, lastLoginAt: entry.lastLoginAt }
        : { state: 'NOT_FOUND' as const, orgUnitPath: null, lastLoginDay: null, member: null, twoStepOn: null, lastLoginAt: null };
      // main: the account's own address, when the row's email is only another one of it.
      const put = (kind: CompareRow['kind'], email: string, here: Here, entry: Stored | undefined, hereState: string) => add(key, kind, email, here, { ...googleOf(entry), main: entry && entry.primaryEmail !== email ? entry.primaryEmail : null }, hereState);
      const recorded = new Set<string>(mailboxes);
      // The rows say when the read of them began; an email in none was missing from the last full read, which is stamped when it ended.
      const readFrom = new Date(state.lastGoodReadAt.getTime() - (state.lastReadMs ?? 0));
      // One a checklist looked for since, and Google didn't have, was read then.
      const missed = new Map((await this.db.query(`SELECT email, "missedAt" FROM google_missed WHERE ${GoogleChecksService.owned(1)}`, [source.id]) as { email: string; missedAt: Date }[]).map(row => [row.email, row.missedAt]));
      const readOf = (email: string) => byEmail.get(email)?.readAt ?? latest([readFrom, missed.get(email)])!;
      const saysOf = (account: (typeof recordedAccounts)[number]) => { const email = emailKey(account.value); return googleSays(email, askedOf(account) ?? account.holders, { user: byEmail.get(email) ?? null, readAt: readOf(email) }, hereFor(account)); };
      const workingHere = new Set<string>();
      for (const account of recordedAccounts.filter(entry => entry.kind === 'EMAIL')) {
        const email = emailKey(account.value);
        recorded.add(email);
        if (!inThis(email)) continue;
        const holders = account.holders.filter(holder => holder.status !== 'LEFT'), left = account.holders.filter(holder => holder.status === 'LEFT');
        if (holders.length) workingHere.add(email);
        const here = hereOf(holders, left, account.users);
        const open = account.state !== 'CLOSED';
        const entry = byEmail.get(email);
        const active = entry && !entry.suspended && !entry.archived;
        // A company mailbox nobody here holds or uses is listed only while Google has it active: it may be a Google group.
        if (account.state === 'MAILBOX' && !account.holders.length && !account.users.length && !active) continue;
        const fingerprint = account.state;
        if (askedOf(account)) {
          const { says, now } = saysOf(account), who = now ? heldHere.get(now)?.name ?? staffBy.get(now)?.name : undefined;
          putSaid(said, email, { says, state: entry ? stateOf(entry) : 'NOT_FOUND', readAt: readOf(email), mcName: source.mcName, account: key, main: entry && entry.primaryEmail !== email ? entry.primaryEmail : null,
            signedIn: signInDay(entry?.lastLoginDay), ...(who ? { now: { name: who, by: now === email ? 'SIGN_IN' : 'ALIAS' } } : {}) });
          // Slice 8: of someone working here. Turned off early and on again is a difference before their last day too; a replaced one is as it should be, on or off (the register says it is on).
          if (account.aside) { if (says === 'ON' && account.aside.why === 'TURNED_OFF') put('LEFT_ACTIVE', email, here, entry, fingerprint); else if (entry) put('MATCHING', email, here, entry, fingerprint); if (says === 'ON') { const row = rows.at(-1)!; row.aside = account.aside.why; if (row.aside === 'REPLACED') keepable(row, entry!, account); } }
          // Theirs who work here now: named, and nothing to do. A staff sign-in that is suspended has its own row below.
          else if (now && active) { const owner = heldHere.get(now), person = staffBy.get(now); if (open) put('MATCHING', email, owner ? hereOf([owner], [], []) : person ? { userId: person.id, name: person.name, status: person.role } : here, entry, fingerprint); }
          else if (says === 'ON') put('LEFT_ACTIVE', email, here, entry, fingerprint);
          // Gone from Google is what a leaver's account should be: a difference only while someone here still uses it.
          else if (!entry) { if (open && account.users.length) put('NOT_IN_GOOGLE', email, here, entry, fingerprint); }
          else if (open && !now) put('MATCHING', email, here, entry, fingerprint);
        }
        // A new hire's email IT records before making the account isn't missing while their setup's Google step is open.
        else if (open && !entry && !holders.some(holder => work.get(holder.memberId)?.pending.includes('GOOGLE_WORKSPACE'))) put('NOT_IN_GOOGLE', email, here, entry, fingerprint);
        // Someone still working here whose account is suspended or archived (by mistake, or ahead of a removal not asked for):
        // never Matching. Expected: IT removing it now (due today or asked for now; a removal weeks away doesn't count), IT has
        // removed it (a last day waiting for drivers, Remove access now), or IT is restoring it (a rehire's Google step open).
        else if (holders.length && entry && !active && !holders.some(holder => { const w = work.get(holder.memberId); return w?.removing || w?.removed || w?.pending.includes('GOOGLE_WORKSPACE'); })) put('HELD_SUSPENDED', email, here, entry, fingerprint);
        else if (active && groupKnown && !inGroup(entry!) && holders.some(due)) put('GROUP_MISSING', email, here, entry, fingerprint);
        else if (entry && open) put('MATCHING', email, here, entry, fingerprint);
      }
      for (const person of staff) {
        if (person.status !== 'ACTIVE' || !inThis(person.email)) continue;
        const entry = byEmail.get(person.email);
        // A team lead's sign-in is their company email: judged once, as someone working here (HELD_SUSPENDED, or expected
        // while IT removes or restores it), never again as a staff sign-in.
        if (workingHere.has(person.email)) continue;
        if (entry && (entry.suspended || entry.archived)) put('STAFF_SUSPENDED', person.email, { userId: person.id, name: person.name, status: person.role }, entry, 'ACTIVE');
      }
      for (const entry of directory) {
        const emails = [entry.primaryEmail, ...entry.aliases];
        // Only active staff count as here: a former staff member whose Google account is still active is flagged, named.
        const formerStaff = emails.map(email => staffBy.get(email)).find(person => person && person.status !== 'ACTIVE');
        const here = emails.some(email => recorded.has(email) || staffBy.get(email)?.status === 'ACTIVE');
        if (!here && formerStaff) { if (!entry.suspended && !entry.archived) put('NOBODY_HERE', entry.primaryEmail, { userId: formerStaff.id, name: formerStaff.name, status: 'INACTIVE' }, entry, 'INACTIVE'); }
        // An email closed at a company they moved from is that person's: suspended is as it should be, still active names them.
        const moved = here ? undefined : emails.map(email => closedElsewhere.get(email)).find(Boolean);
        if (!here && !formerStaff && !(moved && (entry.suspended || entry.archived))) put('NOBODY_HERE', entry.primaryEmail, moved ? { ...moved, removalId: null, setupId: null } : null, entry, 'NONE');
      }
      if (groupKnown) {
        // Who may be in the Dispatch group: the same rule as Missing, without waiting for IT's setup to finish.
        const wanted = new Set(recordedAccounts.filter(account => account.kind === 'EMAIL' && account.holders.some(belongs)).map(account => emailKey(account.value)));
        for (const [email, memberReadAt] of groupEmails) {
          const entry = byEmail.get(email);
          const emails = entry ? [entry.primaryEmail, ...entry.aliases] : [email];
          if (emails.some(value => wanted.has(value))) continue;
          const staffHere = emails.map(value => staffBy.get(value)).find(Boolean);
          // Section 83 slice 2: the dispatch record that holds the email is named first (a support, someone who left), so Remove
          // says who it is and goes in their History; a staff sign-in next; else nobody here.
          const record = recordedAccounts.find(account => account.kind === 'EMAIL' && emails.includes(emailKey(account.value)) && (account.holders.some(holder => holder.status !== 'LEFT') || !saysOf(account).now));
          const holders = record?.holders.filter(holder => holder.status !== 'LEFT') ?? [], left = record?.holders.filter(holder => holder.status === 'LEFT') ?? [];
          // A dispatcher working here whose account is recorded at another company (that MC's own group may want them): by hand.
          if (holders.some(holder => holder.status !== 'LEFT' && positions.get(holder.memberId) === 'DISPATCHER')) keepByHand.add(`${key}:${entry?.primaryEmail ?? email}`);
          // IT answered for the leaver's account after they were read as a member: the next read says whether they still are.
          if (record && !holders.length && !record.users.length && answeredSince(record.holders, memberReadAt)) continue;
          const here = holders.length || left.length ? hereOf(holders, left, record?.users ?? []) : staffHere ? { userId: staffHere.id, name: staffHere.name, status: staffHere.role } : null;
          put('GROUP_EXTRA', entry?.primaryEmail ?? email, here, entry, 'NONE');
        }
      }
    }
    // Emails at a domain no connection reads: listed as Not checked, never as missing from Google; their steps stay by hand.
    const checked = new Set(accounts.map(account => account.source.domain));
    for (const account of recordedAccounts.filter(entry => entry.kind === 'EMAIL' && entry.state !== 'CLOSED')) {
      const email = emailKey(account.value);
      if (checked.has(this.domainOf(email))) continue;
      const holders = account.holders.filter(holder => holder.status !== 'LEFT'), left = account.holders.filter(holder => holder.status === 'LEFT');
      add('other', 'OTHER_DOMAIN', email, hereOf(holders, left, account.users), null, account.state);
    }
    // Section 83 slice 2: the Dispatch group buttons, for the accounts whose buttons run now. Add only for an active user;
    // Remove only for the account's own users (an outside member of a group stays by hand).
    const groupKeys = user ? await this.actions.groupAccounts(user) : new Set<string>();
    const domains = new Map(summaries.map(summary => [summary.key, summary.domain]));
    for (const row of rows) {
      // A row marked as known was left alone on purpose: no button (Not known any more brings it back to Needs a look).
      if (!groupKeys.has(row.account) || !row.google || row.known) continue;
      if (row.kind === 'GROUP_MISSING' && row.google.state === 'ACTIVE') row.group = 'ADD';
      if (row.kind === 'GROUP_EXTRA' && row.google.state !== 'NOT_FOUND' && this.domainOf(row.email) === domains.get(row.account) && !keepByHand.has(`${row.account}:${row.email}`)) row.group = 'REMOVE';
    }
    const order: Record<string, number> = { LEFT_ACTIVE: 0, STAFF_SUSPENDED: 1, HELD_SUSPENDED: 2, NOT_IN_GOOGLE: 3, NOBODY_HERE: 4, GROUP_MISSING: 5, GROUP_EXTRA: 6, OTHER_DOMAIN: 7, MATCHING: 8 };
    rows.sort((a, b) => order[a.kind] - order[b.kind] || Number(!!b.aside) - Number(!!a.aside) || a.email.localeCompare(b.email));
    const countsOf = (list: CompareRow[]) => {
      const differs = list.filter(row => row.kind !== 'MATCHING' && row.kind !== 'OTHER_DOMAIN');
      return { needsLook: differs.filter(row => !row.known).length, known: differs.filter(row => row.known).length,
        matching: list.filter(row => row.kind === 'MATCHING').length, otherDomain: list.filter(row => row.kind === 'OTHER_DOMAIN').length };
    };
    return { page: { ...head, rows, counts: countsOf(rows), accounts: summaries.map(summary => ({ ...summary, counts: countsOf(rows.filter(row => row.account === summary.key)) })), notChecked }, said, seenOn, reads, mcs, waiting };
  }

  /** Mark as known: keeps a difference out of Needs a look, with why, until Google or the record changes. */
  async markKnown(user: User, dto: KnownDto) {
    if (!READERS.includes(user.role)) throw new NotFoundException();
    const email = emailKey(dto.email), note = dto.note.trim();
    if (!note) throw new BadRequestException('Say why this is known.');
    const { rows } = await this.compare(user);
    // The same outside member can differ in two accounts' groups: the page says which row it means.
    const row = rows.find(entry => entry.kind === dto.kind && entry.email === email && (!dto.account || entry.account === dto.account));
    if (!row || !row.google) throw new ConflictException('This difference isn’t there any more. Reload to see the latest.');
    // The same fingerprint the comparison worked out, so the mark holds until Google or the record changes. It belongs to the
    // connection that read it, so removing an MC's connection removes its marks.
    const fingerprint = row.fingerprint, owner = row.account === 'main' ? null : row.account;
    // One mark per kind and email (the key older API instances use): a mark another account holds is never moved.
    const [saved] = await this.db.query(`INSERT INTO google_known (kind, "valueKey", fingerprint, note, "markedBy", "connectionId") VALUES ($1, $2, $3, $4, $5, $6)
      ON CONFLICT (kind, "valueKey") DO UPDATE SET fingerprint = $3, note = $4, "markedBy" = $5, "markedAt" = now() WHERE google_known."connectionId" IS NOT DISTINCT FROM $6::uuid RETURNING id`,
    [dto.kind, email, fingerprint, note, user.id, owner]) as { id: string }[];
    if (!saved) throw new ConflictException('This email is already marked as known for another Google account’s difference.');
    return { marked: true };
  }
  /**
   * Section 83 slice 2: Add or Remove on a Dispatch group row, worked out again now (as Mark as known does), so the button
   * acts only on a difference that is still there and offered.
   */
  async compareGroup(user: User, dto: CompareGroupDto) {
    if (!READERS.includes(user.role)) throw new NotFoundException();
    const email = emailKey(dto.email);
    const { rows } = await this.compare(user);
    const row = rows.find(entry => entry.kind === dto.kind && entry.email === email && entry.account === dto.account);
    if (!row?.group) throw new ConflictException('This difference isn’t there any more, or its button isn’t offered now. Reload to see the latest.');
    return this.actions.compareGroup(user, row, row.group);
  }
  async unmarkKnown(user: User, dto: UnknownDto) {
    if (!READERS.includes(user.role)) throw new NotFoundException();
    await this.db.query(`DELETE FROM google_known WHERE kind = $1 AND "valueKey" = $2${dto.account ? ' AND "connectionId" IS NOT DISTINCT FROM $3::uuid' : ''}`,
      dto.account ? [dto.kind, emailKey(dto.email), dto.account === 'main' ? null : dto.account] : [dto.kind, emailKey(dto.email)]);
    return { marked: false };
  }
  /** Section 99, slice 9: Keep it on, for a replaced email. */
  async keepOn(user: User, email: string, seen: string, text: string) {
    if (!READERS.includes(user.role)) throw new NotFoundException();
    const note = keptNote(text), { rows, accounts } = await this.compare(user), row = rows.find(one => one.email === email && one.aside === 'REPLACED');
    if (!row || keptIn([{ ...row, seen: row.fingerprint }]).keep !== seen) throw keptChanged();
    const owner = row.account === 'main' ? null : row.account, readAt = accounts.find(one => one.key === row.account)!.lastGoodReadAt;
    await this.db.transaction(async em => {
      // The account's own row first, as a read and Remove take it: no mark is left behind by either. A read since then may say something else.
      const [live] = await em.query(`SELECT "lastGoodReadAt" FROM ${owner ? 'google_connections WHERE id = $1 AND "removedAt" IS NULL' : 'google_settings WHERE id = 1'} AND "checksOn" FOR UPDATE`, owner ? [owner] : []) as { lastGoodReadAt: Date | null }[];
      if (!live || live.lastGoodReadAt?.getTime() !== readAt?.getTime()) throw keptChanged();
      // One Google account reads an email's domain, so a mark another one left is an old one.
      await em.query(`INSERT INTO google_known (kind, "valueKey", fingerprint, note, "markedBy", "connectionId") VALUES ($1, $2, $3, $4, $5, $6)
        ON CONFLICT (kind, "valueKey") DO UPDATE SET fingerprint = $3, note = $4, "markedBy" = $5, "markedAt" = now(), "connectionId" = $6`, [KEPT_ON, email, row.fingerprint, note, user.id, owner]);
    });
    return { kept: true };
  }
  async notKeptOn(user: User, email: string) {
    if (!READERS.includes(user.role)) throw new NotFoundException();
    await this.db.query('DELETE FROM google_known WHERE kind = $1 AND "valueKey" = $2', [KEPT_ON, email]);
    return { kept: false };
  }
}

export type Here = { memberId?: string; userId?: string; name: string; status: string; removalId?: string | null; setupId?: string | null } | null;
/** One row of Compared with Google; account: 'main', an MC connection's id, or 'other' (a domain no connection reads). */
export interface CompareRow { account: string; kind: CompareKind | 'MATCHING' | 'OTHER_DOMAIN'; email: string; here: Here;
  google: { state: UserState; orgUnitPath: string | null; lastLoginDay: string | null; member: boolean | null; twoStepOn: boolean | null; lastLoginAt: Date | string | null; /** Section 99: the account's main address, when the row's email is another one of it. */ main?: string | null } | null; known: { note: string; by: string | null; at: Date } | null; fingerprint: string;
  /** Section 83 slice 2: the Dispatch group button this row offers now (Add on Not in Dispatch group, Remove on In group, shouldn't be). */
  group?: 'ADD' | 'REMOVE';
  /** Section 99, slice 8: on, and it isn't the one its holder, who works here, should use: a finished removal lists it (a difference), or they have another one now (Matching, listed first). */
  aside?: Aside['why'] }
