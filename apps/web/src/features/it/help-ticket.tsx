'use client';
import { useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { ArrowLeft, FileText, ShieldAlert } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Card, CardBody, CardHeader } from '@/components/ui/card';
import { Alert, Notice } from '@/components/ui/alert';
import { Select, Textarea } from '@/components/ui/field';
import { Badge } from '@/components/ui/status-badge';
import { LocalTime } from '@/components/ui/local-time';
import { useToast } from '@/components/ui/toast';
import { mutate } from '@/lib/client-api';
import type { HelpTicket } from '@/lib/api-schemas';
import { PhotoButton } from '@/features/documents/photo-modal';
import { ViewDocumentButton } from '@/features/documents/document-modal';

const KIND: Record<string, string> = { EMAIL: 'Email', RINGCENTRAL: 'RingCentral', LOAD_BOARD: 'Load board', DEVICE: 'Computer or phone', SIGN_IN: 'Sign-in or password', OTHER: 'Something else' };
const STATUS: Record<string, { label: string; tone: 'warning' | 'info' | 'success' | 'neutral' }> = { WAITING_IT: { label: 'Waiting for IT', tone: 'warning' },
  WAITING_THEM: { label: 'Waiting for them', tone: 'info' }, DONE: { label: 'Done', tone: 'success' }, CLOSED: { label: 'Closed', tone: 'neutral' } };
const CLOSED_HOW: Record<string, string> = { FIXED: 'Fixed', AUTO: 'Closed by itself: no answer for 3 business days', NOT_IT: 'Not IT’s', NOTHING: 'Nothing for IT', MANAGER: 'Told to ask their manager' };
const MATCH: Record<string, string> = { STAFF: 'Staff, connected Telegram', LINKED: 'Linked by IT', USERNAME: 'Username match only (not sure)', NONE: 'Not matched' };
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
  const [text, setText] = useState(''), [pending, setPending] = useState(''), [error, setError] = useState('');
  const open = ticket.status === 'WAITING_IT' || ticket.status === 'WAITING_THEM';
  const where = ticket.chatKind === 'PRIVATE' ? 'Private chat with the bot' : ticket.chatKind === 'TEAM' ? `${ticket.teamName ?? ticket.groupTitle ?? 'Team'} group` : ticket.groupTitle ?? 'Department group';
  const who = ticket.staffName ?? ticket.memberName ?? ticket.askerName ?? (ticket.askerUsername ? `@${ticket.askerUsername}` : 'Someone in Telegram');
  async function act(path: string, body: Record<string, unknown>, done: string, clear = false) {
    setPending(path); setError('');
    try {
      const result = await mutate<{ delivered?: string }>(`it/help/${ticket.id}/${path}`, 'POST', { version: ticket.version, ...body });
      toast({ title: done, description: result?.delivered === 'WAITING' ? 'It waits until they open a private chat with the bot; the group sees only the number.' : undefined });
      if (clear) setText('');
      router.refresh();
    } catch (failure) { setError(failure instanceof Error ? failure.message : 'Request failed'); }
    finally { setPending(''); }
  }
  const photos = data.messages.flatMap(message => message.files.filter(file => file.contentType === 'image/jpeg').map(file => ({ src: `/api/backend/it/help/${ticket.id}/files/${file.id}`, title: 'Screenshot', alt: 'Screenshot sent with the help request' })));
  const author = (message: HelpTicket['messages'][number]) => message.author === 'ASKER' ? who : message.author === 'OTHER' ? 'Someone else in the chat'
    : message.author === 'IT' ? `IT${message.byName ? ` (${message.byName})` : ''}` : message.author === 'NOTE' ? `Internal note${message.byName ? ` by ${message.byName}` : ''}` : 'The bot';
  return <div className="space-y-6">
    <div className="space-y-3">
      <Link href="/it/tasks?view=help" className="inline-flex items-center gap-1 text-sm text-muted-foreground hover:underline"><ArrowLeft aria-hidden="true" className="size-4" />IT tasks</Link>
      <div className="flex flex-wrap items-center gap-2">
        <h1 className="text-xl font-semibold">{ticket.number}</h1>
        <Badge label={STATUS[ticket.status]?.label ?? 'Recorded'} tone={STATUS[ticket.status]?.tone ?? 'neutral'} />
        {ticket.urgent && <Badge label="Urgent" tone="danger" />}
        {ticket.kind ? <Badge label={KIND[ticket.kind] ?? 'Something else'} tone="info" /> : ticket.suggestedKind && <Badge label={`Looks like: ${KIND[ticket.suggestedKind] ?? 'Something else'}`} tone="neutral" />}
      </div>
      <p className="text-sm text-muted-foreground">From {who} · {where} · <LocalTime iso={ticket.createdAt} format="datetime" />
        {open && ticket.dueAt && <> · Answer by <LocalTime iso={ticket.dueAt} format="datetime" /></>}
        {!open && ticket.closedHow && <> · {CLOSED_HOW[ticket.closedHow] ?? 'Closed'}{ticket.closedByName ? ` by ${ticket.closedByName}` : ''}</>}</p>
    </div>
    <Alert tone="warning" title="Check who it is first">
      <p>Never reset a password, unlock an account or reset two-step verification from a ticket alone. Call the number on their record, or check in person, first.</p>
    </Alert>
    <div className="grid gap-6 xl:grid-cols-[minmax(0,1fr)_20rem]">
      <Card>
        <CardHeader title="Conversation" description="Only messages to the bot are kept. A message that looked like a password is never stored." />
        <CardBody className="space-y-4">
          <ol className="space-y-3">
            {data.messages.map(message => <li key={message.id} className={`rounded-md border p-3 text-sm ${message.author === 'NOTE' ? 'border-dashed bg-muted/40' : message.author === 'IT' ? 'border-info/40' : 'border-border'}`}>
              <p className="flex flex-wrap items-center gap-2 text-xs text-muted-foreground"><span className="font-medium text-foreground">{author(message)}</span><LocalTime iso={message.createdAt} format="datetime" />
                {message.delivery === 'WAITING' && <Badge label="Waiting for them to open a private chat" tone="warning" />}{message.delivery === 'FAILED' && <Badge label="Not sent" tone="danger" />}</p>
              {message.hidden ? <p className="mt-1 flex items-center gap-1 text-muted-foreground"><ShieldAlert aria-hidden="true" className="size-4" />
                {message.hidden === 'PASSWORD' ? 'Hidden: it looked like a password, so it was never stored. Have that password changed.' : 'Hidden: it may hold a code.'}</p>
                : message.text && <p className="mt-1 whitespace-pre-line">{message.text}</p>}
              {message.files.length > 0 && <div className="mt-2 flex flex-wrap gap-2">{message.files.map(file => file.contentType === 'image/jpeg'
                ? <PhotoButton key={file.id} photos={photos} src={`/api/backend/it/help/${ticket.id}/files/${file.id}`} label="Open screenshot" className="size-20 overflow-hidden border border-border">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img src={`/api/backend/it/help/${ticket.id}/files/${file.id}`} alt="Screenshot" loading="lazy" className="size-full object-cover" /></PhotoButton>
                : <ViewDocumentButton key={file.id} documents={[{ url: `/api/backend/it/help/${ticket.id}/files/${file.id}`, title: file.fileName ?? 'PDF' }]} label={`Open ${file.fileName ?? 'PDF'}`} variant="outline">
                  <FileText aria-hidden="true" className="size-4" />{file.fileName ?? 'PDF'}</ViewDocumentButton>)}</div>}
            </li>)}
          </ol>
          {data.canWrite && <div className="space-y-3 border-t border-border pt-4">
            <Textarea id="help-reply" label={open ? 'Answer' : 'Internal note'} rows={4} maxLength={2000} value={text} onChange={event => setText(event.currentTarget.value)}
              hint={ticket.chatKind === 'TEAM' ? 'Team groups see only the number: your answer goes to them privately. Never send passwords or codes.' : 'Sent in the chat, signed IT. Never send passwords or codes.'} />
            <Notice message={error} error />
            <div className="flex flex-wrap gap-2">
              {open && <><Button disabled={!text.trim() || !!pending} onClick={() => void act('reply', { text, mode: 'SEND' }, 'Sent', true)}>Send</Button>
                <Button variant="outline" disabled={!text.trim() || !!pending} onClick={() => void act('reply', { text, mode: 'WAIT' }, 'Sent; waiting for them', true)}>Send and wait for them</Button></>}
              <Button variant="ghost" disabled={!text.trim() || !!pending} onClick={() => void act('reply', { text, mode: 'NOTE' }, 'Note saved', true)}>Internal note</Button>
            </div>
          </div>}
        </CardBody>
      </Card>
      <div className="space-y-6">
        <Card>
          <CardHeader title="Who asked" />
          <CardBody>
            <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-2 text-sm">
              <dt className="text-muted-foreground">Name</dt><dd>{who}{ticket.askerMemberId && data.canOpenMember && <> · <Link className="underline underline-offset-4" href={`/dispatch/dispatchers/${ticket.askerMemberId}`}>Their page</Link></>}</dd>
              <dt className="text-muted-foreground">Telegram</dt><dd>{ticket.askerUsername ? `@${ticket.askerUsername}` : 'No username'}</dd>
              <dt className="text-muted-foreground">Matched</dt><dd>{MATCH[ticket.matchedBy] ?? 'Not matched'}</dd>
              {ticket.language && <><dt className="text-muted-foreground">Written in</dt><dd>{LANGUAGE[ticket.language] ?? ticket.language}</dd></>}
              {ticket.chatKind === 'TEAM' && <><dt className="text-muted-foreground">Private chat</dt><dd>{ticket.privateChat ? 'Open' : 'Not opened yet'}</dd></>}
              {ticket.mentioned && <><dt className="text-muted-foreground">From</dt><dd>A mention of IT</dd></>}
              {ticket.sortedBy && <><dt className="text-muted-foreground">Sorted by</dt><dd>{ticket.sortedBy === 'CLAUDE' ? 'Claude' : 'Rules'}</dd></>}
              {ticket.linkedKind && ticket.linkedId && <><dt className="text-muted-foreground">IT task</dt><dd><Link className="underline underline-offset-4" href={LINK_HREF[ticket.linkedKind]?.(ticket.linkedId) ?? '/it/tasks'}>Open the linked task</Link></dd></>}
            </dl>
          </CardBody>
        </Card>
        {data.canWrite && open && <Card>
          <CardHeader title="Sort and close" />
          <CardBody className="space-y-4">
            <Select id="help-kind" label="What it’s about" width="full" value={ticket.kind ?? ''} placeholder="Not chosen" options={Object.entries(KIND).map(([value, label]) => ({ value, label }))}
              onChange={event => { const kind = event.currentTarget.value; if (kind) void act('kind', { kind }, 'Saved'); }} disabled={!!pending} />
            <Button variant="outline" className="w-full" disabled={!!pending} onClick={() => void act('urgent', { urgent: !ticket.urgent }, ticket.urgent ? 'Marked not urgent' : 'Marked urgent')}>
              {ticket.urgent ? 'Mark not urgent' : 'Mark urgent'}</Button>
            <div className="grid gap-2">
              <Button disabled={!!pending} onClick={() => void act('close', { how: 'FIXED' }, 'Marked done')}>Mark done</Button>
              <Button variant="outline" disabled={!!pending} onClick={() => void act('close', { how: 'MANAGER' }, 'Closed: ask your manager')}>Tell them to ask their manager</Button>
              <Button variant="ghost" disabled={!!pending} onClick={() => void act('close', { how: 'NOT_IT' }, 'Closed as not IT’s')}>Close as not IT’s</Button>
              <Button variant="ghost" disabled={!!pending} onClick={() => void act('close', { how: 'NOTHING' }, 'Closed as nothing for IT')}>Close as nothing for IT</Button>
            </div>
            <p className="text-[13px] text-muted-foreground">New seats and accounts start with the person’s manager, not a ticket.</p>
          </CardBody>
        </Card>}
      </div>
    </div>
  </div>;
}
