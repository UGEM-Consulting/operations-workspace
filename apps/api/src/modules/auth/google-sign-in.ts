import { BadRequestException, Body, ConflictException, Controller, ForbiddenException, Get, HttpCode, HttpException, Injectable, Logger, NotFoundException, Param, ParseUUIDPipe, Post, Req, ServiceUnavailableException, UnauthorizedException } from '@nestjs/common';
import { IsBoolean, IsEmail, IsOptional, IsString, Matches, MaxLength, MinLength } from 'class-validator';
import { DataSource, type EntityManager } from 'typeorm';
import { Role, User, UserStatus } from '../users/user.entity';
import { clientContext } from '../documents/client-context';
import { attemptKey, clearAttempts, countAttempt, readAttempts } from './attempts';
import { assertSameSignIn, type SignedIn } from './administration';
import { AdministratorChanges } from './administrator-changes';
import { AdministratorCodeDto } from './mfa.dto';
import { GoogleOidc, GoogleSignInError, type GoogleIdentity, type OidcClient } from './google-oidc';
import { MfaService } from './mfa.service';
import { MfaMethod, SecurityEventType, StaffSecurityEvent } from './mfa.entity';
import { domainOf, GOOGLE_SETUP_PAGE, withinSetupLink, withinSetupShown } from './google-setup';
import { verifyPassword } from './password';
import { accessFor, Public, Roles, STAFF } from './policy';
import { viewGrants } from '../users/view-access';
import { revokeUserSessions } from './revoke';
import { type AuthRequest, regenerateSession, saveSession } from './session';

export class GoogleCallbackDto {
  @IsString() @MaxLength(2000) @Matches(/^[\x21-\x7e]+$/) code!: string;
  @IsString() @MaxLength(100) @Matches(/^[A-Za-z0-9_-]+$/) state!: string;
}
/** Section 75, slice 4: the work email, when more than one company's sign-in is on (it picks the company's Google). */
export class GoogleStartDto {
  @IsOptional() @IsEmail() @MaxLength(254) email?: string;
}
/** Linking asks for the password and, when two-step verification is on, a current code (or recovery code). */
export class GoogleLinkDto {
  // Left out only in the 15 minutes after setting up their account (section 71, GoogleSetupOfferScreen).
  @IsOptional() @IsString() @MinLength(1) @MaxLength(128) password?: string;
  @IsOptional() @IsString() @MaxLength(20) @Matches(/^[\s0-9A-Za-z-]{6,20}$/) code?: string;
  // Sent by the setup step's later form (with the password), so linking returns to that step.
  @IsOptional() @IsBoolean() setup?: boolean;
}

const ATTEMPT_MS = 10 * 60_000;
const WINDOW_S = 900;
/** Starts and callbacks per network address in 15 minutes, as for password sign-ins (an office shares one address). */
const PER_IP = 100;
/** Wrong passwords while linking, per person in 15 minutes, as for a password change. */
const LINK_FAILURES = 5;
export const googleLinkKey = (userId: string) => attemptKey('google-link', userId);
const tooMany = () => new HttpException('Too many attempts. Try again later.', 429);
/** What a refused sign-in says; the page shows it as is. */
const REFUSED: Record<string, string> = {
  NOT_LINKED: 'This Google account isn’t linked to a workspace account. Sign in with your password, then link Google in Account security.',
  INACTIVE: 'Your workspace account is turned off. Ask an administrator.',
  OTHER_DOMAIN: 'Use your company Google account.',
  EMAIL_NOT_VERIFIED: 'Google hasn’t verified this account’s email.',
  EMAIL_CHANGED: 'This Google account’s email no longer matches your workspace account. Sign in with your password, then link Google again in Account security.',
  DOMAIN_OFF: 'Sign in with Google is turned off for your company’s Google account. Sign in with your password.',
};

/**
 * Section 71 part 1, Sign in with Google (staff only; applicants, drivers and truck owners never). A Google account is
 * matched by Google's issuer and subject to one existing staff account, linked by that person from Account security
 * after their password and a code, and only to the Google account with the same email. Signing in with Google never
 * creates an account, never changes a role and never makes anyone an administrator; after Google, the workspace's own
 * steps follow exactly as after a password (a forced password change, then two-step verification or a trusted device).
 */
@Injectable()
export class GoogleSignInService {
  private readonly logger = new Logger('GoogleSignIn');
  constructor(private readonly db: DataSource, private readonly oidc: GoogleOidc, private readonly mfa: MfaService, private readonly changes: AdministratorChanges) {}

  /**
   * Whether the login page offers the button: some company's sign-in is on. Section 75: with more than one on, the button
   * asks for the work email first (emailFirst) and no domain is named, so the page never says which companies are connected;
   * with only the main company's, its domain is the hint.
   */
  async available() {
    const enabled = await this.oidc.enabled();
    return { available: enabled.length > 0, domain: enabled.length === 1 && enabled[0].connectionId === null ? enabled[0].domain : null, emailFirst: enabled.length > 1 };
  }
  private async requireAvailable() { if (!(await this.oidc.enabled()).length) throw new NotFoundException(); }
  private async limitAddress(req: AuthRequest, scope: string) {
    const ip = clientContext(req).ipAddress ?? 'unknown';
    if (await countAttempt(this.db, attemptKey(scope, ip), WINDOW_S) > PER_IP) throw tooMany();
  }

  /**
   * Sign in with Google: a new attempt kept in the session, and where the browser goes. Section 75: the work email's domain
   * picks the company's client; a domain with none goes to the main company's client while it is on (else another client that is on), where
   * Google turns it away, so the answer never says which domains are connected.
   */
  async start(req: AuthRequest, dto: GoogleStartDto = {}) {
    const enabled = await this.oidc.enabled();
    if (!enabled.length) throw new NotFoundException();
    await this.limitAddress(req, 'google-start');
    let client: OidcClient;
    // A client that is on, so the refusal is Google's own (another domain), never "turned off for your company".
    if (dto.email) client = await this.oidc.forDomain(domainOf(dto.email)) ?? enabled[0];
    else if (enabled.length === 1) client = enabled[0];
    else throw new BadRequestException({ message: 'Enter your work email first.', reason: 'EMAIL_FIRST' });
    // A sign-in starts from a fresh session, as a password sign-in replaces the one before: someone else signed in in this
    // browser is signed out here, and the sign-in that follows is counted as one.
    await regenerateSession(req);
    // Google sends the browser back to the web address it started on (each one is registered on the OAuth client).
    const redirectUri = this.oidc.redirectFor(req.get('origin'));
    const begun = this.oidc.begin(redirectUri, dto.email?.trim().toLowerCase(), client);
    req.session.googleOidc = { state: begun.state, nonce: begun.nonce, verifier: begun.verifier, redirectUri, purpose: 'SIGN_IN', connectionId: client.connectionId, expiresAt: Date.now() + ATTEMPT_MS };
    await saveSession(req);
    return { url: begun.url };
  }

  /** Account security › Link Google: the password and a code first, then Google, suggesting the account's own email. */
  async startLink(req: AuthRequest, dto: GoogleLinkDto) {
    const user = this.mfa.fullSessionUser(req);
    // Section 75: their email's own company's client (the main company's, or a connected MC's with sign-in on).
    const client = await this.oidc.forDomain(domainOf(user.email));
    if (!client) throw new NotFoundException();
    if (await this.linkOf(user.id)) throw new ConflictException('Your Google account is already linked.');
    // Just after setting up their account they typed the password and a code minutes ago, so neither is asked again.
    // The setup step's later form sends the password with setup, and returns to that step afterwards too.
    const at = req.session.googleSetupAt;
    const fromSetup = dto.password === undefined || (dto.setup === true && withinSetupShown(at));
    if (dto.password === undefined) {
      // reason SETUP_TIME_ENDED: the page switches to the form that asks for the password and code.
      if (!withinSetupLink(at)) throw new BadRequestException({ message: 'It’s been more than 15 minutes. Enter your workspace password.', reason: 'SETUP_TIME_ENDED' });
    } else {
      const failures = googleLinkKey(user.id);
      if (await readAttempts(this.db, failures) >= LINK_FAILURES) throw tooMany();
      const withHash = await this.db.getRepository(User).createQueryBuilder('user').addSelect('user.passwordHash').where('user.id = :id', { id: user.id }).getOne();
      if (!withHash?.passwordHash || !await verifyPassword(withHash.passwordHash, dto.password!)) {
        await countAttempt(this.db, failures, WINDOW_S);
        throw new UnauthorizedException('Wrong password');
      }
      await clearAttempts(this.db, failures);
      if ((await this.mfa.state(user)).enrolled) {
        if (!dto.code) throw new BadRequestException('Enter a code from your authenticator, your email or a recovery code.');
        await this.mfa.checkManageCode(user, dto.code);
      }
    }
    const redirectUri = this.oidc.redirectFor(req.get('origin'));
    const begun = this.oidc.begin(redirectUri, user.email, client);
    req.session.googleOidc = { state: begun.state, nonce: begun.nonce, verifier: begun.verifier, redirectUri, purpose: 'LINK', connectionId: client.connectionId, userId: user.id, authVersion: user.authVersion, ...(fromSetup ? { fromSetup: true as const } : {}), expiresAt: Date.now() + ATTEMPT_MS };
    await saveSession(req);
    return { url: begun.url };
  }

  /** Google sent the browser back: the attempt is used up whatever happens, then Google's answer is checked. */
  async callback(req: AuthRequest, dto: GoogleCallbackDto) {
    await this.limitAddress(req, 'google-callback');
    const pending = req.session.googleOidc;
    if (pending) { delete req.session.googleOidc; await saveSession(req); }
    if (!pending || pending.expiresAt <= Date.now() || !sameText(pending.state, dto.state)) throw new BadRequestException('Your Google sign-in expired. Try again.');
    // The client the attempt started with, while its sign-in is still on (an older session's attempt is the main company's).
    const client = await this.oidc.byConnection(pending.connectionId ?? null);
    if (!client) {
      if (!(await this.oidc.enabled()).length) throw new NotFoundException();
      throw new ForbiddenException({ message: REFUSED.DOMAIN_OFF, reason: 'DOMAIN_OFF' });
    }
    let identity: GoogleIdentity;
    try { identity = await this.oidc.finish(dto.code, pending.verifier, pending.nonce, pending.redirectUri, client); }
    catch (error) {
      const code = error instanceof GoogleSignInError ? error.code : 'FAILED';
      this.logger.warn(`Google sign-in failed: ${code}`);
      if (REFUSED[code]) throw new ForbiddenException({ message: REFUSED[code], reason: code });
      if (code === 'TIMEOUT' || code === 'NETWORK' || code.endsWith('_5XX')) throw new ServiceUnavailableException('Google couldn’t be reached. Try again, or sign in with your password.');
      throw new BadRequestException('Google sign-in didn’t work. Try again, or sign in with your password.');
    }
    return pending.purpose === 'LINK' ? this.link(req, pending, identity, client) : this.signIn(req, identity, client);
  }

  private async signIn(req: AuthRequest, identity: GoogleIdentity, client: OidcClient) {
    // Section 75: a link counts only for the company's Google account it was made with.
    const [link] = await this.db.query(`SELECT "userId" FROM staff_google_links WHERE issuer = $1 AND subject = $2 AND "connectionId" IS NOT DISTINCT FROM $3::uuid`,
      [identity.issuer, identity.subject, client.connectionId]) as { userId: string }[];
    if (!link) {
      // Nobody linked this Google account. Recorded on the workspace account with that email, if there is one.
      const [owner] = await this.db.query(`SELECT id FROM users WHERE lower(email) = $1`, [identity.email]) as { id: string }[];
      if (owner) await this.event(this.db.manager, owner.id, null, SecurityEventType.GOOGLE_SIGN_IN_REFUSED, { reason: 'NOT_LINKED' });
      throw new ForbiddenException({ message: REFUSED.NOT_LINKED, reason: 'NOT_LINKED' });
    }
    const user = await this.db.getRepository(User).createQueryBuilder('user').addSelect('user.authVersion').where('user.id = :id', { id: link.userId }).getOne();
    if (!user || user.status !== UserStatus.ACTIVE) {
      if (user) await this.event(this.db.manager, user.id, null, SecurityEventType.GOOGLE_SIGN_IN_REFUSED, { reason: 'INACTIVE' });
      throw new ForbiddenException({ message: REFUSED.INACTIVE, reason: 'INACTIVE' });
    }
    // A Google account whose email no longer matches (IT renamed it, say for a new hire keeping a mailbox) never opens the
    // account it was linked to: the link is removed and the person links again from Account security after their
    // password, which accepts only the Google account with their own email. Nobody is signed out: nothing new was let in.
    if (identity.email !== user.email.toLowerCase()) {
      await this.db.transaction(async manager => {
        const [[removed]] = await manager.query(`DELETE FROM staff_google_links WHERE "userId" = $1 AND issuer = $2 AND subject = $3 RETURNING "userId"`, [user.id, identity.issuer, identity.subject]) as [unknown[], number];
        await this.event(manager, user.id, null, SecurityEventType.GOOGLE_SIGN_IN_REFUSED, { reason: 'EMAIL_CHANGED' });
        if (removed) await this.event(manager, user.id, null, SecurityEventType.GOOGLE_UNLINKED, { reason: 'google-email-changed' });
      });
      throw new ForbiddenException({ message: REFUSED.EMAIL_CHANGED, reason: 'EMAIL_CHANGED' });
    }
    // Exactly the steps after a correct password: a forced password change, then two-step verification or a trusted device.
    // Marked as via Google, so the link's last use is recorded only once the whole sign-in is done.
    return this.mfa.startSession(user, req, 'GOOGLE');
  }

  private async link(req: AuthRequest, pending: NonNullable<AuthRequest['session']['googleOidc']>, identity: GoogleIdentity, client: OidcClient) {
    // Still the same person in the same session: nothing about the account changed while they were at Google.
    // The callback is public, so the checks the guard makes on every signed-in route are made here: the session hasn't
    // run out, no password change is required, and a second step that became required meanwhile was done.
    const changed = () => new UnauthorizedException('Your session changed. Sign in and try again.');
    if (!pending.userId || req.session.userId !== pending.userId || req.session.authVersion !== pending.authVersion || req.session.mfaPending) throw changed();
    if (!req.session.expiresAt || req.session.expiresAt <= Date.now()) throw changed();
    const current = await this.db.getRepository(User).createQueryBuilder('user').addSelect('user.authVersion').where('user.id = :id', { id: pending.userId }).getOne();
    if (!current || current.mustChangePassword) throw changed();
    if (req.session.mfa !== 'verified') { const state = await this.mfa.state(current); if (state.enrolled || state.required) throw changed(); }
    // Only the Google account with the workspace account's own email (a colleague's Google account can never be linked).
    // Checked before the transaction, so the refusal is recorded.
    const [owner] = await this.db.query(`SELECT email FROM users WHERE id = $1`, [pending.userId]) as { email: string }[];
    if (owner && identity.email !== owner.email.toLowerCase()) {
      await this.event(this.db.manager, pending.userId, pending.userId, SecurityEventType.GOOGLE_SIGN_IN_REFUSED, { reason: 'LINK_EMAIL_DIFFERS' });
      throw new ForbiddenException({ message: `Choose the Google account for ${owner.email}.`, reason: 'EMAIL_DIFFERS' });
    }
    const updated = await this.db.transaction(async manager => {
      const user = await manager.getRepository(User).createQueryBuilder('user').addSelect('user.authVersion').setLock('pessimistic_write').where('user.id = :id', { id: pending.userId }).getOne();
      if (!user || user.status !== UserStatus.ACTIVE || user.authVersion !== pending.authVersion || user.mustChangePassword) throw changed();
      // And again under the lock, in case the email changed meanwhile (that also changes authVersion).
      if (identity.email !== user.email.toLowerCase()) throw new ForbiddenException({ message: `Choose the Google account for ${user.email}.`, reason: 'EMAIL_DIFFERS' });
      if (await this.linkOf(user.id, manager)) throw new ConflictException('Your Google account is already linked.');
      const [taken] = await manager.query(`SELECT 1 FROM staff_google_links WHERE issuer = $1 AND subject = $2`, [identity.issuer, identity.subject]);
      if (taken) throw new ConflictException('That Google account is already linked to another workspace account.');
      // Two people linking the same Google account at the same moment: the unique rule stops the second, with the same answer.
      // Section 75: the link belongs to the company's Google account it was made with (removed with that connection).
      if (domainOf(user.email) !== client.domain) throw changed();
      await manager.query(`INSERT INTO staff_google_links ("userId", issuer, subject, email, "connectionId") VALUES ($1, $2, $3, $4, $5)`, [user.id, identity.issuer, identity.subject, identity.email, client.connectionId])
        .catch((error: unknown) => { if ((error as { driverError?: { code?: string } }).driverError?.code === '23505') throw new ConflictException('That Google account is already linked to another workspace account.'); throw error; });
      await this.event(manager, user.id, user.id, SecurityEventType.GOOGLE_LINKED, {});
      // A new way in: every other session ends (trusted devices too), and this one continues.
      await revokeUserSessions(manager, user);
      return user;
    });
    const setupAt = req.session.googleSetupAt;
    await this.mfa.continueSession(req, updated);
    // The setup step still shows Google linked (only within the setup window, never to someone linked long ago).
    if (pending.fromSetup && setupAt) { req.session.googleSetupAt = setupAt; await saveSession(req); }
    return { linked: true, landingPage: pending.fromSetup ? `${GOOGLE_SETUP_PAGE}?linked=1` : '/account/security?google=linked' };
  }

  /**
   * The last step of setting up an account (GoogleSetupOfferScreen): OFFER for 15 minutes after setup (no password or code),
   * LATE after that (both asked again, as in Account security), LINKED once linked, NONE when it isn't shown (the page then
   * goes to their landing page). Only a session that just set up an account was ever offered it.
   */
  async setup(req: AuthRequest) {
    const user = this.mfa.fullSessionUser(req);
    const at = req.session.googleSetupAt;
    const { landingPage } = accessFor(user, await viewGrants(this.db, user));
    const { enrolled, method } = await this.mfa.state(user);
    const linked = !!await this.linkOf(user.id);
    // Only within the setup window, and only for an email Google can sign in (the company domain).
    const shown = withinSetupShown(at);
    const offered = shown && !!await this.oidc.forDomain(domainOf(user.email));
    const state = !shown ? 'NONE' : linked ? 'LINKED' : !offered ? 'NONE' : withinSetupLink(at) ? 'OFFER' : 'LATE';
    return { state, email: user.email, twoStep: enrolled, viaEmail: method === MfaMethod.EMAIL, landingPage };
  }

  /** Account security: whether Google is offered, and their link. */
  async status(req: AuthRequest) {
    const user = this.mfa.fullSessionUser(req);
    const link = await this.linkOf(user.id);
    // Offered for an email at a domain whose sign-in is on: the company's, or a connected MC's (section 75); any other never.
    return { available: !!await this.oidc.forDomain(domainOf(user.email)), linked: link ? { email: link.email, emailDiffers: link.email !== user.email.toLowerCase(), linkedAt: link.linkedAt, lastSignInAt: link.lastSignInAt } : null };
  }

  /** Unlinking their own Google account: other sessions end, this one continues; the password still works. */
  async unlinkOwn(req: AuthRequest) {
    const user = this.mfa.fullSessionUser(req);
    const updated = await this.db.transaction(async manager => {
      const current = await this.removeLink(manager, user.id, user.id, user);
      if (!current) throw new NotFoundException();
      return current;
    });
    await this.mfa.continueSession(req, updated);
    return { linked: false };
  }

  /** Staff accounts › Unlink Google (administrators): their sessions end; they sign in with their password. */
  async unlinkFor(actor: User, id: string, code?: string) {
    if (actor.id === id) throw new BadRequestException('Use Account security to unlink your own Google account.');
    return this.changes.run(actor, code, async manager => {
      const user = await this.removeLink(manager, id, actor.id);
      // Unlinked meanwhile, or by an earlier try whose answer was lost.
      if (!user) throw new ConflictException({ reason: 'NOT_LINKED', title: 'Google isn’t linked any more', message: 'Reload to see it as it is now.' });
      return { result: { linked: false }, administrator: user.role === Role.SYSTEM_ADMIN ? id : null };
    });
  }

  private async removeLink(manager: EntityManager, id: string, actorId: string, own?: SignedIn) {
    const user = await manager.getRepository(User).createQueryBuilder('user').addSelect('user.authVersion').setLock('pessimistic_write').where('user.id = :id', { id }).getOne();
    if (!user) return null;
    // Their own request, and they were signed out while it waited: it must not go on with a fresh session.
    if (own) assertSameSignIn(user, own);
    const [[removed]] = await manager.query(`DELETE FROM staff_google_links WHERE "userId" = $1 RETURNING "userId"`, [id]) as [unknown[], number];
    if (!removed) return null;
    await this.event(manager, id, actorId, SecurityEventType.GOOGLE_UNLINKED, {});
    await revokeUserSessions(manager, user);
    return user;
  }
  private async linkOf(userId: string, manager: DataSource | EntityManager = this.db) {
    const [link] = await manager.query(`SELECT email, "linkedAt", "lastSignInAt" FROM staff_google_links WHERE "userId" = $1`, [userId]) as { email: string; linkedAt: Date; lastSignInAt: Date | null }[];
    return link ?? null;
  }
  private event(manager: EntityManager, userId: string, actorId: string | null, type: SecurityEventType, metadata: Record<string, string>) {
    return manager.insert(StaffSecurityEvent, { userId, actorId, type, metadata });
  }
}
function sameText(a: string, b: string) { return a.length === b.length && Buffer.from(a).equals(Buffer.from(b)); }

@Controller()
export class GoogleSignInController {
  constructor(private readonly google: GoogleSignInService) {}
  // Public: the login page asks before anyone is signed in (the BFF secret still applies).
  @Public() @Get('auth/google/available')
  available() { return this.google.available(); }
  // Public: starting and finishing a sign-in happen before a session exists. BFF, Origin and CSRF checks still apply.
  @Public() @Post('auth/google/start') @HttpCode(200)
  start(@Req() req: AuthRequest, @Body() dto: GoogleStartDto) { return this.google.start(req, dto); }
  @Public() @Post('auth/google/callback') @HttpCode(200)
  callback(@Req() req: AuthRequest, @Body() dto: GoogleCallbackDto) { return this.google.callback(req, dto); }
  @Roles(...STAFF) @Get('auth/google/setup')
  setup(@Req() req: AuthRequest) { return this.google.setup(req); }
  @Roles(...STAFF) @Get('auth/google')
  status(@Req() req: AuthRequest) { return this.google.status(req); }
  @Roles(...STAFF) @Post('auth/google/link') @HttpCode(200)
  link(@Req() req: AuthRequest, @Body() dto: GoogleLinkDto) { return this.google.startLink(req, dto); }
  @Roles(...STAFF) @Post('auth/google/unlink') @HttpCode(200)
  unlink(@Req() req: AuthRequest) { return this.google.unlinkOwn(req); }
  @Roles(Role.SYSTEM_ADMIN) @Post('users/:id/google/unlink') @HttpCode(200)
  unlinkFor(@Req() req: AuthRequest, @Param('id', ParseUUIDPipe) id: string, @Body() dto: AdministratorCodeDto) { return this.google.unlinkFor(req.currentUser, id, dto.code); }
}
