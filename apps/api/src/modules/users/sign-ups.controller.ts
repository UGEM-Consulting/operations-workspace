import { Body, Controller, HttpCode, Param, ParseUUIDPipe, Post, Req } from '@nestjs/common';
import type { Request } from 'express';
import { Public, Roles } from '../auth/policy';
import type { AuthRequest } from '../auth/session';
import { clientBucket } from '../onboarding/rate-limit';
import { OpenSignUpDto, SendSignUpDto, ShareSignUpDto } from './sign-ups.dto';
import { SignUpsService } from './sign-ups.service';
import { Role } from './user.entity';
/** Section 104: sharing and cancelling a sign-up link. */
@Roles(Role.SYSTEM_ADMIN)
@Controller('users/sign-ups')
export class SignUpsController {
  constructor(private readonly signUps: SignUpsService) {}
  @Post() share(@Req() req: AuthRequest, @Body() dto: ShareSignUpDto) { return this.signUps.share(req.currentUser, dto); }
  @Post(':id/cancel') @HttpCode(200) cancel(@Req() req: AuthRequest, @Param('id', ParseUUIDPipe) id: string) { return this.signUps.cancel(req.currentUser, id); }
}
/**
 * The link's own page. Public because the person has no account yet: the secret in the body is what each route checks. They read and
 * give no session, and the Origin, CSRF and server-secret checks of every other route apply.
 */
@Public()
@Controller('sign-up')
export class SignUpController {
  constructor(private readonly signUps: SignUpsService) {}
  @Post('open') @HttpCode(200) open(@Req() req: Request, @Body() dto: OpenSignUpDto) { return this.signUps.open(dto.token, clientBucket(req)); }
  @Post('send') @HttpCode(200) send(@Req() req: Request, @Body() dto: SendSignUpDto) { return this.signUps.send(dto, clientBucket(req)); }
}
