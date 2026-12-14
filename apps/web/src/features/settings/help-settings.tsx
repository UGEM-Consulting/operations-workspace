'use client';
import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { Button } from '@/components/ui/button';
import { Card, CardBody, CardHeader } from '@/components/ui/card';
import { Notice } from '@/components/ui/alert';
import { Checkbox, Input } from '@/components/ui/field';
import { useToast } from '@/components/ui/toast';
import { mutate } from '@/lib/client-api';
import type { HelpSettings } from '@/lib/api-schemas';
import { KeywordFields, wordLines, type KeywordState } from './help-keywords';

const PURPOSE: Record<string, string> = { IT: 'IT', SAFETY: 'Safety', DISPATCH_MANAGERS: 'Dispatch managers', ONBOARDING: 'Onboarding and offboarding' };

/**
 * Section 69: IT help requests from Telegram. /it in a linked department or team group (answers in department groups, privately
 * in team groups), private chats for staff, how soon IT answers (in IT's hours: Monday to Friday, 8 AM to 6 PM Eastern) and how
 * many requests one person may open an hour.
 */
export function HelpSettingsCard({ data }: { data: HelpSettings }) {
  const router = useRouter(), toast = useToast();
  const start = data.settings;
  const [hours, setHours] = useState(String(start.answerHours)), [perHour, setPerHour] = useState(String(start.perHour));
  const [privateOn, setPrivateOn] = useState(start.privateOn), [mentionsOn, setMentionsOn] = useState(start.mentionsOn), [claudeSorts, setClaudeSorts] = useState(start.claudeSorts);
  const [limit, setLimit] = useState(String(start.claudeLimit ?? 300));
  const [pending, setPending] = useState(false), [error, setError] = useState('');
  // Section 74: an older API sends no keyword settings, and the part doesn't show.
  const keywordsSent = start.keywordsOn !== undefined && start.problemWords !== undefined;
  const startWords = (start.problemWords ?? []).join('\n');
  const [keywords, setKeywords] = useState<KeywordState>({ on: !!start.keywordsOn, words: startWords, limit: String(start.keywordLimit ?? 300) });
  const keywordsValid = /^\d{1,5}$/.test(keywords.limit) && +keywords.limit <= 10000 && (!keywords.on || wordLines(keywords.words).length > 0);
  const keywordsChanged = keywordsSent && (keywords.on !== start.keywordsOn || keywords.words.trim() !== startWords || keywords.limit !== String(start.keywordLimit ?? 300));
  const fieldsValid = /^\d{1,2}$/.test(hours) && +hours >= 1 && +hours <= 40 && /^\d{1,2}$/.test(perHour) && +perHour >= 1 && +perHour <= 50 && /^\d{1,5}$/.test(limit) && +limit <= 10000;
  const changed = hours !== String(start.answerHours) || perHour !== String(start.perHour) || privateOn !== start.privateOn || mentionsOn !== start.mentionsOn || claudeSorts !== start.claudeSorts
    || (start.claudeLimit !== undefined && limit !== String(start.claudeLimit)) || keywordsChanged;
  const valid = fieldsValid && (!keywordsSent || keywordsValid);
  async function save() {
    setPending(true); setError('');
    // An older API takes no Claude limit, so it is sent only when the API sent one.
    try { await mutate('settings/help', 'PATCH', { version: start.version, answerHours: +hours, privateOn, perHour: +perHour, mentionsOn, claudeSorts, ...(start.claudeLimit !== undefined ? { claudeLimit: +limit } : {}),
      ...(keywordsSent ? { keywordsOn: keywords.on, problemWords: wordLines(keywords.words), keywordLimit: +keywords.limit } : {}) }); toast({ title: 'Help request settings saved' }); router.refresh(); }
    catch (failure) { setError(failure instanceof Error ? failure.message : 'Request failed'); }
    finally { setPending(false); }
  }
  async function group(id: string, helpOn: boolean) {
    setError('');
    try { await mutate(`settings/help/groups/${id}`, 'POST', { helpOn }); toast({ title: helpOn ? '/it turned on in that group' : '/it turned off in that group' }); router.refresh(); }
    catch (failure) { setError(failure instanceof Error ? failure.message : 'Request failed'); }
  }
  return <Card>
    <CardHeader title="Help requests from Telegram" description="People write /it in a linked group, or in a private chat with the bot if they work here, and IT answers from IT tasks. Only messages to the bot are kept, and, while IT words are on, group messages that look like problems for IT." />
    <CardBody className="space-y-5">
      <div className="grid gap-4 sm:grid-cols-2">
        <Input id="help-hours" label="Answer within (IT’s hours)" hint="Monday to Friday, 8 AM to 6 PM Eastern" inputMode="numeric" width="full" value={hours} onChange={event => setHours(event.currentTarget.value)} />
        <Input id="help-per-hour" label="Requests one person may open an hour" inputMode="numeric" width="full" value={perHour} onChange={event => setPerHour(event.currentTarget.value)} />
      </div>
      <div className="space-y-3">
        <Checkbox label="Private chats with the bot" description="Only for staff who connected Telegram in Account security; anyone else is told to ask their manager." checked={privateOn} onChange={event => setPrivateOn(event.currentTarget.checked)} />
        <Checkbox label="Read @mentions of IT in groups with /it on" description="Only a message that names an IT person is read; thanks and greetings are dropped." checked={mentionsOn} onChange={event => setMentionsOn(event.currentTarget.checked)} />
        <Checkbox label="Let Claude sort unclear mentions" description={data.claudeConnected === false ? 'Claude isn’t connected here, so unclear mentions become ordinary tickets.' : 'Only the masked text, never the sender or the group, with its own monthly limit apart from claims.'}
          checked={claudeSorts} onChange={event => setClaudeSorts(event.currentTarget.checked)} />
        {start.claudeLimit !== undefined && <Input id="help-claude-limit" label="Claude’s sortings a month" hint={`${start.claudeUsed ?? 0} used this month`} inputMode="numeric" width="sm" value={limit} onChange={event => setLimit(event.currentTarget.value)} />}
      </div>
      {keywordsSent && <KeywordFields data={data} state={keywords} onChange={setKeywords} />}
      {!fieldsValid && <p className="text-[13px] text-danger">Answer within 1 to 40 hours, 1 to 50 requests an hour, and 0 to 10,000 Claude sortings a month.</p>}
      {keywordsSent && !keywordsValid && <p className="text-[13px] text-danger">Keyword checks must be 0 to 10,000 a month, and turning it on needs at least one problem word.</p>}
      <Notice message={error} error />
      <div className="flex justify-end"><Button disabled={!changed || !valid || pending} onClick={() => void save()}>{pending ? 'Saving…' : 'Save'}</Button></div>
      <div className="border-t border-border pt-4">
        <p className="text-sm font-medium">Groups</p>
        <p className="text-[13px] text-muted-foreground">Department groups see IT’s answers; in team groups IT answers privately and the group sees only the number. Drivers’ claims groups never take /it.</p>
        {data.groups.length ? <ul className="mt-3 space-y-2">{data.groups.map(row => <li key={row.id} className="flex items-center justify-between gap-3 text-sm">
          <span>{row.purpose === 'TEAM' ? `${row.team ?? row.title ?? 'Team'} (team group)` : PURPOSE[row.purpose] ?? row.title ?? 'Group'}</span>
          <Checkbox label={row.helpOn ? '/it on' : '/it off'} checked={row.helpOn} onChange={event => void group(row.id, event.currentTarget.checked)} />
        </li>)}</ul> : <p className="mt-2 text-sm text-muted-foreground">No groups linked yet. Link them on Admin › Telegram.</p>}
      </div>
    </CardBody>
  </Card>;
}
