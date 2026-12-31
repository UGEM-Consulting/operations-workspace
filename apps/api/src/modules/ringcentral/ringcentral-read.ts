import { BadRequestException, HttpException, Injectable, Logger, NotFoundException, type BeforeApplicationShutdown, type OnApplicationBootstrap } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { DataSource, type EntityManager } from 'typeorm';
import { openAccountMc, openMcAccounts, type OpenMcAccount } from '../company-accounts/accounts';
import { accountOwners, numberHandedOver } from '../dispatch/shared-accounts';
import { CHECK_READERS } from '../google/google.service';
import { mcDomains } from '../google/google-sources';
import { JOB_RULES, readingHours } from '../health/job-runs';
import { mailboxAnswers } from '../it/accounts-register';
import { type LeaveProfile, type RemovalProfile } from '../it/it.entity';
import { stepVerdict, type StepVerdict } from '../it/step-verdict';
import { phoneKey } from '../onboarding/already-here';
import { countAttempt } from '../onboarding/rate-limit';
import { Role, type User } from '../users/user.entity';
import { accountIs, COPY_DAYS, COPY_TABLES, emptyCopy, pausedReason, READING, RingCentralAccounts, type RcPaused, type RcReadState, type RcSource } from './ringcentral-accounts';
import { RcError, REFUSED_CODES, type RcNumber, type RcUser, type RingCentralAccount } from './ringcentral.client';

/** One full read's lease (one API instance at a time), longer than the longest read. */
const READ_LEASE_MS = 15 * 60_000;
/** A checklist reuses a read this recent; Check now reads the whole account again for a missing number after a minute. */
const FRESH_MS = 5 * 60_000, FORCE_GAP_MS = 60_000;
const HOURLY_MS = JOB_RULES.RC_READ.everyMs, RETRY_MS = 15 * 60_000, TICK_MS = 5 * 60_000;
/** A checklist waits at most this long for RingCentral; past it, the last read shows "as of" its time. */
const PERSON_BUDGET_MS = 6_000;
/** Check now: 60 per person per 15 minutes. */
const CHECKS = 60, CHECK_WINDOW_SECONDS = 15 * 60;

/** What RingCentral says about the checklist's person. */
export type RcLineState = 'ENABLED' | 'DISABLED' | 'NOT_ACTIVATED' | 'OTHER_EXTENSION' | 'NOT_FOUND' | 'UNKNOWN';
/** extension: RingCentral's, for the user found. byEmail: found by company email, no number being recorded here. companyLine: IT recorded the number as nobody's own (company_mailboxes). theirs: a kept number still sits on the leaver's own user, so IT hasn't moved it yet. keptFor: who here holds a leaver's number now, so its user stays enabled. */
/** fill: what Use these puts in the setup's dialog, for IT to check and save: RingCentral's number and extension (others: more numbers on that user). */
export interface RcFill { number: string; extension: string | null; others: string[] }
export interface RcLine { verdict: StepVerdict; state: RcLineState; expected: RcLineState | null; extension: string | null; byEmail?: true; companyLine?: true; theirs?: true; keptFor?: string; fill?: RcFill }
export interface Target { numberKey: string | null; email: string | null }
/** Why a checklist's number is checked by hand: its account isn't read (RcPaused), its MC has no connection, no connected account is known to be theirs, or (staging) they aren't a test user. */
export type RcByHand = RcPaused | 'NOT_CONNECTED' | 'NO_ACCOUNT' | 'NOT_LISTED';
/** An account that may be read now. */
type Readable = RcSource & { account: RingCentralAccount };
interface Checklist extends Target { memberId: string | null; kind: 'setup' | 'removal' | 'leave'; number: string | null; extension: string | null; status: string | undefined; /** When the step (or a setup's record) was last saved: a read from before it proves nothing about it. */ since: Date | null; open: boolean; expected: RcLineState | null; keptFor: string | null; companyLine: boolean }
interface Found { user: { id: string; extension: string | null; status: string; email?: string | null } | null; readAt: Date | null }

/** A kept number as it is recorded and dialled: a US number's ten digits, any other with its plus. */
export const numberOf = (key: string) => key.length === 10 ? key : `+${key}`;
/** The company's own domain (the Google checks' setting) tells its people from other MCs', who have their own RingCentral. */
export const otherCompany = (email: string | null, domain: string | undefined) => !!email && !(domain && email.endsWith(`@${domain.toLowerCase()}`));
/** The MC a number or email is expected to be at: the person's open account there, else the MC with the email's Google domain. The one rule, for a checklist and for Compared with RingCentral. */
export const expectedMc = (accounts: OpenMcAccount[], domains: Map<string, { id: string; name: string }>, target: Target) =>
  openAccountMc(accounts, target) ?? (target.email ? domains.get(target.email.slice(target.email.lastIndexOf('@') + 1)) ?? null : null);
/** The company emails recorded with each person's own number, by person: never an account at another company's, whose number is at that company. */
export function ownEmailsOf(accounts: { kind: string; value: string; holders: { memberId: string; sources: string[] }[] }[]): Map<string, string[]> {
  const own = new Map<string, string[]>();
  for (const account of accounts) if (account.kind === 'EMAIL') for (const holder of account.holders) if (ownNumber(holder)) own.set(holder.memberId, [...own.get(holder.memberId) ?? [], account.value.trim().toLowerCase()]);
  return own;
}
const ownNumber = (holder: { sources: string[] }) => holder.sources.some(source => source !== 'OTHER_COMPANY');
/** The emails that say where this holder's number is. One held only through an account at another company is at that company, whatever their own email's. */
export const emailsWith = (holder: { memberId: string; sources: string[] }, ownEmails: Map<string, string[]>) => ownNumber(holder) ? ownEmails.get(holder.memberId) ?? [] : [];
/** expectedMc for a number of the Accounts register, by the first of its holders that says. Compared with RingCentral and the register's Company filter ask it alike. */
export function expectedFor(numberKey: string, holders: { memberId: string; sources: string[] }[], { openAt, domains, ownEmails }: { openAt: Map<string, OpenMcAccount[]>; domains: Map<string, { id: string; name: string }>; ownEmails: Map<string, string[]> }) {
  for (const holder of holders) for (const email of [null, ...emailsWith(holder, ownEmails)]) {
    const mc = expectedMc(openAt.get(holder.memberId) ?? [], domains, { numberKey, email });
    if (mc) return mc;
  }
  return null;
}
/**
 * When neither an account nor a domain says whose an email is: the one MC whose last read has a user with it, of the accounts (having) that
 * do. In two of them, nobody knows. The one rule, for a checklist and for Compared with RingCentral.
 */
export const mcWithEmail = <T>(having: T[]) => having.length === 1 ? having[0] : undefined;
/** A RingCentral status as the lines name it. Frozen can't be used, as Disabled; an unknown word is never judged. */
export function rcStatus(status: string): RcLineState {
  return status === 'Enabled' ? 'ENABLED' : status === 'Disabled' || status === 'Frozen' ? 'DISABLED' : status === 'NotActivated' ? 'NOT_ACTIVATED' : 'UNKNOWN';
}
/** The line for one checklist's RingCentral step, from the user found for it (null: none). */
export function rcLine(checklist: Pick<Checklist, 'kind' | 'numberKey' | 'extension' | 'status' | 'open' | 'expected' | 'keptFor' | 'companyLine' | 'email'>, user: Found['user']): RcLine {
  let state: RcLineState = user ? rcStatus(user.status) : 'NOT_FOUND';
  const byEmail = !!user && !checklist.numberKey;
  // Only a setup compares the extension: a removal asks whether the number's user is off, whatever its extension.
  if (checklist.kind === 'setup' && user && !byEmail && (state === 'ENABLED' || state === 'NOT_ACTIVATED') && checklist.extension && user.extension !== checklist.extension) state = 'OTHER_EXTENSION';
  // Never judged: a new user who hasn't signed in yet, one found only by email, a status we don't know, and a leaver's
  // number no user has any more (nobody can use it).
  // A kept number moves to the other person's user (section 40): while it is still on the leaver's own, nothing is confirmed.
  const theirs = !!checklist.keptFor && !!user?.email && user.email === checklist.email;
  // With no company email recorded, a number no user has may be at another MC: said, never judged.
  const unknownCompany = state === 'NOT_FOUND' && !checklist.email;
  const judged = !byEmail && !theirs && !unknownCompany && state !== 'UNKNOWN' && !(checklist.expected !== 'DISABLED' && state === 'NOT_ACTIVATED') && !(checklist.kind === 'removal' && state === 'NOT_FOUND');
  return { state, expected: checklist.expected, extension: user?.extension ?? null, verdict: stepVerdict({ actual: state, expected: judged ? checklist.expected : null, status: checklist.status, open: checklist.open }),
    ...(byEmail ? { byEmail: true as const } : {}), ...(checklist.companyLine ? { companyLine: true as const } : {}), ...(theirs ? { theirs: true as const } : {}), ...(checklist.keptFor ? { keptFor: checklist.keptFor } : {}) };
}

/** The row a write may touch: only while the connection is the one the read started with. */
const rowOf = ({ id, version }: Pick<RcSource, 'id' | 'version'>) => `id = '${id}' AND "removedAt" IS NULL AND version = ${Number(version)}`;

/**
 * Section 85, slice 2, and section 89, slice 2a: the read of each connected MC's own RingCentral
 * account, and what it says under the RingCentral step of IT's checklists. Never completes or reopens a step, never changes a record or RingCentral. Only the latest read is kept.
 */
@Injectable()
export class RingCentralReadService implements OnApplicationBootstrap, BeforeApplicationShutdown {
  private readonly logger = new Logger('RingCentralRead');
  private timer: NodeJS.Timeout | null = null;
  /** The reads under way here, one per account (and per version of its connection: one begun before Replace keeps nothing). */
  private readonly reading = new Map<string, Promise<boolean>>();

  constructor(private readonly db: DataSource, private readonly accounts: RingCentralAccounts,
    private readonly config: ConfigService) {}

  onApplicationBootstrap() {
    if (this.config.get('NODE_ENV') === 'test') return;
    // Never an unhandled rejection: a database down for a moment is tried again on the next tick.
    const run = () => void this.tick().catch(error => this.logger.warn(`RingCentral read check failed: ${this.codeOf(error)}`));
    this.timer = setInterval(run, TICK_MS); this.timer.unref();
    setTimeout(run, 100_000).unref();
  }
  beforeApplicationShutdown() { if (this.timer) clearInterval(this.timer); this.timer = null; }
  private codeOf(error: unknown) { return error instanceof RcError ? error.code : 'FAILED'; }
  /** The database's clock, which stamps the steps and the reads too: the server's own may be a little off it. */
  private async clock(): Promise<Date> { return (await this.db.query(`SELECT clock_timestamp() AS at`))[0].at as Date; }

  /** Every 5 minutes, each account on its own: one that fails never stops another's. */
  async tick(now = new Date()) {
    // Rows and marks of a connection that was removed or whose checks are off, and any with none: the main company's account, which the workspace no longer has.
    for (const table of COPY_TABLES) await this.db.query(`DELETE FROM ${table} t WHERE NOT EXISTS (SELECT 1 FROM rc_connections c WHERE c.id = t."connectionId" AND c."removedAt" IS NULL${table === 'rc_known' ? ' AND c."checksOn"' : ''})`);
    // Checks off: only what emptyCopy kept stays (section 99), a leaver's user that was still on, with neither name nor extension.
    await this.db.query(`DELETE FROM rc_directory_users t USING rc_connections c WHERE c.id = t."connectionId" AND NOT c."checksOn" AND (t.name IS NOT NULL OR t.extension IS NOT NULL)`);
    await this.db.query(`DELETE FROM rc_numbers t USING rc_connections c WHERE c.id = t."connectionId" AND NOT c."checksOn" AND NOT EXISTS (SELECT 1 FROM rc_directory_users u WHERE u."connectionId" = t."connectionId" AND u.id = t."userId")`);
    // Looked at again at its turn: the reads before it take a while, and it may have been read or changed meanwhile.
    const upkeep = async (id: string) => { const source = await this.accounts.one(id); if (source?.checksOn) await this.keep(source, now); else if (source) await this.dropOld(source, now); };
    for (const { id } of await this.accounts.connections()) await upkeep(id).catch(error => this.logger.warn(`RingCentral upkeep of an MC failed: ${this.codeOf(error)}`));
  }
  /** One account: clears what is past its time, then the hourly read in business hours (15 minutes after a failed one). */
  private async keep(source: RcSource, now: Date) {
    // 30 days without a good read: everything goes, IT's marks too. Otherwise a row unread for 30 days goes (a good read replaces every row).
    // The leavers' users that were still on stay (section 99): losing the read never turns them off on the Accounts register.
    if (source.lastGoodReadAt && now.getTime() - source.lastGoodReadAt.getTime() > COPY_DAYS * 86_400_000) { const kept = await this.stillOn(source.id); await this.db.transaction(em => emptyCopy(em, source.id, kept)); return; }
    await this.dropOld(source, now);
    if (!readingHours(now) || pausedReason(source) || this.reading.has(this.keyOf(source))) return;
    if (now.getTime() - (source.lastReadAt?.getTime() ?? 0) < (source.lastFailureCode ? RETRY_MS : HOURLY_MS)) return;
    await this.read(source).catch(error => this.logger.warn(`RingCentral read failed: ${this.codeOf(error)}`));
  }

  /**
   * Rows unread for 30 days, but never a leaver's user that was still on: a read's rows are stamped with its start, so they turn 30 days
   * old before the account's last good read does. A copy that has ended keeps only those (no name, no extension), and each one
   * goes at the next tick once IT answers for it, or the person is back or deleted.
   */
  private async dropOld(source: RcSource, now: Date) {
    if (!source.checksOn || !source.lastGoodReadAt) {
      const left = 't.name IS NULL AND t.extension IS NULL', [{ any }] = await this.db.query(`SELECT EXISTS(SELECT 1 FROM rc_directory_users t WHERE ${accountIs(source.id)} AND ${left}) AS any`) as { any: boolean }[];
      if (any) {
        const still = await this.stillOn(source.id);
        await this.db.transaction(async em => {
          // Nothing when a good read or a change of the connection came first.
          if (!(await em.query(`SELECT 1 FROM rc_connections WHERE ${rowOf(source)} AND (NOT "checksOn" OR "lastGoodReadAt" IS NULL) FOR UPDATE`)).length) return;
          const [gone] = await em.query(`DELETE FROM rc_directory_users t WHERE ${accountIs(source.id)} AND ${left} AND id <> ALL($1::text[]) RETURNING id`, [still]) as [{ id: string }[], number];
          await em.query(`DELETE FROM rc_numbers WHERE ${accountIs(source.id)} AND "userId" = ANY($1::text[])`, [gone.map(user => user.id)]);
        });
      }
    }
    const old = `${accountIs(source.id)} AND "readAt" < $1::timestamptz - make_interval(days => $2)`;
    const [{ any }] = await this.db.query(`SELECT EXISTS(SELECT 1 FROM rc_directory_users WHERE ${old}) OR EXISTS(SELECT 1 FROM rc_numbers WHERE ${old}) AS any`, [now, COPY_DAYS]) as { any: boolean }[];
    if (!any) return;
    const kept = await this.stillOn(source.id);
    await this.db.transaction(async em => {
      await em.query(`SELECT 1 FROM rc_connections WHERE ${rowOf(source)} FOR UPDATE`);
      await em.query(`DELETE FROM rc_directory_users WHERE ${old} AND id <> ALL($3::text[])`, [now, COPY_DAYS, kept]);
      await em.query(`DELETE FROM rc_numbers WHERE ${old} AND ("userId" IS NULL OR "userId" <> ALL($3::text[]))`, [now, COPY_DAYS, kept]);
    });
  }

  private keyOf(source: RcSource) { return `${source.id}:${source.version}`; }
  /** One full read of an account, one API instance at a time (its readingUntil lease); false when another instance has it, its checks went off or its connection changed. System health shows it from the connection's own read times. */
  async read(source: RcSource): Promise<boolean> {
    const key = this.keyOf(source), under = this.reading.get(key);
    if (under) return under;
    const work = (async () => {
      const until = new Date(Date.now() + READ_LEASE_MS), where = rowOf(source);
      // The row is looked at again here, before any token kept from an earlier read is used.
      const [claimed] = await this.db.query(`UPDATE rc_connections SET "readingUntil" = $1 WHERE ${where} AND ${READING} AND ("readingUntil" IS NULL OR "readingUntil" < now()) RETURNING id`, [until]) as [unknown[], number];
      if (!claimed.length) return false;
      try { return await this.readAll(source); }
      finally { await this.db.query(`UPDATE rc_connections SET "readingUntil" = NULL WHERE ${where} AND "readingUntil" = $1`, [until]).catch(() => undefined); }
    })();
    this.reading.set(key, work);
    try { return await work; } finally { this.reading.delete(key); }
  }
  /** Set by Compared with RingCentral: runs after each good full read of an account is saved. */
  afterRead: (source: RcSource) => Promise<unknown> = () => Promise.resolve();
  /** Set by Compared with RingCentral (section 99): an account's stored users that are a leaver's and still on. */
  stillOn: (id: string) => Promise<string[]> = () => Promise.resolve([]);
  private async readAll(source: RcSource): Promise<boolean> {
    // Rows are stamped with when the listing started, so a person a checklist read after that keeps the newer read.
    const at = await this.clock(), started = Date.now();
    try {
      if (!source.account) throw new RcError('KEY_UNREADABLE');
      const users = await source.account.listUsers();
      const numbers = await source.account.listNumbers(users);
      const saved = await this.db.transaction(async em => {
        if (!await this.lockCopy(em, source)) return false;
        await em.query(`DELETE FROM rc_directory_users WHERE ${accountIs(source.id)} AND "readAt" <= $1`, [at]);
        await em.query(`DELETE FROM rc_numbers WHERE ${accountIs(source.id)} AND "readAt" <= $1`, [at]);
        await this.saveUsers(em, source, users, at);
        await this.saveNumbers(em, source, numbers, at);
        await em.query(`UPDATE rc_connections SET "lastReadAt" = now(), "lastGoodReadAt" = now(), "lastFailureCode" = NULL, "lastReadUsers" = $1, "lastReadNumbers" = $2, "lastReadMs" = $3, "copyAccountId" = "accountId" WHERE ${rowOf(source)}`,
          [users.length, numbers.length, Date.now() - started]);
        return true;
      });
      if (saved) await this.afterRead(source);
      return saved;
    } catch (error) { await this.failed(source, error, true).catch(() => undefined); throw error; }
  }
  /**
   * Takes the connection's row, as every write of an account's copy does first; false when nothing read may be saved any more: the
   * checks were turned off meanwhile, or the connection was removed, replaced, refused or sent back to Not tested. Never waits on another account's.
   */
  private async lockCopy(em: EntityManager, source: RcSource) {
    return (await em.query(`SELECT 1 FROM rc_connections WHERE ${rowOf(source)} AND ${READING} FOR UPDATE`)).length > 0;
  }
  private saveUsers(em: EntityManager, { id }: RcSource, users: RcUser[], at: Date) {
    return em.query(`INSERT INTO rc_directory_users (id, extension, name, email, status, type, "readAt", "connectionId") SELECT x.id, x.extension, x.name, x.email, x.status, x.type, $2::timestamptz, $3::uuid
      FROM jsonb_to_recordset($1::jsonb) AS x(id text, extension text, name text, email text, status text, type text) ON CONFLICT DO NOTHING`, [JSON.stringify(users), at, id]);
  }
  /** Numbers of a user whose own row is newer stay as that newer read has them. */
  private saveNumbers(em: EntityManager, { id }: RcSource, numbers: RcNumber[], at: Date) {
    return em.query(`INSERT INTO rc_numbers ("numberKey", "usageType", "userId", "readAt", "connectionId") SELECT x."numberKey", x."usageType", x."userId", $2::timestamptz, $3::uuid
      FROM jsonb_to_recordset($1::jsonb) AS x("numberKey" text, "usageType" text, "userId" text)
      WHERE NOT EXISTS (SELECT 1 FROM rc_directory_users u WHERE u.${accountIs(id)} AND u.id = x."userId" AND u."readAt" > $2) ON CONFLICT DO NOTHING`, [JSON.stringify(numbers), at, id]);
  }
  /** Keeps the safe code. A refused credential pauses the account's checks until a test passes; the last read stays meanwhile. */
  private async failed(source: RcSource, error: unknown, fullRead: boolean) {
    const code = this.codeOf(error).slice(0, 40), refused = REFUSED_CODES.includes(code);
    if (!fullRead && !refused) return;
    await this.db.query(`UPDATE rc_connections SET "lastFailureCode" = $1${fullRead ? ', "lastReadAt" = now()' : ''}${refused ? ', "refusedAt" = coalesce("refusedAt", now()), "refusedCode" = $1' : ''} WHERE ${rowOf(source)}`, [code]);
  }

  /** An account's stored user for a target: the recorded number's, or (with no number recorded) the one with the company email. */
  private async stored(id: string, target: Target): Promise<Found> {
    const mine = accountIs(id);
    const [user] = await this.db.query(target.numberKey
      ? `SELECT u.id, u.extension, u.status, u.email, u."readAt" FROM rc_numbers n JOIN rc_directory_users u ON u.${mine} AND u.id = n."userId" WHERE n.${mine} AND n."numberKey" = $1`
      : `SELECT id, extension, status, email, "readAt" FROM rc_directory_users WHERE ${mine} AND email = $1 ORDER BY status = 'Enabled' DESC, id LIMIT 1`, [target.numberKey ?? target.email]);
    return user ? { user: { id: user.id, extension: user.extension, status: user.status, email: user.email }, readAt: user.readAt } : { user: null, readAt: null };
  }
  /**
   * One person in one account: the stored read when it is under 5 minutes old, else RingCentral asked again, waiting at most 6 seconds. A
   * number the person's own user doesn't have is said to be missing only from a good full read under 5 minutes old (a minute,
   * for Check now) that started after the step was last saved, read now when there is none: RingCentral can't be asked for one number, and an old read proves nothing.
   */
  private async person(source: Readable, target: Target, force: boolean, since: Date | null): Promise<Found & { reachable: boolean; waiting: boolean; refused: string | null }> {
    const last = await this.stored(source.id, target);
    // since: IT just saved the step, usually right after changing RingCentral, so only a read from after that counts.
    const after = (time: Date) => !since || time.getTime() >= since.getTime();
    const started = (state: RcReadState) => state.lastGoodReadAt && new Date(state.lastGoodReadAt.getTime() - (state.lastReadMs ?? 0));
    if (!last.user) last.readAt = started(source);
    if (!force && last.readAt && after(last.readAt) && Date.now() - last.readAt.getTime() < FRESH_MS) return { ...last, reachable: true, waiting: false, refused: null };
    const ask = (async (): Promise<Found> => {
      const at = await this.clock();
      const live = await source.account.person({ userId: last.user?.id ?? null, email: target.email });
      // Changed, removed or turned off meanwhile: nothing was kept, so nothing is said to be missing.
      if (!await this.savePerson(source, last.user?.id ?? null, live, at)) throw new RcError('CHANGED');
      let found = await this.stored(source.id, target);
      if (!found.user && target.numberKey) {
        const now = await this.accounts.again(source), gap = force ? FORCE_GAP_MS : FRESH_MS;
        if (!now) throw new RcError('CHANGED');
        const recent = (time: Date | null) => !!time && Date.now() - time.getTime() < gap, good = started(now);
        if (!recent(good) || !after(good!)) {
          // One that just failed isn't tried again at once, and another instance's isn't here yet: nothing is said to be missing.
          if ((now.lastFailureCode && recent(now.lastReadAt)) || !await this.read(now)) throw new RcError('BUSY');
          found = await this.stored(source.id, target);
        }
      }
      return { user: found.user, readAt: found.user ? found.readAt : at };
    })();
    let timer: NodeJS.Timeout | undefined;
    const late = new Promise<never>((_, reject) => { timer = setTimeout(() => reject(new RcError('TIMEOUT')), PERSON_BUDGET_MS); });
    ask.catch(() => undefined);
    try { return { ...await Promise.race([ask, late]).finally(() => clearTimeout(timer)), reachable: true, waiting: false, refused: null }; }
    catch (error) {
      const code = this.codeOf(error);
      this.logger.warn(`RingCentral person read failed: ${code}`);
      await this.failed(source, error, false).catch(() => undefined);
      return { ...last, reachable: false, waiting: code.endsWith('_429'), refused: REFUSED_CODES.includes(code) ? code : null };
    }
  }
  /** False when the account changed meanwhile: then nothing is kept. */
  private savePerson(source: RcSource, storedId: string | null, live: { user: RcUser; numbers: RcNumber[] } | null, at: Date): Promise<boolean> {
    const mine = accountIs(source.id);
    return this.db.transaction(async em => {
      if (!await this.lockCopy(em, source)) return false;
      const ids = [...new Set([storedId, live?.user.id].filter((id): id is string => !!id))];
      // A full read that started later already has newer rows for them: those stay.
      if (ids.length && (await em.query(`SELECT 1 FROM rc_directory_users WHERE ${mine} AND id = ANY($1::varchar[]) AND "readAt" > $2`, [ids, at])).length) return true;
      await em.query(`DELETE FROM rc_directory_users WHERE ${mine} AND id = ANY($1::varchar[])`, [ids]);
      await em.query(`DELETE FROM rc_numbers WHERE ${mine} AND ("userId" = ANY($1::varchar[]) OR "numberKey" = ANY($2::varchar[]))`, [ids, live?.numbers.map(number => number.numberKey) ?? []]);
      if (!live) return true;
      await this.saveUsers(em, source, [live.user], at); await this.saveNumbers(em, source, live.numbers, at);
      // Whose account these rows are of, also before the first full read: a test that finds another account empties them.
      await em.query(`UPDATE rc_connections SET "copyAccountId" = "accountId" WHERE ${rowOf(source)}`);
      return true;
    });
  }

  /**
   * Whose RingCentral account a checklist's number is in (section 89): the one whose last read has it; else the MC their open account
   * at another company names; else the MC whose Google domain their company email is at; else the one MC whose last read
   * has that email (mcWithEmail: only MCs have RingCentral, so also one at the main company's domain). Otherwise nobody knows: checked by hand.
   */
  private async placeOf(checklist: Checklist, sources: RcSource[]): Promise<{ source: RcSource } | { mcName: string | null }> {
    const { numberKey, email, memberId } = checklist;
    // An account whose checks are off keeps only leavers' users that were still on (section 99): it says nothing here.
    const read = sources.filter(source => source.checksOn);
    const mc = expectedMc(memberId ? (await openMcAccounts(this.db, memberId)).get(memberId) ?? [] : [], await mcDomains(this.db), { numberKey, email });
    if (numberKey) {
      const holding = new Set((await this.db.query(`SELECT "connectionId" AS id FROM rc_numbers WHERE "numberKey" = $1 AND "userId" IS NOT NULL`, [numberKey]) as { id: string }[]).map(row => row.id));
      // A number moving between two accounts is in both reads for a while: one that can be read now, then the one expected to have it.
      const [first] = read.filter(source => holding.has(source.id)).map(source => ({ source, rank: (pausedReason(source) ? 2 : 0) + (mc && source.mcId === mc.id ? 0 : 1) })).sort((a, b) => a.rank - b.rank);
      if (first) return first;
    }
    if (mc) { const source = sources.find(one => one.mcId === mc.id); return source ? { source } : { mcName: mc.name }; }
    const emailIn = new Set((await this.db.query(`SELECT DISTINCT "connectionId" AS id FROM rc_directory_users WHERE email = $1`, [email]) as { id: string }[]).map(row => row.id));
    const theirs = mcWithEmail(read.filter(source => emailIn.has(source.id)));
    return theirs ? { source: theirs } : { mcName: null };
  }
  /** What RingCentral says under one checklist's RingCentral step (IT, administrators and the GM); force is Check now. */
  async forChecklist(user: User, kind: string, id: string, force = false) {
    if (!CHECK_READERS.includes(user.role) || (kind !== 'setup' && kind !== 'removal' && kind !== 'leave')) throw new NotFoundException();
    const checklist = await this.checklist(kind, id);
    if (!checklist) throw new NotFoundException();
    const sources = await this.accounts.connections();
    const base = { on: sources.some(source => source.checksOn), refused: false, byHand: false, why: null as RcByHand | null, mcName: null as string | null, refusedAt: null as Date | null, refusedCode: null as string | null,
      reachable: true, waiting: false, checkedAt: null as Date | null, number: checklist.number, lines: {} as Record<string, RcLine> };
    // Nothing to look for: every account's checks are off, there is no RingCentral step, or neither a number nor an email is recorded.
    if (!base.on || !checklist.status || (!checklist.numberKey && !checklist.email)) return base;
    if (force && await countAttempt(this.db, `rc-check:${user.id}`, CHECK_WINDOW_SECONDS) > CHECKS) throw new HttpException('Too many checks. Try again in a few minutes.', 429);
    const place = await this.placeOf(checklist, sources);
    if (!('source' in place)) return { ...base, byHand: true, mcName: place.mcName, why: place.mcName ? 'NOT_CONNECTED' as const : 'NO_ACCOUNT' as const };
    const { source } = place, paused = pausedReason(source), named = { ...base, mcName: source.mcName };
    // An older web reads refused only beside on: false.
    if (paused || !source.account) return { ...named, byHand: true, why: paused ?? 'UNREADABLE' as const, refused: paused === 'REFUSED', ...(paused === 'REFUSED' ? { refusedAt: source.refusedAt, refusedCode: source.refusedCode } : {}) };
    // Staging reads only the account's own test users.
    if (!source.account.mayRead(checklist.email)) return { ...named, byHand: true, why: 'NOT_LISTED' as const };
    const readable: Readable = { ...source, account: source.account };
    const found = await this.person(readable, checklist, force, checklist.since);
    if (found.refused) return { ...named, byHand: true, why: 'REFUSED' as const, refused: true, refusedAt: new Date(), refusedCode: found.refused };
    const answer = { ...named, reachable: found.reachable, waiting: found.waiting, checkedAt: found.readAt };
    // Couldn't be reached and not in the last read: nothing was checked, so nothing is said to be missing.
    if (!found.reachable && !found.user) return answer;
    const fill = await this.fill(user, readable, checklist, found);
    return { ...answer, lines: { RINGCENTRAL: { ...rcLine(checklist, found.user), ...(fill ? { fill } : {}) } } };
  }
  /** Use these (option C): an open setup with no number recorded, whose company email has a RingCentral user that is on, in the setup's own account. */
  private async fill(user: User, source: RcSource, checklist: Checklist, found: Found): Promise<RcFill | undefined> {
    if (checklist.kind !== 'setup' || !checklist.open || checklist.numberKey || !found.user || !['ENABLED', 'NOT_ACTIVATED'].includes(rcStatus(found.user.status)) || user.role === Role.GENERAL_MANAGER || user.emergency) return undefined;
    const keys = (await this.db.query(`SELECT "numberKey" FROM rc_numbers WHERE ${accountIs(source.id)} AND "userId" = $1 AND "usageType" = 'DirectNumber' ORDER BY "numberKey"`, [found.user.id]) as { numberKey: string }[]).map(row => numberOf(row.numberKey));
    return keys.length ? { number: keys[0], extension: found.user.extension, others: keys.slice(1) } : undefined;
  }
  /** Read now, for one account: a full read, unless one ran within the last minute; why, when it couldn't. */
  async readNow(source: RcSource): Promise<{ read: boolean; recent?: boolean; reading?: boolean; failureCode?: string }> {
    if (pausedReason(source)) throw new BadRequestException('Nothing was read: these checks were turned off or paused.');
    if (source.lastReadAt && Date.now() - source.lastReadAt.getTime() < FORCE_GAP_MS) return source.lastFailureCode ? { read: false, failureCode: source.lastFailureCode } : { read: false, recent: true };
    try { return await this.read(source) ? { read: true } : { read: false, reading: true }; }
    catch (error) { return { read: false, failureCode: this.codeOf(error) }; }
  }

  private async checklist(kind: 'setup' | 'removal' | 'leave', id: string): Promise<Checklist | null> {
    const step = async (table: string) => {
      const [task] = await this.db.query(`SELECT status, "updatedAt" FROM ${table} WHERE "requestId" = $1 AND key = 'RINGCENTRAL'`, [id]) as { status: string; updatedAt: Date }[];
      return { status: task?.status, since: task?.updatedAt ?? null };
    };
    const make = (memberId: string | null, number: string | null | undefined, extension: string | null | undefined, email: string | null | undefined) =>
      ({ kind, memberId, number: number ?? null, numberKey: phoneKey(number), extension: extension ?? null, email: email?.trim().toLowerCase() || null, keptFor: null, companyLine: false });
    if (kind === 'setup') {
      const [row] = await this.db.query(`SELECT coalesce("memberId", (SELECT d.id FROM dispatch_members d WHERE d."applicationId" = r."applicationId" LIMIT 1)) AS "memberId", "assignedRingCentralPhoneNumber" AS number, "ringCentralExtension" AS extension, "companyEmail" AS email, "updatedAt", "completedAt" IS NULL AND "cancelledAt" IS NULL AS open FROM it_onboarding_requests r WHERE id = $1`, [id]);
      if (!row) return null;
      const saved = await step('it_onboarding_tasks');
      // The number and extension are saved on the request, with or without the step.
      return { ...make(row.memberId, row.number, row.extension, row.email), ...saved, since: saved.since && saved.since > row.updatedAt ? saved.since : row.updatedAt, open: row.open, expected: 'ENABLED' };
    }
    if (kind === 'removal') {
      const [row] = await this.db.query(`SELECT "memberId", profile, "completedAt" IS NULL AND "cancelledAt" IS NULL AND "reversedAt" IS NULL AS open FROM it_removal_requests WHERE id = $1`, [id]);
      if (!row) return null;
      const profile = row.profile as RemovalProfile, target = make(row.memberId, profile.ringCentralNumber, profile.ringCentralExtension, profile.companyEmail);
      // The number stays on for whoever it was handed over to (section 40), or for someone working here who holds it now.
      const [holder] = target.number ? await accountOwners(this.db, 'RINGCENTRAL', target.number, row.memberId) : [];
      const kept = numberHandedOver(profile, profile.ringCentralNumber) || !!holder;
      // A number IT recorded as the company's own, no person's, may well stay on: said, never judged. One recorded before they left doesn't count, nor while this removal is open: IT finishes the number here first, as the register says.
      const companyLine = !row.open && !kept && !!target.numberKey && await mailboxAnswers(this.db, 'NUMBER', target.numberKey, row.memberId);
      return { ...target, companyLine, ...await step('it_removal_tasks'), open: row.open, expected: companyLine ? null : kept ? 'ENABLED' : 'DISABLED', keptFor: kept ? holder?.name ?? profile.shared?.handOverTo ?? null : null };
    }
    const [row] = await this.db.query(`SELECT "memberId", kind, profile, "completedAt" IS NULL AND "cancelledAt" IS NULL AS open FROM it_leave_requests WHERE id = $1`, [id]);
    if (!row) return null;
    const profile = row.profile as LeaveProfile;
    // Leave keeps the user (forwarding is by hand and never read), so it is information only; coming back expects it enabled.
    return { ...make(row.memberId, profile.ringCentralNumber, null, profile.companyEmail), ...await step('it_leave_tasks'), open: row.open, expected: row.kind === 'RESTORE' ? 'ENABLED' : null };
  }
}
