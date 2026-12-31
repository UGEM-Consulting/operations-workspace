'use client';
import { useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { Eye, KeyRound, Plus } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Card, CardHeader } from '@/components/ui/card';
import { Dialog } from '@/components/ui/dialog';
import { Alert, Notice } from '@/components/ui/alert';
import { Input, Select, Checkbox } from '@/components/ui/field';
import { LocalTime } from '@/components/ui/local-time';
import { FilterBar } from '@/components/ui/filter-bar';
import { Table } from '@/components/ui/table';
import { EmptyState } from '@/components/ui/feedback';
import { Person } from '@/components/ui/avatar';
import { useToast } from '@/components/ui/toast';
import { Badge, roleLabel, StatusBadge } from '@/components/ui/status-badge';
import { ApiError, errorMessage, mutate } from '@/lib/client-api';
import { readApi } from '@/features/onboarding/types';
import { USER_DEFAULTS, queueHref } from '@/lib/navigation';
import type { StaffUser } from '@/lib/auth';
import { PageHeader } from '@/components/workspace-ui';
import { AdministratorCodeField, CodesUsedUp, useAdministratorCode } from './administrator-code';
import { administratorChange, type AdministratorChange } from './administrator-words';
import { codeNeeded, Refusal, unanswered } from './refusal';
import { Box, JustMade, justMade } from './secure-dialogs';
import { PasswordReadyDialog, type ReadyPassword } from './password-ready-dialog';
import { alsoRuns, hasRole, sentTick } from './run-recoveries';
import { RunRecoveriesField } from './run-recoveries-field';
import { ViewAccessFields } from './view-access';
import { chosenGrants, viewChoice, takenDepartments, departmentName, viewLabel, type ViewChoice, type ViewGrant } from './view-grants';
const roles = ['SYSTEM_ADMIN', 'GENERAL_MANAGER', 'DISPATCHER_MANAGER', 'IT_SPECIALIST', 'TEAM_LEAD', 'SAFETY_MANAGER', 'SAFETY_LEAD', 'SAFETY_STAFF', 'INSURANCE_CLAIMS_MANAGER', 'RECOVERY_MANAGER', 'VIEWER'];
// Roles that can be responsible for invitations and applications; losing them (or the account) hands those records over.
const RESPONSIBLE = ['DISPATCHER_MANAGER', 'SYSTEM_ADMIN', 'GENERAL_MANAGER'];
interface OpenRecords { invitations: number; applications: number; changes: number; itSetup: number; removals?: number; leave?: number; forwarding?: number; total: number }
// viewAccess: the departments they may also read (section 39); an older API sends none.
// emergency: the emergency administrator (section 67), never used day to day; an older API sends none.
type ManagedUser = StaffUser & { mustChangePassword?: boolean; memberId?: string | null; /** Open load recoveries they are named on (section 102). */ openRecoveries?: number; viewAccess?: ViewGrant[]; /** What the API takes (section 102 slice 2). */ viewDepartments?: string[]; emergency?: boolean; lastLoginAt?: string | null; /** Whether any administrator gets the Telegram message about a changed administrator (section 92 slice 4); an older API sends none and asks no code. */ administratorsTold?: boolean };
interface Saved { sessionsRevoked?: boolean; generatedPassword?: string; handedOver?: number }
/** A dispatcher record a team lead account can link to; what the account sees follows the team it leads. */
export interface LeadChoice { id: string; name: string; team: string | null; companyEmail?: string | null }
/**
 * Staff accounts with status tabs and search kept in the URL; filtering happens here because the API returns every account.
 * `page` renders it as the Staff accounts page; otherwise it is a card on Settings (an older API without that page).
 */
export function UserManagement({ users, currentUserId, filters, page = false, leads = [], notice }: { users: ManagedUser[]; currentUserId: string; filters: Record<string, string>; page?: boolean; leads?: LeadChoice[]; notice?: React.ReactNode }) {
  const router = useRouter();
  const toast = useToast();
  const [editing, setEditing] = useState<ManagedUser | null>(null);
  const [open, setOpen] = useState(false);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState('');
  // Someone became an administrator since the page was read: only a reload shows the code field.
  const [stale, setStale] = useState<ApiError | null>(null);
  const [highlight, setHighlight] = useState('');
  const [resetting, setResetting] = useState(false);
  // Section 92 slice 4: an administrator's account asks for your code first, in a dialog over the editor, which keeps what was typed.
  const [confirming, setConfirming] = useState<{ change: AdministratorChange; body: Record<string, unknown> } | null>(null);
  const told = users[0]?.administratorsTold;
  const [ready, setReady] = useState<ReadyPassword | null>(null);
  const searched = users.filter(user => `${user.firstName} ${user.lastName} ${user.email}`.toLowerCase().includes(filters.search.toLowerCase()));
  // Section 67: a role filter beside the search.
  const byRole = (filters.role ?? 'ALL') === 'ALL' ? searched : searched.filter(user => hasRole(user, filters.role));
  const visible = byRole.filter(user => filters.status === 'ALL' || user.status === filters.status);
  const filtered = filters.search !== '' || filters.status !== 'ALL' || (filters.role ?? 'ALL') !== 'ALL';
  const roleOptions = [...new Set([...users.map(user => user.role), ...(users.some(user => user.runsLoadRecoveries) ? ['RECOVERY_MANAGER'] : [])])];
  const [role, setRole] = useState('DISPATCHER_MANAGER');
  const [leadId, setLeadId] = useState('');
  const [status, setStatus] = useState('ACTIVE');
  const [views, setViews] = useState<ViewChoice>(viewChoice());
  const viewsKnown = users.some(user => user.viewAccess !== undefined);
  // Section 102: the tick shows once the API knows it.
  const [runs, setRuns] = useState(false), runsKnown = users.some(user => user.runsLoadRecoveries !== undefined);
  // A manager's open records, loaded when the change would take their access away (designed as HandOverOnDeactivateScreen).
  const [records, setRecords] = useState<OpenRecords | 'loading' | 'failed' | null>(null);
  function edit(user: ManagedUser | null) { setEditing(user); setError(''); setStale(null); setOpen(true); setRole(user?.role ?? 'DISPATCHER_MANAGER'); setLeadId(user?.memberId ?? ''); setStatus(user?.status ?? 'ACTIVE'); setViews(viewChoice(user?.viewAccess)); setRuns(!!user?.runsLoadRecoveries); setRecords(null); }
  const responsible = !!editing && editing.status === 'ACTIVE' && RESPONSIBLE.includes(editing.role);
  const losesAccess = responsible && (status === 'INACTIVE' || !RESPONSIBLE.includes(role));
  async function change(next: { role?: string; status?: string }) {
    if (next.role !== undefined) setRole(next.role);
    if (next.status !== undefined) setStatus(next.status);
    const nextRole = next.role ?? role, nextStatus = next.status ?? status;
    if (!editing || !responsible || records !== null || (nextStatus !== 'INACTIVE' && RESPONSIBLE.includes(nextRole))) return;
    await loadRecords(editing.id);
  }
  async function loadRecords(id: string) {
    setRecords('loading');
    try { setRecords(await readApi<OpenRecords>(`users/${id}/open-records`)); } catch { setRecords('failed'); }
  }
  const takers = users.filter(user => user.status === 'ACTIVE' && RESPONSIBLE.includes(user.role) && user.id !== editing?.id && !user.emergency);
  // Section 67: another administrator marks the emergency account (shown only when the API knows it).
  const emergencyKnown = users.some(user => user.emergency !== undefined);
  const offerEmergency = emergencyKnown && !!editing && editing.id !== currentUserId && role === 'SYSTEM_ADMIN' && status === 'ACTIVE';
  const takerOptions = takers.map(user => ({ value: user.id, label: `${user.firstName} ${user.lastName} · ${roleLabel(user.role)}${user.id === currentUserId ? ' (you)' : ''}` }));
  const leadEmail = leads.find(lead => lead.id === leadId)?.companyEmail;
  // The email fills in from the record only when the account becomes a team lead or moves to another record; editing a
  // team lead's name or status leaves their email as it is.
  const emailFromRecord = role === 'TEAM_LEAD' && !!leadId && !(editing?.role === 'TEAM_LEAD' && editing.memberId === leadId);
  const linked = (user: ManagedUser) => leads.find(lead => lead.id === user.memberId);
  const named = (body: Record<string, unknown>, key: string) => String(body[key] ?? '').trim();
  const send = (body: Record<string, unknown>) => mutate<Saved>(editing ? `users/${editing.id}` : 'users', editing ? 'PATCH' : 'POST', body);
  function saved(body: Record<string, unknown>, result: Saved) {
    // A revoked own session: discard the authenticated router cache.
    // eslint-disable-next-line @next/next/no-location-assign-relative-destination
    if (editing?.id === currentUserId && result.sessionsRevoked !== false) { window.location.assign('/login'); return; }
    const email = named(body, 'email').toLowerCase(), handed = result.handedOver ?? 0;
    setHighlight(email);
    if (editing) toast({ title: 'User updated', description: [result.sessionsRevoked === false ? '' : 'Their existing sessions have ended.', handed ? `${handed} open record${handed === 1 ? '' : 's'} handed over.` : ''].filter(Boolean).join(' ') || undefined });
    else if (result.generatedPassword) setReady({ kind: 'created', name: `${named(body, 'firstName')} ${named(body, 'lastName')}`, firstName: named(body, 'firstName'), email, password: result.generatedPassword });
    setConfirming(null); setOpen(false); router.refresh();
  }
  const startOver = () => { setConfirming(null); setResetting(false); setOpen(false); router.refresh(); };
  function refused(error: unknown) {
    setConfirming(null);
    if (codeNeeded(error)) { setStale(error); return; }
    setError(errorMessage(error, 'Unable to save the user. Your entries have been kept.'));
    // They may have gained open records since the check: load them again so the dialog can ask who takes over.
    if (error instanceof ApiError && error.kind === 'conflict' && editing && losesAccess) void loadRecords(editing.id);
  }
  async function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (pending || stale) return;
    const data: Record<string, FormDataEntryValue> = Object.fromEntries(new FormData(event.currentTarget));
    if (!data.handOverTo) delete data.handOverTo;
    const emergencyChoice = offerEmergency ? { emergency: data.emergency === 'on' } : {};
    delete data.emergency;
    const grants = chosenGrants(role, views);
    if (role === 'VIEWER' && !grants.length) { setError('Choose at least one department they can view.'); return; }
    if (emailFromRecord && !leadEmail) { setError('Record their company email on their dispatcher record first. A team lead signs in with it.'); return; }
    // Name-only edits keep sessions; email, role and status changes end them.
    // View-only departments go only to an API that knows them, so an older one still takes other edits.
    const body: Record<string, unknown> = { ...(viewsKnown || grants.length ? { ...data, viewAccess: grants } : data), ...emergencyChoice, ...(runsKnown ? sentTick(editing, role, runs) : {}) };
    setError('');
    const change = told === undefined ? null : administratorChange(editing && { ...editing, record: linked(editing)?.name }, { firstName: named(body, 'firstName'), lastName: named(body, 'lastName'), email: named(body, 'email'), role, status, ...emergencyChoice,
      handOver: takerOptions.find(taker => taker.value === body.handOverTo)?.label,
      record: role === 'TEAM_LEAD' ? leads.find(lead => lead.id === leadId)?.name : undefined, views: viewLabel(grants), runs: runsKnown && alsoRuns(role, runs) }, editing?.id === currentUserId, roleLabel);
    if (change) { setConfirming({ change, body }); return; }
    setPending(true);
    try { saved(body, await send(body)); } catch (error) { refused(error); } finally { setPending(false); }
  }
  const description = 'People who can sign in to the workspace. Applicants don’t need accounts.';
  const add = (size?: 'sm') => <Button size={size} onClick={() => edit(null)}><Plus aria-hidden="true" className="size-4" />Add staff member</Button>;
  return <div className={page ? 'space-y-6' : 'mt-8 space-y-5'}>
    {page && <PageHeader title="Staff accounts" description={description} action={add()} />}
    {notice}
    <Card>
      {!page && <CardHeader title="Staff accounts" description={description} actions={add('sm')} />}
      <FilterBar path={page ? '/staff-accounts' : '/settings/sign-in'} filters={filters} defaults={USER_DEFAULTS} searchLabel="Search name or email" statuses={[
        { key: 'ACTIVE', label: 'Active', count: searched.filter(user => user.status === 'ACTIVE').length },
        { key: 'INACTIVE', label: 'Inactive', count: searched.filter(user => user.status === 'INACTIVE').length },
        { key: 'ALL', label: 'All', count: searched.length }]}>
        <label className="sr-only" htmlFor="staff-role">Role</label>
        <select id="staff-role" value={filters.role ?? 'ALL'} className="h-(--control) rounded-md border border-input bg-background px-2 text-sm" onChange={event => router.push(queueHref(page ? '/staff-accounts' : '/settings/sign-in', filters, { role: event.target.value }))}>
          <option value="ALL">Every role</option>{roleOptions.map(role => <option key={role} value={role}>{roleLabel(role)}</option>)}
        </select>
      </FilterBar>
      <Table caption="Internal staff accounts" rows={visible} rowKey={user => user.id} className="border-t border-border"
        rowClassName={user => highlight === user.email.toLowerCase() ? 'bg-success-background/50' : undefined} columns={[
          { key: 'person', label: 'Name', primary: true, cell: user => <Person name={`${user.firstName} ${user.lastName}`} secondary={user.email} /> },
          { key: 'role', label: 'Role', cell: user => <>{roleLabel(user.role)}{[user.role === 'TEAM_LEAD' && linked(user) && (linked(user)!.team ?? 'No team led'), user.emergency && 'Emergency account', user.runsLoadRecoveries && 'Also runs load recoveries'].filter(Boolean).map(line => <span key={String(line)} className="block text-[13px] text-muted-foreground">{line}</span>)}</> },
          ...(viewsKnown ? [{ key: 'views', label: 'Also views', cell: (user: ManagedUser) => user.viewAccess?.length
            ? <span className="flex flex-wrap gap-1">{user.viewAccess.map(({ department }) => <span key={department} className="inline-flex h-[22px] items-center gap-1 whitespace-nowrap rounded-md border border-dashed border-border px-2 text-xs font-medium text-muted-foreground"><Eye aria-hidden="true" className="size-3.5" />{departmentName(department)}</span>)}</span>
            : <span className="text-muted-foreground">—</span> }] : []),
          { key: 'last', label: 'Last sign-in', hideBelow: 'md', nowrap: true, muted: true, cell: user => user.lastLoginAt ? <LocalTime iso={user.lastLoginAt} format="date" /> : 'Never' },
          { key: 'status', label: 'Status', cell: user => <span className="flex flex-wrap gap-1.5"><StatusBadge status={user.status} />{user.mustChangePassword && <Badge label="Password change pending" tone="warning" />}</span> },
          { key: 'action', label: 'Actions', srOnly: true, action: true, align: 'right', cell: user => <Button variant="outline" size="sm" onClick={() => edit(user)}>Edit<span className="sr-only"> {user.email}</span></Button> },
        ]} empty={<EmptyState compact title={filtered ? 'No matching accounts' : 'No staff accounts'} description={filtered ? 'Try another status, name or email.' : undefined} />}
        footer={<p className="text-[13px] text-muted-foreground">{visible.length} of {users.length} staff account{users.length === 1 ? '' : 's'} · up to 200 shown.</p>} />
    </Card>
    {open && <Dialog open onClose={() => setOpen(false)} busy={pending} title={editing ? `Edit ${editing.firstName} ${editing.lastName}` : 'Add staff member'} actions={stale ? <Button type="button" onClick={startOver}>Reload</Button> : <Button type="submit" form="user-editor">{pending ? 'Saving…' : editing ? (losesAccess && records && typeof records === 'object' && records.total > 0 ? (status === 'INACTIVE' ? 'Hand over and deactivate' : 'Hand over and save') : 'Save changes') : 'Create account'}</Button>}>
      <form id="user-editor" onSubmit={submit} className="space-y-4">
        <div className="grid gap-4 sm:grid-cols-2"><Input label="First name" name="firstName" defaultValue={editing?.firstName} required maxLength={100} width="full" /><Input label="Last name" name="lastName" defaultValue={editing?.lastName} required maxLength={100} width="full" /></div>
        {emailFromRecord ? <Input key={`lead-${leadId}`} label="Email" name="email" type="email" value={leadEmail ?? ''} readOnly required width="full"
          hint={leadEmail ? 'A team lead signs in with their company email, from their dispatcher record.' : 'Record their company email on their dispatcher record first. A team lead signs in with it.'} />
          : <Input key="email" label="Email" name="email" type="email" defaultValue={editing?.email} required maxLength={254} width="full" />}
        <div className="grid gap-4 sm:grid-cols-2"><Select label="Role" name="role" value={role} onChange={event => void change({ role: event.target.value })} width="full" options={roles.map(role => ({ value: role, label: roleLabel(role) }))} /><Select label="Status" name="status" value={status} onChange={event => void change({ status: event.target.value })} width="full" options={[{ value: 'ACTIVE', label: 'Active' }, { value: 'INACTIVE', label: 'Inactive' }]} /></div>
        {offerEmergency && <Checkbox name="emergency" defaultChecked={!!editing?.emergency} label="Emergency administrator" description="Never used day to day: never offered as a manager, gets no IT alerts, and each of its sign-ins alerts the other administrators. Keep its password and authenticator sealed." />}
        {losesAccess && records === 'loading' && <p role="status" className="text-sm text-muted-foreground">Checking their open invitations and applications…</p>}
        {losesAccess && records === 'failed' && <>
          <Alert tone="warning"><p>Their open records couldn’t be checked. If they may have any, choose who takes them over.</p></Alert>
          <Select id="hand-over-to" label="Hand them over to" optional name="handOverTo" defaultValue="" placeholder="Choose a manager" width="full" options={takerOptions} /></>}
        {losesAccess && records && typeof records === 'object' && records.total > 0 && <Card>
          <CardHeader title={`${editing?.firstName} has ${records.total} open record${records.total === 1 ? '' : 's'}`} />
          <div className="space-y-4 px-4 pb-4 pt-3 sm:px-5">
            <ul className="space-y-2 text-sm">{([['Invitations not used yet', records.invitations], ['Applications in progress or awaiting review', records.applications], ['Waiting for the applicant’s changes', records.changes], ['Approved, IT setup not finished', records.itSetup], ...(records.removals ? [['Dispatchers leaving, IT removal not finished', records.removals]] as const : []), ...(records.leave ? [['People on leave, with their mail and calls or IT’s notices going to them', records.leave]] as const : []), ...(records.forwarding ? [['Forwarding rules sending someone who left’s mail to them', records.forwarding]] as const : [])] as const)
              .map(([label, count]) => <li key={label} className="flex justify-between gap-3"><span>{label}</span><span className="font-semibold tabular-nums">{count}</span></li>)}</ul>
            <Select id="hand-over-to" label="Hand them over to" name="handOverTo" required placeholder="Choose a manager" width="full"
              options={takerOptions}
              hint={`All ${records.total} move together. Finished applications stay with ${editing?.firstName} for the record. Applicants aren’t told; their links keep working.${records.removals ? ' New email from a leaving dispatcher goes to the new manager instead, and IT sees that on the checklist.' : ''}${records.leave ? ' Mail and calls from someone on leave go to the new manager instead, and IT sees that on their checklist.' : ''}${records.forwarding ? ' IT is asked to change each forwarding rule to the new manager.' : ''}`} />
          </div></Card>}
        {role === 'TEAM_LEAD' && <Select label="Team lead’s dispatcher record" name="memberId" value={leadId} onChange={event => setLeadId(event.target.value)} required placeholder="Choose a dispatcher" width="full"
          options={leads.map(lead => ({ value: lead.id, label: lead.team ? `${lead.name} · leads ${lead.team}` : `${lead.name} · leads no team yet` }))}
          hint="They see and act only for the team this dispatcher leads. Changing it ends their sessions." />}
        {runsKnown && <RunRecoveriesField role={role} status={status} on={runs} onChange={setRuns} views={viewsKnown && chosenGrants(role, views).length > 0}
          saved={editing && { firstName: editing.firstName, role: editing.role, status: editing.status, runs: !!editing.runsLoadRecoveries, twoStep: !!editing.mfaEnabled, openRecoveries: editing.openRecoveries ?? 0 }} />}
        {/* Section 51: GmRoleScreen. */}
        {role === 'GENERAL_MANAGER' && <Alert tone="info" title="What a GM can do"><ul className="list-disc space-y-1 pl-5">
          <li>Everything in Onboarding, Dispatch and Safety, for every record: what a dispatch manager and the Safety Director do.</li>
          <li>Drug and alcohol test results, as the designated employer representative, and full SSNs. Each view is recorded.</li>
          <li>Read IT tasks; Lists and Telegram groups.</li>
          <li>Not staff accounts, Settings or the deleting switch in Keeping records.</li></ul></Alert>}
        {role === 'GENERAL_MANAGER' && editing?.role === 'SYSTEM_ADMIN' && <Alert tone="warning" title={`${editing.firstName} stops being an administrator`}><p>Their sessions end and they sign in again. Two-step verification stays required; as a GM they may also use emailed codes and trust a device.</p></Alert>}
        {(viewsKnown || role === 'VIEWER') && <ViewAccessFields role={role} departments={takenDepartments(users)} runs={runsKnown && alsoRuns(role, runs)} choice={views} onChange={setViews} name={editing?.firstName} mfaEnabled={editing?.mfaEnabled} />}
        {!editing && <p className="text-[13px] leading-5 text-muted-foreground">We’ll create a first password for you to send them. They replace it with their own when they first sign in.</p>}
        {editing && (editing.id === currentUserId
          ? <p className="text-[13px] leading-5 text-muted-foreground">Change your own password in <Link href="/account/security" className="font-medium underline">Account security</Link>.</p>
          : <div className="flex flex-wrap items-center justify-between gap-3 rounded-md border p-3"><div className="min-w-0 flex-1"><p className="text-sm font-medium">Password</p><p className="text-[13px] leading-5 text-muted-foreground">Forgotten, or the first one was lost? Create a new one to send them.</p></div>
            <Button type="button" variant="outline" size="sm" onClick={() => setResetting(true)}><KeyRound aria-hidden="true" className="size-4" />Reset password</Button></div>)}
        {editing && <Alert tone="warning"><p>Changing the email, role or status ends this user’s existing sessions; name changes do not.{editing.id === currentUserId && ' If you change those on your own account, you will need to sign in again.'}</p></Alert>}
        {stale ? <Refusal error={stale}>{errorMessage(stale)}</Refusal> : <Notice message={error} error />}
      </form>
    </Dialog>}
    {/* The editor stays open behind both, so anything typed there is kept. */}
    {confirming && <AdministratorChangeDialog change={confirming.change} told={told} yours={editing?.id === currentUserId} onClose={() => setConfirming(null)} send={async code => saved(confirming.body, await send({ ...confirming.body, ...code }))} onRefused={refused}
      onReload={startOver} />}
    {resetting && editing && <ResetPasswordDialog user={editing} told={told} onReload={startOver} onClose={lost => { setResetting(false); if (lost) router.refresh(); }}
      onReset={password => { setResetting(false); if (password) setReady({ kind: 'reset', name: `${editing.firstName} ${editing.lastName}`, firstName: editing.firstName, email: editing.email, password }); router.refresh(); }} />}
    {ready && <PasswordReadyDialog ready={ready} onClose={() => setReady(null)} />}
  </div>;
}

/** Section 92, SecureMakeAdminScreen and SecureEditAdminScreen: what changes on an administrator's account, then your own code. */
function AdministratorChangeDialog({ change, told, yours, send, onClose, onRefused, onReload }: { change: AdministratorChange; told: boolean | undefined; yours: boolean; send: (code: { code?: string }) => Promise<void>; onClose: () => void; onRefused: (error: unknown) => void; onReload: () => void }) {
  const [pending, setPending] = useState(false), [lost, setLost] = useState<unknown>(null), code = useAdministratorCode(true, told);
  async function save(event: React.FormEvent) {
    event.preventDefault();
    if (pending || !code.ready()) return;
    setPending(true);
    try { await send(code.body); }
    // Any other refusal is about what was typed, so it shows in the editor, where it can be put right.
    catch (failure) { setPending(false); if (code.refused(failure)) return; if (unanswered(failure)) setLost(failure); else onRefused(failure); }
  }
  return <Dialog open size="sm" busy={pending} protectChanges={false} focusTitle onClose={lost ? onReload : onClose} title={change.title} description={change.description} closeLabel={code.usedUp || lost ? 'Close' : undefined}
    actions={code.usedUp ? undefined : lost ? <Button type="button" onClick={onReload}>Reload</Button> : <Button type="submit" form="administrator-change" disabled={pending}>{pending ? change.busy : change.action}</Button>}>
    <form id="administrator-change" onSubmit={save} noValidate className="space-y-4 text-sm">
      {code.usedUp ? <CodesUsedUp code={code} nothing={change.refused} />
        : lost ? <Refusal error={lost} title="We don’t know if it worked">The connection was lost. Reload to see whether it was saved.</Refusal>
          : <><Box title="What changes">{change.lines.map(line => <li key={line} className="break-words">{line}</li>)}</Box><AdministratorCodeField code={code} leaves={change.leaves} joins={change.joins} yours={yours} /></>}
    </form>
  </Dialog>;
}

function ResetPasswordDialog({ user, told, onClose, onReload, onReset }: { user: ManagedUser; told: boolean | undefined; /** lost: an answer was lost, so the list may be out of date. */ onClose: (lost: boolean) => void; onReload: () => void; onReset: (password: string | undefined) => void }) {
  const [pending, setPending] = useState(false), [error, setError] = useState<unknown>(null), [lost, setLost] = useState(false);
  const code = useAdministratorCode(user.role === 'SYSTEM_ADMIN', told), name = `${user.firstName} ${user.lastName}`, reload = codeNeeded(error);
  async function reset() {
    if (pending || !code.ready()) return;
    setPending(true);
    try { onReset((await mutate<{ generatedPassword?: string }>(`users/${user.id}`, 'PATCH', { generatePassword: true, ...(justMade(error) ? { again: true } : {}), ...code.body })).generatedPassword); }
    catch (failure) { if (!code.refused(failure)) setError(failure); setLost(value => value || unanswered(failure)); setPending(false); }
  }
  return <Dialog open size="sm" tone="danger" busy={pending} protectChanges={false} focusTitle={code.asked} onClose={() => onClose(lost)} title={`Reset ${name}’s password?`} closeLabel={code.usedUp ? 'Close' : undefined}
    description="Their current password stops working and they’re signed out everywhere."
    actions={code.usedUp ? undefined : reload ? <Button type="button" onClick={onReload}>Reload</Button> : <Button type="button" variant="destructive" disabled={pending} onClick={() => void reset()}>{pending ? 'Resetting…' : lost || justMade(error) ? 'Reset again' : 'Reset password'}</Button>}>
    <div className="space-y-3 text-sm">{code.usedUp ? <CodesUsedUp code={code} nothing={lost ? '' : `Nothing was changed for ${name}.`} /> : <>
      {justMade(error) ? <JustMade error={error as ApiError} />
        : unanswered(error) ? <Refusal error={error} title="We don’t know if it worked">The connection was lost. The password may already be changed, and it can’t be shown again. Reset again to get one that works.</Refusal>
          : error ? <Refusal error={error}>{errorMessage(error, 'Unable to reset the password. Please try again.')}</Refusal> : null}
      {!reload && <><p>You’ll see a new password once, to send them.</p>
      {user.status === 'ACTIVE' && <p>If someone else may be in the account, use <Link href="/staff-security" target="_blank" className="font-medium underline">Secure account in Security (opens in a new tab)</Link>: this keeps Google and Telegram connected.</p>}
      <AdministratorCodeField code={code} onEnter={() => void reset()} /></>}</>}</div>
  </Dialog>;
}
