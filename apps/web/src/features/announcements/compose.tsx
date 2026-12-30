'use client';
import { useRouter } from 'next/navigation';
import { useEffect, useMemo, useRef, useState, type ComponentProps } from 'react';
import { CircleAlert, Megaphone, Send } from 'lucide-react';
import { Alert } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Card, CardBody, CardHeader } from '@/components/ui/card';
import { Dialog } from '@/components/ui/dialog';
import { Checkbox, RadioGroup, Select, Textarea } from '@/components/ui/field';
import { PendingHint } from '@/components/ui/pending-hint';
import { Refusal } from '@/components/ui/refusal';
import { announcementOptionsSchema } from '@/lib/api-schemas';
import { errorMessage, mutate, readApi } from '@/lib/client-api';
import { RULES, TelegramPreview, type AnnouncementDetail, type AnnouncementOptions } from './shared';

type Mode = 'all' | 'mc' | 'some';
type Props = { base: string; lead?: boolean; /** Chosen as it opens: Send announcement on a team's page. */ team?: string };

/** The button that opens New announcement in a window over its page (section 100). */
export function WriteAnnouncement({ label = 'New announcement', variant, className, ...form }: Props & Pick<ComponentProps<typeof Button>, 'variant' | 'className'> & { label?: string }) {
  const [open, setOpen] = useState(false);
  return <><Button type="button" variant={variant} className={className} onClick={() => setOpen(true)}><Megaphone aria-hidden="true" className="size-4" />{label}</Button>
    {open && <AnnouncementWindow {...form} onClose={() => setOpen(false)} />}</>;
}

/**
 * New announcement (FormWindowAnnouncementScreen, FormWindowAnnouncementPhoneScreen; section 37). Managers choose every team
 * with a group, one MC's teams or some teams; a team lead writes to the teams they lead. The teams are read as it opens. The
 * preview shows what each group gets; sending goes at once and opens the sent announcement.
 */
function AnnouncementWindow({ base, lead = false, team, onClose }: Props & { onClose: () => void }) {
  const router = useRouter();
  const [options, setOptions] = useState<AnnouncementOptions | null>(null), [unread, setUnread] = useState(''), [attempt, setAttempt] = useState(0);
  useEffect(() => {
    let current = true;
    readApi('announcements/options').then(found => announcementOptionsSchema.parse(found) as unknown as AnnouncementOptions).then(found => { if (current) setOptions(found); }, failure => { if (current) setUnread(errorMessage(failure, 'The teams couldn’t be loaded.')); });
    return () => { current = false; };
  }, [attempt]);
  const linked = useMemo(() => options?.teams.filter(item => item.linked) ?? [], [options]);
  const mcs = useMemo(() => [...new Map(linked.map(item => [item.mcId, item.mc])).entries()].map(([value, label]) => ({ value, label })), [linked]);
  const [mode, setMode] = useState<Mode>('some'), [mc, setMc] = useState<string | null>(null), [ticked, setTicked] = useState<string[] | null>(null);
  const [text, setText] = useState(''), [busy, setBusy] = useState(false), [error, setError] = useState(''), [wrong, setWrong] = useState<{ teams?: string; text?: string }>({});
  const teamsBox = useRef<HTMLDivElement>(null), message = useRef<HTMLTextAreaElement>(null);
  const onlyTeam = lead && linked.length === 1 ? linked[0] : null, mcId = mc ?? mcs[0]?.value ?? '';
  const picked = ticked ?? (onlyTeam ? [onlyTeam.id] : linked.filter(item => item.id === team).map(item => item.id));
  const chosenTeams = linked.filter(item => mode === 'all' || (mode === 'mc' ? item.mcId === mcId : picked.includes(item.id)));
  const trimmed = text.trim(), max = options?.maxLength ?? 0, tooLong = trimmed.length > max, most = max.toLocaleString('en-US');
  const ready = !!options?.available && linked.length > 0;

  async function send(event: React.FormEvent) {
    event.preventDefault();
    if (busy) return;
    setError('');
    const problems = { teams: chosenTeams.length ? undefined : 'Choose at least one team.', text: trimmed ? undefined : 'Write the announcement.' };
    setWrong(problems);
    if (problems.teams) return teamsBox.current?.querySelector<HTMLElement>('input[type=checkbox]:not([disabled])')?.focus();
    if (problems.text || tooLong) return message.current?.focus();
    setBusy(true);
    try {
      const sent = await mutate<AnnouncementDetail>('announcements', 'POST', { teamIds: chosenTeams.map(item => item.id), text: trimmed });
      onClose(); router.push(`${base}/${sent.id}`); router.refresh();
    } catch (failure) { setError(errorMessage(failure, 'The announcement wasn’t sent. Try again.')); setBusy(false); }
  }
  const unlinked = options?.teams.filter(item => !item.linked) ?? [];
  const groups = chosenTeams.length === 1 ? '1 group' : `${chosenTeams.length} groups`;
  const description = onlyTeam ? `To ${onlyTeam.name}’s Telegram group.` : 'Sent at once to each chosen team’s Telegram group by the workspace bot.';

  return <Dialog open size="wide" focusTitle title="New announcement" description={!options || ready ? description : undefined} onClose={onClose} busy={busy} closeLabel={options && !ready ? 'Close' : undefined}
    actions={ready ? <Button type="submit" form="new-announcement" disabled={busy}><Send aria-hidden="true" className="size-4" />{busy ? 'Sending…' : `Send to ${onlyTeam ? onlyTeam.name : groups}`}</Button> : undefined}>
    {!options ? unread ? <div className="space-y-4"><Alert tone="danger" role="alert" title="The teams couldn’t be loaded"><p>{unread}</p></Alert><Button type="button" variant="outline" onClick={event => { event.currentTarget.closest('dialog')?.querySelector('h2')?.focus(); setUnread(''); setAttempt(attempt + 1); }}>Try again</Button></div>
      : <p role="status" className="text-sm text-muted-foreground">Loading teams…</p>
    : !options.available ? <Alert tone="warning" role="status" title="Telegram isn’t set up for this workspace"><p>Announcements can be sent once the bot is set up on the server.</p></Alert>
    : !linked.length ? <Alert tone="info" role="status" title={lead ? 'Your team has no Telegram group yet' : 'No team has a Telegram group yet'}>
        <p>{lead ? 'Ask a dispatch manager to have an administrator link your team’s group.' : 'An administrator links teams’ groups on Admin › Telegram.'}</p></Alert>
    : <form id="new-announcement" noValidate onSubmit={send} className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_340px]">
      <div className="min-w-0 space-y-6">
        {!onlyTeam && <Card><CardHeader title="To" /><CardBody className="grid gap-4"><div ref={teamsBox} className="contents" onChange={() => setWrong(now => ({ ...now, teams: undefined }))}>
          {!lead && <RadioGroup name="which" label="Which teams" value={mode} onChange={value => setMode(value as Mode)} options={[
            { value: 'all', label: `Every team with a group (${linked.length})` }, { value: 'mc', label: 'The teams of one MC' }, { value: 'some', label: 'Choose teams' }]} />}
          {mode === 'mc' && <Select label="MC" width="full" value={mcId} onChange={event => setMc(event.target.value)} options={mcs} />}
          {mode === 'some' && <fieldset className="grid gap-2" aria-describedby={wrong.teams ? 'announcement-teams-error' : undefined}><legend className="sr-only">Teams</legend>
            {options.teams.map(item => <Checkbox key={item.id} label={item.name} disabled={!item.linked} checked={picked.includes(item.id)}
              description={item.linked ? item.mc : `${item.mc} · No Telegram group linked`}
              onChange={event => setTicked(event.target.checked ? [...picked, item.id] : picked.filter(id => id !== item.id))} />)}
            {wrong.teams && <p id="announcement-teams-error" className="flex items-start gap-1.5 text-xs leading-5 text-danger"><CircleAlert aria-hidden="true" className="mt-0.5 size-3.5 shrink-0" />{wrong.teams}</p>}</fieldset>}
          <p className="text-[13px] text-muted-foreground">
            {mode === 'mc' ? `Goes to ${chosenTeams.map(item => item.name).join(' and ') || 'no team'} (${groups}).` : `${chosenTeams.length === 1 ? '1 team' : `${chosenTeams.length} teams`} chosen.`}
            {unlinked.length > 0 && ` ${unlinked.length === 1 ? `${unlinked[0].name} has` : `${unlinked.length} teams have`} no group yet; an administrator links one on Admin › Telegram.`}</p>
        </div></CardBody></Card>}
        <Card><CardHeader title="Message" /><CardBody className="grid gap-3">
          <Textarea ref={message} label="Write the announcement" rows={6} value={text} onChange={event => { setText(event.target.value); setWrong(now => ({ ...now, text: undefined })); }} hint={`Plain text. Up to ${most} characters.`}
            error={tooLong ? `That’s ${trimmed.length.toLocaleString('en-US')} characters; shorten it to ${most}.` : wrong.text} />
          <div className="flex justify-between gap-3 text-[13px] text-muted-foreground"><span>Sent as you, with your name and role.</span><span aria-live="polite">{trimmed.length.toLocaleString('en-US')} of {most}</span></div>
          <Alert tone="info" title="What an announcement may say"><p>{RULES}</p></Alert>
        </CardBody></Card>
        <Refusal message={error} /><PendingHint pending={busy} />
      </div>
      <div className="grid min-w-0 gap-2 lg:sticky lg:top-0 lg:self-start"><p className="text-[13px] text-muted-foreground">What each group gets</p>
        {/* The API sends the header the groups will see (name and role), so the preview matches it exactly. */}
        <TelegramPreview chat={chosenTeams[0]?.groupTitle ?? chosenTeams[0]?.name ?? linked[0].groupTitle ?? 'Team group'} from={options.from} text={trimmed} />
        {!lead && <p className="text-[13px] text-muted-foreground">No button: there’s nothing to open. Most of the team has no workspace sign-in.</p>}</div>
    </form>}
  </Dialog>;
}
