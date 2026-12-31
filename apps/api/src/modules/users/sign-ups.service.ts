import { randomBytes } from 'node:crypto';
import { BadRequestException, ConflictException, GoneException, HttpException, Injectable, NotFoundException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { DataSource, type EntityManager } from 'typeorm';
import { webOrigins } from '../../config/environment';
import { lockAdministration } from '../auth/administration';
import { attemptKey, countAttempt } from '../auth/attempts';
import { SecurityEventType } from '../auth/mfa.entity';
import { hashPassword, verifyPassword } from '../auth/password';
import { digest } from '../onboarding/verification-code';
import { SignUpEnd } from './sign-up.entity';
import { CLEARED, LINK_DAYS, recordLink, STATE_SQL, type LinkState } from './sign-up-rows';
import type { SendSignUpDto, ShareSignUpDto } from './sign-ups.dto';
import { SIGN_UP_ROLES, type Role, type User } from './user.entity';

interface Link { id: string; role: Role; state: LinkState; codeHash: string | null }
const QUARTER_HOUR = 900;
/** Limits of its own, never the staff sign-in's: opens and sends from one address and sends for one link in 15 minutes, and sends in all in a minute. */
export const OPENS = 100, SENDS = 20, LINK_SENDS = 10, ALL_SENDS = 60;
/** One answer for expired, cancelled, declined and unknown: which one is never said. */
const ended = () => new GoneException({ reason: 'LINK_ENDED', message: 'This link doesn’t work any more. Ask the person who sent it for a new one.' });
const alreadyUsed = () => new ConflictException({ reason: 'LINK_USED', message: 'Someone already signed up with this link. What you just typed wasn’t sent.' });

/** Section 104: a link for one new staff member, who types their own details; an administrator approves them with the code the page showed them. */
@Injectable()
export class SignUpsService {
  constructor(private readonly db: DataSource, private readonly config: ConfigService) {}

  /** The link is answered this once: only its hash is kept. */
  async share(actor: User, { role, note }: ShareSignUpDto) {
    if (!SIGN_UP_ROLES.includes(role)) throw new BadRequestException('A sign-up link can’t be for this role. Add them by hand.');
    const secret = randomBytes(32).toString('hex');
    return this.db.transaction(async manager => {
      await lockAdministration(manager, actor);
      const [link]: { id: string; expiresAt: Date }[] = await manager.query(`INSERT INTO staff_sign_ups ("tokenHash", role, note, "createdBy", "expiresAt")
        VALUES ($1, $2, $3, $4, now() + interval '${LINK_DAYS} days') RETURNING id, "expiresAt"`, [digest(secret), role, note || null, actor.id]);
      await recordLink(manager, SecurityEventType.SIGN_UP_LINK_SHARED, actor.id, role);
      return { id: link.id, role, expiresAt: link.expiresAt, url: `${webOrigins({ WEB_ORIGIN: this.config.getOrThrow<string>('WEB_ORIGIN') })[0]}/sign-up#${secret}` };
    });
  }

  async cancel(actor: User, id: string) {
    return this.db.transaction(async manager => {
      await lockAdministration(manager, actor);
      const [link]: Link[] = await manager.query(`SELECT id, role, ${STATE_SQL} AS state FROM staff_sign_ups WHERE id = $1 FOR UPDATE`, [id]);
      if (!link) throw new NotFoundException({ reason: 'NO_LINK', message: 'This link has already ended. Reload to see it as it is now.' });
      if (link.state === 'WAITING') throw new ConflictException({ reason: 'JUST_USED', title: 'Someone has just signed up with it', message: 'The link wasn’t cancelled. Reload to review the sign-up.' });
      if (link.state !== 'OPEN') throw new ConflictException({ reason: 'ALREADY_ENDED', title: 'This link has already ended', message: 'Nothing was changed. Reload to see it as it is now.' });
      await manager.query(`UPDATE staff_sign_ups SET ended = '${SignUpEnd.CANCELLED}', "endedAt" = now(), "endedBy" = $2, ${CLEARED} WHERE id = $1`, [id, actor.id]);
      await recordLink(manager, SecurityEventType.SIGN_UP_LINK_CANCELLED, actor.id, link.role);
      return { id };
    });
  }

  /** What the link's page shows: the role while it can be used, else only whether the sign-up waits or was approved. Uses nothing up. */
  async open(token: string, address: string) {
    await this.limit(`open:${address}`, OPENS);
    const link = await this.find(this.db.manager, token);
    if (!link || link.state === 'ENDED') throw ended();
    return link.state === 'OPEN' ? { state: link.state, role: link.role } : { state: link.state };
  }

  /**
   * Saves what they typed, for an administrator to approve: no account and no session. The same details sent again after a lost answer
   * carry the same code, so they are answered as sent. Hashing is slow and happens before the row is locked.
   */
  async send(dto: SendSignUpDto, address: string) {
    await this.limit(`send:${address}`, SENDS);
    const link = await this.find(this.db.manager, dto.token);
    if (!link) throw ended();
    await this.limit(`link:${link.id}`, LINK_SENDS);
    // Last, and only for a real link: nobody without one can use up everyone's minute.
    await this.limit('all', ALL_SENDS, 60, 'Too many people are signing up right now. Try again in a minute.');
    if (link.state !== 'OPEN') return this.sentBefore(link, dto.code);
    const [passwordHash, codeHash] = [await hashPassword(dto.password), await hashPassword(dto.code)];
    const now = await this.db.transaction(async manager => {
      const current = await this.find(manager, dto.token, true);
      if (current?.state === 'OPEN') await manager.query(`UPDATE staff_sign_ups SET "usedAt" = now(), "firstName" = $2, "lastName" = $3, email = $4, "passwordHash" = $5, "codeHash" = $6 WHERE id = $1`,
        [current.id, dto.firstName, dto.lastName, dto.email, passwordHash, codeHash]);
      return current;
    });
    return now?.state === 'OPEN' ? { state: 'WAITING' as const } : this.sentBefore(now, dto.code);
  }
  private async sentBefore(link: Link | undefined, code: string) {
    if (!link || link.state === 'ENDED') throw ended();
    if (!link.codeHash || !await verifyPassword(link.codeHash, code)) throw alreadyUsed();
    return { state: 'WAITING' as const };
  }

  private async find(manager: EntityManager, token: string, lock = false): Promise<Link | undefined> {
    const [link]: Link[] = await manager.query(`SELECT id, role, "codeHash", ${STATE_SQL} AS state FROM staff_sign_ups WHERE "tokenHash" = $1${lock ? ' FOR UPDATE' : ''}`, [digest(token)]);
    return link;
  }
  private async limit(key: string, max: number, seconds = QUARTER_HOUR, message = 'Too many tries. Try again in 15 minutes.') {
    if (await countAttempt(this.db, attemptKey('sign-up', key), seconds) > max) throw new HttpException({ reason: 'TOO_MANY', message }, 429);
  }
}
