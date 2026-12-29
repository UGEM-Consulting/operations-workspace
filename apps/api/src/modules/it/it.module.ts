import { Body, Controller, Get, HttpCode, Module, Param, ParseUUIDPipe, Patch, Post, Query, Req } from '@nestjs/common';
import { AccountsRegisterController, AccountsRegisterService } from './accounts-register';
import { ItTargetsController, ItTargetsService } from './targets';
import { HelpController, HelpService } from './help';
import { HelpPossibleController, HelpPossibleService } from './help-possible';
import { Roles } from '../auth/policy';
import { AuthRequest } from '../auth/session';
import { Role } from '../users/user.entity';
import { FollowUpDoneDto, ItContactDto, ItQueueDto, ItTasksDto, RemovalSeatDto,OtherEmailDto, OtherNumberDto, RemovalTaskDto, SetupSeatsDto, TaskUpdateDto } from './it.dto';
import { ItService, NOTICE_ROLES } from './it.service';
import { FollowUpsCatchUp } from './follow-ups';
import { SignInDto, SignInsService } from './sign-ins';
import { UpdatesModule } from '../updates/updates.module';
import { GuideCheckDto, GuideSaveDto, GuideStepDto, ItGuidesService } from './guides';
import { CoDriverController, CoDriverService } from './co-driver';
import { CoDriverReplyController, CoDriverReplyService } from './co-driver-reply';
import { StaffCoDriverController, StaffCoDriverService } from './co-driver-staff';
import { ItClaudeController, ItClaudeService } from './it-claude';
@Controller('it/onboarding')
@Roles(Role.SYSTEM_ADMIN,Role.IT_SPECIALIST)
class ItController {
 constructor(private readonly service:ItService){}
 @Roles(Role.SYSTEM_ADMIN,Role.IT_SPECIALIST,Role.GENERAL_MANAGER) @Get() queue(@Req() req:AuthRequest,@Query() input:ItQueueDto){return this.service.queue(req.currentUser,input);}
 @Roles(Role.SYSTEM_ADMIN,Role.IT_SPECIALIST,Role.GENERAL_MANAGER) @Get(':id') get(@Req() req:AuthRequest,@Param('id',ParseUUIDPipe) id:string){return this.service.get(req.currentUser,id);}
 @Patch(':id/contact') contact(@Req() req:AuthRequest,@Param('id',ParseUUIDPipe) id:string,@Body() input:ItContactDto){return this.service.contact(req.currentUser,id,input);}
 // Section 48: the load board seats IT set them up on, from Approved business software.
 @Post(':id/seats') seats(@Req() req:AuthRequest,@Param('id',ParseUUIDPipe) id:string,@Body() input:SetupSeatsDto){return this.service.setupSeats(req.currentUser,id,input);}
 @Patch(':id/tasks/:key') task(@Req() req:AuthRequest,@Param('id',ParseUUIDPipe) id:string,@Param('key') key:string,@Body() input:TaskUpdateDto){return this.service.task(req.currentUser,id,key,input);}
}
@Controller('it/tasks')
@Roles(Role.SYSTEM_ADMIN,Role.IT_SPECIALIST)
class ItTasksController {
 constructor(private readonly service:ItService){}
 @Roles(Role.SYSTEM_ADMIN,Role.IT_SPECIALIST,Role.GENERAL_MANAGER) @Get() list(@Req() req:AuthRequest,@Query() input:ItTasksDto){return this.service.tasks(req.currentUser,input);}
 // Section 67: what needs IT now, for the home page (IT and administrators).
 @Get('needs-you') needsYou(@Req() req:AuthRequest){return this.service.needsYou(req.currentUser);}
}
@Controller('it/removals')
@Roles(Role.SYSTEM_ADMIN,Role.IT_SPECIALIST)
class ItRemovalController {
 constructor(private readonly service:ItService){}
 @Roles(Role.SYSTEM_ADMIN,Role.IT_SPECIALIST,Role.GENERAL_MANAGER) @Get(':id') get(@Req() req:AuthRequest,@Param('id',ParseUUIDPipe) id:string){return this.service.getRemoval(req.currentUser,id);}
 @Patch(':id/tasks/:key') task(@Req() req:AuthRequest,@Param('id',ParseUUIDPipe) id:string,@Param('key') key:string,@Body() input:RemovalTaskDto){return this.service.removalTask(req.currentUser,id,key,input);}
 // Section 71 part B: a follow-up after the removal ticked (IT and administrators).
 // Section 84: one load board seat recorded as ended in DAT or Truckstop (IT and administrators).
 @Post(':id/seats/:seatId') @HttpCode(200) recordSeat(@Req() req:AuthRequest,@Param('id',ParseUUIDPipe) id:string,@Param('seatId',ParseUUIDPipe) seatId:string,@Body() input:RemovalSeatDto){return this.service.recordRemovalSeat(req.currentUser,id,seatId,input.version);}
 // Section 88: what IT did by hand with one email at another company (IT and administrators).
 @Patch(':id/accounts/:accountId') recordEmail(@Req() req:AuthRequest,@Param('id',ParseUUIDPipe) id:string,@Param('accountId',ParseUUIDPipe) accountId:string,@Body() input:OtherEmailDto){return this.service.recordOtherEmail(req.currentUser,id,accountId,input);}
 // Section 95: what IT turned off for one number at another company (IT and administrators).
 @Patch(':id/numbers/:accountId') recordNumber(@Req() req:AuthRequest,@Param('id',ParseUUIDPipe) id:string,@Param('accountId',ParseUUIDPipe) accountId:string,@Body() input:OtherNumberDto){return this.service.recordOtherNumber(req.currentUser,id,accountId,input);}
 @Post(':id/follow-ups/:followUpId/done') @HttpCode(200) followUpDone(@Req() req:AuthRequest,@Param('id',ParseUUIDPipe) id:string,@Param('followUpId',ParseUUIDPipe) followUpId:string,@Body() input:FollowUpDoneDto){return this.service.removalFollowUpDone(req.currentUser,id,followUpId,input.version);}
}
// Leave (section 35): suspending accounts while someone is away, and restoring them when they're back.
@Controller('it/leave')
@Roles(Role.SYSTEM_ADMIN,Role.IT_SPECIALIST)
class ItLeaveController {
 constructor(private readonly service:ItService){}
 @Roles(Role.SYSTEM_ADMIN,Role.IT_SPECIALIST,Role.GENERAL_MANAGER) @Get(':id') get(@Req() req:AuthRequest,@Param('id',ParseUUIDPipe) id:string){return this.service.getLeave(req.currentUser,id);}
 @Patch(':id/tasks/:key') task(@Req() req:AuthRequest,@Param('id',ParseUUIDPipe) id:string,@Param('key') key:string,@Body() input:TaskUpdateDto){return this.service.leaveTask(req.currentUser,id,key,input);}
}
// Section 68 part 3 (built as section 76 slice 1): IT guides. The GM reads them; IT and administrators write, check and draft.
@Controller('it/guides')
@Roles(Role.SYSTEM_ADMIN,Role.IT_SPECIALIST)
class ItGuidesController {
 constructor(private readonly guides:ItGuidesService){}
 @Roles(Role.SYSTEM_ADMIN,Role.IT_SPECIALIST,Role.GENERAL_MANAGER) @Get() list(@Req() req:AuthRequest){return this.guides.list(req.currentUser);}
 @Patch() save(@Req() req:AuthRequest,@Body() input:GuideSaveDto){return this.guides.save(req.currentUser,input);}
 @Post('check') @HttpCode(200) check(@Req() req:AuthRequest,@Body() input:GuideCheckDto){return this.guides.check(req.currentUser,input);}
 @Post('draft') @HttpCode(200) draft(@Req() req:AuthRequest,@Body() input:GuideStepDto){return this.guides.draft(req.currentUser,input);}
}
// A team lead's sign-in: IT or an administrator creates it with the company email, turns it back on or turns it off.
@Controller('it/sign-ins')
@Roles(Role.SYSTEM_ADMIN,Role.IT_SPECIALIST)
class ItSignInsController {
 constructor(private readonly service:SignInsService){}
 @Post(':id') complete(@Req() req:AuthRequest,@Param('id',ParseUUIDPipe) id:string,@Body() input:SignInDto){return this.service.complete(req.currentUser,id,input);}
}
@Controller('notifications')
@Roles(...NOTICE_ROLES)
class NotificationController {
 constructor(private readonly service:ItService){}
 @Get() list(@Req() req:AuthRequest){return this.service.notifications(req.currentUser);}
 @Post('read-all') @HttpCode(200) readAll(@Req() req:AuthRequest){return this.service.readAllNotifications(req.currentUser);}
 @Post(':id/read') read(@Req() req:AuthRequest,@Param('id',ParseUUIDPipe) id:string){return this.service.readNotification(req.currentUser,id);}
}
@Module({imports:[UpdatesModule],controllers:[ItController,ItGuidesController,CoDriverController,CoDriverReplyController,StaffCoDriverController,ItClaudeController,ItTasksController,AccountsRegisterController,ItTargetsController,HelpController,HelpPossibleController,ItRemovalController,ItLeaveController,ItSignInsController,NotificationController],providers:[ItService,ItGuidesService,CoDriverService,CoDriverReplyService,StaffCoDriverService,ItClaudeService,SignInsService,AccountsRegisterService,ItTargetsService,HelpService,HelpPossibleService,FollowUpsCatchUp],exports:[ItService,AccountsRegisterService]})
export class ItModule {}
