import type { ReactNode } from 'react';
import Link from 'next/link';
import { TriangleAlert } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Card, CardHeader } from '@/components/ui/card';
import { outsideHref, outsideWords, serviceOf, showOutside, type Outside, type outsideCard } from './outside-words';

/** Section 99, slice 5: what Google or RingCentral has and nobody in the workspace does. emergency: RingCentral isn't theirs to see, so it isn't named. */
export function OutsideCard({ card, emergency }: { card: ReturnType<typeof outsideCard>; emergency: boolean }) {
  return <Card><CardHeader title={`Not in the workspace (${card.count})`} description={`Google${emergency ? '' : ' or RingCentral'} has these accounts, but nobody in the workspace does. Some are fine, such as a shared mailbox. Check any you don’t know.`} />
    <div className="space-y-3 px-5 pb-5 pt-3">{card.former.map(line => <p key={line} className="flex items-start gap-1.5 text-sm font-medium"><TriangleAlert aria-hidden="true" className="mt-0.5 size-4 shrink-0 text-warning" /><span className="min-w-0 [overflow-wrap:anywhere]">{line}</span></p>)}
      <div className="flex flex-wrap gap-2 max-sm:flex-col">{card.buttons.map(item => <Button key={item.href} asChild size="sm" variant="outline" className="max-sm:min-h-10"><Link href={item.href} aria-label={`${item.label}: not in the workspace`}>{item.label}</Link></Button>)}</div></div></Card>;
}

/** A list with no row: the accounts outside the workspace that the search found, or that nothing matches, with the way back. */
export function NothingFound({ found, text, onClearSearch, onAllCompanies }: { found: Outside[]; text: string; onClearSearch?: () => void; onAllCompanies?: () => void }): ReactNode {
  if (found.length) return <ul aria-label="Not in the workspace">{found.slice(0, 5).map(one => { const { title, text } = outsideWords(one); return <li key={`${one.service}:${one.account}:${one.value}`} className="space-y-3 border-t border-border px-5 py-6 text-sm first:border-t-0"><div className="space-y-1"><p className="font-semibold [overflow-wrap:anywhere]">{title}</p><p className="[overflow-wrap:anywhere]">{text}</p></div>
      <Button asChild size="sm" variant="outline" className="max-sm:min-h-10"><Link href={outsideHref(one.service, one.account, one.known)} aria-label={`See in ${serviceOf(one)}: ${showOutside(one)}`}>See in {serviceOf(one)}</Link></Button></li>; })}
      {found.length > 5 && <li className="border-t border-border px-5 py-3 text-sm text-muted-foreground">And {found.length - 5} more. Type more of the email or number.</li>}</ul>;
  if (!onClearSearch && !onAllCompanies) return <p className="px-5 py-6 text-sm text-muted-foreground">{text}</p>;
  return <div className="space-y-3 px-5 py-6"><p className="text-sm [overflow-wrap:anywhere]">{text}</p><div className="flex flex-wrap gap-2">
    {onClearSearch && <Button size="sm" variant="outline" className="max-sm:min-h-10" onClick={onClearSearch}>Clear search</Button>}
    {onAllCompanies && <Button size="sm" variant="outline" className="max-sm:min-h-10" onClick={onAllCompanies}>Show all companies</Button>}</div></div>;
}
