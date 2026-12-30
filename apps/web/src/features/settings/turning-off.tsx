'use client';
import { useCallback, useEffect, useMemo, useState, type ReactNode } from 'react';
import { Alert } from '@/components/ui/alert';
import { LocalTime } from '@/components/ui/local-time';
import { readApi } from '@/lib/client-api';
import { turningOffSchema, type TurningOff } from '@/lib/api-schemas';
import { listHref } from '@/features/it/register-link';
import { heardWords, restWords, rowWords, stillOnText, stillOnTitle, type Service } from './turning-off-words';

type Asked = { key: string; answer: TurningOff | null };
/** Section 99, slice 3: whose accounts the workspace stops seeing. Read when the switch goes off or Remove opens (path), never with the page. */
export function useTurningOff(path: string | null): { waiting: boolean; failed: boolean; answer: TurningOff | null; readAgain: () => void } {
  const [asked, setAsked] = useState<Asked | null>(null), [round, setRound] = useState(0), key = `${round}:${path}`;
  useEffect(() => {
    if (!path) return;
    let current = true;
    void readApi<unknown>(`accounts-register/turning-off/${path}`).then(answer => turningOffSchema.parse(answer)).catch(() => null)
      .then(answer => { if (current) setAsked({ key, answer }); });
    // Asked again each time the switch goes off: the answer before it may be old.
    return () => { current = false; setAsked(null); };
  }, [path, key]);
  const readAgain = useCallback(() => setRound(current => current + 1), []);
  const done = !!path && asked?.key === key;
  return { waiting: !!path && !done, failed: done && !asked.answer, answer: done ? asked.answer : null, readAgain };
}

function RegisterLink({ children }: { children: ReactNode }) {
  return <a href={listHref('STILL_ON')} target="_blank" rel="noopener" className="inline-block underline underline-offset-4 max-sm:min-h-10">{children} (opens in a new tab)</a>;
}
/** What the window says first: who is still on, then how many go to Check by hand. Nothing when it changes nothing. id: linked to the window, so it is heard as it opens. */
export function TurningOffWords({ id, service, failed, answer, removed = false }: { id: string; service: Service; failed: boolean; answer: TurningOff | null; removed?: boolean }) {
  if (failed) return <div id={id}><Alert tone="warning" title="Couldn’t load the accounts of people who left"><p>Before you go on, look at Still on for people who left on the Accounts register.</p><RegisterLink>Open the Accounts register</RegisterLink></Alert></div>;
  if (!answer) return null;
  const { counts, stillOn, since } = answer, rest = restWords(service, answer, removed), more = counts.stillOn - stillOn.length;
  if (!counts.stillOn && !rest.length) return null;
  return <div className="space-y-4 text-sm">
    {counts.stillOn > 0 && <Alert tone="danger" title={<span id={id}>{stillOnTitle(answer)}{since && <LocalTime iso={since} format="date"/>}</span>}>
      <p>{stillOnText(service, answer)}</p>
      <ul className="list-disc space-y-2 py-1 pl-5">{stillOn.map((row, index) => { const words = rowWords(row); return <li key={`${index}:${row.value}`}><span className="font-medium [overflow-wrap:anywhere]">{words.value}</span>
        <span className="block text-muted-foreground">{words.who}</span>{words.lines.map(line => <span key={line} className="block">{line}</span>)}</li>; })}</ul>
      {more > 0 && <p>and {more} more</p>}
      <RegisterLink>{counts.stillOn === 1 ? 'See it' : 'See them'} on the Accounts register</RegisterLink>
    </Alert>}
    {rest.length > 0 && <p id={counts.stillOn ? `${id}-rest` : id}>{rest.join(' ')}{since && !counts.stillOn && <> That read was on <LocalTime iso={since} format="date"/>.</>}</p>}
  </div>;
}
/** The ids a window links, so what is still on is heard as it opens. */
export const turningOffIds = (id: string) => `${id} ${id}-rest`;

/** The save bar's question when the checks switch goes off: null when nothing is still on, goes to Check by hand or stops with it. also: what else does. */
export function useTurningOffQuestion({ path, service, also }: { path: string | null; service: Service; also: string | null }): { waiting: boolean; confirm: ReactNode; describedBy: string; readAgain: () => void } {
  const id = 'turning-off', { waiting, failed, answer, readAgain } = useTurningOff(path);
  const confirm = useMemo(() => {
    const says = failed || (!!answer && (answer.counts.stillOn > 0 || restWords(service, answer, false).length > 0));
    if (!path || waiting || (!says && !also)) return null;
    return <div className="space-y-4"><TurningOffWords id={id} service={service} failed={failed} answer={answer}/>{also && <p id={`${id}-also`}>{also}</p>}</div>;
  }, [path, waiting, failed, answer, service, also]);
  return { waiting, confirm, readAgain, describedBy: `${turningOffIds(id)} ${id}-also` };
}
/** The same words inside Remove, with their place kept while they load. */
export function RemovingWords({ id, service, asked }: { id: string; service: Service; asked: ReturnType<typeof useTurningOff> }) {
  const { waiting, failed, answer } = asked;
  return <>
    {/* Always there, so a screen reader hears the answer when it arrives after the window opened. */}
    <p role="status" className={waiting ? 'text-sm text-muted-foreground' : 'sr-only'}>{waiting ? 'Checking accounts of people who left…' : failed ? 'Couldn’t load the accounts of people who left.' : answer ? heardWords(service, answer) : ''}</p>
    <TurningOffWords id={id} service={service} failed={failed} answer={answer} removed/>
  </>;
}
