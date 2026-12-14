'use client';
import { useState } from 'react';
import { Button } from '@/components/ui/button';
import { Notice } from '@/components/ui/alert';
import { Alert } from '@/components/ui/alert';
import { Checkbox, Input, Textarea } from '@/components/ui/field';
import { Badge } from '@/components/ui/status-badge';
import { errorMessage, mutate } from '@/lib/client-api';
import type { HelpSettings } from '@/lib/api-schemas';

/**
 * Section 74: common problem words in English, Russian and Kyrgyz, for IT to check before saving. The Kyrgyz ones should be
 * checked by someone who writes it. A word ending in * finds every ending.
 */
export const SUGGESTED_PROBLEM_WORDS = ['не работает', 'не работают', 'не открывается', 'не открываются', 'не звонит', 'не грузит', 'не заходит', 'не могу войти', 'не получается', 'ошибк*',
  'завис*', 'not working', 'doesn\'t work', 'isn\'t working', 'can\'t log in', 'cannot log in', 'can\'t sign in', 'won\'t load', 'won\'t open', 'keeps crashing', 'error', 'is down', 'locked out',
  'кире албай', 'иштебей жатат', 'ачылбай жатат', 'иштебей'];
export interface KeywordState { on: boolean; words: string; limit: string }
export const wordLines = (words: string) => words.split('\n').map(line => line.trim()).filter(Boolean);
type TryResult = { result: 'NONE' | 'COMMAND' | 'PASSWORD' | 'POSSIBLE' | 'IGNORED' | 'DROPPED'; word?: string; urgent?: boolean; fallback?: string;
  claude?: { verdict: string; sure: string; kind: string | null; broken: boolean; summary: string } };
const RESULT: Record<TryResult['result'], { label: string; tone: 'warning' | 'danger' | 'neutral' | 'success' }> = {
  NONE: { label: 'Not kept: no problem word', tone: 'neutral' }, COMMAND: { label: 'A request, as now (/it)', tone: 'success' },
  PASSWORD: { label: 'Not kept: looks like a password; IT is told the group', tone: 'neutral' }, POSSIBLE: { label: 'A possible request for IT', tone: 'warning' },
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
  return <div className="space-y-4 border-t border-border pt-4">
    <div className="flex flex-wrap items-start justify-between gap-2">
      <div><p className="text-sm font-medium">IT words in group messages</p>
        <p className="text-[13px] text-muted-foreground">In department and team groups with /it on, a message with a problem word is read by Claude and, if it’s a problem for IT, becomes a possible request on IT tasks › Help. The bot says nothing about the messages it reads.</p></div>
      <Button variant="outline" size="sm" onClick={suggest}>Add suggested words</Button>
    </div>
    <Checkbox label="Look for IT problems in group messages" description="Off to start: try the words below first. Off: only /it, mentions of IT, tags and replies to the bot are read, as before." checked={state.on} onChange={event => onChange({ ...state, on: event.currentTarget.checked })} />
    {state.on && <Alert tone="info" title="Telling the groups"><p>Turning this on posts one short notice, in English and Russian, in each group with /it on, and in any group linked or turned on later (once per group, ever): IT reads messages about problems, an AI service outside the company reads them first with numbers and emails hidden, and never to post passwords.</p></Alert>}
    <Textarea id="help-problem-words" label="Problem words (one needed)" rows={8} value={state.words} onChange={event => onChange({ ...state, words: event.currentTarget.value })}
      hint="One a line. A message needs one of these to be read. Add * to find every ending; can't and can’t are the same. What it’s about comes from Claude, so there is no list of product words. The Kyrgyz suggestions should be checked by someone who writes it." />
    <Input id="help-keyword-limit" label="Keyword checks a month" inputMode="numeric" width="full" value={state.limit} onChange={event => onChange({ ...state, limit: event.currentTarget.value })}
      hint={`Its own limit, apart from sorting unclear mentions. ${month ? `${month.checked} used this month.` : ''} Over the limit, or when Claude can’t answer, section 69’s words decide: broken or a request for IT, else dropped.`} />
    {month && <p className="text-[13px] text-muted-foreground">This month: {month.ignored} ignored by Claude, {month.dropped} dropped by the words, {month.created} created as requests, {month.added} added to open requests, {month.notIt} marked not IT’s, {month.forgotten} forgotten, {month.waiting} waiting now.</p>}
    <div className="space-y-2 rounded-md border border-border p-3">
      <p className="text-sm font-medium">Try a message</p>
      <p className="text-[13px] text-muted-foreground">Checks a message against the words above, saved or not, and asks Claude as the bot would. Nothing is kept; a try sent to Claude counts toward the month.</p>
      <Textarea id="help-keyword-try" label="Message" rows={2} maxLength={4000} value={tryText} onChange={event => setTryText(event.currentTarget.value)} />
      <Button size="sm" variant="outline" disabled={!tryText.trim() || busy} onClick={() => void tryIt()}>{busy ? 'Checking…' : 'Try it'}</Button>
      {tried && <div className="space-y-1">
        <Badge label={tried.result === 'POSSIBLE' && tried.urgent ? 'A possible request, urgent' : RESULT[tried.result]?.label ?? tried.result} tone={tried.result === 'POSSIBLE' && tried.urgent ? 'danger' : RESULT[tried.result]?.tone ?? 'neutral'} />
        <p className="text-[13px] text-muted-foreground">{[tried.word ? `Finds ${tried.word}.` : '', tried.claude ? `Claude: ${tried.claude.summary} (${tried.claude.sure.toLowerCase()}).` : '',
          tried.fallback ? (tried.fallback === 'LIMIT' ? 'Claude’s month limit is reached, so the words decided.' : tried.fallback === 'NO_CLAUDE' ? 'Claude isn’t connected here, so the words decided.' : tried.fallback === 'OFF' ? 'Claude is turned off for help, so the words decided.' : 'Claude couldn’t answer, so the words decided.') : ''].filter(Boolean).join(' ')}</p>
      </div>}
      <Notice message={error} error />
    </div>
  </div>;
}
