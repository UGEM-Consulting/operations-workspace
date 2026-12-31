import { applyDecorators, Body, Controller, Get, Header, HttpCode, Module, Param, ParseUUIDPipe, Patch, Post, Query, Req, StreamableFile } from '@nestjs/common';
import { OrRunsLoadRecoveries, Roles } from '../auth/policy';
import type { AuthRequest } from '../auth/session';
import type { FileResult } from '../documents/documents.service';
import { StorageModule } from '../storage/storage.module';
import { UpdatesModule } from '../updates/updates.module';
import { LOAD_RECOVERY_READERS, LOAD_RECOVERY_ROLES } from '../users/user.entity';
import { LoadRecoveryAmountsService } from './amounts.service';
import { LoadRecoveryApprovalsService } from './approvals.service';
import { LoadRecoveryDriversService } from './drivers.service';
import { LoadRecoveryEstimatesService } from './estimates.service';
import { MapClient } from './map.client';
import { AmountsDto, ApproveDto, AskedDriverDto, BrokerDto, CalculateDto, CarrierDto, ChangeDriverDto, ClearNameDto, ClearNoteDto, ClearReceiptDto, ContinueDto, DeliveredDto, DidNotGoDto, EstimateDto, GiveLoadDto, LoadRecoveryCheckDto, LoadRecoveryListQuery, LoadRecoveryNoteDto, LoadRecoveryVersionDto, NewLoadRecoveryDto, NotDeliveredDto, NotNeededDto, PriceMilesDto, PutBackDto, ReceiptDto, ReopenDto, ReportLoadDto, StoppedAgainDto, StoppedDto, ToldDto, UpdateLoadRecoveryDto } from './load-recovery.dto';
import { LoadRecoveryService } from './load-recovery.service';
import { isReader, LoadRecoveryReadersService } from './readers.service';
import { LoadRecoveryReceiptsService } from './receipts.service';
import { LoadRecoveryStopsService } from './stops.service';

const FileResponse = () => applyDecorators(Header('Cache-Control', 'no-store, private'), Header('X-Content-Type-Options', 'nosniff'));
const send = (file: FileResult, download = false) => new StreamableFile(file.body, { type: file.type, length: file.body.length, disposition: (download ? 'attachment' : 'inline') + '; filename="' + file.filename + '"' });
const EVERYONE = [...LOAD_RECOVERY_ROLES, ...LOAD_RECOVERY_READERS];
/**
 * Load recovery (section 98): recovery managers, the GM and everyday administrators, and whoever can also run load recoveries (section 102: the
 * marker, not a wider list of roles); the service refuses the emergency administrator.
 * Dispatch, team leads and Safety reach only the routes marked for everyone, and those answer them from readers.service.ts.
 */
@Controller('load-recoveries')
@Roles(...LOAD_RECOVERY_ROLES)
@OrRunsLoadRecoveries()
class LoadRecoveryController {
 constructor(private readonly recoveries: LoadRecoveryService, private readonly drivers: LoadRecoveryDriversService, private readonly stops: LoadRecoveryStopsService, private readonly amounts: LoadRecoveryAmountsService, private readonly approvals: LoadRecoveryApprovalsService, private readonly estimates: LoadRecoveryEstimatesService, private readonly receipts: LoadRecoveryReceiptsService, private readonly readers: LoadRecoveryReadersService) {}
 private for(req: AuthRequest) { return isReader(req.currentUser) ? this.readers : this.recoveries; }
 @Get() @Roles(...EVERYONE) list(@Req() req: AuthRequest, @Query() query: LoadRecoveryListQuery) { return this.for(req).list(req.currentUser, query); }
 @Get('options') @Roles(...EVERYONE) options(@Req() req: AuthRequest) { return this.for(req).options(req.currentUser); }
 // A POST that changes nothing: a driver's name and phone never go in an address.
 @Post('check') @HttpCode(200) @Roles(...EVERYONE) check(@Req() req: AuthRequest, @Body() dto: LoadRecoveryCheckDto) { return this.for(req).check(req.currentUser, dto); }
 // Slice 4: a stopped load reported by Dispatch, a team lead or Safety; whoever works on recoveries starts one instead.
 @Post('report') @Roles(...LOAD_RECOVERY_READERS) report(@Req() req: AuthRequest, @Body() dto: ReportLoadDto) { return this.readers.report(req.currentUser, dto); }
 @Post() start(@Req() req: AuthRequest, @Body() dto: NewLoadRecoveryDto) { return this.recoveries.start(req.currentUser, dto); }
 @Get(':id') @Roles(...EVERYONE) detail(@Req() req: AuthRequest, @Param('id', ParseUUIDPipe) id: string) { return this.for(req).detail(req.currentUser, id); }
 @Patch(':id') update(@Req() req: AuthRequest, @Param('id', ParseUUIDPipe) id: string, @Body() dto: UpdateLoadRecoveryDto) { return this.recoveries.update(req.currentUser, id, dto); }
 @Post(':id/start') @HttpCode(200) begin(@Req() req: AuthRequest, @Param('id', ParseUUIDPipe) id: string, @Body() dto: LoadRecoveryVersionDto) { return this.recoveries.begin(req.currentUser, id, dto.version); }
 @Post(':id/manager') @HttpCode(200) become(@Req() req: AuthRequest, @Param('id', ParseUUIDPipe) id: string, @Body() dto: LoadRecoveryVersionDto) { return this.recoveries.become(req.currentUser, id, dto.version); }
 @Post(':id/not-needed') @HttpCode(200) notNeeded(@Req() req: AuthRequest, @Param('id', ParseUUIDPipe) id: string, @Body() dto: NotNeededDto) { return this.recoveries.notNeeded(req.currentUser, id, dto); }
 @Post(':id/notes') @HttpCode(200) @Roles(...EVERYONE) note(@Req() req: AuthRequest, @Param('id', ParseUUIDPipe) id: string, @Body() dto: LoadRecoveryNoteDto) { return this.for(req).note(req.currentUser, id, dto); }
 @Post(':id/notes/clear') @HttpCode(200) clearNote(@Req() req: AuthRequest, @Param('id', ParseUUIDPipe) id: string, @Body() dto: ClearNoteDto) { return this.recoveries.clearNote(req.currentUser, id, dto); }
 // Slice 2a: finding another driver. The calculation is a POST that changes nothing, asked while someone types.
 @Post(':id/calculate') @HttpCode(200) calculate(@Req() req: AuthRequest, @Param('id', ParseUUIDPipe) id: string, @Body() dto: CalculateDto) { return this.drivers.calculate(req.currentUser, id, dto); }
 @Patch(':id/price-miles') priceMiles(@Req() req: AuthRequest, @Param('id', ParseUUIDPipe) id: string, @Body() dto: PriceMilesDto) { return this.drivers.priceMiles(req.currentUser, id, dto); }
 @Post(':id/drivers') @HttpCode(200) ask(@Req() req: AuthRequest, @Param('id', ParseUUIDPipe) id: string, @Body() dto: AskedDriverDto) { return this.drivers.ask(req.currentUser, id, dto); }
 @Patch(':id/drivers/:driverId') changeAsked(@Req() req: AuthRequest, @Param('id', ParseUUIDPipe) id: string, @Param('driverId', ParseUUIDPipe) driverId: string, @Body() dto: AskedDriverDto) { return this.drivers.changeAsked(req.currentUser, id, driverId, dto); }
 @Post(':id/drivers/:driverId/remove') @HttpCode(200) removeAsked(@Req() req: AuthRequest, @Param('id', ParseUUIDPipe) id: string, @Param('driverId', ParseUUIDPipe) driverId: string, @Body() dto: LoadRecoveryVersionDto) { return this.drivers.removeAsked(req.currentUser, id, driverId, dto.version); }
 @Post(':id/drivers/:driverId/give') @HttpCode(200) give(@Req() req: AuthRequest, @Param('id', ParseUUIDPipe) id: string, @Param('driverId', ParseUUIDPipe) driverId: string, @Body() dto: GiveLoadDto) { return this.drivers.give(req.currentUser, id, driverId, dto); }
 @Patch(':id/drivers/:driverId/given') change(@Req() req: AuthRequest, @Param('id', ParseUUIDPipe) id: string, @Param('driverId', ParseUUIDPipe) driverId: string, @Body() dto: ChangeDriverDto) { return this.drivers.change(req.currentUser, id, driverId, dto); }
 @Post(':id/delivered') @HttpCode(200) delivered(@Req() req: AuthRequest, @Param('id', ParseUUIDPipe) id: string, @Body() dto: DeliveredDto) { return this.drivers.delivered(req.currentUser, id, dto); }
 @Post(':id/not-delivered') @HttpCode(200) notDelivered(@Req() req: AuthRequest, @Param('id', ParseUUIDPipe) id: string, @Body() dto: NotDeliveredDto) { return this.drivers.notDelivered(req.currentUser, id, dto); }
 // Slice 2b: when the first plan doesn't hold.
 @Post(':id/drivers/:driverId/stopped') @HttpCode(200) stopped(@Req() req: AuthRequest, @Param('id', ParseUUIDPipe) id: string, @Param('driverId', ParseUUIDPipe) driverId: string, @Body() dto: StoppedDto) { return this.stops.stopped(req.currentUser, id, driverId, dto); }
 @Post(':id/drivers/:driverId/did-not-go') @HttpCode(200) didNotGo(@Req() req: AuthRequest, @Param('id', ParseUUIDPipe) id: string, @Param('driverId', ParseUUIDPipe) driverId: string, @Body() dto: DidNotGoDto) { return this.stops.didNotGo(req.currentUser, id, driverId, dto); }
 @Post(':id/first-continues') @HttpCode(200) firstContinues(@Req() req: AuthRequest, @Param('id', ParseUUIDPipe) id: string, @Body() dto: ContinueDto) { return this.stops.firstContinues(req.currentUser, id, dto); }
 @Patch(':id/first-continues') changeFirst(@Req() req: AuthRequest, @Param('id', ParseUUIDPipe) id: string, @Body() dto: ContinueDto) { return this.stops.changeFirst(req.currentUser, id, dto); }
 @Post(':id/first-stopped') @HttpCode(200) firstStopped(@Req() req: AuthRequest, @Param('id', ParseUUIDPipe) id: string, @Body() dto: StoppedAgainDto) { return this.stops.firstStoppedAgain(req.currentUser, id, dto); }
 @Post(':id/carrier') @HttpCode(200) carrier(@Req() req: AuthRequest, @Param('id', ParseUUIDPipe) id: string, @Body() dto: CarrierDto) { return this.stops.carrier(req.currentUser, id, dto); }
 @Patch(':id/drivers/:driverId/carrier') changeCarrier(@Req() req: AuthRequest, @Param('id', ParseUUIDPipe) id: string, @Param('driverId', ParseUUIDPipe) driverId: string, @Body() dto: CarrierDto) { return this.stops.changeCarrier(req.currentUser, id, driverId, dto); }
 @Post(':id/put-back') @HttpCode(200) putBack(@Req() req: AuthRequest, @Param('id', ParseUUIDPipe) id: string, @Body() dto: PutBackDto) { return this.stops.putBack(req.currentUser, id, dto); }
 // Slice 3a: the amounts. The calculation is a POST that changes nothing, asked while someone types.
 @Post(':id/amounts/calculate') @HttpCode(200) calculateAmounts(@Req() req: AuthRequest, @Param('id', ParseUUIDPipe) id: string, @Body() dto: AmountsDto) { return this.amounts.calculate(req.currentUser, id, dto); }
 @Patch(':id/amounts') saveAmounts(@Req() req: AuthRequest, @Param('id', ParseUUIDPipe) id: string, @Body() dto: AmountsDto) { return this.amounts.save(req.currentUser, id, dto); }
 @Patch(':id/broker') broker(@Req() req: AuthRequest, @Param('id', ParseUUIDPipe) id: string, @Body() dto: BrokerDto) { return this.amounts.broker(req.currentUser, id, dto); }
 // Slice 5a: the map's miles between the places typed. It asks an outside service and keeps the answer; the load doesn't change until something names it.
 @Post(':id/estimates') @HttpCode(200) estimate(@Req() req: AuthRequest, @Param('id', ParseUUIDPipe) id: string, @Body() dto: EstimateDto) { return this.estimates.make(req.currentUser, id, dto); }
 // Slice 3b: approving. No route changes an approval's amounts.
 @Post(':id/approve') @HttpCode(200) approve(@Req() req: AuthRequest, @Param('id', ParseUUIDPipe) id: string, @Body() dto: ApproveDto) { return this.approvals.approve(req.currentUser, id, dto); }
 @Post(':id/reopen') @HttpCode(200) reopen(@Req() req: AuthRequest, @Param('id', ParseUUIDPipe) id: string, @Body() dto: ReopenDto) { return this.approvals.reopen(req.currentUser, id, dto); }
 @Post(':id/told') @HttpCode(200) told(@Req() req: AuthRequest, @Param('id', ParseUUIDPipe) id: string, @Body() dto: ToldDto) { return this.approvals.told(req.currentUser, id, dto); }
 @Post(':id/costs/:costId/clear-name') @HttpCode(200) clearCostName(@Req() req: AuthRequest, @Param('id', ParseUUIDPipe) id: string, @Param('costId', ParseUUIDPipe) costId: string, @Body() dto: ClearNameDto) { return this.approvals.clearCostName(req.currentUser, id, costId, dto); }
 @Post(':id/broker/clear-name') @HttpCode(200) clearBrokerName(@Req() req: AuthRequest, @Param('id', ParseUUIDPipe) id: string, @Body() dto: ClearNameDto) { return this.approvals.clearBrokerName(req.currentUser, id, dto); }
 // Slice 6: receipts of a cost.
 @Post(':id/costs/:costId/receipts') @HttpCode(200) addReceipt(@Req() req: AuthRequest, @Param('id', ParseUUIDPipe) id: string, @Param('costId', ParseUUIDPipe) costId: string, @Body() dto: ReceiptDto) { return this.receipts.add(req.currentUser, id, costId, dto); }
 @Get(':id/receipts/:receiptId/file') @FileResponse() async receipt(@Req() req: AuthRequest, @Param('id', ParseUUIDPipe) id: string, @Param('receiptId', ParseUUIDPipe) receiptId: string) { return send(await this.receipts.file(req.currentUser, id, receiptId, false)); }
 @Get(':id/receipts/:receiptId/download') @FileResponse() async downloadReceipt(@Req() req: AuthRequest, @Param('id', ParseUUIDPipe) id: string, @Param('receiptId', ParseUUIDPipe) receiptId: string) { return send(await this.receipts.file(req.currentUser, id, receiptId, true), true); }
 @Post(':id/receipts/:receiptId/clear') @HttpCode(200) clearReceipt(@Req() req: AuthRequest, @Param('id', ParseUUIDPipe) id: string, @Param('receiptId', ParseUUIDPipe) receiptId: string, @Body() dto: ClearReceiptDto) { return this.receipts.clear(req.currentUser, id, receiptId, dto); }
}
@Module({ imports: [StorageModule, UpdatesModule], controllers: [LoadRecoveryController], exports: [LoadRecoveryService, LoadRecoveryReadersService], providers: [LoadRecoveryReadersService, LoadRecoveryService, LoadRecoveryDriversService, LoadRecoveryStopsService, LoadRecoveryAmountsService, LoadRecoveryApprovalsService, LoadRecoveryEstimatesService, LoadRecoveryReceiptsService, MapClient] })
export class LoadRecoveryModule {}
