import Link from 'next/link';
import { ArrowRight } from 'lucide-react';
import { apiRequest } from '@/lib/auth';
import { overviewReportSchema, readResponse } from '@/lib/api-schemas';
import { Card, CardBody, CardHeader } from '@/components/ui/card';
import { dayLabel } from '@/lib/navigation';
import { Rows, Tile, Tiles } from '@/features/reports/charts';
import { periodQuery, rangeLabel, readPeriod } from '@/features/reports/period';
import type { OverviewReport } from '@/features/reports/types';
import type { ReviewSummary } from '@/features/onboarding/types';

/**
 * The GM's home (section 62, ReportsGmHomeScreen): every department, not Onboarding first. A This quarter row from Reports, then
 * Insurance (which had no card), Dispatch with one Starting work count for Dispatch and IT, Safety, Onboarding, and Waiting on
 * IT, which counts only what waits on IT: finished checklists aren't counted. Each part that can't load is left out, never zero.
 */
async function read<T>(path: string, schema?: Parameters<typeof readResponse>[2]): Promise<T | null> {
  const response = await apiRequest(path).catch(() => null);
  if (!response?.ok) return null;
  return readResponse<T>(response, path, schema).catch(() => null);
}
interface DispatchSummary { leaving: number; nextLastDay: string | null; setups: number; removals: number; promotions: number }
const change = (value: number | null, previous: number | null) => value !== null && previous !== null ? value - previous : null;
/** A department card: a title with one link, and counts that each open their list. Shared with the admin and IT home (section 67). */
export function Panel({ title, href, link, rows }: { title: string; href: string; link: string; rows: { label: string; value: number; detail?: string; href?: string }[] }) {
  return <Card><CardHeader title={title} actions={<Link href={href} className="inline-flex items-center gap-1 text-sm text-primary underline-offset-4 hover:underline">{link}<ArrowRight aria-hidden="true" className="size-4" /></Link>} />
    <CardBody><Rows rows={rows} /></CardBody></Card>;
}

export async function GmHome() {
  const period = readPeriod({});
  const [overview, dispatch, counts, reviews] = await Promise.all([
    read<OverviewReport>(`reports/overview?${periodQuery(period)}`, overviewReportSchema), read<DispatchSummary>('dispatch/summary'),
    read<{ navigation: Record<string, number> }>('workspace/counts'), read<ReviewSummary>('onboarding/summary')]);
  const nav = counts?.navigation ?? {};
  const panels = [
    overview && <Panel key="insurance" title="Insurance" href="/insurance/claims" link="Open claims" rows={[
      { label: 'Open claims', value: overview.insurance.open.value, detail: overview.insurance.oldestDays !== null ? `oldest ${overview.insurance.oldestDays} days` : undefined, href: '/insurance/claims?status=ACTIVE' },
      { label: 'No change in 30 days', value: overview.insurance.stale, href: '/insurance/claims?status=STALE' },
      ...(nav.claimreports !== undefined ? [{ label: 'Reports from Telegram waiting', value: nav.claimreports, href: '/insurance/claims/reports' }] : []),
      { label: 'COIs and policies expiring in 30 days', value: overview.insurance.expiring.coi.expiring + overview.insurance.expiring.policies.expiring, href: '/insurance/company-documents' }]} />,
    (overview || dispatch) && <Panel key="dispatch" title="Dispatch" href="/dispatch/dispatchers" link="Open dispatchers" rows={[
      ...(overview ? [{ label: 'Starting work', value: overview.starting.total, href: '/dispatch/dispatchers?status=ONBOARDING',
        detail: `${overview.starting.newHires} new hires, ${overview.starting.rehires} rehires, ${overview.starting.promoted} promoted, ${overview.starting.firstDayAhead} first day ahead` }] : []),
      ...(dispatch ? [{ label: 'Leaving', value: dispatch.leaving, detail: dispatch.nextLastDay ? `next last day ${dayLabel(dispatch.nextLastDay, false)}` : undefined, href: '/dispatch/dispatchers?status=LEAVING' },
        { label: 'Promotions to decide', value: dispatch.promotions, href: '/dispatch/promotions' }] : [])]} />,
    counts && nav.expiring !== undefined && <Panel key="safety" title="Safety" href="/safety/drivers" link="Open Safety" rows={[
      // The same count as the Waiting for a decision step on Reports › Safety (section 62).
      ...(overview ? [{ label: 'Drivers waiting for a decision', value: overview.safety.decisions, href: '/safety/drivers?status=DECISION' }] : []),
      { label: 'Expired or expiring documents', value: nav.expiring, href: '/safety/expiring' },
      ...(overview ? [{ label: 'Drivers on hold', value: overview.safety.onHold }] : [])]} />,
  ].filter(Boolean);
  const second = [
    reviews && <Panel key="onboarding" title="Onboarding" href="/onboarding/applications" link="Open applications" rows={[
      { label: 'Applications waiting for review', value: reviews.awaitingReview, href: '/onboarding/applications' },
      { label: 'Changes asked, waiting on applicants', value: reviews.changesRequested, href: '/onboarding/applications?status=CHANGES_REQUESTED' }]} />,
    (dispatch || overview) && <Panel key="it" title="Waiting on IT" href="/it/tasks" link="Open IT tasks" rows={[
      ...(dispatch ? [{ label: 'Setups open', value: dispatch.setups, href: '/it/tasks?view=setup' },
        { label: 'Removals due', value: dispatch.removals, href: '/it/tasks?view=removal' }] : []),
      ...(overview ? [{ label: 'Removals past their day', value: overview.it.pastDueNow, href: '/it/tasks?view=removal' }, { label: 'Blocked tasks', value: overview.it.blocked.tasks, detail: `in ${overview.it.blocked.checklists} checklist${overview.it.blocked.checklists === 1 ? '' : 's'}`, href: '/it/tasks?view=open' }] : [])]} />,
  ].filter(Boolean);
  return <div className="space-y-6">
    <div><h1 className="font-sans text-[22px] font-semibold leading-[30px] tracking-[-0.01em]">What needs attention</h1><p className="mt-1 text-sm leading-6 text-muted-foreground">Every department, as of now.</p></div>
    {overview && <section aria-labelledby="this-quarter" className="space-y-3">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div><h2 id="this-quarter" className="text-lg font-semibold leading-[26px]">This quarter</h2><p className="text-[13px] text-muted-foreground">{rangeLabel(period.from, period.to)}, against the same days of the quarter before</p></div>
        <Link href="/reports" className="inline-flex items-center gap-1 text-sm text-primary underline-offset-4 hover:underline">Open Reports<ArrowRight aria-hidden="true" className="size-4" /></Link>
      </div>
      <Tiles cols={5}>
        <Tile label="Hired" value={overview.dispatch.approved.value} change={change(overview.dispatch.approved.value, overview.dispatch.approved.previous)} good="up" note="Onboarding" href="/reports?tab=dispatch" />
        <Tile label="Working now" value={overview.dispatch.working.value} change={change(overview.dispatch.working.value, overview.dispatch.working.previous)} note="Dispatch" href="/reports?tab=dispatch&part=people" />
        <Tile label="Drivers cleared" value={overview.safety.cleared.value} change={change(overview.safety.cleared.value, overview.safety.cleared.previous)} good="up" note="Safety" href="/reports?tab=safety" />
        <Tile label="Open claims" value={overview.insurance.open.value} change={change(overview.insurance.open.value, overview.insurance.open.previous)} note="Insurance" href="/reports?tab=insurance" />
        <Tile label="Removals on time" value={overview.it.onTime.share === null ? '—' : `${overview.it.onTime.share}%`} note={`IT · ${overview.it.onTime.onTime} of ${overview.it.onTime.total}`} href="/reports?tab=it" />
      </Tiles>
    </section>}
    {panels.length > 0 && <div className="grid items-start gap-4 lg:grid-cols-3">{panels}</div>}
    {second.length > 0 && <div className="grid items-start gap-4 lg:grid-cols-2">{second}</div>}
  </div>;
}
