'use client';
import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import Link from 'next/link';
import { usePathname, useRouter, useSearchParams } from 'next/navigation';
import { Check, CircleCheck, Ellipsis, ExternalLink, Mail, PenLine, Phone, Search, Undo2 } from 'lucide-react';
import { Alert, Notice } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Card, CardHeader } from '@/components/ui/card';
import { Dialog } from '@/components/ui/dialog';
import { DropdownMenu, type MenuEntry } from '@/components/ui/dropdown-menu';
import { Input, Select, inputClass } from '@/components/ui/field';
import { Badge } from '@/components/ui/status-badge';
import { Table } from '@/components/ui/table';
import { Tabs, TabsSelect } from '@/components/ui/tabs';
import { focusRow, rowButton } from '@/components/row-focus';
import { MarkDialog } from './mark-dialog';
import { listId } from './register-link';
import { csvCell } from '@/features/dispatch/existing-csv';
import { seatState, seatWords } from '@/features/load-boards/seat-count';
import type { AccountsRegister, RegisterSays } from '@/lib/api-schemas';
import { ApiError, errorMessage, mutate } from '@/lib/client-api';
import { cn } from '@/lib/utils';
import { ALL, atCompany, atWords, companyAsked, companyOptions, countWords, extensionMatches, NOT_KNOWN, nothingWords, outsideCard, outsideMatches, outsideHeard, placesOf } from './outside-words';
import { NothingFound, OutsideCard } from './outside-card';
import { PeopleTab, type Who } from './people-tab';
import { everyone, missingShown, nobodyMissing, peopleEntries, peopleFound } from './people-words';
import { PersonAccounts } from './person-accounts';
import { clearedWords, personRows } from './person-words';
import { RowState, Said } from './register-state';
import { accountRow, alertOf, badgeOf, compareHref, lineMatches, listsOf, listText, listTitle, readsLines, rowName, saysCell, saysId, seatRow, showNumber, type Extra, type Line, type ListRow } from './says-words';
import { accountId, accountMatches, boardMatches, closedWords, closeWords, flagged, hasSeatNumber, heldWords, isOver, keepWords, kindWords, leavers, leftOnWords, nobodyHere, offersMailbox, olderAnswer, owned, provider, recordWords, seatMatches, showAccount, tabOf, unchecked, usedWords, whyWords, whose, withoutMailbox, type Account, type Board, type Seat } from './register-words';

/** What an account's seats are (section 86): Truckstop bills per seat; a DAT account has a number of seats, or none recorded yet. */
const seatsOf = (board: Board) => board.placeholder ? { text: `${board.used} used`, note: 'Not a real account' } : board.billing === 'PER_SEAT' ? { text: `${board.used} used`, note: 'Billed per seat' }
  : board.paidSeats === null ? { text: `${board.used} used`, note: 'Number of seats not recorded' } : { text: `${board.used} of ${board.paidSeats}`, badge: seatState({ used: board.used, seats: board.paidSeats }) };
const boardHref = (id: string) => `/lists/load-board-accounts/${id}`;
const LIST = 'register-list', SEARCH = 'register-search', COMPANY = 'register-company', CHANGED = 'This changed meanwhile. Check the row again.';
/** On a phone a row's button gets its own line (RegisterPhoneScreen). */
const wide = 'max-sm:min-h-10 max-sm:flex-1';
/** row: the row that asked, whose button gets the focus back. menu: it was asked from its menu, whose item is gone by then. */
type Asking = { row: string; menu?: boolean } & ({ as: 'mailbox' | 'notMailbox' | 'close' | 'record' | 'notClosed'; account: Account } | { as: 'keep'; account: Account; seen: string } | { as: 'seats'; board: Board });

/**
 * Section 67 part 2 and section 87: the Accounts register. Each flagged row says why, with one button for what to do next; the API
 * decides the reason. Load board accounts show seats, never "paid" (section 86). The export never includes load board sign-ins.
 * Section 99: with says, what the last read of Google and RingCentral says decides each leaver's list, state and button, the most
 * urgent first; without it (an older API, or a failed answer) the page is as it was. A name opens that person's accounts (slice 6); People lists everyone (slice 7).
 */
export function AccountsRegisterPage({ data }: { data: AccountsRegister & { says?: RegisterSays } }) {
  const router = useRouter(), pathname = usePathname(), asked = useSearchParams().get('company');
  const [tab, setTab] = useState('attention'), [search, setSearch] = useState('');
  const [asking, setAsking] = useState<Asking | null>(null), [value, setValue] = useState('');
  const [pending, setPending] = useState(false), [error, setError] = useState(''), [refused, setRefused] = useState(false);
  /** Whose accounts are open in the window. */
  const [whoseId, setWhoseId] = useState<string | null>(null);
  /** What was just recorded, and where the row is now: it stays until the next save or search. */
  const [saved, setSaved] = useState('');
  /** Don't keep it on asks nothing first, so what went wrong is said above the lists. */
  const [failed, setFailed] = useState<{ name: string; text: string } | null>(null), failedBox = useRef<HTMLDivElement>(null);
  // The row can be far below it on a phone. The focus stays on the row.
  useEffect(() => { if (failed) failedBox.current?.scrollIntoView({ block: 'nearest' }); }, [failed]);
  // An older API sends neither: its buttons stay as they were, and names stay plain.
  const canChange = data.canChange !== false, canOpenMember = data.canOpenMember === true;
  const boardOf = (seat: Seat) => data.boards.find(board => board.id === seat.accountId);
  const attention = data.accounts.filter(flagged), held = attention.filter(account => account.heldBy), over = data.boards.filter(isOver), seatsLeft = data.seats.filter(seat => seat.memberStatus === 'LEFT');
  const total = attention.length + over.length + seatsLeft.length, blindAll = unchecked(data.boards);
  const says = data.says, lines = new Map(says?.lines.map(line => [line.id, line])), lineOf = (account: Pick<Account, 'kind' | 'value'>) => lines.get(saysId(account));
  // Slice 5: the company is in the address, so Back keeps it; the search, which can be an email, isn't.
  const options = companyOptions(says), company = companyAsked(options, asked), companyName = options?.find(option => option.value === company)?.label, at = atWords(company, companyName), places = placesOf(says);
  const placeOf = (account: Account) => places.get(saysId(account)), nameWithExtension = (account: Account) => `${showAccount(account)}${placeOf(account)?.extension ? `, ext. ${placeOf(account)!.extension}` : ''}`, here = (id: string) => atCompany(places.get(id), company);
  const hit = (account: Account) => here(saysId(account)) && lineMatches(account, lineOf(account), search, placeOf(account)?.extension);
  const rowHere = (row: ListRow) => here(row.type === 'ACCOUNT' ? saysId(row.account) : row.type === 'SEAT' ? row.seat.accountId : row.type === 'BOARD' ? row.board.id : row.extra.id);
  const searched = (row: ListRow) => row.type === 'ACCOUNT' ? lineMatches(row.account, lineOf(row.account), search, placeOf(row.account)?.extension) : row.type === 'SEAT' ? seatMatches(row.seat, row.board, search) : row.type === 'BOARD' ? boardMatches(row.board, data.seats, search)
    : accountMatches({ value: row.extra.number, holders: [row.extra], users: [] }, search) || extensionMatches(row.extra.number, row.extra.extension, search);
  const matches = (row: ListRow) => rowHere(row) && searched(row);
  const lists = says ? listsOf(data, says).map(entry => ({ ...entry, found: entry.rows.filter(matches) })).filter(entry => entry.found.length) : [];
  const found = { attention: attention.filter(account => accountMatches(account, search)), over: over.filter(board => boardMatches(board, data.seats, search)), seats: seatsLeft.filter(seat => seatMatches(seat, boardOf(seat), search)),
    emails: data.accounts.filter(account => account.kind === 'EMAIL' && hit(account)), numbers: data.accounts.filter(account => account.kind === 'NUMBER' && hit(account)),
    boards: data.boards.filter(board => here(board.id) && boardMatches(board, data.seats, search)) };
  const tabs = [{ key: 'attention', label: 'Needs attention', count: says ? lists.reduce((sum, entry) => sum + entry.found.length, 0) : found.attention.length + found.over.length + found.seats.length }, { key: 'emails', label: 'Company emails', count: found.emails.length },
    { key: 'numbers', label: 'RingCentral numbers', count: found.numbers.length }, { key: 'boards', label: 'Load boards', count: found.boards.length }];
  // Slice 7: the People tab, when the API says who works here. Its rows are made once per answer, not on every key press.
  const [who, setWho] = useState<Who>('all'), entries = useMemo(() => says && everyone(says) ? peopleEntries(data, says) : null, [data, says]), folks = entries && says ? peopleFound(entries, says, search, company) : null, missing = missingShown(folks, tab, who);
  if (folks) tabs.push({ key: 'people', label: 'People', count: folks.all.length });
  const q = search.trim(), shown = tabs.find(item => item.key === tab) ?? tabs[0], count = shown.count;
  // What Google or RingCentral has and nobody here does: a card on Needs attention, and the answer to a search no row here matches.
  const outside = says?.outside ?? [], card = q ? null : outsideCard(outside, company), others = q && !count ? outside.filter(one => atCompany({ extension: null, companies: [one.company] }, company) && outsideMatches(one, q)) : [];
  function choose(key: string) {
    const params = new URLSearchParams(window.location.search);
    if (key === ALL) params.delete('company'); else params.set('company', key);
    window.history.replaceState(null, '', `${pathname}${params.size ? `?${params}` : ''}`); setSaved(''); setFailed(null); next.current = null;
  }

  // After a save the row's own button gets the focus, or the next row's when it left the list, or the list itself.
  // While the save's answer is on its way the person may go on: the focus moves only when their button is gone.
  const next = useRef<string[] | null>(null), left = useRef<string[]>([]), errorBox = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const ids = next.current, at = document.activeElement;
    next.current = null;
    if (ids && (!at || at === document.body)) focusRow(ids, LIST);
  }, [data]);
  // Opened from Needs you or the window before checks go off: that list's title is scrolled to (the router looks for it while the page still loads) and has the focus (a headingRef makes a title focusable).
  const landing = useRef<HTMLHeadingElement>(null);
  useEffect(() => { if (window.location.hash.startsWith(`#${listId('')}`)) { const title = document.getElementById(window.location.hash.slice(1)); title?.scrollIntoView(); title?.focus({ preventScroll: true }); } }, []);
  // Refused because an open removal lists it: once the list is fresh, the dialog leads there.
  const fresh = refused && (asking?.as === 'close' || asking?.as === 'record') ? data.accounts.find(account => accountId(account) === asking.row) : undefined, toRemoval = fresh?.reason === 'ON_REMOVAL' || fresh?.reason === 'USED_HERE' ? fresh.removalId : null;
  // Refused: the save button is gone, so the dialog's last button gets the focus: Close, or Open removal.
  useEffect(() => { if (refused) [...errorBox.current?.closest('dialog')?.querySelectorAll<HTMLElement>('a, button') ?? []].pop()?.focus(); }, [refused, toRemoval]);

  // Show in Needs attention: the row gets the focus once its list shows it. A frame later, because the tab's panel is drawn after this page is; a company cleared from the address draws the page again, which looks again.
  const target = useRef<string | null>(null);
  useEffect(() => {
    if (!target.current) return;
    const frame = requestAnimationFrame(() => { const row = target.current && document.getElementById(target.current); if (row) { target.current = null; row.scrollIntoView({ block: 'center' }); row.focus({ preventScroll: true }); } });
    return () => cancelAnimationFrame(frame);
  });
  function show(row: ListRow) {
    const words = !searched(row), at = !rowHere(row);
    if (at) choose(ALL);
    if (words) setSearch('');
    setFailed(null); setSaved(clearedWords(words, at, rowName(row)));
    setTab('attention'); setWhoseId(null); target.current = `${row.id}-row`;
  }
  function ask(what: Asking) { setAsking(what); setFailed(null); setValue(what.as === 'seats' && what.board.paidSeats !== null ? String(what.board.paidSeats) : ''); setError(''); setRefused(false); }
  function close() { const { row, menu } = asking!; setAsking(null); if (refused) requestAnimationFrame(() => focusRow(left.current, LIST)); else if (menu) requestAnimationFrame(() => rowButton(row, true)?.focus()); }
  async function run(path: string, body: unknown, done: string) {
    const { row } = asking!, rows = [...document.querySelectorAll(`#${LIST} [data-row]`)].map(element => element.id), at = rows.indexOf(row);
    next.current = left.current = at < 0 ? [row] : [row, rows[at + 1], rows[at - 1]].filter(Boolean);
    setPending(true); setError('');
    try { await mutate(path, 'POST', body); setAsking(null); setSaved(done); router.refresh(); }
    catch (failure) {
      // Someone changed it meanwhile (409), or undid it already (404): the list refreshes behind the dialog, which can only be closed.
      const changed = failure instanceof ApiError && (failure.status === 409 || failure.status === 404);
      // A mailbox, Confirm it's off, Close the record and Keep it on say why they are refused: who holds it now, the open removal that lists it, or what the read says.
      setError(changed && !['mailbox', 'close', 'record', 'keep'].includes(asking!.as) ? CHANGED : errorMessage(failure, 'That didn’t work. Try again.'));
      if (changed) { setRefused(true); router.refresh(); }
    } finally { setPending(false); }
  }
  /** Slice 9: the row goes back to Records to correct. Its menu gave the focus back to its button, which stays. */
  async function dontKeep(account: Account) {
    if (pending) return;
    const name = nameWithExtension(account);
    setPending(true); setFailed(null); setSaved('');
    try { await mutate('accounts-register/kept-on/remove', 'POST', { kind: account.kind, value: account.value }); setSaved(`${name} isn’t kept on any more. It is under Needs attention.`); router.refresh(); }
    catch (failure) { setFailed({ name, text: failure instanceof ApiError && failure.kind === 'network' ? 'The workspace couldn’t be reached. Try again.' : errorMessage(failure, 'That didn’t work. Try again.') }); }
    finally { setPending(false); }
  }
  function exportCsv() {
    const lines = [['Kind', 'Email or number', ...(options ? ['Extension', 'Company'] : []), 'State', 'Held by', 'Used by', ...(says ? ['Google or RingCentral says'] : [])].join(','), ...data.accounts.map(account => [kindWords(account.kind), showAccount(account), ...(options ? [placeOf(account)?.extension ?? '', (placeOf(account)?.companies ?? []).map(key => options.find(option => option.value === key)?.label ?? '').join('; ')] : []),
      badgeOf(account, lineOf(account)).label, account.holders.map(holder => `${holder.name}${holder.status === 'LEFT' ? ' (left)' : ''}`).join('; '), [...account.users, ...(account.keptFor ?? []).filter(keeper => !account.users.some(user => user.memberId === keeper.memberId))].map(user => user.name).join('; '), ...(says ? [saysCell(lineOf(account))] : [])].map(csvCell).join(',')),
    '', ['Load board account', 'Provider', 'Company', 'Seats', 'Seats used'].join(','),
    ...data.boards.map(board => [board.name, provider(board), board.company ?? '', board.paidSeats === null ? '' : String(board.paidSeats), String(board.used)].map(csvCell).join(','))];
    const url = URL.createObjectURL(new Blob([lines.join('\r\n') + '\r\n'], { type: 'text/csv;charset=utf-8' })), link = document.createElement('a');
    link.href = url; link.download = 'accounts-register.csv'; link.click(); URL.revokeObjectURL(url);
  }

  /** Slice 6: a name opens that person's accounts. An older API sends nobody: the name is as it was. */
  const people = new Map(says?.people?.map(one => [one.memberId, one])), whoseOpen = whoseId ? people.get(whoseId) : undefined;
  const person = (member: { memberId: string; name: string }) => people.has(member.memberId) ? <button type="button" aria-haspopup="dialog" className="cursor-pointer text-left underline underline-offset-4 max-sm:min-h-10" onClick={() => setWhoseId(member.memberId)}>{member.name}<span className="sr-only">: see their accounts</span></button>
    : canOpenMember ? <Link className="underline underline-offset-4" href={`/dispatch/dispatchers/${member.memberId}`}>{member.name}</Link> : member.name;
  const open = (href: string, words: string, about: string) => <Button asChild size="sm" variant="outline" className={wide}><Link href={href} aria-label={`${words}: ${about}`}>{words}</Link></Button>;
  /** One button and, when there is more, a menu; the row is found again by its id. */
  const actions = (id: string, about: string, main: ReactNode, menu: MenuEntry[] = []) => !main && !menu.length ? null : <span id={id} data-row className="flex items-center justify-end gap-2 max-sm:w-full max-sm:justify-start">{main}
    {menu.length > 0 && <DropdownMenu label={`More for ${about}`} triggerIcon={Ellipsis} className="shrink-0" align="end" items={menu} />}</span>;
  /** A leaver's row: the button and menu the API chose. */
  const lineActions = (account: Account, line: Line) => {
    const row = accountId(account), about = showAccount(account), compareTo = compareHref(account.kind, line.account, !!line.known, account.aside?.why === 'REPLACED');
    const all: Record<string, { label: string; icon: typeof Mail; href?: string; run: (menu: boolean) => void } | null> = {
      REMOVAL: account.removalId ? { label: 'Open removal', icon: ExternalLink, href: `/it/tasks/removals/${account.removalId}`, run: () => router.push(`/it/tasks/removals/${account.removalId}`) } : null,
      COMPARE: { label: `Compared with ${account.kind === 'EMAIL' ? 'Google' : 'RingCentral'}`, icon: ExternalLink, href: compareTo, run: () => router.push(compareTo) },
      MAILBOX: { label: `Record as ${owned(account.kind)}`, icon: account.kind === 'NUMBER' ? Phone : Mail, run: menu => ask({ as: 'mailbox', account, row, menu }) },
      CLOSE: account.closing ? { label: 'Confirm it’s off', icon: CircleCheck, run: menu => ask({ as: 'close', account, row, menu }) } : null,
      CLOSE_RECORD: account.closing ? { label: 'Close the record', icon: CircleCheck, run: menu => ask({ as: 'record', account, row, menu }) } : null,
      KEEP_ON: line.keep ? { label: 'Keep it on', icon: Check, run: menu => ask({ as: 'keep', account, seen: line.keep!, row, menu }) } : null,
      NOT_KEPT_ON: { label: 'Don’t keep it on', icon: Undo2, run: () => void dontKeep(account) },
      NOT_CLOSED: account.closure?.id ? { label: 'It isn’t off', icon: Undo2, run: menu => ask({ as: 'notClosed', account, row, menu }) } : null };
    const main = line.button ? all[line.button] : null;
    return actions(row, about, main && (main.href ? open(main.href, main.label, about) : <Button size="sm" variant="outline" className={wide} aria-label={`${main.label}: ${about}`} onClick={() => main.run(false)}>{main.label}</Button>),
      line.menu.flatMap(key => { const item = all[key]; return item ? [{ label: item.label, icon: item.icon, onSelect: () => item.run(true) }] : []; }));
  };
  const accountActions = (account: Account) => {
    const row = accountId(account), about = showAccount(account), removal = account.removalId ? `/it/tasks/removals/${account.removalId}` : null, line = lineOf(account);
    if (line) return lineActions(account, line);
    const toMailbox = (menu: boolean) => ask({ as: 'mailbox', account, row, menu });
    // Without what the reads say, Confirm it’s off isn’t offered: its window couldn’t say what they check, and the save asks them too.
    if (account.closing) return actions(row, about, removal && open(removal, 'Open removal', about), canChange && offersMailbox(account) ? [{ label: `Record as ${owned(account.kind)}`, icon: account.kind === 'NUMBER' ? Phone : Mail, onSelect: () => toMailbox(true) }] : []);
    if (offersMailbox(account)) return actions(row, about, canChange ? <Button size="sm" variant="outline" className={wide} aria-label={`Record as ${owned(account.kind)}: ${about}`} onClick={() => toMailbox(false)}>Record as {owned(account.kind)}</Button>
      : removal && open(removal, 'Open removal', about), canChange && removal ? [{ label: 'Open removal', icon: ExternalLink, onSelect: () => router.push(removal) }] : []);
    if (nobodyHere(account)) return actions(row, about, removal && open(removal, 'Open removal', about));
    if (account.closure?.id && canChange) return actions(row, about, <Button size="sm" variant="outline" className={wide} aria-label={`It isn’t off: ${about}`} onClick={() => ask({ as: 'notClosed', account, row })}>It isn’t off</Button>);
    const words = account.kind === 'NUMBER' ? 'Not a company line' : 'Not a mailbox';
    // Two people here have it: an open setup first, since that is where IT corrects it (the others in the menu). A mailbox answer isn't what to do next.
    const [setup, ...more] = account.heldBy?.people.filter(item => item.setupId) ?? [], setupHref = (item: { setupId: string | null }) => `/it/tasks/${item.setupId}`;
    if (account.heldBy) return actions(row, about, setup && open(setupHref(setup), 'Open setup', `${setup.name}, ${about}`), [...more.map(item => ({ label: `Open ${whose(item.name)} setup`, icon: ExternalLink, onSelect: () => router.push(setupHref(item)) })), ...(account.mailbox && canChange ? [{ label: words, icon: account.kind === 'NUMBER' ? Phone : Mail, onSelect: () => ask({ as: 'notMailbox', account, row, menu: true }) }] : [])]);
    return account.mailbox && canChange ? actions(row, about, <Button size="sm" variant="outline" className={wide} aria-label={`${words}: ${about}`} onClick={() => ask({ as: 'notMailbox', account, row })}>{words}</Button>) : null;
  };
  const nothing = <NothingFound found={others} text={missing ? nobodyMissing(q, company, at) : nothingWords(tab, q, at)} onClearSearch={q ? () => { setSearch(''); document.getElementById(SEARCH)?.focus(); } : undefined} onAllCompanies={at ? () => { choose(ALL); document.getElementById(COMPANY)?.focus(); } : undefined} />;
  const valueCell = (account: Account, kinds: boolean) => <span className="flex flex-col xl:min-w-72"><span className={account.kind === 'EMAIL' ? 'break-all' : 'sm:whitespace-nowrap'}>{nameWithExtension(account)}</span>{kinds && <span className="text-xs font-normal text-muted-foreground">{kindWords(account.kind)}</span>}</span>;
  const holdersCell = (account: Account) => <ul className="space-y-1">{account.holders.map(holder => <li key={holder.memberId}>{person(holder)}<span className="block text-xs text-muted-foreground">{heldWords(holder, account)}</span></li>)}
    {!account.holders.length && <li className="text-muted-foreground">Nobody</li>}{account.users.length > 0 && <li className="text-xs text-muted-foreground">{usedWords(account)}</li>}</ul>;
  const accountTable = (rows: Account[], caption: string, kinds = false) => <Table caption={caption} rows={rows} rowKey={accountId} className="mt-3 border-t border-border" empty={nothing} columns={[
    { key: 'value', label: 'Email or number', primary: true, cell: account => valueCell(account, kinds) },
    { key: 'holders', label: 'Held by', cell: holdersCell },
    { key: 'state', label: 'State', cell: account => <RowState row={accountRow(account, lineOf(account))} /> },
    { key: 'action', label: 'Actions', srOnly: true, align: 'right', cell: accountActions },
  ]} />;
  /** Section 99: one list of Needs attention. Load board seats and accounts are rows like the rest. */
  const plain = (title: string, kind: string) => <span className="flex flex-col xl:min-w-72"><span className="[overflow-wrap:anywhere]">{title}</span><span className="text-xs font-normal text-muted-foreground">{kind}</span></span>;
  const gone = (item: { name: string; memberId?: string; leftOn?: string | null }) => <span>{item.memberId ? person({ memberId: item.memberId, name: item.name }) : item.name}<span className="block text-xs text-muted-foreground">{leftOnWords(item.leftOn)}</span></span>;
  const seatActions = (seat: Seat, row: ListRow) => actions(row.id, rowName(row), seat.removalId && seat.memberStatus === 'LEFT' ? open(`/it/tasks/removals/${seat.removalId}`, 'Open removal', rowName(row)) : open(boardHref(seat.accountId), 'Open account', rowName(row)));
  const boardActions = (board: Board, row: string) => actions(row, board.name, open(boardHref(board.id), 'Open account', board.name), canChange ? [{ label: 'Edit number of seats', icon: PenLine, onSelect: () => editSeats(board, row, true) }] : []);
  /** One only a copy that has ended saw on isn't on the compare page: its row says where to check it. */
  const extraActions = (extra: Extra, row: ListRow) => actions(row.id, rowName(row), extra.removalId ? open(`/it/tasks/removals/${extra.removalId}`, 'Open removal', rowName(row)) : extra.unread ? null : open(compareHref('NUMBER', extra.account, !!extra.known), 'Compared with RingCentral', rowName(row)));
  const listTable = (rows: ListRow[], caption: string) => <Table caption={caption} rows={rows} rowKey={row => row.id} className="mt-3 border-t border-border" columns={[
    { key: 'value', label: 'Account', primary: true, cell: row => <span id={`${row.id}-row`} tabIndex={-1} className="block rounded-xs focus:outline-2 focus:outline-offset-4 focus:outline-ring">{row.type === 'ACCOUNT' ? valueCell(row.account, true) : row.type === 'EXTRA' ? plain(showNumber(row.extra), 'RingCentral number') : row.type === 'SEAT' ? plain(`Seat on ${row.board?.name ?? 'a load board account'}`, 'Load board seat') : plain(row.board.name, 'Load board account')}</span> },
    { key: 'holders', label: 'Held by', cell: row => row.type === 'ACCOUNT' ? holdersCell(row.account) : row.type === 'EXTRA' ? gone(row.extra) : row.type === 'SEAT' ? row.seat.memberStatus === 'LEFT' ? gone({ ...row.seat, leftOn: leftOn.get(row.seat.memberId) }) : person(row.seat) : `${row.board.used} of ${row.board.paidSeats ?? 0} seats used` },
    { key: 'state', label: 'State', cell: row => <RowState row={row} /> },
    { key: 'action', label: 'Actions', srOnly: true, align: 'right', cell: row => row.type === 'ACCOUNT' ? accountActions(row.account) : row.type === 'EXTRA' ? extraActions(row.extra, row) : row.type === 'SEAT' ? seatActions(row.seat, row) : boardActions(row.board, row.id) },
  ]} />;
  const leftOn = new Map(data.accounts.flatMap(account => account.holders.map(holder => [holder.memberId, holder.leftOn])));
  const editSeats = (board: Board, row: string, menu = false) => ask({ as: 'seats', board, row, menu });
  const attentionItem = (key: string, title: ReactNode, why: string | null, buttons: ReactNode) => <li key={key} className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2 border-t border-border px-4 py-3 text-sm sm:px-5"><span className="min-w-0"><span className="block">{title}</span>{why && <span className="block text-xs text-muted-foreground">{why}</span>}</span>{buttons}</li>;
  const uncheckedOf = (blind: typeof blindAll) => (blind.noSeats.length > 0 || blind.unknown.length > 0) && <div className="text-sm text-muted-foreground"><p>Not checked by the register:</p><ul className="list-disc space-y-1 pl-5">
    {blind.noSeats.length > 0 && <li>{blind.noSeats.length} DAT {blind.noSeats.length === 1 ? 'account has' : 'accounts have'} no number of seats: {blind.noSeats.map((board, index) => <span key={board.id} id={`reg-blank-${board.id}`}>{index > 0 && ', '}{canChange
      ? <button type="button" className="cursor-pointer text-foreground underline underline-offset-4" onClick={() => editSeats(board, `reg-blank-${board.id}`)}><span className="sr-only">Number of seats for </span>{board.name}</button> : <Link className="text-foreground underline underline-offset-4" href={boardHref(board.id)}>{board.name}</Link>}</span>)}</li>}
    {blind.unknown.map(board => <li key={board.id}>{board.used} {board.used === 1 ? 'sign-in is' : 'sign-ins are'} on <Link className="text-foreground underline underline-offset-4" href={boardHref(board.id)}>{board.name}</Link></li>)}</ul></div>;
  const uncheckedList = uncheckedOf(unchecked(data.boards.filter(board => here(board.id))));
  const alertTitle = [data.counts.leftOpen ? `${data.counts.leftOpen} still open for someone who left` : '', data.counts.noOwner ? `${data.counts.noOwner} with no owner` : '', held.length ? `${held.length} held by ${held.some(account => account.heldBy!.count > 2) ? '2 or more' : '2'} people` : '',
    over.length ? `${over.length} load board ${over.length === 1 ? 'account uses more sign-ins than it has seats' : 'accounts use more sign-ins than they have seats'}` : '', seatsLeft.length ? `${seatsLeft.length} ${seatsLeft.length === 1 ? 'seat' : 'seats'} still open for someone who left` : ''].filter(Boolean).join(' · ');

  /** One dialog's body: what it says, its field, and an error that stays inside it. */
  const body = (text: ReactNode, field?: ReactNode) => <div ref={errorBox} className="space-y-3"><Notice message={error} error />{!refused && text}{!refused && field}</div>;
  const button = (words: string, onClick: () => void, variant?: 'outline', disabled = false) => refused ? undefined : <Button variant={variant} disabled={pending || disabled} onClick={onClick}>{pending ? 'Saving…' : words}</Button>;
  const dialog = { open: true, size: 'sm' as const, onClose: close, busy: pending, protectChanges: false, closeLabel: refused ? 'Close' : 'Cancel' };
  const closing = asking?.as === 'close' && asking.account.closing ? { ...closeWords(asking.account, asking.account.closing, { mcName: lineOf(asking.account)?.unread?.mcName, ownSeen: value => !!lineOf(value)?.ownSeen }), saved: closedWords(asking.account, asking.account.closing), seen: asking.account.closing.seen, note: asking.account.closing.note } : null;
  const record = asking?.as === 'record' && asking.account.closing ? { ...recordWords(asking.account, asking.account.closing), saved: closedWords(asking.account, asking.account.closing, true), seen: asking.account.closing.seen } : null;
  const openRemoval = toRemoval && <Button asChild className="w-full sm:w-auto"><Link href={`/it/tasks/removals/${toRemoval}`}>Open removal</Link></Button>;
  // What the row showed when it was opened: the list may be read again behind the window.
  const keeping = asking?.as === 'keep' ? asking : null;
  const staysOn = asking?.as === 'mailbox' && lineOf(asking.account)?.state === 'ON';
  /** It isn't off, on a row already under a list: the answer goes, the row stays. */
  const under = asking?.as === 'notClosed' ? { STILL_ON: 'Still on', BY_HAND: 'Check by hand' }[lineOf(asking.account)?.list ?? ''] : undefined;
  const older = asking?.as === 'notClosed' && olderAnswer(asking.account);
  const seatsTyped = value.trim(), seatsValid = seatsTyped === '' || (/^\d{1,4}$/.test(seatsTyped) && Number(seatsTyped) <= 1000);
  const named = company === NOT_KNOWN ? ', company not known' : at;
  const alert = says && alertOf(says, !canChange, company !== ALL);
  // Above each list it is about, under the tabs, so the tabs stay where they are on Load boards.
  const reads = says && <div className="space-y-0.5 text-sm text-muted-foreground">{readsLines(says).map((words, index) => <p key={index}><Said words={words} /></p>)}</div>;
  return <div className="space-y-6">
    {alert ? <Alert tone={alert.tone} title={alert.title}>{alert.words.length > 0 && <p><Said words={alert.words} /></p>}{alert.tone === 'success' && uncheckedOf(blindAll)}</Alert> : total > 0 ? <Alert tone="warning" title={<><span className="sm:hidden">{total} {total === 1 ? 'needs' : 'need'} attention</span><span className="max-sm:hidden">{alertTitle}</span></>}>Each row says why, with what to do next.</Alert>
      : <Alert tone="success" title="Nothing flagged">{uncheckedList}</Alert>}
    {/* The same search box as every list's filter bar (UX review of staging, item 13); it filters every tab, so it sits above them. */}
    <div className="flex flex-wrap items-center gap-3">
      <div role="search" className="relative w-full sm:w-96">
        <Search aria-hidden="true" className="pointer-events-none absolute left-2.5 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
        <input id={SEARCH} type="search" aria-label={`Search email, number, ${options ? 'extension, ' : ''}person or load board account`} placeholder={options ? 'Email, number, extension or person' : 'Search email, number, person or account'} maxLength={100} value={search} onChange={event => { setSearch(event.currentTarget.value); setSaved(''); setFailed(null); next.current = null; }} className={cn(inputClass, 'mt-0 w-full pl-8 sm:text-sm')} />
      </div>
      {options && <Select id={COMPANY} label={<span className="sm:sr-only">Company</span>} width="full" className="sm:w-56 sm:gap-0" value={company} onChange={event => choose(event.currentTarget.value)} options={options} />}
      <Button variant="outline" className="max-sm:w-full sm:ml-auto" onClick={exportCsv}>Export CSV</Button>
    </div>
    {failed && <div ref={failedBox} className="scroll-mt-20"><Alert tone="danger" role="alert" title={`Nothing changed for ${failed.name}`}>{failed.text}</Alert></div>}
    <div role="status" className={saved ? 'flex items-start gap-2 text-sm font-medium' : 'sr-only'}>{saved ? <><CircleCheck aria-hidden="true" className="mt-0.5 size-4 shrink-0 text-success" /><span className="min-w-0 [overflow-wrap:anywhere]">{saved}</span></> : (q || at || missing ? `${countWords(missing?.length ?? count, missing ? 'No email or number' : shown.label, at)}${others.length ? `. ${others.slice(0, 5).map(outsideHeard).join('. ')}` : ''}` : '')}</div>
    <div id={LIST} role="group" aria-label="Accounts register lists" tabIndex={-1} className="space-y-5">
      {/* Below 1100px the list is picked here; the tabs would scroll out of sight (RegisterPhoneScreen, slice 5). */}
      <TabsSelect className="sm:max-w-sm min-[1100px]:hidden" id="register-show" value={shown.key} onValueChange={setTab} items={tabs} />
      <Tabs label="Accounts register" value={shown.key} onValueChange={setTab} className="max-[1100px]:[&_[role=tablist]]:hidden" items={tabs} panels={{
        attention: says ? <div className="space-y-5">{reads}{lists.map(entry => <Card key={entry.key}><CardHeader headingRef={landing} headingId={listId(entry.key)} title={`${listTitle(entry.key, entry.found)} (${entry.found.length})`} description={listText({ key: entry.key, rows: entry.found }, !canChange)} />{listTable(entry.found, listTitle(entry.key, entry.found))}</Card>)}
          {!lists.length && (q || at || !card?.count) && <Card>{nothing}</Card>}{!!card?.count && <OutsideCard card={card} emergency={!canChange} />}{alert?.tone !== 'success' && uncheckedList}</div> : <div className="space-y-4"><Card><CardHeader title="Needs attention" description="Still open for someone who left, used with no owner, held by 2 or more people, or more sign-ins than seats." />
          {(found.attention.length > 0 || found.over.length + found.seats.length === 0) && accountTable(found.attention, 'Needs attention', true)}
          {found.over.length + found.seats.length > 0 && <ul aria-label="Load boards" className={found.attention.length ? undefined : 'mt-3'}>
            {found.over.map(board => attentionItem(board.id, `${board.name} · ${seatWords({ used: board.used, seats: board.paidSeats ?? 0 })}`, 'End a seat nobody needs, or change the number of seats.', actions(`reg-over-${board.id}`, board.name, open(boardHref(board.id), 'Open account', board.name),
              canChange ? [{ label: 'Edit number of seats', icon: PenLine, onSelect: () => editSeats(board, `reg-over-${board.id}`, true) }] : [])))}
            {found.seats.map(seat => { const name = boardOf(seat)?.name ?? 'a load board account', about = `${seat.name}’s seat on ${name}`; return attentionItem(seat.id, <>{person(seat)} left and still holds a seat on {name}</>, seat.removalId ? 'On their open removal.' : seat.removalId === null ? 'No open removal lists it.' : null,
              actions(seatRow(seat).id, about, seat.removalId ? open(`/it/tasks/removals/${seat.removalId}`, 'Open removal', about) : open(boardHref(seat.accountId), 'Open account', about))); })}</ul>}</Card>
          {total > 0 && uncheckedList}</div>,
        emails: <div className="space-y-5">{reads}<Card><CardHeader title={`Company emails${named}`} description={`Each with who holds it and where it is recorded.${says ? ' For one that should be off, or was replaced, also what Google says.' : ''}`} />{accountTable(found.emails, 'Company emails')}</Card></div>,
        numbers: <div className="space-y-5">{reads}<Card><CardHeader title={`RingCentral numbers${named}`} description={`Each with ${options ? 'its extension, ' : ''}who holds it and where it is recorded.${says && canChange ? ' For one that should be off, or was replaced, also what RingCentral says.' : ''}`} />{accountTable(found.numbers, 'RingCentral numbers')}</Card></div>,
        boards: <Card><CardHeader title={`Load board accounts${named}`} description="People sharing one sign-in count as one seat. A DAT account has a fixed number of seats: copy it from the invoice with Edit, and change it when the company gets more or fewer. Truckstop bills per seat, so it has no fixed number." />
          <Table caption="Load board accounts" rows={found.boards} rowKey={board => board.id} className="mt-3 border-t border-border" empty={nothing} columns={[
            { key: 'name', label: 'Account', primary: true, cell: board => <span className="flex flex-col"><Link data-row-link="" className="font-medium" href={boardHref(board.id)}>{board.name}</Link><span className="text-xs text-muted-foreground">{provider(board)}{board.company ? ` · ${board.company}` : ''}{board.archived ? ' · archived' : ''}</span></span> },
            { key: 'used', label: 'Seats used', cell: board => { const seats = seatsOf(board); return <span className="flex flex-wrap items-center gap-x-2 gap-y-1">{seats.text}{seats.badge && <Badge label={seats.badge.label} tone={seats.badge.tone} />}{seats.note && <span className="text-muted-foreground">{seats.note}</span>}</span>; } },
            { key: 'holders', label: 'Who', hideBelow: 'md', quiet: board => data.seats.some(seat => seat.accountId === board.id), cell: board => data.seats.filter(seat => seat.accountId === board.id).map(seat => <span key={seat.id} className="block">{person(seat)}{seat.memberStatus === 'LEFT' ? ' (left)' : ''}<span className="break-all text-xs text-muted-foreground"> · {seat.signInEmail}{seat.status === 'SUSPENDED' ? ' · suspended' : ''}</span></span>) },
            { key: 'edit', label: 'Actions', srOnly: true, quiet: board => hasSeatNumber(board) && canChange, align: 'right', cell: board => hasSeatNumber(board) && canChange ? actions(`reg-board-${board.id}`, board.name, <Button size="sm" variant="outline" className={wide} onClick={() => editSeats(board, `reg-board-${board.id}`)}>Edit<span className="sr-only"> number of seats for {board.name}</span></Button>) : null },
          ]} /></Card>,
        ...(folks ? { people: <PeopleTab found={folks} who={who} onWho={value => { setWho(value); setSaved(''); setFailed(null); }} onOpen={setWhoseId} at={named} empty={nothing} /> } : {}),
      }} />
    </div>
    {says && whoseOpen && <PersonAccounts person={whoseOpen} rows={personRows(data, says, whoseOpen.memberId)} canOpenMember={canOpenMember} onShow={show} onClose={() => setWhoseId(null)} />}
    {keeping && <MarkDialog {...keepWords(keeping.account, nameWithExtension(keeping.account))} action="Keep it on" ask="Say who still uses it and for what." busy={pending} error={refused ? '' : error} refused={refused ? error : null} onClose={close}
      onSave={note => void run('accounts-register/kept-on', { kind: keeping.account.kind, value: keeping.account.value, note, seen: keeping.seen }, `${nameWithExtension(keeping.account)} is kept on. It is under ${tabOf(keeping.account)}.`)} />}
    {asking?.as === 'mailbox' && <Dialog {...dialog} title={`Record as a ${owned(asking.account.kind)}?`}
      description={`${showAccount(asking.account)} belongs to no person (${asking.account.kind === 'NUMBER' ? 'a front desk' : 'a shared desk address'} and the like). The register stops flagging it; nothing changes in Google or RingCentral.`}
      actions={button('Record', () => void run('accounts-register/mailboxes', { kind: asking.account.kind, value: asking.account.value, note: value.trim() || undefined }, `${showAccount(asking.account)}: recorded as a ${owned(asking.account.kind)}. It is under ${tabOf(asking.account)}.`))}>
      {body(staysOn && <div id="mailbox-check"><Alert tone="warning">{asking!.as === 'mailbox' && asking!.account.aside ? `It stays on, and ${new Intl.ListFormat('en-US').format(asking!.account.aside.people.map(one => one.name))} can still use it. If they shouldn’t, change its password first.` : 'It stays on. Change its password first, so the person who left can’t sign in.'}</Alert></div>, <Input id="mailbox-note" aria-describedby={staysOn ? 'mailbox-check' : undefined} label="What it is for" optional maxLength={200} value={value} onChange={event => setValue(event.currentTarget.value)} />)}
    </Dialog>}
    {asking?.as === 'notMailbox' && <Dialog {...dialog} title={`Not a ${owned(asking.account.kind)}?`} description={showAccount(asking.account)}
      actions={button(asking.account.kind === 'NUMBER' ? 'Not a company line' : 'Not a mailbox', () => void run(`accounts-register/mailboxes/${asking.account.mailbox!.id}/remove`, {}, `${showAccount(asking.account)}: no longer a ${owned(asking.account.kind)}. ${withoutMailbox(asking.account).then}`), 'outline')}>
      {body(<p className="text-sm">{withoutMailbox(asking.account).says}{asking.account.mailbox?.note ? ` The note “${asking.account.mailbox.note}” is deleted.` : ''} Nothing changes in {asking.account.kind === 'NUMBER' ? 'RingCentral' : 'Google'}.</p>)}
    </Dialog>}
    {asking?.as === 'close' && closing && <Dialog {...dialog} describedBy={closing.note || refused ? undefined : 'close-check close-warning'} title={closing.title} description={closing.description}
      actions={openRemoval || button('Confirm it’s off', () => void run('accounts-register/closures', { kind: asking.account.kind, value: asking.account.value, seen: closing.seen, ...(closing.note ? { note: value.trim() || undefined } : {}) }, closing.saved))}>
      {body(<div id="close-check" className="space-y-3">{closing.lines.map(line => <p key={line} className="text-sm">{line}</p>)}{closing.signsIn.map(line => <Alert key={line} tone="warning">{line}</Alert>)}</div>,
        <>{closing.note && <Input id="closed-note" aria-describedby="close-check closed-note-hint close-warning" label="Note" optional hint="For example, where you checked. Never a password." maxLength={200} value={value} onChange={event => setValue(event.currentTarget.value)} />}<div id="close-warning"><Alert tone="warning" title={closing.unchecked.title}>{closing.unchecked.text}</Alert></div></>)}
    </Dialog>}
    {asking?.as === 'record' && record && <Dialog {...dialog} describedBy={refused ? undefined : 'record-says'} title={record.title} description={record.description}
      actions={openRemoval || button('Close the record', () => void run('accounts-register/closures', { kind: asking.account.kind, value: asking.account.value, seen: record.seen, recordOnly: true }, record.saved))}>
      {body(<div id="record-says" className="space-y-3">{record.lines.map(line => <p key={line} className="text-sm">{line}</p>)}{record.signsIn.map(line => <Alert key={line} tone="warning">{line}</Alert>)}</div>)}
    </Dialog>}
    {asking?.as === 'notClosed' && <Dialog {...dialog} describedBy={refused ? undefined : 'take-back-says'} title={`Take back the answer for ${showAccount(asking.account)}?`} description={whyWords({ ...asking.account, reason: 'CHECKED', heldBy: null, closure: { ...asking.account.closure!, note: null } }) ?? undefined}
      actions={button('It isn’t off', () => void run(`accounts-register/closures/${asking.account.closure!.id}/remove`, { version: asking.account.closure!.version }, `${showAccount(asking.account)}: the answer is taken back. ${older ? 'The older answer counts again.' : 'It is under Needs attention.'}`))}>
      {body(<p id="take-back-says" className="text-sm">{under ? `It stays under ${under}. Only the answer${asking.account.closure!.note ? ' and its note are' : ' is'} deleted.` : older ? `The older answer counts again: IT’s finished removal, or the account closed on their page. The row shows Off, unless ${asking.account.kind === 'NUMBER' ? 'RingCentral' : 'Google'}’s last read still has it on.${asking.account.closure!.note ? ' The note is deleted.' : ''}` : <>The register flags it again as still open for {new Intl.ListFormat('en-US').format(leavers(asking.account).map(holder => holder.name))}.{asking.account.closure!.note ? ' The note is deleted.' : ''}</>} Nothing changes in {asking.account.kind === 'NUMBER' ? 'RingCentral' : 'Google'}.</p>)}
    </Dialog>}
    {asking?.as === 'seats' && <Dialog {...dialog} title={`Number of seats for ${asking.board.name}`} description="How many seats the company has on this account, from the latest invoice, up to 1,000. Leave it empty if you don’t know."
      actions={button('Save', () => void run('accounts-register/paid-seats', { accountId: asking.board.id, version: asking.board.version, paidSeats: seatsTyped === '' ? null : Number(seatsTyped) }, `${asking.board.name}: number of seats saved.`), undefined, !seatsValid)}>
      {body(null, <Input id="paid-seats" label="Number of seats" inputMode="numeric" width="sm" value={value} onChange={event => setValue(event.currentTarget.value)} />)}
    </Dialog>}
  </div>;
}
