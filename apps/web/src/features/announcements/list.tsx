import Link from 'next/link';
import { Megaphone } from 'lucide-react';
import { buttonVariants } from '@/components/ui/button';
import { Card, CardBody } from '@/components/ui/card';
import { EmptyState } from '@/components/ui/feedback';
import { LocalTime } from '@/components/ui/local-time';
import { Badge } from '@/components/ui/status-badge';
import { Table } from '@/components/ui/table';
import { PageHeader } from '@/components/workspace-ui';
import { firstLine, rowBadge, type AnnouncementRow } from './shared';

// The link's name for screen readers and its hover text: the first line, cut short, never the whole message.
const linkName = (text: string) => { const line = firstLine(text).trim(); return line.length > 120 ? `${line.slice(0, 117)}…` : line; };
const by = (row: AnnouncementRow) => row.authorRole === 'Team lead' ? `${row.authorName} (team lead)` : row.authorName;

/** Dispatch › Announcements and a team lead's Announcements (AnnounceListScreen, AnnounceEmptyScreen): newest first. */
export function AnnouncementList({ items, base, lead }: { items: AnnouncementRow[]; base: string; lead: boolean }) {
  const write = <Link href={`${base}/new`} className={buttonVariants()}><Megaphone aria-hidden="true" className="size-4" />New announcement</Link>;
  return <div className="space-y-6">
    <PageHeader title="Announcements" description={lead ? 'Messages to your team’s Telegram group, written here and sent by the workspace bot.' : 'Messages to teams’ Telegram groups, written here and sent by the workspace bot.'} action={write} />
    {items.length ? <Card>
      <Table caption="Announcements" rows={items} rowKey={row => row.id} columns={[
        // The message takes the rest of the row, two lines of it (the whole text is on its page); the other columns never wrap.
        // Below 1024px, phones included, By moves under the message (AnnounceListFitScreen, section 58).
        { key: 'message', label: 'Message', primary: true, cell: row => <span className="grid gap-0.5"><Link href={`${base}/${row.id}`} title={linkName(row.text)} aria-label={linkName(row.text)} className="line-clamp-2 min-w-48 font-medium text-primary hover:underline">{row.text}</Link>
          <span className="text-[13px] text-muted-foreground lg:hidden">By {by(row)}</span></span> },
        { key: 'to', label: 'Teams', nowrap: true, cell: row => row.teams.length <= 2 ? row.teams.join(', ') : <span title={row.teams.join(', ')}>{row.teams.length} teams</span> },
        { key: 'by', label: 'By', hideBelow: 'lg', stacked: false, nowrap: true, cell: by },
        { key: 'sent', label: 'Sent', nowrap: true, cell: row => <LocalTime iso={row.createdAt} /> },
        { key: 'delivered', label: 'Delivery', nowrap: true, cell: row => { const badge = rowBadge(row); return <Badge label={badge.label} tone={badge.tone} />; } },
      ]} />
    </Card> : <Card><CardBody><EmptyState icon={Megaphone} title="No announcements yet"
      description={lead ? 'Write one to send to your team’s Telegram group.' : 'Write one to send to the Telegram groups of one team, several, or every team. A team needs its group linked first (Admin › Telegram).'} action={write} /></CardBody></Card>}
  </div>;
}
