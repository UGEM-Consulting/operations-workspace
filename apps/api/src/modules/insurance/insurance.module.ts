import { applyDecorators, Body, ConflictException, Controller, Get, Header, HttpCode, Module, Param, ParseUUIDPipe, Patch, Post, Query, Req, StreamableFile } from '@nestjs/common';
import { IsDateString, IsIn, IsOptional, IsString, IsUUID, Matches, MaxLength } from 'class-validator';
import { DAY_RANGE } from '../reports/period';
import { Roles, STAFF } from '../auth/policy';
import { AuthRequest } from '../auth/session';
import type { FileResult } from '../documents/documents.service';
import { CLAIMS_ROLES, Role } from '../users/user.entity';
import { ClaimsCoDriverController, ClaimsCoDriverService } from './claims-co-driver';
import { ClaimsCoDriverSettingsDto, ClaudeSettingsDto, ClaudeSettingsService, CoDriverSettingsDto, ItAdminSettingsDto, KeywordTryDto, ResultsQuery, StaffCoDriverSettingsDto, TranslateSettingsDto } from './claude-settings';
import { CLAIM_AGES, ClaimsService } from './claims';
import { ClaimVideoUploadsService } from './claim-video-uploads';
import { ClaimsImportService } from './claims-import';
import { CompanyDocsService } from './company-docs';
import { ClaimWorkflowService } from './claim-workflow';
import { CorrespondenceDto, FootageDto, HoldDto, IncidentLinkDto, KeyDatesDto, ReserveDto } from './insurance.dto';
import { ChargeDto, ChargeImportDto, CLAIM_KINDS, ClaimDto, ClaimFileDto, ClaimImportDto, ClaimLinkDto, ClaimNoteDto, ClaimPaymentDto, ClaimStatusDto, EvidenceDto, McDocumentDto, PolicyDto, PolicyFileDto, VersionDto, VideoPieceDto, VideoUploadDto } from './insurance.dto';
import { PoliciesService } from './policies';
import { InsuranceRemindersService } from './reminders';
import { AddToClaimDto, ClaimChatDto, ClaimReportsService, ClaimSettingsDto, DraftWordsDto, NotAClaimDto, ReportKindDto } from './claim-reports';
import { UpdatesModule } from '../updates/updates.module';
import { StorageModule } from '../storage/storage.module';

const FileResponse = () => applyDecorators(Header('Cache-Control', 'no-store, private'), Header('X-Content-Type-Options', 'nosniff'));
const send = (file: FileResult, download = false) => new StreamableFile(file.body, { type: file.type, length: file.body.length, disposition: `${download ? 'attachment' : 'inline'}; filename="${file.filename}"` });

/** Section 56: what a new claim was typed with, to find a possible duplicate. */
class DuplicatesQuery {
 @IsOptional() @IsString() @MaxLength(120) driverName?: string;
 @IsOptional() @IsString() @MaxLength(40) truckNumber?: string;
 @IsOptional() @IsString() @MaxLength(60) loadNumber?: string;
 @IsOptional() @Matches(/^\d{4}-\d{2}-\d{2}$/) @IsDateString({ strict: true }) occurredOn?: string;
 @IsOptional() @IsUUID() excludeId?: string;
}
class ArchivedQuery { @IsOptional() @IsIn(['1']) archived?: string; }
class DriverSearchQuery { @IsOptional() @IsString() @MaxLength(60) q?: string; }
class ClaimsQuery {
 @IsOptional() @IsIn(['ALL', 'ACTIVE', 'STALE', 'DUE', 'OPEN', 'FILED', 'SETTLED', 'CLOSED', 'DISMISSED', 'DENIED', 'IN_SUIT', 'RECOVERING', 'REOPENED']) status?: string;
 @IsOptional() @IsIn(CLAIM_KINDS) kind?: string;
 @IsOptional() @IsUUID() mcId?: string;
 @IsOptional() @IsString() @MaxLength(100) search?: string;
 // From Reports (section 62): claims that happened between two US Eastern days (the day of the incident, else the day it was
 // opened), and open claims by how many days since they were opened.
 @IsOptional() @Matches(DAY_RANGE) happened?: string;
 @IsOptional() @IsIn(CLAIM_AGES) age?: string;
}

/**
 * Company documents (section 50 part 2). Every staff role reaches the read routes; the service lets in the claims roles and
 * anyone an administrator gave the Company documents view, checked from PostgreSQL on every request. Changes are the
 * claims roles' only.
 */
@Controller('company-documents')
@Roles(...STAFF)
class CompanyDocsController {
 constructor(private readonly docs: CompanyDocsService) {}
 @Get() list(@Req() req: AuthRequest) { return this.docs.list(req.currentUser); }
 @Get('mcs/:mcId') mc(@Req() req: AuthRequest, @Param('mcId', ParseUUIDPipe) mcId: string) { return this.docs.mc(req.currentUser, mcId); }
 @Get('mcs/:mcId/packet') @FileResponse() async packet(@Req() req: AuthRequest, @Param('mcId', ParseUUIDPipe) mcId: string) { return send(await this.docs.packet(req.currentUser, mcId), true); }
 // Opening and downloading are separate paths (the browser's proxy forwards no query), each recorded as what it was.
 @Get(':id/file') @FileResponse() async file(@Req() req: AuthRequest, @Param('id', ParseUUIDPipe) id: string) { return send(await this.docs.file(req.currentUser, id, false)); }
 @Get(':id/download') @FileResponse() async download(@Req() req: AuthRequest, @Param('id', ParseUUIDPipe) id: string) { return send(await this.docs.file(req.currentUser, id, true), true); }
 @Post('mcs/:mcId') @Roles(...CLAIMS_ROLES) upload(@Req() req: AuthRequest, @Param('mcId', ParseUUIDPipe) mcId: string, @Body() dto: McDocumentDto) { return this.docs.upload(req.currentUser, mcId, dto); }
}

/** Insurance policies per MC (section 50 part 3). */
@Controller('insurance/policies')
@Roles(...CLAIMS_ROLES)
class PoliciesController {
 constructor(private readonly policies: PoliciesService) {}
 @Get() list(@Req() req: AuthRequest, @Query() query: ArchivedQuery) { return this.policies.list(req.currentUser, query.archived === '1'); }
 @Post() create(@Req() req: AuthRequest, @Body() dto: PolicyDto) { return this.policies.create(req.currentUser, dto); }
 @Patch(':id') update(@Req() req: AuthRequest, @Param('id', ParseUUIDPipe) id: string, @Body() dto: PolicyDto) { return this.policies.update(req.currentUser, id, dto); }
 @Post(':id/archive') @HttpCode(200) archive(@Req() req: AuthRequest, @Param('id', ParseUUIDPipe) id: string, @Body() dto: VersionDto) { return this.policies.archive(req.currentUser, id, dto, true); }
 @Post(':id/restore') @HttpCode(200) restore(@Req() req: AuthRequest, @Param('id', ParseUUIDPipe) id: string, @Body() dto: VersionDto) { return this.policies.archive(req.currentUser, id, dto, false); }
 @Post(':id/file') @HttpCode(200) attach(@Req() req: AuthRequest, @Param('id', ParseUUIDPipe) id: string, @Body() dto: PolicyFileDto) { return this.policies.attach(req.currentUser, id, dto); }
 @Get(':id/file') @FileResponse() async file(@Req() req: AuthRequest, @Param('id', ParseUUIDPipe) id: string) { return send(await this.policies.file(req.currentUser, id)); }
}

/** Claims (section 50 part 4): the manager, the GM and administrators only. */
@Controller('claims')
@Roles(...CLAIMS_ROLES)
class ClaimsController {
 constructor(private readonly claims: ClaimsService, private readonly imports: ClaimsImportService, private readonly videos: ClaimVideoUploadsService, private readonly workflow: ClaimWorkflowService) {}
 @Get() list(@Req() req: AuthRequest, @Query() query: ClaimsQuery) { return this.claims.list(req.currentUser, query); }
 // Section 56: possible duplicates while a claim is typed (before :id, so it isn't read as an id).
 @Get('duplicates') duplicates(@Req() req: AuthRequest, @Query() query: DuplicatesQuery) { return this.workflow.duplicates(req.currentUser, query); }
 @Get('charges') charges(@Req() req: AuthRequest) { return this.claims.charges(req.currentUser); }
 @Get('import/options') importOptions(@Req() req: AuthRequest) { return this.imports.options(req.currentUser); }
 @Post('import/check') @HttpCode(200) check(@Req() req: AuthRequest, @Body() dto: ClaimImportDto) { return this.imports.check(req.currentUser, dto); }
 @Post('import/add') add(@Req() req: AuthRequest, @Body() dto: ClaimImportDto) { return this.imports.add(req.currentUser, dto); }
 @Post('import/charges/check') @HttpCode(200) checkCharges(@Req() req: AuthRequest, @Body() dto: ChargeImportDto) { return this.imports.checkCharges(req.currentUser, dto); }
 @Post('import/charges/add') addCharges(@Req() req: AuthRequest, @Body() dto: ChargeImportDto) { return this.imports.addCharges(req.currentUser, dto); }
 @Get(':id') detail(@Req() req: AuthRequest, @Param('id', ParseUUIDPipe) id: string) { return this.claims.detail(req.currentUser, id); }
 @Post() create(@Req() req: AuthRequest, @Body() dto: ClaimDto) { return this.claims.create(req.currentUser, dto); }
 @Patch(':id') update(@Req() req: AuthRequest, @Param('id', ParseUUIDPipe) id: string, @Body() dto: ClaimDto) { return this.claims.update(req.currentUser, id, dto); }
 @Post(':id/status') @HttpCode(200) status(@Req() req: AuthRequest, @Param('id', ParseUUIDPipe) id: string, @Body() dto: ClaimStatusDto) { return this.claims.setStatus(req.currentUser, id, dto); }
 @Post(':id/notes') @HttpCode(200) note(@Req() req: AuthRequest, @Param('id', ParseUUIDPipe) id: string, @Body() dto: ClaimNoteDto) { return this.claims.note(req.currentUser, id, dto); }
 @Post(':id/payments') @HttpCode(200) payment(@Req() req: AuthRequest, @Param('id', ParseUUIDPipe) id: string, @Body() dto: ClaimPaymentDto) { return this.claims.addPayment(req.currentUser, id, dto); }
 @Post(':id/payments/:paymentId/remove') @HttpCode(200) removePayment(@Req() req: AuthRequest, @Param('id', ParseUUIDPipe) id: string, @Param('paymentId', ParseUUIDPipe) paymentId: string, @Body() dto: VersionDto) {
  return this.claims.removePayment(req.currentUser, id, paymentId, dto.version);
 }
 @Post(':id/charge') @HttpCode(200) charge(@Req() req: AuthRequest, @Param('id', ParseUUIDPipe) id: string, @Body() dto: ChargeDto) { return this.claims.charge(req.currentUser, id, dto); }
 @Post(':id/evidence') @HttpCode(200) evidence(@Req() req: AuthRequest, @Param('id', ParseUUIDPipe) id: string, @Body() dto: EvidenceDto) { return this.claims.evidence(req.currentUser, id, dto); }
 // Section 56: key dates and Mark done, the footage marked saved, the insurer's reserve, correspondence, a litigation hold and Safety's incident.
 @Post(':id/dates') @HttpCode(200) dates(@Req() req: AuthRequest, @Param('id', ParseUUIDPipe) id: string, @Body() dto: KeyDatesDto) { return this.workflow.keyDates(req.currentUser, id, dto); }
 @Post(':id/respond-done') @HttpCode(200) respondDone(@Req() req: AuthRequest, @Param('id', ParseUUIDPipe) id: string, @Body() dto: VersionDto) { return this.workflow.respondDone(req.currentUser, id, dto); }
 @Post(':id/footage') @HttpCode(200) footage(@Req() req: AuthRequest, @Param('id', ParseUUIDPipe) id: string, @Body() dto: FootageDto) { return this.workflow.footage(req.currentUser, id, dto); }
 @Post(':id/reserve') @HttpCode(200) reserve(@Req() req: AuthRequest, @Param('id', ParseUUIDPipe) id: string, @Body() dto: ReserveDto) { return this.workflow.reserve(req.currentUser, id, dto); }
 @Post(':id/correspondence') @HttpCode(200) correspondence(@Req() req: AuthRequest, @Param('id', ParseUUIDPipe) id: string, @Body() dto: CorrespondenceDto) { return this.workflow.addCorrespondence(req.currentUser, id, dto); }
 @Post(':id/correspondence/:entryId/remove') @HttpCode(200) removeCorrespondence(@Req() req: AuthRequest, @Param('id', ParseUUIDPipe) id: string, @Param('entryId', ParseUUIDPipe) entryId: string, @Body() dto: VersionDto) {
  return this.workflow.removeCorrespondence(req.currentUser, id, entryId, dto);
 }
 @Post(':id/hold') @HttpCode(200) hold(@Req() req: AuthRequest, @Param('id', ParseUUIDPipe) id: string, @Body() dto: HoldDto) { return this.workflow.hold(req.currentUser, id, dto); }
 @Get(':id/incidents') incidents(@Req() req: AuthRequest, @Param('id', ParseUUIDPipe) id: string) { return this.workflow.incidents(req.currentUser, id); }
 @Post(':id/incident') @HttpCode(200) linkIncident(@Req() req: AuthRequest, @Param('id', ParseUUIDPipe) id: string, @Body() dto: IncidentLinkDto) { return this.workflow.linkIncident(req.currentUser, id, dto); }
 @Post(':id/incident/ask') @HttpCode(200) askIncident(@Req() req: AuthRequest, @Param('id', ParseUUIDPipe) id: string, @Body() dto: VersionDto) { return this.workflow.askIncident(req.currentUser, id, dto); }
 @Post(':id/link') @HttpCode(200) link(@Req() req: AuthRequest, @Param('id', ParseUUIDPipe) id: string, @Body() dto: ClaimLinkDto) { return this.claims.link(req.currentUser, id, dto); }
 @Post(':id/files') @HttpCode(200) addFile(@Req() req: AuthRequest, @Param('id', ParseUUIDPipe) id: string, @Body() dto: ClaimFileDto) { return this.claims.addFile(req.currentUser, id, dto); }
 // Section 54: a link that plays or downloads a claim's video for a few minutes.
 @Post(':id/files/:fileId/link') @HttpCode(200) fileLink(@Req() req: AuthRequest, @Param('id', ParseUUIDPipe) id: string, @Param('fileId', ParseUUIDPipe) fileId: string) { return this.claims.fileLink(req.currentUser, id, fileId, false); }
 @Post(':id/files/:fileId/download-link') @HttpCode(200) fileDownloadLink(@Req() req: AuthRequest, @Param('id', ParseUUIDPipe) id: string, @Param('fileId', ParseUUIDPipe) fileId: string) { return this.claims.fileLink(req.currentUser, id, fileId, true); }
 // Section 72: a video added from a computer or phone goes straight to storage; these open, confirm and cancel its upload (and, in development, take its pieces).
 @Post(':id/videos/uploads') @HttpCode(200) startVideo(@Req() req: AuthRequest, @Param('id', ParseUUIDPipe) id: string, @Body() dto: VideoUploadDto) { return this.videos.start(req.currentUser, id, dto, req.get('origin') ?? ''); }
 @Post(':id/videos/uploads/:uploadId/piece') @HttpCode(200) videoPiece(@Req() req: AuthRequest, @Param('id', ParseUUIDPipe) id: string, @Param('uploadId', ParseUUIDPipe) uploadId: string, @Body() dto: VideoPieceDto) { return this.videos.piece(req.currentUser, id, uploadId, dto); }
 @Post(':id/videos/uploads/:uploadId/done') @HttpCode(200) videoDone(@Req() req: AuthRequest, @Param('id', ParseUUIDPipe) id: string, @Param('uploadId', ParseUUIDPipe) uploadId: string) { return this.videos.done(req.currentUser, id, uploadId); }
 @Post(':id/videos/uploads/:uploadId/alive') @HttpCode(200) videoAlive(@Req() req: AuthRequest, @Param('id', ParseUUIDPipe) id: string, @Param('uploadId', ParseUUIDPipe) uploadId: string) { return this.videos.alive(req.currentUser, id, uploadId); }
 @Post(':id/videos/uploads/:uploadId/cancel') @HttpCode(200) videoCancel(@Req() req: AuthRequest, @Param('id', ParseUUIDPipe) id: string, @Param('uploadId', ParseUUIDPipe) uploadId: string) { return this.videos.cancel(req.currentUser, id, uploadId); }
 @Get(':id/files/:fileId') @FileResponse() async file(@Req() req: AuthRequest, @Param('id', ParseUUIDPipe) id: string, @Param('fileId', ParseUUIDPipe) fileId: string) { return send(await this.claims.file(req.currentUser, id, fileId)); }
 @Post(':id/files/:fileId/remove') @HttpCode(200) removeFile(@Req() req: AuthRequest, @Param('id', ParseUUIDPipe) id: string, @Param('fileId', ParseUUIDPipe) fileId: string, @Body() dto: VersionDto) {
  return this.claims.removeFile(req.currentUser, id, fileId, dto.version);
 }
}

class ReportsQuery { @IsOptional() @IsIn(['WAITING', 'POSSIBLE', 'DONE']) tab?: 'WAITING' | 'POSSIBLE' | 'DONE'; /** Section 70's Closed by Claude filter, gone since Claude's sure non-claims are ignored: still accepted from an older page, and ignored. */ @IsOptional() @IsIn(['claude']) closed?: 'claude'; }
/** Claims from Telegram (section 50 part 5): reports waiting, possible claims and done; the groups and keywords. */
@Controller('claim-reports')
@Roles(...CLAIMS_ROLES)
class ClaimReportsController {
 constructor(private readonly reports: ClaimReportsService, private readonly claude: ClaudeSettingsService) {}
 @Get() list(@Req() req: AuthRequest, @Query() query: ReportsQuery) { return this.reports.list(req.currentUser, query.tab ?? 'WAITING'); }
 @Post('refresh') @HttpCode(200) refresh(@Req() req: AuthRequest) { return this.reports.refresh(req.currentUser); }
 // Section 61: whether Claude reads flagged messages, read only for the claims roles.
 @Get('groups') async groups(@Req() req: AuthRequest) { return { ...await this.reports.chats(req.currentUser), claude: await this.claude.status() }; }
 // Section 60: what the bot would do with a message, with the words as they are in the form.
 // Section 64: what each keyword found in the last 90 days.
 @Get('keyword-results') keywordResults(@Req() req: AuthRequest) { return this.claude.keywordResults(req.currentUser); }
 @Post('keywords/try') @HttpCode(200) tryMessage(@Req() req: AuthRequest, @Body() dto: KeywordTryDto) { return this.claude.tryMessage(req.currentUser, dto); }
 // Section 57: Safety's drivers for a driver's group.
 @Get('drivers') drivers(@Req() req: AuthRequest, @Query() query: DriverSearchQuery) { return this.reports.driverOptions(req.currentUser, query.q ?? ''); }
 @Patch('groups/:id') group(@Req() req: AuthRequest, @Param('id', ParseUUIDPipe) id: string, @Body() dto: ClaimChatDto) { return this.reports.updateChat(req.currentUser, id, dto); }
 @Patch('settings') settings(@Req() req: AuthRequest, @Body() dto: ClaimSettingsDto) { return this.reports.updateSettings(req.currentUser, dto); }
 // Section 66: Draft with Claude for the claims manager's Russian or Kyrgyz words (nothing saved here).
 @Post('settings/draft') @HttpCode(200) draft(@Req() req: AuthRequest, @Body() dto: DraftWordsDto) { return this.reports.draftWords(req.currentUser, dto); }
 @Get(':id/start') start(@Req() req: AuthRequest, @Param('id', ParseUUIDPipe) id: string) { return this.reports.start(req.currentUser, id); }
 @Get(':id/photos/:photoId') @FileResponse() async photo(@Req() req: AuthRequest, @Param('id', ParseUUIDPipe) id: string, @Param('photoId', ParseUUIDPipe) photoId: string) { return send(await this.reports.photo(req.currentUser, id, photoId)); }
 @Get(':id/photos/:photoId/preview') @FileResponse() async preview(@Req() req: AuthRequest, @Param('id', ParseUUIDPipe) id: string, @Param('photoId', ParseUUIDPipe) photoId: string) { return send(await this.reports.photo(req.currentUser, id, photoId, true)); }
 // Section 54: a link that plays or downloads a report's video (fetched from Telegram the first time), and the file itself for local storage.
 @Post(':id/videos/:videoId/link') @HttpCode(200) videoLink(@Req() req: AuthRequest, @Param('id', ParseUUIDPipe) id: string, @Param('videoId', ParseUUIDPipe) videoId: string) { return this.reports.videoLink(req.currentUser, id, videoId, false); }
 @Post(':id/videos/:videoId/download-link') @HttpCode(200) videoDownloadLink(@Req() req: AuthRequest, @Param('id', ParseUUIDPipe) id: string, @Param('videoId', ParseUUIDPipe) videoId: string) { return this.reports.videoLink(req.currentUser, id, videoId, true); }
 @Get(':id/videos/:videoId/file') @FileResponse() async videoFile(@Req() req: AuthRequest, @Param('id', ParseUUIDPipe) id: string, @Param('videoId', ParseUUIDPipe) videoId: string) { return send(await this.reports.videoFile(req.currentUser, id, videoId)); }
 @Post(':id/not-a-claim') @HttpCode(200) notAClaim(@Req() req: AuthRequest, @Param('id', ParseUUIDPipe) id: string, @Body() dto: NotAClaimDto) { return this.reports.notAClaim(req.currentUser, id, dto); }
 // Section 70's first version had Reopen; an older page still deployed during the rollout gets a clear answer instead of a bare 404.
 @Post(':id/reopen') reopenGone() { throw new ConflictException('Nothing to reopen any more: messages Claude is sure aren’t claims are now ignored. Reload the page.'); }
 @Post(':id/add') @HttpCode(200) add(@Req() req: AuthRequest, @Param('id', ParseUUIDPipe) id: string, @Body() dto: AddToClaimDto) { return this.reports.addToClaim(req.currentUser, id, dto); }
 // Section 53: the kind the group tapped, changed by the claims manager; and Pin again for a group's how-to.
 @Patch(':id/kind') kind(@Req() req: AuthRequest, @Param('id', ParseUUIDPipe) id: string, @Body() dto: ReportKindDto) { return this.reports.setKind(req.currentUser, id, dto); }
 // Section 65: Continue it, Not the same, and (after continuing) Not the same group?
 @Post('groups/:id/continue') @HttpCode(200) continueGroup(@Req() req: AuthRequest, @Param('id', ParseUUIDPipe) id: string, @Body() dto: VersionDto) { return this.reports.continueGroup(req.currentUser, id, dto.version); }
 @Post('groups/:id/not-same') @HttpCode(200) notSame(@Req() req: AuthRequest, @Param('id', ParseUUIDPipe) id: string, @Body() dto: VersionDto) { return this.reports.notSameGroup(req.currentUser, id, dto.version); }
 @Post('groups/:id/separate') @HttpCode(200) separate(@Req() req: AuthRequest, @Param('id', ParseUUIDPipe) id: string, @Body() dto: VersionDto) { return this.reports.separate(req.currentUser, id, dto.version); }
 @Post('groups/:id/pin') @HttpCode(200) pin(@Req() req: AuthRequest, @Param('id', ParseUUIDPipe) id: string) { return this.reports.pinAgain(req.currentUser, id); }
}

/** Section 61: Admin › Settings › Claude. Only administrators (the user's decision, 2026-12-08); the service checks again. */
@Controller('claude-settings')
@Roles(Role.SYSTEM_ADMIN)
class ClaudeSettingsController {
 constructor(private readonly claude: ClaudeSettingsService) {}
 @Get() get(@Req() req: AuthRequest) { return this.claude.get(req.currentUser); }
 // Section 64: is Claude helping?
 @Get('results') results(@Req() req: AuthRequest, @Query() query: ResultsQuery) { return this.claude.results(req.currentUser, query.period); }
 // Section 81 slice 1: How Co-driver did, this month.
 @Get('co-driver-results') coDriverResults(@Req() req: AuthRequest) { return this.claude.coDriverResults(req.currentUser); }
 @Patch() update(@Req() req: AuthRequest, @Body() dto: ClaudeSettingsDto) { return this.claude.update(req.currentUser, dto); }
 // Section 66: Translations and drafts, saved apart with their own version.
 @Patch('translate') updateTranslate(@Req() req: AuthRequest, @Body() dto: TranslateSettingsDto) { return this.claude.updateTranslate(req.currentUser, dto); }
 // Section 68 (IT guide drafts and the IT and admin limit) and section 76 (Co-driver), each saved apart with its own version.
 @Patch('it-admin') updateItAdmin(@Req() req: AuthRequest, @Body() dto: ItAdminSettingsDto) { return this.claude.updateItAdmin(req.currentUser, dto); }
 @Patch('co-driver') updateCoDriver(@Req() req: AuthRequest, @Body() dto: CoDriverSettingsDto) { return this.claude.updateCoDriver(req.currentUser, dto); }
 // Section 80: Co-driver for claims, its own switch and limits, saved apart with its own version.
 @Patch('claims-co-driver') updateClaimsCoDriver(@Req() req: AuthRequest, @Body() dto: ClaimsCoDriverSettingsDto) { return this.claude.updateClaimsCoDriver(req.currentUser, dto); }
 // Section 81 slice 6: Co-driver for staff, its own switch and limits, saved apart with its own version.
 @Patch('staff-co-driver') updateStaffCoDriver(@Req() req: AuthRequest, @Body() dto: StaffCoDriverSettingsDto) { return this.claude.updateStaffCoDriver(req.currentUser, dto); }
}

@Module({ imports: [StorageModule, UpdatesModule], controllers: [CompanyDocsController, PoliciesController, ClaimsController, ClaimReportsController, ClaudeSettingsController, ClaimsCoDriverController], providers: [ClaudeSettingsService, ClaimsCoDriverService, CompanyDocsService, PoliciesService, ClaimsService, ClaimWorkflowService, ClaimVideoUploadsService, ClaimsImportService, ClaimReportsService, InsuranceRemindersService],
 exports: [ClaimsService, ClaimReportsService, InsuranceRemindersService] })
export class InsuranceModule {}
