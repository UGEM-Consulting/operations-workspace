'use client';
import Link from 'next/link';
import { useState, type ReactNode } from 'react';
import { ArrowDown, ArrowRight, ArrowUp, CircleAlert, CircleCheck, Clock, Download, Lock } from 'lucide-react';
import { Card, CardBody, CardHeader } from '@/components/ui/card';
import { Table, type Column } from '@/components/ui/table';
import { cn } from '@/lib/utils';

/**
 * Section 62's charts, drawn with plain HTML so they follow the workspace's tokens in light and dark. The dataviz rules:
 * one scale per chart; each category keeps its colour (chart-1 to chart-5, in the order blue, orange, aqua, yellow, magenta,
 * checked for colour-blind separation); 2px gaps between touching marks; marks at most 24px thick with rounded data ends;
 * a legend for two or more series; exact numbers on hover (or tap); and every chart has a Table view and a CSV.
 */
export const SERIES = { blue: 'var(--chart-2)', orange: 'var(--chart-1)', aqua: 'var(--chart-3)', yellow: 'var(--chart-4)', magenta: 'var(--chart-5)' };
export type Cell = string | number | null | { text: string; href?: string };
export interface TableData { columns: { label: string; align?: 'right' }[]; rows: Cell[][] }
/** A value may be null where there was nothing to measure (a week with no decisions): no mark, and — on hover. */
export interface Series { name: string; color: string; values: (number | null)[] }

const number = (value: number) => value.toLocaleString('en-US');
export const formatValue = (value: number | null | undefined, format?: 'days' | 'money' | 'pct') => value === null || value === undefined ? '—'
  : format === 'money' ? `${value < 0 ? '−' : ''}$${Math.abs(value).toLocaleString('en-US', { maximumFractionDigits: 0 })}`
  : format === 'pct' ? `${value}%` : format === 'days' ? `${value} ${value === 1 ? 'day' : 'days'}` : `${value < 0 ? '−' : ''}${number(Math.abs(value))}`;
function nice(value: number) {
  if (value <= 0) return 1;
  const p = Math.pow(10, Math.floor(Math.log10(value)));
  for (const c of [1, 1.5, 2, 2.5, 3, 4, 5, 6, 8, 10]) if (c * p >= value) return c * p;
  return 10 * p;
}
const cellText = (cell: Cell) => cell === null ? '' : typeof cell === 'object' ? cell.text : typeof cell === 'number' ? number(cell) : cell;

/**
 * A stat tile: the number, its change against the period compared with (green or red only when the direction is clearly good or
 * bad, else grey), a note, and an optional 12-point trend. A count opens its list; days, rates and shares are plain text.
 */
export function Tile({ label, value, unit, change, changeUnit, good, note, href, spark, restricted }: { label: string; value: ReactNode; unit?: string; change?: number | null; changeUnit?: string; good?: 'up' | 'down';
  note?: ReactNode; href?: string; spark?: number[]; restricted?: boolean }) {
  const direction = change === null || change === undefined ? null : change > 0 ? 'up' : change < 0 ? 'down' : 'flat';
  const tone = !direction || direction === 'flat' || !good ? 'text-muted-foreground' : direction === good ? 'text-success' : 'text-danger';
  const Arrow = direction === 'up' ? ArrowUp : direction === 'down' ? ArrowDown : ArrowRight;
  const body = <>
    <span className={cn('text-[13px] font-medium leading-[18px] text-muted-foreground', spark && 'pr-24 max-sm:pr-0')}>{label}</span>
    {restricted ? <span className="flex items-center gap-1.5 text-lg font-semibold text-muted-foreground"><Lock aria-hidden="true" className="size-[18px]" />Restricted</span>
      : <span className="text-[26px] font-semibold leading-8 tracking-[-0.01em] tabular-nums max-sm:text-[22px] max-sm:leading-7">{value}{unit && <small className="ml-1 text-sm font-medium text-muted-foreground">{unit}</small>}</span>}
    <span className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs leading-4 text-muted-foreground">
      {direction && <span className={cn('inline-flex items-center gap-0.5 font-semibold tabular-nums', tone)}><Arrow aria-hidden="true" className="size-3.5" />{change! > 0 ? '+' : change! < 0 ? '−' : '±'}{number(Math.abs(Math.round(change! * 10) / 10))}{changeUnit ? ` ${changeUnit}` : ''}</span>}
      {note && <span>{note}</span>}
    </span>
    {spark && spark.length > 1 && <Spark values={spark} />}
  </>;
  const className = 'relative grid min-w-0 content-start gap-1 rounded-md border border-border bg-card p-4 max-sm:p-3';
  return href && !restricted ? <Link href={href} className={cn(className, 'text-foreground transition-colors hover:bg-accent')}>{body}</Link> : <div className={className}>{body}</div>;
}
function Spark({ values }: { values: number[] }) {
  const width = 96, height = 28, max = Math.max(...values), min = Math.min(...values), range = max - min || 1;
  const points = values.map((value, index) => [4 + index * (width - 8) / (values.length - 1), height - 4 - (value - min) / range * (height - 8)]);
  const last = points[points.length - 1];
  return <svg aria-hidden="true" width={width} height={height} viewBox={`0 0 ${width} ${height}`} className="absolute right-3 top-3.5 max-sm:hidden">
    <polyline points={points.map(point => point.join(',')).join(' ')} fill="none" stroke="var(--muted-foreground)" strokeOpacity={0.55} strokeWidth={1.5} strokeLinejoin="round" strokeLinecap="round" />
    <circle cx={last[0]} cy={last[1]} r={4} fill={SERIES.blue} stroke="var(--card)" strokeWidth={2} />
  </svg>;
}
export function Tiles({ cols = 4, children }: { cols?: 3 | 4 | 5; children: ReactNode }) {
  return <div className={cn('grid gap-3 max-sm:gap-2 grid-cols-2', cols === 3 ? 'lg:grid-cols-3' : cols === 5 ? 'lg:grid-cols-3 xl:grid-cols-5' : 'lg:grid-cols-4')}>{children}</div>;
}
function Legend({ series }: { series: { name: string; color: string }[] }) {
  return <ul className="mb-3 flex flex-wrap gap-x-3.5 gap-y-1.5 text-xs leading-4 text-muted-foreground">{series.map(item => <li key={item.name} className="flex items-center gap-1.5">
    <span aria-hidden="true" className="size-2.5 shrink-0 rounded-[2px]" style={{ background: item.color }} />{item.name}</li>)}</ul>;
}
function Tip({ title, rows, hint, className }: { title: string; rows: { name: string; value: string; color?: string }[]; hint?: string; className?: string }) {
  return <div role="status" className={cn('pointer-events-none absolute z-10 min-w-[170px] rounded-sm border border-border bg-card px-2.5 py-2 text-xs leading-[18px] text-foreground shadow-md', className)}>
    <b className="mb-0.5 block whitespace-nowrap font-semibold">{title}</b>
    {rows.map(row => <div key={row.name} className="flex items-center gap-1.5 whitespace-nowrap">{row.color && <span aria-hidden="true" className="size-2.5 rounded-[2px]" style={{ background: row.color }} />}<span>{row.name}</span><span className="ml-auto pl-3.5 font-semibold tabular-nums">{row.value}</span></div>)}
    {hint && <p className="mt-1 max-w-[220px] whitespace-normal text-muted-foreground">{hint}</p>}
  </div>;
}

/** Columns on one baseline and one scale; stacked or side by side; negative values hang below zero (people leaving). */
export function Columns({ labels, series, stacked = false, format, height = 180, valueLabel = 'last', net = false, hints, every = 0, top: fixedTop }: { labels: string[]; series: Series[]; stacked?: boolean;
  format?: 'days' | 'money' | 'pct'; height?: number; valueLabel?: 'last' | 'all' | 'none'; net?: boolean; hints?: (string | null)[]; every?: number; top?: number }) {
  // Long labels (weeks) every other column past 8; a number over the last column only for one series or a stack.
  const step = every > 1 ? every : labels.length > 8 && labels.some(label => label.length > 3) ? 2 : 1, shown = series.length > 1 && !stacked && valueLabel === 'last' ? 'none' : valueLabel;
  const [hover, setHover] = useState(-1);
  const sum = (index: number, sign: 1 | -1) => series.reduce((total, s) => { const v = (s.values[index] ?? 0) * sign; return stacked ? total + (v > 0 ? v : 0) : Math.max(total, v > 0 ? v : 0); }, 0);
  const top = fixedTop ?? nice(Math.max(1, ...labels.map((_, index) => sum(index, 1)))), low = Math.max(0, ...labels.map((_, index) => sum(index, -1))), bottom = low ? nice(low) : 0;
  const span = top + bottom, y = (value: number) => (top - value) / span * height, px = (value: number) => Math.abs(value) / span * height;
  const ticks = bottom ? [top, 0, -bottom] : (top / 2) % 1 ? [top, 0] : [top, top / 2, 0];
  return <figure className="relative m-0">
    {series.length > 1 && <Legend series={series} />}
    <div className={cn('grid grid-cols-[44px_minmax(0,1fr)] gap-x-2 max-sm:grid-cols-[34px_minmax(0,1fr)]', shown !== 'none' && 'pt-5')} aria-hidden="true">
      <div className="relative" style={{ height }}>{ticks.map(tick => <span key={tick} className="absolute right-0 -translate-y-1/2 whitespace-nowrap text-[11px] leading-[14px] text-muted-foreground tabular-nums" style={{ top: y(tick) }}>{formatValue(tick, format === 'money' ? 'money' : undefined)}{format === 'days' && tick !== 0 ? 'd' : ''}</span>)}</div>
      <div className="relative flex" style={{ height }}>
        {ticks.map(tick => <i key={`g${tick}`} className={cn('absolute inset-x-0 h-0 border-t', tick === 0 ? 'border-muted-foreground/50' : 'border-border')} style={{ top: y(tick) }} />)}
        {labels.map((label, index) => {
          const up = sum(index, 1), down = sum(index, -1), total = series.reduce((t, s) => t + (s.values[index] ?? 0), 0);
          const showValue = (shown === 'all' || (shown === 'last' && index === labels.length - 1)) && series.some(s => s.values[index] !== null);
          return <div key={label + index} className={cn('relative min-w-0 flex-1', hover === index && 'bg-muted')} onMouseEnter={() => setHover(index)} onMouseLeave={() => setHover(-1)} onClick={() => setHover(hover === index ? -1 : index)}>
            {stacked ? <>
              {up > 0 && <div className="absolute left-1/2 flex w-[min(24px,62%)] -translate-x-1/2 flex-col-reverse gap-0.5 overflow-hidden rounded-t" style={{ top: y(up), height: px(up) }}>
                {series.filter(s => (s.values[index] ?? 0) > 0).map(s => <span key={s.name} className="block min-h-0.5" style={{ flex: `${s.values[index] ?? 0} 0 0`, background: s.color }} />)}</div>}
              {down > 0 && <div className="absolute left-1/2 flex w-[min(24px,62%)] -translate-x-1/2 flex-col gap-0.5 overflow-hidden rounded-b" style={{ top: y(0), height: px(down) }}>
                {series.filter(s => (s.values[index] ?? 0) < 0).map(s => <span key={s.name} className="block min-h-0.5" style={{ flex: `${-(s.values[index] ?? 0)} 0 0`, background: s.color }} />)}</div>}
            </> : <div className="absolute inset-x-0 top-0 flex items-end justify-center gap-0.5" style={{ height: y(0) }}>
              {series.map(s => <span key={s.name} className="block w-[min(16px,34%)] rounded-t" style={{ height: px(Math.max(0, s.values[index] ?? 0)), background: s.color }} />)}</div>}
            {showValue && <span className="absolute left-1/2 -translate-x-1/2 whitespace-nowrap text-xs font-semibold leading-4 tabular-nums" style={{ top: y(up) - 20 }}>{net ? `${total > 0 ? '+' : ''}${formatValue(total)}` : formatValue(up, format)}</span>}
            {hover === index && <Tip title={label} hint={hints?.[index] ?? undefined} className={cn('top-1.5', index >= labels.length / 2 ? 'right-[calc(50%+18px)]' : 'left-[calc(50%+18px)]')}
              rows={[...series.map(s => ({ name: s.name, value: formatValue(s.values[index], format), color: s.color })), ...(net ? [{ name: 'Net change', value: `${total > 0 ? '+' : ''}${formatValue(total)}` }] : stacked && series.length > 1 ? [{ name: 'Total', value: formatValue(up, format) }] : [])]} />}
          </div>;
        })}
      </div>
      <div className="col-start-2 flex">{labels.map((label, index) => <span key={label + index} className="min-w-0 flex-1 whitespace-nowrap pt-1.5 text-center text-[11px] leading-4 text-muted-foreground">{index % step ? '' : label}</span>)}</div>
    </div>
  </figure>;
}

export interface Bar { label: string; value: number; text?: string; note?: string; href?: string; hint?: string; parts?: number[]; reference?: number }
/** Horizontal bars with the value at the tip; parts stack inside one bar; a reference (what was claimed) is the lighter bar behind. */
export function Bars({ rows, series, format, labelWidth = 170, referenceName, plain = false }: { rows: Bar[]; series?: { name: string; color: string }[]; format?: 'days' | 'money' | 'pct'; labelWidth?: number; referenceName?: string; plain?: boolean }) {
  const [hover, setHover] = useState(-1);
  const max = Math.max(1, ...rows.map(row => Math.max(row.reference ?? 0, row.value)));
  return <figure className="m-0">
    {series && <Legend series={series} />}
    <ul className="m-0 grid list-none gap-2 p-0">{rows.map((row, index) => {
      const parts = row.parts && series ? row.parts.map((value, k) => ({ value, ...series[k] })).filter(part => part.value > 0) : [{ value: row.value, name: 'Count', color: SERIES.blue }];
      const valueText = row.text ?? formatValue(row.value, format);
      return <li key={row.label} className={cn('relative -mx-1.5 grid items-center gap-x-3 gap-y-0.5 rounded-sm px-1.5 py-[3px] max-sm:grid-cols-[minmax(0,1fr)_auto]', hover === index && 'bg-muted')}
        style={{ gridTemplateColumns: `var(--bars-label, ${labelWidth}px) minmax(0,1fr) minmax(64px,auto)` }} onMouseEnter={() => setHover(index)} onMouseLeave={() => setHover(-1)} onClick={() => setHover(hover === index ? -1 : index)}>
        <span className="truncate text-[13px] leading-[18px] max-sm:col-span-full">{row.label}</span>
        <span className="relative h-[18px]" aria-hidden="true">
          {row.reference ? <span className="absolute inset-y-0 left-0 rounded-r bg-muted ring-1 ring-inset ring-border" style={{ width: `${row.reference / max * 100}%` }} /> : null}
          <span className="absolute inset-y-[3px] left-0 flex gap-0.5 overflow-hidden rounded-r" style={{ width: `max(3px, ${row.value / max * 100}%)` }}>
            {parts.map((part, k) => <span key={k} className="block min-w-0.5" style={{ flex: `${part.value} 0 0`, background: part.color }} />)}</span>
        </span>
        <span className="grid justify-items-end text-right text-[13px] font-semibold leading-[18px] tabular-nums">
          {row.href && !plain ? <Link href={row.href} className="text-foreground underline underline-offset-2">{valueText}</Link> : <span>{valueText}</span>}
          {row.note && <span className="whitespace-nowrap text-xs font-normal leading-4 text-muted-foreground">{row.note}</span>}
        </span>
        {hover === index && <Tip title={row.label} hint={row.hint} className="left-[calc(var(--bars-label,170px)+18px)] top-[calc(100%+2px)] max-sm:left-auto max-sm:right-0"
          rows={[...(row.reference ? [{ name: referenceName ?? 'Total', value: formatValue(row.reference, format) }] : []), ...parts.map(part => ({ name: part.name, value: formatValue(part.value, format), color: part.color }))]} />}
      </li>;
    })}</ul>
    {referenceName && <p className="mt-2.5 flex items-center gap-1.5 text-xs leading-4 text-muted-foreground"><span aria-hidden="true" className="h-2 w-[18px] rounded-r bg-muted ring-1 ring-inset ring-border" />{referenceName} (the lighter bar behind)</p>}
  </figure>;
}

const STATUS = { success: { icon: CircleCheck, className: 'text-success' }, warning: { icon: Clock, className: 'text-warning' }, danger: { icon: CircleAlert, className: 'text-danger' } };
/** A whole split into status parts: status colours, always with an icon and a label. */
export function StatusSplit({ parts }: { parts: { label: string; value: number; tone: keyof typeof STATUS; href?: string }[] }) {
  const total = parts.reduce((sum, part) => sum + part.value, 0) || 1;
  return <figure className="m-0">
    <div role="img" aria-label={parts.map(part => `${part.label} ${part.value}`).join(', ')} className="flex h-3 gap-0.5 overflow-hidden rounded">
      {parts.filter(part => part.value > 0).map(part => <span key={part.label} className="block min-w-[3px]" style={{ flex: `${part.value} 0 0`, background: `var(--${part.tone})` }} />)}</div>
    <ul className="mt-3 grid list-none gap-1.5 p-0">{parts.map(part => { const Icon = STATUS[part.tone].icon; return <li key={part.label} className="grid grid-cols-[16px_minmax(0,1fr)_auto_52px] items-center gap-2 text-[13px] leading-5">
      <Icon aria-hidden="true" className={cn('size-4', STATUS[part.tone].className)} /><span>{part.label}</span>
      {part.href ? <Link href={part.href} className="font-semibold tabular-nums text-foreground underline underline-offset-2">{number(part.value)}</Link> : <b className="tabular-nums">{number(part.value)}</b>}
      <span className="text-right tabular-nums text-muted-foreground">{Math.round(part.value / total * 1000) / 10}%</span></li>; })}</ul>
  </figure>;
}

/** A CSV of counts only: the period and filters first, then the table. Formula-like cells are escaped. */
function csv(title: string, context: string[][], table: TableData) {
  // A plain signed number (−3, +5) stays a number; anything else starting like a formula is escaped.
  const quote = (value: string) => { const safe = /^[=+\-@\t\r]/.test(value) && !/^[+-]?\d+(\.\d+)?%?$/.test(value) ? `'${value}` : value; return /[",\n]/.test(safe) ? `"${safe.replace(/"/g, '""')}"` : safe; };
  // Numbers go in plain (1234, not 1,234), so a spreadsheet adds them up.
  const plain = (cell: Cell) => typeof cell === 'number' ? String(cell) : cell !== null && typeof cell === 'object' && /^[+-−]?[d,]+(.d+)?$/.test(cell.text) ? cell.text.replace(/,/g, '').replace('−', '-') : cellText(cell);
  const lines = [['Report', title], ...context, [], table.columns.map(column => column.label), ...table.rows.map(row => row.map(plain))];
  return lines.map(line => line.map(value => quote(String(value))).join(',')).join('\r\n');
}
function download(name: string, text: string) {
  const url = URL.createObjectURL(new Blob([text], { type: 'text/csv;charset=utf-8' }));
  const link = document.createElement('a'); link.href = url; link.download = `${name.replace(/[^\w ,.-]+/g, '').trim() || 'report'}.csv`; link.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

/** One chart in its card: Chart and Table, and a CSV of the same numbers. */
export function ChartCard({ title, description, chart, table, source, context, actions, className, toggle = true }: { title: string; description?: ReactNode; chart: ReactNode; table?: TableData; source?: ReactNode;
  context: string[][]; actions?: ReactNode; className?: string; toggle?: boolean }) {
  const [view, setView] = useState<'Chart' | 'Table'>('Chart');
  const columns: Column<{ id: string; cells: Cell[] }>[] = (table?.columns ?? []).map((column, index) => ({ key: String(index), label: column.label, align: column.align, primary: index === 0,
    cell: row => { const cell = row.cells[index]; return cell !== null && typeof cell === 'object' ? cell.href ? <Link href={cell.href} className="underline underline-offset-2">{cell.text}</Link> : cell.text : cellText(cell); } }));
  return <Card className={className}>
    <CardHeader title={title} description={description} actions={table ? <div className="flex items-center gap-1.5">
      {toggle && <div role="group" aria-label={`Show ${title} as`} className="inline-flex rounded-sm border border-border bg-muted p-0.5">{(['Chart', 'Table'] as const).map(option =>
        <button key={option} type="button" aria-pressed={view === option} onClick={() => setView(option)} className={cn('rounded-[4px] px-2.5 py-0.5 text-xs font-medium leading-5 text-muted-foreground', view === option && 'bg-card text-foreground shadow-sm')}>{option}</button>)}</div>}
      <button type="button" onClick={() => download(title, csv(title, context, table))} className="inline-flex h-7 items-center gap-1.5 rounded-sm px-2 text-xs font-medium hover:bg-accent" aria-label={`Download CSV of ${title}`}><Download aria-hidden="true" className="size-4" /><span className="max-sm:hidden">CSV</span></button>
    </div> : actions} />
    <CardBody>
      {view === 'Chart' || !table ? chart : <Table caption={title} dense columns={columns} rows={table.rows.map((cells, index) => ({ id: String(index), cells }))} rowKey={row => row.id} />}
      {source && <p className="mt-3 text-xs leading-4 text-muted-foreground">{source}</p>}
    </CardBody>
  </Card>;
}
/** A table that is its own chart (By MC, By team), with its CSV. */
export function TableCard({ title, description, table, context }: { title: string; description?: ReactNode; table: TableData; context: string[][] }) {
  return <ChartCard title={title} description={description} context={context} table={table} toggle={false}
    chart={<Table caption={title} dense columns={table.columns.map((column, index) => ({ key: String(index), label: column.label, align: column.align, primary: index === 0,
      cell: (row: { id: string; cells: Cell[] }) => { const cell = row.cells[index]; return cell !== null && typeof cell === 'object' ? cell.href ? <Link href={cell.href} className="underline underline-offset-2">{cell.text}</Link> : cell.text : cellText(cell); } }))}
      rows={table.rows.map((cells, index) => ({ id: String(index), cells }))} rowKey={row => row.id} />} />;
}
export function Rows({ rows }: { rows: { label: string; value: ReactNode; detail?: ReactNode; href?: string }[] }) {
  return <ul className="m-0 grid list-none p-0">{rows.map(row => <li key={row.label} className="flex justify-between gap-3 border-t border-border py-2.5 text-sm first:border-t-0">
    <span>{row.label}{row.detail && <small className="block text-xs leading-4 text-muted-foreground">{row.detail}</small>}</span>
    {row.href ? <Link href={row.href} className="font-semibold tabular-nums text-foreground underline underline-offset-2">{row.value}</Link> : <b className="tabular-nums">{row.value}</b>}
  </li>)}</ul>;
}
