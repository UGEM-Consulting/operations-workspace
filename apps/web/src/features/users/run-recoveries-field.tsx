'use client';
import { Checkbox } from '@/components/ui/field';
import { roleLabel } from '@/components/ui/status-badge';
import { CAN_ALSO_RUN, recoveryGives, recoveryWords, type RecoveryTick } from './run-recoveries';

/** The tick, what it adds, and one line that changes with what is chosen: always on the page, so a screen reader says it when it does. */
export function RunRecoveriesField({ onChange, ...tick }: RecoveryTick & { onChange: (on: boolean) => void }) {
  const words = recoveryWords(tick, roleLabel), offered = CAN_ALSO_RUN.includes(tick.role);
  return <div className={offered || words ? 'grid gap-2' : 'sr-only'}>
    {offered && <Checkbox label="Can also run load recoveries" checked={tick.on} aria-describedby="run-recoveries-after" onChange={event => onChange(event.target.checked)}
      description={<>They keep their role. In Load recovery they can also:<ul className="mt-1 list-disc space-y-0.5 pl-4">{recoveryGives(tick.role).map(line => <li key={line}>{line}</li>)}</ul></>} />}
    <p id="run-recoveries-after" role="status" className={offered ? 'pl-7 text-[13px] leading-5 text-muted-foreground empty:hidden' : 'rounded-md border border-border bg-muted p-3 text-sm leading-6 empty:hidden'}>{words}</p>
  </div>;
}
