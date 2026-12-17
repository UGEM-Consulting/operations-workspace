'use client';
import { useState, useSyncExternalStore } from 'react';
import { z } from 'zod';
import Link from 'next/link';
import { ChevronDown, RotateCcw } from 'lucide-react';
import { Notice } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Card, CardHeader } from '@/components/ui/card';
import { CoDriverIcon } from '@/components/ui/co-driver-icon';
import { Disclosure } from '@/components/ui/disclosure';
import { LocalTime } from '@/components/ui/local-time';
import { Badge } from '@/components/ui/status-badge';
import { errorMessage, mutate } from '@/lib/client-api';

export interface PlanRow { key: string; title: string; href: string }
/** The plan as the API gives it and as the tab keeps it; a copy in any other shape is dropped. */
const planSchema = z.object({ plan: z.array(z.object({ key: z.string(), reason: z.string() })), sent: z.string(), writtenAt: z.string(), cost: z.number() });
type Plan = z.infer<typeof planSchema>;
/**
 * Today's plan stays in this browser tab only (nothing of it is stored on the server), for this person, until the Eastern day
 * changes or they sign out: its key starts with co-driver:, which sign-out and sign-in clear (forgetCoDriver).
 */
const store = (userId: string) => `co-driver:morning-plan:${userId}`;
const today = () => new Intl.DateTimeFormat('en-CA', { timeZone: 'America/New_York' }).format(new Date());

/**
 * Section 68 part 1 (AiMorningPlanScreen), built as section 76 slice 5: on the IT and admin home, Write my plan asks Claude to order
 * Needs you's rows. Claude gets each row as its kind, Person 1, 2… and dates, never a name; it answers with the row numbers and a
 * reason each, and this card builds the plan from the real rows, with the names put back by the workspace. A row it didn't get (past
 * the 40th, two-step verification) shows after the plan in Needs you's order. Needs you below stays as it is.
 */
export function MorningPlan({ rows, userId, admin = false }: { rows: PlanRow[]; userId: string; admin?: boolean }) {
  // Mounted only in the browser, so today's plan kept in this tab is read before the first render.
  const browser = useSyncExternalStore(subscribeNothing, () => true, () => false);
  return browser ? <PlanCard rows={rows} userId={userId} admin={admin} /> : null;
}
const subscribeNothing = () => () => undefined;
function keptPlan(userId: string): Plan | null {
  try {
    const kept = z.object({ day: z.string(), plan: planSchema }).safeParse(JSON.parse(sessionStorage.getItem(store(userId)) ?? 'null'));
    return kept.success && kept.data.day === today() ? kept.data.plan : null;
  } catch { return null; }
}
function PlanCard({ rows, userId, admin }: { rows: PlanRow[]; userId: string; admin: boolean }) {
  const [plan, setPlan] = useState<Plan | null>(() => keptPlan(userId)), [pending, setPending] = useState(false), [error, setError] = useState('');
  async function write() {
    setPending(true); setError('');
    try {
      const answer = planSchema.safeParse(await mutate<unknown>('it/morning-plan', 'POST', {}));
      if (!answer.success) { setError('The plan came back in a shape this page can’t read. Needs you is already in order.'); return; }
      setPlan(answer.data);
      try { sessionStorage.setItem(store(userId), JSON.stringify({ day: today(), plan: answer.data })); } catch { /* the plan still shows */ }
    } catch (failure) { setError(errorMessage(failure, 'Claude couldn’t write the plan. Needs you is already in order.')); }
    finally { setPending(false); }
  }
  // Rows that left Needs you since the plan was written drop out; rows that came after it show after the plan.
  const byKey = new Map(rows.map(row => [row.key, row]));
  const planned = plan?.plan.flatMap(item => { const row = byKey.get(item.key); return row ? [{ ...row, reason: item.reason }] : []; }) ?? [];
  const inPlan = new Set(planned.map(row => row.key)), rest = plan ? rows.filter(row => !inPlan.has(row.key)) : [];
  // Two-step verification is never sent (who must use it is worked out on the page), so it alone gives nothing to plan.
  const plannable = rows.some(row => row.key !== 'mfa');
  return <Card>
    <CardHeader title="Your plan for today" description={plan ? undefined : 'Claude orders Needs you for one person doing IT, with a short reason for each. Names stay here: Claude gets Person 1, Person 2…'}
      actions={plan ? <Badge tone="info" label="Drafted by Claude · check before using" /> : undefined} />
    <div className="space-y-3 px-4 pb-4 pt-3 sm:px-5 sm:pb-5">
      {plan && <PlanList rows={planned.slice(0, PLAN_CAP)} />}
      {plan && planned.length === 0 && <p className="text-sm text-muted-foreground">Everything in the plan is done or gone from Needs you.</p>}
      {/* Past the first 8, the rest of the plan (and anything not in it) folds behind Show N more, as Needs you does (staging test of slice 5). */}
      {planned.length > PLAN_CAP ? <details className="group">
        <summary className="flex min-h-11 cursor-pointer list-none items-center gap-1.5 text-sm font-medium text-primary hover:underline [&::-webkit-details-marker]:hidden">
          <ChevronDown aria-hidden="true" className="size-4 transition-transform group-open:rotate-180" />
          <span className="group-open:hidden">Show {planned.length - PLAN_CAP} more</span><span className="hidden group-open:inline">Show fewer</span></summary>
        <div className="space-y-3 pt-1"><PlanList rows={planned.slice(PLAN_CAP)} start={PLAN_CAP + 1} /><NotInPlan rows={rest} /></div>
      </details> : <NotInPlan rows={rest} />}
      <Notice message={error} error />
      <div className="flex flex-wrap items-center justify-between gap-2">
        {plan ? <p className="text-xs leading-5 text-muted-foreground">Written at <LocalTime iso={plan.writtenAt} format="time" /> from Needs you · names added back here, never sent{admin ? ` · $${plan.cost.toFixed(3)}` : ''}</p>
          : <span />}
        <Button type="button" size="sm" variant={plan ? 'ghost' : 'outline'} disabled={pending || !plannable} onClick={() => void write()}>
          {plan ? <RotateCcw aria-hidden="true" /> : <CoDriverIcon />}{pending ? 'Writing…' : plan ? 'Write again' : 'Write my plan'}</Button>
      </div>
      {plan && <Disclosure title="What Claude read"><pre className="whitespace-pre-wrap break-words rounded-md bg-muted p-3 font-mono text-sm leading-6">{plan.sent}</pre></Disclosure>}
    </div>
  </Card>;
}
/** The plan shows this many rows before Show N more, as the Needs you card does. */
const PLAN_CAP = 8;
function PlanList({ rows, start = 1 }: { rows: (PlanRow & { reason: string })[]; start?: number }) {
  return <ol start={start} className="list-decimal space-y-2 pl-5 text-sm leading-6">
    {rows.map(row => <li key={row.key}><Link href={row.href} className="font-medium text-primary hover:underline">{row.title}</Link><span className="text-muted-foreground"> · {row.reason}</span></li>)}
  </ol>;
}
function NotInPlan({ rows }: { rows: PlanRow[] }) {
  if (!rows.length) return null;
  return <div className="space-y-1"><p className="text-sm font-medium">Not in the plan</p>
    <ul className="list-disc space-y-1 pl-5 text-sm leading-6">{rows.map(row => <li key={row.key}><Link href={row.href} className="text-primary hover:underline">{row.title}</Link></li>)}</ul></div>;
}
