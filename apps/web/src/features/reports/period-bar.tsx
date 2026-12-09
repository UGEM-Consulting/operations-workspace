'use client';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { Calendar, Clock3 } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Dialog } from '@/components/ui/dialog';
import { Input, RadioGroup } from '@/components/ui/field';
import { cn } from '@/lib/utils';
import { addDays, compareWords, easternToday, rangeLabel, reportsHref, type CompareWith, type Period, type Preset } from './period';

/** The period picker (section 62): This month, This quarter, This year or Custom dates, in US Eastern days, kept in the address. */
export function PeriodBar({ tab, period, extra }: { tab: string; period: Period; extra?: React.ReactNode }) {
  const router = useRouter();
  const [custom, setCustom] = useState(false);
  const [from, setFrom] = useState(period.from), [to, setTo] = useState(period.to), [compare, setCompare] = useState<CompareWith>(period.compare);
  const [error, setError] = useState('');
  const today = easternToday(), words = compareWords(period);
  const presets: { key: Preset; label: string }[] = [{ key: 'month', label: 'This month' }, { key: 'quarter', label: 'This quarter' }, { key: 'year', label: 'This year' }];
  const length = from && to && from <= to ? Math.round((Date.parse(`${to}T12:00:00Z`) - Date.parse(`${from}T12:00:00Z`)) / 86_400_000) + 1 : 0;
  function show(event: React.FormEvent) {
    event.preventDefault();
    if (!from || !to) { setError('Choose both days.'); return; }
    if (from > to) { setError('The first day must be before the last day.'); return; }
    if (to > today) { setError('The last day can’t be in the future.'); return; }
    if (from < '2020-01-01') { setError('Reports start from 2020.'); return; }
    if (length > 3 * 366 + 1) { setError('A period can be up to 3 years.'); return; }
    setCustom(false); router.push(reportsHref(tab, { preset: 'custom', from, to, compare }));
  }
  return <div className="flex flex-wrap items-center gap-x-4 gap-y-2 rounded-md border border-border bg-card px-4 py-3">
    <nav aria-label="Period" className="inline-flex flex-wrap rounded-sm border border-border bg-muted p-0.5">
      {presets.map(item => <Link key={item.key} href={reportsHref(tab, { preset: item.key, from: period.from, to: period.to, compare: 'before' })} aria-current={period.preset === item.key ? 'page' : undefined}
        className={cn('rounded-[4px] px-3 py-1 text-[13px] font-medium', period.preset === item.key ? 'bg-card text-foreground shadow-sm' : 'text-muted-foreground hover:text-foreground')}>{item.label}</Link>)}
      <button type="button" onClick={() => setCustom(true)} aria-pressed={period.preset === 'custom'}
        className={cn('rounded-[4px] px-3 py-1 text-[13px] font-medium', period.preset === 'custom' ? 'bg-card text-foreground shadow-sm' : 'text-muted-foreground hover:text-foreground')}>Custom dates</button>
    </nav>
    <span className="inline-flex items-center gap-1.5 text-sm font-semibold"><Calendar aria-hidden="true" className="size-4" />{rangeLabel(period.from, period.to)}</span>
    <span className="text-[13px] text-muted-foreground">{period.compareFrom && period.compareTo ? <>compared with <b className="font-medium text-foreground">{rangeLabel(period.compareFrom, period.compareTo)}</b>{words ? ` (${words})` : ''}</> : 'no comparison'}</span>
    {extra}
    <span className="inline-flex items-center gap-1.5 text-xs text-muted-foreground sm:ml-auto"><Clock3 aria-hidden="true" className="size-4" />US Eastern days</span>
    <Dialog open={custom} onClose={() => setCustom(false)} title="Custom dates" description="Days are US Eastern. Both days are included." actions={<Button type="submit" form="report-dates">Show these dates</Button>}>
      <form id="report-dates" onSubmit={show} className="grid gap-4">
        <div className="flex flex-wrap gap-3">
          <Input label="From" name="from" type="date" required value={from} min="2020-01-01" max={today} onChange={event => { setFrom(event.target.value); setError(''); }} width="sm" />
          <Input label="To" name="to" type="date" required value={to} min="2020-01-01" max={today} onChange={event => { setTo(event.target.value); setError(''); }} width="sm" />
        </div>
        <RadioGroup name="compare" label="Compare with" value={compare} onChange={value => setCompare(value as CompareWith)} options={[
          { value: 'before', label: length ? `The ${length} days before` : 'The days just before', description: length ? rangeLabel(addDays(from, -length), addDays(from, -1)) : undefined },
          { value: 'year', label: 'The same dates a year earlier' }, { value: 'none', label: 'No comparison' }]} />
        {error && <p role="alert" className="text-sm text-danger">{error}</p>}
        <p className="text-[13px] text-muted-foreground">Up to 3 years. The dates stay in the address, so a link to the report opens on them.</p>
      </form>
    </Dialog>
  </div>;
}
