'use client';
import { useRouter } from 'next/navigation';
import { useEffect, useRef, useState, useTransition } from 'react';
import { Plus } from 'lucide-react';
import { PageCrumb } from '@/components/shell-context';
import { Button } from '@/components/ui/button';
import { Card, CardBody, CardHeader } from '@/components/ui/card';
import { DescriptionList, type Description } from '@/components/ui/description-list';
import { Textarea } from '@/components/ui/field';
import { LocalTime } from '@/components/ui/local-time';
import { Badge } from '@/components/ui/status-badge';
import { Stepper } from '@/components/ui/stepper';
import { Timeline } from '@/components/ui/timeline';
import { useToast } from '@/components/ui/toast';
import { PageHeader } from '@/components/workspace-ui';
import { mutate } from '@/lib/client-api';
import { AskDialog } from './parts';
import { deliveredWords, dueWords, eventTitle, headingOf, metaOf, problemWords, readerDetail, statusOf, stepOf, STEPS, truckWords, type ReaderDetail, type ReaderRow } from './types';

/** Who has the load now, or how many were asked: never who was only asked. */
function DriverCard({ row }: { row: ReaderRow }) {
  if (['NEW', 'NOT_NEEDED'].includes(row.status)) return null;
  const carrier = row.givenKind === 'CARRIER', has = row.givenTo || row.givenKind || row.firstDrives, name = row.firstDrives ? row.driverName ?? 'The first driver' : row.givenTo ?? (carrier ? 'A carrier' : 'A former driver');
  const truck = row.firstDrives ? row.truckNumber : row.givenTruck, ended = deliveredWords(row), expected = dueWords(row.expectedAt);
  const items: Description[] = has ? [{ label: carrier ? 'Carrier' : 'Driver', value: [name, truck && `Truck ${truck}`].filter(Boolean).join(' · ') }] : [{ label: 'Driver', value: null, emptyLabel: ended ? 'Nobody had the load at the end' : 'Not found yet' }];
  if (!has && !ended && row.asked) items.push({ label: 'Asked', value: `${row.asked} ${row.asked === 1 ? 'driver' : 'drivers'}` });
  if (ended) items.push(row.deliveredAt ? { label: row.late ? 'Delivered late' : 'Delivered', value: `${dueWords(row.deliveredAt)}, receiver’s time` } : { label: 'Result', value: 'Not delivered' });
  else if (has) items.push({ label: 'Expected', value: expected && `${expected}, receiver’s time`, emptyLabel: 'Not given' });
  return <Card className="xl:order-last"><CardHeader title={carrier ? 'Carrier' : row.firstDrives ? ended ? 'First driver drove again' : 'First driver is driving again' : 'Recovery driver'} /><CardBody><DescriptionList layout="rows" items={items} /></CardBody></Card>;
}

/** One load recovery as Dispatch, a team lead or Safety reads it (LrReaderCaseScreen). The API sends only what they may see; they can add a note. With `viewOnly` (the View only mark, section 102 slice 2) there is no note to read or add. */
export function LoadRecoveryReaderPage({ data, viewOnly }: { data: ReaderDetail; viewOnly?: React.ReactNode }) {
  const router = useRouter(), toast = useToast(), title = useRef<HTMLHeadingElement>(null), { recovery } = data, [label, tone] = statusOf(recovery.status);
  const [adding, setAdding] = useState(false), [added, setAdded] = useState(0), [, startRefresh] = useTransition();
  useEffect(() => { if (added) title.current?.focus(); }, [added]);
  const reload = () => { setAdding(false); startRefresh(() => router.refresh()); };
  const again = recovery.firstStopProblem ? problemWords({ problem: recovery.firstStopProblem, problemReason: recovery.firstStopReason ?? null }) : null, notNeeded = data.events.find(event => event.kind === 'NOT_NEEDED');
  const rows: Description[] = [
    { label: 'Load number', value: recovery.loadNumber, emptyLabel: 'Not given' },
    { label: again ? 'Problem now' : 'Problem', value: again ?? problemWords(recovery) },
    ...(again ? [{ label: 'On the first stop', value: problemWords(recovery) }] : []),
    ...(viewOnly ? [] : [{ label: again ? 'Note on the first stop' : 'Note', value: recovery.note && <span className="whitespace-pre-wrap">{recovery.note}</span>, emptyLabel: 'No note' }]),
    { label: 'Stopped at', value: recovery.firstStoppedAt && recovery.firstStoppedAt !== recovery.stoppedAt ? <>{recovery.stoppedAt}<span className="block text-xs font-normal text-muted-foreground">First stopped at {recovery.firstStoppedAt}</span></> : recovery.stoppedAt },
    { label: 'Truck and trailer', value: truckWords(recovery) },
    { label: 'MC', value: recovery.mc },
    { label: 'Broker', value: recovery.broker, emptyLabel: 'Not given' },
    { label: 'Dispatcher', value: recovery.dispatcher ?? (recovery.dispatcherRemoved ? 'A former dispatcher' : null), emptyLabel: 'No dispatcher' }];
  const side = !['NEW', 'NOT_NEEDED'].includes(recovery.status);
  return <div className="space-y-6">
    <PageCrumb label={recovery.numberLabel} />
    <PageHeader headingRef={title} title={headingOf(recovery)} badge={viewOnly ? <span className="flex flex-wrap items-center gap-2"><Badge label={label} tone={tone} />{viewOnly}</span> : <Badge label={label} tone={tone} />} meta={metaOf(recovery)} action={!viewOnly && <Button onClick={() => setAdding(true)}><Plus aria-hidden="true" className="size-4" />Add note</Button>} />
    {recovery.status === 'NOT_NEEDED'
      ? <p className="text-sm text-muted-foreground">Marked as not needed{notNeeded && <> by {notNeeded.own ? 'you' : notNeeded.by ?? 'someone'}, <LocalTime iso={notNeeded.createdAt} format="dayTime" /></>}</p>
      : <Stepper steps={STEPS} current={stepOf(recovery.status)} done={recovery.status === 'FINISHED'} label="Where this load recovery is" />}
    <div className={side ? 'grid gap-6 xl:grid-cols-[minmax(0,1fr)_340px] xl:items-start' : 'space-y-6'}>
      <DriverCard row={recovery} />
      <div className="min-w-0 space-y-6">
        <Card><CardHeader title="What happened" /><CardBody><DescriptionList layout="rows" items={rows} /></CardBody></Card>
        <Card><CardHeader title="History" /><CardBody><Timeline items={data.events.map(event => ({ id: event.id, title: eventTitle(event),
          meta: <>{event.own ? 'You' : event.by ?? 'Someone'} · <LocalTime iso={event.createdAt} format="dayTime" /></>,
          body: event.clearedAt ? <span className="text-muted-foreground">Note cleared by {event.clearedBy ?? 'someone'}, <LocalTime iso={event.clearedAt} format="dayTime" /></span> : event.body ?? readerDetail(event) }))} /></CardBody></Card>
      </div>
    </div>
    {adding && <AskDialog title="Add note" submit="Add note" sending="Saving…" onClose={() => setAdding(false)} onReload={reload}
      onSend={async form => { await mutate(`load-recoveries/${recovery.id}/notes`, 'POST', { note: form.note }); toast({ title: 'Note added' }); reload(); setAdded(count => count + 1); }}
      description="Recovery managers, the GM, administrators, Dispatch, the dispatcher’s team lead and Safety see it.">
      <Textarea name="note" label="Note" rows={3} required maxLength={1000} hint="No medical details, phone numbers, card numbers or amounts. For a phone number, call the recovery manager." />
    </AskDialog>}
  </div>;
}
