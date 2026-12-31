import { BadRequestException, Body, ConflictException, Controller, ForbiddenException, Get, HttpCode, Injectable, Module, NotFoundException, Param, ParseUUIDPipe, PayloadTooLargeException,
  Post, Req, ServiceUnavailableException, UnauthorizedException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { IsBoolean, IsInt, IsOptional, IsString, IsUUID, Matches, MaxLength, Min, MinLength, ValidateIf } from 'class-validator';
import { DataSource, type EntityManager } from 'typeorm';
import { serviceAccountKey, webOrigins, type ServiceAccountKey } from '../../config/environment';
import { AuthModule } from '../auth/auth.module';
import { SecurityEventType } from '../auth/mfa.entity';
import { MfaService } from '../auth/mfa.service';
import { Roles } from '../auth/policy';
import type { AuthRequest } from '../auth/session';
import { Role, type User } from '../users/user.entity';
import { GoogleClient, GoogleError, type DirectoryUser } from './google.client';
import { GoogleModule } from './google.module';
import { GoogleSources, KEY_REFUSED, possessive } from './google-sources';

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
/** Section 75 staging test (Dec 16): the sign-in client fields say what Google calls them, not the pattern they must match. */
const CLIENT_ID_WORDS = 'Enter the sign-in client ID from Google: one line ending in .apps.googleusercontent.com, not the service account’s email.';
const CLIENT_SECRET_WORDS = 'Enter the sign-in client secret from Google (it starts with GOCSPX-), with no spaces.';
/** Units the change role is limited to; the test counts users in them (slice 3's actions change only those). */
const UNITS = ['/Dispatch', '/Support', '/Leavers'];
/** Codes that mean Google didn't answer: a test step failing with one says nothing about the key or the role. */
const UNANSWERED = ['TIMEOUT', 'NETWORK', 'HTTP_5XX', 'BAD_ANSWER', 'HTTP_429'];

export class AddConnectionDto {
  @IsUUID() mcId!: string;
  @IsString() @MaxLength(200) domain!: string;
  /** The key file's JSON, as uploaded or pasted. Checked, encrypted and never sent back. */
  @IsString() @MinLength(2) key!: string;
  @IsOptional() @IsString() @Matches(/^[A-Za-z0-9._-]{10,200}$/, { message: CLIENT_ID_WORDS }) oauthClientId?: string;
  @IsOptional() @IsString() @Matches(/^[A-Za-z0-9._-]{10,200}$/, { message: CLIENT_SECRET_WORDS }) oauthClientSecret?: string;
  /** The administrator's authenticator code (or a recovery code): a key is a secret, so adding one asks for it. */
  @IsString() @Matches(CODE) code!: string;
}
export class ReplaceKeyDto {
  @IsInt() @Min(1) version!: number;
  /** Left out keeps the stored key (to add or change only the sign-in client). */
  @IsOptional() @IsString() @MinLength(2) key?: string;
  @IsOptional() @IsString() @Matches(/^[A-Za-z0-9._-]{10,200}$/, { message: CLIENT_ID_WORDS }) oauthClientId?: string;
  @IsOptional() @IsString() @Matches(/^[A-Za-z0-9._-]{10,200}$/, { message: CLIENT_SECRET_WORDS }) oauthClientSecret?: string;
  @IsString() @Matches(CODE) code!: string;
}
/** Slice 2: the checks switch and the MC's optional Dispatch group (left out keeps it; null or empty clears it). */
export class ConnectionSettingsDto {
  @IsInt() @Min(1) version!: number;
  @IsBoolean() checksOn!: boolean;
  @ValidateIf((_, value) => value !== null && value !== undefined) @IsString() @MaxLength(254) dispatchGroup?: string | null;
  /** Slice 3: the actions switch (left out keeps it; turning it on needs the code) and the two Admin console ticks (true records who and when, false clears, left out keeps). */
  @IsOptional() @IsBoolean() actionsOn?: boolean;
  /** Slice 4: the Sign in with Google switch (left out keeps it; turning it on needs the code). */
  @IsOptional() @IsBoolean() signInOn?: boolean;
  @IsOptional() @IsBoolean() licensesConfirmed?: boolean;
  @IsOptional() @IsBoolean() forwardingOffConfirmed?: boolean;
  @IsOptional() @IsString() @Matches(CODE) code?: string;
}
export class RemoveConnectionDto {
  @IsInt() @Min(1) version!: number;
  /** The domain typed again, as the dialog asks. */
  @IsString() @MaxLength(200) domain!: string;
}

interface Row { id: string; domain: string; mcId: string; mcName: string; mcNumber: string | null; accountsOnly: boolean; serviceAccount: string; keyId: string | null;
  keyCiphertext: string | null; keyAddedAt: Date; keyAddedBy: string | null; oauthClientId: string | null; oauthSecretCiphertext: string | null; checksOn: boolean; actionsOn: boolean;
  signInOn: boolean; lastTestAt: Date | null; lastTest: unknown; testPassedAt: Date | null; keyRefusedAt: Date | null; keyRefusedCode: string | null; createdAt: Date;
  removedAt: Date | null; version: number; dispatchGroup: string | null; lastReadAt: Date | null; lastGoodReadAt: Date | null; lastFailureCode: string | null;
  lastReadUsers: number | null; groupReadAt: Date | null; groupFailureCode: string | null;
  licensesConfirmedAt: Date | null; licensesConfirmedBy: string | null; forwardingOffConfirmedAt: Date | null; forwardingOffConfirmedBy: string | null; changeRolePassedAt: Date | null;
  /** Section 83 slice 2: when Test connection last found the service account a Manager of this MC's Dispatch group. */
  groupManagePassedAt: Date | null }
type TestStep = { key: string; ok: boolean; count?: number; inUnits?: number; code?: string };

@Injectable()
export class GoogleConnectionsService {
  constructor(private readonly db: DataSource, private readonly google: GoogleClient, private readonly mfa: MfaService, private readonly config: ConfigService,
    private readonly sources: GoogleSources) {}
  private get box() { return this.sources.box; }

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
      lastTestAt: row.lastTestAt, lastTest: row.lastTest, keyRefusedAt: row.keyRefusedAt, keyRefusedCode: row.keyRefusedCode, createdAt: row.createdAt, removedAt: row.removedAt,
      // Slice 2: the read-only checks for this MC (its own Dispatch group and last read).
      checks: { dispatchGroup: row.dispatchGroup, lastReadAt: row.lastReadAt, lastGoodReadAt: row.lastGoodReadAt, failureCode: row.lastFailureCode, users: row.lastReadUsers,
        groupFailureCode: row.dispatchGroup ? row.groupFailureCode : null },
      // Slice 3: what the actions need besides the switch: the change role's last pass and the two Admin console ticks.
      actions: { changeRolePassedAt: row.changeRolePassedAt, licensesConfirmedAt: row.licensesConfirmedAt, licensesConfirmedBy: await this.nameOf(row.licensesConfirmedBy),
        forwardingOffConfirmedAt: row.forwardingOffConfirmedAt, forwardingOffConfirmedBy: await this.nameOf(row.forwardingOffConfirmedBy),
        // Section 83 slice 2: the Dispatch group buttons show while the last test found the workspace a Manager of the group.
        groupManagePassedAt: row.groupManagePassedAt },
      // Slice 4: how many staff linked their Google account at this MC (removed with the connection).
      signIn: { linked: Number((await this.db.query(`SELECT count(*)::int AS n FROM staff_google_links WHERE "connectionId" = $1`, [row.id]))[0]?.n ?? 0) },
      // Section 99: how many emails marked as known or kept on go with the connection.
      marks: Number((await this.db.query(`SELECT count(DISTINCT "valueKey")::int AS n FROM google_known WHERE "connectionId" = $1`, [row.id]))[0]?.n ?? 0) };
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
  private event(em: EntityManager, user: User, type: SecurityEventType, metadata: object) {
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
      [id, domain, dto.mcId, key.client_email.slice(0, 254), key.private_key_id?.slice(0, 100) ?? null, box.seal(JSON.stringify({ type: 'service_account', ...key }), GoogleSources.aad(id, domain, 'key')), user.id,
        dto.oauthClientId ?? null, dto.oauthClientSecret ? box.seal(dto.oauthClientSecret, GoogleSources.aad(id, domain, 'oauth')) : null]);
      await this.event(em, user, SecurityEventType.GOOGLE_CONNECTION_ADDED, { connectionId: id, domain, signInClient: !!dto.oauthClientId });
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
    // Every refusal first, then the code, so a refusal doesn't spend it (as update); all are checked again under the row's lock.
    const [before] = await this.rows(`c.id = $1`, [id]);
    if (!before || before.removedAt) throw new NotFoundException();
    if (before.version !== dto.version) throw new ConflictException('This connection was changed by someone else. Reload to see it.');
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
        "keyRefusedCode" = CASE WHEN $5::text IS NULL THEN "keyRefusedCode" END, "changeRolePassedAt" = CASE WHEN $5::text IS NULL THEN "changeRolePassedAt" END,
        "groupManagePassedAt" = CASE WHEN $5::text IS NULL THEN "groupManagePassedAt" END,
        "oauthClientId" = coalesce($6, "oauthClientId"), "oauthSecretCiphertext" = coalesce($7, "oauthSecretCiphertext") WHERE id = $1`,
      [id, user.id, key?.client_email.slice(0, 254) ?? null, key?.private_key_id?.slice(0, 100) ?? null, key ? box.seal(JSON.stringify({ type: 'service_account', ...key }), GoogleSources.aad(id, row.domain, 'key')) : null,
        dto.oauthClientId ?? null, dto.oauthClientSecret ? box.seal(dto.oauthClientSecret, GoogleSources.aad(id, row.domain, 'oauth')) : null]);
      await this.event(em, user, SecurityEventType.GOOGLE_CONNECTION_KEY_REPLACED, { connectionId: id, domain: row.domain, fields: [...(key ? ['key'] : []), ...(dto.oauthClientId ? ['signInClient'] : [])],
        ...(key?.private_key_id ? { keyId: `…${key.private_key_id.slice(-6)}` } : {}) });
      const [saved] = await this.rows(`c.id = $1`, [id], em);
      return this.view(saved);
    }).finally(() => this.sources.forget(id));
  }

  /** Test connection: signs in with the MC's own key and reads its domain, changing nothing. Only counts and safe codes are kept. */
  async test(user: User, id: string) {
    this.admin(user);
    this.requireBox();
    const [row] = await this.rows(`c.id = $1`, [id]);
    if (!row || row.removedAt || !row.keyCiphertext) throw new NotFoundException();
    const key: ServiceAccountKey | null = this.sources.openKey(row);
    const steps: TestStep[] = [];
    const codeOf = (error: unknown) => error instanceof GoogleError ? error.code : 'FAILED';
    // A key that no longer opens (a different GOOGLE_KEYS_ENCRYPTION_KEY) is a key to replace, never sent anywhere.
    if (!key) steps.push({ key: 'SIGN_IN', ok: false, code: 'KEY_UNREADABLE' });
    else {
      const client = this.google.forConnection(key, row.domain);
      try { await client.signIn(); steps.push({ key: 'SIGN_IN', ok: true }); } catch (error) { steps.push({ key: 'SIGN_IN', ok: false, code: codeOf(error) }); }
      if (steps[0].ok) {
        let inUnits: DirectoryUser[] = [];
        try {
          const users = await client.listUsers();
          inUnits = users.filter(one => UNITS.some(unit => one.orgUnitPath === unit || one.orgUnitPath.startsWith(`${unit}/`)));
          steps.push({ key: 'READ_USERS', ok: true, count: users.length, inUnits: inUnits.length });
        } catch (error) { steps.push({ key: 'READ_USERS', ok: false, code: codeOf(error) }); }
        // Slice 3: the change role, on one user in its units, changing nothing. Its own step: it never makes the key fail,
        // and the actions can be turned on only once it passed. Nobody in the units yet means it can't be checked.
        if (steps[1]?.ok) {
          const target = ['/Dispatch', '/Support', '/Leavers'].map(unit => inUnits.find(one => !one.archived && (one.orgUnitPath === unit || one.orgUnitPath.startsWith(unit + '/')))).find(Boolean) ?? inUnits[0];
          if (!target) steps.push({ key: 'CHANGE_ROLE', ok: false, code: 'NO_USER_IN_UNITS' });
          else {
            try { await client.checkChangeRole(target.primaryEmail); steps.push({ key: 'CHANGE_ROLE', ok: true }); }
            catch (error) { steps.push({ key: 'CHANGE_ROLE', ok: false, code: codeOf(error) }); }
          }
        }
      }
      // Slice 2: the MC's Dispatch group, when one is set. Its own step: a mistyped group never makes the key fail.
      if (row.dispatchGroup && steps.filter(step => step.key !== 'CHANGE_ROLE').every(step => step.ok)) {
        try { steps.push({ key: 'READ_GROUP', ok: true, count: (await client.groupMembers(row.dispatchGroup)).length }); }
        catch (error) { steps.push({ key: 'READ_GROUP', ok: false, code: codeOf(error) }); }
      }
      // Section 83 slice 2: Manage the Dispatch group, read only (the service account looked up in the group), as for the main
      // company. Optional: it never fails the key. A pass records the time; a refusal clears it; Google not answering leaves it.
      if (row.dispatchGroup && steps.find(step => step.key === 'READ_GROUP')?.ok) {
        try {
          const ok = await client.managesGroup(row.dispatchGroup);
          steps.push({ key: 'MANAGE_GROUP', ok, ...(ok ? {} : { code: 'NOT_MANAGER' }) });
        } catch (error) { steps.push({ key: 'MANAGE_GROUP', ok: false, code: codeOf(error) }); }
      }
    }
    const passed = steps.filter(step => step.key !== 'READ_GROUP' && step.key !== 'CHANGE_ROLE' && step.key !== 'MANAGE_GROUP').every(step => step.ok);
    // The change role: a pass records it; a refusal clears it (the actions stop until a test passes again); Google not
    // answering, or the step not reached, leaves what was recorded.
    const role = steps.find(step => step.key === 'CHANGE_ROLE');
    const roleState = !role ? null : role.ok ? 'PASSED' : UNANSWERED.includes(role.code ?? '') || role.code === 'NO_USER_IN_UNITS' ? null : 'FAILED';
    const manage = steps.find(step => step.key === 'MANAGE_GROUP');
    const manageState = !manage ? null : manage.ok ? 'PASSED' : UNANSWERED.includes(manage.code ?? '') ? null : 'FAILED';
    const refused = steps.find(step => step.key === 'SIGN_IN' && !step.ok && (KEY_REFUSED.test(step.code ?? '') || step.code === 'KEY_UNREADABLE'));
    const result = { at: new Date().toISOString(), steps, signInClient: !!row.oauthClientId };
    // A passed test makes it Connected; Google refusing the key makes it Needs a new key; anything else (Google unreachable) leaves the state.
    const [, updated] = await this.db.query(`UPDATE google_connections SET "lastTestAt" = now(), "lastTest" = $2,
      "testPassedAt" = CASE WHEN $3 THEN now() ELSE "testPassedAt" END,
      "keyRefusedAt" = CASE WHEN $3 THEN NULL WHEN $4::varchar IS NOT NULL THEN coalesce("keyRefusedAt", now()) ELSE "keyRefusedAt" END,
      "keyRefusedCode" = CASE WHEN $3 THEN NULL WHEN $4::varchar IS NOT NULL THEN $4::varchar ELSE "keyRefusedCode" END,
      "changeRolePassedAt" = CASE $6::varchar WHEN 'PASSED' THEN now() WHEN 'FAILED' THEN NULL ELSE "changeRolePassedAt" END,
      "groupManagePassedAt" = CASE $7::varchar WHEN 'PASSED' THEN now() WHEN 'FAILED' THEN NULL ELSE "groupManagePassedAt" END
      WHERE id = $1 AND "removedAt" IS NULL AND "keyCiphertext" = $5`, [id, JSON.stringify(result), passed, refused?.code ?? null, row.keyCiphertext, roleState, manageState]);
    // The key was replaced or the connection removed while Google answered: this result is the old key's.
    if (!updated) throw new ConflictException('This connection changed while it was being tested. Reload and test again.');
    return result;
  }

  /**
   * Slice 2: the read-only checks for one MC, and its optional Dispatch group. Turning the checks on needs a passed test and a
   * key Google hasn't refused (409); turning them off turns the actions and sign-in off too, as for the main connection, and
   * is never refused. A new group drops the stored members (someone else's); the next read fills them.
   * Slice 3: the actions switch and the two Admin console ticks. Turning the actions on needs the checks on, a key Google
   * hasn't refused, a test that showed the change role working and that MC's license tick (409), then the administrator's
   * current code (403 asks again); turning them off, and either tick, never needs one.
   */
  async update(user: User, id: string, dto: ConnectionSettingsDto) {
    this.admin(user);
    // Every refusal first, then the code, so a refusal doesn't spend it; all are checked again under the row's lock.
    const [before] = await this.rows(`c.id = $1`, [id]);
    if (!before || before.removedAt) throw new NotFoundException();
    if (before.version !== dto.version) throw new ConflictException('This connection was changed by someone else. Reload to see it.');
    const turnsOnActions = (row: Row) => dto.checksOn && dto.actionsOn === true && !row.actionsOn;
    const turnsOnSignIn = (row: Row) => dto.checksOn && dto.signInOn === true && !row.signInOn;
    if (turnsOnActions(before)) this.refuseActions(before, dto);
    if (turnsOnSignIn(before)) this.refuseSignIn(before, dto);
    if (turnsOnActions(before) || turnsOnSignIn(before)) {
      if (!dto.code) throw new ForbiddenException(`Enter the current code from your authenticator app to turn on ${turnsOnActions(before) ? 'the actions' : 'Sign in with Google'}.`);
      await this.checkCode(user, dto.code);
    }
    return this.db.transaction(async em => {
      const [row] = await this.rows(`c.id = $1`, [id], em, true);
      if (!row || row.removedAt) throw new NotFoundException();
      if (row.version !== dto.version) throw new ConflictException('This connection was changed by someone else. Reload to see it.');
      const given = dto.dispatchGroup === undefined ? undefined : dto.dispatchGroup?.trim().toLowerCase() || null;
      const group = given === undefined ? row.dispatchGroup : given;
      if (given && (!/^[^\s@]+@[^\s@]+$/.test(given) || given.split('@')[1] !== row.domain)) throw new BadRequestException(`Enter the Dispatch group’s email at ${row.domain}, or leave it empty.`);
      if (dto.checksOn && !row.checksOn) {
        if (row.keyRefusedAt) throw new ConflictException('Google refused this connection’s key. Replace the key and test it first.');
        if (!row.testPassedAt) throw new ConflictException('Test the connection first: the checks start once a test passes.');
      }
      if (dto.actionsOn && !dto.checksOn && !row.actionsOn) throw new ConflictException('Turn on the read-only checks first: the actions are offered from what they read.');
      // Turning the checks off turns the actions off; left out keeps the switch (an older page).
      const actionsOn = dto.checksOn && (dto.actionsOn ?? row.actionsOn);
      // The code was checked above only for a switch that was off then: one turned on meanwhile needs no second code.
      if (actionsOn && !row.actionsOn) {
        if (!turnsOnActions(before)) throw new ConflictException('This connection was changed by someone else. Reload to see it.');
        this.refuseActions(row, dto);
      }
      if (dto.signInOn && !dto.checksOn && !row.signInOn) throw new ConflictException('Turn on the read-only checks first: Sign in with Google needs them on.');
      // Slice 4: the same for sign-in; turning the checks off turns it off.
      const signInOn = dto.checksOn && (dto.signInOn ?? row.signInOn);
      if (signInOn && !row.signInOn) {
        if (!turnsOnSignIn(before)) throw new ConflictException('This connection was changed by someone else. Reload to see it.');
        this.refuseSignIn(row, dto);
      }
      const licenses = dto.licensesConfirmed ?? !!row.licensesConfirmedAt;
      const forwardingOff = dto.forwardingOffConfirmed ?? !!row.forwardingOffConfirmedAt;
      const fields = [...(row.checksOn !== dto.checksOn ? ['checksOn'] : []), ...(row.dispatchGroup !== group ? ['dispatchGroup'] : []),
        ...(row.actionsOn !== actionsOn ? ['actionsOn'] : []), ...(row.signInOn !== signInOn ? ['signInOn'] : []),
        ...(!!row.licensesConfirmedAt !== licenses ? ['licensesConfirmed'] : []), ...(!!row.forwardingOffConfirmedAt !== forwardingOff ? ['forwardingOffConfirmed'] : [])];
      if (!fields.length) return this.view(row);
      if (fields.includes('dispatchGroup')) await em.query(`DELETE FROM google_group_members WHERE "connectionId" = $1`, [id]);
      // A tick records who and when (once); unticking clears both.
      await em.query(`UPDATE google_connections SET "checksOn" = $2, "dispatchGroup" = $3, "actionsOn" = $6, "signInOn" = $9,
        "groupReadAt" = CASE WHEN $4 THEN NULL ELSE "groupReadAt" END, "groupFailureCode" = CASE WHEN $4 THEN NULL ELSE "groupFailureCode" END,
        "groupManagePassedAt" = CASE WHEN $4 THEN NULL ELSE "groupManagePassedAt" END,
        "licensesConfirmedAt" = CASE WHEN NOT $7 THEN NULL ELSE coalesce("licensesConfirmedAt", now()) END, "licensesConfirmedBy" = CASE WHEN NOT $7 THEN NULL WHEN "licensesConfirmedAt" IS NULL THEN $5 ELSE "licensesConfirmedBy" END,
        "forwardingOffConfirmedAt" = CASE WHEN NOT $8 THEN NULL ELSE coalesce("forwardingOffConfirmedAt", now()) END, "forwardingOffConfirmedBy" = CASE WHEN NOT $8 THEN NULL WHEN "forwardingOffConfirmedAt" IS NULL THEN $5 ELSE "forwardingOffConfirmedBy" END,
        version = version + 1, "updatedAt" = now(), "updatedBy" = $5 WHERE id = $1`, [id, dto.checksOn, group, fields.includes('dispatchGroup'), user.id, actionsOn, licenses, forwardingOff, signInOn]);
      // Field names and switches only, never the group's address.
      await this.event(em, user, SecurityEventType.GOOGLE_CONNECTION_CHANGED, { connectionId: id, domain: row.domain, fields, checksOn: dto.checksOn, ...(fields.includes('actionsOn') ? { actionsOn } : {}), ...(fields.includes('signInOn') ? { signInOn } : {}),
        ...(fields.includes('licensesConfirmed') ? { licensesConfirmed: licenses } : {}), ...(fields.includes('forwardingOffConfirmed') ? { forwardingOffConfirmed: forwardingOff } : {}) });
      const [saved] = await this.rows(`c.id = $1`, [id], em);
      return this.view(saved);
    });
  }
  /** What turning on an MC's actions needs (409 each): the checks, a key Google accepts, the change role tested, the license tick. */
  private refuseActions(row: Row, dto: ConnectionSettingsDto) {
    if (!dto.checksOn) throw new ConflictException('Turn on the read-only checks first: the actions are offered from what they read.');
    if (row.keyRefusedAt) throw new ConflictException('Google refused this connection’s key. Replace the key and test it first.');
    if (!row.testPassedAt || !row.changeRolePassedAt) throw new ConflictException(`Test the connection first: the actions start once a test shows the change role working in ${possessive(row.mcName)} /Dispatch, /Support and /Leavers.`);
    if (!(dto.licensesConfirmed ?? !!row.licensesConfirmedAt)) throw new ConflictException(`Tick that licenses are assigned automatically in ${possessive(row.mcName)} /Dispatch and /Support first.`);
  }

  /**
   * Slice 4: what turning on an MC's Sign in with Google needs (409 each): the checks, its own sign-in client and secret, and
   * a key that passed its test and wasn't refused (a connection that needs a new key pauses every part).
   */
  private refuseSignIn(row: Row, dto: ConnectionSettingsDto) {
    if (!dto.checksOn) throw new ConflictException('Turn on the read-only checks first: Sign in with Google needs them on.');
    if (!row.oauthClientId || !row.oauthSecretCiphertext) throw new ConflictException(`Add ${possessive(row.mcName)} sign-in client first (Replace key › Sign-in client): it needs its own Internal OAuth client.`);
    if (row.keyRefusedAt) throw new ConflictException('Google refused this connection’s key. Replace the key and test it first.');
    if (!row.testPassedAt) throw new ConflictException('Test the connection first.');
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
        "checksOn" = false, "actionsOn" = false, "signInOn" = false, version = version + 1, "updatedAt" = now(), "updatedBy" = $2,
        "dispatchGroup" = NULL, "readingUntil" = NULL, "lastReadAt" = NULL, "lastGoodReadAt" = NULL, "lastReadUsers" = NULL, "lastReadMs" = NULL, "lastFailureCode" = NULL, "groupReadAt" = NULL, "groupFailureCode" = NULL, "lastTest" = NULL, "groupManagePassedAt" = NULL
        WHERE id = $1`, [id, user.id]);
      await this.event(em, user, SecurityEventType.GOOGLE_CONNECTION_REMOVED, { connectionId: id, domain: row.domain, readings: counts.google_directory_users, known: counts.google_known, links: counts.staff_google_links });
      return { removed: true, readings: counts.google_directory_users, known: counts.google_known, links: counts.staff_google_links };
    }).finally(() => this.sources.forget(id));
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
  @Roles(Role.SYSTEM_ADMIN) @Post(':id/settings') @HttpCode(200)
  update(@Req() req: AuthRequest, @Param('id', ParseUUIDPipe) id: string, @Body() dto: ConnectionSettingsDto) { return this.connections.update(req.currentUser, id, dto); }
  @Roles(Role.SYSTEM_ADMIN) @Post(':id/remove') @HttpCode(200)
  remove(@Req() req: AuthRequest, @Param('id', ParseUUIDPipe) id: string, @Body() dto: RemoveConnectionDto) { return this.connections.remove(req.currentUser, id, dto); }
}

@Module({ imports: [GoogleModule, AuthModule], controllers: [GoogleConnectionsController], providers: [GoogleConnectionsService] })
export class GoogleConnectionsModule {}
