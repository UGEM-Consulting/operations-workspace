'use client';
import { useEffect, useId, useRef, useState } from 'react';
import { Route } from 'lucide-react';
import { Alert } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { LocalTime } from '@/components/ui/local-time';
import { errorMessage, mutate } from '@/lib/client-api';
import { isStale } from './form';
import { AskDialog, textBody, valuesOf, type Values } from './parts';
import { milesWords, placeProblem, type Estimate, type MadeEstimate, type MilesSource, type RecoveryRow, type Split, type Stretch } from './types';

// Estimate miles (section 98, slice 5a): the API asks the map, splits the trip and says what is the map's; the pages only name the estimate they got.
const link = 'text-primary underline underline-offset-4';
/** Where the map's miles come from. Its terms ask for this beside every estimate. */
export const MapCredit = ({ className = '' }: { className?: string }) => <p className={`text-xs leading-5 text-muted-foreground ${className}`}>© <a className={link} href="https://openrouteservice.org" target="_blank" rel="noreferrer">openrouteservice by HeiGIT</a> | Data from <a className={link} href="https://www.openstreetmap.org/copyright" target="_blank" rel="noreferrer">OpenStreetMap</a></p>;
const SOURCES: Record<string, string> = { MAP: 'Estimated by map', HAND: 'Miles changed by hand', TYPED: 'Typed' };
/** Under a driver's miles: where they come from, who says so and when. */
export const MilesFrom = ({ of }: { of: MilesSource }) => of.milesFrom && SOURCES[of.milesFrom] ? <span className="block text-xs font-normal text-muted-foreground">{SOURCES[of.milesFrom]}{of.milesBy && ` · ${of.milesBy}`}{of.milesAt && <>, <LocalTime iso={of.milesAt} format="dayTime" /></>}</span> : null;

type About = 'PRICE_MILES' | 'STOP' | 'AMOUNTS' | 'EMPTY';
/** What the form holds now, as it was read when the map was asked. Read field by field: a form that is switched off for a moment still counts. */
const nowOf = (form: HTMLFormElement | null, then: Values): Values => Object.fromEntries(Object.entries(then).map(([name, value]) => [name, (form?.elements.namedItem(name) as HTMLInputElement | null)?.value?.trim() ?? value]));
/** Fills the miles in, once the map has answered: `now` is what the form holds then, `asked` what it held when the button was pressed. */
type Fill = (now: Values, asked: Values) => void;

/** An estimate, for as long as its places stay as they were. `fields`: the places it is of, by their names on the form. */
export function useEstimate(recoveryId: string, about: About, fields: { name: string; label: string }[], start: Estimate | null = null, first: Values = {}) {
  const keyOf = (values: Values) => fields.map(({ name }) => values[name] ?? '').join('\n');
  const [made, setMade] = useState<{ estimate: MadeEstimate; key: string } | null>(start && { estimate: start, key: keyOf(first) }), [key, setKey] = useState(() => keyOf(first)), [pending, setPending] = useState(false), [error, setError] = useState(''), [stale, setStale] = useState(false), [wrong, setWrong] = useState<Record<string, string>>({}), [filled, setFilled] = useState(false);
  const liveOf = (values: Values) => made && made.key === keyOf(values) ? made.estimate : null;
  const fail = (failure: unknown, words: string) => { setStale(isStale(failure)); setError(errorMessage(failure, words)); };
  /** Asks for the places typed on the form, then `ask` for what the miles are of the trip; what goes wrong in either is said here. The miles are filled in only while the places are still those asked about. */
  async function run(form: HTMLFormElement | null, ask: (estimate: Estimate) => Promise<Fill> | Fill) {
    if (pending) return;
    const asked = form ? valuesOf(form) : {}, bad = Object.fromEntries(fields.flatMap(({ name, label }) => { const says = !asked[name] ? `Fill in “${label}” to estimate miles.` : placeProblem(asked[name]); return says ? [[name, says]] : []; }));
    setError(''); setStale(false); setWrong(bad);
    const place = fields.find(({ name }) => bad[name]);
    if (place) { (form?.elements.namedItem(place.name) as HTMLElement | null)?.focus(); return; }
    setPending(true);
    try {
      const estimate = (await mutate<MadeEstimate>(`load-recoveries/${recoveryId}/estimates`, 'POST', { about, ...textBody(asked, fields.map(({ name }) => name)) }))!, fill = await ask(estimate), now = nowOf(form, asked);
      setMade({ estimate, key: keyOf(asked) }); setKey(keyOf(now));
      if (keyOf(now) === keyOf(asked)) { fill(now, asked); setFilled(true); }
    } catch (failure) { fail(failure, 'Miles can’t be estimated right now. Type them. Save as usual.'); }
    finally { setPending(false); }
  }
  return { live: made && made.key === key ? made.estimate : null, moved: !!made && made.key !== key, pending, error, stale, /** What is wrong with a place, for its own field. */ wrong, /** The map put something in the form, which closing would lose. */ filled, fill: () => setFilled(true), run, liveOf, /** Says what went wrong with the miles asked for outside `run`. */ fail,
    typed: (values: Values) => { setKey(keyOf(values)); setWrong({}); /* Typing doesn't put right that someone else saved. */ if (!stale) setError(''); } };
}

/** The button, and under it what the map found or why it couldn't. */
export function EstimateMiles({ of, onPress, onReload, map, children }: { /** The route on a map, which has the credit under it. */ map?: React.ReactNode; of: ReturnType<typeof useEstimate>; onPress: (form: HTMLFormElement | null) => void; onReload: () => void; children?: React.ReactNode }) {
  const said = useId(), wrong = of.error || of.moved, trouble = of.error ? <Alert tone="danger"><p>{of.error}{of.stale && ' Reloading clears what you typed here.'}</p></Alert> : of.moved && <Alert tone="warning"><p>The places changed. Estimate again, or type the miles.</p></Alert>;
  return <div className="space-y-3">
    <Button type="button" variant="outline" size="sm" className="max-sm:min-h-10" aria-disabled={of.pending || undefined} aria-describedby={of.error ? said : undefined} onClick={event => onPress(event.currentTarget.form)}><Route aria-hidden="true" className="size-4" />{of.pending ? 'Estimating…' : 'Estimate miles'}</Button>
    {/* What went wrong stays beside the button: under the map it would be out of sight on a phone. */}
    <div id={said} role="status" className="empty:sr-only">{trouble}</div>
    {of.stale && <Button type="button" variant="outline" size="sm" className="max-sm:min-h-10" onClick={onReload}>Reload</Button>}
    {map}
    <div role="status" className="space-y-3 empty:sr-only">{!wrong && of.live && children}</div>
    {!map && of.live && !of.error && <MapCredit />}
  </div>;
}

/** What the map said and what that is of the trip, with the places it found to check. */
export function SplitWords({ estimate, split, whole }: { estimate: Estimate; split: Split | null; /** Offered while no whole trip is typed. */ whole?: React.ReactNode }) {
  const number = (miles: number) => miles.toLocaleString('en-US'), later = split && split.total !== split.wholeMiles;
  return <>
    <Alert tone="info" title={`The map estimates ${milesWords(estimate.drivenMiles)} driven and ${number(estimate.leftMiles)} left`}>
      {split && split.total !== null && <p>Of the {milesWords(split.total)} {later ? 'that were left' : 'of the whole trip'}, that is {number(split.driven)} and {number(split.left)}.{split.miles !== split.driven && ` With the miles from before, ${number(split.miles)} in all.`}</p>}
      {split && split.total === null && whole}
      <p>Places found: {estimate.found.join('; ')}.</p>
    </Alert>
    {split?.far && <Alert tone="warning"><p>The map’s route is {milesWords(split.mapMiles)}, but {later ? `${number(split.total!)} were left` : `you typed ${number(split.total!)}`}. Check the places and the miles.</p></Alert>}
  </>;
}
export const usualRoute = (who: string) => `The map uses the usual truck route, which may not be the road ${who} took.`;

/** The places Edit amounts can't estimate without, and where to add them: Price and miles is on the page only until the load is over. */
const placesMissing = (row: RecoveryRow, { from, to }: Stretch) => row.status === 'AMOUNTS' ? 'A place is missing, so miles can’t be estimated. Type the miles.'
  : `Add ${[!from && 'the origin', !to && 'where the load delivers to'].filter(Boolean).join(' and ')} ${row.status === 'FINDING' ? 'under What to offer' : 'in Price and miles'} on the load recovery’s page first, or type the miles.`;
/** Edit amounts: the miles of whoever stopped last, from the places already saved. It opens with the estimate behind them, split for what is typed on the page; nothing changes until Use these miles. */
export function StretchDialog({ row, stretch, who, splitOf, onUse, onClose, onReload }: { row: RecoveryRow; stretch: Stretch; who: string; /** The API's split for what is typed on the page. */ splitOf: (estimate: Estimate) => Promise<Split | null>; onUse: (estimate: Estimate, split: Split) => void; onClose: () => void; onReload: () => void }) {
  const [split, setSplit] = useState<Split | null>(null), of = useEstimate(row.id, 'AMOUNTS', [], stretch.estimate), ready = !!split && !!of.live, asked = useRef(false);
  const places = [['From', stretch.from], ['Stopped at', stretch.stop], ['Delivers to', stretch.to]] as const, begin = useRef({ ask: () => stretch.estimate && splitOf(stretch.estimate), fail: of.fail });
  useEffect(() => { void Promise.resolve(begin.current.ask()).then(found => { if (found && !asked.current) setSplit(found); }, (failure: unknown) => { if (!asked.current) begin.current.fail(failure, 'The miles couldn’t be worked out. Estimate them again, or type them.'); }); }, []);
  return <AskDialog title={`Estimate the miles ${who} drove`} description={row.numberLabel} submit="Use these miles" sending="Filling in…" hideSubmit={!ready} onClose={onClose} onReload={onReload} onSend={async () => { if (split && of.live) onUse(of.live, split); }}>
    <dl className="grid grid-cols-[auto_minmax(0,1fr)] gap-x-6 gap-y-2 text-sm leading-6">{places.map(([label, place]) => <div key={label} className="contents"><dt className="text-muted-foreground">{label}</dt><dd>{place ?? 'Not given'}</dd></div>)}</dl>
    <p className="text-sm leading-6 text-muted-foreground">{stretch.from && stretch.to ? `Only this stretch is measured. ${usualRoute(who)}` : placesMissing(row, stretch)}</p>
    {stretch.from && stretch.to && <EstimateMiles of={of} onReload={onReload} onPress={form => { asked.current = true; void of.run(form, async estimate => { const found = await splitOf(estimate); return () => setSplit(found); }); }}>
      {of.live && <SplitWords estimate={of.live} split={split} whole={split && <p>The whole trip is empty. “Use these miles” fills it in too, with the map’s {milesWords(split.whole)}. Check it against the rate confirmation.</p>} />}
    </EstimateMiles>}
  </AskDialog>;
}
