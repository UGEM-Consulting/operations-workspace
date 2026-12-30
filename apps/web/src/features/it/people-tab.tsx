import { Button } from '@/components/ui/button';
import { Card, CardHeader } from '@/components/ui/card';
import { Select } from '@/components/ui/field';
import { Table } from '@/components/ui/table';
import type { ReactNode } from 'react';
import { emptyWords, missingWords, moreWords, type PersonEntry } from './people-words';
import { personLine } from './person-words';

export type Who = 'all' | 'missing';
/** Section 99, slice 7: everyone's email, number and load boards, and who has none recorded. Accounts opens the window with all of theirs. */
export function PeopleTab({ found, who, onWho, onOpen, at, empty }: { found: Record<Who, PersonEntry[]>; who: Who; onWho: (who: Who) => void; onOpen: (memberId: string) => void; at: string; empty: ReactNode }) {
  const cell = ({ person, moreEmails, moreNumbers, also, ...entry }: PersonEntry, kind: 'EMAIL' | 'NUMBER') => {
    const value = kind === 'EMAIL' ? entry.email : entry.number, more = moreWords(kind === 'EMAIL' ? moreEmails : moreNumbers, also?.[kind]), none = emptyWords(person, kind);
    // Said once, under the first one missing.
    const ask = none.missing && !value && person.missing?.[0] === kind ? missingWords(person) : null;
    return <span className="flex flex-col">{value ? <span className={kind === 'EMAIL' ? '[overflow-wrap:anywhere]' : 'sm:whitespace-nowrap'}>{value}</span> : <span className={none.missing ? 'font-medium text-warning' : 'text-muted-foreground'}>{none.text}</span>}
      {(ask || more) && <span className="text-xs text-muted-foreground [overflow-wrap:anywhere]">{ask ?? more}</span>}</span>;
  };
  return <div className="space-y-5">
    <Select id="register-who" label="Who" width="full" className="sm:w-72" value={who} onChange={event => onWho(event.currentTarget.value as Who)} options={[{ value: 'all', label: `Everyone (${found.all.length})` }, { value: 'missing', label: `No email or number (${found.missing.length})` }]} />
    <Card><CardHeader title={`People${at}`} description={who === 'missing' ? 'Dispatchers with no company email or no RingCentral number recorded, and supports and updaters with no company email.' : 'Everyone working here, and people who left with something in Needs attention. Search to find others who left and still have an account here.'} />
      <Table caption="People" rows={found[who]} rowKey={entry => entry.person.memberId} className="mt-3 border-t border-border" empty={empty} columns={[
        { key: 'person', label: 'Person', primary: true, cell: ({ person, flagged }) => <span className="flex flex-col"><span className="font-medium">{person.name}</span><span className="text-xs font-normal text-muted-foreground">{personLine(person)}</span>{flagged && <span className="text-xs font-normal">In Needs attention</span>}</span> },
        { key: 'email', label: 'Company email', cell: entry => cell(entry, 'EMAIL') },
        { key: 'number', label: 'RingCentral number', cell: entry => cell(entry, 'NUMBER') },
        { key: 'boards', label: 'Load boards', cell: ({ boards }) => boards.length ? boards.join(', ') : <span className="text-muted-foreground">None</span> },
        { key: 'accounts', label: 'Actions', srOnly: true, align: 'right', cell: ({ person }) => <Button size="sm" variant="outline" aria-haspopup="dialog" className="max-sm:mt-1 max-sm:min-h-10 max-sm:w-full" onClick={() => onOpen(person.memberId)}>Accounts<span className="sr-only">: {person.name}</span></Button> },
      ]} /></Card>
  </div>;
}
