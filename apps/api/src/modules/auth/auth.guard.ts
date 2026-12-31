import { CanActivate, ExecutionContext, ForbiddenException, Injectable, UnauthorizedException } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { DataSource } from 'typeorm';
import { canAlsoRunRecoveries, isRecoveryManager, Role, User, UserStatus } from '../users/user.entity';
import { NO_LONGER_RUNS } from '../users/run-recoveries';
import { MfaService } from './mfa.service';
import { MFA_STAGES, PUBLIC, ROLES, RUNS_RECOVERIES } from './policy';
import { AuthRequest, MfaStage } from './session';
/** What the emergency administrator may change (section 67); every other change is refused. */
export const EMERGENCY_WRITES = ['auth/', 'users', 'security', 'settings/', 'claude-settings', 'telegram/', 'retention/', 'staff/', 'notifications/', 'system-health/'];
/**
 * Reads sent as POSTs (so their checks apply, or because the first one fetches and keeps a file): the emergency account may
 * read anything, so these pass too. None changes a record anyone works on. A file's link only: a bare `:id/link` is a write
 * (a driver's application link, a claim or help request linked to a record). The file checks are named one by one: a path
 * merely ending in /check can be a write (it/guides/check marks a guide checked). The non-GET routes these let through are
 * listed under EMERGENCY_ALLOWED in docs/workflow/route-roles.json, so a new match shows in review.
 */
export const EMERGENCY_READS: RegExp[] = [/\/(files|videos)\/[^/]+\/(link|download-link)$/, /^safety\/drivers\/[^/]+\/ssn$/,
  /^(claims\/import(\/charges)?|dispatch\/existing|safety\/drivers\/existing|safety\/units)\/check$/, /^dispatch\/existing\/account-owners$/,
  /^claim-reports\/keywords\/try$/];
/** Whether the emergency administrator may send this request other than a GET (section 67). */
export const emergencyMay = (path: string) => EMERGENCY_WRITES.some(prefix => path.startsWith(prefix)) || EMERGENCY_READS.some(pattern => pattern.test(path));
@Injectable()
export class AuthGuard implements CanActivate {
  constructor(private readonly reflector: Reflector, private readonly db: DataSource, private readonly mfa: MfaService) {}
  async canActivate(context: ExecutionContext): Promise<boolean> {
    const targets = [context.getHandler(), context.getClass()];
    if (this.reflector.getAllAndOverride<boolean>(PUBLIC, targets)) return true;
    const req = context.switchToHttp().getRequest<AuthRequest>();
    const roles = this.reflector.getAllAndOverride<Role[]>(ROLES, targets);
    const orRuns = this.reflector.getAllAndOverride<boolean>(RUNS_RECOVERIES, targets) === true;
    const pending = req.session?.mfaPending;
    // A half-signed-in session only reaches routes that explicitly admit its stage.
    if (!req.session?.userId && pending) {
      const stages = this.reflector.getAllAndOverride<MfaStage[]>(MFA_STAGES, targets);
      if (!stages?.includes(pending.stage) || pending.expiresAt <= Date.now()) throw new UnauthorizedException();
      return this.authorize(req, await this.load(pending.userId), pending.authVersion, roles, orRuns);
    }
    if (!req.session?.userId || !req.session.expiresAt || req.session.expiresAt <= Date.now()) throw new UnauthorizedException();
    const user = await this.load(req.session.userId);
    // A full session never coexists with a required password change (for example one granted by an older API
    // instance during a deploy); signing in again leads to the change step.
    if (user?.mustChangePassword) throw new UnauthorizedException();
    // Sessions without a completed second step end once the user enrols or their role/policy requires MFA.
    if (user && req.session.mfa !== 'verified') {
      const state = await this.mfa.state(user);
      if (state.enrolled || state.required) throw new UnauthorizedException();
    }
    return this.authorize(req, user, req.session.authVersion, roles, orRuns);
  }
  private load(id: string) {
    return this.db.getRepository(User).createQueryBuilder('user').addSelect('user.authVersion').where('user.id = :id', { id }).getOne();
  }
  private authorize(req: AuthRequest, user: User | null, authVersion: number | undefined, roles: Role[] | undefined, orRuns: boolean): boolean {
    if (!user || user.status !== UserStatus.ACTIVE || user.authVersion !== authVersion) throw new UnauthorizedException();
    req.currentUser = user;
    if (!roles) throw new ForbiddenException();
    if (!roles.includes(user.role) && !(orRuns && isRecoveryManager(user))) throw orRuns && canAlsoRunRecoveries(user.role) ? new ForbiddenException(NO_LONGER_RUNS) : new ForbiddenException();
    // Section 67: the emergency administrator is never used day to day, so it never becomes responsible for work (an
    // invitation, a catch-up link, a leaving, leave, IT setup or an account request). It reads anything, and changes only
    // what it exists for: staff accounts, security, settings, Telegram, keeping records and its own sign-in.
    if (user.emergency && !['GET', 'HEAD'].includes(req.method) && !emergencyMay((req.path ?? '').replace(/^\/api\//, '')))
      throw new ForbiddenException('The emergency administrator only manages staff accounts, security and settings. Use your everyday account for other work.');
    return true;
  }
}
