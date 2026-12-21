'use client';
import Link from 'next/link';
import type { ReactNode } from 'react';
import { ArrowRight } from 'lucide-react';
import { Card, CardBody, CardHeader } from '@/components/ui/card';
import { Bars, ChartCard, Columns, Rows, SERIES, StatusSplit, TableCard, Tile, Tiles, formatValue, type Cell } from './charts';
import { bucketLabel } from './period';
import type { DispatchReport, HelpReport, InsuranceReport, ItReport, OverviewReport, Pair, PaidRow, ReportPeriod, SafetyReport, Starting } from './types';

/**
 * Section 62's tabs (ReportsOverviewScreen, ReportsHiringScreen, ReportsPeopleScreen, ReportsDriversLeaveScreen, ReportsTeamLeadScreen,
 * ReportsSafetyScreen, ReportsSafetyManagerScreen, ReportsSafetyLeadScreen, ReportsItScreen, ReportsInsuranceScreen). Counts open
 * their list where that list can show what was counted (a right-now count); counts of what happened in the period, days, rates,
 * shares and counts in bands are plain text until each list has a date filter. Every duration is a median.
 */
const change = (pair: Pair<number | null>) => pair.value !== null && pair.previous !== null ? pair.value - pair.previous : null;
const days = (value: number | null) => value === null ? '—' : String(value);
const plural = (n: number, word: string) => `${n.toLocaleString('en-US')} ${word === 'person' ? (n === 1 ? 'person' : 'people') : `${word}${n === 1 ? '' : 's'}`}`;
export const context = (p: ReportPeriod, more: string[][] = []) => [['Period', `${p.from} to ${p.to} (US Eastern)`], ['Compared with', p.compareFrom ? `${p.compareFrom} to ${p.compareTo}` : 'Nothing'], ...more];
const vs = (previous: number | string | null | undefined, prefix = 'vs') => previous === null || previous === undefined ? undefined : `${prefix} ${previous}`;
const before = (p: ReportPeriod) => p.compareTo ? new Date(`${p.compareTo}T12:00:00Z`).toLocaleDateString('en-US', { month: 'short', day: 'numeric', timeZone: 'UTC' }) : null;
function Section({ title, description, href, link, children }: { title: string; description?: string; href?: string; link?: string; children: ReactNode }) {
  return <Card><CardHeader title={title} description={description} actions={href ? <Link href={href} className="inline-flex items-center gap-1 text-sm text-primary underline-offset-4 hover:underline">{link ?? 'Open the report'}<ArrowRight aria-hidden="true" className="size-4" /></Link> : undefined} />
    <CardBody className="grid gap-3">{children}</CardBody></Card>;
}
const Grid = ({ children }: { children: ReactNode }) => <div className="grid items-start gap-4 lg:grid-cols-2">{children}</div>;
const Rule = () => <p className="text-xs leading-4 text-muted-foreground">Counts are of things that happened in the period. A number for right now is compared with the same day of the period before.</p>;

const onboarding = (starting: string) => `/dispatch/dispatchers?status=ONBOARDING&starting=${starting}`;
/** The Dispatchers list of everyone who joined or left in the report's period (section 62), on the All tab so earlier stays count too. */
export const peopleHref = (period: ReportPeriod, changes: Record<string, string>) => `/dispatch/dispatchers?${new URLSearchParams({ status: 'ALL', ...changes })}`.replace(/RANGE/g, `${period.from}..${period.to}`);
export function StartingCard({ starting }: { starting: Starting }) {
  return <Card><CardHeader title={`Starting work: ${plural(starting.total, 'person')}`} description="Approved or rehired, not working yet. One count for Dispatch and IT."
    actions={<Link href="/dispatch/dispatchers?status=ONBOARDING" className="inline-flex items-center gap-1 text-sm text-primary underline-offset-4 hover:underline">Open Onboarding tab<ArrowRight aria-hidden="true" className="size-4" /></Link>} />
    <CardBody><Rows rows={[{ label: 'New hires: IT setup open', value: starting.newHires, href: onboarding('NEW_HIRE') }, { label: 'Rehired: IT restoring their accounts', value: starting.rehires, href: onboarding('REHIRE') },
      { label: 'Promoted: IT adding their dispatcher setup', value: starting.promoted, href: onboarding('PROMOTION') }, { label: 'Rehired, nothing for IT: first day back ahead', value: starting.firstDayAhead, href: onboarding('FIRST_DAY_AHEAD') }]} /></CardBody></Card>;
}

export function OverviewView({ data, links }: { data: OverviewReport; links: Record<string, string> }) {
  const { dispatch, safety, it, insurance } = data, since = before(data.period);
  return <div className="grid gap-6">
    <Section title="Onboarding and Dispatch" href={links.dispatch}><Tiles>
      <Tile label="Hired (approved)" href={peopleHref(data.period, { joined: 'RANGE', joinedHow: 'HIRED' })} value={dispatch.approved.value} change={change(dispatch.approved)} good="up" note={vs(dispatch.approved.previous)} />
      <Tile label="Days to a decision" value={days(dispatch.decisionDays.value)} unit="days" change={change(dispatch.decisionDays)} good="down" note={dispatch.decisionDays.previous !== null ? `median, vs ${dispatch.decisionDays.previous}` : 'median'} />
      <Tile label="Working now" value={dispatch.working.value} change={change(dispatch.working)} note={since && dispatch.working.previous !== null ? `vs ${dispatch.working.previous} on ${since}` : undefined} href="/dispatch/dispatchers?status=ACTIVE" spark={dispatch.spark} />
      <Tile label="Turnover" value={dispatch.turnover.value === null ? `${dispatch.left.value} left` : `${dispatch.turnover.value}%`} change={change(dispatch.turnover)} changeUnit="pts" good="down" note={dispatch.turnover.value === null ? 'rates show from 10 people working' : `${dispatch.left.value} left`} />
    </Tiles></Section>
    <StartingCard starting={data.starting} />
    <Section title="Safety" href={links.safety}><Tiles>
      <Tile label="Drivers cleared" href={`/safety/drivers?status=ALL&cleared=${data.period.from}..${data.period.to}`} value={safety.cleared.value} change={change(safety.cleared)} good="up" note={vs(safety.cleared.previous)} />
      <Tile label="Days from lead to cleared" value={days(safety.clearDays.value)} unit="days" change={change(safety.clearDays)} good="down" note="median" />
      <Tile label="Documents up to date" value={safety.documents.share === null ? '—' : `${safety.documents.share}%`} note={`${safety.documents.expired} expired, ${safety.documents.expiring} expire within 30 days`} />
      <Tile label="Drivers on hold now" value={safety.onHold} />
    </Tiles></Section>
    <Section title="IT" href={links.it}><Tiles>
      <Tile label="Checklists finished" href={`/it/tasks?view=all&finished=${data.period.from}..${data.period.to}`} value={it.finished.value} change={change(it.finished)} note={`${it.setups} setups, ${it.removals} removals, ${it.other} other`} />
      <Tile label="Removals done by the last day" value={it.onTime.share === null ? '—' : `${it.onTime.share}%`} note={`${it.onTime.onTime} of ${it.onTime.total}${it.onTime.previousShare !== null ? ` · before ${it.onTime.previousShare}%` : ''}`} />
      <Tile label="Removals past their day now" value={it.pastDueNow} href="/it/tasks?view=removal" />
      <Tile label="Blocked tasks now" value={it.blocked.tasks} note={plural(it.blocked.checklists, 'checklist')} href="/it/tasks?view=open" />
    </Tiles></Section>
    <Section title="Insurance" href={links.insurance}><Tiles>
      <Tile label="Open claims now" value={insurance.open.value} change={change(insurance.open)} note={[since && insurance.open.previous !== null ? `vs ${insurance.open.previous} on ${since}` : null, insurance.oldestDays !== null ? `oldest ${insurance.oldestDays} days` : null].filter(Boolean).join('; ') || undefined} href="/insurance/claims?status=ACTIVE" />
      <Tile label="No change in 30 days" value={insurance.stale} href="/insurance/claims?status=STALE" />
      <Tile label="Paid on claims" href={`/insurance/claims?status=ALL&happened=${data.period.from}..${data.period.to}`} value={formatValue(insurance.totals.paid, 'money')} note={`of ${formatValue(insurance.totals.claimed, 'money')} claimed, claims from this period`} />
      <Tile label="COIs and policies expiring" value={insurance.expiring.coi.expiring + insurance.expiring.policies.expiring} note="within 30 days" href="/insurance/company-documents" />
    </Tiles></Section>
    <Rule />
  </div>;
}

const TENURE: Record<string, string> = { UNDER_30_DAYS: 'Under 30 days', '1_TO_3_MONTHS': '1 to 3 months', '3_TO_6_MONTHS': '3 to 6 months', '6_TO_12_MONTHS': '6 to 12 months', '1_TO_2_YEARS': '1 to 2 years', OVER_2_YEARS: 'Over 2 years' };
const LEAVE: Record<string, string> = { UP_TO_A_WEEK: 'Up to a week', '1_TO_2_WEEKS': '1 to 2 weeks', '2_TO_4_WEEKS': '2 to 4 weeks', OVER_4_WEEKS: 'Over 4 weeks' };
export const CATEGORY: Record<string, string> = { JOB: 'Another job', PAY: 'Pay or schedule', PERSONAL: 'Personal or family', MOVED: 'Moving away', ROLE: 'Didn’t suit the role', OTHER: 'Something else', UNKNOWN: 'Not known' };
const KINDS: Record<string, string> = { NEW_HIRE: 'New hires', PROMOTED: 'Promoted', REHIRED: 'Rehired' };

export function DispatchView({ data, part, partLinks, everyRecord = false }: { data: DispatchReport; part: 'hiring' | 'people' | 'drivers'; partLinks: { key: string; label: string; href: string }[]; everyRecord?: boolean }) {
  // Invitations and Applications show a dispatch manager their own only, so their counts link only for whoever sees every record.
  const range = `${data.period.from}..${data.period.to}`;
  const decided = (decision: string) => everyRecord ? `/onboarding/applications?${new URLSearchParams({ status: 'ALL', decision, decided: range })}` : undefined;
  const ctx = context(data.period), lead = data.scope === 'TEAMS', since = before(data.period);
  const picker = <nav aria-label="Part of this report" className="inline-flex w-fit flex-wrap rounded-md border border-border bg-muted p-0.5">{partLinks.map(link =>
    <Link key={link.key} href={link.href} aria-current={link.key === part ? 'page' : undefined} className={`rounded-sm px-3 py-1 text-[13px] font-medium ${link.key === part ? 'bg-card text-foreground shadow-sm' : 'text-muted-foreground hover:text-foreground'}`}>{link.label}</Link>)}</nav>;
  if (part === 'hiring' && data.hiring) {
    const h = data.hiring, unitLabel = (key: string) => bucketLabel(key, h.unit, data.period.from);
    return <div className="grid gap-6">{picker}
      <Tiles>
        <Tile label="Approved" href={decided('APPROVE')} value={h.approved.value} change={change(h.approved)} good="up" note={vs(h.approved.previous)} />
        <Tile label="Days to a decision" value={days(h.decisionDays.value)} unit="days" change={change(h.decisionDays)} good="down" note="median" spark={h.weekly.filter(row => row.medianDays !== null).map(row => row.medianDays!)} />
        <Tile label="Changes requested" value={h.changesShare.value === null ? '—' : `${h.changesShare.value}%`} change={change(h.changesShare)} changeUnit="pts" note={`${h.decisions.changes} of ${h.decisions.total} decisions`} />
        <Tile label="Approval to working" value={days(h.toWorking.value)} unit="days" change={change(h.toWorking)} good="down" note="median, new hires" />
      </Tiles>
      <Grid>
        <ChartCard title="From invitation to approval" description={`Follows the ${h.funnel.created} invitations created in this period, to today`} context={ctx}
          chart={<Bars labelWidth={150} rows={[{ label: 'Invitations created', value: h.funnel.created, href: everyRecord ? `/onboarding/invitations?created=${range}` : undefined, note: `${h.funnel.created - h.funnel.claimed} never claimed` },
            { label: 'Claimed', value: h.funnel.claimed, note: share(h.funnel.claimed, h.funnel.created, 'created') }, { label: 'Sent for review', value: h.funnel.sent, note: share(h.funnel.sent, h.funnel.claimed, 'claimed') },
            { label: 'Approved', value: h.funnel.approved, note: share(h.funnel.approved, h.funnel.sent, 'sent') }]} />}
          table={{ columns: [{ label: 'Step' }, { label: 'Invitations', align: 'right' }], rows: [['Invitations created', h.funnel.created], ['Claimed', h.funnel.claimed], ['Sent for review', h.funnel.sent], ['Approved', h.funnel.approved]] }}
          source={h.funnel.fromEarlier ? `The other ${h.funnel.fromEarlier} of this period’s ${h.approved.value} approvals came from invitations created earlier. Catch-up links are left out.` : 'Catch-up links are left out.'} />
        <ChartCard title="Days to a decision" description="Median days from sending to a decision, by the week or month it was decided" context={ctx}
          chart={<Columns labels={h.weekly.map(row => unitLabel(row.key))} every={h.weekly.length > 8 ? 3 : 1} format="days" series={[{ name: 'Median days', color: SERIES.blue, values: h.weekly.map(row => row.medianDays) }]} />}
          table={{ columns: [{ label: h.unit === 'week' ? 'Week of' : 'Month' }, { label: 'Median days', align: 'right' }, { label: 'Decisions', align: 'right' }], rows: h.weekly.map(row => [unitLabel(row.key), days(row.medianDays), row.decisions]) }} />
      </Grid>
      <Grid>
        <ChartCard title="What decisions were" description={`The ${h.decisions.total} decisions made in this period, second rounds included`} context={ctx}
          chart={<Bars labelWidth={150} rows={[{ label: 'Approved', value: h.decisions.approved, href: decided('APPROVE'), note: pct(h.decisions.approved, h.decisions.total) },
            { label: 'Changes requested', value: h.decisions.changes, note: `${pct(h.decisions.changes, h.decisions.total)}; ${h.decisions.cameBack} came back` },
            { label: 'Rejected', value: h.decisions.rejected, href: decided('REJECT'), note: pct(h.decisions.rejected, h.decisions.total) }]} />}
          table={{ columns: [{ label: 'Decision' }, { label: 'Decisions', align: 'right' }], rows: [['Approved', h.decisions.approved], ['Changes requested', h.decisions.changes], ['Rejected', h.decisions.rejected]] }} />
        <ChartCard title="From approval to working" description={`Median days, for the ${h.toWorkingKinds.reduce((sum, row) => sum + row.people, 0)} people who started working in this period`} context={ctx}
          chart={<Bars labelWidth={150} format="days" plain rows={h.toWorkingKinds.map(row => ({ label: `${KINDS[row.kind] ?? 'Others'} (${row.people})`, value: row.median ?? 0, text: days(row.median) === '—' ? '—' : `${row.median} days`,
            note: row.waiting !== null && row.working !== null ? `${row.waiting} waiting for IT, ${row.working} IT working` : undefined }))} />}
          table={{ columns: [{ label: 'Who' }, { label: 'People', align: 'right' }, { label: 'Median days', align: 'right' }, { label: 'Waiting for IT', align: 'right' }, { label: 'IT working', align: 'right' }],
            rows: h.toWorkingKinds.map(row => [KINDS[row.kind] ?? 'Others', row.people, days(row.median), days(row.waiting), days(row.working)]) }}
          source="Medians of each part, so the parts don’t always add up to the whole. A rehire with nothing for IT counts to their first day back." />
      </Grid>
    </div>;
  }
  if (part === 'drivers') {
    const d = data.drivers;
    return <div className="grid gap-6">{!lead && picker}
      <Tiles>
        <Tile label="Drivers per dispatcher" value={d.average ?? '—'} change={d.average !== null && d.averagePrevious !== null ? Math.round((d.average - d.averagePrevious) * 10) / 10 : null} note={d.averagePrevious !== null && since ? `average now, vs ${d.averagePrevious} on ${since}` : 'average now'} />
        <Tile label="Dispatchers without drivers" value={d.withoutDrivers.value} change={change(d.withoutDrivers)} note={vs(d.withoutDrivers.previous, since ? `vs` : 'vs')} href="/dispatch/dispatchers?status=ACTIVE&drivers=WITHOUT" />
        <Tile label="Dispatchers per support or updater" value={d.helpers ? Math.round(d.dispatchers / d.helpers * 10) / 10 : '—'} note={`${d.helpers} supports and updaters, ${d.dispatchers} dispatchers`} />
        <Tile label="Away now" value={d.awayNow} note={[d.leaveMedian !== null ? `median leave ${d.leaveMedian} days` : null, d.nextBack ? `next back ${new Date(`${d.nextBack}T12:00:00Z`).toLocaleDateString('en-US', { month: 'short', day: 'numeric', timeZone: 'UTC' })}` : null].filter(Boolean).join('; ') || undefined} href="/dispatch/dispatchers?status=ON_LEAVE" />
      </Tiles>
      <Grid>
        <ChartCard title="Drivers per dispatcher" description={`Active dispatchers by how many drivers they have now (${d.dispatchers} dispatchers)`} context={ctx}
          chart={<Columns labels={d.histogram.map(row => row.drivers === '0' ? 'None' : row.drivers)} valueLabel="all" hints={['Opens the dispatchers with no drivers']} series={[{ name: 'Dispatchers', color: SERIES.blue, values: d.histogram.map(row => row.count) }]} />}
          table={{ columns: [{ label: 'Drivers' }, { label: 'Dispatchers', align: 'right' }], rows: d.histogram.map(row => [row.drivers === '0' ? 'None' : row.drivers === '7+' ? '7 or more' : row.drivers, row.drivers === '0' ? { text: String(row.count), href: '/dispatch/dispatchers?status=ACTIVE&drivers=WITHOUT' } : String(row.count)]) }}
          source="Drivers assigned now. A driver covered while their dispatcher is away counts for whoever covers." />
        <ChartCard title="Leave" description={`The ${d.leaves.reduce((sum, row) => sum + row.count, 0)} leaves that started in this period, by length`} context={ctx}
          chart={<Bars labelWidth={120} plain rows={d.leaves.map(row => ({ label: LEAVE[row.band] ?? row.band, value: row.count }))} />}
          table={{ columns: [{ label: 'Length' }, { label: 'Leaves', align: 'right' }], rows: d.leaves.map(row => [LEAVE[row.band] ?? row.band, String(row.count)]) }}
          source="From the first day away to the day they worked again; a leave still going counts to today." />
      </Grid>
      <TableCard title="By team" description="Now" context={ctx} table={{ columns: [{ label: 'Team' }, { label: 'Dispatchers', align: 'right' }, { label: 'Drivers', align: 'right' }, { label: 'Per dispatcher', align: 'right' }, { label: 'Without drivers', align: 'right' }, { label: 'Supports and updaters', align: 'right' }],
        rows: [...d.teams.map(row => [row.name, row.teamId ? { text: String(row.dispatchers), href: `/dispatch/dispatchers?status=ACTIVE&teamId=${row.teamId}` } : String(row.dispatchers), String(row.drivers), row.dispatchers ? String(Math.round(row.drivers / row.dispatchers * 10) / 10) : '—', String(row.withoutDrivers), String(row.helpers)] as Cell[]),
          ['All', String(d.dispatchers), String(d.teams.reduce((sum, row) => sum + row.drivers, 0)), d.average === null ? '—' : String(d.average), String(d.withoutDrivers.value), String(d.helpers)]] }} />
    </div>;
  }
  const p = data.people, label = (key: string) => bucketLabel(key, p.unit, data.period.from);
  const zero = { value: 0, previous: null };
  const hires = p.hires ?? zero, rehires = p.rehires ?? zero, promotions = p.promotions ?? zero;
  const headcount = <ChartCard title={`People working, end of each ${p.unit}`} description="Active, including on leave and on notice; people starting work are left out" context={ctx}
      chart={<Columns labels={p.monthly.map(row => label(row.key))} stacked series={[{ name: 'Dispatchers', color: SERIES.blue, values: p.monthly.map(row => row.dispatchers) }, { name: 'Supports', color: SERIES.orange, values: p.monthly.map(row => row.supports) }, { name: 'Updaters', color: SERIES.aqua, values: p.monthly.map(row => row.updaters) }]} />}
      table={{ columns: [{ label: p.unit === 'week' ? 'Week of' : 'Month' }, { label: 'Dispatchers', align: 'right' }, { label: 'Supports', align: 'right' }, { label: 'Updaters', align: 'right' }], rows: p.monthly.map(row => [label(row.key), row.dispatchers, row.supports, row.updaters]) }}
      source="Counts everyone who had started and not left on that day, whatever their MC; people with No MC yet are included." />;
  const people = <Grid>{headcount}
    <ChartCard title="Joined and left" description="Joined is hires and rehires; the number over each column is the net change" context={ctx}
      chart={<Columns labels={p.monthly.map(row => label(row.key))} stacked net valueLabel="all" height={200}
        hints={p.monthly.map(row => `Hires ${row.hires ?? 0}, rehires ${row.rehires ?? 0}, left ${row.left}.${row.promotions ? ` Promotions (${row.promotions}) change position, not the count.` : ''}`)}
        series={[{ name: 'Joined', color: SERIES.yellow, values: p.monthly.map(row => (row.hires ?? 0) + (row.rehires ?? 0)) }, { name: 'Left', color: SERIES.magenta, values: p.monthly.map(row => -row.left) }]} />}
      table={{ columns: [{ label: p.unit === 'week' ? 'Week of' : 'Month' }, { label: 'Hires', align: 'right' }, { label: 'Rehires', align: 'right' }, { label: 'Promotions', align: 'right' }, { label: 'Left', align: 'right' }, { label: 'Net', align: 'right' }],
        rows: p.monthly.map(row => { const net = (row.hires ?? 0) + (row.rehires ?? 0) - row.left; return [label(row.key), row.hires ?? 0, row.rehires ?? 0, row.promotions ?? 0, row.left, `${net > 0 ? '+' : ''}${net}`]; }) }}
      source="Joined counts the day someone was approved or rehired, so it runs ahead of People working while IT sets them up." />
  </Grid>;
  const turnover = p.turnover.value === null ? <Tile label="Left" value={p.left.value} change={change(p.left)} good="down" note="turnover shows from 10 people working" />
    : <Tile label="Turnover" value={`${p.turnover.value}%`} change={change(p.turnover)} changeUnit="pts" good="down" note={`left ÷ average working (${p.averageWorking})`} />;
  if (lead) return <div className="grid gap-6">
    <Tiles>
      <Tile label="Working now" value={p.working.value} change={change(p.working)} href="/team" />
      <Tile label="Left" value={p.left.value} note={p.turnover.value === null ? 'turnover shows from 10 people working' : `turnover ${p.turnover.value}%: ${p.left.value} left ÷ ${p.averageWorking} working on average`} />
      <Tile label="Away now" value={data.drivers.awayNow} />
    </Tiles>
    <Grid>
      <ChartCard title="Drivers per dispatcher" description={`Your ${data.drivers.dispatchers} dispatchers, now`} context={ctx}
        chart={<Columns labels={data.drivers.histogram.map(row => row.drivers === '0' ? 'None' : row.drivers)} valueLabel="all" series={[{ name: 'Dispatchers', color: SERIES.blue, values: data.drivers.histogram.map(row => row.count) }]} />}
        table={{ columns: [{ label: 'Drivers' }, { label: 'Dispatchers', align: 'right' }], rows: data.drivers.histogram.map(row => [row.drivers === '0' ? 'None' : row.drivers === '7+' ? '7 or more' : row.drivers, String(row.count)]) }} />
      {headcount}
    </Grid>
  </div>;
  return <div className="grid gap-6">{picker}
    <Tiles cols={5}>
      <Tile label="Hired" value={hires.value} change={change(hires)} good="up" href={peopleHref(data.period, { joined: 'RANGE', joinedHow: 'HIRED' })} />
      <Tile label="Rehired" value={rehires.value} change={change(rehires)} href={peopleHref(data.period, { joined: 'RANGE', joinedHow: 'REHIRED' })} />
      <Tile label="Promoted" value={promotions.value} change={change(promotions)} note="support to dispatcher" href={peopleHref(data.period, { joined: 'RANGE', joinedHow: 'PROMOTED' })} />
      <Tile label="Left" value={p.left.value} change={change(p.left)} good="down" href={peopleHref(data.period, { left: 'RANGE' })} />
      {turnover}
    </Tiles>
    {people}
    <Grid>
      <ChartCard title="How long people stayed" description={`Time worked by the ${p.left.value} who left in this period${p.unknownStart ? `; ${p.unknownStart} with no recorded start date are left out` : ''}`} context={ctx}
        chart={<Bars labelWidth={120} plain rows={(p.tenure ?? []).map(row => ({ label: TENURE[row.band] ?? row.band, value: row.count }))} />}
        table={{ columns: [{ label: 'Time worked' }, { label: 'People', align: 'right' }], rows: (p.tenure ?? []).map(row => [TENURE[row.band] ?? row.band, String(row.count)]) }}
        source="Each stay of someone rehired counts apart." />
      <ChartCard title="Why people left" description="From the reason chosen when marking them as leaving or as left" context={ctx}
        chart={<div className="grid gap-3"><Bars labelWidth={170} series={[{ name: 'They chose to leave', color: SERIES.blue }, { name: 'The company ended it', color: SERIES.orange }, { name: 'Not known', color: SERIES.aqua }]}
          rows={reasonRows(p.reasons ?? []).map(row => ({ ...row, href: peopleHref(data.period, { left: 'RANGE', leftCategory: row.key }) }))} />{!!p.notCategorised && <p className="text-xs leading-4 text-muted-foreground"><Link className="underline underline-offset-2" href={peopleHref(data.period, { left: 'RANGE', leftCategory: 'NONE' })}>{plural(p.notCategorised, 'person')}</Link> who left without a reason chosen show as Not categorised.</p>}</div>}
        table={{ columns: [{ label: 'Main reason' }, { label: 'They chose', align: 'right' }, { label: 'The company', align: 'right' }, { label: 'Not known', align: 'right' }], rows: [...reasonRows(p.reasons ?? []).map(row => [row.label, ...(row.parts ?? []).map(String)]), ['Not categorised', String(p.notCategorised ?? 0), '', '']] }} />
    </Grid>
    <TableCard title="By MC" description="Where people work now or last worked. Turnover shows from 10 people working; smaller groups show counts only" context={ctx}
      table={{ columns: [{ label: 'MC' }, { label: 'Working now', align: 'right' }, { label: 'Joined', align: 'right' }, { label: 'Left', align: 'right' }, { label: 'Net', align: 'right' }, { label: 'Turnover', align: 'right' }],
        rows: (p.mcs ?? []).map(row => [row.name, row.mcId ? { text: String(row.working), href: `/dispatch/dispatchers?status=ACTIVE&mcId=${row.mcId}` } : String(row.working), String(row.joined), String(row.left), `${row.joined - row.left > 0 ? '+' : ''}${row.joined - row.left}`, row.turnover === null ? 'Too few' : `${row.turnover}%`]) }} />
  </div>;
}
const share = (part: number, whole: number, of: string) => whole ? `${Math.round(part / whole * 100)}% of ${of}` : undefined;
const pct = (part: number, whole: number) => whole ? `${Math.round(part / whole * 100)}%` : '—';
function reasonRows(reasons: { decision: string | null; category: string; count: number }[]) {
  const order = ['JOB', 'PAY', 'PERSONAL', 'MOVED', 'ROLE', 'OTHER', 'UNKNOWN'];
  return order.filter(key => reasons.some(row => row.category === key)).map(key => {
    const of = (decision: string | null) => reasons.filter(row => row.category === key && (row.decision ?? 'UNKNOWN') === (decision ?? 'UNKNOWN')).reduce((sum, row) => sum + row.count, 0);
    const parts = [of('THEM'), of('COMPANY'), of('UNKNOWN')];
    return { key, label: CATEGORY[key], value: parts.reduce((sum, n) => sum + n, 0), parts };
  });
}

const STEP: Record<string, string> = { LEAD: 'Lead', APPLYING: 'Filling in the application', SCREENING: 'Screening', DECISION: 'Waiting for a decision', CLEARANCE: 'Approved, in clearance' };
const STEP_HREF: Record<string, string> = { LEAD: '/safety/drivers?status=LEAD', SCREENING: '/safety/drivers?status=SCREENING', DECISION: '/safety/drivers?status=DECISION' };
// The status a step's drivers have on Safety › Drivers (its tab, or the status itself), for the over-14-days link.
const STEP_STATUS: Record<string, string> = { LEAD: 'LEAD', APPLYING: 'APPLYING', SCREENING: 'SCREENING', DECISION: 'DECISION', CLEARANCE: 'APPROVED' };
const WAITING: Record<string, string> = { PREVIOUS_EMPLOYERS: 'previous employers', MEDICAL_REGISTRY: 'medical registry', ROAD_TEST: 'road test', E_VERIFY: 'E-Verify' };
const DOCUMENT: Record<string, string> = { LICENSE: 'License', MEDICAL_CARD: 'Medical card', WORK_AUTHORIZATION: 'Work permit', OWNER: 'Insurance and registration' };
export function SafetyView({ data }: { data: SafetyReport }) {
  const ctx = context(data.period), label = (key: string) => bucketLabel(key, data.unit, data.period.from), own = data.scope === 'OWN', lead = data.scope === 'LEAD';
  // Safety › Drivers lists every driver, so its counts link only where the report counts every driver too.
  const everyone = !own && !lead;
  const pipeline = <ChartCard title="Where drivers are now" description="Open drivers by step, with how long they’ve been there" context={ctx}
    chart={<Bars labelWidth={190} rows={data.pipeline.map(step => ({ label: STEP[step.step] ?? step.step, value: step.count, href: STEP_HREF[step.step] ?? '/safety/drivers?status=OPEN',
      note: step.over14 ? `${step.over14} over 14 days` : step.count ? 'none over 14 days' : undefined,
      hint: [step.medianDays !== null ? `Median ${step.medianDays} days here` : null, step.waitingOn.length ? `Most often waiting on: ${step.waitingOn.map(item => `${WAITING[item.key] ?? item.key} (${item.count})`).join(', ')}` : null].filter(Boolean).join('. ') || undefined }))} />}
    table={{ columns: [{ label: 'Step' }, { label: 'Drivers', align: 'right' }, { label: 'Median days there', align: 'right' }, { label: 'Over 14 days', align: 'right' }], rows: data.pipeline.map(step => [STEP[step.step] ?? step.step, step.count, days(step.medianDays), step.over14 && everyone && STEP_STATUS[step.step] ? { text: String(step.over14), href: `/safety/drivers?status=${STEP_STATUS[step.step]}&over=14` } : String(step.over14)]) }}
    source="Days count from when the driver reached the step." />;
  const documents = <ChartCard title="Documents" description="Licenses, medical cards, work permits and owner-operator papers of approved and cleared drivers, today. Up to date means not expired and not expiring within 30 days." context={ctx}
    chart={<StatusSplit parts={[{ label: 'Up to date', value: data.documents.upToDate, tone: 'success' }, { label: 'Expire within 30 days', value: data.documents.expiring, tone: 'warning', href: '/safety/expiring' }, { label: 'Expired', value: data.documents.expired, tone: 'danger', href: '/safety/expiring' }]} />}
    table={{ columns: [{ label: 'Document' }, { label: 'Up to date', align: 'right' }, { label: 'Expiring within 30 days', align: 'right' }, { label: 'Expired', align: 'right' }], rows: data.documents.byKind.map(row => [DOCUMENT[row.kind] ?? row.kind, String(row.upToDate), row.expiring, row.expired]) }} />;
  const incidents = <ChartCard title={`Incidents each ${data.unit}`} description={own ? `Your drivers` : 'Two counts side by side, on one scale'} context={ctx}
    chart={<Columns labels={data.incidents.map(row => label(row.key))} series={[{ name: 'Preventable accidents', color: SERIES.blue, values: data.incidents.map(row => row.preventable) }, { name: 'Out-of-service inspections', color: SERIES.orange, values: data.incidents.map(row => row.outOfService) }]} />}
    table={{ columns: [{ label: data.unit === 'week' ? 'Week of' : 'Month' }, { label: 'Preventable accidents', align: 'right' }, { label: 'Out-of-service inspections', align: 'right' }, { label: 'All incidents', align: 'right' }], rows: data.incidents.map(row => [label(row.key), String(row.preventable), String(row.outOfService), String(row.all)]) }}
    source="Voided incidents are left out. An accident counts as preventable once that’s settled." />;
  const tests = data.tests && <ChartCard title="Drug and alcohol tests" description={own ? 'Totals for your drivers only. You see these because you’re their Safety Manager.' : 'Totals only. Who tested is never shown here.'} context={ctx}
    chart={<Tiles><Tile label="Tests recorded" value={data.tests.recorded} /><Tile label="Negative" value={data.tests.negative} /><Tile label="Not negative or refused" value={data.tests.notNegative + data.tests.refused} /><Tile label="Cancelled" value={data.tests.cancelled} /></Tiles>}
    table={{ columns: [{ label: 'Result' }, { label: 'Tests', align: 'right' }], rows: [['Negative', String(data.tests.negative)], ['Not negative', String(data.tests.notNegative)], ['Refused', String(data.tests.refused)], ['Cancelled', String(data.tests.cancelled)]] }} />;
  if (lead && data.lead) return <div className="grid gap-6">
    <Tiles>
      <Tile label="New leads" value={data.lead.newLeads.value} change={change(data.lead.newLeads)} />
      <Tile label="Sent for a decision" value={data.lead.sent.value} change={change(data.lead.sent)} />
      <Tile label="Days from lead to decision" value={days(data.lead.toDecision.value)} unit="days" change={change(data.lead.toDecision)} good="down" note="median" />
      <Tile label="Drug and alcohol tests" value="" restricted note="Seen by the Safety Director, the GM, administrators and each driver’s Safety Manager" />
    </Tiles>
    {pipeline}
  </div>;
  return <div className="grid gap-6">
    <Tiles>
      <Tile label={own ? 'Cleared' : 'Drivers cleared'} href={everyone ? `/safety/drivers?status=ALL&cleared=${data.period.from}..${data.period.to}` : undefined} value={data.cleared.value} change={change(data.cleared)} good="up" note={vs(data.cleared.previous)} spark={own ? undefined : data.monthly.map(row => row.cleared)} />
      <Tile label="Days from lead to cleared" value={days(data.clearDays.value)} unit="days" change={change(data.clearDays)} good="down" note="median" />
      <Tile label="Yearly reviews overdue now" value={data.reviewsOverdue} href="/safety/expiring" />
      <Tile label="Drivers on hold now" value={data.onHold} note="reasons stay on each driver’s page" />
    </Tiles>
    {!own && <Grid>{pipeline}
      <ChartCard title="Days from lead to cleared" description={`Median for the drivers cleared each ${data.unit}`} context={ctx}
        chart={<Columns labels={data.monthly.map(row => label(row.key))} format="days" series={[{ name: 'Median days', color: SERIES.blue, values: data.monthly.map(row => row.medianDays) }]} />}
        table={{ columns: [{ label: data.unit === 'week' ? 'Week of' : 'Month' }, { label: 'Median days', align: 'right' }, { label: 'Lead to approved', align: 'right' }, { label: 'Approved to cleared', align: 'right' }, { label: 'Cleared', align: 'right' }],
          rows: data.monthly.map(row => [label(row.key), days(row.medianDays), days(row.toApproved), days(row.toCleared), String(row.cleared)]) }}
        source="The table splits each median at the decision. Drivers added from their paper file are left out." /></Grid>}
    <Grid>{documents}{own ? tests : incidents}</Grid>
    {own ? incidents : tests}
  </div>;
}

const IT_KIND: Record<string, { label: string; from: string }> = { DISPATCHER_SETUP: { label: 'Dispatcher setup', from: 'from approval' }, SUPPORT_SETUP: { label: 'Support setup', from: 'from asked' }, REHIRE_RESTORE: { label: 'Rehire or restore', from: 'from asked' },
  LEAVE_SUSPEND: { label: 'Leave: suspend', from: 'from the first day away' }, LEAVE_RESTORE: { label: 'Leave: restore', from: 'from asked' }, ACCOUNT: { label: 'Account requests', from: 'from asked' }, SEAT: { label: 'Load board seats', from: 'from sent to IT' } };
export function ItView({ data }: { data: ItReport }) {
  const ctx = context(data.period), label = (key: string) => bucketLabel(key, data.unit, data.period.from), t = data.onTime;
  // IT tasks, all views, finished in the period (section 62).
  const finished = (more: Record<string, string> = {}) => `/it/tasks?${new URLSearchParams({ view: 'all', finished: `${data.period.from}..${data.period.to}`, ...more })}`;
  return <div className="grid gap-6">
    <Tiles>
      <Tile label="Setups finished" value={data.setups.value} change={change(data.setups)} href={finished({ kind: 'SETUP' })} />
      <Tile label="Removals finished" value={data.removals.value} change={change(data.removals)} href={finished({ kind: 'REMOVAL' })} />
      <Tile label="Removals past their day now" value={data.pastDueNow} href="/it/tasks?view=removal" />
      <Tile label="Blocked tasks now" value={data.blocked.tasks} note={plural(data.blocked.checklists, 'checklist')} href="/it/tasks?view=open" />
    </Tiles>
    <Grid>
      <Card><CardHeader title="Removals done by the last day" description="Access ends on the last day, or the day a manager asked for it to end now." />
        <CardBody>
          <p className="flex items-baseline gap-2 text-[34px] font-semibold leading-10 tabular-nums">{t.share === null ? '—' : `${t.share}%`}<small className="text-sm font-normal text-muted-foreground">{t.onTime} of {t.total}{t.previousShare !== null ? ` · before ${t.previousShare}% (${t.previousOnTime} of ${t.previousTotal})` : ''}</small></p>
          <div role="img" aria-label={`${t.share ?? 0}% done by the last day`} className="my-2 h-2.5 overflow-hidden rounded bg-muted"><span className="block h-full rounded-r bg-success" style={{ width: `${t.share ?? 0}%` }} /></div>
          <Rows rows={[{ label: 'Finished on or before the day', value: t.onTime }, { label: 'Finished after the day', value: t.late, href: finished({ late: '1' }) }, { label: 'Open and past the day now', value: data.pastDueNow, href: '/it/tasks?view=removal' }]} />
        </CardBody></Card>
      <ChartCard title="Days to finish" description="Median days, from when IT could start to done" context={ctx}
        chart={<Bars labelWidth={170} plain rows={data.days.filter(row => row.finished).map(row => ({ label: IT_KIND[row.kind]?.label ?? row.kind, value: row.medianDays ?? 0, text: row.medianDays === null ? '—' : `${row.medianDays} days`, note: IT_KIND[row.kind]?.from }))} />}
        table={{ columns: [{ label: 'Checklist' }, { label: 'Counted from' }, { label: 'Median days', align: 'right' }, { label: 'Finished', align: 'right' }], rows: data.days.map(row => [IT_KIND[row.kind]?.label ?? row.kind, IT_KIND[row.kind]?.from ?? '', days(row.medianDays), String(row.finished)]) }}
        source="A leave can be recorded weeks ahead, and a team lead’s seat request waits for a manager first, so those count from when IT could act." />
    </Grid>
    <ChartCard title="Checklists finished" description="Setups and removals side by side, on one scale" context={ctx}
      chart={<Columns labels={data.weekly.map(row => label(row.key))} every={data.weekly.length > 8 ? 3 : 1} series={[{ name: 'Setups', color: SERIES.blue, values: data.weekly.map(row => row.setups) }, { name: 'Removals', color: SERIES.orange, values: data.weekly.map(row => row.removals) }]} />}
      table={{ columns: [{ label: data.unit === 'week' ? 'Week of' : 'Month' }, { label: 'Setups', align: 'right' }, { label: 'Removals', align: 'right' }], rows: data.weekly.map(row => [label(row.key), String(row.setups), String(row.removals)]) }}
      source="Cancelled checklists are left out. This measures the process, never a person." />
    {data.help && <HelpPart help={data.help} period={data.period} />}
  </div>;
}
// Rates show from 10 requests, as Reports decided (section 62).
const RATE_MINIMUM = 10;
const HELP_KIND: Record<string, string> = { EMAIL: 'Email', RINGCENTRAL: 'RingCentral', LOAD_BOARD: 'Load board', DEVICE: 'Computer or phone', SIGN_IN: 'Sign-in or password', OTHER: 'Something else', NONE: 'Not sorted' };
const HELP_SOURCE: Record<string, string> = { FORWARD: 'Forwarded to the bot', MANUAL: 'Added by IT', GROUP: '/it in a group', MENTION: 'Mentioning or tagging IT', PRIVATE: 'Private chat with the bot', KEYWORD: 'An IT word in a group', CODRIVER: 'Co-driver for staff' };
const HELP_CLOSED: Record<string, string> = { FIXED: 'Fixed', AUTO: 'Closed for no answer', NOT_IT: 'Not IT’s', MANAGER: 'Ask your manager', NOTHING: 'Nothing for IT', OPEN: 'Still open' };
const hours = (value: number | null) => value === null ? '—' : value < 1 ? `${Math.max(1, Math.round(value * 60))} min` : `${Math.round(value * 10) / 10} h`;
/**
 * Section 73: help requests in the period. Counts only, never who asked (section 62). Each number opens IT tasks › Help with
 * the same filter.
 */
function HelpPart({ help, period }: { help: HelpReport; period: ItReport['period'] }) {
  const ctx = context(period), label = (key: string) => bucketLabel(key, help.unit, period.from);
  const list = (more: Record<string, string> = {}) => `/it/tasks?${new URLSearchParams({ view: 'all', opened: `${period.from}..${period.to}`, ...more })}`;
  const w = help.withinTarget;
  return <>
    <h2 className="mt-2 text-lg font-semibold">Help requests</h2>
    <Tiles>
      <Tile label="Help requests in the period" value={help.opened.value} change={change(help.opened)} href={list()} />
      <Tile label="Fixed" value={help.fixed} note={`of ${help.opened.value}`} href={list({ helpClosed: 'FIXED' })} />
      <Tile label="Median first answer" value={hours(help.medianFirstAnswerHours)} note="In IT’s hours" />
      <Tile label="Answered within the target" value={w.share === null || w.total < RATE_MINIMUM ? '—' : `${w.share}%`} note={`${w.inTime} of ${w.total} · target ${help.answerHours} h`} />
    </Tiles>
    <Grid>
      <ChartCard title="What they were about" description="Requests and the median time to fixed, in IT’s hours" context={ctx}
        chart={<Bars labelWidth={170} plain rows={help.byKind.map(row => ({ label: HELP_KIND[row.kind] ?? 'Something else', value: row.opened, text: String(row.opened), note: row.medianHoursToFixed === null ? undefined : `fixed in ${hours(row.medianHoursToFixed)}` }))} />}
        table={{ columns: [{ label: 'About' }, { label: 'Requests', align: 'right' }, { label: 'Fixed', align: 'right' }, { label: 'Median to fixed', align: 'right' }],
          rows: help.byKind.map(row => [HELP_KIND[row.kind] ?? 'Something else', { text: String(row.opened), href: list({ helpKind: row.kind }) }, String(row.fixed), hours(row.medianHoursToFixed)]) }}
        source="Each request counts once, by what it was about when it closed. Requests added as already fixed are left out of the time to fixed." />
      <Card><CardHeader title="How each request reached IT" /><CardBody>
        <Rows rows={help.bySource.map(row => ({ label: HELP_SOURCE[row.source] ?? row.source, value: row.opened, href: row.opened ? list({ helpSource: row.source }) : undefined }))} />
        <h3 className="mt-4 text-sm font-medium">How it was closed</h3>
        <Rows rows={Object.entries(HELP_CLOSED).map(([key, name]) => ({ label: name, value: help.closed[key] ?? 0, href: help.closed[key] ? list({ helpClosed: key }) : undefined }))} />
        {help.possible && <>
          <h3 className="mt-4 text-sm font-medium">Possible requests from group messages</h3>
          <Rows rows={[{ label: 'Created as requests', value: help.possible.created }, { label: 'Added to an open request', value: help.possible.added }, { label: 'Not IT’s', value: help.possible.notIt },
            { label: 'Forgotten after 3 business days', value: help.possible.forgotten }, { label: 'Ignored by Claude', value: help.possible.ignored }]} />
          <p className="mt-2 text-[13px] text-muted-foreground">From the message to IT’s decision: {hours(help.possible.medianDecisionHours)} (median, in IT’s hours).</p>
        </>}
      </CardBody></Card>
    </Grid>
    <ChartCard title="Help requests each week" description="Opened and fixed, on one scale" context={ctx}
      chart={<Columns labels={help.weekly.map(row => label(row.key))} every={help.weekly.length > 8 ? 3 : 1} series={[{ name: 'Opened', color: SERIES.blue, values: help.weekly.map(row => row.opened) }, { name: 'Fixed', color: SERIES.orange, values: help.weekly.map(row => row.fixed) }]} />}
      table={{ columns: [{ label: help.unit === 'week' ? 'Week of' : 'Month' }, { label: 'Opened', align: 'right' }, { label: 'Fixed', align: 'right' }], rows: help.weekly.map(row => [label(row.key), String(row.opened), String(row.fixed)]) }}
      source="The first answer is IT’s first answer sent, or for one IT forwarded the first note that IT answered them directly; moving a card to In progress never counts. Requests added by hand are left out of the first-answer measures. This measures the process, never a person." />
  </>;
}

const PAYERS = [{ name: 'Insurance', color: SERIES.blue }, { name: 'Driver', color: SERIES.orange }, { name: 'Rate cut', color: SERIES.aqua }, { name: 'Company', color: SERIES.yellow }];
const CLAIM_KIND: Record<string, string> = { CARGO: 'Cargo', AUTO_LIABILITY: 'Auto liability', OWN_EQUIPMENT: 'Our equipment' };
const AGE: Record<string, string> = { UNDER_30_DAYS: 'Under 30 days', '30_TO_60_DAYS': '30 to 60 days', '60_TO_90_DAYS': '60 to 90 days', OVER_90_DAYS: 'Over 90 days' };
const paidRows = (rows: PaidRow[], name: (row: PaidRow) => string) => rows.map(row => ({ label: name(row), value: row.total, reference: row.claimed, parts: [row.paid.INSURANCE, row.paid.DRIVER, row.paid.BROKER, row.paid.COMPANY],
  text: formatValue(row.total, 'money'), note: `of ${formatValue(row.claimed, 'money')}` }));
// The claims behind each row open Claims, filtered to those that happened in the period (section 62).
const paidTable = (rows: PaidRow[], first: string, name: (row: PaidRow) => string, href: (row: PaidRow) => string | undefined) => ({ columns: [{ label: first }, { label: 'Claims', align: 'right' as const }, { label: 'Claimed', align: 'right' as const }, { label: 'Insurance', align: 'right' as const }, { label: 'Driver', align: 'right' as const }, { label: 'Rate cut', align: 'right' as const }, { label: 'Company', align: 'right' as const }],
  rows: rows.map(row => [name(row), href(row) ? { text: String(row.claims), href: href(row)! } : String(row.claims), formatValue(row.claimed, 'money'), formatValue(row.paid.INSURANCE, 'money'), formatValue(row.paid.DRIVER, 'money'), formatValue(row.paid.BROKER, 'money'), formatValue(row.paid.COMPANY, 'money')]) });
export function InsuranceView({ data }: { data: InsuranceReport }) {
  const ctx = context(data.period), since = before(data.period), mcName = (row: PaidRow) => row.name ?? 'MC', kindName = (row: PaidRow) => CLAIM_KIND[row.key ?? ''] ?? 'Other';
  const happened = (more: Record<string, string>) => `/insurance/claims?${new URLSearchParams({ status: 'ALL', happened: `${data.period.from}..${data.period.to}`, ...more })}`;
  return <div className="grid gap-6">
    <Tiles>
      <Tile label="Open claims now" value={data.open.value} change={change(data.open)} note={[since && data.open.previous !== null ? `vs ${data.open.previous} on ${since}` : null, data.oldestDays !== null ? `oldest ${data.oldestDays} days` : null].filter(Boolean).join('; ') || undefined} href="/insurance/claims?status=ACTIVE" />
      <Tile label="Days to settle" value={days(data.settleDays.value)} unit="days" change={change(data.settleDays)} good="down" note={`median of the ${data.settled} settled`} />
      <Tile label="Drivers with repeat claims" value={data.repeatDrivers} note="2 or more claims in 12 months" />
      <Tile label="Driver charges" value={formatValue(data.charges.amount, 'money')} note={`${plural(data.charges.claims, 'claim')}; this year ${formatValue(data.charges.year, 'money')}`} />
    </Tiles>
    <Grid>
      <ChartCard title="Paid and claimed, by MC" description="Claims that happened in this period: who paid, against what was claimed" context={ctx}
        chart={<Bars labelWidth={140} format="money" plain series={PAYERS} referenceName="Claimed" rows={paidRows(data.byMc, mcName)} />} table={paidTable(data.byMc, 'MC', mcName, row => row.key ? happened({ mcId: row.key }) : undefined)}
        source="The workspace records money; it never moves it. Removed payments are left out." />
      <ChartCard title="Paid and claimed, by kind" description="The same claims, by what happened" context={ctx}
        chart={<Bars labelWidth={140} format="money" plain series={PAYERS} referenceName="Claimed" rows={paidRows(data.byKind, kindName)} />} table={paidTable(data.byKind, 'Kind', kindName, row => row.key ? happened({ kind: row.key }) : undefined)} />
    </Grid>
    <Grid>
      <ChartCard title="Open claims by age" description="Days since each open claim was opened, today" context={ctx}
        chart={<Bars labelWidth={110} rows={data.ages.map(row => ({ label: AGE[row.band] ?? row.band, value: row.count, href: `/insurance/claims?status=ACTIVE&age=${row.band}`, note: row.stale ? `${row.stale} with no change in 30 days` : undefined }))} />}
        table={{ columns: [{ label: 'Age' }, { label: 'Open claims', align: 'right' }, { label: 'No change in 30 days', align: 'right' }], rows: data.ages.map(row => [AGE[row.band] ?? row.band, String(row.count), String(row.stale)]) }} />
      <Card><CardHeader title="About to expire" description="Today" actions={<Link href="/insurance/company-documents" className="inline-flex items-center gap-1 text-sm text-primary underline-offset-4 hover:underline">Company documents<ArrowRight aria-hidden="true" className="size-4" /></Link>} />
        <CardBody><Rows rows={[{ label: 'COIs expiring within 30 days', value: data.expiring.coi.expiring, href: '/insurance/company-documents' }, { label: 'Policies expiring within 30 days', value: data.expiring.policies.expiring, href: '/insurance/policies' },
          { label: 'Expired COIs or policies', value: data.expiring.coi.expired + data.expiring.policies.expired }]} />
          <p className="mt-3 text-xs leading-4 text-muted-foreground">Counted the same way as the expiry reminders.</p></CardBody></Card>
    </Grid>
  </div>;
}
