import { BadRequestException, ConflictException, ForbiddenException, HttpException, Injectable, NotFoundException } from '@nestjs/common';
import { IsBoolean, IsInt, Min } from 'class-validator';
import { DataSource, type EntityManager } from 'typeorm';
import { countAttempt } from '../onboarding/rate-limit';
import { Role, type User } from '../users/user.entity';
import { RcError, REFUSED_CODES, RingCentralClient } from './ringcentral.client';

export class RcSettingsDto {
  @IsInt() @Min(1) version!: number;
  @IsBoolean() checksOn!: boolean;
}
/** Settings › RingCentral's three states (section 85): no credential or no passing test yet, connected, or the JWT refused. */
export type RcState = 'NOT_CONFIGURED' | 'CONNECTED' | 'REFUSED';
/** One step of Test connection: counts and safe codes only. warning: shown, but never fails the test. */
export interface RcTestStep { key: 'SIGN_IN' | 'READ_USERS' | 'READ_NUMBERS' | 'FIELDS' | 'ROLE'; ok: boolean; count?: number; companyCount?: number; extension?: string | null; code?: string; warning?: boolean }
export interface RcRow {
  version: number; checksOn: boolean; lastTestAt: Date | null; lastTest: { at: string; passed: boolean; steps: RcTestStep[] } | null; testPassedAt: Date | null;
  refusedAt: Date | null; refusedCode: string | null; lastFailureCode: string | null; lastReadAt: Date | null; lastGoodReadAt: Date | null; lastReadUsers: number | null; lastReadNumbers: number | null; lastReadMs: number | null; updatedBy: string | null; updatedAt: Date | null;
}
/** Test connection: at most 10 per person per 15 minutes (each asks RingCentral for a token, and its Auth group allows 5 a minute). */
const TESTS = 10, TEST_WINDOW_SECONDS = 15 * 60;
/**
 * The main company's rows of the copy and the marks (section 89: every account's rows sit in the same tables, an MC's with its
 * connectionId). Every statement on rc_directory_users, rc_numbers and rc_known keeps to it, joins and guards included
 * (this folder, and readCoverage in it/account-closures.ts).
 */
export const MAIN_ACCOUNT = '"connectionId" IS NULL';
/** The copy of RingCentral's users is emptied after this many days without a good read. */
export const COPY_DAYS = 30;
/** Empties the main company's copy, and the marks made on it (the checks went off, the credential was removed, or 30 days without a good read). DELETE, never TRUNCATE: nothing waits on a read. */
export async function emptyCopy(em: EntityManager) {
  // The settings row first, as every write of the copy takes it, so the two never wait on each other.
  await em.query(`SELECT 1 FROM rc_settings WHERE id = 1 FOR UPDATE`);
  for (const table of ['rc_directory_users', 'rc_numbers', 'rc_known']) await em.query(`DELETE FROM ${table} WHERE ${MAIN_ACCOUNT}`);
  await em.query(`UPDATE rc_settings SET "lastReadAt" = NULL, "lastGoodReadAt" = NULL, "lastReadUsers" = NULL, "lastReadNumbers" = NULL, "lastReadMs" = NULL, "lastFailureCode" = NULL WHERE id = 1 AND "lastReadAt" IS NOT NULL`);
}
const NOT_SET_UP = 'RingCentral isn’t set up: add the client ID, secret and JWT in the server’s settings first.';

/**
 * Section 85, slice 1: Settings › RingCentral. Administrators only (others get 404, as Google's settings): the Read-only
 * checks switch and Test connection. Nothing here changes RingCentral; Test connection reads and keeps counts and safe
 * codes only. Each change of the switch is an RC_SETTINGS_CHANGED staff security event (field names and the switch).
 */
@Injectable()
export class RingCentralService {
  constructor(private readonly db: DataSource, private readonly client: RingCentralClient) {}

  async row(): Promise<RcRow> {
    const [row] = await this.db.query(`SELECT * FROM rc_settings WHERE id = 1`);
    return row as RcRow;
  }
  /** The connection's state: the credential in the server's settings, a passing test, and RingCentral not refusing the JWT. */
  stateOf(row: Pick<RcRow, 'testPassedAt' | 'refusedAt'>): RcState {
    if (!this.client.configured) return 'NOT_CONFIGURED';
    if (row.refusedAt) return 'REFUSED';
    return row.testPassedAt ? 'CONNECTED' : 'NOT_CONFIGURED';
  }
  /** On staging, how many test users are read; 0 everywhere else. */
  get onlyTestUsers() { return this.client.onlyEmails.length; }
  private async nameOf(id: string | null) {
    return id ? (await this.db.query(`SELECT "firstName" || ' ' || "lastName" AS name FROM users WHERE id = $1`, [id]))[0]?.name as string ?? null : null;
  }

  async settings(user: User) {
    if (user.role !== Role.SYSTEM_ADMIN) throw new NotFoundException();
    const row = await this.row();
    return { version: row.version, checksOn: row.checksOn, canTurnOn: !user.emergency, state: this.stateOf(row), configured: this.client.configured, jwtExpiresAt: this.client.jwtExpiresAt,
      // On staging: how many test users it reads (0 everywhere else: every user).
      onlyTestUsers: this.onlyTestUsers,
      // How many differences are marked as known: turning the checks off clears them, so the page asks first.
      marks: (await this.db.query(`SELECT count(*)::integer AS n FROM rc_known WHERE ${MAIN_ACCOUNT}`))[0].n as number,
      lastTestAt: row.lastTestAt, lastTest: row.lastTest, testPassedAt: row.testPassedAt, refusedAt: row.refusedAt, refusedCode: row.refusedCode, lastFailureCode: row.lastFailureCode,
      lastReadAt: row.lastReadAt, lastGoodReadAt: row.lastGoodReadAt, lastReadUsers: row.lastReadUsers, lastReadNumbers: row.lastReadNumbers,
      // When the stored copy is emptied if no read succeeds before then.
      emptiesAt: row.lastGoodReadAt ? new Date(row.lastGoodReadAt.getTime() + COPY_DAYS * 86_400_000) : null, updatedAt: row.updatedAt, updatedBy: await this.nameOf(row.updatedBy) };
  }

  /**
   * The switch: turning it on needs a connection (a passing test, the JWT not refused) and an everyday administrator; turning it
   * off never is refused, for the emergency administrator too.
   */
  async update(user: User, dto: RcSettingsDto) {
    if (user.role !== Role.SYSTEM_ADMIN) throw new NotFoundException();
    return this.db.transaction(async em => {
      const [row]: RcRow[] = await em.query(`SELECT version, "checksOn", "testPassedAt", "refusedAt" FROM rc_settings WHERE id = 1 FOR UPDATE`);
      if (row.version !== dto.version) throw new ConflictException('These settings were changed by someone else. Reload to see them.');
      if (row.checksOn === dto.checksOn) return { version: row.version };
      if (dto.checksOn && user.emergency) throw new ForbiddenException('The emergency account can only turn the checks off.');
      if (dto.checksOn && this.stateOf(row) !== 'CONNECTED') throw new BadRequestException('Connect RingCentral first: run Test connection.');
      if (!dto.checksOn) await emptyCopy(em);
      const [[saved]] = await em.query(`UPDATE rc_settings SET "checksOn" = $1, version = version + 1, "updatedBy" = $2, "updatedAt" = now() WHERE id = 1 RETURNING version`, [dto.checksOn, user.id]);
      await em.query(`INSERT INTO staff_security_events ("userId", "actorId", type, metadata) VALUES ($1, $1, 'RC_SETTINGS_CHANGED', $2)`,
        [user.id, JSON.stringify({ fields: ['checksOn'], checksOn: dto.checksOn })]);
      return { version: saved.version as number };
    });
  }

  /**
   * Test connection: signs in (a new token), reads the users and numbers, and looks at the integration user's own role,
   * changing nothing. Keeps only counts and safe codes. A pass connects; RingCentral refusing the JWT marks it refused (and
   * the time it started) until a later test passes.
   */
  async test(user: User) {
    if (user.role !== Role.SYSTEM_ADMIN) throw new NotFoundException();
    if (!this.client.configured) throw new BadRequestException(NOT_SET_UP);
    if (await countAttempt(this.db, `rc-test:${user.id}`, TEST_WINDOW_SECONDS) > TESTS) throw new HttpException('Too many tests. Try again in a few minutes.', 429);
    const steps: RcTestStep[] = [];
    const codeOf = (error: unknown) => error instanceof RcError ? error.code : 'FAILED';
    // Signing in is its own step, so a timeout before a token is never shown as signed in.
    try { await this.client.signIn(); steps.push({ key: 'SIGN_IN', ok: true }); } catch (error) { steps.push({ key: 'SIGN_IN', ok: false, code: codeOf(error) }); }
    if (steps[0].ok) {
      try {
        const users = await this.client.listUsers();
        steps.push({ key: 'READ_USERS', ok: true, count: users.length });
        try {
          const numbers = await this.client.listNumbers(users);
          steps.push({ key: 'READ_NUMBERS', ok: true, count: numbers.filter(number => number.usageType === 'DirectNumber').length, companyCount: numbers.filter(number => number.usageType !== 'DirectNumber').length });
          // What RingCentral sent beyond the allowlist was dropped in the client before anything kept it.
          steps.push({ key: 'FIELDS', ok: true });
        } catch (error) { steps.push({ key: 'READ_NUMBERS', ok: false, code: codeOf(error) }); }
      } catch (error) { steps.push({ key: 'READ_USERS', ok: false, code: codeOf(error) }); }
    }
    // The integration user's own role: a warning only, never a failure (the checks work either way).
    if (steps.every(step => step.ok)) {
      try {
        const self = await this.client.self();
        steps.push({ key: 'ROLE', ok: self.moreThanRead === false, extension: self.extension, ...(self.moreThanRead === false ? {} : { code: self.moreThanRead ? 'MORE_THAN_READ' : 'UNKNOWN', warning: true }) });
      } catch (error) { steps.push({ key: 'ROLE', ok: false, code: codeOf(error), warning: true }); }
    }
    const passed = steps.filter(step => !step.warning).every(step => step.ok);
    const failure = steps.find(step => !step.ok && !step.warning)?.code ?? null;
    const refused = !!failure && REFUSED_CODES.includes(failure);
    const result = { at: new Date().toISOString(), passed, steps };
    await this.db.query(`UPDATE rc_settings SET "lastTestAt" = now(), "lastTest" = $1,
      "testPassedAt" = CASE WHEN $3 THEN now() ELSE "testPassedAt" END,
      "refusedAt" = CASE WHEN $3 THEN NULL WHEN $4 THEN coalesce("refusedAt", now()) ELSE "refusedAt" END,
      -- Which refusal it is (the JWT, or the client ID and secret) stays until a pass, whatever later tests fail with.
      "refusedCode" = CASE WHEN $3 THEN NULL WHEN $4 THEN $2 ELSE "refusedCode" END WHERE id = 1`, [JSON.stringify(result), failure, passed, refused]);
    return result;
  }
}
