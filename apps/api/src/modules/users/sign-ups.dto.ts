import { Transform } from 'class-transformer';
import { IsEmail, IsEnum, IsString, Matches, MaxLength, MinLength, ValidateIf } from 'class-validator';
import { StaffPassword } from './users.dto';
import { Role } from './user.entity';
/** One line: spaces at the ends and repeated ones go, line breaks too. */
const OneLine = () => Transform(({ value }: { value: unknown }) => typeof value === 'string' ? value.trim().replace(/\s+/g, ' ') : value);
const LinkSecret = () => Matches(/^[a-f0-9]{64}$/, { message: 'Open the whole link again.' });
/** Letters and digits that don't look alike when someone reads them out: no 0 O, 1 I L. The sign-up page makes the code. */
const CODE = /^[2-9A-HJKMNP-Z]{6}$/;
/** The person's code: capitals and spaces don't matter. */
export const SignUpCode = () => (target: object, key: string) => {
  Transform(({ value }: { value: unknown }) => typeof value === 'string' ? value.replace(/\s/g, '').toUpperCase() : value)(target, key);
  Matches(CODE, { message: 'The code has 6 letters and digits.' })(target, key);
};
export class ShareSignUpDto {
  @IsEnum(Role) role!: Role;
  @ValidateIf((_object, value) => value !== undefined && value !== null) @OneLine() @IsString() @MaxLength(200) note?: string | null;
}
export class OpenSignUpDto { @LinkSecret() token!: string }
export class SendSignUpDto {
  @LinkSecret() token!: string;
  @OneLine() @IsString() @MinLength(1) @MaxLength(100) firstName!: string;
  @OneLine() @IsString() @MinLength(1) @MaxLength(100) lastName!: string;
  @Transform(({ value }: { value: unknown }) => typeof value === 'string' ? value.trim().toLowerCase() : value) @IsEmail() @MaxLength(254) email!: string;
  @StaffPassword() password!: string;
  @SignUpCode() code!: string;
}
