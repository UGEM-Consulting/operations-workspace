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

/** Section 67: an administrator confirms they checked with the person before unlocking or forgetting their devices. */
export class ConfirmedDto { @Equals(true) confirmed!: true; }
/** Unlock (section 92 slice 3). codes: whether the page showed a lock after wrong codes; an older page shows no other kind and sends nothing. */
export class UnlockDto extends ConfirmedDto { @IsOptional() @IsBoolean() codes?: boolean; }
/** Section 92 slice 2. confirmed: the page can show the new password; an older page sends nothing and the reset makes none. */
export class ResetTwoStepDto {
  @IsOptional() @Equals(true) confirmed?: true;
  // Go on although someone else just made a password.
  @IsOptional() @Equals(true) again?: true;
}
