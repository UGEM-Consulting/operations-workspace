import { BadRequestException, Injectable } from '@nestjs/common';
import { Transform, Type } from 'class-transformer';
import { IsBoolean, IsEnum, IsInt, IsOptional, IsString, IsUUID, Max, MaxLength, Min } from 'class-validator';
import { DataSource } from 'typeorm';
import { escapeLike } from '../dispatch/member-list';
import { Role } from '../users/user.entity';
import { OWN_TWO_STEP, SecurityEventType as Kind } from './mfa.entity';

/** Section 94: the tabs of Admin › Security › Security history. The web sends only the name. */
export enum HistoryTab { ALL = 'ALL', ACCOUNTS = 'ACCOUNTS', WAYS_IN = 'WAYS_IN', SIGN_INS = 'SIGN_INS', SETTINGS = 'SETTINGS' }
export const HISTORY_PAGE = 50;
const GOOGLE_SWITCHES = ['fields', 'checksOn', 'signInOn', 'actionsOn', 'licensesConfirmed', 'forwardingOffConfirmed'];
const row = (tab: Exclude<HistoryTab, HistoryTab.ALL>, ...details: string[]) => ({ tab, details });
const { ACCOUNTS, WAYS_IN, SIGN_INS, SETTINGS } = HistoryTab;
/**
 * Every kind of event: its tab, and the details that may leave the API. A new kind doesn't compile until it is here, and the web's
 * history-words.test.ts fails until it has words. Never a connection, client or Google request number, an address or an email.
 */
export const HISTORY_KINDS: Record<Kind, { tab: Exclude<HistoryTab, HistoryTab.ALL>; details: string[] }> = {
  [Kind.USER_CREATED]: row(ACCOUNTS, 'role'), [Kind.USER_STATUS_CHANGED]: row(ACCOUNTS, 'status'), [Kind.USER_ROLE_CHANGED]: row(ACCOUNTS, 'fields', 'from', 'to'),
  [Kind.USER_NAME_CHANGED]: row(ACCOUNTS), [Kind.USER_EMAIL_CHANGED]: row(ACCOUNTS), [Kind.USER_VIEW_ACCESS_CHANGED]: row(ACCOUNTS, 'added', 'removed', 'files', 'withFiles'),
  [Kind.USER_RECOVERIES_CHANGED]: row(ACCOUNTS, 'on'),
  [Kind.USER_EMERGENCY_CHANGED]: row(ACCOUNTS, 'emergency'), [Kind.ACCOUNT_SECURED]: row(ACCOUNTS, 'devices', 'google', 'telegram', 'twoStep', 'signature'),
  [Kind.SIGNED_OUT_EVERYWHERE]: row(ACCOUNTS, 'devices'), [Kind.STAFF_SIGNATURE_SAVED]: row(ACCOUNTS), [Kind.STAFF_SIGNATURE_DELETED]: row(ACCOUNTS), [Kind.STAFF_SIGNATURE_CLEARED]: row(ACCOUNTS),
  [Kind.SIGN_UP_LINK_SHARED]: row(ACCOUNTS, 'role'), [Kind.SIGN_UP_LINK_CANCELLED]: row(ACCOUNTS, 'role'),
  [Kind.USER_PASSWORD_SET]: row(WAYS_IN), [Kind.PASSWORD_CHANGED]: row(WAYS_IN), [Kind.MFA_ENROLLED]: row(WAYS_IN), [Kind.MFA_DISABLED]: row(WAYS_IN),
  [Kind.MFA_RESET_BY_ADMIN]: row(WAYS_IN, 'password', 'devices', 'signature', 'method'), [Kind.MFA_AUTHENTICATOR_REPLACED]: row(WAYS_IN), [Kind.MFA_RECOVERY_CODES_REGENERATED]: row(WAYS_IN),
  [Kind.GOOGLE_LINKED]: row(WAYS_IN), [Kind.GOOGLE_UNLINKED]: row(WAYS_IN, 'reason'),
  [Kind.MANY_WRONG_PASSWORDS]: row(SIGN_INS), [Kind.MFA_LOCKED_OUT]: row(SIGN_INS), [Kind.MFA_UNLOCKED]: row(SIGN_INS, 'codes', 'passwords'), [Kind.MFA_RECOVERY_CODE_USED]: row(SIGN_INS),
  [Kind.EMERGENCY_SIGN_IN]: row(SIGN_INS), [Kind.GOOGLE_SIGN_IN_REFUSED]: row(SIGN_INS, 'reason'), [Kind.TRUSTED_DEVICE_ADDED]: row(SIGN_INS), [Kind.TRUSTED_DEVICE_FORGOTTEN]: row(SIGN_INS), [Kind.TRUSTED_DEVICE_USED]: row(SIGN_INS),
  [Kind.MFA_POLICY_CHANGED]: row(SETTINGS, 'from', 'to'), [Kind.GOOGLE_SETTINGS_CHANGED]: row(SETTINGS, ...GOOGLE_SWITCHES),
  [Kind.GOOGLE_CONNECTION_ADDED]: row(SETTINGS, 'domain'), [Kind.GOOGLE_CONNECTION_KEY_REPLACED]: row(SETTINGS, 'domain'), [Kind.GOOGLE_CONNECTION_CHANGED]: row(SETTINGS, 'domain', ...GOOGLE_SWITCHES),
  [Kind.GOOGLE_CONNECTION_REMOVED]: row(SETTINGS, 'domain', 'links'), [Kind.RC_SETTINGS_CHANGED]: row(SETTINGS, 'fields', 'checksOn'),
  [Kind.RC_CONNECTION_ADDED]: row(SETTINGS), [Kind.RC_CONNECTION_CHANGED]: row(SETTINGS, 'fields', 'checksOn'), [Kind.RC_CREDENTIALS_REPLACED]: row(SETTINGS), [Kind.RC_CONNECTION_REMOVED]: row(SETTINGS),
  [Kind.GOOGLE_GROUP_CHANGED]: row(SETTINGS, 'action', 'result', 'already', 'domain', 'mc', 'someoneElse'),
};
const kindsOf = (tab: HistoryTab) => (Object.keys(HISTORY_KINDS) as Kind[]).filter(kind => HISTORY_KINDS[kind].tab === tab);

/** What a row may say beyond its kind. A kind this version doesn't know (an older API after a newer one wrote it) says nothing. */
export function historyDetails(type: string, metadata: Record<string, unknown> | null): Record<string, unknown> {
  const kept = Object.hasOwn(HISTORY_KINDS, type) ? HISTORY_KINDS[type as Kind].details : [];
  return Object.fromEntries(kept.filter(key => metadata?.[key] !== undefined && metadata[key] !== null).map(key => [key, metadata![key]]));
}

interface Stored { id: string; type: string; metadata: Record<string, unknown> | null; createdAt: Date; account: string | null; actor: string | null; self: boolean; mcName: string | null }
/** Events newest first, those of one moment by id, so no page skips or repeats one. Rows of someone's own two-step from before their actor was kept (Dec 23, 2026) name the person too. */
export async function historyRows(db: Pick<DataSource, 'query'>, where: string, params: unknown[], limit: number, offset = 0) {
  const own = `$${params.length + 1}`;
  const rows: Stored[] = await db.query(`SELECT e.id, e.type, e.metadata, e."createdAt", u."firstName" || ' ' || u."lastName" AS account, a."firstName" || ' ' || a."lastName" AS actor,
      coalesce(a.id = e."userId", false) AS self, m.name AS "mcName"
    FROM (SELECT * FROM staff_security_events e WHERE ${where} ORDER BY e."createdAt" DESC, e.id DESC LIMIT $${params.length + 2} OFFSET $${params.length + 3}) e
    LEFT JOIN users u ON u.id = e."userId" LEFT JOIN users a ON a.id = COALESCE(e."actorId", CASE WHEN e.type = ANY(${own}) THEN e."userId" END)
    LEFT JOIN mcs m ON e.type LIKE 'RC\\_%' AND m.id::text = e.metadata->>'mcId'
    ORDER BY e."createdAt" DESC, e.id DESC`, [...params, OWN_TWO_STEP, limit, offset]);
  return rows.map(({ metadata, mcName, ...event }) => ({ ...event, metadata: { ...historyDetails(event.type, metadata), ...(mcName ? { mc: mcName } : {}) } }));
}

/**
 * Whether someone is or has been an administrator, else an IT specialist: the page says what their history leaves out. Their role at
 * each change is what it says, else what the change before or the new account says. Changes from before Dec 23, 2026 don't say, so a
 * role nobody can know counts as an administrator's: saying too much beats a history that looks complete.
 */
export function everWorkedAs(role: Role, events: { type: string; metadata: Record<string, unknown> | null }[]): Role.SYSTEM_ADMIN | Role.IT_SPECIALIST | null {
  const held = new Set<unknown>([role]);
  let known: unknown = null;
  for (const { type, metadata } of events) {
    if (type === Kind.USER_CREATED) { known = metadata?.role ?? null; continue; }
    // The team lead's team changed, not the role.
    if (Array.isArray(metadata?.fields) && !metadata.fields.includes('role')) continue;
    held.add(metadata?.from ?? known);
    known = metadata?.to ?? null;
  }
  return held.has(Role.SYSTEM_ADMIN) || held.has(null) ? Role.SYSTEM_ADMIN : held.has(Role.IT_SPECIALIST) ? Role.IT_SPECIALIST : null;
}

export class SecurityHistoryDto {
  @IsOptional() @IsEnum(HistoryTab) tab?: HistoryTab;
  @IsOptional() @IsString() @MaxLength(100) search?: string;
  @IsOptional() @IsUUID() person?: string;
  /** Sign-ins on trusted devices too: they are most of the rows. */
  @IsOptional() @Transform(({ value }: { value: unknown }) => value === 'true' ? true : value === 'false' ? false : value) @IsBoolean() devices?: boolean;
  @IsOptional() @Type(() => Number) @IsInt() @Min(1) @Max(1_000_000) page?: number;
}

/** GET security/history (section 94): every event kept, by tab, by name or for one person: what happened to their account and what they did. */
@Injectable()
export class SecurityHistoryService {
  constructor(private readonly db: DataSource) {}

  async page({ tab = HistoryTab.ALL, search, person: id, devices = false, page = 1 }: SecurityHistoryDto) {
    const where = ['true'], params: unknown[] = [], param = (value: unknown) => `$${params.push(value)}`;
    let person: { id: string; firstName: string; lastName: string; role: Role; workedAs?: Role | null } | null = null;
    if (id) {
      [person = null] = await this.db.query('SELECT id, "firstName", "lastName", role FROM users WHERE id = $1', [id]) as { id: string; firstName: string; lastName: string; role: Role }[];
      if (!person) throw new BadRequestException({ reason: 'NO_PERSON', message: 'There is no account like that. Show everyone instead.' });
      person.workedAs = everWorkedAs(person.role, await this.db.query('SELECT type, metadata FROM staff_security_events WHERE "userId" = $1 AND type = ANY($2) ORDER BY "createdAt", id',
        [id, [Kind.USER_CREATED, Kind.USER_ROLE_CHANGED]]) as { type: string; metadata: Record<string, unknown> | null }[]);
      const them = param(id);
      where.push(`(e."userId" = ${them} OR e."actorId" = ${them})`);
    }
    if (tab !== HistoryTab.ALL) where.push(`e.type = ANY(${param(kindsOf(tab))})`);
    if (!devices) where.push(`e.type <> ${param(Kind.TRUSTED_DEVICE_USED)}`);
    const text = search?.trim().toLowerCase().replace(/\s+/g, ' ');
    if (text) {
      const named = `(SELECT id FROM users WHERE lower("firstName" || ' ' || "lastName") LIKE ${param(`%${escapeLike(text)}%`)})`;
      where.push(`(e."userId" IN ${named} OR e."actorId" IN ${named})`);
    }
    const clause = where.join(' AND ');
    const [{ total }] = await this.db.query(`SELECT count(*)::integer AS total FROM staff_security_events e WHERE ${clause}`, params) as { total: number }[];
    // Past the end (an old link): the last page.
    const pageCount = Math.max(1, Math.ceil(total / HISTORY_PAGE)), shown = Math.min(page, pageCount);
    return { events: await historyRows(this.db, clause, params, HISTORY_PAGE, (shown - 1) * HISTORY_PAGE), total, page: shown, pageCount, pageSize: HISTORY_PAGE, person };
  }
}
