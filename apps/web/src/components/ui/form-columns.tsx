import { useId, type ReactNode } from 'react';
import { Card, CardBody, CardHeader } from './card';
import { PendingHint } from './pending-hint';
import { Refusal } from './refusal';

/**
 * A long form in a wide dialog (section 101): titled groups in two columns, one under 1024px. Tab goes down the left column,
 * then the right. A refusal of the whole form stands above both and takes the focus.
 */
export function FormColumns({ left, right, error, answer, reload, pending }: { left: ReactNode; right: ReactNode; error: string; /** A button that answers the refusal, under it. Never type submit: Enter in any field would press it, ahead of the dialog's own. */ answer?: ReactNode; /** The dialog offers Reload in place of its button. */ reload?: boolean; pending: boolean }) {
  return <>
    <div className={error ? 'mb-5 space-y-3' : undefined}><Refusal message={error} reload={reload} />{error && answer}</div>
    <div className="grid grid-cols-1 gap-5 lg:grid-cols-2 lg:items-start"><div className="grid grid-cols-1 gap-5">{left}</div><div className="grid grid-cols-1 gap-5">{right}</div></div>
    <PendingHint pending={pending} className={pending ? 'mt-5' : undefined} />
  </>;
}

/** One group of a long form. A single long field, such as a note, needs no title: it would say the field's label twice. */
export function FormGroup({ title, description, children }: { title?: string; description?: string; children: ReactNode }) {
  const id = useId();
  return <Card role={title ? 'group' : undefined} aria-label={title} aria-describedby={description ? id : undefined}>{title && <CardHeader as="h3" title={title} description={description && <span id={id}>{description}</span>} />}<CardBody className="grid grid-cols-1 gap-4">{children}</CardBody></Card>;
}
