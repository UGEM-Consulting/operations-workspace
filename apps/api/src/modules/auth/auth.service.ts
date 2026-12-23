import { randomBytes } from 'node:crypto';
import { BadRequestException, HttpException, Injectable, Logger, UnauthorizedException } from '@nestjs/common';
import { DataSource } from 'typeorm';
import { User, UserStatus } from '../users/user.entity';
import { clientContext } from '../documents/client-context';
import { hashPassword, verifyPassword } from './password';
import { AuthRequest } from './session';
import { ChangePasswordDto, LoginDto } from './auth.dto';
import { attemptKey, clearAttempts, countAttempt, countAttempts, readAttempts } from './attempts';
import { passwordChangeKey } from './admin-password';
import { LOGIN_LIMITS, MANY_WRONG_PASSWORDS, WINDOW_SECONDS, loginKeys, recordWrongPasswords } from './login-limits';
import { MfaService } from './mfa.service';
import { SecurityEventType, StaffSecurityEvent } from './mfa.entity';
import { revokeUserSessions } from './revoke';
import { trustFailureCode } from './trusted-devices';

const PASSWORD_CHANGE_LIMIT = 5;
const tooMany = () => new HttpException('Too many login attempts. Try again later.', 429);

@Injectable()
export class AuthService {
  private readonly dummyHash = hashPassword(randomBytes(32).toString('hex'));
  constructor(private readonly db: DataSource, private readonly mfa: MfaService) {}
  async login(input: LoginDto, req: AuthRequest) {
    const ip = clientContext(req).ipAddress ?? 'unknown';
    const keys = await loginKeys(this.db, input.email, ip);
    await this.db.query(`DELETE FROM login_attempts WHERE key IN (SELECT key FROM login_attempts WHERE "expiresAt" <= now() LIMIT 100)`);
    // Service, address and account-from-address counters in one round trip; any one over its limit refuses.
    const limited = [{ key: attemptKey('login-service', 'all'), ...LOGIN_LIMITS.service }, { key: keys.ip, ...LOGIN_LIMITS.ip }, { key: keys.emailAndIp, ...LOGIN_LIMITS.emailAndIp }];
    const counts = await countAttempts(this.db, limited);
    if (counts.some((count, index) => count > limited[index].limit)) throw tooMany();
    // Checked before the password, so a locked account rejects even a correct password; known and unknown emails alike.
    if (await readAttempts(this.db, keys.email) >= LOGIN_LIMITS.emailFailures.limit) throw tooMany();
    const user = await this.db.getRepository(User).createQueryBuilder('user').addSelect(['user.passwordHash', 'user.authVersion']).where('lower(user.email) = :email', { email: input.email }).getOne();
    const matches = await verifyPassword(user?.passwordHash ?? await this.dummyHash, input.password);
    if (!user || !user.passwordHash || !matches || user.status !== UserStatus.ACTIVE) {
      const failures = await countAttempt(this.db, keys.email, LOGIN_LIMITS.emailFailures.seconds);
      // After the answer, so it takes as long for an email nobody has. The counter is atomic: one request reaches the number.
      if (failures === MANY_WRONG_PASSWORDS && user?.status === UserStatus.ACTIVE) setImmediate(() => void recordWrongPasswords(this.db, user.id)
        .catch((error: unknown) => Logger.error(`Recording wrong passwords failed: ${trustFailureCode(error)}`, 'Auth')));
      throw new UnauthorizedException('Invalid email or password');
    }
    await clearAttempts(this.db, [keys.email, keys.emailAndIp]);
    // A forced password change, then MFA when enrolled or required; nobody gets staff access before those steps.
    // A password sign-in: never counted as a Google one, whatever an unfinished Google sign-in left in this browser, and
    // never as setting up an account because of a step an earlier, unfinished sign-in left in this session.
    delete req.session.mfaPending;
    return this.mfa.startSession(user, req, null);
  }

  /**
   * Self-service change from a full session, or the forced change after signing in with an administrator-set password.
   * Every session of the user ends; this one continues (a full session under a new ID, or the next sign-in step).
   */
  async changePassword(input: ChangePasswordDto, req: AuthRequest) {
    const forced = Boolean(req.session.mfaPending);
    const actor = forced ? this.mfa.pendingUser(req, 'password') : this.mfa.fullSessionUser(req);
    const limitKey = passwordChangeKey(actor.id);
    if (await countAttempt(this.db, limitKey, WINDOW_SECONDS) > PASSWORD_CHANGE_LIMIT) throw new HttpException('Too many password change attempts. Try again later.', 429);
    const stored = await this.db.getRepository(User).createQueryBuilder('user').addSelect('user.passwordHash').where('user.id = :id', { id: actor.id }).getOne();
    if (!stored?.passwordHash || !await verifyPassword(stored.passwordHash, input.currentPassword)) throw new BadRequestException('Your current password is incorrect');
    // The current password was just verified, so comparing with it is the reuse check.
    if (input.newPassword === input.currentPassword) throw new BadRequestException('Choose a new password that differs from your current one');
    const passwordHash = await hashPassword(input.newPassword);
    const updated = await this.db.transaction(async manager => {
      const user = await manager.getRepository(User).createQueryBuilder('user').addSelect(['user.authVersion', 'user.passwordHash'])
        .setLock('pessimistic_write').where('user.id = :id', { id: actor.id }).getOne();
      // An administrator edit or another change since this request was authorized wins.
      if (!user || user.status !== UserStatus.ACTIVE || user.authVersion !== actor.authVersion || user.passwordHash !== stored.passwordHash) {
        throw new UnauthorizedException('Your sign-in expired. Sign in again.');
      }
      await manager.getRepository(User).update(user.id, { passwordHash, mustChangePassword: false });
      Object.assign(user, { passwordHash: null, mustChangePassword: false });
      await revokeUserSessions(manager, user);
      await manager.insert(StaffSecurityEvent, { userId: user.id, actorId: user.id, type: SecurityEventType.PASSWORD_CHANGED, metadata: { forced } });
      return user;
    });
    await clearAttempts(this.db, limitKey);
    if (!forced) return this.mfa.continueSession(req, updated);
    // Setting up an account: when this sign-in completes, linking Google is offered without asking again (section 71).
    req.session.mfaPending!.setup = true;
    return this.mfa.startSession(updated, req);
  }
}
