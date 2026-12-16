'use client';
import { useState } from 'react';
import Link from 'next/link';
import { Card, CardBody, CardHeader } from '@/components/ui/card';
import { Alert } from '@/components/ui/alert';
import { Checkbox, Input } from '@/components/ui/field';
import { Switch } from '@/components/ui/switch';
import { mutate } from '@/lib/client-api';
import type { HelpSettings } from '@/lib/api-schemas';
import { KeywordFields, NOTICE_EN, wordLines, type KeywordState } from './help-keywords';
import { UnsavedMark, useSettingsPart } from './save-bar';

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
    words: keywordsSent ? +(form.keywords.on !== start.keywordsOn) + +(form.keywords.words.trim() !== startWords) + +(form.keywords.limit !== String(start.keywordLimit ?? 300)) : 0,
  };
  const invalidId = !inRange(form.hours, 1, 40) ? 'help-hours' : !inRange(form.perHour, 1, 50) ? 'help-per-hour' : !inRange(form.limit, 0, 10000) ? 'help-claude-limit'
    : keywordsSent && !inRange(form.keywords.limit, 0, 10000) ? 'help-keyword-limit' : keywordsSent && form.keywords.on && !wordLines(form.keywords.words).length ? 'help-problem-words' : null;
  const turningOn = keywordsSent && form.keywords.on && !start.keywordsOn;
  const settingsChanges = changed.answering + changed.coming + changed.claude + changed.words;
  useSettingsPart({ label: 'Help requests', order: 30, changes: settingsChanges, invalidId,
    confirm: turningOn ? `Reading group chats for IT problems posts this once in each group that takes /it, and in any group that does later, followed by the same in Russian:\n\n${NOTICE_EN}` : null,
    discard: () => setForm(initial()),
    save: () => mutate('settings/help', 'PATCH', { version: start.version, answerHours: +form.hours, privateOn: form.privateOn, perHour: +form.perHour, mentionsOn: form.mentionsOn, claudeSorts: form.claudeSorts,
      // An older API takes no Claude limit or keyword part, so they're sent only when the API sent them.
      ...(start.claudeLimit !== undefined ? { claudeLimit: +form.limit } : {}),
      ...(keywordsSent ? { keywordsOn: form.keywords.on, problemWords: wordLines(form.keywords.words), keywordLimit: +form.keywords.limit } : {}) }).then(() => undefined) });

  const ticked = (row: Group) => groups[row.id] ?? row.helpOn;
  const groupChanges = data.groups.filter(row => ticked(row) !== row.helpOn);
  // While group chats are read (saved, or about to be), a group that starts taking /it gets the notice.
  const reading = keywordsSent && form.keywords.on;
  const newlyOn = groupChanges.filter(ticked);
  useSettingsPart({ label: 'Groups that take /it', order: 31, changes: groupChanges.length, discard: () => setGroups(startGroups()),
    confirm: reading && !turningOn && newlyOn.length ? `${newlyOn.map(groupName).join(', ')} will start taking /it, and group chats are read, so the bot posts this there once, followed by the same in Russian:\n\n${NOTICE_EN}` : null,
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
      <CardHeader title={<>Problem words<UnsavedMark show={changed.words > 0} /></>} description="For reading group chats: a group message needs one of these to be looked at." />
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
  </>;
}
