'use client';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useEffect, useRef, useState } from 'react';
import { Check, Ellipsis, RefreshCw, Undo2, User } from 'lucide-react';
import { Alert, Notice } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Dialog } from '@/components/ui/dialog';
import { DropdownMenu } from '@/components/ui/dropdown-menu';
import { Input, Select, Textarea } from '@/components/ui/field';
import { LocalTime } from '@/components/ui/local-time';
import { Badge } from '@/components/ui/status-badge';
import { Table } from '@/components/ui/table';
import { Tabs } from '@/components/ui/tabs';
import { StatCard } from '@/components/workspace-ui';
import { ApiError, errorMessage, mutate } from '@/lib/client-api';
import { phoneLabel } from '@/lib/phone';
import { RC_KIND, RC_TILES, rcFix, rcHere, rcMatches, rcNumber, rcSays } from './compare-words';
import { rcFailureWords, type RcCompare, type RcCompareRow } from './types';

const rowId = (row: Pick<RcCompareRow, 'kind' | 'key'>) => `rc-row-${row.kind}-${row.key}`;
const LIST = 'rc-differences';

/**
 * Accounts register › Compared with RingCentral (section 85, slice 3: RcCompareScreen, RcCompareStatesScreen, RcComparePhoneScreen).
 * Nothing here changes RingCentral: each row opens where it is put right (the removal, the setup, the person's page), or is
 * recorded as a company line. Mark as known keeps a row out of Needs a look until RingCentral or the record changes.
 */
export function RcComparePage({ data, what }: { data: RcCompare; what: string | null }) {
  const router = useRouter();
  const [tab, setTab] = useState('look'), [search, setSearch] = useState('');
  const [busy, setBusy] = useState(false), [error, setError] = useState(''), [note, setNote] = useState('');
  const wasTile = useRef(what);
  const [asking, setAsking] = useState<{ row: RcCompareRow; as: 'known' | 'line' } | null>(null);
  /** The page's one status line: it stays until the next action, never on a timer. */
  const [status, setStatus] = useState<{ at: string | null; text: string } | null>(null);
  const tile = RC_TILES.find(item => item.what === what) ?? null;
  const differs = data.rows.filter(row => row.kind !== 'MATCHING' && row.kind !== 'NOT_CHECKED');
  const look = differs.filter(row => !row.known);
  const lists: Record<string, RcCompareRow[]> = { look: tile ? look.filter(row => (tile.kinds as string[]).includes(row.kind)) : look, known: differs.filter(row => row.known),
    matching: data.rows.filter(row => row.kind === 'MATCHING'), other: data.rows.filter(row => row.kind === 'NOT_CHECKED') };
  // After a row leaves the list, focus goes to the next row's button, or to the list when it was the last.
  const next = useRef<string | null>(null);
  useEffect(() => {
    if (next.current === null) return;
    const target = next.current ? document.getElementById(next.current)?.querySelector<HTMLElement>('a, button') : null;
    (target ?? document.getElementById(LIST))?.focus(); next.current = null;
  }, [data]);

  // Show all removes itself: focus goes to the list it widened.
  useEffect(() => { if (wasTile.current && !what) document.getElementById(LIST)?.focus(); wasTile.current = what; }, [what]);
  /** Closed without saving: back to the row's own menu (the menu item that opened the dialog is gone by then). */
  const close = (row: RcCompareRow) => { setAsking(null); requestAnimationFrame(() => [...document.getElementById(rowId(row))?.querySelectorAll('button') ?? []].pop()?.focus()); };

  async function run(row: RcCompareRow, path: string, body: unknown, done: string) {
    setBusy(true); setError('');
    const shown = lists[tab].filter(entry => rcMatches(entry, search)), at = shown.findIndex(entry => rowId(entry) === rowId(row)), after = shown[at + 1] ?? shown[at - 1];
    try { await mutate(path, 'POST', body); next.current = after ? rowId(after) : ''; setAsking(null); setStatus({ at: null, text: `${phoneLabel(row.number)}: ${done}` }); router.refresh(); }
    catch (failure) {
      const words = errorMessage(failure, 'That didn’t work. Try again.');
      // The difference changed meanwhile: show the latest, and say so on the page.
      if (asking && failure instanceof ApiError && failure.status === 409) { next.current = ''; setAsking(null); setStatus({ at: null, text: `${phoneLabel(row.number)}: ${words}` }); router.refresh(); }
      else if (asking) setError(words); else setStatus({ at: null, text: words });
    }
    finally { setBusy(false); }
  }
  async function readNow() {
    if (busy) return;
    setBusy(true); setStatus(null);
    try {
      const result = await mutate<{ read: boolean; recent?: boolean; reading?: boolean; failureCode?: string }>('ringcentral/read', 'POST');
      setStatus(result.read ? { at: new Date().toISOString(), text: 'RingCentral was read. The list below is up to date.' } : { at: null, text: result.recent ? 'Read a moment ago: showing that read.' : result.reading ? 'RingCentral is being read now. Reload in a minute to see it.'
        : `Couldn’t read RingCentral. ${rcFailureWords(result.failureCode, 'read')}` });
      router.refresh();
    } catch (failure) { setStatus({ at: null, text: errorMessage(failure, 'Couldn’t read RingCentral. Try again.') }); }
    finally { setBusy(false); }
  }
  const ask = (row: RcCompareRow, as: 'known' | 'line') => { setAsking({ row, as }); setNote(''); setError(''); };
  const action = (row: RcCompareRow) => {
    if (row.kind === 'MATCHING' || row.kind === 'NOT_CHECKED') return null;
    const number = rcNumber(row), link = (href: string, words: string) => <Button asChild size="sm" variant="outline" className="max-sm:min-h-10 max-sm:flex-1"><Link href={href} aria-label={`${words}: ${number}`}>{words}</Link></Button>;
    // Where it is put right: IT's own open checklist, else the person's page (administrators; IT asks their manager).
    const fix = rcFix(row), member = data.canOpenMember && row.here?.memberId ? `/dispatch/dispatchers/${row.here.memberId}` : null;
    const words = <span className="max-w-60 text-right text-xs text-muted-foreground max-sm:flex-1 max-sm:text-left">{fix.text}</span>;
    const main = row.kind === 'NOBODY_HERE' && !row.here ? data.canChange && <Button size="sm" variant="outline" className="max-sm:min-h-10 max-sm:flex-1" disabled={busy} aria-label={`Record as company line: ${number}`} onClick={() => ask(row, 'line')}>Record as company line</Button>
      : row.here?.removalId ? link(`/it/tasks/removals/${row.here.removalId}`, 'Open removal') : row.here?.setupId ? link(`/it/tasks/${row.here.setupId}`, 'Open setup')
      : member && !fix.portal ? link(member, 'Open their page') : words;
    return <span id={rowId(row)} className="flex items-center justify-end gap-2 max-sm:w-full max-sm:justify-start">{main}{data.canChange && <DropdownMenu label={`More for ${number}`} triggerIcon={Ellipsis} className="shrink-0" align="end" items={[row.known
      ? { label: 'Not known any more', icon: Undo2, onSelect: () => void run(row, 'ringcentral/known/remove', { kind: row.kind, key: row.key }, 'back in Needs a look.') }
      : { label: 'Mark as known', icon: Check, onSelect: () => ask(row, 'known') },
      ...(member && fix.portal ? [{ label: 'Open their page', icon: User, onSelect: () => router.push(member) }] : [])]}/>}</span>;
  };
  const tabs = [{ key: 'look', label: 'Needs a look', count: look.length }, { key: 'known', label: 'Marked as known', count: lists.known.length },
    { key: 'matching', label: 'Matching', count: lists.matching.length }, { key: 'other', label: 'Not checked', count: lists.other.length }];
  const table = (rows: RcCompareRow[], caption: string) => <Table caption={caption} rows={rows.filter(row => rcMatches(row, search))} rowKey={rowId} className="border-t border-border"
    empty={<p className="px-5 py-6 text-sm text-muted-foreground">{search.trim() ? `Nothing matches “${search.trim()}”.` : 'Nothing here.'}</p>} columns={[
      { key: 'what', label: 'What', cell: row => <Badge label={RC_KIND[row.kind]?.[0] ?? 'Difference'} tone={RC_KIND[row.kind]?.[1] ?? 'neutral'}/> },
      { key: 'number', label: 'Number', primary: true, cell: row => { const [number, extension] = rcNumber(row).split(' · '); return <span className="inline-flex flex-col whitespace-nowrap max-sm:flex-row max-sm:gap-1.5"><span>{number}</span>{extension && <span className="font-normal text-muted-foreground">{extension}</span>}</span>; } },
      { key: 'here', label: 'Here', cell: row => <span className="flex flex-col">{rcHere(row)}{row.known && <span className="text-xs text-muted-foreground">Known: {row.known.note}{row.known.by ? ` · ${row.known.by}` : ''}, <LocalTime iso={row.known.at} format="date"/></span>}</span> },
      { key: 'rc', label: 'RingCentral says', cell: row => <span className="[overflow-wrap:anywhere]">{rcSays(row)}</span> },
      { key: 'action', label: 'Actions', srOnly: true, align: 'right', cell: action },
    ]}/>;

  if (!data.on) return <Alert tone="info" title="RingCentral isn’t connected, or its checks are off">An administrator connects it in Settings › RingCentral. Until then RingCentral steps are checked by hand.</Alert>;
  const refused = !!data.refusedCode;
  return <div className="space-y-6">
    <div className="flex flex-wrap items-start justify-between gap-3">
      <div className="min-w-0 flex-1 basis-80">
        {data.lastGoodReadAt && !refused && !data.failureCode && <p className="text-sm text-muted-foreground">Last read <LocalTime iso={data.lastGoodReadAt}/> ({data.users ?? 0} {data.users === 1 ? 'user' : 'users'}, {data.numbers ?? 0} {data.numbers === 1 ? 'number' : 'numbers'}).
          Reads every hour from 7 AM to 7 PM Eastern, on Read RingCentral now, and when a checklist opens.</p>}
        <div role="status">{status && <p className="mt-1 text-sm font-medium">{status.at && <><LocalTime iso={status.at} format="time"/>: </>}{status.text}</p>}</div>
      </div>
      {!refused && data.canChange && <Button variant="outline" className="aria-disabled:cursor-not-allowed aria-disabled:opacity-60" aria-disabled={busy || undefined} onClick={() => void readNow()}><RefreshCw aria-hidden="true" className="size-4"/>{busy && !asking ? 'Reading…' : 'Read RingCentral now'}</Button>}
    </div>
    {refused ? <Alert tone="danger" title={data.refusedCode === 'RC_TOKEN_401' ? 'RingCentral refused the app’s client ID or secret' : 'RingCentral refused the JWT'}>{data.lastGoodReadAt ? <>Showing the last good read, <LocalTime iso={data.lastGoodReadAt}/>. Anything that changed since isn’t here.</> : 'Nothing was read before that.'} An administrator fixes it in Settings › RingCentral.</Alert>
      : data.failureCode ? <Alert tone="warning" title="Couldn’t read RingCentral">{rcFailureWords(data.failureCode, 'read')} {data.lastGoodReadAt ? <>Showing the read from <LocalTime iso={data.lastGoodReadAt}/>.</> : ''} The workspace tries again in 15 minutes, from 7 AM to 7 PM Eastern.</Alert>
      : !data.lastGoodReadAt && <Alert tone="info" title="Nothing read yet">The first read starts within a few minutes, from 7 AM to 7 PM Eastern. Read RingCentral now starts it at once.</Alert>}
    {data.onlyTestUsers > 0 && <Alert tone="info" title="Staging reads only its test users">Everyone else’s number shows as Not in RingCentral or Not checked here. Production reads every user.</Alert>}
    {data.lastGoodReadAt && <>
      {/* A tile shows its rows of Needs a look, whichever list was open (also when it is pressed again) and whatever was searched. */}
      <div onClick={event => { if (event.ctrlKey || event.metaKey || event.shiftKey || !(event.target as HTMLElement).closest('a')) return; setTab('look'); setSearch(''); }} className="grid grid-cols-2 gap-3 sm:gap-4 xl:grid-cols-4">{RC_TILES.map(item => <StatCard key={item.what} label={item.label} value={look.filter(row => (item.kinds as string[]).includes(row.kind)).length} detail={item.detail} tone={item.tone}
        current={item.what === tile?.what} href={`/it/accounts-register/ringcentral?what=${item.what}#${LIST}`}/>)}</div>
      <Card>
        <div id={LIST} role="group" aria-label="The list’s search and filters" tabIndex={-1} className="flex flex-wrap items-end justify-between gap-3 p-4 sm:p-5">
          {/* A phone picks the list here; its tabs would scroll out of sight (RcComparePhoneScreen). */}
          <div className="w-full sm:hidden"><Select id="rc-show" label="Show" width="full" value={tab} onChange={event => setTab(event.currentTarget.value)} options={tabs.map(item => ({ value: item.key, label: `${item.label} (${item.count})` }))}/></div>
          <Input id="rc-search" label="Search" placeholder="Number, extension or person" width="md" value={search} onChange={event => setSearch(event.currentTarget.value)}/>
          {tile && tab === 'look' && <Button asChild size="sm" variant="outline"><Link href={`/it/accounts-register/ringcentral#${LIST}`} scroll={false}>Showing {tile.label.charAt(0).toLowerCase() + tile.label.slice(1)}: show all</Link></Button>}
        </div>
        <Tabs label="Compared with RingCentral" value={tab} onValueChange={setTab} className="px-4 sm:px-5 max-sm:[&_[role=tablist]]:hidden" items={tabs}
          panels={{ look: table(lists.look, 'Differences between the workspace and RingCentral'), known: table(lists.known, 'Differences marked as known'),
            matching: table(lists.matching, 'Numbers that match RingCentral'), other: table(lists.other, 'Numbers not checked') }}/>
      </Card>
    </>}
    <div className="grid gap-4 text-sm text-muted-foreground lg:grid-cols-2">
      <div><h2 className="mb-1 text-sm font-semibold text-foreground">Matching rules</h2><p>Numbers are compared by their digits. Who holds a number here comes from the Accounts register: setups, managers’ records, accounts at other companies, hand-overs and company lines. A record is corrected by the person’s manager on their page, or by IT on an open setup. When RingCentral is wrong, IT changes it in the Admin Portal.</p></div>
      <div><h2 className="mb-1 text-sm font-semibold text-foreground">What is read, and kept</h2><p>Each user’s name, email, extension and whether it is enabled, and the direct numbers. Never calls, messages, recordings or forwarding. Only the latest read is kept, and it is emptied when the checks are turned off, with the marks made here. A mark is deleted once its difference changes or goes.</p></div>
    </div>
    {asking && (asking.as === 'known'
      ? <Dialog open size="sm" onClose={() => close(asking.row)} busy={busy} title="Mark as known?" description={`${rcNumber(asking.row)} leaves Needs a look until RingCentral or the record changes. Nothing changes in RingCentral or here.`}
        actions={<Button disabled={busy || !note.trim()} onClick={() => void run(asking.row, 'ringcentral/known', { kind: asking.row.kind, key: asking.row.key, seen: asking.row.seen, note: note.trim() }, 'marked as known.')}>{busy ? 'Saving…' : 'Mark as known'}</Button>}>
        <div className="space-y-3"><Textarea id="rc-known-note" label="Why" rows={3} maxLength={500} value={note} onChange={event => setNote(event.currentTarget.value)} hint="Staff text, shown to IT and administrators. Never passwords."/><Notice message={error} error/></div>
      </Dialog>
      : <Dialog open size="sm" onClose={() => setAsking(null)} busy={busy} protectChanges={false} title="Record as a company line?" description={`${phoneLabel(asking.row.number)} belongs to no person (a front desk and the like). It joins the Accounts register as a company line; nothing changes in RingCentral.`}
        actions={<Button disabled={busy} onClick={() => void run(asking.row, 'accounts-register/mailboxes', { kind: 'NUMBER', value: asking.row.number, note: note.trim() || undefined }, 'recorded as a company line.')}>{busy ? 'Saving…' : 'Record'}</Button>}>
        <div className="space-y-3"><Input id="rc-line-note" label="What it is for" optional maxLength={200} value={note} onChange={event => setNote(event.currentTarget.value)}/><Notice message={error} error/></div>
      </Dialog>)}
  </div>;
}
