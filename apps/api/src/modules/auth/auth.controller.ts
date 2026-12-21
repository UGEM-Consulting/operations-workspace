import { Body, Controller, Get, HttpCode, Param, Post, Req, Res } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { Response } from 'express';
import { AuthService } from './auth.service';
import { ChangePasswordDto, LoginDto } from './auth.dto';
import { AuthRequest, cookieName } from './session';
import { AllowPendingPasswordChange, Public, Roles, STAFF, accessFor, requirePage } from './policy';
import { publicUser, Role, UserStatus } from '../users/user.entity';
import { claimsCoDriverState, coDriverState, staffCoDriverShown } from '../updates/claude';
import { viewGrants } from '../users/view-access';
import { DataSource } from 'typeorm';
@Controller()
export class AuthController {
  constructor(private readonly auth: AuthService, private readonly config: ConfigService, private readonly db: DataSource) {}
  @Public() @Post('auth/login') @HttpCode(200)
  login(@Body() input: LoginDto, @Req() req: AuthRequest) { return this.auth.login(input, req); }
  // Own password: from a full session (Account security) or the forced change after an administrator-set password.
  // The service re-reads which of the two this session is.
  @Roles(...STAFF) @AllowPendingPasswordChange() @Post('auth/password') @HttpCode(200)
  changePassword(@Body() input: ChangePasswordDto, @Req() req: AuthRequest) { return this.auth.changePassword(input, req); }
  @Roles(...STAFF) @Get('auth/me')
  async me(@Req() req: AuthRequest) {
    const user = req.currentUser;
    // Section 76: the Co-driver button shows for IT and everyday administrators while an administrator has it on.
    const coDriver = user.status === UserStatus.ACTIVE && !user.emergency && (user.role === Role.IT_SPECIALIST || user.role === Role.SYSTEM_ADMIN) && (await coDriverState(this.db)).on;
    // Section 80: Co-driver for claims, for the claims manager and everyday administrators while it is on (never the GM for now).
    const claimsCoDriver = user.status === UserStatus.ACTIVE && !user.emergency && (user.role === Role.INSURANCE_CLAIMS_MANAGER || user.role === Role.SYSTEM_ADMIN) && (await claimsCoDriverState(this.db)).on;
    // Section 81 slice 6: Co-driver for staff, for staff roles while it is on with at least 5 checked staff guides (never with another Co-driver).
    const staffCoDriver = await staffCoDriverShown(this.db, user);
    return { user: publicUser(user), ...accessFor(user, await viewGrants(this.db, user)), coDriver, claimsCoDriver, staffCoDriver };
  }
  // Public to the session guard so an expired or disabled session can still be cleared. BFF and CSRF remain required.
  @Public() @Post('auth/logout') @HttpCode(204)
  async logout(@Req() req: AuthRequest, @Res({ passthrough: true }) res: Response) {
    await new Promise<void>((resolve, reject) => req.session.destroy(error => error ? reject(error) : resolve()));
    res.clearCookie(cookieName(this.config.get('NODE_ENV') === 'production'), { path: '/', httpOnly: true, sameSite: 'lax', secure: this.config.get('NODE_ENV') === 'production' });
  }
  @Roles(...STAFF) @Get('access/:page')
  async access(@Req() req: AuthRequest, @Param('page') page: string) { requirePage(req.currentUser, page, await viewGrants(this.db, req.currentUser)); return { allowed: true }; }
}
