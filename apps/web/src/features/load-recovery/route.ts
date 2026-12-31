import { firstName, milesWords, type Point, type Route } from './types.ts';

// The route on a map (section 98, slice 5b): its words, and where the names of places go. Nothing here needs a browser, so it is tested as it is.

/** A driver whose name was removed, or a carrier the broker never named. */
const nameOf = ({ kind, name }: Route['legs'][number]) => name ?? (kind === 'CARRIER' ? 'The carrier' : 'A former driver');
const city = (place: string) => place.split(',')[0];
/** One driver from the origin is simply what was driven. Anyone else is named: a line alone wouldn't say whose it is. */
const named = (route: Route, origin: string | null) => route.legs.length > 1 || route.legs[0].inAll || route.legs[0].from !== origin;
/** What the picture shows, for whoever doesn't see it. */
export function routeSentence(route: Route, origin: string | null): string {
  const last = route.legs.at(-1)!, left = `${last.stop} to ${route.left.to}`;
  if (!named(route, origin)) return `Map of the route: ${last.from} to ${last.stop}, driven, then ${left}, left`;
  return `Map of the route: ${route.legs.map(leg => `${nameOf(leg)} from ${leg.from} to ${leg.stop}`).join(', ')}, then ${route.left.miles === null ? 'the rest' : milesWords(route.left.miles)} left to ${route.left.to}`;
}
/** The list under the map, in the lines' order: what was driven, then what is left. */
export const routeLegend = (route: Route, origin: string | null): string[] => [...route.legs.map(leg => ({ name: named(route, origin) ? nameOf(leg) : 'Driven', miles: leg.miles, inAll: leg.inAll })), { name: 'Left', miles: route.left.miles, inAll: false }]
  .map(({ name, miles, inAll }) => miles === null ? name : `${name}, ${milesWords(miles)}${inAll ? ' in all' : ''}`);
export const routeSource = (route: Route) => route.legs.some(leg => leg.milesFrom === 'HAND') ? 'Miles changed by hand' : route.legs.every(leg => leg.milesFrom === 'MAP') ? 'Miles estimated by map' : null;

/** A name on the map: a place with its dot, or a driver beside their line. */
export interface Mark { at: Point; text: string; /** A colour of the theme for its dot; none for a driver's name. */ dot: string | null }
/** The lines' colours of the theme, in order; what is left is `--info` and dashed. */
export const LINES = ['--primary', '--success', '--warning'], LEFT = '--info';
export function marksOf(route: Route): Mark[] {
  const { legs, left } = route, [first] = legs, places: Mark[] = [{ at: first.line[0], text: city(first.from), dot: LINES[0] }, ...legs.map(leg => ({ at: leg.line.at(-1)!, text: `Stopped: ${city(leg.stop)}`, dot: '--danger' })), { at: left.line.at(-1)!, text: city(left.to), dot: LEFT }];
  return [...places, ...(legs.length > 1 ? legs.map(leg => ({ at: leg.line[Math.floor(leg.line.length / 2)], text: leg.name === null ? nameOf(leg) : leg.kind === 'CARRIER' ? leg.name : firstName(leg.name), dot: null })) : [])];
}
/** West, south, east, north of every line. */
export function boundsOf(route: Route): [number, number, number, number] {
  const points = [...route.legs.flatMap(leg => leg.line), ...route.left.line], xs = points.map(([x]) => x), ys = points.map(([, y]) => y);
  return [Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)];
}

type Box = [number, number, number, number];
const HIGH = 18, GAP = 10;
/** The three buttons in the corner. */
const BUTTONS: Box = [0, 0, 144, 52];
/** Tries at most this many ways, so a crowded map never holds up the page. */
const MOST_TRIES = 20_000;
type Spot = { x: number; y: number } | null;
type Flat = { x: number; y: number };
const over = (a: Box, b: Box) => a[0] < b[2] && b[0] < a[2] && a[1] < b[3] && b[1] < a[3];
/** Points close enough together that a name can't sit between two of them. */
const close = (line: Flat[]) => line.flatMap((to, index) => {
  const from = line[index - 1] ?? to, steps = Math.min(50, Math.ceil(Math.hypot(to.x - from.x, to.y - from.y) / 8)) || 1;
  return Array.from({ length: steps }, (_, step) => ({ x: from.x + (to.x - from.x) * (step + 1) / steps, y: from.y + (to.y - from.y) * (step + 1) / steps }));
});
/** Where each name goes beside its point, from the point to the name's top left: under it, over it or beside it, covering no dot, button or other name and staying on the map.
 *  Of the ways tried, the one with room for the most names, then the one that covers the least of the lines; a place counts twice a driver, whose name the list has too. Null for a name without room: the list under the map says it all. */
export function placeNames(names: { x: number; y: number; width: number; dot: boolean }[], size: { width: number; height: number }, lines: Flat[][] = []): Spot[] {
  const fixed: Box[] = [BUTTONS, ...names.filter(name => name.dot).map(({ x, y }): Box => [x - 7, y - 7, x + 7, y + 7])], road = lines.flatMap(close);
  const ways = names.map(({ x, y, width, dot }) => [[-width / 2, GAP], [-width / 2, -GAP - HIGH], [-GAP, GAP], [GAP - width, GAP], [-GAP, -GAP - HIGH], [GAP - width, -GAP - HIGH], [GAP + 2, -HIGH / 2], [-GAP - 2 - width, -HIGH / 2]].flatMap(([dx, dy]) => {
    const box: Box = [x + dx, y + dy, x + dx + width, y + dy + HIGH];
    if (box[0] < 2 || box[1] < 2 || box[2] > size.width - 2 || box[3] > size.height - 2 || fixed.some(other => over(box, other))) return [];
    return [{ box, spot: { x: dx, y: dy }, worth: (dot ? 2 : 1) * (1 - 0.5 * Math.min(1, road.filter(at => over(box, [at.x - 3, at.y - 3, at.x + 3, at.y + 3])).length / 50)) }];
  }).sort((a, b) => b.worth - a.worth));
  const rest = names.map((_name, index) => names.slice(index).reduce((sum, name) => sum + (name.dot ? 2 : 1), 0)), taken: Box[] = [], spots: Spot[] = names.map(() => null);
  let best = { spots: [...spots], worth: -1 }, tries = 0;
  function next(index: number, worth: number) {
    if (worth + (rest[index] ?? 0) <= best.worth || tries++ > MOST_TRIES) return;
    if (index === names.length) { best = { spots: [...spots], worth }; return; }
    for (const way of ways[index]) {
      if (taken.some(other => over(way.box, other))) continue;
      taken.push(way.box); spots[index] = way.spot; next(index + 1, worth + way.worth); taken.pop();
    }
    spots[index] = null; next(index + 1, worth);
  }
  next(0, 0);
  return best.spots;
}
