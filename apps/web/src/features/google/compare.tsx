'use client';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { useFocusList, type CompareFrom } from '@/features/it/compare-from';
import { asideBadge, closedWhenMoved } from '@/features/it/compare-link';
import { MarkDialog } from '@/features/it/mark-dialog';
import { Said } from '@/features/it/register-state';
import { knownWords } from '@/features/it/says-words';
import { Check, Ellipsis, ExternalLink, Mail, RefreshCw, Undo2, UserMinus, UserPlus } from 'lucide-react';
import { Alert, Notice } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Dialog } from '@/components/ui/dialog';
import { DropdownMenu } from '@/components/ui/dropdown-menu';
import { Input, Select } from '@/components/ui/field';
import { LocalTime } from '@/components/ui/local-time';
import { DescriptionList } from '@/components/ui/description-list';
import { Badge, type StatusTone } from '@/components/ui/status-badge';
import { Table } from '@/components/ui/table';
import { Tabs, TabsSelect } from '@/components/ui/tabs';
import { useToast } from '@/components/ui/toast';
import { focusRow, rowButton } from '@/components/row-focus';
import { StatCard } from '@/components/workspace-ui';
import { ApiError, errorMessage, mutate } from '@/lib/client-api';
import { failureWords, possessive, type CompareAccount, type CompareKind, type CompareRow, type GoogleCompare } from './types';

/**
 * Accounts register › Compared with Google (section 71 part 2: GoogleMismatchScreen, GoogleMismatchPhoneScreen). Mark as
 * known keeps a row out of Needs a look, with why, until Google or the record changes. Section 83 slice 2
 * (DispatchGroupCompareScreen, DispatchGroupCompareRemoveScreen): Add on Not in Dispatch group and Remove on In group,
 * shouldn't be, when the API offers them; each asks first and runs in Google. Nothing else here changes Google.
 */
const KIND: Record<string, [string, StatusTone]> = {
  LEFT_ACTIVE: ['Left, still active', 'danger'], STAFF_SUSPENDED: ['Staff sign-in, suspended', 'warning'], HELD_SUSPENDED: ['Suspended, still working', 'warning'], NOT_IN_GOOGLE: ['Not in Google', 'warning'],
  NOBODY_HERE: ['Not in the workspace', 'warning'], GROUP_MISSING: ['Not in Dispatch group', 'info'], GROUP_EXTRA: ['In group, shouldn’t be', 'info'],
  MATCHING: ['Matches', 'success'], OTHER_DOMAIN: ['Another company', 'neutral'],
};
const NOT_HERE = 'In Google, not in the workspace';
const STATE: Record<string, string> = { ACTIVE: 'Active', SUSPENDED: 'Suspended', ARCHIVED: 'Archived', NOT_FOUND: 'No user' };
const STATUS: Record<string, string> = { ACTIVE: 'Active', ONBOARDING: 'Onboarding', LEFT: 'Left', INACTIVE: 'Staff sign-in turned off', SYSTEM_ADMIN: 'Administrator', IT_SPECIALIST: 'IT',
  DISPATCHER_MANAGER: 'Dispatch manager', GENERAL_MANAGER: 'General manager', TEAM_LEAD: 'Team lead', SAFETY_MANAGER: 'Safety Director', SAFETY_STAFF: 'Safety Manager',
  SAFETY_LEAD: 'Safety lead', VIEWER: 'View only', INSURANCE_CLAIMS_MANAGER: 'Claims manager', RECOVERY_MANAGER: 'Recovery manager' };
const googleSays = (row: CompareRow): ReactNode => {
  if (!row.google) return 'Not read: another company’s Google account';
  // Section 99: the row's email is only another address of the account, so Google lists it under its main one.
  const parts = [`${STATE[row.google.state] ?? 'Checked'}${row.google.main ? ` as ${row.google.main}` : ''}`];
  if (row.google.orgUnitPath && row.google.state !== 'NOT_FOUND') parts.push(`in ${row.google.orgUnitPath}`);
  if (row.google.member === true) parts.push('Dispatch group member');
  if (row.google.member === false && row.kind === 'GROUP_MISSING') parts.push('not in the Dispatch group');
  // Section 81 slice 4: 2-step from the same read (an older API, or a read from before it, says nothing).
  if (typeof row.google.twoStepOn === 'boolean' && row.google.state !== 'NOT_FOUND') parts.push(`2-step ${row.google.twoStepOn ? 'on' : 'off'}`);
  // The time when the read has it; otherwise the day as a picked day (midday UTC), so the server and the browser show the same date.
  return <>{parts.join(' · ')}{row.google.lastLoginAt ? <> · signed in <LocalTime iso={row.google.lastLoginAt} /></>
    : row.google.lastLoginDay ? <> · signed in <LocalTime iso={`${row.google.lastLoginDay.slice(0, 10)}T12:00:00.000Z`} format="date"/></>
    : typeof row.google.twoStepOn === 'boolean' && row.google.state !== 'NOT_FOUND' ? ' · never signed in' : null}</>;
};
const rowId = (row: Pick<CompareRow, 'account' | 'kind' | 'email'>) => `google-row-${row.account ?? ''}-${row.kind}-${row.email}`;
/** An email that may wrap only after its dots and the @ (a hidden break opportunity), never in the middle of a word. */
const wrapEmail = (email: string) => email.split(/(?<=[.@])/).map((part, index) => <span key={index} className="whitespace-nowrap">{part}<wbr/></span>);
const accountName = (account: CompareAccount) => account.mcName ?? 'Main company';
const NOT_CHECKED: Record<string, string> = { NEEDS_KEY: 'needs a new key', NOT_TESTED: 'not tested yet', CHECKS_OFF: 'checks off', KEY_UNREADABLE: 'key can’t be opened' };
const PAUSED: Record<string, string> = { NEEDS_KEY: 'Google refused its key', NOT_TESTED: 'its key hasn’t passed a test', KEY_UNREADABLE: 'its key can’t be opened' };
const pausedWords = (account: CompareAccount) => PAUSED[account.paused ?? ''] ?? 'can’t be read';
const hereWords = (row: CompareRow) => row.here ? `${row.here.name} · ${STATUS[row.here.status] ?? 'Recorded'}` : 'No record here';

export function GoogleComparePage({ data, from }: { data: GoogleCompare; from?: CompareFrom }) {
  const router = useRouter(), toast = useToast();
  const [tab, setTab] = useState(from?.list === 'known' || from?.list === 'matching' ? from.list : 'look'), [search, setSearch] = useState('');
  // Section 75: one comparison per Google account (the main company's and each MC's whose checks are on); All shows every one.
  const accounts = data.accounts ?? [];
  const [account, setAccount] = useState(accounts.length === 1 ? accounts[0].key : accounts.find(entry => entry.key === from?.account)?.key ?? 'all');
  useFocusList(from, 'google-differences');
  // From the register's Not in the workspace: only those rows of Needs a look, until Show all.
  const [only, setOnly] = useState(from?.list === 'outside');
  const chosen = accounts.find(entry => entry.key === account) ?? null;
  // The read shown at the top: the chosen account's, or the main company's (an older API, or All with the main company only).
  const head = chosen ?? (accounts.length ? null : { ...data, connectionId: null, mcName: null });
  const rowsShown = data.rows.filter(row => account === 'all' || row.account === undefined || row.account === account);
  const [busy, setBusy] = useState(false), [error, setError] = useState('');
  const [marking, setMarking] = useState<CompareRow | null>(null), [note, setNote] = useState('');
  const [mailbox, setMailbox] = useState<CompareRow | null>(null);
  const [grouping, setGrouping] = useState<CompareRow | null>(null);
  // The group a row's dialog names: its own account's (an older API sends none: then the dialog says the Dispatch group).
  const groupOf = (row: CompareRow) => accounts.find(entry => entry.key === row.account)?.dispatchGroup ?? (accounts.length ? null : data.dispatchGroup) ?? null;
  const whose = (row: CompareRow) => { const mc = accounts.find(entry => entry.key === row.account)?.mcName; return mc ? `${mc}’s Dispatch group` : 'the Dispatch group'; };
  const q = search.trim().toLowerCase();
  const match = (row: CompareRow) => !q || row.email.includes(q) || (row.here?.name.toLowerCase().includes(q) ?? false) || (row.google?.main?.includes(q) ?? false);
  const differs = rowsShown.filter(row => row.kind !== 'MATCHING' && row.kind !== 'OTHER_DOMAIN');
  const lists: Record<string, CompareRow[]> = { look: differs.filter(row => !row.known), known: differs.filter(row => row.known),
    matching: rowsShown.filter(row => row.kind === 'MATCHING'), other: rowsShown.filter(row => row.kind === 'OTHER_DOMAIN') };
  const count = (...kinds: CompareKind[]) => lists.look.filter(row => kinds.includes(row.kind as CompareKind)).length;
  /** Marking was refused because the difference changed or went: the window can only be closed. */
  const [gone, setGone] = useState(false);
  /** The mark's window opens from its row's menu, whose item is gone by the time it closes: the row's menu gets the focus, or the list when the row has gone. */
  const closeMark = (row: CompareRow) => { setMarking(null); requestAnimationFrame(() => (rowButton(rowId(row), true) ?? document.getElementById('google-differences'))?.focus()); };
  async function run(path: string, body: unknown, done: string) {
    setBusy(true); setError('');
    try { await mutate(path, 'POST', body); toast({ title: done }); setMarking(null); setMailbox(null); requestAnimationFrame(() => focusRow([], 'google-differences')); router.refresh(); }
    catch (failure) { setGone(failure instanceof ApiError && failure.status === 409); setError(errorMessage(failure, 'That didn’t work. Try again.')); router.refresh(); }
    finally { setBusy(false); }
  }
  /** Who the row is, for the Add and Remove dialog: a dispatcher, a staff sign-in (by role), someone who left, or nobody here. */
  const whoIs = (row: CompareRow) => !row.here ? (row.group === 'REMOVE' ? 'Nobody here holds this email. ' : '')
    : row.group === 'ADD' ? `${row.here.name} is a dispatcher working here. `
    : row.here.userId ? `${row.here.name} (${STATUS[row.here.status] ?? 'staff'}) isn’t a dispatcher. `
    : row.here.status === 'LEFT' ? `${row.here.name} left. ` : `${row.here.name} isn’t a dispatcher working here. `;
  /** Where the press is recorded (google-actions.ts compareGroup): a dispatch record's History, a staff member's security history, or yours. */
  const recordedWhere = (row: CompareRow) => row.here?.memberId ? `In ${row.here.name}’s History, with your name and Google’s request number`
    : row.here?.userId ? `In ${row.here.name}’s security history (Admin › Security), with your name` : 'In Security history (Admin › Security, seen by administrators), with your name';
  async function changeGroup(row: CompareRow) {
    setBusy(true); setError('');
    try {
      const done = await mutate<{ done: 'ADDED' | 'REMOVED' | null; already?: boolean; unconfirmed?: boolean; recorded?: boolean }>('google/compare/group', 'POST', { kind: row.kind, email: row.email, account: row.account });
      const unsaved = done.recorded === false ? ' It couldn’t be recorded.' : '';
      // Something to act on (not confirmed, or not recorded) stays until it is dismissed, with the alert icon.
      toast(done.unconfirmed ? { tone: 'danger', title: 'Google didn’t confirm it', description: `Read Google now before trying again.${unsaved}` }
        : { tone: done.recorded === false ? 'danger' : 'success', title: done.already ? 'Google already matched' : row.group === 'ADD' ? 'Added to the Dispatch group' : 'Removed from the Dispatch group', description: unsaved.trim() || undefined });
      setGrouping(null);
      // The row (and its button) goes on refresh: keep keyboard focus on the differences card, which stays.
      requestAnimationFrame(() => document.getElementById('google-differences')?.focus());
      router.refresh();
    } catch (failure) { setError(errorMessage(failure, 'Google didn’t do it. Nothing was changed.')); router.refresh(); }
    finally { setBusy(false); }
  }
  // A read they asked for found the key refused: the button they pressed is gone, so the focus goes to what replaced it.
  const asked = useRef(false);
  useEffect(() => { if (!asked.current) return; asked.current = false; if (chosen?.paused) document.getElementById('google-paused')?.focus(); }, [data, chosen?.paused]);
  async function readNow() {
    setBusy(true); asked.current = true;
    try {
      const result = await mutate<{ read: boolean; failureCode?: string; reading?: boolean }>('google/read', 'POST', head?.connectionId ? { connectionId: head.connectionId } : undefined);
      toast(result.read ? { title: 'Google read' } : result.reading ? { title: 'Google is being read now', description: 'Refresh in a minute to see it.' } : result.failureCode ? { title: 'Couldn’t read Google', description: failureWords(result.failureCode) ?? undefined } : { title: 'Read less than a minute ago' });
      router.refresh();
    } catch (failure) { asked.current = false; toast({ title: 'Couldn’t read Google', description: errorMessage(failure, 'Try again.') }); }
    finally { setBusy(false); }
  }
  const action = (row: CompareRow) => {
    // Section 83 slice 2: a group button offered here puts Open setup or Open removal in the menu (one main button a row).
    const opening = row.here?.removalId ? { label: 'Open removal', href: `/it/tasks/removals/${row.here.removalId}` } : row.here?.setupId ? { label: 'Open setup', href: `/it/tasks/${row.here.setupId}` } : null;
    const groupButton = row.group && <Button size="sm" variant="outline" disabled={busy} onClick={() => { setGrouping(row); setError(''); }}>{row.group === 'ADD' ? <UserPlus aria-hidden="true" className="size-4"/> : <UserMinus aria-hidden="true" className="size-4"/>}{row.group === 'ADD' ? 'Add' : 'Remove'}</Button>;
    const open = groupButton ? null : row.here?.removalId ? <Button asChild size="sm" variant="outline"><Link href={`/it/tasks/removals/${row.here.removalId}`}>Open removal</Link></Button>
      : row.here?.setupId ? <Button asChild size="sm" variant="outline"><Link href={`/it/tasks/${row.here.setupId}`}>Open setup</Link></Button> : null;
    if (row.kind === 'MATCHING' || row.kind === 'OTHER_DOMAIN') return null;
    const items = [
      ...(groupButton && opening ? [{ label: opening.label, icon: ExternalLink, onSelect: () => router.push(opening.href) }] : []),
      ...(row.known ? [{ label: 'Not known any more', icon: Undo2, onSelect: () => void run('google/known/remove', { kind: row.kind, email: row.email, ...(row.account ? { account: row.account } : {}) }, 'Back in Needs a look') }]
        : [{ label: 'Mark as known', icon: Check, onSelect: () => { setMarking(row); setError(''); setGone(false); } }]),
      ...(row.kind === 'NOBODY_HERE' ? [{ label: 'Record as company mailbox', icon: Mail, onSelect: () => { setMailbox(row); setNote(''); setError(''); } }] : []),
    ];
    return <span id={rowId(row)} className="flex items-center justify-end gap-2">{groupButton}{open}<DropdownMenu label={`Actions for ${row.email}`} triggerIcon={Ellipsis} align="end" items={items}/></span>;
  };
  const table = (rows: CompareRow[], caption: string) => <Table caption={caption} rows={rows.filter(match)} rowKey={rowId} className="border-t border-border"
    empty={<p className="px-5 py-6 text-sm text-muted-foreground">Nothing here.</p>} columns={[
      { key: 'what', label: 'What', cell: row => { const [label, tone] = asideBadge(row, 'active') ?? KIND[row.kind] ?? ['Difference', 'neutral' as const]; return <Badge label={closedWhenMoved(row) ? 'Closed here, still active' : label} tone={tone} wrap={!!row.aside}/>; } },
      { key: 'email', label: 'Email', primary: true, cell: row => <span className="[overflow-wrap:anywhere]">{wrapEmail(row.email)}</span> },
      { key: 'here', label: 'Here', cell: row => <span className="flex flex-col">{hereWords(row)}{row.known && <span className="text-xs text-muted-foreground"><Said words={knownWords(row.known, row.aside === 'REPLACED')}/></span>}</span> },
      { key: 'google', label: chosen?.mcName ? `${possessive(chosen.mcName)} Google says` : 'Google says', cell: row => <span className="[overflow-wrap:anywhere]">{googleSays(row)}</span> },
      { key: 'action', label: 'Actions', srOnly: true, align: 'right', cell: row => action(row) },
    ]}/>;
  if (!data.on) return <Alert tone="info" title="Google checks are turned off">An administrator turns them on in Settings › Google Workspace, once the service account is set up.</Alert>;
  const tiles: [string, number, string, StatusTone][] = [
    ['Left or leaving, still active in Google', count('LEFT_ACTIVE'), 'Their removal may need another look', 'danger'],
    ['Recorded, not in Google', count('NOT_IN_GOOGLE'), 'A typo, or deleted in Google', 'warning'],
    [NOT_HERE, count('NOBODY_HERE'), 'Or a company mailbox to record', 'warning'],
    ['Suspended in Google, still here', count('STAFF_SUSPENDED', 'HELD_SUSPENDED'), 'Staff sign-ins and people working here', 'warning'],
    ...((head ? head.hasGroup : accounts.some(entry => entry.hasGroup)) ? [['Dispatch group differs', count('GROUP_MISSING', 'GROUP_EXTRA'), 'Missing, or shouldn’t be there', 'info'] as [string, number, string, StatusTone]] : []),
  ];
  const listTabs = [{ key: 'look', label: 'Needs a look', count: lists.look.length }, { key: 'known', label: 'Marked as known', count: lists.known.length },
    { key: 'matching', label: 'Matching', count: lists.matching.length }, { key: 'other', label: 'Not checked: another company', shortLabel: 'Not checked', count: lists.other.length }];
  // The accounts whose read failed or whose group couldn't be read: the chosen one, or every one under All.
  const shown = head ? [head] : accounts;
  const named = (entry: { mcName: string | null }) => accounts.length > 1 ? `${entry.mcName ?? 'Main company'}: ` : '';
  const read = shown.some(entry => entry.lastGoodReadAt);
  // One still showing its last read says so itself, above.
  const notChecked = (data.notChecked ?? []).filter(entry => !accounts.some(one => one.connectionId === entry.connectionId));
  // MC connections not read are named where every account shows: All, or the one account there is.
  const overview = account === 'all' || accounts.length <= 1;
  const choices = [{ key: 'all', label: `All · ${data.counts.needsLook}` }, ...accounts.map(entry => ({ key: entry.key, label: `${accountName(entry)} · ${entry.paused ? 'paused' : entry.counts.needsLook}` }))];
  return <div className="space-y-6">
    {accounts.length > 1 && <div>
      <Select id="google-account" label="Google account" width="full" className="sm:hidden" value={account} onChange={event => setAccount(event.currentTarget.value)}
        options={choices.map(item => ({ value: item.key, label: item.label }))}/>
      <div role="group" aria-label="Google account" className="hidden flex-wrap gap-2 sm:flex">
        {choices.map(item => <Button key={item.key} size="sm" variant={account === item.key ? 'secondary' : 'outline'} aria-pressed={account === item.key} onClick={() => setAccount(item.key)}>{item.label}</Button>)}
      </div>
    </div>}
    {/* Section 99: its key can't be used now. The last good read stays, as on Compared with RingCentral. */}
    {chosen?.paused ? <div id="google-paused" tabIndex={-1}><Alert tone="danger" title={chosen.paused === 'NEEDS_KEY' ? `Google refused ${possessive(accountName(chosen))} key` : `Not read now: ${pausedWords(chosen)}`}>{chosen.lastGoodReadAt ? <>Showing the last good read, <LocalTime iso={chosen.lastGoodReadAt}/>. Anything that changed since isn’t here.</> : null} An administrator fixes it in Settings › Google Workspace.</Alert></div>
    : <div className="flex flex-wrap items-start justify-between gap-3">
      <p className="text-sm text-muted-foreground">{head ? <>{accounts.length > 1 ? `${head.domain ?? ''} · ` : ''}{head.lastGoodReadAt ? <>Last read <LocalTime iso={head.lastGoodReadAt}/>{head.users !== null ? ` (${head.users} Google users${head.readMs !== null ? `, ${(head.readMs / 1000).toFixed(1)} seconds` : ''})` : ''}. </> : 'Not read yet. '}</>
        : accounts.map(entry => <span key={entry.key} className="block">{accountName(entry)} · {entry.domain}: {entry.paused ? `${pausedWords(entry)}, showing its ` : ''}{entry.lastGoodReadAt ? <>read {entry.paused ? 'of ' : ''}<LocalTime iso={entry.lastGoodReadAt}/></> : 'not read yet'}</span>)}
        Reads every hour from 7 AM to 7 PM Eastern, on Read Google now, and when a checklist opens.</p>
      {head && <Button variant="outline" disabled={busy} onClick={() => void readNow()}><RefreshCw aria-hidden="true" className="size-4"/>{busy ? 'Reading…' : accounts.length > 1 ? `Read ${accountName(head as CompareAccount)} now` : 'Read Google now'}</Button>}
    </div>}
    {shown.filter(entry => entry.groupFailureCode).map(entry => <Alert key={`g-${entry.connectionId ?? 'main'}`} tone="warning" title={`${named(entry)}Couldn’t read the Dispatch group`}>{failureWords(entry.groupFailureCode)}. Users were still read; the group’s differences wait until it can be read. Check the group’s email in Settings › Google Workspace.</Alert>)}
    {shown.filter(entry => entry.failureCode && !('paused' in entry && entry.paused)).map(entry => <Alert key={`f-${entry.connectionId ?? 'main'}`} tone="warning" title={`${named(entry)}The last read failed`}>{failureWords(entry.failureCode)}. {entry.lastGoodReadAt ? 'What’s shown is from the last good read.' : ''} The workspace tries again in 15 minutes.</Alert>)}
    {!read ? <Alert tone="info" title="Nothing read yet">The first read runs within the hour in business hours, or now with Read Google now.</Alert> : <>
      {/* A tile opens Needs a look with its rows in it: the register's filter stays only for the tile that counts the same rows. */}
      <div onClick={event => { const pressed = (event.target as HTMLElement).closest('a'); if (event.ctrlKey || event.metaKey || event.shiftKey || !pressed) return; setTab('look'); setSearch(''); if (!pressed.textContent?.includes(NOT_HERE)) setOnly(false); }} className={`grid gap-4 sm:grid-cols-2 ${tiles.length > 4 ? 'lg:grid-cols-3 xl:grid-cols-5' : 'xl:grid-cols-4'}`}>{tiles.map(([label, value, detail, tone]) => <StatCard key={label} label={label} value={value} detail={detail} tone={tone} href="#google-differences"/>)}</div>
      {(lists.other.length > 0 || (overview && notChecked.length > 0)) && <Alert tone="info" title={`Checks ${accounts.length ? accounts.map(entry => entry.domain).join(', ') : data.domain ?? 'the company domain'} only`}>
        {lists.other.length > 0 && <>{lists.other.length} {lists.other.length === 1 ? 'email is' : 'emails are'} at other domains, in Google accounts the workspace doesn’t read. They’re listed under Not checked, never as missing from Google; their steps stay by hand. </>}
        {overview && notChecked.length > 0 && <>Not read now: {notChecked.map(entry => `${entry.mcName} (${NOT_CHECKED[entry.reason] ?? 'not read'})`).join(', ')}.</>}</Alert>}
      <Card>
        <div id="google-differences" role="group" aria-label="The list’s search" tabIndex={-1} className="flex flex-wrap items-end justify-between gap-3 p-4 sm:p-5">
          {/* A phone picks the list here; its tabs would scroll out of sight. */}
          <TabsSelect id="google-show" value={tab} onValueChange={setTab} items={listTabs}/>
          <Input id="google-search" label="Search" placeholder="Email or person" width="md" value={search} onChange={event => setSearch(event.currentTarget.value)}/>
          {only && tab === 'look' && <Button size="sm" variant="outline" className="max-sm:min-h-10" onClick={() => { setOnly(false); document.getElementById('google-differences')?.focus(); }}>Showing not in the workspace: show all</Button>}
        </div>
        <Tabs label="Compared with Google" value={tab} onValueChange={setTab} className="px-4 sm:px-5 max-sm:[&_[role=tablist]]:hidden" items={listTabs}
          panels={{ look: table(only ? lists.look.filter(row => row.kind === 'NOBODY_HERE') : lists.look, 'Differences between the workspace and Google'), known: table(lists.known, 'Differences marked as known'),
            matching: table(lists.matching, 'Emails that match Google'), other: table(lists.other, 'Emails at other companies’ domains') }}/>
      </Card>
    </>}
    <div className="grid gap-4 lg:grid-cols-2 text-sm text-muted-foreground">
      <div><h2 className="mb-1 text-sm font-semibold text-foreground">Matching rules</h2><p>Emails are compared ignoring capitals; Google aliases count as the same user. People here are everyone with a recorded company email: setups, managers’ records, accounts at other companies and hand-overs, plus staff sign-ins. The Dispatch group should hold every dispatcher working here, once IT finished their setup, and nobody who left; supports, updaters and accounts at other companies aren’t in it. An account of someone who left isn’t listed once IT has answered for it (confirmed off, or on a finished removal), until the next read; nor is one that isn’t in Google, unless someone here uses it. Removal done, still active: IT’s finished removal lists it, but it is still on. Replaced, still on: its person has another main email now. It is under Matching, and to turn off if nobody needs it. If IT chose Keep it on in the Accounts register, the row says so, with the reason. To undo it, use Don’t keep it on there.</p></div>
      <div><h2 className="mb-1 text-sm font-semibold text-foreground">What is read, and kept</h2><p>Each user’s primary email, aliases, unit, suspended and archived state, whether 2-step is on and the last sign-in, and the Dispatch group’s members. Not mail, files, phone numbers, recovery details or anything else Google holds. Only the latest read is kept.</p></div>
    </div>
    {marking && <MarkDialog title="Mark as known?" action="Mark as known" busy={busy} error={gone ? '' : error} refused={gone ? error : null} onClose={() => closeMark(marking)}
      description={`${marking.email} leaves Needs a look until Google or the record changes. Nothing changes in Google or here.`}
      onSave={why => void run('google/known', { kind: marking.kind, email: marking.email, note: why, ...(marking.account ? { account: marking.account } : {}) }, 'Marked as known')}/>}
    {grouping && <Dialog open size="sm" onClose={() => setGrouping(null)} busy={busy} protectChanges={false}
      title={grouping.group === 'ADD' ? `Add ${grouping.email} to the Dispatch group?` : `Remove ${grouping.email} from the Dispatch group?`}
      description={`${whoIs(grouping)}This runs in Google now.`}
      actions={<Button disabled={busy} onClick={() => void changeGroup(grouping)}>{grouping.group === 'ADD' ? <UserPlus aria-hidden="true" className="size-4"/> : <UserMinus aria-hidden="true" className="size-4"/>}{busy ? 'Working in Google…' : grouping.group === 'ADD' ? 'Add in Google' : 'Remove in Google'}</Button>}>
      <div className="space-y-3">
        <DescriptionList layout="rows" items={[{ label: 'Group', value: groupOf(grouping) ?? whose(grouping) },
          { label: 'Then', value: grouping.group === 'ADD' ? 'As a member only, never a manager or owner. They get the group’s email and what is shared with the group.' : 'They stop getting the group’s email and lose what is shared only with the group.' },
          { label: 'Recorded', value: recordedWhere(grouping) }]}/>
        {grouping.group === 'REMOVE' && <p className="text-sm text-muted-foreground">If they should be in the group (for example, they cover dispatch on weekends), close this and use Mark as known with the reason instead.</p>}
        <Notice message={error} error/>
      </div>
    </Dialog>}
    {mailbox && <Dialog open size="sm" onClose={() => setMailbox(null)} busy={busy} protectChanges={false} title="Record as a company mailbox?"
      description={`${mailbox.email} belongs to no person (a shared desk address and the like). It joins the Accounts register as a company mailbox; nothing changes in Google.`}
      actions={<Button disabled={busy} onClick={() => void run('accounts-register/mailboxes', { kind: 'EMAIL', value: mailbox.email, note: note.trim() || undefined }, 'Recorded as a company mailbox')}>{busy ? 'Saving…' : 'Record'}</Button>}>
      <div className="space-y-3"><Input id="google-mailbox-note" label="What it is for" optional maxLength={200} value={note} onChange={event => setNote(event.currentTarget.value)}/><Notice message={error} error/></div>
    </Dialog>}
  </div>;
}
