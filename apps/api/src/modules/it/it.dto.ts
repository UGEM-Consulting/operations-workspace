import { Transform, Type } from 'class-transformer';
import { ArrayMaxSize, IsArray, IsBoolean, IsEmail, IsIn, IsInt, IsOptional, IsString, Matches, Max, MaxLength, Min, ValidateIf, ValidateNested } from 'class-validator';
import { DAY_RANGE } from '../reports/period';
import { INTERNATIONAL_PHONE_PATTERN } from '../onboarding/application-requirements';
import { EMAIL_DONE, EmailDone, NUMBER_OUTCOMES, NumberOutcome, RINGCENTRAL_OFF, RingCentralOff, REQUEST_STATUSES, RequestStatus, TASK_STATUSES, TaskStatus } from './it.entity';
import { OTHER_EMAIL_OUTCOMES, type OtherEmailOutcome } from './other-emails';
const trim=()=>Transform(({value}:{value:unknown})=>typeof value==='string'?value.trim():value);
export class TaskUpdateDto {
 @IsInt() @Min(0) version!:number;
 @IsIn(TASK_STATUSES) status!:TaskStatus;
 // Omitted keeps the recorded notes; an empty string clears them.
 @IsOptional() @trim() @IsString() @MaxLength(1000) notes?:string;
}
/** One load board seat IT set them up on (section 48): an account from the list and the sign-in email, never a password. */
export class SetupSeatDto {
 @Matches(/^[0-9a-f-]{36}$/i) accountId!: string;
 @Transform(({value})=>typeof value==='string'?value.trim().toLowerCase():value) @IsEmail({},{message:'A load board sign-in takes the sign-in email only, never a password.'}) @MaxLength(254) signInEmail!: string;
}
export class SetupSeatsDto {
 @IsArray() @ArrayMaxSize(10) @ValidateNested({each:true}) @Type(()=>SetupSeatDto) seats!: SetupSeatDto[];
}
export class ItContactDto {
 @IsInt() @Min(0) version!:number;
 @IsBoolean() workPhoneVerified!:boolean;
 // Section 44: an email or number that was someone's who left is saved only with this.
 @IsOptional() @IsBoolean() previousOwnerConfirmed?:boolean;
 @ValidateIf((_object:unknown,value:unknown)=>value!==undefined) @trim() @IsString() @MaxLength(40)
 @Matches(new RegExp(`^(?:$|${INTERNATIONAL_PHONE_PATTERN.source.slice(1,-1)})$`),{message:'The RingCentral number should have 7 to 15 digits.'}) assignedRingCentralPhoneNumber?:string;
 // Section 85: the number came from Use these (RingCentral's own), so one recorded for someone else here is refused.
 @IsOptional() @IsBoolean() fromRingCentral?:boolean;
 // Omitted keeps the recorded value; an empty string clears it.
 @Transform(({value}:{value:unknown})=>typeof value==='string'?value.trim().toLowerCase():value)
 @ValidateIf((_object:unknown,value:unknown)=>value!==undefined&&value!=='') @IsEmail() @MaxLength(254) companyEmail?:string;
 // Also optional, and never needed to finish setup. Load board fields take a sign-in email, never a password.
 @IsOptional() @trim() @Matches(/^(?:|\d{1,6})$/,{message:'The extension should be digits, up to 6.'}) ringCentralExtension?:string;
 @Transform(({value}:{value:unknown})=>typeof value==='string'?value.trim().toLowerCase():value)
 @ValidateIf((_object:unknown,value:unknown)=>value!==undefined&&value!=='') @IsEmail({},{message:'A load board sign-in takes the sign-in email only, never a password.'}) @MaxLength(254) datEmail?:string;
 @Transform(({value}:{value:unknown})=>typeof value==='string'?value.trim().toLowerCase():value)
 @ValidateIf((_object:unknown,value:unknown)=>value!==undefined&&value!=='') @IsEmail({},{message:'A load board sign-in takes the sign-in email only, never a password.'}) @MaxLength(254) truckstopEmail?:string;
}
export class ItQueueDto {
 @Type(()=>Number) @IsInt() @Min(1) @Max(100000) page=1;
 @Type(()=>Number) @IsInt() @Min(1) @Max(50) pageSize=20;
 @IsIn(['ALL',...REQUEST_STATUSES]) status:RequestStatus|'ALL'='ALL';
 @trim() @IsString() @MaxLength(100) search='';
}
/** A task on a request about company accounts. Closing an email records what IT did with it (section 40), closing a number what it turned off (section 95). */
export class AccountTaskDto extends TaskUpdateDto {
 @IsOptional() @IsIn(EMAIL_DONE) emailDone?:EmailDone;
 @IsOptional() @IsArray() @ArrayMaxSize(4) @IsIn(RINGCENTRAL_OFF,{each:true}) ringCentralOff?:RingCentralOff[];
}
/** A removal task. Google Workspace records what IT did with the account; RingCentral what was turned off (section 40). */
/** Section 71 part B: ticking a follow-up after a removal, against the version the page showed. */
export class FollowUpDoneDto {
 @IsInt() @Min(0) version!:number;
}
/** Section 84: IT recorded that it ended one load board seat; the removal's version only. */
export class RemovalSeatDto {
 @IsInt() @Min(0) version!:number;
}
/** Section 88: what IT did by hand with one email at another company, or a kept one's password changed (or that taken back). */
export class OtherEmailDto {
 @IsInt() @Min(0) version!:number;
 @IsIn(OTHER_EMAIL_OUTCOMES) outcome!:OtherEmailOutcome;
}
/** Section 95: every part IT has turned off for one number at another company; none opens it again. */
export class OtherNumberDto {
 @IsInt() @Min(0) version!:number;
 @IsArray() @ArrayMaxSize(4) @IsIn(RINGCENTRAL_OFF,{each:true}) ringCentralOff!:RingCentralOff[];
}
export class RemovalTaskDto extends TaskUpdateDto {
 @IsOptional() @IsIn(EMAIL_DONE) emailDone?:EmailDone;
 @IsOptional() @IsArray() @ArrayMaxSize(4) @IsIn(RINGCENTRAL_OFF,{each:true}) ringCentralOff?:RingCentralOff[];
 // An older page still sends what happens to the number; it's accepted and no longer recorded.
 @IsOptional() @IsIn(NUMBER_OUTCOMES) numberOutcome?:NumberOutcome;
}
/** IT tasks: setups and removals in one list. Open is every unfinished task; Setup and Removal the open ones of each, due removals only; Scheduled the removals not due yet. */
export const TASK_VIEWS=['board','help','today','overdue','open','setup','signin','leave','accounts','seats','removal','scheduled','finished','all'] as const;
export class ItTasksDto {
 @Type(()=>Number) @IsInt() @Min(1) @Max(100000) page=1;
 // The board (section 73) shows every card at once: up to 200.
 @Type(()=>Number) @IsInt() @Min(1) @Max(200) pageSize=20;
 @IsIn(TASK_VIEWS) view:typeof TASK_VIEWS[number]='open';
 @trim() @IsString() @MaxLength(100) search='';
 // Team lead sign-ins are listed only for pages that know them ('1'), so an older page never meets a row it can't read.
 @IsOptional() @IsIn(['1']) signIns?:'1';
 // Suspends and restores for someone on leave (section 35), the same way: only pages that know them ask.
 @IsOptional() @IsIn(['1']) leave?:'1';
 // Requests about company accounts (section 33): close one, or a move's new accounts.
 @IsOptional() @IsIn(['1']) accounts?:'1';
 // Load board seat requests (section 48); an older page sends none and never sees them.
 @IsOptional() @IsIn(['1']) seats?:'1';
 // IT help requests from Telegram (section 69); an older page sends none and never sees them.
 @IsOptional() @IsIn(['1']) help?:'1';
 // From Reports (section 62): checklists finished between two US Eastern days (sign-ins aren't checklists), of one kind, and
 // removals finished after their day (the day access had to be removed now, else the last day).
 @IsOptional() @Matches(DAY_RANGE) finished?:string;
 @IsOptional() @IsIn(['SETUP','REMOVAL']) kind?:'SETUP'|'REMOVAL';
 @IsOptional() @IsIn(['1']) late?:'1';
 // Help numbers on Reports (section 73) open IT tasks › Help with the same filter: opened between two days, what it was
 // about, where it came from, and how it closed.
 @IsOptional() @Matches(DAY_RANGE) opened?:string;
 @IsOptional() @IsIn(['EMAIL','RINGCENTRAL','LOAD_BOARD','DEVICE','SIGN_IN','OTHER','NONE']) helpKind?:string;
 @IsOptional() @IsIn(['FORWARD','MANUAL','GROUP','MENTION','PRIVATE','KEYWORD','CODRIVER']) helpSource?:string;
 @IsOptional() @IsIn(['FIXED','AUTO','NOT_IT','NOTHING','MANAGER','OPEN']) helpClosed?:string;
}
