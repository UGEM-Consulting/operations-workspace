'use client';
import { useId, useState } from 'react';
import { Route } from 'lucide-react';
import { Alert } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { LocalTime } from '@/components/ui/local-time';
import { errorMessage, mutate } from '@/lib/client-api';
import { AskDialog, textBody, valuesOf, type Values } from './parts';
import { milesWords, placeProblem, type Estimate, type MilesSource, type RecoveryRow, type Split, type Stretch } from './types';

// Estimate miles (section 98, slice 5a): the API asks the map, splits the trip and says what is the map's; the pages only name the estimate they got.
const link = 'text-primary underline underline-offset-4';
/** Where the map's miles come from. Its terms ask for this beside every estimate. */
export const MapCredit = ({ className = '' }: { className?: string }) => <p className={`text-xs leading-5 text-muted-foreground ${className}`}>© <a className={link} href="https://openrouteservice.org" target="_blank" rel="noreferrer">openrouteservice by HeiGIT</a> | Data from <a className={link} href="https://www.openstreetmap.org/copyright" target="_blank" rel="noreferrer">OpenStreetMap</a></p>;
const SOURCES: Record<string, string> = { MAP: 'Estimated by map', HAND: 'Miles changed by hand', TYPED: 'Typed' };
/** Under a driver's miles: where they come from, who says so and when. */
export const MilesFrom = ({ of }: { of: MilesSource }) => of.milesFrom && SOURCES[of.milesFrom] ? <span className="block text-xs font-normal text-muted-foreground">{SOURCES[of.milesFrom]}{of.milesBy && ` · ${of.milesBy}`}{of.milesAt && <>, <LocalTime iso={of.milesAt} format="dayTime" /></>}</span> : null;

type About = 'PRICE_MILES' | 'STOP' | 'AMOUNTS' | 'EMPTY';
/** An estimate, for as long as its places stay as they were. `fields`: the places it is of, by their names on the form. */
export function useEstimate(recoveryId: string, about: About, fields: { name: string; label: string }[], start: Estimate | null = null, first: Values = {}) {
  const keyOf = (values: Values) => fields.map(({ name }) => values[name] ?? '').join('\n');
  const [made, setMade] = useState(start && { estimate: start, key: keyOf(first) }), [key, setKey] = useState(() => keyOf(first)), [pending, setPending] = useState(false), [error, setError] = useState('');
  const liveOf = (values: Values) => made && made.key === keyOf(values) ? made.estimate : null;
  /** Asks for the places typed on the form. `then` fills the miles in; what goes wrong in it is said here too. */
  async function run(form: HTMLFormElement | null, then: (estimate: Estimate, values: Values) => Promise<void> | void) {
    if (pending) return;
    const values = form ? valuesOf(form) : {}, wrong = fields.find(({ name }) => !values[name] || placeProblem(values[name]));
    setError('');
    if (wrong) { setError(values[wrong.name] ? `${wrong.label}: ${placeProblem(values[wrong.name])}` : `Fill in “${wrong.label}” first.`); (form?.elements.namedItem(wrong.name) as HTMLElement | null)?.focus(); return; }
    setPending(true);
    try {
      const estimate = await mutate<Estimate>(`load-recoveries/${recoveryId}/estimates`, 'POST', { about, ...textBody(values, fields.map(({ name }) => name)) });
      await then(estimate!, values); setMade({ estimate: estimate!, key: keyOf(values) }); setKey(keyOf(form ? valuesOf(form) : {}));
    } catch (failure) { setError(errorMessage(failure, 'Miles can’t be estimated right now. Type them. Save as usual.')); }
    finally { setPending(false); }
  }
  return { live: made && made.key === key ? made.estimate : null, moved: !!made && made.key !== key, pending, error, run, liveOf, typed: (values: Values) => { setKey(keyOf(values)); setError(''); } };
}

/** The button, and under it what the map found or why it couldn't. */
export function EstimateMiles({ of, onPress, children }: { of: ReturnType<typeof useEstimate>; onPress: (form: HTMLFormElement | null) => void; children?: React.ReactNode }) {
  const said = useId();
  return <div className="space-y-3">
    <Button type="button" variant="outline" size="sm" className="max-sm:min-h-10" aria-disabled={of.pending || undefined} aria-describedby={of.error ? said : undefined} onClick={event => onPress(event.currentTarget.form)}><Route aria-hidden="true" className="size-4" />{of.pending ? 'Estimating…' : 'Estimate miles'}</Button>
    <div id={said} role="status" className="space-y-3 empty:sr-only">
      {of.error ? <Alert tone="danger"><p>{of.error}</p></Alert> : of.moved ? <Alert tone="warning"><p>The places changed. Estimate again, or type the miles.</p></Alert> : of.live && children}
    </div>
    {of.live && !of.error && <MapCredit />}
  </div>;
}

/** What the map said and what that is of the trip, with the places it found to check. */
export function SplitWords({ estimate, split, whole }: { estimate: Estimate; split: Split | null; /** Offered while no whole trip is typed. */ whole?: React.ReactNode }) {
  const number = (miles: number) => miles.toLocaleString('en-US'), later = split && split.total !== split.wholeMiles;
  return <>
    <Alert tone="info" title={`The map estimates ${milesWords(estimate.drivenMiles)} driven and ${number(estimate.leftMiles)} left`}>
      {split && split.total !== null && <p>Of the {milesWords(split.total)} {later ? 'that were left' : 'on the rate confirmation'}, that is {number(split.driven)} and {number(split.left)}.{split.miles !== split.driven && ` With the miles from before, ${number(split.miles)} in all.`}</p>}
      {split && split.total === null && whole}
      <p>Places found: {estimate.found.join('; ')}.</p>
    </Alert>
    {split?.far && <Alert tone="warning"><p>The map’s route is {milesWords(split.mapMiles)}, but {later ? `${number(split.total!)} were left` : `you typed ${number(split.total!)}`}. Check the places and the miles.</p></Alert>}
  </>;
}
export const usualRoute = (who: string) => `The map uses the usual truck route, which may not be the road ${who} took.`;

/** Edit amounts: the miles of whoever stopped last, from the places already saved. Nothing changes until Use these miles. */
export function StretchDialog({ row, stretch, who, splitOf, onUse, onClose, onReload }: { row: RecoveryRow; stretch: Stretch; who: string; /** The API's split for what is typed on the page. */ splitOf: (estimate: Estimate) => Promise<Split | null>; onUse: (estimate: Estimate, split: Split) => void; onClose: () => void; onReload: () => void }) {
  const [split, setSplit] = useState<Split | null>(null), of = useEstimate(row.id, 'AMOUNTS', []), ready = !!split && !!of.live;
  const places = [['From', stretch.from], ['Stopped at', stretch.stop], ['Delivers to', stretch.to]] as const;
  return <AskDialog title={`Estimate the miles ${who} drove`} description={row.numberLabel} submit="Use these miles" sending="Filling in…" hideSubmit={!ready} onClose={onClose} onReload={onReload} onSend={async () => { if (split && of.live) onUse(of.live, split); }}>
    <dl className="grid grid-cols-[auto_minmax(0,1fr)] gap-x-6 gap-y-2 text-sm leading-6">{places.map(([label, place]) => <div key={label} className="contents"><dt className="text-muted-foreground">{label}</dt><dd>{place ?? 'Not given'}</dd></div>)}</dl>
    <p className="text-sm leading-6 text-muted-foreground">{stretch.from && stretch.to ? `Only this stretch is measured. ${usualRoute(who)}` : 'Add the missing places in Price and miles first, or type the miles.'}</p>
    {stretch.from && stretch.to && <EstimateMiles of={of} onPress={form => void of.run(form, async estimate => setSplit(await splitOf(estimate)))}>
      {of.live && <SplitWords estimate={of.live} split={split} whole={split && <p>No whole trip is typed. Use these miles fills in the map’s {milesWords(split.whole)} too. Check it against the rate confirmation.</p>} />}
    </EstimateMiles>}
  </AskDialog>;
}
