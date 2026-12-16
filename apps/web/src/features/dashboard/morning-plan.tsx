'use client';
import { useState, useSyncExternalStore } from 'react';
import Link from 'next/link';
import { RotateCcw } from 'lucide-react';
import { Notice } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Card, CardHeader } from '@/components/ui/card';
import { CoDriverIcon } from '@/components/ui/co-driver-icon';
import { Disclosure } from '@/components/ui/disclosure';
import { LocalTime } from '@/components/ui/local-time';
import { Badge } from '@/components/ui/status-badge';
import { errorMessage, mutate } from '@/lib/client-api';

export interface PlanRow { key: string; title: string; href: string }
interface Plan { plan: { key: string; reason: string }[]; sent: string; writtenAt: string; cost: number }
/** Today's plan stays in this browser tab only (nothing of it is stored on the server), until the Eastern day changes. */
const STORE = 'workspace:morning-plan';
const today = () => new Intl.DateTimeFormat('en-CA', { timeZone: 'America/New_York' }).format(new Date());

/**
 * Section 68 part 1 (AiMorningPlanScreen), built as section 76 slice 5: on the IT and admin home, Write my plan asks Claude to order
 * Needs you's rows. Claude gets each row as its kind, Person 1, 2… and dates, never a name; it answers with the row numbers and a
 * reason each, and this card builds the plan from the real rows, with the names put back by the workspace. A row it didn't get (past
 * the 40th, two-step verification) shows after the plan in Needs you's order. Needs you below stays as it is.
 */
export function MorningPlan({ rows }: { rows: PlanRow[] }) {
  // Mounted only in the browser, so today's plan kept in this tab is read before the first render.
  const browser = useSyncExternalStore(subscribeNothing, () => true, () => false);
  return browser ? <PlanCard rows={rows} /> : null;
}
const subscribeNothing = () => () => undefined;
function keptPlan(): Plan | null {
  try {
    const kept = JSON.parse(sessionStorage.getItem(STORE) ?? 'null') as { day: string; plan: Plan } | null;
    return kept?.day === today() ? kept.plan : null;
  } catch { return null; }
}
function PlanCard({ rows }: { rows: PlanRow[] }) {
  const [plan, setPlan] = useState<Plan | null>(keptPlan), [pending, setPending] = useState(false), [error, setError] = useState('');
  async function write() {
    setPending(true); setError('');
    try {
      const answer = await mutate<Plan>('it/morning-plan', 'POST', {});
      setPlan(answer);
      try { sessionStorage.setItem(STORE, JSON.stringify({ day: today(), plan: answer })); } catch { /* the plan still shows */ }
    } catch (failure) { setError(errorMessage(failure, 'Claude couldn’t write the plan. Needs you is already in order.')); }
    finally { setPending(false); }
  }
  // Rows that left Needs you since the plan was written drop out; rows that came after it show after the plan.
  const byKey = new Map(rows.map(row => [row.key, row]));
  const planned = plan?.plan.flatMap(item => { const row = byKey.get(item.key); return row ? [{ ...row, reason: item.reason }] : []; }) ?? [];
  const inPlan = new Set(planned.map(row => row.key)), rest = plan ? rows.filter(row => !inPlan.has(row.key)) : [];
  return <Card>
    <CardHeader title="Your plan for today" description={plan ? undefined : 'Claude orders Needs you for one person doing IT, with a short reason for each. Names stay here: Claude gets Person 1, Person 2…'}
      actions={plan ? <Badge tone="info" label="Drafted by Claude · check before using" /> : undefined} />
    <div className="space-y-3 px-4 pb-4 sm:px-5 sm:pb-5">
      {plan && <ol className="list-decimal space-y-2 pl-5 text-sm leading-6">
        {planned.map(row => <li key={row.key}><Link href={row.href} className="font-medium text-primary hover:underline">{row.title}</Link><span className="text-muted-foreground"> · {row.reason}</span></li>)}
      </ol>}
      {plan && planned.length === 0 && <p className="text-sm text-muted-foreground">Everything in the plan is done or gone from Needs you.</p>}
      {rest.length > 0 && <div className="space-y-1"><p className="text-sm font-medium">Not in the plan</p>
        <ul className="list-disc space-y-1 pl-5 text-sm leading-6">{rest.map(row => <li key={row.key}><Link href={row.href} className="text-primary hover:underline">{row.title}</Link></li>)}</ul></div>}
      <Notice message={error} error />
      <div className="flex flex-wrap items-center justify-between gap-2">
        {plan ? <p className="text-xs leading-5 text-muted-foreground">Written at <LocalTime iso={plan.writtenAt} format="time" /> from Needs you · names added back here, never sent · about ${plan.cost.toFixed(2)}</p>
          : <span />}
        <Button type="button" size="sm" variant={plan ? 'ghost' : 'outline'} disabled={pending || !rows.length} onClick={() => void write()}>
          {plan ? <RotateCcw aria-hidden="true" /> : <CoDriverIcon />}{pending ? 'Writing…' : plan ? 'Write again' : 'Write my plan'}</Button>
      </div>
      {plan && <Disclosure title="What Claude read"><pre className="whitespace-pre-wrap break-words rounded-md bg-muted p-3 font-mono text-sm leading-6">{plan.sent}</pre></Disclosure>}
    </div>
  </Card>;
}
