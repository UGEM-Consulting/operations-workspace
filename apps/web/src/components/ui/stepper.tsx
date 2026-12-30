import { Check } from 'lucide-react';
import { cn } from '@/lib/utils';

/** Where a record is in its fixed order of steps. Under 640px it is one line, "Step 2 of 5 · Finding a driver". */
export function Stepper({ steps, current, done = false, label = 'Progress' }: { steps: readonly string[]; current: number; /** The last step is reached: nothing is left. */ done?: boolean; label?: string }) {
  return <>
    <p className="text-sm font-medium sm:hidden">{done ? steps[steps.length - 1] : <><span className="text-muted-foreground">Step {current + 1} of {steps.length} · </span>{steps[current]}</>}</p>
    <ol aria-label={label} className="flex flex-wrap items-center gap-x-3 gap-y-2 max-sm:hidden">
      {steps.map((step, index) => {
        const past = done || index < current, now = !done && index === current;
        return <li key={step} aria-current={now ? 'step' : undefined} className={cn('flex items-center gap-2 text-sm', now ? 'font-semibold' : 'text-muted-foreground')}>
          {index > 0 && <span aria-hidden="true" className={cn('mr-1 h-px w-6 lg:w-12', past || now ? 'bg-foreground' : 'bg-border')} />}
          <span aria-hidden="true" className={cn('grid size-6 shrink-0 place-items-center rounded-full border text-xs', past ? 'border-primary bg-primary text-primary-foreground' : now ? 'border-primary text-primary' : 'border-input')}>{past ? <Check className="size-3.5" /> : index + 1}</span>
          {step}{past && <span className="sr-only"> (done)</span>}
        </li>;
      })}
    </ol>
  </>;
}
