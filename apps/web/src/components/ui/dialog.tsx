'use client';
import { useEffect, useId, useRef, useState, type ReactNode } from 'react';
import { CircleAlert, TriangleAlert, X } from 'lucide-react';
import { cn } from '@/lib/utils';
import { Button } from './button';
import { useRouter } from 'next/navigation';
import { guardedPush, guardLeaving, leftRecently } from '../back-guard';
import { useKeepWindowOpen } from '../shell-context';

// sm for confirmations, md for forms, lg for document review and signing, wide for a form with cards or something beside it
// (section 100), as wide as an IT task's window. Under 640px every dialog is a full-height sheet.
const sizes = { sm: 'sm:max-w-[440px]', md: 'sm:max-w-[560px]', lg: 'sm:max-w-[720px]', wide: 'sm:max-w-6xl' };

// The page behind stays still while any dialog is open. Counted, because two can close at once in either order: Reload in a
// dialog over a window (section 100).
let openDialogs = 0, scrolling = '';
function holdPage() {
  if (!openDialogs++) scrolling = document.body.style.overflow;
  document.body.style.overflow = 'hidden';
  return () => { if (!--openDialogs) document.body.style.overflow = scrolling; };
}

/** Native modal semantics, focus restoration and one consistent discard guard. A tone makes it an alert dialog with an icon. */
export function Dialog({ open, onClose, title, description, describedBy, size = 'md', tone, busy = false, protectChanges = true, changed = false, closeLabel = 'Cancel', focusTitle = false, onAsk, status, actions, children }: {
  open: boolean; onClose: () => void; title: string; description?: ReactNode; /** Ids of the text inside that must be heard as it opens, when no field links it. */ describedBy?: string; size?: keyof typeof sizes; tone?: 'danger' | 'warning';
  busy?: boolean; protectChanges?: boolean; /** Holds changes made before it opened (an earlier step of the same form), so closing asks from the start. */ changed?: boolean; closeLabel?: string; /** Opens with focus on the title, not the first field, when what the dialog says must be heard first. */ focusTitle?: boolean; /** Back or a link was stopped to ask about the changes: closes a dialog open over this one, which would hide the question. */ onAsk?: () => void; /** With size wide: a line in the footer, beside the main button, read out as it changes. */ status?: ReactNode; actions?: ReactNode; children: ReactNode;
}) {
  useKeepWindowOpen(open && busy);
  const ref = useRef<HTMLDialogElement>(null);
  const heading = useRef<HTMLHeadingElement>(null);
  const keep = useRef<HTMLButtonElement>(null);
  // The field typed in last: Keep editing goes back to it, not to the top of a long form.
  const lastField = useRef<HTMLElement | null>(null), kept = useRef(false);
  const router = useRouter(), wide = size === 'wide', whenAsked = useRef(onAsk);
  useEffect(() => { whenAsked.current = onAsk; });
  const [typed, setDirty] = useState(false);
  const dirty = typed || changed;
  const [discard, setDiscard] = useState(false);
  // The Back or link the Discard question stopped: Discard changes carries it out. waiting: it came during a save, and
  // is asked once the save is over (once only), if the dialog is still open with changes.
  const [leaving, setLeaving] = useState<{ href: string; retry?: () => void; waiting: boolean } | null>(null);
  const discarded = useRef(false);
  // Each opening starts clean: nothing changed, nothing asked, nothing waiting (a dialog kept on the page reopens as new).
  const [shown, setShown] = useState(open);
  if (shown !== open) { setShown(open); setDirty(false); setDiscard(false); setLeaving(null); }
  const [wasBusy, setWasBusy] = useState(busy);
  if (wasBusy !== busy) {
    setWasBusy(busy);
    if (!busy && leaving?.waiting) { if (dirty && protectChanges) { setLeaving({ ...leaving, waiting: false }); setDiscard(true); } else setLeaving(null); }
  }
  const asking = discard;
  const id = useId();
  useEffect(() => {
    if (!open) return;
    discarded.current = false;
    const dialog = ref.current;
    const trigger = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    dialog?.showModal();
    const letGo = holdPage();
    const first = dialog?.querySelector<HTMLElement>('input:not([type="hidden"]):not([disabled]), select:not([disabled]), textarea:not([disabled])');
    (focusTitle ? heading.current : first ?? heading.current)?.focus();
    return () => { dialog?.close(); letGo(); trigger?.focus(); };
  }, [open, focusTitle]);
  useEffect(() => {
    if (asking) keep.current?.focus();
    else if (kept.current) {
      kept.current = false; lastField.current?.focus();
      // Gone, hidden or disabled since: the title.
      if (document.activeElement !== lastField.current) heading.current?.focus();
    }
  }, [asking]);
  useEffect(() => {
    if (!open || !dirty || !protectChanges) return;
    const warn = (event: BeforeUnloadEvent) => { if (!leftRecently()) event.preventDefault(); };
    window.addEventListener('beforeunload', warn);
    // Back, Forward and links that leave the page show the same question in the dialog, before any page's question
    // (modal); Discard changes closes it and the page stays. While it saves they wait, saying so, and ask once it's done.
    const stopBack = guardLeaving((href, retry) => {
      if (discarded.current) return true;
      setLeaving({ href, retry, waiting: busy });
      if (!busy) { setDiscard(true); whenAsked.current?.(); }
      return false;
    }, true);
    return () => { window.removeEventListener('beforeunload', warn); stopBack(); };
  }, [open, dirty, protectChanges, busy]);
  // Closes, then carries out the Back or link that was stopped, if any (the page's own guards are still asked).
  function discardChanges() {
    const stopped = leaving;
    discarded.current = true; setLeaving(null); onClose();
    if (!stopped) return;
    setTimeout(() => { if (stopped.retry) stopped.retry(); else guardedPush(href => router.push(href), stopped.href); }, 0);
  }
  function close() {
    if (busy) return;
    if (dirty && protectChanges) { setLeaving(null); setDiscard(true); return; }
    onClose();
  }
  if (!open) return null;
  const Icon = tone === 'danger' ? CircleAlert : TriangleAlert;
  return <dialog ref={ref} role={tone ? 'alertdialog' : undefined} aria-labelledby={`${id}-title`} aria-describedby={[description && `${id}-description`, describedBy].filter(Boolean).join(' ') || undefined}
    // Esc is taken here, before the browser's own: a page may stop that only once per click or typed key, and a second Esc would
    // close the dialog with no question and leave the page locked. onCancel is for the other ways (a phone's Back gesture).
    onKeyDown={event => { if (event.key !== 'Escape' || event.defaultPrevented || event.nativeEvent.isComposing) return; event.preventDefault(); event.stopPropagation(); close(); }}
    // Its own only: a file field inside sends a cancel too, when the computer's file window is closed with nothing chosen.
    onCancel={event => { if (event.target !== event.currentTarget) return; event.preventDefault(); close(); }}
    // text-left: a dialog opened from a right-aligned table cell (row actions) would otherwise inherit that alignment.
    className={cn('fixed inset-0 m-auto h-dvh max-h-dvh w-full max-w-none flex-col border-0 bg-card p-0 text-left text-card-foreground shadow-lg backdrop:bg-overlay open:flex sm:h-fit sm:max-h-[90dvh] sm:w-[calc(100%_-_2rem)] sm:rounded-lg sm:border', sizes[size])}>
    <div className="flex shrink-0 items-start justify-between gap-4 border-b px-4 py-4 sm:px-6">
      {tone && <span aria-hidden="true" className={cn('grid size-9 shrink-0 place-items-center rounded-full', tone === 'danger' ? 'bg-danger-background text-danger' : 'bg-warning-background text-warning')}><Icon className="size-5" /></span>}
      <div className="min-w-0 flex-1"><h2 ref={heading} tabIndex={-1} id={`${id}-title`} className="text-[17px] font-semibold leading-6 outline-none [overflow-wrap:anywhere]">{title}</h2>{description && <p id={`${id}-description`} className="mt-1 text-sm leading-6 text-muted-foreground">{description}</p>}</div>
      <Button type="button" variant="ghost" size="icon" className="shrink-0" disabled={busy} aria-label={`Close ${title.toLowerCase()}`} onClick={close}><X aria-hidden="true" className="size-5" /></Button>
    </div>
    <div className={cn('relative min-h-0 flex-1 overflow-y-auto px-4 py-5 sm:px-6 [&:has(>fieldset:only-child:empty)]:py-0 [&:has(>fieldset:only-child>.sr-only:only-child)]:py-0', wide && 'bg-background')} aria-busy={busy}>
      {leaving?.waiting && busy && <p role="status" className="mb-5 text-sm text-muted-foreground">Saving. You can leave once it’s done.</p>}
      {asking && <div role="alert" className="mb-5 space-y-3 rounded-md border border-warning-border bg-warning-background p-4 text-sm"><p className="font-semibold">Discard unsaved changes?</p><p>Your changes have not been saved.</p><div className="flex flex-wrap gap-3"><Button ref={keep} type="button" variant="outline" onClick={() => { kept.current = true; setDiscard(false); setLeaving(null); }}>Keep editing</Button><Button type="button" variant="destructive" onClick={discardChanges}>Discard changes</Button></div></div>}
      {/* Links that leave the page ask through back-guard.ts, like every other way out; new tabs, phone and email links lose nothing. */}
      <fieldset disabled={busy || asking} className="min-w-0" onFocusCapture={event => { if (event.target instanceof HTMLElement) lastField.current = event.target; }} onChangeCapture={() => setDirty(true)}>
        {children}
      </fieldset>
    </div>
    {/* Wide, a phone keeps both buttons in one row under the status: the form needs the height. */}
    <div className={cn('flex shrink-0 gap-3 border-t bg-card px-4 py-4 sm:flex-row sm:items-center sm:justify-between sm:px-6', wide ? 'flex-wrap items-center' : 'flex-col-reverse')}><Button type="button" variant="outline" className={wide ? 'sm:mr-auto' : undefined} disabled={busy} onClick={close}>{closeLabel}</Button>
      {wide && status !== undefined && <span role="status" className="text-sm max-sm:order-first max-sm:basis-full">{status}</span>}
      <fieldset disabled={busy || asking} className={cn('min-w-0 [&_button]:w-full sm:[&_button]:w-auto', wide && 'max-sm:flex-1')}>{actions}</fieldset></div>
  </dialog>;
}
