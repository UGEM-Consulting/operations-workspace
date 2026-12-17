import { Type } from 'class-transformer';
import { ArrayMaxSize, IsArray, IsBoolean, IsDateString, IsIn, IsInt, IsNumber, IsOptional, IsString, IsUUID, Matches, Max, MaxLength, Min, MinLength, ValidateIf, ValidateNested } from 'class-validator';
import { filled, oneLine, text } from '../safety/dto-helpers';
import { NoSsn } from '../safety/pii';
import { ScanUploadDto } from '../safety/scan.dto';

// Section 50: company documents per MC, insurance policies and claims. Staff text never holds an SSN (NoSsn).
const DATE = /^\d{4}-\d{2}-\d{2}$/;
const day = (message: string) => [IsString(), IsDateString({ strict: true }, { message: 'Enter a real date.' }), Matches(DATE, { message })];
const apply = (decorators: PropertyDecorator[]): PropertyDecorator => (target, key) => decorators.forEach(decorator => decorator(target, key));
const optionalDay = (message: string) => apply([IsOptional(), ValidateIf(filled), ...day(message)]);
const requiredDay = (message: string) => apply(day(message));
const money = () => apply([IsOptional(), Type(() => Number), IsNumber({ maxDecimalPlaces: 2 }, { message: 'Enter an amount in dollars and cents.' }), Min(0), Max(99_999_999)]);
const optionalText = (max: number) => apply([oneLine(), IsOptional(), IsString(), MaxLength(max), NoSsn()]);

export const MC_DOCUMENT_KINDS = ['MC_CERTIFICATE', 'W9', 'COI', 'NOA'] as const;
export type McDocumentKind = typeof MC_DOCUMENT_KINDS[number];
/** One PDF (or photographed pages); a COI with its expiration and insurer, an NOA with its factoring company. */
export class McDocumentDto extends ScanUploadDto {
 @IsIn(MC_DOCUMENT_KINDS) kind!: McDocumentKind;
 @optionalDay('Enter the expiration as a full date.') expiresOn?: string;
 @optionalText(120) insurer?: string;
 @optionalText(120) factoringCompany?: string;
}

export const POLICY_KINDS = ['AUTO_LIABILITY', 'CARGO', 'PHYSICAL_DAMAGE', 'GENERAL_LIABILITY', 'OCCUPATIONAL_ACCIDENT', 'OTHER'] as const;
export class PolicyDto {
 @IsOptional() @IsInt() @Min(1) version?: number;
 @IsUUID() mcId!: string;
 @IsIn(POLICY_KINDS) kind!: typeof POLICY_KINDS[number];
 @optionalText(80) otherKind?: string;
 @oneLine() @IsString() @MinLength(1, { message: 'Enter the insurer.' }) @MaxLength(120) @NoSsn() insurer!: string;
 @oneLine() @IsString() @MinLength(1, { message: 'Enter the policy number.' }) @MaxLength(60) policyNumber!: string;
 @requiredDay('Enter the effective date as a full date.') effectiveOn!: string;
 @requiredDay('Enter the expiration as a full date.') expiresOn!: string;
 @money() limitAmount?: number | null;
 @money() deductible?: number | null;
}
export class PolicyFileDto extends ScanUploadDto { @IsInt() @Min(1) version!: number; }
export class VersionDto { @IsInt() @Min(1) version!: number; }

export const CLAIM_KINDS = ['CARGO', 'AUTO_LIABILITY', 'OWN_EQUIPMENT'] as const;
export type ClaimKind = typeof CLAIM_KINDS[number];
export const CLAIM_STATUSES = ['OPEN', 'FILED', 'SETTLED', 'CLOSED', 'DISMISSED', 'DENIED', 'IN_SUIT', 'RECOVERING', 'REOPENED'] as const;
export type ClaimStatus = typeof CLAIM_STATUSES[number];
/**
 * Section 56: the one list of statuses that count as open, used everywhere a claim is open (the list and its tab and sort, the
 * 30-day no-change flag, From Telegram's Add to a claim, Reports › Insurance). Denied counts with the closed ones.
 */
export const OPEN_CLAIM_STATUSES: readonly ClaimStatus[] = ['OPEN', 'FILED', 'IN_SUIT', 'RECOVERING', 'REOPENED'];
export const OPEN_STATUSES_SQL = `(${OPEN_CLAIM_STATUSES.map(status => `'${status}'`).join(',')})`;
/** Statuses that keep what filing needed (keepFiled): a claim already filed, sued or being recovered. */
export const FILED_STATUSES: readonly ClaimStatus[] = ['FILED', 'IN_SUIT', 'RECOVERING'];
/** A status change that needs a reason: why it was denied, and why it came back. */
export const STATUS_NEEDS_REASON: readonly ClaimStatus[] = ['DENIED', 'REOPENED'];
export const PAYERS = ['INSURANCE', 'DRIVER', 'BROKER', 'COMPANY'] as const;
export const CHARGE_DECISIONS = ['UNDECIDED', 'CHARGE', 'NO_CHARGE', 'CANT_CHARGE'] as const;
/** What each kind needed before it could be filed (section 50, part 4): kept by claims filed before section 56 (evidenceVersion 1). */
export const EVIDENCE_V1: Record<ClaimKind, readonly string[]> = {
 CARGO: ['PHOTOS', 'BOL', 'FORMAL_CLAIM', 'INVOICE'],
 AUTO_LIABILITY: ['PHOTOS', 'OTHER_PARTY', 'POLICE_REPORT'],
 OWN_EQUIPMENT: ['PHOTOS', 'REPAIR_QUOTE'],
};
/** Section 56: the fuller lists, for every claim not filed before them. FOOTAGE is marked saved with a note, or a video tagged with it. */
export const EVIDENCE: Record<ClaimKind, readonly string[]> = {
 CARGO: ['PHOTOS', 'BOL', 'FORMAL_CLAIM', 'INVOICE', 'SEAL_NUMBERS', 'REEFER_DOWNLOAD'],
 AUTO_LIABILITY: ['PHOTOS', 'OTHER_PARTY', 'POLICE_REPORT', 'STATEMENT', 'FOOTAGE', 'TOW_BILL', 'OTHER_ESTIMATE'],
 OWN_EQUIPMENT: ['PHOTOS', 'REPAIR_QUOTE', 'STATEMENT', 'FOOTAGE', 'FINAL_INVOICE', 'TOW_BILL'],
};
export const evidenceList = (kind: ClaimKind, version: number) => (version === 1 ? EVIDENCE_V1 : EVIDENCE)[kind];
/** Kinds whose claims ask for the footage at once (an accident, or damage to our truck). */
export const FOOTAGE_KINDS: readonly ClaimKind[] = ['AUTO_LIABILITY', 'OWN_EQUIPMENT'];
const FOOTAGE_KINDS_SQL = `(${FOOTAGE_KINDS.map(kind => `'${kind}'`).join(',')})`;
/**
 * The SQL that says a claim (alias c) still needs its footage saved (section 56): an accident or own-truck claim the workspace asked about
 * when it started or when an edit made it one ("footageAskedAt", from which it is due the next day: never an imported claim or one from before section 56), not marked saved or not needed, and no video tagged.
 * Shared by the claim list, the reminder job and the reminder's send-time check.
 */
export const FOOTAGE_NEEDED_SQL = `(c.kind IN ${FOOTAGE_KINDS_SQL} AND c."footageAskedAt" IS NOT NULL AND c."evidenceVersion" = 2 AND c."footageSavedAt" IS NULL AND NOT ('FOOTAGE' = ANY(c."evidenceNotNeeded"))
 AND NOT EXISTS(SELECT 1 FROM claim_files f WHERE f."claimId" = c.id AND f.item = 'FOOTAGE' AND f."removedAt" IS NULL))`;
export const EVIDENCE_ITEMS = ['PHOTOS', 'BOL', 'FORMAL_CLAIM', 'INVOICE', 'OTHER_PARTY', 'POLICE_REPORT', 'REPAIR_QUOTE', 'OTHER',
 'SEAL_NUMBERS', 'REEFER_DOWNLOAD', 'STATEMENT', 'FOOTAGE', 'TOW_BILL', 'OTHER_ESTIMATE', 'FINAL_INVOICE'] as const;
/** What a file may show (section 72): the evidence items, and a rate confirmation, which no kind needs before filing (the user's decision, Dec 10). */
export const FILE_ITEMS = [...EVIDENCE_ITEMS, 'RATE_CONFIRMATION'] as const;
/** Section 72: a video added on the claim page, MP4 or MOV, up to 250 MB (262,144,000 bytes). */
export const VIDEO_UPLOAD_TYPES = ['video/mp4', 'video/quicktime'] as const;
export const MAX_UPLOAD_VIDEO_BYTES = 250 * 1024 * 1024, MAX_UPLOADED_VIDEOS = 10;

/** Section 80: the fields Co-driver filled that the manager saved as they were, and the answer they came from. */
export class CoDriverFilledDto {
 @IsUUID() useId!: string;
 @IsArray() @ArrayMaxSize(5) @IsIn(['kind', 'location', 'description', 'loadNumber', 'brokerContact'], { each: true, message: 'Co-driver can fill only kind, where, what happened, the load number and the broker’s contact.' }) fields!: string[];
}
/** A claim's details. Every field is optional on an update; omitted keeps it, '' or null clears it. */
export class ClaimDto {
 @IsOptional() @IsInt() @Min(1) version?: number;
 @IsOptional() @IsIn(CLAIM_KINDS) kind?: ClaimKind;
 @IsOptional() @ValidateIf((_o, v) => v !== null) @IsUUID() mcId?: string | null;
 @IsOptional() @ValidateIf((_o, v) => v !== null && v !== '') @IsString() @IsDateString({ strict: true }, { message: 'Enter a real date.' }) @Matches(DATE, { message: 'Enter when it happened as a full date.' }) occurredOn?: string | null;
 @optionalText(160) location?: string | null;
 @text() @IsOptional() @IsString() @MinLength(1, { message: 'Say what happened.' }) @MaxLength(2000) @NoSsn() description?: string;
 @optionalText(120) driverName?: string | null;
 @optionalText(40) truckNumber?: string | null;
 @optionalText(120) dispatcherName?: string | null;
 @optionalText(60) loadNumber?: string | null;
 @optionalText(160) broker?: string | null;
 @optionalText(200) brokerContact?: string | null;
 @money() amountClaimed?: number | null;
 @IsOptional() @ValidateIf((_o, v) => v !== null) @IsUUID() policyId?: string | null;
 @optionalText(60) insurerClaimNumber?: string | null;
 @optionalText(160) adjuster?: string | null;
 /** Report from Telegram this claim starts from (section 50 part 5). */
 @IsOptional() @IsUUID() reportId?: string;
 /** Section 80: the fields Co-driver filled that the manager saved as they were, and the answer they came from (a new claim only). */
 @IsOptional() @ValidateNested() @Type(() => CoDriverFilledDto) coDriver?: CoDriverFilledDto;
}
export class ClaimStatusDto {
 @IsInt() @Min(1) version!: number;
 @IsIn(CLAIM_STATUSES) status!: ClaimStatus;
 @optionalText(60) insurerClaimNumber?: string;
 @optionalText(160) adjuster?: string;
 @text() @IsOptional() @IsString() @MaxLength(2000) @NoSsn() note?: string;
}
export class ClaimNoteDto {
 @IsInt() @Min(1) version!: number;
 @text() @IsString() @MinLength(1, { message: 'Write the note.' }) @MaxLength(2000) @NoSsn() note!: string;
}
export class ClaimPaymentDto {
 @IsInt() @Min(1) version!: number;
 @IsIn(PAYERS) payer!: typeof PAYERS[number];
 @Type(() => Number) @IsNumber({ maxDecimalPlaces: 2 }, { message: 'Enter an amount in dollars and cents.' }) @Min(0.01, { message: 'Enter an amount above zero.' }) @Max(99_999_999) amount!: number;
 @optionalDay('Enter the date as a full date.') paidOn?: string;
 @optionalText(300) note?: string;
}
export const CHARGE_BASES = ['PREVENTABLE', 'LEASE', 'PAPER', 'OTHER'] as const;
export const TOLD_HOW = ['IN_PERSON', 'PHONE', 'WRITING'] as const;
const optionalNullableDay = (message: string) => apply([IsOptional(), ValidateIf((_o, v) => v !== null && v !== ''), ...day(message)]);
export class ChargeDto {
 @IsInt() @Min(1) version!: number;
 @IsIn(CHARGE_DECISIONS) decision!: typeof CHARGE_DECISIONS[number];
 /** Section 56: why the driver is charged, when and how they were told, and a dispute. Omitted keeps what is recorded (an older page). */
 @IsOptional() @ValidateIf((_o, v) => v !== null) @IsIn(CHARGE_BASES) basis?: typeof CHARGE_BASES[number] | null;
 @IsOptional() @ValidateIf((_o, v) => v !== null && v !== '') @text() @IsString() @MaxLength(200) @NoSsn() basisDetail?: string | null;
 @optionalNullableDay('Enter when the driver was told as a full date.') toldOn?: string | null;
 @IsOptional() @ValidateIf((_o, v) => v !== null) @IsIn(TOLD_HOW) toldHow?: typeof TOLD_HOW[number] | null;
 @IsOptional() @IsBoolean() disputed?: boolean;
 @IsOptional() @ValidateIf((_o, v) => v !== null && v !== '') @text() @IsString() @MaxLength(1000) @NoSsn() disputeNote?: string | null;
 @ValidateIf(dto => dto.decision === 'CHARGE') @Type(() => Number) @IsNumber({ maxDecimalPlaces: 2 }) @Min(0.01, { message: 'Enter the amount to charge.' }) @Max(99_999_999) amount?: number;
 @ValidateIf(dto => dto.decision === 'NO_CHARGE' || (dto.decision === 'CANT_CHARGE' && dto.reason !== undefined && dto.reason !== '')) @text() @IsString() @MinLength(1, { message: 'Say why the driver isn’t charged.' }) @MaxLength(500) @NoSsn() reason?: string;
}
export class ClaimFileDto {
 @IsInt() @Min(1) version!: number;
 @IsOptional() @IsIn(FILE_ITEMS) item?: string;
 @optionalText(160) name?: string;
 /** A photo (JPEG, base64) or a PDF (base64), not both. */
 @IsOptional() @IsString() photo?: string;
 @IsOptional() @IsString() file?: string;
}
/** Section 72: starting a video upload. The size and type are what the browser read; confirm checks what was stored. Rate confirmation is a document, so a video never shows one. */
export class VideoUploadDto {
 @IsIn(VIDEO_UPLOAD_TYPES) contentType!: (typeof VIDEO_UPLOAD_TYPES)[number];
 @IsInt() @Min(1) @Max(MAX_UPLOAD_VIDEO_BYTES, { message: 'A video can be at most 250 MB.' }) byteSize!: number;
 /** Read by the browser, for display only. */
 @IsOptional() @IsInt() @Min(0) @Max(86_400) durationSeconds?: number;
 @IsOptional() @IsIn(EVIDENCE_ITEMS) item?: string;
 @optionalText(160) name?: string;
}
/** Section 72, development only (local storage): a piece of a video, base64, about 3 MB at a time (the BFF passes 4.4 MB). */
export class VideoPieceDto {
 @IsInt() @Min(0) @Max(MAX_UPLOAD_VIDEO_BYTES) offset!: number;
 @IsString() @MaxLength(4_200_000) data!: string;
}
/** Section 56: a claim's key dates. Every field is optional; omitted keeps it, '' or null clears it. */
export class KeyDatesDto {
 @IsInt() @Min(1) version!: number;
 @optionalNullableDay('Enter when the formal claim came as a full date.') receivedOn?: string | null;
 @optionalNullableDay('Enter when the insurer was told as a full date.') insurerNotifiedOn?: string | null;
 @optionalText(120) insurerNotifiedHow?: string | null;
 @optionalNullableDay('Enter the respond-by date as a full date.') respondBy?: string | null;
 @optionalText(160) respondWhat?: string | null;
 @optionalNullableDay('Enter the next respond-by date as a full date.') nextRespondBy?: string | null;
 @optionalText(160) nextRespondWhat?: string | null;
}
/** The footage marked saved, with where it is kept (a Samsara event, say); a null note takes the mark off. */
export class FootageDto {
 @IsInt() @Min(1) version!: number;
 // Required: a note marks it saved, null takes the mark off (never just leaving it out).
 @ValidateIf((_o, v) => v !== null) @oneLine() @IsString() @MinLength(1, { message: 'Say where the footage is kept.' }) @MaxLength(200) @NoSsn() note!: string | null;
}
export class ReserveDto {
 @IsInt() @Min(1) version!: number;
 @IsOptional() @ValidateIf((_o, v) => v !== null) @Type(() => Number) @IsNumber({ maxDecimalPlaces: 2 }, { message: 'Enter an amount in dollars and cents.' }) @Min(0) @Max(99_999_999) amount!: number | null;
 @optionalNullableDay('Enter the date as a full date.') on?: string | null;
 @optionalText(160) source?: string | null;
}
export const CORRESPONDENCE_PARTIES = ['SHIPPER', 'BROKER', 'OUR_INSURER', 'OTHER_INSURER', 'OTHER_PARTY', 'ATTORNEY', 'OTHER'] as const;
export const CORRESPONDENCE_WHAT = ['FORMAL_CLAIM', 'ACKNOWLEDGEMENT', 'RESPONSE', 'DENIAL', 'DEMAND', 'COURT', 'OTHER'] as const;
/** A letter or email sent or received outside the workspace, with an optional PDF (base64); nothing is sent from here. */
export class CorrespondenceDto {
 @IsInt() @Min(1) version!: number;
 @IsIn(['RECEIVED', 'SENT']) direction!: 'RECEIVED' | 'SENT';
 @requiredDay('Enter the date as a full date.') on!: string;
 @IsIn(CORRESPONDENCE_PARTIES) party!: typeof CORRESPONDENCE_PARTIES[number];
 @IsIn(CORRESPONDENCE_WHAT) what!: typeof CORRESPONDENCE_WHAT[number];
 @money() amount?: number | null;
 @IsOptional() @text() @IsString() @MaxLength(1000) @NoSsn() note?: string;
 @IsOptional() @IsString() file?: string;
 @optionalText(160) fileName?: string;
 /** A formal claim may set Formal claim received while it is empty. */
 @IsOptional() @IsBoolean() setReceived?: boolean;
}
export class HoldDto {
 @IsInt() @Min(1) version!: number;
 @IsBoolean() on!: boolean;
 @ValidateIf(dto => dto.on) @text() @IsString() @MinLength(1, { message: 'Say why the claim is held.' }) @MaxLength(500) @NoSsn() reason?: string;
}
export class IncidentLinkDto {
 @IsInt() @Min(1) version!: number;
 // Required: an incident's id links it, null takes the link off (never just leaving it out).
 @ValidateIf((_o, v) => v !== null) @IsUUID() incidentId!: string | null;
}
export class EvidenceDto {
 @IsInt() @Min(1) version!: number;
 @IsIn(EVIDENCE_ITEMS) item!: string;
 @IsBoolean() notNeeded!: boolean;
}
export class ClaimLinkDto {
 @IsInt() @Min(1) version!: number;
 @IsOptional() @ValidateIf((_o, v) => v !== null) @IsUUID() driverId?: string | null;
 @IsOptional() @ValidateIf((_o, v) => v !== null) @IsUUID() unitId?: string | null;
 /** With a driver: also link their other claims and Telegram groups with the same typed name that aren't linked yet. */
 @IsOptional() @IsBoolean() everywhere?: boolean;
}

/**
 * One row of the one-time spreadsheet import, as text read in the browser. Limits here only bound the request: a cell
 * longer than its field, or one that looks like an SSN, is reported as a problem on its row (ClaimsImportService).
 */
export class ClaimImportRowDto {
 @IsInt() @Min(1) row!: number;
 @IsIn(CLAIM_KINDS) kind!: ClaimKind;
 @IsOptional() @IsString() @MaxLength(500) mc?: string;
 @IsOptional() @IsString() @MaxLength(500) occurredOn?: string;
 @IsOptional() @IsString() @MaxLength(1000) driver?: string;
 // A Truck column of its own, when the tab has one; otherwise "Sam 112" in the driver column says the truck.
 @IsOptional() @IsString() @MaxLength(1000) truck?: string;
 @IsOptional() @IsString() @MaxLength(1000) broker?: string;
 @IsOptional() @IsString() @MaxLength(1000) loadNumber?: string;
 @IsOptional() @IsString() @MaxLength(8000) description?: string;
 @IsOptional() @IsString() @MaxLength(500) amountClaimed?: string;
 @IsOptional() @IsString() @MaxLength(500) insurancePaid?: string;
 @IsOptional() @IsString() @MaxLength(500) driverPaid?: string;
 @IsOptional() @IsString() @MaxLength(500) brokerPaid?: string;
 @IsOptional() @IsString() @MaxLength(500) companyPaid?: string;
 @IsOptional() @IsString() @MaxLength(500) status?: string;
}
/** One row of the driver charge list (section 50 part 4, point 9), matched to a claim; fines are left out. */
export class ChargeImportRowDto {
 @IsInt() @Min(1) row!: number;
 // Generous bounds only: a cell longer than its field is a problem on its own row (matchCharges), not a refused sheet.
 @IsOptional() @IsString() @MaxLength(20000) driver?: string;
 @IsOptional() @IsString() @MaxLength(20000) truck?: string;
 @IsOptional() @IsString() @MaxLength(20000) amount?: string;
 @IsOptional() @IsString() @MaxLength(20000) date?: string;
 @IsOptional() @IsString() @MaxLength(20000) note?: string;
}
export class ChargeImportDto {
 @IsOptional() @IsString() @MaxLength(120) source?: string;
 @IsArray() @ArrayMaxSize(1000) @ValidateNested({ each: true }) @Type(() => ChargeImportRowDto) rows!: ChargeImportRowDto[];
}
export class ClaimImportDto {
 @IsOptional() @IsString() @MaxLength(120) source?: string;
 @IsArray() @ArrayMaxSize(1000) @ValidateNested({ each: true }) @Type(() => ClaimImportRowDto) rows!: ClaimImportRowDto[];
}
