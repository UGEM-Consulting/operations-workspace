import { BadRequestException, Injectable } from '@nestjs/common';
import { DataSource, type EntityManager } from 'typeorm';
import { NotificationsService } from '../updates/notifications.service';
import type { User } from '../users/user.entity';
import { lockAdministration } from './administration';
import { MfaService } from './mfa.service';

/** What a change did. administrator: the account's id when it is an administrator before or after and more than its name changed. */
export interface AccountChange<T> { result: T; administrator: string | null }
/** Ends the first run of a change to an administrator, which only looks for refusals. */
class CodeNeeded extends Error {}

/**
 * Section 92 slice 4: every change an administrator makes to a staff account goes through here. It holds the administration lock and
 * checks they still are one; when the account is an administrator (before or after), their own authenticator code comes first and the
 * everyday administrators get a Telegram message, since an open browser alone must never be enough.
 */
@Injectable()
export class AdministratorChanges {
  constructor(private readonly db: DataSource, private readonly mfa: MfaService, private readonly notifications: NotificationsService) {}

  /**
   * change may run twice, so it writes only through its manager. For an administrator's account the first run finds every refusal (a
   * taken email included) and is rolled back, so no lock is held while the code is checked and a refused change never uses one up.
   * The code is counted and saved by itself: a wrong one always counts. Then the change runs again, with its refusals checked again.
   */
  async run<T>(actor: User, code: string | null | undefined, change: (manager: EntityManager) => Promise<AccountChange<T>>): Promise<T> {
    const attempt = (checked: boolean) => this.db.transaction(async manager => {
      await lockAdministration(manager, actor);
      const { result, administrator } = await change(manager);
      if (!administrator) return { result, alerts: [] };
      if (!checked) throw new CodeNeeded();
      return { result, alerts: await this.notifications.queueAdministratorChanged(manager, administrator) };
    });
    let done: Awaited<ReturnType<typeof attempt>>;
    try { done = await attempt(false); } catch (error) {
      if (!(error instanceof CodeNeeded)) throw error;
      // A page open since before slice 4 has no code field.
      if (!code) throw new BadRequestException({ reason: 'CODE_NEEDED', message: 'Reload the page: your authenticator code is needed.' });
      await this.mfa.checkAdministratorCode(actor, code);
      done = await attempt(true);
    }
    this.notifications.dispatch(done.alerts);
    return done.result;
  }
}
