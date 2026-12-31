'use client';
import { useCallback, useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { Check, FileText, ShieldAlert } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Card, CardBody, CardHeader } from '@/components/ui/card';
import { Alert, Notice } from '@/components/ui/alert';
import { Checkbox, Select, Textarea } from '@/components/ui/field';
import { Dialog } from '@/components/ui/dialog';
import { Badge } from '@/components/ui/status-badge';
import { PageCrumb, useKeepWindowOpen, useUnsavedChanges } from '@/components/shell-context';
import { TaskHeader } from '@/components/task-window';
import { focusAfterReload } from './reload-focus';
import { taskScroll } from './task-href';
import { LocalTime } from '@/components/ui/local-time';
import { useToast } from '@/components/ui/toast';
import { ApiError, errorMessage, mutate } from '@/lib/client-api';
import type { HelpTicket } from '@/lib/api-schemas';
import { PhotoButton } from '@/features/documents/photo-modal';
import { ViewDocumentButton } from '@/features/documents/document-modal';
import { ASKED_HOW, CHANGED, CloseDialog, PersonPicker, WaitDialog } from './help-actions';
import { draftReply, onReplyDraft, REPLY_LANGUAGE, type ReplyDraft, type ReplyLanguage } from '@/features/co-driver/reply-draft';

const KIND: Record<string, string> = { EMAIL: 'Email', RINGCENTRAL: 'RingCentral', LOAD_BOARD: 'Load board', DEVICE: 'Computer or phone', SIGN_IN: 'Sign-in or password', OTHER: 'Something else' };
const STATUS: Record<string, { label: string; tone: 'warning' | 'info' | 'success' | 'neutral' }> = { WAITING_IT: { label: 'Waiting for IT', tone: 'warning' },
  WAITING_THEM: { label: 'Waiting for them', tone: 'info' }, DONE: { label: 'Done', tone: 'success' }, CLOSED: { label: 'Closed', tone: 'neutral' } };
const CLOSED_HOW: Record<string, string> = { FIXED: 'Fixed', AUTO: 'Closed by itself: no answer for 3 business days', NOT_IT: 'Not IT’s', NOTHING: 'Nothing for IT', MANAGER: 'Told to ask their manager' };
const MATCH: Record<string, string> = { STAFF: 'Staff, connected Telegram', LINKED: 'Telegram account remembered by IT', USERNAME: 'Username match only (not sure)', NONE: 'Not matched', CONFIRMED: 'Confirmed by IT' };
const ROLE: Record<string, string> = { DISPATCHER_MANAGER: 'Dispatch manager', TEAM_LEAD: 'Team lead', IT_SPECIALIST: 'IT', SYSTEM_ADMIN: 'Administrator', GENERAL_MANAGER: 'General manager' };
const POSITION = (position?: string | null, type?: string | null) => position === 'DISPATCHER' ? 'Dispatcher' : position === 'SUPPORT' ? (type === 'UPDATER' ? 'Updater' : 'Support') : null;
const LINK_HREF: Record<string, (id: string) => string> = { SETUP: id => `/it/tasks/${id}`, REMOVAL: id => `/it/tasks/removals/${id}`, ACCOUNT: id => `/it/tasks/accounts/${id}`, SEAT: id => `/it/tasks/seats/${id}` };
const LANGUAGE: Record<string, string> = { en: 'English', ru: 'Russian', ky: 'Kyrgyz' };

/**
 * Section 69: one help request. Its conversation (passwords and codes are never shown: only that something was hidden), IT's
 * answer (Send, Send and wait for them, or an internal note never sent) and closing. A ticket never leads straight to a password
 * reset, unlock or two-step reset: the page says to check who it is first.
 */
export function HelpTicketPage({ data }: { data: HelpTicket }) {
  const router = useRouter(), toast = useToast();
  const { ticket } = data;
  const [text, setText] = useState(''), [pending, setPending] = useState(''), [error, setError] = useState(''), [errorAt, setErrorAt] = useState('reply');
  const [direct, setDirect] = useState(true), [closing, setClosing] = useState(false), [waiting, setWaiting] = useState(false);
  // The answer or note is asked about on every way out; while something saves, a window stays open.
  useUnsavedChanges(!!text.trim(), 'Leave without sending what you typed?');
  useKeepWindowOpen(!!pending);
  // Two tickets can be on the page (one in a window over the other), so each box has its ticket's id.
  const boxId = `help-reply-${ticket.id}`, offerId = `help-offer-${ticket.id}`;
  // Section 81 slice 5: a draft from the Co-driver in the reply box (marked until IT edits it), or one waiting while the box has IT's words.
  const [announce, setAnnounce] = useState(''), textRef = useRef(text);
  useEffect(() => { textRef.current = text; }, [text]);
  const [draft, setDraft] = useState<ReplyDraft | null>(null), [offered, setOffered] = useState<ReplyDraft | null>(null), [rewriting, setRewriting] = useState<ReplyLanguage | null>(null);
  const [picking, setPicking] = useState(false), [picked, setPicked] = useState<Parameters<typeof PersonPicker>[0]['value']>(null), [remember, setRemember] = useState(false), [rememberPicked, setRememberPicked] = useState(false);
  const open = ticket.status === 'WAITING_IT' || ticket.status === 'WAITING_THEM';
  // Section 73: only a request fixed or closed for no answer in the last 7 days opens again by hand, as the API allows.
  const reopenable = !!ticket.reopenable;
  // Section 73: answers are notes when IT forwarded it or added it by hand (IT talks to them directly).
  const quiet = !!ticket.quiet || ticket.chatKind === 'NONE';
  // Section 92: a request from Telegram has no chat only after an administrator disconnected that Telegram.
  const cutOff = ticket.chatKind === 'NONE' && ['PRIVATE', 'GROUP', 'MENTION', 'TAG'].includes(ticket.source ?? '');
  const group = cutOff ? 'Telegram group' : ticket.chatKind === 'TEAM' ? `${ticket.teamName ?? ticket.groupTitle ?? 'Team'} group` : ticket.groupTitle ?? 'Department group';
  const where = ticket.source === 'MANUAL' ? `Added by IT · ${ASKED_HOW[ticket.askedHow ?? ''] ?? 'Another way'}`
    : ticket.source === 'FORWARD' ? `Forwarded to the bot by ${ticket.forwardedByName ?? 'someone here'}`
    : ticket.source === 'KEYWORD' ? `${group} · found by an IT word, created by IT`
    : ticket.source === 'TAG' ? `${group} · flagged by ${ticket.flaggedByName ?? 'someone in the group'}`
    // Section 81 slice 6: Send to IT from Co-driver for staff.
    : ticket.source === 'CODRIVER' ? 'From Co-driver for staff'
    : ticket.source === 'PRIVATE' || ticket.chatKind === 'PRIVATE' ? 'Private chat with the bot' : group;
  const who = ticket.staffName ?? ticket.memberName ?? ticket.askerName ?? (ticket.askerUsername ? `@${ticket.askerUsername}` : 'Someone in Telegram');
  // Saving switches the buttons off, which drops the focus: the one pressed takes it back.
  const back = (pressed: Element | null) => requestAnimationFrame(() => requestAnimationFrame(() => { if (pressed instanceof HTMLElement && pressed.isConnected && document.activeElement === document.body) pressed.focus(); }));
  // Changed meanwhile (they answered in Telegram, or a colleague did something): the latest loads by itself, with what was typed kept.
  function refused(failure: unknown, dialog = false) {
    if (!(failure instanceof ApiError) || failure.kind !== 'conflict') return errorMessage(failure);
    router.refresh();
    return failure.reason?.code === 'RELOAD' ? dialog ? CHANGED : 'This request changed meanwhile, so nothing was saved. The latest is shown now. Check it, then try again.' : failure.message;
  }
  /** A dialog's save: it says why it was refused, as the page does. */
  const send = async (path: string, method: 'POST', body: unknown) => { try { await mutate(path, method, body); } catch (failure) { throw failure instanceof ApiError ? new ApiError(refused(failure, true), failure.kind, failure.status) : failure; } };
  /** clear: the box was sent. gone: the button goes once it worked, so the title takes the focus. */
  async function act(path: string, body: Record<string, unknown>, done: string, { clear = false, gone = false } = {}): Promise<boolean> {
    const pressed = document.activeElement;
    setPending(path); setError(''); setErrorAt(path);
    try {
      const result = await mutate<{ delivered?: string }>(`it/help/${ticket.id}/${path}`, 'POST', { version: ticket.version, ...body });
      toast({ title: done, description: result?.delivered === 'WAITING' ? 'It waits until they open a private chat with the bot; the group sees only the number.' : undefined });
      if (clear) setText('');
      router.refresh();
      if (gone) focusAfterReload(''); else if (clear) focusAfterReload(boxId); else back(pressed);
      return true;
    } catch (failure) { setError(refused(failure, path === 'person' && picking)); back(pressed); return false; }
    finally { setPending(''); }
  }
  // A refusal shows by the button pressed; one whose card has gone (closed meanwhile) shows by the box, which stays.
  const inBox = errorAt === 'reply' || (errorAt !== 'person' && !open && !reopenable);
  const drafted = !!draft && text === draft.draft;
  // Back to the Answer box after a choice that removes the button pressed, so keyboard and screen reader users aren't left at the top.
  const toBox = useCallback((caretAtEnd = false) => requestAnimationFrame(() => {
    const box = document.getElementById(boxId) as HTMLTextAreaElement | null;
    if (!box) return;
    box.scrollIntoView({ block: 'center', behavior: 'smooth' }); box.focus({ preventScroll: true });
    if (caretAtEnd) box.setSelectionRange(box.value.length, box.value.length);
  }), [boxId]);
  useEffect(() => onReplyDraft(incoming => {
    if (incoming.ticketId !== ticket.id || !open || quiet || !data.canWrite) return null;
    // The box already has IT's own words: ask first (Add below, or Replace). A draft still unedited is simply replaced.
    if (text.trim() && !drafted) { setOffered(incoming); requestAnimationFrame(() => document.getElementById(offerId)?.focus()); return 'offered'; }
    setOffered(null); setDraft(incoming); setText(incoming.draft); setAnnounce(''); toBox();
    return 'placed';
  }), [ticket.id, text, drafted, open, quiet, data.canWrite, offerId, toBox]);
  function takeDraft(how: 'below' | 'replace' | 'keep') {
    if (offered && how !== 'keep') {
      setText(how === 'below' && text.trim() ? `${text.trimEnd()}\n\n${offered.draft}` : offered.draft);
      setDraft(how === 'replace' ? offered : null);
    }
    setOffered(null); toBox(how === 'below');
  }
  async function rewrite(language: ReplyLanguage) {
    if (!draft) return;
    // What the box held when asked: a rewrite that lands after IT changed it (or sent it) asks first instead of replacing it.
    const asked = text;
    setRewriting(language); setError(''); setErrorAt('reply'); setAnnounce('');
    try {
      const result = await draftReply(ticket.id, draft.answer, language);
      const next = { ...draft, draft: result.draft, language: result.language, group: result.group, chosen: true };
      // An emptied box (cleared, or sent meanwhile: Send is off while it runs) simply takes it.
      if (textRef.current === asked || !textRef.current.trim()) { setDraft(next); setText(next.draft); setAnnounce(`Rewritten in ${REPLY_LANGUAGE[next.language]}.`); }
      else setOffered(next);
      toBox();
    } catch (failure) { setError(errorMessage(failure, 'Co-driver couldn’t rewrite it. Your Answer box is as you left it. Try again, or write it yourself.')); }
    finally { setRewriting(null); }
  }
  const photos = data.messages.flatMap(message => message.files.filter(file => file.contentType === 'image/jpeg').map(file => ({ src: `/api/backend/it/help/${ticket.id}/files/${file.id}`, title: 'Screenshot', alt: 'Screenshot sent with the help request' })));
  const author = (message: HelpTicket['messages'][number]) => message.author === 'ASKER' ? who
    : message.author === 'OTHER' ? ticket.source === 'TAG' ? `${ticket.flaggedByName ?? 'Someone'}, who flagged it` : ticket.source === 'FORWARD' ? `${ticket.forwardedByName ?? 'Whoever forwarded it'}, a note` : 'Someone else in the chat'
    : message.author === 'IT' ? `IT${message.byName ? ` (${message.byName})` : ''}` : message.author === 'BOT' && message.byName ? message.byName : message.author === 'NOTE' ? message.fromCoDriver ? `From the Co-driver${message.byName ? `, checked by ${message.byName}` : ''}` : `${message.direct ? 'Answered them directly' : 'Internal note'}${message.byName ? ` · ${message.byName}` : ''}` : 'The bot';
  return <div className="space-y-6">
    {/* The shared record header (UX review of staging, item 7): the number as title, its badges beside it, the breadcrumb back to IT tasks. */}
    <PageCrumb label={ticket.number} />
    <TaskHeader title={ticket.number} badge={<span className="flex flex-wrap items-center gap-2">
        <Badge label={STATUS[ticket.status]?.label ?? 'Recorded'} tone={STATUS[ticket.status]?.tone ?? 'neutral'} />
        {ticket.urgent && <Badge label="Urgent" tone="danger" />}
        {ticket.kind ? <Badge label={KIND[ticket.kind] ?? 'Something else'} tone="info" /> : ticket.suggestedKind && <Badge label={`Looks like: ${KIND[ticket.suggestedKind] ?? 'Something else'}`} tone="neutral" />}
      </span>}
      description={<>From {who} · {where} · <LocalTime iso={ticket.askedAt ?? ticket.createdAt} format="datetime" />
        {ticket.startedAt && open && <> · In progress since <LocalTime iso={ticket.startedAt} format="datetime" /></>}
        {open && ticket.dueAt && <> · Answer by <LocalTime iso={ticket.dueAt} format="datetime" /></>}
        {!open && ticket.closedHow && <> · {CLOSED_HOW[ticket.closedHow] ?? 'Closed'}{ticket.closedByName ? ` by ${ticket.closedByName}` : ''}</>}</>} />
    {/* Section 81 slice 6: sent from Co-driver for staff by someone without Telegram linked: nobody can be messaged, so answers are notes. */}
    {ticket.source === 'CODRIVER' && ticket.chatKind === 'NONE' && <Alert tone="info" title="No Telegram: call them or see them in person"><p>{who} sent this from Co-driver for staff and has no Telegram connected, so the bot can’t answer them. Answers here stay internal notes.</p>
      {/* Their work email (and phone when the API has one), for a staff asker only. */}
      {ticket.askerUserId && ticket.staffEmail && <p className="mt-1 flex flex-wrap gap-x-4 gap-y-1">
        {ticket.staffEmail && <a href={`mailto:${ticket.staffEmail}`} className="break-all font-medium underline underline-offset-4">{ticket.staffEmail}</a>}</p>}</Alert>}
    <Alert tone="warning" title="Check who it is first">
      <p>Never reset a password, unlock an account or reset two-step verification from a ticket alone. Call the number on their record, or check in person, first.</p>
    </Alert>
    <div className="grid gap-6 xl:grid-cols-[minmax(0,1fr)_20rem]">
      <Card>
        <CardHeader title="Conversation" description={ticket.source === 'KEYWORD' ? 'Their group message that looked like a problem for IT, and what IT adds. A message that looked like a password or a sign-up link is never stored.' : 'Only messages to the bot are kept. A message that looked like a password or a sign-up link is never stored.'} />
        <CardBody className="space-y-4">
          <ol className="space-y-3">
            {data.messages.map(message => <li key={message.id} className={`rounded-md border p-3 text-sm ${message.author === 'NOTE' ? 'border-dashed bg-muted/40' : message.author === 'IT' ? 'border-info/40' : 'border-border'}`}>
              <p className="flex flex-wrap items-center gap-2 text-xs text-muted-foreground"><span className="font-medium text-foreground">{author(message)}</span><LocalTime iso={message.createdAt} format="datetime" />
                {message.delivery === 'WAITING' && <Badge label="Waiting for them to open a private chat" tone="warning" />}{message.delivery === 'FAILED' && <Badge label="Not sent" tone="danger" />}</p>
              {message.hidden ? <p className="mt-1 flex items-center gap-1 text-muted-foreground"><ShieldAlert aria-hidden="true" className="size-4" />
                {message.hidden === 'PASSWORD' ? 'Hidden: it looked like a password or a sign-up link, so it was never stored. Have the password changed, or ask an administrator to cancel the link.' : 'Hidden: it may hold a code.'}</p>
                : message.text && <p className="mt-1 whitespace-pre-line">{message.text}</p>}
              {message.files.length > 0 && <div className="mt-2 flex flex-wrap gap-2">{message.files.map(file => file.contentType === 'image/jpeg'
                ? <PhotoButton key={file.id} photos={photos} src={`/api/backend/it/help/${ticket.id}/files/${file.id}`} label="Open screenshot" className="size-20 overflow-hidden border border-border">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img src={`/api/backend/it/help/${ticket.id}/files/${file.id}`} alt="Screenshot" loading="lazy" className="size-full object-cover" /></PhotoButton>
                : <ViewDocumentButton key={file.id} documents={[{ url: `/api/backend/it/help/${ticket.id}/files/${file.id}`, title: file.fileName ?? 'PDF' }]} label={`Open ${file.fileName ?? 'PDF'}`} variant="outline">
                  <FileText aria-hidden="true" className="size-4" />{file.fileName ?? 'PDF'}</ViewDocumentButton>)}</div>}
            </li>)}
          </ol>
          {data.canWrite && quiet && <div className="space-y-3 border-t border-border pt-4">
            <Textarea id={boxId} label="Note" rows={4} maxLength={2000} value={text} onChange={event => setText(event.currentTarget.value)}
              hint={ticket.source === 'MANUAL' ? 'Added by IT: nobody is messaged, so answers are notes. Never write passwords or codes.' : ticket.source === 'CODRIVER' ? 'From Co-driver for staff, without Telegram: call them or see them in person; answers are notes. Never write passwords or codes.' : ticket.source === 'KEYWORD' ? 'From a group message: nobody was told in the group, so answer them directly; answers are notes. Never write passwords or codes.' : cutOff ? 'Their Telegram was disconnected, so nobody is messaged: call them or see them in person. Answers are notes. Never write passwords or codes.' : 'You forwarded it, so you’re already talking to them: answers are notes. Never write passwords or codes.'} />
            <Checkbox label="I answered them directly" description="Counts as IT’s first answer." checked={direct} onChange={event => setDirect(event.currentTarget.checked)} />
            <Notice message={inBox ? error : ''} error />
            <div className="flex flex-wrap gap-2">
              <Button disabled={!text.trim() || !!pending} onClick={() => void act('reply', { text, mode: 'NOTE', direct }, 'Note saved', { clear: true })}>Save note</Button>
              {ticket.status === 'WAITING_IT' && <Button variant="outline" disabled={!!pending} onClick={() => setWaiting(true)}>Wait for them</Button>}
            </div>
          </div>}
          {data.canWrite && !quiet && <div className="space-y-3 border-t border-border pt-4">
            {offered && open && <Alert tone="info" role="status" title="Co-driver drafted a reply">
              <p>The Answer box already has your words. Add the draft below them, or replace them?</p>
              <div className="mt-2 flex flex-wrap gap-2"><Button id={offerId} variant="outline" className="max-sm:min-h-10" onClick={() => takeDraft('below')}>Add below</Button><Button variant="outline" className="max-sm:min-h-10" onClick={() => takeDraft('replace')}>Replace</Button>
                <Button variant="ghost" className="max-sm:min-h-10" onClick={() => takeDraft('keep')}>Keep mine</Button></div>
            </Alert>}
            {drafted && open && <p className="flex flex-wrap items-center gap-1.5 text-xs text-muted-foreground" id={`${boxId}-draft`}>
              <span className="font-semibold text-foreground">Draft from the Co-driver</span> · {REPLY_LANGUAGE[draft.language]}{draft.chosen ? '' : ', the language of their last message'}{draft.group ? ' · group: asked to stay general' : ''} · not sent</p>}
            <Textarea id={boxId} aria-describedby={drafted && open ? `${boxId}-draft ${boxId}-hint` : `${boxId}-hint`} label={open ? 'Answer' : 'Internal note'} rows={4} maxLength={2000} value={text} onChange={event => setText(event.currentTarget.value)}
              hint={ticket.chatKind === 'TEAM' ? 'Team groups see only the number: your answer goes to them privately. Never send passwords or codes.' : 'Sent in the chat, signed IT. Never send passwords or codes.'} />
            <Notice message={inBox ? error : ''} error />
            <div className="flex flex-wrap gap-2">
              {open && <><Button disabled={!text.trim() || !!pending || !!rewriting} onClick={() => void act('reply', { text, mode: 'SEND' }, 'Sent', { clear: true })}>Send</Button>
                <Button variant="outline" disabled={!text.trim() || !!pending || !!rewriting} onClick={() => void act('reply', { text, mode: 'WAIT' }, 'Sent; waiting for them', { clear: true })}>Send and wait for them</Button></>}
              <Button variant="ghost" disabled={!text.trim() || !!pending || !!rewriting} onClick={() => void act('reply', { text, mode: 'NOTE' }, 'Note saved', { clear: true })}>Internal note</Button>
            </div>
            <p role="status" className="sr-only">{announce}</p>
            {drafted && open && <div className="flex flex-wrap items-center gap-2 border-t border-dashed border-border pt-3">
              {(Object.keys(REPLY_LANGUAGE) as ReplyLanguage[]).filter(language => language !== draft.language).map(language => <Button key={language} variant="ghost" className="max-sm:min-h-10" disabled={!!rewriting || !!pending} onClick={() => void rewrite(language)}>
                {rewriting === language ? 'Rewriting…' : `Rewrite in ${REPLY_LANGUAGE[language]}`}</Button>)}
              <Button variant="ghost" className="max-sm:min-h-10" disabled={!!rewriting} onClick={() => { setText(''); setDraft(null); setAnnounce('Draft discarded.'); toBox(); }}>Discard draft</Button>
              <p className="w-full text-xs text-muted-foreground">Co-driver is asked to say only what your own messages and notes show you did{draft.group ? ', and in a group to name no account details they didn’t write' : ''}. Check that before you send; each rewrite is one more question.</p>
            </div>}
          </div>}
        </CardBody>
      </Card>
      <div className="space-y-6">
        <Card>
          <CardHeader title="Who asked" />
          <CardBody>
            <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-2 text-sm">
              <dt className="text-muted-foreground">Name</dt><dd>{who}{POSITION(ticket.memberPosition, ticket.memberSupportType) ? ` · ${POSITION(ticket.memberPosition, ticket.memberSupportType)}` : ticket.staffName ? ' · Staff' : ''}{ticket.askerMemberId && data.canOpenMember && <> · <Link className="underline underline-offset-4" href={`/dispatch/dispatchers/${ticket.askerMemberId}`}>Their page</Link></>}</dd>
              <dt className="text-muted-foreground">Telegram</dt><dd>{ticket.askerUsername ? `@${ticket.askerUsername}` : 'No username'}</dd>
              {ticket.askerName && (ticket.memberName || ticket.staffName) && ticket.askerName !== (ticket.staffName ?? ticket.memberName) && <><dt className="text-muted-foreground">Name in Telegram</dt><dd>{ticket.askerName}</dd></>}
              <dt className="text-muted-foreground">Matched</dt><dd>{ticket.hiddenAccount && ticket.matchedBy === 'NONE' ? 'Hidden account · Telegram name only · not matched' : ticket.matchedBy === 'USERNAME' ? 'Username match only: someone could have taken this username' : MATCH[ticket.matchedBy] ?? 'Not matched'}
                {ticket.matchedBy === 'CONFIRMED' && ticket.confirmedByName && <> ({ticket.confirmedByName}{ticket.confirmedAt && <>, <LocalTime iso={ticket.confirmedAt} format="date" /></>})</>}</dd>
              {ticket.forwardedByName && <><dt className="text-muted-foreground">Forwarded by</dt><dd>{ticket.forwardedByName}{ticket.forwardedByRole ? ` · ${ROLE[ticket.forwardedByRole] ?? 'Staff'}` : ''}</dd></>}
              {ticket.flaggedByName && <><dt className="text-muted-foreground">Flagged by</dt><dd>{ticket.flaggedByName}</dd></>}
              {ticket.source === 'MANUAL' && <><dt className="text-muted-foreground">How they asked</dt><dd>{ASKED_HOW[ticket.askedHow ?? ''] ?? 'Another way'}</dd></>}
              {ticket.language && <><dt className="text-muted-foreground">Written in</dt><dd>{LANGUAGE[ticket.language] ?? ticket.language}</dd></>}
              {ticket.chatKind === 'TEAM' && <><dt className="text-muted-foreground">Private chat</dt><dd>{ticket.privateChat ? 'Open' : 'Not opened yet'}</dd></>}
              {ticket.mentioned && <><dt className="text-muted-foreground">From</dt><dd>A mention of IT</dd></>}
              {ticket.sortedBy && <><dt className="text-muted-foreground">Sorted by</dt><dd>{ticket.sortedBy === 'CLAUDE' ? 'Claude' : 'Rules'}</dd></>}
              {ticket.linkedKind && ticket.linkedId && <><dt className="text-muted-foreground">IT task</dt><dd><Link className="underline underline-offset-4" href={LINK_HREF[ticket.linkedKind]?.(ticket.linkedId) ?? '/it/tasks'} scroll={taskScroll(LINK_HREF[ticket.linkedKind]?.(ticket.linkedId) ?? '')}>Open the linked task</Link></dd></>}
            </dl>
            {data.canWrite && <div className="mt-4 space-y-2 border-t border-border pt-4">
              {ticket.canRemember && !ticket.remembered && ticket.matchedBy === 'USERNAME' && <Checkbox label="Remember this Telegram account for them" checked={remember} onChange={event => setRemember(event.currentTarget.checked)} />}
              <div className="flex flex-wrap gap-2">
                {ticket.matchedBy === 'USERNAME' && <Button variant="outline" disabled={!!pending} onClick={() => void act('person', { confirm: true, remember }, 'Confirmed', { gone: true })}><Check aria-hidden="true" className="size-4" />This is them</Button>}
                <Button variant="outline" disabled={!!pending} onClick={() => { setPicked(null); setRememberPicked(false); setError(''); setPicking(true); }}>{ticket.matchedBy === 'CONFIRMED' ? 'Change' : 'Pick someone else'}</Button>
              </div>
              <Notice message={errorAt === 'person' && !picking ? error : ''} error />
              <p className="text-[13px] text-muted-foreground">Confirming never replaces checking who it is before a password reset, unlock or two-step reset.</p>
            </div>}
          </CardBody>
        </Card>
        {data.canWrite && !open && reopenable && <Card><CardBody className="space-y-2">
          <Button variant="outline" className="w-full" disabled={!!pending} onClick={() => void act('move', { to: 'TODO' }, 'Opened again', { gone: true })}>Open again</Button>
          <Notice message={errorAt !== 'reply' && errorAt !== 'person' ? error : ''} error />
          <p className="text-[13px] text-muted-foreground">When they call back about it. Nobody is messaged.</p></CardBody></Card>}
        {data.canWrite && open && <Card>
          <CardHeader title="Sort and close" />
          <CardBody className="space-y-4">
            <Select id={`help-kind-${ticket.id}`} label="What it’s about" width="full" value={ticket.kind ?? ''} placeholder="Not chosen" options={Object.entries(KIND).map(([value, label]) => ({ value, label }))}
              onChange={event => { const kind = event.currentTarget.value; if (kind) void act('kind', { kind }, 'Saved'); }} disabled={!!pending} />
            <Button variant="outline" className="w-full" disabled={!!pending} onClick={() => void act('urgent', { urgent: !ticket.urgent }, ticket.urgent ? 'Marked not urgent' : 'Marked urgent')}>
              {ticket.urgent ? 'Mark not urgent' : 'Mark urgent'}</Button>
            {ticket.status === 'WAITING_IT' && <Button variant="outline" className="w-full" disabled={!!pending} onClick={() => void act('move', { to: ticket.startedAt ? 'TODO' : 'IN_PROGRESS' }, ticket.startedAt ? 'Back to To do' : 'Marked in progress')}>
              {ticket.startedAt ? 'Back to To do' : 'Mark in progress'}</Button>}
            {ticket.status === 'WAITING_THEM' && <Button variant="outline" className="w-full" disabled={!!pending} onClick={() => void act('move', { to: 'TODO' }, 'Back with IT', { gone: true })}>Back to IT</Button>}
            <Notice message={errorAt !== 'reply' && errorAt !== 'person' ? error : ''} error />
            <Button variant="outline" className="w-full" disabled={!!pending} onClick={() => setClosing(true)}>Close request</Button>
            <p className="text-[13px] text-muted-foreground">New seats and accounts start with the person’s manager, not a ticket.</p>
          </CardBody>
        </Card>}
      </div>
    </div>
    <CloseDialog open={closing} onClose={() => setClosing(false)} number={ticket.number} quiet={quiet}
      onDone={async (how, tell) => { await send(`it/help/${ticket.id}/close`, 'POST', { version: ticket.version, how, tell }); toast({ title: `${ticket.number} closed` }); router.refresh(); focusAfterReload(''); }} />
    <WaitDialog open={waiting} onClose={() => setWaiting(false)} number={ticket.number} quiet={quiet}
      onDone={async words => { await send(`it/help/${ticket.id}/reply`, 'POST', { version: ticket.version, text: words, mode: 'WAIT' }); toast({ title: 'Waiting for them' }); router.refresh(); focusAfterReload(''); }} />
    <Dialog open={picking} onClose={() => setPicking(false)} busy={pending === 'person'} title="Pick who asked" description={`${ticket.number} · Someone who works here now. Their record is linked to this request.`}
      actions={<Button disabled={!picked || !!pending} onClick={async () => { if (await act('person', { ...(picked?.type === 'MEMBER' ? { memberId: picked.id } : { userId: picked?.id }), remember: rememberPicked }, 'Saved')) setPicking(false); }}>Save</Button>}>
      <div className="space-y-3">
        <PersonPicker id="help-pick-person" value={picked} onChange={setPicked} />
        {ticket.canRemember && <Checkbox label="Remember this Telegram account for them" description="Their next requests match them by their Telegram account." checked={rememberPicked} onChange={event => setRememberPicked(event.currentTarget.checked)} />}
        <Notice message={errorAt === 'person' ? error : ''} error />
      </div>
    </Dialog>
  </div>;
}
