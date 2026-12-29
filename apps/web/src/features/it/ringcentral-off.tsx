import { useId } from 'react';
import { CircleCheck, CircleDashed } from 'lucide-react';
import { Checkbox } from '@/components/ui/field';
import { RINGCENTRAL_OFF, type RingCentralOff } from './ringcentral-words';

const SMALL = 'text-[13px] leading-5';
/** The four parts, each as off or still to do, in words as well as an icon. */
export function OffList({ off }: { off: readonly RingCentralOff[] }) {
  return <ul className="grid gap-x-4 gap-y-1 sm:grid-cols-2">{RINGCENTRAL_OFF.map(item => { const done = off.includes(item.value), Icon = done ? CircleCheck : CircleDashed;
    return <li key={item.value} className={`flex items-start gap-2 ${SMALL} ${done ? '' : 'text-muted-foreground'}`}><Icon aria-hidden="true" className={`mt-0.5 size-4 shrink-0 ${done ? 'text-success' : ''}`} />{done ? item.done : item.todo}</li>; })}</ul>;
}
/** What is turned off and what is left, on the step that closes a number (section 95). They are ticked in Update. */
export function OffParts({ off, title }: { off: readonly RingCentralOff[]; title: string }) {
  return <div className="space-y-2 rounded-md border border-border px-4 py-3">
    <p className={`${SMALL} font-semibold`}>{title} · {RINGCENTRAL_OFF.filter(item => off.includes(item.value)).length} of {RINGCENTRAL_OFF.length} done</p>
    <OffList off={off} />
  </div>;
}
/** A step completed before the workspace asked for each part: nothing is guessed. */
export const OffBefore = () => <p className={`${SMALL} text-muted-foreground`}>Completed before the workspace asked for each part.</p>;

/** The four ticks in Update. Some can be saved now and the rest later. */
export function OffTicks({ value, onChange, legend = 'Turned off', hint = 'Completed needs all four ticked. Something that was never on counts as off.' }: { value: RingCentralOff[]; onChange: (value: RingCentralOff[]) => void; legend?: string; hint?: string }) {
  const hintId = useId();
  return <fieldset aria-describedby={hintId} className="grid gap-2 max-sm:gap-1"><legend className="mb-1 text-sm font-medium">{legend}</legend>
    {RINGCENTRAL_OFF.map(item => <Checkbox key={item.value} name="ringCentralOff" value={item.value} label={item.label} className="max-sm:min-h-11 max-sm:items-center" checked={value.includes(item.value)}
      onChange={event => onChange(event.target.checked ? [...value, item.value] : value.filter(part => part !== item.value))} />)}
    <p id={hintId} className={`${SMALL} text-muted-foreground`}>{hint}</p></fieldset>;
}
