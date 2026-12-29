import { ItModule } from './modules/it/it.module';
import { GoogleModule } from './modules/google/google.module';
import { RingCentralModule } from './modules/ringcentral/ringcentral.module';
import { GoogleConnectionsModule } from './modules/google/google-connections';
import { RingCentralConnectionsModule } from './modules/ringcentral/ringcentral-connections';
import { DocumentsModule } from './modules/documents/documents.module';
import { OnboardingModule } from './modules/onboarding/onboarding.module';
import { AuthModule } from './modules/auth/auth.module';
import { Module } from '@nestjs/common';
import { ConfigModule, ConfigService } from '@nestjs/config';
import { TypeOrmModule } from '@nestjs/typeorm';
import { validateEnvironment } from './config/environment';
import { databaseOptions } from './database/options';
import { HealthModule } from './modules/health/health.module';
import { SystemHealthModule } from './modules/health/system-health';
import { WorkspaceModule } from './modules/workspace/workspace.module';
import { ReportsModule } from './modules/reports/reports.module';
import { ListsModule } from './modules/lists/lists.module';
import { DispatchModule } from './modules/dispatch/dispatch.module';
import { LoadBoardsModule } from './modules/load-boards/load-boards.module';
import { CompanyAccountsModule } from './modules/company-accounts/company-accounts.module';
import { SafetyModule } from './modules/safety/safety.module';
import { RetentionModule } from './modules/retention/retention.module';
import { SearchModule } from './modules/search/search.module';
import { AnnouncementsModule } from './modules/announcements/announcements.module';
import { ViewModule } from './modules/view/view.module';
import { RegisterSaysModule } from './modules/register-says/register-says';
import { InsuranceModule } from './modules/insurance/insurance.module';
import { LoadRecoveryModule } from './modules/load-recovery/load-recovery.module';
@Module({ imports: [
  ConfigModule.forRoot({ isGlobal: true, validate: validateEnvironment }),
  TypeOrmModule.forRootAsync({ inject: [ConfigService], useFactory: (config: ConfigService) => ({
    ...databaseOptions(validateEnvironment({ NODE_ENV: config.get('NODE_ENV'), PORT: config.get('PORT'),
      DATABASE_URL: config.get('DATABASE_URL'), DATABASE_SSL: config.get('DATABASE_SSL'),
      CORS_ORIGINS: config.get('CORS_ORIGINS'), SESSION_SECRET: config.get('SESSION_SECRET'), BFF_SHARED_SECRET: config.get('BFF_SHARED_SECRET'), WEB_ORIGIN: config.get('WEB_ORIGIN'), SESSION_TTL_SECONDS: config.get('SESSION_TTL_SECONDS'),
      DEPLOYMENT_PURPOSE: config.get('DEPLOYMENT_PURPOSE'), PHONE_HASH_KEY: config.get('PHONE_HASH_KEY') })), retryAttempts: 3,
  }) }), LoadRecoveryModule, HealthModule, SystemHealthModule, AuthModule, OnboardingModule, ItModule, RegisterSaysModule, DocumentsModule, WorkspaceModule, ReportsModule, ListsModule, LoadBoardsModule, CompanyAccountsModule, DispatchModule, SafetyModule, RetentionModule, SearchModule, AnnouncementsModule, ViewModule, InsuranceModule, GoogleModule, GoogleConnectionsModule, RingCentralModule, RingCentralConnectionsModule,
] })
export class AppModule {}
