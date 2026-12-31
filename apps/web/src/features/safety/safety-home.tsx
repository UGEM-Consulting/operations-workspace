import Link from 'next/link';
import { Card, CardHeader } from '@/components/ui/card';
import { LocalTime } from '@/components/ui/local-time';
import { PageHeader, StatCard } from '@/components/workspace-ui';
import { ManagerNotifications } from '@/features/it/notifications';
import type { Notifications } from '@/features/it/types';
import type { DueList, ExpiringList } from './expiring-documents';
import { documentLabels, ownerDocumentLabels, type DocumentKind, type DriverRow } from './types';
import { permitLabels, type PermitKind } from './units-types';

const NEXT: Record<string, string> = { UNIT: 'Unit', ACKNOWLEDGEMENT: 'Acknowledgement', BINDER: 'Binder and accident kit', PERMITS: 'Permits', SAMSARA: 'Samsara camera',
  DECALS: 'Decals and signs', ORIENTATION: 'Orientation', TELEGRAM_GROUP: 'Telegram group' };
const day = (value: string) => <LocalTime iso={`${value}T12:00:00Z`} format="date" />;
const name = (row: { firstName: string; lastName: string }) => `${row.firstName} ${row.lastName}`.trim();
const unitWhat = (document: string) => document === 'REGISTRATION' ? 'Registration' : document === 'INSPECTION' ? 'Yearly inspection' : permitLabels[document.slice(7) as PermitKind] ?? 'Permit';
type Row = { key: string; href: string; label: string; detail: React.ReactNode };

function ListCard({ id, title, rows, href, link, empty }: { id?: string; title: string; rows: Row[]; href?: string; link?: string; empty: string }) {
  return <Card id={id} className={id ? 'scroll-mt-20' : undefined}>
    <CardHeader title={title} actions={href ? <Link href={href} className="text-sm text-primary underline-offset-4 hover:underline">{link}</Link> : undefined} />
    {rows.length ? <ul className="mt-3 divide-y divide-border border-t border-border">{rows.slice(0, id ? rows.length : 5).map(row => <li key={row.key} className="gap-x-3 gap-y-0.5 px-4 py-2.5 text-sm max-sm:grid max-sm:grid-cols-[minmax(0,1fr)_auto] max-sm:content-center sm:flex sm:flex-wrap sm:items-baseline sm:justify-between sm:px-5">
      <Link href={row.href} data-row-link="" className="font-medium">{row.label}</Link><span className="text-[13px] text-muted-foreground">{row.detail}</span></li>)}
      {!id && rows.length > 5 && <li className="px-4 py-2.5 text-[13px] text-muted-foreground sm:px-5">and {rows.length - 5} more</li>}</ul>
      : <p className="px-4 pb-4 pt-1 text-sm text-muted-foreground sm:px-5">{empty}</p>}
  </Card>;
}

/**
 * Safety's home (section 59, SafetyHomeScreen, SafetyHomePhoneScreen): four tiles and their short lists, then Updates. Counts
 * follow the role: the Safety Director sees decisions and every driver; a Safety lead their screening; a Safety Manager their
 * own drivers (what they look after, and units they're responsible for).
 */
export function SafetyHome({ role, meId, drivers, expiring, due, updates }: { role: string; meId: string; drivers: DriverRow[]; expiring: ExpiringList; due: DueList; updates: Notifications | null }) {
  const own = role === 'SAFETY_STAFF', lead = role === 'SAFETY_LEAD';
  const mine = (row: DriverRow) => !own || row.owner?.id === meId, counted = drivers.some(row => row.waiting !== undefined);
  // First tile: what waits on this role's decision or work.
  const first: { title: string; tile: string; hint: string; rows: Row[]; href: string } = lead
    ? { title: 'Screening', tile: 'In screening', hint: 'Drivers you screen', href: '/safety/drivers?status=SCREENING',
      rows: drivers.filter(row => row.status === 'SCREENING' && row.safetyLead?.id === meId).map(row => ({ key: row.id, href: `/safety/drivers/${row.id}`, label: name(row), detail: <>Added <LocalTime iso={row.createdAt} format="date" /></> })) }
    : own ? { title: 'Clearance to finish', tile: 'Clearance to finish', hint: 'Approved, not cleared yet', href: '/safety/drivers?status=OPEN',
      rows: drivers.filter(row => row.status === 'APPROVED' && mine(row)).map(row => ({ key: row.id, href: `/safety/drivers/${row.id}`, label: name(row), detail: 'Approved' })) }
    // The drivers the sidebar counts (Waiting for you); an older API marks none, so the tile lists decisions and the pre-adverse wait as before.
    : counted ? { title: 'Decisions waiting', tile: 'Decisions waiting', hint: 'Sent for decision, final notice due or a failed result', href: '/safety/drivers?status=WAITING',
      rows: drivers.filter(row => row.waiting).map(row => ({ key: row.id, href: `/safety/drivers/${row.id}`, label: name(row), detail: row.status === 'PRE_ADVERSE' ? 'Final notice due' : row.status === 'APPROVED' ? 'Failed result' : 'Sent for decision' })) }
    : { title: 'Decisions waiting', tile: 'Decisions waiting', hint: 'Sent for decision or in the pre-adverse wait', href: '/safety/drivers?status=DECISION',
      rows: drivers.filter(row => row.status === 'AWAITING_DECISION' || row.status === 'PRE_ADVERSE').map(row => ({ key: row.id, href: `/safety/drivers/${row.id}`, label: name(row), detail: row.status === 'PRE_ADVERSE' ? 'Pre-adverse wait' : 'Sent for decision' })) };
  const docs = expiring.items.filter(item => !own || item.owner?.id === meId), units = (expiring.units?.items ?? []).filter(item => !own || item.responsibleId === meId);
  const reviews = due.items.filter(item => !own || drivers.some(row => row.id === item.driverId && mine(row)));
  const expRows: Row[] = [
    ...docs.map(item => ({ key: item.documentId, on: item.expiresOn, href: `/safety/drivers/${item.driverId}`, label: name(item), detail: <>{documentLabels[item.kind as DocumentKind] ?? ownerDocumentLabels[item.kind as keyof typeof ownerDocumentLabels] ?? 'Document'} · {item.expired ? 'expired' : 'expires'} {day(item.expiresOn)}</> })),
    ...units.map(item => ({ key: `${item.unitId}-${item.document}`, on: item.dueOn, href: `/safety/units/${item.unitId}`, label: `Unit ${item.number}`, detail: <>{unitWhat(item.document)} · {item.expired ? 'expired' : 'due'} {day(item.dueOn)}</> })),
    ...reviews.map(item => ({ key: `r-${item.driverId}`, on: item.dueOn, href: `/safety/drivers/${item.driverId}`, label: name(item), detail: <>Yearly review · due {day(item.dueOn)}</> })),
  ].sort((a, b) => a.on.localeCompare(b.on));
  const expired = docs.filter(item => item.expired).length + units.filter(item => item.expired).length;
  const cleared = drivers.filter(row => row.status === 'CLEARED' && row.readySummary && mine(row));
  // Cleared drivers whose truck changed, and drivers who left (to be removed from the group), whoever's they are now.
  // A departed driver's changes go to their last Safety Manager and to those who can mark any (leads, the Director); a Safety
  // Manager sees the rest only for their own drivers.
  const groups: Row[] = drivers.filter(row => (row.groupChanges ?? 0) > 0 && (row.status === 'LEFT' ? !own || row.lastOwnerId === meId : mine(row))).map(row => ({ key: row.id, href: `/safety/drivers/${row.id}`, label: name(row),
    detail: row.status === 'LEFT' ? 'Left: remove them from the group' : row.readySummary?.unit ? `Unit ${row.readySummary.unit}` : 'Their truck' }));
  const ready: Row[] = cleared.filter(row => row.readySummary!.done < row.readySummary!.total).map(row => ({ key: row.id, href: `/safety/drivers/${row.id}#road-ready`, label: name(row),
    detail: `${row.readySummary!.done} of ${row.readySummary!.total} · next: ${NEXT[row.readySummary!.next ?? ''] ?? '—'}` }));
  // Section 56: accidents the claims team asked Safety to record; a Safety Manager sees their own drivers’ (or their last, for one who left).
  const accidents: Row[] = (due.accidentsToRecord ?? []).filter(item => !own || item.ownerId === meId).map(item => ({ key: `a-${item.driverId}-${item.askedAt}`, href: `/safety/drivers/${item.driverId}`, label: name(item),
    detail: item.occurredOn ? <>Accident · {day(item.occurredOn)}</> : 'Accident' }));
  return <div className="space-y-6">
    <PageHeader title="Safety" description="What waits for you today. Each list opens the driver or unit." />
    <div className="grid grid-cols-2 gap-3 sm:gap-4 xl:grid-cols-4">
      <StatCard label={first.tile} value={first.rows.length} detail={first.hint} href={first.href} tone="warning" />
      <StatCard label="Expiring documents" value={expRows.length} detail={expired ? `${expired} expired` : 'Nothing expired'} href="/safety/expiring" tone="danger" />
      <StatCard label="Group changes to do" value={groups.length} detail="Trucks’ Telegram groups to update" href="#group-changes" tone="info" />
      <StatCard label="Getting ready" value={ready.length} detail="Cleared, steps left" href="/safety/drivers?status=READY" tone="neutral" />
    </div>
    <div className="grid gap-4 xl:grid-cols-2">
      <ListCard title={first.title} rows={first.rows} href={first.href} link="Open the list" empty="Nothing waits here." />
      <ListCard title="Expired and due soon" rows={expRows} href="/safety/expiring" link="Open Expiring documents" empty="Nothing has expired or comes due soon." />
      <ListCard id="group-changes" title="Group changes to do" rows={groups} empty="No truck’s group needs a change." />
      {!!accidents.length && <ListCard title="Accidents to record" rows={accidents} empty="Nothing to record." />}
      <ListCard title="Getting ready" rows={ready} href="/safety/drivers?status=READY" link="Open Getting ready" empty="Every cleared driver is ready for the road." />
    </div>
    {updates && <ManagerNotifications initial={updates} emptyText="Applications, renewal scans, signed acknowledgements and Dispatch changes appear here." />}
  </div>;
}
