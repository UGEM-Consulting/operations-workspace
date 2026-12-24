'use client';
import { startTransition, useOptimistic } from 'react';
import { useRouter } from 'next/navigation';
import { Search } from 'lucide-react';
import { Alert } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Card, CardBody, CardHeader } from '@/components/ui/card';
import { EmptyState } from '@/components/ui/feedback';
import { FilterBar } from '@/components/ui/filter-bar';
import { LocalTime } from '@/components/ui/local-time';
import { Pagination } from '@/components/ui/pagination';
import { roleLabel } from '@/components/ui/status-badge';
import { Table } from '@/components/ui/table';
import { queueHref } from '@/lib/navigation';
import { devicesShown, emptyHistory, hasDevices, HISTORY_DEFAULTS, HISTORY_TABS, SECURITY_PATH } from './history-address';
import { accountWords, eventWords } from './history-words';
import type { HistoryRead } from './read-history';

/** What is read out after See history, Show everyone, Clear filters, Try again and a page number. */
export function historySaid(history: HistoryRead) {
  if (history.state !== 'ready') return history.state === 'failed' ? 'The history couldn’t be read' : 'The workspace is being updated';
  const { total, person, page, pageCount } = history.data;
  return `${total === 0 ? 'No events' : total === 1 ? '1 event' : `${total} events`}${person ? `, only ${person.firstName} ${person.lastName}` : ''}${page > 1 ? `, page ${page} of ${pageCount}` : ''}`;
}
/** What the workspace keeps elsewhere, by what the person's role can reach. */
const ELSEWHERE: Record<string, string> = { SYSTEM_ADMIN: ' Not in this history: Claude settings, Telegram, Keeping records, and Google actions on checklists or dispatchers. Check those on their own pages.',
  IT_SPECIALIST: ' Not in this history: Google actions on checklists or dispatchers. Check those on their own pages.' };

/**
 * Section 94: every security event kept, newest first, 50 to a page, by tab and name, or one person's: what happened to their account
 * and what they did. onGo opens an address (null reads this one again), then puts the focus on the heading and reads the result out.
 */
export function SecurityHistoryCard({ history, headingRef, onGo }: { history: HistoryRead; headingRef: React.Ref<HTMLHeadingElement>; onGo: (href: string | null) => void }) {
  const router = useRouter(), { filters } = history, person = history.state === 'ready' ? history.data.person : null, who = person ? `${person.firstName} ${person.lastName}` : null;
  const href = (changes: Record<string, string>) => queueHref(SECURITY_PATH, filters, changes);
  const clear = <Button variant="outline" onClick={() => onGo(href({ kind: 'ALL', search: '', devices: '' }))}>Clear filters</Button>;
  // Shown as pressed at once: the address, which decides it, follows when the list has been read again.
  const [devices, setDevices] = useOptimistic(devicesShown(filters));
  const showDevices = (on: boolean) => startTransition(() => { setDevices(on); router.push(href({ devices: on ? '1' : '0' }), { scroll: false }); });
  const nothing = emptyHistory(filters, who);
  return <Card aria-busy={devices !== devicesShown(filters)}>
    <CardHeader title="Security history" headingRef={headingRef} headingId="security-history" description="What happened, to which account and who did it. Newest first. Ordinary sign-ins aren’t kept here." />
    {history.state === 'updating' && <CardBody><Alert tone="info" title="The workspace is being updated"><p>The history will be here in a few minutes. Reload the page then.</p></Alert></CardBody>}
    {history.state === 'failed' && <CardBody><Alert tone="danger" title="The history couldn’t be read" actions={<Button size="sm" variant="outline" onClick={() => onGo(null)}>Try again</Button>}><p>People still works, and so do any alerts above.</p></Alert></CardBody>}
    {history.state === 'ready' && <>
      <FilterBar path={SECURITY_PATH} filters={filters} defaults={HISTORY_DEFAULTS} statusKey="kind" statuses={HISTORY_TABS} tabsLabel="Kind of event" searchLabel="Search by name" keepScroll noSearch={!!person}>
        {hasDevices(filters.kind) && <label className="flex min-h-(--control) items-center gap-2 text-sm max-sm:w-full"><input type="checkbox" className="size-4 accent-primary" checked={devices} onChange={event => showDevices(event.target.checked)} />Show sign-ins on trusted devices</label>}
      </FilterBar>
      {person && <div className="px-4 pb-3 sm:px-5"><div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-2 rounded-md bg-muted px-3 py-2 text-sm">
        <p className="min-w-0 sm:flex-1">Only <strong className="font-semibold">{who}</strong>: what happened to their account and what they did with accounts, sign-in, and Google and RingCentral settings.{ELSEWHERE[person.role]}</p>
        <Button size="sm" variant="outline" className="max-sm:min-h-11 max-sm:w-full" onClick={() => onGo(queueHref(SECURITY_PATH, HISTORY_DEFAULTS, { kind: filters.kind }))}>Show everyone</Button>
      </div></div>}
      <Table caption="Security history" className="border-t border-border" rows={history.data.events} rowKey={event => event.id} columns={[
        { key: 'when', label: 'When', nowrap: true, muted: true, stacked: false, cell: event => <LocalTime iso={event.createdAt} format="dayTime" /> },
        { key: 'what', label: 'What', primary: true, cell: event => { const { what, detail } = eventWords(event.type, event.metadata, roleLabel), account = accountWords(event.type, event.metadata, event.account);
          return <span className="grid gap-0.5">{what}{detail && <span className="max-w-md text-xs font-normal text-muted-foreground">{detail}</span>}
            {/* On a phone the other columns are these two lines. */}
            <span className="font-normal sm:hidden">{account}</span>
            <span className="text-xs font-normal text-muted-foreground sm:hidden"><LocalTime iso={event.createdAt} format="dayTime" />{event.actor && ` · by ${event.self && account === event.account ? 'them' : event.actor}`}</span></span>; } },
        { key: 'account', label: 'Account', stacked: false, cell: event => accountWords(event.type, event.metadata, event.account) },
        { key: 'by', label: 'By', muted: true, stacked: false, cell: event => event.actor ?? '—' },
      ]} empty={<EmptyState compact icon={nothing.filtered || person ? Search : undefined} title={nothing.title} description={nothing.description} action={nothing.filtered ? clear : undefined} />}
      footer={history.data.total > 0 && <Pagination label="Security history pages" page={history.data.page} pageCount={history.data.pageCount} pageSize={history.data.pageSize} total={history.data.total} href={page => href({ page: String(page) })} onGo={onGo} />} />
    </>}
  </Card>;
}
