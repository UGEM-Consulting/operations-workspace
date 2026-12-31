import { Module } from '@nestjs/common';
import { EmailModule } from '../email/email.module';
import { APP_GUARD } from '@nestjs/core';
import { AuthGuard } from './auth.guard';
import { AuthController } from './auth.controller';
import { AuthService } from './auth.service';
import { MfaController } from './mfa.controller';
import { MfaService } from './mfa.service';
import { SecurityHistoryService } from './security-history';
import { UsersController } from '../users/users.controller';
import { UsersService } from '../users/users.service';
import { SignUpController, SignUpsController } from '../users/sign-ups.controller';
import { SignUpsService } from '../users/sign-ups.service';
import { UpdatesModule } from '../updates/updates.module';
import { AdministratorChanges } from './administrator-changes';
import { SecureAccountController, SecureAccountService } from './secure-account';
import { GoogleOidc } from './google-oidc';
import { GoogleSignInController, GoogleSignInService } from './google-sign-in';
@Module({ imports: [EmailModule, UpdatesModule], controllers: [AuthController, MfaController, SignUpsController, SignUpController, UsersController, SecureAccountController, GoogleSignInController], providers: [AuthService, MfaService, SecurityHistoryService, UsersService, SignUpsService, AdministratorChanges, SecureAccountService, GoogleOidc, GoogleSignInService, { provide: APP_GUARD, useClass: AuthGuard }], exports: [MfaService] })
export class AuthModule {}
