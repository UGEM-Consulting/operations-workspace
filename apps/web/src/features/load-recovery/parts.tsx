'use client';
import { useCallback, useEffect, useRef, useState } from 'react';
import { CircleAlert } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Dialog } from '@/components/ui/dialog';
import { Checkbox } from '@/components/ui/field';
import { PendingHint } from '@/components/ui/pending-hint';
import { errorMessage, mutate } from '@/lib/client-api';
import { phoneLabel, telHref } from '@/lib/phone';
import { Refusal } from '@/components/ui/refusal';
import { isStale } from './form';
import type { Calculation } from './types';

/** A phone that calls; 44px high on phones. */
export const Tel = ({ phone, name }: { phone: string; name: string }) => <a href={telHref(phone)} aria-label={`Call ${name}, ${phoneLabel(phone)}`} className="whitespace-nowrap text-primary underline underline-offset-4 max-sm:inline-flex max-sm:min-h-11 max-sm:items-center">{phoneLabel(phone)}</a>;

export type Values = Record<string, string>;
/** The form's text as typed; a ticked box reads "on". */
export const valuesOf = (form: HTMLFormElement): Values => Object.fromEntries([...new FormData(form)].map(([name, value]) => [name, String(value).trim()]));
/** What the dialogs send: text as typed, empty as nothing. */
export const textBody = (values: Values, names: string[]) => Object.fromEntries(names.map(name => [name, values[name] || null]));

/** One dialog that sends one thing. With `check`, what is wrong is said beside each field and focus goes to the first. */
export function AskDialog({ title, description, submit, sending, closeLabel, focusTitle, hideSubmit = false, changed, danger = false, size = 'sm', check, onTyped, onSend, onClose, onReload, children }: { title: string; description?: React.ReactNode; submit: string; sending: string; /** Instead of Cancel. */ closeLabel?: string; /** What it says is read first; there is nothing to type. */ focusTitle?: boolean; /** Nothing to send yet. */ hideSubmit?: boolean; /** Something was filled in without typing, so closing asks first. */ changed?: boolean; danger?: boolean;
  size?: 'sm' | 'md'; check?: (values: Values) => Record<string, string>; onTyped?: (values: Values) => void; /** Gives back what is wrong with a field, found only while sending: nothing was sent. */ onSend: (values: Values) => Promise<void | Record<string, string>>; onClose: () => void; onReload: () => void;
  children: React.ReactNode | ((errors: Record<string, string>) => React.ReactNode) }) {
  const [pending, setPending] = useState(false), [error, setError] = useState(''), [stale, setStale] = useState(false), [errors, setErrors] = useState<Record<string, string>>({}), refused = useRef<HTMLElement | null>(null);
  // Its fields can't take the focus until the sending is over.
  useEffect(() => { if (!pending) { refused.current?.focus(); refused.current = null; } }, [pending]);
  async function send(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (pending || stale) return;
    const form = event.currentTarget, values = valuesOf(form), fields = [...form.elements] as HTMLInputElement[], wrong = check?.(values) ?? {};
    // A day without a time reads as empty, so only the browser knows something was typed.
    for (const field of fields) if (field.type === 'datetime-local' && field.validity.badInput) wrong[field.name] = 'Type both the day and the time.';
    setErrors(wrong); setError('');
    const first = fields.find(field => wrong[field.name]);
    if (first) { first.focus(); return; }
    setPending(true);
    try { const found = await onSend(values); if (found) { setErrors(found); refused.current = fields.find(field => found[field.name]) ?? null; } }
    catch (failure) { setStale(isStale(failure)); setError(errorMessage(failure, 'It couldn’t be saved. Your entries are kept. Try again.')); }
    finally { setPending(false); }
  }
  function typed(event: React.FormEvent<HTMLFormElement>) {
    const name = (event.target as HTMLInputElement).name, form = event.currentTarget;
    // One field can put another right (no empty miles, no pay for them), so what is still wrong is checked again.
    if (Object.keys(errors).length) { const wrong = check?.(valuesOf(form)); setErrors(now => Object.fromEntries(Object.entries(now).filter(([field]) => field !== name && (!wrong || wrong[field] || (form.elements.namedItem(field) as HTMLInputElement | null)?.validity?.badInput)))); }
    onTyped?.(valuesOf(event.currentTarget));
  }
  return <Dialog open onClose={onClose} busy={pending} changed={changed} size={size} closeLabel={closeLabel} focusTitle={focusTitle ?? danger} title={title} description={description} tone={danger ? 'danger' : undefined}
    actions={stale ? <Button type="button" onClick={onReload}>Reload</Button> : !hideSubmit && <Button type="submit" form="recovery-ask" variant={danger ? 'destructive' : 'default'} disabled={pending}>{pending ? sending : submit}</Button>}>
    <form id="recovery-ask" className="space-y-4" noValidate={!!check} onSubmit={send} onChange={typed}>{typeof children === 'function' ? children(errors) : children}<Refusal message={error} reload={stale} /><PendingHint pending={pending} /></form>
  </Dialog>;
}

/** A tick that is needed: what to do about it is said under it and read with it. */
export function Tick({ name, label, description, error }: { name: string; label: string; description?: string; error?: string }) {
  return <div className="grid gap-1">
    <Checkbox name={name} label={label} description={description} required error={!!error} aria-describedby={error ? `${name}-error` : undefined} />
    {error && <p id={`${name}-error`} className="flex items-start gap-1.5 pl-7 text-xs leading-5 text-danger"><CircleAlert aria-hidden="true" className="mt-0.5 size-3.5 shrink-0" />{error}</p>}
  </div>;
}

/** Asks the API about what is typed, once the typing pauses; only the answer to the last question counts. After a failure `failure` says why and the last answer goes, or with
 *  `keep` stays, though it is about something typed before. `again` asks the same once more. `clear` drops it at once, where it would be sent as if it were about what is typed now. */
export function useAsk<T>(path: string, { first, start = null, keep = false }: { /** Asked at once. */ first?: Record<string, unknown>; /** The answer already known. */ start?: T | null; keep?: boolean } = {}) {
  const [result, setResult] = useState<T | null>(start), [failure, setFailure] = useState<unknown>(null), last = useRef(first), asked = useRef(0), timer = useRef<ReturnType<typeof setTimeout>>(undefined), begin = useRef(first);
  const ask = useCallback((body: Record<string, unknown>, wait = 300, clear = false) => {
    if (clear) setResult(null);
    const turn = ++asked.current;
    last.current = body;
    clearTimeout(timer.current);
    timer.current = setTimeout(() => {
      mutate<T>(path, 'POST', body).then(found => { if (turn === asked.current) { setResult(() => found as T); setFailure(null); } }, (reason: unknown) => { if (turn === asked.current) { setFailure(reason); if (!keep) setResult(null); } });
    }, wait);
  }, [path, keep]);
  useEffect(() => { if (begin.current) ask(begin.current, 0); return () => clearTimeout(timer.current); }, [ask]);
  const again = useCallback(() => { if (last.current) ask(last.current, 0); }, [ask]);
  return [result, ask, failure, again] as const;
}
/** The API's own amounts for what is typed in a dialog so far: the pages never multiply. Null until it answers, and when what is typed can't be read. */
export const useCalculation = (recoveryId: string, first?: Record<string, string | null>) => useAsk<Calculation>(`load-recoveries/${recoveryId}/calculate`, { first });
