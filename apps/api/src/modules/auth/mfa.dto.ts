import { applyDecorators } from '@nestjs/common';
import { IsBoolean, IsEnum, IsOptional, IsString, Matches, MaxLength, Equals } from 'class-validator';
import { MfaMethod, MfaPolicy } from './mfa.entity';
export class MfaCodeDto {
  // Six-digit authenticator code or an XXXXX-XXXXX recovery code.
  @IsString() @MaxLength(20) @Matches(/^[\s0-9A-Za-z-]{6,20}$/) code!: string;
}
// The sign-in code, and whether to skip it on this device for 30 days (never for administrators or a recovery code).
export class MfaVerifyDto extends MfaCodeDto { @IsOptional() @IsBoolean() trustDevice?: boolean; }
export class MfaPolicyDto { @IsEnum(MfaPolicy) mfaRequiredFor!: MfaPolicy; }
// Older clients send no body and get an authenticator app.
export class MfaEnrolmentDto { @IsOptional() @IsEnum(MfaMethod) method?: MfaMethod; }
export class MfaChallengeDto { @IsOptional() @IsBoolean() resend?: boolean; }
// Starting a new authenticator: a current or recovery code, which may be left out just after a recovery-code sign-in.
export class MfaReplacementDto {
  @IsOptional() @IsString() @MaxLength(20) @Matches(/^[\s0-9A-Za-z-]{6,20}$/) code?: string;
}
// Confirming it: the new authenticator's first code, for the setup that was shown (replacementId from the start).
export class MfaReplacementConfirmDto extends MfaCodeDto {
  @IsString() @Matches(/^[0-9a-f]{32}$/) replacementId!: string;
}

/** Section 92 slice 4: the administrator's own authenticator code, needed when the account is an administrator's. Never a recovery code. */
export const AdministratorCode = () => applyDecorators(IsOptional(), IsString(), Matches(/^\s*[0-9]{6}\s*$/, { message: 'Enter the 6-digit code from your own authenticator app.' }));
/** Unlinking someone's Google account. */
export class AdministratorCodeDto { @AdministratorCode() code?: string; }
/** Section 67: an administrator confirms they checked with the person before unlocking. */
export class ConfirmedDto { @Equals(true) confirmed!: true; }
export class SignOutEverywhereDto extends ConfirmedDto { @AdministratorCode() code?: string; }
/** Unlock (section 92 slice 3). codes: whether the page showed a lock after wrong codes. */
export class UnlockDto extends ConfirmedDto { @IsBoolean({ message: 'Reload the page to unlock.' }) codes!: boolean; }
/** Section 92 slice 2. confirmed: the page can show the new password; one open since before it could not, and sends nothing. */
export class ResetTwoStepDto {
  @Equals(true, { message: 'Reload the page: a reset now makes a new password too.' }) confirmed!: true;
  @AdministratorCode() code?: string;
  // Go on although someone else just made a password.
  @IsOptional() @Equals(true) again?: true;
}
