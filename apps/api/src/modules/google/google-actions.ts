import { BadRequestException, ConflictException, Injectable, Logger, NotFoundException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { IsIn, IsString, Matches, MaxLength, MinLength } from 'class-validator';
import { DataSource } from 'typeorm';
import { generatePassword } from '../auth/password';
import { handedOver, removalScheduled, type EmailAction, type RemovalProfile } from '../it/it.entity';
import { onboardingLimit } from '../onboarding/rate-limit';
import { usDay } from '../safety/screening-rules';
import { Role, type User } from '../users/user.entity';
import { GoogleClient, GoogleError, type DirectoryUser } from './google.client';

/**
 * Section 71 part 3, one-click actions on IT's checklists (approved Dec 11, 2026, with Google write access for the main
 * domain). Part A: Create in Google (a setup), Restore (someone coming back), Archive or Suspend (a removal, following the
 * manager's choice) and Sign out and set a new password (an email handed over to someone staying). Nothing runs by itself:
 * IT or an administrator presses a button and confirms. Each action reads Google first, so Try again never repeats a
 * change, does its parts in order and says which worked, and is written in the checklist's activity (GOOGLE_ACTION: the
 * action, the step, the result, a safe code and Google's request IDs; never a password). The page then records the step
 * through the usual task route, so the checklist's rules are unchanged. Temporary passwords are shown once and never
 * stored, logged or emailed. Delete, moving Drive files and the follow-ups are part B; the Dispatch group and forwarding
 * stay by hand.
 */
export const UNITS = { DISPATCH: '/Dispatch', SUPPORT: '/Support', LEAVERS: '/Leavers' } as const;
const ACTORS = [Role.IT_SPECIALIST, Role.SYSTEM_ADMIN];
const NAME = /^[\p{L}][\p{L}' .-]*$/u;
/** After a call that may have landed without an answer, Google is read again this many times, this far apart (a new user can take a moment to show). */
const READ_BACK_TRIES = 4;
const READ_BACK_GAP_MS = 2_000;
export class GoogleCreateDto {
  @IsString() @MinLength(1) @MaxLength(60) @Matches(NAME, { message: 'Use letters only in the first name.' }) givenName!: string;
  @IsString() @MinLength(1) @MaxLength(60) @Matches(NAME, { message: 'Use letters only in the last name.' }) familyName!: string;
}
export class GoogleCloseDto {
  @IsIn(['ARCHIVE', 'SUSPEND']) action!: 'ARCHIVE' | 'SUSPEND';
}
/** Section 71 part B, slice 2: Delete asks for the email typed, as the dialog does. */
export class GoogleDeleteDto {
  @IsString() @MaxLength(320) confirm!: string;
}
/** What a checklist's Google Workspace step offers now (computed for IT and administrators only). */
export interface GoogleOffers {
  create?: { email: string; givenName: string; familyName: string; unit: string };
  restore?: { email: string; unit: string };
  /** forward: the manager asked to forward new email, which stays by hand (the step is completed once it is set up). */
  close?: { email: string; action: 'ARCHIVE' | 'SUSPEND'; forward: boolean };
  reset?: { email: string };
  /** Section 71 part B, slice 2: Delete, when the manager chose it (their email and Drive files go with the account). */
  delete?: { email: string; manager: string | null };
  /**
   * Why a button that would be expected isn't offered: LICENSES (not confirmed), SCHEDULED (removal not due), DELETE (part B),
   * DELETED (an email to restore that Google no longer has: restored by hand from Recently deleted, never created again,
   * which would take the address from the deleted account and its mail and files), SHARED (Delete chosen for an email
   * others here still use: deleted by hand once they don't).
   */
  waiting?: 'LICENSES' | 'SCHEDULED' | 'DELETE' | 'DELETED' | 'SHARED';
}
type State = 'ACTIVE' | 'SUSPENDED' | 'ARCHIVED' | 'NOT_FOUND';
const stateOf = (user: Pick<DirectoryUser, 'suspended' | 'archived'> | null): State => !user ? 'NOT_FOUND' : user.archived ? 'ARCHIVED' : user.suspended ? 'SUSPENDED' : 'ACTIVE';
const codeOf = (error: unknown) => error instanceof GoogleError ? error.code : 'FAILED';
/** Google's reason word for a refusal (failedPrecondition…), kept with the code so the history says why. */
const reasonOf = (error: unknown) => error instanceof GoogleError ? error.reason : null;
const codeWords = (error: unknown) => `${codeOf(error)}${reasonOf(error) ? `, ${reasonOf(error)}` : ''}`;
/** The full read's advisory lock (google.service.ts READ_LOCK): a confirmed change written into the saved reading takes it too. */
const READ_LOCK = 42002045;
/** A failure that may have reached Google: no answer, or an answer that couldn't be read. */
const mayHaveLanded = (error: unknown) => ['TIMEOUT', 'NETWORK', 'BAD_ANSWER', 'HTTP_5XX'].includes(codeOf(error));
const WORDS: Record<string, string> = {
  HTTP_403: 'Google refused: the workspace’s admin role doesn’t allow this for this account (it changes users in /Dispatch, /Support and /Leavers only).',
  HTTP_412: 'Google refused: no license is free for this. Check licenses in the Admin console.',
  HTTP_409: 'Google says this account already exists.',
  TIMEOUT: 'Google didn’t answer in time.', NETWORK: 'Google couldn’t be reached.' };
/**
 * A refusal the page shows as it is: 409 with the words and a safe code (the web shows a 502 as "service unavailable",
 * which would hide what Google refused and what was done).
 */
function refused(error: unknown, extra: Record<string, unknown> = {}, nothingChanged = !mayHaveLanded(error)): never {
  const code = codeOf(error);
  // A call with no readable answer may still have been done: never "nothing was changed" then.
  const after = nothingChanged ? ' Nothing was changed.' : ' It may have been done anyway: check Google now before trying again.';
  const why = reasonOf(error) ? ` (${reasonOf(error)})` : '';
  throw new ConflictException({ message: `${WORDS[code] ? `${WORDS[code].replace(/\.$/, '')}${why}.` : `Google refused (${codeWords(error)}).`}${after}`, reason: code, ...extra });
}
/** Either closed state counts as closed: an account IT already archived is never suspended on top, nor the other way. */
const isClosed = (state: State) => state === 'ARCHIVED' || state === 'SUSPENDED';
const PART_WORDS: Record<string, string> = { SIGNED_OUT: 'signed out everywhere', APP_PASSWORDS: 'app passwords removed', APP_ACCESS: 'app access removed', ARCHIVED: 'archived and moved to /Leavers', SUSPENDED: 'suspended and moved to /Leavers' };
/** The safety parts before closing: one Google refuses is skipped and named, never a reason to leave the account open (staging, Dec 11, 2026). */
const SKIP_WORDS: Record<string, string> = { SIGNED_OUT: 'signing out everywhere', APP_PASSWORDS: 'removing app passwords', APP_ACCESS: 'removing app access' };

@Injectable()
export class GoogleActionsService {
  private readonly logger = new Logger('GoogleActions');
  constructor(private readonly db: DataSource, private readonly google: GoogleClient, private readonly config: ConfigService) {}

  private inDomain(email: string) { return !!this.google.domain && email.toLowerCase().endsWith(`@${this.google.domain}`); }
  private async settings() {
    const [row] = await this.db.query(`SELECT "actionsOn", "checksOn", "licensesConfirmedAt" FROM google_settings WHERE id = 1`) as { actionsOn: boolean; checksOn: boolean; licensesConfirmedAt: Date | null }[];
    return row;
  }
  /** Whether actions run at all: switched on, with the checks (the offers come from their read), and connected. */
  async on() { const row = await this.settings(); return this.google.connected && !!row?.actionsOn && !!row.checksOn; }

  private async setup(id: string) {
    const [row] = await this.db.query(`SELECT r.id, r.purpose, r.profile, r."companyEmail", r."completedAt" IS NULL AND r."cancelledAt" IS NULL AS open,
      (SELECT status FROM it_onboarding_tasks t WHERE t."requestId" = r.id AND t.key = 'GOOGLE_WORKSPACE') AS step,
      r."restoreKeys" @> ARRAY['GOOGLE_WORKSPACE'] AS "restoreEmail",
      (SELECT m.position FROM dispatch_members m WHERE m.id = r."memberId" OR (r."memberId" IS NULL AND m."applicationId" = r."applicationId") LIMIT 1) AS position
      FROM it_onboarding_requests r WHERE r.id = $1`, [id]) as { id: string; purpose: string; profile: { preferredAmericanFirstName?: string | null; preferredAmericanLastName?: string | null };
      companyEmail: string | null; open: boolean; step: string | null; position: string | null; restoreEmail: boolean }[];
    return row ?? null;
  }
  private unitOf(setup: { purpose: string; position: string | null }) { return setup.purpose === 'SUPPORT' || setup.position === 'SUPPORT' ? UNITS.SUPPORT : UNITS.DISPATCH; }
  /** A setup whose Google Workspace step is there and open (a restore that only asked for RingCentral has none: nothing here). */
  private workspaceOpen(setup: { open: boolean; step: string | null }) { return setup.open && setup.step !== null && setup.step !== 'COMPLETED'; }
  private async removal(id: string) {
    const [row] = await this.db.query(`SELECT id, profile, "emailAction", "emailAfter", "dueOn"::text AS "dueOn", "removeNowAt", "completedAt", "completedAt" IS NULL AND "cancelledAt" IS NULL AND "reversedAt" IS NULL AS open,
      (SELECT status FROM it_removal_tasks t WHERE t."requestId" = r.id AND t.key = 'GOOGLE_WORKSPACE') AS step,
      (SELECT "firstName" || ' ' || "lastName" FROM users u WHERE u.id = r."managerId") AS manager FROM it_removal_requests r WHERE id = $1`, [id]) as
      { manager: string | null; id: string; profile: RemovalProfile; emailAction: EmailAction; emailAfter: string; dueOn: string; removeNowAt: Date | null; completedAt: Date | null; open: boolean; step: string | null }[];
    return row ?? null;
  }
  /**
   * An email handed over to someone staying is never closed by a button (sections 35 and 40). One others used without a
   * hand-over closes as the manager chose (they stop using it, as the removal page says).
   */
  private kept(profile: RemovalProfile) { return handedOver(profile, 'EMAIL'); }
  /** Others here use this email (with or without a hand-over): never deleted by a button, since Delete can't be undone after 20 days. */
  private shared(profile: RemovalProfile) {
    const email = profile.companyEmail?.toLowerCase();
    // Also an email they only used, owned by someone else (never deleted for the person leaving).
    return !!profile.shared?.usedBy?.some(item => item.kind === 'EMAIL') || !!profile.shared?.uses?.some(item => item.kind === 'EMAIL' && item.value.toLowerCase() === email);
  }

  /** What the Google Workspace step offers, from the checklist and what Google says now (the checks' read). */
  async offers(user: User, kind: 'setup' | 'removal' | 'leave', id: string, state: State | null): Promise<GoogleOffers | null> {
    // The emergency administrator changes only what it exists for (AuthGuard refuses these routes), so it gets no buttons.
    if (!ACTORS.includes(user.role) || user.emergency || kind === 'leave' || state === null || !await this.on()) return null;
    if (kind === 'setup') {
      const setup = await this.setup(id);
      if (!setup || !this.workspaceOpen(setup) || !setup.companyEmail || !this.inDomain(setup.companyEmail)) return {};
      const unit = this.unitOf(setup);
      if (state === 'NOT_FOUND') {
        if (setup.restoreEmail) return { waiting: 'DELETED' };
        if (!(await this.settings()).licensesConfirmedAt) return { waiting: 'LICENSES' };
        return { create: { email: setup.companyEmail, givenName: setup.profile.preferredAmericanFirstName ?? '', familyName: setup.profile.preferredAmericanLastName ?? '', unit } };
      }
      if ((state === 'ARCHIVED' || state === 'SUSPENDED') && (setup.purpose === 'REHIRE' || setup.purpose === 'RESTORE')) return { restore: { email: setup.companyEmail, unit } };
      return {};
    }
    const removal = await this.removal(id);
    const email = removal?.profile.companyEmail;
    if (!removal?.open || removal.step === null || removal.step === 'COMPLETED' || !email || !this.inDomain(email) || state === 'NOT_FOUND') return {};
    if (removalScheduled(removal, usDay('latest'))) return { waiting: 'SCHEDULED' };
    if (this.kept(removal.profile)) return state === 'ACTIVE' ? { reset: { email } } : {};
    // Section 71 part B, slice 2: Delete in Google (the files go too; moving them first is slice 3).
    if (removal.emailAction === 'DELETE') return removal.emailAfter === 'FORWARD' ? {} : this.shared(removal.profile) ? { waiting: 'SHARED' } : { delete: { email, manager: removal.manager } };
    return isClosed(state) ? {} : { close: { email, action: removal.emailAction, forward: removal.emailAfter === 'FORWARD' } };
  }

  private async allowed(user: User) {
    if (!ACTORS.includes(user.role)) throw new NotFoundException();
    if (!await this.on()) throw new BadRequestException('Google actions are turned off. Do it in the Admin console and update the step.');
    // 30 actions per person per hour (the plan's limit).
    await onboardingLimit(this.db, `google-action:${user.id}`, 30, 3600);
  }
  private async live(email: string) {
    try { return await this.google.getUser(email); } catch (error) { refused(error); }
  }
  /** After a call that may have landed: Google is read again a few times before anything is said. */
  private async readBack(email: string, landed: (user: DirectoryUser | null) => boolean): Promise<DirectoryUser | null | false> {
    for (let attempt = 0; attempt < READ_BACK_TRIES; attempt++) {
      if (attempt) await new Promise(done => setTimeout(done, READ_BACK_GAP_MS));
      const found = await this.google.getUser(email).catch(() => undefined);
      if (found !== undefined && landed(found)) return found;
    }
    return false;
  }
  /**
   * A confirmed change is written into the saved reading at once, so the checklist shows it: Google's search can take a
   * minute to show a new account (staging, Dec 11, 2026), and a read then would say "not in Google" for 5 minutes. A failure
   * here changes nothing that was done (the next read corrects it).
   */
  private async remember(user: DirectoryUser) {
    try {
      await this.db.transaction(async em => {
        await em.query(`SELECT pg_advisory_xact_lock($1)`, [READ_LOCK]);
        await em.query(`DELETE FROM google_directory_users WHERE "googleId" = $1 OR "primaryEmail" = $2 OR aliases @> ARRAY[$2]::varchar[]`, [user.googleId, user.primaryEmail]);
        await em.query(`DELETE FROM google_missed WHERE email = $1 OR email = ANY($2::varchar[])`, [user.primaryEmail, user.aliases]);
        await em.query(`INSERT INTO google_directory_users ("googleId", "primaryEmail", aliases, "orgUnitPath", suspended, archived, "lastLoginDay", "readAt") VALUES ($1, $2, $3, $4, $5, $6, $7, now())`,
          [user.googleId, user.primaryEmail, user.aliases, user.orgUnitPath, user.suspended, user.archived, user.lastLoginDay]);
      });
    } catch (error) { this.logger.warn(`Saving a Google action's result failed: ${(error as { code?: string })?.code ?? 'FAILED'}`); }
  }
  /** Writes the history entry; false when it couldn't be saved (the page then says so, since Google was changed). */
  private async record(table: 'it_onboarding_activity' | 'it_removal_activity', requestId: string, actorId: string, metadata: Record<string, string | string[] | boolean | null>) {
    try { await this.db.query(`INSERT INTO ${table} ("requestId", "actorId", event, metadata) VALUES ($1, $2, 'GOOGLE_ACTION', $3)`, [requestId, actorId, JSON.stringify(metadata)]); return true; }
    catch (error) { this.logger.error(`Recording a Google action failed: ${(error as { code?: string })?.code ?? 'FAILED'}`); return false; }
  }

  /** Create in Google: the setup's recorded company email, the American name, their unit, a temporary password shown once. */
  async create(user: User, id: string, dto: GoogleCreateDto) {
    await this.allowed(user);
    const setup = await this.setup(id);
    if (!setup) throw new NotFoundException();
    if (!this.workspaceOpen(setup)) throw new ConflictException('This setup has no open Google Workspace step.');
    const email = setup.companyEmail;
    if (!email) throw new BadRequestException('Record the company email on the Google Workspace step first.');
    if (!this.inDomain(email)) throw new BadRequestException('This email is at another company’s Google account: create it by hand.');
    // An email to restore: creating it again would take the address from the deleted account (its mail and Drive).
    if (setup.restoreEmail) throw new ConflictException({ message: `${email} is to be restored, not created: restore it in the Admin console (Users › Recently deleted). Nothing was created.`, reason: 'RESTORE_BY_HAND' });
    if (!(await this.settings()).licensesConfirmedAt) throw new BadRequestException('An administrator hasn’t confirmed that /Dispatch and /Support get licenses automatically.');
    // Checked again right before creating, so Try again never makes a second account.
    if (await this.live(email)) throw new ConflictException({ message: `${email} already exists in Google. Nothing was created.`, reason: 'EXISTS' });
    const unit = this.unitOf(setup), password = generatePassword();
    let requestId: string | null = null, unconfirmed = false, made: DirectoryUser | null = null;
    try {
      const answer = await this.google.createUser({ primaryEmail: email, givenName: dto.givenName.trim(), familyName: dto.familyName.trim(), password, orgUnitPath: unit });
      requestId = answer.requestId;
      const googleId = (answer.body as { id?: unknown }).id;
      if (typeof googleId === 'string') made = { googleId, primaryEmail: email.toLowerCase(), aliases: [], orgUnitPath: unit, suspended: false, archived: false, lastLoginDay: null };
    } catch (error) {
      if (!mayHaveLanded(error)) {
        await this.record('it_onboarding_activity', id, user.id, { action: 'CREATE', step: 'GOOGLE_WORKSPACE', result: 'FAILED', code: codeOf(error), reason: reasonOf(error) });
        refused(error);
      }
      // No readable answer: created with this password if Google shows it now. If it still doesn't, nobody can say; the
      // password is shown anyway (it's the account's if it appears) and the step isn't completed.
      const found = await this.readBack(email, again => !!again);
      unconfirmed = !found; made = found || null;
    }
    if (made) await this.remember(made);
    const recorded = await this.record('it_onboarding_activity', id, user.id, { action: 'CREATE', step: 'GOOGLE_WORKSPACE', result: unconfirmed ? 'UNKNOWN' : 'DONE', unit, requestId });
    return { email, unit, password, unconfirmed, recorded };
  }

  /** Restore: someone coming back. Un-archives or un-suspends, moves them back to their unit, a new temporary password. */
  async restore(user: User, id: string) {
    await this.allowed(user);
    const setup = await this.setup(id);
    if (!setup) throw new NotFoundException();
    if (!this.workspaceOpen(setup) || (setup.purpose !== 'REHIRE' && setup.purpose !== 'RESTORE')) throw new ConflictException('Restore is offered only on a rehire or restore checklist with an open Google Workspace step.');
    const email = setup.companyEmail;
    if (!email || !this.inDomain(email)) throw new BadRequestException('Restore this account by hand.');
    const found = await this.live(email);
    // Deleted (not in Google any more): a deleted account under 20 days old is restored by hand; an older one is created again.
    if (!found) throw new ConflictException({ message: `${email} isn’t in Google: restore a recently deleted user in the Admin console (Users › Recently deleted), then check Google again.`, reason: 'NOT_FOUND' });
    // Already active (restored by an earlier try, or by hand): nothing is changed, so the password they were given stands.
    if (stateOf(found) === 'ACTIVE') throw new ConflictException({ message: `${email} is already active in Google. Nothing was changed: if they don’t have a password, set one in the Admin console.`, reason: 'ALREADY_ACTIVE' });
    const unit = this.unitOf(setup), password = generatePassword();
    let requestId: string | null = null, unconfirmed = false;
    try { ({ requestId } = await this.google.updateUser(email, { archived: false, suspended: false, orgUnitPath: unit, password, changePasswordAtNextLogin: true })); }
    catch (error) {
      if (!mayHaveLanded(error)) {
        await this.record('it_onboarding_activity', id, user.id, { action: 'RESTORE', step: 'GOOGLE_WORKSPACE', result: 'FAILED', code: codeOf(error), reason: reasonOf(error) });
        refused(error);
      }
      unconfirmed = !await this.readBack(email, again => !!again && stateOf(again) === 'ACTIVE' && again.orgUnitPath === unit);
    }
    if (!unconfirmed) await this.remember({ ...found, archived: false, suspended: false, orgUnitPath: unit });
    const recorded = await this.record('it_onboarding_activity', id, user.id, { action: 'RESTORE', step: 'GOOGLE_WORKSPACE', result: unconfirmed ? 'UNKNOWN' : 'DONE', unit, from: stateOf(found), requestId });
    return { email, unit, password, unconfirmed, recorded };
  }

  /**
   * Archive or Suspend, as the manager chose: signs them out everywhere, removes app passwords and the apps they gave access
   * to, then archives or suspends and moves them to /Leavers. The first three are safety parts: one Google refuses is
   * skipped, named in the answer and the history, and the account is still closed (closing it also stops it signing in;
   * staging showed Google refusing to sign out an account that never signed in, Dec 11, 2026). Only the closing part can
   * fail the action; Try again skips the parts an earlier try of this action finished.
   */
  async close(user: User, id: string, dto: GoogleCloseDto) {
    await this.allowed(user);
    const removal = await this.removal(id);
    if (!removal) throw new NotFoundException();
    const email = removal.profile.companyEmail;
    if (!removal.open || removal.step === null || removal.step === 'COMPLETED') throw new ConflictException('This removal has no open Google Workspace step.');
    if (removalScheduled(removal, usDay('latest'))) throw new ConflictException('This removal isn’t due yet.');
    if (!email || !this.inDomain(email)) throw new BadRequestException('Close this account by hand.');
    if (this.kept(removal.profile)) throw new ConflictException('This email is handed over to someone staying: it isn’t closed. Use Sign out and set a new password.');
    if (removal.emailAction !== dto.action) throw new ConflictException(`The manager chose ${removal.emailAction.toLowerCase()} for this email.`);
    const found = await this.live(email);
    if (!found) throw new ConflictException({ message: `${email} isn’t in Google.`, reason: 'NOT_FOUND' });
    // What an earlier try of this action finished, from its history entry (never repeated).
    const [earlier] = await this.db.query(`SELECT metadata FROM it_removal_activity WHERE "requestId" = $1 AND event = 'GOOGLE_ACTION' AND metadata->>'action' = $2 ORDER BY "createdAt" DESC LIMIT 1`, [id, dto.action]) as { metadata: { result?: string; done?: string[] } }[];
    const before = earlier?.metadata.result === 'PARTLY' ? earlier.metadata.done ?? [] : [];
    const closed = dto.action === 'ARCHIVE' ? 'ARCHIVED' : 'SUSPENDED';
    const parts: string[] = [...before], requestIds: string[] = [], skipped: string[] = [], why: string[] = [];
    // A safety part: tried, and skipped (named, with Google's code and reason) when it fails.
    const safety = async (name: string, run: () => Promise<{ requestId: string | null }>) => {
      if (parts.includes(name)) return;
      try { const { requestId } = await run(); parts.push(name); if (requestId) requestIds.push(requestId); }
      catch (error) { skipped.push(name); why.push(codeWords(error)); }
    };
    await safety('SIGNED_OUT', () => this.google.signOut(email));
    await safety('APP_PASSWORDS', () => this.google.removeAppPasswords(email));
    await safety('APP_ACCESS', () => this.google.removeAppAccess(email));
    // Already closed in Google (by hand, either way, or a try whose answer was lost): not done again, and what Google
    // shows is what is recorded (never suspended on top of archived).
    const now = stateOf(found), emailDone = isClosed(now) ? now : closed;
    if (!isClosed(now) && !parts.includes(closed)) {
      try { const { requestId } = await this.google.updateUser(email, dto.action === 'ARCHIVE' ? { archived: true, orgUnitPath: UNITS.LEAVERS } : { suspended: true, orgUnitPath: UNITS.LEAVERS }); parts.push(closed); if (requestId) requestIds.push(requestId); }
      catch (error) {
        const code = codeOf(error), maybe = mayHaveLanded(error);
        const recorded = await this.record('it_removal_activity', id, user.id, { action: dto.action, step: 'GOOGLE_WORKSPACE', result: parts.length || maybe ? 'PARTLY' : 'FAILED', code, reason: reasonOf(error), done: parts, failed: closed, skipped, requestIds });
        if (!parts.length) refused(error, { recorded, skipped }, !maybe);
        throw new ConflictException({ message: `Done in part: ${parts.map(part => PART_WORDS[part]).join(', ')}. ${PART_WORDS[closed]} didn’t work (${codeWords(error)})${maybe ? ', or it may have been done anyway' : ''}. Try again: what worked isn’t repeated.`, reason: code, done: parts, failed: closed, skipped, recorded });
      }
    } else if (!parts.includes(emailDone)) parts.push(emailDone);
    await this.remember({ ...found, archived: emailDone === 'ARCHIVED' || found.archived, suspended: emailDone === 'SUSPENDED' || found.suspended, orgUnitPath: isClosed(now) ? found.orgUnitPath : UNITS.LEAVERS });
    const recorded = await this.record('it_removal_activity', id, user.id, { action: dto.action, step: 'GOOGLE_WORKSPACE', result: 'DONE', done: parts, skipped, skippedWhy: why, requestIds });
    // Forwarding stays by hand: the page leaves the step for IT to complete once the routing rule is set.
    return { email, done: parts, emailDone, forward: removal.emailAfter === 'FORWARD', skipped: skipped.map(part => `${SKIP_WORDS[part]} (${why[skipped.indexOf(part)]})`), recorded };
  }

  /**
   * Section 71 part B, slice 2: Delete, only when the manager chose it, with the email typed to confirm. Google deletes the
   * account with its mail and Drive files and keeps it 20 days (restored by hand from Recently deleted). Deleted by Google's
   * ID read just now, so a renamed account is never the wrong one; Try again finds it gone and says so. Computer only (the
   * page offers it there; the API doesn't know the device).
   */
  async remove(user: User, id: string, dto: GoogleDeleteDto) {
    await this.allowed(user);
    const removal = await this.removal(id);
    if (!removal) throw new NotFoundException();
    const email = removal.profile.companyEmail;
    if (!removal.open || removal.step === null || removal.step === 'COMPLETED') throw new ConflictException('This removal has no open Google Workspace step.');
    if (removalScheduled(removal, usDay('latest'))) throw new ConflictException('This removal isn’t due yet.');
    if (!email || !this.inDomain(email)) throw new BadRequestException('Delete this account by hand.');
    if (this.kept(removal.profile)) throw new ConflictException('This email is handed over to someone staying: it isn’t deleted. Use Sign out and set a new password.');
    if (removal.emailAction !== 'DELETE') throw new ConflictException(`The manager chose ${removal.emailAction.toLowerCase()} for this email.`);
    // A deleted account can't forward (refused when the manager chose, and again here).
    if (removal.emailAfter === 'FORWARD') throw new ConflictException('A deleted account can’t forward new email.');
    if (this.shared(removal.profile)) throw new ConflictException('Others here still use this email: delete it by hand in the Admin console once they don’t.');
    if (dto.confirm.trim().toLowerCase() !== email.toLowerCase()) throw new BadRequestException('Type the email exactly to confirm.');
    const found = await this.live(email);
    if (!found) throw new ConflictException({ message: `${email} isn’t in Google: it may be deleted already. Check Google now, then update the step.`, reason: 'NOT_FOUND' });
    // Google finds an account by an alias too: an email that is only another account's alias never deletes that account.
    if (found.primaryEmail.toLowerCase() !== email.toLowerCase()) throw new ConflictException({ message: `${email} is an alias of another Google account: delete it by hand in the Admin console. Nothing was deleted.`, reason: 'ALIAS' });
    let requestId: string | null = null, unconfirmed = false;
    try { ({ requestId } = await this.google.deleteUser(found.googleId)); }
    catch (error) {
      if (!mayHaveLanded(error)) {
        const recorded = await this.record('it_removal_activity', id, user.id, { action: 'DELETE', step: 'GOOGLE_WORKSPACE', result: 'FAILED', code: codeOf(error), reason: reasonOf(error) });
        refused(error, { recorded });
      }
      unconfirmed = !await this.readBack(email, again => again === null);
    }
    if (!unconfirmed) await this.forget(found);
    const recorded = await this.record('it_removal_activity', id, user.id, { action: 'DELETE', step: 'GOOGLE_WORKSPACE', result: unconfirmed ? 'UNKNOWN' : 'DONE', from: stateOf(found), files: 'DELETED', requestId });
    return { email, emailDone: 'DELETED' as const, unconfirmed, recorded };
  }
  /** A confirmed delete leaves the saved reading at once (as remember does for other changes), so the checklist says so. */
  private async forget(user: DirectoryUser) {
    try {
      await this.db.transaction(async em => {
        await em.query(`SELECT pg_advisory_xact_lock($1)`, [READ_LOCK]);
        await em.query(`DELETE FROM google_directory_users WHERE "googleId" = $1`, [user.googleId]);
      });
    } catch (error) { this.logger.warn(`Saving a Google action's result failed: ${(error as { code?: string })?.code ?? 'FAILED'}`); }
  }

  /** An email handed over to someone staying: signed out everywhere and a new temporary password; it stays active in its unit. */
  async reset(user: User, id: string) {
    await this.allowed(user);
    const removal = await this.removal(id);
    if (!removal) throw new NotFoundException();
    const email = removal.profile.companyEmail;
    if (!removal.open || removal.step === null || removal.step === 'COMPLETED') throw new ConflictException('This removal has no open Google Workspace step.');
    // Never before their last day: they may still be working with it.
    if (removalScheduled(removal, usDay('latest'))) throw new ConflictException('This removal isn’t due yet.');
    if (!email || !this.inDomain(email) || !this.kept(removal.profile)) throw new ConflictException('This is offered only for an email handed over to someone staying.');
    if (!await this.live(email)) throw new ConflictException({ message: `${email} isn’t in Google.`, reason: 'NOT_FOUND' });
    const password = generatePassword(), requestIds: string[] = [], skipped: string[] = [], why: string[] = [];
    // Signing out is a safety part, as for Archive: one Google refuses is skipped and named; the new password still matters.
    try { const out = await this.google.signOut(email); if (out.requestId) requestIds.push(out.requestId); }
    catch (error) { skipped.push('SIGNED_OUT'); why.push(codeWords(error)); }
    try {
      const set = await this.google.updateUser(email, { password, changePasswordAtNextLogin: true }); if (set.requestId) requestIds.push(set.requestId);
    } catch (error) {
      // The password change got no readable answer: it may be the account's now, so it is shown (as Create does), marked
      // unconfirmed, and never called not set. Google can't be read back for a password.
      if (mayHaveLanded(error)) {
        const recorded = await this.record('it_removal_activity', id, user.id, { action: 'NEW_PASSWORD', step: 'GOOGLE_WORKSPACE', result: 'UNKNOWN', code: codeOf(error), done: skipped.length ? [] : ['SIGNED_OUT'], skipped, requestIds });
        return { email, password, unconfirmed: true, skipped: skipped.map((part, index) => `${SKIP_WORDS[part]} (${why[index]})`), recorded };
      }
      const out = !skipped.length;
      const recorded = await this.record('it_removal_activity', id, user.id, { action: 'NEW_PASSWORD', step: 'GOOGLE_WORKSPACE', result: out ? 'PARTLY' : 'FAILED', code: codeOf(error), reason: reasonOf(error), done: out ? ['SIGNED_OUT'] : [], skipped, requestIds });
      if (out) throw new ConflictException({ message: `Signed out everywhere, but Google refused the new password (${codeWords(error)}). Try again.`, reason: codeOf(error), done: ['SIGNED_OUT'], recorded });
      refused(error, { recorded });
    }
    const recorded = await this.record('it_removal_activity', id, user.id, { action: 'NEW_PASSWORD', step: 'GOOGLE_WORKSPACE', result: 'DONE', skipped, skippedWhy: why, requestIds });
    return { email, password, unconfirmed: false, skipped: skipped.map((part, index) => `${SKIP_WORDS[part]} (${why[index]})`), recorded };
  }
}
