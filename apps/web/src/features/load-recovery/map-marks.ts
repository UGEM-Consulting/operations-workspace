import { type Mark, placeNames } from './route';

// The names and dots over the map, the same on the real map and on the demo's drawing. A screen reader gets the map's sentence and the list under it instead.

/** What draws the route in its box: the real map, or the demo's still drawing. */
export interface Picture { draw: () => void; /** 1 closer, -1 further. */ zoom: (by: 1 | -1) => void; whole: () => void; remove: () => void }

/** One mark: it sits at its point, and its name beside it. */
export function markElement({ text, dot }: Mark) {
  const box = document.createElement('div'), name = document.createElement('span');
  box.className = 'pointer-events-none size-0'; box.setAttribute('aria-hidden', 'true');
  if (dot) { const spot = document.createElement('span'); spot.className = 'absolute -left-1.75 -top-1.75 size-3.5 rounded-full border-2 border-card'; spot.style.backgroundColor = `var(${dot})`; box.append(spot); }
  name.className = 'absolute whitespace-nowrap rounded-sm bg-card/85 px-1 font-sans text-xs font-semibold leading-4.5 text-foreground'; name.textContent = text; box.append(name);
  return { box, name };
}
/** Puts the names where they cover nothing, for where their points are now. */
export function setNames(marks: { name: HTMLElement; x: number; y: number; dot: boolean }[], size: { width: number; height: number }, lines: { x: number; y: number }[][]) {
  const spots = placeNames(marks.map(({ name, x, y, dot }) => ({ x, y, dot, width: name.offsetWidth })), size, lines);
  marks.forEach(({ name }, index) => { const spot = spots[index]; name.style.visibility = spot ? '' : 'hidden'; if (spot) { name.style.left = `${spot.x}px`; name.style.top = `${spot.y}px`; } });
}
