'use client';
import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { Card, CardBody, CardHeader } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/status-badge';
import { LocalTime } from '@/components/ui/local-time';
import { useToast } from '@/components/ui/toast';
import { ApiError, errorMessage, mutate, readApi } from '@/lib/client-api';
import { dayLabel } from '@/lib/navigation';
import type { RemovalDetail, RemovalFollowUp } from './types';
import { followUpTitle } from './follow-up-words';

const today = () => new Date().toLocaleDateString('en-CA', { timeZone: 'America/New_York' });

function followUpText(followUp: RemovalFollowUp) {
  const to = followUp.forwardToName ?? 'the manager';
  if (followUp.returnedAt) return `The routing rule still sends mail for ${followUp.email} to ${to}. Admin console › Apps › Gmail › Routing: delete it now.`;
  if (followUp.handedOverAt) return `The manager’s records were handed over to ${to}: change the routing rule for ${followUp.email} to send to them, then delete it on its day.`;
  return `Admin console › Apps › Gmail › Routing: delete the rule sending mail for ${followUp.email} to ${to}.`;
}

/**
 * Section 71 part B (GoogleRemovalActionsScreen, GoogleFollowUpsPhoneScreen): follow-ups after a removal. Each has its own
 * date and never holds the removal open; IT or an administrator ticks it, with who and when, also on a finished removal.
 * An older API sends no follow-ups and the card doesn't show.
 */
export function RemovalFollowUps({ removalId, initial, readOnly, title }: { removalId: string; initial: RemovalFollowUp[] | undefined; readOnly: boolean; title?: string }) {
  const toast = useToast();
  const router = useRouter();
  const [followUps, setFollowUps] = useState(initial ?? []);
  const [busy, setBusy] = useState<string | null>(null);
  if (!followUps.length) return null;
  async function done(followUp: RemovalFollowUp) {
    setBusy(followUp.id);
    try {
      setFollowUps(await mutate<RemovalFollowUp[]>(`it/removals/${removalId}/follow-ups/${followUp.id}/done`, 'POST', { version: followUp.version }));
      toast({ title: 'Marked as done' });
      // The sidebar's IT count and Needs you include due follow-ups.
      router.refresh();
    } catch (error) {
      // Someone else ticked it or it changed: show what is saved now.
      const saved = error instanceof ApiError && error.kind === 'conflict' ? await readApi<RemovalDetail>(`it/removals/${removalId}`).then(detail => detail.followUps ?? null, () => null) : null;
      if (saved) setFollowUps(saved);
      const now = saved?.find(item => item.id === followUp.id);
      if (now?.doneAt) toast({ title: `Already marked as done by ${now.doneByName ?? 'someone'}` });
      else toast({ tone: 'danger', title: 'Not marked as done', description: errorMessage(error, 'Unable to save.') });
    } finally { setBusy(null); }
  }
  return <Card>
    <CardHeader title={title ?? (followUps.length === 1 ? 'Follow-up after the removal' : 'Follow-ups after the removal')} description="Doesn’t hold the removal open: IT or an administrator ticks it when it’s done."/>
    <CardBody>
      <ul className="divide-y divide-border">{followUps.map(followUp => {
        // The API's due (its US Eastern day), so the server's page and the browser agree; an answer without it is worked out here.
        const open = !followUp.doneAt && !followUp.cancelledAt, due = open && (followUp.due ?? followUp.dueOn <= today());
        return <li key={followUp.id} className="grid gap-2 py-3 first:pt-0 last:pb-0">
          <div className="flex items-start justify-between gap-3"><p className="text-sm font-medium">{followUpTitle(followUp)}</p>
            {followUp.doneAt ? <Badge label="Done" tone="success"/> : followUp.cancelledAt ? <Badge label="Cancelled" tone="neutral"/> : due ? <Badge label="Due now" tone="warning"/> : <Badge label={`Due ${dayLabel(followUp.dueOn)}`} tone="neutral"/>}</div>
          {open ? <p className="text-[13px] leading-5 text-muted-foreground">{followUpText(followUp)}{!due && ` Shown in Needs you from ${dayLabel(followUp.dueOn)}.`}</p>
            : followUp.doneAt && <p className="text-[13px] leading-5 text-muted-foreground">Done by {followUp.doneByName ?? 'someone'} <LocalTime iso={followUp.doneAt}/>.</p>}
          {open && !readOnly && <div><Button size="sm" variant="outline" className="w-full sm:w-auto" disabled={!!busy} onClick={() => void done(followUp)}>{busy === followUp.id ? 'Saving…' : 'Mark as done'}<span className="sr-only">: {followUpTitle(followUp)}</span></Button></div>}
        </li>;
      })}</ul>
    </CardBody>
  </Card>;
}
