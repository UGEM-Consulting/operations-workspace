import { randomBytes } from 'node:crypto';
import type { ConfigService } from '@nestjs/config';
import { DataSource } from 'typeorm';
import { validateEnvironment } from '../src/config/environment';
import { databaseOptions } from '../src/database/options';
import { EmailService } from '../src/modules/email/email.service';
import { JOBS, recordRun } from '../src/modules/health/job-runs';
import { SystemHealthService } from '../src/modules/health/system-health';
import { RingCentralAccounts } from '../src/modules/ringcentral/ringcentral-accounts';
import { RingCentralService } from '../src/modules/ringcentral/ringcentral.service';
import { clearTables } from './clear-tables';

// Section 93 slice 1 (approved Dec 23, 2026): what System health's Sending email line says after each thing that can happen to
// the sign-in check or a real email. The mailer is made up; the database, the email service and the rules are real. Fictional data only.
const integration = process.env.TEST_DATABASE_URL ? describe : describe.skip;
const MIN = 60_000, HOUR = 60 * MIN;
const error = (code: string, command?: string) => Object.assign(new Error('535 person@example.test secret answer'), { code, command });
integration('Sending email on System health (disposable PostgreSQL)', () => {
  let db: DataSource, email: EmailService, health: SystemHealthService, settings: Record<string, unknown> = {};
  const verify = jest.fn(), sendMail = jest.fn(), logged: string[] = [];
  const settled = () => (email as unknown as { pending: Set<Promise<void>> }).pending;
  const send = async (fails?: Error) => { if (fails) sendMail.mockRejectedValue(fails); else sendMail.mockResolvedValue({}); const result = await email.sendStatusUpdate('person@example.test', { subject: 's', text: 't', html: 'h' }); await Promise.all(settled()); return result; };
  const check = (fails?: Error) => { if (fails) verify.mockRejectedValue(fails); else verify.mockResolvedValue(true); return email.check(); };
  // Moves everything recorded into the past, so the rules that count time can be tried.
  const later = (ms: number) => db.query(`UPDATE job_runs SET "lastRunAt" = "lastRunAt" - $1 * interval '1 ms', "lastFinishedAt" = "lastFinishedAt" - $1 * interval '1 ms', "lastOkAt" = "lastOkAt" - $1 * interval '1 ms', "lastFailedAt" = "lastFailedAt" - $1 * interval '1 ms' WHERE job = 'SENDING_EMAIL'`, [ms]);
  const line = async () => (await health.overview()).jobs.find(job => job.job === 'SENDING_EMAIL')!;
  const says = async () => { const { state, reason, failureCode } = await line(); return state === 'FAILING' ? [state, reason ?? failureCode] : [state]; };
  const atHome = async () => (await health.forNeedsYou()).jobs.filter(job => job.job === 'SENDING_EMAIL').map(job => job.state);
  const person = (name: string, role: string, method: string, { status = 'ACTIVE', confirmed = true } = {}) => db.query(`WITH u AS (INSERT INTO users ("firstName", "lastName", email, "passwordHash", role, status) VALUES ('Fictional', 'Staff', $1, 'x', $2, $3) RETURNING id)
    INSERT INTO staff_mfa ("userId", method, "secretCiphertext", "confirmedAt") SELECT id, $4::text, CASE WHEN $4::text = 'TOTP' THEN 'x' END, CASE WHEN $5 THEN now() END FROM u`, [`${name}@example.test`, role, status, method, confirmed]);

  beforeAll(async () => {
    const env = validateEnvironment({ NODE_ENV: 'test', DATABASE_URL: process.env.TEST_DATABASE_URL ?? 'postgresql://localhost/operations_m2_test', CORS_ORIGINS: 'http://localhost:3000',
      WEB_ORIGIN: 'http://localhost:3000', SESSION_SECRET: randomBytes(32).toString('hex'), BFF_SHARED_SECRET: randomBytes(32).toString('hex'), SESSION_TTL_SECONDS: 3600 });
    if (!new URL(env.DATABASE_URL).pathname.endsWith('_test')) throw new Error('Dedicated _test database required');
    db = await new DataSource(databaseOptions(env)).initialize(); await db.runMigrations(); await clearTables(db, 'TRUNCATE users CASCADE');
    const config = { get: (name: string) => settings[name] } as unknown as ConfigService;
    health = new SystemHealthService(db, config, {} as never, {} as never, {} as never, {} as never, {} as never, new RingCentralService(db, { configured: false } as never), new RingCentralAccounts(db, { configured: false } as never, { get: () => undefined } as never));
    email = new EmailService(config, db);
    Object.assign(email, { transport: { verify, sendMail }, from: 'ops@example.test', staffFrom: 'staff@example.test' });
    const logger = (email as unknown as { logger: { error: () => void; warn: () => void; log: () => void } }).logger;
    for (const level of ['error', 'warn', 'log'] as const) jest.spyOn(logger, level).mockImplementation(((text: string) => { logged.push(text); }) as () => void);
  }, 60000);
  beforeEach(async () => {
    settings = { NODE_ENV: 'test', STORAGE_DRIVER: 'none', EMAIL_DELIVERY: 'smtp', STAFF_EMAIL_FROM: 'staff@example.test' };
    verify.mockReset(); sendMail.mockReset(); logged.length = 0; Object.assign(email, { signInRefusedAt: null }); health.startedAt = new Date(Date.now() - 24 * HOUR);
    await db.query('DELETE FROM job_runs'); await db.query('DELETE FROM staff_mfa'); await db.query('DELETE FROM users');
  });
  afterAll(async () => { if (db?.isInitialized) { await db.query('DELETE FROM job_runs'); await db.query('DELETE FROM staff_mfa'); await db.query('DELETE FROM users'); await db.destroy(); } });

  it('works when the check passes or an email is accepted, and is Late when no check finishes for 30 minutes', async () => {
    expect(await check()).toBe(true); expect(sendMail).not.toHaveBeenCalled();
    expect(await says()).toEqual(['WORKING']);
    await later(31 * MIN); expect(await says()).toEqual(['LATE']); expect(await atHome()).toEqual(['LATE']);
    expect(await send()).toBe(true); expect(await says()).toEqual(['WORKING']);
  });
  it('fails on a refused sign-in at once, and on no connection after 3 tries, until a check or an email goes', async () => {
    jest.useFakeTimers({ doNotFake: ['nextTick', 'setImmediate', 'queueMicrotask', 'Date'] });
    try {
      const slow = async <T>(work: Promise<T>) => { let done = false; void work.finally(() => { done = true; }); while (!done) { await jest.advanceTimersByTimeAsync(1000); await new Promise(resolve => setImmediate(resolve)); } return work; };
      expect(await slow(check(error('ETIMEDOUT', 'CONN')))).toBe('ETIMEDOUT'); expect(verify).toHaveBeenCalledTimes(3);
      expect(await slow(send(error('ECONNECTION', 'CONN')))).toBe('ECONNECTION'); expect(sendMail).toHaveBeenCalledTimes(3);
    } finally { jest.useRealTimers(); }
    expect(await says()).toEqual(['FAILING', 'ECONNECTION']);
    await check(); expect(await says()).toEqual(['WORKING']);
    verify.mockClear();
    expect(await check(error('EAUTH', 'AUTH PLAIN'))).toBe('EAUTH'); expect(verify).toHaveBeenCalledTimes(1);
    expect(await says()).toEqual(['FAILING', 'EAUTH']);
    await send(); expect(await says()).toEqual(['WORKING']);
    // The same from a real email; it reaches Needs you once email hasn't worked for 30 minutes.
    await send(error('EAUTH', 'AUTH PLAIN')); expect(await says()).toEqual(['FAILING', 'EAUTH']); expect(await atHome()).toEqual([]);
    await later(31 * MIN); expect(await atHome()).toEqual(['FAILING']);
  });
  it('checks once an hour while the sign-in is refused, and every 10 minutes again once an email goes', async () => {
    let time = Date.now(); const clock = jest.spyOn(Date, 'now').mockImplementation(() => time);
    try {
    await check(error('EAUTH')); verify.mockClear(); time -= 2000;
    for (let tick = 1; tick <= 5; tick++) { time += 10 * MIN; await email.checkAgain(); }
    expect(verify).not.toHaveBeenCalled();
    // The sixth check, though the refusal was recorded a little after its own check began.
    time += 10 * MIN; await email.checkAgain(); expect(verify).toHaveBeenCalledTimes(1);
    await email.checkAgain(); expect(verify).toHaveBeenCalledTimes(1);
    await send(); await email.checkAgain(); expect(verify).toHaveBeenCalledTimes(2);
    // A real email's refused sign-in counts too.
    await check(); await send(error('EAUTH')); verify.mockClear(); await email.checkAgain(); expect(verify).not.toHaveBeenCalled();
    } finally { clock.mockRestore(); }
    // A restart checks at once, even just after a refusal.
    verify.mockClear(); await check(error('EAUTH')); verify.mockResolvedValue(true); verify.mockClear();
    email.onModuleInit(); await new Promise(resolve => setTimeout(resolve, 200));
    expect(verify).toHaveBeenCalledTimes(1); expect(await says()).toEqual(['WORKING']);
  });
  it('isn’t held back by another server’s refused sign-in: the old one in a deploy still has the old password', async () => {
    await check(); await later(MIN); await recordRun(db, 'SENDING_EMAIL', { code: 'EAUTH' }); await later(MIN);
    expect(await says()).toEqual(['FAILING', 'EAUTH']);
    await email.checkAgain(); expect(await says()).toEqual(['WORKING']);
  });
  it('keeps a refused message Failing through passing checks, until an email is accepted', async () => {
    await check(); await later(HOUR);
    expect(await send(error('EENVELOPE', 'MAIL FROM'))).toBe('EMAIL_REFUSED'); expect(sendMail).toHaveBeenCalledTimes(1);
    const worked = (await line()).lastOkAt;
    await later(10 * MIN); await check();
    const now = await line();
    expect([now.state, now.failureCode]).toEqual(['FAILING', 'EMAIL_REFUSED']);
    // The check finished just now, but email last worked when it did before.
    expect(now.lastFinishedAt!.getTime()).toBeGreaterThan(Date.now() - MIN);
    expect(now.lastOkAt!.getTime()).toBe(worked!.getTime() - 10 * MIN);
    expect(await atHome()).toEqual(['FAILING']);
    await send(); expect(await says()).toEqual(['WORKING']);
    // An old refusal doesn't stop the next checks from counting.
    await later(5 * MIN); await check(); expect((await line()).lastOkAt!.getTime()).toBeGreaterThan(Date.now() - MIN);
  });
  it('lets a passing check clear a refused message 24 hours after the last one', async () => {
    await send(error('EMESSAGE', 'DATA')); await later(23 * HOUR + 59 * MIN); await check();
    expect(await says()).toEqual(['FAILING', 'EMAIL_REFUSED']);
    await later(2 * MIN); await check(); expect(await says()).toEqual(['WORKING']);
  });
  it('replaces a refused message by a later sign-in failure, and shows it again when the next email is refused', async () => {
    await send(error('EENVELOPE', 'DATA')); await check(error('EAUTH')); expect(await says()).toEqual(['FAILING', 'EAUTH']);
    await check(); expect(await says()).toEqual(['WORKING']);
    await send(error('EENVELOPE', 'DATA')); expect(await says()).toEqual(['FAILING', 'EMAIL_REFUSED']);
  });
  it('changes nothing when one person’s address is refused, or email isn’t sent at all', async () => {
    await check(); const before = await db.query('SELECT * FROM job_runs');
    expect(await send(error('EENVELOPE', 'RCPT TO'))).toBe('EENVELOPE'); expect(await send(error('EENVELOPE', 'API'))).toBe('EENVELOPE');
    expect(await db.query('SELECT * FROM job_runs')).toEqual(before);
    Object.assign(email, { staffFrom: undefined });
    try { expect(await email.sendStaffCode('person@example.test', '123456', 'login')).toBe('DISABLED'); } finally { Object.assign(email, { staffFrom: 'staff@example.test' }); }
    expect(await db.query('SELECT * FROM job_runs')).toEqual(before);
  });
  it('fails while staff codes have no sender and someone needs them, though every check passes', async () => {
    await check(); delete settings.STAFF_EMAIL_FROM;
    const setUp = async () => { const { setup } = await health.overview(); return [setup.email, setup.emailStaffCodes]; };
    // Nobody uses email codes: an authenticator, someone turned off, one not finished, and an administrator, who must use an authenticator.
    await person('casey', 'IT_SPECIALIST', 'TOTP'); await person('riley', 'IT_SPECIALIST', 'EMAIL', { status: 'INACTIVE' });
    await person('avery', 'IT_SPECIALIST', 'EMAIL', { confirmed: false }); await person('admin', 'SYSTEM_ADMIN', 'EMAIL');
    expect([await says(), await setUp(), await atHome()]).toEqual([['WORKING'], [true, false], []]);
    await person('jordan', 'DISPATCHER_MANAGER', 'EMAIL');
    expect([await says(), await atHome()]).toEqual([['FAILING', 'NO_STAFF_SENDER'], ['FAILING']]);
    // A refused sign-in stops every email, so it is said first, and Needs you keeps the row.
    await check(error('EAUTH')); expect([await says(), await atHome()]).toEqual([['FAILING', 'EAUTH'], ['FAILING']]);
    settings.STAFF_EMAIL_FROM = 'staff@example.test'; await check();
    expect([await says(), await setUp(), await atHome()]).toEqual([['WORKING'], [true, true], []]);
  });
  it('says No longer set up, then Not set up, when the server loses its email settings', async () => {
    await check(); settings.EMAIL_DELIVERY = 'none'; expect(await says()).toEqual(['LOST_SETUP']);
    await later(31 * 24 * HOUR); expect(await says()).toEqual(['NOT_SET_UP']); expect(await atHome()).toEqual([]);
    expect((await health.overview()).setup).toMatchObject({ email: false, emailStaffCodes: false });
  });
  it('keeps one row for it and never an address, a code or the server’s answer', async () => {
    sendMail.mockRejectedValue(error('EAUTH')); expect(await email.sendVerificationCode('person@example.test', '01234567')).toBe(false); await Promise.all(settled());
    expect(sendMail.mock.calls[0][0]).toMatchObject({ to: 'person@example.test', text: expect.stringContaining('01234567') });
    await check(error('EAUTH')); await send(error('EENVELOPE', 'RCPT TO'));
    expect(logged).toEqual(['Verification email delivery failed: EAUTH', 'SMTP connection check failed: EAUTH', 'Status update email delivery failed: EENVELOPE']);
    expect(await db.query('SELECT job, "failureCode" FROM job_runs')).toEqual([{ job: 'SENDING_EMAIL', failureCode: 'EAUTH' }]);
    expect(JOBS[0]).toBe('SENDING_EMAIL');
  });
});
