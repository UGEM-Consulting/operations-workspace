import { CircleCheck, CircleHelp, TriangleAlert } from 'lucide-react';
import { LocalTime } from '@/components/ui/local-time';
import { Badge, type StatusTone } from '@/components/ui/status-badge';
import { cn } from '@/lib/utils';
import { provider } from './register-words';
import { badgeOf, extraWords, lineWords, readWords, signInWords, type ListRow, type Words } from './says-words';

export const Said = ({ words }: { words: Words }) => <>{words.map((word, index) => typeof word === 'string' ? word : <LocalTime key={index} iso={word.at} format={word.day ? 'date' : 'when'} />)}</>;
/** What the read says under a badge: red while it is on, amber when it is only replaced, grey when IT keeps it on or nothing was read. */
const ReadLine = ({ on, kept, words, tone }: { on: boolean; kept?: boolean; words: Words; tone: StatusTone }) => { const Icon = kept ? CircleCheck : on ? TriangleAlert : CircleHelp; return <span className={cn('flex max-w-80 items-start gap-1.5 text-sm', on && !kept ? 'font-medium' : 'text-muted-foreground')}><Icon aria-hidden="true" className={cn('mt-0.5 size-4 shrink-0', kept ? 'text-muted-foreground' : on && (tone === 'warning' ? 'text-warning' : 'text-danger'))} /><span className="min-w-0 [overflow-wrap:anywhere]"><Said words={words} /></span></span>; };
interface State { badge: { label: string; tone: StatusTone }; read: { on: boolean; kept?: boolean; words: Words } | null; why: (Words | string | null | undefined)[] }

const LEFT_OPEN = { label: 'Still open for someone who left', tone: 'danger' as const };
/** What a row is, what the last read says of it, and what to do about it: the same in the register's lists and in one person's window. */
function stateOf(row: ListRow): State {
  if (row.type === 'ACCOUNT') return { badge: badgeOf(row.account, row.line), read: readWords(row.account, row.line), why: [lineWords(row.account, row.line), row.account.mailbox?.note] };
  if (row.type === 'EXTRA') { const { on, read, why } = extraWords(row.extra); return { badge: on ? { label: 'Still on', tone: 'danger' } : LEFT_OPEN, read: { on, words: read }, why: [why] }; }
  if (row.type === 'BOARD') return { badge: { label: `Over by ${row.board.used - (row.board.paidSeats ?? 0)}`, tone: 'warning' }, read: null, why: ['End a seat nobody needs, or change the number of seats.'] };
  if (row.left) return { badge: { label: 'Email of someone who left', tone: 'warning' }, read: null, why: [signInWords(row.seat, row.board, row.left)] };
  if (row.seat.memberStatus !== 'LEFT') return { badge: row.seat.status === 'SUSPENDED' ? { label: 'Suspended', tone: 'neutral' } : { label: 'In use', tone: 'success' }, read: null, why: [] };
  return { badge: LEFT_OPEN, read: { on: false, words: [`Not checked: the workspace isn’t connected to ${row.board ? provider(row.board) : 'load boards'}`] }, why: [row.seat.removalId ? 'On their open removal.' : 'No open removal lists it.'] };
}
export function RowState({ row }: { row: ListRow }) {
  const { badge, read, why } = stateOf(row);
  return <span className="flex flex-col items-start gap-1 max-sm:[&>span]:max-w-full max-sm:[&>span]:whitespace-normal"><Badge {...badge} />{read && <ReadLine {...read} tone={badge.tone} />}
    {why.map((words, index) => words && words.length > 0 && <span key={index} className="max-w-80 text-xs text-muted-foreground [overflow-wrap:anywhere]"><Said words={typeof words === 'string' ? [words] : words} /></span>)}</span>;
}
