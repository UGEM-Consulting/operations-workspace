import Link from 'next/link';
import { Button } from '@/components/ui/button';
import { Card, CardBody } from '@/components/ui/card';
import { EmptyState } from '@/components/ui/feedback';
import { FilterBar } from '@/components/ui/filter-bar';
import { LocalTime } from '@/components/ui/local-time';
import { Pagination } from '@/components/ui/pagination';
import { Badge } from '@/components/ui/status-badge';
import { Table } from '@/components/ui/table';
import { PageHeader } from '@/components/workspace-ui';
import { ViewOnlyMark } from '@/features/view/ui';
import { LOAD_RECOVERY_DEFAULTS, queueHref } from '@/lib/navigation';
import { StartRecovery } from './form';
import { deliveredWords, dueWords, statusOf, type ReaderList, type ReaderRow, type RecoveryList, type RecoveryOptions, type RecoveryRow } from './types';

function Two({ first, second }: { first: React.ReactNode; second?: React.ReactNode }) {
  return <><span className="block">{first}</span>{second && <span className="block text-xs text-muted-foreground">{second}</span>}</>;
}
const who = (row: ReaderRow | RecoveryRow, reader: boolean) => row.status === 'NEW' ? <>Reported <LocalTime iso={row.createdAt} format="when" />{row.createdBy && <> by {row.createdBy}</>}</>
  : row.status === 'FINDING' && row.asked ? `${row.asked} ${row.asked === 1 ? 'driver' : 'drivers'} asked` : row.status === 'ON_THE_WAY' && !row.givenTo ? 'First driver is driving again' : row.status === 'ON_THE_WAY' && row.givenTo ? [row.givenTo, row.givenTruck && `Truck ${row.givenTruck}`].filter(Boolean).join(' · ')
  : row.status === 'FINISHED' ? [deliveredWords(row), 'approvals' in row && (row.approvals ?? 0) > 1 && 'Approved again'].filter(Boolean).join(' · ') : reader && row.status === 'AMOUNTS' ? row.deliveredAt ? 'Delivered' : 'Not delivered' : row.manager && `Recovery manager: ${row.manager}`;

/** Load recovery's list (LrListScreen, LrReadersScreen): open ones in the order they need someone. Those who only read it report a stopped load instead of starting one. Without options it is the view-only list (section 102 slice 2): nothing to press, and its own address. */
export function LoadRecoveryList({ data, options, filters }: { data: RecoveryList | ReaderList; options?: RecoveryOptions; filters: Record<string, string> }) {
  const PATH = options ? '/load-recovery' : '/view/load-recovery';
  const reader = 'reader' in data, rows: (ReaderRow | RecoveryRow)[] = data.items, begin = !options ? 'Loads show here when a driver can’t deliver them.' : reader ? 'When a driver can’t deliver a load, tell the recovery managers with Report a stopped load.' : 'When a driver can’t deliver a load, start one with New load recovery.';
  const filtered = !!filters.search, count = (key: string) => data.counts[key] ?? 0;
  if (reader && data.noTeam) return <div className="space-y-6"><PageHeader title="Load recovery" />
    <Card><CardBody><EmptyState title="You don’t lead a team right now" description="Loads show here while your dispatcher record leads a team. If a driver can’t deliver a load now, call a recovery manager or ask a dispatch manager to report it." /></CardBody></Card></div>;
  return <div className="space-y-6">
    <PageHeader title="Load recovery" description={reader ? 'Loads whose driver can’t deliver them, and who has them now.' : 'Loads whose driver can’t deliver them: another driver, and who pays for what.'}
      badge={options ? undefined : <ViewOnlyMark />} action={options && <StartRecovery options={options} />} />
    <Card>
      <FilterBar path={PATH} filters={filters} defaults={LOAD_RECOVERY_DEFAULTS} searchLabel="Search driver, load or broker" phoneSelect
        statuses={[{ key: 'OPEN', label: 'Open', count: count('OPEN') }, { key: 'FINISHED', label: 'Finished', count: count('FINISHED') }, { key: 'NOT_NEEDED', label: 'Not needed', count: count('NOT_NEEDED') }, { key: 'ALL', label: 'All', count: count('ALL') }]} />
      <Table caption="Load recoveries" className="border-t border-border" rows={rows} rowKey={row => row.id} columns={[
        { key: 'number', label: 'Number and load', nowrap: true, primary: true, cell: row => <Link href={`${PATH}/${row.id}`} data-row-link="" className="block"><span data-row-name="" className="font-medium">{row.numberLabel}</span>
          <span className="block text-xs font-normal text-muted-foreground">{row.loadNumber ? `Load ${row.loadNumber}` : 'No load number'}</span><span className="block text-xs font-normal text-muted-foreground sm:hidden">{who(row, reader)}</span></Link> },
        { key: 'mc', label: 'MC and broker', hideBelow: 'xl', cell: row => <Two first={row.mc} second={row.broker} /> },
        { key: 'driver', label: 'Driver and truck', cell: row => <Two first={row.driverName ?? 'No driver'} second={row.truckNumber && `Truck ${row.truckNumber}`} /> },
        { key: 'stopped', label: 'Stopped at', cell: row => <Two first={row.stoppedAt} second={row.deliversTo && `to ${row.deliversTo}`} /> },
        { key: 'due', label: 'Delivery due, receiver’s time', hideBelow: 'lg', cell: row => <Two first={dueWords(row.deliveryDue) ?? <span className="text-muted-foreground">Not given</span>} second={row.status === 'AMOUNTS' && deliveredWords(row)} /> },
        { key: 'status', label: 'Status', action: true, cell: row => { const [label, tone] = statusOf(row.status); return <><Badge label={label} tone={tone} /><span className="mt-0.5 block text-xs text-muted-foreground max-sm:hidden">{who(row, reader)}</span></>; } },
      ]} empty={filtered
        ? <EmptyState compact title="Nothing matches this search" description="Try a driver, a truck, a load number or a broker." action={<Button asChild variant="outline"><Link href={queueHref(PATH, filters, { search: '' })}>Clear search</Link></Button>} />
        : filters.status === 'OPEN' ? <EmptyState compact title="No open load recoveries" description={begin} />
          : filters.status === 'ALL' ? <EmptyState compact title="No load recoveries yet" description={begin} />
          : <EmptyState compact title="Nothing here yet" description="Load recoveries come here once they are finished or not needed." />}
        footer={data.total > 0 && <Pagination label="Load recovery pages" page={data.page} pageCount={data.pageCount} pageSize={data.pageSize} total={data.total} href={page => queueHref(PATH, filters, { page: String(page) })} />} />
    </Card>
  </div>;
}
