'use client';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { Plus, Search, Upload, X } from 'lucide-react';
import { Notice } from '@/components/ui/alert';
import { Person } from '@/components/ui/avatar';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Dialog } from '@/components/ui/dialog';
import { EmptyState } from '@/components/ui/feedback';
import { Input, inputClass, RadioGroup, Select } from '@/components/ui/field';
import { cn } from '@/lib/utils';
import { LocalTime } from '@/components/ui/local-time';
import { PendingHint } from '@/components/ui/pending-hint';
import { Badge } from '@/components/ui/status-badge';
import { Table } from '@/components/ui/table';
import { TabLinks } from '@/components/ui/tabs';
import { useToast } from '@/components/ui/toast';
import { PageHeader, StatCard } from '@/components/workspace-ui';
import { errorMessage, mutate } from '@/lib/client-api';
import { US_STATES } from './types';
import { daysLeft, inspectionDue, permitShort, unitKinds, unitStatus, type OwnerRow, type UnitKind, type UnitList, type UnitRow } from './units-types';

export type UnitsTab = 'trucks' | 'trailers' | 'owners';
import { queueHref } from '@/lib/navigation';
const states = US_STATES.map(state => ({ value: state, label: state }));
const day = (value: string) => <LocalTime iso={`${value}T12:00:00Z`} format="date" />;

/** A date with its state: expired, due within 60 days, or nothing to say. */
export function DateCell({ value, today, missing = 'Not recorded' }: { value: string | null; today: string; missing?: string }) {
  if (!value) return <span className="text-muted-foreground">{missing}</span>;
  const left = daysLeft(value, today);
  // The badge may go under the date, so the Trucks table fits a 1366px screen without scrolling sideways.
  return <span className="inline-flex flex-wrap items-center gap-x-1.5 gap-y-1"><span className="whitespace-nowrap">{day(value)}</span>{left < 0 ? <Badge label="Expired" tone="danger" /> : left <= 60 ? <Badge label="Due soon" tone="warning" /> : null}</span>;
}
const missingPermits = (row: UnitRow, data: UnitList) => (data.permitsFor[row.kind] ?? []).filter(kind => !row.permits.some(permit => permit.kind === kind));
/** The tiles above the list, each a filter (show=…). Need attention is what the list marks red or amber: a date expired or due within 60 days, or a permit the unit's type needs that isn't recorded. */
const SHOWS: Record<string, (row: UnitRow, data: UnitList) => boolean> = {
  IN_SERVICE: row => !row.outOfServiceAt, OUT_OF_SERVICE: row => !!row.outOfServiceAt, NO_DRIVER: row => !row.driverNow,
  ATTENTION: (row, data) => missingPermits(row, data).length > 0 || permitsDue(row, data) !== null || [row.registrationExpiresOn, inspectionDue(row.inspectedOn)].some(date => date && daysLeft(date, data.today) <= 60),
};
/** Whether a permit has expired or comes due within 60 days. This year's Dec 31 permits are renewed together from their own page, so they don't count here until they expire. */
function permitsDue(row: UnitRow, data: UnitList): 'expired' | 'soon' | null {
  const yearEnd = `${data.today.slice(0, 4)}-12-31`, left = row.permits.map(permit => ({ on: permit.expiresOn, left: daysLeft(permit.expiresOn, data.today) }));
  return left.some(permit => permit.left < 0) ? 'expired' : left.some(permit => permit.left <= 60 && permit.on !== yearEnd) ? 'soon' : null;
}
/** "5 · Dec 31, 2026", or which permit is missing. */
function permitsCell(row: UnitRow, data: UnitList) {
  const needed = data.permitsFor[row.kind] ?? [];
  if (!needed.length) return <span className="text-muted-foreground">None</span>;
  const missing = missingPermits(row, data);
  const soonest = row.permits.map(permit => permit.expiresOn).sort()[0];
  return <span className="inline-flex flex-wrap items-center gap-x-1.5 gap-y-1"><span className="whitespace-nowrap">{needed.length - missing.length} of {needed.length}{soonest ? <> · {day(soonest)}</> : null}</span>
    {missing.length > 0 ? <Badge label={missing.length === 1 ? `${permitShort[missing[0]]} missing` : `${missing.length} missing`} tone="danger" />
      : permitsDue(row, data) === 'expired' ? <Badge label="Expired" tone="danger" /> : permitsDue(row, data) === 'soon' ? <Badge label="Due soon" tone="warning" /> : null}</span>;
}

/**
 * Safety › Units (UnitsScreen, TruckOwnersScreen): trucks and trailers with their owner and the dates that matter, and the
 * truck owners. The papers live in DataTruck and the binder; the workspace keeps the dates for reminders.
 */
export function Units({ tab, data, owners, filters, currentUserId }: { tab: UnitsTab; data: UnitList; owners: OwnerRow[]; filters: Record<string, string>; currentUserId: string }) {
  const [adding, setAdding] = useState<'unit' | 'owner' | null>(null);
  const query = filters.search.toLowerCase();
  const inTab = data.items.filter(row => tab === 'trailers' ? row.kind === 'TRAILER' : row.kind !== 'TRAILER');
  const searched = inTab.filter(row => `${row.number} ${row.vin} ${row.plate ?? ''} ${row.owner ?? ''} ${row.driverNow ?? ''}`.toLowerCase().includes(query));
  const current = searched.filter(row => !row.archivedAt);
  const show = SHOWS[filters.show ?? ''] ? filters.show : '';
  // An older link's status=SEMI, PICKUP or MINE still works: it reads as the kind or Only mine.
  // The kind is a Trucks filter: a kind left in a link has no effect on Trailers, so it doesn't count there.
  const archived = filters.status === 'ARCHIVED', kind = tab !== 'trucks' ? '' : ['SEMI', 'PICKUP'].includes(filters.kind) ? filters.kind : ['SEMI', 'PICKUP'].includes(filters.status) ? filters.status : '';
  const mine = filters.mine === '1' || filters.status === 'MINE';
  const kindOf = (row: UnitRow) => tab === 'trailers' || !kind || row.kind === kind, mineOf = (row: UnitRow) => !mine || row.responsibleId === currentUserId;
  const visible = archived ? searched.filter(row => row.archivedAt) : current.filter(row => kindOf(row) && mineOf(row) && (!show || SHOWS[show](row, data)));
  // The list's links keep the Trailers tab (the path alone is Trucks), and each tile toggles its filter.
  const listFilters = tab === 'trailers' ? { ...filters, tab: 'trailers' } : filters;
  const showHref = (next: string) => queueHref('/safety/units', listFilters, { show: show === next ? '' : next, ...(filters.status === 'ARCHIVED' ? { status: 'ALL' } : {}) });
  // Each tile counts what the list would show with it: the kind and Only mine apply.
  const tile = (key: string) => ({ value: current.filter(row => kindOf(row) && mineOf(row) && SHOWS[key](row, data)).length, href: showHref(key), current: show === key });
  const tabs = [{ key: 'trucks', label: 'Trucks', count: data.items.filter(row => row.kind !== 'TRAILER' && !row.archivedAt).length, href: '/safety/units' },
    { key: 'trailers', label: 'Trailers', count: data.items.filter(row => row.kind === 'TRAILER' && !row.archivedAt).length, href: '/safety/units?tab=trailers' },
    { key: 'owners', label: 'Owners', count: owners.filter(row => !row.archivedAt).length, href: '/safety/units?tab=owners' }];
  return <div className="space-y-6">
    <PageHeader title="Units" description={<>Trucks and trailers with their registration, yearly inspection and permits. Dispatch picks a driver’s truck from this list. Next free number: {data.next.truck}{tab === 'trailers' ? <> (trailers {data.next.trailer})</> : null}.</>}
      action={tab === 'owners' ? <Button onClick={() => setAdding('owner')}><Plus aria-hidden="true" className="size-4" />Add owner</Button> : <div className="flex flex-wrap gap-2"><Button variant="outline" asChild><Link href="/safety/units/import"><Upload aria-hidden="true" className="size-4" />Add from a file</Link></Button><Button onClick={() => setAdding('unit')}><Plus aria-hidden="true" className="size-4" />Add unit</Button></div>} />
    <TabLinks label="Units" value={tab} items={tabs} />
    {tab === 'owners' ? <OwnersTable owners={owners} /> : <>
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <StatCard label="In service" {...tile('IN_SERVICE')} detail="Dispatch can pick these" />
        <StatCard label="Out of service" {...tile('OUT_OF_SERVICE')} detail="In the shop or waiting for a part" tone="warning" />
        <StatCard label="Need attention" {...tile('ATTENTION')} detail="A date expired or due within 60 days, or a permit missing" tone="danger" />
        <StatCard label="Without a driver" {...tile('NO_DRIVER')} detail="Nobody has it now" />
      </div>
      <Card>
        <UnitsBar tab={tab} filters={{ ...listFilters, status: archived ? 'ARCHIVED' : 'ALL', kind, mine: mine ? '1' : '' }} archived={archived}
          kinds={{ all: current.filter(mineOf).length, SEMI: current.filter(row => row.kind === 'SEMI' && mineOf(row)).length, PICKUP: current.filter(row => row.kind === 'PICKUP' && mineOf(row)).length }}
          mineCount={current.filter(row => row.responsibleId === currentUserId && kindOf(row)).length} archivedCount={searched.filter(row => row.archivedAt).length} />
        <Table caption={tab === 'trailers' ? 'Trailers' : 'Trucks'} className="border-t border-border" rows={visible} rowKey={row => row.id} columns={[
          { key: 'unit', label: 'Unit', primary: true, cell: row => <Link href={`/safety/units/${row.id}`} data-row-link="" className="block rounded-sm focus-visible:outline-2">
            <Person name={row.number} secondary={`${row.kind === 'TRAILER' ? row.trailerType ?? 'Trailer' : unitKinds[row.kind]} · ${row.ownerKind === 'COMPANY' ? 'company trailer' : row.ownerKind === 'DRIVER' ? 'owner-operator' : row.owner ?? ''}`} /></Link> },
          { key: 'driver', label: tab === 'trailers' ? 'With' : 'Driver now', cell: row => row.driverNow ?? <span className="text-muted-foreground">{tab === 'trailers' ? 'Free' : 'No driver'}</span> },
          { key: 'registration', label: 'Registration', hideBelow: 'lg', cell: row => <DateCell value={row.registrationExpiresOn} today={data.today} /> },
          { key: 'inspection', label: 'Yearly inspection', hideBelow: 'lg', cell: row => <DateCell value={inspectionDue(row.inspectedOn)} today={data.today} /> },
          ...(tab === 'trucks' ? [{ key: 'permits', label: 'Permits', hideBelow: 'lg' as const, cell: (row: UnitRow) => permitsCell(row, data) }] : []),
          { key: 'status', label: 'Status', nowrap: true, cell: row => <Badge {...unitStatus(row)} /> },
        ]} empty={<EmptyState compact title={filters.search || archived || kind || mine || show ? 'Nothing matches these filters' : tab === 'trailers' ? 'No trailers yet' : 'No units yet'}
          description={filters.search || archived || kind || mine || show ? 'Try another filter or search.' : 'Add a unit with Add unit.'} />}
          footer={<p className="text-[13px] text-muted-foreground">{visible.length} of {inTab.length} {tab === 'trailers' ? 'trailers' : 'trucks'}.</p>} />
      </Card></>}
    {adding === 'unit' && <UnitDialog data={data} kind={tab === 'trailers' ? 'TRAILER' : 'SEMI'} onClose={() => setAdding(null)} />}
    {adding === 'owner' && <OwnerDialog onClose={() => setAdding(null)} />}
  </div>;
}

/**
 * The one filter row under the page's tabs (SafetyUnitsOneRowScreen): search, the kind (trucks only), Only mine, and
 * Archived as a link at the end, so Units has a single row of tabs. Filters live in the URL, like FilterBar's.
 */
function UnitsBar({ tab, filters, archived, kinds, mineCount, archivedCount }: { tab: UnitsTab; filters: Record<string, string>; archived: boolean;
  kinds: { all: number; SEMI: number; PICKUP: number }; mineCount: number; archivedCount: number }) {
  const router = useRouter();
  const [query, setQuery] = useState(filters.search ?? '');
  const [urlSearch, setUrlSearch] = useState(filters.search ?? '');
  if (urlSearch !== (filters.search ?? '')) { setUrlSearch(filters.search ?? ''); setQuery(filters.search ?? ''); }
  const go = (changes: Record<string, string>) => router.push(queueHref('/safety/units', filters, changes));
  const filtered = !!(filters.search || filters.kind || filters.mine || filters.show);
  return <div className="flex flex-wrap items-center gap-2 px-4 pb-3 pt-4 sm:gap-3 sm:px-5">
    <form role="search" className="relative min-w-0 basis-full sm:basis-auto sm:w-[22rem] sm:flex-none" onSubmit={event => { event.preventDefault(); go({ search: query.trim() }); }}>
      <Search aria-hidden="true" className="pointer-events-none absolute left-2.5 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
      <input type="search" aria-label="Search unit, VIN, plate, owner or driver" placeholder="Search unit, VIN, plate, owner or driver" value={query} maxLength={100}
        onChange={event => setQuery(event.target.value)} className={cn(inputClass, 'mt-0 w-full pl-8')} />
    </form>
    {!archived && tab === 'trucks' && <label className="flex items-center gap-2 text-sm"><span className="sr-only sm:not-sr-only">Kind</span>
      <select value={filters.kind} className={cn(inputClass, 'mt-0 w-auto')} onChange={event => go({ kind: event.target.value })}>
        <option value="">All kinds ({kinds.all})</option><option value="SEMI">Semi trucks ({kinds.SEMI})</option><option value="PICKUP">Pickups ({kinds.PICKUP})</option>
      </select></label>}
    {!archived && <label className="flex min-h-(--control) items-center gap-2 text-sm"><input type="checkbox" className="size-4 accent-primary" checked={filters.mine === '1'} onChange={event => go({ mine: event.target.checked ? '1' : '' })} />Only mine ({mineCount})</label>}
    {filtered && <Link href={queueHref('/safety/units', filters, { search: '', kind: '', mine: '', show: '' })} onClick={() => setQuery('')} className="inline-flex min-h-(--control) items-center gap-1 rounded-sm px-2 text-sm text-muted-foreground hover:bg-accent hover:text-foreground"><X aria-hidden="true" className="size-4" />Clear</Link>}
    <Link href={queueHref('/safety/units', filters, { status: archived ? 'ALL' : 'ARCHIVED', show: '' })} className="ml-auto text-sm text-primary underline-offset-4 hover:underline">
      {archived ? 'Back to current units' : `Archived (${archivedCount})`}</Link>
  </div>;
}

function OwnersTable({ owners }: { owners: OwnerRow[] }) {
  return <Card>
    <Table caption="Truck owners" rows={owners} rowKey={row => `${row.kind}-${row.id}`} columns={[
      { key: 'owner', label: 'Owner', primary: true, cell: row => row.kind === 'DRIVER' ? <Link href={`/safety/drivers/${row.id}`} data-row-link="" className="block rounded-sm"><Person name={row.name} secondary="Owner-operator" /></Link>
        : <Link href={`/safety/owners/${row.id}`} data-row-link="" className="block rounded-sm"><Person name={row.name} secondary={[row.signerName, 'truck owner'].filter(Boolean).join(' · ')} /></Link> },
      { key: 'trucks', label: 'Trucks', nowrap: true, cell: row => row.trucks },
      { key: 'drivers', label: 'Drivers', nowrap: true, cell: row => row.drivers },
      { key: 'status', label: 'Status', cell: row => row.archivedAt ? <Badge label="Archived" /> : <Badge label="Active" tone="success" /> },
    ]} empty={<EmptyState compact title="No truck owners yet" description="Add the companies whose trucks run under the carrier." />} />
  </Card>;
}

/** Adding or changing a unit (UnitAddScreen): the next free number is filled in; dates now, files later if wanted. */
export function UnitDialog({ data, kind: initialKind, unit, onClose }: { data: Pick<UnitList, 'next' | 'choices'>; kind: UnitKind; unit?: UnitRow | null; onClose: () => void }) {
  const router = useRouter(), toast = useToast();
  const [kind, setKind] = useState<UnitKind>(unit?.kind ?? initialKind);
  const [owner, setOwner] = useState<'OWNER' | 'DRIVER' | 'COMPANY'>(unit?.ownerKind ?? (initialKind === 'TRAILER' ? 'COMPANY' : 'OWNER'));
  const [pending, setPending] = useState(false), [error, setError] = useState('');
  async function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (pending) return;
    const form = new FormData(event.currentTarget), value = (key: string) => String(form.get(key) ?? '').trim();
    setPending(true); setError('');
    try {
      const body = { number: value('number'), kind, vin: value('vin'), year: Number(value('year')), make: value('make'), plate: value('plate'), plateState: value('plateState'),
        ...(kind === 'TRAILER' ? { trailerType: value('trailerType') } : {}),
        ...(owner === 'OWNER' ? { ownerId: value('ownerId') } : owner === 'DRIVER' ? { driverId: value('driverId') } : { company: true }),
        ...(unit ? { version: unit.version } : { registrationExpiresOn: value('registrationExpiresOn'), inspectedOn: value('inspectedOn'), ...(value('responsibleId') ? { responsibleId: value('responsibleId') } : {}) }) };
      const saved = await mutate<{ id: string }>(unit ? `safety/units/${unit.id}` : 'safety/units', unit ? 'PATCH' : 'POST', body);
      toast({ title: unit ? 'Unit saved' : `Unit ${body.number} added` });
      onClose();
      if (unit) router.refresh(); else router.push(`/safety/units/${saved.id}`);
    } catch (failure) { setError(errorMessage(failure, 'Unable to save. Your entries have been kept.')); }
    finally { setPending(false); }
  }
  const next = kind === 'TRAILER' ? data.next.trailer : data.next.truck;
  return <Dialog open onClose={onClose} busy={pending} size="lg" title={unit ? `Edit unit ${unit.number}` : 'Add unit'} description={unit ? undefined : 'Its papers stay in DataTruck and the binder. Type the dates here so reminders work.'}
    actions={<Button type="submit" form="unit-form" disabled={pending}>{pending ? 'Saving…' : unit ? 'Save unit' : <><Plus aria-hidden="true" className="size-4" />Add unit</>}</Button>}>
    <form id="unit-form" onSubmit={submit} className="space-y-4">
      <div className="grid gap-4 sm:grid-cols-2">
        <Select label="Kind" name="kind" value={kind} width="full" onChange={event => { const next = event.target.value as UnitKind; setKind(next); if (next !== 'TRAILER' && owner === 'COMPANY') setOwner('OWNER'); }}
          options={(['SEMI', 'PICKUP', 'TRAILER'] as UnitKind[]).map(value => ({ value, label: unitKinds[value] }))} />
        <Input key={kind} label="Unit number" name="number" required maxLength={20} width="full" defaultValue={unit?.number ?? next} hint={unit ? undefined : 'The next free number. Change it only if the unit already carries another.'} />
      </div>
      {kind === 'TRAILER' && <Input label="Trailer type" name="trailerType" optional maxLength={60} width="full" defaultValue={unit?.trailerType ?? ''} hint="For example: 53 ft dry van." />}
      <RadioGroup name="owner" label="Owner" value={owner} onChange={value => setOwner(value as typeof owner)} cards options={[
        { value: 'OWNER', label: 'A truck owner', description: 'A company that leases its trucks to the carrier and hires their drivers.' },
        { value: 'DRIVER', label: 'An owner-operator', description: 'The driver owns it and drives it.' },
        ...(kind === 'TRAILER' ? [{ value: 'COMPANY', label: 'The company', description: 'A company trailer, which can move between drivers.' }] : [])]} />
      {owner === 'OWNER' && <Select label="Truck owner" name="ownerId" required width="full" placeholder="Choose an owner" defaultValue={unit?.ownerId ?? ''} options={data.choices.owners.map(item => ({ value: item.id, label: item.name }))}
        hint={data.choices.owners.length ? 'Not on the list? Add them on the Owners tab first.' : 'Add the truck owner on the Owners tab first.'} />}
      {owner === 'DRIVER' && <Select label="Owner-operator" name="driverId" required width="full" placeholder="Choose a driver" defaultValue={unit?.driverId ?? ''} options={data.choices.operators.map(item => ({ value: item.id, label: item.name }))}
        hint="Approved and cleared owner-operators." />}
      <Input label="VIN" name="vin" required maxLength={17} width="full" defaultValue={unit?.vin ?? ''} hint="17 characters, no I, O or Q." autoCapitalize="characters" spellCheck={false} />
      <div className="grid gap-4 sm:grid-cols-[minmax(0,1fr)_minmax(0,2fr)]">
        <Input label="Year" name="year" type="number" required min={1980} max={2100} width="full" defaultValue={unit?.year ?? ''} />
        <Input label="Make and model" name="make" required maxLength={40} width="full" defaultValue={unit?.make ?? ''} />
      </div>
      <div className="grid gap-4 sm:grid-cols-2">
        <Input label="Plate" name="plate" optional maxLength={12} width="full" defaultValue={unit?.plate ?? ''} autoCapitalize="characters" />
        <Select label="Plate state" name="plateState" optional width="full" placeholder="–" defaultValue={unit?.plateState ?? ''} options={states} />
      </div>
      {!unit && <>
        <div className="grid gap-4 sm:grid-cols-2">
          <Input label="Registration expires" name="registrationExpiresOn" type="date" optional width="full" />
          <Input label="Last yearly inspection" name="inspectedOn" type="date" optional width="full" hint="Due again 12 months later." />
        </div>
        <Select label="Responsible" name="responsibleId" optional width="full" placeholder="Choose a Safety Manager" options={data.choices.staff.map(item => ({ value: item.id, label: item.name }))} hint="They get this unit’s reminders." />
      </>}
      <Notice message={error} error /><PendingHint pending={pending} />
    </form>
  </Dialog>;
}

/** Adding or changing a truck owner: the company and who signs for it. Never pay terms, tax IDs or bank details. */
export function OwnerDialog({ owner, onClose }: { owner?: { id: string; name: string; signerName: string | null; signerTitle: string | null; email: string | null; phone: string | null; version: number }; onClose: () => void }) {
  const router = useRouter(), toast = useToast();
  const [pending, setPending] = useState(false), [error, setError] = useState('');
  async function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (pending) return;
    const form = new FormData(event.currentTarget), value = (key: string) => String(form.get(key) ?? '').trim();
    setPending(true); setError('');
    try {
      const body = { name: value('name'), signerName: value('signerName'), signerTitle: value('signerTitle'), email: value('email'), phone: value('phone'), ...(owner ? { version: owner.version } : {}) };
      const saved = await mutate<{ id: string }>(owner ? `safety/owners/${owner.id}` : 'safety/owners', owner ? 'PATCH' : 'POST', body);
      toast({ title: owner ? 'Owner saved' : `${body.name} added` });
      onClose();
      if (owner) router.refresh(); else router.push(`/safety/owners/${saved.id}`);
    } catch (failure) { setError(errorMessage(failure, 'Unable to save. Your entries have been kept.')); }
    finally { setPending(false); }
  }
  return <Dialog open onClose={onClose} busy={pending} title={owner ? `Edit ${owner.name}` : 'Add truck owner'} description="The company that leases its trucks to the carrier. Its contracts stay on paper; upload the signed copies on its page."
    actions={<Button type="submit" form="owner-form" disabled={pending}>{pending ? 'Saving…' : owner ? 'Save owner' : 'Add owner'}</Button>}>
    <form id="owner-form" onSubmit={submit} className="space-y-4">
      <Input label="Company" name="name" required maxLength={200} width="full" defaultValue={owner?.name ?? ''} />
      <div className="grid gap-4 sm:grid-cols-2">
        <Input label="Who signs for it" name="signerName" optional maxLength={100} width="full" defaultValue={owner?.signerName ?? ''} />
        <Input label="Their title" name="signerTitle" optional maxLength={60} width="full" defaultValue={owner?.signerTitle ?? ''} />
      </div>
      <div className="grid gap-4 sm:grid-cols-2">
        <Input label="Email" name="email" type="email" optional maxLength={254} width="full" defaultValue={owner?.email ?? ''} hint="The truck owner’s signing link goes here." />
        <Input label="Phone" name="phone" type="tel" optional maxLength={40} width="full" defaultValue={owner?.phone ?? ''} />
      </div>
      <p className="text-[13px] leading-5 text-muted-foreground">Never pay terms, tax IDs or bank details.</p>
      <Notice message={error} error /><PendingHint pending={pending} />
    </form>
  </Dialog>;
}
