import { Body, ConflictException, Controller, Get, Injectable, Patch, Req } from '@nestjs/common';
import { IsInt, Max, Min } from 'class-validator';
import { DataSource } from 'typeorm';
import { Roles } from '../auth/policy';
import type { AuthRequest } from '../auth/session';
import { GM_ESCALATION_SQL, IT_ALERT_RECIPIENTS_SQL, Role } from '../users/user.entity';

/** Section 67 part 2: IT's due-date targets in business days (it_targets, one row); due.ts holds the defaults. */
export class ItTargetsDto {
  @IsInt() @Min(1) version!: number;
  @IsInt() @Min(1) @Max(15) setupDays!: number;
  @IsInt() @Min(1) @Max(15) accountDays!: number;
  @IsInt() @Min(1) @Max(15) signInDays!: number;
  @IsInt() @Min(1) @Max(15) seatDays!: number;
}
/** The SQL for one target, read where due days are worked out, so a change applies to every list at once. */
export const targetSql = (column: 'setupDays' | 'accountDays' | 'signInDays' | 'seatDays') => `(SELECT t."${column}" FROM it_targets t WHERE t.id = 1)`;

@Injectable()
export class ItTargetsService {
  constructor(private readonly db: DataSource) {}
  async targets() {
    const [row] = await this.db.query(`SELECT t."setupDays", t."accountDays", t."signInDays", t."seatDays", t.version, t."updatedAt", u."firstName" || ' ' || u."lastName" AS "updatedBy"
      FROM it_targets t LEFT JOIN users u ON u.id = t."updatedBy" WHERE t.id = 1`);
    return row;
  }
  async update(user: { id: string }, dto: ItTargetsDto) {
    const [row] = await this.db.query(`UPDATE it_targets SET "setupDays" = $2, "accountDays" = $3, "signInDays" = $4, "seatDays" = $5, version = version + 1, "updatedBy" = $6, "updatedAt" = now()
      WHERE id = 1 AND version = $1 RETURNING version`, [dto.version, dto.setupDays, dto.accountDays, dto.signInDays, dto.seatDays, user.id]);
    if (!row) throw new ConflictException('Someone changed the IT targets meanwhile. Reload and try again.');
    return this.targets();
  }
  /**
   * Cover when IT is away (section 67): who gets IT's alerts now (IT people), who gets the daily overdue count (GMs), and the
   * emergency administrator's last sign-in. Names and roles only.
   */
  async cover() {
    const people = (sql: string) => this.db.query(`SELECT u.id, u."firstName" || ' ' || u."lastName" AS name, u.role, EXISTS(SELECT 1 FROM staff_telegram_links l WHERE l."userId" = u.id) AS telegram
      FROM users u WHERE ${sql} ORDER BY lower(u."firstName"), lower(u."lastName")`);
    const [itPeople, gms, emergency, [{ specialists }]] = await Promise.all([people(IT_ALERT_RECIPIENTS_SQL), people(GM_ESCALATION_SQL),
      this.db.query(`SELECT u.id, u."firstName" || ' ' || u."lastName" AS name, u.status, u."lastLoginAt" FROM users u WHERE u.emergency ORDER BY u."createdAt"`),
      this.db.query(`SELECT count(*)::integer AS specialists FROM users WHERE role = 'IT_SPECIALIST' AND status = 'ACTIVE'`)]);
    return { itPeople, itSpecialists: specialists, gms, emergency };
  }
}

@Controller('settings')
export class ItTargetsController {
  constructor(private readonly targets: ItTargetsService) {}
  @Roles(Role.SYSTEM_ADMIN, Role.IT_SPECIALIST, Role.GENERAL_MANAGER) @Get('it-targets') get() { return this.targets.targets(); }
  @Roles(Role.SYSTEM_ADMIN) @Patch('it-targets') update(@Req() req: AuthRequest, @Body() dto: ItTargetsDto) { return this.targets.update(req.currentUser, dto); }
  @Roles(Role.SYSTEM_ADMIN) @Get('it-cover') cover() { return this.targets.cover(); }
}
