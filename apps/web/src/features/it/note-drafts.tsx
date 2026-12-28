'use client';
import { useRef, useState } from 'react';
import { Copy, PenLine, Send } from 'lucide-react';
import { Notice } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Disclosure } from '@/components/ui/disclosure';
import { Badge } from '@/components/ui/status-badge';
import { useToast } from '@/components/ui/toast';
import { errorMessage, mutate } from '@/lib/client-api';

type Kind = 'NOTE' | 'VENDOR';
interface Drafted { kind: Kind; draft: string; sent: string }

/**
 * Section 68 part 2 (AiDraftNoteScreen, AiVendorMessageScreen), built as section 76 slice 5: under a step's Notes, Draft the note
 * and Draft a message to the vendor, from what IT typed there. The workspace masks numbers, emails and names with numbered marks
 * and puts them back in the draft. A note draft fills Notes only on Use as note; a vendor message is copied and sent by IT, outside
 * the workspace. Nothing is saved until the step is saved.
 */
export function NoteDrafts({ checklist, requestId, stepKey }: { checklist: 'SETUP' | 'REMOVAL'; requestId: string; stepKey: string }) {
  const toast = useToast();
  const here = useRef<HTMLDivElement>(null), first = useRef<HTMLButtonElement>(null);
  const [pending, setPending] = useState<Kind | null>(null), [drafted, setDrafted] = useState<Drafted | null>(null), [error, setError] = useState('');
  // The step's Notes box in the same form (named notes), read when a button is pressed and filled on Use as note.
  const notes = () => here.current?.closest('form')?.elements.namedItem('notes') as HTMLTextAreaElement | null;
  async function draft(kind: Kind) {
    const text = notes()?.value.trim() ?? '';
    setDrafted(null);
    if (text.length < 3) { setError('Type what happened in Notes first: Claude drafts from that.'); return; }
    setPending(kind); setError('');
    try {
      const answer = await mutate<{ draft: string; sent: string }>('it/drafts', 'POST', { kind, checklist, requestId, stepKey, text });
      setDrafted({ kind, draft: answer.draft, sent: answer.sent });
    } catch (failure) { setError(errorMessage(failure, 'Claude couldn’t draft this. Try again, or write it yourself.')); }
    finally { setPending(null); }
  }
  function use() {
    const box = notes();
    if (!box || !drafted) return;
    // Set through the element's own setter, then an input event: React's change handlers (the dialog's unsaved-changes guard) see it.
    Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value')?.set?.call(box, drafted.draft);
    box.dispatchEvent(new Event('input', { bubbles: true }));
    box.focus();
    setDrafted(null);
  }
  async function copy() {
    if (!drafted) return;
    try { await navigator.clipboard.writeText(drafted.draft); toast({ title: 'Copied: send it yourself' }); }
    catch { setError('Couldn’t copy. Select the text and copy it yourself.'); }
  }
  return <div ref={here} className="space-y-2">
    <div className="flex flex-wrap gap-2">
      <Button ref={first} type="button" size="sm" variant="outline" disabled={!!pending} onClick={() => void draft('NOTE')}><PenLine aria-hidden="true" />{pending === 'NOTE' ? 'Drafting…' : 'Draft the note'}</Button>
      <Button type="button" size="sm" variant="ghost" disabled={!!pending} onClick={() => void draft('VENDOR')}><Send aria-hidden="true" />{pending === 'VENDOR' ? 'Drafting…' : 'Draft a message to the vendor'}</Button>
    </div>
    <p className="text-sm text-muted-foreground">Claude reads what you typed with numbers, emails and the names the workspace knows masked and numbered ([number 1], [name 1]); the workspace puts them back in the draft. Never type passwords here.</p>
    <Notice message={error} error />
    <p role="status" className="sr-only">{pending ? 'Drafting…' : drafted ? (drafted.kind === 'NOTE' ? 'Note draft ready, below.' : 'Vendor message draft ready, below.') : ''}</p>
    {drafted && <div className="space-y-3 rounded-md border border-primary/30 bg-primary/5 p-3" role="region" aria-label={drafted.kind === 'NOTE' ? 'Note (draft)' : 'Message to the vendor (draft)'}>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-sm font-semibold">{drafted.kind === 'NOTE' ? 'Note (draft)' : 'Message to the vendor (draft)'}</p>
        <Badge tone="info" label="Drafted by Claude · check before using" />
      </div>
      <p className="whitespace-pre-line text-sm leading-6">{drafted.draft}</p>
      {drafted.kind === 'VENDOR' && <p className="text-sm text-muted-foreground">Copy it and send it yourself. Nothing is sent from the workspace.</p>}
      <div className="flex flex-wrap gap-2">
        {drafted.kind === 'NOTE'
          ? <Button type="button" size="sm" variant="outline" onClick={use}>Use as note</Button>
          : <Button type="button" size="sm" variant="outline" onClick={() => void copy()}><Copy aria-hidden="true" />Copy</Button>}
        <Button type="button" size="sm" variant="ghost" onClick={() => { setDrafted(null); first.current?.focus(); }}>Discard</Button>
      </div>
      <Disclosure title="What Claude read"><pre className="whitespace-pre-wrap break-words rounded-md bg-muted p-3 font-mono text-sm leading-6">{drafted.sent}</pre></Disclosure>
    </div>}
  </div>;
}
