import { BadRequestException, ConflictException, HttpException, Injectable, Logger, NotFoundException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { IsIn, IsString, Matches, MaxLength, MinLength } from 'class-validator';
import { DataSource } from 'typeorm';
import { generatePassword } from '../auth/password';
import { removalScheduled, type EmailAction, type RemovalProfile } from '../it/it.entity';
import { onboardingLimit } from '../onboarding/rate-limit';
import { usDay } from '../safety/screening-rules';
import { Role, type User } from '../users/user.entity';
import { GoogleClient, GoogleError, type DirectoryUser } from './google.client';

/**
 * Section 71 part 3, one-click actions on IT's checklists (approved Dec 11, 2026, with Google write access for the main
 * domain). Part A: Create in Google (a setup), Restore (someone coming back), Archive or Suspend (a removal, following the
 * manager's choice) and Sign out and set a new password (an email kept for someone staying). Nothing runs by itself: IT or
 * an administrator presses a button and confirms. Each action reads Google first, so Try again never repeats a change, does
 * its parts in order and says which worked, and is written in the checklist's activity (GOOGLE_ACTION: the action, the
 * step, the result, a safe code and Google's request ID; never a password). The page then records the step through the
 * usual task route, so the checklist's rules are unchanged. Temporary passwords are shown once and never stored, logged or
 * emailed. Delete, moving Drive files and the follow-ups are part B; Dispatch group membership and forwarding stay by hand.
 */
export const UNITS = { DISPATCH: '/Dispatch', SUPPORT: '/Support', LEAVERS: '/Leavers' } as const;
const ACTORS = [Role.IT_SPECIALIST, Role.SYSTEM_ADMIN];
const NAME = /^[\p{L}][\p{L}' .-]*$/u;
export class GoogleCreateDto {
  @IsString() @MinLength(1) @MaxLength(60) @Matches(NAME, { message: 'Use letters only in the first name.' }) givenName!: string;
  @IsString() @MinLength(1) @MaxLength(60) @Matches(NAME, { message: 'Use letters only in the last name.' }) familyName!: string;
}
export class GoogleCloseDto {
  @IsIn(['ARCHIVE', 'SUSPEND']) action!: 'ARCHIVE' | 'SUSPEND';
}
/** What a checklist's Google Workspace step offers now (computed for IT and administrators only). */
export interface GoogleOffers {
  create?: { email: string; givenName: string; familyName: string; unit: string };
  restore?: { email: string; unit: string };
  close?: { email: string; action: 'ARCHIVE' | 'SUSPEND' };
  reset?: { email: string };
  /** Why a button that would be expected isn't offered: LICENSES (not confirmed), SCHEDULED (removal not due), DELETE (part B). */
  waiting?: 'LICENSES' | 'SCHEDULED' | 'DELETE';
}
type State = 'ACTIVE' | 'SUSPENDED' | 'ARCHIVED' | 'NOT_FOUND';
const stateOf = (user: Pick<DirectoryUser, 'suspended' | 'archived'> | null): State => !user ? 'NOT_FOUND' : user.archived ? 'ARCHIVED' : user.suspended ? 'SUSPENDED' : 'ACTIVE';
/** What a failed call says on the page: the safe code only, worded for IT. */
function refused(error: unknown, nothingChanged = true): never {
  const code = error instanceof GoogleError ? error.code : 'FAILED';
  const words: Record<string, string> = {
    HTTP_403: 'Google refused: the workspace’s admin role doesn’t allow this for this account (it changes users in /Dispatch, /Support and /Leavers only).',
    HTTP_412: 'Google refused: no license is free for this. Check licenses in the Admin console.',
    HTTP_409: 'Google says this account already exists.',
    TIMEOUT: 'Google didn’t answer in time.', NETWORK: 'Google couldn’t be reached.' };
  throw new HttpException({ message: `${words[code] ?? `Google refused (${code}).`} ${nothingChanged ? 'Nothing was changed.' : ''}`.trim(), reason: code }, 502);
}

@Injectable()
export class GoogleActionsService {
  private readonly logger = new Logger('GoogleActions');
  constructor(private readonly db: DataSource, private readonly google: GoogleClient, private readonly config: ConfigService) {}

  private inDomain(email: string) { return !!this.google.domain && email.toLowerCase().endsWith(`@${this.google.domain}`); }
  private async settings() {
    const [row] = await this.db.query(`SELECT "actionsOn", "licensesConfirmedAt" FROM google_settings WHERE id = 1`) as { actionsOn: boolean; licensesConfirmedAt: Date | null }[];
    return row;
  }
  /** Whether actions run at all: switched on and connected. */
  async on() { return this.google.connected && !!(await this.settings())?.actionsOn; }

  private async setup(id: string) {
    const [row] = await this.db.query(`SELECT r.id, r.purpose, r.profile, r."companyEmail", r."completedAt" IS NULL AND r."cancelledAt" IS NULL AS open,
      (SELECT status FROM it_onboarding_tasks t WHERE t."requestId" = r.id AND t.key = 'GOOGLE_WORKSPACE') AS step,
      (SELECT m.position FROM dispatch_members m WHERE m.id = r."memberId" OR (r."memberId" IS NULL AND m."applicationId" = r."applicationId") LIMIT 1) AS position
      FROM it_onboarding_requests r WHERE r.id = $1`, [id]) as { id: string; purpose: string; profile: { preferredAmericanFirstName?: string | null; preferredAmericanLastName?: string | null };
      companyEmail: string | null; open: boolean; step: string | null; position: string | null }[];
    return row ?? null;
  }
  private unitOf(setup: { purpose: string; position: string | null }) { return setup.purpose === 'SUPPORT' || setup.position === 'SUPPORT' ? UNITS.SUPPORT : UNITS.DISPATCH; }
  private async removal(id: string) {
    const [row] = await this.db.query(`SELECT id, profile, "emailAction", "dueOn"::text AS "dueOn", "removeNowAt", "completedAt", "completedAt" IS NULL AND "cancelledAt" IS NULL AND "reversedAt" IS NULL AS open,
      (SELECT status FROM it_removal_tasks t WHERE t."requestId" = r.id AND t.key = 'GOOGLE_WORKSPACE') AS step FROM it_removal_requests r WHERE id = $1`, [id]) as
      { id: string; profile: RemovalProfile; emailAction: EmailAction; dueOn: string; removeNowAt: Date | null; completedAt: Date | null; open: boolean; step: string | null }[];
    return row ?? null;
  }
  /** An email someone staying still uses (handed over or shared) is never closed by a button (sections 35 and 40). */
  private kept(profile: RemovalProfile) { return !!profile.shared?.usedBy.some(item => item.kind === 'EMAIL'); }

  /** What the Google Workspace step offers, from the checklist and what Google says now (the checks' read). */
  async offers(user: User, kind: 'setup' | 'removal' | 'leave', id: string, state: State | null): Promise<GoogleOffers | null> {
    if (!ACTORS.includes(user.role) || kind === 'leave' || state === null || !await this.on()) return null;
    if (kind === 'setup') {
      const setup = await this.setup(id);
      if (!setup?.open || setup.step === 'COMPLETED' || !setup.companyEmail || !this.inDomain(setup.companyEmail)) return {};
      const unit = this.unitOf(setup);
      if (state === 'NOT_FOUND') {
        if (!(await this.settings()).licensesConfirmedAt) return { waiting: 'LICENSES' };
        return { create: { email: setup.companyEmail, givenName: setup.profile.preferredAmericanFirstName ?? '', familyName: setup.profile.preferredAmericanLastName ?? '', unit } };
      }
      if ((state === 'ARCHIVED' || state === 'SUSPENDED') && (setup.purpose === 'REHIRE' || setup.purpose === 'RESTORE')) return { restore: { email: setup.companyEmail, unit } };
      return {};
    }
    const removal = await this.removal(id);
    const email = removal?.profile.companyEmail;
    if (!removal?.open || removal.step === 'COMPLETED' || !email || !this.inDomain(email) || state === 'NOT_FOUND') return {};
    if (removalScheduled(removal, usDay('latest'))) return { waiting: 'SCHEDULED' };
    if (this.kept(removal.profile)) return state === 'ACTIVE' ? { reset: { email } } : {};
    if (removal.emailAction === 'DELETE') return { waiting: 'DELETE' };
    const done = removal.emailAction === 'ARCHIVE' ? state === 'ARCHIVED' : state === 'SUSPENDED';
    return done ? {} : { close: { email, action: removal.emailAction } };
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
  private async record(table: 'it_onboarding_activity' | 'it_removal_activity', requestId: string, actorId: string, metadata: Record<string, string | string[] | boolean | null>) {
    await this.db.query(`INSERT INTO ${table} ("requestId", "actorId", event, metadata) VALUES ($1, $2, 'GOOGLE_ACTION', $3)`, [requestId, actorId, JSON.stringify(metadata)])
      .catch((error: unknown) => this.logger.error(`Recording a Google action failed: ${(error as { code?: string })?.code ?? 'FAILED'}`));
  }

  /** Create in Google: the setup's recorded company email, the American name, their unit, a temporary password shown once. */
  async create(user: User, id: string, dto: GoogleCreateDto) {
    await this.allowed(user);
    const setup = await this.setup(id);
    if (!setup) throw new NotFoundException();
    if (!setup.open || setup.step === 'COMPLETED') throw new ConflictException('This setup’s Google Workspace step is already done.');
    const email = setup.companyEmail;
    if (!email) throw new BadRequestException('Record the company email on the Google Workspace step first.');
    if (!this.inDomain(email)) throw new BadRequestException('This email is at another company’s Google account: create it by hand.');
    if (!(await this.settings()).licensesConfirmedAt) throw new BadRequestException('An administrator hasn’t confirmed that /Dispatch and /Support get licenses automatically.');
    // Checked again right before creating, so Try again never makes a second account.
    if (await this.live(email)) throw new ConflictException({ message: `${email} already exists in Google. Nothing was created.`, reason: 'EXISTS' });
    const unit = this.unitOf(setup), password = generatePassword();
    let requestId: string | null = null;
    try { ({ requestId } = await this.google.createUser({ primaryEmail: email, givenName: dto.givenName.trim(), familyName: dto.familyName.trim(), password, orgUnitPath: unit })); }
    catch (error) {
      // No answer: Google is read again before anything is said. Created with this password, so it's shown as usual.
      if (!(error instanceof GoogleError && (error.code === 'TIMEOUT' || error.code === 'NETWORK')) || !await this.google.getUser(email).catch(() => null)) {
        await this.record('it_onboarding_activity', id, user.id, { action: 'CREATE', step: 'GOOGLE_WORKSPACE', result: 'FAILED', code: error instanceof GoogleError ? error.code : 'FAILED' });
        refused(error);
      }
    }
    await this.record('it_onboarding_activity', id, user.id, { action: 'CREATE', step: 'GOOGLE_WORKSPACE', result: 'DONE', unit, requestId });
    return { email, unit, password };
  }

  /** Restore: someone coming back. Un-archives or un-suspends, moves them back to their unit, a new temporary password. */
  async restore(user: User, id: string) {
    await this.allowed(user);
    const setup = await this.setup(id);
    if (!setup) throw new NotFoundException();
    if (!setup.open || setup.step === 'COMPLETED' || (setup.purpose !== 'REHIRE' && setup.purpose !== 'RESTORE')) throw new ConflictException('Restore is offered only on a rehire or restore checklist whose Google Workspace step isn’t done.');
    const email = setup.companyEmail;
    if (!email || !this.inDomain(email)) throw new BadRequestException('Restore this account by hand.');
    const found = await this.live(email);
    // Deleted (not in Google any more): a deleted account under 20 days old is restored by hand; an older one is created again.
    if (!found) throw new ConflictException({ message: `${email} isn’t in Google: restore a recently deleted user in the Admin console (Users › Recently deleted), or create it again.`, reason: 'NOT_FOUND' });
    const unit = this.unitOf(setup), password = generatePassword();
    let requestId: string | null = null;
    try { ({ requestId } = await this.google.updateUser(email, { archived: false, suspended: false, orgUnitPath: unit, password, changePasswordAtNextLogin: true })); }
    catch (error) {
      const again = error instanceof GoogleError && (error.code === 'TIMEOUT' || error.code === 'NETWORK') ? await this.google.getUser(email).catch(() => null) : null;
      // No answer, and Google shows it active in the unit: it worked, with this password.
      if (!(again && stateOf(again) === 'ACTIVE' && again.orgUnitPath === unit)) {
        await this.record('it_onboarding_activity', id, user.id, { action: 'RESTORE', step: 'GOOGLE_WORKSPACE', result: 'FAILED', code: error instanceof GoogleError ? error.code : 'FAILED' });
        refused(error);
      }
    }
    await this.record('it_onboarding_activity', id, user.id, { action: 'RESTORE', step: 'GOOGLE_WORKSPACE', result: 'DONE', unit, from: stateOf(found), requestId });
    return { email, unit, password };
  }

  /**
   * Archive or Suspend, as the manager chose: signs them out everywhere, removes app passwords and the apps they gave access
   * to, then archives or suspends and moves them to /Leavers. Done in order and safe to repeat; a failure stops there and
   * says which parts worked.
   */
  async close(user: User, id: string, dto: GoogleCloseDto) {
    await this.allowed(user);
    const removal = await this.removal(id);
    if (!removal) throw new NotFoundException();
    const email = removal.profile.companyEmail;
    if (!removal.open || removal.step === 'COMPLETED') throw new ConflictException('This removal’s Google Workspace step is already done.');
    if (removalScheduled(removal, usDay('latest'))) throw new ConflictException('This removal isn’t due yet.');
    if (!email || !this.inDomain(email)) throw new BadRequestException('Close this account by hand.');
    if (this.kept(removal.profile)) throw new ConflictException('Someone staying uses this email: it isn’t closed. Use Sign out and set a new password.');
    if (removal.emailAction !== dto.action) throw new ConflictException(`The manager chose ${removal.emailAction.toLowerCase()} for this email.`);
    const found = await this.live(email);
    if (!found) throw new ConflictException({ message: `${email} isn’t in Google.`, reason: 'NOT_FOUND' });
    const parts: string[] = [], requestIds: string[] = [];
    const step = async (name: string, run: () => Promise<{ requestId: string | null }>) => {
      try { const { requestId } = await run(); parts.push(name); if (requestId) requestIds.push(requestId); }
      catch (error) {
        const code = error instanceof GoogleError ? error.code : 'FAILED';
        await this.record('it_removal_activity', id, user.id, { action: dto.action, step: 'GOOGLE_WORKSPACE', result: parts.length ? 'PARTLY' : 'FAILED', code, done: parts, failed: name, requestIds });
        if (!parts.length) refused(error);
        throw new HttpException({ message: `Done in part: ${parts.map(part => PART_WORDS[part]).join(', ')}. ${PART_WORDS[name]} didn’t work (${code}). Try again: what worked isn’t repeated.`, reason: code, done: parts, failed: name }, 502);
      }
    };
    await step('SIGNED_OUT', () => this.google.signOut(email));
    await step('APP_PASSWORDS', () => this.google.removeAppPasswords(email));
    await step('APP_ACCESS', () => this.google.removeAppAccess(email));
    await step(dto.action === 'ARCHIVE' ? 'ARCHIVED' : 'SUSPENDED', () => this.google.updateUser(email, dto.action === 'ARCHIVE' ? { archived: true, orgUnitPath: UNITS.LEAVERS } : { suspended: true, orgUnitPath: UNITS.LEAVERS }));
    await this.record('it_removal_activity', id, user.id, { action: dto.action, step: 'GOOGLE_WORKSPACE', result: 'DONE', done: parts, requestIds });
    return { email, done: parts, emailDone: dto.action === 'ARCHIVE' ? 'ARCHIVED' : 'SUSPENDED' };
  }

  /** An email kept for someone staying: signed out everywhere and a new temporary password; it stays active in its unit. */
  async reset(user: User, id: string) {
    await this.allowed(user);
    const removal = await this.removal(id);
    if (!removal) throw new NotFoundException();
    const email = removal.profile.companyEmail;
    if (!removal.open || removal.step === 'COMPLETED') throw new ConflictException('This removal’s Google Workspace step is already done.');
    if (!email || !this.inDomain(email) || !this.kept(removal.profile)) throw new ConflictException('This is offered only for an email someone staying uses.');
    if (!await this.live(email)) throw new ConflictException({ message: `${email} isn’t in Google.`, reason: 'NOT_FOUND' });
    const password = generatePassword(), requestIds: string[] = [];
    try {
      const out = await this.google.signOut(email); if (out.requestId) requestIds.push(out.requestId);
      const set = await this.google.updateUser(email, { password, changePasswordAtNextLogin: true }); if (set.requestId) requestIds.push(set.requestId);
    } catch (error) {
      await this.record('it_removal_activity', id, user.id, { action: 'NEW_PASSWORD', step: 'GOOGLE_WORKSPACE', result: 'FAILED', code: error instanceof GoogleError ? error.code : 'FAILED' });
      refused(error, requestIds.length === 0);
    }
    await this.record('it_removal_activity', id, user.id, { action: 'NEW_PASSWORD', step: 'GOOGLE_WORKSPACE', result: 'DONE', requestIds });
    return { email, password };
  }
}
const PART_WORDS: Record<string, string> = { SIGNED_OUT: 'signed out everywhere', APP_PASSWORDS: 'app passwords removed', APP_ACCESS: 'app access removed', ARCHIVED: 'archived and moved to /Leavers', SUSPENDED: 'suspended and moved to /Leavers' };
