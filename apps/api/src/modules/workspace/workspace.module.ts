import { Controller, Get, Module, Req } from '@nestjs/common';
import { Roles, STAFF } from '../auth/policy';
import { AuthRequest } from '../auth/session';
import { ItModule } from '../it/it.module';
import { ItService, NOTICE_ROLES } from '../it/it.service';
import { OnboardingModule } from '../onboarding/onboarding.module';
import { ReviewService } from '../onboarding/review.service';
import { CLAIMS_ROLES, Role } from '../users/user.entity';
import { LoadRecoveryModule } from '../load-recovery/load-recovery.module';
import { LoadRecoveryService } from '../load-recovery/load-recovery.service';
import { InsuranceModule } from '../insurance/insurance.module';
import { ClaimReportsService } from '../insurance/claim-reports';
import { InsuranceRemindersService } from '../insurance/reminders';
import { DispatchModule } from '../dispatch/dispatch.module';
import { PromotionsService } from '../dispatch/promotions.service';
import { SafetyModule } from '../safety/safety.module';
import { ScreeningService } from '../safety/screening.service';
import { SafetyService } from '../safety/safety.service';
import { AnnualReviewService } from '../safety/annual-review.service';
import { TestingService } from '../safety/testing.service';
import { IncidentService } from '../safety/incident.service';
import { SAFETY_ROLES } from '../safety/driver-records';

/**
 * Work waiting for the signed-in person, for the sidebar and the notification bell. Each count reuses its feature's own
 * scoping (assigned applications, approved IT requests, own notifications); roles without access get no entry.
 */
@Controller('workspace')
@Roles(...STAFF)
class WorkspaceController {
  constructor(private readonly recoveries: LoadRecoveryService, private readonly insurance: InsuranceRemindersService, private readonly reports: ClaimReportsService, private readonly reviews: ReviewService, private readonly it: ItService, private readonly promotions: PromotionsService, private readonly screening: ScreeningService, private readonly safety: SafetyService, private readonly annual: AnnualReviewService, private readonly testing: TestingService, private readonly incidents: IncidentService) {}
  @Get('counts')
  async counts(@Req() req: AuthRequest) {
    const user = req.currentUser;
    const reviewer = [Role.SYSTEM_ADMIN, Role.DISPATCHER_MANAGER, Role.GENERAL_MANAGER].includes(user.role);
    const itStaff = [Role.SYSTEM_ADMIN, Role.IT_SPECIALIST, Role.GENERAL_MANAGER].includes(user.role);
    const [summary, openIt, unread, promotions, drivers, recoveries] = await Promise.all([reviewer ? this.reviews.summary(user) : null, itStaff ? this.it.openCount(user) : null, NOTICE_ROLES.includes(user.role) ? this.it.unreadCount(user) : null, reviewer ? this.promotions.pendingCount() : null, this.screening.waitingCount(user), this.recoveries.waitingCount(user)]);
    const navigation: Record<string, number> = {};
    if (summary) navigation.applications = summary.awaitingReview;
    if (openIt !== null) navigation.it = openIt;
    if (promotions !== null) navigation.promotions = promotions;
    if (drivers !== null) navigation.drivers = drivers;
    // Section 98: new reports and amounts to approve, for those who work on them; the others have no number.
    if (recoveries !== null) navigation.loadrecovery = recoveries;
    if (SAFETY_ROLES.includes(user.role)) {
      const [expiring, due, tests, incidents] = await Promise.all([this.safety.expiringCount(), this.annual.due(), this.testing.attentionFor(user), this.incidents.attention()]);
      navigation.expiring = expiring + due.items.length + tests.length + incidents.length;
    }
    // Claim reports from Telegram waiting for the claims manager (section 50); possible claims from keywords don't count.
    if (CLAIMS_ROLES.includes(user.role)) {
      navigation.claimreports = (await this.reports.counts()).waiting;
      // What a reminder is about, also for a manager not on Telegram: COIs and policies expired or expiring within 30 days.
      const expiring = await this.insurance.counts();
      navigation.companydocs = expiring.coi; navigation.policies = expiring.policies;
    }
    return { navigation, unreadNotifications: unread };
  }
}
@Module({ imports: [OnboardingModule, ItModule, DispatchModule, SafetyModule, InsuranceModule, LoadRecoveryModule], controllers: [WorkspaceController] })
export class WorkspaceModule {}
