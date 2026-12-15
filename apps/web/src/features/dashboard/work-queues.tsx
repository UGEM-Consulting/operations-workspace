import Link from 'next/link';
import { ArrowRight } from 'lucide-react';
import { apiRequest } from '@/lib/auth';
import { readResponse } from '@/lib/api-schemas';
import { Alert } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Card, CardHeader } from '@/components/ui/card';
import { Person } from '@/components/ui/avatar';
import { StatCard } from '@/components/workspace-ui';
import { EmptyState } from '@/components/ui/feedback';
import { Badge, StatusBadge } from '@/components/ui/status-badge';
import { LocalTime } from '@/components/ui/local-time';
import { dayLabel, middayIso } from '@/lib/navigation';
import { fullName, toReassign, type MemberList } from '@/features/dispatch/types';
import type { ApplicationList, ReviewSummary } from '@/features/onboarding/types';
import { type ItQueue, type ItRequest, type Notifications } from '@/features/it/types';
import { ManagerNotifications } from '@/features/it/notifications';

async function read<T>(path: string): Promise<T> {
  const response = await apiRequest(path);
  if (!response.ok) throw new Error('Workspace data unavailable');
  return readResponse<T>(response, 'workspace data');
}
function Unavailable({ title }: { title: string }) {
  return <Alert tone="warning" title={title}><p>This information could not be loaded. The service may be starting up; reload the page in a moment.</p></Alert>;
}
/** How long something has waited, in whole hours or days: "5 hours", "3 days". */
export function waited(iso: string | null, now = Date.now()) {
  if (!iso) return '';
  const hours = Math.max(0, Math.floor((now - new Date(iso).getTime()) / 3_600_000));
  if (hours < 1) return 'Under an hour';
  if (hours < 24) return `${hours} hour${hours === 1 ? '' : 's'}`;
  const days = Math.floor(hours / 24);
  return `${days} day${days === 1 ? '' : 's'}`;
}
const viewAll = (href: string) => <Button asChild size="sm" variant="ghost"><Link href={href}>View all<ArrowRight aria-hidden="true" className="size-4" /></Link></Button>;

/** The review side of the dashboard: the summary line, counts, the oldest waiting applications and IT completion updates. */
export async function ReviewWork({ firstName }: { firstName: string }) {
  const [summary, queue, notifications] = await Promise.allSettled([
    read<ReviewSummary>('onboarding/summary'),
    read<ApplicationList>('onboarding/review-queue?status=AWAITING_REVIEW&pageSize=5&sort=submittedAt&direction=ASC'),
    read<Notifications>('notifications'),
  ]);
  const waiting = summary.status === 'fulfilled' ? summary.value.awaitingReview : null;
  const oldest = queue.status === 'fulfilled' ? queue.value.items[0]?.submittedAt ?? null : null;
  const lead = waiting === null ? 'Here is what needs your attention.' : waiting === 0 ? 'Nothing is waiting for your decision.'
    : `${waiting} application${waiting === 1 ? ' is' : 's are'} waiting for your decision.${oldest ? ` The oldest has waited ${waited(oldest).toLowerCase()}.` : ''}`;
  return <div className="space-y-6">
    <div className="flex flex-wrap items-end justify-between gap-4">
      <div className="min-w-0"><h1 className="font-sans text-[22px] font-semibold leading-[30px] tracking-[-0.01em]">Welcome back, {firstName}</h1><p className="mt-1 text-sm leading-6 text-muted-foreground">{lead}</p></div>
      <div className="flex flex-wrap gap-2"><Button asChild variant="outline"><Link href="/onboarding/applications">Open review queue</Link></Button><Button asChild><Link href="/onboarding/invitations">Create invitation</Link></Button></div>
    </div>
    {summary.status === 'fulfilled' ? <section aria-label="Application summary" className="grid grid-cols-2 gap-3 sm:gap-4 xl:grid-cols-4">
      <StatCard label="Awaiting review" value={summary.value.awaitingReview} tone="info" detail={summary.value.resubmitted ? `${summary.value.resubmitted} resubmitted` : 'New submissions and resubmissions'} href="/onboarding/applications" />
      <StatCard label="Changes requested" value={summary.value.changesRequested} tone="warning" detail="Waiting on applicants" href="/onboarding/applications?status=CHANGES_REQUESTED" />
      <StatCard label="Approved" value={summary.value.approved} tone="success" detail="Sent to IT setup" href="/onboarding/applications?status=APPROVED" />
      <StatCard label="Rejected" value={summary.value.rejected} tone="danger" detail="Closed applications" href="/onboarding/applications?status=REJECTED" />
    </section> : <Unavailable title="Application summary unavailable" />}
    {/* Both cards stretch to the taller one, so the row ends on one line (UX review of staging, item 14). */}
    <div className="grid gap-6 xl:grid-cols-[minmax(0,1.5fr)_minmax(0,1fr)]">
      <Card>
        <CardHeader title="Ready for your review" description="Oldest first" actions={viewAll('/onboarding/applications')} />
        {queue.status === 'rejected' ? <div className="p-4 sm:p-5"><Unavailable title="Review queue unavailable" /></div>
          : queue.value.items.length ? <ul className="mt-3 divide-y divide-border border-t border-border">{queue.value.items.map(item => {
            const name = [item.fields.firstName, item.fields.lastName].filter(Boolean).join(' ') || 'Applicant';
            return <li key={item.id}><Link href={`/onboarding/applications/${item.id}`} className="flex items-center justify-between gap-3 px-4 py-3 transition-colors hover:bg-accent focus-visible:bg-accent focus-visible:outline-none sm:px-5">
              <Person name={name} secondary={item.mcName || 'Employment not provided'} />
              <span className="flex shrink-0 items-center gap-3"><span className="hidden text-[13px] tabular-nums text-muted-foreground sm:inline">{waited(item.submittedAt)}</span><StatusBadge status={item.status} /></span>
            </Link></li>;
          })}</ul> : <EmptyState compact title="Your review queue is clear" description="New submissions and resubmissions appear here." />}
      </Card>
      {notifications.status === 'fulfilled' ? <ManagerNotifications initial={notifications.value} /> : <Unavailable title="Updates unavailable" />}
    </div>
  </div>;
}

/** The dashboard's Dispatch row (section 44). */
interface DispatchSummaryData { leaving: number; onLeave: number; missingDetails: number; onboarding?: number; nextLastDay: string | null; nextBack: string | null; setups: number; removals: number; promotions: number; oldestPromotion: string | null; paperworkToReview: number;
  /** Team leads’ load board seat asks waiting for a manager (section 48); an older API sends none. */ seatAsks?: number; seatAskPeople?: { id: string; name: string }[] }
const plural = (count: number, word: string) => `${count} ${word}${count === 1 ? '' : 's'}`;
/**
 * Dispatch at a glance for dispatch managers and administrators (DashboardDispatchScreen): leaving, on leave, waiting on IT,
 * promotions to decide, paperwork to review and missing details, each opening its list. An older API answers 404: nothing shows.
 */
export async function DispatchSummary() {
  const data = await read<DispatchSummaryData>('dispatch/summary').catch(() => null);
  if (!data) return null;
  return <section aria-labelledby="dispatch-summary" className="space-y-3">
    <div className="flex items-center justify-between gap-3"><h2 id="dispatch-summary" className="text-base font-semibold leading-6">Dispatch</h2>
      <Button asChild size="sm" variant="ghost"><Link href="/dispatch/dispatchers">Dispatchers<ArrowRight aria-hidden="true" className="size-4" /></Link></Button></div>
    <div className="grid grid-cols-2 gap-3 sm:gap-4 lg:grid-cols-3">
      <StatCard label="Leaving" value={data.leaving} tone="warning" detail={data.nextLastDay ? <>Next last day {dayLabel(data.nextLastDay, false)}</> : 'Nobody on notice'} href="/dispatch/dispatchers?status=LEAVING" />
      <StatCard label="On leave" value={data.onLeave} tone="info" detail={data.nextBack ? <>Back {dayLabel(data.nextBack, false)}</> : 'Nobody away'} href="/dispatch/dispatchers?status=ON_LEAVE" />
      {/* The count is who the Onboarding tab lists; removals IT has due are named alongside, since that tab doesn’t show them. */}
      <StatCard label="Being set up by IT" value={data.onboarding ?? data.setups} tone="info" detail={data.removals ? <>IT also has {plural(data.removals, 'removal')} due</> : 'No removals due'} href="/dispatch/dispatchers?status=ONBOARDING" />
      <StatCard label="Promotions to decide" value={data.promotions} detail={data.oldestPromotion ? <>Oldest asked {waited(data.oldestPromotion).toLowerCase()} ago</> : 'None waiting'} href="/dispatch/promotions" />
      {!!data.seatAsks && <StatCard label="Seat requests from team leads" value={data.seatAsks} tone="warning" detail={data.seatAskPeople?.length ? `For ${data.seatAskPeople.map(person => person.name).join(', ')}` : 'Shown on each person’s page'} href={data.seatAskPeople?.[0] ? `/dispatch/dispatchers/${data.seatAskPeople[0].id}` : '/dispatch/dispatchers'} />}
      <StatCard label="Paperwork to review" value={data.paperworkToReview} detail="Sent back by them" href="/dispatch/dispatchers?status=PAPERWORK" />
      <StatCard label="Missing details" value={data.missingDetails} detail="No MC or start date" href="/dispatch/dispatchers?status=MISSING" />
    </div>
  </section>;
}

/** Safety on the dashboard (section 51: GmHomeScreen): drivers waiting for a decision and what is expiring, from the sidebar's counts. */
export async function SafetySummary() {
  const counts = await read<{ navigation: Record<string, number> }>('workspace/counts').catch(() => null);
  if (!counts || counts.navigation.expiring === undefined) return null;
  const decisions = counts.navigation.drivers, expiring = counts.navigation.expiring;
  return <section aria-labelledby="safety-summary" className="space-y-3">
    <div className="flex items-center justify-between gap-3"><h2 id="safety-summary" className="text-base font-semibold leading-6">Safety</h2>
      <Button asChild size="sm" variant="ghost"><Link href="/safety/drivers">Drivers<ArrowRight aria-hidden="true" className="size-4" /></Link></Button></div>
    <div className="grid grid-cols-2 gap-3 sm:gap-4 lg:grid-cols-3">
      {decisions !== undefined && <StatCard label="Drivers waiting for a decision" value={decisions} tone="warning" detail={decisions ? 'Including failed results and waits that are over' : 'None waiting'} href="/safety/drivers" />}
      <StatCard label="Expiring documents" value={expiring} tone="danger" detail={expiring ? 'Expired, expiring, yearly reviews, tests and incidents' : 'Nothing due'} href="/safety/expiring" />
    </div>
  </section>;
}

const daysAhead = (days: number) => new Date(Date.now() + days * 86400_000).toISOString().slice(0, 10);
/** Dispatchers leaving in the next 14 days, and last days that have passed. Shows nothing when nobody is leaving, or if it can't load. */
export async function LeavingSoon() {
  const list = await read<MemberList>('dispatch/members').catch(() => null);
  const soon = daysAhead(14);
  const rows = (list?.items ?? []).filter(member => member.lastDay && member.lastDay <= soon).sort((a, b) => a.lastDay!.localeCompare(b.lastDay!));
  if (!rows.length) return null;
  return <Card>
    <CardHeader title="Leaving soon" description="Departures in the next 14 days, and last days that have passed." actions={viewAll('/dispatch/dispatchers?status=LEAVING')} />
    <ul className="mt-3 divide-y divide-border border-t border-border">{rows.map(member => <li key={member.id}><Link href={`/dispatch/dispatchers/${member.id}`} className="flex flex-wrap items-center justify-between gap-3 px-4 py-3 transition-colors hover:bg-accent focus-visible:bg-accent sm:px-5">
      <Person name={fullName(member)} secondary={member.mc ?? 'No MC yet'} />
      <span className="flex flex-wrap items-center gap-3 text-[13px] text-muted-foreground"><span>Last day <LocalTime iso={middayIso(member.lastDay!)} format="date" /></span><span>To reassign: {toReassign(member.driversToReassign ?? 0, member.supportsToReassign ?? 0)}</span>
        <Badge label={member.lastDayPassed ? 'Last day passed' : 'Leaving'} tone={member.lastDayPassed ? 'danger' : 'warning'} /></span>
    </Link></li>)}</ul>
  </Card>;
}

const IT_STATUSES = [['BLOCKED', 'Blocked', 'warning', 'Waiting on something'], ['PENDING', 'Not started', 'neutral', 'New approvals'], ['IN_PROGRESS', 'In progress', 'info', 'Setup under way'], ['COMPLETED', 'Completed', 'success', 'Manager notified']] as const;

/** The IT side of the dashboard: request counts by status and the requests that need attention first. */
export async function ItWork({ heading }: { heading: 'h1' | 'h2' }) {
  const results = await Promise.allSettled(IT_STATUSES.map(([status]) => read<ItQueue>(`it/onboarding?status=${status}&pageSize=5`)));
  // Blocked first, then not started, then in progress: the order IT should pick them up.
  const attention = results.slice(0, 3).flatMap(result => result.status === 'fulfilled' ? result.value.items : []).slice(0, 6);
  const open = results.slice(0, 3).reduce((total, result) => total + (result.status === 'fulfilled' ? result.value.total : 0), 0);
  // A failed count must never read as "all set up" or "nothing needs attention".
  const openFailed = results.slice(0, 3).some(result => result.status === 'rejected');
  const lead = openFailed ? `${open ? `At least ${open} approved dispatcher${open === 1 ? ' is' : 's are'} waiting for setup to finish. ` : ''}Some counts couldn’t be loaded.`
    : open ? `${open} approved dispatcher${open === 1 ? ' is' : 's are'} waiting for setup to finish.` : 'Every approved dispatcher is set up.';
  const Heading = heading;
  return <section aria-labelledby="it-work-title" className="space-y-6">
    <div className="flex flex-wrap items-end justify-between gap-4">
      <div className="min-w-0"><Heading id="it-work-title" className={heading === 'h1' ? 'font-sans text-[22px] font-semibold leading-[30px] tracking-[-0.01em]' : 'text-lg font-semibold'}>IT setup</Heading>
        <p className="mt-1 text-sm leading-6 text-muted-foreground">{lead}</p></div>
      <Button asChild variant="outline"><Link href="/it/tasks">Open IT tasks</Link></Button>
    </div>
    <div className="grid grid-cols-2 gap-3 sm:gap-4 xl:grid-cols-4">{results.map((result, index) => {
      const [status, label, tone, detail] = IT_STATUSES[index];
      return result.status === 'fulfilled' ? <StatCard key={status} label={label} value={result.value.total} tone={tone} detail={detail} href={`/it/tasks?status=${status}`} /> : <Unavailable key={status} title={`${label} unavailable`} />;
    })}</div>
    <Card>
      <CardHeader title="Needs attention" description="Blocked first, then not started" as={heading === 'h1' ? 'h2' : 'h3'} actions={viewAll('/it/tasks')} />
      {attention.length ? <ul className="mt-3 divide-y divide-border border-t border-border">{attention.map((request: ItRequest) => <li key={request.id}><Link href={`/it/tasks/${request.id}`} className="flex items-center justify-between gap-3 px-4 py-3 transition-colors hover:bg-accent focus-visible:bg-accent focus-visible:outline-none sm:px-5">
        <Person name={request.profile.proposedDisplayName ?? 'Approved dispatcher'} secondary={`${request.profile.mcName} · ${request.profile.jobTitle}`} />
        <span className="shrink-0"><StatusBadge status={request.status} /></span>
      </Link></li>)}</ul> : openFailed ? <div className="p-4 sm:p-5"><Unavailable title="Requests unavailable" /></div>
        : <EmptyState compact headingLevel={4} title="Nothing needs attention" description="New approvals create setup requests automatically." />}
    </Card>
  </section>;
}
