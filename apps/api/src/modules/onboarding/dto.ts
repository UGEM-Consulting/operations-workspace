import { INTERNATIONAL_PHONE_PATTERN } from './application-requirements';
import { VERIFICATION_CODE_PATTERN } from './verification-code';
import { APPLICATION_STATUSES, MORE_TIME_DAYS, REQUESTABLE_ITEMS, ApplicationStatus, RequestableItem, DecisionType } from './entities';
import { CountersignatureDto } from '../documents/documents.dto';
import { SUPPORT_TYPES, type SupportType } from '../dispatch/dispatch.entity';
import { SUPPORT_IT_ITEM_KEYS, type SupportItItem } from '../it/it.entity';
import { Type, Transform } from 'class-transformer';
import { ArrayMaxSize, ArrayUnique, IsArray, IsIn, IsOptional, Equals, IsBoolean, IsEmail, IsInt, IsObject, IsString, IsUUID, Matches, Max, MaxLength, Min, MinLength, ValidateIf, ValidateNested, IsISO8601 } from 'class-validator';
import { DAY_RANGE } from '../reports/period';
const optional = () => ValidateIf((_object: unknown, value: unknown) => value !== undefined);
const trim = () => Transform(({ value }: { value: unknown }) => typeof value === 'string' ? value.trim() : value);
export class CreateInvitationDto {
 @Transform(({ value }: { value: unknown }) => typeof value === 'string' ? value.trim().toLowerCase() || undefined : value) @optional() @IsEmail() @MaxLength(254) email?: string;
 @optional() @trim() @IsString() @MinLength(1) @MaxLength(150) mcName?: string;
 @optional() @trim() @IsString() @MinLength(1) @MaxLength(150) teamLead?: string;
 @optional() @trim() @IsString() @MinLength(1) @MaxLength(100) jobTitle?: string;
 // A support skips the employment questions and has no IT setup; supportsMemberId is the dispatcher they assist, or supportsTeamId the whole team.
 @optional() @IsIn(['DISPATCHER','SUPPORT']) position?: 'DISPATCHER' | 'SUPPORT';
 @optional() @IsIn(SUPPORT_TYPES) supportType?: SupportType;
 @optional() @IsUUID() supportsMemberId?: string;
 @optional() @IsUUID() supportsTeamId?: string;
 @IsInt() @Min(1) @Max(30) expirationDays = 7;
 @IsBoolean() telegramRequired = false;
 // An administrator may make another active manager responsible; omitted means whoever creates it.
 @optional() @IsUUID() managerId?: string;
}
/** Hand an application (and its invitation) to another responsible manager, with an optional note for the history. */
export class ChangeManagerDto {
 @IsUUID() managerId!: string;
 @optional() @trim() @IsString() @MaxLength(500) note?: string;
}
export class BeginVerificationDto {
 @Transform(({ value }: { value: unknown }) => typeof value === 'string' ? value.trim().toLowerCase() : value) @IsEmail() @MaxLength(254) email!: string;
 @optional() @IsString() @Matches(/^[a-f0-9]{64}$/) token?: string;
 @optional() @IsUUID() applicationId?: string;
}
export class VerifyApplicantDto {
 @IsUUID() challengeId!: string;
 @IsString() @Matches(VERIFICATION_CODE_PATTERN) code!: string;
}
export class DraftDto {
 @IsInt() @Min(0) version!: number;
 @optional() @trim() @IsString() @MaxLength(100) firstName?: string;
 @optional() @trim() @IsString() @MaxLength(100) lastName?: string;
 @ValidateIf((_object: unknown, value: unknown) => value !== undefined && value !== '') @trim() @IsString() @Matches(INTERNATIONAL_PHONE_PATTERN) @MaxLength(40) personalPhoneNumber?: string;
 @ValidateIf((_object: unknown, value: unknown) => value !== undefined && value !== '') @trim() @IsString() @Matches(INTERNATIONAL_PHONE_PATTERN) @MaxLength(40) workPhoneNumber?: string;
 @optional() @trim() @IsString() @MaxLength(100) preferredAmericanFirstName?: string;
 @optional() @trim() @IsString() @MaxLength(100) preferredAmericanLastName?: string;
 @optional() @trim() @IsString() @MaxLength(100) telegram?: string;
 @optional() @trim() @IsString() @MaxLength(150) mcName?: string;
 @optional() @trim() @IsString() @MaxLength(150) teamLead?: string;
 @optional() @trim() @IsString() @MaxLength(100) jobTitle?: string;
}
export class SubmitDto extends DraftDto {
 @trim() @IsString() @MinLength(1) @MaxLength(100) declare firstName: string;
 @trim() @IsString() @MinLength(1) @MaxLength(100) declare lastName: string;
 @trim() @IsString() @Matches(INTERNATIONAL_PHONE_PATTERN) declare personalPhoneNumber: string;
 @trim() @IsString() @MinLength(1) @MaxLength(100) declare preferredAmericanFirstName: string;
 @trim() @IsString() @MinLength(1) @MaxLength(100) declare preferredAmericanLastName: string;
 @Equals(true) accurate!: boolean;
}

export class EmploymentAssignmentsDto {
 @trim() @IsString() @MinLength(1) @MaxLength(150) mcName!: string;
 @trim() @IsString() @MinLength(1) @MaxLength(150) teamLead!: string;
 @trim() @IsString() @MinLength(1) @MaxLength(100) jobTitle!: string;
}
export class ReviewDto {
 // Approving a support: the dispatcher or whole team they assist (defaults to the one on the invitation), and what they're called.
 @optional() @IsUUID() supportsMemberId?: string;
 @optional() @IsUUID() supportsTeamId?: string;
 @optional() @IsIn(SUPPORT_TYPES) supportType?: SupportType;
 // Approving a support or updater may also ask IT to set some of these up for them (section 32); nothing by default.
 @optional() @IsArray() @ArrayMaxSize(SUPPORT_IT_ITEM_KEYS.length) @ArrayUnique() @IsIn(SUPPORT_IT_ITEM_KEYS, { each: true }) itSetup?: SupportItItem[];
 @IsInt() @Min(0) version!: number;
 @IsIn(['APPROVE','REQUEST_CHANGES','REJECT']) decisionType!: DecisionType;
 @optional() @trim() @IsString() @MaxLength(2000) reason?: string;
 @IsArray() @ArrayMaxSize(REQUESTABLE_ITEMS.length) @ArrayUnique() @IsIn(REQUESTABLE_ITEMS, { each: true }) requestedFields: RequestableItem[] = [];
 @IsBoolean() confirmed = false;
 @IsBoolean() employmentConfirmed = false;
 @optional() @IsObject() @ValidateNested() @Type(() => EmploymentAssignmentsDto) employment?: EmploymentAssignmentsDto;
 // The approving manager's NDA countersignature; required when the applicant signed an NDA.
 @optional() @IsObject() @ValidateNested() @Type(() => CountersignatureDto) countersignature?: CountersignatureDto;
 // Already here (section 37): approving someone whose phone matches a person here now needs differentPerson; one who left
 // and is coming back names that record, which the new one links to. The web sends these only when the detail listed matches.
 @optional() @IsBoolean() differentPerson?: boolean;
 // Section 67 part 2: a new dispatcher's first day (US Eastern, YYYY-MM-DD), so IT setup is due the day before.
 @optional() @Matches(/^\d{4}-\d{2}-\d{2}$/) firstDay?: string;
 @optional() @IsUUID() returningMemberId?: string;
}
export class ApplicationQueryDto {
 @Type(() => Number) @IsInt() @Min(1) @Max(100000) page = 1;
 @Type(() => Number) @IsInt() @Min(1) @Max(50) pageSize = 20;
 @IsIn(['ALL', 'AWAITING_REVIEW', ...APPLICATION_STATUSES]) status: ApplicationStatus | 'ALL' | 'AWAITING_REVIEW' = 'ALL';
 @trim() @IsString() @MaxLength(100) search = '';
 @IsIn(['updatedAt','submittedAt','name','status']) sort = 'updatedAt';
 @IsIn(['ASC','DESC']) direction: 'ASC' | 'DESC' = 'DESC';
 // From Reports (section 62): applications with a decision of this kind made between two US Eastern days ("2026-10-01..2026-12-31").
 @IsOptional() @IsIn(['APPROVE','REQUEST_CHANGES','REJECT']) decision?: 'APPROVE' | 'REQUEST_CHANGES' | 'REJECT';
 @IsOptional() @Matches(DAY_RANGE) decided?: string;
}
/** How the applicant wants to hear about decisions; at least one channel. */
export class UpdatePreferencesDto {
 @IsBoolean() email!: boolean;
 @IsBoolean() telegram!: boolean;
}
/** Give a returning applicant more time (section 42): days from now. */
export class MoreTimeDto {
 @IsIn(MORE_TIME_DAYS) days!: typeof MORE_TIME_DAYS[number];
}
/** Reset a returning applicant's daily code limit (section 42, administrators): they confirm the applicant asked. */
export class ResetCodeLimitDto {
 @Equals(true, { message: 'Confirm the applicant asked you for a new code.' }) confirmed!: true;
}
/** Create with options checks the expected email as the manager types it (section 82). */
export class ExpectedEmailDto {
 @Transform(({ value }: { value: unknown }) => typeof value === 'string' ? value.trim().toLowerCase() : value) @IsEmail() @MaxLength(254) email!: string;
}
/** Let them send… names the stop the manager saw (its time), so a link that changed meanwhile is refused as stale (section 82). */
export class LetThroughDto {
 @IsISO8601() seenAt!: string;
}
