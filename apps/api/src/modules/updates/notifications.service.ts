import { createHash, randomBytes } from 'node:crypto';
import { trackJob } from '../health/job-runs';
import { BadRequestException, BeforeApplicationShutdown, Injectable, Logger, OnApplicationBootstrap } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { DataSource, EntityManager } from 'typeorm';
import { webOrigins } from '../../config/environment';
import { EmailService } from '../email/email.service';
import { type MessageReason, NEVER_RETRY } from '../../common/delivery-reasons';
import { DispatcherApplication, Invitation } from '../onboarding/entities';
import { onboardingLimit } from '../onboarding/rate-limit';
import { CLAIMS_ALERT_RECIPIENTS_SQL, EMERGENCY_ALERT_RECIPIENTS_SQL, GM_ESCALATION_SQL, isRecoveryManager, IT_ALERT_RECIPIENTS_SQL, RECOVERY_ALERT_RECIPIENTS_SQL, Role, SAFETY_LEADERS, User, UserStatus } from '../users/user.entity';
import { claimDueMessage, overdueMessage, setupCompleteMessage, staffAlertMessage, type StaffAlertKind } from './notification-messages';
import { accidentDriver, stillSafetyRecipient } from './accident-alert';
import { FOOTAGE_NEEDED_SQL, OPEN_STATUSES_SQL } from '../insurance/insurance.dto';
import { holdOwnSignIn } from '../auth/administration';
import { alertTargets, isLoadRecoveryKind, itPeople, type LoadRecoveryKind, queueGroupAlert, itRequestOpen, seatRequestOpen } from './groups';
import { recoveryPersonMessage } from './load-recovery-group';
import { passwordNoticeText, possibleAlertText, possibleWaiting } from './help-keywords';
import { overdueRemovals } from './overdue';
import { TelegramClient, TelegramError } from './telegram.client';
import { endConnections } from './help-disconnect';
import { ApplicantUpdateSettings, NotificationDelivery, type NotificationKind, StaffTelegramLink, StaffTelegramLinkToken, type UpdateChannel } from './updates.entity';
import { DELIVERY_RETRY, UpdatesService } from './updates.service';

const LINK_TTL_MS = 30 * 60000;
const hash = (token: string) => createHash('sha256').update(token).digest('hex');
type Claimed = Pick<NotificationDelivery, 'id' | 'kind' | 'applicationId' | 'recipientId' | 'referenceId' | 'channel' | 'status' | 'attempts'>;
type Row = Pick<NotificationDelivery, 'kind' | 'applicationId' | 'recipientId' | 'referenceId' | 'channel' | 'status' | 'failureCode'>;

/**
 * Notifications beyond applicant decisions: "setup complete" for the new hire (their chosen channels) and Telegram alerts
 * for staff (review waiting for the assigned manager; a new IT setup checklist, or accounts to remove after a dispatcher
 * left, for IT people: every IT specialist, else every administrator). Same outbox rules as
 * decision updates: queued in the causing transaction, sent after commit, swept and retried; no text or addresses stored.
 */
@Injectable()
export class NotificationsService implements OnApplicationBootstrap, BeforeApplicationShutdown {
  private readonly logger = new Logger('Notifications');
  private timer: NodeJS.Timeout | null = null;
  private sweeping = false;
  constructor(private readonly db: DataSource, private readonly email: EmailService, private readonly telegram: TelegramClient,
    private readonly updates: UpdatesService, private readonly config: ConfigService) {}
  onApplicationBootstrap() {
    if (this.timer) clearInterval(this.timer);
    this.sweep();
    this.timer = setInterval(() => this.sweep(), DELIVERY_RETRY.sweepMs);
    this.timer.unref();
  }
  beforeApplicationShutdown() { if (this.timer) clearInterval(this.timer); this.timer = null; }
  private origin() { return webOrigins({ WEB_ORIGIN: this.config.getOrThrow<string>('WEB_ORIGIN') })[0]; }

  /** In the IT completion transaction: the new hire's chosen channels (email by default). */
  async queueSetupComplete(em: EntityManager, request: { id: string; applicationId: string }) {
    const settings = await em.getRepository(ApplicantUpdateSettings).findOneBy({ applicationId: request.applicationId });
    const wantsEmail = settings?.email ?? true, wantsTelegram = settings?.telegram ?? false;
    const telegramSkipped = !this.telegram.enabled ? 'DISABLED' : settings?.telegramChatId ? null : 'NOT_CONNECTED';
    const rows: Row[] = [];
    // As for decisions: an unusable Telegram-only choice falls back to email so the message still arrives.
    if (wantsEmail || (wantsTelegram && telegramSkipped)) rows.push(this.row('SETUP_COMPLETE', { applicationId: request.applicationId }, request.id, 'EMAIL', this.email.enabled ? null : 'DISABLED'));
    if (wantsTelegram) rows.push(this.row('SETUP_COMPLETE', { applicationId: request.applicationId }, request.id, 'TELEGRAM', telegramSkipped));
    return this.insert(em, rows);
  }
  /** In the submission transaction: the application's assigned manager. */
  async queueReviewWaiting(em: EntityManager, application: Pick<DispatcherApplication, 'id' | 'assignedManagerId'>) {
    if (!application.assignedManagerId) return [];
    return this.routed(em, 'REVIEW_WAITING', [application.assignedManagerId], application.id);
  }
  /** In the approval transaction: IT people (every active IT specialist, else every active administrator). */
  async queueItSetupWaiting(em: EntityManager, request: { id: string }) {
    return this.routed(em, 'IT_SETUP_WAITING', await this.itPeopleIds(em), request.id);
  }
  /** With a removal's change (authorized 2026-11-02): IT people. Up to three for a notice: scheduled, due and, if asked, now. */
  async queueItRemoval(em: EntityManager, removal: { id: string }, kind: 'IT_REMOVAL_WAITING' | 'IT_REMOVAL_SCHEDULED' | 'IT_REMOVAL_DUE' | 'IT_REMOVAL_NOW') {
    return this.routed(em, kind, await this.itPeopleIds(em), removal.id);
  }
  /** With a leave's suspend or restore checklist (section 35): IT people. */
  async queueItLeave(em: EntityManager, request: { id: string }, kind: 'IT_LEAVE_SUSPEND' | 'IT_LEAVE_RESTORE') {
    return this.routed(em, kind, await this.itPeopleIds(em), request.id);
  }
  /** Section 48: a load board seat for IT to add, move or end; IT people. */
  async queueSeatWaiting(em: EntityManager, request: { id: string }) {
    return this.routed(em, 'LB_SEAT_WAITING', await this.itPeopleIds(em), request.id);
  }
  /**
   * The business-morning count of removals past their day (it/overdue): IT people and IT's group, and every active GM once any
   * is a full day overdue. Each points to the day's run; the message counts what is overdue when it is sent.
   */
  async queueOverdue(em: EntityManager, runId: string, overdue: number, escalated: number) {
    const ids = overdue ? await this.routed(em, 'IT_REMOVAL_OVERDUE', await this.itPeopleIds(em), runId) : [];
    if (!escalated) return ids;
    const gms: { id: string }[] = await em.query(`SELECT u.id FROM users u WHERE ${GM_ESCALATION_SQL} ORDER BY u."createdAt", u.id`);
    return [...ids, ...await this.routed(em, 'IT_OVERDUE_TO_GM', gms.map(gm => gm.id), runId)];
  }
  /** Section 67: the emergency administrator signed in; every other active administrator by Telegram, at once. People only, never a group. */
  async queueEmergencySignIn(em: EntityManager, userId: string) {
    const admins: { id: string }[] = await em.query(`SELECT u.id FROM users u WHERE ${EMERGENCY_ALERT_RECIPIENTS_SQL} AND u.id <> $1`, [userId]);
    return this.insert(em, await this.staffRows(em, 'EMERGENCY_SIGN_IN', admins.map(admin => admin.id), userId));
  }
  /**
   * Section 92 slice 4: an administrator account was added or changed. Every active everyday administrator, whoever did it and whoever it
   * is about included: an open browser is the risk, and there may be only one. People only, never a group.
   */
  async queueAdministratorChanged(em: EntityManager, userId: string) {
    const admins: { id: string }[] = await em.query(`SELECT u.id FROM users u WHERE ${EMERGENCY_ALERT_RECIPIENTS_SQL}`);
    return this.insert(em, await this.staffRows(em, 'ADMIN_CHANGED', admins.map(admin => admin.id), userId));
  }
  /** Whether that message would reach anyone now. */
  async administratorsTold(): Promise<boolean> {
    if (!this.telegram.enabled) return false;
    const [{ told }]: { told: boolean }[] = await this.db.query(`SELECT EXISTS(SELECT 1 FROM users u JOIN staff_telegram_links l ON l."userId" = u.id WHERE ${EMERGENCY_ALERT_RECIPIENTS_SQL}) AS told`);
    return told;
  }
  private async itPeopleIds(em: EntityManager) { return (await itPeople(em)).map(person => person.id); }
  /** A team lead's ask: the person's responsible manager when they came through onboarding, else every active dispatch manager. */
  async queueSeatAsked(em: EntityManager, request: { id: string }, managerIds: string[]) {
    return this.routed(em, 'LB_SEAT_ASKED', managerIds, request.id);
  }
  /** Section 98: a new load recovery, or its load is delivered or not: the Load recovery group, or every recovery manager while it can't get it. */
  async queueLoadRecovery(em: EntityManager, recovery: { id: string }, kind: LoadRecoveryKind) {
    const managers: { id: string }[] = await em.query(`SELECT u.id FROM users u WHERE ${RECOVERY_ALERT_RECIPIENTS_SQL}`);
    return this.routed(em, kind, managers.map(manager => manager.id), recovery.id);
  }
  /**
   * Section 98: a message the Load recovery group didn't get goes to every recovery manager instead, unless they have their own already
   * (the alert goes to both). In the step that records it, and dated as the group's was: System health reads the two as one alert.
   */
  async queueRecoveryInstead(em: EntityManager, groupDeliveryId: string): Promise<string[]> {
    const rows: { id: string; status: string }[] = await em.query(`INSERT INTO notification_deliveries (kind, "recipientId", "referenceId", channel, status, "failureCode", "createdAt")
      SELECT d.kind, p.id, d."referenceId", 'TELEGRAM', CASE WHEN p.linked THEN 'PENDING' ELSE 'SKIPPED' END, CASE WHEN p.linked THEN NULL ELSE 'NOT_CONNECTED' END, d."createdAt"
      FROM telegram_group_deliveries d, (SELECT u.id, EXISTS(SELECT 1 FROM staff_telegram_links l WHERE l."userId" = u.id) AS linked FROM users u WHERE ${RECOVERY_ALERT_RECIPIENTS_SQL}) p
      WHERE d.id = $1 AND NOT EXISTS(SELECT 1 FROM notification_deliveries n WHERE n.kind = d.kind AND n."recipientId" = p.id AND n."referenceId" = d."referenceId" AND n."createdAt" >= d."createdAt")
      RETURNING id, status`, [groupDeliveryId]);
    return rows.filter(row => row.status === 'PENDING').map(row => row.id);
  }
  /** After the causing transaction commits. Never throws into the request. */
  dispatch(ids: string[]) { if (ids.length) this.email.runInBackground(() => this.deliver(ids)); }
  sweep() {
    if (this.sweeping || (!this.email.enabled && !this.telegram.enabled)) return;
    this.sweeping = true;
    this.email.runInBackground(() => trackJob(this.db, 'STAFF_ALERTS', () => this.deliver(null)).finally(() => { this.sweeping = false; }));
  }

  // Staff Telegram connection (Account security): the same bot and polling as applicant updates.
  async telegramView(user: User) {
    const link = await this.db.getRepository(StaffTelegramLink).findOneBy({ userId: user.id });
    // Claims alerts reach a GM only while there is no active claims manager, so the page lists them only then; IT's reach an
    // administrator only while there is no active IT specialist.
    const [{ claims, it }]: { claims: boolean; it: boolean }[] = await this.db.query(`SELECT EXISTS(SELECT 1 FROM users u WHERE u.id = $1 AND ${CLAIMS_ALERT_RECIPIENTS_SQL}) AS claims,
      EXISTS(SELECT 1 FROM users u WHERE u.id = $1 AND ${IT_ALERT_RECIPIENTS_SQL}) AS it`, [user.id]);
    return { available: this.telegram.enabled, connected: !!link, username: link?.username ?? null, alerts: alertsFor(user.role, claims, it, user.emergency, isRecoveryManager(user)) };
  }
  async telegramConnectLink(user: User) {
    if (!this.telegram.enabled) throw new BadRequestException('Telegram alerts are not available yet.');
    await onboardingLimit(this.db, 'staff-telegram-link:' + user.id, 10, 3600);
    // Start pressed a moment ago with the link this one replaces still counts, also while another
    // check is reading (waited for, as Check now does). Reading Telegram may fail; the new link works anyway.
    await this.updates.pollTelegram(true).catch(() => undefined);
    const token = randomBytes(32).toString('base64url');
    // Under their row, still signed in as this request was: no link is made while an administrator signs them out (section 92).
    await this.db.transaction(async em => {
      // One at a time for a person, so only the newest link works. One the bot is using right now is left to it: waiting for it could block both.
      await em.query('SELECT pg_advisory_xact_lock(hashtextextended($1, 0))', ['staff-telegram-link:' + user.id]);
      await holdOwnSignIn(em, user);
      await em.query(`DELETE FROM staff_telegram_link_tokens WHERE id IN (SELECT id FROM staff_telegram_link_tokens WHERE "userId" = $1 AND "consumedAt" IS NULL FOR UPDATE SKIP LOCKED)`, [user.id]);
      await em.getRepository(StaffTelegramLinkToken).save({ userId: user.id, tokenHash: hash(token), expiresAt: new Date(Date.now() + LINK_TTL_MS), consumedAt: null });
    });
    return { url: `https://t.me/${this.telegram.botUsername}?start=${token}`, expiresAt: new Date(Date.now() + LINK_TTL_MS) };
  }
  async telegramCheck(user: User) {
    if (!this.telegram.enabled) throw new BadRequestException('Telegram alerts are not available yet.');
    await onboardingLimit(this.db, 'staff-telegram-check:' + user.id, 30, 600);
    await this.updates.pollTelegram();
    return this.telegramView(user);
  }
  async telegramDisconnect(user: User) {
    // Section 105: IT's answers stop going to that chat too, as when an administrator disconnects it.
    await this.db.transaction(em => endConnections(em, { userId: user.id }));
    return this.telegramView(user);
  }

  private row(kind: NotificationKind, recipient: { applicationId?: string; recipientId?: string }, referenceId: string, channel: UpdateChannel, skipped: MessageReason | null): Row {
    return { kind, applicationId: recipient.applicationId ?? null, recipientId: recipient.recipientId ?? null, referenceId, channel, status: skipped ? 'SKIPPED' : 'PENDING', failureCode: skipped };
  }
  /** People, the department's group or both, as Admin › Telegram says (section 34). Returns the person rows to send now. */
  private async routed(em: EntityManager, kind: Exclude<StaffAlertKind, 'CLAIM_REPORT' | 'INSURANCE_EXPIRING' | 'EMERGENCY_SIGN_IN' | 'ADMIN_CHANGED' | 'CLAIM_DUE' | 'INCIDENT_ASKED' | 'IT_HELP_PASSWORD'>, userIds: string[], referenceId: string) {
    const targets = await alertTargets(em, kind);
    if (targets.groupId) await queueGroupAlert(em, targets.groupId, kind, referenceId);
    return targets.people ? this.insert(em, await this.staffRows(em, kind, userIds, referenceId)) : [];
  }
  /** Staff alerts are Telegram only; someone who has not connected Telegram gets a SKIPPED record instead. */
  private async staffRows(em: EntityManager, kind: StaffAlertKind, userIds: string[], referenceId: string) {
    if (!userIds.length) return [];
    const linked = new Set((await em.getRepository(StaffTelegramLink).createQueryBuilder('link').where('link.userId IN (:...ids)', { ids: userIds }).getMany()).map(link => link.userId));
    return userIds.map(id => this.row(kind, { recipientId: id }, referenceId, 'TELEGRAM', !this.telegram.enabled ? 'DISABLED' : linked.has(id) ? null : 'NOT_CONNECTED'));
  }
  private async insert(em: EntityManager, rows: Row[]) {
    if (!rows.length) return [];
    const saved = await em.getRepository(NotificationDelivery).save(rows.map(row => ({ ...row, sentAt: null })));
    return saved.filter(row => row.status === 'PENDING').map(row => row.id);
  }
  /** Claims rows atomically (FOR UPDATE SKIP LOCKED); see UpdatesService.claim for the same rules on decision updates. */
  private async claim(ids: string[] | null): Promise<Claimed[]> {
    const due = ids ? `id = ANY($2::uuid[]) AND status = 'PENDING'`
      : `(status = 'PENDING' AND COALESCE("claimedAt","createdAt") < now() - interval '${DELIVERY_RETRY.pendingAfter}') OR (status = 'SENDING' AND "claimedAt" < now() - interval '${DELIVERY_RETRY.claimTimeout}')`;
    const [rows]: [Claimed[], number] = await this.db.query(`WITH due AS (SELECT id FROM notification_deliveries WHERE ${due} ORDER BY "createdAt" LIMIT ${DELIVERY_RETRY.batch} FOR UPDATE SKIP LOCKED)
      UPDATE notification_deliveries d SET status = CASE WHEN d.attempts >= $1 THEN 'FAILED' ELSE 'SENDING' END,
       "failureCode" = CASE WHEN d.attempts >= $1 THEN 'MAX_ATTEMPTS' ELSE d."failureCode" END,
       attempts = CASE WHEN d.attempts >= $1 THEN d.attempts ELSE d.attempts + 1 END, "claimedAt" = now()
      FROM due WHERE d.id = due.id RETURNING d.id, d.kind, d."applicationId", d."recipientId", d."referenceId", d.channel, d.status, d.attempts`,
      ids ? [DELIVERY_RETRY.maxAttempts, ids] : [DELIVERY_RETRY.maxAttempts]);
    for (const row of rows) if (row.status === 'FAILED') this.logger.warn(`${row.kind} ${row.channel} notification failed: MAX_ATTEMPTS`);
    return rows.filter(row => row.status === 'SENDING');
  }
  private async deliver(ids: string[] | null) {
    for (const delivery of await this.claim(ids)) {
      const result = await this.send(delivery).catch((): MessageReason => 'FAILED');
      // Nothing went wrong when the alert no longer applies, or they no longer get this kind: recorded as skipped, not failed.
      const skipped = result === 'NO_LONGER_DUE' || result === 'NOT_RECIPIENT';
      if (result !== true && !skipped) this.logger.warn(`${delivery.kind} ${delivery.channel} notification failed: ${result}`);
      const final = result === true || NEVER_RETRY.has(result) || delivery.attempts >= DELIVERY_RETRY.maxAttempts;
      // Only this claim may finish the row.
      await this.db.getRepository(NotificationDelivery).update({ id: delivery.id, status: 'SENDING', attempts: delivery.attempts },
        result === true ? { status: 'SENT', sentAt: new Date(), failureCode: null } : { status: skipped ? 'SKIPPED' : final ? 'FAILED' : 'PENDING', failureCode: result });
    }
  }
  /** Resolves the recipient at send time (current email, connected chat, active account) and sends one message. */
  private async send(delivery: Claimed): Promise<true | MessageReason> {
    const telegram = (chatId: string, text: string) => this.telegram.sendMessage(chatId, text).then(() => true as const, (error: unknown): MessageReason => error instanceof TelegramError ? error.code : 'FAILED');
    if (delivery.kind === 'SETUP_COMPLETE') {
      const content = setupCompleteMessage();
      if (delivery.channel === 'EMAIL') {
        const application = await this.db.getRepository(DispatcherApplication).findOneBy({ id: delivery.applicationId! });
        const invitation = application && await this.db.getRepository(Invitation).findOneBy({ id: application.invitationId });
        return invitation?.email ? this.email.sendStatusUpdate(invitation.email, content) : 'NO_ADDRESS';
      }
      const settings = await this.db.getRepository(ApplicantUpdateSettings).findOneBy({ applicationId: delivery.applicationId! });
      return settings?.telegramChatId ? telegram(settings.telegramChatId, content.telegram) : 'NOT_CONNECTED';
    }
    const user = await this.db.getRepository(User).findOneBy({ id: delivery.recipientId! });
    if (!user || user.status !== UserStatus.ACTIVE) return 'INACTIVE';
    // A claims alert only while they're still a recipient by the rule it was queued with (CLAIMS_ALERT_RECIPIENTS_SQL): the
    // claims manager, or a GM while there is no active claims manager. Their role, or who manages claims, may have changed.
    if (delivery.kind === 'CLAIM_REPORT' || delivery.kind === 'INSURANCE_EXPIRING' || delivery.kind === 'CLAIM_DUE') {
      const [{ recipient }]: { recipient: boolean }[] = await this.db.query(`SELECT EXISTS(SELECT 1 FROM users u WHERE u.id = $1 AND ${CLAIMS_ALERT_RECIPIENTS_SQL}) AS recipient`, [user.id]);
      if (!recipient) return 'NOT_RECIPIENT';
    }
    const [reminded]: { kind: string; current: boolean }[] = delivery.kind === 'INSURANCE_EXPIRING' ? await this.db.query(`SELECT r.kind, CASE WHEN r.kind = 'COI'
      THEN EXISTS(SELECT 1 FROM mc_documents d JOIN mcs m ON m.id = d."mcId" AND m."archivedAt" IS NULL WHERE d."mcId" = r."recordId" AND d.kind = 'COI' AND d."replacedAt" IS NULL AND d."expiresOn" = r."expiresOn")
      ELSE EXISTS(SELECT 1 FROM insurance_policies p JOIN mcs m ON m.id = p."mcId" AND m."archivedAt" IS NULL WHERE p.id = r."recordId" AND p."archivedAt" IS NULL AND p."expiresOn" = r."expiresOn") END AS current
      FROM insurance_reminders r WHERE r.id = $1`, [delivery.referenceId]) : [];
    // IT's alerts only while they're still IT people (an IT specialist, or an administrator while there is none), and the GM's
    // escalation only while they're a GM: someone may have been added as IT, or changed role, since it was queued.
    const recipientRule = IT_KINDS.has(delivery.kind) ? IT_ALERT_RECIPIENTS_SQL : delivery.kind === 'IT_OVERDUE_TO_GM' ? GM_ESCALATION_SQL : delivery.kind === 'EMERGENCY_SIGN_IN' || delivery.kind === 'ADMIN_CHANGED' ? EMERGENCY_ALERT_RECIPIENTS_SQL
      : isLoadRecoveryKind(delivery.kind) ? RECOVERY_ALERT_RECIPIENTS_SQL : null;
    if (recipientRule) {
      const [{ recipient }]: { recipient: boolean }[] = await this.db.query(`SELECT EXISTS(SELECT 1 FROM users u WHERE u.id = $1 AND ${recipientRule}) AS recipient`, [user.id]);
      if (!recipient) return 'NOT_RECIPIENT';
    }
    // The overdue counts are read now; nothing overdue any more is no longer due.
    const overdue = delivery.kind === 'IT_REMOVAL_OVERDUE' || delivery.kind === 'IT_OVERDUE_TO_GM' ? await overdueRemovals(this.db, delivery.kind === 'IT_OVERDUE_TO_GM' ? 1 : 0) : null;
    if (overdue && !overdue.count) return 'NO_LONGER_DUE';
    // A sign-in or account request done or cancelled since it was queued: nobody needs the alert now.
    // The same rule the group sender uses (itRequestOpen in groups.ts), so the two never disagree.
    if (!await itRequestOpen(this.db, delivery.kind, delivery.referenceId)) return 'NO_LONGER_DUE';
    // Renewed, archived or given a new date since it was queued: no longer due.
    if (delivery.kind === 'INSURANCE_EXPIRING' && !reminded?.current) return 'NO_LONGER_DUE';
    // Section 56: a claim date still due (the claim open, the date unchanged and not marked done, the footage not saved), read now.
    const [due]: { kind: 'CLAIM_RESPOND' | 'CLAIM_FOOTAGE'; claimId: string; number: number; dueOn: string; daysLeft: number; current: boolean }[] = delivery.kind === 'CLAIM_DUE'
      ? await this.db.query(`SELECT r.kind, c.id AS "claimId", c.number, to_char(r."expiresOn", 'YYYY-MM-DD') AS "dueOn", (r."expiresOn" - (now() AT TIME ZONE 'America/New_York')::date) AS "daysLeft",
        (c.status IN ${OPEN_STATUSES_SQL} AND CASE WHEN r.kind = 'CLAIM_RESPOND' THEN c."respondBy" = r."expiresOn" ELSE ${FOOTAGE_NEEDED_SQL} END) AS current
        FROM insurance_reminders r JOIN claims c ON c.id = r."recordId" WHERE r.id = $1`, [delivery.referenceId]) : [];
    if (delivery.kind === 'CLAIM_DUE' && !due?.current) return 'NO_LONGER_DUE';
    // Insurance's ask is no longer due once Safety linked an incident to the claim.
    if (delivery.kind === 'INCIDENT_ASKED' && !(await this.db.query(`SELECT 1 FROM claims c WHERE c.id = $1 AND c."incidentAskedAt" IS NOT NULL AND c."incidentId" IS NULL AND c.status IN ${OPEN_STATUSES_SQL} AND c.kind IN ('AUTO_LIABILITY','OWN_EQUIPMENT')`, [delivery.referenceId])).length) return 'NO_LONGER_DUE';
    // A seat request decided, cancelled (leaving cancels them) or done since it was queued: nobody needs the alert now.
    if ((delivery.kind === 'LB_SEAT_WAITING' || delivery.kind === 'LB_SEAT_ASKED') && !await seatRequestOpen(this.db, delivery.kind, delivery.referenceId)) return 'NO_LONGER_DUE';
    const link = await this.db.getRepository(StaffTelegramLink).findOneBy({ userId: user.id });
    if (!link) return 'NOT_CONNECTED';
    if (isLoadRecoveryKind(delivery.kind)) {
      const text = await recoveryPersonMessage(this.db, delivery.kind, delivery.referenceId, this.origin());
      return text ? telegram(link.chatId, text) : 'NO_LONGER_DUE';
    }
    const [asked]: { memberId: string }[] = delivery.kind === 'LB_SEAT_ASKED' ? await this.db.query(`SELECT "memberId" FROM load_board_seat_requests WHERE id = $1`, [delivery.referenceId]) : [];
    const path = delivery.kind === 'TRUCK_GROUP_CHANGE' ? `/safety/drivers/${delivery.referenceId}` : delivery.kind === 'REVIEW_WAITING' ? `/onboarding/applications/${delivery.referenceId}` : delivery.kind.startsWith('IT_REMOVAL') ? `/it/tasks/removals/${delivery.referenceId}` : delivery.kind.startsWith('IT_LEAVE') ? `/it/tasks/leave/${delivery.referenceId}` : delivery.kind === 'LB_SEAT_WAITING' ? `/it/tasks/seats/${delivery.referenceId}`
      : delivery.kind === 'LB_SEAT_ASKED' ? (asked ? `/dispatch/dispatchers/${asked.memberId}` : '/dispatch/dispatchers') : delivery.kind === 'CLAIM_REPORT' ? '/insurance/claims/reports' : delivery.kind === 'INSURANCE_EXPIRING' ? (reminded?.kind === 'POLICY' ? '/insurance/policies' : '/insurance/company-documents') : `/it/tasks/${delivery.referenceId}`;
    if (due) return telegram(link.chatId, claimDueMessage({ kind: due.kind, number: `C-${String(due.number).padStart(4, '0')}`, dueOn: due.dueOn, daysLeft: Number(due.daysLeft) }, `${this.origin()}/insurance/claims/${due.claimId}`));
    // Section 56: Safety's claim alerts only while they're still the driver's Safety Manager (or, with none, a Safety Director or GM).
    if ((delivery.kind === 'ACCIDENT_REPORTED' || delivery.kind === 'INCIDENT_ASKED') && !await stillSafetyRecipient(this.db, delivery.referenceId, user.id)) return 'NOT_RECIPIENT';
    if (delivery.kind === 'ACCIDENT_REPORTED' || delivery.kind === 'INCIDENT_ASKED') {
      const driverId = await accidentDriver(this.db, delivery.referenceId);
      return telegram(link.chatId, staffAlertMessage(delivery.kind, `${this.origin()}${driverId ? `/safety/drivers/${driverId}` : '/safety'}`));
    }
    if (overdue) return telegram(link.chatId, overdueMessage(delivery.kind as 'IT_REMOVAL_OVERDUE' | 'IT_OVERDUE_TO_GM', overdue, `${this.origin()}/it/tasks?view=removal`));
    // Section 74: counted when sent; a password notice names its group and counts since this person's last one about it.
    if (delivery.kind === 'IT_HELP_POSSIBLE') return telegram(link.chatId, possibleAlertText(await possibleWaiting(this.db), `${this.origin()}/it/tasks?view=help`));
    if (delivery.kind === 'IT_HELP_PASSWORD') {
      const text = delivery.referenceId ? await passwordNoticeText(this.db, delivery.id, user.id, delivery.referenceId, `${this.origin()}/it/tasks?view=help`) : null;
      return text ? telegram(link.chatId, text) : 'NO_LONGER_DUE';
    }
    if (delivery.kind === 'IT_HELP_WAITING' || delivery.kind === 'IT_HELP_URGENT') return telegram(link.chatId, staffAlertMessage(delivery.kind, `${this.origin()}/it/tasks/help/${delivery.referenceId}`));
    if (delivery.kind === 'IT_ACCOUNT_WAITING') return telegram(link.chatId, staffAlertMessage(delivery.kind, `${this.origin()}/it/tasks/accounts/${delivery.referenceId}`));
    if (delivery.kind === 'EMERGENCY_SIGN_IN' || delivery.kind === 'ADMIN_CHANGED') return telegram(link.chatId, staffAlertMessage(delivery.kind, `${this.origin()}/staff-security?view=history`));
    if (delivery.kind === 'IT_SIGN_IN_WAITING') return telegram(link.chatId, staffAlertMessage(delivery.kind, `${this.origin()}/it/tasks?view=signin`));
    return telegram(link.chatId, staffAlertMessage(delivery.kind as Exclude<StaffAlertKind, 'IT_REMOVAL_OVERDUE' | 'IT_OVERDUE_TO_GM'>, `${this.origin()}${path}`));
  }
}
/** IT's people alerts: every active IT specialist, and every active administrator while none is on Telegram (IT_ALERT_RECIPIENTS_SQL). */
const IT_KINDS = new Set<string>(['IT_SETUP_WAITING', 'IT_REMOVAL_WAITING', 'IT_REMOVAL_SCHEDULED', 'IT_REMOVAL_DUE', 'IT_REMOVAL_NOW', 'IT_LEAVE_SUSPEND', 'IT_LEAVE_RESTORE', 'LB_SEAT_WAITING', 'IT_SIGN_IN_WAITING', 'IT_ACCOUNT_WAITING', 'IT_REMOVAL_OVERDUE', 'IT_HELP_WAITING', 'IT_HELP_URGENT', 'IT_HELP_POSSIBLE', 'IT_HELP_PASSWORD']);
/** Which alerts a role receives, for the Account security description. itRecipient: IT people now (an administrator only while no IT specialist is on Telegram). */
export function alertsFor(role: Role, claimsRecipient: boolean, itRecipient = role === Role.IT_SPECIALIST, emergency = false, recoveryManager = role === Role.RECOVERY_MANAGER): string[] {
  // The emergency administrator is never responsible for anything (section 67), so it gets neither review nor seat-ask alerts.
  const responsible = !emergency && (role === Role.DISPATCHER_MANAGER || role === Role.SYSTEM_ADMIN || role === Role.GENERAL_MANAGER);
  return [...(responsible ? ['REVIEW_WAITING'] : []),
    ...(itRecipient ? ['IT_SETUP_WAITING', 'IT_REMOVAL_WAITING', 'IT_LEAVE', 'LB_SEAT_WAITING', 'IT_ACCOUNT_WAITING', 'IT_SIGN_IN_WAITING', 'IT_REMOVAL_OVERDUE', 'IT_HELP_WAITING', 'IT_HELP_URGENT', 'IT_HELP_POSSIBLE', 'IT_HELP_PASSWORD'] : []),
    ...(role === Role.GENERAL_MANAGER ? ['IT_OVERDUE_TO_GM'] : []), ...(role === Role.SYSTEM_ADMIN && !emergency ? ['EMERGENCY_SIGN_IN', 'ADMIN_CHANGED'] : []), ...(responsible ? ['LB_SEAT_ASKED'] : []),
    // Section 98: a new load recovery, or its load ends, while the Load recovery group can't get it.
    ...(recoveryManager ? ['LOAD_RECOVERY'] : []),
    // Claims alerts: the claims manager's, and the GM's while there is no claims manager (CLAIMS_ALERT_RECIPIENTS_SQL, read by the caller).
    ...(claimsRecipient ? ['CLAIM_REPORT', 'INSURANCE_EXPIRING', 'CLAIM_DUE'] : []),
    // Section 56: Safety's accident alerts (the driver's Safety Manager, else the Safety Director and the GM).
    ...(role === Role.SAFETY_STAFF || SAFETY_LEADERS.includes(role) ? ['ACCIDENT_REPORTED', 'INCIDENT_ASKED'] : []),
    // Safety reminders (safety/reminders.ts): the Safety contact's morning message, and the Safety Director's and GM's (for drivers and units with no contact) plus the Monday summary.
    ...(role === Role.SAFETY_STAFF ? ['SAFETY_REMINDER'] : []), ...(SAFETY_LEADERS.includes(role) ? ['SAFETY_REMINDER', 'SAFETY_WEEKLY'] : [])];
}
