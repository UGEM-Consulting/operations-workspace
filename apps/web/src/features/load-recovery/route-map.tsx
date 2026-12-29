'use client';
import { useEffect, useRef, useState } from 'react';
import { useTheme } from 'next-themes';
import { type LucideIcon, Maximize, Minus, Plus } from 'lucide-react';
import { Alert } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Card, CardBody, CardHeader } from '@/components/ui/card';
import type { Picture } from './map-marks';
import { LEFT, LINES, routeLegend, routeSentence, routeSource } from './route';
import type { Route } from './types';

// The live demo draws the route on an empty ground, so nothing reaches the network. Every other build leaves that drawing out.
const STILL = process.env.NEXT_PUBLIC_STILL_MAP === '1';
const link = 'text-primary underline underline-offset-4';
const away = (href: string, words: string) => <a className={link} href={href} target="_blank" rel="noreferrer">{words}</a>;

const MapButton = ({ label, icon: Icon, ready, onClick }: { label: string; icon: LucideIcon; ready: boolean; onClick: () => void }) => <Button disabled={!ready} type="button" variant="outline" size="icon" className="size-8 max-sm:size-10" aria-label={label} onClick={onClick}><Icon aria-hidden="true" className="size-4" /></Button>;

/** The route on a map that can be moved and zoomed, with its lines named under it. Without a route it is the country, waiting for one. */
export function RouteMap({ route, origin, height = 'h-57.5', source, estimated = null }: { route: Route | null; /** An estimate without a line: one just made whose line can't be drawn, or one saved before lines were kept. */ estimated?: 'NO_LINE' | 'OLDER' | null; origin: string | null; height?: string; /** Where its miles come from. */ source?: string | null }) {
  const box = useRef<HTMLDivElement>(null), picture = useRef<Picture | null>(null), now = useRef(route), message = useRef<HTMLDivElement>(null), [state, setState] = useState<'LOADING' | 'READY' | 'FAILED'>('LOADING'), ready = state === 'READY', failed = state === 'FAILED';
  const dark = useTheme().resolvedTheme === 'dark', label = route ? routeSentence(route, origin) : 'Map with no route yet', said = useRef(label);
  // The map is opened once for each theme; another route is drawn on the one that is open.
  useEffect(() => {
    let open = true;
    // Whoever was on the map when it went is taken to the message about it.
    const fail = () => { if (!open) return; const here = box.current?.parentElement?.contains(document.activeElement); setState('FAILED'); if (here) message.current?.focus(); };
    void (async () => {
      try {
        const made = process.env.NEXT_PUBLIC_STILL_MAP === '1' ? (await import('./still-map')).openStill : (await import('./drawn-map')).openMap;
        if (open && box.current) picture.current = made(box.current, () => now.current, { dark, label: said.current, onReady: () => setState('READY'), onFail: fail });
      } catch { fail(); }
    })();
    return () => { open = false; picture.current?.remove(); picture.current = null; };
  }, [dark]);
  useEffect(() => { now.current = route; said.current = label; box.current?.querySelector('canvas')?.setAttribute('aria-label', label); }, [route, label]);
  // Other miles only change the list, and a page read again changes nothing here: the map stays where the person left it.
  const lines = JSON.stringify(route && [...route.legs.map(leg => leg.line), route.left.line]);
  useEffect(() => { picture.current?.draw(); }, [lines]);
  const legend = route && routeLegend(route, origin);
  return <div className="space-y-2">
    <div ref={message} role="status" tabIndex={-1} className="empty:sr-only">{failed && <Alert tone="warning"><p>The map can’t be shown right now. The miles are not affected.</p></Alert>}</div>
    {!failed && <div className={`relative isolate overflow-hidden rounded-md border border-border bg-muted has-[canvas:focus-visible]:ring-2 has-[canvas:focus-visible]:ring-ring has-[canvas:focus-visible]:ring-offset-2 has-[canvas:focus-visible]:ring-offset-background ${height}`}>
        {!ready && <p className="absolute inset-0 flex items-center justify-center text-sm text-muted-foreground">Loading the map…</p>}
        <div ref={box} className="size-full" {...(STILL ? { role: 'img', 'aria-label': label } : {})} />
        <div className="absolute left-2 top-2 z-10 flex gap-1.5">
          <MapButton ready={ready} label="Zoom in" icon={Plus} onClick={() => picture.current?.zoom(1)} />
          <MapButton ready={ready} label="Zoom out" icon={Minus} onClick={() => picture.current?.zoom(-1)} />
          <MapButton ready={ready} label="Show whole route" icon={Maximize} onClick={() => picture.current?.whole()} />
        </div>
      </div>}
    {legend ? <ul className="flex flex-wrap gap-x-4 gap-y-1 text-sm">{legend.map((words, index) => { const left = index === legend.length - 1; return <li key={index} className="flex items-center gap-2"><span aria-hidden="true" className={`w-5.5 border-t-4 ${left ? 'border-dashed' : ''}`} style={{ borderColor: `var(${left ? LEFT : LINES[index % LINES.length]})` }} />{words}</li>; })}</ul>
      : !failed && <p className="text-sm text-muted-foreground">{estimated === 'NO_LINE' ? 'The route can’t be drawn. The miles are not affected.' : estimated === 'OLDER' ? 'Estimate the miles again to see the route here.' : 'Press Estimate miles to see the route here.'}</p>}
    {source && <p className="text-sm">{source}</p>}
    <p className="text-xs leading-5 text-muted-foreground">{(route || estimated) && <>Route: © {away('https://openrouteservice.org', 'openrouteservice by HeiGIT')}. </>}Map: {away('https://openfreemap.org', 'OpenFreeMap')} {away('https://openmaptiles.org', '© OpenMapTiles')}. Data from {away('https://www.openstreetmap.org/copyright', 'OpenStreetMap')}</p>
  </div>;
}

/** On the recovery's page, from Finding a driver to On the way, once the map measured where the load stopped last. */
export function RouteCard({ route, origin }: { route: Route; origin: string | null }) {
  return <Card><CardHeader title="Route" /><CardBody><RouteMap route={route} origin={origin} height="h-52.5" source={routeSource(route)} /></CardBody></Card>;
}
