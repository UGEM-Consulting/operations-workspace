'use client';
import { useRouter } from 'next/navigation';
import { useId, useState, type FormEvent } from 'react';
import { PenLine, RefreshCw } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { useKeepWindowOpen } from '@/components/task-window';
import { Dialog } from '@/components/ui/dialog';
import { LocalTime } from '@/components/ui/local-time';
import { PendingHint } from '@/components/ui/pending-hint';
import { Badge } from '@/components/ui/status-badge';
import { possessive } from '@/features/google/types';
import { ApiError, errorMessage, mutate } from '@/lib/client-api';
import { phoneLabel } from '@/lib/phone';
import { DialogRefusal } from './dialog-refusal';
import { focusAfterReload } from './reload-focus';
import { OffBefore, OffList, OffTicks } from './ringcentral-off';
import { allOff, numberPlaces, offPhrase, type RingCentralOff } from './ringcentral-words';
import { SeatDone, sharedNames } from './step-seats';
import type { OtherNumber, RemovalDetail } from './types';

/** The number, with its extension. */
const numberWords = (item: OtherNumber) => `${phoneLabel(item.number)}${item.extension ? ` · ext. ${item.extension}` : ''}`;
/** The button of the next number still to record, else the step's Update, once the page has redrawn. */
const focusNextNumber = () => requestAnimationFrame(() => requestAnimationFrame(() => (document.querySelector<HTMLElement>('[data-number-next]') ?? document.getElementById('removal-update-RINGCENTRAL'))?.focus()));

/**
 * Section 95 (TaskWindowRemovalScreen, NumberOffOtherScreen): the leaver's numbers at other companies, inside the removal's
 * RingCentral step, each with its own four parts. The API says which are kept, recorded or left; this list never decides it, and
 * never completes the step. IT does the work in that company's RingCentral by hand.
 */
export function OtherNumbers({ data, numbers, readOnly, onSaved, onReload }: { data: RemovalDetail; numbers: OtherNumber[]; readOnly: boolean; onSaved: (saved: RemovalDetail) => void; onReload: () => Promise<void> }) {
  const router = useRouter(), heading = useId(), form = useId();
  const [asking, setAsking] = useState<OtherNumber | null>(null), [off, setOff] = useState<RingCentralOff[]>([]), [busy, setBusy] = useState(false);
  const [error, setError] = useState(''), [stale, setStale] = useState(false), [said, setSaid] = useState<{ words: string; version: number } | null>(null);
  useKeepWindowOpen(busy);
  const { request } = data, first = request.profile.displayName.split(' ')[0], handOver = request.profile.shared?.handOverTo ?? null;
  const stepDone = data.tasks.find(task => task.key === 'RINGCENTRAL')?.status === 'COMPLETED', finished = !!request.completedAt || !!request.cancelledAt;
  const scheduled = request.scheduled && !request.cancelledAt, open = !finished && !stepDone, may = open && !readOnly && !scheduled;
  const ask = (item: OtherNumber) => { setOff(item.off); setError(''); setStale(false); setAsking(item); };
  const buttonId = (id: string) => `number-record-${id}`;

  async function save(event: FormEvent) {
    event.preventDefault(); if (!asking || busy) return;
    setBusy(true); setError('');
    try {
      const updated = await mutate<RemovalDetail>(`it/removals/${request.id}/numbers/${asking.id}`, 'PATCH', { version: request.version, ringCentralOff: off });
      onSaved(updated); setAsking(null);
      setSaid({ words: `${asking.company}: ${offPhrase(off.join(',')) ?? 'still to record'}.`, version: updated.request.version });
      focusNextNumber(); router.refresh();
    } catch (failure) { setError(errorMessage(failure, 'Unable to save. Your ticks have been kept.')); setStale(failure instanceof ApiError && failure.reason?.code === 'RELOAD'); }
    finally { setBusy(false); }
  }

  function row(item: OtherNumber) {
    if (item.kept) return <div className="space-y-1"><Badge tone="warning" label="Keep open" /><p className="text-xs leading-5 text-muted-foreground">{handOver ? `Handed over to ${handOver}. Keep the number: remove ${possessive(first)} user and give the number to ${possessive(handOver.split(' ')[0])}.` : 'Handed over to someone staying.'}</p></div>;
    if (item.before) return <OffBefore />;
    const full = allOff(item.off);
    if (full && item.done) return <SeatDone start>{offPhrase(item.off.join(','), true)} · {item.done.byName ?? 'IT'} · <LocalTime iso={item.done.at} /></SeatDone>;
    if (finished && !item.off.length) return <p className="text-xs leading-5 text-muted-foreground">Nothing was recorded for this number.</p>;
    return <>
      {open && item.usedBy.length > 0 && <p className="text-xs leading-5 text-warning">{sharedNames(item.usedBy)} also {item.usedBy.length > 1 ? 'use it and are' : 'uses it and is'} staying. The manager chose to close it, so it stops working for them too.</p>}
      {scheduled && open ? <p className="text-xs leading-5 text-muted-foreground">Record it from <LocalTime iso={`${request.dueOn}T12:00:00Z`} format="date" />, their last day.</p> : <OffList off={item.off} />}
      {item.done && <p className="text-xs leading-5 text-muted-foreground">{item.done.byName ?? 'IT'} · <LocalTime iso={item.done.at} /></p>}
    </>;
  }
  const left = data.numbersLeft, leftOthers = numbers.filter(item => left?.others.includes(item.id));
  const names = [...(left?.main ? ['the main number'] : []), ...numberPlaces(leftOthers, numbers)], recorded = open && !scheduled && !!left && !names.length;
  // One that goes to someone staying is IT's to move first: nothing is ticked for it.
  const mainKept = !!request.handedOver?.number, keeps = numbers.filter(item => item.kept).length + (mainKept ? 1 : 0), closed = numbers.some(item => !item.kept) || (!!request.profile.ringCentralNumber && !mainKept);
  const complete = !recorded ? '' : keeps ? `${closed ? 'Every number to turn off is recorded. ' : ''}If you haven’t yet, give ${handOver ?? 'the person staying'} the ${keeps > 1 ? 'numbers' : 'number'} they keep. Then mark the step Completed with Update.` : 'Everything is recorded. Mark the step Completed with Update.';
  const now = said && request.version <= said.version ? said.words : '';
  const says = readOnly ? '' : [now, complete].filter(Boolean).join(' ');
  return <div className="mt-3">
    <p id={heading} className="mb-1 text-xs font-semibold uppercase tracking-wide text-muted-foreground">Numbers at other companies · {numbers.length}</p>
    <ul aria-labelledby={heading} className="divide-y divide-border rounded-md border border-border bg-card">
      {numbers.map(item => { const full = allOff(item.off); return <li key={item.id} className="space-y-2 px-4 py-3">
        <div><span className="block text-sm font-semibold text-foreground">{item.company}{item.nameUsed ? <span className="font-normal text-muted-foreground"> · as {item.nameUsed}</span> : null}</span>
          <span className="block font-mono text-sm text-foreground">{numberWords(item)}</span></div>
        {row(item)}
        {may && !item.kept && <Button id={buttonId(item.id)} variant="outline" size="sm" className="max-sm:min-h-11 max-sm:w-full" {...(full ? {} : { 'data-number-next': '' })} aria-label={`${full ? 'Change what I turned off' : 'Record what I turned off'}: ${numberPlaces([item], numbers)[0]}`} onClick={() => ask(item)}>{full ? <><PenLine aria-hidden="true" className="size-4" />Change</> : 'Record what I turned off'}</Button>}
      </li>; })}
    </ul>
    {open && names.length > 0 && <p className="mt-2 text-xs leading-5 text-muted-foreground">Still to record: {sharedNames(names)}.</p>}
    {/* Kept in the page while empty, so a screen reader hears it when it fills. */}
    <p role="status" className={`text-xs font-medium leading-5 text-foreground${says ? ' mt-2' : ''}`}>{says}</p>
    {asking && <Dialog open onClose={() => setAsking(null)} busy={busy} title={`Record what you turned off at ${asking.company}`} description={`${request.profile.displayName} · ${numberWords(asking)}`}
      actions={stale ? <Button onClick={() => { const id = buttonId(asking.id); setAsking(null); void onReload().then(() => focusAfterReload(id)); }}><RefreshCw aria-hidden="true" className="size-4" />Reload</Button> : <Button type="submit" form={form}>{busy ? 'Saving…' : 'Save'}</Button>}>
      <form id={form} onSubmit={save} className="space-y-4 text-sm">
        <p>Do it in {possessive(asking.company)} RingCentral first. Nothing changes there from here.</p>
        <OffTicks value={off} onChange={setOff} hint="Completed needs all four ticked for each number. Something that was never on counts as off." />
        <p className="text-muted-foreground">You can save some now and tick the rest later. You can change this until the step is completed.</p>
        <DialogRefusal message={error} reload={stale} /><PendingHint pending={busy} />
      </form>
    </Dialog>}
  </div>;
}
