'use client';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useEffect, useRef, useState } from 'react';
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
import { Refusal } from '@/components/ui/refusal';
import { PageCrumb, useKeepWindowOpen, useUnsavedChanges, useWindowChanges } from '@/components/shell-context';
import { TaskHeader, WindowFoot } from '@/components/task-window';
import { PageHeader, StatCard } from '@/components/workspace-ui';
import { errorMessage, mutate, readApi } from '@/lib/client-api';
import { dueWords } from './claim-workflow';
import { CLAIMS_FILL_EVENT, type ClaimsFillDetail, type ClaimsFillField, type DetailsPrefill } from '@/features/co-driver/claims-fill';
import { FilterChips, listHref, rangeLabel } from '@/features/reports/list-filter';
import { cn } from '@/lib/utils';
import { CLAIM_AGE_WORDS, CLAIM_DEFAULTS, chargeBases, chargeDecisions, OPEN_CLAIM_STATUSES, FILED_STATUSES, chargeWords, claimEvidence, claimKindHints, claimKinds, claimLabel, claimStatuses, dollars, evidenceNames, policiesForClaim, policyName, readAmount, type ChargeList, type ClaimDetail, type ClaimKind, type ClaimList, type ClaimRow } from './types';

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
  const without = (key: string) => listHref('/insurance/claims', Object.entries({ ...filters, [key]: '' }).filter(([field, value]) => value !== '' && CLAIM_DEFAULTS[field] !== value));
  // Section 56: every open status counts here, and Due in 14 days follows (an older API sends no dueDays).
  const statuses = [
    { key: 'ACTIVE', label: 'Open and filed', count: OPEN_CLAIM_STATUSES.reduce((sum, status) => sum + (c[status] ?? 0), 0) },
    ...(data.dueDays !== undefined ? [{ key: 'DUE', label: `Due in ${data.dueDays} days`, count: c.DUE ?? 0 }] : []),
    { key: 'STALE', label: 'No change in 30 days', count: c.STALE },
    // In suit, Recovering and Reopened show while any claim has them (or one is chosen); Denied always, as the other outcomes do (newer API only).
    ...(data.dueDays !== undefined ? (['IN_SUIT', 'RECOVERING', 'REOPENED'] as const).filter(key => (c[key] ?? 0) > 0 || filters.status === key).map(key => ({ key, label: claimStatuses[key][0], count: c[key] ?? 0 })) : []),
    { key: 'SETTLED', label: 'Settled', count: c.SETTLED }, { key: 'CLOSED', label: 'Closed', count: c.CLOSED },
    ...(data.dueDays !== undefined ? [{ key: 'DENIED', label: claimStatuses.DENIED[0], count: c.DENIED ?? 0 }] : []),
    { key: 'DISMISSED', label: 'Dismissed', count: c.DISMISSED }, { key: 'ALL', label: 'All', count: c.ALL }];
  return <div className="space-y-6">
    <PageHeader title="Claims" description="Cargo, auto liability and our own trucks and trailers: what happened, what it needs, who paid and whether the driver is charged."
      action={<div className="flex flex-wrap gap-2"><Button asChild variant="outline"><Link href="/insurance/claims/import"><FileSpreadsheet aria-hidden="true" className="size-4" />Add from a spreadsheet</Link></Button>
        <Button asChild><Link href="/insurance/claims/new"><Plus aria-hidden="true" className="size-4" />New claim</Link></Button></div>} />
    <Section value="claims" />
    <Card>
      {/* Below 640px the status tabs become one Show select (ClaimsListPhoneSelectScreen), so no status is hidden off the side. */}
      <FilterBar path="/insurance/claims" filters={filters} defaults={CLAIM_DEFAULTS} searchLabel="Search claims" statuses={statuses} phoneSelect />
      {/* Filters a report link sets (section 62), each with a way to remove it. */}
      <FilterChips chips={[...(filters.happened ? [{ label: 'Happened', value: rangeLabel(filters.happened), removeHref: without('happened') }] : []),
        ...(filters.age ? [{ label: 'Opened', value: CLAIM_AGE_WORDS[filters.age] ?? filters.age, removeHref: without('age') }] : []),
        ...(filters.mcId ? [{ label: 'MC', value: data.mcs.find(mc => mc.id === filters.mcId)?.name ?? 'Not listed', removeHref: without('mcId') }] : []),
        ...(filters.kind ? [{ label: 'Kind', value: claimKinds[filters.kind as ClaimKind] ?? filters.kind, removeHref: without('kind') }] : [])]} />
      <Table caption="Claims" className="border-t border-border" rows={data.items} rowKey={claim => claim.id} columns={[
        // The Claim column is capped (its description is cut short) so the other columns keep to one line. On a phone the
        // card is this cell with the status under it: the driver, truck and MC, then when it happened and the charge.
        { key: 'claim', label: 'Claim', primary: true, cell: claim => <Link href={`/insurance/claims/${claim.id}`} data-row-link="" className="block max-w-xs"><span data-row-name=""><span className="font-medium">{claimLabel(claim.number)}</span> · {claimKinds[claim.kind]}</span>
          <span className="block truncate text-[13px] text-muted-foreground max-sm:hidden">{claim.description}</span>
          <span className="block text-[13px] font-normal text-muted-foreground sm:hidden">{[driverAndTruck(claim), claim.mc].filter(Boolean).join(' · ')}</span>
          {filters.status === 'DUE' && claim.dueOn
            ? <span className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-1 text-[13px] font-normal sm:hidden"><span>Due {day(claim.dueOn)}</span><Badge label={dueWords(claim.dueOn)[0]} tone={dueWords(claim.dueOn)[1]} /><span className="basis-full text-muted-foreground">{whatIsDue(claim)}</span></span>
            : <span className="block text-[13px] font-normal text-muted-foreground sm:hidden">{claim.occurredOn ? <>Happened {day(claim.occurredOn)}</> : 'Date not recorded'} · {chargeWords(claim)}</span>}</Link> },
        // Section 56 (CwDueListScreen): on Due in 14 days, the date due and what it is instead of when it happened.
        ...(filters.status === 'DUE' ? [{ key: 'due', label: 'Due', nowrap: true, stacked: false as const, cell: (claim: ClaimRow) => claim.dueOn ? <><span className="block">{day(claim.dueOn)}</span><Badge label={dueWords(claim.dueOn)[0]} tone={dueWords(claim.dueOn)[1]} /></> : null },
          { key: 'what', label: 'What is due', stacked: false as const, cell: (claim: ClaimRow) => <span className="block min-w-48 text-[13px]">{whatIsDue(claim)}</span> }]
          : [{ key: 'when', label: 'When', nowrap: true, hideBelow: 'md' as const, stacked: false as const, cell: (claim: ClaimRow) => claim.occurredOn ? day(claim.occurredOn) : <span className="text-muted-foreground">Not recorded</span> }]),
        { key: 'driver', label: 'Driver and truck', nowrap: true, stacked: false, cell: claim => <>{driverAndTruck(claim)}{claim.mc ? <span className="block text-[13px] text-muted-foreground">{claim.mc}</span> : null}</> },
        // Due in 14 days leaves out Claimed and Driver so the date and what is due fit (CwDueListScreen).
        ...(filters.status === 'DUE' ? [] : [{ key: 'amount', label: 'Claimed', nowrap: true, hideBelow: 'lg' as const, stacked: false as const, cell: (claim: ClaimRow) => dollars(claim.amountClaimed) },
        { key: 'charge', label: 'Driver', nowrap: true, hideBelow: 'lg' as const, stacked: false as const, cell: (claim: ClaimRow) => claim.chargeDecision === 'CHARGE' ? `Charged ${dollars(claim.chargeAmount)}` : chargeDecisions[claim.chargeDecision] }]),
        // action: on a phone the status has its own line under the claim, no label (section 103).
        { key: 'status', label: 'Status', nowrap: true, action: true, cell: claim => <><StatusChip claim={claim} />
          {/* The When column is hidden from 640 to 768px, so the date shows here (on a phone it is in the card). */}
          {claim.occurredOn && <span className="hidden text-[13px] text-muted-foreground sm:block md:hidden">{day(claim.occurredOn)}</span>}</> },
      ]} empty={<EmptyState compact title="No claims here" description="Start one with New claim, from a report in From Telegram, or bring in the spreadsheet once." />} />
    </Card>
  </div>;
}

/** What a claim on Due in 14 days is due for: its respond-by date's task, or saving the footage. */
const whatIsDue = (claim: ClaimRow) => claim.respondBy && claim.dueOn === claim.respondBy ? claim.respondWhat ?? 'A respond-by date' : 'Save the dashcam and ELD footage';
/** A StatCard that opens nothing: a total, or the filter already shown. */
function SummaryCard({ label, value, detail }: { label: string; value: number; detail: React.ReactNode }) {
  return <div className="rounded-lg border bg-card p-5 shadow-xs"><p className="text-xs font-medium text-muted-foreground">{label}</p>
    <p className="mt-4 text-[28px] font-semibold leading-9 tracking-tight tabular-nums">{value}</p><p className="mt-3 text-xs text-muted-foreground">{detail}</p></div>;
}
/** Driver charges (ClaimChargesScreen): every claim's decision about the driver, charged this year and not decided. */
export function ChargesView({ data, undecidedOnly = false, show = '' }: { data: ChargeList; undecidedOnly?: boolean; show?: string }) {
  // Not decided leads to the claims still waiting for a decision (?decision=UNDECIDED), filtered here from the same list.
  // Section 56: ?show=NOT_TOLD and ?show=DISPUTED list the charges the driver wasn't told about yet, or disputes.
  const rows = undecidedOnly ? data.items.filter(row => row.chargeDecision === 'UNDECIDED')
    : show === 'NOT_TOLD' ? data.items.filter(row => row.chargeDecision === 'CHARGE' && !row.driverToldOn)
      : show === 'DISPUTED' ? data.items.filter(row => row.chargeDecision === 'CHARGE' && row.disputed) : data.items;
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
    {data.notTold !== undefined && <div className="grid grid-cols-2 gap-3 sm:gap-4 lg:grid-cols-3">
      <StatCard label="Not told yet" value={data.notTold} detail={data.notTold ? 'Charged, the driver not told' : 'Every driver charged was told'} href="/insurance/claims/charges?show=NOT_TOLD" tone="warning" />
      <StatCard label="Disputed" value={data.disputed ?? 0} detail={data.disputed ? 'The driver disputes it' : 'No disputes'} href="/insurance/claims/charges?show=DISPUTED" tone="warning" /></div>}
    {undecidedOnly && <p className="text-sm text-muted-foreground">Showing claims not decided yet. <Link href="/insurance/claims/charges" className="font-medium text-foreground underline">Show every claim</Link></p>}
    {(show === 'NOT_TOLD' || show === 'DISPUTED') && <p className="text-sm text-muted-foreground">Showing charges {show === 'NOT_TOLD' ? 'the driver wasn’t told about yet' : 'the driver disputes'}. <Link href="/insurance/claims/charges" className="font-medium text-foreground underline">Show every claim</Link></p>}
    <Card>
      <Table caption={undecidedOnly ? 'Driver charges not decided' : 'Driver charges'} rows={rows} rowKey={row => row.id} columns={[
        { key: 'driver', label: 'Driver', primary: true, cell: row => <>{row.linkedDriver ?? row.driverName ?? 'Not recorded'}{row.truckNumber ? <span className="block text-[13px] text-muted-foreground">Truck {row.truckNumber}</span> : null}</> },
        { key: 'claim', label: 'Claim', cell: row => <Link href={`/insurance/claims/${row.id}`} data-row-link=""><span data-row-name="">{claimLabel(row.number)} · {claimKinds[row.kind]}</span>{row.occurredOn ? <span className="block text-[13px] text-muted-foreground">{day(row.occurredOn)}</span> : null}</Link> },
        // Section 56: why, when the driver was told, and a dispute (an older API sends none).
        ...(data.notTold !== undefined ? [{ key: 'why', label: 'Why', hideBelow: 'lg' as const, cell: (row: ChargeList['items'][number]) => row.chargeDecision === 'CHARGE' ? <span className="text-[13px]">{row.chargeBasis ? chargeBases[row.chargeBasis] : 'Not recorded'}{row.chargeBasisDetail ? <span className="block text-muted-foreground">{row.chargeBasisDetail}</span> : null}</span> : null },
          { key: 'told', label: 'Told', nowrap: true, hideBelow: 'md' as const, cell: (row: ChargeList['items'][number]) => row.chargeDecision !== 'CHARGE' ? null : row.driverToldOn ? day(row.driverToldOn) : <Badge label="Not told yet" tone="warning" /> },
          { key: 'dispute', label: 'Dispute', cell: (row: ChargeList['items'][number]) => row.disputed ? <Badge label="Disputes it" tone="warning" /> : null }] : []),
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
/** What Edit details tells the page while it is open, for the save bar (ClaimEditModeScreen): how many fields changed and whether it is saving. */
export interface EditState { changes: number; pending: boolean }
const FIELD_WORDS: Record<ClaimsFillField, string> = { kind: 'kind', location: 'where', description: 'what happened', loadNumber: 'load number', brokerContact: 'broker’s contact' };
const TEXT_FIELDS = ['occurredOn', 'location', 'description', 'driverName', 'truckNumber', 'dispatcherName', 'loadNumber', 'broker', 'brokerContact', 'amountClaimed'] as const;
/**
 * New claim and Edit details (ClaimNewScreen). The driver and truck are typed, separately, until Safety adds them; a report
 * from Telegram starts it with what the report says. With onEditState the page draws Save and Cancel in its save bar instead.
 */
export function ClaimForm({ claim, options, start, onDone, onEditState, prefill }: {
  claim?: ClaimRow; options: Options; start?: Partial<ClaimRow> & { reportId?: string }; onDone?: () => void; onEditState?: (state: EditState) => void;
  /** Section 80 slice 2: Edit details opened from Co-driver's Fill in details, with what each field had when Co-driver read the claim. */
  prefill?: DetailsPrefill;
}) {
  const router = useRouter(), toast = useToast();
  const initial = { ...start, ...claim };
  const [kind, setKind] = useState<ClaimKind>(initial.kind ?? 'CARGO'), [mcId, setMcId] = useState(initial.mcId ?? '');
  const [policyId, setPolicyId] = useState(initial.policyId ?? ''), [policyCleared, setPolicyCleared] = useState<'mc' | 'kind' | null>(null);
  // The policies offered: the MC’s, of a kind that fits the claim.
  // The claim's own policy counts as fitting only while the MC and kind are still the claim's; otherwise it's checked like any other.
  const ownPolicy = (nextKind: string, nextMc: string) => claim && nextKind === claim.kind && nextMc === (claim.mcId ?? '') ? claim.policyId : undefined;
  const fits = (nextKind: string, nextMc: string) => policiesForClaim(options.policies, nextKind, nextMc, ownPolicy(nextKind, nextMc));
  // A policy chosen here that no longer fits the MC or the kind is cleared, and the form says why.
  function choose(nextKind: ClaimKind, nextMc: string, why: 'mc' | 'kind') {
    setKind(nextKind); setMcId(nextMc);
    if (policyId && !fits(nextKind, nextMc).some(item => item.id === policyId)) { setPolicyId(''); setPolicyCleared(why); }
  }
  // MC is required for a new claim, and for one that has an MC (an imported claim may have none yet).
  const mcRequired = !claim || !!claim.mcId;
  const [pending, setPending] = useState(false), [error, setError] = useState(''), [errors, setErrors] = useState<Record<string, string>>({});
  // Section 56 (CwNewClaimChecksScreen): the day it happened, for the policy in force, and what a possible duplicate is looked up by.
  const [typed, setTyped] = useState({ occurredOn: initial.occurredOn ?? '', driverName: initial.driverName ?? '', truckNumber: initial.truckNumber ?? '', loadNumber: initial.loadNumber ?? '' });
  const [duplicates, setDuplicates] = useState<{ id: string; numberLabel: string; kind: ClaimKind; occurredOn: string | null; driverName: string | null; truckNumber: string | null; sameLoad: boolean }[]>([]);
  const [different, setDifferent] = useState(false);
  // Section 80: what Co-driver filled in from the report, and the text fields as they are now; a field keeps its mark while it still says what Co-driver wrote.
  const [prepared, setPrepared] = useState<{ useId: string; fields: Partial<Record<ClaimsFillField, { value: string; from?: string; was?: string }>> } | null>(null);
  // Slice 2: fields changed on the claim since Co-driver read it are left as they are now (named in the banner).
  const [skipped, setSkipped] = useState<ClaimsFillField[]>([]);
  const [current, setCurrent] = useState<Record<string, string>>({});
  const formRef = useRef<HTMLFormElement>(null);
  const reportId = !claim ? start?.reportId : undefined;
  useEffect(() => {
    if (!reportId) return;
    function fill(event: Event) {
      const detail = (event as CustomEvent<ClaimsFillDetail>).detail, form = formRef.current;
      if (!detail || detail.reportId !== reportId || !form) return;
      const fields: Partial<Record<ClaimsFillField, { value: string; from?: string }>> = {};
      for (const item of detail.fields) {
        if (item.field === 'kind') { if (item.value in claimKinds) { choose(item.value as ClaimKind, mcId, 'kind'); fields.kind = { value: item.value }; } continue; }
        const element = form.elements.namedItem(item.field) as HTMLInputElement | HTMLTextAreaElement | null;
        if (!element) continue;
        element.value = item.value; fields[item.field] = { value: item.value, from: item.from };
      }
      setPrepared({ useId: detail.useId, fields });
      // Setting a field's value doesn't fire the form's change: count the changes and the duplicate check's fields here.
      readForm(form);
    }
    window.addEventListener(CLAIMS_FILL_EVENT, fill);
    return () => window.removeEventListener(CLAIMS_FILL_EVENT, fill);
  });
  // Slice 2: Edit details opened by Fill in details. A field fills only if the claim still has what Co-driver read; one changed
  // since by someone keeps today's value. Applied once, when the form first shows.
  const applied = useRef(false);
  useEffect(() => {
    const form = formRef.current;
    if (!claim || !prefill || applied.current || !form) return;
    applied.current = true;
    const fields: Partial<Record<ClaimsFillField, { value: string; from?: string; was?: string }>> = {}, left: ClaimsFillField[] = [];
    for (const item of prefill.fields) {
      if (item.field === 'kind') continue;
      const element = form.elements.namedItem(item.field) as HTMLInputElement | HTMLTextAreaElement | null;
      if (!element) continue;
      if (String(claim[item.field] ?? '') !== (item.was ?? '')) { left.push(item.field); continue; }
      element.value = item.value; fields[item.field] = { value: item.value, from: item.from, was: item.was };
    }
    setPrepared({ useId: prefill.useId, fields }); setSkipped(left);
    readForm(form);
    // Once, when the form first shows: the claim page keys the form by the answer, so another answer mounts a new one.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  /** The mark under a field Co-driver filled, while it still says what Co-driver wrote; a field the manager changed counts as theirs. */
  function mark(field: ClaimsFillField): string | undefined {
    const made = prepared?.fields[field];
    if (!made) return undefined;
    const now = field === 'kind' ? kind : (current[field] ?? '').trim();
    return now === made.value.trim() ? `From Co-driver${made.from ? ` · ${made.from}` : ''}${made.was !== undefined ? ` · Was: ${made.was || 'empty'}` : ''}` : undefined;
  }
  const marked = (Object.keys(prepared?.fields ?? {}) as ClaimsFillField[]).filter(field => mark(field));
  useEffect(() => {
    if (claim || different || (!typed.driverName && !typed.truckNumber && !typed.loadNumber)) return;
    const timer = setTimeout(() => {
      const query = new URLSearchParams(Object.entries(typed).filter(([, value]) => value.trim()) as [string, string][]);
      readApi<{ items: typeof duplicates }>(`claims/duplicates?${query}`).then(result => setDuplicates(result.items)).catch(() => setDuplicates([]));
    }, 400);
    return () => clearTimeout(timer);
  }, [claim, different, typed]);
  const shownDuplicates = claim || different || (!typed.driverName && !typed.truckNumber && !typed.loadNumber) ? [] : duplicates;
  // Edit details with unsaved changes asks before the page is left: beforeunload for the browser, the shell's guard for its own links.
  // Changes are counted against what the claim had, so changing a field back counts as no change.
  const [textChanges, setTextChanges] = useState(0);
  function countText(element: HTMLFormElement) {
    const form = new FormData(element);
    return TEXT_FIELDS.filter(name => {
      const now = String(form.get(name) ?? '').trim(), was = initial[name];
      if (name === 'amountClaimed') { const amount = readAmount(now); return Number.isNaN(amount) || amount !== (was ?? null); }
      return now !== String(was ?? '').trim();
    }).length;
  }
  const changes = textChanges + Number(kind !== (initial.kind ?? 'CARGO')) + Number(mcId !== (initial.mcId ?? '')) + Number(policyId !== (initial.policyId ?? ''));
  useEffect(() => { onEditState?.({ changes, pending }); }, [changes, pending, onEditState]);
  // A refusal (a filed claim can't change to a kind whose items aren't on file) shows on the form, brought into view, since Save is in the bar below.
  const notice = useRef<HTMLDivElement>(null);
  useEffect(() => { if (error && onEditState) notice.current?.scrollIntoView({ block: 'center', behavior: 'smooth' }); }, [error, onEditState]);
  // New claim's window asks itself, until the claim is started (saved stays true while the page moves to the new claim).
  const [saved, setSaved] = useState(false);
  useUnsavedChanges(!!claim && changes > 0 && !pending, 'Leave without saving your changes to this claim?');
  useWindowChanges(!claim && changes > 0 && !pending && !saved);
  useKeepWindowOpen(!claim && (pending || saved));
  // Filled in from the report: the chat closed, so what to do next is said and seen here.
  const filled = useRef<HTMLDivElement>(null);
  useEffect(() => { if (prepared && !claim) { filled.current?.focus({ preventScroll: true }); filled.current?.scrollIntoView({ block: 'nearest' }); } }, [prepared, claim]);
  function readForm(element: HTMLFormElement) {
    setTextChanges(countText(element)); const form = new FormData(element);
    setTyped({ occurredOn: String(form.get('occurredOn') ?? ''), driverName: String(form.get('driverName') ?? ''), truckNumber: String(form.get('truckNumber') ?? ''), loadNumber: String(form.get('loadNumber') ?? '') });
    setCurrent({ location: String(form.get('location') ?? ''), description: String(form.get('description') ?? ''), loadNumber: String(form.get('loadNumber') ?? ''), brokerContact: String(form.get('brokerContact') ?? '') });
  }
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
      if (claim) { await mutate(`claims/${claim.id}`, 'PATCH', { ...body, version: claim.version, ...(prepared && marked.length ? { coDriver: { useId: prepared.useId, fields: marked } } : {}) }); toast({ title: 'Claim saved' }); onDone?.(); router.refresh(); }
      else {
        // Section 80: the fields still as Co-driver filled them go with the claim, so its timeline says who checked them.
        const made = await mutate<{ id: string; number: string }>('claims', 'POST', { ...body, ...(start?.reportId ? { reportId: start.reportId } : {}), ...(prepared && marked.length ? { coDriver: { useId: prepared.useId, fields: marked } } : {}) });
        setSaved(true); toast({ title: `Claim ${made.number} started` }); 
        // In place of the form's address, so Back never brings back an empty form.
        router.replace(`/insurance/claims/${made.id}`);
        // Back restores the list from the router's memory: read again, so the claim is in it and its report is handled.
        router.refresh();
      }
    } catch (failure) { setError(errorMessage(failure, 'Unable to save. Your entries have been kept.')); }
    finally { setPending(false); }
  }
  const policies = fits(kind, mcId);
  // noValidate: the form's own messages show on each field, instead of the browser's pop-up.
  // The policy in force on the day it happened (any while the day is blank); one that wasn't is refused by the API too.
  const chosen = options.policies.find(policy => policy.id === policyId);
  const inForce = (policy: Options['policies'][number]) => !typed.occurredOn || !policy.effectiveOn || (policy.effectiveOn <= typed.occurredOn && typed.occurredOn < policy.expiresOn);
  const notInForce = chosen && !inForce(chosen) ? chosen : null, better = notInForce ? policies.find(policy => policy.id !== notInForce.id && inForce(policy)) : undefined;
  // As in Edit amounts: a row's fields stand on one line whatever hint is above one; an error under one starts them at the top.
  const level = (columns: string, wrong: boolean) => cn('grid gap-4', columns, !claim && !wrong && 'sm:items-end');
  return <form ref={formRef} id="claim-form" onSubmit={submit} onChange={event => readForm(event.currentTarget)} noValidate className="space-y-6">
    {prepared && !claim && <div ref={filled} tabIndex={-1} className="outline-none"><Alert tone="info" title="Filled in by Co-driver from the report"><p>Check each field. A field you change loses its mark. Nothing is saved until you press Start claim, and the timeline will say the fields Co-driver filled were checked by you.</p></Alert></div>}
    {prepared && claim && prefill && skipped.length > 0 && <Alert tone="warning" title={`${claimLabel(claim.number)} changed since Co-driver read it`}><p>Check each field. Left as they are now: {skipped.map(field => FIELD_WORDS[field]).join(', ')}.</p></Alert>}
    {prepared && claim && <Alert tone="info" title="Filled in by Co-driver"><p>Each change is marked with what it was. A field you change loses its mark. Nothing is saved until you press Save, and the timeline will say the fields Co-driver filled were checked by you.</p></Alert>}
    {!!shownDuplicates.length && <Alert tone="warning" title="This may already be a claim" actions={<Button type="button" size="sm" variant="outline" onClick={() => { setDifferent(true); formRef.current?.querySelector<HTMLElement>('[name=kind]:checked')?.focus(); }}>It’s a different claim</Button>}>
      <ul className="space-y-1">{shownDuplicates.map(item => <li key={item.id}><Link href={`/insurance/claims/${item.id}`} target="_blank" className="font-medium underline">{item.numberLabel}<span className="sr-only"> (opens in a new tab)</span></Link> · {claimKinds[item.kind]}
        {item.driverName || item.truckNumber ? ` · ${[item.driverName, item.truckNumber ? `Truck ${item.truckNumber}` : null].filter(Boolean).join(' · ')}` : ''}{item.occurredOn ? <> · {day(item.occurredOn)}</> : null}{item.sameLoad ? ' · same load' : ''}</li>)}</ul>
      <p className="mt-1 text-[13px]">The same driver or truck within 3 days, or the same load. It never stops you; it only asks.</p></Alert>}
    {/* Edit details can change the kind too; what the claim needs follows it. */}
    <RadioGroup name="kind" label="Kind" hint={mark('kind')} value={kind} onChange={value => choose(value as ClaimKind, mcId, 'kind')} cards across={!claim}
      options={(Object.keys(claimKinds) as ClaimKind[]).map(value => ({ value, label: claimKinds[value], description: claimKindHints[value] }))} />
    {claim && kind !== claim.kind && <Alert tone="warning" title="Changing the kind changes what the claim needs">
      <p>{claimKinds[kind]} needs:</p>
      <ul className="list-disc pl-4">{(claimEvidence[kind] ?? []).map(item => <li key={item}>{evidenceNames[item]}</li>)}</ul>
      <p>Files already added stay, tagged as they are; a policy of another kind is cleared.{FILED_STATUSES.includes(claim.status) ? ' A filed claim can’t change to a kind whose items aren’t on file.' : ''}</p>
    </Alert>}
    <div className={level('sm:grid-cols-2', !!errors.mcId)}>
      <Select name="mcId" label="MC" width="full" value={mcId} onChange={event => { choose(kind, event.target.value, 'mc'); setErrors(current => ({ ...current, mcId: '' })); }} placeholder="Choose an MC"
        optional={!mcRequired} error={errors.mcId} options={options.mcs.map(mc => ({ value: mc.id, label: mc.name }))} />
      <Input name="occurredOn" label="When it happened" type="date" width="full" defaultValue={initial.occurredOn ?? ''} optional />
      <Input name="location" label="Where" maxLength={160} width="full" defaultValue={initial.location ?? ''} optional hint={mark('location')} />
      <Input name="loadNumber" label="Load number" maxLength={60} width="full" defaultValue={initial.loadNumber ?? ''} optional hint={mark('loadNumber')} />
    </div>
    <Textarea name="description" label="What happened" required maxLength={2000} rows={4} defaultValue={initial.description ?? ''} error={errors.description} hint={mark('description')} />
    <div className={level('sm:grid-cols-3', false)}>
      <Input name="driverName" label="Driver" maxLength={120} width="full" defaultValue={initial.driverName ?? ''} optional hint="Typed until Safety adds them." />
      <Input name="truckNumber" label="Truck number" maxLength={40} width="full" defaultValue={initial.truckNumber ?? ''} optional />
      <Input name="dispatcherName" label="Dispatcher" maxLength={120} width="full" defaultValue={initial.dispatcherName ?? ''} optional />
    </div>
    <div className={level('sm:grid-cols-2', !!errors.amountClaimed || !!notInForce)}>
      <Input name="broker" label="Broker" maxLength={160} width="full" defaultValue={initial.broker ?? ''} optional />
      <Input name="brokerContact" label="Broker’s claims contact" maxLength={200} width="full" defaultValue={initial.brokerContact ?? ''} optional hint={mark('brokerContact') ?? 'A name, phone or email.'} />
      <Input name="amountClaimed" label="Amount claimed" inputMode="decimal" width="full" defaultValue={initial.amountClaimed ?? ''} optional hint="Often known later." error={errors.amountClaimed} />
      <Select name="policyId" label="Policy" width="full" value={policyId} onChange={event => { setPolicyId(event.target.value); setPolicyCleared(null); }} placeholder="Not chosen yet" optional
        hint={policyCleared === 'mc' ? 'The policy chosen was another MC’s, so it was cleared. Choose one of this MC’s.'
          : policyCleared === 'kind' ? 'The policy chosen doesn’t fit this kind of claim, so it was cleared.' : 'Only this MC’s policies that fit the kind of claim are listed.'}
        options={policies.map(policy => ({ value: policy.id, label: `${policyName(policy)} · ${policy.insurer} · ${policy.policyNumber}` }))} error={notInForce ? `${notInForce.policyNumber} wasn’t in force on ${typed.occurredOn}.` : undefined} />
    </div>
    {notInForce && better && <Alert tone="info" {...{ [claim ? 'action' : 'actions']: <Button type="button" size="sm" variant="outline" onClick={() => { setPolicyId(better.id); formRef.current?.querySelector<HTMLElement>('[name=policyId]')?.focus(); }}>Use {better.policyNumber}</Button> }}>
      <p>In force on {day(typed.occurredOn)}: {policyName(better)} · {better.policyNumber} ({better.insurer}).</p></Alert>}
    {claim ? <div ref={notice}><Notice message={error} error /></div> : <Refusal message={error} />}<PendingHint pending={pending} />
    {!claim && <WindowFoot><Button type="submit" form="claim-form" disabled={pending || saved}>{pending || saved ? 'Starting…' : 'Start claim'}</Button></WindowFoot>}
    {claim && !onEditState && <div className="flex flex-wrap gap-2"><Button type="submit" disabled={pending}>{pending ? 'Saving…' : 'Save changes'}</Button>
      {onDone && <Button type="button" variant="ghost" onClick={onDone}>Cancel</Button>}</div>}
  </form>;
}
/** New claim, in the large window over Claims or From Telegram (section 100: FormWindowClaimScreen, FormWindowClaimReportScreen). */
export function NewClaimView({ options, start, handled }: { options: Options; start?: Partial<ClaimRow> & { reportId?: string }; handled?: 'HANDLED' | 'GONE' }) {
  if (handled === 'HANDLED') return <div className="space-y-6">
    <TaskHeader noTask title="New claim" />
    <Alert tone="warning" role="status" title="This report was already handled"><p>Someone started a claim from it, added it to a claim or marked it Not a claim. <Link href="/insurance/claims/reports?tab=DONE" className="font-medium underline">See it in From Telegram</Link>.</p></Alert>
    <WindowFoot closeLabel="Close" />
  </div>;
  return <div className="space-y-6">
    <TaskHeader noTask title="New claim" description={start?.reportId ? 'From a report sent in Telegram. You can change anything.' : 'Start with what you know; the rest can be added on the claim.'} />
    {/* Section 70: the report isn't there any more (Claude ignored it, or it joined another report in the group; nothing says which). The form starts empty. */}
    {handled === 'GONE' && <Alert tone="warning" role="status" title="This message isn’t here any more"><p>It may have been added to another report in the group, or Claude may have ignored it as clearly not a claim. <Link href="/insurance/claims/reports" className="font-medium underline">Back to From Telegram</Link>, or start a claim below without it.</p></Alert>}
    <ClaimForm options={options} start={start} />
    <p className="flex items-center gap-2 text-[13px] text-muted-foreground"><Clock aria-hidden="true" className="size-4" />A claim with no change for 30 days is flagged in the list.</p>
  </div>;
}
