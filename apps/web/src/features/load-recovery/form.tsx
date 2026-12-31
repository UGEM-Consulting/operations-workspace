'use client';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useEffect, useRef, useState, useSyncExternalStore } from 'react';
import { Plus } from 'lucide-react';
import { Alert } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Dialog } from '@/components/ui/dialog';
import { FormColumns, FormGroup } from '@/components/ui/form-columns';
import { EmptyState } from '@/components/ui/feedback';
import { Input, RadioGroup, Select, Textarea } from '@/components/ui/field';
import { useToast } from '@/components/ui/toast';
import { ApiError, errorMessage, mutate } from '@/lib/client-api';
import { busyWords, formProblems, headingOf, PROBLEMS, REASON_HINT, REASONS, type Choice, type RecoveryOptions, type RecoveryRow, type RecoveryWarnings } from './types';

const NO_WARNINGS: RecoveryWarnings = { reported: [], busy: [] };
const FIELDS = ['driverName', 'truckNumber', 'truckType', 'trailerNumber', 'phone', 'mcId', 'dispatcherId', 'problem', 'problemReason', 'note', 'exactPlace', 'loadNumber', 'broker', 'deliveryDue', 'claimNumber'] as const;
/** Asked once, when it starts; Price and miles changes them after that. */
const PLACES = ['stoppedAt', 'origin', 'deliversTo'] as const, TRIP = ['price', 'wholeMiles'] as const;
/** A new one started here, one reported by someone who won't work on it, or the details of one that is there. */
type Mode = 'new' | 'report' | 'edit';
type Values = Record<string, string>;
/** The form's text as typed. A field the form doesn't show now reads as empty. */
const readForm = (form: HTMLFormElement, mode: Mode): Values => {
  const data = new FormData(form);
  return Object.fromEntries([...FIELDS, ...(mode === 'edit' ? [] : PLACES), ...(mode === 'new' ? TRIP : [])].map(name => [name, String(data.get(name) ?? '').trim()]));
};
const bodyOf = (values: Values) => Object.fromEntries(Object.entries(values).map(([name, value]) => [name, value || null]));
/** Its own MC or dispatcher stays a choice after it was archived or left. */
export const withOwn = (list: Choice[], id?: string | null, name?: string | null) => (id && !list.some(item => item.id === id) ? [...list, { id, name: name ?? 'Not listed' }] : list).map(item => ({ value: item.id, label: item.name }));

const onFocus = (changed: () => void) => { document.addEventListener('focusin', changed); document.addEventListener('focusout', changed); return () => { document.removeEventListener('focusin', changed); document.removeEventListener('focusout', changed); }; };
/** The driver's name is being typed. */
const useTypingName = () => useSyncExternalStore(onFocus, () => (document.activeElement as HTMLInputElement | null)?.name === 'driverName', () => false);
/** The same load, or a driver who looks busy. Never a refusal: two brokers can use one number, and two people one name. */
export function RecoveryWarningList({ warnings, only, inForm }: { warnings: RecoveryWarnings; /** Just the same load, or just the busy drivers: each stands in its own group of the form. */ only?: 'load' | 'busy'; /** A form being typed: New load recovery, Report a stopped load, or Edit details. */ inForm?: Mode }) {
  // The form's links open a new tab, so what was typed stays.
  const link = (id: string, label: string) => <Button asChild size="sm" variant="outline"><Link href={`/load-recovery/${id}`} {...(inForm ? { target: '_blank' } : {})}>Open {label}{inForm && <span className="sr-only"> in a new tab</span>}</Link></Button>;
  // A driver on the same load is that load reported twice, said once. "Sam" may be half of a name still being typed, so a guess from one word waits until the field is left.
  const typing = useTypingName(), busy = warnings.busy.filter(item => !warnings.reported.some(other => other.id === item.id) && !(typing && item.maybeSame));
  return <>
    {only !== 'busy' && warnings.reported.map(item => <Alert key={item.id} tone="warning" title={`This load may already be reported: ${item.numberLabel}`} actions={link(item.id, item.numberLabel)}>
      <p>It has the same load number and MC. {inForm === 'new' || inForm === 'report' ? `Open it and add what you know as a note, or ${inForm === 'new' ? 'start' : 'send'} this one if it is another load.` : 'Open it to compare. If it is the same load, mark one of them as not needed.'}</p></Alert>)}
    {only !== 'busy' && warnings.elsewhere && !warnings.reported.length && <Alert tone="warning" title="This load may already be reported"><p>It has the same load number and MC. Ask a recovery manager before you send this one.</p></Alert>}
    {only !== 'load' && busy.map(item => <Alert key={`${item.id} ${item.name}`} tone="warning" title={busyWords(item)} actions={link(item.id, item.numberLabel)}><p>Check that this is the right driver and truck before you go on.</p></Alert>)}
  </>;
}

/** Where warnings appear while typing: always there, so they are read out, and after the last field they depend on, so nothing being typed moves. */
const Warnings = (props: React.ComponentProps<typeof RecoveryWarningList>) => <div role="status" className="space-y-3 empty:sr-only"><RecoveryWarningList {...props} /></div>;

/** The report's fields, in titled groups (section 101). Places are asked once, when it starts. */
function Fields({ options, row, mode, form, error, reload, pending }: { options: RecoveryOptions; mode: Mode; row?: RecoveryRow; form: ReturnType<typeof useRecoveryForm>; error: string; reload?: boolean; pending: boolean }) {
  const { errors, problem, setProblem, warnings } = form, pair = 'grid gap-4 sm:grid-cols-2', isNew = mode !== 'edit', report = mode === 'report';
  return <FormColumns error={error} reload={reload} pending={pending} left={<>
    <FormGroup title="Driver and truck">
      <Input name="driverName" label="Driver" width="full" hint="First and last name. If they have only one name, type that." defaultValue={row?.driverName ?? ''} error={errors.driverName} maxLength={120} autoComplete="off" required />
      <div className={pair}>
        <Input name="truckNumber" label="Truck number" width="full" defaultValue={row?.truckNumber ?? ''} error={errors.truckNumber} maxLength={20} autoComplete="off" required />
        <Select name="truckType" label="Truck type" width="full" defaultValue={row?.truckType ?? 'SEMI'} options={[{ value: 'SEMI', label: 'Semi truck' }, { value: 'PICKUP', label: 'Pickup' }]} />
      </div>
      <div className={pair}>
        <Input name="phone" label="Phone" type="tel" optional width="full" hint="The recovery manager calls it." defaultValue={row?.phone ?? ''} error={errors.phone} maxLength={40} autoComplete="off" />
        <Input name="trailerNumber" label="Trailer" optional width="full" hint="If one is attached." defaultValue={row?.trailerNumber ?? ''} error={errors.trailerNumber} maxLength={20} autoComplete="off" />
      </div>
      <Warnings warnings={warnings} only="busy" inForm={mode} />
    </FormGroup>
    <FormGroup title="The stop">
      <RadioGroup name="problem" label="What happened?" options={PROBLEMS} value={problem} onChange={setProblem} />
      {problem === 'DRIVER' && <Select name="problemReason" label="Reason" width="full" placeholder="Choose the reason" defaultValue={row?.problemReason ?? ''} options={REASONS} error={errors.problemReason} required
        hint={REASON_HINT} />}
      {problem === 'ACCIDENT' && !report && <Input name="claimNumber" label="Claim number" optional width="full" hint="Like C-0013, if there is a claim." defaultValue={row?.claimNumber ?? ''} error={errors.claimNumber} maxLength={10} autoComplete="off" />}
      <div className={pair}>
        {isNew && <Input name="stoppedAt" label="Stopped at, city and state" width="full" hint="City only, like Amarillo, TX. Sent to the Load recovery group in Telegram." error={errors.stoppedAt} maxLength={60} autoComplete="off" required />}
        <Input name="exactPlace" label={row?.firstStopProblem ? 'Exact place of the first stop' : 'Exact place'} optional width="full" hint="Stays in the workspace." defaultValue={row?.exactPlace ?? ''} maxLength={160} autoComplete="off" className={isNew ? undefined : 'sm:col-span-2'} />
      </div>
    </FormGroup></>} right={<>
    <FormGroup title="The load">
      <div className={pair}>
        <Input name="loadNumber" label="Load number" optional={mode !== 'new'} width="full" defaultValue={row?.loadNumber ?? ''} error={errors.loadNumber} maxLength={60} autoComplete="off" required={mode === 'new'} />
        <Input name="broker" label="Broker" optional width="full" defaultValue={row?.broker ?? ''} maxLength={160} autoComplete="off" />
      </div>
      <div className={pair}>
        <Select name="mcId" label="MC" width="full" hint="The company the load is under, as on the rate confirmation." placeholder="Choose the MC" defaultValue={row?.mcId ?? ''} options={withOwn(options.mcs, row?.mcId, row?.mc)} error={errors.mcId} required />
        <Select name="dispatcherId" label="Dispatcher" optional={!options.needsDispatcher} required={options.needsDispatcher} error={errors.dispatcherId} width="full" hint={options.needsDispatcher ? 'Whose load it is, from your teams.' : 'Their team lead sees this only with a dispatcher.'} placeholder={options.needsDispatcher ? 'Choose the dispatcher' : 'No dispatcher'} defaultValue={row?.dispatcherId ?? ''} options={withOwn(options.dispatchers, row?.dispatcherId, row?.dispatcher)} />
      </div>
      <Warnings warnings={warnings} only="load" inForm={mode} />
      <Input name="deliveryDue" type="datetime-local" label="Delivery due" optional width="full" hint="The receiver’s time, as on the rate confirmation." defaultValue={row?.deliveryDue ?? ''} error={errors.deliveryDue} />
    </FormGroup>
    {isNew && <FormGroup title={report ? 'Trip' : 'Price and miles'}>
      <div className={pair}>
        <Input name="origin" label="Origin" optional width="full" hint="City only, like Denver, CO." error={errors.origin} maxLength={60} autoComplete="off" />
        <Input name="deliversTo" label="Delivers to" optional width="full" hint="City only, like Chicago, IL." error={errors.deliversTo} maxLength={60} autoComplete="off" />
      </div>
      {!report && <div className={pair}>
        <Input name="price" label="Load’s price" optional width="full" hint="In dollars, from the rate confirmation." inputMode="decimal" error={errors.price} maxLength={20} autoComplete="off" />
        <Input name="wholeMiles" label="Whole trip, miles" optional width="full" hint="From the rate confirmation." inputMode="numeric" error={errors.wholeMiles} maxLength={7} autoComplete="off" />
      </div>}
    </FormGroup>}
    <FormGroup><Textarea name="note" label={row?.firstStopProblem ? 'Note on the first stop' : 'Note'} optional rows={3} hint="Dispatch, team leads and Safety see this. No medical details, phone numbers or amounts." defaultValue={row?.note ?? ''} maxLength={1000} /></FormGroup></>} />;
}

/** The form's checks, its warnings as you type and where focus goes when something is missing. */
function useRecoveryForm(form: React.RefObject<HTMLFormElement | null>, mode: Mode, row?: RecoveryRow, needsDispatcher?: boolean) {
  const asked = useRef(0), timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  const [problem, setProblem] = useState(row?.problem ?? 'TRUCK'), [errors, setErrors] = useState<Record<string, string>>({}), [warnings, setWarnings] = useState(NO_WARNINGS);
  useEffect(() => () => clearTimeout(timer.current), []);
  async function look() {
    if (!form.current) return;
    const { driverName, truckNumber, phone, loadNumber, mcId, dispatcherId } = readForm(form.current, mode), ask = ++asked.current;
    try {
      const found = await mutate<RecoveryWarnings>('load-recoveries/check', 'POST', { driverName, truckNumber, phone, loadNumber, mcId, ...(mode === 'report' ? { dispatcherId } : {}), ...(row ? { excludeId: row.id } : {}) });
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
    const values = readForm(form.current, mode), wrong = formProblems(values, mode !== 'edit', mode === 'report' ? { needsDispatcher } : undefined);
    // A day without a time reads as empty, so only the browser knows something was typed.
    if ((form.current.elements.namedItem('deliveryDue') as HTMLInputElement).validity.badInput) wrong.deliveryDue = 'Type both the day and the time, or clear it.';
    const first = ([...form.current.elements] as HTMLInputElement[]).find(field => wrong[field.name]);
    setErrors(wrong);
    if (!first) return values;
    first.focus();
    return null;
  }
  return { problem, setProblem, errors, warnings, typed, check };
}
/** Someone else changed it first: only a reload helps, so the button that would fail again goes. */
/** The page is out of date, so only Reload helps: someone else saved, or they can no longer run load recoveries (section 102). */
export const isStale = (failure: unknown) => failure instanceof ApiError && (failure.kind === 'conflict' || failure.reason?.code === 'NO_LONGER_RUNS_RECOVERIES');

const WORDS = {
  new: { title: 'New load recovery', description: 'You become its recovery manager. The Load recovery group in Telegram gets a message.', path: 'load-recoveries', done: 'started', failed: 'It couldn’t be started.', submit: 'Start load recovery', sending: 'Starting…' },
  report: { title: 'Report a stopped load', description: 'Recovery managers are told in Telegram. In an emergency, call them.', path: 'load-recoveries/report', done: 'reported', failed: 'The report couldn’t be sent.', submit: 'Send report', sending: 'Sending…' } } as const;
/** The list's main button and its window: New load recovery, whose starter is its recovery manager, or for those who only read, Report a stopped load (LrReportScreen), which waits as New. */
export function StartRecovery({ options }: { options: RecoveryOptions }) {
  const [open, setOpen] = useState(false), mode = options.reader ? 'report' : 'new', { title } = WORDS[mode], close = () => setOpen(false);
  return <><Button type="button" onClick={() => setOpen(true)}><Plus aria-hidden="true" className="size-4" />{title}</Button>
    {open && (options.needsDispatcher && !options.dispatchers.length
      // A team lead's report needs one of their dispatchers: without any, the form could never be sent.
      ? <Dialog open onClose={close} closeLabel="Close" title={title}><EmptyState compact title="You have no dispatchers to report for" description="A report needs an active dispatcher from a team you lead. Call a recovery manager, or ask a dispatch manager to report this load." /></Dialog>
      : <StartDialog options={options} mode={mode} onClose={close} />)}</>;
}
/** The dialog asks before closing with changes. */
function StartDialog({ options, mode, onClose }: { options: RecoveryOptions; mode: 'new' | 'report'; onClose: () => void }) {
  const words = WORDS[mode];
  const router = useRouter(), toast = useToast(), form = useRef<HTMLFormElement>(null), state = useRecoveryForm(form, mode, undefined, options.needsDispatcher);
  const [pending, setPending] = useState(false), [error, setError] = useState(''), [stale, setStale] = useState(false);
  async function submit(event: React.FormEvent) {
    event.preventDefault();
    if (pending || stale) return;
    setError('');
    const values = state.check();
    if (!values) return;
    setPending(true);
    try {
      const { id, numberLabel } = await mutate<{ id: string; numberLabel: string }>(words.path, 'POST', bodyOf(values));
      toast({ title: `${numberLabel} ${words.done}` }); onClose(); router.push(`/load-recovery/${id}`);
    } catch (failure) { setStale(isStale(failure)); setError(errorMessage(failure, `${words.failed} Your entries are kept. Try again.`)); }
    finally { setPending(false); }
  }
  return <Dialog open size="wide" onClose={onClose} busy={pending} title={words.title} description={words.description} actions={stale ? <Button type="button" onClick={() => { onClose(); router.refresh(); }}>Reload</Button> : <Button type="submit" form="start-recovery" disabled={pending}>{pending ? words.sending : words.submit}</Button>}>
    <form id="start-recovery" ref={form} noValidate onSubmit={submit} onChange={state.typed}>
      <Fields options={options} mode={mode} form={state} error={error} reload={stale} pending={pending} />
    </form>
  </Dialog>;
}

/** Edit details: everything typed but the places. The dialog asks before closing with changes. */
export function EditDetailsDialog({ row, options, focus, onClose, onReload, onSaved }: { row: RecoveryRow; options: RecoveryOptions; /** Add phone opens it on that field. */ focus?: string; onClose: () => void; onReload: () => void; onSaved: (words: string) => void }) {
  const form = useRef<HTMLFormElement>(null), state = useRecoveryForm(form, 'edit', row), [pending, setPending] = useState(false), [error, setError] = useState(''), [stale, setStale] = useState(false);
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
  return <Dialog open onClose={onClose} busy={pending} size="wide" title="Edit details" description={headingOf(row)} actions={stale ? <Button type="button" onClick={onReload}>Reload</Button> : <Button type="submit" form="edit-recovery" disabled={pending}>{pending ? 'Saving…' : 'Save'}</Button>}>
    <form id="edit-recovery" ref={form} noValidate onSubmit={submit} onChange={state.typed}>
      <Fields options={options} mode="edit" row={row} form={state} error={error} reload={stale} pending={pending} />
    </form>
  </Dialog>;
}
