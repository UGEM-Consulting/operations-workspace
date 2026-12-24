import { BadRequestException, Body, ConflictException, Controller, ForbiddenException, Get, HttpCode, Injectable, Module, NotFoundException, Param, ParseUUIDPipe, Patch, Post, Req, ServiceUnavailableException,
  UnauthorizedException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { PickType } from '@nestjs/swagger';
import { ArrayMaxSize, IsArray, IsInt, IsOptional, IsString, IsUUID, Matches, MaxLength, Min } from 'class-validator';
import { DataSource, type EntityManager } from 'typeorm';
import { AuthModule } from '../auth/auth.module';
import { SecurityEventType } from '../auth/mfa.entity';
import { MfaService } from '../auth/mfa.service';
import { Roles } from '../auth/policy';
import type { AuthRequest } from '../auth/session';
import { possessive } from '../google/google-sources';
import { Role, type User } from '../users/user.entity';
import { accountIs, COPY_DAYS, COPY_TABLES, emptyCopy, type RcReadState, RingCentralAccounts } from './ringcentral-accounts';
import { RingCentralReadService } from './ringcentral-read';
import { jwtExpiry, RingCentralClient } from './ringcentral.client';
import { RingCentralModule } from './ringcentral.module';
import { countTest, RcSettingsDto, RingCentralService, runTest, type RcTestStep } from './ringcentral.service';

/**
 * Section 89, slices 1b, 1c and 2a (option D, approved Dec 23, 2026; docs/workflow/sheets/section-89-ringcentral-mcs.md): one read-only
 * connection per MC's own RingCentral account. Administrators add one with the client ID, secret and JWT of a private app made
 * in that MC's account, test it, replace its credentials and remove it. The secret and JWT are stored encrypted (RINGCENTRAL_KEYS_ENCRYPTION_KEY) and
 * never shown, logged or sent back. Since slice 2a each has its own Read-only checks switch and Read now (ringcentral-read.ts reads).
 */
const JWT_MAX_BYTES = 4 * 1024, MAX_TEST_USERS = 20;
const CLIENT_SECRET = /^[A-Za-z0-9._~+/=-]{10,200}$/, CLIENT_SECRET_WORDS = 'Enter the Client secret from the app’s Credentials tab, with no spaces.';
const EMAIL = /^[^\s@,]+@[^\s@,]+\.[^\s@,]+$/;

export class AddRcConnectionDto {
  @IsUUID(undefined, { message: 'Choose the MC.' }) mcId!: string;
  @IsString() @Matches(/^[A-Za-z0-9._-]{10,200}$/, { message: 'Enter the Client ID from the app’s Credentials tab, with no spaces.' }) clientId!: string;
  @IsString() @Matches(CLIENT_SECRET, { message: CLIENT_SECRET_WORDS }) clientSecret!: string;
  /** Checked here, encrypted and never sent back. */
  @IsString() @MaxLength(20_000, { message: 'That’s too long for a JWT. Copy it again from the developer console.' }) jwt!: string;
  /** Staging: the test users' emails, the only users ever read there. */
  @IsOptional() @IsArray() @ArrayMaxSize(MAX_TEST_USERS, { message: `List at most ${MAX_TEST_USERS} test users.` }) @IsString({ each: true }) @MaxLength(254, { each: true }) onlyEmails?: string[];
  /** The administrator's authenticator code (or a recovery code). */
  @IsString() @Matches(/^[\s0-9A-Za-z-]{6,20}$/, { message: 'Enter the code from your authenticator app.' }) code!: string;
}
/** Slice 1c: a new JWT, and the client ID and secret when a new app was made. */
export class ReplaceRcCredentialsDto extends PickType(AddRcConnectionDto, ['clientId', 'jwt', 'code'] as const) {
  @IsInt() @Min(1) version!: number;
  /** Left out keeps the stored one. */
  @IsOptional() @IsString() @Matches(CLIENT_SECRET, { message: CLIENT_SECRET_WORDS }) clientSecret?: string;
}
export class RemoveRcConnectionDto {
  @IsInt() @Min(1) version!: number;
  /** The MC's name typed again, as the dialog asks. */
  @IsString() @MaxLength(200) name!: string;
}

interface Row extends RcReadState {
  id: string; mcId: string; mcName: string; mcNumber: string | null; accountsOnly: boolean; clientId: string; secretCiphertext: string | null; jwtCiphertext: string | null; jwtExpiresAt: Date | null; accountId: string | null;
  credentialsAddedAt: Date; credentialsAddedBy: string | null; onlyEmails: string[]; lastTestAt: Date | null; lastTest: unknown; createdAt: Date; removedAt: Date | null;
  /** The RingCentral account the stored read came from; accountId is the one the last test found. */
  copyAccountId: string | null;
}
/** A refusal that names the field it is about, so the dialog shows it there (the web reads `reason`). */
type Field = 'MC' | 'CLIENT_ID' | 'CLIENT_SECRET' | 'JWT' | 'EMAILS' | 'CODE';
const CHANGED = 'Someone else changed this connection. The page has reloaded. Check it, then try again.';
const about = (field: Field, message: string) => ({ message, reason: field });
const unique = (error: unknown) => (error as { driverError?: { code?: string; constraint?: string } })?.driverError;

@Injectable()
export class RingCentralConnectionsService {
  constructor(private readonly db: DataSource, private readonly client: RingCentralClient, private readonly accounts: RingCentralAccounts, private readonly reads: RingCentralReadService, private readonly main: RingCentralService,
    private readonly mfa: MfaService, private readonly config: ConfigService) {}

  /** Everyday administrators only; 404 for everyone else, the emergency administrator included, as Google's connections. */
  private admin(user: User) { if (user.role !== Role.SYSTEM_ADMIN || user.emergency) throw new NotFoundException(); }
  private async rows(where: string, params: unknown[] = [], em: EntityManager | DataSource = this.db, lock = false): Promise<Row[]> {
    return em.query(`SELECT c.*, m.name AS "mcName", m."mcNumber", m."accountsOnly" FROM rc_connections c JOIN mcs m ON m.id = c."mcId" WHERE ${where} ORDER BY m.name${lock ? ' FOR UPDATE OF c' : ''}`, params);
  }
  private async nameOf(id: string | null) {
    return id ? (await this.db.query(`SELECT "firstName" || ' ' || "lastName" AS name FROM users WHERE id = $1`, [id]))[0]?.name as string ?? null : null;
  }
  /** What the pages may show: the client ID, never the secret, the JWT or a ciphertext. */
  private async view(row: Row) {
    // Stored with another key: said before a test finds it, since nothing is read meanwhile.
    const unreadable = !row.removedAt && !this.accounts.open(row);
    return { id: row.id, mc: { id: row.mcId, name: row.mcName, mcNumber: row.mcNumber, accountsOnly: row.accountsOnly }, version: row.version,
      state: row.removedAt ? 'REMOVED' : row.refusedAt || unreadable ? 'REFUSED' : row.testPassedAt ? 'CONNECTED' : 'NOT_TESTED',
      clientId: row.clientId, jwtExpiresAt: row.jwtExpiresAt, credentialsAddedAt: row.credentialsAddedAt, credentialsAddedBy: await this.nameOf(row.credentialsAddedBy),
      onlyTestUsers: row.onlyEmails.length, checksOn: row.checksOn, lastTestAt: row.lastTestAt, lastTest: row.lastTest, testPassedAt: row.testPassedAt, refusedAt: row.refusedAt, refusedCode: unreadable ? 'KEY_UNREADABLE' : row.refusedCode, createdAt: row.createdAt,
      lastReadAt: row.lastReadAt, lastGoodReadAt: row.lastGoodReadAt, lastFailureCode: row.lastFailureCode, lastReadUsers: row.lastReadUsers, lastReadNumbers: row.lastReadNumbers,
      // When the stored copy is emptied if no read succeeds before then, and how many marks go with it.
      emptiesAt: row.lastGoodReadAt ? new Date(row.lastGoodReadAt.getTime() + COPY_DAYS * 86_400_000) : null,
      marks: (await this.db.query(`SELECT count(*)::integer AS n FROM rc_known WHERE ${accountIs(row.id)}`))[0].n as number };
  }

  /** Settings › RingCentral: every MC's connection that isn't removed, and the MCs that can get one. */
  async list(user: User) {
    this.admin(user);
    const live = await this.rows(`c."removedAt" IS NULL`);
    const mcs: { id: string; name: string; mcNumber: string | null; accountsOnly: boolean }[] = await this.db.query(`SELECT id, name, "mcNumber", "accountsOnly" FROM mcs m
      WHERE "archivedAt" IS NULL AND NOT EXISTS (SELECT 1 FROM rc_connections c WHERE c."mcId" = m.id AND c."removedAt" IS NULL) ORDER BY name`);
    return { encryptionReady: !!this.accounts.box, needsTestUsers: this.staging, connections: await Promise.all(live.map(row => this.view(row))), mcs };
  }
  async one(user: User, id: string) {
    this.admin(user);
    const [row] = await this.rows(`c.id = $1`, [id]);
    if (!row) throw new NotFoundException();
    return this.view(row);
  }

  private get staging() { return this.config.get<string>('DEPLOYMENT_PURPOSE') === 'staging'; }
  private requireBox() {
    if (!this.accounts.box) throw new ServiceUnavailableException({ message: 'Add RINGCENTRAL_KEYS_ENCRYPTION_KEY in the API’s settings first: an MC’s secret and JWT are stored encrypted with it.', reason: 'NO_KEY' });
    return this.accounts.box;
  }
  /** A pasted JWT: three parts, an expiry date (RingCentral's JWTs have none unless one is set), at most 4 KB. */
  private readJwt(value: string) {
    const jwt = value.trim();
    if (Buffer.byteLength(jwt, 'utf8') > JWT_MAX_BYTES) throw new BadRequestException(about('JWT', 'That’s too long for a JWT. Copy it again from the developer console.'));
    const readable = /^[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+$/.test(jwt) && (() => { try { return typeof JSON.parse(Buffer.from(jwt.split('.')[1], 'base64url').toString('utf8')) === 'object'; } catch { return false; } })();
    if (!readable) throw new BadRequestException(about('JWT', 'That isn’t a JWT. Copy it again from the developer console.'));
    const expiresAt = jwtExpiry(jwt);
    if (!expiresAt) throw new BadRequestException(about('JWT', 'This JWT never expires. Make one with an expiry date.'));
    return { jwt, expiresAt };
  }
  /** Staging reads only its test users, so they are required there; production reads everyone and takes none. */
  private readEmails(given: string[] | undefined) {
    const emails = [...new Set((given ?? []).map(email => email.trim().toLowerCase()).filter(Boolean))];
    if (this.config.get<string>('DEPLOYMENT_PURPOSE') === 'production' && emails.length) throw new BadRequestException(about('EMAILS', 'Test users are for staging only. Leave the field empty.'));
    if (this.staging && !emails.length) throw new BadRequestException(about('EMAILS', 'List the test users’ emails first: staging reads only them.'));
    if (emails.some(email => !EMAIL.test(email))) throw new BadRequestException(about('EMAILS', 'Enter each test user’s email, separated by commas.'));
    return emails;
  }
  /** What refuses an add before anything is kept: run before the code, so a refusal doesn't spend it, and again under the MC's lock. */
  private async refuseAdd(em: EntityManager | DataSource, dto: AddRcConnectionDto, lock: boolean) {
    const [mc] = await em.query(`SELECT name, "archivedAt" FROM mcs WHERE id = $1${lock ? ' FOR NO KEY UPDATE' : ''}`, [dto.mcId]) as { name: string; archivedAt: Date | null }[];
    if (!mc || mc.archivedAt) throw new BadRequestException(about('MC', 'Choose an MC from the list: that one is archived or no longer exists.'));
    if ((await em.query(`SELECT 1 FROM rc_connections WHERE "mcId" = $1 AND "removedAt" IS NULL`, [dto.mcId])).length) throw new ConflictException({ message: `${mc.name} already has a RingCentral connection.`, reason: 'MC' });
    await this.refuseClientId(em, dto.clientId, mc.name);
  }
  /** One app per connection: not the main account's, nor another live connection's (except: the one whose credentials are being replaced). */
  private async refuseClientId(em: EntityManager | DataSource, clientId: string, mcName: string, except: string | null = null) {
    if (clientId === this.client.clientId || (await em.query(`SELECT 1 FROM rc_connections WHERE "clientId" = $1 AND "removedAt" IS NULL AND id IS DISTINCT FROM $2::uuid`, [clientId, except])).length) {
      throw new ConflictException({ message: `That Client ID is already used by another connection. Make a new app in ${possessive(mcName)} own RingCentral account (steps 4–5).`, reason: 'CLIENT_ID' });
    }
  }
  /** What refuses a replacement: before the code, and again under the row's lock. */
  private async refuseReplace(em: EntityManager | DataSource, row: Row | undefined, dto: ReplaceRcCredentialsDto): Promise<Row> {
    const live = this.refuseRemoved(row);
    if (live.version !== dto.version) throw new ConflictException(CHANGED);
    if (dto.clientId !== live.clientId) {
      await this.refuseClientId(em, dto.clientId, live.mcName, live.id);
      // Another app never works with this one's secret.
      if (!dto.clientSecret) throw new BadRequestException(about('CLIENT_SECRET', 'A new Client ID has its own secret. Enter it too.'));
    }
    if (!dto.clientSecret && !this.accounts.open(live)) throw new BadRequestException(about('CLIENT_SECRET', 'The stored secret can’t be opened any more. Enter it again.'));
    return live;
  }
  /** The administrator's current code. MfaService answers a wrong one with 401, which the web reads as an ended session: here it is a 403 with words. */
  private async checkCode(user: User, code: string) {
    try { await this.mfa.checkManageCode(user, code); }
    catch (error) { if (error instanceof UnauthorizedException) throw new ForbiddenException(about('CODE', 'That code didn’t work. Enter the current code from your authenticator app.')); throw error; }
  }
  /** Ids only (and the client ID, which the page shows, or the names of the fields changed and whether the checks are on), never a credential. */
  private event(em: EntityManager, user: User, type: SecurityEventType, row: { id: string; mcId: string }, more: { clientId?: string; fields?: string[]; checksOn?: boolean } = {}) {
    return em.query(`INSERT INTO staff_security_events ("userId", "actorId", type, metadata) VALUES ($1, $1, $2, $3)`, [user.id, type, JSON.stringify({ connectionId: row.id, mcId: row.mcId, ...more })]);
  }

  async add(user: User, dto: AddRcConnectionDto) {
    this.admin(user);
    const box = this.requireBox();
    // Every refusal first, then the code: a mistyped JWT or a taken MC doesn't spend it.
    const { jwt, expiresAt } = this.readJwt(dto.jwt), emails = this.readEmails(dto.onlyEmails);
    await this.refuseAdd(this.db, dto, false);
    await this.checkCode(user, dto.code);
    return this.db.transaction(async em => {
      await this.refuseAdd(em, dto, true);
      const [{ id }] = await em.query(`SELECT gen_random_uuid() AS id`) as { id: string }[];
      await em.query(`INSERT INTO rc_connections (id, "mcId", "clientId", "secretCiphertext", "jwtCiphertext", "jwtExpiresAt", "onlyEmails", "credentialsAddedBy", "createdBy", "updatedBy") VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $8, $8)`,
        [id, dto.mcId, dto.clientId, box.seal(dto.clientSecret, RingCentralAccounts.aad(id, dto.mcId, 'secret')), box.seal(jwt, RingCentralAccounts.aad(id, dto.mcId, 'jwt')), expiresAt, JSON.stringify(emails), user.id]);
      await this.event(em, user, SecurityEventType.RC_CONNECTION_ADDED, { id, mcId: dto.mcId });
      const [row] = await this.rows(`c.id = $1`, [id], em);
      return this.view(row);
    }).catch((error: unknown) => {
      // Two administrators adding the same app to different MCs at the same moment: the unique index decides.
      this.refuseTakenClient(error);
      if (unique(error)?.code === '23505') throw new ConflictException({ message: 'Someone else just connected that MC.', reason: 'MC' });
      throw error;
    });
  }

  private refuseTakenClient(error: unknown) {
    if (unique(error)?.constraint === 'UQ_rc_connections_client') throw new ConflictException({ message: 'That Client ID was just used by another connection. Make a new app in this MC’s own RingCentral account (steps 4–5).', reason: 'CLIENT_ID' });
  }

  /**
   * Slice 1c, Replace credentials: the old JWT (and the old secret, when a new one is given) are overwritten at once, and the
   * connection starts again at Not tested: the old test's results and the account's id go, since a new app may be in another account.
   * The stored copy and the marks stay for an ordinary new JWT; the test empties them when it finds another account (copyAccountId).
   * The checks switch stays as it is; only a passed test makes it count again. A test or read still running with the old ones keeps nothing.
   */
  async replaceCredentials(user: User, id: string, dto: ReplaceRcCredentialsDto) {
    this.admin(user);
    const box = this.requireBox();
    const { jwt, expiresAt } = this.readJwt(dto.jwt);
    await this.refuseReplace(this.db, (await this.rows(`c.id = $1`, [id]))[0], dto);
    await this.checkCode(user, dto.code);
    const saved = await this.db.transaction(async em => {
      const row = await this.refuseReplace(em, (await this.rows(`c.id = $1`, [id], em, true))[0], dto);
      const aad = (field: 'secret' | 'jwt') => RingCentralAccounts.aad(id, row.mcId, field);
      await em.query(`UPDATE rc_connections SET "clientId" = $3, "secretCiphertext" = coalesce($4, "secretCiphertext"), "jwtCiphertext" = $5, "jwtExpiresAt" = $6, "credentialsAddedAt" = now(), "credentialsAddedBy" = $2,
        "accountId" = NULL, "lastTestAt" = NULL, "lastTest" = NULL, "testPassedAt" = NULL, "refusedAt" = NULL, "refusedCode" = NULL, "lastFailureCode" = NULL, "readingUntil" = NULL,
        version = version + 1, "updatedAt" = now(), "updatedBy" = $2 WHERE id = $1`,
      [id, user.id, dto.clientId, dto.clientSecret ? box.seal(dto.clientSecret, aad('secret')) : null, box.seal(jwt, aad('jwt')), expiresAt]);
      await this.event(em, user, SecurityEventType.RC_CREDENTIALS_REPLACED, row, { clientId: dto.clientId });
      const [saved] = await this.rows(`c.id = $1`, [id], em);
      return this.view(saved);
    }).catch((error: unknown) => { this.refuseTakenClient(error); throw error; });
    this.accounts.forget(id);
    return saved;
  }

  /**
   * The Read-only checks switch. On needs a passed test and credentials RingCentral takes; off never is refused, and empties the MC's
   * copy and marks in the same transaction. Its version moves on, so a read under way keeps nothing.
   */
  async update(user: User, id: string, dto: RcSettingsDto) {
    this.admin(user);
    return this.db.transaction(async em => {
      const row = this.refuseRemoved((await this.rows(`c.id = $1`, [id], em, true))[0]);
      if (row.version !== dto.version) throw new ConflictException(CHANGED);
      if (row.checksOn !== dto.checksOn) {
        if (dto.checksOn && (!row.testPassedAt || row.refusedAt || !this.accounts.open(row))) throw new BadRequestException('Run Test connection first.');
        if (!dto.checksOn) await emptyCopy(em, id);
        await em.query(`UPDATE rc_connections SET "checksOn" = $2, "readingUntil" = NULL, version = version + 1, "updatedAt" = now(), "updatedBy" = $3 WHERE id = $1`, [id, dto.checksOn, user.id]);
        await this.event(em, user, SecurityEventType.RC_CONNECTION_CHANGED, row, { fields: ['checksOn'], checksOn: dto.checksOn });
      }
      const [saved] = await this.rows(`c.id = $1`, [id], em);
      return saved;
    }).then(row => this.view(row));
  }
  /** Read now: the whole account, unless it was read within the last minute; the last good read's time and counts, for the line that says so. */
  async read(user: User, id: string) {
    this.admin(user);
    this.refuseRemoved((await this.rows(`c.id = $1`, [id]))[0]);
    const source = await this.accounts.one(id);
    if (!source) throw new ConflictException({ message: 'This connection was already removed.', reason: 'REMOVED' });
    const result = await this.reads.readNow(source);
    const [now] = await this.rows(`c.id = $1`, [id]);
    return { ...result, readAt: now.lastGoodReadAt, users: now.lastReadUsers, numbers: now.lastReadNumbers };
  }

  /** Removed by another administrator while this page was open: the web goes back to the list, which says so. */
  private refuseRemoved(row: Row | undefined): Row {
    if (!row) throw new NotFoundException();
    if (row.removedAt) throw new ConflictException({ message: 'This connection was already removed.', reason: 'REMOVED' });
    return row;
  }
  /** Whether the account the app is in is this MC's own: not the main company's, nor one already connected. */
  private async accountStep(row: Row, accountId: string): Promise<RcTestStep> {
    // The main account's id comes from its own test; one that passed before slice 1b is asked for once here.
    const main = await this.main.mainAccountId();
    if (main === 'UNKNOWN') return { key: 'ACCOUNT', ok: false, code: 'MAIN_UNKNOWN' };
    if (main !== 'NOT_SET_UP' && main.id === accountId) return { key: 'ACCOUNT', ok: false, code: 'MAIN_ACCOUNT' };
    const [other] = await this.rows(`c."accountId" = $1 AND c.id <> $2 AND c."removedAt" IS NULL`, [accountId, row.id]);
    return other ? { key: 'ACCOUNT', ok: false, code: 'OTHER_MC', mcName: other.mcName }
      // Nothing to compare with yet: the page says so, and the main account's own test compares when it is set up.
      : { key: 'ACCOUNT', ok: true, ...(main === 'NOT_SET_UP' ? { code: 'MAIN_NOT_SET_UP' } : {}) };
  }

  /**
   * Test connection: the main account's steps, with the MC's own app, and first whether the account is this MC's own. A pass
   * makes it Connected; RingCentral refusing the credentials makes it refused; anything else leaves the state.
   */
  async test(user: User, id: string) {
    this.admin(user);
    this.requireBox();
    const [row] = await this.rows(`c.id = $1`, [id]);
    this.refuseRemoved(row);
    await countTest(this.db, user);
    const account = this.accounts.account(row);
    let accountId: string | null = null;
    // Credentials that no longer open are ones to enter again, never sent anywhere.
    const { result, passed, failure, refused } = account
      ? await runTest(account, async () => { accountId = await account.accountId(); return this.accountStep(row, accountId); })
      : { result: { at: new Date().toISOString(), passed: false, steps: [{ key: 'SIGN_IN', ok: false, code: 'KEY_UNREADABLE' }] as RcTestStep[] }, passed: false, failure: 'KEY_UNREADABLE', refused: true };
    const wrongAccount = failure === 'MAIN_ACCOUNT' || failure === 'OTHER_MC';
    const updated = await this.db.transaction(async em => {
      const [now] = await em.query(`SELECT "copyAccountId" FROM rc_connections WHERE id = $1 AND "removedAt" IS NULL AND "jwtCiphertext" = $2 FOR UPDATE`, [id, row.jwtCiphertext]) as Pick<Row, 'copyAccountId'>[];
      if (!now) return false;
      // The stored copy and marks are of another account than this one, or of one that turns out not to be this MC's own: they go.
      if (now.copyAccountId && (passed ? now.copyAccountId !== accountId : wrongAccount && now.copyAccountId === accountId)) await emptyCopy(em, id);
      await em.query(`UPDATE rc_connections SET "lastTestAt" = now(), "lastTest" = $2,
      "testPassedAt" = CASE WHEN $3 THEN now() WHEN $7 THEN NULL ELSE "testPassedAt" END,
      "refusedAt" = CASE WHEN $3 THEN NULL WHEN $4 THEN coalesce("refusedAt", now()) ELSE "refusedAt" END,
      "refusedCode" = CASE WHEN $3 THEN NULL WHEN $4 THEN $5 ELSE "refusedCode" END,
      "accountId" = CASE WHEN $7 THEN NULL ELSE coalesce($6, "accountId") END WHERE id = $1`,
      [id, JSON.stringify(result), passed, refused, failure, failure === 'MAIN_UNKNOWN' ? null : accountId, wrongAccount]);
      return true;
    }).catch((error: unknown) => {
      // Another MC's test found the same account at the same moment.
      if (unique(error)?.code === '23505') return false;
      throw error;
    });
    if (!updated) throw new ConflictException('This connection changed while it was being tested. The page has reloaded. Check it, then test again.');
    return result;
  }

  /** Remove: the secret, the JWT and its date, the account's id, the test users and results, the MC's readings and its marks go now; the MC, the client ID, who and when stay as history. */
  async remove(user: User, id: string, dto: RemoveRcConnectionDto) {
    this.admin(user);
    await this.db.transaction(async em => {
      const [row] = await this.rows(`c.id = $1`, [id], em, true);
      this.refuseRemoved(row);
      if (row.version !== dto.version) throw new ConflictException(CHANGED);
      if (dto.name.trim().toLowerCase() !== row.mcName.trim().toLowerCase()) throw new BadRequestException('Type the MC’s name exactly to remove its connection.');
      for (const table of COPY_TABLES) await em.query(`DELETE FROM ${table} WHERE ${accountIs(id)}`);
      await em.query(`UPDATE rc_connections SET "removedAt" = now(), "removedBy" = $2, "secretCiphertext" = NULL, "jwtCiphertext" = NULL, "onlyEmails" = '[]', "checksOn" = false, "readingUntil" = NULL,
        "accountId" = NULL, "copyAccountId" = NULL, "jwtExpiresAt" = NULL, "lastTestAt" = NULL, "lastTest" = NULL, "testPassedAt" = NULL, "refusedAt" = NULL, "refusedCode" = NULL, "lastFailureCode" = NULL, "lastReadAt" = NULL, "lastGoodReadAt" = NULL, "lastReadUsers" = NULL, "lastReadNumbers" = NULL, "lastReadMs" = NULL,
        version = version + 1, "updatedAt" = now(), "updatedBy" = $2 WHERE id = $1`, [id, user.id]);
      await this.event(em, user, SecurityEventType.RC_CONNECTION_REMOVED, row);
    });
    this.accounts.forget(id);
    return { removed: true };
  }
}

/** Never under settings/: the emergency administrator's write exceptions (auth.guard) don't reach these, and the service answers it 404. */
@Controller('ringcentral/connections')
export class RingCentralConnectionsController {
  constructor(private readonly connections: RingCentralConnectionsService) {}
  @Roles(Role.SYSTEM_ADMIN) @Get() list(@Req() req: AuthRequest) { return this.connections.list(req.currentUser); }
  @Roles(Role.SYSTEM_ADMIN) @Post() @HttpCode(201) add(@Req() req: AuthRequest, @Body() dto: AddRcConnectionDto) { return this.connections.add(req.currentUser, dto); }
  @Roles(Role.SYSTEM_ADMIN) @Get(':id') one(@Req() req: AuthRequest, @Param('id', ParseUUIDPipe) id: string) { return this.connections.one(req.currentUser, id); }
  /** The Read-only checks switch. */
  @Roles(Role.SYSTEM_ADMIN) @Patch(':id/checks') update(@Req() req: AuthRequest, @Param('id', ParseUUIDPipe) id: string, @Body() dto: RcSettingsDto) { return this.connections.update(req.currentUser, id, dto); }
  @Roles(Role.SYSTEM_ADMIN) @Post(':id/read') @HttpCode(200) read(@Req() req: AuthRequest, @Param('id', ParseUUIDPipe) id: string) { return this.connections.read(req.currentUser, id); }
  @Roles(Role.SYSTEM_ADMIN) @Post(':id/test') @HttpCode(200) test(@Req() req: AuthRequest, @Param('id', ParseUUIDPipe) id: string) { return this.connections.test(req.currentUser, id); }
  @Roles(Role.SYSTEM_ADMIN) @Post(':id/credentials') @HttpCode(200)
  replace(@Req() req: AuthRequest, @Param('id', ParseUUIDPipe) id: string, @Body() dto: ReplaceRcCredentialsDto) { return this.connections.replaceCredentials(req.currentUser, id, dto); }
  @Roles(Role.SYSTEM_ADMIN) @Post(':id/remove') @HttpCode(200)
  remove(@Req() req: AuthRequest, @Param('id', ParseUUIDPipe) id: string, @Body() dto: RemoveRcConnectionDto) { return this.connections.remove(req.currentUser, id, dto); }
}

@Module({ imports: [RingCentralModule, AuthModule], controllers: [RingCentralConnectionsController], providers: [RingCentralConnectionsService] })
export class RingCentralConnectionsModule {}
