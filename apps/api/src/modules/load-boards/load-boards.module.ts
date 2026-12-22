import { Body, Controller, Get, Module, Param, ParseUUIDPipe, Patch, Post, Query, Req } from '@nestjs/common';
import { Roles } from '../auth/policy';
import { AuthRequest } from '../auth/session';
import { Role } from '../users/user.entity';
import { AccountQueryDto, AddSeatDto, ChangeSeatDto, CreateAccountDto, UpdateAccountDto } from './load-boards.dto';
import { LoadBoardsService } from './load-boards.service';
import { UpdatesModule } from '../updates/updates.module';
import { LeadSeatAskDto, RequestSeatDto, SeatDecisionDto, SeatRequestsService, SeatVersionDto, SendSeatDto } from './requests';

// IT and administrators keep the load board accounts and seats; dispatch managers read them (section 33).
const KEEPERS = [Role.SYSTEM_ADMIN, Role.IT_SPECIALIST];
@Controller()
@Roles(...KEEPERS)
class LoadBoardsController {
 constructor(private readonly loadBoards: LoadBoardsService) {}
 @Get('lists/load-board-accounts') @Roles(...KEEPERS, Role.DISPATCHER_MANAGER, Role.GENERAL_MANAGER) accounts(@Req() req: AuthRequest, @Query() query: AccountQueryDto) { return this.loadBoards.accounts(req.currentUser, query.status); }
 @Get('lists/load-board-accounts/:id') @Roles(...KEEPERS, Role.DISPATCHER_MANAGER, Role.GENERAL_MANAGER) account(@Req() req: AuthRequest, @Param('id', ParseUUIDPipe) id: string) { return this.loadBoards.account(id, req.currentUser); }
 @Post('lists/load-board-accounts') createAccount(@Req() req: AuthRequest, @Body() dto: CreateAccountDto) { return this.loadBoards.createAccount(req.currentUser, dto); }
 @Patch('lists/load-board-accounts/:id') updateAccount(@Req() req: AuthRequest, @Param('id', ParseUUIDPipe) id: string, @Body() dto: UpdateAccountDto) { return this.loadBoards.updateAccount(req.currentUser, id, dto); }
 @Get('load-board-seats/people') people() { return this.loadBoards.people(); }
 @Post('load-board-seats') addSeat(@Req() req: AuthRequest, @Body() dto: AddSeatDto) { return this.loadBoards.addSeat(req.currentUser, dto); }
 @Post('load-board-seats/:id') changeSeat(@Req() req: AuthRequest, @Param('id', ParseUUIDPipe) id: string, @Body() dto: ChangeSeatDto) { return this.loadBoards.changeSeat(req.currentUser, id, dto); }
}
// Seat requests (section 48): dispatch managers and administrators ask and decide; IT and administrators do them. Each service method checks the role again.
@Controller('load-board-requests')
@Roles(Role.SYSTEM_ADMIN, Role.DISPATCHER_MANAGER, Role.IT_SPECIALIST, Role.GENERAL_MANAGER)
class SeatRequestsController {
 constructor(private readonly requests: SeatRequestsService) {}
 @Post() request(@Req() req: AuthRequest, @Body() dto: RequestSeatDto) { return this.requests.request(req.currentUser, dto); }
 @Get(':id') detail(@Req() req: AuthRequest, @Param('id', ParseUUIDPipe) id: string) { return this.requests.detail(req.currentUser, id); }
 @Post(':id/send') send(@Req() req: AuthRequest, @Param('id', ParseUUIDPipe) id: string, @Body() dto: SendSeatDto) { return this.requests.send(req.currentUser, id, dto); }
 @Post(':id/decline') decline(@Req() req: AuthRequest, @Param('id', ParseUUIDPipe) id: string, @Body() dto: SeatDecisionDto) { return this.requests.decline(req.currentUser, id, dto); }
 @Post(':id/cancel') cancel(@Req() req: AuthRequest, @Param('id', ParseUUIDPipe) id: string, @Body() dto: SeatVersionDto) { return this.requests.cancel(req.currentUser, id, dto); }
 @Post(':id/done') done(@Req() req: AuthRequest, @Param('id', ParseUUIDPipe) id: string, @Body() dto: SeatVersionDto) { return this.requests.done(req.currentUser, id, dto); }
 @Post(':id/cant') cant(@Req() req: AuthRequest, @Param('id', ParseUUIDPipe) id: string, @Body() dto: SeatDecisionDto) { return this.requests.cant(req.currentUser, id, dto); }
}
// A team lead asks their dispatch manager for a seat for someone in a team they lead.
@Controller('team')
@Roles(Role.TEAM_LEAD)
class TeamSeatsController {
 constructor(private readonly requests: SeatRequestsService) {}
 @Get('load-board-requests') asks(@Req() req: AuthRequest) { return this.requests.leadAsks(req.currentUser); }
 @Get('load-board-accounts') accounts(@Req() req: AuthRequest) { return this.requests.leadAccounts(req.currentUser); }
 @Post('load-board-requests') ask(@Req() req: AuthRequest, @Body() dto: LeadSeatAskDto) { return this.requests.leadAsk(req.currentUser, dto); }
}
@Module({ imports: [UpdatesModule], controllers: [LoadBoardsController, SeatRequestsController, TeamSeatsController], providers: [LoadBoardsService, SeatRequestsService], exports: [LoadBoardsService, SeatRequestsService] })
export class LoadBoardsModule {}
