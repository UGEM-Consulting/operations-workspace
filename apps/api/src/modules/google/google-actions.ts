import { BadRequestException, ConflictException, Injectable, Logger, NotFoundException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { IsBoolean, IsIn, IsInt, IsOptional, IsString, Matches, MaxLength, Min, MinLength } from 'class-validator';
import { DataSource } from 'typeorm';
import { SecurityEventType } from '../auth/mfa.entity';
import { generatePassword } from '../auth/password';
import { noteJobFailure } from '../health/job-runs';
import { emailHandedOver, ItRemovalRequest, removalScheduled, type EmailAction, type RemovalProfile } from '../it/it.entity';
import { emailToClose } from '../company-accounts/account-requests';
import { ItAccountRequest } from '../company-accounts/account-requests.entity';
import { onboardingLimit } from '../onboarding/rate-limit';
import { usDay } from '../safety/screening-rules';
import { removalFollowUps } from '../it/follow-ups';
import { addressChanges, keptMessage, lockOtherEmail, OTHER_GROUP_EVENT, otherEmails, saveOtherEmail, type OtherEmail } from '../it/other-emails';
import { Role, type User } from '../users/user.entity';
import { GoogleClient, GoogleError, type DirectoryClient, type DirectoryUser, type GroupMembership } from './google.client';
import { GoogleSources, possessive } from './google-sources';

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
  /** Section 83: also remove them from the Dispatch group, once the account is closed (an older page sends none: no). */
  @IsOptional() @IsBoolean() group?: boolean;
}
/** Section 88: one of the leaver's emails at another company, against the checklist's version the page showed (so never an address it didn't). */
export class GoogleCloseOtherDto {
  @IsInt() @Min(0) version!: number;
  @IsIn(['ARCHIVE', 'SUSPEND']) action!: 'ARCHIVE' | 'SUSPEND';
  /** Slice 2: also remove them from that company's Dispatch group, once the account is closed (an older page sends none: no). */
  @IsOptional() @IsBoolean() group?: boolean;
}
/** Section 88 slice 2: Close the email on an account request, against the version the page showed. */
export class GoogleCloseRequestDto {
  @IsInt() @Min(0) version!: number;
}
/** Section 83: Add to (a setup or restore) or Remove from (a removal) the Dispatch group. */
export class GoogleGroupDto {
  @IsIn(['ADD', 'REMOVE']) action!: 'ADD' | 'REMOVE';
}
/** Section 71 part B, slice 2: Delete asks for the email typed, as the dialog does. */
export class GoogleDeleteDto {
  @IsString() @MaxLength(320) confirm!: string;
  /** Slice 3: MOVE suspends now, moves the Drive files to the manager and deletes later (Delete now); DELETE (an older page sends none) deletes them with the account. */
  @IsOptional() @IsIn(['MOVE', 'DELETE']) files?: 'MOVE' | 'DELETE';
}
/** Slice 3: Delete now after the transfer, or without the files after a failed one. */
export class GoogleDeleteNowDto {
  @IsString() @MaxLength(320) confirm!: string;
  @IsOptional() @IsBoolean() withoutFiles?: boolean;
}
/** What a checklist's Google Workspace step offers now (computed for IT and administrators only). */
export interface GoogleOffers {
  create?: { email: string; givenName: string; familyName: string; unit: string };
  restore?: { email: string; unit: string };
  /** forward: the manager asked to forward new email, which stays by hand (the step is completed once it is set up). */
  close?: { email: string; action: 'ARCHIVE' | 'SUSPEND'; forward: boolean };
  reset?: { email: string };
  /** Section 71 part B, slice 2: Delete, when the manager chose it (their email and Drive files go with the account). */
  /** moveTo: the manager who can receive the Drive files (their workspace email is in the company domain), else null. */
  delete?: { email: string; manager: string | null; moveTo: string | null };
  /**
   * Why a button that would be expected isn't offered: LICENSES (not confirmed), SCHEDULED (removal not due), DELETE (part B),
   * DELETED (an email to restore that Google no longer has: restored by hand from Recently deleted, never created again,
   * which would take the address from the deleted account and its mail and files), SHARED (Delete chosen for an email
   * others here still use: deleted by hand once they don't).
   */
  /** Section 88: why Close the email on an account request has no button now, as the page shows it. */
  refusal?: string;
  /** The same, for the page's own words: its connection can't act now, or Google already has it closed (IT records it). */
  why?: ByHandWhy; closedAlready?: { state: 'ARCHIVED' | 'SUSPENDED'; forward: boolean };
  waiting?: 'LICENSES' | 'SCHEDULED' | 'DELETE' | 'DELETED' | 'SHARED' | 'MOVING';
  /**
   * Section 83: what the Dispatch group step offers (the main company's group, or a connected MC's): Add on a dispatcher's setup or restore
   * who isn't a member, Remove on a removal while they are one. groupAlso: Archive and Suspend may remove them in the same
   * step (the dialog's tick).
   */
  group?: { email: string; group: string; action: 'ADD' | 'REMOVE'; back?: boolean };
  groupAlso?: { group: string };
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

/**
 * Section 75, slice 3: the Google account an email's actions go through: the main company's, or the connected MC's own
 * (its own key and client, its own Admin console ticks). id null is the main company's.
 */
interface Account { id: string | null; domain: string; mcName: string | null; client: DirectoryClient; cipher: string | null; licensed: boolean }
/** Why an email gets no actions: the main connection's are off, or an MC's connection can't act now (by hand in its Admin console). */
type NoAccount = { off: true } | { byHand: string; why: ByHandWhy } | null;
/** Section 88: why an email at another company has no Google button, for its row: no connection, the buttons or checks off, the key refused, or not tested. */
export type ByHandWhy = 'NOT_CONNECTED' | 'OFF' | 'KEY_REFUSED' | 'NOT_TESTED';
/** One close in Google: what it did, for its history entry. */
interface CloseResult { result: 'DONE' | 'PARTLY' | 'FAILED'; done: string[]; skipped: string[]; skippedWhy: string[]; requestIds: string[]; emailDone: 'ARCHIVED' | 'SUSPENDED' | null; code: string | null; reason: string | null; failed: string | null }
const isAccount = (value: Account | NoAccount): value is Account => !!value && 'client' in value;
/** Section 83: a company's Dispatch group whose buttons may run, and the account they go through. */
interface GroupTarget { account: Account; group: string }
interface GroupChange { group: string; account: Account; already: boolean; unconfirmed: boolean; requestId: string | null }

@Injectable()
export class GoogleActionsService {
  private readonly logger = new Logger('GoogleActions');
  constructor(private readonly db: DataSource, private readonly google: GoogleClient, private readonly config: ConfigService, private readonly sources: GoogleSources) {}
  /** Section 71 part B: moving the Drive files to the manager before Delete, only with GOOGLE_DRIVE_TRANSFER on (off by default). */
  private get driveTransfer() { return this.config.get<boolean>('GOOGLE_DRIVE_TRANSFER') === true; }

  /** The main company's domain only (Drive transfers and their follow-ups stay with the main connection). */
  private inDomain(email: string) { return !!this.google.domain && email.toLowerCase().endsWith(`@${this.google.domain}`); }
  private async settings() {
    const [row] = await this.db.query(`SELECT "actionsOn", "checksOn", "licensesConfirmedAt" FROM google_settings WHERE id = 1`) as { actionsOn: boolean; checksOn: boolean; licensesConfirmedAt: Date | null }[];
    return row;
  }
  /** Whether the main company's actions run: switched on, with the checks (the offers come from their read), and connected. */
  async on() { const row = await this.settings(); return this.google.connected && !!row?.actionsOn && !!row.checksOn; }
  /** Refuses (400) while the main company's actions are off, for the paths that only ever use its client (Drive transfers). */
  private async mainOn() { if (!await this.on()) throw new BadRequestException('Google actions are turned off. Do it in the Admin console and update the step.'); }
  /** Whether any account's actions run: the main company's, or a live MC connection's (section 75). */
  private async anyOn() {
    return await this.on() || (await this.db.query(`SELECT 1 FROM google_connections WHERE "removedAt" IS NULL AND "actionsOn" AND "checksOn" LIMIT 1`)).length > 0;
  }
  /**
   * Section 75, slice 3: the account for an email's domain, read now (every action rechecks it). An MC's acts only while it
   * is live, with its checks and actions on, a key Google hasn't refused, its test passed with the change role working and
   * its key opening here; otherwise { byHand: <MC> }. Any other domain is null (another company's, by hand).
   */
  private async account(email: string): Promise<Account | NoAccount> {
    const domain = email.trim().toLowerCase().split('@')[1] ?? '';
    const main = this.sources.main();
    if (main && domain === main.domain) {
      const settings = await this.settings();
      return await this.on() ? { ...main, licensed: !!settings.licensesConfirmedAt } : { off: true };
    }
    if (!domain) return null;
    const [row] = await this.db.query(`SELECT c.id, c.domain, m.name AS "mcName", c."keyCiphertext", c."licensesConfirmedAt",
      c."checksOn" AND c."actionsOn" AND c."keyRefusedAt" IS NULL AND c."testPassedAt" IS NOT NULL AND c."changeRolePassedAt" IS NOT NULL AND c."keyCiphertext" IS NOT NULL AS ready,
      CASE WHEN c."keyRefusedAt" IS NOT NULL THEN 'KEY_REFUSED' WHEN c."testPassedAt" IS NULL THEN 'NOT_TESTED' WHEN NOT (c."checksOn" AND c."actionsOn") THEN 'OFF' WHEN c."changeRolePassedAt" IS NULL THEN 'NOT_TESTED' ELSE 'OFF' END AS why
      FROM google_connections c JOIN mcs m ON m.id = c."mcId" WHERE c.domain = $1 AND c."removedAt" IS NULL`, [domain]) as
      { id: string; domain: string; mcName: string; keyCiphertext: string | null; licensesConfirmedAt: Date | null; ready: boolean; why: ByHandWhy }[];
    if (!row) return null;
    const source = row.ready ? this.sources.source(row) : null;
    return source ? { ...source, licensed: !!row.licensesConfirmedAt } : { byHand: row.mcName, why: row.why };
  }
  /** Section 88: whether an email at another company can be closed by a button, or why not (its row says it). */
  async closable(email: string): Promise<{ mcName: string | null; why: ByHandWhy | null }> {
    const found = await this.account(email);
    if (isAccount(found)) return { mcName: found.mcName, why: null };
    if (!found) return { mcName: null, why: 'NOT_CONNECTED' };
    return 'off' in found ? { mcName: null, why: 'OFF' } : { mcName: found.byHand, why: found.why };
  }
  /** The account an action goes through, or the refusal: off (400), an MC's that can't act now (409), another company's (400, by hand). */
  private async use(email: string, byHand: string): Promise<Account> {
    const found = await this.account(email);
    if (isAccount(found)) return found;
    if (found && 'off' in found) throw new BadRequestException('Google actions are turned off. Do it in the Admin console and update the step.');
    if (found) throw new ConflictException({ message: `Do it by hand in ${possessive(found.byHand)} Admin console: its Google actions aren’t on right now.`, reason: 'BY_HAND' });
    throw new BadRequestException(byHand);
  }

  private async setup(id: string) {
    const [row] = await this.db.query(`SELECT r.id, r.purpose, r.profile, r."companyEmail", r."completedAt" IS NULL AND r."cancelledAt" IS NULL AS open,
      (SELECT status FROM it_onboarding_tasks t WHERE t."requestId" = r.id AND t.key = 'GOOGLE_WORKSPACE') AS step,
      (SELECT status FROM it_onboarding_tasks t WHERE t."requestId" = r.id AND t.key = 'DISPATCH_GROUP') AS "groupStep",
      r."restoreKeys" @> ARRAY['GOOGLE_WORKSPACE'] AS "restoreEmail",
      (SELECT m.position FROM dispatch_members m WHERE m.id = r."memberId" OR (r."memberId" IS NULL AND m."applicationId" = r."applicationId") LIMIT 1) AS position
      FROM it_onboarding_requests r WHERE r.id = $1`, [id]) as { id: string; purpose: string; profile: { preferredAmericanFirstName?: string | null; preferredAmericanLastName?: string | null };
      companyEmail: string | null; open: boolean; step: string | null; groupStep: string | null; position: string | null; restoreEmail: boolean }[];
    return row ?? null;
  }
  private unitOf(setup: { purpose: string; position: string | null }) { return setup.purpose === 'SUPPORT' || setup.position === 'SUPPORT' ? UNITS.SUPPORT : UNITS.DISPATCH; }
  /** A setup whose Google Workspace step is there and open (a restore that only asked for RingCentral has none: nothing here). */
  private workspaceOpen(setup: { open: boolean; step: string | null }) { return setup.open && setup.step !== null && setup.step !== 'COMPLETED'; }
  private async removal(id: string) {
    const [row] = await this.db.query(`SELECT id, profile, "emailAction", "emailAfter", "dueOn"::text AS "dueOn", "removeNowAt", "completedAt", "completedAt" IS NULL AND "cancelledAt" IS NULL AND "reversedAt" IS NULL AS open,
      (SELECT status FROM it_removal_tasks t WHERE t."requestId" = r.id AND t.key = 'GOOGLE_WORKSPACE') AS step,
      (SELECT status FROM it_removal_tasks t WHERE t."requestId" = r.id AND t.key = 'DISPATCH_GROUP') AS "groupStep",
      (SELECT "firstName" || ' ' || "lastName" FROM users u WHERE u.id = r."managerId") AS manager, r."managerId", (SELECT email FROM users u WHERE u.id = r."managerId") AS "managerEmail", r."reversedAt"
      FROM it_removal_requests r WHERE id = $1`, [id]) as
      { manager: string | null; managerId: string; managerEmail: string | null; reversedAt: Date | null; id: string; profile: RemovalProfile; emailAction: EmailAction; emailAfter: string; dueOn: string; removeNowAt: Date | null; completedAt: Date | null; open: boolean; step: string | null; groupStep: string | null }[];
    return row ?? null;
  }
  /**
   * An email handed over to someone staying is never closed by a button (sections 35 and 40). One others used without a
   * hand-over closes as the manager chose (they stop using it, as the removal page says).
   */
  private kept(profile: RemovalProfile) { return !!profile.companyEmail && emailHandedOver(profile, profile.companyEmail); }
  /** Others here use this email (with or without a hand-over): never deleted by a button, since Delete can't be undone after 20 days. */
  private shared(profile: RemovalProfile) {
    const email = profile.companyEmail?.toLowerCase();
    // Also an email they only used, owned by someone else (never deleted for the person leaving); one handed over to them is theirs.
    return !!profile.shared?.usedBy?.some(item => item.kind === 'EMAIL' && item.value.toLowerCase() === email) || !!profile.shared?.uses?.some(item => item.kind === 'EMAIL' && !item.handedOver && item.value.toLowerCase() === email);
  }

  /** The emergency administrator changes only what it exists for (AuthGuard refuses these routes), so it gets no buttons. */
  mayAct(user: User) { return ACTORS.includes(user.role) && !user.emergency; }

  /** What the Google Workspace step offers, from the checklist and what Google says now (the checks' read). */
  async offers(user: User, kind: 'setup' | 'removal' | 'leave' | 'account', id: string, state: State | null, member: boolean | null = null): Promise<GoogleOffers | null> {
    if (!this.mayAct(user) || kind === 'leave' || state === null) return null;
    if (kind === 'account') return this.requestOffers(id, state);
    if (!await this.anyOn()) return null;
    const workspace = await this.workspaceOffers(kind, id, state);
    const group = await this.groupOffers(kind, id, state, member);
    return { ...workspace, ...group };
  }
  /** Section 88 slice 2: what Close the email offers on an account request, or why it has no button (as a removal's other emails say). */
  private async requestOffers(id: string, state: State): Promise<GoogleOffers> {
    const request = await this.db.getRepository(ItAccountRequest).findOneBy({ id });
    if (!request || request.completedAt || request.cancelledAt) return {};
    const { email, status, refusal } = await emailToClose(this.db.manager, request);
    if (!email || !status || status === 'COMPLETED') return {};
    // Delete first: a suspended account the manager wants deleted is still to delete.
    if (state === 'NOT_FOUND') return {};
    if (refusal && (state === 'ACTIVE' || request.emailAction === 'DELETE')) return { refusal };
    if (request.emailAction === 'DELETE') return { waiting: 'DELETE' };
    if (state !== 'ACTIVE') return isClosed(state) ? { closedAlready: { state: state as 'ARCHIVED' | 'SUSPENDED', forward: request.emailAfter === 'FORWARD' } } : {};
    const { why } = await this.closable(email);
    return why ? { why } : { close: { email, action: request.emailAction, forward: request.emailAfter === 'FORWARD' } };
  }
  /**
   * Section 83: the Dispatch group step's offers, through the email's own company (the main company's, or since slice 2 a
   * connected MC's), only while its actions are on, its group is set and its last test found the service account a Manager
   * of it, from a read that knows the membership.
   */
  private async groupOffers(kind: 'setup' | 'removal', id: string, state: State, member: boolean | null): Promise<Pick<GoogleOffers, 'group' | 'groupAlso'>> {
    if (member === null || state === 'NOT_FOUND') return {};
    if (kind === 'setup') {
      const setup = await this.setup(id);
      if (!setup?.open || setup.groupStep === null || setup.groupStep === 'COMPLETED' || !setup.companyEmail) return {};
      // Dispatchers only: supports and updaters are never in the Dispatch group.
      if (this.unitOf(setup) !== UNITS.DISPATCH || member || state !== 'ACTIVE') return {};
      const target = await this.groupTarget(setup.companyEmail);
      if (!target) return {};
      // back: a rehire or restore ("Add back to the Dispatch group").
      return { group: { email: setup.companyEmail, group: target.group, action: 'ADD', ...(setup.purpose === 'REHIRE' || setup.purpose === 'RESTORE' ? { back: true } : {}) } };
    }
    const removal = await this.removal(id);
    const email = removal?.profile.companyEmail;
    if (!removal?.open || !email || !member || this.kept(removal.profile) || removalScheduled(removal, usDay('latest'))) return {};
    const step = removal.groupStep;
    if (step === null || step === 'COMPLETED') return {};
    const target = await this.groupTarget(email);
    return target ? { group: { email, group: target.group, action: 'REMOVE' }, groupAlso: { group: target.group } } : {};
  }
  /**
   * The Dispatch group an email's buttons change and the account they go through: its company's (main or a connected MC's)
   * while that account's actions run, a group is set and the Manager test passed; else null (by hand).
   */
  async groupTarget(email: string): Promise<GroupTarget | null> {
    const account = await this.account(email);
    if (!isAccount(account)) return null;
    const [row] = await (account.id
      ? this.db.query(`SELECT "dispatchGroup", "groupManagePassedAt" FROM google_connections WHERE id = $1 AND "removedAt" IS NULL`, [account.id])
      : this.db.query(`SELECT "dispatchGroup", "groupManagePassedAt" FROM google_settings WHERE id = 1`)) as { dispatchGroup: string | null; groupManagePassedAt: Date | null }[];
    return row?.dispatchGroup && row.groupManagePassedAt ? { account, group: row.dispatchGroup } : null;
  }
  private async workspaceOffers(kind: 'setup' | 'removal', id: string, state: State): Promise<GoogleOffers> {
    if (kind === 'setup') {
      const setup = await this.setup(id);
      if (!setup || !this.workspaceOpen(setup) || !setup.companyEmail) return {};
      // Section 75: the email's own Google account, with its own license tick.
      const account = await this.account(setup.companyEmail);
      if (!isAccount(account)) return {};
      const unit = this.unitOf(setup);
      if (state === 'NOT_FOUND') {
        if (setup.restoreEmail) return { waiting: 'DELETED' };
        if (!account.licensed) return { waiting: 'LICENSES' };
        return { create: { email: setup.companyEmail, givenName: setup.profile.preferredAmericanFirstName ?? '', familyName: setup.profile.preferredAmericanLastName ?? '', unit } };
      }
      if ((state === 'ARCHIVED' || state === 'SUSPENDED') && (setup.purpose === 'REHIRE' || setup.purpose === 'RESTORE')) return { restore: { email: setup.companyEmail, unit } };
      return {};
    }
    const removal = await this.removal(id);
    const email = removal?.profile.companyEmail;
    if (!removal?.open || removal.step === null || removal.step === 'COMPLETED' || !email || state === 'NOT_FOUND') return {};
    const account = await this.account(email);
    if (!isAccount(account)) return {};
    if (removalScheduled(removal, usDay('latest'))) return { waiting: 'SCHEDULED' };
    if (this.kept(removal.profile)) return state === 'ACTIVE' ? { reset: { email } } : {};
    // Section 75: an MC's Delete stays by hand (not part of its approved actions; it follows the main connection's own approvals).
    if (removal.emailAction === 'DELETE' && account.id) return { waiting: 'DELETE' };
    // Section 71 part B, slice 2: Delete in Google (the files go too; moving them first is slice 3).
    if (removal.emailAction === 'DELETE' && await this.moving(id)) return { waiting: 'MOVING' };
    if (removal.emailAction === 'DELETE') return removal.emailAfter === 'FORWARD' ? {} : this.shared(removal.profile) ? { waiting: 'SHARED' } : { delete: { email, manager: removal.manager, moveTo: this.driveTransfer && removal.managerEmail && this.inDomain(removal.managerEmail) ? removal.manager : null } };
    return isClosed(state) ? {} : { close: { email, action: removal.emailAction, forward: removal.emailAfter === 'FORWARD' } };
  }

  /**
   * Section 83 slice 2: the Google accounts ('main' or an MC connection's id) whose Dispatch group buttons may run now for
   * this person, for Compared with Google's rows (IT and administrators, never the emergency administrator).
   */
  async groupAccounts(user: User): Promise<Set<string>> {
    const keys = new Set<string>();
    if (!ACTORS.includes(user.role) || user.emergency) return keys;
    // Never on staging (the user's decision, Dec 21, 2026): staging reads the companies' real Google but holds only test
    // records, so every real member of a group would show as In group, shouldn't be with a Remove button. Checklists keep
    // theirs (they act on a test person's own setup or removal).
    if (this.config.get<string>('DEPLOYMENT_PURPOSE') === 'staging') return keys;
    const main = this.sources.main();
    if (main && await this.groupTarget(`x@${main.domain}`)) keys.add('main');
    const rows: { domain: string }[] = await this.db.query(`SELECT domain FROM google_connections WHERE "removedAt" IS NULL AND "actionsOn" AND "dispatchGroup" IS NOT NULL AND "groupManagePassedAt" IS NOT NULL`);
    for (const row of rows) { const target = await this.groupTarget(`x@${row.domain}`); if (target?.account.id) keys.add(target.account.id); }
    return keys;
  }

  /** Slice 3: Google is moving (or has moved) this removal's Drive files: never deleted except by Delete now. */
  private async moving(removalId: string) {
    return (await this.db.query(`SELECT 1 FROM removal_follow_ups WHERE "removalId" = $1 AND kind = 'DELETE_NOW' AND "cancelledAt" IS NULL AND "doneAt" IS NULL AND "transferStatus" IN ('RUNNING','DONE')`, [removalId])).length > 0;
  }
  private async allowed(user: User) {
    if (!ACTORS.includes(user.role)) throw new NotFoundException();
    if (!await this.anyOn()) throw new BadRequestException('Google actions are turned off. Do it in the Admin console and update the step.');
    // 30 actions per person per hour (the plan's limit), counted across every Google account (section 75).
    await onboardingLimit(this.db, `google-action:${user.id}`, 30, 3600);
  }
  private async live(email: string, client: DirectoryClient = this.google) {
    try { return await client.getUser(email); } catch (error) { refused(error); }
  }
  /** After a call that may have landed: Google is read again a few times before anything is said. */
  private async readBack(email: string, landed: (user: DirectoryUser | null) => boolean, client: DirectoryClient = this.google): Promise<DirectoryUser | null | false> {
    for (let attempt = 0; attempt < READ_BACK_TRIES; attempt++) {
      if (attempt) await new Promise(done => setTimeout(done, READ_BACK_GAP_MS));
      const found = await client.getUser(email).catch(() => undefined);
      if (found !== undefined && landed(found)) return found;
    }
    return false;
  }
  /**
   * A confirmed change is written into the saved reading at once, so the checklist shows it: Google's search can take a
   * minute to show a new account (staging, Dec 11, 2026), and a read then would say "not in Google" for 5 minutes. A failure
   * here changes nothing that was done (the next read corrects it).
   */
  private async remember(user: DirectoryUser, account: Pick<Account, 'id' | 'cipher'> = { id: null, cipher: null }) {
    try {
      await this.db.transaction(async em => {
        await em.query(`SELECT pg_advisory_xact_lock($1)`, [READ_LOCK]);
        // Section 75: an MC's connection removed (or its key replaced) meanwhile keeps nothing of what was done.
        if (!await this.stillLive(em, account)) return;
        await em.query(`DELETE FROM google_directory_users WHERE "connectionId" IS NOT DISTINCT FROM $3::uuid AND ("googleId" = $1 OR "primaryEmail" = $2 OR aliases @> ARRAY[$2]::varchar[])`, [user.googleId, user.primaryEmail, account.id]);
        await em.query(`DELETE FROM google_missed WHERE "connectionId" IS NOT DISTINCT FROM $3::uuid AND (email = $1 OR email = ANY($2::varchar[]))`, [user.primaryEmail, user.aliases, account.id]);
        await em.query(`INSERT INTO google_directory_users ("googleId", "primaryEmail", aliases, "orgUnitPath", suspended, archived, "lastLoginDay", "readAt", "connectionId", "twoStepOn", "lastLoginAt") VALUES ($1, $2, $3, $4, $5, $6, $7, now(), $8, $9, $10)`,
          [user.googleId, user.primaryEmail, user.aliases, user.orgUnitPath, user.suspended, user.archived, user.lastLoginDay, account.id, user.twoStepOn, user.lastLoginAt]);
      });
    } catch (error) { this.logger.warn(`Saving a Google action's result failed: ${(error as { code?: string })?.code ?? 'FAILED'}`); }
  }
  /** An MC's connection is still live with the same key (locked, as the checks' reads do, so Remove waits); always true for the main company. */
  private async stillLive(em: Pick<DataSource, 'query'>, account: Pick<Account, 'id' | 'cipher'>) {
    if (!account.id) return true;
    return (await em.query(`SELECT 1 FROM google_connections WHERE id = $1 AND "removedAt" IS NULL AND "keyCiphertext" = $2 FOR UPDATE`, [account.id, account.cipher])).length > 0;
  }
  /** Writes the history entry; false when it couldn't be saved (the page then says so, since Google was changed). */
  private async record(table: 'it_onboarding_activity' | 'it_removal_activity' | 'it_account_activity', requestId: string, actorId: string, metadata: Record<string, string | string[] | boolean | null>, account?: Pick<Account, 'domain' | 'mcName'>) {
    // Section 75: History names the Google account's domain (and the MC's, for an MC connection).
    if (account) metadata = { ...metadata, domain: account.domain, ...(account.mcName ? { mc: account.mcName } : {}) };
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
    const account = await this.use(email, 'This email is at another company’s Google account: create it by hand.');
    // An email to restore: creating it again would take the address from the deleted account (its mail and Drive).
    if (setup.restoreEmail) throw new ConflictException({ message: `${email} is to be restored, not created: restore it in the Admin console (Users › Recently deleted). Nothing was created.`, reason: 'RESTORE_BY_HAND' });
    if (!account.licensed) throw new BadRequestException(`An administrator hasn’t confirmed that ${account.mcName ? `${possessive(account.mcName)} ` : ''}/Dispatch and /Support get licenses automatically.`);
    // Checked again right before creating, so Try again never makes a second account.
    if (await this.live(email, account.client)) throw new ConflictException({ message: `${email} already exists in Google. Nothing was created.`, reason: 'EXISTS' });
    const unit = this.unitOf(setup), password = generatePassword();
    let requestId: string | null = null, unconfirmed = false, made: DirectoryUser | null = null;
    try {
      const answer = await account.client.createUser({ primaryEmail: email, givenName: dto.givenName.trim(), familyName: dto.familyName.trim(), password, orgUnitPath: unit });
      requestId = answer.requestId;
      const googleId = (answer.body as { id?: unknown }).id;
      if (typeof googleId === 'string') made = { googleId, primaryEmail: email.toLowerCase(), aliases: [], orgUnitPath: unit, suspended: false, archived: false, lastLoginDay: null, twoStepOn: null, lastLoginAt: null };
    } catch (error) {
      if (!mayHaveLanded(error)) {
        await this.record('it_onboarding_activity', id, user.id, { action: 'CREATE', step: 'GOOGLE_WORKSPACE', result: 'FAILED', code: codeOf(error), reason: reasonOf(error) }, account);
        refused(error);
      }
      // No readable answer: created with this password if Google shows it now. If it still doesn't, nobody can say; the
      // password is shown anyway (it's the account's if it appears) and the step isn't completed.
      const found = await this.readBack(email, again => !!again, account.client);
      unconfirmed = !found; made = found || null;
    }
    if (made) await this.remember(made, account);
    const recorded = await this.record('it_onboarding_activity', id, user.id, { action: 'CREATE', step: 'GOOGLE_WORKSPACE', result: unconfirmed ? 'UNKNOWN' : 'DONE', unit, requestId }, account);
    return { email, unit, password, unconfirmed, recorded };
  }

  /** Restore: someone coming back. Un-archives or un-suspends, moves them back to their unit, a new temporary password. */
  async restore(user: User, id: string) {
    await this.allowed(user);
    const setup = await this.setup(id);
    if (!setup) throw new NotFoundException();
    if (!this.workspaceOpen(setup) || (setup.purpose !== 'REHIRE' && setup.purpose !== 'RESTORE')) throw new ConflictException('Restore is offered only on a rehire or restore checklist with an open Google Workspace step.');
    const email = setup.companyEmail;
    if (!email) throw new BadRequestException('Restore this account by hand.');
    const account = await this.use(email, 'Restore this account by hand.');
    const found = await this.live(email, account.client);
    // Deleted (not in Google any more): a deleted account under 20 days old is restored by hand; an older one is created again.
    if (!found) throw new ConflictException({ message: `${email} isn’t in Google: restore a recently deleted user in the Admin console (Users › Recently deleted), then check Google again.`, reason: 'NOT_FOUND' });
    // Already active (restored by an earlier try, or by hand): nothing is changed, so the password they were given stands.
    if (stateOf(found) === 'ACTIVE') throw new ConflictException({ message: `${email} is already active in Google. Nothing was changed: if they don’t have a password, set one in the Admin console.`, reason: 'ALREADY_ACTIVE' });
    const unit = this.unitOf(setup), password = generatePassword();
    let requestId: string | null = null, unconfirmed = false;
    try { ({ requestId } = await account.client.updateUser(email, { archived: false, suspended: false, orgUnitPath: unit, password, changePasswordAtNextLogin: true })); }
    catch (error) {
      if (!mayHaveLanded(error)) {
        await this.record('it_onboarding_activity', id, user.id, { action: 'RESTORE', step: 'GOOGLE_WORKSPACE', result: 'FAILED', code: codeOf(error), reason: reasonOf(error) }, account);
        refused(error);
      }
      unconfirmed = !await this.readBack(email, again => !!again && stateOf(again) === 'ACTIVE' && again.orgUnitPath === unit, account.client);
    }
    if (!unconfirmed) await this.remember({ ...found, archived: false, suspended: false, orgUnitPath: unit }, account);
    const recorded = await this.record('it_onboarding_activity', id, user.id, { action: 'RESTORE', step: 'GOOGLE_WORKSPACE', result: unconfirmed ? 'UNKNOWN' : 'DONE', unit, from: stateOf(found), requestId }, account);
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
    if (!email) throw new BadRequestException('Close this account by hand.');
    const account = await this.use(email, 'Close this account by hand.');
    if (this.kept(removal.profile)) throw new ConflictException('This email is handed over to someone staying: it isn’t closed. Use Sign out and set a new password.');
    if (removal.emailAction !== dto.action) throw new ConflictException(`The manager chose ${removal.emailAction.toLowerCase()} for this email.`);
    const { done, skipped, emailDone, recorded } = await this.closeAndRecord('it_removal_activity', 'GOOGLE_WORKSPACE', user, id, email, dto.action, account);
    // Section 83: the dialog's tick. Only after the account is closed; if Google refuses the group change, the account stays
    // closed and the answer says why, for the Dispatch group step's own button (Try again).
    const group = dto.group && removal.groupStep !== null && removal.groupStep !== 'COMPLETED' ? await this.alsoRemove(email, (metadata, at) => this.record('it_removal_activity', id, user.id, metadata, at)) : null;
    // Forwarding stays by hand: the page leaves the step for IT to complete once the routing rule is set.
    return { email, done, emailDone, forward: removal.emailAfter === 'FORWARD', skipped, recorded, ...(group ? { group } : {}) };
  }

  /** Closes a checklist's one main email, skipping what an earlier try finished (its history entry says), and writes the entry. */
  private async closeAndRecord(table: 'it_removal_activity' | 'it_account_activity', step: string, user: User, id: string, email: string, action: 'ARCHIVE' | 'SUSPEND', account: Account) {
    const [earlier] = await this.db.query(`SELECT metadata FROM ${table} WHERE "requestId" = $1 AND event = 'GOOGLE_ACTION' AND metadata->>'action' = $2 ORDER BY "createdAt" DESC LIMIT 1`, [id, action]) as { metadata: { result?: string; done?: string[] } }[];
    return this.closeInGoogle(email, action, account, earlier?.metadata.result === 'PARTLY' ? earlier.metadata.done ?? [] : [], ({ result, done, skipped, requestIds, ...close }) =>
      this.record(table, id, user.id, { action, step, result, ...(result === 'DONE' ? { skippedWhy: close.skippedWhy } : { code: close.code, reason: close.reason, failed: close.failed }), done, skipped, requestIds }, account));
  }
  /**
   * Section 88 slice 2: Archive or Suspend the one email of an account request (Close one account, or a move's old email), as
   * was chosen when it was asked for. Everything is read here from the request; the page then completes Close the email as usual.
   */
  async closeRequest(user: User, id: string, dto: GoogleCloseRequestDto) {
    await this.allowed(user);
    const request = await this.db.getRepository(ItAccountRequest).findOneBy({ id });
    if (!request) throw new NotFoundException();
    const { email, status, refusal } = await emailToClose(this.db.manager, request);
    if (request.completedAt || request.cancelledAt || !email || !status || status === 'COMPLETED') throw new ConflictException('Close the email is already done, or this request is closed. Reload to see it.');
    if (request.version !== dto.version) throw new ConflictException({ message: 'This request changed. Reload before saving.', reason: 'RELOAD' });
    if (refusal) throw new ConflictException(refusal);
    if (request.emailAction === 'DELETE') throw new ConflictException({ message: 'Delete it by hand in the Admin console. Nothing was deleted.', reason: 'BY_HAND' });
    const account = await this.use(email, 'Close this account by hand.');
    const { done, skipped, emailDone, recorded } = await this.closeAndRecord('it_account_activity', 'CLOSE_EMAIL', user, id, email, request.emailAction, account);
    return { email, done, emailDone, forward: request.emailAfter === 'FORWARD', skipped, recorded };
  }

  /**
   * Section 88: Archive or Suspend one of the leaver's emails at another company, as the manager chose, through the Google
   * account of its domain. The same close and refusals as the main email's; everything is checked before Google is called,
   * who still needs it included, and once Google has done it the result is always saved, whatever changed meanwhile. The step
   * is never completed here: IT does that with Update once every email is recorded.
   */
  async closeOther(user: User, id: string, accountId: string, dto: GoogleCloseOtherDto) {
    await this.allowed(user);
    // Read before the address, so a change that lands between the two leaves the row open, never counted as closed.
    const [member] = await this.db.query(`SELECT "memberId" FROM it_removal_requests WHERE id = $1`, [id]) as { memberId: string }[];
    const changes = member ? (await addressChanges(this.db, member.memberId)).get(accountId) ?? 0 : 0;
    const removal = await this.db.getRepository(ItRemovalRequest).findOneBy({ id }), step = (await this.removal(id))?.step ?? null;
    if (!removal) throw new NotFoundException();
    const row = (await otherEmails(this.db, removal)).find(item => item.id === accountId);
    if (!row) throw new NotFoundException();
    if (removal.completedAt || removal.cancelledAt || removal.reversedAt || step === null || step === 'COMPLETED') throw new ConflictException('This removal has no open Google Workspace step.');
    if (removalScheduled(removal, usDay('latest'))) throw new ConflictException('This removal isn’t due yet.');
    if (row.done || removal.version !== dto.version) throw new ConflictException({ message: 'This request changed. Reload before saving.', reason: 'RELOAD' });
    if (row.keepers.length) throw new ConflictException({ message: keptMessage(row.keepers), reason: 'RELOAD' });
    if (removal.emailAction !== dto.action) throw new ConflictException(`The manager chose ${removal.emailAction.toLowerCase()} for this email.`);
    const account = await this.use(row.email, 'Close this account by hand.');
    const { done, skipped, emailDone, recorded } = await this.closeInGoogle(row.email, dto.action, account, row.partly?.action === dto.action ? row.partly.parts : [],
      close => this.recordOther(user, id, row, changes, dto.action, close, account));
    const group = dto.group ? await this.otherGroup(user, id, row) : null;
    return { email: row.email, company: row.company, done, emailDone, skipped, recorded, ...(group ? { group } : {}) };
  }
  /**
   * Slice 2: the tick on that Archive or Suspend: out of that company's Dispatch group too, once the email is closed. Never
   * throws: a refusal leaves the email closed and is kept, so its row says they are still in the group. The checklist's own
   * Dispatch group step is about the main email and stays as it is.
   */
  private async otherGroup(user: User, id: string, row: OtherEmail) {
    const target = await this.groupTarget(row.email).catch(() => null);
    let kept: boolean | null = null;
    const record = async ({ result, code, reason, already, requestId }: Record<string, string | boolean | null>, account: Pick<Account, 'domain' | 'mcName'> | null) => {
      try {
        await this.db.query(`INSERT INTO it_removal_activity ("requestId", "actorId", event, metadata, "createdAt") VALUES ($1, $2, '${OTHER_GROUP_EVENT}', $3, clock_timestamp())`, [id, user.id,
          JSON.stringify({ key: 'GOOGLE_WORKSPACE', accountId: row.id, company: row.company, group: target?.group ?? null, result, code, reason, already, requestId, ...(account ? { domain: account.domain, mc: account.mcName ?? undefined } : {}) })]);
        return kept = true;
      } catch (error) { this.logger.error(`Recording a Google action failed: ${(error as { code?: string })?.code ?? 'FAILED'}`); return kept = false; }
    };
    const said = await this.alsoRemove(row.email, record, target ?? undefined);
    // Refused before anything was tried (they manage the group, or are in it through another one): kept the same way.
    if (!said.done && kept === null) await record({ result: 'FAILED', code: said.reason ?? 'FAILED' }, target?.account ?? null);
    return { ...said, group: target?.group ?? null, recorded: kept !== false };
  }
  /** Saves what a button did to an email at another company; false when it couldn't be saved (the page says so, since Google was changed). */
  private async recordOther(user: User, id: string, row: OtherEmail, changes: number, action: 'ARCHIVE' | 'SUSPEND', close: CloseResult, account: Account) {
    try {
      await this.db.transaction(async em => {
        const removal = await lockOtherEmail(em, id, row.id);
        if (!removal) throw new NotFoundException();
        await saveOtherEmail(em, removal, user.id, { accountId: row.id, company: row.company, changes, result: close.result, by: 'GOOGLE', did: close.emailDone, action, parts: close.done, skipped: close.skipped,
          ...(close.result === 'DONE' ? { skippedWhy: close.skippedWhy } : { code: close.code, reason: close.reason, failed: close.failed }), requestIds: close.requestIds, domain: account.domain, ...(account.mcName ? { mc: account.mcName } : {}) });
      });
      return true;
    } catch (error) { this.logger.error(`Recording a Google action failed: ${(error as { code?: string })?.code ?? 'FAILED'}`); return false; }
  }

  /** In Google an alias finds the account it belongs to: that is somebody else's, never closed or changed for this address. */
  private notAlias(email: string, found: DirectoryUser) {
    if (found.primaryEmail.toLowerCase() !== email.trim().toLowerCase()) throw new ConflictException({ message: 'In Google this address is an alias of a different account. Don’t close that account. Check who uses it in the Admin console.', reason: 'ALIAS' });
  }
  /**
   * The one close, for a removal's main email and its emails at other companies (section 88): reads Google first, does the
   * safety parts an earlier try didn't finish, then closes. save writes the history entry, for a failure too.
   */
  private async closeInGoogle(email: string, action: 'ARCHIVE' | 'SUSPEND', account: Account, before: string[], save: (close: CloseResult) => Promise<boolean>) {
    const google = account.client;
    const found = await this.live(email, google);
    if (!found) throw new ConflictException({ message: `${email} isn’t in Google.`, reason: 'NOT_FOUND' });
    this.notAlias(email, found);
    const closed = action === 'ARCHIVE' ? 'ARCHIVED' : 'SUSPENDED';
    const parts: string[] = [...before], requestIds: string[] = [], skipped: string[] = [], why: string[] = [];
    // A safety part: tried, and skipped (named, with Google's code and reason) when it fails.
    const safety = async (name: string, run: () => Promise<{ requestId: string | null }>) => {
      if (parts.includes(name)) return;
      try { const { requestId } = await run(); parts.push(name); if (requestId) requestIds.push(requestId); }
      catch (error) { skipped.push(name); why.push(codeWords(error)); }
    };
    await safety('SIGNED_OUT', () => google.signOut(email));
    await safety('APP_PASSWORDS', () => google.removeAppPasswords(email));
    await safety('APP_ACCESS', () => google.removeAppAccess(email));
    // Already closed in Google (by hand, either way, or a try whose answer was lost): not done again, and what Google
    // shows is what is recorded (never suspended on top of archived).
    const now = stateOf(found), emailDone = isClosed(now) ? now : closed;
    if (!isClosed(now) && !parts.includes(closed)) {
      try { const { requestId } = await google.updateUser(email, action === 'ARCHIVE' ? { archived: true, orgUnitPath: UNITS.LEAVERS } : { suspended: true, orgUnitPath: UNITS.LEAVERS }); parts.push(closed); if (requestId) requestIds.push(requestId); }
      catch (error) {
        const code = codeOf(error), maybe = mayHaveLanded(error);
        const recorded = await save({ result: parts.length || maybe ? 'PARTLY' : 'FAILED', code, reason: reasonOf(error), done: parts, failed: closed, skipped, skippedWhy: why, requestIds, emailDone: null });
        if (!parts.length) refused(error, { recorded, skipped }, !maybe);
        throw new ConflictException({ message: `Done in part: ${parts.map(part => PART_WORDS[part]).join(', ')}. ${PART_WORDS[closed]} didn’t work (${codeWords(error)})${maybe ? ', or it may have been done anyway' : ''}. Try again: what worked isn’t repeated.`, reason: code, done: parts, failed: closed, skipped, recorded });
      }
    } else if (!parts.includes(emailDone)) parts.push(emailDone);
    await this.remember({ ...found, archived: emailDone === 'ARCHIVED' || found.archived, suspended: emailDone === 'SUSPENDED' || found.suspended, orgUnitPath: isClosed(now) ? found.orgUnitPath : UNITS.LEAVERS }, account);
    const recorded = await save({ result: 'DONE', done: parts, skipped, skippedWhy: why, requestIds, emailDone, code: null, reason: null, failed: null });
    return { done: parts, emailDone, skipped: skipped.map((part, index) => `${SKIP_WORDS[part]} (${why[index]})`), recorded };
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
    if (!email) throw new BadRequestException('Delete this account by hand.');
    const account = await this.use(email, 'Delete this account by hand.');
    // Section 75: an MC's Delete stays by hand (its actions are Create, Restore, Archive or Suspend and a new password).
    if (account.id) throw new ConflictException({ message: `Delete it by hand in ${possessive(account.mcName ?? 'the MC')} Admin console. Nothing was deleted.`, reason: 'BY_HAND' });
    if (this.kept(removal.profile)) throw new ConflictException('This email is handed over to someone staying: it isn’t deleted. Use Sign out and set a new password.');
    if (removal.emailAction !== 'DELETE') throw new ConflictException(`The manager chose ${removal.emailAction.toLowerCase()} for this email.`);
    // A deleted account can't forward (refused when the manager chose, and again here).
    if (removal.emailAfter === 'FORWARD') throw new ConflictException('A deleted account can’t forward new email.');
    if (this.shared(removal.profile)) throw new ConflictException('Others here still use this email: delete it by hand in the Admin console once they don’t.');
    if (dto.confirm.trim().toLowerCase() !== email.toLowerCase()) throw new BadRequestException('Type the email exactly to confirm.');
    const found = await this.live(email);
    if (!found) throw new ConflictException({ message: `${email} isn’t in Google: it may be deleted already. Check Google again with the button at the top, then update the step.`, reason: 'NOT_FOUND' });
    // Google finds an account by an alias too: an email that is only another account's alias never deletes that account.
    if (found.primaryEmail.toLowerCase() !== email.toLowerCase()) throw new ConflictException({ message: `${email} is an alias of another Google account: delete it by hand in the Admin console. Nothing was deleted.`, reason: 'ALIAS' });
    // A transfer running or done: deleting now would lose files on their way (Delete now follows instead).
    if (await this.moving(id)) throw new ConflictException({ message: 'Google is moving (or has moved) their files: use Delete now on the follow-up instead.', reason: 'MOVING' });
    if (dto.files === 'MOVE') {
      // The user decided against Google's Data Transfer (Dec 15, 2026): it needs an admin role for the whole organization.
      if (!this.driveTransfer) throw new ConflictException({ message: 'Moving Drive files isn’t set up here: if someone needs them, move them in the Admin console first, then delete. Nothing was changed.', reason: 'NO_TRANSFER' });
      return this.suspendAndMove(user, removal, email, found);
    }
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
        await em.query(`DELETE FROM google_directory_users WHERE "googleId" = $1 AND "connectionId" IS NULL`, [user.googleId]);
        // Google's reads lag a delete by a minute or so: the checklist reads this instead of asking Google straight away.
        await em.query(`INSERT INTO google_missed (email, "missedAt") VALUES ($1, now()) ON CONFLICT (email) DO UPDATE SET "missedAt" = now()`, [user.primaryEmail.toLowerCase()]);
      });
    } catch (error) { this.logger.warn(`Saving a Google action's result failed: ${(error as { code?: string })?.code ?? 'FAILED'}`); }
  }

  /**
   * Slice 3: Delete with the Drive files moved to the manager first. Now: signed out, app passwords and access removed (the
   * safety parts, skipped and named when Google refuses one, as for Archive), suspended and moved to /Leavers, then Google's
   * Data Transfer started. A DELETE_NOW follow-up waits for it; the page completes the step as Suspended, so the removal
   * finishes on its day. Try again after a transfer that didn't start skips the suspending already done.
   */
  private async suspendAndMove(user: User, removal: NonNullable<Awaited<ReturnType<GoogleActionsService['removal']>>>, email: string, found: DirectoryUser) {
    const id = removal.id;
    if (!removal.managerEmail || !this.inDomain(removal.managerEmail)) throw new ConflictException({ message: 'The manager has no Google account here to receive the files: delete them with the account, or move them by hand.', reason: 'NO_RECEIVER' });
    const [moving] = await this.db.query(`SELECT 1 FROM removal_follow_ups WHERE "removalId" = $1 AND kind = 'DELETE_NOW' AND "cancelledAt" IS NULL AND "doneAt" IS NULL AND "transferStatus" IN ('RUNNING','DONE')`, [id]);
    if (moving) throw new ConflictException({ message: 'Google is already moving their files: Delete now follows.', reason: 'MOVING' });
    const to = await this.live(removal.managerEmail);
    if (!to || stateOf(to) !== 'ACTIVE') throw new ConflictException({ message: `${removal.manager ?? 'The manager'}’s Google account isn’t active, so the files can’t go there. Nothing was changed.`, reason: 'NO_RECEIVER' });
    const parts: string[] = [], requestIds: string[] = [], skipped: string[] = [], why: string[] = [];
    const now = stateOf(found);
    if (!isClosed(now)) {
      const safety = async (name: string, run: () => Promise<{ requestId: string | null }>) => {
        try { const { requestId } = await run(); parts.push(name); if (requestId) requestIds.push(requestId); }
        catch (error) { skipped.push(name); why.push(codeWords(error)); }
      };
      await safety('SIGNED_OUT', () => this.google.signOut(email));
      await safety('APP_PASSWORDS', () => this.google.removeAppPasswords(email));
      await safety('APP_ACCESS', () => this.google.removeAppAccess(email));
      try { const { requestId } = await this.google.updateUser(email, { suspended: true, orgUnitPath: UNITS.LEAVERS }); parts.push('SUSPENDED'); if (requestId) requestIds.push(requestId); }
      catch (error) {
        const recorded = await this.record('it_removal_activity', id, user.id, { action: 'MOVE_FILES', step: 'GOOGLE_WORKSPACE', result: parts.length ? 'PARTLY' : 'FAILED', code: codeOf(error), reason: reasonOf(error), done: parts, failed: 'SUSPENDED', skipped, requestIds });
        refused(error, { recorded, done: parts }, !mayHaveLanded(error) && !parts.length);
      }
      await this.remember({ ...found, suspended: true, orgUnitPath: UNITS.LEAVERS });
    }
    let transferId: string;
    try { const started = await this.google.startDriveTransfer(found.googleId, to.googleId); transferId = started.transferId; if (started.requestId) requestIds.push(started.requestId); }
    catch (error) {
      const maybe = mayHaveLanded(error);
      // No answer: it may have started, so a Delete now waits "Check by hand" (running, no ID) and nothing can delete the account meanwhile.
      if (maybe) await this.db.query(`INSERT INTO removal_follow_ups ("removalId", kind, email, "dueOn", "transferId", "transferStatus", "transferTo") VALUES ($1, 'DELETE_NOW', $2, $3::date, NULL, 'RUNNING', $4)
        ON CONFLICT ("removalId", kind) DO UPDATE SET "transferId" = NULL, "transferStatus" = 'RUNNING', "transferTo" = EXCLUDED."transferTo", "cancelledAt" = NULL, "returnedAt" = NULL, version = removal_follow_ups.version + 1`, [id, email, usDay('latest'), removal.managerId]);
      const recorded = await this.record('it_removal_activity', id, user.id, { action: 'MOVE_FILES', step: 'GOOGLE_WORKSPACE', result: maybe ? 'UNKNOWN' : 'PARTLY', code: codeOf(error), reason: reasonOf(error), done: parts.length ? parts : ['SUSPENDED'], failed: 'TRANSFER', skipped, requestIds });
      throw new ConflictException({ message: `The account is suspended in /Leavers, but Google didn’t start moving the files (${codeWords(error)})${maybe ? ', or it may have started anyway: check the Admin console (Data transfer) before trying again' : ''}. Nothing is deleted. Try again.`, reason: codeOf(error), emailDone: 'SUSPENDED', recorded });
    }
    await this.db.query(`INSERT INTO removal_follow_ups ("removalId", kind, email, "dueOn", "transferId", "transferStatus", "transferTo") VALUES ($1, 'DELETE_NOW', $2, $3::date, $4, 'RUNNING', $5)
      ON CONFLICT ("removalId", kind) DO UPDATE SET "transferId" = EXCLUDED."transferId", "transferStatus" = 'RUNNING', "transferTo" = EXCLUDED."transferTo", "transferCheckedAt" = NULL, "transferDoneAt" = NULL,
       "cancelledAt" = NULL, "returnedAt" = NULL, version = removal_follow_ups.version + 1`, [id, email, usDay('latest'), transferId, removal.managerId]);
    const recorded = await this.record('it_removal_activity', id, user.id, { action: 'MOVE_FILES', step: 'GOOGLE_WORKSPACE', result: 'DONE', done: [...parts, 'TRANSFER_STARTED'], skipped, skippedWhy: why, requestIds });
    return { email, emailDone: 'SUSPENDED' as const, moving: true, to: removal.manager, unconfirmed: false, skipped: skipped.map(part => `${SKIP_WORDS[part]} (${why[skipped.indexOf(part)]})`), recorded };
  }

  /** A removal's Delete now follow-up, with its removal locked first (the follow-ups' lock order). */
  private async deleteNowRow(em: Pick<DataSource, 'query'>, removalId: string) {
    if (!(await em.query(`SELECT id FROM it_removal_requests WHERE id = $1 FOR UPDATE`, [removalId])).length) throw new NotFoundException();
    const [row] = await em.query(`SELECT id, email, "transferId", "transferStatus", "transferTo", "doneAt", "cancelledAt", (SELECT email FROM users WHERE id = f."transferTo") AS "toEmail"
      FROM removal_follow_ups f WHERE "removalId" = $1 AND kind = 'DELETE_NOW' FOR UPDATE`, [removalId]) as { id: string; email: string; transferId: string | null; transferStatus: string | null; transferTo: string | null; doneAt: Date | null; cancelledAt: Date | null; toEmail: string | null }[];
    return row ?? null;
  }

  /**
   * Checks Google's transfers still running (all, from the 15-minute job, or one removal's, from Check Google now). DONE makes
   * Delete now due; FAILED says nothing was deleted. A check Google can't answer leaves it running for the next one.
   */
  async checkTransfers(removalId?: string) {
    if (!await this.on()) return 0;
    const rows = await this.db.query(`SELECT id, "removalId", "transferId" FROM removal_follow_ups WHERE kind = 'DELETE_NOW' AND "transferStatus" = 'RUNNING' AND "transferId" IS NOT NULL
      ${removalId ? 'AND "removalId" = $1' : ''} ORDER BY "createdAt" LIMIT 50`, removalId ? [removalId] : []) as { id: string; removalId: string; transferId: string }[];
    let changed = 0;
    for (const row of rows) {
      let status: 'DONE' | 'FAILED' | 'RUNNING';
      try { status = await this.google.driveTransferStatus(row.transferId); } catch (error) { noteJobFailure(error); continue; }
      const [[updated]] = await this.db.query(`UPDATE removal_follow_ups SET "transferStatus" = $2::varchar, "transferCheckedAt" = now(), "transferDoneAt" = CASE WHEN $2::varchar = 'RUNNING' THEN NULL ELSE now() END,
        version = version + CASE WHEN $2::varchar = 'RUNNING' THEN 0 ELSE 1 END WHERE id = $1 AND "transferStatus" = 'RUNNING' RETURNING id`, [row.id, status]) as [{ id: string }[], number];
      if (updated && status !== 'RUNNING') {
        changed++;
        // Google's report, entered under whoever started the transfer (the activity names a person).
        const [starter] = await this.db.query(`SELECT "actorId" FROM it_removal_activity WHERE "requestId" = $1 AND event = 'GOOGLE_ACTION' AND metadata->>'action' = 'MOVE_FILES' ORDER BY "createdAt" DESC LIMIT 1`, [row.removalId]) as { actorId: string }[];
        if (starter) await this.record('it_removal_activity', row.removalId, starter.actorId, { action: 'TRANSFER', step: 'GOOGLE_WORKSPACE', result: status === 'DONE' ? 'DONE' : 'FAILED', by: 'GOOGLE' });
      }
    }
    return changed;
  }
  /** Check Google now on a removal whose files are moving (IT and administrators). */
  async checkTransferNow(user: User, id: string) {
    if (!ACTORS.includes(user.role)) throw new NotFoundException();
    await onboardingLimit(this.db, `google-transfer-check:${user.id}`, 60, 900);
    await this.checkTransfers(id);
    return removalFollowUps(this.db, id);
  }

  /**
   * Slice 3: Delete now, once Google reports the files moved (or, after a failed transfer, without them when IT chooses).
   * Refused if they came back, or Google shows the account active or outside /Leavers (nothing is deleted then). Deleted by
   * Google's ID; the follow-up is done and the removal records the email as deleted.
   */
  async deleteNow(user: User, id: string, dto: GoogleDeleteNowDto) {
    await this.allowed(user);
    // Main connection only: its own switch, never another account's (section 75).
    await this.mainOn();
    const removal = await this.removal(id);
    if (!removal) throw new NotFoundException();
    if (removal.reversedAt) throw new ConflictException({ message: 'They’re back: nothing to delete.', reason: 'BACK' });
    const pending = await this.deleteNowRow(this.db, id);
    if (!pending || pending.doneAt || pending.cancelledAt) throw new ConflictException('There is no Delete now waiting for this removal. Reload the page.');
    if (pending.transferStatus === 'RUNNING') throw new ConflictException({ message: 'Google is still moving the files. Check Google now, or wait for it.', reason: 'MOVING' });
    if (pending.transferStatus === 'FAILED' && !dto.withoutFiles) throw new ConflictException({ message: 'The transfer failed: try it again, or delete without the files.', reason: 'TRANSFER_FAILED' });
    const email = pending.email;
    if (dto.confirm.trim().toLowerCase() !== email.toLowerCase()) throw new BadRequestException('Type the email exactly to confirm.');
    const found = await this.live(email);
    // Not found isn't proof of a deletion (Google may just not show it to the workspace): IT checks and ticks it by hand.
    if (!found) throw new ConflictException({ message: `Google doesn’t show ${email} to the workspace. If it was deleted already, use I did it by hand; nothing was deleted now.`, reason: 'NOT_FOUND' });
    if (found.primaryEmail.toLowerCase() !== email.toLowerCase()) throw new ConflictException({ message: `${email} is an alias of another Google account: delete it by hand. Nothing was deleted.`, reason: 'ALIAS' });
    if (!isClosed(stateOf(found)) || found.orgUnitPath !== UNITS.LEAVERS) throw new ConflictException({ message: `Google shows ${email} ${isClosed(stateOf(found)) ? `in ${found.orgUnitPath}` : 'active'}, not suspended in /Leavers. Nothing was deleted.`, reason: 'NOT_CLOSED' });
    // Read again right before deleting: a rehire or Undo leaving in the meantime cancels it.
    const [still] = await this.db.query(`SELECT r."reversedAt" IS NULL AND f."cancelledAt" IS NULL AND f."doneAt" IS NULL AS ok FROM it_removal_requests r JOIN removal_follow_ups f ON f."removalId" = r.id AND f.kind = 'DELETE_NOW' WHERE r.id = $1`, [id]) as { ok: boolean }[];
    if (!still?.ok) throw new ConflictException({ message: 'They’re back, or this was just done: nothing was deleted. Reload the page.', reason: 'BACK' });
    let requestId: string | null = null, unconfirmed = false;
    try { ({ requestId } = await this.google.deleteUser(found.googleId)); }
    catch (error) {
      if (!mayHaveLanded(error)) {
        const recorded = await this.record('it_removal_activity', id, user.id, { action: 'DELETE', step: 'GOOGLE_WORKSPACE', result: 'FAILED', code: codeOf(error), reason: reasonOf(error) });
        refused(error, { recorded });
      }
      unconfirmed = !await this.readBack(email, again => again === null);
    }
    if (unconfirmed) {
      await this.record('it_removal_activity', id, user.id, { action: 'DELETE', step: 'GOOGLE_WORKSPACE', result: 'UNKNOWN', requestId });
      throw new ConflictException({ message: 'Google didn’t confirm the deletion. Look for the account in the Admin console before trying again.', reason: 'UNKNOWN' });
    }
    await this.forget(found);
    const files = pending.transferStatus === 'DONE' ? 'MOVED' : 'DELETED';
    await this.finishDeleteNow(id, user.id);
    await this.record('it_removal_activity', id, user.id, { action: 'DELETE', step: 'GOOGLE_WORKSPACE', result: 'DONE', from: stateOf(found), files, requestId });
    return removalFollowUps(this.db, id);
  }

  /** The workspace's side of a deletion after the transfer: the follow-up done and the email recorded as deleted (idempotent). */
  private async finishDeleteNow(id: string, actorId: string) {
    await this.db.transaction(async em => {
      const row = await this.deleteNowRow(em, id);
      if (!row || row.doneAt) return;
      await em.query(`UPDATE removal_follow_ups SET "doneAt" = now(), "doneBy" = $2, version = version + 1 WHERE id = $1`, [row.id, actorId]);
      await em.query(`UPDATE it_removal_requests SET "emailDone" = 'DELETED', version = version + 1, "updatedAt" = now() WHERE id = $1`, [id]);
      await em.query(`INSERT INTO it_removal_activity ("requestId","actorId",event,metadata) VALUES ($1,$2,'FOLLOW_UP_DONE',$3)`, [id, actorId, { kind: 'DELETE_NOW', deleted: true }]);
    });
  }

  /** Slice 3: Try the transfer again after Google reported it failed (files already moved stay with the manager). */
  async retryTransfer(user: User, id: string) {
    await this.allowed(user);
    await this.mainOn();
    const removal = await this.removal(id);
    if (!removal) throw new NotFoundException();
    if (removal.reversedAt) throw new ConflictException({ message: 'They’re back: nothing to move.', reason: 'BACK' });
    const pending = await this.deleteNowRow(this.db, id);
    if (!pending || pending.doneAt || pending.cancelledAt || pending.transferStatus !== 'FAILED') throw new ConflictException('Only a failed transfer can be tried again. Reload the page.');
    const from = await this.live(pending.email), to = pending.toEmail ? await this.live(pending.toEmail) : null;
    if (!from || from.primaryEmail.toLowerCase() !== pending.email.toLowerCase()) throw new ConflictException({ message: `${pending.email} isn’t in Google any more.`, reason: 'NOT_FOUND' });
    if (!to || stateOf(to) !== 'ACTIVE') throw new ConflictException({ message: 'The receiving manager’s Google account isn’t active, so the files can’t go there.', reason: 'NO_RECEIVER' });
    // Claimed first (FAILED → RUNNING with no ID), so a second press finds it taken; a start Google refuses puts it back.
    const [[claimed]] = await this.db.query(`UPDATE removal_follow_ups SET "transferStatus" = 'RUNNING', "transferId" = NULL, "transferCheckedAt" = NULL, "transferDoneAt" = NULL, version = version + 1
      WHERE id = $1 AND "transferStatus" = 'FAILED' AND "doneAt" IS NULL AND "cancelledAt" IS NULL RETURNING id`, [pending.id]) as [{ id: string }[], number];
    if (!claimed) throw new ConflictException('Someone already tried it again. Reload the page.');
    let transferId: string;
    try { ({ transferId } = await this.google.startDriveTransfer(from.googleId, to.googleId)); }
    catch (error) {
      // Refused for sure: back to FAILED. No answer: it may have started, so it stays running without an ID until IT checks the Admin console.
      if (!mayHaveLanded(error)) await this.db.query(`UPDATE removal_follow_ups SET "transferStatus" = 'FAILED', version = version + 1 WHERE id = $1`, [pending.id]);
      const recorded = await this.record('it_removal_activity', id, user.id, { action: 'MOVE_FILES', step: 'GOOGLE_WORKSPACE', result: mayHaveLanded(error) ? 'UNKNOWN' : 'FAILED', code: codeOf(error), reason: reasonOf(error) });
      refused(error, { recorded });
    }
    await this.db.query(`UPDATE removal_follow_ups SET "transferId" = $2 WHERE id = $1`, [pending.id, transferId]);
    await this.record('it_removal_activity', id, user.id, { action: 'MOVE_FILES', step: 'GOOGLE_WORKSPACE', result: 'DONE', done: ['TRANSFER_STARTED'] });
    return removalFollowUps(this.db, id);
  }

  /**
   * Section 83: Add to or Remove from the Dispatch group, from its checklist step. Add: a dispatcher's setup or restore,
   * as a member only. Remove: a removal on or after the last day. Reads Google first (already matching changes nothing and
   * says so), never changes an owner's or manager's membership, then reads the group again to confirm. The page completes
   * the step through the usual task route, as for the other buttons.
   */
  async group(user: User, kind: 'setup' | 'removal', id: string, dto: GoogleGroupDto) {
    await this.allowed(user);
    if ((kind === 'setup') !== (dto.action === 'ADD')) throw new BadRequestException('A setup adds to the Dispatch group; a removal removes from it.');
    let email: string | null | undefined, table: 'it_onboarding_activity' | 'it_removal_activity';
    if (kind === 'setup') {
      const setup = await this.setup(id);
      if (!setup) throw new NotFoundException();
      if (!setup.open || setup.groupStep === null || setup.groupStep === 'COMPLETED') throw new ConflictException('This setup has no open Dispatch group step.');
      email = setup.companyEmail;
      if (!email) throw new BadRequestException('Record the company email on the Google Workspace step first.');
      if (this.unitOf(setup) !== UNITS.DISPATCH) throw new ConflictException({ message: 'Only dispatchers belong in the Dispatch group.', reason: 'NOT_DISPATCHER' });
      table = 'it_onboarding_activity';
    } else {
      const removal = await this.removal(id);
      if (!removal) throw new NotFoundException();
      if (!removal.open || removal.groupStep === null || removal.groupStep === 'COMPLETED') throw new ConflictException('This removal has no open Dispatch group step.');
      if (removalScheduled(removal, usDay('latest'))) throw new ConflictException('This removal isn’t due yet.');
      email = removal.profile.companyEmail;
      if (!email) throw new BadRequestException('Change the Dispatch group by hand.');
      if (this.kept(removal.profile)) throw new ConflictException('This email is handed over to someone staying: change the Dispatch group by hand if it should.');
      table = 'it_removal_activity';
    }
    const record = (metadata: Record<string, string | boolean | null>, account: Pick<Account, 'domain' | 'mcName'>) => this.record(table, id, user.id, metadata, account);
    return this.groupResult(email, dto.action, await this.changeGroup(email, dto.action, (error, account) => record({ action: `GROUP_${dto.action}`, step: 'DISPATCH_GROUP', result: 'FAILED', code: codeOf(error), reason: reasonOf(error) }, account)), record);
  }
  /** Writes a confirmed (or unconfirmed) group change's history entry and says how it went. */
  private async groupResult(email: string, action: 'ADD' | 'REMOVE', result: GroupChange, record: (metadata: Record<string, string | boolean | null>, account: Pick<Account, 'domain' | 'mcName'>) => Promise<boolean>) {
    const recorded = await record({ action: `GROUP_${action}`, step: 'DISPATCH_GROUP', group: result.group, result: result.unconfirmed ? 'UNKNOWN' : 'DONE', already: result.already, requestId: result.requestId }, result.account);
    return { email, group: result.group, done: result.unconfirmed ? null : action === 'ADD' ? 'ADDED' as const : 'REMOVED' as const, already: result.already, unconfirmed: result.unconfirmed, recorded };
  }
  /**
   * Section 83 slice 2: Add or Remove from Accounts register › Compared with Google, for a row the comparison worked out
   * just now (GroupChecks.compareGroup finds it): Add on Not in Dispatch group, Remove on In group, shouldn't be. Recorded in
   * the person's History (a dispatcher's, or a staff sign-in's); with nobody here, in the history of the one who pressed it.
   */
  async compareGroup(user: User, row: { email: string; account: string; here: { memberId?: string; userId?: string } | null }, action: 'ADD' | 'REMOVE') {
    await this.allowed(user);
    const target = await this.groupTarget(row.email);
    // The row's own Google account only: an outside member of a group (another company's address) stays by hand.
    if (!target || (target.account.id ?? 'main') !== row.account) throw new ConflictException({ message: 'The Dispatch group buttons don’t reach this email: change it by hand in the Admin console.', reason: 'GROUP_OFF' });
    const record = async (metadata: Record<string, string | boolean | null>, account: Pick<Account, 'domain' | 'mcName'>) => {
      const entry = { ...metadata, from: 'COMPARE', domain: account.domain, ...(account.mcName ? { mc: account.mcName } : {}) };
      try {
        if (row.here?.memberId) await this.db.query(`INSERT INTO dispatch_events ("memberId", event, "actorId", metadata) VALUES ($1, 'GOOGLE_ACTION', $2, $3)`, [row.here.memberId, user.id, JSON.stringify(entry)]);
        // A staff member's security history keeps no addresses (mfa.entity.ts): the group's address is left out there.
        else await this.db.query(`INSERT INTO staff_security_events ("userId", "actorId", type, metadata) VALUES ($1, $2, $3, $4)`, [row.here?.userId ?? user.id, user.id, SecurityEventType.GOOGLE_GROUP_CHANGED, JSON.stringify({ ...entry, group: undefined, someoneElse: !row.here?.userId })]);
        return true;
      } catch (error) { this.logger.error(`Recording a Google action failed: ${(error as { code?: string })?.code ?? 'FAILED'}`); return false; }
    };
    return this.groupResult(row.email, action, await this.changeGroup(row.email, action, (error, account) => record({ action: `GROUP_${action}`, result: 'FAILED', code: codeOf(error), reason: reasonOf(error) }, account), target), record);
  }
  /**
   * One change to a company's Dispatch group, through that company's own connection. Refuses (409, nothing changed) while
   * the buttons can't run, for an email no connection here acts for, for an owner or manager of the group, and when Google
   * refuses; a refusal that says the workspace isn't a Manager any more clears that company's test pass, so the buttons hide
   * until an administrator fixes it and tests again.
   */
  private async changeGroup(email: string, action: 'ADD' | 'REMOVE', failed?: (error: unknown, account: Pick<Account, 'domain' | 'mcName'>) => Promise<unknown>, found?: GroupTarget): Promise<GroupChange> {
    const target = found ?? await this.groupTarget(email);
    if (!target) {
      if (!isAccount(await this.account(email))) throw new ConflictException({ message: 'No Google connection here acts for this email’s company: change the Dispatch group by hand.', reason: 'OTHER_DOMAIN' });
      throw new ConflictException({ message: 'The Dispatch group buttons aren’t set up: change it by hand in the Admin console, then update the step.', reason: 'GROUP_OFF' });
    }
    const { account, group } = target, google = account.client;
    const fail = async (error: unknown, reading = false): Promise<never> => {
      await failed?.(error, account);
      // Not a Manager any more (removed from the group, made a member, or the Cloud Identity API turned off).
      if (codeOf(error) === 'HTTP_403' || codeOf(error) === 'NO_GROUP') {
        if (account.id) await this.db.query(`UPDATE google_connections SET "groupManagePassedAt" = NULL WHERE id = $1`, [account.id]);
        else await this.db.query(`UPDATE google_settings SET "groupManagePassedAt" = NULL WHERE id = 1`);
        throw new ConflictException({ message: `Google refused: the workspace isn’t a Manager of ${group} (or the Cloud Identity API is off). An administrator adds it as Manager in the Admin console, then runs Test connection. Nothing was changed.`, reason: 'GROUP_NOT_MANAGER' });
      }
      // Already a member, said by Google, and the read again didn't confirm it: a group's words, not an account's.
      if (codeOf(error) === 'HTTP_409') throw new ConflictException({ message: 'Google says they’re already in the group, but reading it again didn’t confirm it. Check Google again before trying again.', reason: 'HTTP_409' });
      // A failure while only reading never changed anything.
      refused(error, {}, reading || !mayHaveLanded(error));
    };
    const done = (result: Omit<GroupChange, 'group' | 'account'>): GroupChange => ({ ...result, group, account });
    // The Google user first: its primary address is what Cloud Identity knows (a recorded alias would look like "not a member").
    let person: DirectoryUser | null;
    try { person = await google.getUser(email); } catch (error) { return fail(error, true); }
    // Google takes a deleted account out of every group itself: Remove finds it already out.
    if (!person && action === 'REMOVE') return done({ already: true, unconfirmed: false, requestId: null });
    if (!person) throw new ConflictException({ message: `${email} isn’t a user in Google. Nothing was changed.`, reason: 'NOT_FOUND' });
    // Only an active user is added (never a suspended or archived account, or another group that happens to have this address).
    if (action === 'ADD' && stateOf(person) !== 'ACTIVE') throw new ConflictException({ message: `${email} isn’t active in Google, so it isn’t added to the Dispatch group. Nothing was changed.`, reason: 'NOT_ACTIVE' });
    const primary = person.primaryEmail.toLowerCase();
    let name: string | null = null, membership: GroupMembership | null = null;
    try {
      name = await google.groupName(group);
      if (!name) throw new GoogleError('NO_GROUP');
      membership = await google.membership(name, primary);
    } catch (error) { return fail(error, true); }
    if (membership?.roles.some(role => role === 'MANAGER' || role === 'OWNER')) throw new ConflictException({ message: `${email} manages this group. Change it by hand in the Admin console.`, reason: 'GROUP_MANAGER' });
    // In the group, but not directly (through a group inside it): the workspace changes direct memberships only.
    if (action === 'REMOVE' && !membership) {
      // Cloud Identity finds no direct membership: the Directory must agree they're out before "already out" is said.
      let still: boolean | null;
      try { still = await google.isMember(group, primary); } catch (error) { return fail(error, true); }
      if (still) throw new ConflictException({ message: `Google still lists ${email} in ${group} (perhaps through another group). Nothing was changed: change it by hand in the Admin console.`, reason: 'GROUP_NESTED' });
    }
    // Already as asked (by hand, or an earlier try whose answer was lost): nothing changes in Google, and the step can be completed.
    if (action === 'ADD' ? !!membership : !membership) { await this.rememberMember(target, primary, action === 'ADD'); return done({ already: true, unconfirmed: false, requestId: null }); }
    const matches = async () => { const now = await google.membership(name, primary).catch(() => undefined); return now !== undefined && (action === 'ADD' ? !!now : !now); };
    const readBack = async () => {
      for (let attempt = 0; attempt < READ_BACK_TRIES; attempt++) {
        if (attempt) await new Promise(wait => setTimeout(wait, READ_BACK_GAP_MS));
        if (await matches()) return true;
      }
      return false;
    };
    let requestId: string | null = null, unconfirmed = false, already = false;
    try {
      const answer = action === 'ADD' ? await google.addMember(name, primary) : await google.removeMember(membership!.name);
      requestId = answer.requestId;
      // Cloud Identity answers with an operation; one not finished yet is read back before anything is said.
      if ((answer.body as { done?: unknown }).done === false) unconfirmed = !await readBack();
    } catch (error) {
      // Someone did it by hand between the read and the change: Google says so, and the group is read again to be sure.
      const race = (action === 'ADD' && codeOf(error) === 'HTTP_409') || (action === 'REMOVE' && codeOf(error) === 'HTTP_404');
      if (race && await matches()) already = true;
      else if (!mayHaveLanded(error)) return fail(error);
      // No readable answer: read the group again before saying anything.
      else unconfirmed = !await readBack();
    }
    if (!unconfirmed) await this.rememberMember(target, primary, action === 'ADD');
    return done({ already, unconfirmed, requestId });
  }
  /** Archive or Suspend's tick: removes them from the Dispatch group and says how it went, never throwing (the account is closed already). */
  private async alsoRemove(email: string, record: (metadata: Record<string, string | boolean | null>, account: Pick<Account, 'domain' | 'mcName'>) => Promise<boolean>, target?: GroupTarget): Promise<{ done: 'REMOVED' | null; already?: boolean; unconfirmed?: boolean; message?: string; reason?: string }> {
    try {
      const result = await this.changeGroup(email, 'REMOVE', (error, account) => record({ action: 'GROUP_REMOVE', step: 'DISPATCH_GROUP', result: 'FAILED', code: codeOf(error), reason: reasonOf(error) }, account), target);
      const { done, already, unconfirmed } = await this.groupResult(email, 'REMOVE', result, record);
      return { done: done === 'REMOVED' ? done : null, already, unconfirmed };
    } catch (error) {
      const { message, reason } = (error as { response?: { message?: unknown; reason?: unknown } }).response ?? {};
      return { done: null, message: typeof message === 'string' ? message : 'Google didn’t remove them from the Dispatch group.', ...(typeof reason === 'string' ? { reason } : {}) };
    }
  }
  /**
   * A confirmed group change is written into the saved reading at once (as remember does), while that group is still the
   * one read for that company (and an MC's connection is still live with the same key).
   */
  private async rememberMember({ account, group }: GroupTarget, email: string, member: boolean) {
    try {
      await this.db.transaction(async em => {
        await em.query(`SELECT pg_advisory_xact_lock($1)`, [READ_LOCK]);
        if (!await this.stillLive(em, account)) return;
        const [settings] = await (account.id
          ? em.query(`SELECT "dispatchGroup", "groupReadAt" FROM google_connections WHERE id = $1 FOR SHARE`, [account.id])
          : em.query(`SELECT "dispatchGroup", "groupReadAt" FROM google_settings WHERE id = 1 FOR SHARE`)) as { dispatchGroup: string | null; groupReadAt: Date | null }[];
        if (!settings?.groupReadAt || settings.dispatchGroup !== group) return;
        const key = email.toLowerCase();
        const [user] = await em.query(`SELECT "primaryEmail", aliases FROM google_directory_users WHERE "connectionId" IS NOT DISTINCT FROM $2::uuid AND ("primaryEmail" = $1 OR aliases @> ARRAY[$1]::varchar[])`, [key, account.id]) as { primaryEmail: string; aliases: string[] }[];
        const all = user ? [user.primaryEmail, ...user.aliases] : [key];
        await em.query(`DELETE FROM google_group_members WHERE "connectionId" IS NOT DISTINCT FROM $2::uuid AND email = ANY($1::varchar[])`, [all, account.id]);
        if (member) await em.query(`INSERT INTO google_group_members (email, "readAt", "connectionId") VALUES ($1, now(), $2) ON CONFLICT DO NOTHING`, [user?.primaryEmail ?? key, account.id]);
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
    if (!email || !this.kept(removal.profile)) throw new ConflictException('This is offered only for an email handed over to someone staying.');
    const account = await this.use(email, 'Set a new password for this account by hand.');
    if (!await this.live(email, account.client)) throw new ConflictException({ message: `${email} isn’t in Google.`, reason: 'NOT_FOUND' });
    const password = generatePassword(), requestIds: string[] = [], skipped: string[] = [], why: string[] = [];
    // Signing out is a safety part, as for Archive: one Google refuses is skipped and named; the new password still matters.
    try { const out = await account.client.signOut(email); if (out.requestId) requestIds.push(out.requestId); }
    catch (error) { skipped.push('SIGNED_OUT'); why.push(codeWords(error)); }
    try {
      const set = await account.client.updateUser(email, { password, changePasswordAtNextLogin: true }); if (set.requestId) requestIds.push(set.requestId);
    } catch (error) {
      // The password change got no readable answer: it may be the account's now, so it is shown (as Create does), marked
      // unconfirmed, and never called not set. Google can't be read back for a password.
      if (mayHaveLanded(error)) {
        const recorded = await this.record('it_removal_activity', id, user.id, { action: 'NEW_PASSWORD', step: 'GOOGLE_WORKSPACE', result: 'UNKNOWN', code: codeOf(error), done: skipped.length ? [] : ['SIGNED_OUT'], skipped, requestIds }, account);
        return { email, password, unconfirmed: true, skipped: skipped.map((part, index) => `${SKIP_WORDS[part]} (${why[index]})`), recorded };
      }
      const out = !skipped.length;
      const recorded = await this.record('it_removal_activity', id, user.id, { action: 'NEW_PASSWORD', step: 'GOOGLE_WORKSPACE', result: out ? 'PARTLY' : 'FAILED', code: codeOf(error), reason: reasonOf(error), done: out ? ['SIGNED_OUT'] : [], skipped, requestIds }, account);
      if (out) throw new ConflictException({ message: `Signed out everywhere, but Google refused the new password (${codeWords(error)}). Try again.`, reason: codeOf(error), done: ['SIGNED_OUT'], recorded });
      refused(error, { recorded });
    }
    const recorded = await this.record('it_removal_activity', id, user.id, { action: 'NEW_PASSWORD', step: 'GOOGLE_WORKSPACE', result: 'DONE', skipped, skippedWhy: why, requestIds }, account);
    return { email, password, unconfirmed: false, skipped: skipped.map((part, index) => `${SKIP_WORDS[part]} (${why[index]})`), recorded };
  }
}
