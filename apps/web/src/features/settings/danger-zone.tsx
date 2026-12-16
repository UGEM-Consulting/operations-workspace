'use client';
import { useId, type ReactNode } from 'react';
import { Button } from '@/components/ui/button';
import { usePageForm } from './save-bar';

/**
 * Section 78: a Settings page's Danger zone, last on the page, for changes that reach people or systems outside it. Each row
 * has its own button whose dialog says what happens, and applies at once; none is part of the save bar.
 */
export function DangerZone({ description, children }: { description: string; children: ReactNode }) {
  const titleId = useId();
  return <section aria-labelledby={titleId} className="rounded-lg border border-danger bg-card">
    <div className="px-4 pb-2 pt-4 sm:px-5"><h2 id={titleId} className="text-base font-semibold text-danger">Danger zone</h2><p className="mt-0.5 text-sm text-muted-foreground">{description}</p></div>
    {children}
  </section>;
}

/**
 * One danger action. `blocked` is why it can't be used now (the API refuses the same); while the page has unsaved changes the
 * row waits, since its action and the form often save to the same record, and offers Save changes right there.
 */
export function DangerRow({ id, title, state, text, action, onAction, blocked, shared = true }: { id?: string; title: string; state: ReactNode; text: ReactNode; action: string; onAction: () => void; blocked?: string | null;
  /** Whether this action saves to the same record as the page's form (then the wait says so). */ shared?: boolean }) {
  const { pageDirty, saveNow } = usePageForm();
  const reasonId = useId();
  const reason = pageDirty ? (shared ? 'Save or discard your changes first: this and the form change the same settings.' : 'Save or discard your changes first.') : blocked ?? null;
  return <div id={id} className="flex flex-wrap items-center justify-between gap-3 border-t border-border px-4 py-4 sm:px-5">
    <div className="min-w-0 flex-1 basis-80">
      <p className="flex flex-wrap items-center gap-2 text-sm font-medium">{title}{state}</p>
      <p className="mt-0.5 text-sm text-muted-foreground">{text}</p>
      {reason && <div className="mt-2 flex flex-wrap items-center gap-2"><p id={reasonId} className="text-sm text-warning">{reason}</p>{pageDirty && <Button size="sm" variant="outline" onClick={saveNow}>Save changes</Button>}</div>}
    </div>
    <Button size="sm" variant="destructive" disabled={!!reason} aria-describedby={reason ? reasonId : undefined} onClick={onAction}>{action}</Button>
  </div>;
}
