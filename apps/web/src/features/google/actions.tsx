'use client';
import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { createPortal } from 'react-dom';
import { Archive, KeyRound, PauseCircle, RotateCcw, Trash2, UserPlus } from 'lucide-react';
import { Alert } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { CopyButton } from '@/components/ui/copy-button';
import { Dialog } from '@/components/ui/dialog';
import { Input, RadioGroup } from '@/components/ui/field';
import { useUnsavedChanges } from '@/components/shell-context';
import { errorMessage, mutate, readApi } from '@/lib/client-api';
import { possessive, type GoogleCheck } from './types';

/**
 * Section 71 part 3, one-click actions on IT's checklists (GoogleCreateUserScreen, GooglePasswordOnceScreen,
 * GoogleRemovalActionsScreen, GoogleArchiveConfirmScreen, GoogleActionFailedScreen, GoogleRestoreScreen,
 * GoogleKeptAccountScreen). A button under the Google Workspace step; it asks first, the API does it in Google, and the step
 * is then marked Completed through the usual task route (a kept email's step stays IT's to update). Temporary passwords are
 * shown once, here only, and never stored.
 */
type Kind = 'create' | 'restore' | 'close' | 'reset' | 'delete';
const WARNING = 'Leave without copying this password? It can’t be shown again.';
const ACTION_WORDS: Record<string, string> = { CREATE: 'Created in Google', RESTORE: 'Restored in Google', ARCHIVE: 'Archived in Google', SUSPEND: 'Suspended in Google', NEW_PASSWORD: 'Signed out and given a new password in Google', DELETE: 'Deleted in Google', MOVE_FILES: 'Suspended in Google; their Drive files are moving to the manager, deletion follows', TRANSFER: 'Google finished moving their Drive files' };
/** What was tried, for entries where it didn't happen (never "Archived in Google: didn't work", which reads as archived). */
const TRIED_WORDS: Record<string, string> = { CREATE: 'Create in Google', RESTORE: 'Restore in Google', ARCHIVE: 'Archive in Google', SUSPEND: 'Suspend in Google', NEW_PASSWORD: 'New password in Google', DELETE: 'Delete in Google', MOVE_FILES: 'Moving their Drive files', TRANSFER: 'Moving their Drive files' };
const SKIPPED_WORDS: Record<string, string> = { SIGNED_OUT: 'sign-out', APP_PASSWORDS: 'app passwords', APP_ACCESS: 'app access' };

/** A GOOGLE_ACTION entry in a checklist's activity. */
export function googleActionTitle(metadata: Record<string, unknown>) {
  // Section 75: History names the Google account's domain (an MC's own Google, or the main company's); older entries have none.
  const domain = typeof metadata.domain === 'string' ? metadata.domain : null, mc = typeof metadata.mc === 'string' ? metadata.mc : null;
  const account = mc ? `${possessive(mc)} Google (${domain})` : `Google (${domain})`;
  const where = (words: string) => !domain ? words : words.includes(' in Google') ? words.replace(' in Google', ` in ${account}`) : `${words}, ${account}`;
  return where(actionTitle(metadata));
}
function actionTitle(metadata: Record<string, unknown>) {
  const what = ACTION_WORDS[String(metadata.action)] ?? 'Changed in Google', tried = TRIED_WORDS[String(metadata.action)] ?? 'A change in Google';
  const code = `${String(metadata.code ?? 'failed')}${metadata.reason ? `, ${String(metadata.reason)}` : ''}`;
  // Google gave no readable answer and didn't show the change when read again: nobody can say whether it was done.
  if (metadata.result === 'UNKNOWN') return `${tried}: not confirmed (no answer from Google)`;
  if (metadata.result === 'FAILED') return `${tried} didn’t work (${code}), nothing changed`;
  if (metadata.result === 'PARTLY') return `${tried}: done in part, ${String(metadata.failed ?? 'a part').toLowerCase().replace(/_/g, ' ')} didn’t work (${code})`;
  const skipped = Array.isArray(metadata.skipped) ? metadata.skipped.map(part => SKIPPED_WORDS[String(part)] ?? String(part).toLowerCase()) : [];
  return skipped.length ? `${what} (Google refused the ${skipped.join(', ')}: skipped)` : what;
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

/**
 * onSaved takes the checklist the task route answers with, so the page shows the step done and keeps its version current
 * (a later Update never meets a stale version). lastOpen: this is the checklist's last open step, so finishing it would
 * finish the whole checklist (notices, a new hire made active): IT does that through Update, as usual, never as a side effect.
 */
export function GoogleActionButtons<T>({ check, kind, requestId, version, lastOpen, onSaved }: { check: GoogleCheck | null | undefined; kind: 'setup' | 'removal'; requestId: string; version: number; lastOpen: boolean; onSaved: (saved: T) => void }) {
  const router = useRouter();
  const offers = check?.actions;
  const [open, setOpen] = useState<Kind | null>(null), [busy, setBusy] = useState(false), [error, setError] = useState<string | null>(null);
  const [givenName, setGivenName] = useState(''), [familyName, setFamilyName] = useState(''), [typed, setTyped] = useState(''), [restoreBy, setRestoreBy] = useState(''), [files, setFiles] = useState<'MOVE' | 'DELETE'>('DELETE');
  const [shown, setShown] = useState<{ email: string; password: string } | null>(null), [note, setNote] = useState<string | null>(null);
  // The one-time password is drawn whatever the step offers now: after Create or Restore the step is completed and the page
  // refreshed, so nothing is offered any more, and the password must not go with the buttons before it is copied.
  const password = shown && createPortal(<PasswordOnce email={shown.email} password={shown.password} onClose={() => { setShown(null); router.refresh(); }} />, document.body);
  const status = note && <span role="status" className="text-xs text-muted-foreground">{note}</span>;
  // Section 75: an MC's email acts in that MC's own Google account, and the dialogs say so.
  const mc = check?.account?.mcName ?? null, google = mc ? `${possessive(mc)} Google` : 'Google';
  if (!offers || (!offers.waiting && !offers.create && !offers.restore && !offers.close && !offers.reset && !offers.delete)) return password || status ? <span className="mt-2 flex flex-wrap items-center gap-2">{status}{password}</span> : null;
  if (offers.waiting) return <span className="mt-1.5 block text-[13px] text-muted-foreground">{offers.waiting === 'LICENSES' ? `Create in Google waits for an administrator to confirm licenses in Settings › Google Workspace${mc ? ` (${possessive(mc)} connection)` : ''}.`
    : offers.waiting === 'SCHEDULED' ? 'The Google buttons appear on their last day.'
    : offers.waiting === 'DELETED' ? 'Google no longer has this account. Restore it in the Admin console (Users › Recently deleted, within 20 days of deleting), then check Google again. Creating it again would lose its email and files.'
    : offers.waiting === 'MOVING' ? 'Google is moving their Drive files to the manager: Delete now follows on the follow-up when it’s finished.'
    : offers.waiting === 'SHARED' ? 'Others here still use this email, so it isn’t deleted from here: delete it in the Admin console once they don’t, then update the step.'
    : `Delete stays by hand: do it in ${mc ? `${possessive(mc)}` : 'the'} Admin console, then update the step.`}{status && <> {status}</>}{password}</span>;

  // The step is then marked Completed through the usual route (never when it would finish the whole checklist); if that
  // fails, the change in Google still stands.
  // The checklist pages keep the checklist in their own state, so a page refresh doesn't reach it: after an action that
  // didn't save the step, it is read again so Activity shows the new entry (staging, Dec 11, 2026) and the version stays current.
  const path = kind === 'setup' ? `it/onboarding/${requestId}` : `it/removals/${requestId}`;
  async function reread() { try { onSaved(await readApi<T>(path)); } catch { /* the next refresh shows it */ } }
  /** True when the step was saved (onSaved already has the new checklist). */
  async function completeStep(emailDone: string | undefined, notes: string[]) {
    if (lastOpen) { notes.push('Done in Google. This is the checklist’s last step: mark it Completed with Update to finish.'); return false; }
    try { onSaved((await mutate(`${path}/tasks/GOOGLE_WORKSPACE`, 'PATCH', { version, status: 'COMPLETED', ...(emailDone ? { emailDone } : {}) })) as unknown as T); return true; }
    catch { notes.push('Done in Google. The step couldn’t be marked Completed here: update it as usual.'); return false; }
  }
  async function run(which: Kind) {
    setBusy(true); setError(null); setNote(null);
    const notes: string[] = [];
    let saved = false;
    try {
      if (which === 'create' || which === 'restore') {
        const done = await mutate<{ email: string; password: string; unconfirmed?: boolean; recorded?: boolean }>(`google/actions/setup/${requestId}/${which}`, 'POST', which === 'create' ? { givenName: givenName.trim(), familyName: familyName.trim() } : {});
        // Google never confirmed it: the password is shown (it's the account's if it appears) and the step stays as it is.
        if (done.unconfirmed) notes.push('Google didn’t confirm it. Check Google now before trying again; if the account is there, the password shown is its password.');
        else saved = await completeStep(undefined, notes);
        if (done.recorded === false) notes.push('It couldn’t be saved in the history: add a note to the step.');
        setShown(done);
      } else if (which === 'close') {
        const done = await mutate<{ emailDone: string; forward?: boolean; skipped?: string[]; recorded?: boolean }>(`google/actions/removal/${requestId}/close`, 'POST', { action: offers!.close!.action });
        // A safety part Google refused was skipped; the account is closed anyway. IT may do it by hand if it matters.
        if (done.skipped?.length) notes.push(`Google refused ${done.skipped.join(' and ')}: skipped. Closing the account stops it signing in; do it in the Admin console if it’s needed.`);
        // Forwarding stays by hand: the step is left for IT to complete once the routing rule is set.
        if (done.forward) notes.push('Done in Google. Now set the forwarding rule in the Admin console, then mark the step Completed with Update.');
        else saved = await completeStep(done.emailDone, notes);
        if (done.recorded === false) notes.push('It couldn’t be saved in the history: add a note to the step.');
      } else if (which === 'delete') {
        const done = await mutate<{ emailDone: string; unconfirmed?: boolean; recorded?: boolean; moving?: boolean; to?: string | null; skipped?: string[] }>(`google/actions/removal/${requestId}/delete`, 'POST', { confirm: typed.trim(), files: offers!.delete!.moveTo ? files : 'DELETE' });
        if (done.moving) notes.push(`Suspended. Google is moving the Drive files to ${done.to ?? 'the manager'}; Delete now follows in Needs you when it’s finished.`);
        if (done.skipped?.length) notes.push(`Google refused ${done.skipped.join(' and ')}: skipped.`);
        if (done.unconfirmed) notes.push('Google didn’t confirm it. Check Google now before trying again.');
        else saved = await completeStep(done.emailDone, notes);
        if (done.recorded === false) notes.push('It couldn’t be saved in the history: add a note to the step.');
      } else {
        const done = await mutate<{ email: string; password: string; unconfirmed?: boolean; skipped?: string[]; recorded?: boolean }>(`google/actions/removal/${requestId}/new-password`, 'POST', {});
        if (done.skipped?.length) notes.push(`Google refused ${done.skipped.join(' and ')}: skipped. Sign them out in the Admin console.`);
        if (done.unconfirmed) notes.push('Signed out. Google didn’t confirm the new password: if it doesn’t work, try again.');
        if (done.recorded === false) notes.push('It couldn’t be saved in the history: add a note to the step.');
        setShown(done);
      }
      if (!saved) await reread();
      setOpen(null);
      setNote(notes.join(' ') || null);
      router.refresh();
    } catch (failure) { setError(errorMessage(failure, 'Google didn’t do it. Nothing was changed.')); await reread(); router.refresh(); }
    finally { setBusy(false); }
  }
  const close = offers.close, archive = close?.action === 'ARCHIVE';
  // McGoogleCreateScreen: the dialog names the Google account ("Lakeside Carriers (lakeside.example.test)").
  const accountLine = mc && <p className="text-[13px] sm:col-span-2"><span className="text-muted-foreground">Google account: </span>{mc} ({check?.domain})</p>;
  const dialog = !open ? null : open === 'create' && offers.create ? { title: `Create the account in ${google}`, description: `${offers.create.email}, in ${offers.create.unit}. They change the password the first time they sign in.`, action: 'Create in Google',
      body: <div className="grid gap-3 sm:grid-cols-2">{accountLine}<Input id="google-given" label="First name" value={givenName} maxLength={60} onChange={event => setGivenName(event.currentTarget.value)} /><Input id="google-family" label="Last name" value={familyName} maxLength={60} onChange={event => setFamilyName(event.currentTarget.value)} />
        <p className="text-[13px] text-muted-foreground sm:col-span-2">A license comes with the unit. The Dispatch group stays by hand: add them in {mc ? `${possessive(mc)}` : 'the'} Admin console and tick its step. The temporary password is shown once, never stored, logged or emailed.</p></div> }
    : open === 'restore' && offers.restore ? { title: `Restore the account in ${google}`, description: `${offers.restore.email} comes back to ${offers.restore.unit} with a new temporary password.`, action: 'Restore in Google',
      body: <p className="text-[13px] text-muted-foreground">Apps they gave access to, and app passwords, stay removed: they grant access again. If their Drive files were moved to their manager, move them back by hand.</p> }
    : open === 'close' && close ? { title: `${archive ? 'Archive' : 'Suspend'} ${close.email}?`, description: `What the manager chose. This runs in ${google} now.`, action: `${archive ? 'Archive' : 'Suspend'} in Google`,
      body: <ul className="list-disc space-y-1 pl-5 text-[13px] text-muted-foreground"><li>Signs them out everywhere, removes app passwords and the apps they gave access to.</li><li>{archive ? 'Archives the account (email and files kept, an Archived User license)' : 'Suspends the account (email and files kept)'} and moves it to /Leavers.</li><li>{close.forward ? 'The manager asked to forward new email: set the routing rule in the Admin console afterwards, then complete the step.' : 'No forwarding was asked for.'}</li></ul> }
    : open === 'delete' && offers.delete ? { title: `Delete ${offers.delete.email}?`, description: `Only because ${offers.delete.manager ?? 'the manager'} chose Delete. This runs in Google now.`, action: offers.delete.moveTo && files === 'MOVE' ? 'Suspend, move files, then delete' : 'Delete in Google', destructive: true,
      body: <div className="space-y-3"><Alert tone="danger" title="Deleting removes their email and Drive files too"><p>Archive keeps both; Delete doesn’t. Google restores a deleted user for 20 days only: after {restoreBy} everything is gone for good.</p></Alert>
        {offers.delete.moveTo ? <RadioGroup name="google-delete-files" label="Their Drive files" value={files} onChange={value => setFiles(value as 'MOVE' | 'DELETE')} options={[
          { value: 'MOVE', label: `Move them to ${offers.delete.moveTo} first`, description: 'Now: the account is suspended (signed out, app access removed, moved to /Leavers) and Google starts moving the files, so the step is completed as Suspended. It often takes hours; Delete now then shows in Needs you. If it fails, nothing is deleted.' },
          { value: 'DELETE', label: 'Nobody needs them, delete them too' }]} />
          : <p className="text-[13px] text-muted-foreground">Their Drive files are deleted with the account. If someone needs them, move them first in the Admin console (Data transfer).</p>}
        <Input id="google-delete-confirm" label="Type the email to confirm" value={typed} maxLength={320} autoComplete="off" onChange={event => setTyped(event.currentTarget.value)} hint="Delete waits until it matches." /></div> }
    : open === 'reset' && offers.reset ? { title: 'Sign out and set a new password', description: `${offers.reset.email} stays active in its unit in ${google} for whoever uses it now.`, action: 'Sign out and set a new password',
      body: <p className="text-[13px] text-muted-foreground">Signs them out everywhere and sets a temporary password, changed at the next sign-in. Give it to the person it was handed to.</p> }
    : null;
  return <span className="mt-2 flex flex-wrap items-center gap-2">
    {offers.create && <Button size="sm" variant="outline" onClick={() => { setError(null); setGivenName(offers.create!.givenName); setFamilyName(offers.create!.familyName); setOpen('create'); }}><UserPlus aria-hidden="true" className="size-4" />Create in Google</Button>}
    {offers.restore && <Button size="sm" variant="outline" onClick={() => { setError(null); setOpen('restore'); }}><RotateCcw aria-hidden="true" className="size-4" />Restore in Google</Button>}
    {close && <Button size="sm" variant="outline" onClick={() => { setError(null); setOpen('close'); }}>{archive ? <Archive aria-hidden="true" className="size-4" /> : <PauseCircle aria-hidden="true" className="size-4" />}{archive ? 'Archive in Google' : 'Suspend in Google'}</Button>}
    {offers.reset && <Button size="sm" variant="outline" onClick={() => { setError(null); setOpen('reset'); }}><KeyRound aria-hidden="true" className="size-4" />Sign out and set a new password</Button>}
    {/* Delete is offered on a computer only (decision 7): a phone says so instead. */}
    {offers.delete && <><Button size="sm" variant="outline" className="hidden md:inline-flex" onClick={() => { setError(null); setTyped(''); setFiles(offers.delete?.moveTo ? 'MOVE' : 'DELETE'); setRestoreBy(new Date(Date.now() + 20 * 86_400_000).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric', timeZone: 'America/New_York' })); setOpen('delete'); }}><Trash2 aria-hidden="true" className="size-4" />Delete in Google</Button>
      <span className="text-[13px] text-muted-foreground md:hidden">Open on a computer to delete.</span></>}
    {error && !open && <span role="alert" className="text-xs text-danger">{error}</span>}
    {status}
    {/* The step's line is a paragraph, so dialogs go to the page's body (only after a click, never in the server's HTML). */}
    {dialog && createPortal(<Dialog open onClose={() => setOpen(null)} busy={busy} title={dialog.title} description={dialog.description}
      actions={<Button variant={'destructive' in dialog ? 'destructive' : 'default'} disabled={busy || (open === 'create' && (!givenName.trim() || !familyName.trim())) || (open === 'delete' && typed.trim().toLowerCase() !== offers.delete?.email.toLowerCase())} onClick={() => void run(open!)}>{busy ? 'Working in Google…' : dialog.action}</Button>}>
      <div className="space-y-3">{dialog.body}{error && <Alert tone="danger" title="Google didn’t do it"><p>{error}</p></Alert>}</div>
    </Dialog>, document.body)}
    {password}
  </span>;
}
