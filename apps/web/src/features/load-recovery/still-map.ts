import { markElement, type Picture, setNames } from './map-marks';
import { boundsOf, LEFT, LINES, marksOf } from './route';
import type { Point, Route } from './types';

// The live demo's map: the route on an empty ground, so nothing reaches the network (next.config.ts, NEXT_PUBLIC_STILL_MAP).
const SVG = 'http://www.w3.org/2000/svg', EDGE = 36;
const flat = ([x, y]: Point): Point => [x, -Math.log(Math.tan(Math.PI / 4 + y * Math.PI / 360)) * 180 / Math.PI];

export function openStill(box: HTMLElement, routeNow: () => Route | null, { onReady }: { onReady: () => void }): Picture {
  let near = 1;
  function draw() {
    const { clientWidth: width, clientHeight: height } = box, route = routeNow();
    box.replaceChildren();
    if (!route || !width) return;
    const [west, south, east, north] = boundsOf(route), [left, top] = flat([west, north]), [right, bottom] = flat([east, south]);
    const scale = near * Math.min((width - 2 * EDGE) / Math.max(right - left, 0.01), (height - 2 * EDGE) / Math.max(bottom - top, 0.01));
    const at = (point: Point): Point => { const [x, y] = flat(point); return [width / 2 + (x - (left + right) / 2) * scale, height / 2 + (y - (top + bottom) / 2) * scale]; };
    const svg = document.createElementNS(SVG, 'svg'); svg.setAttribute('width', String(width)); svg.setAttribute('height', String(height)); svg.setAttribute('aria-hidden', 'true');
    for (const { points, color, dash } of [...route.legs.map((leg, index) => ({ points: leg.line, color: LINES[index % LINES.length], dash: false })), { points: route.left.line, color: LEFT, dash: true }]) {
      const line = document.createElementNS(SVG, 'polyline'); line.setAttribute('points', points.map(point => at(point).join(',')).join(' '));
      line.style.cssText = `fill:none;stroke:var(${color});stroke-width:5;stroke-linejoin:round;${dash ? 'stroke-dasharray:9 6' : 'stroke-linecap:round'}`; svg.append(line);
    }
    box.append(svg);
    setNames(marksOf(route).map(mark => { const { box: spot, name } = markElement(mark), [x, y] = at(mark.at); spot.style.cssText = `position:absolute;left:${x}px;top:${y}px`; box.append(spot); return { name, x, y, dot: !!mark.dot }; }), { width, height }, [...route.legs.map(leg => leg.line), route.left.line].map(line => line.map(at).map(([x, y]) => ({ x, y }))));
  }
  const sized = new ResizeObserver(draw); sized.observe(box); onReady();
  return { draw: () => { near = 1; draw(); }, zoom: by => { near = Math.min(16, Math.max(0.5, near * 2 ** by)); draw(); }, whole: () => { near = 1; draw(); }, remove: () => { sized.disconnect(); box.replaceChildren(); } };
}
