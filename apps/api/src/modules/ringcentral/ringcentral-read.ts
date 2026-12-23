import { BadRequestException, HttpException, Injectable, Logger, NotFoundException, type BeforeApplicationShutdown, type OnApplicationBootstrap } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { DataSource, type EntityManager } from 'typeorm';
import { accountOwners } from '../dispatch/shared-accounts';
import { CHECK_READERS } from '../google/google.service';
import { JOB_RULES, readingHours, trackJob, unfinishedJobRun } from '../health/job-runs';
import { mailboxAnswers } from '../it/accounts-register';
import { handedOver, type LeaveProfile, type RemovalProfile } from '../it/it.entity';
import { stepVerdict, type StepVerdict } from '../it/step-verdict';
import { phoneKey } from '../onboarding/already-here';
import { countAttempt } from '../onboarding/rate-limit';
import { Role, type User } from '../users/user.entity';
import { RcError, REFUSED_CODES, RingCentralClient, type RcNumber, type RcUser } from './ringcentral.client';
import { COPY_DAYS, emptyCopy, MAIN_ACCOUNT, RingCentralService, type RcRow } from './ringcentral.service';

/** The advisory lock every write of the copy runs under (Google's read has its own, 42002045). */
const READ_LOCK = 42002085;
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
interface Target { numberKey: string | null; email: string | null }
interface Checklist extends Target { kind: 'setup' | 'removal' | 'leave'; number: string | null; extension: string | null; status: string | undefined; /** When the step (or a setup's record) was last saved: a read from before it proves nothing about it. */ since: Date | null; open: boolean; expected: RcLineState | null; keptFor: string | null; companyLine: boolean }
interface Found { user: { id: string; extension: string | null; status: string; email?: string | null } | null; readAt: Date | null }

/** A kept number as it is recorded and dialled: a US number's ten digits, any other with its plus. */
export const numberOf = (key: string) => key.length === 10 ? key : `+${key}`;
/** The company's own domain (the Google checks' setting) tells its people from other MCs', who have their own RingCentral. */
export const otherCompany = (email: string | null, domain: string | undefined) => !!email && !(domain && email.endsWith(`@${domain.toLowerCase()}`));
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

/**
 * Section 85, slice 2: the read of the main company's RingCentral account, and what it says under the RingCentral step of
 * IT's checklists. Never completes or reopens a step, never changes a record or RingCentral. Only the latest read is kept.
 */
@Injectable()
export class RingCentralReadService implements OnApplicationBootstrap, BeforeApplicationShutdown {
  private readonly logger = new Logger('RingCentralRead');
  private timer: NodeJS.Timeout | null = null;
  private reading: Promise<boolean> | null = null;

  constructor(private readonly db: DataSource, private readonly client: RingCentralClient, private readonly service: RingCentralService,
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
  /** The checks are switched on and RingCentral is connected (not refusing the credential). */
  private isOn(row: RcRow) { return row.checksOn && this.service.stateOf(row) === 'CONNECTED'; }

  /** Every 5 minutes: clears what is past its time, then the hourly read in business hours (15 minutes after a failed one). */
  async tick(now = new Date()) {
    // The credential removed, or the checks off (turned off by an older API during a deploy too): the copy goes. Otherwise a
    // row unread for 30 days goes (a good read replaces every row).
    if (!this.client.configured || !(await this.service.row()).checksOn) { await this.db.transaction(em => emptyCopy(em)); return; }
    const row = await this.service.row();
    // 30 days without a good read: everything goes, IT's marks too.
    if (row.lastGoodReadAt && now.getTime() - row.lastGoodReadAt.getTime() > COPY_DAYS * 86_400_000) { await this.db.transaction(em => emptyCopy(em)); return; }
    for (const table of ['rc_directory_users', 'rc_numbers']) await this.db.query(`DELETE FROM ${table} WHERE ${MAIN_ACCOUNT} AND "readAt" < $1::timestamptz - make_interval(days => $2)`, [now, COPY_DAYS]);
    if (!readingHours(now) || !this.isOn(row) || this.reading) return;
    if (now.getTime() - (row.lastReadAt?.getTime() ?? 0) < (row.lastFailureCode ? RETRY_MS : HOURLY_MS)) return;
    await this.trackedRead().catch(error => this.logger.warn(`RingCentral read failed: ${this.codeOf(error)}`));
  }

  /** A full read as System health shows it (RC_READ), whether the timer or a checklist asked for it. */
  private trackedRead() { return trackJob(this.db, 'RC_READ', () => this.read(), { skipped: done => !done }); }
  /** One full read, one API instance at a time (the readingUntil lease); false when another instance has it or the checks went off. */
  async read(): Promise<boolean> {
    if (this.reading) return this.reading;
    this.reading = (async () => {
      const until = new Date(Date.now() + READ_LEASE_MS);
      const [claimed] = await this.db.query(`UPDATE rc_settings SET "readingUntil" = $1 WHERE id = 1 AND "checksOn" AND ("readingUntil" IS NULL OR "readingUntil" < now()) RETURNING id`, [until]) as [unknown[], number];
      if (!claimed.length) { unfinishedJobRun(); return false; }
      try { return await this.readAll(); }
      finally { await this.db.query(`UPDATE rc_settings SET "readingUntil" = NULL WHERE id = 1 AND "readingUntil" = $1`, [until]).catch(() => undefined); }
    })();
    try { return await this.reading; } finally { this.reading = null; }
  }
  /** Set by Compared with RingCentral: runs after each good full read is saved. */
  afterRead: () => Promise<unknown> = () => Promise.resolve();
  private async readAll(): Promise<boolean> {
    // Rows are stamped with when the listing started, so a person a checklist read after that keeps the newer read.
    const at = new Date();
    try {
      const users = await this.client.listUsers();
      const numbers = await this.client.listNumbers(users);
      const saved = await this.db.transaction(async em => {
        if (!await this.lockCopy(em)) return false;
        await em.query(`DELETE FROM rc_directory_users WHERE ${MAIN_ACCOUNT} AND "readAt" <= $1`, [at]);
        await em.query(`DELETE FROM rc_numbers WHERE ${MAIN_ACCOUNT} AND "readAt" <= $1`, [at]);
        await this.saveUsers(em, users, at);
        await this.saveNumbers(em, numbers, at);
        await em.query(`UPDATE rc_settings SET "lastReadAt" = now(), "lastGoodReadAt" = now(), "lastFailureCode" = NULL, "lastReadUsers" = $1, "lastReadNumbers" = $2, "lastReadMs" = $3 WHERE id = 1`,
          [users.length, numbers.length, Date.now() - at.getTime()]);
        return true;
      });
      if (saved) await this.afterRead();
      return saved;
    } catch (error) { await this.failed(error, true).catch(() => undefined); throw error; }
  }
  /** Takes the copy's lock; false when the checks were turned off meanwhile (then nothing read is saved). */
  private async lockCopy(em: EntityManager) {
    await em.query(`SELECT pg_advisory_xact_lock($1)`, [READ_LOCK]);
    const [row] = await em.query(`SELECT "checksOn" FROM rc_settings WHERE id = 1 FOR UPDATE`);
    return !!row?.checksOn;
  }
  private saveUsers(em: EntityManager, users: RcUser[], at: Date) {
    return em.query(`INSERT INTO rc_directory_users (id, extension, name, email, status, type, "readAt") SELECT x.id, x.extension, x.name, x.email, x.status, x.type, $2::timestamptz
      FROM jsonb_to_recordset($1::jsonb) AS x(id text, extension text, name text, email text, status text, type text) ON CONFLICT DO NOTHING`, [JSON.stringify(users), at]);
  }
  /** Numbers of a user whose own row is newer stay as that newer read has them. */
  private saveNumbers(em: EntityManager, numbers: RcNumber[], at: Date) {
    return em.query(`INSERT INTO rc_numbers ("numberKey", "usageType", "userId", "readAt") SELECT x."numberKey", x."usageType", x."userId", $2::timestamptz
      FROM jsonb_to_recordset($1::jsonb) AS x("numberKey" text, "usageType" text, "userId" text)
      WHERE NOT EXISTS (SELECT 1 FROM rc_directory_users u WHERE u.${MAIN_ACCOUNT} AND u.id = x."userId" AND u."readAt" > $2) ON CONFLICT DO NOTHING`, [JSON.stringify(numbers), at]);
  }
  /** Keeps the safe code. A refused credential pauses the checks until a test passes; the last read stays meanwhile. */
  private async failed(error: unknown, fullRead: boolean) {
    const code = this.codeOf(error).slice(0, 40), refused = REFUSED_CODES.includes(code);
    if (!fullRead && !refused) return;
    await this.db.query(`UPDATE rc_settings SET "lastFailureCode" = $1${fullRead ? ', "lastReadAt" = now()' : ''}${refused ? ', "refusedAt" = coalesce("refusedAt", now()), "refusedCode" = $1' : ''} WHERE id = 1`, [code]);
  }

  /** The stored user for a target: the recorded number's, or (with no number recorded) the one with the company email. */
  private async stored(target: Target): Promise<Found> {
    const [user] = await this.db.query(target.numberKey
      ? `SELECT u.id, u.extension, u.status, u.email, u."readAt" FROM rc_numbers n JOIN rc_directory_users u ON u.${MAIN_ACCOUNT} AND u.id = n."userId" WHERE n.${MAIN_ACCOUNT} AND n."numberKey" = $1`
      : `SELECT id, extension, status, email, "readAt" FROM rc_directory_users WHERE ${MAIN_ACCOUNT} AND email = $1 ORDER BY status = 'Enabled' DESC, id LIMIT 1`, [target.numberKey ?? target.email]);
    return user ? { user: { id: user.id, extension: user.extension, status: user.status, email: user.email }, readAt: user.readAt } : { user: null, readAt: null };
  }
  /**
   * One person: the stored read when it is under 5 minutes old, else RingCentral asked again, waiting at most 6 seconds. A
   * number the person's own user doesn't have is said to be missing only from a good full read under 5 minutes old (a minute,
   * for Check now) that started after the step was last saved, read now when there is none: RingCentral can't be asked for one number, and an old read proves nothing.
   */
  private async person(target: Target, force: boolean, since: Date | null): Promise<Found & { reachable: boolean; waiting: boolean; refused: boolean }> {
    const last = await this.stored(target);
    const row = await this.service.row();
    // since: IT just saved the step, usually right after changing RingCentral, so only a read from after that counts.
    const after = (time: Date) => !since || time.getTime() > since.getTime();
    const started = (state: RcRow) => state.lastGoodReadAt && new Date(state.lastGoodReadAt.getTime() - (state.lastReadMs ?? 0));
    if (!last.user) last.readAt = started(row);
    if (!force && last.readAt && after(last.readAt) && Date.now() - last.readAt.getTime() < FRESH_MS) return { ...last, reachable: true, waiting: false, refused: false };
    const ask = (async (): Promise<Found> => {
      const at = new Date();
      const live = await this.client.person({ userId: last.user?.id ?? null, email: target.email });
      await this.savePerson(last.user?.id ?? null, live, at);
      let found = await this.stored(target);
      if (!found.user && target.numberKey) {
        const now = await this.service.row(), gap = force ? FORCE_GAP_MS : FRESH_MS;
        const recent = (time: Date | null) => !!time && Date.now() - time.getTime() < gap, good = started(now);
        if (!recent(good) || !after(good!)) {
          // One that just failed isn't tried again at once, and another instance's isn't here yet: nothing is said to be missing.
          if ((now.lastFailureCode && recent(now.lastReadAt)) || !await this.trackedRead()) throw new RcError('BUSY');
          found = await this.stored(target);
        }
      }
      return { user: found.user, readAt: found.user ? found.readAt : at };
    })();
    let timer: NodeJS.Timeout | undefined;
    const late = new Promise<never>((_, reject) => { timer = setTimeout(() => reject(new RcError('TIMEOUT')), PERSON_BUDGET_MS); });
    ask.catch(() => undefined);
    try { return { ...await Promise.race([ask, late]).finally(() => clearTimeout(timer)), reachable: true, waiting: false, refused: false }; }
    catch (error) {
      const code = this.codeOf(error);
      this.logger.warn(`RingCentral person read failed: ${code}`);
      await this.failed(error, false).catch(() => undefined);
      return { ...last, reachable: false, waiting: code.endsWith('_429'), refused: REFUSED_CODES.includes(code) };
    }
  }
  private savePerson(storedId: string | null, live: { user: RcUser; numbers: RcNumber[] } | null, at: Date) {
    return this.db.transaction(async em => {
      if (!await this.lockCopy(em)) return;
      const ids = [...new Set([storedId, live?.user.id].filter((id): id is string => !!id))];
      // A full read that started later already has newer rows for them: those stay.
      if (ids.length && (await em.query(`SELECT 1 FROM rc_directory_users WHERE ${MAIN_ACCOUNT} AND id = ANY($1::varchar[]) AND "readAt" > $2`, [ids, at])).length) return;
      await em.query(`DELETE FROM rc_directory_users WHERE ${MAIN_ACCOUNT} AND id = ANY($1::varchar[])`, [ids]);
      await em.query(`DELETE FROM rc_numbers WHERE ${MAIN_ACCOUNT} AND ("userId" = ANY($1::varchar[]) OR "numberKey" = ANY($2::varchar[]))`, [ids, live?.numbers.map(number => number.numberKey) ?? []]);
      if (live) { await this.saveUsers(em, [live.user], at); await this.saveNumbers(em, live.numbers, at); }
    });
  }

  /** What RingCentral says under one checklist's RingCentral step (IT, administrators and the GM); force is Check now. */
  async forChecklist(user: User, kind: string, id: string, force = false) {
    if (!CHECK_READERS.includes(user.role) || (kind !== 'setup' && kind !== 'removal' && kind !== 'leave')) throw new NotFoundException();
    const checklist = await this.checklist(kind, id);
    if (!checklist) throw new NotFoundException();
    const base = { on: this.isOn(await this.service.row()), refused: false, byHand: false, reachable: true, waiting: false, checkedAt: null as Date | null, number: checklist.number, lines: {} as Record<string, RcLine> };
    // Nothing to look for: the checks are off, there is no RingCentral step, or neither a number nor an email is recorded.
    if (!base.on || !checklist.status || (!checklist.numberKey && !checklist.email)) return base;
    if (force && await countAttempt(this.db, `rc-check:${user.id}`, CHECK_WINDOW_SECONDS) > CHECKS) throw new HttpException('Too many checks. Try again in a few minutes.', 429);
    // Only the main company's account is connected. Someone with an email at another domain is checked only when the last read
    // has their number, and is otherwise by hand, never "missing". Staging reads only its test users.
    if (!this.client.mayRead(checklist.email) || (otherCompany(checklist.email, this.config.get<string>('GOOGLE_WORKSPACE_DOMAIN')) && !(await this.stored(checklist)).user)) return { ...base, byHand: true };
    const found = await this.person(checklist, force, checklist.since);
    if (found.refused) return { ...base, on: false, refused: true };
    const answer = { ...base, reachable: found.reachable, waiting: found.waiting, checkedAt: found.readAt };
    // Couldn't be reached and not in the last read: nothing was checked, so nothing is said to be missing.
    if (!found.reachable && !found.user) return answer;
    const fill = await this.fill(user, checklist, found);
    return { ...answer, lines: { RINGCENTRAL: { ...rcLine(checklist, found.user), ...(fill ? { fill } : {}) } } };
  }
  /** Use these (option C): an open setup with no number recorded, whose company email has a RingCentral user that is on. */
  private async fill(user: User, checklist: Checklist, found: Found): Promise<RcFill | undefined> {
    if (checklist.kind !== 'setup' || !checklist.open || checklist.numberKey || !found.user || !['ENABLED', 'NOT_ACTIVATED'].includes(rcStatus(found.user.status)) || user.role === Role.GENERAL_MANAGER || user.emergency) return undefined;
    const keys = (await this.db.query(`SELECT "numberKey" FROM rc_numbers WHERE ${MAIN_ACCOUNT} AND "userId" = $1 AND "usageType" = 'DirectNumber' ORDER BY "numberKey"`, [found.user.id]) as { numberKey: string }[]).map(row => numberOf(row.numberKey));
    return keys.length ? { number: keys[0], extension: found.user.extension, others: keys.slice(1) } : undefined;
  }
  /** Read RingCentral now (Compared with RingCentral): a full read, unless one ran within the last minute; why, when it couldn't. */
  async readNow(): Promise<{ read: boolean; recent?: boolean; reading?: boolean; failureCode?: string }> {
    const row = await this.service.row();
    if (!this.isOn(row)) throw new BadRequestException('The RingCentral checks are off, or RingCentral refused the workspace’s sign-in. An administrator fixes it in Settings › RingCentral.');
    if (row.lastReadAt && Date.now() - row.lastReadAt.getTime() < FORCE_GAP_MS) return row.lastFailureCode ? { read: false, failureCode: row.lastFailureCode } : { read: false, recent: true };
    try { return await this.trackedRead() ? { read: true } : { read: false, reading: true }; }
    catch (error) { return { read: false, failureCode: this.codeOf(error) }; }
  }

  private async checklist(kind: 'setup' | 'removal' | 'leave', id: string): Promise<Checklist | null> {
    const step = async (table: string) => {
      const [task] = await this.db.query(`SELECT status, "updatedAt" FROM ${table} WHERE "requestId" = $1 AND key = 'RINGCENTRAL'`, [id]) as { status: string; updatedAt: Date }[];
      return { status: task?.status, since: task?.updatedAt ?? null };
    };
    const make = (number: string | null | undefined, extension: string | null | undefined, email: string | null | undefined) =>
      ({ kind, number: number ?? null, numberKey: phoneKey(number), extension: extension ?? null, email: email?.trim().toLowerCase() || null, keptFor: null, companyLine: false });
    if (kind === 'setup') {
      const [row] = await this.db.query(`SELECT "assignedRingCentralPhoneNumber" AS number, "ringCentralExtension" AS extension, "companyEmail" AS email, "updatedAt", "completedAt" IS NULL AND "cancelledAt" IS NULL AS open FROM it_onboarding_requests WHERE id = $1`, [id]);
      if (!row) return null;
      const saved = await step('it_onboarding_tasks');
      // The number and extension are saved on the request, with or without the step.
      return { ...make(row.number, row.extension, row.email), ...saved, since: saved.since && saved.since > row.updatedAt ? saved.since : row.updatedAt, open: row.open, expected: 'ENABLED' };
    }
    if (kind === 'removal') {
      const [row] = await this.db.query(`SELECT "memberId", profile, "completedAt" IS NULL AND "cancelledAt" IS NULL AND "reversedAt" IS NULL AS open FROM it_removal_requests WHERE id = $1`, [id]);
      if (!row) return null;
      const profile = row.profile as RemovalProfile, target = make(profile.ringCentralNumber, profile.ringCentralExtension, profile.companyEmail);
      // The number stays on for whoever it was handed over to (section 40), or for someone working here who holds it now.
      const [holder] = target.number ? await accountOwners(this.db, 'RINGCENTRAL', target.number, row.memberId) : [];
      const kept = handedOver(profile, 'RINGCENTRAL') || !!holder;
      // A number IT recorded as the company's own, no person's, may well stay on: said, never judged. One recorded before they left doesn't count, nor while this removal is open: IT finishes the number here first, as the register says.
      const companyLine = !row.open && !kept && !!target.numberKey && await mailboxAnswers(this.db, 'NUMBER', target.numberKey, row.memberId);
      return { ...target, companyLine, ...await step('it_removal_tasks'), open: row.open, expected: companyLine ? null : kept ? 'ENABLED' : 'DISABLED', keptFor: kept ? holder?.name ?? profile.shared?.handOverTo ?? null : null };
    }
    const [row] = await this.db.query(`SELECT kind, profile, "completedAt" IS NULL AND "cancelledAt" IS NULL AS open FROM it_leave_requests WHERE id = $1`, [id]);
    if (!row) return null;
    const profile = row.profile as LeaveProfile;
    // Leave keeps the user (forwarding is by hand and never read), so it is information only; coming back expects it enabled.
    return { ...make(profile.ringCentralNumber, null, profile.companyEmail), ...await step('it_leave_tasks'), open: row.open, expected: row.kind === 'RESTORE' ? 'ENABLED' : null };
  }
}
