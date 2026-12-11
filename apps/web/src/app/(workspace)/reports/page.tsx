import Link from 'next/link';
import { ServerOff } from 'lucide-react';
import { apiRequest, requirePage } from '@/lib/auth';
import { dispatchReportSchema, insuranceReportSchema, lossRunSchema, itReportSchema, overviewReportSchema, readResponse, safetyReportSchema } from '@/lib/api-schemas';
import { Alert } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { EmptyState } from '@/components/ui/feedback';
import { TabLinks } from '@/components/ui/tabs';
import { PageHeader } from '@/components/workspace-ui';
import { PeriodBar } from '@/features/reports/period-bar';
import { ReportSelect } from '@/features/reports/report-select';
import { periodQuery, readPeriod, reportsHref } from '@/features/reports/period';
import { DispatchView, InsuranceView, ItView, OverviewView, SafetyView } from '@/features/reports/views';
import { reportTabs, TAB_LABELS, type DispatchReport, type InsuranceReport, type ItReport, type OverviewReport, type ReportTab, type SafetyReport } from '@/features/reports/types';
import { LossRunView, type LossRun } from '@/features/insurance/loss-run';
export const metadata = { title: 'Reports' };
export const dynamic = 'force-dynamic';

const SCHEMAS = { overview: overviewReportSchema, dispatch: dispatchReportSchema, safety: safetyReportSchema, it: itReportSchema, insurance: insuranceReportSchema };
const PARTS = [{ key: 'hiring', label: 'Hiring' }, { key: 'people', label: 'People' }, { key: 'drivers', label: 'Drivers and leave' }] as const;

/**
 * Reports (section 62, approved Dec 9, 2026): one page, a tab per department, each person only the tabs their role allows.
 * Counts and totals only; every count opens its list, which keeps its own access rules. The period lives in the address.
 */
/** Two parts of one report, as Dispatch's Hiring, People and Drivers and leave. */
function PartPicker({ parts, value }: { parts: { key: string; label: string; href: string }[]; value: string }) {
  return <nav aria-label="Part of this report" className="inline-flex w-fit flex-wrap rounded-md border border-border bg-muted p-0.5">{parts.map(part =>
    <Link key={part.key} href={part.href} aria-current={part.key === value ? 'page' : undefined} className={`rounded-sm px-3 py-1 text-[13px] font-medium ${part.key === value ? 'bg-card text-foreground shadow-sm' : 'text-muted-foreground hover:text-foreground'}`}>{part.label}</Link>)}</nav>;
}
export default async function ReportsPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const { user } = await requirePage('reports');
  const query = await searchParams, tabs = reportTabs(user.role), period = readPeriod(query);
  const asked = typeof query.tab === 'string' ? query.tab as ReportTab : undefined;
  const tab = asked && tabs.includes(asked) ? asked : tabs[0];
  const part = (PARTS.find(item => item.key === query.part)?.key ?? 'hiring') as 'hiring' | 'people' | 'drivers';
  const href = (key: string) => reportsHref(key, period);
  const header = <PageHeader title="Reports" description={tab === 'overview' ? 'The top numbers of every department. Every count opens its list.' : user.role === 'TEAM_LEAD' ? 'Your teams, in counts and totals. Every count opens its list.' : 'How the work is going, in counts and totals. Every count opens its list.'} />;
  const tabItems = tabs.map(key => ({ key, label: TAB_LABELS[key], href: href(key) }));
  const tabLinks = tabs.length > 1 ? <><div className="sm:hidden"><ReportSelect value={tab} options={tabItems} /></div><TabLinks className="max-sm:hidden" label="Reports" value={tab} items={tabItems} /></> : null;
  if (!tab) return <div className="space-y-6">{header}<Card><EmptyState title="No reports for your role" description="Reports are for each department’s own work." /></Card></div>;
  const response = await apiRequest(`reports/${tab}?${periodQuery(period)}`);
  const bar = <PeriodBar tab={tab} period={period} />;
  // An older API has no Reports: the other pages work as before (ReportsStatesScreen).
  if (response.status === 404) return <div className="space-y-6">{header}{tabLinks}<Card><EmptyState icon={ServerOff} title="Reports aren’t available yet" description="The workspace server hasn’t been updated for Reports. Your other pages work as before."
    action={<Button asChild variant="outline" size="sm"><Link href="/dashboard">Open the dashboard</Link></Button>} /></Card></div>;
  if (response.status === 403) return <div className="space-y-6">{header}{tabLinks}<Alert tone="info" title="No report here for you"><p>{user.role === 'TEAM_LEAD' ? 'Reports show the teams you lead, and you don’t lead a team now.' : 'This department’s report isn’t available to your role.'}</p></Alert></div>;
  if (!response.ok) return <div className="space-y-6">{header}{tabLinks}{bar}<Alert tone="warning" title={`${TAB_LABELS[tab]} numbers couldn’t be loaded`} action={<Button asChild variant="outline" size="sm"><Link href={href(tab)}>Try again</Link></Button>}>
    <p>A missing number is never shown as zero. Try again in a moment.</p></Alert></div>;
  const data = await readResponse<unknown>(response, `${tab} report`, SCHEMAS[tab]);
  // Section 56: Insurance has a second part, the loss run per MC and policy year (its own MC, year and kind in the address).
  const lossRunHref = (fields: Record<string, string>) => `${href('insurance')}&part=lossrun${Object.entries(fields).filter(([, value]) => value).map(([key, value]) => `&${key}=${encodeURIComponent(value)}`).join('')}`;
  const insuranceParts = [{ key: 'overview', label: 'Overview', href: href('insurance') }, { key: 'lossrun', label: 'Loss run', href: lossRunHref({}) }];
  if (tab === 'insurance' && query.part === 'lossrun') {
    const field = (key: string) => typeof query[key] === 'string' && /^[0-9a-zA-Z_.-]{1,40}$/.test(query[key] as string) ? query[key] as string : '';
    const loss = await apiRequest(`reports/insurance/loss-run?${new URLSearchParams(Object.entries({ mcId: field('mcId'), from: field('year')?.split('..')[0], to: field('year')?.split('..')[1], kind: field('kind') }).filter(([, value]) => value))}`);
    // An answer of another shape says it couldn’t load instead of failing the page.
    const parsed = loss.ok ? lossRunSchema.safeParse(await loss.json().catch(() => null)) : null, lossData = parsed?.success ? parsed.data as unknown as LossRun : null;
    return <div className="space-y-6">{header}{tabLinks}<PartPicker parts={insuranceParts} value="lossrun" />
      {lossData ? <LossRunView data={lossData} base={lossRunHref({})} />
        : <Alert tone="warning" title="The loss run couldn’t be loaded"><p>{loss.status === 404 ? 'The workspace server hasn’t been updated for the loss run yet.' : 'Try again in a moment.'}</p></Alert>}</div>;
  }
  const partLinks = PARTS.map(item => ({ ...item, href: `${href('dispatch')}&part=${item.key}` }));
  return <div className="space-y-6">
    {header}{tabLinks}{bar}
    {tab === 'overview' ? <OverviewView data={data as OverviewReport} links={{ dispatch: href('dispatch'), safety: href('safety'), it: href('it'), insurance: href('insurance') }} />
      : tab === 'dispatch' ? <DispatchView data={data as DispatchReport} part={(data as DispatchReport).scope === 'TEAMS' ? 'people' : part} partLinks={partLinks} everyRecord={user.role === 'SYSTEM_ADMIN' || user.role === 'GENERAL_MANAGER'} />
      : tab === 'safety' ? <SafetyView data={data as SafetyReport} /> : tab === 'it' ? <ItView data={data as ItReport} /> : <><PartPicker parts={insuranceParts} value="overview" /><InsuranceView data={data as InsuranceReport} /></>}
  </div>;
}
