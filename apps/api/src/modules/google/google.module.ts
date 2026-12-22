import { Body, Controller, Get, HttpCode, Injectable, Module, NotFoundException, Param, ParseUUIDPipe, Patch, Post, Req, type BeforeApplicationShutdown, type OnApplicationBootstrap } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { DataSource } from 'typeorm';
import { trackJob } from '../health/job-runs';
import { Roles } from '../auth/policy';
import type { AuthRequest } from '../auth/session';
import { ItModule } from '../it/it.module';
import { Role } from '../users/user.entity';
import { GoogleClient } from './google.client';
import { GoogleActionsService, GoogleCloseDto, GoogleCloseOtherDto, GoogleCloseRequestDto, GoogleCreateDto, GoogleDeleteDto, GoogleDeleteNowDto, GoogleGroupDto } from './google-actions';
import { CompareGroupDto, GoogleChecksService, GoogleSettingsDto, KnownDto, ReadNowDto, UnknownDto } from './google.service';
import { GoogleSources } from './google-sources';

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
  @Roles(Role.IT_SPECIALIST, Role.SYSTEM_ADMIN) @Post('read') @HttpCode(200) read(@Req() req: AuthRequest, @Body() dto: ReadNowDto) { return this.checks.readNow(req.currentUser, dto.connectionId); }
  @Roles(Role.IT_SPECIALIST, Role.SYSTEM_ADMIN) @Post('known') @HttpCode(200) known(@Req() req: AuthRequest, @Body() dto: KnownDto) { return this.checks.markKnown(req.currentUser, dto); }
  @Roles(Role.IT_SPECIALIST, Role.SYSTEM_ADMIN) @Post('known/remove') @HttpCode(200) unknown(@Req() req: AuthRequest, @Body() dto: UnknownDto) { return this.checks.unmarkKnown(req.currentUser, dto); }
  // Section 83 slice 2: Add or Remove on a Dispatch group row of Compared with Google.
  @Roles(Role.IT_SPECIALIST, Role.SYSTEM_ADMIN) @Post('compare/group') @HttpCode(200) compareGroup(@Req() req: AuthRequest, @Body() dto: CompareGroupDto) { return this.checks.compareGroup(req.currentUser, dto); }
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
  // Section 83: Add to or Remove from the Dispatch group, from its checklist step.
  @Roles(Role.IT_SPECIALIST, Role.SYSTEM_ADMIN) @Post('actions/:kind/:id/group') @HttpCode(200)
  group(@Req() req: AuthRequest, @Param('kind') kind: string, @Param('id', ParseUUIDPipe) id: string, @Body() dto: GoogleGroupDto) {
    if (kind !== 'setup' && kind !== 'removal') throw new NotFoundException();
    return this.actions.group(req.currentUser, kind, id, dto);
  }
  @Roles(Role.IT_SPECIALIST, Role.SYSTEM_ADMIN) @Post('actions/removal/:id/close') @HttpCode(200)
  close(@Req() req: AuthRequest, @Param('id', ParseUUIDPipe) id: string, @Body() dto: GoogleCloseDto) { return this.actions.close(req.currentUser, id, dto); }
  // Section 88: Archive or Suspend one of the leaver's emails at another company, by its account's id.
  @Roles(Role.IT_SPECIALIST, Role.SYSTEM_ADMIN) @Post('actions/removal/:id/accounts/:accountId/close') @HttpCode(200)
  closeOther(@Req() req: AuthRequest, @Param('id', ParseUUIDPipe) id: string, @Param('accountId', ParseUUIDPipe) accountId: string, @Body() dto: GoogleCloseOtherDto) { return this.actions.closeOther(req.currentUser, id, accountId, dto); }
  // Section 88 slice 2: Close the email on an account request (Close one account, or a move).
  @Roles(Role.IT_SPECIALIST, Role.SYSTEM_ADMIN) @Post('actions/account/:id/close') @HttpCode(200)
  closeRequest(@Req() req: AuthRequest, @Param('id', ParseUUIDPipe) id: string, @Body() dto: GoogleCloseRequestDto) { return this.actions.closeRequest(req.currentUser, id, dto); }
  // Section 71 part B, slice 2: Delete in Google, with the email typed.
  @Roles(Role.IT_SPECIALIST, Role.SYSTEM_ADMIN) @Post('actions/removal/:id/delete') @HttpCode(200)
  remove(@Req() req: AuthRequest, @Param('id', ParseUUIDPipe) id: string, @Body() dto: GoogleDeleteDto) { return this.actions.remove(req.currentUser, id, dto); }
  // Slice 3: after the Drive transfer, Delete now; Try the transfer again; Check Google now on a transfer.
  @Roles(Role.IT_SPECIALIST, Role.SYSTEM_ADMIN) @Post('actions/removal/:id/delete-now') @HttpCode(200)
  deleteNow(@Req() req: AuthRequest, @Param('id', ParseUUIDPipe) id: string, @Body() dto: GoogleDeleteNowDto) { return this.actions.deleteNow(req.currentUser, id, dto); }
  @Roles(Role.IT_SPECIALIST, Role.SYSTEM_ADMIN) @Post('actions/removal/:id/transfer') @HttpCode(200)
  retryTransfer(@Req() req: AuthRequest, @Param('id', ParseUUIDPipe) id: string) { return this.actions.retryTransfer(req.currentUser, id); }
  @Roles(Role.IT_SPECIALIST, Role.SYSTEM_ADMIN) @Post('actions/removal/:id/transfer-check') @HttpCode(200)
  checkTransfer(@Req() req: AuthRequest, @Param('id', ParseUUIDPipe) id: string) { return this.actions.checkTransferNow(req.currentUser, id); }
  @Roles(Role.IT_SPECIALIST, Role.SYSTEM_ADMIN) @Post('actions/removal/:id/new-password') @HttpCode(200)
  reset(@Req() req: AuthRequest, @Param('id', ParseUUIDPipe) id: string) { return this.actions.reset(req.currentUser, id); }
}

/** Slice 3: Google's Drive transfers checked every 15 minutes from 7 AM to 7 PM Eastern (never in tests, which call it directly). */
@Injectable()
export class GoogleTransfersJob implements OnApplicationBootstrap, BeforeApplicationShutdown {
  private timer: NodeJS.Timeout | null = null;
  constructor(private readonly db: DataSource, private readonly actions: GoogleActionsService, private readonly config: ConfigService) {}
  onApplicationBootstrap() {
    if (this.config.get('NODE_ENV') === 'test') return;
    const tick = () => {
      const hour = Number(new Date().toLocaleString('en-US', { timeZone: 'America/New_York', hour: 'numeric', hour12: false }));
      if (hour < 7 || hour >= 19) return;
      void trackJob(this.db, 'GOOGLE_TRANSFERS', () => this.actions.checkTransfers()).catch(() => undefined);
    };
    this.timer = setInterval(tick, 15 * 60_000); this.timer.unref();
  }
  beforeApplicationShutdown() { if (this.timer) clearInterval(this.timer); }
}

@Module({ imports: [ItModule], controllers: [GoogleController], providers: [GoogleClient, GoogleSources, GoogleChecksService, GoogleActionsService, GoogleTransfersJob], exports: [GoogleClient, GoogleSources, GoogleChecksService] })
export class GoogleModule {}
