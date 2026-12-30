import Link from 'next/link';
import { ArrowUpRight } from 'lucide-react';
import type { ReactNode } from 'react';
import { Loading, Skeleton } from '@/components/ui/feedback';

/** Page title block. `badge` sits beside the title; `meta` is a row of short facts (reference, dates) for record pages.
 *  The action stays at the top right, level with the title, while the text keeps at least 320px (Design System section 77). */
export function PageHeader({ eyebrow, title, description, action, badge, meta, headingRef }: { eyebrow?: string; /** Makes the title a focus target, for after an action whose button is gone. */ headingRef?: React.Ref<HTMLHeadingElement>; title: string; description?: ReactNode; action?: ReactNode; badge?: ReactNode; meta?: ReactNode[] }) {
  return <div className="flex flex-wrap items-start justify-between gap-5"><div className="min-w-0 flex-1 basis-80">{eyebrow && <p className="text-xs font-medium text-muted-foreground">{eyebrow}</p>}
    <div className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1"><h1 ref={headingRef} tabIndex={headingRef ? -1 : undefined} className="scroll-mt-20 font-sans outline-none text-[22px] font-semibold leading-[30px] tracking-[-0.01em]">{title}</h1>{badge}</div>
    {description && <p className="mt-1 max-w-2xl text-sm leading-6 text-muted-foreground">{description}</p>}
    {meta && <ul className="mt-1.5 flex flex-wrap gap-x-4 gap-y-1 text-[13px] leading-5 text-muted-foreground">{meta.map((item, index) => <li key={index} className="min-w-0 [overflow-wrap:anywhere]">{item}</li>)}</ul>}
  </div>{action}</div>;
}
const statDots = { neutral: 'bg-muted-foreground', info: 'bg-info', success: 'bg-success', warning: 'bg-warning', danger: 'bg-danger' };
/** A count that links to the filtered list it counts. The dot matches the tone of that list's status badge. */
// `current` marks the card whose filter the list below shows.
export function StatCard({ label, value, detail, href, tone, current }: { label: string; value: number; detail: React.ReactNode; href: string; tone?: keyof typeof statDots; current?: boolean }) {
  return <Link href={href} aria-current={current ? 'true' : undefined} className={`group rounded-lg border bg-card p-5 shadow-xs transition-colors hover:border-border-strong${current ? ' border-primary ring-1 ring-primary' : ''}`}><p className="flex items-center gap-2 text-xs font-medium text-muted-foreground">{tone && <span aria-hidden="true" className={`size-1.5 rounded-full ${statDots[tone]}`} />}{label}</p><div className="mt-4 flex items-end justify-between gap-3"><span className="text-[28px] font-semibold leading-9 tracking-tight tabular-nums">{value}</span><ArrowUpRight aria-hidden="true" className="size-4 text-primary" /></div><p className="mt-3 text-xs text-muted-foreground">{detail}</p></Link>;
}
/** A StatCard that opens nothing: a figure with what it means. */
export function StatTile({ label, value, detail, tone }: { label: string; value: React.ReactNode; detail?: React.ReactNode; tone?: keyof typeof statDots }) {
  return <div className="rounded-lg border bg-card p-5 shadow-xs"><p className="flex items-center gap-2 text-xs font-medium text-muted-foreground">{tone && <span aria-hidden="true" className={`size-1.5 rounded-full ${statDots[tone]}`} />}{label}</p>
    <p className="mt-4 text-[28px] font-semibold leading-9 tracking-tight tabular-nums">{value}</p>{detail && <p className="mt-3 text-xs text-muted-foreground">{detail}</p>}</div>;
}
/** Page header, a row of cards and a table-shaped block: the layout most workspace pages load into. */
export function PageLoading({ label, header = true }: { label: string; header?: boolean }) {
  return <Loading label={label} className="space-y-6">
    {header && <div className="space-y-2"><Skeleton className="h-3 w-24" /><Skeleton className="h-7 w-64 max-w-full" /><Skeleton className="h-4 w-96 max-w-full" /></div>}
    <div className="grid grid-cols-2 gap-3 sm:gap-4 xl:grid-cols-4">{[0, 1, 2, 3].map(index => <Skeleton key={index} className="h-[124px] rounded-lg" />)}</div>
    <div className="space-y-3 rounded-lg border bg-card p-5 shadow-xs">{[0, 1, 2, 3, 4].map(index => <div key={index} className="flex items-center gap-3"><Skeleton className="size-8 rounded-full" /><Skeleton lines={2} className="flex-1" /><Skeleton className="h-5 w-20 rounded-full" /></div>)}</div>
  </Loading>;
}
