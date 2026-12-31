import { BadRequestException, Body, ConflictException, Controller, Get, HttpCode, Injectable, NotFoundException, Param, ParseUUIDPipe, Post, Req } from '@nestjs/common';
import { DataSource, type EntityManager } from 'typeorm';
import { updatedRows } from '../../common/changed-rows';
import { StaffSavedSignature } from '../documents/documents.entity';
import { endUnusedLinks } from '../users/sign-up-rows';
import { Role, User } from '../users/user.entity';
import { refuseIfOff } from './administration';
import { AdministratorChanges } from './administrator-changes';
import { giveNewPassword } from './admin-password';
import { clearAttempts } from './attempts';
import { ResetTwoStepDto, SignOutEverywhereDto } from './mfa.dto';
import { MfaMethod, SecurityEventType, StaffSecurityEvent } from './mfa.entity';
import { codeKeys, enrolKey, removeTwoStep } from './mfa.service';
import { googleLinkKey } from './google-sign-in';
import { cutOffHelpChat, lockHelpChat } from '../updates/help-disconnect';
import { generatePassword, hashPassword } from './password';
import { Roles } from './policy';
import { revokeUserSessions } from './revoke';
import { SecureAccountDto } from './secure-account.dto';
import type { AuthRequest } from './session';

// When their two-step verification last changed hands: set up, a new authenticator, or new recovery codes.
const TWO_STEP_CHANGES = [SecurityEventType.MFA_ENROLLED, SecurityEventType.MFA_AUTHENTICATOR_REPLACED, SecurityEventType.MFA_RECOVERY_CODES_REGENERATED];
const SHOWN_CHANGES = [...TWO_STEP_CHANGES, SecurityEventType.GOOGLE_LINKED, SecurityEventType.MFA_RECOVERY_CODE_USED];
// Changes this recent are listed, and a two-step one starts Reset two-step ticked: a thief may have made it.
const SHOWN_DAYS = 7;
// Every limit someone in the account can use up, for the person who gets it back.
const personLimits = (id: string) => [...Object.values(codeKeys(id)), enrolKey(id), googleLinkKey(id)];
const administratorOf = (user: User) => user.role === Role.SYSTEM_ADMIN ? user.id : null;
interface WaysIn { google: Date | null; telegram: Date | null; twoStep: Date | null; method: MfaMethod | null }

/** Section 92: an administrator closes every way into someone else's account, or signs them out everywhere. */
@Injectable()
export class SecureAccountService {
  constructor(private readonly db: DataSource, private readonly changes: AdministratorChanges) {}

  /** What the Secure account dialog shows: kinds and times only, never the Google email or the Telegram name. */
  async waysIn(actor: User, id: string) {
    this.someoneElse(actor, id);
    const user = await this.db.getRepository(User).findOneBy({ id });
    if (!user) throw new NotFoundException();
    const ways = await this.read(this.db.manager, id);
    const [{ signature }]: { signature: boolean }[] = await this.db.query(`SELECT EXISTS(SELECT 1 FROM staff_saved_signatures WHERE "userId" = $1) AS signature`, [id]);
    const changes: { type: string; at: Date }[] = await this.db.query(`SELECT * FROM (SELECT type, "createdAt" AS at FROM staff_security_events
      WHERE "userId" = $1 AND type = ANY($2) UNION ALL SELECT 'TELEGRAM_CONNECTED', "linkedAt" FROM staff_telegram_links WHERE "userId" = $1) c
      WHERE at > now() - make_interval(days => ${SHOWN_DAYS}) ORDER BY at DESC LIMIT 20`, [id, SHOWN_CHANGES]);
    const twoStepRecent = !!ways.twoStep && Date.now() - ways.twoStep.getTime() < SHOWN_DAYS * 86_400_000;
    return { status: user.status, google: ways.google, telegram: ways.telegram, twoStep: ways.twoStep, twoStepRecent, method: ways.method, signature, changes };
  }

  /**
   * Closes every way in, together: a new password (returned once), every session and trusted device, every limit, unused Telegram connect
   * links and the saved signature always; Google, Telegram and two-step verification unless kept. A kept one goes too if it was
   * linked or changed after the dialog read it.
   */
  async secure(actor: User, id: string, dto: SecureAccountDto) {
    this.someoneElse(actor, id);
    // Hashing is slow, so it happens before any lock is taken.
    const generatedPassword = generatePassword(), passwordHash = await hashPassword(generatedPassword);
    return this.changes.run(actor, dto.code, async manager => {
      const { user, chatId } = await this.lockPerson(manager, id, true);
      await giveNewPassword(manager, user, actor.id, passwordHash, dto.again === true);
      const ways = await this.read(manager, id);
      const kept = (stored: Date | null, shown?: string) => !!stored && !!shown && stored.getTime() === new Date(shown).getTime();
      const done = { devices: await this.devices(manager, user), google: !!ways.google && !kept(ways.google, dto.keep.google),
        telegram: !!ways.telegram && !kept(ways.telegram, dto.keep.telegram), twoStep: !!ways.twoStep && !kept(ways.twoStep, dto.keep.twoStep), signature: false };
      if (done.google) await manager.query('DELETE FROM staff_google_links WHERE "userId" = $1', [id]);
      if (done.telegram) {
        await manager.query('DELETE FROM staff_telegram_links WHERE "userId" = $1', [id]);
        if (chatId) await cutOffHelpChat(manager, id, chatId);
      }
      // A setup never finished goes in any case, and so does a new authenticator waiting for its first code.
      if (!ways.twoStep || done.twoStep) await removeTwoStep(manager, id);
      else await manager.query('UPDATE staff_mfa SET "pendingSecretCiphertext" = NULL, "pendingCreatedAt" = NULL WHERE "userId" = $1', [id]);
      await manager.query('DELETE FROM staff_mfa_email_codes WHERE "userId" = $1', [id]);
      done.signature = !!(await manager.getRepository(StaffSavedSignature).delete({ userId: id })).affected;
      await revokeUserSessions(manager, user);
      await clearAttempts(manager, personLimits(id));
      // Section 104: a thief may have shared them.
      await endUnusedLinks(manager, id, actor.id);
      // One row says all of it: which ways in were closed, never a value.
      await manager.insert(StaffSecurityEvent, { userId: id, actorId: actor.id, type: SecurityEventType.ACCOUNT_SECURED, metadata: done });
      return { result: { generatedPassword, email: user.email, done }, administrator: administratorOf(user) };
    });
  }

  /**
   * For someone who lost the phone they get codes on: removes two-step verification and always makes a new password (returned
   * once), or the old one alone would let in whoever knows it. Google and Telegram stay.
   */
  async resetTwoStep(actor: User, id: string, dto: ResetTwoStepDto) {
    this.someoneElse(actor, id);
    const again = dto.again === true;
    const generatedPassword = generatePassword(), passwordHash = await hashPassword(generatedPassword);
    return this.changes.run(actor, dto.code, async manager => {
      const { user } = await this.lockPerson(manager, id, false);
      // "Go on" was about an administrator's password: the one they chose since, and a new two-step setup, are theirs.
      if (again && !user.mustChangePassword) throw new ConflictException({ reason: 'PASSWORD_REPLACED', title: `${user.firstName} has already chosen their own password`, message: 'Nothing was changed. Reload to see it as it is now.' });
      // Its answer was lost: the reset is done, and only a new password can be shown, so it may be asked for again until theirs replaces it.
      const repeated = again || user.mustChangePassword && !!(await manager.query(`SELECT 1 FROM staff_security_events WHERE "userId" = $1 AND type = $2 AND metadata->>'password' = 'true' LIMIT 1`,
        [id, SecurityEventType.MFA_RESET_BY_ADMIN]) as unknown[]).length;
      await giveNewPassword(manager, user, actor.id, passwordHash, again);
      const twoStep = !!(await this.read(manager, id)).twoStep;
      if (!twoStep && !repeated) throw new ConflictException({ reason: 'NO_TWO_STEP', title: `${user.firstName} has no two-step verification any more`, message: 'Nothing was changed. Reload to see it as it is now.' });
      await removeTwoStep(manager, id);
      const done = { devices: await this.devices(manager, user), twoStep, signature: !!(await manager.getRepository(StaffSavedSignature).delete({ userId: id })).affected };
      await revokeUserSessions(manager, user);
      await clearAttempts(manager, personLimits(id));
      await manager.insert(StaffSecurityEvent, { userId: id, actorId: actor.id, type: SecurityEventType.MFA_RESET_BY_ADMIN, metadata: { password: true, ...done } });
      return { result: { mfaEnabled: false, generatedPassword, email: user.email, done }, administrator: administratorOf(user) };
    });
  }

  /** For a lost or stolen computer: every session, trusted device and unused connect link. The password, Google and Telegram stay. */
  async signOutEverywhere(actor: User, id: string, code?: string) {
    this.someoneElse(actor, id);
    return this.changes.run(actor, code, async manager => {
      const { user } = await this.lockPerson(manager, id, false);
      const devices = await this.devices(manager, user);
      await revokeUserSessions(manager, user);
      await manager.insert(StaffSecurityEvent, { userId: id, actorId: actor.id, type: SecurityEventType.SIGNED_OUT_EVERYWHERE, metadata: { devices } });
      return { result: { devices }, administrator: administratorOf(user) };
    });
  }

  private someoneElse(actor: User, id: string) {
    if (actor.id === id) throw new BadRequestException('Use Account security for your own account.');
  }
  /**
   * Unused connect links first, then the Telegram connection and its help requests, then the person's row: the order the bot takes them in when someone
   * connects, so the two can't block each other. The links again under the lock, for one made in between; making one checks the
   * sign-in under the same row (telegramConnectLink), so none is made after.
   */
  private async lockPerson(manager: EntityManager, id: string, telegram: boolean) {
    const links = () => manager.query('DELETE FROM staff_telegram_link_tokens WHERE "userId" = $1 AND "consumedAt" IS NULL', [id]);
    await links();
    const chatId = telegram ? await lockHelpChat(manager, id) : null;
    const user = await manager.getRepository(User).createQueryBuilder('user').addSelect('user.authVersion').setLock('pessimistic_write').where('user.id = :id', { id }).getOne();
    if (!user) throw new NotFoundException();
    refuseIfOff(user);
    await links();
    return { user, chatId };
  }
  /** Devices that still skip the code, as the Security page counts them; the rest go too, uncounted. */
  private async devices(manager: EntityManager, user: User) {
    const rows = await updatedRows<{ live: boolean }>(manager, `DELETE FROM staff_trusted_devices WHERE "userId" = $1 RETURNING "authVersion" = $2 AND "expiresAt" > now() AS live`, [user.id, user.authVersion]);
    return rows.filter(row => row.live).length;
  }
  private async read(manager: EntityManager, id: string): Promise<WaysIn> {
    const [ways]: WaysIn[] = await manager.query(`SELECT (SELECT "linkedAt" FROM staff_google_links WHERE "userId" = $1) AS google,
      (SELECT "linkedAt" FROM staff_telegram_links WHERE "userId" = $1) AS telegram, m.method,
      CASE WHEN m."userId" IS NOT NULL THEN GREATEST(m."confirmedAt", (SELECT max("createdAt") FROM staff_security_events WHERE "userId" = $1 AND type = ANY($2))) END AS "twoStep"
      FROM (SELECT 1) one LEFT JOIN staff_mfa m ON m."userId" = $1 AND m."confirmedAt" IS NOT NULL`, [id, TWO_STEP_CHANGES]);
    return ways;
  }
}

@Roles(Role.SYSTEM_ADMIN)
@Controller('users')
export class SecureAccountController {
  constructor(private readonly accounts: SecureAccountService) {}
  @Get(':id/ways-in') waysIn(@Param('id', ParseUUIDPipe) id: string, @Req() req: AuthRequest) { return this.accounts.waysIn(req.currentUser, id); }
  @Post(':id/secure') @HttpCode(200)
  secure(@Param('id', ParseUUIDPipe) id: string, @Body() dto: SecureAccountDto, @Req() req: AuthRequest) { return this.accounts.secure(req.currentUser, id, dto); }
  @Post(':id/sign-out') @HttpCode(200)
  signOut(@Param('id', ParseUUIDPipe) id: string, @Body() dto: SignOutEverywhereDto, @Req() req: AuthRequest) { return this.accounts.signOutEverywhere(req.currentUser, id, dto.code); }
}
