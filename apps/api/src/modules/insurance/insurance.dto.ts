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
export const CLAIM_STATUSES = ['OPEN', 'FILED', 'SETTLED', 'CLOSED', 'DISMISSED'] as const;
export type ClaimStatus = typeof CLAIM_STATUSES[number];
export const PAYERS = ['INSURANCE', 'DRIVER', 'BROKER', 'COMPANY'] as const;
export const CHARGE_DECISIONS = ['UNDECIDED', 'CHARGE', 'NO_CHARGE', 'CANT_CHARGE'] as const;
/** What each kind needs before it can be filed (section 50, part 4). */
export const EVIDENCE: Record<ClaimKind, readonly string[]> = {
 CARGO: ['PHOTOS', 'BOL', 'FORMAL_CLAIM', 'INVOICE'],
 AUTO_LIABILITY: ['PHOTOS', 'OTHER_PARTY', 'POLICE_REPORT'],
 OWN_EQUIPMENT: ['PHOTOS', 'REPAIR_QUOTE'],
};
export const EVIDENCE_ITEMS = ['PHOTOS', 'BOL', 'FORMAL_CLAIM', 'INVOICE', 'OTHER_PARTY', 'POLICE_REPORT', 'REPAIR_QUOTE', 'OTHER'] as const;
/** What a file may show (section 72): the evidence items, and a rate confirmation, which no kind needs before filing (the user's decision, Dec 10). */
export const FILE_ITEMS = [...EVIDENCE_ITEMS, 'RATE_CONFIRMATION'] as const;
/** Section 72: a video added on the claim page, MP4 or MOV, up to 250 MB (262,144,000 bytes). */
export const VIDEO_UPLOAD_TYPES = ['video/mp4', 'video/quicktime'] as const;
export const MAX_UPLOAD_VIDEO_BYTES = 250 * 1024 * 1024, MAX_UPLOADED_VIDEOS = 10;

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
export class ChargeDto {
 @IsInt() @Min(1) version!: number;
 @IsIn(CHARGE_DECISIONS) decision!: typeof CHARGE_DECISIONS[number];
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
