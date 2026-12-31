'use client';
import { useEffect, useState } from 'react';
import { Send } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Card, CardBody, CardHeader } from '@/components/ui/card';
import { Alert, Notice } from '@/components/ui/alert';
import { Badge } from '@/components/ui/status-badge';
import { PendingHint } from '@/components/ui/pending-hint';
import { useToast } from '@/components/ui/toast';
import { errorMessage, mutate } from '@/lib/client-api';
import type { StaffAlert } from '@/lib/api-schemas';
export interface StaffTelegram { available: boolean; connected: boolean; username: string | null; alerts: StaffAlert[] }
const alertText: Record<StaffAlert, string> = { REVIEW_WAITING: 'an application assigned to you is waiting for review', IT_SETUP_WAITING: 'a new IT setup checklist is waiting',
  IT_REMOVAL_WAITING: 'a dispatcher has left and their accounts are waiting to be removed', IT_LEAVE: 'someone goes on leave or comes back and their accounts are to be suspended or restored',
  IT_ACCOUNT_WAITING: 'a company account is waiting to be closed, or a move’s new accounts to be set up', IT_SIGN_IN_WAITING: 'a team lead sign-in is waiting and IT’s Telegram group isn’t linked',
  IT_REMOVAL_OVERDUE: 'removals are still open after their day (each business morning)', IT_HELP_WAITING: 'someone asks IT for help in Telegram, or answers IT', IT_HELP_URGENT: 'someone tells IT something is broken: at once in IT’s hours, otherwise at 8 AM', IT_HELP_POSSIBLE: 'a group message looks like a problem for IT (counted, a few minutes apart)', IT_HELP_PASSWORD: 'a group message looked like a password (the group only)', EMERGENCY_SIGN_IN: 'the emergency administrator account signs in', ADMIN_CHANGED: 'an administrator account is added or changed', IT_OVERDUE_TO_GM: 'removals are more than a day overdue (each business morning), as cover while IT is away',
  LB_SEAT_WAITING: 'a load board seat is waiting to be added, moved or ended', LB_SEAT_ASKED: 'a team lead asks for a load board seat', CLAIM_REPORT: 'a claim report comes in from Telegram', INSURANCE_EXPIRING: 'a COI or insurance policy is 30 or 7 days from expiring, or expires', CLAIM_DUE: 'a claim’s response date comes near, or a claim’s footage still isn’t saved', ACCIDENT_REPORTED: 'a claim or a driver’s report is an accident', INCIDENT_ASKED: 'the claims team asks you to record an accident for a driver', SAFETY_REMINDER: 'your drivers’ documents or yearly reviews come due',
  SAFETY_WEEKLY: 'it’s Monday, with the week’s Safety summary',
  LOAD_RECOVERY: 'there is a new load recovery, or its load is delivered or not (usually only while the Load recovery group can’t get the message)' };
type Pending = 'link' | 'check' | 'disconnect' | null;
// The connect link works once, for 30 minutes; after that it is dropped from the page.
const LINK_MS = 30 * 60_000;

/** The staff member's own Telegram connection for workspace alerts, through the company bot. */
export function TelegramAlerts({ initial, role }: { initial: StaffTelegram; role: string }) {
  const toast = useToast();
  const [data, setData] = useState(initial);
  const [link, setLink] = useState<string | null>(null);
  const [pending, setPending] = useState<Pending>(null);
  const [error, setError] = useState('');
  useEffect(() => {
    if (!link) return;
    const timer = window.setTimeout(() => setLink(null), LINK_MS);
    return () => window.clearTimeout(timer);
  }, [link]);
  async function run(kind: Pending, action: () => Promise<StaffTelegram | null>, success: (updated: StaffTelegram | null) => string) {
    if (pending) return;
    setPending(kind); setError('');
    try {
      const updated = await action();
      if (updated) setData(updated);
      // A used (connected) or disconnected link is spent; a new one is needed to connect again.
      if (kind === 'disconnect' || (kind === 'check' && updated?.connected)) setLink(null);
      const title = success(updated); if (title) toast({ title });
    }
    catch (failure) { setError(errorMessage(failure)); }
    finally { setPending(null); }
  }
  const connect = () => void run('link', async () => { setLink((await mutate<{ url: string }>('staff/telegram/connect', 'POST')).url); return null; }, () => 'Your connect link is ready. It works once, for 30 minutes.');
  const safety = data.alerts.includes('SAFETY_REMINDER');
  // The Safety Director and the GM (who also get the Monday summary) are reminded about drivers and units with no Safety Manager;
  // a Safety Manager about their own drivers. Only Safety staff may get reminders by email: a GM gets them by Telegram only.
  const leader = data.alerts.includes('SAFETY_WEEKLY'), byEmail = role !== 'GENERAL_MANAGER';
  const text = (alert: StaffAlert) => alert === 'SAFETY_REMINDER' && leader ? 'documents or yearly reviews come due for drivers and units with no Safety Manager' : alertText[alert];
  // An administrator gets IT's alerts while no IT specialist is on Telegram (2026-12-09, 2026-12-10), so they're told why.
  const itCover = role === 'SYSTEM_ADMIN' && data.alerts.includes('IT_SETUP_WAITING');
  const what = data.alerts.length ? `when ${data.alerts.map(text).join(', or when ')}` : 'about work waiting for you';
  return <Card>
    <CardHeader title="Telegram alerts" description={`A Telegram message ${what}. Alerts link to the workspace and never include personal details${safety ? '; Safety reminders name drivers by first name and last initial only' : ''}.${safety && !data.connected ? (byEmail ? ' Until you connect, Safety reminders come by email.' : ' Safety reminders come only by Telegram, so connect to get them.') : ''}${itCover ? ' IT’s alerts come to you while no IT specialist is on Telegram.' : ''}`}
      actions={<Badge label={data.connected ? 'Connected' : 'Off'} tone={data.connected ? 'success' : 'neutral'} />} />
    <CardBody className="space-y-4">
      {!data.available ? <p className="text-sm text-muted-foreground">Telegram alerts are not switched on for this workspace yet.</p>
        : data.connected ? <div className="flex flex-wrap items-center justify-between gap-3 text-sm">
          <p>Connected{data.username ? ` as @${data.username}` : ''}. Send /stop to the bot to turn alerts off from Telegram. Disconnecting also stops IT’s answers there; your open requests stay with IT.</p>
          <Button type="button" variant="outline" disabled={!!pending} onClick={() => void run('disconnect', () => mutate<StaffTelegram>('staff/telegram/disconnect', 'POST'), () => 'Telegram alerts turned off.')}>{pending === 'disconnect' ? 'Disconnecting…' : 'Disconnect'}</Button>
        </div>
        : <div className="space-y-3 text-sm">
          <ol className="list-decimal space-y-1 pl-5">
            <li>Press <strong>Connect Telegram</strong>, then <strong>Open Telegram</strong>. It opens the company bot.</li>
            <li>Press <strong>Start</strong> in Telegram.</li>
            <li>Come back here and press <strong>Check connection</strong>.</li>
          </ol>
          <div className="flex flex-wrap gap-3">
            {link ? <>
              <Button asChild><a href={link} target="_blank" rel="noopener noreferrer"><Send aria-hidden="true" className="size-4" />Open Telegram</a></Button>
              <Button type="button" variant="ghost" disabled={!!pending} onClick={connect}>{pending === 'link' ? 'Preparing…' : 'Get a new link'}</Button>
            </> : <Button type="button" disabled={!!pending} onClick={connect}>{pending === 'link' ? 'Preparing…' : 'Connect Telegram'}</Button>}
            <Button type="button" variant="outline" disabled={!!pending} onClick={() => void run('check', () => mutate<StaffTelegram>('staff/telegram/check', 'POST'), updated => updated?.connected ? 'Telegram is connected.' : 'Not connected yet. Press Start in Telegram, then check again.')}>{pending === 'check' ? 'Checking…' : 'Check connection'}</Button>
          </div>
          {link && <p className="text-[13px] text-muted-foreground">The link works once, for 30 minutes. If it stopped working, get a new one; the old one then stops.</p>}
        </div>}
      <PendingHint pending={!!pending} /><Notice message={error} error />
    </CardBody>
  </Card>;
}

/** Shown when the API has Telegram alerts but the connection couldn't be read. */
export function TelegramAlertsUnavailable() {
  return <Card>
    <CardHeader title="Telegram alerts" />
    <CardBody><Alert tone="danger"><p>Couldn’t load your Telegram connection. Reload the page.</p></Alert></CardBody>
  </Card>;
}
