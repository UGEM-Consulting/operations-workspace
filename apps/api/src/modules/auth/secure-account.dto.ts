import { Type } from 'class-transformer';
import { Equals, IsISO8601, IsObject, IsOptional, ValidateNested } from 'class-validator';
import { AdministratorCode } from './mfa.dto';
/** What stays connected, each with the time it last changed as the dialog showed it. */
export class KeepDto {
  @IsOptional() @IsISO8601() google?: string;
  @IsOptional() @IsISO8601() telegram?: string;
  @IsOptional() @IsISO8601() twoStep?: string;
}
export class SecureAccountDto {
  @IsObject() @ValidateNested() @Type(() => KeepDto) keep!: KeepDto;
  // Go on although someone else just made a password.
  @IsOptional() @Equals(true) again?: true;
  @AdministratorCode() code?: string;
}
