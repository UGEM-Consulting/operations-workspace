'use client';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useEffect, useRef, useState } from 'react';
import { PageCrumb, useUnsavedChanges } from '@/components/shell-context';
import { Alert, Notice } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Dialog } from '@/components/ui/dialog';
import { Input, RadioGroup, Select, Textarea } from '@/components/ui/field';
import { PendingHint } from '@/components/ui/pending-hint';
import { useToast } from '@/components/ui/toast';
import { PageHeader } from '@/components/workspace-ui';
import { ApiError, errorMessage, mutate } from '@/lib/client-api';
import { busyWords, FORM_ORDER, formProblems, PROBLEMS, REASON_HINT, REASONS, type Choice, type RecoveryOptions, type RecoveryRow, type RecoveryWarnings } from './types';

const NO_WARNINGS: RecoveryWarnings = { reported: [], busy: [] };
const FIELDS = ['driverName', 'truckNumber', 'truckType', 'trailerNumber', 'phone', 'mcId', 'dispatcherId', 'problem', 'problemReason', 'note', 'exactPlace', 'loadNumber', 'broker', 'deliveryDue', 'claimNumber'] as const;
/** Asked once, when it starts; Price and miles changes them after that. */
const PLACES = ['stoppedAt', 'origin', 'deliversTo', 'price', 'wholeMiles'] as const;
type Values = Record<string, string>;
/** The form's text as typed. A field the form doesn't show now reads as empty. */
const readForm = (form: HTMLFormElement, isNew: boolean): Values => {
  const data = new FormData(form);
  return Object.fromEntries([...FIELDS, ...(isNew ? PLACES : [])].map(name => [name, String(data.get(name) ?? '').trim()]));
};
const bodyOf = (values: Values) => Object.fromEntries(Object.entries(values).map(([name, value]) => [name, value || null]));
/** Its own MC or dispatcher stays a choice after it was archived or left. */
export const withOwn = (list: Choice[], id?: string | null, name?: string | null) => (id && !list.some(item => item.id === id) ? [...list, { id, name: name ?? 'Not listed' }] : list).map(item => ({ value: item.id, label: item.name }));

/** The same load, or a driver who looks busy. Never a refusal: two brokers can use one number, and two people one name. */
export function RecoveryWarningList({ warnings, inForm }: { warnings: RecoveryWarnings; /** A form being typed: New load recovery, or Edit details. */ inForm?: 'new' | 'edit' }) {
  // The form's links open a new tab, so what was typed stays.
  const link = (id: string, label: string) => <Button asChild size="sm" variant="outline"><Link href={`/load-recovery/${id}`} {...(inForm ? { target: '_blank' } : {})}>Open {label}{inForm && <span className="sr-only"> in a new tab</span>}</Link></Button>;
  // A driver on the same load is that load reported twice, said once.
  const busy = warnings.busy.filter(item => !warnings.reported.some(other => other.id === item.id));
  return <>
    {warnings.reported.map(item => <Alert key={item.id} tone="warning" title={`This load may already be reported: ${item.numberLabel}`} actions={link(item.id, item.numberLabel)}>
      <p>It has the same load number and MC. {inForm === 'new' ? 'Open it and add what you know as a note, or start this one if it is another load.' : 'Open it to compare. If it is the same load, mark one of them as not needed.'}</p></Alert>)}
    {busy.map(item => <Alert key={`${item.id} ${item.name}`} tone="warning" title={busyWords(item)} actions={link(item.id, item.numberLabel)}><p>Check that this is the right driver and truck before you go on.</p></Alert>)}
  </>;
}

/** The report's fields, in two columns from 640px. Places are asked once, when it starts. */
function Fields({ options, row, errors, problem, setProblem }: { options: RecoveryOptions; row?: RecoveryRow; errors: Record<string, string>; problem: string; setProblem: (value: string) => void }) {
  const pair = 'grid gap-4 sm:grid-cols-2', isNew = !row;
  return <>
    <Input name="driverName" label="Driver" width="full" hint="First and last name." defaultValue={row?.driverName ?? ''} error={errors.driverName} maxLength={120} autoComplete="off" required />
    <div className={pair}>
      <Input name="truckNumber" label="Truck number" width="full" defaultValue={row?.truckNumber ?? ''} error={errors.truckNumber} maxLength={20} autoComplete="off" required />
      <Select name="truckType" label="Truck type" width="full" defaultValue={row?.truckType ?? 'SEMI'} options={[{ value: 'SEMI', label: 'Semi truck' }, { value: 'PICKUP', label: 'Pickup' }]} />
    </div>
    <div className={pair}>
      <Select name="mcId" label="MC" width="full" hint="The company the load is under, as on the rate confirmation." placeholder="Choose the MC" defaultValue={row?.mcId ?? ''} options={withOwn(options.mcs, row?.mcId, row?.mc)} error={errors.mcId} required />
      <Select name="dispatcherId" label="Dispatcher" optional width="full" hint="Their team lead sees this only with a dispatcher." placeholder="No dispatcher" defaultValue={row?.dispatcherId ?? ''} options={withOwn(options.dispatchers, row?.dispatcherId, row?.dispatcher)} />
    </div>
    <div className={pair}>
      <Input name="phone" label="Phone" type="tel" optional width="full" hint="The recovery manager calls it." defaultValue={row?.phone ?? ''} error={errors.phone} maxLength={40} autoComplete="off" />
      <Input name="trailerNumber" label="Trailer" optional width="full" hint="If one is attached." defaultValue={row?.trailerNumber ?? ''} error={errors.trailerNumber} maxLength={20} autoComplete="off" />
    </div>
    <RadioGroup name="problem" label="What happened?" options={PROBLEMS} value={problem} onChange={setProblem} />
    {problem === 'DRIVER' && <Select name="problemReason" label="Reason" width="full" placeholder="Choose the reason" defaultValue={row?.problemReason ?? ''} options={REASONS} error={errors.problemReason} required
      hint={REASON_HINT} />}
    {problem === 'ACCIDENT' && <Input name="claimNumber" label="Claim number" optional width="full" hint="Like C-0013, if there is a claim." defaultValue={row?.claimNumber ?? ''} error={errors.claimNumber} maxLength={10} autoComplete="off" />}
    <div className={pair}>
      {isNew && <Input name="stoppedAt" label="Stopped at, city and state" width="full" hint="City only, like Amarillo, TX." error={errors.stoppedAt} maxLength={60} autoComplete="off" required />}
      <Input name="exactPlace" label={row?.firstStopProblem ? 'Exact place of the first stop' : 'Exact place'} optional width="full" hint="Stays in the workspace." defaultValue={row?.exactPlace ?? ''} maxLength={160} autoComplete="off" className={isNew ? undefined : 'sm:col-span-2'} />
    </div>
    <div className={pair}>
      <Input name="loadNumber" label="Load number" optional={!isNew} width="full" defaultValue={row?.loadNumber ?? ''} error={errors.loadNumber} maxLength={60} autoComplete="off" required={isNew} />
      <Input name="broker" label="Broker" optional width="full" defaultValue={row?.broker ?? ''} maxLength={160} autoComplete="off" />
    </div>
    {isNew && <div className={pair}>
      <Input name="origin" label="Origin" optional width="full" hint="City only, like Denver, CO." error={errors.origin} maxLength={60} autoComplete="off" />
      <Input name="deliversTo" label="Delivers to" optional width="full" hint="City only, like Chicago, IL." error={errors.deliversTo} maxLength={60} autoComplete="off" />
    </div>}
    {isNew && <div className={pair}>
      <Input name="price" label="Load’s price" optional width="full" hint="In dollars, from the rate confirmation." inputMode="decimal" error={errors.price} maxLength={20} autoComplete="off" />
      <Input name="wholeMiles" label="Whole trip, miles" optional width="full" hint="From the rate confirmation." inputMode="numeric" error={errors.wholeMiles} maxLength={7} autoComplete="off" />
    </div>}
    <Input name="deliveryDue" type="datetime-local" label="Delivery due" optional width="full" hint="The receiver’s time, as on the rate confirmation." defaultValue={row?.deliveryDue ?? ''} error={errors.deliveryDue} />
    <Textarea name="note" label={row?.firstStopProblem ? 'Note on the first stop' : 'Note'} optional rows={3} hint="Dispatch, team leads and Safety see this. No medical details, phone numbers or amounts." defaultValue={row?.note ?? ''} maxLength={1000} />
  </>;
}

/** The form's checks, its warnings as you type and where focus goes when something is missing. */
function useRecoveryForm(form: React.RefObject<HTMLFormElement | null>, row?: RecoveryRow) {
  const asked = useRef(0), timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  const [problem, setProblem] = useState(row?.problem ?? 'TRUCK'), [errors, setErrors] = useState<Record<string, string>>({}), [warnings, setWarnings] = useState(NO_WARNINGS);
  useEffect(() => () => clearTimeout(timer.current), []);
  async function look() {
    if (!form.current) return;
    const { driverName, truckNumber, phone, loadNumber, mcId } = readForm(form.current, !row), ask = ++asked.current;
    try {
      const found = await mutate<RecoveryWarnings>('load-recoveries/check', 'POST', { driverName, truckNumber, phone, loadNumber, mcId, ...(row ? { excludeId: row.id } : {}) });
      if (ask === asked.current) setWarnings(found);
    } catch { /* Only a warning: the form goes on without it, and the page checks again. */ }
  }
  /** A field just changed: it no longer says what was wrong, and the warnings are asked again. */
  function typed(event: React.FormEvent<HTMLFormElement>) {
    const name = (event.target as HTMLInputElement).name;
    if (errors[name]) setErrors(now => Object.fromEntries(Object.entries(now).filter(([field]) => field !== name)));
    clearTimeout(timer.current); timer.current = setTimeout(() => void look(), 500);
  }
  /** The values to send, or null with the first field to fix in focus. */
  function check(): Values | null {
    if (!form.current) return null;
    const values = readForm(form.current, !row), wrong = formProblems(values, !row);
    // A day without a time reads as empty, so only the browser knows something was typed.
    if ((form.current.elements.namedItem('deliveryDue') as HTMLInputElement).validity.badInput) wrong.deliveryDue = 'Type both the day and the time, or clear it.';
    const first = FORM_ORDER.find(name => wrong[name]);
    setErrors(wrong);
    if (!first) return values;
    (form.current.elements.namedItem(first) as HTMLElement | null)?.focus();
    return null;
  }
  return { problem, setProblem, errors, warnings, typed, check };
}
/** A refusal without a field gets the focus where it is said. */
export function Refusal({ message, reload = false }: { message: string; /** The dialog offers Reload in place of its button. */ reload?: boolean }) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => { if (message) { ref.current?.focus(); ref.current?.scrollIntoView({ block: 'nearest' }); } }, [message]);
  return <div ref={ref} tabIndex={-1} className="outline-none"><Notice message={message && reload ? `${message} Reloading clears what you typed here.` : message} error /></div>;
}
/** Someone else changed it first: only a reload helps, so the button that would fail again goes. */
export const isStale = (failure: unknown) => failure instanceof ApiError && failure.kind === 'conflict';

/** New load recovery: whoever starts it is its recovery manager. */
export function NewLoadRecovery({ options }: { options: RecoveryOptions }) {
  const router = useRouter(), toast = useToast(), form = useRef<HTMLFormElement>(null), state = useRecoveryForm(form);
  const [changed, setChanged] = useState(false), [pending, setPending] = useState(false), [saved, setSaved] = useState(false), [error, setError] = useState('');
  useUnsavedChanges(changed && !pending && !saved, 'Leave without starting this load recovery? What you entered isn’t saved.');
  async function submit(event: React.FormEvent) {
    event.preventDefault();
    if (pending || saved) return;
    setError('');
    const values = state.check();
    if (!values) return;
    setPending(true);
    try {
      const { id, numberLabel } = await mutate<{ id: string; numberLabel: string }>('load-recoveries', 'POST', bodyOf(values));
      setSaved(true); toast({ title: `${numberLabel} started` }); router.push(`/load-recovery/${id}`);
    } catch (failure) { setError(errorMessage(failure, 'It couldn’t be started. Your entries are kept. Try again.')); }
    finally { setPending(false); }
  }
  return <div className="space-y-6">
    <PageCrumb label="New load recovery" />
    <PageHeader title="New load recovery" description="You become its recovery manager." />
    <Card className="max-w-2xl p-4 sm:p-5">
      <form ref={form} noValidate className="space-y-5" onSubmit={submit} onChange={event => { setChanged(true); state.typed(event); }}>
        <Fields options={options} errors={state.errors} problem={state.problem} setProblem={state.setProblem} />
        <div role="status" className="space-y-3 empty:sr-only"><RecoveryWarningList warnings={state.warnings} inForm="new" /></div>
        <Refusal message={error} />
        <div className="flex flex-col-reverse gap-3 sm:flex-row sm:justify-end"><Button asChild variant="outline"><Link href="/load-recovery">Cancel</Link></Button>
          <Button type="submit" disabled={pending || saved}>{pending || saved ? 'Starting…' : 'Start load recovery'}</Button></div>
        <PendingHint pending={pending} />
      </form>
    </Card>
  </div>;
}

/** Edit details: everything typed but the places. The dialog asks before closing with changes. */
export function EditDetailsDialog({ row, options, focus, onClose, onReload, onSaved }: { row: RecoveryRow; options: RecoveryOptions; /** Add phone opens it on that field. */ focus?: string; onClose: () => void; onReload: () => void; onSaved: (words: string) => void }) {
  const form = useRef<HTMLFormElement>(null), state = useRecoveryForm(form, row), [pending, setPending] = useState(false), [error, setError] = useState(''), [stale, setStale] = useState(false);
  // The version these fields were read with: a page refreshed behind the dialog must be refused, not overwritten.
  const [version] = useState(row.version);
  useEffect(() => { if (focus) (form.current?.elements.namedItem(focus) as HTMLElement | null)?.focus(); }, [focus]);
  async function submit(event: React.FormEvent) {
    event.preventDefault();
    if (pending || stale) return;
    setError('');
    const values = state.check();
    if (!values) return;
    setPending(true);
    try { await mutate(`load-recoveries/${row.id}`, 'PATCH', { ...bodyOf(values), version }); onSaved('Details saved'); }
    catch (failure) { setStale(isStale(failure)); setError(errorMessage(failure, 'It couldn’t be saved. Your entries are kept. Try again.')); }
    finally { setPending(false); }
  }
  return <Dialog open onClose={onClose} busy={pending} title="Edit details" actions={stale ? <Button type="button" onClick={onReload}>Reload</Button> : <Button type="submit" form="edit-recovery" disabled={pending}>{pending ? 'Saving…' : 'Save'}</Button>}>
    <form id="edit-recovery" ref={form} noValidate className="space-y-5" onSubmit={submit} onChange={state.typed}>
      <Fields options={options} row={row} errors={state.errors} problem={state.problem} setProblem={state.setProblem} />
      <div role="status" className="space-y-3 empty:sr-only"><RecoveryWarningList warnings={state.warnings} inForm="edit" /></div>
      <Refusal message={error} reload={stale} /><PendingHint pending={pending} />
    </form>
  </Dialog>;
}
