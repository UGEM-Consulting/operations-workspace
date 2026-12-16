'use client';
import { useState } from 'react';
import { Button } from '@/components/ui/button';
import { Notice } from '@/components/ui/alert';
import { Alert } from '@/components/ui/alert';
import { Checkbox, Input, Textarea } from '@/components/ui/field';
import { Badge } from '@/components/ui/status-badge';
import { Disclosure } from '@/components/ui/disclosure';
import { errorMessage, mutate } from '@/lib/client-api';
import type { HelpSettings } from '@/lib/api-schemas';

/**
 * Section 74: common problem words in English, Russian and Kyrgyz, for IT to check before saving. The Kyrgyz ones should be
 * checked by someone who writes it. A word ending in * finds every ending.
 */
export const SUGGESTED_PROBLEM_WORDS = ['не работает', 'не работают', 'не открывается', 'не открываются', 'не звонит', 'не грузит', 'не заходит', 'не могу войти', 'не получается', 'ошибк*',
  'завис*', 'not working', 'doesn\'t work', 'isn\'t working', 'can\'t log in', 'cannot log in', 'can\'t sign in', 'won\'t load', 'won\'t open', 'keeps crashing', 'error', 'is down', 'locked out',
  'кире албай', 'иштебей жатат', 'ачылбай жатат', 'иштебей'];
/** The English notice the bot posts when group chats start being read (a copy of NOTICE_WORDS in the API's help-keywords.ts: change both). */
export const NOTICE_EN = 'ℹ️ IT now reads messages in this group that mention a problem (like “не работает” or “can’t log in”), so IT can help without being asked. IT’s assistant, an AI service outside the company, may read them first, with numbers and emails hidden. Nothing else is saved or sent. Never post passwords here. To ask IT straight away, write /it and your problem.';
export interface KeywordState { on: boolean; words: string; limit: string }
export const wordLines = (words: string) => words.split('\n').map(line => line.trim()).filter(Boolean);
type TryResult = { result: 'NONE' | 'COMMAND' | 'PASSWORD' | 'CODE' | 'POSSIBLE' | 'IGNORED' | 'DROPPED'; word?: string; urgent?: boolean; fallback?: string;
  claude?: { verdict: string; sure: string; kind: string | null; broken: boolean; summary: string } };
const RESULT: Record<TryResult['result'], { label: string; tone: 'warning' | 'danger' | 'neutral' | 'success' }> = {
  NONE: { label: 'Not kept: no problem word', tone: 'neutral' }, COMMAND: { label: 'A request, as now (/it)', tone: 'success' },
  PASSWORD: { label: 'Not kept: looks like a password; IT is told the group', tone: 'neutral' }, CODE: { label: 'Not kept: may hold a code', tone: 'neutral' }, POSSIBLE: { label: 'A possible request for IT', tone: 'warning' },
  IGNORED: { label: 'Ignored (Claude: not a problem for IT)', tone: 'neutral' }, DROPPED: { label: 'Dropped (the words say it needs nothing)', tone: 'neutral' },
};

/** The switch, the problem words and the keyword checks' limit; saved with the card's Save. Try a message checks the words as they are here. */
export function KeywordFields({ data, state, onChange }: { data: HelpSettings; state: KeywordState; onChange: (next: KeywordState) => void }) {
  const [tryText, setTryText] = useState(''), [tried, setTried] = useState<TryResult | null>(null), [busy, setBusy] = useState(false), [error, setError] = useState('');
  const month = data.keywords;
  function suggest() {
    const have = new Set(wordLines(state.words).map(word => word.toLowerCase().replace(/[’‘]/g, '\'')));
    const added = SUGGESTED_PROBLEM_WORDS.filter(word => !have.has(word));
    onChange({ ...state, words: [...wordLines(state.words), ...added].join('\n') });
  }
  async function tryIt() {
    setBusy(true); setError(''); setTried(null);
    try { setTried(await mutate<TryResult>('settings/help/keywords/try', 'POST', { text: tryText, words: wordLines(state.words) })); }
    catch (failure) { setError(errorMessage(failure)); }
    finally { setBusy(false); }
  }
  return <div className="space-y-4">
    <Checkbox label="Read group chats for IT problems" description="In groups that take /it, a message with a problem word is checked (by Claude, when it’s on) and may become a possible request on IT tasks › Help. The bot says nothing about the messages it reads. Off: only /it, mentions of IT, tags and replies to the bot are read." checked={state.on} onChange={event => onChange({ ...state, on: event.currentTarget.checked })} />
    {state.on && <Alert tone="info" title="Turning this on posts in the groups"><p>Once per group, ever, the bot posts a short notice in English and Russian in each group that takes /it. Save changes shows the exact words first.</p></Alert>}
    <div className="flex flex-wrap items-end justify-between gap-2"><p className="text-sm font-medium">The words</p><Button variant="outline" size="sm" onClick={suggest}>Add suggested words</Button></div>
    <Textarea id="help-problem-words" label="Problem words" rows={8} value={state.words}
      error={state.on && !wordLines(state.words).length ? 'Add at least one word, or turn reading off.' : undefined} onChange={event => onChange({ ...state, words: event.currentTarget.value })}
      hint="One a line. Add * to find every ending; can't and can’t are the same. Have someone who writes Kyrgyz check those suggestions." />
    <Input id="help-keyword-limit" label="Group chat checks a month" inputMode="numeric" width="sm" value={state.limit} onChange={event => onChange({ ...state, limit: event.currentTarget.value })}
      error={/^\d{1,5}$/.test(state.limit) && +state.limit <= 10000 ? undefined : 'From 0 to 10,000.'}
      hint={`Claude’s checks of messages with a problem word, apart from unclear mentions.${month ? ` ${month.checked} used this month.` : ''} Over the limit, or when Claude can’t answer, the words alone decide.`} />
    {month && <p className="text-sm text-muted-foreground">This month: {month.created} became requests, {month.added} added to open requests, {month.ignored} Claude said weren’t for IT, {month.dropped} dropped by the words, {month.notIt} marked not IT’s, {month.forgotten} forgotten, {month.waiting} waiting now.</p>}
    <Disclosure title="Try a message" summary="Check a message against these words, saved or not">
      <div className="space-y-2 pt-2">
        <p className="text-sm text-muted-foreground">Asks Claude as the bot would. Nothing is kept; a try sent to Claude counts toward the month.</p>
        <Textarea id="help-keyword-try" label="Message" rows={2} maxLength={4000} value={tryText} onChange={event => setTryText(event.currentTarget.value)} />
        <Button size="sm" variant="outline" disabled={!tryText.trim() || busy} onClick={() => void tryIt()}>{busy ? 'Checking…' : 'Try it'}</Button>
        {tried && <div className="space-y-1">
          <Badge label={tried.result === 'POSSIBLE' && tried.urgent ? 'A possible request, urgent' : RESULT[tried.result]?.label ?? tried.result} tone={tried.result === 'POSSIBLE' && tried.urgent ? 'danger' : RESULT[tried.result]?.tone ?? 'neutral'} />
          <p className="text-sm text-muted-foreground">{[tried.word ? `Finds ${tried.word}.` : '', tried.claude ? `Claude: ${tried.claude.summary} (${tried.claude.sure.toLowerCase()}).` : '',
            tried.fallback ? (tried.fallback === 'LIMIT' ? 'Claude’s month limit is reached, so the words decided.' : tried.fallback === 'NO_CLAUDE' ? 'Claude isn’t connected here, so the words decided.' : 'Claude couldn’t answer, so the words decided.') : ''].filter(Boolean).join(' ')}</p>
        </div>}
        <Notice message={error} error />
      </div>
    </Disclosure>
  </div>;
}
