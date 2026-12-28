'use client';
import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { Button } from '@/components/ui/button';
import { Card, CardBody, CardHeader } from '@/components/ui/card';
import { Disclosure } from '@/components/ui/disclosure';
import { Notice } from '@/components/ui/alert';
import { LocalTime } from '@/components/ui/local-time';
import { Badge } from '@/components/ui/status-badge';
import { useToast } from '@/components/ui/toast';
import { errorMessage, mutate } from '@/lib/client-api';
import type { HelpPossible } from '@/lib/api-schemas';
import { HELP_KIND } from './help-actions';

type Item = HelpPossible['possible'][number];
const SURE: Record<string, string> = { HIGH: 'sure', MEDIUM: 'fairly sure', LOW: 'not sure' };
// Why the words decided: a cap or the limit (raising the month's limit helps only for LIMIT), Claude not connected, or a failure.
const FALLBACK: Record<string, string> = { LIMIT: 'Claude’s month limit reached', CAP: 'the hourly cap for this person or group', NO_CLAUDE: 'Claude isn’t connected', LOST: 'Claude’s answer didn’t come' };
/** What Claude said, in a line: what it's about and how sure; or that section 69's words decided. */
function claudeLine(item: Item) {
  if (item.decidedBy === 'RULES') return { label: `Words decided (${FALLBACK[item.aiFallback ?? ''] ?? 'Claude couldn’t answer'})`, tone: 'neutral' as const };
  const about = item.aiSummary ?? (item.aiKind ? HELP_KIND[item.aiKind] : null) ?? 'a problem for IT';
  return { label: `Claude: ${about}${item.aiSure ? ` · ${SURE[item.aiSure] ?? item.aiSure}` : ''}`, tone: item.aiVerdict === 'UNSURE' ? 'warning' as const : 'info' as const };
}

/**
 * Section 74: group messages with a problem word that Claude (or section 69's words) took for a problem for IT. Nobody was
 * told anything. IT creates a request, adds it to their open one, or marks it not IT's; the GM reads them only.
 */
export function PossibleRequests({ data }: { data: HelpPossible }) {
  if (!data.possible.length) return null;
  return <Card>
    <CardHeader title={`Possible requests (${data.total ?? data.possible.length})`} description="Group messages with a problem word that look like problems for IT. Nobody was told anything. Create a request, add it to their open one, or mark it not IT’s." />
    <CardBody>{(data.total ?? 0) > data.possible.length && <p className="mb-3 text-[13px] text-muted-foreground">Showing {data.possible.length} of {data.total}, urgent and oldest first. Decide these to see the rest.</p>}<ul className="grid grid-cols-1 gap-3">{data.possible.map(item => <li key={item.id}><PossibleCard item={item} canWrite={data.canWrite} /></li>)}</ul>
      <p className="mt-3 text-[13px] text-muted-foreground">An ordinary one nobody acts on is forgotten after 3 business days. An urgent one stays until IT decides.</p></CardBody>
  </Card>;
}
function PossibleCard({ item, canWrite }: { item: Item; canWrite: boolean }) {
  const router = useRouter(), toast = useToast();
  const [busy, setBusy] = useState(''), [error, setError] = useState('');
  const claude = claudeLine(item);
  async function act(path: 'create' | 'add' | 'not-it') {
    setBusy(path); setError('');
    try {
      const result = await mutate<{ id?: string; number?: string }>(`it/help-possible/${item.id}/${path}`, 'POST', { version: item.version });
      toast({ title: path === 'not-it' ? 'Marked not IT’s' : path === 'add' ? `Added to ${result.number}` : `${result.number} created` });
      if (path === 'create' && result.id) router.push(`/it/tasks/help/${result.id}`, { scroll: false }); else router.refresh();
    } catch (failure) { setError(errorMessage(failure)); }
    finally { setBusy(''); }
  }
  return <div className="space-y-2 rounded-md border border-border p-3 wrap-anywhere sm:px-4">
    <div className="flex flex-wrap items-start justify-between gap-2">
      <p className="text-sm"><span className="font-semibold">{item.name}</span>{item.role && <span className="text-muted-foreground"> · {item.role}</span>}</p>
      <p className="text-[13px] text-muted-foreground">{item.group ?? 'A group'} · <LocalTime iso={item.messageAt} /></p>
    </div>
    <blockquote className="whitespace-pre-wrap break-words rounded-r-sm border-l-[3px] border-border bg-muted px-3 py-1.5 text-sm">{item.text}</blockquote>
    <div className="flex flex-wrap items-center gap-1.5">
      <Badge label={`Found by: ${item.foundWord}`} tone="neutral" />
      <Badge label={claude.label} tone={claude.tone} />
      {item.urgent && <Badge label="Urgent" tone="danger" />}
      {item.overdue && <Badge label="Overdue" tone="danger" />}
      <Badge label="Possible" tone="warning" />
    </div>
    {canWrite && <div className="flex flex-wrap gap-2">
      <Button size="sm" disabled={!!busy} onClick={() => void act('create')}>{busy === 'create' ? 'Creating…' : 'Create request'}</Button>
      <Button size="sm" variant="outline" disabled={!!busy} onClick={() => void act('not-it')}>Not IT’s</Button>
      {item.addTo && <Button size="sm" variant="ghost" disabled={!!busy} onClick={() => void act('add')}>Add to {item.addTo.number}</Button>}
    </div>}
    {item.aiSentText && <Disclosure title="What Claude read"><pre className="mt-1 whitespace-pre-wrap break-words rounded-sm bg-muted p-2 text-[13px]">{item.aiSentText}</pre></Disclosure>}
    <Notice message={error} error />
  </div>;
}
