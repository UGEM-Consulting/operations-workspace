import Link from 'next/link';
import { Button } from '@/components/ui/button';
import { Dialog } from '@/components/ui/dialog';
import { personLine, personWork, type Person, type PersonRow } from './person-words';
import { RowState } from './register-state';
import { whose } from './register-words';
import type { ListRow } from './says-words';

/** Section 99, slice 6: one person's accounts, each as its register row shows it. It opens with what the page has and saves nothing. */
export function PersonAccounts({ person, rows, canOpenMember, onShow, onClose }: { person: Person; rows: PersonRow[]; canOpenMember: boolean; onShow: (row: ListRow) => void; onClose: () => void }) {
  const work = personWork(person);
  return <Dialog open size="lg" onClose={onClose} title={`${whose(person.name)} accounts`} description={personLine(person)} closeLabel="Close" protectChanges={false}
    actions={(work || canOpenMember) && <div className="flex gap-3 max-sm:flex-col">{work && <Button asChild variant="outline"><Link href={work.href}>{work.label}</Link></Button>}
      {canOpenMember && <Button asChild variant="outline"><Link href={`/dispatch/dispatchers/${person.memberId}`}>Open their page</Link></Button>}</div>}>
    {rows.length ? <ul className="-my-3 divide-y divide-border">{rows.map(({ row, value, kind, flagged }) => <li key={row.id} className="grid gap-x-4 gap-y-2 py-3 text-sm sm:grid-cols-2">
      <span className="min-w-0"><span className="block font-medium [overflow-wrap:anywhere]">{value}</span><span className="block text-xs text-muted-foreground [overflow-wrap:anywhere]">{kind}</span></span>
      <span className="flex min-w-0 flex-col items-start gap-1"><RowState row={row} />
        {flagged && <button type="button" className="cursor-pointer text-left underline underline-offset-4 max-sm:min-h-10" onClick={() => onShow(row)}>Show in Needs attention<span className="sr-only">: {value}</span></button>}</span></li>)}</ul>
      : <p className="text-sm text-muted-foreground">Nothing recorded yet.</p>}
  </Dialog>;
}
