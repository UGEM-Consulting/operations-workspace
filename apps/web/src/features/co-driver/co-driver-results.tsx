// Section 81 slice 1 (CoDriver2HelpingScreen): How Co-driver did, this month. Read only, from the use records; nothing is sent anywhere.
import { Card, CardBody, CardHeader } from '@/components/ui/card';
import { Table } from '@/components/ui/table';
import { LocalTime } from '@/components/ui/local-time';
import { StatTile } from '@/components/workspace-ui';

export interface CoDriverResults {
  month: string; questions: number; partial: number; useful: number; notUseful: number; notesCount?: number; reasons: Record<string, number>;
  pages: { page: string; questions: number; useful: number; marked: number }[];
  notes: { at: string; page: string; reason: string | null; note: string }[];
  /** Section 81 slice 3: first answers by Thinking, and Ask again, more carefully apart; an older API sends none. */
  thinking?: { effort: string; again: boolean; questions: number; useful: number; marked: number; cost: number | null; first: string | null; last: string | null }[];
}
/** The five reasons in the chat’s words; the card lists them most common first, as the design draws them. */
const REASONS: [string, string][] = [['DIDNT_FIX', 'Didn’t fix it'], ['WRONG', 'Wrong'], ['TOO_LONG', 'Too long'], ['MISSED_PAGE', 'Missed what’s on the page'], ['UNSAFE', 'Unsafe step']];
const PAGES: Record<string, string> = { TICKET: 'A ticket', STEP: 'A checklist step', HELP_LIST: 'The Help list (patterns)', NONE: 'No page' };
const share = (part: number, whole: number) => whole ? `${Math.round(part / whole * 100)}%` : '—';

export function CoDriverResultsCards({ results }: { results: CoDriverResults }) {
  const marked = results.useful + results.notUseful, reasoned = REASONS.reduce((sum, [key]) => sum + (results.reasons[key] ?? 0), 0);
  return <div className="space-y-4">
    <div className="grid grid-cols-2 gap-3 sm:gap-4 xl:grid-cols-4">
      <StatTile label="Questions answered" value={results.questions.toLocaleString('en-US')} detail={results.partial ? `${results.partial.toLocaleString('en-US')} stopped part way` : 'This month'} />
      <StatTile label="Useful" value={share(results.useful, marked)} detail={marked ? `${results.useful.toLocaleString('en-US')} of ${marked.toLocaleString('en-US')} marked` : 'Nothing marked yet'} />
      <StatTile label="Not useful" value={results.notUseful.toLocaleString('en-US')} detail={`${reasoned.toLocaleString('en-US')} with a reason`} tone={results.notUseful ? 'warning' : undefined} />
      <StatTile label="Notes left" value={(results.notesCount ?? results.notes.length).toLocaleString('en-US')} detail="Never sent to Claude" />
    </div>
    <div className="grid gap-4 lg:grid-cols-2">
      <Card>
        <CardHeader title="Not useful, by reason" description={`${reasoned.toLocaleString('en-US')} with a reason, of ${results.notUseful.toLocaleString('en-US')} not useful`} />
        <CardBody>
          <ul className="grid gap-2.5">{[...REASONS].sort((a, b) => (results.reasons[b[0]] ?? 0) - (results.reasons[a[0]] ?? 0)).map(([key, label]) => { const n = results.reasons[key] ?? 0;
            return <li key={key} className="grid grid-cols-[minmax(10rem,14rem)_minmax(0,1fr)_3rem] items-center gap-3 text-sm">
              <span>{label}</span>
              <span className="h-2 overflow-hidden rounded-full bg-muted" aria-hidden="true"><span className="block h-full bg-primary" style={{ width: reasoned ? `${Math.round(n / reasoned * 100)}%` : '0%' }} /></span>
              <span className="text-right tabular-nums">{n}</span>
            </li>; })}</ul>
        </CardBody>
      </Card>
      <Card>
        <CardHeader title="By page" description="Useful out of those marked" />
        <Table caption="By page" rows={results.pages} rowKey={row => row.page} columns={[
          { key: 'p', label: 'Asked on', primary: true, cell: row => PAGES[row.page] ?? 'Other' },
          { key: 'q', label: 'Questions', align: 'right', cell: row => row.questions.toLocaleString('en-US') },
          { key: 'u', label: 'Useful', align: 'right', cell: row => share(row.useful, row.marked) }]} />
      </Card>
    </div>
    {results.thinking && <Card>
      <CardHeader title="The Thinking test: first answers only" description="Each setting over the days it ran this month. Asked again is apart: those are the hard questions whose first answer failed, so they are never counted as Careful." />
      <Table caption="By thinking" rows={results.thinking} rowKey={row => `${row.effort}-${row.again}`} columns={[
        { key: 't', label: 'Thinking', primary: true, cell: row => row.again ? 'Asked again, more carefully' : row.effort === 'MEDIUM' ? 'Careful' : 'Quick' },
        { key: 'w', label: 'Ran', nowrap: true, cell: row => row.first && row.last ? <><LocalTime iso={row.first} format="date" />–<LocalTime iso={row.last} format="date" /></> : 'Not this month' },
        { key: 'q', label: 'First answers', align: 'right', cell: row => row.questions.toLocaleString('en-US') },
        { key: 'u', label: 'Useful', align: 'right', cell: row => row.again ? (row.marked ? `helped ${row.useful} of ${row.marked}` : '—') : share(row.useful, row.marked) },
        { key: 'c', label: 'Each', align: 'right', cell: row => row.cost === null ? '—' : `$${row.cost.toFixed(3)}` }]} />
    </Card>}
    <Card>
      <CardHeader title="Notes left with Not useful" description="Kept 13 months with the question; never sent to Claude. The newest 50 this month." />
      <Table caption="Notes left with Not useful" rows={results.notes} rowKey={row => `${row.at}-${row.page}`} empty="No notes this month." columns={[
        { key: 'd', label: 'When', nowrap: true, cell: row => <LocalTime iso={row.at} format="date" /> },
        { key: 'p', label: 'Page', primary: true, cell: row => row.page },
        { key: 'r', label: 'Reason', cell: row => REASONS.find(([key]) => key === row.reason)?.[1] ?? '—' },
        { key: 'n', label: 'Note', cell: row => row.note }]} />
    </Card>
  </div>;
}
