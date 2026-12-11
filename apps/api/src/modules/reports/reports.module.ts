import { BadRequestException, Controller, ForbiddenException, Get, Injectable, Module, Query, Req } from '@nestjs/common';
import { IsDateString, IsIn, IsOptional, IsUUID, Matches } from 'class-validator';
import { DataSource } from 'typeorm';
import { Roles } from '../auth/policy';
import type { AuthRequest } from '../auth/session';
import { ledTeams } from '../dispatch/create-member';
import { AnnualReviewService } from '../safety/annual-review.service';
import { CLEARERS } from '../safety/clearance.service';
import { SafetyModule } from '../safety/safety.module';
import { CLAIMS_ROLES, Role, type User } from '../users/user.entity';
import { dispatchReport, loadDispatch, starting } from './dispatch-report';
import { insuranceReport, loadInsurance } from './insurance-report';
import { itReport, loadIt } from './it-report';
import { lossRun } from './loss-run';
import { CLAIM_KINDS } from '../insurance/insurance.dto';
import { daysBetween, easternDay, range, type Range } from './period';
import { loadSafety, safetyReport, type SafetyScope } from './safety-report';

/**
 * Section 62 (approved by the user Dec 9, 2026): Reports, one tab per department, counts and totals only. Each person sees the
 * tabs their role allows (reportTabs, copied to the web's features/reports/types.ts and demo/access.ts): the GM and administrators
 * every tab and the Overview; dispatch managers Onboarding and Dispatch, a team lead only the teams they lead; Safety roles
 * Safety (scoped by role); IT specialists IT; the claims roles Insurance. View only accounts get none. The service decides
 * scope from PostgreSQL on every request; nothing here lists people.
 */
export type ReportTab = 'overview' | 'dispatch' | 'safety' | 'it' | 'insurance';
const EVERYTHING = [Role.SYSTEM_ADMIN, Role.GENERAL_MANAGER];
export function reportTabs(role: Role): ReportTab[] {
 if (EVERYTHING.includes(role)) return ['overview', 'dispatch', 'safety', 'it', 'insurance'];
 const tabs: ReportTab[] = [];
 if (role === Role.DISPATCHER_MANAGER || role === Role.TEAM_LEAD) tabs.push('dispatch');
 if ([Role.SAFETY_MANAGER, Role.SAFETY_LEAD, Role.SAFETY_STAFF].includes(role)) tabs.push('safety');
 if (role === Role.IT_SPECIALIST) tabs.push('it');
 if (CLAIMS_ROLES.includes(role)) tabs.push('insurance');
 return tabs;
}
export const REPORT_ROLES = Object.values(Role).filter(role => reportTabs(role).length > 0);

const DAY = /^\d{4}-\d{2}-\d{2}$/;
/** Section 56: the loss run's MC, policy period (its first and last day: two years may start on the same day) and kind; any left out takes the first. */
export class LossRunQueryDto {
 @IsOptional() @IsUUID() mcId?: string;
 @IsOptional() @Matches(DAY) from?: string;
 @IsOptional() @Matches(DAY) to?: string;
 @IsOptional() @IsIn(CLAIM_KINDS) kind?: string;
}
/** A period of US Eastern days, both included, and optionally the one to compare with. */
export class ReportQueryDto {
 @Matches(DAY) @IsDateString({ strict: true }) from!: string;
 @Matches(DAY) @IsDateString({ strict: true }) to!: string;
 @IsOptional() @Matches(DAY) @IsDateString({ strict: true }) compareFrom?: string;
 @IsOptional() @Matches(DAY) @IsDateString({ strict: true }) compareTo?: string;
}
const OVERVIEW_SECONDS = 60;
const EARLIEST = '2020-01-01', COMPARE_EARLIEST = '2017-01-01', LONGEST_DAYS = 3 * 366 + 1;
function periods(query: ReportQueryDto): { r: Range; compare: Range | null } {
 const today = easternDay(new Date());
 // A comparison may reach 3 years further back, so custom dates in early 2020 still compare with the days before them.
 const check = (from: string, to: string, earliest = EARLIEST) => {
  if (from > to) throw new BadRequestException('The first day must be before the last day.');
  if (from < earliest) throw new BadRequestException(earliest === EARLIEST ? 'Reports start from 2020.' : 'Comparisons start from 2017.');
  if (to > today) throw new BadRequestException('The last day can’t be in the future.');
  if (daysBetween(from, to) + 1 > LONGEST_DAYS) throw new BadRequestException('A period can be up to 3 years.');
 };
 check(query.from, query.to);
 if (!!query.compareFrom !== !!query.compareTo) throw new BadRequestException('Choose both days to compare with, or neither.');
 if (query.compareFrom && query.compareTo) check(query.compareFrom, query.compareTo, COMPARE_EARLIEST);
 const to = query.to;
 return { r: range(query.from, to), compare: query.compareFrom && query.compareTo ? range(query.compareFrom, query.compareTo) : null };
}

@Injectable()
export class ReportsService {
 constructor(private readonly db: DataSource, private readonly annual: AnnualReviewService) {}
 private allowed(user: User, tab: ReportTab) {
  if (!reportTabs(user.role).includes(tab)) throw new ForbiddenException('Reports for this department aren’t available to you.');
 }
 async dispatch(user: User, query: ReportQueryDto) {
  this.allowed(user, 'dispatch');
  const { r, compare } = periods(query);
  const teamIds = user.role === Role.TEAM_LEAD ? (await ledTeams(this.db.manager, user.id)).map(team => team.id) : null;
  if (teamIds && !teamIds.length) throw new ForbiddenException('You don’t lead a team now.');
  return { period: { from: r.from, to: r.to, compareFrom: compare?.from ?? null, compareTo: compare?.to ?? null }, ...dispatchReport(await loadDispatch(this.db), r, compare, { teamIds }) };
 }
 private safetyScope(user: User): SafetyScope {
  return user.role === Role.SAFETY_STAFF ? { kind: 'OWN', userId: user.id } : user.role === Role.SAFETY_LEAD ? { kind: 'LEAD', userId: user.id } : { kind: 'ALL' };
 }
 async safety(user: User, query: ReportQueryDto) {
  this.allowed(user, 'safety');
  const { r, compare } = periods(query), scope = this.safetyScope(user);
  // Test totals: everyone with every driver here may see results (CLEARERS); a Safety Manager sees their own drivers'; a Safety lead none.
  const seesTests = scope.kind === 'OWN' || (scope.kind === 'ALL' && CLEARERS.includes(user.role));
  const [data, due] = await Promise.all([loadSafety(this.db), this.annual.due()]);
  return { period: { from: r.from, to: r.to, compareFrom: compare?.from ?? null, compareTo: compare?.to ?? null }, ...safetyReport(data, r, compare, scope, due.items, seesTests) };
 }
 async it(user: User, query: ReportQueryDto) {
  this.allowed(user, 'it');
  const { r, compare } = periods(query);
  return { period: { from: r.from, to: r.to, compareFrom: compare?.from ?? null, compareTo: compare?.to ?? null }, ...itReport(await loadIt(this.db), r, compare) };
 }
 /** Section 56: Reports › Insurance › Loss run, for the same people as Insurance. */
 async lossRun(user: User, query: LossRunQueryDto) {
  this.allowed(user, 'insurance');
  return lossRun(this.db, query);
 }
 async insurance(user: User, query: ReportQueryDto) {
  this.allowed(user, 'insurance');
  const { r, compare } = periods(query);
  return { period: { from: r.from, to: r.to, compareFrom: compare?.from ?? null, compareTo: compare?.to ?? null }, ...insuranceReport(await loadInsurance(this.db), r, compare) };
 }
 /**
  * The Overview (and the GM's home row): the top numbers of each department, computed by the same functions as the tabs. Only the
  * GM and administrators read it, and they see the same numbers, so one answer per period is kept for a minute: the home page
  * doesn't read every table again on each visit.
  */
 private overviews = new Map<string, { until: number; value: Promise<unknown> }>();
 async overview(user: User, query: ReportQueryDto) {
  this.allowed(user, 'overview');
  const key = [query.from, query.to, query.compareFrom ?? '', query.compareTo ?? ''].join('|'), now = Date.now();
  for (const [stale, entry] of this.overviews) if (entry.until <= now) this.overviews.delete(stale);
  const kept = this.overviews.get(key);
  if (kept) return kept.value;
  const value = this.computeOverview(user, query);
  this.overviews.set(key, { until: now + OVERVIEW_SECONDS * 1000, value });
  value.catch(() => this.overviews.delete(key));
  return value;
 }
 private async computeOverview(user: User, query: ReportQueryDto) {
  const { r, compare } = periods(query);
  const [dispatchData, safetyData, itData, insuranceData, due] = await Promise.all([loadDispatch(this.db), loadSafety(this.db), loadIt(this.db), loadInsurance(this.db), this.annual.due()]);
  const dispatch = dispatchReport(dispatchData, r, compare, { teamIds: null }) as Extract<ReturnType<typeof dispatchReport>, { scope: 'ALL' }>;
  // The Overview is the GM's and administrators', who see results (CLEARERS); it shows no test totals, only holds.
  const safety = safetyReport(safetyData, r, compare, { kind: 'ALL' }, due.items, CLEARERS.includes(user.role));
  const it = itReport(itData, r, compare), insurance = insuranceReport(insuranceData, r, compare);
  return {
   period: { from: r.from, to: r.to, compareFrom: compare?.from ?? null, compareTo: compare?.to ?? null },
   dispatch: { approved: dispatch.hiring.approved, decisionDays: dispatch.hiring.decisionDays, working: dispatch.people.working, turnover: dispatch.people.turnover, left: dispatch.people.left,
    spark: dispatch.people.monthly.map(row => row.dispatchers + row.supports + row.updaters) },
   starting: starting(dispatchData),
   safety: { cleared: safety.cleared, clearDays: safety.clearDays, documents: { share: safety.documents.share, expired: safety.documents.expired, expiring: safety.documents.expiring }, onHold: safety.onHold,
    decisions: safety.pipeline.find(step => step.step === 'DECISION')?.count ?? 0 },
   it: { finished: it.finished, setups: it.setups.value, removals: it.removals.value, other: it.other, onTime: it.onTime, pastDueNow: it.pastDueNow, blocked: it.blocked },
   insurance: { open: insurance.open, oldestDays: insurance.oldestDays, stale: insurance.stale, totals: insurance.totals, expiring: insurance.expiring },
  };
 }
}

@Controller('reports')
@Roles(...REPORT_ROLES)
class ReportsController {
 constructor(private readonly reports: ReportsService) {}
 @Get('overview') overview(@Req() req: AuthRequest, @Query() query: ReportQueryDto) { return this.reports.overview(req.currentUser, query); }
 @Get('dispatch') dispatch(@Req() req: AuthRequest, @Query() query: ReportQueryDto) { return this.reports.dispatch(req.currentUser, query); }
 @Get('safety') safety(@Req() req: AuthRequest, @Query() query: ReportQueryDto) { return this.reports.safety(req.currentUser, query); }
 @Get('it') it(@Req() req: AuthRequest, @Query() query: ReportQueryDto) { return this.reports.it(req.currentUser, query); }
 @Get('insurance/loss-run') lossRun(@Req() req: AuthRequest, @Query() query: LossRunQueryDto) { return this.reports.lossRun(req.currentUser, query); }
 @Get('insurance') insurance(@Req() req: AuthRequest, @Query() query: ReportQueryDto) { return this.reports.insurance(req.currentUser, query); }
}

@Module({ imports: [SafetyModule], controllers: [ReportsController], providers: [ReportsService] })
export class ReportsModule {}
