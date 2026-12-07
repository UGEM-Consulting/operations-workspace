'use client';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { Clock, FileSpreadsheet, Plus } from 'lucide-react';
import { Alert, Notice } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { EmptyState } from '@/components/ui/feedback';
import { FilterBar } from '@/components/ui/filter-bar';
import { Input, RadioGroup, Select, Textarea } from '@/components/ui/field';
import { LocalTime } from '@/components/ui/local-time';
import { PendingHint } from '@/components/ui/pending-hint';
import { Badge } from '@/components/ui/status-badge';
import { TabLinks } from '@/components/ui/tabs';
import { Table } from '@/components/ui/table';
import { useToast } from '@/components/ui/toast';
import { PageHeader, StatCard } from '@/components/workspace-ui';
import { errorMessage, mutate } from '@/lib/client-api';
import { CLAIM_DEFAULTS, chargeDecisions, claimKindHints, claimKinds, claimLabel, claimStatuses, dollars, policyName, readAmount, type ChargeList, type ClaimDetail, type ClaimKind, type ClaimList, type ClaimRow } from './types';

const day = (value: string) => <LocalTime iso={`${value}T12:00:00Z`} format="date" />;
function Section({ value }: { value: 'claims' | 'charges' }) {
  return <TabLinks label="Claims" value={value} items={[{ key: 'claims', label: 'Claims', href: '/insurance/claims' }, { key: 'charges', label: 'Driver charges', href: '/insurance/claims/charges' }]} />;
}
export function StatusChip({ claim }: { claim: Pick<ClaimRow, 'status' | 'stale'> }) {
  const [label, tone] = claimStatuses[claim.status];
  return <span className="inline-flex flex-wrap items-center gap-1.5"><Badge label={label} tone={tone} />{claim.stale && <Badge label="No change in 30 days" tone="warning" />}</span>;
}
export const driverAndTruck = (claim: Pick<ClaimRow, 'driverName' | 'truckNumber'>) => [claim.driverName, claim.truckNumber ? `Truck ${claim.truckNumber}` : null].filter(Boolean).join(' · ') || 'Not recorded';

/** Claims (section 50: ClaimsListScreen): open ones first, flagged when nothing changed for 30 days. */
export function ClaimsListView({ data, filters }: { data: ClaimList; filters: Record<string, string> }) {
  const c = data.counts;
  return <div className="space-y-6">
    <PageHeader title="Claims" description="Cargo, auto liability and our own trucks and trailers: what happened, what it needs, who paid and whether the driver is charged."
      action={<div className="flex flex-wrap gap-2"><Button asChild variant="outline"><Link href="/insurance/claims/import"><FileSpreadsheet aria-hidden="true" className="size-4" />Add from a spreadsheet</Link></Button>
        <Button asChild><Link href="/insurance/claims/new"><Plus aria-hidden="true" className="size-4" />New claim</Link></Button></div>} />
    <Section value="claims" />
    <Card>
      <FilterBar path="/insurance/claims" filters={filters} defaults={CLAIM_DEFAULTS} searchLabel="Search number, driver, truck, broker or load" statuses={[
        { key: 'ACTIVE', label: 'Open and filed', count: (c.OPEN ?? 0) + (c.FILED ?? 0) }, { key: 'STALE', label: 'No change in 30 days', count: c.STALE },
        { key: 'SETTLED', label: 'Settled', count: c.SETTLED }, { key: 'CLOSED', label: 'Closed', count: c.CLOSED }, { key: 'DISMISSED', label: 'Dismissed', count: c.DISMISSED }, { key: 'ALL', label: 'All', count: c.ALL }]} />
      <Table caption="Claims" className="border-t border-border" rows={data.items} rowKey={claim => claim.id} columns={[
        { key: 'claim', label: 'Claim', primary: true, cell: claim => <Link href={`/insurance/claims/${claim.id}`} className="hover:underline"><span className="font-medium">{claimLabel(claim.number)}</span> · {claimKinds[claim.kind]}
          <span className="block max-w-md truncate text-[13px] text-muted-foreground">{claim.description}</span></Link> },
        { key: 'when', label: 'When', nowrap: true, hideBelow: 'md', cell: claim => claim.occurredOn ? day(claim.occurredOn) : <span className="text-muted-foreground">Not recorded</span> },
        { key: 'driver', label: 'Driver and truck', cell: claim => <>{driverAndTruck(claim)}{claim.mc ? <span className="block text-[13px] text-muted-foreground">{claim.mc}</span> : null}</> },
        { key: 'amount', label: 'Claimed', hideBelow: 'lg', cell: claim => dollars(claim.amountClaimed) },
        { key: 'charge', label: 'Driver', hideBelow: 'lg', cell: claim => claim.chargeDecision === 'CHARGE' ? `Charged ${dollars(claim.chargeAmount)}` : chargeDecisions[claim.chargeDecision] },
        { key: 'status', label: 'Status', cell: claim => <><StatusChip claim={claim} />
          {/* The When column is hidden below 768px, so the date shows here. */}
          {claim.occurredOn && <span className="block text-[13px] text-muted-foreground md:hidden">{day(claim.occurredOn)}</span>}</> },
      ]} empty={<EmptyState compact title="No claims here" description="Start one with New claim, from a report in From Telegram, or bring in the spreadsheet once." />} />
    </Card>
  </div>;
}

/** Driver charges (ClaimChargesScreen): every claim's decision about the driver, charged this year and not decided. */
export function ChargesView({ data, undecidedOnly = false }: { data: ChargeList; undecidedOnly?: boolean }) {
  // Not decided leads to the claims still waiting for a decision (?decision=UNDECIDED), filtered here from the same list.
  const rows = undecidedOnly ? data.items.filter(row => row.chargeDecision === 'UNDECIDED') : data.items;
  return <div className="space-y-6">
    <PageHeader title="Claims" description="Charges are only for claims. The workspace records them; it moves no money." />
    <Section value="charges" />
    <div className="grid grid-cols-2 gap-3 sm:gap-4 lg:grid-cols-3">
      <StatCard label={`Charged in ${data.year}`} value={data.chargedCount} detail={dollars(data.chargedThisYear)} href="/insurance/claims/charges" tone="info" />
      <StatCard label="Not decided" value={data.undecided} detail={data.undecided ? 'Decide on each claim' : 'Every claim is decided'} href="/insurance/claims/charges?decision=UNDECIDED" tone="warning" />
    </div>
    {undecidedOnly && <p className="text-sm text-muted-foreground">Showing claims not decided yet. <Link href="/insurance/claims/charges" className="font-medium text-foreground underline">Show every claim</Link></p>}
    <Card>
      <Table caption={undecidedOnly ? 'Driver charges not decided' : 'Driver charges'} rows={rows} rowKey={row => row.id} columns={[
        { key: 'driver', label: 'Driver', primary: true, cell: row => <>{row.linkedDriver ?? row.driverName ?? 'Not recorded'}{row.truckNumber ? <span className="block text-[13px] text-muted-foreground">Truck {row.truckNumber}</span> : null}</> },
        { key: 'claim', label: 'Claim', cell: row => <Link href={`/insurance/claims/${row.id}`} className="hover:underline">{claimLabel(row.number)} · {claimKinds[row.kind]}{row.occurredOn ? <span className="block text-[13px] text-muted-foreground">{day(row.occurredOn)}</span> : null}</Link> },
        { key: 'decision', label: 'Decision', cell: row => row.chargeDecision === 'UNDECIDED' ? <Badge label="Not decided" tone="warning" /> : row.chargeDecision === 'CHARGE'
          ? <>Charge {dollars(row.chargeAmount)}{row.deductible !== null && row.chargeAmount !== row.deductible ? <span className="block text-[13px] text-muted-foreground">Deductible {dollars(row.deductible)}</span> : null}</>
          : <>{chargeDecisions[row.chargeDecision]}{row.chargeReason ? <span className="block text-[13px] text-muted-foreground">{row.chargeReason}</span> : null}</> },
        { key: 'paid', label: 'Paid by the driver', hideBelow: 'md', cell: row => row.driverPaid ? dollars(row.driverPaid) : <span className="text-muted-foreground">Nothing recorded</span> },
      ]} empty={undecidedOnly ? <EmptyState compact title="Every claim is decided" description="Claims waiting for a decision about the driver show here." />
        : <EmptyState compact title="No claims yet" description="Each claim’s decision about the driver shows here." />} />
    </Card>
  </div>;
}

type Options = { mcs: { id: string; name: string }[]; policies: ClaimDetail['policies'] };
/**
 * New claim and Edit details (ClaimNewScreen). The driver and truck are typed, separately, until Safety adds them; a report
 * from Telegram starts it with what the report says.
 */
export function ClaimForm({ claim, options, start, onDone }: { claim?: ClaimRow; options: Options; start?: Partial<ClaimRow> & { reportId?: string }; onDone?: () => void }) {
  const router = useRouter(), toast = useToast();
  const initial = { ...start, ...claim };
  const [kind, setKind] = useState<ClaimKind>(initial.kind ?? 'CARGO'), [mcId, setMcId] = useState(initial.mcId ?? '');
  const [policyId, setPolicyId] = useState(initial.policyId ?? ''), [policyCleared, setPolicyCleared] = useState(false);
  // A policy belongs to one MC: choosing another MC clears it, and says so.
  function chooseMc(next: string) {
    setMcId(next);
    const policy = options.policies.find(item => item.id === policyId);
    if (policy && next && policy.mcId !== next) { setPolicyId(''); setPolicyCleared(true); }
  }
  const [pending, setPending] = useState(false), [error, setError] = useState(''), [amountError, setAmountError] = useState('');
  async function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (pending) return;
    const form = new FormData(event.currentTarget), text = (name: string) => String(form.get(name) ?? '').trim();
    // An amount that isn't a number ("12k") is named on its field instead of being sent as no amount; empty means none yet.
    const amount = readAmount(text('amountClaimed'));
    if (Number.isNaN(amount)) { setAmountError('Enter an amount in dollars, like 1200 or 1,200.50.'); return; }
    setAmountError('');
    const body = { kind, mcId: mcId || null, occurredOn: text('occurredOn') || null, location: text('location'), description: text('description'), driverName: text('driverName'),
      truckNumber: text('truckNumber'), dispatcherName: text('dispatcherName'), loadNumber: text('loadNumber'), broker: text('broker'), brokerContact: text('brokerContact'),
      amountClaimed: amount, policyId: policyId || null };
    setPending(true); setError('');
    try {
      if (claim) { await mutate(`claims/${claim.id}`, 'PATCH', { ...body, version: claim.version }); toast({ title: 'Claim saved' }); onDone?.(); router.refresh(); }
      else {
        const made = await mutate<{ id: string; number: string }>('claims', 'POST', { ...body, ...(start?.reportId ? { reportId: start.reportId } : {}) });
        toast({ title: `Claim ${made.number} started` }); router.push(`/insurance/claims/${made.id}`);
      }
    } catch (failure) { setError(errorMessage(failure, 'Unable to save. Your entries have been kept.')); }
    finally { setPending(false); }
  }
  const policies = options.policies.filter(policy => !mcId || policy.mcId === mcId);
  return <form id="claim-form" onSubmit={submit} className="space-y-6">
    {/* Edit details can change the kind too; what the claim needs follows it. */}
    <RadioGroup name="kind" label="Kind" value={kind} onChange={value => setKind(value as ClaimKind)} cards
      options={(Object.keys(claimKinds) as ClaimKind[]).map(value => ({ value, label: claimKinds[value], description: claimKindHints[value] }))} />
    <div className="grid gap-4 sm:grid-cols-2">
      <Select label="MC" width="full" value={mcId} onChange={event => chooseMc(event.target.value)} placeholder="Choose an MC" options={options.mcs.map(mc => ({ value: mc.id, label: mc.name }))} />
      <Input name="occurredOn" label="When it happened" type="date" width="full" defaultValue={initial.occurredOn ?? ''} optional />
      <Input name="location" label="Where" maxLength={160} width="full" defaultValue={initial.location ?? ''} optional />
      <Input name="loadNumber" label="Load number" maxLength={60} width="full" defaultValue={initial.loadNumber ?? ''} optional />
    </div>
    <Textarea name="description" label="What happened" required maxLength={2000} rows={4} defaultValue={initial.description ?? ''} />
    <div className="grid gap-4 sm:grid-cols-3">
      <Input name="driverName" label="Driver" maxLength={120} width="full" defaultValue={initial.driverName ?? ''} optional hint="Typed until Safety adds them." />
      <Input name="truckNumber" label="Truck number" maxLength={40} width="full" defaultValue={initial.truckNumber ?? ''} optional />
      <Input name="dispatcherName" label="Dispatcher" maxLength={120} width="full" defaultValue={initial.dispatcherName ?? ''} optional />
    </div>
    <div className="grid gap-4 sm:grid-cols-2">
      <Input name="broker" label="Broker" maxLength={160} width="full" defaultValue={initial.broker ?? ''} optional />
      <Input name="brokerContact" label="Broker’s claims contact" maxLength={200} width="full" defaultValue={initial.brokerContact ?? ''} optional hint="A name, phone or email." />
      <Input name="amountClaimed" label="Amount claimed" inputMode="decimal" width="full" defaultValue={initial.amountClaimed ?? ''} optional hint="Often known later." error={amountError} />
      <Select name="policyId" label="Policy" width="full" value={policyId} onChange={event => { setPolicyId(event.target.value); setPolicyCleared(false); }} placeholder="Not chosen yet" optional
        hint={policyCleared ? 'The policy chosen was another MC’s, so it was cleared. Choose one of this MC’s.' : undefined}
        options={policies.map(policy => ({ value: policy.id, label: `${policyName(policy)} · ${policy.insurer} · ${policy.policyNumber}` }))} />
    </div>
    <Notice message={error} error /><PendingHint pending={pending} />
    <div className="flex flex-wrap gap-2"><Button type="submit" disabled={pending}>{pending ? 'Saving…' : claim ? 'Save changes' : 'Start claim'}</Button>
      {claim && onDone && <Button type="button" variant="ghost" onClick={onDone}>Cancel</Button>}</div>
  </form>;
}
export function NewClaimView({ options, start, handled = false }: { options: Options; start?: Partial<ClaimRow> & { reportId?: string }; handled?: boolean }) {
  if (handled) return <div className="space-y-6">
    <PageHeader title="New claim" />
    <Alert tone="warning" title="This report was already handled"><p>Someone started a claim from it, added it to a claim or marked it Not a claim. <Link href="/insurance/claims/reports?tab=DONE" className="font-medium underline">See it in From Telegram</Link>.</p></Alert>
  </div>;
  return <div className="space-y-6">
    <PageHeader title="New claim" description={start?.reportId ? 'From a report sent in Telegram. You can change anything.' : 'Start with what you know; the rest can be added on the claim.'} />
    <Card className="p-4 sm:p-5"><ClaimForm options={options} start={start} /></Card>
    <p className="flex items-center gap-2 text-[13px] text-muted-foreground"><Clock aria-hidden="true" className="size-4" />A claim with no change for 30 days is flagged in the list.</p>
  </div>;
}
