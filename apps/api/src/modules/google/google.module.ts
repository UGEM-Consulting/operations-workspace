import { Body, Controller, Get, HttpCode, Module, Param, ParseUUIDPipe, Patch, Post, Req } from '@nestjs/common';
import { Roles } from '../auth/policy';
import type { AuthRequest } from '../auth/session';
import { ItModule } from '../it/it.module';
import { Role } from '../users/user.entity';
import { GoogleClient } from './google.client';
import { GoogleChecksService, GoogleSettingsDto, KnownDto, UnknownDto } from './google.service';

/**
 * Section 71 part 2: Google Workspace read-only checks. Settings are administrators' (the service answers 404 to others);
 * Compared with Google and Read Google now are IT's and administrators'; checklist lines also show to the GM, who reads
 * IT's checklists. Nothing here changes Google.
 */
@Controller('google')
export class GoogleController {
  constructor(private readonly checks: GoogleChecksService) {}
  @Roles(Role.SYSTEM_ADMIN) @Get('settings') settings(@Req() req: AuthRequest) { return this.checks.settings(req.currentUser); }
  @Roles(Role.SYSTEM_ADMIN) @Patch('settings') update(@Req() req: AuthRequest, @Body() dto: GoogleSettingsDto) { return this.checks.update(req.currentUser, dto); }
  @Roles(Role.SYSTEM_ADMIN) @Post('settings/test') @HttpCode(200) test(@Req() req: AuthRequest) { return this.checks.test(req.currentUser); }
  @Roles(Role.SYSTEM_ADMIN) @Get('staff') staff(@Req() req: AuthRequest) { return this.checks.staffFlags(req.currentUser); }
  @Roles(Role.IT_SPECIALIST, Role.SYSTEM_ADMIN) @Get('compare') compare(@Req() req: AuthRequest) { return this.checks.compare(req.currentUser); }
  @Roles(Role.IT_SPECIALIST, Role.SYSTEM_ADMIN) @Post('read') @HttpCode(200) read(@Req() req: AuthRequest) { return this.checks.readNow(req.currentUser); }
  @Roles(Role.IT_SPECIALIST, Role.SYSTEM_ADMIN) @Post('known') @HttpCode(200) known(@Req() req: AuthRequest, @Body() dto: KnownDto) { return this.checks.markKnown(req.currentUser, dto); }
  @Roles(Role.IT_SPECIALIST, Role.SYSTEM_ADMIN) @Post('known/remove') @HttpCode(200) unknown(@Req() req: AuthRequest, @Body() dto: UnknownDto) { return this.checks.unmarkKnown(req.currentUser, dto); }
  @Roles(Role.IT_SPECIALIST, Role.SYSTEM_ADMIN, Role.GENERAL_MANAGER) @Get('checks/:kind/:id')
  checklist(@Req() req: AuthRequest, @Param('kind') kind: string, @Param('id', ParseUUIDPipe) id: string) { return this.checks.forChecklist(req.currentUser, kind, id); }
  /** Check Google now on a checklist: that person read again, whatever the age of the last read (rate-limited per person). */
  @Roles(Role.IT_SPECIALIST, Role.SYSTEM_ADMIN) @Post('checks/:kind/:id') @HttpCode(200)
  recheck(@Req() req: AuthRequest, @Param('kind') kind: string, @Param('id', ParseUUIDPipe) id: string) { return this.checks.forChecklist(req.currentUser, kind, id, true); }
}

@Module({ imports: [ItModule], controllers: [GoogleController], providers: [GoogleClient, GoogleChecksService] })
export class GoogleModule {}
