import { TeamLeadSignIn } from '../modules/dispatch/lead-sign-in';
import { ItOnboardingRequest, ItOnboardingTask, ItOnboardingActivity, PortalNotification, ItRemovalRequest, ItRemovalTask, ItRemovalActivity, ItLeaveRequest, ItLeaveTask, ItLeaveActivity } from '../modules/it/it.entity';
import { Invitation, DispatcherApplication, ApplicantChallenge, ApplicationActivity, ApplicationReview, ApplicationSubmission, ApplicationManagerChange } from '../modules/onboarding/entities';
import { User } from '../modules/users/user.entity';
import { StaffSignUp } from '../modules/users/sign-up.entity';
import { StaffMfa, StaffRecoveryCode, StaffSecurityEvent, StaffSecuritySettings } from '../modules/auth/mfa.entity';
import { ApplicantPhoto, CompanyDocument, DocumentSignature, DocumentView, StaffSavedSignature } from '../modules/documents/documents.entity';
import { ApplicantUpdateDelivery, ApplicantUpdateSettings, TelegramLinkToken, TelegramPollState, StaffTelegramLink, StaffTelegramLinkToken, NotificationDelivery } from '../modules/updates/updates.entity';
import { JobTitle, ListEvent, Mc } from '../modules/lists/lists.entity';
import { LoadBoardAccount, LoadBoardSeat, LoadBoardSeatRequest } from '../modules/load-boards/load-boards.entity';
import { CompanyAccount } from '../modules/company-accounts/company-accounts.entity';
import { MemberPhoto } from '../modules/documents/member-photos';
import { ItAccountActivity, ItAccountRequest, ItAccountTask } from '../modules/company-accounts/account-requests.entity';
import { DispatchEvent, DispatchMember, ExistingMemberRecord, MemberOtherName, MemberPaperDocument, MemberStartDateChange, MemberAssignment, MemberContact, MemberNotice, MemberSupportLink, PromotionRequest, Team, MemberLeave, MemberDetailCorrection, DriverLeaveCover, MemberSharedAccount } from '../modules/dispatch/dispatch.entity';
import { DriverConsentDocument, DriverConsentSignature, DriverConsentView } from '../modules/safety/consent.entity';
import { DriverNoticeLetter } from '../modules/safety/notice-letter.entity';
import { Driver, DriverApplication, DriverAssignment, DriverTelegramLink, DriverTelegramLinkToken, DriverChallenge, DriverClearanceItem, DriverDocument, DriverEvent, DriverLink, DriverOwner, DriverPreviousEmployer, DriverReport, DriverReview, DriverScreeningCheck } from '../modules/safety/safety.entity';
import { join } from 'node:path';
import type { DataSourceOptions } from 'typeorm';
import type { Environment } from '../config/environment';
export function databaseOptions(env: Environment): DataSourceOptions {
  return {
    type: 'postgres', uuidExtension: 'pgcrypto', installExtensions: false, url: env.DATABASE_URL,
    ssl: env.DATABASE_SSL ? { rejectUnauthorized: true } : false,
    synchronize: false, migrationsRun: false, entities: [StaffSignUp, MemberSharedAccount, DriverLeaveCover, MemberPhoto, ItAccountRequest, ItAccountTask, ItAccountActivity, CompanyAccount, LoadBoardAccount, LoadBoardSeat, LoadBoardSeatRequest, MemberOtherName, MemberLeave, MemberDetailCorrection, ItLeaveRequest, ItLeaveTask, ItLeaveActivity, DriverNoticeLetter, TeamLeadSignIn, ExistingMemberRecord, MemberPaperDocument, MemberStartDateChange, User, Invitation, DispatcherApplication, ApplicantChallenge, ApplicationActivity, ApplicationReview, ApplicationSubmission, ItOnboardingRequest, ItOnboardingTask, ItOnboardingActivity, PortalNotification, ItRemovalRequest, ItRemovalTask, ItRemovalActivity, ApplicationManagerChange, CompanyDocument, ApplicantPhoto, DocumentSignature, DocumentView, StaffSavedSignature, StaffMfa, StaffRecoveryCode, StaffSecurityEvent, StaffSecuritySettings, ApplicantUpdateSettings, TelegramLinkToken, ApplicantUpdateDelivery, TelegramPollState, StaffTelegramLink, StaffTelegramLinkToken, NotificationDelivery, Mc, JobTitle, ListEvent, DispatchMember, Team, MemberAssignment, DispatchEvent, MemberNotice, MemberContact, MemberSupportLink, PromotionRequest, Driver, DriverOwner, DriverEvent, DriverLink, DriverChallenge, DriverApplication, DriverDocument, DriverScreeningCheck, DriverReport, DriverReview, DriverConsentDocument, DriverConsentView, DriverConsentSignature, DriverClearanceItem, DriverPreviousEmployer, DriverAssignment, DriverTelegramLink, DriverTelegramLinkToken],
    migrations: [join(__dirname, 'migrations', '*{.ts,.js}')],
    // JIT off (Dec 11, 2026): the workspace's queries are small, but some (IT tasks' list and counts) are estimated costly
    // enough for PostgreSQL to compile them first, which takes seconds on a small hosted server, hits the 4-second statement
    // limit and slows every other connection. Compiling never pays off for queries this size.
    extra: { connectionTimeoutMillis: 5000, statement_timeout: 4000, max: 10, options: '-c jit=off' },
  };
}
