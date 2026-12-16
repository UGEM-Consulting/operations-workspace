'use client';
import { useState } from 'react';
import { useRouter } from 'next/navigation';
import Link from 'next/link';
import { Card, CardBody, CardHeader } from '@/components/ui/card';
import { Alert, Notice } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Dialog } from '@/components/ui/dialog';
import { Badge } from '@/components/ui/status-badge';
import { useToast } from '@/components/ui/toast';
import { Checkbox, Input } from '@/components/ui/field';
import { Switch } from '@/components/ui/switch';
import { ApiError, errorMessage, mutate } from '@/lib/client-api';
import type { HelpSettings } from '@/lib/api-schemas';
import { KeywordFields, NOTICE_EN, NOTICE_RU, wordLines, type KeywordState } from './help-keywords';
import { Disclosure } from '@/components/ui/disclosure';
import { UnsavedMark, useSettingsPart } from './save-bar';
import { DangerRow, DangerZone } from './danger-zone';

const PURPOSE: Record<string, string> = { IT: 'IT', SAFETY: 'Safety', DISPATCH_MANAGERS: 'Dispatch managers', ONBOARDING: 'Onboarding and offboarding' };
type Group = HelpSettings['groups'][number];
const groupName = (row: Group) => row.purpose === 'TEAM' ? row.team ?? row.title ?? 'Team' : PURPOSE[row.purpose] ?? row.title ?? 'Group';
const inRange = (value: string, low: number, high: number) => /^\d{1,5}$/.test(value) && +value >= low && +value <= high;

/**
 * Settings › Help requests (sections 69, 74 and 78): how staff ask IT for help on Telegram. Every field here is one record
 * (PATCH settings/help, one version), so the cards below are one part of the page's form; the groups that take /it are a second
 * part, saved one group at a time as before. Saving can post in Telegram groups, so the save bar asks first when it would.
 */
export function HelpSettingsCards({ data }: { data: HelpSettings }) {
  const start = data.settings;
  const keywordsSent = start.keywordsOn !== undefined && start.problemWords !== undefined;
  const startWords = (start.problemWords ?? []).join('\n');
  const initial = () => ({ hours: String(start.answerHours), perHour: String(start.perHour), privateOn: start.privateOn, mentionsOn: start.mentionsOn, claudeSorts: start.claudeSorts,
    limit: String(start.claudeLimit ?? 300), keywords: { on: !!start.keywordsOn, words: startWords, limit: String(start.keywordLimit ?? 300) } as KeywordState });
  const [form, setForm] = useState(initial);
  const patch = (next: Partial<ReturnType<typeof initial>>) => setForm(current => ({ ...current, ...next }));
  const startGroups = () => Object.fromEntries(data.groups.map(row => [row.id, row.helpOn]));
  const [groups, setGroups] = useState(startGroups);

  const changed = {
    answering: +(form.hours !== String(start.answerHours)) + +(form.perHour !== String(start.perHour)),
    coming: +(form.privateOn !== start.privateOn) + +(form.mentionsOn !== start.mentionsOn),
    claude: +(form.claudeSorts !== start.claudeSorts) + +(start.claudeLimit !== undefined && form.limit !== String(start.claudeLimit)),
    words: keywordsSent ? +(form.keywords.words.trim() !== startWords) + +(form.keywords.limit !== String(start.keywordLimit ?? 300)) : 0,
  };
  const invalidId = !inRange(form.hours, 1, 40) ? 'help-hours' : !inRange(form.perHour, 1, 50) ? 'help-per-hour' : !inRange(form.limit, 0, 10000) ? 'help-claude-limit'
    : keywordsSent && !inRange(form.keywords.limit, 0, 10000) ? 'help-keyword-limit' : keywordsSent && start.keywordsOn && !wordLines(form.keywords.words).length ? 'help-problem-words' : null;
  const settingsChanges = changed.answering + changed.coming + changed.claude + changed.words;
  useSettingsPart({ label: 'Help requests', order: 30, changes: settingsChanges, invalidId,
    discard: () => setForm(initial()),
    save: () => mutate('settings/help', 'PATCH', { version: start.version, answerHours: +form.hours, privateOn: form.privateOn, perHour: +form.perHour, mentionsOn: form.mentionsOn, claudeSorts: form.claudeSorts,
      // An older API takes no Claude limit or keyword part, so they're sent only when the API sent them.
      ...(start.claudeLimit !== undefined ? { claudeLimit: +form.limit } : {}),
      // Reading group chats is turned on and off in the Danger zone; the form sends it as it is saved.
      ...(keywordsSent ? { keywordsOn: !!start.keywordsOn, problemWords: wordLines(form.keywords.words), keywordLimit: +form.keywords.limit } : {}) }).then(() => undefined) });

  const ticked = (row: Group) => groups[row.id] ?? row.helpOn;
  const groupChanges = data.groups.filter(row => ticked(row) !== row.helpOn);
  // While group chats are read, a group that starts taking /it gets the notice.
  const reading = keywordsSent && !!start.keywordsOn;
  const newlyOn = groupChanges.filter(ticked);
  useSettingsPart({ label: 'Groups that take /it', order: 31, changes: groupChanges.length, discard: () => setGroups(startGroups()),
    confirm: reading && newlyOn.length ? `${newlyOn.map(groupName).join(', ')} will start taking /it, and group chats are read, so the bot posts this there once, followed by the same in Russian:\n\n${NOTICE_EN}` : null,
    save: async () => { for (const row of groupChanges) await mutate(`settings/help/groups/${row.id}`, 'POST', { helpOn: ticked(row) }); } });

  return <>
    <Card>
      <CardHeader title={<>How requests come in<UnsavedMark show={changed.coming + groupChanges.length > 0} /></>} description="Staff write /it in a group, or the bot privately, and IT answers from IT tasks. Only messages to the bot are kept." />
      <CardBody className="space-y-4">
        <Switch id="help-private" label="Private chats with the bot" description="Staff who connected Telegram in Account security can write the bot directly. Anyone else is told to ask their manager." checked={form.privateOn} onCheckedChange={privateOn => patch({ privateOn })} />
        <Switch id="help-mentions" label="@mentions of IT" description="In groups that take /it, a message naming an IT person becomes a request. Thanks and greetings are dropped." checked={form.mentionsOn} onCheckedChange={mentionsOn => patch({ mentionsOn })} />
        <fieldset className="space-y-3 border-t border-border pt-4">
          <legend className="text-sm font-medium">Groups that take /it</legend>
          <p className="text-sm text-muted-foreground">Department groups see IT’s answers. In team groups IT answers privately and the group sees only the number. Drivers’ claims groups never take /it.</p>
          {data.groups.length ? data.groups.map(row => <div key={row.id} className="space-y-2">
            <Checkbox label={groupName(row)} description={row.purpose === 'TEAM' ? 'Team group' : 'Department group'} checked={ticked(row)} onChange={event => { const on = event.currentTarget.checked; setGroups(current => ({ ...current, [row.id]: on })); }} />
            {reading && ticked(row) && !row.helpOn && <Alert tone="warning" title={`Saving posts the IT notice in ${groupName(row)}`}><p>Group chats are read for IT problems, so the bot posts its one notice in a group when it starts taking /it. Save changes asks once more first.</p></Alert>}
          </div>)
            : <p className="text-sm text-muted-foreground">No groups linked yet. Link department and team groups on <Link href="/telegram" className="text-foreground underline underline-offset-4">Admin › Telegram</Link>.</p>}
        </fieldset>
      </CardBody>
    </Card>
    <Card>
      <CardHeader title={<>Answering<UnsavedMark show={changed.answering > 0} /></>} />
      <CardBody><div className="grid gap-4 sm:grid-cols-2">
        <Input id="help-hours" label="Answer within (hours)" hint="Counted in IT’s hours: Monday to Friday, 8 AM to 6 PM Eastern." inputMode="numeric" width="full" value={form.hours}
          error={inRange(form.hours, 1, 40) ? undefined : 'From 1 to 40 hours.'} onChange={event => patch({ hours: event.currentTarget.value })} />
        <Input id="help-per-hour" label="Requests one person may open an hour" hint="From 1 to 50." inputMode="numeric" width="full" value={form.perHour}
          error={inRange(form.perHour, 1, 50) ? undefined : 'From 1 to 50 requests.'} onChange={event => patch({ perHour: event.currentTarget.value })} />
      </div></CardBody>
    </Card>
    {keywordsSent && <Card>
      <CardHeader title={<>Problem words<UnsavedMark show={changed.words > 0} /></>} description={`For reading group chats (${start.keywordsOn ? 'on' : 'off'}, in the Danger zone below): a group message needs one of these to be looked at.`} />
      <CardBody><KeywordFields data={data} state={form.keywords} onChange={keywords => patch({ keywords })} /></CardBody>
    </Card>}
    <Card>
      <CardHeader title={<>Claude for help requests<UnsavedMark show={changed.claude > 0} /></>} description="Claude reads only the message text, with numbers, codes and emails hidden, never the sender or the group. Its own monthly limit, apart from claims." />
      <CardBody className="space-y-4">
        <Switch id="help-claude" label="Sort unclear mentions of IT" description={data.claudeConnected === false ? 'Claude isn’t connected here, so unclear mentions become ordinary requests.' : 'When the fixed rules can’t tell, Claude says whether a mention is a request.'}
          checked={form.claudeSorts} onCheckedChange={claudeSorts => patch({ claudeSorts })} />
        {start.claudeLimit !== undefined && <Input id="help-claude-limit" label="Unclear mentions a month" hint={`${start.claudeUsed ?? 0} used this month.`} inputMode="numeric" width="sm" value={form.limit}
          error={inRange(form.limit, 0, 10000) ? undefined : 'From 0 to 10,000.'} onChange={event => patch({ limit: event.currentTarget.value })} />}
      </CardBody>
    </Card>
    {keywordsSent && <HelpDangerZone data={data} />}
  </>;
}

/**
 * Help requests' Danger zone (section 78): reading group chats for IT problems. Turning it on posts the bot's notice, once, in
 * every group that takes /it, so it asks first with the exact words; it applies at once, sending the other help settings as saved.
 */
function HelpDangerZone({ data }: { data: HelpSettings }) {
  const router = useRouter(), toast = useToast();
  const start = data.settings;
  const on = !!start.keywordsOn;
  const [asking, setAsking] = useState(false), [busy, setBusy] = useState(false), [error, setError] = useState('');
  const groups = data.groups.filter(row => row.helpOn).map(groupName);
  async function change() {
    setBusy(true); setError('');
    try {
      await mutate('settings/help', 'PATCH', { version: start.version, answerHours: start.answerHours, privateOn: start.privateOn, perHour: start.perHour, mentionsOn: start.mentionsOn, claudeSorts: start.claudeSorts,
        ...(start.claudeLimit !== undefined ? { claudeLimit: start.claudeLimit } : {}), keywordsOn: !on, problemWords: start.problemWords ?? [], keywordLimit: start.keywordLimit ?? 300 });
      toast({ title: on ? 'Group chats are no longer read' : 'Group chats are read for IT problems', description: on ? 'Nothing was posted.' : 'The notice goes to each group that takes /it.' });
      setAsking(false); router.refresh();
    } catch (failure) { setError(errorMessage(failure, 'That didn’t save. Try again.')); if (failure instanceof ApiError && failure.kind === 'conflict') router.refresh(); }
    finally { setBusy(false); }
  }
  return <DangerZone description="These reach people in Telegram groups. Each asks first and takes effect at once.">
    <DangerRow title="Read group chats for IT problems" state={<Badge label={on ? 'On' : 'Off'} tone={on ? 'success' : 'neutral'} />}
      text={on ? 'In groups that take /it, a message with a problem word is checked and may become a possible request. Turning it off stops the reading and posts nothing.'
        : 'In groups that take /it, a message with a problem word is checked (by Claude, when it’s on) and may become a possible request. Turning it on posts one notice in each of those groups, once, which can’t be taken back.'}
      blocked={!on && !(start.problemWords ?? []).length ? 'Save problem words first.' : null}
      action={on ? 'Turn off…' : 'Turn on…'} onAction={() => { setAsking(true); setError(''); }} />
    {asking && <Dialog open size="md" tone={on ? undefined : 'danger'} onClose={() => setAsking(false)} busy={busy} protectChanges={false}
      title={on ? 'Stop reading group chats for IT problems?' : 'Read group chats for IT problems?'}
      description={on ? 'Takes effect at once. Nothing is posted.' : groups.length ? `Takes effect at once in ${groups.length === 1 ? '1 group' : `${groups.length} groups`}: ${groups.join(', ')}.` : 'Takes effect at once. No group takes /it yet, so nothing is posted until one does.'}
      actions={<Button variant={on ? 'default' : 'destructive'} disabled={busy} onClick={() => void change()}>{busy ? 'Saving…' : on ? 'Stop reading' : 'Turn on and post the notice'}</Button>}>
      <div className="space-y-3 text-sm">
        {on ? <p>Only /it, mentions of IT, tags and replies to the bot are read again. The notices already posted stay in the groups.</p> : <>
          <p>The bot posts exactly this once in each group, and in any group that takes /it later, followed by the same in Russian:</p>
          <Alert tone="info" title="From the IT bot"><p>{NOTICE_EN}</p></Alert>
          <Disclosure title="Show the Russian text"><p className="pt-2">{NOTICE_RU}</p></Disclosure>
          <p className="text-muted-foreground">The notice can’t be taken back. Turning this off later stops the reading; it posts nothing.</p></>}
        <Notice message={error} error />
      </div>
    </Dialog>}
  </DangerZone>;
}
