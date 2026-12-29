import { Body, Controller, Get, HttpCode, Module, Param, ParseUUIDPipe, Post, Req } from '@nestjs/common';
import { Roles } from '../auth/policy';
import type { AuthRequest } from '../auth/session';
import { ItModule } from '../it/it.module';
import { Role } from '../users/user.entity';
import { RingCentralClient } from './ringcentral.client';
import { RcKnownDto, RcReadDto, RcUnknownDto, RingCentralCompareService } from './ringcentral-compare';
import { RingCentralAccounts } from './ringcentral-accounts';
import { RingCentralReadService } from './ringcentral-read';

/**
 * Sections 85 and 89: RingCentral, read-only checks of each connected MC's own account: what the last read says on IT's
 * checklists (IT, administrators and the GM), Compared with RingCentral, Read now and Mark as known (IT and administrators).
 * The connections themselves are ringcentral-connections.ts. Its routes sit under ringcentral/, never settings/ or staff/.
 */
@Controller('ringcentral')
export class RingCentralController {
  constructor(private readonly checks: RingCentralReadService, private readonly compared: RingCentralCompareService) {}
  @Roles(Role.IT_SPECIALIST, Role.SYSTEM_ADMIN) @Get('compare') compare(@Req() req: AuthRequest) { return this.compared.compare(req.currentUser); }
  @Roles(Role.IT_SPECIALIST, Role.SYSTEM_ADMIN) @Get('status') status(@Req() req: AuthRequest) { return this.compared.status(req.currentUser); }
  @Roles(Role.IT_SPECIALIST, Role.SYSTEM_ADMIN) @Post('read') @HttpCode(200) read(@Req() req: AuthRequest, @Body() dto: RcReadDto) { return this.compared.readNow(req.currentUser, dto.account); }
  @Roles(Role.IT_SPECIALIST, Role.SYSTEM_ADMIN) @Post('known') @HttpCode(200) known(@Req() req: AuthRequest, @Body() dto: RcKnownDto) { return this.compared.markKnown(req.currentUser, dto); }
  @Roles(Role.IT_SPECIALIST, Role.SYSTEM_ADMIN) @Post('known/remove') @HttpCode(200) unknown(@Req() req: AuthRequest, @Body() dto: RcUnknownDto) { return this.compared.unmarkKnown(req.currentUser, dto); }
  @Roles(Role.IT_SPECIALIST, Role.SYSTEM_ADMIN, Role.GENERAL_MANAGER) @Get('checks/:kind/:id')
  checklist(@Req() req: AuthRequest, @Param('kind') kind: string, @Param('id', ParseUUIDPipe) id: string) { return this.checks.forChecklist(req.currentUser, kind, id); }
  /** Check now on a checklist: that person read again, whatever the age of the last read (60 per person per 15 minutes). */
  @Roles(Role.IT_SPECIALIST, Role.SYSTEM_ADMIN) @Post('checks/:kind/:id') @HttpCode(200)
  recheck(@Req() req: AuthRequest, @Param('kind') kind: string, @Param('id', ParseUUIDPipe) id: string) { return this.checks.forChecklist(req.currentUser, kind, id, true); }
}

@Module({ imports: [ItModule], controllers: [RingCentralController], providers: [RingCentralClient, RingCentralAccounts, RingCentralReadService, RingCentralCompareService], exports: [RingCentralClient, RingCentralAccounts, RingCentralReadService, RingCentralCompareService] })
export class RingCentralModule {}
