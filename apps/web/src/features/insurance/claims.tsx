'use client';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useEffect, useState } from 'react';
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
import { PageCrumb, useLeaveGuard } from '@/components/shell-context';
import { PageHeader, StatCard } from '@/components/workspace-ui';
import { errorMessage, mutate } from '@/lib/client-api';
import { CLAIM_DEFAULTS, chargeDecisions, claimKindHints, claimKinds, claimLabel, claimStatuses, dollars, policiesForClaim, policyName, readAmount, type ChargeList, type ClaimDetail, type ClaimKind, type ClaimList, type ClaimRow } from './types';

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
      <FilterBar path="/insurance/claims" filters={filters} defaults={CLAIM_DEFAULTS} searchLabel="Search claims" statuses={[
        { key: 'ACTIVE', label: 'Open and filed', count: (c.OPEN ?? 0) + (c.FILED ?? 0) }, { key: 'STALE', label: 'No change in 30 days', count: c.STALE },
        { key: 'SETTLED', label: 'Settled', count: c.SETTLED }, { key: 'CLOSED', label: 'Closed', count: c.CLOSED }, { key: 'DISMISSED', label: 'Dismissed', count: c.DISMISSED }, { key: 'ALL', label: 'All', count: c.ALL }]} />
      <Table caption="Claims" className="border-t border-border" rows={data.items} rowKey={claim => claim.id} columns={[
        // The Claim column is capped (its description is cut short) so the other columns keep to one line.
        { key: 'claim', label: 'Claim', primary: true, cell: claim => <Link href={`/insurance/claims/${claim.id}`} className="block max-w-xs hover:underline"><span className="font-medium">{claimLabel(claim.number)}</span> · {claimKinds[claim.kind]}
          <span className="block truncate text-[13px] text-muted-foreground">{claim.description}</span></Link> },
        { key: 'when', label: 'When', nowrap: true, hideBelow: 'md', cell: claim => claim.occurredOn ? day(claim.occurredOn) : <span className="text-muted-foreground">Not recorded</span> },
        { key: 'driver', label: 'Driver and truck', nowrap: true, cell: claim => <>{driverAndTruck(claim)}{claim.mc ? <span className="block text-[13px] text-muted-foreground">{claim.mc}</span> : null}</> },
        { key: 'amount', label: 'Claimed', nowrap: true, hideBelow: 'lg', cell: claim => dollars(claim.amountClaimed) },
        { key: 'charge', label: 'Driver', nowrap: true, hideBelow: 'lg', cell: claim => claim.chargeDecision === 'CHARGE' ? `Charged ${dollars(claim.chargeAmount)}` : chargeDecisions[claim.chargeDecision] },
        { key: 'status', label: 'Status', nowrap: true, cell: claim => <><StatusChip claim={claim} />
          {/* The When column is hidden below 768px, so the date shows here. */}
          {claim.occurredOn && <span className="block text-[13px] text-muted-foreground md:hidden">{day(claim.occurredOn)}</span>}</> },
      ]} empty={<EmptyState compact title="No claims here" description="Start one with New claim, from a report in From Telegram, or bring in the spreadsheet once." />} />
    </Card>
  </div>;
}

/** A StatCard that opens nothing: a total, or the filter already shown. */
function SummaryCard({ label, value, detail }: { label: string; value: number; detail: React.ReactNode }) {
  return <div className="rounded-lg border bg-card p-5 shadow-xs"><p className="text-xs font-medium text-muted-foreground">{label}</p>
    <p className="mt-4 text-[28px] font-semibold leading-9 tracking-tight tabular-nums">{value}</p><p className="mt-3 text-xs text-muted-foreground">{detail}</p></div>;
}
/** Driver charges (ClaimChargesScreen): every claim's decision about the driver, charged this year and not decided. */
export function ChargesView({ data, undecidedOnly = false }: { data: ChargeList; undecidedOnly?: boolean }) {
  // Not decided leads to the claims still waiting for a decision (?decision=UNDECIDED), filtered here from the same list.
  const rows = undecidedOnly ? data.items.filter(row => row.chargeDecision === 'UNDECIDED') : data.items;
  return <div className="space-y-6">
    <PageCrumb label="Driver charges" />
    <PageHeader title="Claims" description="Charges are only for claims. The workspace records them; it moves no money." />
    <Section value="charges" />
    {/* Charged this year is a total, not a filter, so it opens nothing; Not decided filters the list below, and the filter is cleared with Show every claim. */}
    <div className="grid grid-cols-2 gap-3 sm:gap-4 lg:grid-cols-3">
      <SummaryCard label={`Charged in ${data.year}`} value={data.chargedCount} detail={dollars(data.chargedThisYear)} />
      {undecidedOnly ? <SummaryCard label="Not decided" value={data.undecided} detail="Shown below" />
        : <StatCard label="Not decided" value={data.undecided} detail={data.undecided ? 'Show only these' : 'Every claim is decided'} href="/insurance/claims/charges?decision=UNDECIDED" tone="warning" />}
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
  const [policyId, setPolicyId] = useState(initial.policyId ?? ''), [policyCleared, setPolicyCleared] = useState<'mc' | 'kind' | null>(null);
  // The policies offered: the MC's, of a kind that fits the claim; the one already on the claim always stays.
  const fits = (nextKind: string, nextMc: string) => policiesForClaim(options.policies, nextKind, nextMc, claim?.policyId);
  // A policy chosen here that no longer fits the MC or the kind is cleared, and the form says why.
  function choose(nextKind: ClaimKind, nextMc: string, why: 'mc' | 'kind') {
    setKind(nextKind); setMcId(nextMc);
    if (policyId && !fits(nextKind, nextMc).some(item => item.id === policyId)) { setPolicyId(''); setPolicyCleared(why); }
  }
  // MC is required for a new claim, and for one that has an MC (an imported claim may have none yet).
  const mcRequired = !claim || !!claim.mcId;
  const [pending, setPending] = useState(false), [error, setError] = useState(''), [errors, setErrors] = useState<Record<string, string>>({});
  // Edit details with unsaved changes asks before the page is left: beforeunload for the browser, the shell's guard for its own links.
  const [dirty, setDirty] = useState(false), guarding = !!claim && dirty && !pending;
  useLeaveGuard(guarding ? () => window.confirm('Leave without saving your changes to this claim?') : null);
  useEffect(() => {
    if (!guarding) return;
    const warn = (event: BeforeUnloadEvent) => event.preventDefault();
    window.addEventListener('beforeunload', warn);
    return () => window.removeEventListener('beforeunload', warn);
  }, [guarding]);
  async function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (pending) return;
    const element = event.currentTarget, form = new FormData(element), text = (name: string) => String(form.get(name) ?? '').trim();
    // An amount that isn't a number ("12k") is named on its field instead of being sent as no amount; empty means none yet.
    const amount = readAmount(text('amountClaimed'));
    const wrong: Record<string, string> = {};
    if (mcRequired && !mcId) wrong.mcId = 'Choose the MC.';
    if (!text('description')) wrong.description = 'Say what happened.';
    if (Number.isNaN(amount)) wrong.amountClaimed = 'Enter an amount in dollars, like 1200 or 1,200.50.';
    setErrors(wrong);
    const first = ['mcId', 'description', 'amountClaimed'].find(name => wrong[name]);
    if (first) { (element.elements.namedItem(first) as HTMLElement | null)?.focus(); return; }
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
  const policies = fits(kind, mcId);
  // noValidate: the form's own messages show on each field, instead of the browser's pop-up.
  return <form id="claim-form" onSubmit={submit} onChange={() => setDirty(true)} noValidate className="space-y-6">
    {/* Edit details can change the kind too; what the claim needs follows it. */}
    <RadioGroup name="kind" label="Kind" value={kind} onChange={value => choose(value as ClaimKind, mcId, 'kind')} cards
      options={(Object.keys(claimKinds) as ClaimKind[]).map(value => ({ value, label: claimKinds[value], description: claimKindHints[value] }))} />
    <div className="grid gap-4 sm:grid-cols-2">
      <Select name="mcId" label="MC" width="full" value={mcId} onChange={event => { choose(kind, event.target.value, 'mc'); setErrors(current => ({ ...current, mcId: '' })); }} placeholder="Choose an MC"
        optional={!mcRequired} error={errors.mcId} options={options.mcs.map(mc => ({ value: mc.id, label: mc.name }))} />
      <Input name="occurredOn" label="When it happened" type="date" width="full" defaultValue={initial.occurredOn ?? ''} optional />
      <Input name="location" label="Where" maxLength={160} width="full" defaultValue={initial.location ?? ''} optional />
      <Input name="loadNumber" label="Load number" maxLength={60} width="full" defaultValue={initial.loadNumber ?? ''} optional />
    </div>
    <Textarea name="description" label="What happened" required maxLength={2000} rows={4} defaultValue={initial.description ?? ''} error={errors.description} />
    <div className="grid gap-4 sm:grid-cols-3">
      <Input name="driverName" label="Driver" maxLength={120} width="full" defaultValue={initial.driverName ?? ''} optional hint="Typed until Safety adds them." />
      <Input name="truckNumber" label="Truck number" maxLength={40} width="full" defaultValue={initial.truckNumber ?? ''} optional />
      <Input name="dispatcherName" label="Dispatcher" maxLength={120} width="full" defaultValue={initial.dispatcherName ?? ''} optional />
    </div>
    <div className="grid gap-4 sm:grid-cols-2">
      <Input name="broker" label="Broker" maxLength={160} width="full" defaultValue={initial.broker ?? ''} optional />
      <Input name="brokerContact" label="Broker’s claims contact" maxLength={200} width="full" defaultValue={initial.brokerContact ?? ''} optional hint="A name, phone or email." />
      <Input name="amountClaimed" label="Amount claimed" inputMode="decimal" width="full" defaultValue={initial.amountClaimed ?? ''} optional hint="Often known later." error={errors.amountClaimed} />
      <Select name="policyId" label="Policy" width="full" value={policyId} onChange={event => { setPolicyId(event.target.value); setPolicyCleared(null); }} placeholder="Not chosen yet" optional
        hint={policyCleared === 'mc' ? 'The policy chosen was another MC’s, so it was cleared. Choose one of this MC’s.'
          : policyCleared === 'kind' ? 'The policy chosen doesn’t fit this kind of claim, so it was cleared.' : 'Only this MC’s policies that fit the kind of claim are listed.'}
        options={policies.map(policy => ({ value: policy.id, label: `${policyName(policy)} · ${policy.insurer} · ${policy.policyNumber}` }))} />
    </div>
    <Notice message={error} error /><PendingHint pending={pending} />
    <div className="flex flex-wrap gap-2"><Button type="submit" disabled={pending}>{pending ? 'Saving…' : claim ? 'Save changes' : 'Start claim'}</Button>
      {claim && onDone && <Button type="button" variant="ghost" onClick={onDone}>Cancel</Button>}
      {!claim && <Button asChild variant="ghost"><Link href={start?.reportId ? '/insurance/claims/reports' : '/insurance/claims'}>Cancel</Link></Button>}</div>
  </form>;
}
export function NewClaimView({ options, start, handled = false }: { options: Options; start?: Partial<ClaimRow> & { reportId?: string }; handled?: boolean }) {
  if (handled) return <div className="space-y-6">
    <PageCrumb label="New claim" />
    <PageHeader title="New claim" />
    <Alert tone="warning" title="This report was already handled"><p>Someone started a claim from it, added it to a claim or marked it Not a claim. <Link href="/insurance/claims/reports?tab=DONE" className="font-medium underline">See it in From Telegram</Link>.</p></Alert>
  </div>;
  return <div className="space-y-6">
    <PageCrumb label="New claim" />
    <PageHeader title="New claim" description={start?.reportId ? 'From a report sent in Telegram. You can change anything.' : 'Start with what you know; the rest can be added on the claim.'} />
    <Card className="p-4 sm:p-5"><ClaimForm options={options} start={start} /></Card>
    <p className="flex items-center gap-2 text-[13px] text-muted-foreground"><Clock aria-hidden="true" className="size-4" />A claim with no change for 30 days is flagged in the list.</p>
  </div>;
}
