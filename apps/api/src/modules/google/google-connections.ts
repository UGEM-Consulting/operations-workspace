import { BadRequestException, Body, ConflictException, Controller, ForbiddenException, Get, HttpCode, Injectable, Module, NotFoundException, Param, ParseUUIDPipe, PayloadTooLargeException,
  Post, Req, ServiceUnavailableException, UnauthorizedException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { IsInt, IsOptional, IsString, IsUUID, Matches, MaxLength, Min, MinLength } from 'class-validator';
import { DataSource, type EntityManager } from 'typeorm';
import { serviceAccountKey, webOrigins, type ServiceAccountKey } from '../../config/environment';
import { AuthModule } from '../auth/auth.module';
import { SecretBox } from '../auth/mfa-crypto';
import { MfaService } from '../auth/mfa.service';
import { Roles } from '../auth/policy';
import type { AuthRequest } from '../auth/session';
import { Role, type User } from '../users/user.entity';
import { GoogleClient, GoogleError } from './google.client';
import { GoogleModule } from './google.module';

/**
 * Section 75, slice 1 (approved Dec 15, 2026; docs/workflow/sheets/section-75-mc-google-domains.md): one connection per
 * other MC's Google Workspace account. Administrators add one with that MC's own service account key (and, optionally,
 * its own Sign in with Google OAuth client), test it, replace the key and remove it. The key and the OAuth secret are
 * stored encrypted (GOOGLE_KEYS_ENCRYPTION_KEY) and never shown, logged or sent back. Every part (checks, actions,
 * sign-in) stays off in this slice: nothing reads Google but Test connection.
 */
/** A key file is a few kilobytes; anything larger isn't one. */
const KEY_MAX_BYTES = 8 * 1024;
const DOMAIN = /^([a-z0-9-]+\.)+[a-z]{2,}$/;
const CODE = /^[\s0-9A-Za-z-]{6,20}$/;
/** Token failures mean Google refused the key itself (expired, disabled or deleted): the connection then needs a new one. */
const KEY_REFUSED = /^(TOKEN_HTTP_(400|401|403)|BAD_KEY)$/;
/** Units the change role is limited to; the test counts users in them (slice 3's actions change only those). */
const UNITS = ['/Dispatch', '/Support', '/Leavers'];

export class AddConnectionDto {
  @IsUUID() mcId!: string;
  @IsString() @MaxLength(200) domain!: string;
  /** The key file's JSON, as uploaded or pasted. Checked, encrypted and never sent back. */
  @IsString() @MinLength(2) key!: string;
  @IsOptional() @IsString() @Matches(/^[A-Za-z0-9._-]{10,200}$/) oauthClientId?: string;
  @IsOptional() @IsString() @Matches(/^[A-Za-z0-9._-]{10,200}$/) oauthClientSecret?: string;
  /** The administrator's authenticator code (or a recovery code): a key is a secret, so adding one asks for it. */
  @IsString() @Matches(CODE) code!: string;
}
export class ReplaceKeyDto {
  @IsInt() @Min(1) version!: number;
  /** Left out keeps the stored key (to add or change only the sign-in client). */
  @IsOptional() @IsString() @MinLength(2) key?: string;
  @IsOptional() @IsString() @Matches(/^[A-Za-z0-9._-]{10,200}$/) oauthClientId?: string;
  @IsOptional() @IsString() @Matches(/^[A-Za-z0-9._-]{10,200}$/) oauthClientSecret?: string;
  @IsString() @Matches(CODE) code!: string;
}
export class RemoveConnectionDto {
  @IsInt() @Min(1) version!: number;
  /** The domain typed again, as the dialog asks. */
  @IsString() @MaxLength(200) domain!: string;
}

interface Row { id: string; domain: string; mcId: string; mcName: string; mcNumber: string | null; accountsOnly: boolean; serviceAccount: string; keyId: string | null;
  keyCiphertext: string | null; keyAddedAt: Date; keyAddedBy: string | null; oauthClientId: string | null; oauthSecretCiphertext: string | null; checksOn: boolean; actionsOn: boolean;
  signInOn: boolean; lastTestAt: Date | null; lastTest: unknown; testPassedAt: Date | null; keyRefusedAt: Date | null; keyRefusedCode: string | null; createdAt: Date;
  removedAt: Date | null; version: number }
type TestStep = { key: string; ok: boolean; count?: number; inUnits?: number; code?: string };

@Injectable()
export class GoogleConnectionsService {
  private readonly box: SecretBox | null;

  constructor(private readonly db: DataSource, private readonly google: GoogleClient, private readonly mfa: MfaService, private readonly config: ConfigService) {
    const key = config.get<string>('GOOGLE_KEYS_ENCRYPTION_KEY');
    this.box = key ? new SecretBox(key) : null;
  }

  /** Administrators only; 404 for everyone else, as the main Google settings. */
  private admin(user: User) { if (user.role !== Role.SYSTEM_ADMIN || user.emergency) throw new NotFoundException(); }
  /**
   * The administrator's current code. MfaService answers a wrong one with 401, which the web reads as a session that ended;
   * here it is a 403 with words, and the dialog asks again.
   */
  private async checkCode(user: User, code: string) {
    try { await this.mfa.checkManageCode(user, code); }
    catch (error) { if (error instanceof UnauthorizedException) throw new ForbiddenException('That code didn’t work. Enter the current code from your authenticator app.'); throw error; }
  }
  /** What refuses an add before anything is kept; run before the code (so a refusal doesn't spend it) and again in the transaction. */
  private async refuseAdd(em: EntityManager | DataSource, mcId: string, domain: string, account: string, lock: boolean) {
    const [mc] = await em.query(`SELECT id, "archivedAt" FROM mcs WHERE id = $1${lock ? ' FOR NO KEY UPDATE' : ''}`, [mcId]) as { id: string; archivedAt: Date | null }[];
    if (!mc || mc.archivedAt) throw new BadRequestException('Choose an MC from the list: that one is archived or no longer exists.');
    if ((await em.query(`SELECT 1 FROM google_connections WHERE "mcId" = $1 AND "removedAt" IS NULL`, [mcId])).length) throw new ConflictException('That MC already has a Google connection: one Google account per MC.');
    if ((await em.query(`SELECT 1 FROM google_connections WHERE domain = $1 AND "removedAt" IS NULL`, [domain])).length) throw new ConflictException('That domain is already connected.');
    await this.refuseSharedAccount(em, account, null);
  }
  private requireBox() {
    if (!this.box) throw new ServiceUnavailableException('Add GOOGLE_KEYS_ENCRYPTION_KEY in the API’s settings first: MC keys are stored encrypted with it.');
    return this.box;
  }
  /** Associated data: a ciphertext opens only in its own connection, for its own domain. */
  private static aad(id: string, domain: string, what: 'key' | 'oauth') { return `google-connection:${what}:${id}:${domain}`; }

  private async rows(where: string, params: unknown[] = [], em: EntityManager | DataSource = this.db, lock = false): Promise<Row[]> {
    return em.query(`SELECT c.*, m.name AS "mcName", m."mcNumber", m."accountsOnly" FROM google_connections c JOIN mcs m ON m.id = c."mcId" WHERE ${where}
      ORDER BY m.name${lock ? ' FOR UPDATE OF c' : ''}`, params);
  }
  private async nameOf(id: string | null) {
    return id ? (await this.db.query(`SELECT "firstName" || ' ' || "lastName" AS name FROM users WHERE id = $1`, [id]))[0]?.name as string ?? null : null;
  }
  /** What the page may show: never a ciphertext, only whether there is one. */
  private async view(row: Row) {
    const state = row.removedAt ? 'REMOVED' : row.keyRefusedAt ? 'NEEDS_KEY' : row.testPassedAt ? 'CONNECTED' : 'NOT_TESTED';
    return { id: row.id, domain: row.domain, mc: { id: row.mcId, name: row.mcName, mcNumber: row.mcNumber, accountsOnly: row.accountsOnly }, state, version: row.version,
      serviceAccount: row.serviceAccount, keyId: row.keyId ? `…${row.keyId.slice(-6)}` : null, keyAddedAt: row.keyAddedAt, keyAddedBy: await this.nameOf(row.keyAddedBy),
      // Google's 90-day key expiry, set in the MC's Cloud project: the page says when to replace it.
      replaceBy: row.removedAt ? null : new Date(row.keyAddedAt.getTime() + 90 * 86_400_000),
      signInClient: row.oauthClientId ? { clientId: row.oauthClientId, secretStored: !!row.oauthSecretCiphertext } : null,
      parts: { checks: row.checksOn, actions: row.actionsOn, signIn: row.signInOn },
      lastTestAt: row.lastTestAt, lastTest: row.lastTest, keyRefusedAt: row.keyRefusedAt, keyRefusedCode: row.keyRefusedCode, createdAt: row.createdAt, removedAt: row.removedAt };
  }

  /** Settings › Google Workspace: the main connection (from Render's settings) and every MC connection that isn't removed. */
  async list(user: User) {
    this.admin(user);
    const [main] = await this.db.query(`SELECT "checksOn", "actionsOn", "signInOn", "lastGoodReadAt" FROM google_settings WHERE id = 1`) as { checksOn: boolean; actionsOn: boolean; signInOn: boolean; lastGoodReadAt: Date | null }[];
    const live = await this.rows(`c."removedAt" IS NULL`);
    // The MCs that can get a connection: not archived, none live yet (accounts-only MCs included).
    const mcs: { id: string; name: string; mcNumber: string | null; accountsOnly: boolean }[] = await this.db.query(`SELECT id, name, "mcNumber", "accountsOnly" FROM mcs m
      WHERE "archivedAt" IS NULL AND NOT EXISTS (SELECT 1 FROM google_connections c WHERE c."mcId" = m.id AND c."removedAt" IS NULL) ORDER BY name`);
    return { encryptionReady: !!this.box, mainDomain: this.google.domain,
      // Each MC's sign-in client registers the same redirect URIs as the main one: one per web address.
      redirectUris: webOrigins({ WEB_ORIGIN: this.config.get<string>('WEB_ORIGIN')! }).map(origin => `${origin}/login/google`),
      main: { connected: this.google.connected, domain: this.google.domain, serviceAccount: this.google.accountEmail,
        parts: { checks: !!main?.checksOn, actions: !!main?.actionsOn, signIn: !!main?.signInOn }, lastReadAt: main?.lastGoodReadAt ?? null },
      connections: await Promise.all(live.map(row => this.view(row))), mcs };
  }
  async one(user: User, id: string) {
    this.admin(user);
    const [row] = await this.rows(`c.id = $1`, [id]);
    if (!row) throw new NotFoundException();
    return this.view(row);
  }

  /** Reads a key file's text: a service account key, at most 8 KB. */
  private parseKey(text: string): ServiceAccountKey {
    if (Buffer.byteLength(text, 'utf8') > KEY_MAX_BYTES) throw new PayloadTooLargeException('That file is larger than a service account key (8 KB at most).');
    const key = serviceAccountKey(text.trim());
    if (!key) throw new BadRequestException('That isn’t a service account key: upload the JSON file Google gave you when you made the key.');
    return key;
  }
  /** Each MC has its own service account, so a leaked key reaches one company only. */
  private async refuseSharedAccount(em: EntityManager | DataSource, account: string, except: string | null) {
    const email = account.toLowerCase();
    if (this.google.accountEmail?.toLowerCase() === email) throw new BadRequestException('That is the main connection’s service account. Each MC needs its own, so a leaked key reaches one company only.');
    const [taken] = await em.query(`SELECT 1 FROM google_connections WHERE lower("serviceAccount") = $1 AND "removedAt" IS NULL${except ? ' AND id <> $2' : ''}`, except ? [email, except] : [email]);
    if (taken) throw new BadRequestException('Another MC’s connection uses that service account. Each MC needs its own, so a leaked key reaches one company only.');
  }
  private event(em: EntityManager, user: User, type: string, metadata: object) {
    return em.query(`INSERT INTO staff_security_events ("userId", "actorId", type, metadata) VALUES ($1, $1, $2, $3)`, [user.id, type, JSON.stringify(metadata)]);
  }

  async add(user: User, dto: AddConnectionDto) {
    this.admin(user);
    const box = this.requireBox();
    const domain = dto.domain.trim().toLowerCase();
    if (!DOMAIN.test(domain)) throw new BadRequestException('Enter the MC’s Google domain, like lakeside.example.');
    if (domain === this.google.domain) throw new BadRequestException('That’s the main company’s domain: its connection is set in the API’s settings.');
    if (!!dto.oauthClientId !== !!dto.oauthClientSecret) throw new BadRequestException('Enter the sign-in client’s ID and secret together, or neither.');
    const key = this.parseKey(dto.key);
    // Every refusal first, then the code: a mistyped file or a taken MC doesn't spend it.
    await this.refuseAdd(this.db, dto.mcId, domain, key.client_email, false);
    await this.checkCode(user, dto.code);
    return this.db.transaction(async em => {
      // Again under the MC's lock: two administrators adding at once get 409, not a unique-index failure.
      await this.refuseAdd(em, dto.mcId, domain, key.client_email, true);
      const [{ id }] = await em.query(`SELECT gen_random_uuid() AS id`) as { id: string }[];
      await em.query(`INSERT INTO google_connections (id, domain, "mcId", "serviceAccount", "keyId", "keyCiphertext", "keyAddedBy", "oauthClientId", "oauthSecretCiphertext", "createdBy", "updatedBy")
        VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $7, $7)`,
      [id, domain, dto.mcId, key.client_email.slice(0, 254), key.private_key_id?.slice(0, 100) ?? null, box.seal(JSON.stringify({ type: 'service_account', ...key }), GoogleConnectionsService.aad(id, domain, 'key')), user.id,
        dto.oauthClientId ?? null, dto.oauthClientSecret ? box.seal(dto.oauthClientSecret, GoogleConnectionsService.aad(id, domain, 'oauth')) : null]);
      await this.event(em, user, 'GOOGLE_CONNECTION_ADDED', { connectionId: id, domain, signInClient: !!dto.oauthClientId });
      const [row] = await this.rows(`c.id = $1`, [id], em);
      return this.view(row);
    }).catch((error: unknown) => {
      // Another administrator added the same domain, MC or service account at the same moment: the unique indexes decide.
      if ((error as { driverError?: { code?: string } })?.driverError?.code === '23505') throw new ConflictException('That domain, MC or service account was just connected by someone else. Reload to see it.');
      throw error;
    });
  }

  /** Replace key: a new key file, a sign-in client, or both. The old key is deleted when the new one is saved; the test comes next. */
  async replaceKey(user: User, id: string, dto: ReplaceKeyDto) {
    this.admin(user);
    const box = this.requireBox();
    if (!dto.key && !dto.oauthClientId) throw new BadRequestException('Upload a new key, or enter the sign-in client.');
    if (!!dto.oauthClientId !== !!dto.oauthClientSecret) throw new BadRequestException('Enter the sign-in client’s ID and secret together, or neither.');
    const key = dto.key ? this.parseKey(dto.key) : null;
    if (key) await this.refuseSharedAccount(this.db, key.client_email, id);
    await this.checkCode(user, dto.code);
    return this.db.transaction(async em => {
      const [row] = await this.rows(`c.id = $1`, [id], em, true);
      if (!row || row.removedAt) throw new NotFoundException();
      if (row.version !== dto.version) throw new ConflictException('This connection was changed by someone else. Reload to see it.');
      if (key) await this.refuseSharedAccount(em, key.client_email, id);
      // A new key starts untested; a new sign-in client alone keeps the key's state.
      // $5 (the new key) and $7 (the new secret) are NULL when not given, and then keep what is stored.
      await em.query(`UPDATE google_connections SET version = version + 1, "updatedAt" = now(), "updatedBy" = $2,
        "serviceAccount" = coalesce($3, "serviceAccount"), "keyId" = CASE WHEN $5::text IS NULL THEN "keyId" ELSE $4 END, "keyCiphertext" = coalesce($5, "keyCiphertext"),
        "keyAddedAt" = CASE WHEN $5::text IS NULL THEN "keyAddedAt" ELSE now() END, "keyAddedBy" = CASE WHEN $5::text IS NULL THEN "keyAddedBy" ELSE $2 END,
        "testPassedAt" = CASE WHEN $5::text IS NULL THEN "testPassedAt" END, "keyRefusedAt" = CASE WHEN $5::text IS NULL THEN "keyRefusedAt" END,
        "keyRefusedCode" = CASE WHEN $5::text IS NULL THEN "keyRefusedCode" END,
        "oauthClientId" = coalesce($6, "oauthClientId"), "oauthSecretCiphertext" = coalesce($7, "oauthSecretCiphertext") WHERE id = $1`,
      [id, user.id, key?.client_email.slice(0, 254) ?? null, key?.private_key_id?.slice(0, 100) ?? null, key ? box.seal(JSON.stringify({ type: 'service_account', ...key }), GoogleConnectionsService.aad(id, row.domain, 'key')) : null,
        dto.oauthClientId ?? null, dto.oauthClientSecret ? box.seal(dto.oauthClientSecret, GoogleConnectionsService.aad(id, row.domain, 'oauth')) : null]);
      await this.event(em, user, 'GOOGLE_CONNECTION_KEY_REPLACED', { connectionId: id, domain: row.domain, fields: [...(key ? ['key'] : []), ...(dto.oauthClientId ? ['signInClient'] : [])],
        ...(key?.private_key_id ? { keyId: `…${key.private_key_id.slice(-6)}` } : {}) });
      const [saved] = await this.rows(`c.id = $1`, [id], em);
      return this.view(saved);
    });
  }

  /** Test connection: signs in with the MC's own key and reads its domain, changing nothing. Only counts and safe codes are kept. */
  async test(user: User, id: string) {
    this.admin(user);
    const box = this.requireBox();
    const [row] = await this.rows(`c.id = $1`, [id]);
    if (!row || row.removedAt || !row.keyCiphertext) throw new NotFoundException();
    let key: ServiceAccountKey | null = null;
    try { key = serviceAccountKey(box.open(row.keyCiphertext, GoogleConnectionsService.aad(row.id, row.domain, 'key'))); } catch { key = null; }
    const steps: TestStep[] = [];
    const codeOf = (error: unknown) => error instanceof GoogleError ? error.code : 'FAILED';
    // A key that no longer opens (a different GOOGLE_KEYS_ENCRYPTION_KEY) is a key to replace, never sent anywhere.
    if (!key) steps.push({ key: 'SIGN_IN', ok: false, code: 'KEY_UNREADABLE' });
    else {
      const client = this.google.forConnection(key, row.domain);
      try { await client.signIn(); steps.push({ key: 'SIGN_IN', ok: true }); } catch (error) { steps.push({ key: 'SIGN_IN', ok: false, code: codeOf(error) }); }
      if (steps[0].ok) {
        try {
          const users = await client.listUsers();
          steps.push({ key: 'READ_USERS', ok: true, count: users.length, inUnits: users.filter(one => UNITS.some(unit => one.orgUnitPath === unit || one.orgUnitPath.startsWith(`${unit}/`))).length });
        } catch (error) { steps.push({ key: 'READ_USERS', ok: false, code: codeOf(error) }); }
      }
    }
    const passed = steps.every(step => step.ok);
    const refused = steps.find(step => step.key === 'SIGN_IN' && !step.ok && (KEY_REFUSED.test(step.code ?? '') || step.code === 'KEY_UNREADABLE'));
    const result = { at: new Date().toISOString(), steps, signInClient: !!row.oauthClientId };
    // A passed test makes it Connected; Google refusing the key makes it Needs a new key; anything else (Google unreachable) leaves the state.
    const [, updated] = await this.db.query(`UPDATE google_connections SET "lastTestAt" = now(), "lastTest" = $2,
      "testPassedAt" = CASE WHEN $3 THEN now() ELSE "testPassedAt" END,
      "keyRefusedAt" = CASE WHEN $3 THEN NULL WHEN $4::varchar IS NOT NULL THEN coalesce("keyRefusedAt", now()) ELSE "keyRefusedAt" END,
      "keyRefusedCode" = CASE WHEN $3 THEN NULL WHEN $4::varchar IS NOT NULL THEN $4::varchar ELSE "keyRefusedCode" END
      WHERE id = $1 AND "removedAt" IS NULL AND "keyCiphertext" = $5`, [id, JSON.stringify(result), passed, refused?.code ?? null, row.keyCiphertext]);
    // The key was replaced or the connection removed while Google answered: this result is the old key's.
    if (!updated) throw new ConflictException('This connection changed while it was being tested. Reload and test again.');
    return result;
  }

  /** Remove: the key, the sign-in secret, the readings, marks and sign-in links for that domain go now; the row stays as history. */
  async remove(user: User, id: string, dto: RemoveConnectionDto) {
    this.admin(user);
    return this.db.transaction(async em => {
      const [row] = await this.rows(`c.id = $1`, [id], em, true);
      if (!row || row.removedAt) throw new NotFoundException();
      if (row.version !== dto.version) throw new ConflictException('This connection was changed by someone else. Reload to see it.');
      if (dto.domain.trim().toLowerCase() !== row.domain) throw new BadRequestException('Type the domain exactly to remove its connection.');
      const counts: Record<string, number> = {};
      for (const table of ['google_directory_users', 'google_group_members', 'google_known', 'google_missed', 'staff_google_links']) {
        const [, deleted] = await em.query(`DELETE FROM ${table} WHERE "connectionId" = $1`, [id]) as [unknown, number];
        counts[table] = deleted;
      }
      await em.query(`UPDATE google_connections SET "removedAt" = now(), "removedBy" = $2, "keyCiphertext" = NULL, "oauthSecretCiphertext" = NULL,
        "checksOn" = false, "actionsOn" = false, "signInOn" = false, version = version + 1, "updatedAt" = now(), "updatedBy" = $2 WHERE id = $1`, [id, user.id]);
      await this.event(em, user, 'GOOGLE_CONNECTION_REMOVED', { connectionId: id, domain: row.domain, readings: counts.google_directory_users, known: counts.google_known, links: counts.staff_google_links });
      return { removed: true, readings: counts.google_directory_users, known: counts.google_known, links: counts.staff_google_links };
    });
  }
}

/** Settings › Google Workspace's MC connections: administrators only (the service answers 404 to others). */
@Controller('google/connections')
export class GoogleConnectionsController {
  constructor(private readonly connections: GoogleConnectionsService) {}
  @Roles(Role.SYSTEM_ADMIN) @Get() list(@Req() req: AuthRequest) { return this.connections.list(req.currentUser); }
  @Roles(Role.SYSTEM_ADMIN) @Post() @HttpCode(201) add(@Req() req: AuthRequest, @Body() dto: AddConnectionDto) { return this.connections.add(req.currentUser, dto); }
  @Roles(Role.SYSTEM_ADMIN) @Get(':id') one(@Req() req: AuthRequest, @Param('id', ParseUUIDPipe) id: string) { return this.connections.one(req.currentUser, id); }
  @Roles(Role.SYSTEM_ADMIN) @Post(':id/test') @HttpCode(200) test(@Req() req: AuthRequest, @Param('id', ParseUUIDPipe) id: string) { return this.connections.test(req.currentUser, id); }
  @Roles(Role.SYSTEM_ADMIN) @Post(':id/key') @HttpCode(200)
  replaceKey(@Req() req: AuthRequest, @Param('id', ParseUUIDPipe) id: string, @Body() dto: ReplaceKeyDto) { return this.connections.replaceKey(req.currentUser, id, dto); }
  @Roles(Role.SYSTEM_ADMIN) @Post(':id/remove') @HttpCode(200)
  remove(@Req() req: AuthRequest, @Param('id', ParseUUIDPipe) id: string, @Body() dto: RemoveConnectionDto) { return this.connections.remove(req.currentUser, id, dto); }
}

@Module({ imports: [GoogleModule, AuthModule], controllers: [GoogleConnectionsController], providers: [GoogleConnectionsService] })
export class GoogleConnectionsModule {}
