import { ChevronDown } from 'lucide-react';
import type { ReactNode } from 'react';

/** The rest of a long list behind one line at the bottom of its card: opens and folds in place, and works without scripts. */
export function ShowMore({ more, fewer = 'Show fewer', children }: { more: string; fewer?: string; children: ReactNode }) {
  return <details className="group border-t border-border">
    <summary className="flex min-h-11 cursor-pointer list-none items-center gap-1.5 px-4 text-sm font-medium text-primary hover:underline sm:px-5 [&::-webkit-details-marker]:hidden">
      <ChevronDown aria-hidden="true" className="size-4 shrink-0 transition-transform group-open:rotate-180" />
      <span className="group-open:hidden">{more}</span><span className="hidden group-open:inline">{fewer}</span></summary>
    {children}
  </details>;
}
