'use client';
import { useEffect, useRef, useState } from 'react';
import { Alert } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Dialog } from '@/components/ui/dialog';
import { Textarea } from '@/components/ui/field';

const WHO_SEES = 'IT and administrators see it. Never a password.';
/**
 * Why an account is left as it is: Mark as known on both compare pages, and Keep it on on the Accounts register (section 99, slice 9).
 * The button waits for a reason, and closing with one typed asks first. error: under Why, which gets the focus. refused: what was
 * asked about changed meanwhile, so there is only Close.
 */
export function MarkDialog({ title, description, text, action, ask, busy, error, refused, onSave, onClose }: {
  title: string; description: string; text?: string; action: string; /** What to write, before who sees it. */ ask?: string; busy: boolean; error: string; refused?: string | null; onSave: (note: string) => void; onClose: () => void;
}) {
  const [note, setNote] = useState(''), box = useRef<HTMLDivElement>(null);
  // The save button was off while it saved, so it lost the focus: to Why, or to Close when nothing else is left.
  useEffect(() => { if (error) box.current?.querySelector('textarea')?.focus(); }, [error]);
  useEffect(() => { if (refused) [...box.current?.closest('dialog')?.querySelectorAll<HTMLElement>('button') ?? []].pop()?.focus(); }, [refused]);
  return <Dialog open size="sm" onClose={onClose} busy={busy} protectChanges={!refused} closeLabel={refused ? 'Close' : 'Cancel'} title={title} description={description} describedBy={text && !refused ? 'mark-says' : undefined}
    actions={refused ? undefined : <Button disabled={busy || !note.trim()} onClick={() => onSave(note.trim())}>{busy ? 'Saving…' : action}</Button>}>
    <div ref={box} className="space-y-3">{refused ? <Alert tone="danger" title="Nothing was saved" role="alert">{refused}</Alert> : <>
      {text && <p id="mark-says" className="text-sm">{text}</p>}
      <Textarea id="mark-note" label="Why" rows={3} maxLength={500} value={note} onChange={event => setNote(event.currentTarget.value)} hint={`${ask ? `${ask} ` : ''}${WHO_SEES}`} error={error || undefined} />
    </>}</div>
  </Dialog>;
}
