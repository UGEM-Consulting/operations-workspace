'use client';
import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { createPortal } from 'react-dom';
import { Archive, KeyRound, PauseCircle, RotateCcw, Trash2, UserMinus, UserPlus } from 'lucide-react';
import { Alert } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { CopyButton } from '@/components/ui/copy-button';
import { Dialog } from '@/components/ui/dialog';
import { Checkbox, Input, RadioGroup } from '@/components/ui/field';
import { useUnsavedChanges } from '@/components/shell-context';
import { cn } from '@/lib/utils';
import { errorMessage, mutate, readApi } from '@/lib/client-api';
import { byHandWhy, possessive, type GoogleCheck } from './types';

/**
 * Section 71 part 3, one-click actions on IT's checklists (GoogleCreateUserScreen, GooglePasswordOnceScreen,
 * GoogleRemovalActionsScreen, GoogleArchiveConfirmScreen, GoogleActionFailedScreen, GoogleRestoreScreen,
 * GoogleKeptAccountScreen). A button under the Google Workspace step; it asks first, the API does it in Google, and the step
 * is then marked Completed through the usual task route (a kept email's step stays IT's to update). Temporary passwords are
 * shown once, here only, and never stored.
 */
type Kind = 'create' | 'restore' | 'close' | 'reset' | 'delete';
const WARNING = 'Leave without copying this password? It can’t be shown again.';
const ACTION_WORDS: Record<string, string> = { CREATE: 'Created in Google', RESTORE: 'Restored in Google', ARCHIVE: 'Archived in Google', SUSPEND: 'Suspended in Google', NEW_PASSWORD: 'Signed out and given a new password in Google', DELETE: 'Deleted in Google', MOVE_FILES: 'Suspended in Google; their Drive files are moving to the manager, deletion follows', TRANSFER: 'Google finished moving their Drive files',
  GROUP_ADD: 'Added to the Dispatch group in Google', GROUP_REMOVE: 'Removed from the Dispatch group in Google' };
/** What was tried, for entries where it didn't happen (never "Archived in Google: didn't work", which reads as archived). */
const TRIED_WORDS: Record<string, string> = { CREATE: 'Create in Google', RESTORE: 'Restore in Google', ARCHIVE: 'Archive in Google', SUSPEND: 'Suspend in Google', NEW_PASSWORD: 'New password in Google', DELETE: 'Delete in Google', MOVE_FILES: 'Moving their Drive files', TRANSFER: 'Moving their Drive files', GROUP_ADD: 'Adding to the Dispatch group in Google', GROUP_REMOVE: 'Removing from the Dispatch group in Google' };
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
  // Section 83: Google already had it as asked (added or removed by hand): nothing changed there.
  if (metadata.already === true && (metadata.action === 'GROUP_ADD' || metadata.action === 'GROUP_REMOVE')) return metadata.action === 'GROUP_ADD' ? 'Already in the Dispatch group in Google' : 'Already out of the Dispatch group in Google';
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
export function GoogleActionButtons<T>({ check, kind, requestId, version, lastOpen, groupLastOpen = true, others, chosenBy = 'the manager', onClosed, onSaved }: { check: GoogleCheck | null | undefined; kind: 'setup' | 'removal' | 'account'; requestId: string; version: number; lastOpen: boolean;
  /** Section 83: completing the Dispatch group step too would finish the checklist (every other step is done). */
  groupLastOpen?: boolean;
  /** Section 88: they have emails at other companies, and whether one is still to record: then the main email's result is saved and the step stays In progress. main: this one is still to record. onDone says what was done, with the checklist's version then, and moves focus on. */
  /** Section 88 slice 2, an account request's Close the email: who chose what to do with it. */
  chosenBy?: string;
  /** What was done, for that page's own status line, which also moves the focus (the pressed button goes); null: the dialog closed on a task that has no button now. */
  onClosed?: (words: string | null) => void;
  others?: { open: boolean; main: boolean; onDone: (words: string | null, version: number) => void } | null; onSaved: (saved: T) => void }) {
  const router = useRouter();
  const live = check?.actions;
  // While a dialog is open it keeps what it was opened with, so a refresh behind it never takes the dialog and its message away.
  const [open, setShownDialog] = useState<Kind | null>(null), [held, setHeld] = useState(live), offers = open ? held : live;
  const setOpen = (which: Kind | null) => { if (which) setHeld(live); setShownDialog(which); };
  const [busy, setBusy] = useState(false), [error, setError] = useState<string | null>(null);
  const [givenName, setGivenName] = useState(''), [familyName, setFamilyName] = useState(''), [typed, setTyped] = useState(''), [restoreBy, setRestoreBy] = useState(''), [files, setFiles] = useState<'MOVE' | 'DELETE'>('DELETE');
  const [shown, setShown] = useState<{ email: string; password: string } | null>(null), [note, setNote] = useState<string | null>(null);
  // Section 83 (DispatchGroupArchiveTickScreen): Archive or Suspend also removes them from the Dispatch group, ticked by default.
  const [alsoGroup, setAlsoGroup] = useState(true);
  // The one-time password is drawn whatever the step offers now: after Create or Restore the step is completed and the page
  // refreshed, so nothing is offered any more, and the password must not go with the buttons before it is copied.
  const password = shown && createPortal(<PasswordOnce email={shown.email} password={shown.password} onClose={() => { setShown(null); router.refresh(); }} />, document.body);
  const status = note && <span role="status" className="text-xs text-muted-foreground">{note}</span>;
  // Section 75: an MC's email acts in that MC's own Google account, and the dialogs say so.
  const mc = check?.account?.mcName ?? null, google = mc ? `${possessive(mc)} Google` : 'Google';
  if (!offers || (!offers.waiting && !offers.create && !offers.restore && !offers.close && !offers.reset && !offers.delete && !offers.refusal && !offers.why && !offers.closedAlready)) return password || status ? <span className="mt-2 flex flex-wrap items-center gap-2">{status}{password}</span> : null;
  // Section 88 slice 2: somebody still needs it, or it changed since: no button, and why.
  if (offers.refusal) return <span className="mt-1.5 block text-sm text-muted-foreground">{offers.refusal}{status && <> {status}</>}</span>;
  if (offers.why || offers.closedAlready) return <span className="mt-1.5 block text-sm text-muted-foreground">{offers.closedAlready ? `Already ${offers.closedAlready.state === 'ARCHIVED' ? 'archived' : 'suspended'}. ${offers.closedAlready.forward ? 'Set the forwarding rule in the Admin console, then record' : 'Record'} it as ${offers.closedAlready.state === 'ARCHIVED' ? 'Archived' : 'Suspended'} with Update to finish.`
    : `${byHandWhy(offers.why!, mc)} Do it by hand in ${mc ? possessive(mc) : 'the'} Admin console, then update the task.`.trim()}{status && <> {status}</>}</span>;
  if (offers.waiting) return <span className="mt-1.5 block text-[13px] text-muted-foreground">{offers.waiting === 'LICENSES' ? `Create in Google waits for an administrator to confirm licenses in Settings › Google Workspace${mc ? ` (${possessive(mc)} connection)` : ''}.`
    : offers.waiting === 'SCHEDULED' ? 'The Google buttons appear on their last day.'
    : offers.waiting === 'DELETED' ? 'Google no longer has this account. Restore it in the Admin console (Users › Recently deleted, within 20 days of deleting), then check Google again. Creating it again would lose its email and files.'
    : offers.waiting === 'MOVING' ? 'Google is moving their Drive files to the manager: Delete now follows on the follow-up when it’s finished.'
    : offers.waiting === 'SHARED' ? 'Others here still use this email, so it isn’t deleted from here: delete it in the Admin console once they don’t, then update the step.'
    : `Delete stays by hand: do it in ${mc ? `${possessive(mc)}` : 'the'} Admin console, then update the ${kind === 'account' ? 'task' : 'step'}.`}{status && <> {status}</>}{password}</span>;

  // The step is then marked Completed through the usual route (never when it would finish the whole checklist); if that
  // fails, the change in Google still stands.
  // The checklist pages keep the checklist in their own state, so a page refresh doesn't reach it: after an action that
  // didn't save the step, it is read again so Activity shows the new entry (staging, Dec 11, 2026) and the version stays current.
  const path = kind === 'setup' ? `it/onboarding/${requestId}` : kind === 'account' ? `it/accounts/${requestId}` : `it/removals/${requestId}`;
  const step = kind === 'account' ? 'CLOSE_EMAIL' : 'GOOGLE_WORKSPACE', word = kind === 'account' ? 'task' : 'step';
  async function reread() { try { onSaved(await readApi<T>(path)); } catch { /* the next refresh shows it */ } }
  /** True when the step was saved (onSaved already has the new checklist). */
  /** held: the checklist's version after the last save in this action (a second step completed in the same action needs the new one). */
  async function completeStep(emailDone: string | undefined, notes: string[], held: { version: number }) {
    if (others?.open) return saveOnly(emailDone, held, notes);
    if (lastOpen) { notes.push(`Done in Google. This is the checklist’s last ${word}: mark it Completed with Update to finish.`); return false; }
    try { const saved = await mutate(`${path}/tasks/${step}`, 'PATCH', { version: held.version, status: 'COMPLETED', ...(emailDone ? { emailDone } : {}) }); held.version = (saved as { request?: { version?: number } }).request?.version ?? held.version; onSaved(saved as unknown as T); return true; }
    catch { notes.push(`Done in Google. The ${word} couldn’t be marked Completed here: update it as usual.`); return false; }
  }
  /** Section 88: keeps what was done with the main email and leaves the step In progress. */
  async function saveOnly(emailDone: string | undefined, held: { version: number }, notes: string[]) {
    try { const saved = await mutate(`${path}/tasks/GOOGLE_WORKSPACE`, 'PATCH', { version: held.version, status: 'IN_PROGRESS', ...(emailDone ? { emailDone } : {}) }); held.version = (saved as { request?: { version?: number } }).request?.version ?? held.version; onSaved(saved as unknown as T); return true; }
    catch { notes.push('Done in Google. It couldn’t be saved on the step here: update it as usual.'); return false; }
  }
  async function run(which: Kind) {
    setBusy(true); setError(null); setNote(null);
    const notes: string[] = [], held = { version };
    // The main email closed, for the line under the other companies' emails; null when there's nothing to say.
    let closed: string | null = which === 'close' ? `${offers!.close!.email}: ${offers!.close!.action === 'ARCHIVE' ? 'archived' : 'suspended'}.` : null;
    let saved = false;
    try {
      if (which === 'create' || which === 'restore') {
        const done = await mutate<{ email: string; password: string; unconfirmed?: boolean; recorded?: boolean }>(`google/actions/setup/${requestId}/${which}`, 'POST', which === 'create' ? { givenName: givenName.trim(), familyName: familyName.trim() } : {});
        // Google never confirmed it: the password is shown (it's the account's if it appears) and the step stays as it is.
        if (done.unconfirmed) notes.push('Google didn’t confirm it. Check Google again with the button at the top before trying again; if the account is there, the password shown is its password.');
        else saved = await completeStep(undefined, notes, held);
        if (done.recorded === false) notes.push('It couldn’t be saved in the history: add a note to the step.');
        setShown(done);
      } else if (which === 'close') {
        const withGroup = !!offers!.groupAlso && alsoGroup;
        const done = await mutate<{ emailDone: string; forward?: boolean; skipped?: string[]; recorded?: boolean; group?: { done: 'REMOVED' | null; unconfirmed?: boolean; message?: string } }>(`google/actions/${kind}/${requestId}/close`, 'POST', kind === 'account' ? { version } : { action: offers!.close!.action, ...(withGroup ? { group: true } : {}) });
        // A safety part Google refused was skipped; the account is closed anyway. IT may do it by hand if it matters.
        if (done.skipped?.length) notes.push(`Google refused ${done.skipped.join(' and ')}: skipped. Closing the account stops it signing in; do it in the Admin console if it’s needed.`);
        // Forwarding stays by hand: the step is left for IT to complete once the routing rule is set.
        if (done.forward && others) { saved = await saveOnly(done.emailDone, held, notes); notes.push('Done in Google. Now set the forwarding rule in the Admin console.'); }
        else if (done.forward) notes.push(`Done in Google. Now set the forwarding rule in the Admin console, then mark the ${word} Completed with Update.`);
        else saved = await completeStep(done.emailDone, notes, held);
        if (done.recorded === false) notes.push(`It couldn’t be saved in the history: add a note to the ${word}.`);
        // Section 83: the group half. The account stays closed whatever happens here; the group step keeps its own button.
        if (done.group?.done === 'REMOVED') {
          // The group step is the last open one only when the Google Workspace step was just completed too.
          if (saved && groupLastOpen && !others?.open && !done.forward) notes.push('Removed from the Dispatch group too. It’s the checklist’s last step: mark it Completed with Update to finish.');
          else try { const groupSaved = await mutate(`${path}/tasks/DISPATCH_GROUP`, 'PATCH', { version: held.version, status: 'COMPLETED' }); held.version = (groupSaved as { request?: { version?: number } }).request?.version ?? held.version; onSaved(groupSaved as unknown as T); saved = true; }
          catch { notes.push('Removed from the Dispatch group too. Its step couldn’t be marked Completed here: update it as usual.'); }
        } else if (done.group) notes.push(done.group.unconfirmed ? 'Google didn’t confirm the Dispatch group change: check Google now.' : `The account is closed, but the Dispatch group wasn’t changed: ${done.group.message ?? 'try again on its step'}`);
      } else if (which === 'delete') {
        const done = await mutate<{ emailDone: string; unconfirmed?: boolean; recorded?: boolean; moving?: boolean; to?: string | null; skipped?: string[] }>(`google/actions/removal/${requestId}/delete`, 'POST', { confirm: typed.trim(), files: offers!.delete!.moveTo ? files : 'DELETE' });
        if (done.moving) notes.push(`Suspended. Google is moving the Drive files to ${done.to ?? 'the manager'}; Delete now follows in Needs you when it’s finished.`);
        if (done.skipped?.length) notes.push(`Google refused ${done.skipped.join(' and ')}: skipped.`);
        if (done.unconfirmed) notes.push('Google didn’t confirm it. Check Google again with the button at the top before trying again.');
        else { closed = `${offers!.delete!.email}: ${done.moving ? 'suspended' : 'deleted'}.`; saved = await completeStep(done.emailDone, notes, held); }
        if (done.recorded === false) notes.push('It couldn’t be saved in the history: add a note to the step.');
      } else {
        const done = await mutate<{ email: string; password: string; unconfirmed?: boolean; skipped?: string[]; recorded?: boolean }>(`google/actions/removal/${requestId}/new-password`, 'POST', {});
        if (done.skipped?.length) notes.push(`Google refused ${done.skipped.join(' and ')}: skipped. Sign them out in the Admin console.`);
        if (done.unconfirmed) notes.push('Signed out. Google didn’t confirm the new password: if it doesn’t work, try again.');
        if (done.recorded === false) notes.push('It couldn’t be saved in the history: add a note to the step.');
        if (others?.open) saved = await saveOnly(undefined, held, notes);
        setShown(done);
      }
      if (!saved) await reread();
      setOpen(null);
      setNote(onClosed ? null : notes.join(' ') || null);
      router.refresh();
      onClosed?.([closed, ...notes].filter(Boolean).join(' '));
      if (closed) others?.onDone(saved ? closed : null, held.version);
    } catch (failure) { setError(errorMessage(failure, 'Google didn’t do it. Nothing was changed.')); await reread(); router.refresh(); }
    finally { setBusy(false); }
  }
  const close = offers.close, archive = close?.action === 'ARCHIVE';
  // McGoogleCreateScreen: the dialog names the Google account ("Lakeside Carriers (lakeside.example.test)").
  const accountLine = mc && <p className="text-sm sm:col-span-2"><span className="text-muted-foreground">Google account: </span>{mc} ({check?.domain})</p>;
  const dialog = !open ? null : open === 'create' && offers.create ? { title: `Create the account in ${google}`, description: `${offers.create.email}, in ${offers.create.unit}. They change the password the first time they sign in.`, action: 'Create in Google',
      body: <div className="grid gap-3 sm:grid-cols-2">{accountLine}<Input id="google-given" label="First name" value={givenName} maxLength={60} onChange={event => setGivenName(event.currentTarget.value)} /><Input id="google-family" label="Last name" value={familyName} maxLength={60} onChange={event => setFamilyName(event.currentTarget.value)} />
        <p className="text-[13px] text-muted-foreground sm:col-span-2">A license comes with the unit. The Dispatch group is its own step. The temporary password is shown once, never stored, logged or emailed.</p></div> }
    : open === 'restore' && offers.restore ? { title: `Restore the account in ${google}`, description: `${offers.restore.email} comes back to ${offers.restore.unit} with a new temporary password.`, action: 'Restore in Google',
      body: <p className="text-[13px] text-muted-foreground">Apps they gave access to, and app passwords, stay removed: they grant access again. If their Drive files were moved to their manager, move them back by hand.</p> }
    : open === 'close' && close ? { title: `${archive ? 'Archive' : 'Suspend'} ${close.email}?`, description: `What ${chosenBy} chose. This runs in ${google} now.`, action: `${archive ? 'Archive' : 'Suspend'}${offers.groupAlso && alsoGroup ? ' and remove from the group' : ' in Google'}`,
      body: <><ul className="list-disc space-y-1 pl-5 text-[13px] text-muted-foreground"><li>Signs them out everywhere, removes app passwords and the apps they gave access to.</li><li>{archive ? 'Archives the account (email and files kept, an Archived User license)' : 'Suspends the account (email and files kept)'} and moves it to /Leavers.</li><li>{close.forward ? 'The manager asked to forward new email: set the routing rule in the Admin console afterwards, then complete the ' + word + '.' : 'No forwarding was asked for.'}</li></ul>
        {offers.groupAlso && <div className="mt-3 rounded-md border bg-muted p-3"><Checkbox id="google-close-group" label="Also remove from the Dispatch group" checked={alsoGroup} onChange={event => setAlsoGroup(event.currentTarget.checked)}
          description={`They’re a member of ${offers.groupAlso.group}. Completes the Dispatch group step too.`}/></div>}</> }
    : open === 'delete' && offers.delete ? { title: `Delete ${offers.delete.email}?`, description: `Only because ${offers.delete.manager ?? 'the manager'} chose Delete. This runs in Google now.`, action: offers.delete.moveTo && files === 'MOVE' ? 'Suspend, move files, then delete' : 'Delete in Google', destructive: true,
      body: <div className="space-y-3"><Alert tone="danger" title="Deleting removes their email and Drive files too"><p>Archive keeps both; Delete doesn’t. Google restores a deleted user for 20 days only: after {restoreBy} everything is gone for good.</p></Alert>
        {offers.delete.moveTo ? <RadioGroup name="google-delete-files" label="Their Drive files" value={files} onChange={value => setFiles(value as 'MOVE' | 'DELETE')} options={[
          { value: 'MOVE', label: `Move them to ${offers.delete.moveTo} first`, description: 'Now: the account is suspended (signed out, app access removed, moved to /Leavers) and Google starts moving the files, so the step is completed as Suspended. It often takes hours; Delete now then shows in Needs you. If it fails, nothing is deleted.' },
          { value: 'DELETE', label: 'Nobody needs them, delete them too' }]} />
          : <p className="text-[13px] text-muted-foreground">Their Drive files are deleted with the account. If someone needs them, move them first in the Admin console (Data transfer).</p>}
        {/* Section 83: Google takes a deleted account out of every group itself; the group step is IT's to tick (an account suspended while its files move stays a member: Remove on its step). */}
        {offers.groupAlso && <p className="text-sm text-muted-foreground">Deleting also takes them out of {offers.groupAlso.group}: Google removes a deleted account from every group. Mark the Dispatch group step Completed afterwards.</p>}
        <Input id="google-delete-confirm" label="Type the email to confirm" value={typed} maxLength={320} autoComplete="off" onChange={event => setTyped(event.currentTarget.value)} hint="Delete waits until it matches." /></div> }
    : open === 'reset' && offers.reset ? { title: 'Sign out and set a new password', description: `${offers.reset.email} stays active in its unit in ${google} for whoever uses it now.`, action: 'Sign out and set a new password',
      body: <p className="text-[13px] text-muted-foreground">Signs them out everywhere and sets a temporary password, changed at the next sign-in. Give it to the person it was handed to.</p> }
    : null;
  return <span className="mt-2 flex flex-wrap items-center gap-2">
    {offers.create && <Button size="sm" variant="outline" onClick={() => { setError(null); setGivenName(offers.create!.givenName); setFamilyName(offers.create!.familyName); setOpen('create'); }}><UserPlus aria-hidden="true" className="size-4" />Create in Google</Button>}
    {offers.restore && <Button size="sm" variant="outline" onClick={() => { setError(null); setOpen('restore'); }}><RotateCcw aria-hidden="true" className="size-4" />Restore in Google</Button>}
    {close && <Button size="sm" variant="outline" className={cn('text-foreground', (others || kind === 'account') && 'max-sm:min-h-11 max-sm:w-full')} data-email-next={others?.main ? 'main' : undefined} aria-label={`${archive ? 'Archive' : 'Suspend'} in Google: ${close.email}`} onClick={() => { setError(null); setAlsoGroup(true); setOpen('close'); }}>{archive ? <Archive aria-hidden="true" className="size-4" /> : <PauseCircle aria-hidden="true" className="size-4" />}{archive ? 'Archive in Google' : 'Suspend in Google'}</Button>}
    {offers.reset && <Button size="sm" variant="outline" className={cn('text-foreground', others && 'max-sm:min-h-11 max-sm:w-full')} aria-label={`Sign out and set a new password: ${offers.reset.email}`} onClick={() => { setError(null); setOpen('reset'); }}><KeyRound aria-hidden="true" className="size-4" />Sign out and set a new password</Button>}
    {/* Delete is offered on a computer only (decision 7): a phone says so instead. */}
    {offers.delete && <><Button size="sm" variant="outline" className="hidden md:inline-flex" onClick={() => { setError(null); setTyped(''); setFiles(offers.delete?.moveTo ? 'MOVE' : 'DELETE'); setRestoreBy(new Date(Date.now() + 20 * 86_400_000).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric', timeZone: 'America/New_York' })); setOpen('delete'); }}><Trash2 aria-hidden="true" className="size-4" />Delete in Google</Button>
      <span className="text-[13px] text-muted-foreground md:hidden">Open on a computer to delete.</span></>}
    {error && !open && <span role="alert" className="text-xs text-danger">{error}</span>}
    {status}
    {/* The step's line is a paragraph, so dialogs go to the page's body (only after a click, never in the server's HTML). */}
    {dialog && createPortal(<Dialog open onClose={() => { setOpen(null); if (!live?.close) onClosed?.(null); }} busy={busy} title={dialog.title} description={dialog.description}
      actions={<Button variant={'destructive' in dialog ? 'destructive' : 'default'} disabled={busy || (open === 'create' && (!givenName.trim() || !familyName.trim())) || (open === 'delete' && typed.trim().toLowerCase() !== offers.delete?.email.toLowerCase())} onClick={() => void run(open!)}>{busy ? 'Working in Google…' : dialog.action}</Button>}>
      <div className="space-y-3">{dialog.body}{error && <Alert tone="danger" role="alert" title="Google didn’t do it"><p>{error}</p></Alert>}</div>
    </Dialog>, document.body)}
    {password}
  </span>;
}

/**
 * Section 83 (DispatchGroupSetupScreen, DispatchGroupAddScreen, DispatchGroupRemovalScreen): the Dispatch group step's
 * button. It asks first, the API adds them (as a member only) or removes them in Google and reads the group again, and the
 * step is then marked Completed through the usual task route (never when it would finish the whole checklist).
 */
export function GoogleGroupButton<T>({ check, kind, requestId, version, lastOpen, onSaved }: { check: GoogleCheck | null | undefined; kind: 'setup' | 'removal'; requestId: string; version: number; lastOpen: boolean; onSaved: (saved: T) => void }) {
  const router = useRouter();
  const offer = check?.actions?.group;
  const [open, setOpen] = useState(false), [busy, setBusy] = useState(false), [error, setError] = useState<string | null>(null), [note, setNote] = useState<string | null>(null);
  const status = note && <span role="status" className="text-xs text-muted-foreground">{note}</span>;
  if (!offer) return status ? <span className="mt-2 flex flex-wrap items-center gap-2">{status}</span> : null;
  const adding = offer.action === 'ADD';
  const path = kind === 'setup' ? `it/onboarding/${requestId}` : `it/removals/${requestId}`;
  async function run() {
    setBusy(true); setError(null); setNote(null);
    const notes: string[] = [];
    try {
      const done = await mutate<{ done: 'ADDED' | 'REMOVED' | null; already?: boolean; unconfirmed?: boolean; recorded?: boolean }>(`google/actions/${kind}/${requestId}/group`, 'POST', { action: offer!.action });
      let saved = false;
      if (done.unconfirmed) notes.push('Google didn’t confirm it. Check Google again with the button at the top before trying again.');
      else if (lastOpen) notes.push(`${done.already ? 'Google already matched.' : 'Done in Google.'} This is the checklist’s last step: mark it Completed with Update to finish.`);
      else {
        if (done.already) notes.push(adding ? 'Google already had them in the group.' : 'Google already had them out of the group.');
        try { onSaved((await mutate(`${path}/tasks/DISPATCH_GROUP`, 'PATCH', { version, status: 'COMPLETED' })) as unknown as T); saved = true; }
        catch { notes.push('Done in Google. The step couldn’t be marked Completed here: update it as usual.'); }
      }
      if (done.recorded === false) notes.push('It couldn’t be saved in the history: add a note to the step.');
      if (!saved) { try { onSaved(await readApi<T>(path)); } catch { /* the next refresh shows it */ } }
      setOpen(false); setNote(notes.join(' ') || null); router.refresh();
    } catch (failure) { setError(errorMessage(failure, 'Google didn’t do it. Nothing was changed.')); router.refresh(); }
    finally { setBusy(false); }
  }
  return <span className="mt-2 flex flex-wrap items-center gap-2">
    <Button size="sm" variant="outline" onClick={() => { setError(null); setOpen(true); }}>{adding ? <UserPlus aria-hidden="true" className="size-4"/> : <UserMinus aria-hidden="true" className="size-4"/>}{adding ? offer.back ? 'Add back to the Dispatch group' : 'Add to the Dispatch group' : 'Remove from the Dispatch group'}</Button>
    {error && !open && <span role="alert" className="text-xs text-danger">{error}</span>}
    {status}
    {open && createPortal(<Dialog open onClose={() => setOpen(false)} busy={busy} title={adding ? `Add ${offer.email} to the Dispatch group?` : `Remove ${offer.email} from the Dispatch group?`} description="This runs in Google now."
      actions={<Button disabled={busy} onClick={() => void run()}>{busy ? 'Working in Google…' : adding ? 'Add in Google' : 'Remove in Google'}</Button>}>
      <div className="space-y-3">
        <ul className="list-disc space-y-1 pl-5 text-sm text-muted-foreground">
          <li>Group: {offer.group}.</li>
          {adding ? <><li>As a member only, never a manager or owner.</li><li>From now on they get the group’s email and whatever is shared with the group.</li></>
            : <li>They stop getting the group’s email and lose what is shared only with the group.</li>}
          <li>The step is completed with your name, the time and Google’s request number.</li>
        </ul>
        {error && <Alert tone="danger" title="Google didn’t do it"><p>{error}</p></Alert>}
      </div>
    </Dialog>, document.body)}
  </span>;
}
