'use client';
import { Alert } from '@/components/ui/alert';
import { Checkbox } from '@/components/ui/field';
import { roleLabel } from '@/components/ui/status-badge';
import { CAN_ALSO_RUN, recoveryGives, recoveryWords, type RecoveryTick } from './run-recoveries';

/** The tick, what it adds, and one line that changes with what is chosen: always on the page, so a screen reader says it when it does. */
export function RunRecoveriesField({ onChange, ...tick }: RecoveryTick & { onChange: (on: boolean) => void }) {
  const words = recoveryWords(tick, roleLabel), offered = CAN_ALSO_RUN.includes(tick.role);
  return <div className={offered || words ? '' : 'sr-only'}>
    {offered && <Checkbox label="Can also run load recoveries" checked={tick.on} aria-describedby="run-recoveries-after" onChange={event => onChange(event.target.checked)}
      description={<>They keep their role. In Load recovery they can also:<ul className="mt-1 list-disc space-y-0.5 pl-4">{recoveryGives(tick.role).map(line => <li key={line}>{line}</li>)}</ul></>} />}
    <div id="run-recoveries-after" role="status">{words && (offered ? <p className="mt-2 ml-7.5 text-[13px] leading-5 text-muted-foreground">{words}</p> : <Alert tone="info"><p>{words}</p></Alert>)}</div>
  </div>;
}
