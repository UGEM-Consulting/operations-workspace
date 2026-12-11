'use client';
import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { createPortal } from 'react-dom';
import { Archive, KeyRound, PauseCircle, RotateCcw, UserPlus } from 'lucide-react';
import { Alert } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { CopyButton } from '@/components/ui/copy-button';
import { Dialog } from '@/components/ui/dialog';
import { Input } from '@/components/ui/field';
import { useUnsavedChanges } from '@/components/shell-context';
import { errorMessage, mutate } from '@/lib/client-api';
import type { GoogleCheck } from './types';

/**
 * Section 71 part 3, one-click actions on IT's checklists (GoogleCreateUserScreen, GooglePasswordOnceScreen,
 * GoogleRemovalActionsScreen, GoogleArchiveConfirmScreen, GoogleActionFailedScreen, GoogleRestoreScreen,
 * GoogleKeptAccountScreen). A button under the Google Workspace step; it asks first, the API does it in Google, and the step
 * is then marked Completed through the usual task route (a kept email's step stays IT's to update). Temporary passwords are
 * shown once, here only, and never stored.
 */
type Kind = 'create' | 'restore' | 'close' | 'reset';
const WARNING = 'Leave without copying this password? It can’t be shown again.';
const ACTION_WORDS: Record<string, string> = { CREATE: 'Created in Google', RESTORE: 'Restored in Google', ARCHIVE: 'Archived in Google', SUSPEND: 'Suspended in Google', NEW_PASSWORD: 'Signed out and given a new password in Google' };

/** A GOOGLE_ACTION entry in a checklist's activity. */
export function googleActionTitle(metadata: Record<string, unknown>) {
  const what = ACTION_WORDS[String(metadata.action)] ?? 'Changed in Google';
  if (metadata.result === 'FAILED') return `${what.replace(' in Google', '')} in Google: didn’t work (${String(metadata.code ?? 'failed')}), nothing changed`;
  if (metadata.result === 'PARTLY') return `${what}: done in part, ${String(metadata.failed ?? 'a part').toLowerCase().replace(/_/g, ' ')} didn’t work`;
  return what;
}

function PasswordOnce({ email, password, onClose }: { email: string; password: string; onClose: () => void }) {
  const [copied, setCopied] = useState(false);
  useUnsavedChanges(!copied, WARNING);
  const close = () => { if (copied || window.confirm(WARNING)) onClose(); };
  return <Dialog open onClose={close} protectChanges={false} closeLabel="Close" title="Temporary password" description={`For ${email}. They change it the first time they sign in to Google.`}
    actions={<Button type="button" onClick={close}>I’ve copied it</Button>}>
    <div className="space-y-3">
      <div className="flex flex-wrap items-center gap-2"><p className="min-w-0 flex-1 break-all rounded-md bg-muted px-3 py-2 font-mono text-[15px]">{password}</p><CopyButton text={password} label="Copy" size="sm" onCopied={() => setCopied(true)} /></div>
      <Alert tone="warning" title="You won’t see this password again"><p>It isn’t stored, logged or emailed. Give it to them privately, not in a group chat.</p></Alert>
    </div>
  </Dialog>;
}

export function GoogleActionButtons({ check, kind, requestId, version }: { check: GoogleCheck | null | undefined; kind: 'setup' | 'removal'; requestId: string; version: number }) {
  const router = useRouter();
  const offers = check?.actions;
  const [open, setOpen] = useState<Kind | null>(null), [busy, setBusy] = useState(false), [error, setError] = useState<string | null>(null);
  const [givenName, setGivenName] = useState(offers?.create?.givenName ?? ''), [familyName, setFamilyName] = useState(offers?.create?.familyName ?? '');
  const [shown, setShown] = useState<{ email: string; password: string } | null>(null), [note, setNote] = useState<string | null>(null);
  if (!offers) return null;
  if (offers.waiting) return <span className="mt-1.5 block text-[13px] text-muted-foreground">{offers.waiting === 'LICENSES' ? 'Create in Google waits for an administrator to confirm licenses in Settings › Google Workspace.'
    : offers.waiting === 'SCHEDULED' ? 'The Google buttons appear on their last day.' : 'Delete stays by hand for now: do it in the Admin console, then update the step.'}</span>;
  if (!offers.create && !offers.restore && !offers.close && !offers.reset) return null;

  // The step is then marked Completed through the usual route; if that fails, the change in Google still stands.
  async function completeStep(emailDone?: string) {
    try { await mutate(kind === 'setup' ? `it/onboarding/${requestId}/tasks/GOOGLE_WORKSPACE` : `it/removals/${requestId}/tasks/GOOGLE_WORKSPACE`, 'PATCH', { version, status: 'COMPLETED', ...(emailDone ? { emailDone } : {}) }); }
    catch { setNote('Done in Google. The step couldn’t be marked Completed here: update it as usual.'); }
  }
  async function run(which: Kind) {
    setBusy(true); setError(null);
    try {
      if (which === 'create') { const done = await mutate<{ email: string; password: string }>(`google/actions/setup/${requestId}/create`, 'POST', { givenName: givenName.trim(), familyName: familyName.trim() }); await completeStep(); setShown(done); }
      else if (which === 'restore') { const done = await mutate<{ email: string; password: string }>(`google/actions/setup/${requestId}/restore`, 'POST', {}); await completeStep(); setShown(done); }
      else if (which === 'close') { const done = await mutate<{ emailDone: string }>(`google/actions/removal/${requestId}/close`, 'POST', { action: offers!.close!.action }); await completeStep(done.emailDone); router.refresh(); }
      else { const done = await mutate<{ email: string; password: string }>(`google/actions/removal/${requestId}/new-password`, 'POST', {}); setShown(done); }
      setOpen(null);
    } catch (failure) { setError(errorMessage(failure, 'Google didn’t do it. Nothing was changed.')); router.refresh(); }
    finally { setBusy(false); }
  }
  const close = offers.close, archive = close?.action === 'ARCHIVE';
  const dialog = !open ? null : open === 'create' && offers.create ? { title: 'Create the account in Google', description: `${offers.create.email}, in ${offers.create.unit}. They change the password the first time they sign in.`, action: 'Create in Google',
      body: <div className="grid gap-3 sm:grid-cols-2"><Input id="google-given" label="First name" value={givenName} maxLength={60} onChange={event => setGivenName(event.currentTarget.value)} /><Input id="google-family" label="Last name" value={familyName} maxLength={60} onChange={event => setFamilyName(event.currentTarget.value)} />
        <p className="text-[13px] text-muted-foreground sm:col-span-2">A license comes with the unit. The Dispatch group stays by hand: add them in the Admin console and tick its step.</p></div> }
    : open === 'restore' && offers.restore ? { title: 'Restore the account in Google', description: `${offers.restore.email} comes back to ${offers.restore.unit} with a new temporary password.`, action: 'Restore in Google',
      body: <p className="text-[13px] text-muted-foreground">Apps they gave access to, and app passwords, stay removed: they grant access again. If their Drive files were moved to their manager, move them back by hand.</p> }
    : open === 'close' && close ? { title: `${archive ? 'Archive' : 'Suspend'} ${close.email}?`, description: 'What the manager chose. This runs in Google now.', action: `${archive ? 'Archive' : 'Suspend'} in Google`,
      body: <ul className="list-disc space-y-1 pl-5 text-[13px] text-muted-foreground"><li>Signs them out everywhere, removes app passwords and the apps they gave access to.</li><li>{archive ? 'Archives the account (email and files kept, an Archived User license)' : 'Suspends the account (email and files kept)'} and moves it to /Leavers.</li><li>Forwarding stays by hand: set the routing rule in the Admin console if the manager asked for it.</li></ul> }
    : open === 'reset' && offers.reset ? { title: 'Sign out and set a new password', description: `${offers.reset.email} stays active in its unit for whoever uses it now.`, action: 'Sign out and set a new password',
      body: <p className="text-[13px] text-muted-foreground">Signs them out everywhere and sets a temporary password, changed at the next sign-in. Give it to the person it was handed to.</p> }
    : null;
  return <span className="mt-2 flex flex-wrap items-center gap-2">
    {offers.create && <Button size="sm" variant="outline" onClick={() => { setError(null); setOpen('create'); }}><UserPlus aria-hidden="true" className="size-4" />Create in Google</Button>}
    {offers.restore && <Button size="sm" variant="outline" onClick={() => { setError(null); setOpen('restore'); }}><RotateCcw aria-hidden="true" className="size-4" />Restore in Google</Button>}
    {close && <Button size="sm" variant="outline" onClick={() => { setError(null); setOpen('close'); }}>{archive ? <Archive aria-hidden="true" className="size-4" /> : <PauseCircle aria-hidden="true" className="size-4" />}{archive ? 'Archive in Google' : 'Suspend in Google'}</Button>}
    {offers.reset && <Button size="sm" variant="outline" onClick={() => { setError(null); setOpen('reset'); }}><KeyRound aria-hidden="true" className="size-4" />Sign out and set a new password</Button>}
    {error && !open && <span role="alert" className="text-xs text-danger">{error}</span>}
    {note && <span role="status" className="text-xs text-muted-foreground">{note}</span>}
    {/* The step's line is a paragraph, so dialogs go to the page's body (only after a click, never in the server's HTML). */}
    {dialog && createPortal(<Dialog open onClose={() => setOpen(null)} busy={busy} title={dialog.title} description={dialog.description}
      actions={<Button disabled={busy || (open === 'create' && (!givenName.trim() || !familyName.trim()))} onClick={() => void run(open!)}>{busy ? 'Working in Google…' : dialog.action}</Button>}>
      <div className="space-y-3">{dialog.body}{error && <Alert tone="danger" title="Google didn’t do it"><p>{error}</p></Alert>}</div>
    </Dialog>, document.body)}
    {shown && createPortal(<PasswordOnce email={shown.email} password={shown.password} onClose={() => { setShown(null); router.refresh(); }} />, document.body)}
  </span>;
}
