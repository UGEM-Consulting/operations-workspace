import Link from 'next/link';
import { X } from 'lucide-react';

export { inDayRange, listHref, rangeLabel, readRange } from './ranges';

/** One chip: "Created: Oct 1 – Dec 31, 2026 ×", the × a link to the list without it. */
export function FilterChip({ label, value, removeHref }: { label: string; value: string; removeHref: string }) {
  return <span className="inline-flex h-7 items-center gap-1 rounded-full border border-border bg-muted pl-2.5 pr-1 text-[13px]">
    {label}: <strong className="font-semibold">{value}</strong>
    <Link href={removeHref} aria-label={`Remove ${label} filter`} className="inline-grid size-5.5 place-items-center rounded-full text-muted-foreground hover:bg-accent hover:text-foreground"><X aria-hidden="true" className="size-3.5" /></Link>
  </span>;
}
/** The row of chips under a list's tabs, or nothing. */
export function FilterChips({ chips }: { chips: { label: string; value: string; removeHref: string }[] }) {
  if (!chips.length) return null;
  return <div role="group" aria-label="Filters from Reports" className="flex flex-wrap items-center gap-2 px-4 pb-3 sm:px-5">{chips.map(chip => <FilterChip key={chip.label} {...chip} />)}</div>;
}
