'use client';
import { useEffect, useId, useRef, useState, type ReactNode } from 'react';
import { CircleAlert, TriangleAlert, X } from 'lucide-react';
import { cn } from '@/lib/utils';
import { Button } from './button';
import { guardLeaving, leftRecently } from '../back-guard';

// sm for confirmations, md for forms, lg for document review and signing. Under 640px every dialog is a full-height sheet.
const sizes = { sm: 'sm:max-w-[440px]', md: 'sm:max-w-[560px]', lg: 'sm:max-w-[720px]' };

/** Native modal semantics, focus restoration and one consistent discard guard. A tone makes it an alert dialog with an icon. */
export function Dialog({ open, onClose, title, description, size = 'md', tone, busy = false, protectChanges = true, closeLabel = 'Cancel', actions, children }: {
  open: boolean; onClose: () => void; title: string; description?: string; size?: keyof typeof sizes; tone?: 'danger' | 'warning';
  busy?: boolean; protectChanges?: boolean; closeLabel?: string; actions?: ReactNode; children: ReactNode;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  const heading = useRef<HTMLHeadingElement>(null);
  const keep = useRef<HTMLButtonElement>(null);
  const [dirty, setDirty] = useState(false);
  const [discard, setDiscard] = useState(false);
  // Back or a link that leaves while it saves: asked once the save is over, if the dialog is still open with changes.
  const [leftWhileBusy, setLeftWhileBusy] = useState(false);
  const asking = discard || (leftWhileBusy && !busy && dirty);
  const id = useId();
  useEffect(() => {
    if (!open) return;
    const dialog = ref.current;
    const trigger = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    const overflow = document.body.style.overflow;
    dialog?.showModal();
    document.body.style.overflow = 'hidden';
    const first = dialog?.querySelector<HTMLElement>('input:not([type="hidden"]):not([disabled]), select:not([disabled]), textarea:not([disabled])');
    (first ?? heading.current)?.focus();
    return () => { dialog?.close(); document.body.style.overflow = overflow; trigger?.focus(); };
  }, [open]);
  useEffect(() => { if (asking) keep.current?.focus(); }, [asking]);
  useEffect(() => {
    if (!open || !dirty || !protectChanges) return;
    const warn = (event: BeforeUnloadEvent) => { if (!leftRecently()) event.preventDefault(); };
    window.addEventListener('beforeunload', warn);
    // Back, Forward and links that leave the page show the same question in the dialog, before any page's question
    // (modal); Discard changes closes it and the page stays. While it saves they wait, saying so, and ask once it's done.
    const stopBack = guardLeaving(() => { if (busy) setLeftWhileBusy(true); else setDiscard(true); return false; }, true);
    return () => { window.removeEventListener('beforeunload', warn); stopBack(); };
  }, [open, dirty, protectChanges, busy]);
  function close() {
    if (busy) return;
    if (dirty && protectChanges) { setDiscard(true); return; }
    onClose();
  }
  if (!open) return null;
  const Icon = tone === 'danger' ? CircleAlert : TriangleAlert;
  return <dialog ref={ref} role={tone ? 'alertdialog' : undefined} aria-labelledby={`${id}-title`} aria-describedby={description ? `${id}-description` : undefined}
    onCancel={event => { event.preventDefault(); close(); }}
    // text-left: a dialog opened from a right-aligned table cell (row actions) would otherwise inherit that alignment.
    className={cn('fixed inset-0 m-auto h-dvh max-h-dvh w-full max-w-none flex-col border-0 bg-card p-0 text-left text-card-foreground shadow-lg backdrop:bg-overlay open:flex sm:h-fit sm:max-h-[90dvh] sm:w-[calc(100%_-_2rem)] sm:rounded-lg sm:border', sizes[size])}>
    <div className="flex shrink-0 items-start justify-between gap-4 border-b px-4 py-4 sm:px-6">
      {tone && <span aria-hidden="true" className={cn('grid size-9 shrink-0 place-items-center rounded-full', tone === 'danger' ? 'bg-danger-background text-danger' : 'bg-warning-background text-warning')}><Icon className="size-5" /></span>}
      <div className="min-w-0 flex-1"><h2 ref={heading} tabIndex={-1} id={`${id}-title`} className="text-[17px] font-semibold leading-6 outline-none">{title}</h2>{description && <p id={`${id}-description`} className="mt-1 text-sm leading-6 text-muted-foreground">{description}</p>}</div>
      <Button type="button" variant="ghost" size="icon" className="shrink-0" disabled={busy} aria-label={`Close ${title.toLowerCase()}`} onClick={close}><X aria-hidden="true" className="size-5" /></Button>
    </div>
    <div className="min-h-0 flex-1 overflow-y-auto px-4 py-5 sm:px-6" aria-busy={busy}>
      {leftWhileBusy && busy && <p role="status" className="mb-5 text-sm text-muted-foreground">Saving. You can leave once it’s done.</p>}
      {asking && <div role="alert" className="mb-5 space-y-3 rounded-md border border-warning-border bg-warning-background p-4 text-sm"><p className="font-semibold">Discard unsaved changes?</p><p>Your changes have not been saved.</p><div className="flex flex-wrap gap-3"><Button ref={keep} type="button" variant="outline" onClick={() => { setDiscard(false); setLeftWhileBusy(false); heading.current?.focus(); }}>Keep editing</Button><Button type="button" variant="destructive" onClick={onClose}>Discard changes</Button></div></div>}
      {/* Links that leave the page ask through back-guard.ts, like every other way out; new tabs, phone and email links lose nothing. */}
      <fieldset disabled={busy || asking} className="min-w-0" onChangeCapture={() => setDirty(true)}>
        {children}
      </fieldset>
    </div>
    <div className="flex shrink-0 flex-col-reverse gap-3 border-t bg-card px-4 py-4 sm:flex-row sm:items-center sm:justify-between sm:px-6"><Button type="button" variant="outline" disabled={busy} onClick={close}>{closeLabel}</Button><fieldset disabled={busy || asking} className="min-w-0 [&_button]:w-full sm:[&_button]:w-auto">{actions}</fieldset></div>
  </dialog>;
}
