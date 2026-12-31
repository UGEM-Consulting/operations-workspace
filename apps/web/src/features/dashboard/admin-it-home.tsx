import { apiRequest } from '@/lib/auth';
import { accountsNeedYouSchema, itTasksSchema, needsYouJobsSchema, needsYouSchema, rcStatusSchema, readResponse, staffSecuritySchema, type AccountsNeedYou, type NeedsYou, type NeedsYouJobs, type StaffSecurity } from '@/lib/api-schemas';
import { PageHeader, StatCard } from '@/components/workspace-ui';
import { dayLabel } from '@/lib/navigation';
import type { RcStatus } from '@/features/ringcentral/types';
import type { ItTasks } from '@/features/it/types';
import type { ReviewSummary } from '@/features/onboarding/types';
import { Panel } from './gm-home';
import { rowsToPlan, undeliveredTotal } from '@/features/health/job-view';
import { leftAccounts } from './account-rows';
import { NeedsYouCard, needsYouRows } from './needs-you';
import { MorningPlan } from './morning-plan';

async function read<T>(path: string, schema?: Parameters<typeof readResponse>[2]): Promise<T | null> {
  const response = await apiRequest(path).catch(() => null);
  // Each part is extra: an answer it can't read (a newer or older API) leaves that part out instead of failing the home page.
  return response?.ok ? readResponse<T>(response, path, schema).catch(() => null) : null;
}
/** Accounts of people who left (section 99 slice 4). */
async function needsYouAccounts(): Promise<AccountsNeedYou | 'OLDER' | null> {
  const path = 'accounts-register/needs-you', response = await apiRequest(path).catch(() => null);
  if (response?.status === 404) return 'OLDER';
  return response?.ok ? readResponse<AccountsNeedYou>(response, path, accountsNeedYouSchema).catch(() => null) : null;
}
interface DispatchCounts { leaving: number; onLeave: number; nextLastDay: string | null; nextBack: string | null; seatAsks?: number }
type Stats = ItTasks['stats'];
const ALL_KINDS = 'pageSize=1&signIns=1&leave=1&accounts=1&seats=1&help=1';

/**
 * The home for IT and administrators (section 67, AdminItHomeScreen and AdminItHomePhoneScreen): the title, four tiles, then
 * Needs you beside the department cards (on a phone: tiles, Needs you, then the cards). Each tile and count opens its list.
 * A part that can't load is left out, never shown as zero.
 */
export async function AdminItHome({ userId, firstName, admin, reviews: showReviews, dispatch: showDispatch }: { userId: string; firstName: string; admin: boolean; reviews: boolean; dispatch: boolean }) {
  const [needs, security, tasks, reviews, dispatch, left, jobs] = await Promise.all([
    read<NeedsYou>('it/tasks/needs-you', needsYouSchema),
    admin ? read<StaffSecurity>('security', staffSecuritySchema) : Promise.resolve(null),
    // An older API refuses the newer kinds (400): ask again with only the original ones.
    read<ItTasks>(`it/tasks?${ALL_KINDS}`, itTasksSchema).then(answer => answer ?? read<ItTasks>('it/tasks?pageSize=1', itTasksSchema)),
    showReviews ? read<ReviewSummary>('onboarding/summary') : Promise.resolve(null),
    showDispatch ? read<DispatchCounts>('dispatch/summary') : Promise.resolve(null),
    leftAccounts(needsYouAccounts, () => read<RcStatus>('ringcentral/status', rcStatusSchema)),
    admin ? read<NeedsYouJobs>('system-health/needs-you', needsYouJobsSchema) : Promise.resolve(null)]);
  const stats: Stats | null = tasks?.stats ?? null;
  const undelivered = needs?.messages ? undeliveredTotal(needs.messages, jobs?.waiting) : null;
  const it = (view: string) => `/it/tasks?view=${view}`;
  const rows = needsYouRows(needs, security, left, jobs?.jobs, jobs?.waiting);
  return <div className="space-y-6">
    <PageHeader title={`Welcome back, ${firstName}`} description="Everything waiting for IT and administration, most urgent first." />
    {stats && <section aria-label="IT at a glance" className="grid grid-cols-2 gap-3 sm:gap-4 xl:grid-cols-4">
      <StatCard label="Overdue" value={stats.overdue ?? 0} tone="danger" detail={stats.oldestOverdue ? <>Oldest due {dayLabel(stats.oldestOverdue, false)}</> : 'Nothing past its day'} href={it('overdue')} />
      <StatCard label="Due today" value={stats.dueToday ?? 0} tone="warning" detail="Due by the end of today" href={it('today')} />
      <StatCard label="Blocked" value={stats.blocked} tone="warning" detail="Waiting on someone else" href={it('open')} />
      {/* Message failures are for administrators; an IT specialist sees the removals coming up instead. */}
      {undelivered !== null
        ? <StatCard label="Alerts not delivered" value={undelivered.total} tone={undelivered.total ? 'danger' : 'neutral'} detail={undelivered.waiting ? `Including ${undelivered.waiting} waiting` : 'Last 7 days'} href="/system-health" />
        : <StatCard label="Scheduled removals" value={stats.scheduled} tone="info" detail={stats.nextScheduled ? <>Next {dayLabel(stats.nextScheduled, false)}</> : 'None coming up'} href={it('scheduled')} />}
    </section>}
    <div className="grid items-start gap-6 xl:grid-cols-[minmax(0,1.6fr)_minmax(0,1fr)]">
      {/* Background jobs have their own read (section 90), so their row shows even when IT's list can't be read. */}
      {needs || rows.length ? <div className="grid gap-6">
        {/* Section 68 part 1: the morning plan, while an administrator has it on, above the list it orders. It never gets the background jobs' row (section 90). */}
        {needs?.planOn && <MorningPlan userId={userId} admin={admin} rows={rowsToPlan(rows).map(row => ({ key: row.key, title: row.title, href: row.href }))} />}
        <NeedsYouCard rows={rows} jobs={jobs?.jobs.length} loaded={!!needs} />
      </div> : <div className="max-xl:hidden" />}
      <div className="grid gap-4">
        {reviews && <Panel title="Onboarding" href="/onboarding/applications" link="Open applications" rows={[
          { label: 'Waiting for review', value: reviews.awaitingReview, href: '/onboarding/applications' },
          { label: 'Approved, sent to IT setup', value: reviews.approved, href: '/onboarding/applications?status=APPROVED' }]} />}
        {dispatch && <Panel title="Dispatch" href="/dispatch/dispatchers" link="Open dispatchers" rows={[
          { label: 'Leaving', value: dispatch.leaving, detail: dispatch.nextLastDay ? `next last day ${dayLabel(dispatch.nextLastDay, false)}` : undefined, href: '/dispatch/dispatchers?status=LEAVING' },
          { label: 'On leave', value: dispatch.onLeave, detail: dispatch.nextBack ? `back ${dayLabel(dispatch.nextBack, false)}` : undefined, href: '/dispatch/dispatchers?status=ON_LEAVE' },
          ...(dispatch.seatAsks !== undefined ? [{ label: 'Seat asks from team leads', value: dispatch.seatAsks }] : [])]} />}
        {stats && <Panel title="IT tasks" href="/it/tasks" link="Open IT tasks" rows={[
          { label: 'Open', value: stats.open, href: it('open') },
          { label: 'Scheduled removals', value: stats.scheduled, detail: stats.nextScheduled ? `next ${dayLabel(stats.nextScheduled, false)}` : undefined, href: it('scheduled') },
          { label: 'Finished this month', value: stats.finishedThisMonth, href: it('finished') }]} />}
      </div>
    </div>
  </div>;
}
