'use client';
// Section 64 (ClaudeHelpingScreen, KeywordResultsScreen): Claude's answers and each keyword compared with what happened to the
// possible claims. Read only: from records already in the workspace, nothing new is sent.
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useTransition } from 'react';
import { Button } from '@/components/ui/button';
import { Card, CardBody, CardHeader } from '@/components/ui/card';
import { Select } from '@/components/ui/field';
import { Badge } from '@/components/ui/status-badge';
import { Table } from '@/components/ui/table';
import { StatTile } from '@/components/workspace-ui';
import { claimLabel, readable, withFallback, type ClaudeResults, type KeywordResults } from './types';

const KIND_WORDS: Record<string, string> = withFallback({ CARGO: 'Cargo', AUTO_LIABILITY: 'Accident', OWN_EQUIPMENT: 'Our truck' } as Record<string, string>, readable);
const SURE_WORDS: Record<string, string> = withFallback({ HIGH: 'sure', MEDIUM: 'likely', LOW: 'not sure' } as Record<string, string>, key => readable(key).toLowerCase());
const count = (value: number, one: string, many: string) => `${value.toLocaleString('en-US')} ${value === 1 ? one : many}`;

function Cell({ value, words }: { value: number; words: string }) {
  return <td className="border-l border-border px-4 py-3 align-top"><b className="block text-xl font-semibold leading-7 tabular-nums">{value.toLocaleString('en-US')}</b>
    <span className="text-[13px] text-muted-foreground">{words}</span></td>;
}

/** Is Claude helping? on Settings › Claude, with the claims Claude missed below it. */
export function ClaudeHelpingCards({ results, periods }: { results: ClaudeResults; periods: { value: string; label: string }[] }) {
  const router = useRouter(), [switching, startSwitch] = useTransition();
  const options = periods.some(option => option.value === results.period) ? periods : [...periods, { value: results.period, label: results.period }];
  const { matrix } = results;
  const cost = results.cost.toLocaleString('en-US', { style: 'currency', currency: 'USD', minimumFractionDigits: 2, maximumFractionDigits: 2 });
  const head = 'bg-muted/60 px-4 py-3 text-left align-top font-semibold';
  return <>
    <Card aria-busy={switching || undefined}>
      <CardHeader title="Is Claude helping?" description="Claude’s answers compared with what happened to each possible claim: started or added to a claim, or marked not a claim. Possible claims still waiting aren’t counted yet."
        actions={<Select label="Period" width="sm" value={results.period} options={options} disabled={switching}
          onChange={event => { const period = event.target.value; startSwitch(() => router.push(`/settings/claude?period=${encodeURIComponent(period)}`, { scroll: false })); }} />} />
      <CardBody className="space-y-4">
        <div className="grid grid-cols-2 gap-3 sm:gap-4 xl:grid-cols-4">
          <StatTile label="Agreed" value={results.decided ? `${Math.round(results.agreed / results.decided * 100)}%` : '—'}
            detail={results.decided ? `${results.agreed.toLocaleString('en-US')} of ${results.decided.toLocaleString('en-US')} decided` : 'Nothing decided yet'} />
          <StatTile label="Claims Claude missed" value={results.missed.toLocaleString('en-US')} detail="Said not a claim; they were claims" tone={results.missed > 0 ? 'warning' : undefined} />
          <StatTile label="No question in the group" value={results.notAsked.toLocaleString('en-US')} detail="Claude said not a claim or unsure, and the group wasn’t asked, for any reason (that setting, the 10-minute gap, questions or the group off, or already settled)" />
          <StatTile label="Cost" value={cost} detail={count(results.asked, 'message read', 'messages read')} />
        </div>
        {/* Section 70: closed by Claude itself (not in the table, since no person decided them), and how many were reopened. */}
        {results.closedByClaude !== undefined && <p className="text-[13px] text-muted-foreground">Claude closed {count(results.closedByClaude, 'possible claim', 'possible claims')} itself as clearly not claims; {count(results.reopened ?? 0, 'was', 'were')} reopened by the claims manager. Neither is in the table below.</p>}
        <div className="overflow-x-auto rounded-md border border-border">
          <table className="w-full min-w-[34rem] border-collapse text-sm">
            <caption className="sr-only">What Claude said and what each possible claim turned out to be</caption>
            <thead><tr className="border-b border-border"><td className={head} /><th scope="col" className={`${head} border-l border-border`}>It was a claim</th><th scope="col" className={`${head} border-l border-border`}>It wasn’t a claim</th></tr></thead>
            <tbody className="divide-y divide-border">
              <tr><th scope="row" className={head}>Claude said a claim</th><Cell value={matrix.claimClaim} words="Agreed" /><Cell value={matrix.claimNot} words="Extra questions in the group" /></tr>
              <tr><th scope="row" className={head}>Claude said not a claim</th><Cell value={matrix.notClaim} words={results.missedList.length ? 'Missed: see them below' : 'Missed'} /><Cell value={matrix.notNot} words="Agreed" /></tr>
              <tr><th scope="row" className={head}>Claude was unsure</th><Cell value={matrix.unsureClaim} words="Not asked about" /><Cell value={matrix.unsureNot} words="Not asked about" /></tr>
            </tbody>
          </table>
        </div>
        {(results.keywordsDecided > 0 || results.waiting > 0) && <p className="text-[13px] text-muted-foreground">
          {results.keywordsDecided > 0 && `${count(results.keywordsDecided, 'possible claim', 'possible claims')} Claude couldn’t answer ${results.keywordsDecided === 1 ? 'was' : 'were'} decided by the keywords and ${results.keywordsDecided === 1 ? 'isn’t' : 'aren’t'} in the table.`}
          {results.keywordsDecided > 0 && results.waiting > 0 && ' '}
          {results.waiting > 0 && `${results.waiting.toLocaleString('en-US')} still waiting for a decision.`}
        </p>}
      </CardBody>
    </Card>
    {results.missedList.length > 0 && <Card>
      <CardHeader title="Claims Claude missed" description="Claude said not a claim, and the claims manager started or added them to a claim. Worth a look before deciding about Claude." />
      <Table caption="Claims Claude missed" className="mt-3 border-t border-border" rows={results.missedList} rowKey={row => row.id} columns={[
        { key: 'message', label: 'Message', primary: true, cell: row => row.text ? <span className="[overflow-wrap:anywhere]">{row.text}</span> : <span className="text-muted-foreground">Joined a report; the message isn’t kept</span> },
        { key: 'claude', label: 'Claude', cell: row => ['Not a claim', row.sure && SURE_WORDS[row.sure]].filter(Boolean).join(' · ') },
        { key: 'became', label: 'Became', cell: row => row.claimNumber !== null ? [claimLabel(row.claimNumber), row.claimKind && KIND_WORDS[row.claimKind]].filter(Boolean).join(' · ')
          : row.reportNumber ? `Report R-${String(row.reportNumber).padStart(4, '0')} · ${row.reportStatus === 'WAITING' ? 'still waiting' : 'handled'}` : 'Joined a report' },
        { key: 'open', label: 'Open', srOnly: true, align: 'right', cell: row => row.claimId ? <Button asChild size="sm" variant="outline"><Link href={`/insurance/claims/${row.claimId}`}>Open</Link></Button> : null },
      ]} />
    </Card>}
  </>;
}

const parts = (item: KeywordResults['items'][number]) => {
  const share = (value: number) => item.found ? `${(value / item.found) * 100}%` : '0%';
  return [[item.claims, 'var(--chart-1)'], [item.nots, 'var(--chart-3)']].map(([value, colour]) => ({ width: share(value as number), colour: colour as string }));
};
/** What each keyword found: the last 90 days of possible claims per keyword, and what happened to them. */
export function KeywordResultsCard({ results, short = false }: { results: KeywordResults; short?: boolean }) {
  return <Card>
    <CardHeader title="What each keyword found" description={short ? `The last ${results.days} days.` : `The last ${results.days} days: how many possible claims each keyword found, and what happened to them.`} />
    {results.items.length ? <>
      <ul className="flex flex-wrap gap-3 px-4 pb-2 pt-2 text-xs text-muted-foreground sm:px-5" aria-label="Colour key">
        <li><span aria-hidden="true" className="mr-1 inline-block size-2.5 rounded-sm bg-chart-1 align-[-1px]" />Became claims</li>
        <li><span aria-hidden="true" className="mr-1 inline-block size-2.5 rounded-sm bg-chart-3 align-[-1px]" />Not claims</li>
        <li><span aria-hidden="true" className="mr-1 inline-block size-2.5 rounded-sm bg-muted align-[-1px]" />Waiting</li>
      </ul>
      <ul className="divide-y divide-border border-t border-border">{results.items.map((item, at) => <li key={`${item.keyword}-${at}`} className="grid gap-1.5 px-4 py-3 sm:px-5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <p className="min-w-0 text-sm"><b className="font-semibold [overflow-wrap:anywhere]">{item.keyword}</b>{!item.inList && <span className="text-muted-foreground"> (removed)</span>} · found {item.found.toLocaleString('en-US')}</p>
          {item.mostlyNot && <Badge label="Mostly not claims" tone="warning" />}
        </div>
        <div aria-hidden="true" className="flex h-2 w-full overflow-hidden rounded-full bg-muted">{parts(item).map((part, index) => <i key={index} className="block h-full" style={{ width: part.width, background: part.colour }} />)}</div>
        <p className="text-[13px] text-muted-foreground">{[count(item.claims, 'claim', 'claims'), count(item.nots, 'not a claim', 'not claims'), ...(item.waiting ? [`${item.waiting.toLocaleString('en-US')} waiting`] : [])].join(' · ')}</p>
      </li>)}</ul>
    </> : <CardBody><p className="text-sm text-muted-foreground">No possible claims in the last {results.days} days.</p></CardBody>}
  </Card>;
}
