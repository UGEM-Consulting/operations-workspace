'use client';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { Download } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { EmptyState } from '@/components/ui/feedback';
import { Select } from '@/components/ui/field';
import { Badge } from '@/components/ui/status-badge';
import { Table } from '@/components/ui/table';
import { claimKinds, claimStatuses, dollars, type ClaimKind, type ClaimStatus } from './types';

export interface LossRun {
  mcs: { id: string; name: string }[]; mcId: string | null; periods: { from: string; to: string }[]; period: { from: string; to: string } | null; kind: string | null;
  items: { id: string; number: string; kind: ClaimKind; occurredOn: string | null; status: ClaimStatus; open: boolean; reserve: number | null; paid: Record<string, number> }[];
  totals: { claims: number; open: number; closed: number; paid: Record<string, number>; openReserves: number } | null;
}
const PAYERS = ['INSURANCE', 'DRIVER', 'BROKER', 'COMPANY'] as const;
const PAYER_WORDS: Record<string, string> = { INSURANCE: 'Insurance', DRIVER: 'Driver', BROKER: 'Rate cut', COMPANY: 'Company' };
const shortDay = (value: string) => new Date(`${value}T12:00:00Z`).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric', timeZone: 'UTC' });
const periodLabel = (period: { from: string; to: string }) => `${shortDay(period.from)} to ${shortDay(period.to)}`;
/** A CSV cell: quoted when needed, and a cell that would start a formula is made text. */
export const csvCell = (value: string | number | null) => { const text = value === null ? '' : String(value); const safe = /^[=+\-@\t\r]/.test(text) ? `'${text}` : text; return /[",\n]/.test(safe) ? `"${safe.replace(/"/g, '""')}"` : safe; };
/** The loss run as CSV: the MC and year at its top, then these columns only; no driver names, notes or contacts. */
export function lossRunCsv(data: LossRun) {
  const mc = data.mcs.find(item => item.id === data.mcId)?.name ?? '';
  const head = [['Report', 'Loss run'], ['MC', mc], ['Policy year', data.period ? `${data.period.from} to ${data.period.to}` : ''], ['Kind', data.kind ? claimKinds[data.kind as ClaimKind] : 'All kinds'], []];
  const rows = [['Claim', 'Kind', 'Happened', 'Status', ...PAYERS.map(payer => PAYER_WORDS[payer]), 'Reserve'],
    ...data.items.map(item => [item.number, claimKinds[item.kind], item.occurredOn ?? '', claimStatuses[item.status][0], ...PAYERS.map(payer => item.paid[payer] || ''), item.reserve ?? ''])];
  return [...head, ...rows].map(row => row.map(cell => csvCell(cell as string | number | null)).join(',')).join('\n');
}

/**
 * Reports › Insurance › Loss run (section 56, CwLossRunScreen): claims per MC and policy year, as recorded here, for checking against
 * the insurer's own loss run and for renewals. Reporting only: the workspace moves no money.
 */
export function LossRunView({ data, base }: { data: LossRun; base: string }) {
  const router = useRouter(), current = { mcId: data.mcId ?? '', year: data.period ? `${data.period.from}..${data.period.to}` : '', kind: data.kind ?? '' };
  // The policy year is year in the address: from belongs to the report's period.
  const go = (change: Record<string, string>) => router.push(`${base}${Object.entries({ ...current, ...change }).filter(([, value]) => value).map(([key, value]) => `&${key}=${encodeURIComponent(value)}`).join('')}`);
  function download() {
    const blob = new Blob([lossRunCsv(data)], { type: 'text/csv;charset=utf-8' }), url = URL.createObjectURL(blob), link = document.createElement('a');
    link.href = url; link.download = `Loss run ${data.mcs.find(item => item.id === data.mcId)?.name ?? ''} ${data.period?.from ?? ''}.csv`; link.click(); URL.revokeObjectURL(url);
  }
  if (!data.mcId) return <Card><EmptyState title="No MC with policies or claims yet" description="Add a policy under Policies; the loss run follows its policy years." /></Card>;
  const t = data.totals;
  return <div className="grid gap-6">
    <div className="grid gap-4 sm:grid-cols-3">
      <Select label="MC" width="full" value={current.mcId} onChange={event => go({ mcId: event.target.value, year: '' })} options={data.mcs.map(mc => ({ value: mc.id, label: mc.name }))} />
      <Select label="Policy year" width="full" value={current.year} onChange={event => go({ year: event.target.value })} placeholder={data.periods.length ? undefined : 'No policy for this MC'}
        options={data.periods.map((period, index) => ({ value: `${period.from}..${period.to}`, label: `${periodLabel(period)}${index === 0 ? ' (latest)' : ''}` }))} />
      <Select label="Kind" width="full" value={current.kind} onChange={event => go({ kind: event.target.value })} options={[{ value: '', label: 'All kinds' }, ...(Object.keys(claimKinds) as ClaimKind[]).map(kind => ({ value: kind, label: claimKinds[kind] }))]} />
    </div>
    {!data.period ? <Card><EmptyState title="No policy for this MC" description="The loss run follows the MC’s policy years. Add one under Policies." /></Card> : <>
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        {[['Claims', String(t?.claims ?? 0), `${t?.open ?? 0} open · ${t?.closed ?? 0} closed`], ['Paid by insurance', dollars(t?.paid.INSURANCE ?? 0), ''], ['Open reserves', dollars(t?.openReserves ?? 0), 'open claims only'], ['Cost to the company', dollars(t?.paid.COMPANY ?? 0), '']].map(([label, value, note]) =>
          <div key={label} className="rounded-lg border bg-card p-4"><p className="text-[13px] text-muted-foreground">{label}</p><p className="mt-2 text-2xl font-semibold tabular-nums">{value}</p>{note ? <p className="mt-1 text-[13px] text-muted-foreground">{note}</p> : null}</div>)}
      </div>
      <Card>
        <Table caption="Claims in this policy year" rows={data.items} rowKey={item => item.id} columns={[
          { key: 'claim', label: 'Claim', primary: true, nowrap: true, cell: item => <Link href={`/insurance/claims/${item.id}`} data-row-link="" className="font-medium">{item.number}</Link> },
          { key: 'kind', label: 'Kind', cell: item => claimKinds[item.kind] },
          { key: 'day', label: 'Happened', nowrap: true, cell: item => item.occurredOn ? shortDay(item.occurredOn) : 'Not recorded' },
          { key: 'status', label: 'Status', cell: item => <Badge label={claimStatuses[item.status][0]} tone={claimStatuses[item.status][1]} /> },
          ...PAYERS.map(payer => ({ key: payer, label: PAYER_WORDS[payer], align: 'right' as const, hideBelow: 'lg' as const, cell: (item: LossRun['items'][number]) => item.paid[payer] ? dollars(item.paid[payer]) : '—' })),
          { key: 'reserve', label: 'Reserve', align: 'right', cell: item => item.reserve != null ? dollars(item.reserve) : '—' },
        ]} empty={<EmptyState compact title="No claims in this policy year" description="Claims of this MC whose policy is of this year, or with no policy and a day in it, show here." />} />
      </Card>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="max-w-3xl text-[13px] text-muted-foreground">The year is the MC’s policy period; a claim without a policy counts in the period its day falls in. Paid is what each claim records; the workspace moves no money. The CSV holds these columns only, with the MC and year at its top: no driver names, notes or contacts.</p>
        <Button variant="outline" onClick={download}><Download aria-hidden="true" className="size-4" />CSV</Button></div>
    </>}
  </div>;
}
