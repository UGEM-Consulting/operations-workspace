import { Body, ConflictException, Controller, Get, Injectable, Patch, Req } from '@nestjs/common';
import { IsInt, Max, Min } from 'class-validator';
import { DataSource } from 'typeorm';
import { Roles } from '../auth/policy';
import { BUSINESS_DAYS } from './due';
import type { AuthRequest } from '../auth/session';
import { GM_ESCALATION_SQL, IT_ALERT_RECIPIENTS_SQL, Role } from '../users/user.entity';

/** Section 67 part 2: IT's due-date targets in business days (it_targets, one row); due.ts holds the defaults. */
export class ItTargetsDto {
  // 0 when the settings row is missing (it is made on save).
  @IsInt() @Min(0) version!: number;
  @IsInt() @Min(1) @Max(15) setupDays!: number;
  @IsInt() @Min(1) @Max(15) accountDays!: number;
  @IsInt() @Min(1) @Max(15) signInDays!: number;
  @IsInt() @Min(1) @Max(15) seatDays!: number;
}
/** The SQL for one target, read where due days are worked out, so a change applies to every list at once. */
const DEFAULTS = { setupDays: BUSINESS_DAYS.SETUP, accountDays: BUSINESS_DAYS.CLOSE_ACCOUNT, signInDays: BUSINESS_DAYS.SIGN_IN, seatDays: BUSINESS_DAYS.SEAT };
export const targetSql = (column: keyof typeof DEFAULTS) => `coalesce((SELECT t."${column}" FROM it_targets t WHERE t.id = 1), ${DEFAULTS[column]})`;

@Injectable()
export class ItTargetsService {
  constructor(private readonly db: DataSource) {}
  async targets() {
    const [row] = await this.db.query(`SELECT t."setupDays", t."accountDays", t."signInDays", t."seatDays", t.version, t."updatedAt", u."firstName" || ' ' || u."lastName" AS "updatedBy"
      FROM it_targets t LEFT JOIN users u ON u.id = t."updatedBy" WHERE t.id = 1`);
    return row ?? { ...DEFAULTS, version: 0, updatedAt: null, updatedBy: null };
  }
  async update(user: { id: string }, dto: ItTargetsDto) {
    await this.db.query(`INSERT INTO it_targets ("setupDays", "accountDays", "signInDays", "seatDays", version) VALUES ($1, $2, $3, $4, 0) ON CONFLICT (id) DO NOTHING`, [DEFAULTS.setupDays, DEFAULTS.accountDays, DEFAULTS.signInDays, DEFAULTS.seatDays]);
    const [rows] = await this.db.query(`UPDATE it_targets SET "setupDays" = $2, "accountDays" = $3, "signInDays" = $4, "seatDays" = $5, version = version + 1, "updatedBy" = $6, "updatedAt" = now()
      WHERE id = 1 AND version = $1 RETURNING version`, [dto.version, dto.setupDays, dto.accountDays, dto.signInDays, dto.seatDays, user.id]);
    if (!rows.length) throw new ConflictException('Someone changed the IT targets meanwhile. Reload and try again.');
    return this.targets();
  }
  /**
   * Cover when IT is away (section 67): who gets IT's alerts now (IT people), who gets the daily overdue count (GMs), and the
   * emergency administrator's last sign-in. Names and roles only.
   */
  async cover() {
    const people = (sql: string) => this.db.query(`SELECT u.id, u."firstName" || ' ' || u."lastName" AS name, u.role, EXISTS(SELECT 1 FROM staff_telegram_links l WHERE l."userId" = u.id) AS telegram
      FROM users u WHERE ${sql} ORDER BY lower(u."firstName"), lower(u."lastName")`);
    const [itPeople, gms, emergency, [{ specialists, connected }]] = await Promise.all([people(IT_ALERT_RECIPIENTS_SQL), people(GM_ESCALATION_SQL),
      this.db.query(`SELECT u.id, u."firstName" || ' ' || u."lastName" AS name, u.status, u."lastLoginAt" FROM users u WHERE u.emergency ORDER BY u."createdAt"`),
      this.db.query(`SELECT count(*)::integer AS specialists, count(*) FILTER (WHERE EXISTS(SELECT 1 FROM staff_telegram_links l WHERE l."userId" = users.id))::integer AS connected
        FROM users WHERE role = 'IT_SPECIALIST' AND status = 'ACTIVE'`)]);
    return { itPeople, itSpecialists: specialists, itConnected: connected, gms, emergency };
  }
}

@Controller('settings')
export class ItTargetsController {
  constructor(private readonly targets: ItTargetsService) {}
  @Roles(Role.SYSTEM_ADMIN, Role.IT_SPECIALIST, Role.GENERAL_MANAGER) @Get('it-targets') get() { return this.targets.targets(); }
  @Roles(Role.SYSTEM_ADMIN) @Patch('it-targets') update(@Req() req: AuthRequest, @Body() dto: ItTargetsDto) { return this.targets.update(req.currentUser, dto); }
  @Roles(Role.SYSTEM_ADMIN) @Get('it-cover') cover() { return this.targets.cover(); }
}
