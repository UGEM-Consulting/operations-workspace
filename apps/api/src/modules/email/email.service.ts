import { Injectable, Logger, OnApplicationShutdown, OnModuleInit } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { createTransport, type Transporter } from 'nodemailer';
import { DataSource } from 'typeorm';
import { verificationEmail } from './verification-email';
import { staffCodeEmail } from './staff-code-email';
import type { EmailCodePurpose } from '../auth/mfa-email';
import { JOB_RULES, recordEmailCheck, recordRun } from '../health/job-runs';
import { type MessageReason, NEVER_RETRY } from '../../common/delivery-reasons';
import { ADDRESS_REFUSED, deliveryFailureCode, SIGN_IN_REFUSED } from './failures';

const RETRY_DELAYS_MS = [1000, 4000];
const SHUTDOWN_DRAIN_MS = 15000;
// An hour, less 5 minutes: a refusal comes just after its 10-minute check began, so a full hour would wait for the seventh check.
const WAIT_AFTER_REFUSED_MS = 55 * 60_000;

/** Applicant email delivery over SMTP (Google Workspace in production, Mailpit locally). Disabled unless EMAIL_DELIVERY=smtp. */
@Injectable()
export class EmailService implements OnModuleInit, OnApplicationShutdown {
  private readonly logger = new Logger('Email');
  private readonly transport: Transporter | null;
  private readonly from: string | undefined;
  private readonly staffFrom: string | undefined;
  private readonly pending = new Set<Promise<void>>();
  private timer: NodeJS.Timeout | null = null;
  /**
   * When the email server refused this server's own sign-in, if that is the last it said. Never read from job_runs: during a deploy
   * the old server, still with the old password, would hold back the new one's checks.
   */
  private signInRefusedAt: number | null = null;
  constructor(private readonly config: ConfigService, private readonly db: DataSource) {
    this.from = config.get<string>('EMAIL_FROM');
    this.staffFrom = config.get<string>('STAFF_EMAIL_FROM');
    if (config.get('EMAIL_DELIVERY') !== 'smtp') { this.transport = null; return; }
    // validateEnvironment requires authenticated TLS (465/587) in production and a localhost inbox elsewhere.
    const port = Number(config.get('SMTP_PORT') ?? 465), user = config.get<string>('SMTP_USER');
    this.transport = createTransport({
      host: config.get<string>('SMTP_HOST'), port, secure: port === 465, requireTLS: port === 587,
      auth: user ? { user, pass: config.get<string>('SMTP_PASSWORD') } : undefined,
      tls: { minVersion: 'TLSv1.2' }, connectionTimeout: 10000, greetingTimeout: 10000, socketTimeout: 20000,
      disableFileAccess: true, disableUrlAccess: true,
    });
  }
  get enabled() { return this.transport !== null; }
  /** Staff two-step verification codes need their own sender (STAFF_EMAIL_FROM), never the applicant address. */
  get staffCodesEnabled() { return this.transport !== null && !!this.staffFrom; }
  onModuleInit() {
    if (!this.transport) return;
    // Report misconfiguration early without blocking startup. A restart checks at once, even after a refused sign-in.
    void this.check().then(result => { if (result === true) this.logger.log('SMTP connection verified'); });
    if (this.config.get('NODE_ENV') === 'test') return;
    this.timer = setInterval(() => void this.checkAgain(), JOB_RULES.SENDING_EMAIL.everyMs); this.timer.unref();
  }
  async onApplicationShutdown() {
    if (this.timer) clearInterval(this.timer); this.timer = null;
    // Let in-flight deliveries and their outcome records finish before a restart, within a bound.
    if (this.pending.size) await Promise.race([Promise.allSettled([...this.pending]), new Promise(resolve => setTimeout(resolve, SHUTDOWN_DRAIN_MS).unref())]);
  }
  /** Section 93: whether the email server accepts the workspace's sign-in. Sends no email. Never throws. */
  async check(): Promise<true | MessageReason> {
    const { transport } = this;
    if (!transport) return 'DISABLED';
    const result = await this.tries(() => transport.verify());
    if (result === true) await recordEmailCheck(this.db);
    else { this.logger.warn(`SMTP connection check failed: ${result}`); await recordRun(this.db, 'SENDING_EMAIL', { code: result }); }
    return result;
  }
  /** The timer's check: once an hour after a refused sign-in, so a wrong password isn't tried 144 times a day. */
  async checkAgain() { if (this.signInRefusedAt === null || Date.now() - this.signInRefusedAt >= WAIT_AFTER_REFUSED_MS) await this.check(); }
  /** Sends one verification code, retrying transient failures. Never throws; returns whether it was accepted. */
  sendVerificationCode(to: string, code: string): Promise<boolean> {
    return this.send(to, verificationEmail(code), 'Verification').then(result => result === true);
  }
  /** Sends one staff two-step verification code. Never throws; returns true or a safe failure code. */
  sendStaffCode(to: string, code: string, purpose: EmailCodePurpose): Promise<true | MessageReason> {
    if (!this.staffFrom) return Promise.resolve('DISABLED');
    return this.send(to, staffCodeEmail(code, purpose), 'Sign-in code', this.staffFrom);
  }
  /** Sends one application status update. Never throws; returns true or a safe failure code. */
  sendStatusUpdate(to: string, content: { subject: string; text: string; html: string }): Promise<true | MessageReason> {
    return this.send(to, content, 'Status update');
  }
  private async send(to: string, content: { subject: string; text: string; html: string }, kind: string, from = this.from): Promise<true | MessageReason> {
    const { transport } = this;
    if (!transport) return 'DISABLED';
    const result = await this.tries(() => transport.sendMail({ from, to, ...content }));
    if (result !== true) this.logger.error(`${kind} email delivery failed: ${result}`);
    // Every real email counts for System health's Sending email line, except one person's refused address (section 93).
    if (result !== ADDRESS_REFUSED) this.track(recordRun(this.db, 'SENDING_EMAIL', result === true ? undefined : { code: result }));
    return result;
  }
  /** Tries up to 3 times; a failure another try can't fix ends it. Returns true or a safe failure code. */
  private async tries(work: () => Promise<unknown>): Promise<true | MessageReason> {
    const result = await this.attempts(work);
    this.signInRefusedAt = result === SIGN_IN_REFUSED ? Date.now() : null;
    return result;
  }
  private async attempts(work: () => Promise<unknown>): Promise<true | MessageReason> {
    for (let attempt = 0; ; attempt++) {
      try { await work(); return true; }
      catch (error) {
        const failure = deliveryFailureCode(error);
        if (NEVER_RETRY.has(failure) || attempt >= RETRY_DELAYS_MS.length) return failure;
        await new Promise(resolve => setTimeout(resolve, RETRY_DELAYS_MS[attempt]));
      }
    }
  }
  /** Runs work after the HTTP response (equal response timing for matched and unmatched requests), tracked for shutdown. */
  runInBackground(task: () => Promise<void>): void {
    // setImmediate defers even the first query/connection until the current request has been answered.
    this.track(new Promise<void>(resolve => setImmediate(resolve)).then(task)
      .catch(() => this.logger.error('Background applicant email task failed')));
  }
  /** Work nobody waits for (it never rejects), finished before shutdown. */
  private track(work: Promise<void>) {
    const run: Promise<void> = work.finally(() => this.pending.delete(run));
    this.pending.add(run);
  }
}
