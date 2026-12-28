import { Body, Controller, Get, HttpCode, Module, Param, ParseUUIDPipe, Patch, Post, Query, Req } from '@nestjs/common';
import { Roles } from '../auth/policy';
import type { AuthRequest } from '../auth/session';
import { LOAD_RECOVERY_ROLES } from '../users/user.entity';
import { ClearNoteDto, LoadRecoveryCheckDto, LoadRecoveryListQuery, LoadRecoveryNoteDto, LoadRecoveryVersionDto, NewLoadRecoveryDto, NotNeededDto, UpdateLoadRecoveryDto } from './load-recovery.dto';
import { LoadRecoveryService } from './load-recovery.service';

/** Load recovery (section 98): recovery managers, the GM and everyday administrators; the service refuses the emergency administrator. */
@Controller('load-recoveries')
@Roles(...LOAD_RECOVERY_ROLES)
class LoadRecoveryController {
 constructor(private readonly recoveries: LoadRecoveryService) {}
 @Get() list(@Req() req: AuthRequest, @Query() query: LoadRecoveryListQuery) { return this.recoveries.list(req.currentUser, query); }
 @Get('options') options(@Req() req: AuthRequest) { return this.recoveries.options(req.currentUser); }
 // A POST that changes nothing: a driver's name and phone never go in an address.
 @Post('check') @HttpCode(200) check(@Req() req: AuthRequest, @Body() dto: LoadRecoveryCheckDto) { return this.recoveries.check(req.currentUser, dto); }
 @Post() start(@Req() req: AuthRequest, @Body() dto: NewLoadRecoveryDto) { return this.recoveries.start(req.currentUser, dto); }
 @Get(':id') detail(@Req() req: AuthRequest, @Param('id', ParseUUIDPipe) id: string) { return this.recoveries.detail(req.currentUser, id); }
 @Patch(':id') update(@Req() req: AuthRequest, @Param('id', ParseUUIDPipe) id: string, @Body() dto: UpdateLoadRecoveryDto) { return this.recoveries.update(req.currentUser, id, dto); }
 @Post(':id/start') @HttpCode(200) begin(@Req() req: AuthRequest, @Param('id', ParseUUIDPipe) id: string, @Body() dto: LoadRecoveryVersionDto) { return this.recoveries.begin(req.currentUser, id, dto.version); }
 @Post(':id/manager') @HttpCode(200) become(@Req() req: AuthRequest, @Param('id', ParseUUIDPipe) id: string, @Body() dto: LoadRecoveryVersionDto) { return this.recoveries.become(req.currentUser, id, dto.version); }
 @Post(':id/not-needed') @HttpCode(200) notNeeded(@Req() req: AuthRequest, @Param('id', ParseUUIDPipe) id: string, @Body() dto: NotNeededDto) { return this.recoveries.notNeeded(req.currentUser, id, dto); }
 @Post(':id/notes') @HttpCode(200) note(@Req() req: AuthRequest, @Param('id', ParseUUIDPipe) id: string, @Body() dto: LoadRecoveryNoteDto) { return this.recoveries.note(req.currentUser, id, dto); }
 @Post(':id/notes/clear') @HttpCode(200) clearNote(@Req() req: AuthRequest, @Param('id', ParseUUIDPipe) id: string, @Body() dto: ClearNoteDto) { return this.recoveries.clearNote(req.currentUser, id, dto); }
}
@Module({ controllers: [LoadRecoveryController], providers: [LoadRecoveryService] })
export class LoadRecoveryModule {}
