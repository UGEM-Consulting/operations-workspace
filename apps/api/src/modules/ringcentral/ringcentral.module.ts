import { Body, Controller, Get, HttpCode, Module, Patch, Post, Req } from '@nestjs/common';
import { Roles } from '../auth/policy';
import type { AuthRequest } from '../auth/session';
import { Role } from '../users/user.entity';
import { RingCentralClient } from './ringcentral.client';
import { RcSettingsDto, RingCentralService } from './ringcentral.service';

/**
 * Section 85: RingCentral, read-only checks (option A, approved Dec 21, 2026). Slice 1 is the connection: Settings ›
 * RingCentral, administrators only. Its routes sit under ringcentral/, never settings/ or staff/; the emergency
 * administrator may send only the settings ones (auth.guard's EMERGENCY_WRITES), as the rules sheet's table says.
 */
@Controller('ringcentral')
export class RingCentralController {
  constructor(private readonly service: RingCentralService) {}
  @Roles(Role.SYSTEM_ADMIN) @Get('settings') settings(@Req() req: AuthRequest) { return this.service.settings(req.currentUser); }
  @Roles(Role.SYSTEM_ADMIN) @Patch('settings') update(@Req() req: AuthRequest, @Body() dto: RcSettingsDto) { return this.service.update(req.currentUser, dto); }
  @Roles(Role.SYSTEM_ADMIN) @Post('settings/test') @HttpCode(200) test(@Req() req: AuthRequest) { return this.service.test(req.currentUser); }
}

@Module({ controllers: [RingCentralController], providers: [RingCentralClient, RingCentralService], exports: [RingCentralClient, RingCentralService] })
export class RingCentralModule {}
