import { Body, Controller, Get, HttpCode, Module, Param, ParseUUIDPipe, Patch, Post, Req } from '@nestjs/common';
import { Roles } from '../auth/policy';
import type { AuthRequest } from '../auth/session';
import { ItModule } from '../it/it.module';
import { Role } from '../users/user.entity';
import { GoogleClient } from './google.client';
import { GoogleActionsService, GoogleCloseDto, GoogleCreateDto, GoogleDeleteDto } from './google-actions';
import { GoogleChecksService, GoogleSettingsDto, KnownDto, UnknownDto } from './google.service';

/**
 * Section 71 part 2: Google Workspace read-only checks. Settings are administrators' (the service answers 404 to others);
 * Compared with Google and Read Google now are IT's and administrators'; checklist lines also show to the GM, who reads
 * IT's checklists. Only part 3's actions (IT and administrators, a button and a confirmation each) change Google.
 */
@Controller('google')
export class GoogleController {
  constructor(private readonly checks: GoogleChecksService, private readonly actions: GoogleActionsService) {}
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
  // Section 71 part 3: one-click actions (the service checks the role, the switch, the checklist and the limit).
  @Roles(Role.IT_SPECIALIST, Role.SYSTEM_ADMIN) @Post('actions/setup/:id/create') @HttpCode(200)
  create(@Req() req: AuthRequest, @Param('id', ParseUUIDPipe) id: string, @Body() dto: GoogleCreateDto) { return this.actions.create(req.currentUser, id, dto); }
  @Roles(Role.IT_SPECIALIST, Role.SYSTEM_ADMIN) @Post('actions/setup/:id/restore') @HttpCode(200)
  restore(@Req() req: AuthRequest, @Param('id', ParseUUIDPipe) id: string) { return this.actions.restore(req.currentUser, id); }
  @Roles(Role.IT_SPECIALIST, Role.SYSTEM_ADMIN) @Post('actions/removal/:id/close') @HttpCode(200)
  close(@Req() req: AuthRequest, @Param('id', ParseUUIDPipe) id: string, @Body() dto: GoogleCloseDto) { return this.actions.close(req.currentUser, id, dto); }
  // Section 71 part B, slice 2: Delete in Google, with the email typed.
  @Roles(Role.IT_SPECIALIST, Role.SYSTEM_ADMIN) @Post('actions/removal/:id/delete') @HttpCode(200)
  remove(@Req() req: AuthRequest, @Param('id', ParseUUIDPipe) id: string, @Body() dto: GoogleDeleteDto) { return this.actions.remove(req.currentUser, id, dto); }
  @Roles(Role.IT_SPECIALIST, Role.SYSTEM_ADMIN) @Post('actions/removal/:id/new-password') @HttpCode(200)
  reset(@Req() req: AuthRequest, @Param('id', ParseUUIDPipe) id: string) { return this.actions.reset(req.currentUser, id); }
}

@Module({ imports: [ItModule], controllers: [GoogleController], providers: [GoogleClient, GoogleChecksService, GoogleActionsService] })
export class GoogleModule {}
